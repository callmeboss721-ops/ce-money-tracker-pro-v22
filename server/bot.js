import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  db,
  SLIPS_DIR,
  ensureUserSeeded,
  getUserBootstrap,
  processDueRecurring,
  recordTxHistory,
  roundAmount,
  upsertCounterpartyRule,
  DEFAULT_BOT_PREFS,
} from './db.js';
import { parseBankNotification } from '../src/lib/bankParser.js';
import { detectMerchantCode, merchantNameByCode } from '../src/lib/merchantRules.js';
import { parseQuickCommandLine } from '../src/lib/quickCommand.js';
import { compute30DayRunway } from '../src/lib/runwayCalc.js';
import { analyzeSlipBuffer } from './serverSlipVision.js';
import { maybeAutoPushTaskToNotion } from './lifeSync.js';
import { logger } from './logger.js';

const MAX_BOT_SLIP_BYTES = 5 * 1024 * 1024;

function telegramFileBase() {
  const token = process.env.BOT_TOKEN;
  if (!token) return null;
  const root = process.env.TELEGRAM_API_ROOT || 'https://api.telegram.org';
  return `${root.replace(/\/$/, '')}/file/bot${token}`;
}

function detectBotImageMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  return null;
}

async function downloadAndSaveTelegramPhoto(userId, msg) {
  const apiBase = telegramApiBase();
  const fileBase = telegramFileBase();
  if (!apiBase || !fileBase) return null;

  let fileId = null;
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const candidates = msg.photo.filter((p) => !p.file_size || p.file_size <= MAX_BOT_SLIP_BYTES);
    const picked = candidates[candidates.length - 1] || msg.photo[msg.photo.length - 1];
    fileId = picked?.file_id || null;
  } else if (msg.document?.file_id && /^image\/(jpeg|png|webp)$/i.test(msg.document.mime_type || '')) {
    if (!msg.document.file_size || msg.document.file_size <= MAX_BOT_SLIP_BYTES) {
      fileId = msg.document.file_id;
    }
  }
  if (!fileId) return null;

  try {
    const infoRes = await fetch(`${apiBase}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const infoJson = await infoRes.json().catch(() => null);
    const filePath = infoJson?.result?.file_path;
    if (!infoRes.ok || !infoJson?.ok || !filePath) return null;

    const dlRes = await fetch(`${fileBase}/${filePath}`);
    if (!dlRes.ok) return null;
    const imgBuf = Buffer.from(await dlRes.arrayBuffer());
    if (!imgBuf.length || imgBuf.length > MAX_BOT_SLIP_BYTES) return null;

    const mime = detectBotImageMime(imgBuf);
    if (!mime) return null;

    const slipId = crypto.randomUUID();
    const slipHash = crypto.createHash('sha256').update(imgBuf).digest('hex');
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const dir = path.join(SLIPS_DIR, safeUser);
    fs.mkdirSync(dir, { recursive: true });
    const filename = `${slipId}.${ext}`;
    const absFilePath = path.join(dir, filename);
    fs.writeFileSync(absFilePath, imgBuf, { mode: 0o600 });

    const inlineB64 = imgBuf.length <= 2 * 1024 * 1024 ? imgBuf.toString('base64') : null;
    db.prepare(
      `INSERT INTO slips (user_id, id, mime_type, size_bytes, rel_path, orig_name, data_b64, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(userId, slipId, mime, imgBuf.length, `${safeUser}/${filename}`, `tg_${filename}`, inlineB64, new Date().toISOString());

    return { slipId, imgBuf, slipHash, absFilePath };
  } catch (err) {
    logger.warn(`Telegram photo slip download error: ${err.message}`);
    return null;
  }
}

/**
 * Phase 4: Telegram Notification & Quick-Entry Bot
 * Strictly reads BOT_TOKEN from process.env ONLY (never hardcoded).
 */
function telegramApiBase() {
  const token = process.env.BOT_TOKEN;
  if (!token) return null;
  const root = process.env.TELEGRAM_API_ROOT || 'https://api.telegram.org';
  return `${root.replace(/\/$/, '')}/bot${token}`;
}

export async function sendTelegramMessage(chatId, text, extra = {}) {
  const base = telegramApiBase();
  if (!base || !chatId) return { ok: false, reason: 'BOT_TOKEN or chatId not configured' };

  try {
    const res = await fetch(`${base}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...extra,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      logger.warn(`Telegram sendMessage failed: ${data.description || res.status}`);
      return { ok: false, reason: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    logger.warn(`Telegram sendMessage error: ${err.message}`);
    return { ok: false, reason: err.message };
  }
}

async function answerCallbackQuery(callbackQueryId, text = '') {
  const base = telegramApiBase();
  if (!base || !callbackQueryId) return;
  await fetch(`${base}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  }).catch(() => {});
}

async function editCallbackMessage(chatId, messageId, text) {
  const base = telegramApiBase();
  if (!base || !chatId || !messageId) return;
  await fetch(`${base}/editMessageText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' }),
  }).catch(() => {});
}

function fmtMoney(n) {
  return '฿ ' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(Number(n) || 0));
}

export function buildUserSummaryText(userId) {
  const boot = getUserBootstrap(userId);
  const activeWallets = boot.wallets.filter((w) => !w.deletedAt);
  const activeTx = boot.transactions.filter((t) => !t.deletedAt);
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  // Wallet total in THB
  let totalThb = 0;
  for (const w of activeWallets) {
    let bal = Number(w.initialBalance || 0);
    for (const t of activeTx) {
      if (t.type === 'transfer') {
        if (t.walletId === w.id) bal -= t.amount + (t.fee || 0);
        if (t.toWalletId === w.id) bal += t.toAmount ?? t.amount;
      } else if (t.walletId === w.id) {
        bal += t.type === 'income' ? t.amount : -t.amount;
      }
    }
    totalThb += w.currency === 'USDT' ? bal * (boot.usdtRate || 34.5) : bal;
  }

  let monthInc = 0;
  let monthExp = 0;
  for (const t of activeTx) {
    if (!t.date.startsWith(ym)) continue;
    if (t.type === 'income') monthInc += t.amountTHB;
    else if (t.type === 'expense') monthExp += t.amountTHB;
  }

  const pendingTasks = (boot.lifeTasks || []).filter((t) => !t.deletedAt && t.status !== 'done').length;

  return (
    `<b>📊 สรุปการเงิน & ชีวิต CE Money Tracker Pro</b>\n` +
    `ยอดรวมทุกวอลเล็ท: <b>${totalThb < 0 ? '-' : ''}${fmtMoney(totalThb)}</b>\n` +
    `รายรับเดือนนี้: <b>+ ${fmtMoney(monthInc)}</b>\n` +
    `รายจ่ายเดือนนี้: <b>- ${fmtMoney(monthExp)}</b>\n` +
    `คงเหลือสุทธิเดือนนี้: <b>${monthInc - monthExp < 0 ? '-' : '+ '}${fmtMoney(monthInc - monthExp)}</b>\n` +
    `📌 สิ่งที่ต้องทำค้างอยู่: <b>${pendingTasks} รายการ</b>`
  );
}

/** Notify user via Telegram when a budget crosses 70% or 100% (if enabled). */
export async function maybeSendBudgetTelegramAlert(userId, categoryName, spent, budgetAmount, level) {
  const row = db.prepare('SELECT telegram_id, bot_prefs_json FROM users WHERE id = ?').get(userId);
  if (!row?.telegram_id) return;
  let prefs = { ...DEFAULT_BOT_PREFS };
  try {
    prefs = { ...prefs, ...JSON.parse(row.bot_prefs_json || '{}') };
  } catch {
    /* default */
  }
  if (!prefs.budgetAlerts) return;

  const pct = budgetAmount > 0 ? Math.round((spent / budgetAmount) * 100) : 0;
  const header = level === 'over' ? '🚨 <b>เกินงบประมาณแล้ว!</b>' : '⚠️ <b>ใกล้ถึงลิมิตงบประมาณ</b>';
  const msg =
    `${header}\n` +
    `หมวดหมู่: <b>${categoryName}</b>\n` +
    `ใช้ไปแล้ว: <b>${fmtMoney(spent)}</b> (${pct}%)\n` +
    `งบที่ตั้งไว้: ${fmtMoney(budgetAmount)}`;

  await sendTelegramMessage(row.telegram_id, msg);
}

export function resolvePublicOrigin() {
  const explicit = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  if (explicit) return explicit;
  const prodDomain = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (prodDomain) return `https://${prodDomain}`;
  const vercelUrl = (process.env.VERCEL_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (vercelUrl) return `https://${vercelUrl}`;
  return '';
}

export function getEffectiveWebhookSecret() {
  if (process.env.WEBHOOK_SECRET) return String(process.env.WEBHOOK_SECRET);
  if (process.env.BOT_TOKEN) {
    return crypto.createHmac('sha256', 'ce-webhook-secret-v1').update(process.env.BOT_TOKEN).digest('hex').slice(0, 48);
  }
  return '';
}

function parseNaturalTodoCommand(raw) {
  let s = String(raw || '').trim();
  const { today } = bangkokNowParts();
  let dueDate = today;
  let dueTime = null;
  let priority = 'normal';

  if (/ด่วนที่สุด|ด่วนมาก|!!/.test(s)) {
    priority = 'urgent';
    s = s.replace(/ด่วนที่สุด|ด่วนมาก|!!/g, '').trim();
  } else if (/ด่วน|สำคัญ|!/.test(s)) {
    priority = 'high';
    s = s.replace(/\bด่วน\b|สำคัญ|!/g, '').trim();
  }

  if (/พรุ่งนี้/.test(s)) {
    const [y, m, d] = today.split('-').map(Number);
    dueDate = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    s = s.replace(/พรุ่งนี้/g, '').trim();
  } else {
    const dm = s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (dm) {
      dueDate = dm[1];
      s = s.replace(dm[0], '').trim();
    }
  }

  const tm = s.match(/(?:เวลา\s*)?\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (tm) {
    dueTime = `${String(tm[1]).padStart(2, '0')}:${tm[2]}`;
    s = s.replace(tm[0], '').trim();
  }

  let linkedTx = null;
  const amtMatch = s.match(/(\+|-)?\s*(?:฿\s*)?([\d,]{2,10}(?:\.\d{1,2})?)\s*(?:บาท|บ\.|thb)/i) || s.match(/฿\s*([\d,]+(?:\.\d{1,2})?)/);
  if (amtMatch) {
    const isInc = amtMatch[1] === '+' || /เก็บเงิน|รับเงิน|ทวง|ลูกค้าจ่าย/.test(s);
    const numStr = amtMatch[2] || amtMatch[1];
    const amt = parseFloat(String(numStr).replace(/,/g, ''));
    if (amt > 0) {
      linkedTx = {
        enabled: true,
        type: isInc ? 'income' : 'expense',
        amount: amt,
        currency: 'THB',
        categoryId: isInc ? 'inc-sales' : 'exp-other',
        merchantCode: detectMerchantCode(s) || null,
      };
    }
  }

  return {
    title: s.replace(/\s+/g, ' ').trim() || raw.trim(),
    dueDate,
    dueTime,
    priority,
    area: linkedTx ? 'finance' : /ลูกค้า|งาน|ประชุม|บิล|ภาษี|ออฟฟิศ/.test(s) ? 'business' : 'personal',
    linkedTx,
  };
}

function taskInlineKeyboard(task) {
  const row1 = [{ text: '✅ เสร็จแล้ว', callback_data: `task_done:${task.id}` }];
  if (task.linkedTx?.amount > 0 && !task.linkedTxId) {
    row1.push({ text: `💰 เสร็จ + ลงบัญชี ฿${task.linkedTx.amount}`, callback_data: `task_book:${task.id}` });
  }
  row1.push({ text: '⏰ เลื่อน +1 วัน', callback_data: `task_snooze:${task.id}` });
  return { inline_keyboard: [row1] };
}

async function handleTelegramCallbackQuery(cb) {
  const fromId = cb?.from?.id;
  if (!fromId) return;
  if (process.env.OWNER_TELEGRAM_ID && String(fromId) !== String(process.env.OWNER_TELEGRAM_ID)) {
    await answerCallbackQuery(cb.id, 'จำกัดสิทธิ์เฉพาะเจ้าของบัญชี');
    return;
  }

  const userId = `tg_${fromId}`;
  const chatId = cb.message?.chat?.id;
  const messageId = cb.message?.message_id;
  const data = String(cb.data || '');
  const now = new Date().toISOString();

  if (data.startsWith('task_done:')) {
    const taskId = data.slice('task_done:'.length);
    const row = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(userId, taskId);
    if (!row) return answerCallbackQuery(cb.id, 'ไม่พบรายการงานนี้');
    db.prepare("UPDATE life_tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE user_id = ? AND id = ?").run(now, now, userId, taskId);
    maybeAutoPushTaskToNotion(userId, taskId);
    await answerCallbackQuery(cb.id, 'ติ๊กเสร็จเรียบร้อยแล้ว!');
    await editCallbackMessage(chatId, messageId, `✅ <b>ทำเสร็จแล้ว:</b> <s>${row.title}</s>`);
    return;
  }

  if (data.startsWith('task_book:')) {
    const taskId = data.slice('task_book:'.length);
    const row = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(userId, taskId);
    if (!row) return answerCallbackQuery(cb.id, 'ไม่พบรายการงานนี้');
    let ltx = null;
    try { ltx = row.linked_tx_json ? JSON.parse(row.linked_tx_json) : null; } catch { ltx = null; }
    let bookedText = '';
    if (ltx?.amount > 0 && !row.linked_tx_id) {
      const txId = crypto.randomUUID();
      const walletRow =
        db.prepare('SELECT id FROM wallets WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 1').get(userId) ||
        { id: 'w-cash-default' };
      const amt = roundAmount(ltx.amount, 'THB');
      db.prepare(
        `INSERT INTO transactions (
           user_id, id, type, amount, currency, fx_rate, amount_thb,
           category_id, wallet_id, channel, merchant_code, tx_date, reference, note, tags_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'THB', 1, ?, ?, ?, 'BANK', ?, ?, '', ?, '[]', ?, ?)`,
      ).run(
        userId,
        txId,
        ltx.type === 'income' ? 'income' : 'expense',
        amt,
        amt,
        ltx.categoryId || (ltx.type === 'income' ? 'inc-sales' : 'exp-other'),
        ltx.walletId || walletRow.id,
        ltx.merchantCode || detectMerchantCode(row.title) || null,
        now,
        row.title,
        now,
        now,
      );
      db.prepare("UPDATE life_tasks SET status = 'done', completed_at = ?, linked_tx_id = ?, updated_at = ? WHERE user_id = ? AND id = ?").run(
        now,
        txId,
        now,
        userId,
        taskId,
      );
      recordTxHistory(userId, txId, 'create', 'บันทึกยอดจากรายการสิ่งที่ต้องทำผ่าน Telegram', { amount: amt, note: row.title });
      bookedText = `\n💰 <b>บันทึก${ltx.type === 'income' ? 'รายรับ' : 'รายจ่าย'} ${fmtMoney(amt)} เข้าบัญชีเรียบร้อยแล้ว!</b>`;
    } else {
      db.prepare("UPDATE life_tasks SET status = 'done', completed_at = ?, updated_at = ? WHERE user_id = ? AND id = ?").run(now, now, userId, taskId);
    }
    maybeAutoPushTaskToNotion(userId, taskId);
    await answerCallbackQuery(cb.id, 'เสร็จสิ้น + ลงบัญชีแล้ว!');
    await editCallbackMessage(chatId, messageId, `✅ <b>ทำเสร็จแล้ว:</b> <s>${row.title}</s>${bookedText}`);
    return;
  }

  if (data.startsWith('task_snooze:')) {
    const taskId = data.slice('task_snooze:'.length);
    const row = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(userId, taskId);
    if (!row) return answerCallbackQuery(cb.id, 'ไม่พบรายการงานนี้');
    const baseYmd = row.due_date && /^\d{4}-\d{2}-\d{2}$/.test(row.due_date) ? row.due_date : bangkokNowParts().today;
    const [y, m, d] = baseYmd.split('-').map(Number);
    const nextDue = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    db.prepare('UPDATE life_tasks SET due_date = ?, reminded_at = NULL, updated_at = ? WHERE user_id = ? AND id = ?').run(nextDue, now, userId, taskId);
    maybeAutoPushTaskToNotion(userId, taskId);
    await answerCallbackQuery(cb.id, `เลื่อนไปวันที่ ${nextDue} แล้ว`);
    await editCallbackMessage(chatId, messageId, `⏰ <b>เลื่อนกำหนดส่งเป็น ${nextDue}:</b> ${row.title}`);
    return;
  }

  if (data.startsWith('habit_done:')) {
    const habitId = data.slice('habit_done:'.length);
    const row = db.prepare('SELECT * FROM life_habits WHERE user_id = ? AND id = ?').get(userId, habitId);
    if (!row) return answerCallbackQuery(cb.id, 'ไม่พบกิจวัตรนี้');
    const { today } = bangkokNowParts();
    const dates = new Set(JSON.parse(row.completed_dates_json || '[]'));
    dates.add(today);
    db.prepare('UPDATE life_habits SET completed_dates_json = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(
      JSON.stringify([...dates].sort()),
      now,
      userId,
      habitId,
    );
    await answerCallbackQuery(cb.id, `เช็กชื่อ "${row.title}" วันนี้เรียบร้อย!`);
    await editCallbackMessage(chatId, messageId, `🔥 <b>เช็กชื่อกิจวัตรวันนี้สำเร็จ:</b> ${row.title} (${today})`);
    return;
  }

  if (data.startsWith('tx_undo:')) {
    const txId = data.slice('tx_undo:'.length);
    const row = db.prepare('SELECT * FROM transactions WHERE user_id = ? AND id = ? AND deleted_at IS NULL').get(userId, txId);
    if (!row) return answerCallbackQuery(cb.id, 'รายการนี้ถูกยกเลิกไปแล้ว');
    db.prepare('UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, userId, txId);
    recordTxHistory(userId, txId, 'delete', 'ยกเลิกรายการด่วนผ่านปุ่ม Undo ใน Telegram', { amount: row.amount, note: row.note });
    await answerCallbackQuery(cb.id, 'ยกเลิกรายการย้ายไปถังขยะแล้ว');
    await editCallbackMessage(chatId, messageId, `↩️ <b>ยกเลิกรายการเรียบร้อยแล้ว:</b> <s>${row.note || fmtMoney(row.amount)}</s>`);
  }
}

/** Handle incoming Telegram update (from webhook or polling). */
export async function handleTelegramUpdate(update) {
  if (update?.callback_query) {
    await handleTelegramCallbackQuery(update.callback_query);
    return;
  }

  const msg = update?.message;
  if (!msg?.from?.id) return;

  const hasPhoto =
    (Array.isArray(msg.photo) && msg.photo.length > 0) ||
    Boolean(msg.document?.file_id && /^image\/(jpeg|png|webp)$/i.test(msg.document.mime_type || ''));
  const rawText = String(msg.text || msg.caption || '').trim();
  if (!rawText && !hasPhoto) return;

  if (process.env.OWNER_TELEGRAM_ID && String(msg.from.id) !== String(process.env.OWNER_TELEGRAM_ID)) {
    await sendTelegramMessage(msg.chat.id, '⛔ บอทนี้จำกัดสิทธิ์เฉพาะเจ้าของบัญชีเท่านั้น');
    return;
  }

  const user = {
    id: `tg_${msg.from.id}`,
    telegramId: String(msg.from.id),
    firstName: msg.from.first_name || '',
    lastName: msg.from.last_name || '',
    username: msg.from.username || '',
    photoUrl: '',
  };
  ensureUserSeeded(user);

  const text = rawText;
  const appUrl = resolvePublicOrigin();
  const replyMarkup = appUrl
    ? { inline_keyboard: [[{ text: '💰 เปิด CE Money & Life OS', web_app: { url: appUrl } }]] }
    : undefined;

  if (text.startsWith('/start') || text.startsWith('/help')) {
    await sendTelegramMessage(
      msg.chat.id,
      `<b>ยินดีต้อนรับสู่ CE Money & Life OS</b> ✨\n\n` +
        `<b>⚡ พิมพ์สั่งลงบัญชีด่วน 1 บรรทัด (ไม่ต้องพิมพ์ /):</b>\n` +
        `• <code>กาแฟอเมซอน 65 kbank</code>\n` +
        `• <code>+50000 เงินเดือน scb</code>\n` +
        `• <code>เติมน้ำมัน ปตท 1200 ktc</code>\n\n` +
        `<b>📌 จัดการชีวิต & พยากรณ์ 30 วัน:</b>\n` +
        `• <code>/runway</code> — พยากรณ์เงินคงเหลือและบิลรอตัด 30 วันข้างหน้า\n` +
        `• <code>/todo จ่ายค่าไฟ PEA พรุ่งนี้ 14:00 2450 บาท</code>\n` +
        `• <code>/tasks</code> · <code>/habit</code> · <code>/summary</code>\n\n` +
        `<b>📸 ส่งรูปสลิปโอนเงิน/ใบเสร็จได้เลย</b> — อ่านยอดและกันสลิปซ้ำอัตโนมัติ`,
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
    return;
  }

  if (text.startsWith('/summary')) {
    await sendTelegramMessage(msg.chat.id, buildUserSummaryText(user.id), replyMarkup ? { reply_markup: replyMarkup } : {});
    return;
  }

  if (text.startsWith('/runway')) {
    const boot = getUserBootstrap(user.id);
    const rw = compute30DayRunway({
      wallets: boot.wallets,
      transactions: boot.transactions,
      recurring: boot.recurring,
      lifeTasks: boot.lifeTasks,
      categories: boot.categories,
      usdtRate: boot.usdtRate,
      fxRates: boot.settings?.fxRates || {},
    });
    const warnLines =
      rw.shortfallWallets.length > 0
        ? `\n⚠️ <b>บัญชีต้องเติมเงินก่อนตัดรอบ:</b>\n` +
          rw.shortfallWallets.map((w) => `• ${w.name}: ขาดอีก <b>${fmtMoney(w.shortfallTHB)}</b>`).join('\n')
        : `\n✅ <b>ทุกกระเป๋าเพียงพอสำหรับบิล 30 วันข้างหน้า</b>`;
    await sendTelegramMessage(
      msg.chat.id,
      `<b>🧭 พยากรณ์กระแสเงินสด 30 วันข้างหน้า</b>\n` +
        `ยอดจริงวันนี้: <b>${fmtMoney(rw.currentNetWorthTHB)}</b>\n` +
        `รายรับประจำรอเข้า: <b>+${fmtMoney(rw.scheduledIn30d)}</b>\n` +
        `บิล/ประจำรอตัด: <b>-${fmtMoney(rw.scheduledOut30d)}</b>\n` +
        `คาดการณ์สุทธิอีก 30 วัน: <b>${rw.projectedNetWorth30d < 0 ? '-' : ''}${fmtMoney(rw.projectedNetWorth30d)}</b>` +
        (rw.runwayDays != null ? `\nRunway: <b>${rw.runwayDays} วัน</b>` : '') +
        warnLines,
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
    return;
  }

  // Life OS: /todo <task>
  const todoMatch = text.match(/^\/(?:todo|task|งาน)\s+(.+)$/i);
  if (todoMatch) {
    const parsedTodo = parseNaturalTodoCommand(todoMatch[1]);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO life_tasks (
         user_id, id, title, notes, area, priority, status, due_date, due_time,
         recurrence, subtasks_json, linked_tx_json, created_at, updated_at
       ) VALUES (?, ?, ?, '', ?, ?, 'todo', ?, ?, 'none', '[]', ?, ?, ?)`,
    ).run(
      user.id,
      id,
      parsedTodo.title,
      parsedTodo.area,
      parsedTodo.priority,
      parsedTodo.dueDate,
      parsedTodo.dueTime,
      parsedTodo.linkedTx ? JSON.stringify(parsedTodo.linkedTx) : null,
      now,
      now,
    );
    maybeAutoPushTaskToNotion(user.id, id);

    const taskObj = { id, ...parsedTodo };
    await sendTelegramMessage(
      msg.chat.id,
      `📌 <b>เพิ่มสิ่งที่ต้องทำแล้ว!</b>\n` +
        `งาน: <b>${parsedTodo.title}</b>\n` +
        `กำหนด: ${parsedTodo.dueDate}${parsedTodo.dueTime ? ` เวลา ${parsedTodo.dueTime}` : ''}` +
        (parsedTodo.linkedTx ? `\nเชื่อมยอดเงิน: <b>${fmtMoney(parsedTodo.linkedTx.amount)}</b>` : ''),
      { reply_markup: taskInlineKeyboard(taskObj) },
    );
    return;
  }

  // Life OS: /tasks (list pending tasks with interactive buttons)
  if (/^\/(?:tasks|todos|รายการงาน)\b/i.test(text)) {
    const pending = db
      .prepare("SELECT * FROM life_tasks WHERE user_id = ? AND deleted_at IS NULL AND status != 'done' ORDER BY COALESCE(due_date, '9999-12-31') ASC LIMIT 8")
      .all(user.id);
    if (pending.length === 0) {
      await sendTelegramMessage(msg.chat.id, '🎉 <b>ไม่มีงานค้างในขณะนี้!</b> พิมพ์ <code>/todo ชื่องาน</code> เพื่อเพิ่มงานใหม่ได้เลยครับ');
      return;
    }
    for (const r of pending) {
      const ltx = r.linked_tx_json ? JSON.parse(r.linked_tx_json) : null;
      await sendTelegramMessage(
        msg.chat.id,
        `${r.priority === 'urgent' ? '🔥' : '📌'} <b>${r.title}</b>` +
          (r.due_date ? `\n📅 กำหนด: ${r.due_date}${r.due_time ? ` ${r.due_time}` : ''}` : '') +
          (ltx?.amount > 0 ? ` · 💰 ${fmtMoney(ltx.amount)}` : ''),
        { reply_markup: taskInlineKeyboard({ id: r.id, linkedTx: ltx, linkedTxId: r.linked_tx_id }) },
      );
    }
    return;
  }

  // Life OS: /habit (check off daily habits)
  if (/^\/(?:habit|habits|กิจวัตร)\b/i.test(text)) {
    const habits = db
      .prepare('SELECT * FROM life_habits WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 10')
      .all(user.id);
    if (habits.length === 0) {
      await sendTelegramMessage(msg.chat.id, '✨ ยังไม่มีกิจวัตรประจำวัน — สามารถเพิ่มได้ในแท็บ <b>ชีวิต</b> บนแอปครับ', replyMarkup ? { reply_markup: replyMarkup } : {});
      return;
    }
    const { today } = bangkokNowParts();
    for (const h of habits) {
      const doneToday = JSON.parse(h.completed_dates_json || '[]').includes(today);
      await sendTelegramMessage(
        msg.chat.id,
        `${doneToday ? '✅' : '⭕'} <b>${h.title}</b> (${doneToday ? 'เช็กชื่อวันนี้แล้ว' : 'ยังไม่ได้เช็กวันนี้'})`,
        doneToday
          ? {}
          : { inline_keyboard: [[{ text: '☑️ เช็กชื่อวันนี้', callback_data: `habit_done:${h.id}` }]] }
            ? { reply_markup: { inline_keyboard: [[{ text: '☑️ เช็กชื่อวันนี้', callback_data: `habit_done:${h.id}` }]] } }
            : {},
      );
    }
    return;
  }

  // Download attached real photo/slip if present
  const photoRes = hasPhoto ? await downloadAndSaveTelegramPhoto(user.id, msg) : null;
  const slipId = photoRes?.slipId || null;
  const slipHash = photoRes?.slipHash || null;

  const discardSavedSlip = () => {
    if (!photoRes?.slipId) return;
    try {
      db.prepare('DELETE FROM slips WHERE user_id = ? AND id = ?').run(user.id, photoRes.slipId);
      if (photoRes.absFilePath && fs.existsSync(photoRes.absFilePath)) fs.unlinkSync(photoRes.absFilePath);
    } catch {
      /* ignore */
    }
  };

  // 1. Explicit slash command (/out 150 ..., /in 5000 ...) OR natural photo caption ("85 ข้าวมันไก่", "+5000 ขายของ")
  const quickMatch =
    text.match(/^\/(in|out|รับ|จ่าย)\s+([\d,.]+)(?:\s+(.+))?$/i) ||
    (hasPhoto ? text.match(/^(\+|รับ|จ่าย|-)?\s*([\d,]+(?:\.\d{1,2})?)(?:\s*(?:บาท|บ\.|thb))?(?:\s+(.+))?$/i) : null);

  if (quickMatch) {
    if (slipHash) {
      const dupHash = db
        .prepare('SELECT id, note, amount FROM transactions WHERE user_id = ? AND deleted_at IS NULL AND slip_hash = ? LIMIT 1')
        .get(user.id, slipHash);
      if (dupHash) {
        discardSavedSlip();
        await sendTelegramMessage(
          msg.chat.id,
          `⚠️ <b>ข้ามสลิปซ้ำอัตโนมัติ</b>\nรูปนี้เคยบันทึกไปแล้ว (${dupHash.note || fmtMoney(dupHash.amount)})`,
          replyMarkup ? { reply_markup: replyMarkup } : {},
        );
        return;
      }
    }

    const prefix = (quickMatch[1] || '').toLowerCase();
    const isIncome = prefix === 'in' || prefix === 'รับ' || prefix === '+';
    const amt = roundAmount(parseFloat(quickMatch[2].replace(/,/g, '')), 'THB');
    const note = (quickMatch[3] || '').trim();
    if (!(amt > 0)) {
      await sendTelegramMessage(msg.chat.id, 'กรุณาระบุจำนวนเงินที่มากกว่า 0 เช่น <code>/out 150 กาแฟ</code>');
      return;
    }

    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    const parsedHint = note ? parseBankNotification(`${amt} บาท ${note}`) : null;
    const catId = isIncome ? 'inc-other' : parsedHint?.categoryId || 'exp-other';
    const walletRow =
      db.prepare('SELECT id FROM wallets WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 1').get(user.id) ||
      { id: 'w-cash-default' };

    const detectedMerch = detectMerchantCode(note);
    db.prepare(
      `INSERT INTO transactions (
         user_id, id, type, amount, currency, fx_rate, amount_thb,
         category_id, wallet_id, channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, tags_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'THB', 1, ?, ?, ?, 'CASH', ?, ?, '', ?, ?, ?, '[]', ?, ?)`,
    ).run(user.id, txId, isIncome ? 'income' : 'expense', amt, amt, catId, walletRow.id, detectedMerch || null, now, note, slipId, slipHash, now, now);

    recordTxHistory(user.id, txId, 'create', slipId ? 'บันทึกพร้อมรูปจริงผ่าน Telegram Bot' : 'บันทึกด่วนผ่าน Telegram Bot', {
      type: isIncome ? 'income' : 'expense',
      amount: amt,
      note,
      slipId,
    });

    const merchLabel = detectedMerch ? ` · แบรนด์: <b>${merchantNameByCode(detectedMerch)}</b>` : '';
    const photoLabel = slipId ? '\n📸 <i>แนบรูปจริงประจำรายการแล้ว</i>' : '';
    await sendTelegramMessage(
      msg.chat.id,
      `✅ บันทึก${isIncome ? 'รายรับ' : 'รายจ่าย'} <b>${fmtMoney(amt)}</b> ${note ? `(${note})` : ''}${merchLabel}${photoLabel}\n\n` +
        buildUserSummaryText(user.id),
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
    return;
  }

  // 2. Auto-parse forwarded/pasted Thai bank & LINE notifications (text or photo caption)
  const parsed = text ? parseBankNotification(text) : null;
  if (parsed) {
    const userRow = db.prepare('SELECT settings_json, usdt_rate FROM users WHERE id = ?').get(user.id);
    const settings = JSON.parse(userRow?.settings_json || '{}');
    const fxRates = { USDT: Number(userRow?.usdt_rate || 34.5), ...(settings.fxRates || {}) };
    const rate = parsed.currency === 'THB' ? 1 : Number(fxRates[parsed.currency] || 0);
    const amtThb = parsed.currency === 'THB' ? parsed.amount : rate > 0 ? roundAmount(parsed.amount * rate, 'THB') : null;

    const walletRow =
      db.prepare('SELECT id FROM wallets WHERE user_id = ? AND provider_code = ? AND deleted_at IS NULL LIMIT 1').get(user.id, parsed.providerCode) ||
      db.prepare('SELECT id FROM wallets WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 1').get(user.id) ||
      { id: 'w-cash-default' };

    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO transactions (
         user_id, id, type, amount, currency, fx_rate, amount_thb,
         category_id, wallet_id, channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, tags_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'BANK', ?, ?, '', ?, ?, ?, '[]', ?, ?)`,
    ).run(
      user.id,
      txId,
      parsed.type,
      parsed.amount,
      parsed.currency,
      rate,
      amtThb,
      parsed.categoryId,
      walletRow.id,
      parsed.merchantCode || null,
      now,
      parsed.note,
      slipId,
      slipHash,
      now,
      now,
    );

    recordTxHistory(user.id, txId, 'create', `บันทึกอัตโนมัติจากข้อความแจ้งเตือน (${parsed.providerCode})`, { ...parsed, slipId });
    await sendTelegramMessage(
      msg.chat.id,
      `🤖 <b>ตรวจพบแจ้งเตือน ${parsed.providerCode} — บันทึกอัตโนมัติสำเร็จ!</b>\n` +
        `ประเภท: ${parsed.type === 'income' ? 'รายรับ' : 'รายจ่าย'}\n` +
        `ยอดเงิน: <b>${parsed.amount} ${parsed.currency}</b>${amtThb == null ? ' <i>(ยังไม่ได้ตั้งเรท — ไม่นับรวมในยอดบาท)</i>' : ''}\n` +
        `รายการ: ${parsed.note}` +
        (parsed.merchantCode ? `\nแบรนด์: <b>${merchantNameByCode(parsed.merchantCode)}</b>` : '') +
        (slipId ? '\n📸 <i>แนบรูปสลิปจริงเข้ากับรายการแล้ว</i>' : ''),
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
    return;
  }

  // 3. Smart Auto-Slip & Receipt Reader when photo is sent with NO amount in caption!
  if (hasPhoto && photoRes?.imgBuf) {
    const boot = getUserBootstrap(user.id);
    const activeTransactions = boot.transactions.filter((t) => !t.deletedAt);
    const analyzed = await analyzeSlipBuffer(photoRes.imgBuf, {
      settings: boot.settings,
      wallets: boot.wallets,
      counterpartyRules: boot.counterpartyRules,
      activeTransactions,
      user,
    });

    if (analyzed.duplicate) {
      discardSavedSlip();
      await sendTelegramMessage(
        msg.chat.id,
        `⚠️ <b>ข้ามสลิปซ้ำอัตโนมัติ</b>\n${analyzed.duplicateReason || 'สลิปหรือเลขอ้างอิงนี้มีในระบบแล้ว'}`,
        replyMarkup ? { reply_markup: replyMarkup } : {},
      );
      return;
    }

    if (analyzed.amount > 0) {
      const cur = analyzed.currency || 'THB';
      const fxRates = { USDT: Number(boot.usdtRate || 34.5), ...(boot.settings?.fxRates || {}) };
      const fx = cur === 'THB' ? 1 : Number(fxRates[cur] || 0);
      const amt = roundAmount(analyzed.amount, cur === 'USDT' ? 'USDT' : 'THB');
      const amtThb = cur === 'THB' ? amt : fx > 0 ? roundAmount(amt * fx, 'THB') : null;
      const walletId = analyzed.walletId || boot.wallets.find((w) => !w.deletedAt)?.id || 'w-cash-default';
      const toWalletId = analyzed.type === 'transfer' ? analyzed.toWalletId : null;
      const toAmount = analyzed.type === 'transfer' ? amt : null;
      const fee = analyzed.type === 'transfer' ? roundAmount(analyzed.fee || 0, cur) : 0;
      const noteFinal = [text, analyzed.note].filter(Boolean).join(' · ').slice(0, 400);
      const txId = crypto.randomUUID();
      const now = new Date().toISOString();
      const txIso = analyzed.date || now;
      const tagsArr = Array.isArray(analyzed.tags) ? analyzed.tags : [];

      db.prepare(
        `INSERT INTO transactions (
           user_id, id, type, amount, currency, fx_rate, amount_thb,
           category_id, wallet_id, to_wallet_id, to_amount, fee,
           channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, counterparty_name, tags_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        user.id,
        txId,
        analyzed.type,
        amt,
        cur,
        fx,
        amtThb,
        analyzed.type === 'transfer' ? 'transfer' : analyzed.categoryId || 'exp-other',
        walletId,
        toWalletId,
        toAmount,
        fee,
        analyzed.channel || 'BANK',
        analyzed.merchantCode || null,
        txIso,
        analyzed.reference || '',
        noteFinal,
        slipId,
        analyzed.slipHash || slipHash,
        analyzed.counterpartyName || null,
        JSON.stringify(tagsArr),
        now,
        now,
      );

      upsertCounterpartyRule(user.id, {
        type: analyzed.type,
        counterpartyName: analyzed.counterpartyName,
        note: noteFinal,
        categoryId: analyzed.categoryId,
        merchantCode: analyzed.merchantCode,
        tags: tagsArr,
      });

      recordTxHistory(user.id, txId, 'create', 'สแกนอ่านสลิปอัตโนมัติผ่าน Telegram Bot', {
        type: analyzed.type,
        amount: amt,
        currency: cur,
        reference: analyzed.reference,
        note: noteFinal,
        slipId,
      });

      const walMap = new Map(boot.wallets.map((w) => [w.id, w.name]));
      const catMap = new Map(boot.categories.map((c) => [c.id, c.name]));
      const typeLabel = analyzed.type === 'transfer' ? 'โอนระหว่างวอลเล็ท' : analyzed.type === 'income' ? 'รายรับ' : 'รายจ่าย';
      const walLabel =
        analyzed.type === 'transfer'
          ? `${walMap.get(walletId) || 'ต้นทาง'} → ${walMap.get(toWalletId) || 'ปลายทาง'}`
          : walMap.get(walletId) || 'บัญชี';

      await sendTelegramMessage(
        msg.chat.id,
        `🤖 <b>อ่านสลิปและบันทึกอัตโนมัติสำเร็จ!</b>\n` +
          `ประเภท: <b>${typeLabel}</b>\n` +
          `จำนวนเงิน: <b>${cur === 'THB' ? fmtMoney(amt) : `${amt} ${cur}`}</b>\n` +
          `บัญชี: ${walLabel}\n` +
          (analyzed.type !== 'transfer' ? `หมวดหมู่: ${catMap.get(analyzed.categoryId) || 'อื่นๆ'}${analyzed.matchedMemory ? ' <i>(จำผู้รับประจำ)</i>' : ''}\n` : '') +
          (analyzed.merchantCode ? `แบรนด์: <b>${merchantNameByCode(analyzed.merchantCode)}</b>\n` : '') +
          (noteFinal ? `รายการ: ${noteFinal}\n` : '') +
          (analyzed.reference ? `อ้างอิง: <code>#${analyzed.reference}</code>\n` : '') +
          `📸 <i>แนบรูปสลิปจริงเข้ากับรายการแล้ว</i>\n\n` +
          buildUserSummaryText(user.id),
        replyMarkup ? { reply_markup: replyMarkup } : {},
      );
      return;
    }
  }

  // 4. Natural 1-Line Quick Command (e.g. "กาแฟ 65 kbank", "+50000 เงินเดือน scb", "ซื้อเหรียญ 100 usdt")
  if (text && !text.startsWith('/')) {
    const boot = getUserBootstrap(user.id);
    const quick = parseQuickCommandLine(text, { wallets: boot.wallets, categories: boot.categories });
    if (quick) {
      const fxRates = { USDT: Number(boot.usdtRate || 34.5), ...(boot.settings?.fxRates || {}) };
      const fx = quick.currency === 'THB' ? 1 : Number(fxRates[quick.currency] || 34.5);
      const amt = roundAmount(quick.amount, quick.currency === 'USDT' ? 'USDT' : 'THB');
      const amtThb = quick.currency === 'THB' ? amt : roundAmount(amt * fx, 'THB');
      const walletId = quick.walletId || boot.wallets.find((w) => !w.deletedAt)?.id || 'w-cash-default';
      const walObj = boot.wallets.find((w) => w.id === walletId);
      const catObj = boot.categories.find((c) => c.id === quick.categoryId);
      const txId = crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO transactions (
           user_id, id, type, amount, currency, fx_rate, amount_thb,
           category_id, wallet_id, channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, tags_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, '["สั่งด่วน"]', ?, ?)`,
      ).run(
        user.id,
        txId,
        quick.type,
        amt,
        quick.currency,
        fx,
        amtThb,
        quick.categoryId,
        walletId,
        walObj?.group === 'crypto' ? 'USDT' : walObj?.group === 'ewallet' ? 'EWALLET' : walObj?.group === 'bank' ? 'BANK' : 'CASH',
        quick.merchantCode || null,
        now,
        quick.note,
        slipId,
        slipHash,
        now,
        now,
      );

      recordTxHistory(user.id, txId, 'create', 'บันทึกสั่งด่วน 1 บรรทัดผ่าน Telegram Bot', {
        type: quick.type,
        amount: amt,
        currency: quick.currency,
        walletId,
        note: quick.note,
      });

      const undoRows = [[{ text: '↩️ ยกเลิกรายการนี้ (Undo)', callback_data: `tx_undo:${txId}` }]];
      if (appUrl) undoRows.push([{ text: '💰 เปิด CE Money & Life OS', web_app: { url: appUrl } }]);

      await sendTelegramMessage(
        msg.chat.id,
        `⚡ <b>บันทึกด่วนสำเร็จ!</b>\n` +
          `ประเภท: <b>${quick.type === 'income' ? 'รายรับ (+)' : 'รายจ่าย (-)'}</b>\n` +
          `จำนวนเงิน: <b>${quick.currency === 'THB' ? fmtMoney(amt) : `${amt} ${quick.currency}`}</b>\n` +
          `หมวดหมู่: ${catObj?.name || 'อัตโนมัติ'} · บัญชี: <b>${walObj?.name || quick.walletName}</b>\n` +
          (quick.merchantCode ? `แบรนด์: <b>${merchantNameByCode(quick.merchantCode)}</b>\n` : '') +
          `รายการ: ${quick.note}` +
          (slipId ? '\n📸 <i>แนบรูปภาพจริงเข้ากับรายการแล้ว</i>' : ''),
        { reply_markup: { inline_keyboard: undoRows } },
      );
      return;
    }
  }

  // 5. Non-slip photo (e.g. food/item photo without receipt text) — guide user to add quick caption
  if (hasPhoto) {
    discardSavedSlip();
    await sendTelegramMessage(
      msg.chat.id,
      `📸 <b>ไม่พบตัวเลขยอดเงินบนรูปภาพนี้</b>\n` +
        `หากเป็นรูปถ่ายสิ่งของ/อาหาร สามารถส่งพร้อมพิมพ์ยอดใน Caption ได้เลยครับ:\n` +
        `• <code>85 ข้าวมันไก่พิเศษ</code>\n` +
        `• <code>+5000 ลูกค้าโอนค่าสินค้า</code>`,
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
  }
}

function bangkokNowParts() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    today: `${map.year}-${map.month}-${map.day}`,
    hour: Number(map.hour === '24' ? 0 : map.hour),
  };
}

/** Execute recurring rules & daily summary digest (callable by Vercel Cron OR 60s timer). */
export async function runSchedulerTick({ fromCron = false } = {}) {
  let processedRecurring = 0;
  let sentSummaries = 0;
  try {
    const users = db.prepare('SELECT id, telegram_id, bot_prefs_json FROM users').all();
    const { today, hour: curHour } = bangkokNowParts();

    for (const u of users) {
      const created = processDueRecurring(u.id);
      processedRecurring += created.length;
      let prefs = { ...DEFAULT_BOT_PREFS };
      try {
        prefs = { ...prefs, ...JSON.parse(u.bot_prefs_json || '{}') };
      } catch {
        /* ignore */
      }

      if (created.length > 0 && u.telegram_id && prefs.recurringAlerts && process.env.BOT_TOKEN) {
        for (const item of created) {
          await sendTelegramMessage(
            u.telegram_id,
            `🔁 <b>บันทึกรายการประจำอัตโนมัติ</b>\n${item.rule.note || 'รายการประจำ'}: <b>${item.rule.amount} ${item.rule.currency}</b> (${item.runDate})`,
          );
        }
      }

      // Send due-today Life Task alerts with 1-tap inline buttons
      if (process.env.BOT_TOKEN && u.telegram_id) {
        const dueTasks = db
          .prepare(
            `SELECT * FROM life_tasks
             WHERE user_id = ? AND deleted_at IS NULL AND status != 'done' AND due_date <= ? AND (reminded_at IS NULL OR substr(reminded_at, 1, 10) != ?)
             LIMIT 5`,
          )
          .all(u.id, today, today);
        const nowIso = new Date().toISOString();
        for (const dt of dueTasks) {
          let ltx = null;
          try { ltx = dt.linked_tx_json ? JSON.parse(dt.linked_tx_json) : null; } catch { ltx = null; }
          const sentTask = await sendTelegramMessage(
            u.telegram_id,
            `⏰ <b>แจ้งเตือนสิ่งที่ต้องทำวันนี้!</b>\n` +
              `📌 <b>${dt.title}</b>` +
              (dt.due_time ? ` (เวลา ${dt.due_time})` : '') +
              (ltx?.amount > 0 ? `\n💰 ยอดที่เชื่อมไว้: <b>${fmtMoney(ltx.amount)}</b>` : ''),
            { reply_markup: taskInlineKeyboard({ id: dt.id, linkedTx: ltx, linkedTxId: dt.linked_tx_id }) },
          );
          if (sentTask.ok) {
            db.prepare('UPDATE life_tasks SET reminded_at = ? WHERE user_id = ? AND id = ?').run(nowIso, u.id, dt.id);
          }
        }
      }

      const hourMatches = fromCron || curHour === Number(prefs.dailyHour ?? 20);
      if (process.env.BOT_TOKEN && u.telegram_id && prefs.dailySummary && hourMatches && prefs.lastDailyDate !== today) {
        const sent = await sendTelegramMessage(u.telegram_id, `🌙 <b>สรุปรายวันประจำวันที่ ${today}</b>\n\n` + buildUserSummaryText(u.id));
        if (sent.ok) {
          prefs.lastDailyDate = today;
          db.prepare('UPDATE users SET bot_prefs_json = ? WHERE id = ?').run(JSON.stringify(prefs), u.id);
          sentSummaries++;
        }
      }
    }
  } catch (err) {
    logger.warn(`Scheduler tick warning: ${err.message}`);
  }
  return { processedRecurring, sentSummaries };
}

/** Register Telegram Webhook + Menu Button + Bot Commands automatically for a public HTTPS origin. */
export async function registerTelegramWebhook(originOverride = '') {
  const base = telegramApiBase();
  if (!base) return { ok: false, error: 'BOT_TOKEN not configured' };

  const origin = (originOverride || resolvePublicOrigin()).trim().replace(/\/$/, '');
  if (!origin || !origin.startsWith('https://')) {
    return { ok: false, error: 'ต้องใช้ HTTPS URL สาธารณะสำหรับตั้งค่า Telegram Webhook' };
  }

  const webhookUrl = `${origin}/api/telegram/webhook`;
  const secretToken = getEffectiveWebhookSecret();

  try {
    const whRes = await fetch(`${base}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken || undefined,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false,
      }),
    });
    const whData = await whRes.json().catch(() => ({}));
    if (!whRes.ok || !whData.ok) {
      return { ok: false, error: whData.description || `setWebhook HTTP ${whRes.status}` };
    }

    // Best-effort: configure bot Menu Button ("CE Money") & "/" command menu
    await Promise.allSettled([
      fetch(`${base}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          menu_button: { type: 'web_app', text: 'CE Money', web_app: { url: `${origin}/` } },
        }),
      }),
      fetch(`${base}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'start', description: 'เปิดแอป CE Money & Life OS และวิธีใช้งาน' },
            { command: 'todo', description: 'เพิ่มสิ่งที่ต้องทำ เช่น /todo จ่ายค่าไฟพรุ่งนี้ 2450 บาท' },
            { command: 'tasks', description: 'ดูรายการสิ่งที่ต้องทำและกดติ๊กเสร็จจากในแชท' },
            { command: 'habit', description: 'เช็กชื่อกิจวัตรประจำวัน' },
            { command: 'summary', description: 'ดูยอดรวมทุกวอลเล็ทและสรุปเดือนนี้' },
            { command: 'out', description: 'บันทึกรายจ่ายด่วน เช่น /out 120 ข้าวเที่ยง' },
            { command: 'in', description: 'บันทึกรายรับด่วน เช่น /in 5000 ขายของ' },
          ],
        }),
      }),
    ]);

    const status = await getTelegramWebhookStatus();
    return { ok: true, webhookUrl, ...status };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function getTelegramWebhookStatus() {
  const base = telegramApiBase();
  const publicOrigin = resolvePublicOrigin();
  if (!base) {
    return { configured: false, botUsername: null, webhookUrl: null, pendingUpdateCount: 0, publicOrigin };
  }
  try {
    const [meRes, infoRes] = await Promise.all([fetch(`${base}/getMe`), fetch(`${base}/getWebhookInfo`)]);
    const me = await meRes.json().catch(() => ({}));
    const info = await infoRes.json().catch(() => ({}));
    return {
      configured: true,
      botUsername: me?.result?.username || null,
      botFirstName: me?.result?.first_name || null,
      webhookUrl: info?.result?.url || null,
      pendingUpdateCount: info?.result?.pending_update_count || 0,
      lastErrorMessage: info?.result?.last_error_message || null,
      publicOrigin,
    };
  } catch {
    return { configured: true, botUsername: null, webhookUrl: null, pendingUpdateCount: 0, publicOrigin };
  }
}

let vercelAutoRegistered = false;
export async function ensureVercelWebhookRegistered() {
  if (vercelAutoRegistered) return;
  if (!process.env.VERCEL || !process.env.BOT_TOKEN) return;
  const prodOrigin = (
    process.env.PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  )
    .trim()
    .replace(/\/$/, '');
  if (!prodOrigin.startsWith('https://')) return;
  vercelAutoRegistered = true;
  try {
    const info = await getTelegramWebhookStatus();
    const expected = `${prodOrigin}/api/telegram/webhook`;
    if (info.webhookUrl !== expected) {
      await registerTelegramWebhook(prodOrigin);
      logger.info(`Auto-registered Telegram Webhook on Vercel -> ${expected}`);
    }
  } catch {
    /* non-fatal */
  }
}

let schedulerStarted = false;

/** Start background scheduler for recurring rules & daily Telegram digest + optional polling. */
export function startBotAndScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setInterval(() => {
    runSchedulerTick({ fromCron: false });
  }, 60 * 1000).unref();

  if (!process.env.BOT_TOKEN) {
    logger.info('Telegram Bot idle: set BOT_TOKEN env variable to enable Telegram alerts & commands');
    return;
  }

  if (process.env.BOT_POLLING === 'true') {
    let offset = 0;
    const poll = async () => {
      const base = telegramApiBase();
      if (!base) return;
      try {
        const res = await fetch(`${base}/getUpdates?timeout=20&offset=${offset}`);
        const data = await res.json().catch(() => ({}));
        if (data?.ok && Array.isArray(data.result)) {
          for (const upd of data.result) {
            offset = upd.update_id + 1;
            await handleTelegramUpdate(upd);
          }
        }
      } catch {
        /* retry next cycle */
      }
      setTimeout(poll, 3000).unref();
    };
    poll();
    logger.info('Telegram Bot polling active');
  } else {
    logger.info('Telegram Bot configured (ready for outbound notifications & /api/telegram/webhook)');
  }
}
