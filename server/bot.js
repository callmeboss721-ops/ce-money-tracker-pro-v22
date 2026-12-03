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
import { analyzeSlipBuffer } from './serverSlipVision.js';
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

  return (
    `<b>📊 สรุปการเงิน CE Money Tracker Pro</b>\n` +
    `ยอดรวมทุกวอลเล็ท: <b>${totalThb < 0 ? '-' : ''}${fmtMoney(totalThb)}</b>\n` +
    `รายรับเดือนนี้: <b>+ ${fmtMoney(monthInc)}</b>\n` +
    `รายจ่ายเดือนนี้: <b>- ${fmtMoney(monthExp)}</b>\n` +
    `คงเหลือสุทธิเดือนนี้: <b>${monthInc - monthExp < 0 ? '-' : '+ '}${fmtMoney(monthInc - monthExp)}</b>`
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

/** Handle incoming Telegram update (from webhook or polling). */
export async function handleTelegramUpdate(update) {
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
    ? { inline_keyboard: [[{ text: '💰 เปิด CE Money Tracker Pro', web_app: { url: appUrl } }]] }
    : undefined;

  if (text.startsWith('/start') || text.startsWith('/help')) {
    await sendTelegramMessage(
      msg.chat.id,
      `<b>ยินดีต้อนรับสู่ CE Money Tracker Pro</b> ✨\n\n` +
        `คำสั่งด่วนผ่านแชท (ทำงานตลอด 24 ชม.):\n` +
        `• <code>/summary</code> — ดูยอดคงเหลือและสรุปเดือนนี้\n` +
        `• <b>ส่งรูปสลิปโอนเงิน/ใบเสร็จได้เลย (ไม่ต้องพิมพ์ข้อความก็ได้!)</b> — ระบบอ่านยอด ธนาคาร เลขอ้างอิง แยกรายจ่าย/รายรับ/โอนเอง และกันสลิปซ้ำให้อัตโนมัติ\n` +
        `• <b>ส่งรูปถ่ายของจริงพร้อมพิมพ์ยอด</b> เช่น <code>85 ข้าวมันไก่</code> หรือ <code>+5000 ขายของ</code> — บันทึกพร้อมแนบรูปจริงทันที\n` +
        `• <code>/out 120 กาแฟ Café Amazon</code> — บันทึกรายจ่ายด่วนพร้อมโลโก้แบรนด์จริง\n` +
        `• <code>/in 5000 ขายสินค้า</code> — บันทึกรายรับด่วน\n` +
        `• ส่งต่อข้อความแจ้งเตือนธนาคาร (K PLUS / SCB / MAKE / KTC / TrueMoney) เพื่อบันทึกอัตโนมัติ`,
      replyMarkup ? { reply_markup: replyMarkup } : {},
    );
    return;
  }

  if (text.startsWith('/summary')) {
    await sendTelegramMessage(msg.chat.id, buildUserSummaryText(user.id));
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

  // 4. Non-slip photo (e.g. food/item photo without receipt text) — guide user to add quick caption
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
        allowed_updates: ['message'],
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
            { command: 'start', description: 'เปิดแอป CE Money Tracker Pro และวิธีใช้งาน' },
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
