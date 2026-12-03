import { DEFAULT_CATEGORIES } from './categories';
import { round2, round4 } from './format';
import { detectMerchantCode, merchantNameByCode } from './merchantRules';
import { normalizeCounterpartyKey } from './slipIntelligence';

/**
 * Crash-proof local persistence engine (IndexedDB / localStorage / Memory fallback).
 * Enables 100% full functionality in standalone .html artifacts, offline PWAs,
 * and sandboxed mobile WebViews without requiring localhost server connectivity.
 */
const BASE_STORAGE_KEY = 'ce_money_tracker_standalone_v4';
let memoryState = null;

function getTelegramWebUser() {
  try {
    return window.Telegram?.WebApp?.initDataUnsafe?.user || null;
  } catch {
    return null;
  }
}

function getStorageKey() {
  const tgUser = getTelegramWebUser();
  if (tgUser?.id) return `ce_money_tracker_tg_${tgUser.id}_v4`;
  return BASE_STORAGE_KEY;
}

export function safeSessionGet(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSessionSet(key, val) {
  try {
    if (val === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, val);
  } catch {
    /* sandboxed iframe ignore */
  }
}

function makeUid() {
  try {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function defaultState() {
  const now = new Date().toISOString();
  const tgUser = getTelegramWebUser();
  return {
    user: tgUser?.id
      ? {
          id: `tg_${tgUser.id}`,
          telegramId: String(tgUser.id),
          firstName: tgUser.first_name || 'Telegram User',
          lastName: tgUser.last_name || '',
          username: tgUser.username || '',
          photoUrl: tgUser.photo_url || '',
          authMode: 'telegram_local',
        }
      : {
          id: 'local_owner',
          telegramId: null,
          firstName: 'บัญชีส่วนตัว',
          lastName: '',
          username: '',
          photoUrl: '',
          authMode: 'local',
        },
    settings: { hideBalance: false, yearFormat: 'BE', theme: 'daylight', fxRates: { USDT: 34.5 }, ownerAliases: '' },
    usdtRate: 34.5,
    pinHash: null,
    botPrefs: { budgetAlerts: true, recurringAlerts: true, dailySummary: false, dailyHour: 20 },
    wallets: [
      { id: 'w-cash-default', providerCode: 'CASH', group: 'cash', name: 'เงินสด', last4: null, initialBalance: 0, currency: 'THB', order: 0, deletedAt: null, createdAt: now, updatedAt: now },
      { id: 'w-bank-default', providerCode: 'KBANK', group: 'bank', name: 'K PLUS', last4: null, initialBalance: 0, currency: 'THB', order: 1, deletedAt: null, createdAt: now, updatedAt: now },
      { id: 'w-truemoney-default', providerCode: 'TRUEMONEY', group: 'ewallet', name: 'TrueMoney', last4: null, initialBalance: 0, currency: 'THB', order: 2, deletedAt: null, createdAt: now, updatedAt: now },
      { id: 'w-usdt-default', providerCode: 'USDT', group: 'crypto', name: 'USDT Wallet', last4: null, initialBalance: 0, currency: 'USDT', order: 3, deletedAt: null, createdAt: now, updatedAt: now },
    ],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, createdAt: now, updatedAt: now })),
    transactions: [],
    budgets: [],
    recurring: [],
    notifications: [],
    history: [],
    counterpartyRules: [],
    lifeTasks: [],
    lifeHabits: [],
    lifeGoals: [],
    lifeSync: {
      calendarPath: null,
      hasNotionToken: false,
      notionDatabaseId: '',
      notionDatabaseTitle: '',
      notionDatabaseUrl: '',
      notionLastSyncAt: null,
      autoSyncNotion: true,
    },
    slips: {}, // slipId -> dataUrl
  };
}

function loadState() {
  if (memoryState) return memoryState;
  try {
    const raw = window.localStorage.getItem(getStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      const base = defaultState();
      // Additive category merge
      const haveCat = new Set((parsed.categories || []).map((c) => c.id));
      const mergedCats = [...(parsed.categories || [])];
      for (const dc of base.categories) if (!haveCat.has(dc.id)) mergedCats.push(dc);
      memoryState = {
        ...base,
        ...parsed,
        user: getTelegramWebUser()?.id ? base.user : parsed.user || base.user,
        categories: mergedCats,
        counterpartyRules: Array.isArray(parsed.counterpartyRules) ? parsed.counterpartyRules : [],
        lifeTasks: Array.isArray(parsed.lifeTasks) ? parsed.lifeTasks : [],
        lifeHabits: Array.isArray(parsed.lifeHabits) ? parsed.lifeHabits : [],
        lifeGoals: Array.isArray(parsed.lifeGoals) ? parsed.lifeGoals : [],
        lifeSync: { ...base.lifeSync, ...(parsed.lifeSync || {}) },
        settings: { ...base.settings, ...(parsed.settings || {}) },
      };
      return memoryState;
    }
  } catch {
    /* sandboxed iframe — use memoryState */
  }
  memoryState = defaultState();
  saveState(memoryState);
  return memoryState;
}

