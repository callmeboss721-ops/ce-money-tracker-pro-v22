import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getAll, get, getMeta, setMeta, uid, requestPersistence, STORES, DB_VERSION } from './db';
import { loadProviders } from './logos';
import { round2, round4 } from './format';
import { apiJson, apiUploadSlip, apiFetchSlipObjectUrl, apiDownloadCsv } from './api';
import { inferChannelFromWallet } from './channels';
import { localEngine, safeSessionGet, safeSessionSet } from './localEngine';
import { analyzeSlipClient } from './slipReader';
import { configureSoundFx, sfx } from './soundFx';
import { DEFAULT_MARKET_RATES_THB, fetchLiveMarketRatesTHB, roundByCurrency, sanitizeWalletCurrency } from './cryptoHub';

const StoreCtx = createContext(null);
export const useStore = () => useContext(StoreCtx);

const DEFAULT_SETTINGS = {
  hideBalance: false,
  yearFormat: 'BE',
  theme: "slate",
  ownerAliases: '',
  monthlySpendTarget: 0,
  profile: null,
  soundPrefs: { enabled: true, pack: 'crystal', volume: 0.65, haptics: true },
  quickPresets: [],
};

export function StoreProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [serverUser, setServerUser] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [history, setHistory] = useState([]);
  const [counterpartyRules, setCounterpartyRules] = useState([]);
  const [lifeTasks, setLifeTasks] = useState([]);
  const [lifeHabits, setLifeHabits] = useState([]);
  const [lifeGoals, setLifeGoals] = useState([]);
  const [lifeSync, setLifeSync] = useState({
    calendarPath: null,
    hasNotionToken: false,
    notionDatabaseId: '',
    notionDatabaseTitle: '',
    notionDatabaseUrl: '',
    notionLastSyncAt: null,
    autoSyncNotion: true,
  });
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [usdtRate, setUsdtRate] = useState(34.5);
  const [hasPin, setHasPin] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(() => safeSessionGet('ce_pin_unlocked') === '1');
  const [botPrefs, setBotPrefs] = useState({ budgetAlerts: true, recurringAlerts: true, dailySummary: false, dailyHour: 20 });
  const [botConfigured, setBotConfigured] = useState(false);
  const [botMeta, setBotMeta] = useState({ botUsername: null, webhookUrl: null, cloudStorage: false, serverless: false });
  const isStandaloneRef = useRef(false);

  useEffect(() => {
    const mode = settings.theme === "daylight" ? "daylight" : "slate";
    document.documentElement.dataset.theme = mode;
    const bg = mode === 'slate' ? '#061020' : '#EAF0F6';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    window.Telegram?.WebApp?.setHeaderColor?.(bg);
    window.Telegram?.WebApp?.setBackgroundColor?.(bg);
  }, [settings.theme]);

  useEffect(() => {
    configureSoundFx(settings?.soundPrefs || {});
  }, [settings?.soundPrefs]);

  const applyBootstrap = useCallback((data) => {
    if (data.user) setServerUser(data.user);
    setWallets((data.wallets || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || '')));
    setCategories((data.categories || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
    setTransactions((data.transactions || []).sort((a, b) => (b.date || '').localeCompare(a.date || '')));
    setBudgets(data.budgets || []);
    setRecurring(data.recurring || []);
    setNotifications((data.notifications || []).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')));
    setHistory(data.history || []);
    setCounterpartyRules(data.counterpartyRules || []);
    setLifeTasks(data.lifeTasks || []);
    setLifeHabits(data.lifeHabits || []);
    setLifeGoals(data.lifeGoals || []);
    if (data.lifeSync) setLifeSync((prev) => ({ ...prev, ...data.lifeSync }));
    if (data.settings) {
      let mergedSettings = { ...DEFAULT_SETTINGS, ...data.settings };
      if (!isStandaloneRef.current && data.user?.id && !mergedSettings.profile) {
        try {
          const cachedSet = JSON.parse(window.localStorage.getItem(`ce_settings_mirror_${data.user.id}`) || 'null');
          if (cachedSet && typeof cachedSet === 'object') {
            mergedSettings = { ...cachedSet, ...data.settings, profile: data.settings.profile || cachedSet.profile || null };
          }
        } catch {
          /* ignore */
        }
      }
      setSettings(mergedSettings);
    }
    if (data.usdtRate) setUsdtRate(Number(data.usdtRate));
    if (typeof data.hasPin === 'boolean') {
      setHasPin(data.hasPin);
      if (!data.hasPin) setPinUnlocked(true);
    }
    if (data.botPrefs) setBotPrefs(data.botPrefs);
    if (typeof data.botConfigured === 'boolean') setBotConfigured(data.botConfigured);

    // Save non-destructive client mirror so serverless /tmp cold-starts never lose user data
    const hasAnyUserData =
      (data.transactions || []).length > 0 ||
      (data.budgets || []).length > 0 ||
      (data.counterpartyRules || []).length > 0 ||
      (data.lifeTasks || []).length > 0 ||
      (data.lifeHabits || []).length > 0 ||
      (data.lifeGoals || []).length > 0;
    if (!isStandaloneRef.current && data.user?.id && hasAnyUserData) {
      try {
        window.localStorage.setItem(
          `ce_srv_mirror_${data.user.id}`,
          JSON.stringify({
            wallets: data.wallets || [],
            categories: data.categories || [],
            transactions: data.transactions || [],
            budgets: data.budgets || [],
            recurring: data.recurring || [],
            counterpartyRules: data.counterpartyRules || [],
            lifeTasks: data.lifeTasks || [],
            lifeHabits: data.lifeHabits || [],
            lifeGoals: data.lifeGoals || [],
          }),
        );
      } catch {
        /* ignore quota */
      }
    }
  }, []);

  const probeServerHealth = useCallback(async () => {
    try {
      const h = await apiJson('/api/health');
      if (h?.ok) {
        if (typeof h.botConfigured === 'boolean') setBotConfigured(h.botConfigured);
        setBotMeta({
          botUsername: h.botUsername || null,
          webhookUrl: h.webhookUrl || null,
          cloudStorage: Boolean(h.cloudStorage),
          serverless: Boolean(h.serverless),
        });
      }
    } catch {
      /* static host without /api/health */
    }
  }, []);

  const reload = useCallback(async () => {
    const isStaticHost =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.__CE_STANDALONE__ ||
        window.location.hostname.endsWith('.github.io') ||
        window.location.hostname.endsWith('.base44.app') ||
        window.location.hostname.endsWith('.base44.com'));
    if (isStandaloneRef.current || isStaticHost) {
      isStandaloneRef.current = true;
      const localData = localEngine.bootstrap();
      applyBootstrap(localData);
      return localData;
    }
    let data = await apiJson('/api/bootstrap');
    if (data?.user?.id && (data.transactions || []).length === 0 && (data.lifeTasks || []).length === 0) {
      try {
        const rawMirror = window.localStorage.getItem(`ce_srv_mirror_${data.user.id}`);
        if (rawMirror) {
          const mirror = JSON.parse(rawMirror);
          if (
            (mirror.transactions || []).length > 0 ||
            (mirror.budgets || []).length > 0 ||
            (mirror.lifeTasks || []).length > 0 ||
            (mirror.lifeHabits || []).length > 0 ||
            (mirror.lifeGoals || []).length > 0
          ) {
            const rehydrated = await apiJson('/api/sync', { method: 'POST', body: mirror });
            data = { ...data, ...rehydrated };
          }
        }
      } catch {
        /* ignore */
      }
    }
    applyBootstrap(data);
    return data;
  }, [applyBootstrap]);

  const migrateLocalIfAny = useCallback(
    async (userId) => {
      try {
        // Also merge any localEngine records additively so serverless cold starts never lose client records
        const localSnap = localEngine.bootstrap();
        const hasLocalSnapTx =
          (localSnap.transactions || []).length > 0 ||
          (localSnap.budgets || []).length > 0 ||
          (localSnap.lifeTasks || []).length > 0 ||
          (localSnap.lifeHabits || []).length > 0 ||
          (localSnap.lifeGoals || []).length > 0;
        if (hasLocalSnapTx) {
          const syncedSnap = await apiJson('/api/sync', {
            method: 'POST',
            body: {
              wallets: localSnap.wallets || [],
              categories: localSnap.categories || [],
              transactions: localSnap.transactions || [],
              budgets: localSnap.budgets || [],
              recurring: localSnap.recurring || [],
              counterpartyRules: localSnap.counterpartyRules || [],
              lifeTasks: localSnap.lifeTasks || [],
              lifeHabits: localSnap.lifeHabits || [],
              lifeGoals: localSnap.lifeGoals || [],
            },
          });
          applyBootstrap(syncedSnap);
        }

        const migratedFor = await getMeta('migratedToUser', null);
        if (migratedFor === userId) return;
        const [lw, lc, lt, lb] = await Promise.all([
          getAll('wallets'),
          getAll('categories'),
          getAll('transactions'),
          getAll('budgets'),
        ]);
        const hasUserRecords = lt.length > 0 || lb.length > 0 || lw.length > 1 || lc.some((c) => !c.isDefault);
        if (hasUserRecords) {
          const slipIdMap = new Map();
          for (const t of lt) {
            if (t.slipId && !slipIdMap.has(t.slipId)) {
              const localSlip = await get('slips', t.slipId);
              if (localSlip?.blob) {
                try {
                  const up = await apiUploadSlip(localSlip.blob, localSlip.name || 'slip.png');
                  slipIdMap.set(t.slipId, up.id);
                } catch {
                  /* ignore */
                }
              }
            }
          }
          const mappedTx = lt.map((t) => ({
            ...t,
            channel: t.channel || inferChannelFromWallet(lw.find((w) => w.id === t.walletId)),
            slipId: slipIdMap.get(t.slipId) || t.slipId || null,
          }));
          const synced = await apiJson('/api/sync', {
            method: 'POST',
            body: { wallets: lw, categories: lc, transactions: mappedTx, budgets: lb },
          });
          applyBootstrap(synced);
        }
        await setMeta('migratedToUser', userId);
      } catch {
        /* non-fatal */
      }
    },
    [applyBootstrap],
  );

  useEffect(() => {
    (async () => {
      requestPersistence();
      await loadProviders();
      const hasTgInitData = Boolean(window.Telegram?.WebApp?.initData);
      try {
        const boot = await reload();
        setAuthError(null);
        if (!isStandaloneRef.current) {
          probeServerHealth();
          if (boot?.user?.id) {
            await migrateLocalIfAny(boot.user.id);
          }
        }
      } catch (err) {
        if (hasTgInitData && (err.status === 401 || err.status === 403)) {
          setAuthError(err.message || 'ไม่สามารถยืนยันตัวตนกับเซิร์ฟเวอร์ได้');
        } else {
          // Opened outside Telegram in mobile Chrome or static host — run on-device localEngine + probe /api/health!
          isStandaloneRef.current = true;
          setAuthError(null);
          applyBootstrap(localEngine.bootstrap());
          if (typeof window !== 'undefined' && !window.location.hostname.endsWith('.github.io') && window.location.protocol !== 'file:') {
            probeServerHealth();
          }
        }
      } finally {
        setReady(true);
      }
    })();
  }, [reload, migrateLocalIfAny, applyBootstrap, probeServerHealth]);

  // ---------- USDT Rate ----------
  const refreshRate = useCallback(async () => {
    if (isStandaloneRef.current) {
      try {
        const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=thb');
        if (r.ok) {
          const j = await r.json();
          const live = Number(j?.tether?.thb);
          if (live > 15 && live < 80) {
            const saved = localEngine.saveUsdtRate(round2(live));
            setUsdtRate(saved);
            return { rate: saved, source: 'coingecko' };
          }
        }
      } catch {
        /* try secondary open FX endpoint */
      }
      try {
        const r2 = await fetch('https://open.er-api.com/v6/latest/USD');
        if (r2.ok) {
          const j2 = await r2.json();
          const live2 = Number(j2?.rates?.THB);
          if (live2 > 15 && live2 < 80) {
            const saved = localEngine.saveUsdtRate(round2(live2));
            setUsdtRate(saved);
            return { rate: saved, source: 'er-api' };
          }
        }
      } catch {
        /* offline fallback */
      }
      return { rate: usdtRate || 34.5, source: 'saved' };
    }
    const res = await apiJson('/api/rate');
    if (res.rate) setUsdtRate(Number(res.rate));
    return res;
  }, [usdtRate]);

  const saveUsdtRate = useCallback(async (rate) => {
    if (isStandaloneRef.current) {
      const r = localEngine.saveUsdtRate(rate);
      setUsdtRate(r);
      return r;
    }
    const res = await apiJson('/api/rate', { method: 'PUT', body: { rate: Number(rate) } });
    if (res.rate) setUsdtRate(Number(res.rate));
    return res.rate;
  }, []);

  const syncCryptoRates = useCallback(async () => {
    if (isStandaloneRef.current) {
      const live = await fetchLiveMarketRatesTHB();
      if (live?.rates) {
        const nextFx = { ...(settings?.fxRates || {}), ...live.rates };
        localEngine.updateSettings({ fxRates: nextFx, cryptoRatesUpdatedAt: live.updatedAt });
        if (live.rates.USDT > 0) setUsdtRate(live.rates.USDT);
        await reload();
        sfx.profileSave();
        return { rates: nextFx, source: live.source, updatedAt: live.updatedAt };
      }
      return { rates: settings?.fxRates || DEFAULT_MARKET_RATES_THB, source: 'saved' };
    }
    const res = await apiJson('/api/crypto-rates');
    if (res?.rates) {
      setSettings((prev) => ({ ...prev, fxRates: { ...(prev.fxRates || {}), ...res.rates }, cryptoRatesUpdatedAt: res.updatedAt || prev.cryptoRatesUpdatedAt }));
      if (res.usdtRate > 0) setUsdtRate(Number(res.usdtRate));
      sfx.profileSave();
    }
    return res;
  }, [settings, reload]);

  // ---------- transactions ----------
  const saveTransaction = useCallback(
    async (draft, slip) => {
      if (isStandaloneRef.current) {
        const rec = await localEngine.saveTransaction(draft, slip);
        await reload();
        if (draft?.type === 'income') sfx.cashIn();
        else sfx.cashOut();
        return rec;
      }
      const prev = draft.id ? transactions.find((t) => t.id === draft.id) : null;
      let slipId = prev?.slipId ?? null;
      let slipHash = draft.slipHash || prev?.slipHash || null;
      if (slip instanceof File || slip instanceof Blob) {
        const uploaded = await apiUploadSlip(slip, slip.name || 'slip.png');
        slipId = uploaded.id;
        if (!slipHash && uploaded.slipHash) slipHash = uploaded.slipHash;
      } else if (slip === null) {
        slipId = null;
      }
      const cur = sanitizeWalletCurrency(draft.currency);
      const payload = {
        ...prev,
        ...draft,
        id: draft.id || uid(),
        currency: cur,
        amount: roundByCurrency(draft.amount, cur),
        slipId,
        slipHash,
      };
      if (draft.id) await apiJson(`/api/transactions/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/transactions', { method: 'POST', body: payload });
      await reload();
      if (payload.type === 'income') sfx.cashIn();
      else sfx.cashOut();
      return payload;
    },
    [transactions, reload],
  );

  const analyzeSlipFile = useCallback(
    async (file) => {
      const res = await analyzeSlipClient(file, {
        isStandalone: isStandaloneRef.current,
        settings,
        wallets,
        counterpartyRules,
        activeTransactions: transactions.filter((t) => !t.deletedAt),
        user: serverUser,
      });
      if (res?.amount > 0) sfx.scanSuccess();
      return res;
    },
    [settings, wallets, counterpartyRules, transactions, serverUser],
  );

  const saveBatchTransactions = useCallback(
    async (items) => {
      let savedCount = 0;
      for (const item of items) {
        const { draft, file } = item;
        if (isStandaloneRef.current) {
          await localEngine.saveTransaction(draft, file);
          savedCount++;
        } else {
          let slipId = null;
          let slipHash = draft.slipHash || null;
          if (file instanceof File || file instanceof Blob) {
            const uploaded = await apiUploadSlip(file, file.name || 'slip.png');
            slipId = uploaded.id;
            if (!slipHash && uploaded.slipHash) slipHash = uploaded.slipHash;
          }
          const cur = sanitizeWalletCurrency(draft.currency);
          const payload = {
            ...draft,
            id: draft.id || uid(),
            currency: cur,
            amount: roundByCurrency(draft.amount, cur),
            slipId,
            slipHash,
          };
          await apiJson('/api/transactions', { method: 'POST', body: payload });
          savedCount++;
        }
      }
      await reload();
      if (savedCount > 0) sfx.cashIn();
      return savedCount;
    },
    [reload],
  );

  const deleteCounterpartyRule = useCallback(
    async (key) => {
      if (isStandaloneRef.current) {
        localEngine.deleteCounterpartyRule(key);
        await reload();
        return;
      }
      await apiJson(`/api/counterparties/${encodeURIComponent(key)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const deleteTransaction = useCallback(
    async (id) => {
      sfx.warn();
      if (isStandaloneRef.current) {
        localEngine.deleteTransaction(id);
        await reload();
        return;
      }
      await apiJson(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const fetchTxHistory = useCallback(async (txId) => {
    if (isStandaloneRef.current) return localEngine.fetchTxHistory(txId);
    const res = await apiJson(`/api/transactions/${encodeURIComponent(txId)}/history`);
    return res.history || [];
  }, []);

  const getSlipUrl = useCallback(async (slipId) => {
    if (!slipId) return null;
    if (isStandaloneRef.current) return localEngine.getSlipUrl(slipId);
    const remote = await apiFetchSlipObjectUrl(slipId);
    if (remote) return remote;
    try {
      const s = await get('slips', slipId);
      return s?.blob ? URL.createObjectURL(s.blob) : null;
    } catch {
      return null;
    }
  }, []);

  // ---------- wallets ----------
  const saveWallet = useCallback(
    async (w) => {
      if (isStandaloneRef.current) {
        localEngine.saveWallet(w);
        await reload();
        return;
      }
      const last4 = w.last4 ? String(w.last4).replace(/\D/g, '').slice(-4) : null;
      const cur = sanitizeWalletCurrency(w.currency);
      const payload = {
        ...w,
        id: w.id || uid(),
        currency: cur,
        last4: last4 && last4.length === 4 ? last4 : null,
        initialBalance: roundByCurrency(w.initialBalance || 0, cur),
      };
      if (w.id) await apiJson(`/api/wallets/${encodeURIComponent(w.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/wallets', { method: 'POST', body: payload });
      await reload();
    },
    [reload],
  );

  const deleteWallet = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteWallet(id);
        await reload();
        return;
      }
      await apiJson(`/api/wallets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  // ---------- categories ----------
  const saveCategory = useCallback(
    async (c) => {
      if (isStandaloneRef.current) {
        const id = localEngine.saveCategory(c);
        await reload();
        return id;
      }
      const id = c.id || uid();
      const payload = { ...c, id };
      if (c.id) await apiJson(`/api/categories/${encodeURIComponent(c.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/categories', { method: 'POST', body: payload });
      await reload();
      return id;
    },
    [reload],
  );

  const deleteCategory = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteCategory(id);
        await reload();
        return;
      }
      await apiJson(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  // ---------- budgets ----------
  const saveBudget = useCallback(
    async (b) => {
      if (isStandaloneRef.current) {
        localEngine.saveBudget(b);
        await reload();
        return;
      }
      await apiJson('/api/budgets', { method: 'POST', body: b });
      await reload();
    },
    [reload],
  );

  const deleteBudget = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteBudget(id);
        await reload();
        return;
      }
      await apiJson(`/api/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  // ---------- recurring ----------
  const saveRecurring = useCallback(
    async (r) => {
      if (isStandaloneRef.current) {
        localEngine.saveRecurring(r);
        await reload();
        return;
      }
      const id = r.id || uid();
      const payload = { ...r, id };
      if (r.id) await apiJson(`/api/recurring/${encodeURIComponent(r.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/recurring', { method: 'POST', body: payload });
      await reload();
    },
    [reload],
  );

  const deleteRecurring = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteRecurring(id);
        await reload();
        return;
      }
      await apiJson(`/api/recurring/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const runRecurringNow = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.runRecurringNow(id);
        await reload();
        return;
      }
      await apiJson(`/api/recurring/${encodeURIComponent(id)}/run`, { method: 'POST' });
      await reload();
    },
    [reload],
  );

  // ---------- trash restore ----------
  const restoreTrashItem = useCallback(
    async (kind, id) => {
      if (isStandaloneRef.current) {
        localEngine.restoreTrashItem(kind, id);
        await reload();
        return;
      }
      await apiJson('/api/trash/restore', { method: 'POST', body: { kind, id } });
      await reload();
    },
    [reload],
  );

  // ---------- PIN security ----------
  const verifyPin = useCallback(async (pin) => {
    if (isStandaloneRef.current) localEngine.verifyPin(pin);
    else await apiJson('/api/pin/verify', { method: 'POST', body: { pin } });
    safeSessionSet('ce_pin_unlocked', '1');
    setPinUnlocked(true);
  }, []);

  const setPinCode = useCallback(async (currentPin, newPin) => {
    if (isStandaloneRef.current) localEngine.setPinCode(currentPin, newPin);
    else await apiJson('/api/pin/set', { method: 'POST', body: { currentPin, newPin } });
    safeSessionSet('ce_pin_unlocked', '1');
    setHasPin(true);
    setPinUnlocked(true);
  }, []);

  const removePinCode = useCallback(async (currentPin) => {
    if (isStandaloneRef.current) localEngine.removePinCode(currentPin);
    else await apiJson('/api/pin/remove', { method: 'POST', body: { currentPin } });
    safeSessionSet('ce_pin_unlocked', null);
    setHasPin(false);
    setPinUnlocked(true);
  }, []);

  const lockNow = useCallback(() => {
    if (hasPin) {
      safeSessionSet('ce_pin_unlocked', null);
      setPinUnlocked(false);
    }
  }, [hasPin]);

  // ---------- Bot prefs ----------
  const updateBotPrefs = useCallback(
    async (patch) => {
      if (isStandaloneRef.current) {
        const next = { ...botPrefs, ...patch };
        setBotPrefs(next);
        return next;
      }
      const res = await apiJson('/api/bot/prefs', { method: 'PUT', body: patch });
      if (res.botPrefs) setBotPrefs(res.botPrefs);
      return res.botPrefs;
    },
    [botPrefs],
  );

  const sendBotTest = useCallback(async (chatId) => {
    if (isStandaloneRef.current) {
      throw new Error('กรุณาเปิดแอปผ่าน Telegram Mini App เพื่อทดสอบส่งข้อความจากเซิร์ฟเวอร์');
    }
    return apiJson('/api/bot/test', { method: 'POST', body: { chatId } });
  }, []);

  const setupBotWebhook = useCallback(async () => {
    if (isStandaloneRef.current) {
      // Even when opened in Chrome outside Telegram, hitting /api/health triggers auto-webhook registration on Vercel Production!
      await probeServerHealth();
      return { ok: true, auto: true };
    }
    const res = await apiJson('/api/bot/setup-webhook', { method: 'POST' });
    await probeServerHealth();
    return res;
  }, [probeServerHealth]);

  // ---------- notifications / settings ----------
  const markAllRead = useCallback(async () => {
    if (isStandaloneRef.current) {
      localEngine.markAllRead();
      await reload();
      return;
    }
    await apiJson('/api/notifications/read-all', { method: 'POST' });
    await reload();
  }, [reload]);

  const updateSettings = useCallback(
    async (patch) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      if (patch.theme && patch.theme !== settings.theme) {
        sfx.themeSwitch();
      }
      if (!isStandaloneRef.current && serverUser?.id) {
        try {
          window.localStorage.setItem(`ce_settings_mirror_${serverUser.id}`, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      if (isStandaloneRef.current) {
        localEngine.updateSettings(patch);
        await reload();
        return;
      }
      await apiJson('/api/settings', { method: 'PUT', body: patch });
    },
    [settings, serverUser, reload],
  );

  // ---------- Life OS & Real Non-Bank Platform Syncs ----------
  const saveLifeTask = useCallback(
    async (draft) => {
      if (isStandaloneRef.current) {
        const id = localEngine.saveLifeTask(draft);
        await reload();
        return id;
      }
      const id = draft.id || uid();
      const payload = { ...draft, id };
      if (draft.id) await apiJson(`/api/life/tasks/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/life/tasks', { method: 'POST', body: payload });
      await reload();
      return id;
    },
    [reload],
  );

  const deleteLifeTask = useCallback(
    async (id) => {
      sfx.warn();
      if (isStandaloneRef.current) {
        localEngine.deleteLifeTask(id);
        await reload();
        return;
      }
      await apiJson(`/api/life/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const completeTaskWithTx = useCallback(
    async (taskId, txOverride = {}) => {
      if (isStandaloneRef.current) {
        const res = await localEngine.completeTaskWithTx(taskId, txOverride);
        await reload();
        sfx.taskDone();
        return res;
      }
      const res = await apiJson(`/api/life/tasks/${encodeURIComponent(taskId)}/complete-with-tx`, {
        method: 'POST',
        body: { tx: txOverride },
      });
      await reload();
      sfx.taskDone();
      return res;
    },
    [reload],
  );

  const saveLifeHabit = useCallback(
    async (draft) => {
      if (isStandaloneRef.current) {
        const id = localEngine.saveLifeHabit(draft);
        await reload();
        return id;
      }
      const id = draft.id || uid();
      const payload = { ...draft, id };
      if (draft.id) await apiJson(`/api/life/habits/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/life/habits', { method: 'POST', body: payload });
      await reload();
      return id;
    },
    [reload],
  );

  const toggleLifeHabit = useCallback(
    async (id, dateYmd) => {
      if (isStandaloneRef.current) {
        localEngine.toggleLifeHabit(id, dateYmd);
        await reload();
        sfx.taskDone();
        return;
      }
      await apiJson(`/api/life/habits/${encodeURIComponent(id)}/toggle`, {
        method: 'POST',
        body: { date: dateYmd },
      });
      await reload();
      sfx.taskDone();
    },
    [reload],
  );

  const deleteLifeHabit = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteLifeHabit(id);
        await reload();
        return;
      }
      await apiJson(`/api/life/habits/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const saveLifeGoal = useCallback(
    async (draft) => {
      if (isStandaloneRef.current) {
        const id = localEngine.saveLifeGoal(draft);
        await reload();
        return id;
      }
      const id = draft.id || uid();
      const payload = { ...draft, id };
      if (draft.id) await apiJson(`/api/life/goals/${encodeURIComponent(draft.id)}`, { method: 'PUT', body: payload });
      else await apiJson('/api/life/goals', { method: 'POST', body: payload });
      await reload();
      return id;
    },
    [reload],
  );

  const deleteLifeGoal = useCallback(
    async (id) => {
      if (isStandaloneRef.current) {
        localEngine.deleteLifeGoal(id);
        await reload();
        return;
      }
      await apiJson(`/api/life/goals/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await reload();
    },
    [reload],
  );

  const updateLifeSyncConfig = useCallback(async (patch) => {
    if (isStandaloneRef.current) {
      throw new Error('ฟีเจอร์ซิงก์ Cloud ต้องใช้งานผ่านเว็บแอปออนไลน์หรือ Telegram Mini App');
    }
    const res = await apiJson('/api/life/sync-config', { method: 'PUT', body: patch });
    if (res.lifeSync) setLifeSync((prev) => ({ ...prev, ...res.lifeSync }));
    return res.lifeSync;
  }, []);

  const createNotionDb = useCallback(
    async ({ notionToken, parentPage }) => {
      if (isStandaloneRef.current) {
        throw new Error('กรุณาเปิดแอปผ่านเว็บออนไลน์ (Vercel) หรือ Telegram Mini App เพื่อเชื่อมต่อ Notion API');
      }
      const res = await apiJson('/api/life/notion/create-db', {
        method: 'POST',
        body: { notionToken, parentPage },
      });
      applyBootstrap(res);
      return res;
    },
    [applyBootstrap],
  );

  const syncNotionNow = useCallback(
    async (creds = {}) => {
      if (isStandaloneRef.current) {
        throw new Error('กรุณาเปิดแอปผ่านเว็บออนไลน์ (Vercel) หรือ Telegram Mini App เพื่อซิงก์กับ Notion API');
      }
      const res = await apiJson('/api/life/notion/sync', { method: 'POST', body: creds });
      applyBootstrap(res);
      return res;
    },
    [applyBootstrap],
  );

  const downloadCalendarIcs = useCallback(() => {
    if (!isStandaloneRef.current && lifeSync?.calendarPath) {
      const a = document.createElement('a');
      a.href = lifeSync.calendarPath;
      a.download = 'ce-life-tasks.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    localEngine.downloadLocalIcs();
  }, [lifeSync]);

  // ---------- CSV & JSON backup ----------
  const exportCsv = useCallback(async (params = '') => {
    if (isStandaloneRef.current) {
      localEngine.exportCsv(params);
      return;
    }
    await apiDownloadCsv(params);
  }, []);

  const exportBackup = useCallback(async () => {
    if (isStandaloneRef.current) return localEngine.exportBackupBlob();
    const boot = await apiJson('/api/bootstrap');
    const data = {
      app: 'CE Money Tracker Pro',
      dbVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      stores: {
        wallets: boot.wallets,
        categories: boot.categories,
        transactions: boot.transactions,
        budgets: boot.budgets,
        recurring: boot.recurring,
        notifications: boot.notifications,
        counterpartyRules: boot.counterpartyRules || [],
        lifeTasks: boot.lifeTasks || [],
        lifeHabits: boot.lifeHabits || [],
        lifeGoals: boot.lifeGoals || [],
      },
    };
    return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  }, []);

  const importBackup = useCallback(
    async (file) => {
      if (isStandaloneRef.current) {
        const merged = await localEngine.importBackupFile(file);
        await reload();
        return merged;
      }
      const data = JSON.parse(await file.text());
      if (!data?.stores) throw new Error('ไฟล์สำรองไม่ถูกต้อง');
      const s = data.stores;
      const res = await apiJson('/api/sync', {
        method: 'POST',
        body: {
          wallets: s.wallets || [],
          categories: s.categories || [],
          transactions: s.transactions || [],
          budgets: s.budgets || [],
          recurring: s.recurring || [],
          counterpartyRules: s.counterpartyRules || [],
          lifeTasks: s.lifeTasks || [],
          lifeHabits: s.lifeHabits || [],
          lifeGoals: s.lifeGoals || [],
        },
      });
      applyBootstrap(res);
      return res.merged || 0;
    },
    [applyBootstrap, reload],
  );

  const value = useMemo(
    () => ({
      ready,
      authError,
      serverUser,
      wallets,
      categories,
      transactions,
      budgets,
      recurring,
      notifications,
      history,
      counterpartyRules,
      lifeTasks,
      lifeHabits,
      lifeGoals,
      lifeSync,
      settings,
      usdtRate,
      hasPin,
      pinUnlocked,
      botPrefs,
      botConfigured,
      botMeta,
      activeWallets: wallets.filter((w) => !w.deletedAt),
      activeTx: transactions.filter((t) => !t.deletedAt),
      activeBudgets: budgets.filter((b) => !b.deletedAt),
      activeRecurring: recurring.filter((r) => !r.deletedAt),
      activeLifeTasks: lifeTasks.filter((t) => !t.deletedAt),
      activeLifeHabits: lifeHabits.filter((h) => !h.deletedAt),
      activeLifeGoals: lifeGoals.filter((g) => !g.deletedAt),
      fxMap: { ...DEFAULT_MARKET_RATES_THB, USDT: usdtRate || 34.0, ...(settings?.fxRates || {}) },
      refreshRate,
      saveUsdtRate,
      syncCryptoRates,
      saveTransaction,
      analyzeSlipFile,
      saveBatchTransactions,
      deleteCounterpartyRule,
      deleteTransaction,
      fetchTxHistory,
      getSlipUrl,
      saveWallet,
      deleteWallet,
      saveCategory,
      deleteCategory,
      saveBudget,
      deleteBudget,
      saveRecurring,
      deleteRecurring,
      runRecurringNow,
      saveLifeTask,
      deleteLifeTask,
      completeTaskWithTx,
      saveLifeHabit,
      toggleLifeHabit,
      deleteLifeHabit,
      saveLifeGoal,
      deleteLifeGoal,
      updateLifeSyncConfig,
      createNotionDb,
      syncNotionNow,
      downloadCalendarIcs,
      restoreTrashItem,
      verifyPin,
      setPinCode,
      removePinCode,
      lockNow,
      updateBotPrefs,
      sendBotTest,
      setupBotWebhook,
      probeServerHealth,
      markAllRead,
      updateSettings,
      exportCsv,
      exportBackup,
      importBackup,
      reload,
      STORES,
    }),
    [
      ready,
      authError,
      serverUser,
      wallets,
      categories,
      transactions,
      budgets,
      recurring,
      notifications,
      history,
      counterpartyRules,
      lifeTasks,
      lifeHabits,
      lifeGoals,
      lifeSync,
      settings,
      usdtRate,
      hasPin,
      pinUnlocked,
      botPrefs,
      botConfigured,
      botMeta,
      refreshRate,
      saveUsdtRate,
      syncCryptoRates,
      saveTransaction,
      analyzeSlipFile,
      saveBatchTransactions,
      deleteCounterpartyRule,
      deleteTransaction,
      fetchTxHistory,
      getSlipUrl,
      saveWallet,
      deleteWallet,
      saveCategory,
      deleteCategory,
      saveBudget,
      deleteBudget,
      saveRecurring,
      deleteRecurring,
      runRecurringNow,
      saveLifeTask,
      deleteLifeTask,
      completeTaskWithTx,
      saveLifeHabit,
      toggleLifeHabit,
      deleteLifeHabit,
      saveLifeGoal,
      deleteLifeGoal,
      updateLifeSyncConfig,
      createNotionDb,
      syncNotionNow,
      downloadCalendarIcs,
      restoreTrashItem,
      verifyPin,
      setPinCode,
      removePinCode,
      lockNow,
      updateBotPrefs,
      sendBotTest,
      setupBotWebhook,
      probeServerHealth,
      markAllRead,
      updateSettings,
      exportCsv,
      exportBackup,
      importBackup,
      reload,
    ],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
