/**
 * Isomorphic 30-Day Cashflow Runway & Per-Wallet Bill Protection Engine
 * Shared between Browser UI (ExecutiveSuites.jsx / Overview.jsx) and Telegram Bot (server/bot.js)
 */

import { DEFAULT_MARKET_RATES_THB } from './cryptoHub.js';

function toYmd(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addStepYmd(ymd, freq) {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (freq === 'daily') dt.setDate(dt.getDate() + 1);
  else if (freq === 'weekly') dt.setDate(dt.getDate() + 7);
  else if (freq === 'yearly') dt.setFullYear(dt.getFullYear() + 1);
  else dt.setMonth(dt.getMonth() + 1);
  return toYmd(dt);
}

export function compute30DayRunway({
  wallets = [],
  transactions = [],
  recurring = [],
  lifeTasks = [],
  categories = [],
  usdtRate = 34.5,
  fxRates = {},
}) {
  const fx = { ...DEFAULT_MARKET_RATES_THB, USDT: Number(usdtRate || 34.5), ...fxRates };
  const toThb = (amt, cur = 'THB', explicitRate = 1) => {
    const n = Number(amt || 0);
    if (!cur || cur === 'THB') return n;
    const key = String(cur).toUpperCase();
    const r = Number(explicitRate) > 0 && explicitRate !== 1 ? Number(explicitRate) : Number(fx[key] || usdtRate || 34.5);
    return n * r;
  };

  const activeWallets = wallets.filter((w) => !w.deletedAt);
  const activeTx = transactions.filter((t) => !t.deletedAt);
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  // 1. Current balance per wallet (native + THB)
  const walletStats = activeWallets.map((w) => {
    let bal = Number(w.initialBalance || 0);
    for (const t of activeTx) {
      if (t.type === 'transfer') {
        if (t.walletId === w.id) bal -= Number(t.amount || 0) + Number(t.fee || 0);
        if (t.toWalletId === w.id) bal += Number(t.toAmount ?? t.amount ?? 0);
      } else if (t.walletId === w.id) {
        bal += t.type === 'income' ? Number(t.amount || 0) : -Number(t.amount || 0);
      }
    }
    const balThb = toThb(bal, w.currency || 'THB');
    return {
      id: w.id,
      name: w.name,
      providerCode: w.providerCode || 'CASH',
      currency: w.currency || 'THB',
      balance: bal,
      balanceTHB: balThb,
      upcomingOutTHB: 0,
      upcomingInTHB: 0,
      items: [],
    };
  });
  const walletMap = new Map(walletStats.map((w) => [w.id, w]));
  const currentNetWorthTHB = walletStats.reduce((s, w) => s + w.balanceTHB, 0);

  // 2. Collect upcoming 30-day scheduled items (Recurring Rules + Life OS Linked Bills)
  const now = new Date();
  const todayYmd = toYmd(now);
  const endDt = new Date(now);
  endDt.setDate(endDt.getDate() + 30);
  const endYmd = toYmd(endDt);

  const upcomingItems = [];

  for (const r of recurring) {
    if (r.deletedAt || r.active === false) continue;
    let cursor = (r.nextRunDate || todayYmd).slice(0, 10);
    let safety = 0;
    while (cursor && cursor <= endYmd && safety < 35) {
      safety++;
      if (cursor >= todayYmd || safety === 1) {
        const amtThb = toThb(r.amount, r.currency || 'THB', r.fxRate);
        if (amtThb > 0 && r.type !== 'transfer') {
          const wStat = walletMap.get(r.walletId) || walletStats[0] || null;
          const entry = {
            id: `rec_${r.id}_${cursor}`,
            source: 'recurring',
            dateYmd: cursor,
            type: r.type === 'income' ? 'income' : 'expense',
            title: r.note || catMap.get(r.categoryId) || 'รายการประจำ',
            amount: Number(r.amount || 0),
            currency: r.currency || 'THB',
            amountTHB: Math.round(amtThb * 100) / 100,
            walletId: wStat?.id || r.walletId,
            walletName: wStat?.name || 'บัญชีหลัก',
            categoryId: r.categoryId,
          };
          upcomingItems.push(entry);
          if (wStat) {
            if (entry.type === 'income') wStat.upcomingInTHB += entry.amountTHB;
            else wStat.upcomingOutTHB += entry.amountTHB;
            wStat.items.push(entry);
          }
        }
      }
      const next = addStepYmd(cursor, r.frequency || 'monthly');
      if (!next || next <= cursor) break;
      cursor = next;
    }
  }

  for (const task of lifeTasks) {
    if (task.deletedAt || task.status === 'done' || task.linkedTxId) continue;
    const ltx = task.linkedTx;
    if (!ltx?.enabled || !(Number(ltx.amount) > 0)) continue;
    const dueYmd = task.dueDate ? task.dueDate.slice(0, 10) : todayYmd;
    if (dueYmd > endYmd) continue;
    const amtThb = toThb(ltx.amount, ltx.currency || 'THB');
    const wStat = walletMap.get(ltx.walletId) || walletStats[0] || null;
    const entry = {
      id: `task_${task.id}`,
      source: 'life_task',
      dateYmd: dueYmd,
      type: ltx.type === 'income' ? 'income' : 'expense',
      title: task.title || 'บิลสิ่งที่ต้องทำ',
      amount: Number(ltx.amount),
      currency: ltx.currency || 'THB',
      amountTHB: Math.round(amtThb * 100) / 100,
      walletId: wStat?.id || null,
      walletName: wStat?.name || 'บัญชีหลัก',
      categoryId: ltx.categoryId || 'exp-bills',
    };
    upcomingItems.push(entry);
    if (wStat) {
      if (entry.type === 'income') wStat.upcomingInTHB += entry.amountTHB;
      else wStat.upcomingOutTHB += entry.amountTHB;
      wStat.items.push(entry);
    }
  }

  upcomingItems.sort((a, b) => a.dateYmd.localeCompare(b.dateYmd));

  const scheduledOut30d = upcomingItems
    .filter((i) => i.type === 'expense')
    .reduce((s, i) => s + i.amountTHB, 0);
  const scheduledIn30d = upcomingItems
    .filter((i) => i.type === 'income')
    .reduce((s, i) => s + i.amountTHB, 0);

  // 3. Historical 30-day average daily burn (for realistic runway estimation)
  const past30Dt = new Date(now);
  past30Dt.setDate(past30Dt.getDate() - 30);
  const past30Ymd = toYmd(past30Dt);
  let past30ExpenseTHB = 0;
  for (const t of activeTx) {
    if (t.type !== 'expense') continue;
    const dYmd = String(t.date || '').slice(0, 10);
    if (dYmd >= past30Ymd && dYmd <= todayYmd) {
      past30ExpenseTHB += Number(t.amountTHB ?? toThb(t.amount, t.currency, t.fxRate));
    }
  }
  const avgDailyBurnTHB = past30ExpenseTHB > 0 ? past30ExpenseTHB / 30 : scheduledOut30d / 30;
  const runwayDays = avgDailyBurnTHB > 0 ? Math.max(0, Math.round(currentNetWorthTHB / avgDailyBurnTHB)) : null;

  // 4. Per-wallet shortfall warnings (when scheduled 30d outflows > current balance + scheduled inflows)
  const shortfallWallets = walletStats
    .map((w) => {
      const projected = w.balanceTHB + w.upcomingInTHB - w.upcomingOutTHB;
      return {
        ...w,
        projectedTHB: Math.round(projected * 100) / 100,
        shortfallTHB: projected < 0 ? Math.round(Math.abs(projected) * 100) / 100 : 0,
      };
    })
    .filter((w) => w.shortfallTHB > 0);

  const projectedNetWorth30d = Math.round((currentNetWorthTHB + scheduledIn30d - scheduledOut30d) * 100) / 100;

  return {
    todayYmd,
    endYmd,
    currentNetWorthTHB: Math.round(currentNetWorthTHB * 100) / 100,
    scheduledOut30d: Math.round(scheduledOut30d * 100) / 100,
    scheduledIn30d: Math.round(scheduledIn30d * 100) / 100,
    projectedNetWorth30d,
    avgDailyBurnTHB: Math.round(avgDailyBurnTHB * 100) / 100,
    runwayDays,
    upcomingItems,
    walletForecasts: walletStats.map((w) => ({
      ...w,
      projectedTHB: Math.round((w.balanceTHB + w.upcomingInTHB - w.upcomingOutTHB) * 100) / 100,
    })),
    shortfallWallets,
  };
}