function saveState(st) {
  memoryState = st;
  try {
    window.localStorage.setItem(getStorageKey(), JSON.stringify(st));
  } catch {
    /* quota or sandboxed iframe — keep in memoryState */
  }
}

function simplePinHash(pin) {
  let h = 2166136261;
  const s = `ce-salt-v4:${pin}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'fnv:' + (h >>> 0).toString(16);
}

function fileToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('อ่านไฟล์รูปไม่สำเร็จ'));
    fr.readAsDataURL(blob);
  });
}

function advanceDateStr(ymd, freq) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (freq === 'daily') dt.setDate(dt.getDate() + 1);
  else if (freq === 'weekly') dt.setDate(dt.getDate() + 7);
  else if (freq === 'yearly') dt.setFullYear(dt.getFullYear() + 1);
  else dt.setMonth(dt.getMonth() + 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function runDueRecurringLocal(st) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let changed = false;

  for (const r of st.recurring) {
    if (!r.active || r.deletedAt || r.nextRunDate > today) continue;
    let runDate = r.nextRunDate;
    let safety = 0;
    while (runDate <= today && safety < 24) {
      safety++;
      const txId = makeUid();
      const now = new Date().toISOString();
      const txIso = new Date(`${runDate}T09:00:00`).toISOString();
      const fx = r.currency === 'THB' ? 1 : Number(r.fxRate || st.usdtRate || 34.5);
      const amtThb = r.currency === 'THB' ? round2(r.amount) : fx > 0 ? round2(r.amount * fx) : null;
      st.transactions.unshift({
        id: txId,
        type: r.type,
        amount: r.amount,
        currency: r.currency || 'THB',
        fxRate: fx,
        amountTHB: amtThb,
        categoryId: r.categoryId || 'exp-other',
        walletId: r.walletId,
        toWalletId: r.toWalletId || null,
        toAmount: r.type === 'transfer' ? r.amount : null,
        fee: 0,
        channel: r.channel || 'CASH',
        merchantCode: r.merchantCode || null,
        date: txIso,
        reference: r.reference || '',
        note: r.note ? `[รายการประจำ] ${r.note}` : '[รายการประจำ]',
        slipId: null,
        tags: r.tags || [],
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      st.history.unshift({
        id: makeUid(),
        txId,
        action: 'create',
        summary: `สร้างอัตโนมัติจากรายการประจำ (${runDate})`,
        snapshot: { amount: r.amount, currency: r.currency },
        changedAt: now,
      });
      runDate = advanceDateStr(runDate, r.frequency);
      changed = true;
    }
    r.nextRunDate = runDate;
  }
  if (changed) saveState(st);
}

export const localEngine = {
  bootstrap() {
    const st = loadState();
    runDueRecurringLocal(st);
    return {
      user: st.user,
      wallets: [...st.wallets],
      categories: [...st.categories],
      transactions: [...st.transactions],
      budgets: [...st.budgets],
      recurring: [...st.recurring],
      notifications: [...st.notifications],
      history: [...st.history],
      counterpartyRules: [...(st.counterpartyRules || [])],
      lifeTasks: [...(st.lifeTasks || [])],
      lifeHabits: [...(st.lifeHabits || [])],
      lifeGoals: [...(st.lifeGoals || [])],
      lifeSync: { ...(st.lifeSync || {}) },
      settings: { ...st.settings },
      usdtRate: st.usdtRate,
      hasPin: Boolean(st.pinHash),
      botPrefs: { ...st.botPrefs },
      botConfigured: false,
    };
  },

  async saveTransaction(draft, slip) {
    const st = loadState();
    const now = new Date().toISOString();
    const idx = draft.id ? st.transactions.findIndex((t) => t.id === draft.id) : -1;
    const prev = idx >= 0 ? st.transactions[idx] : null;

    let slipId = prev?.slipId ?? null;
    if (slip instanceof Blob) {
      slipId = makeUid();
      st.slips[slipId] = await fileToDataUrl(slip);
    } else if (slip === null) {
      slipId = null;
    }

    const cur = String(draft.currency || 'THB').toUpperCase();
    const amount = cur === 'USDT' ? round4(draft.amount) : round2(draft.amount);
    const fx = cur === 'THB' ? 1 : Number(draft.fxRate ?? 0);
    const amountTHB = cur === 'THB' ? round2(amount) : fx > 0 ? round2(amount * fx) : null;

    let toAmount = null;
    if (draft.type === 'transfer') {
      const destW = st.wallets.find((w) => w.id === draft.toWalletId);
      const destCur = destW?.currency || 'THB';
      if (draft.toAmount != null && Number(draft.toAmount) > 0) toAmount = Number(draft.toAmount);
      else if (cur === destCur) toAmount = amount;
      else if (fx > 0) toAmount = cur !== 'THB' && destCur === 'THB' ? round2(amount * fx) : round4(amount / fx);
      else toAmount = amount;
    }

    const rec = {
      ...prev,
      ...draft,
      id: prev?.id || draft.id || makeUid(),
      amount,
      currency: cur,
      fxRate: fx,
      amountTHB,
      categoryId: draft.type === 'transfer' ? 'transfer' : draft.categoryId,
      toWalletId: draft.type === 'transfer' ? draft.toWalletId : null,
      toAmount,
      fee: draft.type === 'transfer' ? Number(draft.fee || 0) : 0,
      slipId,
      slipHash: draft.slipHash || prev?.slipHash || null,
      counterpartyName: draft.counterpartyName || prev?.counterpartyName || null,
      tags: Array.isArray(draft.tags) ? draft.tags : [],
      deletedAt: null,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };

    if (idx >= 0) st.transactions[idx] = rec;
    else st.transactions.unshift(rec);

    // Smart Counterparty Memory: auto-learn category, brand, and tags for future slips!
    if (rec.type !== 'transfer' && rec.counterpartyName && rec.categoryId) {
      const cpKey = normalizeCounterpartyKey(rec.counterpartyName);
      if (cpKey && cpKey.length >= 2) {
        if (!Array.isArray(st.counterpartyRules)) st.counterpartyRules = [];
        const disp = (rec.note ? String(rec.note).split('·')[0].trim() : rec.counterpartyName).slice(0, 80) || rec.counterpartyName;
        const mCode = rec.merchantCode && rec.merchantCode !== '__NONE__' ? rec.merchantCode : null;
        const rIdx = st.counterpartyRules.findIndex((r) => r.key === cpKey);
        const nextRule = {
          key: cpKey,
          displayName: disp,
          categoryId: rec.categoryId,
          merchantCode: mCode || (rIdx >= 0 ? st.counterpartyRules[rIdx].merchantCode : null),
          tags: rec.tags?.length ? [...rec.tags] : rIdx >= 0 ? st.counterpartyRules[rIdx].tags || [] : [],
          type: rec.type,
          updatedAt: now,
        };
        if (rIdx >= 0) st.counterpartyRules[rIdx] = nextRule;
        else st.counterpartyRules.unshift(nextRule);
      }
    }

    st.history.unshift({
      id: makeUid(),
      txId: rec.id,
      action: prev ? 'update' : 'create',
      summary: `${prev ? 'แก้ไขยอดเป็น' : 'สร้างรายการ'} ${rec.amount} ${rec.currency}${rec.note ? ` (${rec.note})` : ''}`,
      snapshot: { amount: rec.amount, currency: rec.currency, note: rec.note },
      changedAt: now,
    });

    // Budget alert check
    if (rec.type === 'expense' && amountTHB > 0) {
      const b = st.budgets.find((x) => x.categoryId === rec.categoryId && !x.deletedAt);
      if (b && b.amount > 0) {
        const ym = rec.date.slice(0, 7);
        const spent = st.transactions
          .filter((t) => !t.deletedAt && t.type === 'expense' && t.categoryId === rec.categoryId && t.date.startsWith(ym))
          .reduce((s, t) => s + Number(t.amountTHB || 0), 0);
        const pct = (spent / b.amount) * 100;
        const level = pct >= 100 ? 'over' : pct >= 70 ? 'warn' : 'ok';
        if (level !== 'ok') {
          const nId = `budget-${b.id}-${ym}-${level}`;
          if (!st.notifications.some((n) => n.id === nId)) {
            const cat = st.categories.find((c) => c.id === rec.categoryId);
            st.notifications.unshift({
              id: nId,
              title: level === 'over' ? `เกินงบแล้ว: ${cat?.name || ''}` : `ใกล้ถึงลิมิต: ${cat?.name || ''}`,
              body: `ใช้ไป ฿ ${spent.toFixed(2)} จากงบ ฿ ${b.amount.toFixed(2)}`,
              read: false,
              createdAt: now,
            });
          }
        }
      }
    }

    saveState(st);
    return rec;
  },

  deleteTransaction(id) {
    const st = loadState();
    const now = new Date().toISOString();
    const t = st.transactions.find((x) => x.id === id);
    if (t) {
      t.deletedAt = now;
      t.updatedAt = now;
      st.history.unshift({
        id: makeUid(),
        txId: id,
        action: 'delete',
        summary: `ย้ายรายการ ${t.amount} ${t.currency} ไปถังขยะ`,
        snapshot: { amount: t.amount, currency: t.currency },
        changedAt: now,
      });
      saveState(st);
    }
  },

  fetchTxHistory(txId) {
    const st = loadState();
    return st.history.filter((h) => h.txId === txId);
  },

  getSlipUrl(slipId) {
    const st = loadState();
    return st.slips?.[slipId] || null;
  },

  saveWallet(w) {
    const st = loadState();
    const now = new Date().toISOString();
    const last4 = w.last4 ? String(w.last4).replace(/\D/g, '').slice(-4) : null;
    const idx = w.id ? st.wallets.findIndex((x) => x.id === w.id) : -1;
    const prev = idx >= 0 ? st.wallets[idx] : null;
    const cur = String(w.currency || 'THB').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'THB';
    const dec = cur === 'BTC' ? 8 : cur === 'ETH' ? 6 : ['USDT', 'USDC', 'SOL', 'BNB', 'XRP'].includes(cur) ? 4 : 2;
    const factor = 10 ** dec;
    const roundedInit = Math.round((Number(w.initialBalance || 0) + Number.EPSILON) * factor) / factor;
    const rec = {
      order: st.wallets.length,
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...w,
      id: prev?.id || w.id || makeUid(),
      currency: cur,
      last4: last4 && last4.length === 4 ? last4 : null,
      initialBalance: roundedInit,
      updatedAt: now,
    };
    if (idx >= 0) st.wallets[idx] = rec;
    else st.wallets.push(rec);
    saveState(st);
    return rec.id;
  },

  deleteWallet(id) {
    const st = loadState();
    const w = st.wallets.find((x) => x.id === id);
    if (w) {
      w.deletedAt = new Date().toISOString();
      saveState(st);
    }
  },

  saveCategory(c) {
    const st = loadState();
    const now = new Date().toISOString();
    const idx = c.id ? st.categories.findIndex((x) => x.id === c.id) : -1;
    const prev = idx >= 0 ? st.categories[idx] : null;
    const id = prev?.id || c.id || makeUid();
    const rec = {
      order: st.categories.length,
      isDefault: false,
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...c,
      id,
      updatedAt: now,
    };
    if (idx >= 0) st.categories[idx] = rec;
    else st.categories.push(rec);
    saveState(st);
    return id;
  },

  deleteCategory(id) {
    const st = loadState();
    const c = st.categories.find((x) => x.id === id);
    if (c) {
      c.deletedAt = new Date().toISOString();
      saveState(st);
    }
  },

  saveBudget(b) {
    const st = loadState();
    const now = new Date().toISOString();
    const idx = st.budgets.findIndex((x) => x.id === b.id || (x.categoryId === b.categoryId && !x.deletedAt));
    const prev = idx >= 0 ? st.budgets[idx] : null;
    const rec = {
      period: 'monthly',
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...b,
      id: prev?.id || b.id || makeUid(),
      amount: round2(b.amount),
      updatedAt: now,
    };
    if (idx >= 0) st.budgets[idx] = rec;
    else st.budgets.push(rec);
    saveState(st);
  },

  deleteBudget(id) {
    const st = loadState();
    const b = st.budgets.find((x) => x.id === id);
    if (b) {
      b.deletedAt = new Date().toISOString();
      saveState(st);
    }
  },

  saveRecurring(r) {
    const st = loadState();
    const now = new Date().toISOString();
    const idx = r.id ? st.recurring.findIndex((x) => x.id === r.id) : -1;
    const prev = idx >= 0 ? st.recurring[idx] : null;
    const rec = {
      active: true,
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...r,
      id: prev?.id || r.id || makeUid(),
      updatedAt: now,
    };
    if (idx >= 0) st.recurring[idx] = rec;
    else st.recurring.push(rec);
    runDueRecurringLocal(st);
    saveState(st);
  },

  deleteRecurring(id) {
    const st = loadState();
    const r = st.recurring.find((x) => x.id === id);
    if (r) {
      r.deletedAt = new Date().toISOString();
      saveState(st);
    }
  },

  runRecurringNow(id) {
    const st = loadState();
    const r = st.recurring.find((x) => x.id === id);
    if (!r) return;
    const now = new Date().toISOString();
    const fx = r.currency === 'THB' ? 1 : Number(r.fxRate || st.usdtRate || 34.5);
    const txId = makeUid();
    st.transactions.unshift({
      id: txId,
      type: r.type,
      amount: r.amount,
      currency: r.currency || 'THB',
      fxRate: fx,
      amountTHB: r.currency === 'THB' ? round2(r.amount) : round2(r.amount * fx),
      categoryId: r.categoryId || 'exp-other',
      walletId: r.walletId,
      toWalletId: r.toWalletId || null,
      toAmount: r.type === 'transfer' ? r.amount : null,
      fee: 0,
      channel: r.channel || 'CASH',
      date: now,
      reference: r.reference || '',
      note: r.note ? `[รายการประจำ] ${r.note}` : '[รายการประจำ]',
      slipId: null,
      tags: r.tags || [],
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    saveState(st);
  },

  restoreTrashItem(kind, id) {
    const st = loadState();
    const map = {
      transaction: st.transactions,
      wallet: st.wallets,
      category: st.categories,
      budget: st.budgets,
      recurring: st.recurring,
      life_task: st.lifeTasks,
      life_habit: st.lifeHabits,
      life_goal: st.lifeGoals,
    };
    const arr = map[kind] || [];
    const item = arr.find((x) => x.id === id);
    if (item) {
      item.deletedAt = null;
      item.updatedAt = new Date().toISOString();
      if (kind === 'transaction') {
        st.history.unshift({ id: makeUid(), txId: id, action: 'restore', summary: 'กู้คืนรายการจากถังขยะ', snapshot: {}, changedAt: item.updatedAt });
      }
      saveState(st);
    }
  },

  /* ======================= Life OS Local Persistence ======================= */
  saveLifeTask(draft) {
    const st = loadState();
    if (!Array.isArray(st.lifeTasks)) st.lifeTasks = [];
    const now = new Date().toISOString();
    const idx = draft.id ? st.lifeTasks.findIndex((x) => x.id === draft.id) : -1;
    const prev = idx >= 0 ? st.lifeTasks[idx] : null;
    const status = draft.status === 'done' ? 'done' : draft.status === 'todo' ? 'todo' : prev?.status || 'todo';
    const rec = {
      notes: '',
      area: 'personal',
      priority: 'normal',
      status: 'todo',
      dueDate: null,
      dueTime: null,
      recurrence: 'none',
      subtasks: [],
      linkedTx: null,
      linkedTxId: null,
      notionPageId: null,
      completedAt: null,
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...draft,
      id: prev?.id || draft.id || makeUid(),
      status,
      completedAt: status === 'done' ? prev?.completedAt || now : null,
      deletedAt: null,
      updatedAt: now,
    };
    if (idx >= 0) st.lifeTasks[idx] = rec;
    else st.lifeTasks.unshift(rec);

    if (prev?.status !== 'done' && status === 'done' && rec.dueDate && ['daily', 'weekly', 'monthly'].includes(rec.recurrence)) {
      const nextDue = advanceDateStr(rec.dueDate, rec.recurrence);
      const exists = st.lifeTasks.some((x) => !x.deletedAt && x.title === rec.title && x.dueDate === nextDue);
      if (!exists) {
        st.lifeTasks.unshift({
          ...rec,
          id: makeUid(),
          status: 'todo',
          dueDate: nextDue,
          subtasks: (rec.subtasks || []).map((s) => ({ ...s, done: false })),
          linkedTxId: null,
          notionPageId: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    saveState(st);
    return rec.id;
  },

  deleteLifeTask(id) {
    const st = loadState();
    const t = (st.lifeTasks || []).find((x) => x.id === id);
    if (t) {
      t.deletedAt = new Date().toISOString();
      t.updatedAt = t.deletedAt;
      saveState(st);
    }
  },

  async completeTaskWithTx(taskId, txOverride = {}) {
    const st = loadState();
    const t = (st.lifeTasks || []).find((x) => x.id === taskId && !x.deletedAt);
    if (!t) throw new Error('ไม่พบรายการสิ่งที่ต้องทำ');
    const merged = { ...(t.linkedTx || {}), ...txOverride };
    const amount = Number(merged.amount || 0);
    if (!(amount > 0)) throw new Error('กรุณาระบุจำนวนเงินก่อนลงบัญชี');

    let txId = t.linkedTxId || null;
    if (!txId) {
      const cur = merged.currency === 'USDT' ? 'USDT' : 'THB';
      const w =
        st.wallets.find((x) => !x.deletedAt && x.id === merged.walletId) ||
        st.wallets.find((x) => !x.deletedAt && x.currency === cur) ||
        st.wallets.find((x) => !x.deletedAt);
      const savedTx = await this.saveTransaction({
        type: merged.type === 'income' ? 'income' : 'expense',
        amount,
        currency: cur,
        fxRate: cur === 'THB' ? 1 : st.usdtRate || 34.5,
        categoryId: merged.categoryId || (merged.type === 'income' ? 'inc-other' : 'exp-bills'),
        walletId: w?.id || 'w-cash-default',
        channel: w?.group === 'bank' ? 'BANK' : w?.group === 'ewallet' ? 'TRUEMONEY' : cur === 'USDT' ? 'USDT' : 'CASH',
        merchantCode: merged.merchantCode || detectMerchantCode(t.title) || null,
        date: new Date().toISOString(),
        note: t.title,
        tags: ['LifeOS'],
      });
      txId = savedTx.id;
    }

    const stAfter = loadState();
    const tAfter = (stAfter.lifeTasks || []).find((x) => x.id === taskId);
    if (tAfter) {
      const wasDone = tAfter.status === 'done';
      const now = new Date().toISOString();
      tAfter.status = 'done';
      tAfter.completedAt = tAfter.completedAt || now;
      tAfter.linkedTxId = txId;
      tAfter.updatedAt = now;
      if (!wasDone && tAfter.dueDate && ['daily', 'weekly', 'monthly'].includes(tAfter.recurrence)) {
        const nextDue = advanceDateStr(tAfter.dueDate, tAfter.recurrence);
        if (!stAfter.lifeTasks.some((x) => !x.deletedAt && x.title === tAfter.title && x.dueDate === nextDue)) {
          stAfter.lifeTasks.unshift({
            ...tAfter,
            id: makeUid(),
            status: 'todo',
            dueDate: nextDue,
            subtasks: (tAfter.subtasks || []).map((s) => ({ ...s, done: false })),
            linkedTxId: null,
            completedAt: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
      saveState(stAfter);
    }
    return { ok: true, id: taskId, txId };
  },

  saveLifeHabit(draft) {
    const st = loadState();
    if (!Array.isArray(st.lifeHabits)) st.lifeHabits = [];
    const now = new Date().toISOString();
    const idx = draft.id ? st.lifeHabits.findIndex((x) => x.id === draft.id) : -1;
    const prev = idx >= 0 ? st.lifeHabits[idx] : null;
    const rec = {
      icon: 'sparkles',
      color: '#E4C98B',
      frequency: 'daily',
      completedDates: [],
      order: st.lifeHabits.length,
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...draft,
      id: prev?.id || draft.id || makeUid(),
      deletedAt: null,
      updatedAt: now,
    };
    if (idx >= 0) st.lifeHabits[idx] = rec;
    else st.lifeHabits.push(rec);
    saveState(st);
    return rec.id;
  },

  toggleLifeHabit(id, dateYmd) {
    const st = loadState();
    const h = (st.lifeHabits || []).find((x) => x.id === id && !x.deletedAt);
    if (!h) return [];
    const d = dateYmd || new Date().toISOString().slice(0, 10);
    const set = new Set(h.completedDates || []);
    if (set.has(d)) set.delete(d);
    else set.add(d);
    h.completedDates = [...set].sort();
    h.updatedAt = new Date().toISOString();
    saveState(st);
    return h.completedDates;
  },

  deleteLifeHabit(id) {
    const st = loadState();
    const h = (st.lifeHabits || []).find((x) => x.id === id);
    if (h) {
      h.deletedAt = new Date().toISOString();
      h.updatedAt = h.deletedAt;
      saveState(st);
    }
  },

  saveLifeGoal(draft) {
    const st = loadState();
    if (!Array.isArray(st.lifeGoals)) st.lifeGoals = [];
    const now = new Date().toISOString();
    const idx = draft.id ? st.lifeGoals.findIndex((x) => x.id === draft.id) : -1;
    const prev = idx >= 0 ? st.lifeGoals[idx] : null;
    const rec = {
      area: 'personal',
      targetValue: 100,
      currentValue: 0,
      unit: '%',
      deadline: null,
      color: '#E4C98B',
      milestones: [],
      deletedAt: null,
      createdAt: now,
      ...prev,
      ...draft,
      id: prev?.id || draft.id || makeUid(),
      targetValue: Number(draft.targetValue ?? prev?.targetValue ?? 100),
      currentValue: Number(draft.currentValue ?? prev?.currentValue ?? 0),
      deletedAt: null,
      updatedAt: now,
    };
    if (idx >= 0) st.lifeGoals[idx] = rec;
    else st.lifeGoals.unshift(rec);
    saveState(st);
    return rec.id;
  },

  deleteLifeGoal(id) {
    const st = loadState();
    const g = (st.lifeGoals || []).find((x) => x.id === id);
    if (g) {
      g.deletedAt = new Date().toISOString();
      g.updatedAt = g.deletedAt;
      saveState(st);
    }
  },

  downloadLocalIcs() {
    const st = loadState();
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CE Money Tracker Pro//Life OS//TH',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:CE ชีวิต & สิ่งที่ต้องทำ',
      'X-WR-TIMEZONE:Asia/Bangkok',
    ];
    for (const t of st.lifeTasks || []) {
      if (t.deletedAt || !t.dueDate) continue;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:ce-task-${t.id}@ce-money-tracker-pro`);
      lines.push(`DTSTAMP:${stamp}`);
      if (t.dueTime && /^\d{2}:\d{2}$/.test(t.dueTime)) {
        const sIso = new Date(`${t.dueDate}T${t.dueTime}:00+07:00`);
        const eIso = new Date(sIso.getTime() + 45 * 60 * 1000);
        lines.push(`DTSTART:${sIso.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`);
        lines.push(`DTEND:${eIso.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`);
      } else {
        const ymd = t.dueDate.replace(/-/g, '');
        const [y, m, d] = t.dueDate.split('-').map(Number);
        const nxt = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${ymd}`);
        lines.push(`DTEND;VALUE=DATE:${nxt}`);
      }
      lines.push(`SUMMARY:${esc(`${t.status === 'done' ? '✅ ' : '📌 '}${t.title}`)}`);
      if (t.notes) lines.push(`DESCRIPTION:${esc(t.notes)}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ce-life-tasks.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  },

  verifyPin(pin) {
    const st = loadState();
    if (!st.pinHash) return true;
    if (simplePinHash(pin) !== st.pinHash) throw new Error('รหัส PIN ไม่ถูกต้อง');
    return true;
  },

  setPinCode(currentPin, newPin) {
    const st = loadState();
    if (st.pinHash && simplePinHash(currentPin) !== st.pinHash) {
      throw new Error('รหัส PIN ปัจจุบันไม่ถูกต้อง');
    }
    st.pinHash = simplePinHash(newPin);
    saveState(st);
  },

  removePinCode(currentPin) {
    const st = loadState();
    if (st.pinHash && simplePinHash(currentPin) !== st.pinHash) {
      throw new Error('รหัส PIN ปัจจุบันไม่ถูกต้อง');
    }
    st.pinHash = null;
    saveState(st);
  },

  updateSettings(patch) {
    const st = loadState();
    st.settings = { ...st.settings, ...patch };
    if (st.settings.fxRates?.USDT > 0) st.usdtRate = Number(st.settings.fxRates.USDT);
    saveState(st);
    return st.settings;
  },

  saveUsdtRate(rate) {
    const st = loadState();
    st.usdtRate = Number(rate);
    st.settings.fxRates = { ...(st.settings.fxRates || {}), USDT: Number(rate) };
    saveState(st);
    return st.usdtRate;
  },

  markAllRead() {
    const st = loadState();
    for (const n of st.notifications) n.read = true;
    saveState(st);
  },

  exportCsv(params = {}) {
    const st = loadState();
    const catMap = new Map(st.categories.map((c) => [c.id, c.name]));
    const walMap = new Map(st.wallets.map((w) => [w.id, w.name]));
    const chMap = { BANK: 'โอนธนาคาร', TRUEMONEY: 'TrueMoney', USDT: 'USDT', CASH: 'เงินสด' };
    const typeMap = { income: 'รายรับ', expense: 'รายจ่าย', transfer: 'โอนระหว่างวอลเล็ท' };

    const month = typeof params === 'string' ? params : params.month;
    const from = typeof params === 'object' ? params.from : '';
    const to = typeof params === 'object' ? params.to : '';
    const qType = typeof params === 'object' ? params.type : '';
    const qWallet = typeof params === 'object' ? params.walletId : '';
    const qTag = typeof params === 'object' ? params.tag : '';

    const csvCell = (val) => {
      let s = val == null ? '' : String(val);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const rows = st.transactions.filter((t) => {
      if (t.deletedAt) return false;
      const ymd = t.date.slice(0, 10);
      if (month && !t.date.startsWith(month)) return false;
      if (from && ymd < from) return false;
      if (to && ymd > to) return false;
      if (qType && qType !== 'all' && t.type !== qType) return false;
      if (qWallet && qWallet !== 'all' && t.walletId !== qWallet && t.toWalletId !== qWallet) return false;
      if (qTag && qTag !== 'all' && !(t.tags || []).includes(qTag)) return false;
      return true;
    });

    const lines = [
      ['วันที่', 'เวลา', 'ประเภท', 'หมวดหมู่', 'ร้านค้า/แบรนด์', 'ช่องทาง', 'วอลเล็ทต้นทาง', 'วอลเล็ทปลายทาง', 'จำนวนเงิน', 'สกุลเงิน', 'เรทแลกเปลี่ยน', 'มูลค่า (THB)', 'ค่าธรรมเนียม', 'แท็ก', 'อ้างอิง', 'โน้ต', 'รูปจริง/สลิป']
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
          String(t.amount),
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

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ce-money-tracker-${month || from || 'all'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  },

  deleteCounterpartyRule(key) {
    const st = loadState();
    if (!Array.isArray(st.counterpartyRules)) return;
    st.counterpartyRules = st.counterpartyRules.filter((r) => r.key !== key);
    saveState(st);
  },

  exportBackupBlob() {
    const st = loadState();
    const payload = {
      app: 'CE Money Tracker Pro',
      dbVersion: 5,
      exportedAt: new Date().toISOString(),
      stores: {
        wallets: st.wallets,
        categories: st.categories,
        transactions: st.transactions,
        budgets: st.budgets,
        recurring: st.recurring,
        notifications: st.notifications,
        counterpartyRules: st.counterpartyRules || [],
        lifeTasks: st.lifeTasks || [],
        lifeHabits: st.lifeHabits || [],
        lifeGoals: st.lifeGoals || [],
      },
      slips: st.slips,
    };
    return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  },

  async importBackupFile(file) {
    const data = JSON.parse(await file.text());
    if (!data?.stores) throw new Error('ไฟล์สำรองไม่ถูกต้อง');
    const st = loadState();
    let merged = 0;
    const mergeArr = (target, incoming) => {
      for (const row of incoming || []) {
        if (!row?.id) continue;
        const i = target.findIndex((x) => x.id === row.id);
        if (i < 0) {
          target.push(row);
          merged++;
        } else if ((row.updatedAt || row.createdAt || '') >= (target[i].updatedAt || target[i].createdAt || '')) {
          target[i] = row;
          merged++;
        }
      }
    };
    mergeArr(st.wallets, data.stores.wallets);
    mergeArr(st.categories, data.stores.categories);
    mergeArr(st.transactions, data.stores.transactions);
    mergeArr(st.budgets, data.stores.budgets);
    mergeArr(st.recurring, data.stores.recurring);
    if (!Array.isArray(st.lifeTasks)) st.lifeTasks = [];
    if (!Array.isArray(st.lifeHabits)) st.lifeHabits = [];
    if (!Array.isArray(st.lifeGoals)) st.lifeGoals = [];
    mergeArr(st.lifeTasks, data.stores.lifeTasks);
    mergeArr(st.lifeHabits, data.stores.lifeHabits);
    mergeArr(st.lifeGoals, data.stores.lifeGoals);
    if (Array.isArray(data.stores.counterpartyRules)) {
      if (!Array.isArray(st.counterpartyRules)) st.counterpartyRules = [];
      for (const r of data.stores.counterpartyRules) {
        if (!r?.key) continue;
        const idx = st.counterpartyRules.findIndex((x) => x.key === r.key);
        if (idx < 0) st.counterpartyRules.push(r);
        else if ((r.updatedAt || '') >= (st.counterpartyRules[idx].updatedAt || '')) st.counterpartyRules[idx] = r;
      }
    }
    if (data.slips && typeof data.slips === 'object') {
      st.slips = { ...st.slips, ...data.slips };
    }
    saveState(st);
    return merged;
  },
};
