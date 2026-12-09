import { db, getUserBootstrap, roundAmount } from './db.js';
import { writeNeonDailySnapshot } from './cloudStore.js';
import { logger } from './logger.js';

function bangkokDateYmd() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function computeServerPortfolioMetrics(boot) {
  const activeWallets = (boot.wallets || []).filter((w) => !w.deletedAt);
  const activeTx = (boot.transactions || []).filter((t) => !t.deletedAt);
  const activeCategories = boot.categories || [];
  const usdtRate = Number(boot.usdtRate || 34.5);
  const fxMap = {
    THB: 1,
    USDT: usdtRate,
    USDC: usdtRate,
    USD: usdtRate,
    BTC: 2950000,
    ETH: 92000,
    SOL: 5200,
    BNB: 21500,
    ...(boot.settings?.fxRates || {}),
  };

  const toThb = (amount, currency, explicitFx) => {
    const cur = String(currency || 'THB').toUpperCase();
    if (cur === 'THB') return roundAmount(amount, 'THB');
    const rate = explicitFx > 0 ? Number(explicitFx) : Number(fxMap[cur] || usdtRate);
    return roundAmount(Number(amount || 0) * rate, 'THB');
  };

  const balMap = new Map();
  for (const w of activeWallets) {
    balMap.set(w.id, Number(w.initialBalance || 0));
  }

  for (const tx of activeTx) {
    const prev = balMap.get(tx.walletId) ?? 0;
    if (tx.type === 'income') {
      balMap.set(tx.walletId, prev + Number(tx.amount || 0));
    } else if (tx.type === 'expense') {
      balMap.set(tx.walletId, prev - Number(tx.amount || 0));
    } else if (tx.type === 'transfer') {
      balMap.set(tx.walletId, prev - Number(tx.amount || 0) - Number(tx.fee || 0));
      if (tx.toWalletId && balMap.has(tx.toWalletId)) {
        const destPrev = balMap.get(tx.toWalletId) ?? 0;
        const credit = tx.toAmount != null ? Number(tx.toAmount) : Number(tx.amount || 0);
        balMap.set(tx.toWalletId, destPrev + credit);
      }
    }
  }

  const walletSummaries = activeWallets.map((w) => {
    const nativeBal = roundAmount(balMap.get(w.id) ?? 0, w.currency || 'THB');
    const balThb = toThb(nativeBal, w.currency || 'THB');
    return {
      wallet_id: w.id,
      name: w.name,
      provider_code: w.providerCode || '',
      group: w.group || 'bank',
      currency: w.currency || 'THB',
      balance: nativeBal,
      balance_thb: balThb,
    };
  });

  const totalNetWorthTHB = roundAmount(
    walletSummaries.reduce((sum, w) => sum + Number(w.balance_thb || 0), 0),
    'THB',
  );

  const curYm = bangkokDateYmd().slice(0, 7);
  let monthIncomeTHB = 0;
  let monthExpenseTHB = 0;
  for (const tx of activeTx) {
    if (!String(tx.date || '').startsWith(curYm)) continue;
    const thb = tx.amountTHB != null ? Number(tx.amountTHB) : toThb(tx.amount, tx.currency, tx.fxRate);
    if (tx.type === 'income') monthIncomeTHB += thb;
    else if (tx.type === 'expense') monthExpenseTHB += thb;
  }

  const walletNameMap = new Map(activeWallets.map((w) => [w.id, w.name]));
  const catNameMap = new Map(activeCategories.map((c) => [c.id, c.name]));

  const txRows = activeTx.slice(0, 500).map((t) => ({
    tx_id: t.id,
    tx_type: ['income', 'expense', 'transfer'].includes(t.type) ? t.type : 'expense',
    amount: Number(t.amount || 0),
    currency: t.currency || 'THB',
    amount_thb: t.amountTHB != null ? Number(t.amountTHB) : toThb(t.amount, t.currency, t.fxRate),
    wallet_id: t.walletId || '',
    wallet_name: walletNameMap.get(t.walletId) || '',
    category_name: catNameMap.get(t.categoryId) || '',
    tx_date: t.date || new Date().toISOString(),
    note: String(t.note || '').slice(0, 500),
    reference: String(t.reference || '').slice(0, 120),
  }));

  return {
    totalNetWorthTHB,
    monthIncomeTHB: roundAmount(monthIncomeTHB, 'THB'),
    monthExpenseTHB: roundAmount(monthExpenseTHB, 'THB'),
    walletsCount: activeWallets.length,
    transactionsCount: activeTx.length,
    walletSummaries,
    txRows,
  };
}

