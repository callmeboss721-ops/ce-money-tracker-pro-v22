/**
 * Multi-Cloud & Gemini 4 Hydrogen Connectors:
 * 1. Gemini 4 Hydrogen CFO Advisor (`POST /api/ai/cfo-insight` -> `@google/genai` Interactions API)
 * 2. Firebase Cloud Firestore Mirror (`firebase/app`, `firebase/auth`, `firebase/firestore` Modular Web SDK)
 * 3. Base44 Platform Connector (`@base44/sdk` `createClient({ appId, token, options: { onError } })`)
 */

let cachedFirebaseKey = '';
let cachedFirebaseApp = null;

async function getFirebaseHandles(cfg) {
  const projectId = String(cfg?.projectId || '').trim();
  const apiKey = String(cfg?.apiKey || '').trim();
  const appId = String(cfg?.appId || '').trim();
  if (!projectId || !apiKey) {
    throw new Error('กรุณากรอก Firebase Project ID และ Web API Key ให้ครบถ้วน');
  }

  const [{ initializeApp, getApps, deleteApp }, { getFirestore, doc, setDoc, getDoc }, { getAuth, signInAnonymously }] =
    await Promise.all([import('firebase/app'), import('firebase/firestore'), import('firebase/auth')]);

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
  if (!auth.currentUser) {
    await signInAnonymously(auth);
  }
  const db = getFirestore(cachedFirebaseApp);
  return { db, uid: auth.currentUser.uid, doc, setDoc, getDoc };
}

export async function pushSnapshotToFirestore(firebaseCfg, summaryPayload) {
  const { db, uid, doc, setDoc } = await getFirebaseHandles(firebaseCfg);
  const collectionName = String(firebaseCfg?.collectionName || 'ce_money_backups').trim() || 'ce_money_backups';
  const syncedAtIso = new Date().toISOString();

  const record = {
    uid,
    appVersion: 'ce-money-tracker-v18',
    syncedAtIso,
    totalNetWorthTHB: Number(summaryPayload.totalNetWorthTHB || 0),
    walletsCount: Number(summaryPayload.walletsCount || 0),
    transactionsCount: Number(summaryPayload.transactionsCount || 0),
    budgetsCount: Number(summaryPayload.budgetsCount || 0),
    summaryJson: JSON.stringify(summaryPayload.sanitizedSnapshot || {}).slice(0, 490000),
  };

  await setDoc(doc(db, collectionName, uid), record, { merge: true });
  return { uid, collectionName, syncedAtIso };
}

export async function pullSnapshotFromFirestore(firebaseCfg) {
  const { db, uid, doc, getDoc } = await getFirebaseHandles(firebaseCfg);
  const collectionName = String(firebaseCfg?.collectionName || 'ce_money_backups').trim() || 'ce_money_backups';
  const snap = await getDoc(doc(db, collectionName, uid));
  if (!snap.exists()) {
    return { exists: false, uid, collectionName };
  }
  const data = snap.data();
  return {
    exists: true,
    uid,
    collectionName,
    syncedAtIso: data.syncedAtIso,
    totalNetWorthTHB: data.totalNetWorthTHB,
    walletsCount: data.walletsCount,
    transactionsCount: data.transactionsCount,
  };
}

export async function pushSummaryToBase44(base44Cfg, summaryPayload) {
  const appId = String(base44Cfg?.appId || '').trim();
  if (!appId) {
    throw new Error('กรุณากรอก Base44 App ID (appId)');
  }
  const entityName = String(base44Cfg?.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';
  const token = String(base44Cfg?.token || '').trim() || undefined;

  const { createClient } = await import('@base44/sdk');
  const base44 = createClient({
    appId,
    ...(token ? { token } : {}),
    options: {
      onError: (err) => {
        console.warn('Base44 SDK warning:', err);
      },
    },
  });

  const entityApi = base44.entities?.[entityName];
  if (!entityApi || typeof entityApi.create !== 'function') {
    throw new Error(`ไม่พบ Entity "${entityName}" บน Base44 Client`);
  }

  const syncedAtIso = new Date().toISOString();
  const created = await entityApi.create({
    title: `CE Snapshot ${syncedAtIso.slice(0, 10)}`,
    syncedAtIso,
    totalNetWorthTHB: Number(summaryPayload.totalNetWorthTHB || 0),
    monthIncomeTHB: Number(summaryPayload.monthIncomeTHB || 0),
    monthExpenseTHB: Number(summaryPayload.monthExpenseTHB || 0),
    walletsCount: Number(summaryPayload.walletsCount || 0),
    transactionsCount: Number(summaryPayload.transactionsCount || 0),
  });

  return { id: created?.id || null, entityName, syncedAtIso };
}

export async function listBase44Snapshots(base44Cfg) {
  const appId = String(base44Cfg?.appId || '').trim();
  if (!appId) {
    throw new Error('กรุณากรอก Base44 App ID (appId)');
  }
  const entityName = String(base44Cfg?.entityName || 'FinancialSnapshot').trim() || 'FinancialSnapshot';
  const token = String(base44Cfg?.token || '').trim() || undefined;

  const { createClient } = await import('@base44/sdk');
  const base44 = createClient({
    appId,
    ...(token ? { token } : {}),
    options: {
      onError: (err) => {
        console.warn('Base44 SDK warning:', err);
      },
    },
  });

  const rows = await base44.entities[entityName].list();
  return { count: Array.isArray(rows) ? rows.length : 0, latest: Array.isArray(rows) ? rows[0] || null : null };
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

  const res = await fetch('./api/ai/cfo-insight', {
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
