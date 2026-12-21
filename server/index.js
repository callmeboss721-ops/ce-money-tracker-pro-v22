import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { authenticateRequest, signSlipToken, verifySlipToken } from './auth.js';
import { detectMerchantCode, merchantNameByCode } from '../src/lib/merchantRules.js';
import { fetchLiveMarketRatesTHB, sanitizeWalletCurrency } from '../src/lib/cryptoHub.js';
import {
  db,
  SLIPS_DIR,
  ensureUserSeeded,
  getUserBootstrap,
  sanitizeLast4,
  roundAmount,
  hashPin,
  verifyPinHash,
  recordTxHistory,
  processDueRecurring,
  upsertCounterpartyRule,
  deleteCounterpartyRule,
  DEFAULT_BOT_PREFS,
} from './db.js';
import { analyzeSlipBuffer, generateGeminiCfoInsight } from './serverSlipVision.js';
import {
  extractNotionId,
  getUserLifeSyncRow,
  saveUserLifeSyncRow,
  verifyCalendarFeedToken,
  generateLifeIcsFeed,
  createNotionDatabaseOnPage,
  syncTasksWithNotion,
  maybeAutoPushTaskToNotion,
} from './lifeSync.js';
import {
  startBotAndScheduler,
  handleTelegramUpdate,
  sendTelegramMessage,
  buildUserSummaryText,
  maybeSendBudgetTelegramAlert,
  getEffectiveWebhookSecret,
  registerTelegramWebhook,
  getTelegramWebhookStatus,
  ensureVercelWebhookRegistered,
  runSchedulerTick,
} from './bot.js';
import { isCloudConfigured, hydrateFromCloud, flushToCloud } from './cloudStore.js';
import {
  captureDailySnapshotForUser,
  listDailySnapshotsForUser,
  runDailySnapshotsCron,
} from './dailySnapshots.js';
import { logger } from './logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 4173);
const MAX_SLIP_BYTES = 5 * 1024 * 1024;
const MAX_JSON_BYTES = 2 * 1024 * 1024;

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// PIN brute-force rate limiter (per userId)
const pinAttempts = new Map(); // userId -> { count, resetAt }
function checkPinRateLimit(userId) {
  const now = Date.now();
  const rec = pinAttempts.get(userId);
  if (!rec || now > rec.resetAt) {
    pinAttempts.set(userId, { count: 0, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  return rec.count < 5;
}
function recordPinFailure(userId) {
  const now = Date.now();
  const rec = pinAttempts.get(userId) || { count: 0, resetAt: now + 5 * 60 * 1000 };
  rec.count += 1;
  pinAttempts.set(userId, rec);
}
function clearPinFailures(userId) {
  pinAttempts.delete(userId);
}

// Cached live THB/USDT rate (5 min TTL)
let cachedLiveRate = { rate: null, fetchedAt: 0 };
async function fetchLiveUsdtThbRate() {
  const now = Date.now();
  if (cachedLiveRate.rate && now - cachedLiveRate.fetchedAt < 5 * 60 * 1000) {
    return cachedLiveRate.rate;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2200);
    const res = await fetch('https://api.bitkub.com/api/market/ticker?sym=THB_USDT', { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const last = Number(data?.THB_USDT?.last);
      if (last > 10 && last < 200) {
        cachedLiveRate = { rate: roundAmount(last, 'THB'), fetchedAt: now };
        return cachedLiveRate.rate;
      }
    }
  } catch {
    /* network restricted or offline — graceful fallback */
  }
  return null;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readBuffer(req, maxBytes) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) return Promise.reject(Object.assign(new Error('ไฟล์มีขนาดเกินกำหนด'), { status: 413 }));
      return Promise.resolve(req.body);
    }
    if (typeof req.body === 'string') {
      const b = Buffer.from(req.body, 'utf8');
      if (b.length > maxBytes) return Promise.reject(Object.assign(new Error('ไฟล์มีขนาดเกินกำหนด'), { status: 413 }));
      return Promise.resolve(b);
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error('ไฟล์มีขนาดเกินกำหนด'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const buf = await readBuffer(req, MAX_JSON_BYTES);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw Object.assign(new Error('รูปแบบ JSON ไม่ถูกต้อง'), { status: 400 });
  }
}

function detectImageMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function uid() {
  return crypto.randomUUID();
}

function safeUserDir(userId) {
  const safe = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(SLIPS_DIR, safe);
  fs.mkdirSync(dir, { recursive: true });
  return { safe, dir };
}

function csvCell(val) {
  let s = val == null ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  // Public Health & Bot Status endpoint (safe metadata only — zero secrets exposed)
  if (pathname === '/api/health' && req.method === 'GET') {
    await ensureVercelWebhookRegistered();
    const botStatus = process.env.BOT_TOKEN ? await getTelegramWebhookStatus() : { configured: false };
    return sendJson(res, 200, {
      ok: true,
      serverless: Boolean(process.env.VERCEL),
      cloudStorage: isCloudConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      base44Configured: Boolean(process.env.BASE44_APP_ID || process.env.VITE_BASE44_APP_ID),
      botConfigured: Boolean(process.env.BOT_TOKEN),
      botUsername: botStatus.botUsername || null,
      webhookUrl: botStatus.webhookUrl || null,
    });
  }

  // Vercel Cron endpoint for recurring rules, daily Neon Financial Snapshots, Base44 sync & 20:00 Bangkok Telegram digest
  if (pathname === '/api/cron/daily' && (req.method === 'GET' || req.method === 'POST')) {
    if (process.env.CRON_SECRET) {
      const authHdr = String(req.headers['authorization'] || '');
      const expected = `Bearer ${process.env.CRON_SECRET}`;
      const a = Buffer.from(authHdr);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return sendJson(res, 401, { error: 'Unauthorized cron request' });
      }
    }
    const result = await runSchedulerTick({ fromCron: true });
    const snapResult = await runDailySnapshotsCron();
    await flushToCloud(db);
    return sendJson(res, 200, { ok: true, ...result, ...snapResult });
  }

  // Phase 4: Telegram Webhook endpoint (authenticated via secret token header)
  if (pathname === '/api/telegram/webhook' && req.method === 'POST') {
    if (!process.env.BOT_TOKEN) return sendJson(res, 503, { error: 'BOT_TOKEN not configured' });
    const requiredSecret = process.env.WEBHOOK_SECRET || (process.env.VERCEL ? getEffectiveWebhookSecret() : '');
    if (requiredSecret) {
      const got = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      const a = Buffer.from(got);
      const b = Buffer.from(String(requiredSecret));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return sendJson(res, 401, { error: 'Invalid webhook secret' });
      }
    }
    const update = await readJson(req);
    await handleTelegramUpdate(update);
    await flushToCloud(db);
    return sendJson(res, 200, { ok: true });
  }

  // Private slip stream: GET /api/slips/:id (owner auth OR short-lived HMAC token)
  const slipMatch = pathname.match(/^\/api\/slips\/([a-zA-Z0-9_-]+)(\/sign)?$/);
  if (slipMatch && req.method === 'GET' && !slipMatch[2]) {
    const slipId = slipMatch[1];
    let authedUserId = null;

    const qUid = url.searchParams.get('uid');
    const qTok = url.searchParams.get('token');
    if (qUid && qTok && verifySlipToken(qTok, qUid, slipId)) {
      authedUserId = qUid;
    } else {
      const auth = authenticateRequest(req, res);
      if (!auth.ok) return sendJson(res, auth.status || 401, { error: auth.error });
      authedUserId = auth.user.id;
    }

    const row = db
      .prepare('SELECT mime_type, size_bytes, rel_path, data_b64 FROM slips WHERE user_id = ? AND id = ?')
      .get(authedUserId, slipId);
    if (!row) return sendJson(res, 404, { error: 'ไม่พบไฟล์สลิปหรือไม่มีสิทธิ์เข้าถึง' });

    const absPath = path.resolve(SLIPS_DIR, row.rel_path);
    if (absPath.startsWith(SLIPS_DIR + path.sep) && fs.existsSync(absPath)) {
      res.writeHead(200, {
        'Content-Type': row.mime_type,
        'Content-Length': row.size_bytes,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(absPath).pipe(res);
      return;
    }

    if (row.data_b64) {
      const buf = Buffer.from(row.data_b64, 'base64');
      res.writeHead(200, {
        'Content-Type': row.mime_type,
        'Content-Length': buf.length,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buf);
      return;
    }

    return sendJson(res, 404, { error: 'ไม่พบไฟล์สลิป' });
  }

  // Live Subscribed Calendar (.ics) feed for Apple Calendar (iPhone/Mac), Google Calendar & Outlook
  if (pathname === '/api/life/calendar.ics' && (req.method === 'GET' || req.method === 'HEAD')) {
    const qUid = url.searchParams.get('uid');
    const qTok = url.searchParams.get('token');
    let targetUid = null;
    if (qUid && qTok && verifyCalendarFeedToken(qUid, qTok)) {
      targetUid = qUid;
    } else {
      const authCal = authenticateRequest(req, res);
      if (!authCal.ok) return sendJson(res, 401, { error: 'Invalid calendar token' });
      targetUid = authCal.user.id;
    }
    const ics = generateLifeIcsFeed(targetUid);
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="ce-life-tasks.ics"',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? '' : ics);
    return;
  }

  // Every other API endpoint MUST pass authenticateRequest
  const auth = authenticateRequest(req, res);
  if (!auth.ok) {
    logger.warn(`Unauthorized ${req.method} ${pathname}: ${auth.error}`);
    return sendJson(res, auth.status || 401, { error: auth.error });
  }
  const user = auth.user;
  ensureUserSeeded(user);

  // Sign short-lived private slip URL
  if (slipMatch && slipMatch[2] === '/sign' && req.method === 'POST') {
    const slipId = slipMatch[1];
    const exists = db.prepare('SELECT id FROM slips WHERE user_id = ? AND id = ?').get(user.id, slipId);
    if (!exists) return sendJson(res, 404, { error: 'ไม่พบสลิป' });
    const token = signSlipToken(user.id, slipId, 180);
    return sendJson(res, 200, {
      url: `/api/slips/${encodeURIComponent(slipId)}?uid=${encodeURIComponent(user.id)}&token=${encodeURIComponent(token)}`,
    });
  }

  // GET /api/bootstrap (also runs any due recurring rules!)
  if (pathname === '/api/bootstrap' && req.method === 'GET') {
    processDueRecurring(user.id);
    return sendJson(res, 200, { user, ...getUserBootstrap(user.id) });
  }

  // Phase 2: GET & PUT /api/rate (USDT/THB exchange rate)
  if (pathname === '/api/rate' && req.method === 'GET') {
    const live = await fetchLiveUsdtThbRate();
    const row = db.prepare('SELECT usdt_rate FROM users WHERE id = ?').get(user.id);
    const saved = Number(row?.usdt_rate || 34.5);
    const rate = live || saved;
    if (live) {
      db.prepare('UPDATE users SET usdt_rate = ? WHERE id = ?').run(live, user.id);
    }
    return sendJson(res, 200, { rate, source: live ? 'live' : 'saved', saved });
  }
  if (pathname === '/api/rate' && req.method === 'PUT') {
    const body = await readJson(req);
    const rate = roundAmount(body.rate, 'USDT');
    if (!(rate > 0 && rate < 1000)) return sendJson(res, 400, { error: 'เรทไม่ถูกต้อง' });
    db.prepare('UPDATE users SET usdt_rate = ?, updated_at = ? WHERE id = ?').run(rate, new Date().toISOString(), user.id);
    return sendJson(res, 200, { ok: true, rate });
  }

  // Live Multi-Coin & FX Market Rates (USDT, USDC, USD, BTC, ETH, SOL, BNB, XRP, TRX -> THB)
  if (pathname === '/api/crypto-rates' && req.method === 'GET') {
    const live = await fetchLiveMarketRatesTHB();
    const row = db.prepare('SELECT settings_json, usdt_rate FROM users WHERE id = ?').get(user.id);
    const curSettings = JSON.parse(row?.settings_json || '{}');
    if (live?.rates) {
      const nextFx = { ...(curSettings.fxRates || {}), ...live.rates };
      const nextUsdt = Number(live.rates.USDT || row?.usdt_rate || 34.5);
      const nextSettings = { ...curSettings, fxRates: nextFx, cryptoRatesUpdatedAt: live.updatedAt };
      db.prepare('UPDATE users SET settings_json = ?, usdt_rate = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(nextSettings),
        nextUsdt,
        live.updatedAt,
        user.id,
      );
      return sendJson(res, 200, { ok: true, rates: nextFx, usdtRate: nextUsdt, source: live.source, updatedAt: live.updatedAt });
    }
    return sendJson(res, 200, { ok: true, rates: curSettings.fxRates || {}, usdtRate: Number(row?.usdt_rate || 34.5), source: 'saved' });
  }

  // GET & POST /api/cloud/daily-snapshots — List or capture Neon Postgres + Base44 Daily Financial Snapshots
  if (pathname === '/api/cloud/daily-snapshots' && req.method === 'GET') {
    const limit = Number(url.searchParams.get('limit') || 14);
    const items = listDailySnapshotsForUser(user.id, limit);
    return sendJson(res, 200, {
      ok: true,
      cronScheduleUtc: '0 13 * * *',
      cronScheduleBangkok: '20:00 น. ทุกวัน',
      cloudStorage: isCloudConfigured(),
      items,
    });
  }

  if (pathname === '/api/cloud/daily-snapshots' && req.method === 'POST') {
    const captured = await captureDailySnapshotForUser(user.id, { source: 'manual', syncBase44: true });
    await flushToCloud(db);
    const items = listDailySnapshotsForUser(user.id, 14);
    return sendJson(res, 200, { ok: true, captured, items });
  }

  // GET /api/cloud/base44-sync — Server-side Base44 3-Entity count check using Vercel BASE44_APP_ID & BASE44_USER_TOKEN
  if (pathname === '/api/cloud/base44-sync' && req.method === 'GET') {
    const boot = getUserBootstrap(user.id);
    const savedB44 = boot.settings?.cloudIntegrations?.base44 || {};
    const appId = String(url.searchParams.get('appId') || savedB44.appId || process.env.BASE44_APP_ID || process.env.VITE_BASE44_APP_ID || '').trim();
    const token = String(savedB44.token || process.env.BASE44_USER_TOKEN || '').trim() || undefined;
    const entityName = String(url.searchParams.get('entityName') || savedB44.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';
    if (!appId) {
      return sendJson(res, 400, { error: 'กรุณาใส่ Base44 App ID หรือตั้งค่า BASE44_APP_ID บน Vercel' });
    }
    try {
      const { createClient } = await import('@base44/sdk');
      const base44 = createClient({
        appId,
        ...(token ? { token } : {}),
        options: { onError: () => {} },
      });
      const [count, walletCount, txCount] = await Promise.all([
        base44.entities[entityName].count().catch(() => 0),
        base44.entities.Wallet.count().catch(() => 0),
        base44.entities.Transaction.count().catch(() => 0),
      ]);
      return sendJson(res, 200, { ok: true, appId, entityName, count, walletCount, txCount });
    } catch (err) {
      return sendJson(res, 502, { error: err?.message || 'ตรวจสอบ Base44 ไม่สำเร็จ' });
    }
  }

  // POST /api/cloud/base44-sync — Server-side Base44 3-Entity sync bridge using Vercel BASE44_APP_ID
  if (pathname === '/api/cloud/base44-sync' && req.method === 'POST') {
    const body = await readJson(req);
    const boot = getUserBootstrap(user.id);
    const savedB44 = boot.settings?.cloudIntegrations?.base44 || {};
    const appId = String(body.appId || savedB44.appId || process.env.BASE44_APP_ID || process.env.VITE_BASE44_APP_ID || '').trim();
    const token = String(body.token || savedB44.token || process.env.BASE44_USER_TOKEN || '').trim() || undefined;
    if (!appId) {
      return sendJson(res, 400, { error: 'กรุณาใส่ Base44 App ID หรือตั้งค่า BASE44_APP_ID บน Vercel' });
    }
    try {
      const { createClient } = await import('@base44/sdk');
      const base44 = createClient({
        appId,
        ...(token ? { token } : {}),
        options: { onError: () => {} },
      });
      const sp = body.summaryPayload || {};
      const syncedAtIso = new Date().toISOString();
      const walletRows = (sp.base44Entities?.wallets || []).slice(0, 500);
      const txRows = (sp.base44Entities?.transactions || []).slice(0, 500);

      let walletsSynced = 0;
      if (walletRows.length > 0 && base44.entities?.Wallet) {
        const up = await base44.entities.Wallet.upsert(
          walletRows.map((w) => ({ ...w, synced_at: syncedAtIso })),
          { key: 'wallet_id' },
        );
        walletsSynced = Number(up?.created || 0) + Number(up?.updated || 0) || walletRows.length;
      }

      let transactionsSynced = 0;
      if (txRows.length > 0 && base44.entities?.Transaction) {
        const up = await base44.entities.Transaction.upsert(
          txRows.map((t) => ({ ...t, synced_at: syncedAtIso })),
          { key: 'tx_id' },
        );
        transactionsSynced = Number(up?.created || 0) + Number(up?.updated || 0) || txRows.length;
      }

      const entityName = String(savedB44.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';
      const created = await base44.entities[entityName].create({
        title: `CE Snapshot ${syncedAtIso.slice(0, 10)}`,
        syncedAtIso,
        totalNetWorthTHB: Number(sp.totalNetWorthTHB || 0),
        monthIncomeTHB: Number(sp.monthIncomeTHB || 0),
        monthExpenseTHB: Number(sp.monthExpenseTHB || 0),
        walletsCount: Math.max(0, Math.trunc(Number(sp.walletsCount || 0))),
        transactionsCount: Math.max(0, Math.trunc(Number(sp.transactionsCount || 0))),
        payloadJson: JSON.stringify(sp.sanitizedSnapshot || {}).slice(0, 250000),
      });
      return sendJson(res, 200, {
        ok: true,
        id: created?.id || null,
        appId,
        entityName,
        walletsSynced,
        transactionsSynced,
        syncedAtIso,
      });
    } catch (err) {
      return sendJson(res, 502, { error: err?.message || 'เชื่อมต่อ Base44 ไม่สำเร็จ' });
    }
  }

  // POST /api/ai/cfo-insight — Stateful Gemini 4 Hydrogen CFO Advisor (with deterministic local CFO fallback)
  if (pathname === '/api/ai/cfo-insight' && req.method === 'POST') {
    const body = await readJson(req);
    const question = String(body.question || 'สรุปสุขภาพการเงินและงบประมาณเดือนนี้').trim().slice(0, 800);
    const previousInteractionId = body.previousInteractionId ? String(body.previousInteractionId).slice(0, 120) : null;
    const boot = getUserBootstrap(user.id);
    const apiKey = String(body.geminiApiKey || boot.settings?.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();

    const activeWallets = (boot.wallets || []).filter((w) => !w.deletedAt);
    const activeTx = (boot.transactions || []).filter((t) => !t.deletedAt);
    const activeBudgets = (boot.budgets || []).filter((b) => !b.deletedAt);
    const nowMonth = new Date().toISOString().slice(0, 7);

    let monthIncomeTHB = 0;
    let monthExpenseTHB = 0;
    for (const t of activeTx) {
      if (!String(t.date || '').startsWith(nowMonth)) continue;
      const val = Number(t.amountTHB ?? t.amount ?? 0);
      if (t.type === 'income') monthIncomeTHB += val;
      else if (t.type === 'expense') monthExpenseTHB += val;
    }
    const budgetTotalTHB =
      Number(boot.settings?.monthlySpendTarget) > 0
        ? Number(boot.settings.monthlySpendTarget)
        : activeBudgets.reduce((s, b) => s + Number(b.amount || 0), 0);
    const usedPct = budgetTotalTHB > 0 ? Math.round((monthExpenseTHB / budgetTotalTHB) * 100) : 0;

    const financialContext = {
      month: nowMonth,
      walletsCount: activeWallets.length,
      monthIncomeTHB: roundAmount(monthIncomeTHB, 'THB'),
      monthExpenseTHB: roundAmount(monthExpenseTHB, 'THB'),
      netCashflowTHB: roundAmount(monthIncomeTHB - monthExpenseTHB, 'THB'),
      monthlyBudgetCapTHB: roundAmount(budgetTotalTHB, 'THB'),
      budgetUsedPct: usedPct,
      pendingLifeTasks: (boot.lifeTasks || []).filter((t) => !t.deletedAt && t.status !== 'done').length,
      clientSummary: body.summaryContext && typeof body.summaryContext === 'object' ? body.summaryContext : undefined,
    };

    if (apiKey) {
      try {
        const aiRes = await generateGeminiCfoInsight({
          question,
          financialContext,
          previousInteractionId,
          apiKey,
        });
        if (aiRes) {
          return sendJson(res, 200, {
            ok: true,
            mode: 'gemini-4-hydrogen',
            reply: aiRes.reply,
            interactionId: aiRes.interactionId,
          });
        }
      } catch (err) {
        logger.warn(`Gemini 4 Hydrogen CFO insight fallback: ${err.message}`);
      }
    }

    const net = financialContext.netCashflowTHB;
    const remBudget = Math.max(0, roundAmount(budgetTotalTHB - monthExpenseTHB, 'THB'));
    const fallbackReply = [
      `สรุปภาพรวมเดือน ${nowMonth} (โหมดวิเคราะห์ในเครื่อง — ใส่ Gemini API Key เพื่อเปิดใช้งานโมเดล gemini-4-hydrogen เต็มรูปแบบ):`,
      `• รายรับเดือนนี้: ฿${financialContext.monthIncomeTHB.toLocaleString()} | รายจ่าย: ฿${financialContext.monthExpenseTHB.toLocaleString()} (สุทธิ ${net >= 0 ? '+' : ''}฿${net.toLocaleString()})`,
      budgetTotalTHB > 0
        ? `• เพดานงบรายเดือน: ใช้ไปแล้ว ${usedPct}% (คงเหลือใช้ได้ ฿${remBudget.toLocaleString()})`
        : `• เพดานงบรายเดือน: ยังไม่ได้กำหนด (แนะนำตั้งเพดานงบเพื่อคำนวณ Safe-to-Spend รายวัน)`,
      `• งานค้างในระบบจัดการชีวิต (Life OS): ${financialContext.pendingLifeTasks} รายการ`,
    ].join('\n');

    return sendJson(res, 200, {
      ok: true,
      mode: 'local-cfo-engine',
      reply: fallbackReply,
      interactionId: null,
    });
  }

  // POST /api/slips/analyze — Hybrid Slip & Receipt Auto-Reader (Mini-QR + Gemini Vision / Local Tesseract OCR)
  if (pathname === '/api/slips/analyze' && req.method === 'POST') {
    const ct = (req.headers['content-type'] || '').toLowerCase();
    let imgBuf;
    if (ct.startsWith('multipart/form-data')) {
      const raw = await readBuffer(req, MAX_SLIP_BYTES + 65536);
      const webRes = new Response(raw, { headers: { 'content-type': req.headers['content-type'] } });
      const form = await webRes.formData();
      const file = form.get('slip') || form.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') {
        return sendJson(res, 400, { error: 'ไม่พบไฟล์สลิป' });
      }
      imgBuf = Buffer.from(await file.arrayBuffer());
    } else {
      imgBuf = await readBuffer(req, MAX_SLIP_BYTES);
    }

    if (!imgBuf || imgBuf.length === 0) return sendJson(res, 400, { error: 'ไฟล์สลิปว่างเปล่า' });
    if (imgBuf.length > MAX_SLIP_BYTES) return sendJson(res, 413, { error: 'ไฟล์สลิปต้องมีขนาดไม่เกิน 5MB' });
    const mime = detectImageMime(imgBuf);
    if (!mime) return sendJson(res, 400, { error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น' });

    const boot = getUserBootstrap(user.id);
    const headerKey = String(req.headers['x-gemini-key'] || '').trim();
    const analyzed = await analyzeSlipBuffer(imgBuf, {
      settings: boot.settings,
      wallets: boot.wallets,
      counterpartyRules: boot.counterpartyRules,
      activeTransactions: boot.transactions.filter((t) => !t.deletedAt),
      user,
      geminiApiKey: headerKey,
    });
    return sendJson(res, 200, analyzed);
  }

  // POST /api/slips — upload private slip
  if (pathname === '/api/slips' && req.method === 'POST') {
    const ct = (req.headers['content-type'] || '').toLowerCase();
    let imgBuf;
    let origName = 'slip';

    if (ct.startsWith('multipart/form-data')) {
      const raw = await readBuffer(req, MAX_SLIP_BYTES + 65536);
      const webRes = new Response(raw, { headers: { 'content-type': req.headers['content-type'] } });
      const form = await webRes.formData();
      const file = form.get('slip') || form.get('file');
      if (!file || typeof file.arrayBuffer !== 'function') {
        return sendJson(res, 400, { error: 'ไม่พบไฟล์สลิป' });
      }
      origName = String(file.name || 'slip').slice(0, 120);
      imgBuf = Buffer.from(await file.arrayBuffer());
    } else {
      imgBuf = await readBuffer(req, MAX_SLIP_BYTES);
      if (req.headers['x-file-name']) {
        try {
          origName = decodeURIComponent(String(req.headers['x-file-name'])).slice(0, 120);
        } catch {
          origName = 'slip';
        }
      }
    }

    if (!imgBuf || imgBuf.length === 0) return sendJson(res, 400, { error: 'ไฟล์สลิปว่างเปล่า' });
    if (imgBuf.length > MAX_SLIP_BYTES) return sendJson(res, 413, { error: 'ไฟล์สลิปต้องมีขนาดไม่เกิน 5MB' });

    const mime = detectImageMime(imgBuf);
    if (!mime) return sendJson(res, 400, { error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น' });

    const slipId = uid();
    const slipHash = crypto.createHash('sha256').update(imgBuf).digest('hex');
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const { safe, dir } = safeUserDir(user.id);
    const filename = `${slipId}.${ext}`;
    fs.writeFileSync(path.join(dir, filename), imgBuf, { mode: 0o600 });

    const now = new Date().toISOString();
    const inlineB64 = imgBuf.length <= 2 * 1024 * 1024 ? imgBuf.toString('base64') : null;
    db.prepare(
      `INSERT INTO slips (user_id, id, mime_type, size_bytes, rel_path, orig_name, data_b64, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(user.id, slipId, mime, imgBuf.length, `${safe}/${filename}`, origName, inlineB64, now);

    return sendJson(res, 201, { id: slipId, slipHash, mimeType: mime, size: imgBuf.length });
  }

  // Transactions CRUD + Transfer + USDT + Tags + Audit History
  const txHistMatch = pathname.match(/^\/api\/transactions\/([a-zA-Z0-9_-]+)\/history$/);
  if (txHistMatch && req.method === 'GET') {
    const rows = db
      .prepare('SELECT id, action, summary, snapshot_json, changed_at FROM tx_history WHERE user_id = ? AND tx_id = ? ORDER BY changed_at DESC')
      .all(user.id, txHistMatch[1])
      .map((r) => ({ id: r.id, action: r.action, summary: r.summary, snapshot: JSON.parse(r.snapshot_json || '{}'), changedAt: r.changed_at }));
    return sendJson(res, 200, { history: rows });
  }

  const txIdMatch = pathname.match(/^\/api\/transactions\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/transactions' && req.method === 'POST') || (txIdMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = txIdMatch ? txIdMatch[1] : body.id || uid();
    const type = ['expense', 'income', 'transfer'].includes(body.type) ? body.type : 'expense';
    const rawCur = String(body.currency || 'THB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const currency = rawCur || 'THB';
    const amount = roundAmount(body.amount, currency === 'USDT' ? 'USDT' : 'THB');
    if (!(amount > 0)) return sendJson(res, 400, { error: 'จำนวนเงินต้องมากกว่า 0' });
    if (!body.walletId) return sendJson(res, 400, { error: 'กรุณาเลือกวอลเล็ท' });
    if (type === 'transfer') {
      if (!body.toWalletId || body.toWalletId === body.walletId) {
        return sendJson(res, 400, { error: 'กรุณาเลือกวอลเล็ทปลายทางที่ต่างจากต้นทาง' });
      }
    } else if (!body.categoryId) {
      return sendJson(res, 400, { error: 'กรุณาเลือกหมวดหมู่' });
    }

    let slipId = body.slipId || null;
    if (slipId) {
      const ownSlip = db.prepare('SELECT id FROM slips WHERE user_id = ? AND id = ?').get(user.id, slipId);
      if (!ownSlip) slipId = null;
    }

    const hasExplicitFx = body.fxRate != null && Number(body.fxRate) > 0;
    const fxRate = currency === 'THB' ? 1 : hasExplicitFx ? Number(body.fxRate) : 0;
    const amountThb =
      currency === 'THB'
        ? roundAmount(amount, 'THB')
        : fxRate > 0
          ? body.amountTHB != null
            ? roundAmount(body.amountTHB, 'THB')
            : roundAmount(amount * fxRate, 'THB')
          : null;
    const fee = type === 'transfer' ? Math.max(0, roundAmount(body.fee || 0, currency)) : 0;
    const toWalletId = type === 'transfer' ? String(body.toWalletId) : null;
    let toAmount = null;
    if (type === 'transfer') {
      const destWallet = db.prepare('SELECT currency FROM wallets WHERE user_id = ? AND id = ?').get(user.id, toWalletId);
      const destCur = destWallet?.currency || 'THB';
      if (body.toAmount != null && Number(body.toAmount) > 0) {
        toAmount = roundAmount(body.toAmount, destCur);
      } else if (currency === destCur) {
        toAmount = amount;
      } else if (currency === 'USDT' && destCur === 'THB') {
        toAmount = roundAmount(amount * fxRate, 'THB');
      } else {
        toAmount = roundAmount(amount / fxRate, 'USDT');
      }
    }

    const now = new Date().toISOString();
    const prev = db.prepare('SELECT * FROM transactions WHERE user_id = ? AND id = ?').get(user.id, id);
    const channel = ['BANK', 'TRUEMONEY', 'USDT', 'CASH'].includes(body.channel) ? body.channel : currency === 'USDT' ? 'USDT' : 'CASH';
    const merchantCode = body.merchantCode ? String(body.merchantCode).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : null;
    const slipHash = body.slipHash ? String(body.slipHash).replace(/[^a-fA-F0-9]/g, '').slice(0, 64) : prev?.slip_hash || null;
    const counterpartyName = body.counterpartyName ? String(body.counterpartyName).trim().slice(0, 120) : prev?.counterparty_name || null;
    const txDate = body.date ? new Date(body.date).toISOString() : now;
    const reference = String(body.reference || '').trim().slice(0, 160);
    const note = String(body.note || '').trim().slice(0, 500);
    const cleanTags = Array.isArray(body.tags)
      ? [...new Set(body.tags.map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean))].slice(0, 15)
      : [];
    const tagsJson = JSON.stringify(cleanTags);
    const catId = type === 'transfer' ? 'transfer' : String(body.categoryId);

    db.prepare(
      `INSERT INTO transactions (
         user_id, id, type, amount, currency, fx_rate, amount_thb,
         category_id, wallet_id, to_wallet_id, to_amount, fee,
         channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, counterparty_name, tags_json, deleted_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         type = excluded.type,
         amount = excluded.amount,
         currency = excluded.currency,
         fx_rate = excluded.fx_rate,
         amount_thb = excluded.amount_thb,
         category_id = excluded.category_id,
         wallet_id = excluded.wallet_id,
         to_wallet_id = excluded.to_wallet_id,
         to_amount = excluded.to_amount,
         fee = excluded.fee,
         channel = excluded.channel,
         merchant_code = excluded.merchant_code,
         tx_date = excluded.tx_date,
         reference = excluded.reference,
         note = excluded.note,
         slip_id = excluded.slip_id,
         slip_hash = excluded.slip_hash,
         counterparty_name = excluded.counterparty_name,
         tags_json = excluded.tags_json,
         deleted_at = NULL,
         updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      type,
      amount,
      currency,
      fxRate,
      amountThb,
      catId,
      body.walletId,
      toWalletId,
      toAmount,
      fee,
      channel,
      merchantCode,
      txDate,
      reference,
      note,
      slipId,
      slipHash,
      counterpartyName,
      tagsJson,
      prev?.created_at || now,
      now,
    );

    upsertCounterpartyRule(user.id, {
      type,
      counterpartyName,
      note,
      categoryId: catId,
      merchantCode,
      tags: cleanTags,
    });

    const action = prev ? 'update' : 'create';
    const summary = prev
      ? `แก้ไขยอดเป็น ${amount} ${currency}${note ? ` (${note})` : ''}`
      : `สร้างรายการ ${amount} ${currency}${note ? ` (${note})` : ''}`;
    recordTxHistory(user.id, id, action, summary, {
      type,
      amount,
      currency,
      fxRate,
      amountTHB: amountThb,
      categoryId: catId,
      walletId: body.walletId,
      toWalletId,
      toAmount,
      fee,
      date: txDate,
      reference,
      note,
      tags: cleanTags,
    });

    // Check budget & optionally send Phase 4 Telegram budget alert
    if (type === 'expense') {
      const bRow = db
        .prepare('SELECT id, amount FROM budgets WHERE user_id = ? AND category_id = ? AND deleted_at IS NULL')
        .get(user.id, catId);
      if (bRow && bRow.amount > 0) {
        const dt = new Date(txDate);
        const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const spentRow = db
          .prepare(
            `SELECT COALESCE(SUM(COALESCE(amount_thb, amount)), 0) AS total
             FROM transactions
             WHERE user_id = ? AND type = 'expense' AND category_id = ? AND deleted_at IS NULL AND substr(tx_date, 1, 7) = ?`,
          )
          .get(user.id, catId, ym);
        const spent = Number(spentRow?.total || 0);
        const pct = (spent / bRow.amount) * 100;
        const level = pct >= 100 ? 'over' : pct >= 70 ? 'warn' : 'ok';
        if (level !== 'ok') {
          const notifKey = `budget-${bRow.id}-${ym}-${level}`;
          const already = db.prepare('SELECT id FROM notifications WHERE user_id = ? AND id = ?').get(user.id, notifKey);
          if (!already) {
            const catRow = db.prepare('SELECT name FROM categories WHERE user_id = ? AND id = ?').get(user.id, catId);
            const catName = catRow?.name || 'หมวดหมู่';
            db.prepare('INSERT INTO notifications (user_id, id, title, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
              user.id,
              notifKey,
              level === 'over' ? `เกินงบแล้ว: ${catName}` : `ใกล้ถึงลิมิต: ${catName}`,
              `ใช้ไป ฿ ${spent.toFixed(2)} จากงบ ฿ ${bRow.amount.toFixed(2)}`,
              now,
            );
            maybeSendBudgetTelegramAlert(user.id, catName, spent, bRow.amount, level).catch(() => {});
          }
        }
      }
    }

    return sendJson(res, 200, { ok: true, id });
  }

  // DELETE /api/transactions/:id (soft delete + audit history)
  if (txIdMatch && req.method === 'DELETE') {
    const prev = db.prepare('SELECT * FROM transactions WHERE user_id = ? AND id = ?').get(user.id, txIdMatch[1]);
    if (!prev) return sendJson(res, 404, { error: 'ไม่พบรายการ' });
    const now = new Date().toISOString();
    db.prepare('UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, txIdMatch[1]);
    recordTxHistory(user.id, txIdMatch[1], 'delete', `ย้ายรายการ ${prev.amount} ${prev.currency} ไปถังขยะ`, {
      amount: prev.amount,
      currency: prev.currency,
      note: prev.note,
    });
    return sendJson(res, 200, { ok: true });
  }

  // Wallets CRUD (supports THB & USDT)
  const walletMatch = pathname.match(/^\/api\/wallets\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/wallets' && req.method === 'POST') || (walletMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = walletMatch ? walletMatch[1] : body.id || uid();
    const last4 = sanitizeLast4(body.last4);
    const currency = sanitizeWalletCurrency(body.currency);
    const now = new Date().toISOString();
    const prev = db.prepare('SELECT created_at, sort_order FROM wallets WHERE user_id = ? AND id = ?').get(user.id, id);
    const order = prev?.sort_order ?? (body.order ?? 99);

    db.prepare(
      `INSERT INTO wallets (user_id, id, provider_code, grp, name, last4, initial_balance, currency, sort_order, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         provider_code = excluded.provider_code,
         grp = excluded.grp,
         name = excluded.name,
         last4 = excluded.last4,
         initial_balance = excluded.initial_balance,
         currency = excluded.currency,
         deleted_at = NULL,
         updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      String(body.providerCode || 'CASH').slice(0, 24),
      String(body.group || 'cash').slice(0, 24),
      String(body.name || 'วอลเล็ท').trim().slice(0, 80),
      last4,
      roundAmount(body.initialBalance || 0, currency),
      currency,
      order,
      prev?.created_at || now,
      now,
    );
    return sendJson(res, 200, { ok: true, id });
  }
  if (walletMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE wallets SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, walletMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Categories CRUD
  const catMatch = pathname.match(/^\/api\/categories\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/categories' && req.method === 'POST') || (catMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = catMatch ? catMatch[1] : body.id || uid();
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return sendJson(res, 400, { error: 'กรุณาระบุชื่อหมวดหมู่' });
    const type = body.type === 'income' ? 'income' : 'expense';
    const now = new Date().toISOString();
    const prev = db.prepare('SELECT created_at, sort_order, is_default FROM categories WHERE user_id = ? AND id = ?').get(user.id, id);

    db.prepare(
      `INSERT INTO categories (user_id, id, type, name, icon, color, sort_order, is_default, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         type = excluded.type, name = excluded.name, icon = excluded.icon,
         color = excluded.color, deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      type,
      name,
      String(body.icon || 'ellipsis').slice(0, 40),
      String(body.color || '#4C8DFF').slice(0, 20),
      prev?.sort_order ?? 99,
      prev?.is_default ?? 0,
      prev?.created_at || now,
      now,
    );
    return sendJson(res, 200, { ok: true, id });
  }
  if (catMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE categories SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, catMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Budgets CRUD
  const budgetMatch = pathname.match(/^\/api\/budgets\/([a-zA-Z0-9_-]+)$/);
  if (pathname === '/api/budgets' && req.method === 'POST') {
    const body = await readJson(req);
    const existing = db
      .prepare('SELECT id, created_at FROM budgets WHERE user_id = ? AND (id = ? OR (category_id = ? AND deleted_at IS NULL))')
      .get(user.id, body.id || '', body.categoryId || '');
    const id = existing?.id || body.id || uid();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO budgets (user_id, id, category_id, amount, period, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'monthly', NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         category_id = excluded.category_id, amount = excluded.amount, deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(user.id, id, String(body.categoryId), roundAmount(body.amount, 'THB'), existing?.created_at || now, now);
    return sendJson(res, 200, { ok: true, id });
  }
  if (budgetMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE budgets SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, budgetMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Phase 3: Recurring Rules CRUD + manual Run Now
  const recRunMatch = pathname.match(/^\/api\/recurring\/([a-zA-Z0-9_-]+)\/run$/);
  if (recRunMatch && req.method === 'POST') {
    const rule = db.prepare('SELECT * FROM recurring_rules WHERE user_id = ? AND id = ? AND deleted_at IS NULL').get(user.id, recRunMatch[1]);
    if (!rule) return sendJson(res, 404, { error: 'ไม่พบรายการประจำ' });
    const txId = uid();
    const now = new Date().toISOString();
    const amtThb = roundAmount(rule.amount * (rule.fx_rate || 1), 'THB');
    db.prepare(
      `INSERT INTO transactions (
         user_id, id, type, amount, currency, fx_rate, amount_thb,
         category_id, wallet_id, to_wallet_id, to_amount, fee,
         channel, merchant_code, tx_date, reference, note, slip_id, tags_json, deleted_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?)`,
    ).run(
      user.id,
      txId,
      rule.type,
      rule.amount,
      rule.currency,
      rule.fx_rate || 1,
      amtThb,
      rule.category_id || 'exp-other',
      rule.wallet_id,
      rule.to_wallet_id || null,
      rule.type === 'transfer' ? rule.amount : null,
      rule.channel || 'CASH',
      rule.merchant_code || null,
      now,
      rule.reference || '',
      rule.note ? `[รายการประจำ] ${rule.note}` : '[รายการประจำ]',
      rule.tags_json || '[]',
      now,
      now,
    );
    recordTxHistory(user.id, txId, 'create', 'สั่งบันทึกรายการประจำทันที', { type: rule.type, amount: rule.amount, currency: rule.currency });
    return sendJson(res, 200, { ok: true, txId });
  }

  const recMatch = pathname.match(/^\/api\/recurring\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/recurring' && req.method === 'POST') || (recMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = recMatch ? recMatch[1] : body.id || uid();
    const type = ['expense', 'income', 'transfer'].includes(body.type) ? body.type : 'expense';
    const currency = body.currency === 'USDT' ? 'USDT' : 'THB';
    const amount = roundAmount(body.amount, currency);
    if (!(amount > 0)) return sendJson(res, 400, { error: 'จำนวนเงินต้องมากกว่า 0' });
    const freq = ['daily', 'weekly', 'monthly', 'yearly'].includes(body.frequency) ? body.frequency : 'monthly';
    const nextRun = /^\d{4}-\d{2}-\d{2}$/.test(body.nextRunDate || '')
      ? body.nextRunDate
      : new Date().toISOString().slice(0, 10);
    const recMerchant = body.merchantCode ? String(body.merchantCode).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : null;
    const now = new Date().toISOString();
    const prev = db.prepare('SELECT created_at FROM recurring_rules WHERE user_id = ? AND id = ?').get(user.id, id);

    db.prepare(
      `INSERT INTO recurring_rules (
         user_id, id, type, amount, currency, fx_rate, category_id, wallet_id, to_wallet_id,
         channel, merchant_code, frequency, next_run_date, reference, note, tags_json, active, deleted_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         type = excluded.type, amount = excluded.amount, currency = excluded.currency, fx_rate = excluded.fx_rate,
         category_id = excluded.category_id, wallet_id = excluded.wallet_id, to_wallet_id = excluded.to_wallet_id,
         channel = excluded.channel, merchant_code = excluded.merchant_code, frequency = excluded.frequency, next_run_date = excluded.next_run_date,
         reference = excluded.reference, note = excluded.note, tags_json = excluded.tags_json,
         active = excluded.active, deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      type,
      amount,
      currency,
      currency === 'USDT' ? Number(body.fxRate || 34.5) : 1,
      type === 'transfer' ? 'transfer' : String(body.categoryId || 'exp-other'),
      String(body.walletId || 'w-cash-default'),
      type === 'transfer' ? String(body.toWalletId || '') : null,
      String(body.channel || 'CASH'),
      recMerchant,
      freq,
      nextRun,
      String(body.reference || '').slice(0, 160),
      String(body.note || '').slice(0, 300),
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      body.active === false ? 0 : 1,
      prev?.created_at || now,
      now,
    );
    processDueRecurring(user.id);
    return sendJson(res, 200, { ok: true, id });
  }
  if (recMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE recurring_rules SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, recMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Life OS: Tasks, 1-Tap Finance Bridge, Daily Habits, Life Goals & Real Platform Syncs
  const advanceTaskYmd = (ymd, rec) => {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (rec === 'daily') dt.setDate(dt.getDate() + 1);
    else if (rec === 'weekly') dt.setDate(dt.getDate() + 7);
    else dt.setMonth(dt.getMonth() + 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };

  const spawnNextRecurringTask = (taskRow) => {
    if (!taskRow || !['daily', 'weekly', 'monthly'].includes(taskRow.recurrence) || !taskRow.due_date) return;
    const nextDue = advanceTaskYmd(taskRow.due_date, taskRow.recurrence);
    const exists = db
      .prepare('SELECT id FROM life_tasks WHERE user_id = ? AND title = ? AND due_date = ? AND deleted_at IS NULL')
      .get(user.id, taskRow.title, nextDue);
    if (exists) return;
    const nextId = uid();
    const now = new Date().toISOString();
    let resetSubtasks = '[]';
    try {
      const subs = JSON.parse(taskRow.subtasks_json || '[]');
      resetSubtasks = JSON.stringify(subs.map((s) => ({ ...s, done: false })));
    } catch {
      resetSubtasks = '[]';
    }
    db.prepare(
      `INSERT INTO life_tasks (
         user_id, id, title, notes, area, priority, status, due_date, due_time,
         recurrence, subtasks_json, linked_tx_json, linked_tx_id, notion_page_id, completed_at, deleted_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)`,
    ).run(
      user.id,
      nextId,
      taskRow.title,
      taskRow.notes || '',
      taskRow.area || 'personal',
      taskRow.priority || 'normal',
      nextDue,
      taskRow.due_time || null,
      taskRow.recurrence,
      resetSubtasks,
      taskRow.linked_tx_json || null,
      now,
      now,
    );
    void maybeAutoPushTaskToNotion(user.id, nextId);
  };

  const taskBookMatch = pathname.match(/^\/api\/life\/tasks\/([a-zA-Z0-9_-]+)\/complete-with-tx$/);
  if (taskBookMatch && req.method === 'POST') {
    const taskId = taskBookMatch[1];
    const body = await readJson(req);
    const taskRow = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ? AND deleted_at IS NULL').get(user.id, taskId);
    if (!taskRow) return sendJson(res, 404, { error: 'ไม่พบรายการสิ่งที่ต้องทำ' });

    let ltx = {};
    try {
      ltx = JSON.parse(taskRow.linked_tx_json || '{}');
    } catch {
      ltx = {};
    }
    const mergedTx = { ...ltx, ...(body.tx || {}) };
    const type = mergedTx.type === 'income' ? 'income' : 'expense';
    const currency = mergedTx.currency === 'USDT' ? 'USDT' : 'THB';
    const amount = roundAmount(mergedTx.amount || 0, currency);
    if (!(amount > 0)) return sendJson(res, 400, { error: 'กรุณาระบุจำนวนเงินก่อนลงบัญชี' });

    const now = new Date().toISOString();
    let txId = taskRow.linked_tx_id || null;

    if (!txId) {
      txId = uid();
      const walletRow =
        (mergedTx.walletId && db.prepare('SELECT * FROM wallets WHERE user_id = ? AND id = ? AND deleted_at IS NULL').get(user.id, mergedTx.walletId)) ||
        db.prepare('SELECT * FROM wallets WHERE user_id = ? AND currency = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 1').get(user.id, currency) ||
        db.prepare('SELECT * FROM wallets WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC LIMIT 1').get(user.id);
      const walletId = walletRow?.id || 'w-cash-default';
      const channel = walletRow?.grp === 'bank' ? 'BANK' : walletRow?.grp === 'ewallet' ? 'TRUEMONEY' : currency === 'USDT' ? 'USDT' : 'CASH';
      const fxRate = currency === 'THB' ? 1 : Number(db.prepare('SELECT usdt_rate FROM users WHERE id = ?').get(user.id)?.usdt_rate || 34.5);
      const amtThb = currency === 'THB' ? amount : roundAmount(amount * fxRate, 'THB');
      const catId = mergedTx.categoryId || (type === 'income' ? 'inc-other' : 'exp-bills');
      const mCode = mergedTx.merchantCode || detectMerchantCode(taskRow.title) || null;

      db.prepare(
        `INSERT INTO transactions (
           user_id, id, type, amount, currency, fx_rate, amount_thb,
           category_id, wallet_id, to_wallet_id, to_amount, fee,
           channel, merchant_code, tx_date, reference, note, slip_id, tags_json, deleted_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?, ?, '', ?, NULL, '["LifeOS"]', NULL, ?, ?)`,
      ).run(user.id, txId, type, amount, currency, fxRate, amtThb, catId, walletId, channel, mCode, now, taskRow.title, now, now);

      recordTxHistory(user.id, txId, 'create', `ลงบัญชีจากสิ่งที่ต้องทำ: ${taskRow.title}`, {
        type,
        amount,
        currency,
        categoryId: catId,
        walletId,
      });
    }

    const wasDone = taskRow.status === 'done';
    db.prepare(
      `UPDATE life_tasks
       SET status = 'done', completed_at = COALESCE(completed_at, ?), linked_tx_id = ?, updated_at = ?
       WHERE user_id = ? AND id = ?`,
    ).run(now, txId, now, user.id, taskId);

    if (!wasDone) spawnNextRecurringTask(taskRow);
    void maybeAutoPushTaskToNotion(user.id, taskId);

    return sendJson(res, 200, { ok: true, id: taskId, txId });
  }

  const taskMatch = pathname.match(/^\/api\/life\/tasks\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/life/tasks' && req.method === 'POST') || (taskMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = taskMatch ? taskMatch[1] : body.id || uid();
    const prev = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(user.id, id);
    const title = String(body.title ?? prev?.title ?? '').trim().slice(0, 200);
    if (!title) return sendJson(res, 400, { error: 'กรุณาระบุชื่อสิ่งที่ต้องทำ' });

    const area = ['personal', 'business', 'finance', 'health'].includes(body.area) ? body.area : prev?.area || 'personal';
    const priority = ['urgent', 'high', 'normal', 'low'].includes(body.priority) ? body.priority : prev?.priority || 'normal';
    const status = body.status === 'done' ? 'done' : body.status === 'todo' ? 'todo' : prev?.status || 'todo';
    const dueDate =
      body.dueDate === null || body.dueDate === ''
        ? null
        : /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate || '')
          ? body.dueDate
          : prev?.due_date || null;
    const dueTime =
      body.dueTime === null || body.dueTime === ''
        ? null
        : /^\d{2}:\d{2}$/.test(body.dueTime || '')
          ? body.dueTime
          : prev?.due_time || null;
    const recurrence = ['none', 'daily', 'weekly', 'monthly'].includes(body.recurrence)
      ? body.recurrence
      : prev?.recurrence || 'none';
    const reminderLead = Number.isFinite(Number(body.reminderLead))
      ? Math.max(0, Math.min(10080, Math.round(Number(body.reminderLead))))
      : Number(prev?.reminder_lead) || 0;
    const notes = String(body.notes ?? prev?.notes ?? '').trim().slice(0, 1000);
    const subtasksJson = Array.isArray(body.subtasks)
      ? JSON.stringify(
          body.subtasks.slice(0, 30).map((s) => ({
            id: String(s.id || uid()),
            title: String(s.title || '').trim().slice(0, 140),
            done: Boolean(s.done),
          })),
        )
      : prev?.subtasks_json || '[]';

    let linkedTxJson = prev?.linked_tx_json || null;
    if (body.linkedTx === null) {
      linkedTxJson = null;
    } else if (body.linkedTx && typeof body.linkedTx === 'object') {
      const ltAmt = roundAmount(body.linkedTx.amount || 0, body.linkedTx.currency === 'USDT' ? 'USDT' : 'THB');
      linkedTxJson =
        body.linkedTx.enabled && ltAmt > 0
          ? JSON.stringify({
              enabled: true,
              type: body.linkedTx.type === 'income' ? 'income' : 'expense',
              amount: ltAmt,
              currency: body.linkedTx.currency === 'USDT' ? 'USDT' : 'THB',
              categoryId: String(body.linkedTx.categoryId || (body.linkedTx.type === 'income' ? 'inc-other' : 'exp-bills')),
              walletId: body.linkedTx.walletId ? String(body.linkedTx.walletId) : null,
              merchantCode: body.linkedTx.merchantCode ? String(body.linkedTx.merchantCode).slice(0, 32) : null,
            })
          : null;
    }

    const now = new Date().toISOString();
    const completedAt = status === 'done' ? prev?.completed_at || now : null;
    const linkedTxId = body.linkedTxId !== undefined ? body.linkedTxId : prev?.linked_tx_id || null;

    db.prepare(
      `INSERT INTO life_tasks (
         user_id, id, title, notes, area, priority, status, due_date, due_time, reminder_lead,
         recurrence, subtasks_json, linked_tx_json, linked_tx_id, notion_page_id, completed_at, deleted_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         title = excluded.title, notes = excluded.notes, area = excluded.area, priority = excluded.priority,
         status = excluded.status, due_date = excluded.due_date, due_time = excluded.due_time,
         reminder_lead = excluded.reminder_lead,
         recurrence = excluded.recurrence, subtasks_json = excluded.subtasks_json,
         linked_tx_json = excluded.linked_tx_json, linked_tx_id = excluded.linked_tx_id,
         completed_at = excluded.completed_at, deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      title,
      notes,
      area,
      priority,
      status,
      dueDate,
      dueTime,
      reminderLead,
      recurrence,
      subtasksJson,
      linkedTxJson,
      linkedTxId,
      prev?.notion_page_id || null,
      completedAt,
      prev?.created_at || now,
      now,
    );

    if (prev?.status !== 'done' && status === 'done') {
      const updatedRow = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(user.id, id);
      spawnNextRecurringTask(updatedRow);
    }
    void maybeAutoPushTaskToNotion(user.id, id);

    return sendJson(res, 200, { ok: true, id });
  }
  if (taskMatch && req.method === 'DELETE') {
    const id = taskMatch[1];
    const now = new Date().toISOString();
    db.prepare('UPDATE life_tasks SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, id);
    void maybeAutoPushTaskToNotion(user.id, id);
    return sendJson(res, 200, { ok: true });
  }

  // Daily Habits CRUD + 1-Tap Date Toggle
  const habitToggleMatch = pathname.match(/^\/api\/life\/habits\/([a-zA-Z0-9_-]+)\/toggle$/);
  if (habitToggleMatch && req.method === 'POST') {
    const id = habitToggleMatch[1];
    const body = await readJson(req);
    const ymd = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : new Date().toISOString().slice(0, 10);
    const row = db.prepare('SELECT * FROM life_habits WHERE user_id = ? AND id = ? AND deleted_at IS NULL').get(user.id, id);
    if (!row) return sendJson(res, 404, { error: 'ไม่พบกิจวัตร' });
    let dates = [];
    try {
      dates = JSON.parse(row.completed_dates_json || '[]');
    } catch {
      dates = [];
    }
    const set = new Set(dates);
    if (set.has(ymd)) set.delete(ymd);
    else set.add(ymd);
    const nextDates = [...set].sort();
    const now = new Date().toISOString();
    db.prepare('UPDATE life_habits SET completed_dates_json = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(
      JSON.stringify(nextDates),
      now,
      user.id,
      id,
    );
    return sendJson(res, 200, { ok: true, completedDates: nextDates });
  }

  const habitMatch = pathname.match(/^\/api\/life\/habits\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/life/habits' && req.method === 'POST') || (habitMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = habitMatch ? habitMatch[1] : body.id || uid();
    const prev = db.prepare('SELECT * FROM life_habits WHERE user_id = ? AND id = ?').get(user.id, id);
    const title = String(body.title ?? prev?.title ?? '').trim().slice(0, 120);
    if (!title) return sendJson(res, 400, { error: 'กรุณาระบุชื่อกิจวัตร' });
    const now = new Date().toISOString();
    const completedDatesJson = Array.isArray(body.completedDates)
      ? JSON.stringify([...new Set(body.completedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort())
      : prev?.completed_dates_json || '[]';

    db.prepare(
      `INSERT INTO life_habits (user_id, id, title, icon, color, frequency, completed_dates_json, sort_order, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         title = excluded.title, icon = excluded.icon, color = excluded.color,
         frequency = excluded.frequency, completed_dates_json = excluded.completed_dates_json,
         deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      title,
      String(body.icon || prev?.icon || 'sparkles').slice(0, 40),
      String(body.color || prev?.color || '#E4C98B').slice(0, 20),
      String(body.frequency || prev?.frequency || 'daily').slice(0, 20),
      completedDatesJson,
      prev?.sort_order ?? 99,
      prev?.created_at || now,
      now,
    );
    return sendJson(res, 200, { ok: true, id });
  }
  if (habitMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE life_habits SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, habitMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Life Goals CRUD
  const goalMatch = pathname.match(/^\/api\/life\/goals\/([a-zA-Z0-9_-]+)$/);
  if ((pathname === '/api/life/goals' && req.method === 'POST') || (goalMatch && req.method === 'PUT')) {
    const body = await readJson(req);
    const id = goalMatch ? goalMatch[1] : body.id || uid();
    const prev = db.prepare('SELECT * FROM life_goals WHERE user_id = ? AND id = ?').get(user.id, id);
    const title = String(body.title ?? prev?.title ?? '').trim().slice(0, 140);
    if (!title) return sendJson(res, 400, { error: 'กรุณาระบุชื่อเป้าหมาย' });
    const targetValue = Math.max(0.01, Number(body.targetValue ?? prev?.target_value ?? 100));
    const currentValue = Math.max(0, Number(body.currentValue ?? prev?.current_value ?? 0));
    const unit = String(body.unit ?? prev?.unit ?? '%').trim().slice(0, 24) || '%';
    const area = ['personal', 'business', 'finance', 'health'].includes(body.area) ? body.area : prev?.area || 'personal';
    const deadline =
      body.deadline === null || body.deadline === ''
        ? null
        : /^\d{4}-\d{2}-\d{2}$/.test(body.deadline || '')
          ? body.deadline
          : prev?.deadline || null;
    const milestonesJson = Array.isArray(body.milestones)
      ? JSON.stringify(body.milestones.slice(0, 25))
      : prev?.milestones_json || '[]';
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO life_goals (user_id, id, title, area, target_value, current_value, unit, deadline, color, milestones_json, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         title = excluded.title, area = excluded.area, target_value = excluded.target_value,
         current_value = excluded.current_value, unit = excluded.unit, deadline = excluded.deadline,
         color = excluded.color, milestones_json = excluded.milestones_json,
         deleted_at = NULL, updated_at = excluded.updated_at`,
    ).run(
      user.id,
      id,
      title,
      area,
      targetValue,
      currentValue,
      unit,
      deadline,
      String(body.color || prev?.color || '#E4C98B').slice(0, 20),
      milestonesJson,
      prev?.created_at || now,
      now,
    );
    return sendJson(res, 200, { ok: true, id });
  }
  if (goalMatch && req.method === 'DELETE') {
    const now = new Date().toISOString();
    db.prepare('UPDATE life_goals SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?').run(now, now, user.id, goalMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Real Platform Sync Configuration & Notion 2-Way Sync Endpoints
  if (pathname === '/api/life/sync-config' && req.method === 'PUT') {
    const body = await readJson(req);
    const patch = {};
    if (body.clearNotion) {
      patch.notionToken = '';
      patch.notionDatabaseId = '';
      patch.notionDatabaseTitle = '';
      patch.notionDatabaseUrl = '';
    } else {
      if (typeof body.notionToken === 'string' && body.notionToken.trim()) {
        patch.notionToken = body.notionToken.trim().slice(0, 200);
      }
      if (typeof body.notionDatabaseId === 'string') {
        const extracted = extractNotionId(body.notionDatabaseId);
        patch.notionDatabaseId = extracted || body.notionDatabaseId.trim().slice(0, 120);
      }
    }
    if (typeof body.autoSyncNotion === 'boolean') {
      patch.autoSyncNotion = body.autoSyncNotion;
    }
    if (body.rotateCalendarToken) {
      patch.calendarToken = crypto.randomBytes(20).toString('hex');
    }
    saveUserLifeSyncRow(user.id, patch);
    return sendJson(res, 200, { ok: true, lifeSync: getUserBootstrap(user.id).lifeSync });
  }

  if (pathname === '/api/life/notion/create-db' && req.method === 'POST') {
    const body = await readJson(req);
    const curCfg = getUserLifeSyncRow(user.id);
    const token = String(body.notionToken || curCfg.notionToken || process.env.NOTION_API_KEY || '').trim();
    if (!token) {
      return sendJson(res, 400, { error: 'กรุณาใส่ Notion Integration Secret (ntn_... หรือ secret_...) ก่อนสร้างตาราง' });
    }
    const created = await createNotionDatabaseOnPage(token, body.parentPage);
    saveUserLifeSyncRow(user.id, {
      notionToken: token,
      notionDatabaseId: created.databaseId,
      notionDatabaseTitle: created.title,
      notionDatabaseUrl: created.url,
    });
    const syncRes = await syncTasksWithNotion(user.id);
    return sendJson(res, 200, { ok: true, ...created, ...syncRes, ...getUserBootstrap(user.id) });
  }

  if (pathname === '/api/life/notion/sync' && req.method === 'POST') {
    const body = await readJson(req);
    if (body?.notionToken || body?.notionDatabaseId) {
      const patch = {};
      if (typeof body.notionToken === 'string' && body.notionToken.trim()) patch.notionToken = body.notionToken.trim();
      if (typeof body.notionDatabaseId === 'string' && body.notionDatabaseId.trim()) {
        patch.notionDatabaseId = extractNotionId(body.notionDatabaseId) || body.notionDatabaseId.trim();
      }
      saveUserLifeSyncRow(user.id, patch);
    }
    const syncRes = await syncTasksWithNotion(user.id);
    return sendJson(res, 200, { ok: true, ...syncRes, ...getUserBootstrap(user.id) });
  }

  // Phase 3: Trash Restore (never permanently deletes user data)
  if (pathname === '/api/trash/restore' && req.method === 'POST') {
    const body = await readJson(req);
    const { kind, id } = body;
    const tableMap = {
      transaction: 'transactions',
      wallet: 'wallets',
      category: 'categories',
      budget: 'budgets',
      recurring: 'recurring_rules',
      life_task: 'life_tasks',
      life_habit: 'life_habits',
      life_goal: 'life_goals',
    };
    const tbl = tableMap[kind];
    if (!tbl || !id) return sendJson(res, 400, { error: 'ข้อมูลไม่ถูกต้อง' });
    const now = new Date().toISOString();
    db.prepare(`UPDATE ${tbl} SET deleted_at = NULL, updated_at = ? WHERE user_id = ? AND id = ?`).run(now, user.id, String(id));
    if (kind === 'transaction') {
      recordTxHistory(user.id, String(id), 'restore', 'กู้คืนรายการจากถังขยะ', {});
    }
    if (kind === 'life_task') {
      void maybeAutoPushTaskToNotion(user.id, String(id));
    }
    return sendJson(res, 200, { ok: true });
  }

  // Phase 3: PIN Lock (set, verify, remove)
  if (pathname === '/api/pin/verify' && req.method === 'POST') {
    if (!checkPinRateLimit(user.id)) {
      return sendJson(res, 429, { error: 'ใส่รหัสผิดเกินกำหนด กรุณารอ 5 นาที' });
    }
    const body = await readJson(req);
    const row = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(user.id);
    if (!row?.pin_hash) return sendJson(res, 200, { ok: true });
    if (!verifyPinHash(body.pin || '', row.pin_hash)) {
      recordPinFailure(user.id);
      return sendJson(res, 401, { error: 'รหัส PIN ไม่ถูกต้อง' });
    }
    clearPinFailures(user.id);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/pin/set' && req.method === 'POST') {
    if (!checkPinRateLimit(user.id)) return sendJson(res, 429, { error: 'กรุณารอสักครู่ก่อนลองใหม่' });
    const body = await readJson(req);
    const newPin = String(body.newPin || '');
    if (!/^\d{4,6}$/.test(newPin)) return sendJson(res, 400, { error: 'รหัส PIN ต้องเป็นตัวเลข 4–6 หลัก' });
    const row = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(user.id);
    if (row?.pin_hash) {
      if (!verifyPinHash(body.currentPin || '', row.pin_hash)) {
        recordPinFailure(user.id);
        return sendJson(res, 401, { error: 'รหัส PIN ปัจจุบันไม่ถูกต้อง' });
      }
    }
    clearPinFailures(user.id);
    db.prepare('UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?').run(hashPin(newPin), new Date().toISOString(), user.id);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/pin/remove' && req.method === 'POST') {
    if (!checkPinRateLimit(user.id)) return sendJson(res, 429, { error: 'กรุณารอสักครู่ก่อนลองใหม่' });
    const body = await readJson(req);
    const row = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(user.id);
    if (row?.pin_hash && !verifyPinHash(body.currentPin || '', row.pin_hash)) {
      recordPinFailure(user.id);
      return sendJson(res, 401, { error: 'รหัส PIN ปัจจุบันไม่ถูกต้อง' });
    }
    clearPinFailures(user.id);
    db.prepare('UPDATE users SET pin_hash = NULL, updated_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
    return sendJson(res, 200, { ok: true });
  }

  // Phase 4: Bot notification preferences & test message
  if (pathname === '/api/bot/prefs' && req.method === 'PUT') {
    const body = await readJson(req);
    const row = db.prepare('SELECT bot_prefs_json, telegram_id FROM users WHERE id = ?').get(user.id);
    let cur = { ...DEFAULT_BOT_PREFS };
    try {
      cur = { ...cur, ...JSON.parse(row?.bot_prefs_json || '{}') };
    } catch {
      /* default */
    }
    const next = {
      ...cur,
      ...(typeof body.budgetAlerts === 'boolean' ? { budgetAlerts: body.budgetAlerts } : {}),
      ...(typeof body.recurringAlerts === 'boolean' ? { recurringAlerts: body.recurringAlerts } : {}),
      ...(typeof body.dailySummary === 'boolean' ? { dailySummary: body.dailySummary } : {}),
      ...(body.dailyHour != null ? { dailyHour: Math.min(23, Math.max(0, Number(body.dailyHour))) } : {}),
    };
    // Allow linking owner telegram_id in preview mode if user specifies chatId
    const nextTgId = body.telegramChatId ? String(body.telegramChatId).replace(/[^\d-]/g, '') : row?.telegram_id || null;
    db.prepare('UPDATE users SET bot_prefs_json = ?, telegram_id = COALESCE(?, telegram_id), updated_at = ? WHERE id = ?').run(
      JSON.stringify(next),
      nextTgId || null,
      new Date().toISOString(),
      user.id,
    );
    return sendJson(res, 200, { ok: true, botPrefs: next });
  }

  if (pathname === '/api/bot/test' && req.method === 'POST') {
    if (!process.env.BOT_TOKEN) {
      return sendJson(res, 400, { error: 'ยังไม่ได้ตั้งค่า BOT_TOKEN ใน Environment Variable ของเซิร์ฟเวอร์' });
    }
    const body = await readJson(req);
    const row = db.prepare('SELECT telegram_id FROM users WHERE id = ?').get(user.id);
    const chatId = body.chatId || row?.telegram_id || process.env.OWNER_TELEGRAM_ID;
    if (!chatId) {
      return sendJson(res, 400, { error: 'ไม่พบ Telegram Chat ID (กรุณาเปิดแอปผ่าน Telegram หรือกรอก Chat ID)' });
    }
    const sent = await sendTelegramMessage(chatId, `🔔 <b>ทดสอบการแจ้งเตือนสำเร็จ!</b>\n\n` + buildUserSummaryText(user.id));
    if (!sent.ok) return sendJson(res, 502, { error: `ส่งข้อความไม่สำเร็จ: ${sent.reason}` });
    return sendJson(res, 200, { ok: true });
  }

  // Send the weekly report text the client built (Telegram)
  if (pathname === '/api/reports/send' && req.method === 'POST') {
    if (!process.env.BOT_TOKEN) {
      return sendJson(res, 400, { error: 'ยังไม่ได้ตั้งค่า BOT_TOKEN ใน Environment Variable ของเซิร์ฟเวอร์' });
    }
    const body = await readJson(req);
    const text = String(body.text || '').trim().slice(0, 3500);
    if (!text) return sendJson(res, 400, { error: 'ไม่มีเนื้อหารายงาน' });
    const row = db.prepare('SELECT telegram_id, bot_prefs_json FROM users WHERE id = ?').get(user.id);
    let prefs = {};
    try {
      prefs = JSON.parse(row?.bot_prefs_json || '{}');
    } catch {
      prefs = {};
    }
    const chatId = prefs.telegramChatId || row?.telegram_id || process.env.OWNER_TELEGRAM_ID;
    if (!chatId) return sendJson(res, 400, { error: 'ยังไม่ได้ผูกบอท Telegram' });
    const sent = await sendTelegramMessage(String(chatId), text);
    if (!sent.ok) return sendJson(res, 502, { error: `ส่งไม่สำเร็จ: ${sent.reason}` });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/bot/status' && req.method === 'GET') {
    const status = await getTelegramWebhookStatus();
    return sendJson(res, 200, { ...status, cloudStorage: isCloudConfigured() });
  }

  if (pathname === '/api/bot/setup-webhook' && req.method === 'POST') {
    if (!process.env.BOT_TOKEN) {
      return sendJson(res, 400, { error: 'ยังไม่ได้ตั้งค่า BOT_TOKEN ใน Environment Variable ของเซิร์ฟเวอร์' });
    }
    const result = await registerTelegramWebhook();
    if (!result.ok) return sendJson(res, 400, { error: result.error || 'ตั้งค่า Webhook ไม่สำเร็จ' });
    return sendJson(res, 200, result);
  }

  // Notifications
  if (pathname === '/api/notifications' && req.method === 'POST') {
    const body = await readJson(req);
    const id = String(body.id || uid()).slice(0, 120);
    const now = new Date().toISOString();
    db.prepare('INSERT OR IGNORE INTO notifications (user_id, id, title, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      user.id,
      id,
      String(body.title || '').slice(0, 120),
      String(body.body || '').slice(0, 300),
      now,
    );
    return sendJson(res, 200, { ok: true });
  }
  if (pathname === '/api/notifications/read-all' && req.method === 'POST') {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
    return sendJson(res, 200, { ok: true });
  }

  // Counterparty memory rule delete
  const cpMatch = pathname.match(/^\/api\/counterparties\/([^/]+)$/);
  if (cpMatch && req.method === 'DELETE') {
    const key = decodeURIComponent(cpMatch[1]);
    deleteCounterpartyRule(user.id, key);
    return sendJson(res, 200, { ok: true });
  }

  // Settings (hideBalance, yearFormat, theme, fxRates, trackedSources, ownerAliases, geminiApiKey, profile, soundPrefs, monthlySpendTarget, quickPresets)
  if (pathname === '/api/settings' && req.method === 'PUT') {
    const body = await readJson(req);
    const row = db.prepare('SELECT settings_json, usdt_rate FROM users WHERE id = ?').get(user.id);
    const cur = JSON.parse(row?.settings_json || '{}');

    let sanitizedProfile;
    if (body.profile && typeof body.profile === 'object') {
      const p = body.profile;
      const prevP = cur.profile && typeof cur.profile === 'object' ? cur.profile : {};
      const rawAvatar = typeof p.avatarDataUrl === 'string' ? p.avatarDataUrl : prevP.avatarDataUrl || '';
      const safeAvatar =
        rawAvatar.startsWith('data:image/') && rawAvatar.length <= 120000 ? rawAvatar : rawAvatar === '' ? '' : prevP.avatarDataUrl || '';
      sanitizedProfile = {
        ...prevP,
        ...(typeof p.displayName === 'string' ? { displayName: p.displayName.slice(0, 60) } : {}),
        ...(typeof p.roleTitle === 'string' ? { roleTitle: p.roleTitle.slice(0, 80) } : {}),
        ...(typeof p.bioMantra === 'string' ? { bioMantra: p.bioMantra.slice(0, 140) } : {}),
        ...(typeof p.badgeLabel === 'string' ? { badgeLabel: p.badgeLabel.slice(0, 28) } : {}),
        ...(typeof p.coverId === 'string' ? { coverId: p.coverId.slice(0, 20) } : {}),
        ...(typeof p.ringId === 'string' ? { ringId: p.ringId.slice(0, 20) } : {}),
        ...(typeof p.avatarMode === 'string' ? { avatarMode: p.avatarMode.slice(0, 24) } : {}),
        ...(typeof p.monogram === 'string' ? { monogram: p.monogram.slice(0, 4) } : {}),
        avatarDataUrl: safeAvatar,
      };
    }

    let sanitizedSound;
    if (body.soundPrefs && typeof body.soundPrefs === 'object') {
      const sp = body.soundPrefs;
      const prevSp = cur.soundPrefs && typeof cur.soundPrefs === 'object' ? cur.soundPrefs : {};
      sanitizedSound = {
        ...prevSp,
        ...(typeof sp.enabled === 'boolean' ? { enabled: sp.enabled } : {}),
        ...(['crystal', 'minimal', 'vault'].includes(sp.pack) ? { pack: sp.pack } : {}),
        ...(typeof sp.volume === 'number' ? { volume: Math.max(0.05, Math.min(1, sp.volume)) } : {}),
        ...(typeof sp.haptics === 'boolean' ? { haptics: sp.haptics } : {}),
      };
    }

    let sanitizedPresets;
    if (Array.isArray(body.quickPresets)) {
      sanitizedPresets = body.quickPresets.slice(0, 16).map((qp) => ({
        id: String(qp.id || uid()).slice(0, 40),
        label: String(qp.label || '').slice(0, 40),
        type: ['income', 'expense', 'transfer'].includes(qp.type) ? qp.type : 'expense',
        amount: Number(qp.amount) > 0 ? Number(qp.amount) : 0,
        categoryId: qp.categoryId ? String(qp.categoryId).slice(0, 40) : null,
        walletId: qp.walletId ? String(qp.walletId).slice(0, 40) : null,
        note: typeof qp.note === 'string' ? qp.note.slice(0, 80) : '',
      }));
    }

    let sanitizedVaultBox;
    if (body.vaultBox && typeof body.vaultBox === 'object') {
      const vb = body.vaultBox;
      const safeItems = Array.isArray(vb.items)
        ? vb.items.slice(0, 200).map((it) => ({
            id: String(it.id || uid()).slice(0, 48),
            kind: ['seed', 'project', 'credential', 'note'].includes(it.kind) ? it.kind : 'note',
            title: String(it.title || '').slice(0, 100),
            subtitle: String(it.subtitle || '').slice(0, 140),
            providerCode: it.providerCode ? String(it.providerCode).replace(/[^A-Z0-9_-]/gi, '').slice(0, 32) : '',
            status: ['critical', 'active', 'standby'].includes(it.status) ? it.status : 'active',
            publicUrl: String(it.publicUrl || '').slice(0, 240),
            locationHint: String(it.locationHint || '').slice(0, 180),
            wordCount: [12, 15, 18, 24].includes(Number(it.wordCount)) ? Number(it.wordCount) : 0,
            pinned: Boolean(it.pinned),
            cipher:
              it.cipher && typeof it.cipher === 'object'
                ? {
                    iv: String(it.cipher.iv || '').slice(0, 64),
                    ct: String(it.cipher.ct || '').slice(0, 16384),
                  }
                : null,
            updatedAt: String(it.updatedAt || new Date().toISOString()).slice(0, 40),
          }))
        : [];
      sanitizedVaultBox = {
        version: 1,
        salt: String(vb.salt || '').slice(0, 80),
        verifier:
          vb.verifier && typeof vb.verifier === 'object'
            ? {
                iv: String(vb.verifier.iv || '').slice(0, 64),
                ct: String(vb.verifier.ct || '').slice(0, 512),
              }
            : null,
        passwordHint: String(vb.passwordHint || '').slice(0, 160),
        items: safeItems,
      };
    }

    let sanitizedCloudIntegrations;
    if (body.cloudIntegrations && typeof body.cloudIntegrations === 'object') {
      const ci = body.cloudIntegrations;
      const prevCi = cur.cloudIntegrations && typeof cur.cloudIntegrations === 'object' ? cur.cloudIntegrations : {};
      const fb = ci.firebase && typeof ci.firebase === 'object' ? ci.firebase : {};
      const prevFb = prevCi.firebase && typeof prevCi.firebase === 'object' ? prevCi.firebase : {};
      const b44 = ci.base44 && typeof ci.base44 === 'object' ? ci.base44 : {};
      const prevB44 = prevCi.base44 && typeof prevCi.base44 === 'object' ? prevCi.base44 : {};
      sanitizedCloudIntegrations = {
        firebase: {
          enabled: typeof fb.enabled === 'boolean' ? fb.enabled : Boolean(prevFb.enabled),
          projectId: typeof fb.projectId === 'string' ? fb.projectId.trim().slice(0, 80) : prevFb.projectId || '',
          apiKey: typeof fb.apiKey === 'string' ? fb.apiKey.trim().slice(0, 120) : prevFb.apiKey || '',
          appId: typeof fb.appId === 'string' ? fb.appId.trim().slice(0, 120) : prevFb.appId || '',
          authDomain: typeof fb.authDomain === 'string' ? fb.authDomain.trim().slice(0, 120) : prevFb.authDomain || '',
          authEmail: typeof fb.authEmail === 'string' ? fb.authEmail.trim().slice(0, 120) : prevFb.authEmail || '',
          collectionName: 'ce_money_backups',
          lastSyncedAt: typeof fb.lastSyncedAt === 'string' ? fb.lastSyncedAt.slice(0, 40) : prevFb.lastSyncedAt || null,
        },
        base44: {
          enabled: typeof b44.enabled === 'boolean' ? b44.enabled : Boolean(prevB44.enabled),
          appId: typeof b44.appId === 'string' ? b44.appId.trim().slice(0, 100) : prevB44.appId || '',
          token: typeof b44.token === 'string' ? b44.token.trim().slice(0, 512) : prevB44.token || '',
          authEmail: typeof b44.authEmail === 'string' ? b44.authEmail.trim().slice(0, 120) : prevB44.authEmail || '',
          entityName:
            typeof b44.entityName === 'string' && b44.entityName.trim()
              ? b44.entityName.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 48)
              : prevB44.entityName || 'FinancialSnapshot',
          lastSyncedAt: typeof b44.lastSyncedAt === 'string' ? b44.lastSyncedAt.slice(0, 40) : prevB44.lastSyncedAt || null,
        },
      };
    }

    let sanitizedManifestState = undefined;
    if (body.manifestState && typeof body.manifestState === 'object') {
      const ms = body.manifestState;
      sanitizedManifestState = {
        moodId: typeof ms.moodId === 'string' ? ms.moodId.slice(0, 32) : 'confident',
        affirmationIndex:
          typeof ms.affirmationIndex === 'number' && Number.isFinite(ms.affirmationIndex)
            ? Math.max(0, Math.min(50, Math.trunc(ms.affirmationIndex)))
            : 0,
        intentLockedDate: typeof ms.intentLockedDate === 'string' ? ms.intentLockedDate.slice(0, 16) : '',
        completedDisciplineDate:
          typeof ms.completedDisciplineDate === 'string' ? ms.completedDisciplineDate.slice(0, 16) : '',
        completedDisciplineIds: Array.isArray(ms.completedDisciplineIds)
          ? ms.completedDisciplineIds.filter((x) => typeof x === 'string').map((x) => x.slice(0, 48)).slice(0, 20)
          : [],
        deferredDisciplineIds: Array.isArray(ms.deferredDisciplineIds)
          ? ms.deferredDisciplineIds.filter((x) => typeof x === 'string').map((x) => x.slice(0, 48)).slice(0, 20)
          : [],
      };
    }

    let sanitizedDebtTrackers = undefined;
    if (Array.isArray(body.debtTrackers)) {
      sanitizedDebtTrackers = body.debtTrackers.slice(0, 60).map((d) => ({
        id: String(d?.id || uid()).slice(0, 48),
        kind: d?.kind === 'receivable' ? 'receivable' : 'payable',
        title: String(d?.title || 'รายการผ่อนชำระ').slice(0, 80),
        totalAmount: Math.max(0, Number(d?.totalAmount) || 0),
        paidAmount: Math.max(0, Number(d?.paidAmount) || 0),
        totalInstallments: Math.max(1, Math.min(360, Math.trunc(Number(d?.totalInstallments) || 1))),
        paidInstallments: Math.max(0, Math.min(360, Math.trunc(Number(d?.paidInstallments) || 0))),
        dueDay: Math.max(1, Math.min(31, Math.trunc(Number(d?.dueDay) || 1))),
        walletId: typeof d?.walletId === 'string' ? d.walletId.slice(0, 48) : '',
        note: typeof d?.note === 'string' ? d.note.slice(0, 140) : '',
        updatedAt: new Date().toISOString(),
      }));
    }

    let sanitizedAutoRules;
    if (Array.isArray(body.autoRules)) {
      sanitizedAutoRules = body.autoRules
        .slice(0, 60)
        .map((r) => ({
          id: String(r?.id || uid()).slice(0, 48),
          keyword: String(r?.keyword || '').trim().slice(0, 40),
          categoryId: String(r?.categoryId || '').slice(0, 48),
          type: ['expense', 'income', 'any'].includes(r?.type) ? r.type : 'any',
        }))
        .filter((r) => r.keyword && r.categoryId);
    }

    const next = {
      ...cur,
      ...(typeof body.hideBalance === 'boolean' ? { hideBalance: body.hideBalance } : {}),
      ...(sanitizedAutoRules ? { autoRules: sanitizedAutoRules } : {}),
      ...(typeof body.lastWeeklyReportSent === 'string'
        ? { lastWeeklyReportSent: body.lastWeeklyReportSent.slice(0, 20) }
        : {}),
      ...(body.yearFormat === 'BE' || body.yearFormat === 'CE' ? { yearFormat: body.yearFormat } : {}),
      ...(['daylight', 'slate', 'titanium', 'lavender', 'gold'].includes(body.theme) ? { theme: body.theme } : {}),
      ...(['navy', 'azure', 'crypto', 'classic'].includes(body.heroStyle) ? { heroStyle: body.heroStyle } : {}),
      ...(body.fxRates && typeof body.fxRates === 'object' ? { fxRates: body.fxRates } : {}),
      ...(Array.isArray(body.trackedSources) ? { trackedSources: body.trackedSources.slice(0, 30) } : {}),
      ...(typeof body.ownerAliases === 'string' ? { ownerAliases: body.ownerAliases.slice(0, 300) } : {}),
      ...(typeof body.geminiApiKey === 'string' ? { geminiApiKey: body.geminiApiKey.trim().slice(0, 160) } : {}),
      ...(typeof body.monthlySpendTarget === 'number' && body.monthlySpendTarget >= 0
        ? { monthlySpendTarget: Math.round(body.monthlySpendTarget) }
        : {}),
      ...(sanitizedProfile ? { profile: sanitizedProfile } : {}),
      ...(sanitizedSound ? { soundPrefs: sanitizedSound } : {}),
      ...(sanitizedPresets ? { quickPresets: sanitizedPresets } : {}),
      ...(sanitizedVaultBox ? { vaultBox: sanitizedVaultBox } : {}),
      ...(sanitizedCloudIntegrations ? { cloudIntegrations: sanitizedCloudIntegrations } : {}),
      ...(sanitizedManifestState ? { manifestState: sanitizedManifestState } : {}),
      ...(sanitizedDebtTrackers !== undefined ? { debtTrackers: sanitizedDebtTrackers } : {}),
    };
    const nextUsdt = next.fxRates?.USDT > 0 ? Number(next.fxRates.USDT) : Number(row?.usdt_rate || 34.5);
    db.prepare('UPDATE users SET settings_json = ?, usdt_rate = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(next),
      nextUsdt,
      new Date().toISOString(),
      user.id,
    );
    return sendJson(res, 200, { ok: true, settings: next, usdtRate: nextUsdt });
  }

  // Non-destructive merge sync
  if (pathname === '/api/sync' && req.method === 'POST') {
    const body = await readJson(req);
    const now = new Date().toISOString();
    let merged = 0;

    for (const w of body.wallets || []) {
      if (!w?.id) continue;
      const cur = db.prepare('SELECT updated_at FROM wallets WHERE user_id = ? AND id = ?').get(user.id, w.id);
      if (!cur || (w.updatedAt || w.createdAt || '') >= (cur.updated_at || '')) {
        const curCode = sanitizeWalletCurrency(w.currency);
        db.prepare(
          `INSERT INTO wallets (user_id, id, provider_code, grp, name, last4, initial_balance, currency, sort_order, deleted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             provider_code = excluded.provider_code, grp = excluded.grp, name = excluded.name,
             last4 = excluded.last4, initial_balance = excluded.initial_balance, currency = excluded.currency,
             deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          w.id,
          String(w.providerCode || 'CASH'),
          String(w.group || 'cash'),
          String(w.name || 'เงินสด').slice(0, 80),
          sanitizeLast4(w.last4),
          roundAmount(w.initialBalance || 0, curCode),
          curCode,
          w.order ?? 0,
          w.deletedAt || null,
          w.createdAt || now,
          w.updatedAt || now,
        );
        merged++;
      }
    }

    for (const c of body.categories || []) {
      if (!c?.id) continue;
      const cur = db.prepare('SELECT updated_at FROM categories WHERE user_id = ? AND id = ?').get(user.id, c.id);
      if (!cur || (c.updatedAt || '') > (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO categories (user_id, id, type, name, icon, color, sort_order, is_default, deleted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             type = excluded.type, name = excluded.name, icon = excluded.icon,
             color = excluded.color, deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          c.id,
          c.type === 'income' ? 'income' : 'expense',
          String(c.name || '').slice(0, 60),
          String(c.icon || 'ellipsis'),
          String(c.color || '#7A8497'),
          c.order ?? 99,
          c.isDefault ? 1 : 0,
          c.deletedAt || null,
          c.createdAt || now,
          c.updatedAt || now,
        );
        merged++;
      }
    }

    for (const t of body.transactions || []) {
      if (!t?.id) continue;
      const cur = db.prepare('SELECT updated_at FROM transactions WHERE user_id = ? AND id = ?').get(user.id, t.id);
      if (!cur || (t.updatedAt || t.createdAt || '') >= (cur.updated_at || '')) {
        const curCode = String(t.currency || 'THB').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'THB';
        const fx = curCode === 'THB' ? 1 : Number(t.fxRate ?? 0);
        const amt = roundAmount(t.amount, curCode === 'USDT' ? 'USDT' : 'THB');
        const amtThb =
          curCode === 'THB'
            ? roundAmount(amt, 'THB')
            : t.amountTHB != null
              ? roundAmount(t.amountTHB, 'THB')
              : fx > 0
                ? roundAmount(amt * fx, 'THB')
                : null;
        const mCode = t.merchantCode ? String(t.merchantCode).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : null;
        const sHash = t.slipHash ? String(t.slipHash).replace(/[^a-fA-F0-9]/g, '').slice(0, 64) : null;
        const cpName = t.counterpartyName ? String(t.counterpartyName).trim().slice(0, 120) : null;
        db.prepare(
          `INSERT INTO transactions (
             user_id, id, type, amount, currency, fx_rate, amount_thb,
             category_id, wallet_id, to_wallet_id, to_amount, fee,
             channel, merchant_code, tx_date, reference, note, slip_id, slip_hash, counterparty_name, tags_json, deleted_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             type = excluded.type, amount = excluded.amount, currency = excluded.currency,
             fx_rate = excluded.fx_rate, amount_thb = excluded.amount_thb, category_id = excluded.category_id,
             wallet_id = excluded.wallet_id, to_wallet_id = excluded.to_wallet_id, to_amount = excluded.to_amount,
             fee = excluded.fee, channel = excluded.channel, merchant_code = excluded.merchant_code, tx_date = excluded.tx_date,
             reference = excluded.reference, note = excluded.note, slip_id = excluded.slip_id,
             slip_hash = COALESCE(excluded.slip_hash, transactions.slip_hash),
             counterparty_name = COALESCE(excluded.counterparty_name, transactions.counterparty_name),
             tags_json = excluded.tags_json, deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          t.id,
          ['expense', 'income', 'transfer'].includes(t.type) ? t.type : 'expense',
          amt,
          curCode,
          fx,
          amtThb,
          String(t.categoryId || 'exp-other'),
          String(t.walletId || 'w-cash-default'),
          t.toWalletId || null,
          t.toAmount != null ? Number(t.toAmount) : null,
          Number(t.fee || 0),
          String(t.channel || 'CASH'),
          mCode,
          t.date || now,
          String(t.reference || '').slice(0, 160),
          String(t.note || '').slice(0, 500),
          t.slipId || null,
          sHash,
          cpName,
          JSON.stringify(t.tags || []),
          t.deletedAt || null,
          t.createdAt || now,
          t.updatedAt || now,
        );
        merged++;
      }
    }

    for (const b of body.budgets || []) {
      if (!b?.id) continue;
      const cur = db.prepare('SELECT updated_at FROM budgets WHERE user_id = ? AND id = ?').get(user.id, b.id);
      if (!cur || (b.updatedAt || b.createdAt || '') >= (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO budgets (user_id, id, category_id, amount, period, deleted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'monthly', ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             category_id = excluded.category_id, amount = excluded.amount,
             deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(user.id, b.id, String(b.categoryId), roundAmount(b.amount, 'THB'), b.deletedAt || null, b.createdAt || now, b.updatedAt || now);
        merged++;
      }
    }

    for (const r of body.recurring || []) {
      if (!r?.id) continue;
      const cur = db.prepare('SELECT updated_at FROM recurring_rules WHERE user_id = ? AND id = ?').get(user.id, r.id);
      if (!cur || (r.updatedAt || r.createdAt || '') >= (cur.updated_at || '')) {
        const curCode = r.currency === 'USDT' ? 'USDT' : 'THB';
        const mCode = r.merchantCode ? String(r.merchantCode).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : null;
        db.prepare(
          `INSERT INTO recurring_rules (
             user_id, id, type, amount, currency, fx_rate, category_id, wallet_id, to_wallet_id,
             channel, merchant_code, frequency, next_run_date, reference, note, tags_json, active, deleted_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             type = excluded.type, amount = excluded.amount, currency = excluded.currency, fx_rate = excluded.fx_rate,
             category_id = excluded.category_id, wallet_id = excluded.wallet_id, to_wallet_id = excluded.to_wallet_id,
             channel = excluded.channel, merchant_code = excluded.merchant_code, frequency = excluded.frequency,
             next_run_date = excluded.next_run_date, reference = excluded.reference, note = excluded.note,
             tags_json = excluded.tags_json, active = excluded.active, deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          r.id,
          ['expense', 'income', 'transfer'].includes(r.type) ? r.type : 'expense',
          roundAmount(r.amount || 0, curCode),
          curCode,
          Number(r.fxRate || 1),
          String(r.categoryId || 'exp-other'),
          String(r.walletId || 'w-cash-default'),
          r.toWalletId || null,
          String(r.channel || 'CASH'),
          mCode,
          String(r.frequency || 'monthly'),
          String(r.nextRunDate || now.slice(0, 10)),
          String(r.reference || '').slice(0, 160),
          String(r.note || '').slice(0, 300),
          JSON.stringify(r.tags || []),
          r.active === false ? 0 : 1,
          r.deletedAt || null,
          r.createdAt || now,
          r.updatedAt || now,
        );
        merged++;
      }
    }

    for (const cp of body.counterpartyRules || []) {
      if (!cp?.key) continue;
      const cur = db.prepare('SELECT updated_at FROM counterparty_rules WHERE user_id = ? AND key = ?').get(user.id, cp.key);
      if (!cur || (cp.updatedAt || '') >= (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO counterparty_rules (user_id, key, display_name, category_id, merchant_code, tags_json, tx_type, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, key) DO UPDATE SET
             display_name = excluded.display_name, category_id = excluded.category_id,
             merchant_code = excluded.merchant_code, tags_json = excluded.tags_json,
             tx_type = excluded.tx_type, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          String(cp.key).slice(0, 64),
          String(cp.displayName || '').slice(0, 80),
          String(cp.categoryId || 'exp-other'),
          cp.merchantCode ? String(cp.merchantCode).slice(0, 32) : null,
          JSON.stringify(Array.isArray(cp.tags) ? cp.tags.slice(0, 15) : []),
          cp.type === 'income' ? 'income' : 'expense',
          cp.updatedAt || now,
        );
        merged++;
      }
    }

    for (const lt of body.lifeTasks || []) {
      if (!lt?.id || !lt?.title) continue;
      const cur = db.prepare('SELECT updated_at FROM life_tasks WHERE user_id = ? AND id = ?').get(user.id, lt.id);
      if (!cur || (lt.updatedAt || lt.createdAt || '') >= (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO life_tasks (
             user_id, id, title, notes, area, priority, status, due_date, due_time,
             recurrence, subtasks_json, linked_tx_json, linked_tx_id, notion_page_id, completed_at, deleted_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             title = excluded.title, notes = excluded.notes, area = excluded.area, priority = excluded.priority,
             status = excluded.status, due_date = excluded.due_date, due_time = excluded.due_time,
             recurrence = excluded.recurrence, subtasks_json = excluded.subtasks_json,
             linked_tx_json = excluded.linked_tx_json, linked_tx_id = excluded.linked_tx_id,
             notion_page_id = COALESCE(excluded.notion_page_id, life_tasks.notion_page_id),
             completed_at = excluded.completed_at, deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          String(lt.id),
          String(lt.title).slice(0, 200),
          String(lt.notes || '').slice(0, 1000),
          String(lt.area || 'personal'),
          String(lt.priority || 'normal'),
          lt.status === 'done' ? 'done' : 'todo',
          lt.dueDate || null,
          lt.dueTime || null,
          String(lt.recurrence || 'none'),
          JSON.stringify(Array.isArray(lt.subtasks) ? lt.subtasks : []),
          lt.linkedTx ? JSON.stringify(lt.linkedTx) : null,
          lt.linkedTxId || null,
          lt.notionPageId || null,
          lt.completedAt || null,
          lt.deletedAt || null,
          lt.createdAt || now,
          lt.updatedAt || now,
        );
        merged++;
      }
    }

    for (const lh of body.lifeHabits || []) {
      if (!lh?.id || !lh?.title) continue;
      const cur = db.prepare('SELECT updated_at FROM life_habits WHERE user_id = ? AND id = ?').get(user.id, lh.id);
      if (!cur || (lh.updatedAt || lh.createdAt || '') >= (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO life_habits (user_id, id, title, icon, color, frequency, completed_dates_json, sort_order, deleted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             title = excluded.title, icon = excluded.icon, color = excluded.color,
             frequency = excluded.frequency, completed_dates_json = excluded.completed_dates_json,
             deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          String(lh.id),
          String(lh.title).slice(0, 120),
          String(lh.icon || 'sparkles'),
          String(lh.color || '#E4C98B'),
          String(lh.frequency || 'daily'),
          JSON.stringify(Array.isArray(lh.completedDates) ? lh.completedDates : []),
          lh.order ?? 99,
          lh.deletedAt || null,
          lh.createdAt || now,
          lh.updatedAt || now,
        );
        merged++;
      }
    }

    for (const lg of body.lifeGoals || []) {
      if (!lg?.id || !lg?.title) continue;
      const cur = db.prepare('SELECT updated_at FROM life_goals WHERE user_id = ? AND id = ?').get(user.id, lg.id);
      if (!cur || (lg.updatedAt || lg.createdAt || '') >= (cur.updated_at || '')) {
        db.prepare(
          `INSERT INTO life_goals (user_id, id, title, area, target_value, current_value, unit, deadline, color, milestones_json, deleted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             title = excluded.title, area = excluded.area, target_value = excluded.target_value,
             current_value = excluded.current_value, unit = excluded.unit, deadline = excluded.deadline,
             color = excluded.color, milestones_json = excluded.milestones_json,
             deleted_at = excluded.deleted_at, updated_at = excluded.updated_at`,
        ).run(
          user.id,
          String(lg.id),
          String(lg.title).slice(0, 140),
          String(lg.area || 'personal'),
          Number(lg.targetValue ?? 100),
          Number(lg.currentValue ?? 0),
          String(lg.unit || '%'),
          lg.deadline || null,
          String(lg.color || '#E4C98B'),
          JSON.stringify(Array.isArray(lg.milestones) ? lg.milestones : []),
          lg.deletedAt || null,
          lg.createdAt || now,
          lg.updatedAt || now,
        );
        merged++;
      }
    }

    return sendJson(res, 200, { ok: true, merged, ...getUserBootstrap(user.id) });
  }

  // GET /api/export.csv (supports month, from, to, type, walletId, categoryId, tag)
  if (pathname === '/api/export.csv' && req.method === 'GET') {
    const month = url.searchParams.get('month');
    const from = url.searchParams.get('from'); // YYYY-MM-DD
    const to = url.searchParams.get('to'); // YYYY-MM-DD
    const qType = url.searchParams.get('type');
    const qWallet = url.searchParams.get('walletId');
    const qCat = url.searchParams.get('categoryId');
    const qTag = url.searchParams.get('tag');

    const data = getUserBootstrap(user.id);
    const catMap = new Map(data.categories.map((c) => [c.id, c.name]));
    const walMap = new Map(data.wallets.map((w) => [w.id, w.name]));
    const chMap = { BANK: 'โอนธนาคาร', TRUEMONEY: 'TrueMoney', USDT: 'USDT', CASH: 'เงินสด' };
    const typeMap = { income: 'รายรับ', expense: 'รายจ่าย', transfer: 'โอนระหว่างวอลเล็ท' };

    const rows = data.transactions.filter((t) => {
      if (t.deletedAt) return false;
      const ymd = t.date.slice(0, 10);
      if (month && !t.date.startsWith(month)) return false;
      if (from && ymd < from) return false;
      if (to && ymd > to) return false;
      if (qType && qType !== 'all' && t.type !== qType) return false;
      if (qWallet && qWallet !== 'all' && t.walletId !== qWallet && t.toWalletId !== qWallet) return false;
      if (qCat && qCat !== 'all' && t.categoryId !== qCat) return false;
      if (qTag && qTag !== 'all' && !(t.tags || []).includes(qTag)) return false;
      return true;
    });

    const lines = [
      [
        'วันที่',
        'เวลา',
        'ประเภท',
        'หมวดหมู่',
        'ร้านค้า/แบรนด์',
        'ช่องทาง',
        'วอลเล็ทต้นทาง',
        'วอลเล็ทปลายทาง',
        'จำนวนเงิน',
        'สกุลเงิน',
        'เรทแลกเปลี่ยน',
        'มูลค่า (THB)',
        'ค่าธรรมเนียม',
        'แท็ก',
        'อ้างอิง',
        'โน้ต',
        'รูปจริง/สลิป',
      ]
        .map(csvCell)
        .join(','),
    ];

    for (const t of rows) {
      const dt = new Date(t.date);
      const dStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const tStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      const mCode =
        t.type === 'transfer' || t.merchantCode === '__NONE__'
          ? null
          : t.merchantCode || detectMerchantCode([t.note, ...(t.tags || []), t.reference].filter(Boolean).join(' '));
      lines.push(
        [
          dStr,
          tStr,
          typeMap[t.type] || t.type,
          t.type === 'transfer' ? 'โอนระหว่างวอลเล็ท' : catMap.get(t.categoryId) || '',
          mCode ? merchantNameByCode(mCode) : '',
          chMap[t.channel] || t.channel,
          walMap.get(t.walletId) || '',
          t.toWalletId ? walMap.get(t.toWalletId) || '' : '',
          t.currency === 'USDT' ? String(t.amount) : Number(t.amount || 0).toFixed(2),
          t.currency,
          t.fxRate,
          t.amountTHB != null ? Number(t.amountTHB).toFixed(2) : '',
          t.fee ? String(t.fee) : '0',
          (t.tags || []).map((x) => `#${x}`).join(' '),
          t.reference || '',
          t.note || '',
          t.slipId ? 'มี' : 'ไม่มี',
        ]
          .map(csvCell)
          .join(','),
      );
    }

    const csv = '\uFEFF' + lines.join('\r\n');
    const fname = `ce-money-tracker-${month || (from ? `${from}_${to || ''}` : 'all')}.csv`;
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fname}"`,
      'Cache-Control': 'no-store',
    });
    res.end(csv);
    return;
  }

  return sendJson(res, 404, { error: 'API endpoint not found' });
}

function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.resolve(DIST_DIR, '.' + reqPath);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': ext === '.html' || ext === '.json' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    fs.createReadStream(indexHtml).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Build not found. Run npm run build first.');
}

const ALLOWED_CLOUD_ORIGINS = new Set([
  'https://ce-money-tracker-pro-4ea46406.base44.app',
  'https://callmeboss721-ops.github.io',
  'https://ce-money-tracker-remix.vercel.app',
]);

function applyTrustedCors(req, res) {
  const origin = String(req.headers.origin || '').trim();
  if (ALLOWED_CLOUD_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Telegram-Init-Data, X-Gemini-Key, X-File-Name, X-Dev-Preview',
    );
    res.setHeader('Vary', 'Origin');
    return true;
  }
  return false;
}

export async function handleApiRequest(req, res) {
  applyTrustedCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const url = new URL(req.url || '/', `${proto}://${req.headers.host || 'localhost'}`);
  if (url.searchParams.has('__path')) {
    url.pathname = url.searchParams.get('__path') || url.pathname;
    url.searchParams.delete('__path');
  }
  try {
    await hydrateFromCloud(db);
    await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      await flushToCloud(db);
    }
  } catch (err) {
    logger.error(`API request failed ${req.method} ${url.pathname}: ${err.message}`);
    if (!res.headersSent) {
      sendJson(res, err.status || 500, { error: err.message || 'เกิดข้อผิดพลาดภายในระบบ' });
    }
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(req, res);
    }
    try {
      serveStatic(req, res, url);
    } catch (err) {
      logger.error(`Static request failed ${req.method} ${url.pathname}: ${err.message}`);
      if (!res.headersSent) {
        sendJson(res, err.status || 500, { error: err.message || 'เกิดข้อผิดพลาดภายในระบบ' });
      }
    }
  });

  hydrateFromCloud(db, { force: true }).finally(() => {
    startBotAndScheduler();
    server.listen(PORT, '0.0.0.0', () => {
      logger.info(`CE Money Tracker Pro server listening on http://0.0.0.0:${PORT}`);
    });
  });
}