async function trySyncUserSnapshotToBase44(boot, metrics, snapDate, nowIso) {
  const savedB44 = boot.settings?.cloudIntegrations?.base44 || {};
  const appId = String(savedB44.appId || process.env.BASE44_APP_ID || process.env.VITE_BASE44_APP_ID || '').trim();
  if (!appId) return { attempted: false, synced: false };
  const token = String(savedB44.token || process.env.BASE44_USER_TOKEN || '').trim() || undefined;
  const entityName = String(savedB44.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';

  try {
    const { createClient } = await import('@base44/sdk');
    const base44 = createClient({
      appId,
      ...(token ? { token } : {}),
      options: { onError: () => {} },
    });

    if (metrics.walletSummaries.length > 0 && base44.entities?.Wallet) {
      await base44.entities.Wallet.upsert(
        metrics.walletSummaries.map((w) => ({ ...w, synced_at: nowIso })),
        { key: 'wallet_id' },
      );
    }
    if (metrics.txRows.length > 0 && base44.entities?.Transaction) {
      await base44.entities.Transaction.upsert(
        metrics.txRows.map((t) => ({ ...t, synced_at: nowIso })),
        { key: 'tx_id' },
      );
    }
    await base44.entities[entityName].create({
      title: `Daily Cron Snapshot ${snapDate}`,
      syncedAtIso: nowIso,
      totalNetWorthTHB: metrics.totalNetWorthTHB,
      monthIncomeTHB: metrics.monthIncomeTHB,
      monthExpenseTHB: metrics.monthExpenseTHB,
      walletsCount: metrics.walletsCount,
      transactionsCount: metrics.transactionsCount,
      payloadJson: JSON.stringify({
        snapDate,
        exportedAt: nowIso,
        wallets: metrics.walletSummaries,
      }).slice(0, 250000),
    });

    return { attempted: true, synced: true, appId };
  } catch (err) {
    logger.warn(`Daily Cron Base44 sync skipped/failed (${appId}): ${err?.message || err}`);
    return { attempted: true, synced: false, error: err?.message || String(err) };
  }
}

export async function captureDailySnapshotForUser(userId, { source = 'cron', syncBase44 = true } = {}) {
  const boot = getUserBootstrap(userId);
  const snapDate = bangkokDateYmd();
  const nowIso = new Date().toISOString();
  const metrics = computeServerPortfolioMetrics(boot);

  const b44Res = syncBase44
    ? await trySyncUserSnapshotToBase44(boot, metrics, snapDate, nowIso)
    : { attempted: false, synced: false };

  const sanitizedPayload = JSON.stringify({
    snapDate,
    capturedAt: nowIso,
    source,
    totalNetWorthTHB: metrics.totalNetWorthTHB,
    monthIncomeTHB: metrics.monthIncomeTHB,
    monthExpenseTHB: metrics.monthExpenseTHB,
    wallets: metrics.walletSummaries,
  });

  const prev = db
    .prepare('SELECT created_at, base44_synced FROM daily_snapshots WHERE user_id = ? AND snap_date = ?')
    .get(userId, snapDate);
  const base44SyncedFlag = b44Res.synced || Boolean(prev?.base44_synced) ? 1 : 0;

  db.prepare(
    `INSERT INTO daily_snapshots (
      user_id, snap_date, total_net_worth_thb, month_income_thb, month_expense_thb,
      wallets_count, transactions_count, base44_synced, source, payload_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, snap_date) DO UPDATE SET
      total_net_worth_thb = excluded.total_net_worth_thb,
      month_income_thb = excluded.month_income_thb,
      month_expense_thb = excluded.month_expense_thb,
      wallets_count = excluded.wallets_count,
      transactions_count = excluded.transactions_count,
      base44_synced = excluded.base44_synced,
      source = excluded.source,
      payload_json = excluded.payload_json,
      updated_at = excluded.updated_at`,
  ).run(
    userId,
    snapDate,
    metrics.totalNetWorthTHB,
    metrics.monthIncomeTHB,
    metrics.monthExpenseTHB,
    metrics.walletsCount,
    metrics.transactionsCount,
    base44SyncedFlag,
    source,
    sanitizedPayload,
    prev?.created_at || nowIso,
    nowIso,
  );

  await writeNeonDailySnapshot({
    user_id: userId,
    snap_date: snapDate,
    total_net_worth_thb: metrics.totalNetWorthTHB,
    month_income_thb: metrics.monthIncomeTHB,
    month_expense_thb: metrics.monthExpenseTHB,
    wallets_count: metrics.walletsCount,
    transactions_count: metrics.transactionsCount,
    base44_synced: base44SyncedFlag,
    source,
    payload_json: sanitizedPayload,
  });

  return {
    snapDate,
    totalNetWorthTHB: metrics.totalNetWorthTHB,
    monthIncomeTHB: metrics.monthIncomeTHB,
    monthExpenseTHB: metrics.monthExpenseTHB,
    walletsCount: metrics.walletsCount,
    transactionsCount: metrics.transactionsCount,
    base44Synced: Boolean(base44SyncedFlag),
    base44Attempted: b44Res.attempted,
    source,
    updatedAt: nowIso,
  };
}

export async function runDailySnapshotsCron() {
  const users = db.prepare('SELECT id FROM users').all();
  let snapshotsCaptured = 0;
  let base44SyncedUsers = 0;
  for (const u of users) {
    const snap = await captureDailySnapshotForUser(u.id, { source: 'cron', syncBase44: true });
    snapshotsCaptured += 1;
    if (snap.base44Synced) base44SyncedUsers += 1;
  }
  return { snapshotsCaptured, base44SyncedUsers };
}

export function listDailySnapshotsForUser(userId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(90, Number(limit) || 30));
  const rows = db
    .prepare(
      `SELECT snap_date, total_net_worth_thb, month_income_thb, month_expense_thb,
              wallets_count, transactions_count, base44_synced, source, updated_at
       FROM daily_snapshots
       WHERE user_id = ?
       ORDER BY snap_date DESC
       LIMIT ?`,
    )
    .all(userId, safeLimit);

  return rows.map((r) => ({
    snapDate: r.snap_date,
    totalNetWorthTHB: Number(r.total_net_worth_thb || 0),
    monthIncomeTHB: Number(r.month_income_thb || 0),
    monthExpenseTHB: Number(r.month_expense_thb || 0),
    walletsCount: Number(r.wallets_count || 0),
    transactionsCount: Number(r.transactions_count || 0),
    base44Synced: Boolean(r.base44_synced),
    source: r.source || 'cron',
    updatedAt: r.updated_at,
  }));
}
