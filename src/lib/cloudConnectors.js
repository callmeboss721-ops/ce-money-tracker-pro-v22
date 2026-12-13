/**
 * Multi-Cloud & Gemini 4 Hydrogen Connectors (Hardened v18.1):
 * 1. Gemini 4 Hydrogen CFO Advisor (`POST /api/ai/cfo-insight` -> `@google/genai` Interactions API)
 * 2. Firebase Cloud Firestore Mirror (`firebase/app`, `firebase/auth`, `firebase/firestore` Modular Web SDK)
 *    aligned 1:1 with hardened Score-5/5 `firestore.rules` (`ce_money_backups/{uid}`)
 * 3. Base44 Platform Connector (`@base44/sdk` `createClient({ appId, token, options: { onError } })`)
 */

export const FIRESTORE_BACKUP_COLLECTION = 'ce_money_backups';

export const HARDENED_FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAuthenticated() {
      return request.auth != null && request.auth.uid is string &&
        request.auth.uid.size() >= 1 && request.auth.uid.size() <= 128;
    }
    function isOwner(userId) { return isAuthenticated() && request.auth.uid == userId; }
    function signInProvider() {
      return ('firebase' in request.auth.token && 'sign_in_provider' in request.auth.token.firebase)
        ? request.auth.token.firebase.sign_in_provider : 'custom';
    }
    function hasValidAuthAuthority() {
      let p = signInProvider();
      let emailOk = (p != 'password') || ('email' in request.auth.token && request.auth.token.email is string && request.auth.token.email.size() >= 3);
      return request.resource.data.authProvider == p && p in ['anonymous', 'password', 'google.com', 'custom'] && emailOk;
    }
    function notDowngradedToAnonymous() {
      return !(resource.data.authProvider != 'anonymous' && signInProvider() == 'anonymous');
    }
    function validStr(f, a, b) {
      return request.resource.data[f] is string && request.resource.data[f].size() >= a && request.resource.data[f].size() <= b;
    }
    function validInt(f, a, b) {
      return request.resource.data[f] is int && request.resource.data[f] >= a && request.resource.data[f] <= b;
    }
    function isValidCeBackup() {
      let allowed = ['uid','authProvider','appVersion','syncedAtIso','totalNetWorthTHB','walletsCount','transactionsCount','budgetsCount','summaryJson','createdAt','updatedAt'];
      return request.resource.data.keys().hasAll(allowed) && request.resource.data.keys().hasOnly(allowed) &&
        hasValidAuthAuthority() && validStr('appVersion', 1, 32) &&
        validStr('syncedAtIso', 20, 35) && request.resource.data.syncedAtIso.matches("^\\\\d{4}-\\\\d{2}-\\\\d{2}T\\\\d{2}:\\\\d{2}:\\\\d{2}(\\\\.\\\\d{1,6})?Z$") &&
        (request.resource.data.totalNetWorthTHB is number) && request.resource.data.totalNetWorthTHB >= -1000000000000 && request.resource.data.totalNetWorthTHB <= 1000000000000 &&
        validInt('walletsCount', 0, 5000) && validInt('transactionsCount', 0, 500000) && validInt('budgetsCount', 0, 5000) &&
        validStr('summaryJson', 2, 500000) &&
        (request.resource.data.createdAt is timestamp) && (request.resource.data.updatedAt is timestamp) &&
        request.resource.data.updatedAt == request.time;
    }
    match /ce_money_backups/{userId} {
      allow get: if isOwner(userId) && (resource == null || resource.data.uid == request.auth.uid);
      allow list: if false;
      allow create: if isOwner(userId) && validStr('uid', 1, 128) && request.resource.data.uid == request.auth.uid && request.resource.data.createdAt == request.time && isValidCeBackup();
      allow update: if isOwner(userId) && request.resource.data.uid == resource.data.uid && resource.data.uid == request.auth.uid && request.resource.data.createdAt == resource.data.createdAt && notDowngradedToAnonymous() && isValidCeBackup();
      allow delete: if isOwner(userId) && resource.data.uid == request.auth.uid && notDowngradedToAnonymous();
    }
    match /{document=**} { allow read, write: if false; }
  }
}`;

let cachedFirebaseKey = '';
let cachedFirebaseApp = null;

async function getFirebaseHandles(cfg) {
  const projectId = String(cfg?.projectId || '').trim();
  const apiKey = String(cfg?.apiKey || '').trim();
  const appId = String(cfg?.appId || '').trim();
  const authEmail = String(cfg?.authEmail || '').trim();
  const authPassword = String(cfg?.authPassword || '');
  if (!projectId || !apiKey) {
    throw new Error('กรุณากรอก Firebase Project ID และ Web API Key ให้ครบถ้วน');
  }

  const [
    { initializeApp, getApps, deleteApp },
    { getFirestore, doc, setDoc, updateDoc, getDoc, serverTimestamp },
    { getAuth, signInAnonymously, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut },
  ] = await Promise.all([import('firebase/app'), import('firebase/firestore'), import('firebase/auth')]);

  const cacheKey = `${projectId}:${apiKey}:${appId}`;
  if (!cachedFirebaseApp || cachedFirebaseKey !== cacheKey) {
    const existing = getApps().find((a) => a.name === 'ce-firestore-mirror');
    if (existing) {
      await deleteApp(existing).catch(() => {});
    }
    cachedFirebaseApp = initializeApp(
      {
        apiKey,
        projectId,
        appId: appId || undefined,
        authDomain: cfg?.authDomain?.trim() || `${projectId}.firebaseapp.com`,
      },
      'ce-firestore-mirror',
    );
    cachedFirebaseKey = cacheKey;
  }

  const auth = getAuth(cachedFirebaseApp);
  if (authEmail && authPassword) {
    if (!auth.currentUser || auth.currentUser.isAnonymous || auth.currentUser.email !== authEmail) {
      if (auth.currentUser) await signOut(auth).catch(() => {});
      try {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
      } catch (err) {
        if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential') {
          await createUserWithEmailAndPassword(auth, authEmail, authPassword);
        } else {
          throw err;
        }
      }
    }
  } else if (!auth.currentUser) {
    await signInAnonymously(auth);
  }

  const user = auth.currentUser;
  const authProvider = user.isAnonymous
    ? 'anonymous'
    : user.providerData?.[0]?.providerId || 'password';
  const db = getFirestore(cachedFirebaseApp);
  return { db, uid: user.uid, authProvider, doc, setDoc, updateDoc, getDoc, serverTimestamp };
}

export async function pushSnapshotToFirestore(firebaseCfg, summaryPayload) {
  const { db, uid, authProvider, doc, setDoc, updateDoc, getDoc, serverTimestamp } =
    await getFirebaseHandles(firebaseCfg);
  const collectionName = FIRESTORE_BACKUP_COLLECTION;
  const syncedAtIso = new Date().toISOString();
  const ref = doc(db, collectionName, uid);
  const existing = await getDoc(ref);

  const clampedTotal = Math.max(-1e12, Math.min(1e12, Number(summaryPayload.totalNetWorthTHB || 0) || 0));
  const baseFields = {
    uid,
    authProvider,
    appVersion: 'ce-money-tracker-v18.1',
    syncedAtIso,
    totalNetWorthTHB: clampedTotal,
    walletsCount: Math.max(0, Math.min(5000, Math.trunc(Number(summaryPayload.walletsCount || 0)))),
    transactionsCount: Math.max(0, Math.min(500000, Math.trunc(Number(summaryPayload.transactionsCount || 0)))),
    budgetsCount: Math.max(0, Math.min(5000, Math.trunc(Number(summaryPayload.budgetsCount || 0)))),
    summaryJson: JSON.stringify(summaryPayload.sanitizedSnapshot || {}).slice(0, 490000),
    updatedAt: serverTimestamp(),
  };

  if (existing.exists()) {
    await updateDoc(ref, baseFields);
  } else {
    await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
  }
  return { uid, authProvider, collectionName, syncedAtIso };
}

export async function pullSnapshotFromFirestore(firebaseCfg) {
  const { db, uid, authProvider, doc, getDoc } = await getFirebaseHandles(firebaseCfg);
  const collectionName = FIRESTORE_BACKUP_COLLECTION;
  const snap = await getDoc(doc(db, collectionName, uid));
  if (!snap.exists()) {
    return { exists: false, uid, authProvider, collectionName };
  }
  const data = snap.data();
  return {
    exists: true,
    uid,
    authProvider: data.authProvider || authProvider,
    collectionName,
    syncedAtIso: data.syncedAtIso,
    totalNetWorthTHB: data.totalNetWorthTHB,
    walletsCount: data.walletsCount,
    transactionsCount: data.transactionsCount,
  };
}

export const VERCEL_CLOUD_API_ORIGIN = 'https://ce-money-tracker-pro.vercel.app';

export function resolveCloudApiUrl(relPath) {
  const clean = String(relPath || '').replace(/^\.?\//, '');
  if (typeof window !== 'undefined') {
    const h = window.location.hostname || '';
    if (h.endsWith('.base44.app') || h.endsWith('.base44.com') || h.endsWith('.github.io')) {
      return `${VERCEL_CLOUD_API_ORIGIN}/${clean}`;
    }
  }
  return `./${clean}`;
}

export async function pushSummaryToBase44(base44Cfg, summaryPayload) {
  const explicitAppId = String(
    base44Cfg?.appId || (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BASE44_APP_ID) || '',
  ).trim();
  const hasClientAuth = Boolean(String(base44Cfg?.token || '').trim() || String(base44Cfg?.authEmail || '').trim());

  // Use Vercel server-side BASE44_APP_ID + BASE44_USER_TOKEN bridge unless client explicitly supplies custom auth
  if (!hasClientAuth && typeof window !== 'undefined' && !window.__CE_STANDALONE__) {
    const initData = window.Telegram?.WebApp?.initData || '';
    const headers = { 'Content-Type': 'application/json' };
    if (initData) headers['X-Telegram-Init-Data'] = initData;
    const res = await fetch(resolveCloudApiUrl('api/cloud/base44-sync'), {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ appId: explicitAppId || undefined, summaryPayload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'ยังไม่ได้ตั้งค่า Base44 App ID');
    return data;
  }

  const { getBase44Client } = await import('../api/base44Client');
  const { base44, appId } = await getBase44Client({
    appId: explicitAppId,
    token: base44Cfg?.token,
    email: base44Cfg?.authEmail,
    password: base44Cfg?.authPassword,
  });

  const syncedAtIso = new Date().toISOString();
  const walletRows = (summaryPayload.base44Entities?.wallets || []).slice(0, 500).map((w) => ({
    wallet_id: String(w.wallet_id),
    name: String(w.name || 'Wallet'),
    provider_code: String(w.provider_code || ''),
    group: ['bank', 'ewallet', 'crypto', 'cash', 'card'].includes(w.group) ? w.group : 'bank',
    currency: String(w.currency || 'THB'),
    balance: Number(w.balance || 0),
    balance_thb: Number(w.balance_thb || 0),
    synced_at: syncedAtIso,
  }));

  const txRows = (summaryPayload.base44Entities?.transactions || []).slice(0, 500).map((t) => ({
    tx_id: String(t.tx_id),
    tx_type: ['income', 'expense', 'transfer'].includes(t.tx_type) ? t.tx_type : 'expense',
    amount: Number(t.amount || 0),
    currency: String(t.currency || 'THB'),
    amount_thb: Number(t.amount_thb || 0),
    wallet_id: String(t.wallet_id || ''),
    wallet_name: String(t.wallet_name || ''),
    category_name: String(t.category_name || ''),
    tx_date: String(t.tx_date || syncedAtIso),
    note: String(t.note || '').slice(0, 500),
    reference: String(t.reference || '').slice(0, 120),
    synced_at: syncedAtIso,
  }));

  let walletsSynced = 0;
  if (walletRows.length > 0 && base44.entities?.Wallet) {
    const up = await base44.entities.Wallet.upsert(walletRows, { key: 'wallet_id' });
    walletsSynced = Number(up?.created || 0) + Number(up?.updated || 0) || walletRows.length;
  }

  let transactionsSynced = 0;
  if (txRows.length > 0 && base44.entities?.Transaction) {
    const up = await base44.entities.Transaction.upsert(txRows, { key: 'tx_id' });
    transactionsSynced = Number(up?.created || 0) + Number(up?.updated || 0) || txRows.length;
  }

  const entityName = String(base44Cfg?.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';
  const created = await base44.entities[entityName].create({
    title: `CE Snapshot ${syncedAtIso.slice(0, 10)}`,
    syncedAtIso,
    totalNetWorthTHB: Number(summaryPayload.totalNetWorthTHB || 0),
    monthIncomeTHB: Number(summaryPayload.monthIncomeTHB || 0),
    monthExpenseTHB: Number(summaryPayload.monthExpenseTHB || 0),
    walletsCount: Math.max(0, Math.trunc(Number(summaryPayload.walletsCount || 0))),
    transactionsCount: Math.max(0, Math.trunc(Number(summaryPayload.transactionsCount || 0))),
    payloadJson: JSON.stringify(summaryPayload.sanitizedSnapshot || {}).slice(0, 250000),
  });

  return {
    id: created?.id || null,
    appId,
    entityName,
    walletsSynced,
    transactionsSynced,
    syncedAtIso,
  };
}

export async function listBase44Snapshots(base44Cfg) {
  const explicitAppId = String(base44Cfg?.appId || '').trim();
  const hasClientAuth = Boolean(String(base44Cfg?.token || '').trim() || String(base44Cfg?.authEmail || '').trim());
  const entityName = String(base44Cfg?.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';

  if (!hasClientAuth && typeof window !== 'undefined' && !window.__CE_STANDALONE__) {
    const initData = window.Telegram?.WebApp?.initData || '';
    const headers = {};
    if (initData) headers['X-Telegram-Init-Data'] = initData;
    const qs = new URLSearchParams({ entityName, ...(explicitAppId ? { appId: explicitAppId } : {}) });
    const res = await fetch(resolveCloudApiUrl(`api/cloud/base44-sync?${qs.toString()}`), {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'ตรวจสอบข้อมูล Base44 ไม่สำเร็จ');
    return { count: data.count ?? 0, walletCount: data.walletCount ?? 0, txCount: data.txCount ?? 0 };
  }

  const { getBase44Client } = await import('../api/base44Client');
  const { base44 } = await getBase44Client({
    appId: base44Cfg?.appId,
    token: base44Cfg?.token,
    email: base44Cfg?.authEmail,
    password: base44Cfg?.authPassword,
  });

  const [snapCount, walletCount, txCount] = await Promise.all([
    base44.entities[entityName].count().catch(() => 0),
    base44.entities.Wallet.count().catch(() => 0),
    base44.entities.Transaction.count().catch(() => 0),
  ]);
  return { count: snapCount, walletCount, txCount };
}

export async function askGeminiCfoAdvisor({ question, previousInteractionId, summaryContext, geminiApiKey }) {
  if (typeof window !== 'undefined' && window.__CE_STANDALONE__) {
    return {
      ok: true,
      mode: 'standalone-local',
      reply: `สรุปพอร์ตในเครื่อง: ทรัพย์สินสุทธิ ฿${Number(summaryContext?.totalNetWorthTHB || 0).toLocaleString()} · รายรับเดือนนี้ ฿${Number(summaryContext?.monthIncomeTHB || 0).toLocaleString()} · รายจ่าย ฿${Number(summaryContext?.monthExpenseTHB || 0).toLocaleString()}`,
      interactionId: null,
    };
  }

  const initData = window.Telegram?.WebApp?.initData || '';
  const headers = { 'Content-Type': 'application/json' };
  if (initData) headers['X-Telegram-Init-Data'] = initData;

  const res = await fetch(resolveCloudApiUrl('api/ai/cfo-insight'), {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      question,
      previousInteractionId: previousInteractionId || null,
      summaryContext,
      geminiApiKey: geminiApiKey || undefined,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'ไม่สามารถเชื่อมต่อผู้ช่วย AI ได้');
  }
  return data;
}

export async function fetchDailySnapshots(limit = 14) {
  if (typeof window !== 'undefined' && window.__CE_STANDALONE__) {
    return { ok: true, cronScheduleBangkok: '20:00 น. ทุกวัน', items: [] };
  }
  const initData = window.Telegram?.WebApp?.initData || '';
  const headers = {};
  if (initData) headers['X-Telegram-Init-Data'] = initData;
  const res = await fetch(resolveCloudApiUrl(`api/cloud/daily-snapshots?limit=${encodeURIComponent(limit)}`), {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'โหลดประวัติ Daily Snapshot ไม่สำเร็จ');
  return data;
}

export async function triggerDailySnapshotNow() {
  if (typeof window !== 'undefined' && window.__CE_STANDALONE__) {
    throw new Error('ฟีเจอร์บันทึก Daily Snapshot ลง Neon ใช้งานได้บนโหมดออนไลน์ Vercel');
  }
  const initData = window.Telegram?.WebApp?.initData || '';
  const headers = { 'Content-Type': 'application/json' };
  if (initData) headers['X-Telegram-Init-Data'] = initData;
  const res = await fetch(resolveCloudApiUrl('api/cloud/daily-snapshots'), {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'บันทึก Daily Snapshot ไม่สำเร็จ');
  return data;
}
