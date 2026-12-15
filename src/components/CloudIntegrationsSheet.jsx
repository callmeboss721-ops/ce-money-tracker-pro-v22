import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { scopeBalance, periodTotals, walletBalance, walletBalanceTHB, txTHB } from '../lib/calc';
import { fmtTHB } from '../lib/format';
import { Sheet, Menu26Icon, PngIcon, useUi } from './ui';
import {
  askGeminiCfoAdvisor,
  pushSnapshotToFirestore,
  pullSnapshotFromFirestore,
  pushSummaryToBase44,
  listBase44Snapshots,
  fetchDailySnapshots,
  triggerDailySnapshotNow,
  resolveCloudApiUrl,
  FIRESTORE_BACKUP_COLLECTION,
  HARDENED_FIRESTORE_RULES_SNIPPET,
} from '../lib/cloudConnectors';

const AI_QUICK_PROMPTS = [
  'สรุปสุขภาพการเงินและสัดส่วนงบประมาณเดือนนี้',
  'วางแผนใช้เงินรายวัน (Safe-to-Spend) ให้ไม่เกินงบเดือนนี้',
  'วิเคราะห์ความเสี่ยงสภาพคล่อง 30 วันข้างหน้าและข้อเสนอแนะ',
];

export default function CloudIntegrationsSheet({ onClose }) {
  const { activeWallets, activeTx, activeBudgets, categories, transactions, settings, fxMap, updateSettings } = useStore();
  const { toast } = useUi();

  const [tab, setTab] = useState('gemini');
  const [geminiKey, setGeminiKey] = useState(settings?.geminiApiKey || '');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [lastInteractionId, setLastInteractionId] = useState(null);
  const [messages, setMessages] = useState([]);

  const savedFb = settings?.cloudIntegrations?.firebase || {};
  const [fbProjectId, setFbProjectId] = useState(savedFb.projectId || '');
  const [fbApiKey, setFbApiKey] = useState(savedFb.apiKey || '');
  const [fbAppId, setFbAppId] = useState(savedFb.appId || '');
  const [fbAuthEmail, setFbAuthEmail] = useState(savedFb.authEmail || '');
  const [fbAuthPassword, setFbAuthPassword] = useState('');
  const [fbStatus, setFbStatus] = useState(null);
  const [fbBusy, setFbBusy] = useState(false);

  const savedB44 = settings?.cloudIntegrations?.base44 || {};
  const [b44AppId, setB44AppId] = useState(savedB44.appId || '');
  const [b44Token, setB44Token] = useState(savedB44.token || '');
  const [b44AuthEmail, setB44AuthEmail] = useState(savedB44.authEmail || '');
  const [b44AuthPassword, setB44AuthPassword] = useState('');
  const [b44Entity, setB44Entity] = useState(savedB44.entityName || 'FinancialSnapshot');
  const [b44Status, setB44Status] = useState(null);
  const [b44Busy, setB44Busy] = useState(false);

  const [dailySnaps, setDailySnaps] = useState([]);
  const [snapBusy, setSnapBusy] = useState(false);
  const [serverHealth, setServerHealth] = useState(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.__CE_STANDALONE__) return;
    let alive = true;
    fetch(resolveCloudApiUrl('api/health'), { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d) setServerHealth(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'neon') return;
    let alive = true;
    fetchDailySnapshots(14)
      .then((res) => {
        if (alive && Array.isArray(res?.items)) setDailySnaps(res.items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab]);

  const handleCaptureDailySnapshot = async () => {
    setSnapBusy(true);
    try {
      const res = await triggerDailySnapshotNow();
      if (Array.isArray(res?.items)) setDailySnaps(res.items);
      toast('บันทึก Daily Financial Snapshot ลง Neon Postgres แล้ว');
    } catch (err) {
      toast(err.message || 'บันทึก Daily Snapshot ไม่สำเร็จ');
    } finally {
      setSnapBusy(false);
    }
  };

  const summaryPayload = useMemo(() => {
    const totalNetWorthTHB = scopeBalance(activeWallets, transactions, null, fxMap);
    const mTotals = periodTotals(activeTx, 'month', new Date(), fxMap);
    const walletMap = new Map(activeWallets.map((w) => [w.id, w]));
    const catMap = new Map((categories || []).map((c) => [c.id, c]));

    const b44Wallets = activeWallets.map((w) => ({
      wallet_id: w.id,
      name: w.name,
      provider_code: w.providerCode || '',
      group: w.group || 'bank',
      currency: w.currency || 'THB',
      balance: walletBalance(w, transactions),
      balance_thb: walletBalanceTHB(w, transactions, fxMap),
    }));

    const b44Transactions = activeTx.slice(0, 500).map((t) => ({
      tx_id: t.id,
      tx_type: t.type || 'expense',
      amount: Number(t.amount || 0),
      currency: t.currency || 'THB',
      amount_thb: txTHB(t, fxMap),
      wallet_id: t.walletId || '',
      wallet_name: walletMap.get(t.walletId)?.name || '',
      category_name: catMap.get(t.categoryId)?.name || '',
      tx_date: t.date || new Date().toISOString(),
      note: t.note || '',
      reference: t.reference || '',
    }));

    return {
      totalNetWorthTHB,
      monthIncomeTHB: mTotals.income,
      monthExpenseTHB: mTotals.expense,
      walletsCount: activeWallets.length,
      transactionsCount: activeTx.length,
      budgetsCount: activeBudgets.length,
      base44Entities: {
        wallets: b44Wallets,
        transactions: b44Transactions,
      },
      sanitizedSnapshot: {
        exportedAt: new Date().toISOString(),
        totalNetWorthTHB,
        monthIncomeTHB: mTotals.income,
        monthExpenseTHB: mTotals.expense,
        wallets: b44Wallets,
        recentTransactions: activeTx.slice(0, 50).map((t) => ({
          id: t.id,
          type: t.type,
          amount: t.amount,
          currency: t.currency,
          date: t.date,
          note: t.note,
        })),
      },
    };
  }, [activeWallets, transactions, activeTx, activeBudgets, categories, fxMap]);

  const sendAiPrompt = async (rawQ) => {
    const q = String(rawQ ?? chatInput).trim();
    if (!q || chatBusy) return;
    setChatInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setChatBusy(true);
    try {
      const res = await askGeminiCfoAdvisor({
        question: q,
        previousInteractionId: lastInteractionId,
        summaryContext: {
          totalNetWorthTHB: summaryPayload.totalNetWorthTHB,
          monthIncomeTHB: summaryPayload.monthIncomeTHB,
          monthExpenseTHB: summaryPayload.monthExpenseTHB,
          walletsCount: summaryPayload.walletsCount,
        },
        geminiApiKey: geminiKey.trim() || undefined,
      });
      if (res.interactionId) setLastInteractionId(res.interactionId);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply, mode: res.mode }]);
    } catch (err) {
      toast(err.message || 'เกิดข้อผิดพลาดในการวิเคราะห์ AI');
    } finally {
      setChatBusy(false);
    }
  };

  const saveGeminiKey = async () => {
    await updateSettings({ geminiApiKey: geminiKey.trim() });
    toast(geminiKey.trim() ? 'บันทึก Gemini API Key (gemini-4-hydrogen) แล้ว' : 'ล้าง Gemini API Key แล้ว');
  };

  const handlePasteFirebaseJson = (val) => {
    setFbProjectId(val);
    if (val.includes('{') && val.includes('apiKey')) {
      try {
        const jsonMatch = val.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const normalized = jsonMatch[0].replace(/([a-zA-Z0-9_]+)\s*:/g, '"$1":').replace(/'/g, '"');
          const parsed = JSON.parse(normalized);
          if (parsed.projectId) setFbProjectId(String(parsed.projectId));
          if (parsed.apiKey) setFbApiKey(String(parsed.apiKey));
          if (parsed.appId) setFbAppId(String(parsed.appId));
          toast('แยกค่า Firebase Config อัตโนมัติสำเร็จ');
        }
      } catch {
        /* manual input */
      }
    }
  };

  const saveAndSyncFirebase = async () => {
    setFbBusy(true);
    try {
      const runtimeCfg = {
        enabled: true,
        projectId: fbProjectId.trim(),
        apiKey: fbApiKey.trim(),
        appId: fbAppId.trim(),
        authEmail: fbAuthEmail.trim(),
        authPassword: fbAuthPassword,
        collectionName: FIRESTORE_BACKUP_COLLECTION,
      };
      const pushed = await pushSnapshotToFirestore(runtimeCfg, summaryPayload);
      const persistedCfg = {
        enabled: true,
        projectId: runtimeCfg.projectId,
        apiKey: runtimeCfg.apiKey,
        appId: runtimeCfg.appId,
        authEmail: runtimeCfg.authEmail,
        collectionName: FIRESTORE_BACKUP_COLLECTION,
        lastSyncedAt: pushed.syncedAtIso,
      };
      await updateSettings({
        cloudIntegrations: {
          ...(settings?.cloudIntegrations || {}),
          firebase: persistedCfg,
        },
      });
      setFbStatus(
        `ซิงก์ขึ้น ${pushed.collectionName}/${pushed.uid.slice(0, 8)}… (${pushed.authProvider}) สำเร็จเมื่อ ${pushed.syncedAtIso.slice(11, 19)}`,
      );
      toast('ซิงก์ข้อมูลขึ้น Firebase Cloud Firestore สำเร็จ');
    } catch (err) {
      setFbStatus(`ข้อผิดพลาด: ${err.message}`);
      toast(err.message || 'ไม่สามารถเชื่อมต่อ Firebase ได้');
    } finally {
      setFbBusy(false);
    }
  };

  const checkFirebaseBackup = async () => {
    setFbBusy(true);
    try {
      const res = await pullSnapshotFromFirestore({
        projectId: fbProjectId.trim(),
        apiKey: fbApiKey.trim(),
        appId: fbAppId.trim(),
        authEmail: fbAuthEmail.trim(),
        authPassword: fbAuthPassword,
        collectionName: FIRESTORE_BACKUP_COLLECTION,
      });
      if (!res.exists) {
        setFbStatus(`เชื่อมต่อสำเร็จ (${res.authProvider}) แต่ยังไม่มีเอกสารสำรองใน ${FIRESTORE_BACKUP_COLLECTION}/${res.uid.slice(0, 8)}…`);
      } else {
        setFbStatus(
          `พบข้อมูลสำรองล่าสุด (${res.syncedAtIso?.slice(0, 19)}) · ${res.authProvider} · ยอดสุทธิ ${fmtTHB(res.totalNetWorthTHB || 0)}`,
        );
      }
    } catch (err) {
      setFbStatus(`ข้อผิดพลาด: ${err.message}`);
    } finally {
      setFbBusy(false);
    }
  };

  const copyHardenedFirestoreRules = async () => {
    try {
      await navigator.clipboard.writeText(HARDENED_FIRESTORE_RULES_SNIPPET);
      toast('คัดลอกกฎ firestore.rules (Hardened 5/5) แล้ว');
    } catch {
      toast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเปิดไฟล์ firestore.rules');
    }
  };

  const saveAndPushBase44 = async () => {
    setB44Busy(true);
    try {
      const runtimeCfg = {
        enabled: true,
        appId: b44AppId.trim(),
        token: b44Token.trim(),
        authEmail: b44AuthEmail.trim(),
        authPassword: b44AuthPassword,
        entityName: b44Entity.trim() || 'FinancialSnapshot',
      };
      const pushed = await pushSummaryToBase44(runtimeCfg, summaryPayload);
      const persistedCfg = {
        enabled: true,
        appId: runtimeCfg.appId || '',
        token: runtimeCfg.token,
        authEmail: runtimeCfg.authEmail,
        entityName: runtimeCfg.entityName,
        lastSyncedAt: pushed.syncedAtIso,
      };
      await updateSettings({
        cloudIntegrations: {
          ...(settings?.cloudIntegrations || {}),
          base44: persistedCfg,
        },
      });
      setB44Status(
        `ซิงก์ 3 Entities สำเร็จ · Wallet ${pushed.walletsSynced ?? 0} · Transaction ${pushed.transactionsSynced ?? 0} · ${pushed.entityName}${pushed.id ? ` #${pushed.id}` : ''}`,
      );
      toast('ซิงก์ Wallet · Transaction · Snapshot ขึ้น Base44 สำเร็จ');
    } catch (err) {
      setB44Status(`ข้อผิดพลาด: ${err.message}`);
      toast(err.message || 'เชื่อมต่อ Base44 ไม่สำเร็จ');
    } finally {
      setB44Busy(false);
    }
  };

  const checkBase44Records = async () => {
    setB44Busy(true);
    try {
      const info = await listBase44Snapshots({
        appId: b44AppId.trim(),
        token: b44Token.trim(),
        authEmail: b44AuthEmail.trim(),
        authPassword: b44AuthPassword,
        entityName: b44Entity.trim() || 'FinancialSnapshot',
      });
      setB44Status(
        `เชื่อมต่อสำเร็จ · Wallet ${info.walletCount ?? 0} · Transaction ${info.txCount ?? 0} · ${b44Entity || 'FinancialSnapshot'} ${info.count} รายการ`,
      );
    } catch (err) {
      setB44Status(`ข้อผิดพลาด: ${err.message}`);
    } finally {
      setB44Busy(false);
    }
  };

  return (
    <Sheet title="ศูนย์เชื่อมต่อ AI & Multi-Cloud" onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="seg" role="tablist" aria-label="เลือกบริการคลาวด์และ AI">
          <button id="tab-cloud-gemini" type="button" className={tab === 'gemini' ? 'on' : ''} onClick={() => setTab('gemini')}>
            Gemini 4 AI
          </button>
          <button id="tab-cloud-firebase" type="button" className={tab === 'firebase' ? 'on' : ''} onClick={() => setTab('firebase')}>
            Firebase
          </button>
          <button id="tab-cloud-base44" type="button" className={tab === 'base44' ? 'on' : ''} onClick={() => setTab('base44')}>
            Base44
          </button>
          <button id="tab-cloud-neon" type="button" className={tab === 'neon' ? 'on' : ''} onClick={() => setTab('neon')}>
            Vercel Neon
          </button>
        </div>

        {tab === 'gemini' && (
          <div className="stack" style={{ gap: 12 }}>
            <div className="card stack" style={{ gap: 8, padding: 14 }}>
              <div className="between">
                <div className="row" style={{ gap: 8 }}>
                  <Menu26Icon name="menu-ai" size={34} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Gemini 4 Hydrogen (@google/genai)</div>
                    <div className="label-xs">สแกนสลิป Multimodal + ที่ปรึกษา CFO แบบจำบริบทต่อเนื่อง</div>
                  </div>
                </div>
                <span className="menu-hint-pill" style={serverHealth?.geminiConfigured || geminiKey.trim() ? { color: '#10b981', borderColor: 'rgba(16,185,129,0.35)' } : undefined}>
                  {geminiKey.trim() ? 'AI KEY READY' : serverHealth?.geminiConfigured ? 'VERCEL AI READY' : 'LOCAL + AI'}
                </span>
              </div>
              {serverHealth?.geminiConfigured && !geminiKey.trim() && (
                <div className="label-xs" style={{ color: '#10b981', fontWeight: 600 }}>
                  ✓ เชื่อมต่อ GEMINI_API_KEY บน Vercel Server แล้ว — ใช้งานสแกนสลิปและแชท CFO AI ได้ทันทีโดยไม่ต้องวางคีย์ซ้ำ
                </div>
              )}
              <div className="row" style={{ gap: 8 }}>
                <input
                  id="input-gemini-api-key"
                  type="password"
                  placeholder={
                    serverHealth?.geminiConfigured
                      ? 'ใช้คีย์บน Vercel Server อยู่แล้ว (วางคีย์ส่วนตัวเฉพาะเมื่อต้องการใช้ทับ)'
                      : 'วาง Gemini API Key (AIza... หรือ AQ....)'
                  }
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  id="btn-save-gemini-key"
                  type="button"
                  className="btn-gold"
                  style={{ width: 'auto', flexShrink: 0, minHeight: 44, padding: '0 16px' }}
                  onClick={saveGeminiKey}
                >
                  บันทึก
                </button>
              </div>
            </div>

            <div className="stack" style={{ gap: 6 }}>
              <span className="label-xs" style={{ fontWeight: 600 }}>แตะถามผู้ช่วย CFO ทันที</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {AI_QUICK_PROMPTS.map((p, idx) => (
                  <button
                    key={p}
                    id={`btn-cfo-quick-${idx}`}
                    type="button"
                    className="f-chip"
                    disabled={chatBusy}
                    onClick={() => sendAiPrompt(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {messages.length > 0 && (
              <div id="cfo-chat-log" className="card stack" style={{ gap: 10, padding: 12, maxHeight: 240, overflowY: 'auto' }}>
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      background: m.role === 'user' ? 'var(--accent)' : 'var(--bg-2)',
                      color: m.role === 'user' ? '#FFFFFF' : 'var(--text)',
                      padding: '9px 12px',
                      borderRadius: 14,
                      fontSize: 13,
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      maxWidth: '92%',
                    }}
                  >
                    {m.text}
                  </div>
                ))}
              </div>
            )}

            <div className="row" style={{ gap: 8 }}>
              <input
                id="input-cfo-question"
                placeholder="ถามแผนงบ พอร์ตเหรียญ หรือสภาพคล่อง..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendAiPrompt();
                }}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                id="btn-send-cfo-question"
                type="button"
                className="btn-gold"
                disabled={chatBusy || !chatInput.trim()}
                style={{ width: 'auto', flexShrink: 0, minHeight: 44, padding: '0 16px' }}
                onClick={() => sendAiPrompt()}
              >
                {chatBusy ? '...' : 'ถาม AI'}
              </button>
            </div>
          </div>
        )}

        {tab === 'firebase' && (
          <div className="card stack" style={{ gap: 10, padding: 14 }}>
            <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>Firebase Cloud Firestore Mirror (Hardened 5/5)</div>
                <div className="label-xs">
                  ล็อกสิทธิ์เฉพาะเจ้าของ (ce_money_backups/&#123;uid&#125;) ปิดการกวาดรายชื่อ (list: false) บังคับเวลาเซิร์ฟเวอร์ และป้องกัน Anonymous ทับบัญชีจริง
                </div>
              </div>
              <button
                id="btn-copy-firestore-rules"
                type="button"
                className="f-chip"
                style={{ minHeight: 30, padding: '0 10px', fontSize: 11.5 }}
                onClick={copyHardenedFirestoreRules}
              >
                คัดลอก Rules
              </button>
            </div>
            <input
              id="fb-project-id"
              placeholder="Project ID (หรือวางก้อน firebaseConfig JSON ทั้งก้อนที่นี่)"
              value={fbProjectId}
              onChange={(e) => handlePasteFirebaseJson(e.target.value)}
            />
            <div className="row" style={{ gap: 8 }}>
              <input
                id="fb-api-key"
                type="password"
                placeholder="Web API Key (AIza...)"
                value={fbApiKey}
                onChange={(e) => setFbApiKey(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <input
                id="fb-app-id"
                placeholder="App ID (ตัวเลือก)"
                value={fbAppId}
                onChange={(e) => setFbAppId(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
            </div>
            <div className="row" style={{ gap: 8 }}>
              <input
                id="fb-auth-email"
                type="email"
                placeholder="อีเมล Firebase Auth (แนะนำสำหรับข้ามเครื่อง)"
                value={fbAuthEmail}
                onChange={(e) => setFbAuthEmail(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <input
                id="fb-auth-password"
                type="password"
                placeholder="รหัสผ่าน (ไม่เซฟลงคลาวด์)"
                value={fbAuthPassword}
                onChange={(e) => setFbAuthPassword(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
            </div>
            {fbStatus && (
              <div className="label-xs" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-2)', color: 'var(--text)' }}>
                {fbStatus}
              </div>
            )}
            <div className="row" style={{ gap: 8 }}>
              <button id="btn-fb-sync" type="button" className="btn-gold grow" disabled={fbBusy} onClick={saveAndSyncFirebase}>
                {fbBusy ? 'กำลังซิงก์...' : 'ซิงก์ขึ้น Firestore'}
              </button>
              <button id="btn-fb-verify" type="button" className="btn-ghost" style={{ width: 'auto', flexShrink: 0 }} disabled={fbBusy} onClick={checkFirebaseBackup}>
                ตรวจสอบ
              </button>
            </div>
          </div>
        )}

        {tab === 'base44' && (
          <div className="card stack" style={{ gap: 10, padding: 14 }}>
            <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>Base44 Multi-Entity Sync (@base44/sdk)</div>
                <div className="label-xs">
                  ซิงก์ครบ 3 Entities (Wallet · Transaction · FinancialSnapshot) ด้วย upsert + RLS เฉพาะเจ้าของ เชื่อมตรงกับ Vercel Production
                </div>
              </div>
              <span
                className="menu-hint-pill"
                style={serverHealth?.base44Configured ? { color: '#10b981', borderColor: 'rgba(16,185,129,0.35)' } : undefined}
              >
                {serverHealth?.base44Configured ? 'VERCEL B44 READY' : '3 ENTITIES'}
              </span>
            </div>
            {serverHealth?.base44Configured && !b44AppId.trim() && (
              <div className="label-xs" style={{ color: '#10b981', fontWeight: 600 }}>
                ✓ เชื่อมต่อ BASE44_APP_ID &amp; Owner RLS บน Vercel Server แล้ว — กดซิงก์ 3 Entities หรือตรวจสอบได้ทันทีโดยไม่ต้องกรอกซ้ำ
              </div>
            )}
            <input
              id="b44-app-id"
              placeholder="Base44 App ID (เว้นว่างได้หากตั้ง BASE44_APP_ID บน Vercel แล้ว)"
              value={b44AppId}
              onChange={(e) => setB44AppId(e.target.value)}
            />
            <div className="row" style={{ gap: 8 }}>
              <input
                id="b44-auth-email"
                type="email"
                placeholder="อีเมลผู้ใช้ Base44 (RLS)"
                value={b44AuthEmail}
                onChange={(e) => setB44AuthEmail(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <input
                id="b44-auth-password"
                type="password"
                placeholder="รหัสผ่าน (ไม่เซฟลงคลาวด์)"
                value={b44AuthPassword}
                onChange={(e) => setB44AuthPassword(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
            </div>
            <div className="row" style={{ gap: 8 }}>
              <input
                id="b44-entity"
                placeholder="FinancialSnapshot"
                value={b44Entity}
                onChange={(e) => setB44Entity(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <input
                id="b44-token"
                type="password"
                placeholder="หรือใส่ User Token แทนอีเมล"
                value={b44Token}
                onChange={(e) => setB44Token(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
            </div>
            {b44Status && (
              <div className="label-xs" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-2)', color: 'var(--text)' }}>
                {b44Status}
              </div>
            )}
            <div className="row" style={{ gap: 8 }}>
              <button id="btn-b44-push" type="button" className="btn-gold grow" disabled={b44Busy} onClick={saveAndPushBase44}>
                {b44Busy ? 'กำลังซิงก์...' : 'ซิงก์ 3 Entities ขึ้น Base44'}
              </button>
              <button id="btn-b44-list" type="button" className="btn-ghost" style={{ width: 'auto', flexShrink: 0 }} disabled={b44Busy} onClick={checkBase44Records}>
                เช็กยอด
              </button>
            </div>
          </div>
        )}

        {tab === 'neon' && (
          <div className="stack" style={{ gap: 12 }}>
            <div className="card stack" style={{ gap: 10, padding: 14 }}>
              <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>Vercel + Neon Postgres + Daily Cron</div>
                  <div className="label-xs">
                    บันทึก Daily Financial Snapshot ลงตาราง ce_daily_snapshots อัตโนมัติทุกวันเวลา 20:00 น. (0 13 * * * UTC) พร้อมซิงก์ Base44
                  </div>
                </div>
                <span className="menu-hint-pill" style={{ background: 'rgba(16,185,129,0.15)', color: '#10B981' }}>
                  CRON ACTIVE
                </span>
              </div>
              <div className="label-xs" style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--bg-2)', lineHeight: 1.5 }}>
                • สถานะปัจจุบัน: บัญชีที่ใช้งาน {summaryPayload.walletsCount} บัญชี · รายการธุรกรรม {summaryPayload.transactionsCount} รายการ · งบประมาณ {summaryPayload.budgetsCount} หมวด
                <br />• ผู้ช่วย AI แยกโปรเจกต์: https://ce-cfo-agent.vercel.app (Gemini 4 Hydrogen)
              </div>
              <button
                id="btn-capture-daily-snapshot"
                type="button"
                className="btn-gold"
                disabled={snapBusy}
                onClick={handleCaptureDailySnapshot}
              >
                {snapBusy ? 'กำลังบันทึก Snapshot...' : 'บันทึก Daily Snapshot วันนี้ทันที'}
              </button>
            </div>

            <div className="card stack" style={{ gap: 8, padding: 14 }}>
              <div className="between">
                <span style={{ fontWeight: 700, fontSize: 13.5 }}>ประวัติ Daily Financial Snapshot ล่าสุด</span>
                <span className="menu-hint-pill">{dailySnaps.length} วัน</span>
              </div>
              {dailySnaps.length === 0 ? (
                <div className="label-xs" style={{ padding: '8px 2px' }}>
                  ยังไม่มีประวัติรายวัน — กดปุ่มด้านบนเพื่อบันทึก Snapshot วันแรก หรือรอระบบ Vercel Cron เวลา 20:00 น.
                </div>
              ) : (
                <div id="daily-snapshots-list" className="list">
                  {dailySnaps.map((s) => (
                    <div key={s.snapDate} className="item" style={{ minHeight: 50, padding: '7px 2px', cursor: 'default' }}>
                      <div className="col grow" style={{ gap: 1 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
                            {s.snapDate}
                          </span>
                          <span className="menu-hint-pill" style={{ fontSize: 10.5, padding: '1px 7px' }}>
                            {s.source === 'cron' ? 'CRON 20:00' : 'MANUAL'}
                          </span>
                          {s.base44Synced && (
                            <span className="menu-hint-pill" style={{ fontSize: 10.5, padding: '1px 7px', color: '#10B981' }}>
                              BASE44 ✓
                            </span>
                          )}
                        </div>
                        <span className="label-xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          รับ +{fmtTHB(s.monthIncomeTHB)} · จ่าย -{fmtTHB(s.monthExpenseTHB)} · {s.walletsCount} บัญชี
                        </span>
                      </div>
                      <span className="num-md" style={{ fontWeight: 700 }}>
                        {fmtTHB(s.totalNetWorthTHB)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="card stack" id="cloud-deploy-remix-hub" style={{ gap: 10, padding: 14 }}>
          <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>One-Click Deploy · Vercel &amp; Base44</div>
              <div className="label-xs">
                โคลนหรือ Remix แอปตัวหลักขึ้น Vercel ในคลิกเดียว เปิดเว็บบน Base44 Hosting หรือคุยกับ CFO Agent
              </div>
            </div>
            <span className="menu-hint-pill" style={{ color: '#10b981', borderColor: 'rgba(16,185,129,0.35)' }}>
              UNIFIED v35
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <a
              id="link-deploy-vercel-clone"
              href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcallmeboss721-ops%2Fce-money-tracker-pro-v22&env=SESSION_SECRET,AUTH_SECRET,GEMINI_API_KEY,BASE44_APP_ID,BASE44_USER_TOKEN&project-name=ce-money-tracker-pro-remix&repository-name=ce-money-tracker-pro-remix"
              target="_blank"
              rel="noreferrer"
              className="btn-gold"
              style={{ textDecoration: 'none', minHeight: 40, fontSize: 12.5, padding: '0 10px', textAlign: 'center' }}
            >
              ▲ Deploy / Remix
            </a>
            <a
              id="link-open-base44-site"
              href="https://ce-money-tracker-pro-4ea46406.base44.app"
              target="_blank"
              rel="noreferrer"
              className="btn-ghost"
              style={{ textDecoration: 'none', minHeight: 40, fontSize: 12.5, padding: '0 10px', justifyContent: 'center' }}
            >
              🌐 เว็บ Base44 Live
            </a>
            <a
              id="link-open-base44-builder"
              href="https://app.base44.com/apps/6b1e45c28522029e4ea46406"
              target="_blank"
              rel="noreferrer"
              className="btn-ghost"
              style={{ textDecoration: 'none', minHeight: 38, fontSize: 12, padding: '0 10px', justifyContent: 'center' }}
            >
              🧬 Base44 Entities
            </a>
            <a
              id="link-open-cfo-agent"
              href="https://ce-cfo-agent.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="btn-ghost"
              style={{ textDecoration: 'none', minHeight: 38, fontSize: 12, padding: '0 10px', justifyContent: 'center' }}
            >
              🤖 CFO Agent AI
            </a>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
