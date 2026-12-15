import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { findProvider } from '../lib/logos';
import { sfx } from '../lib/soundFx';
import {
  setupNewVault,
  unlockExistingVault,
  encryptVaultPayload,
  decryptVaultPayload,
  reencryptVaultBox,
  parseSeedWords,
} from '../lib/vaultCrypto';
import { Sheet, WalletLogo, Menu26Icon, PngIcon, SpaceDiorama, Steps, useUi } from './ui';
import { ProviderPicker } from './pickers';

export const VAULT_KINDS = [
  {
    id: 'seed',
    label: 'Seed Phrase',
    shortLabel: '12 / 24 คำกู้กระเป๋า',
    badgeClass: 'k-seed',
    icon: 'coins',
    defaultProvider: 'PHANTOM',
  },
  {
    id: 'project',
    label: 'โปรเจกต์สำคัญ',
    shortLabel: 'เว็บ · เซิร์ฟเวอร์ · API Key',
    badgeClass: 'k-project',
    icon: 'briefcase',
    defaultProvider: '',
  },
  {
    id: 'credential',
    label: 'รหัสผ่าน & 2FA',
    shortLabel: 'PIN · รหัสกู้คืนสำรอง',
    badgeClass: 'k-credential',
    icon: 'shield-check',
    defaultProvider: 'KBANK',
  },
  {
    id: 'note',
    label: 'ของสำคัญกันลืม',
    shortLabel: 'ที่เก็บเอกสาร · เลขสัญญา',
    badgeClass: 'k-note',
    icon: 'sticky-note',
    defaultProvider: '',
  },
];

const STATUS_META = {
  critical: { label: 'สำคัญสูงสุด', color: 'var(--expense)' },
  active: { label: 'ใช้งานอยู่', color: 'var(--income)' },
  standby: { label: 'เก็บสำรอง', color: 'var(--text-3)' },
};

/**
 * Prominent Entry Card for Overview.jsx so the user immediately sees where their Seed Phrases
 * and Important Projects are kept ("เห็นง่าย เข้าใจง่าย").
 */
export function VaultQuickBanner({ onOpen }) {
  const { settings } = useStore();
  const vb = settings?.vaultBox;
  const itemCount = Array.isArray(vb?.items) ? vb.items.length : 0;
  const seedCount = Array.isArray(vb?.items) ? vb.items.filter((i) => i.kind === 'seed').length : 0;
  const projCount = Array.isArray(vb?.items) ? vb.items.filter((i) => i.kind === 'project').length : 0;

  return (
    <button
      id="btn-open-vault"
      type="button"
      className="vault-entry-card"
      onClick={onOpen}
    >
      <SpaceDiorama name="space-vault-monolith" size={48} />
      <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
        <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text)' }}>
            ตู้เซฟลับ & โปรเจกต์สำคัญ
          </span>
          <span className="vault-status-pill unlocked" style={{ padding: '1px 7px', fontSize: 10.5 }}>
            AES-256
          </span>
        </div>
        <span className="label-xs truncate" style={{ fontSize: 12 }}>
          {itemCount > 0
            ? `เก็บไว้ ${itemCount} รายการ (${seedCount > 0 ? `Seed ${seedCount} · ` : ''}${projCount > 0 ? `โปรเจกต์ ${projCount} · ` : ''}รหัส & ของสำคัญกันลืม)`
            : 'เก็บ Seed Phrase 12/24 คำ · API Key โปรเจกต์ · รหัสสำคัญกันลืม'}
        </span>
      </div>
      <span className="menu-hint-pill" style={{ color: 'var(--accent)', fontWeight: 600 }}>
        {itemCount > 0 ? `${itemCount} รายการ` : 'เปิดตู้เซฟ'}
      </span>
    </button>
  );
}

export function VaultStudioSheet({ onClose }) {
  const { settings, updateSettings } = useStore();
  const { toast, confirm } = useUi();

  const vaultBox = settings?.vaultBox || null;
  const isConfigured = Boolean(vaultBox?.salt && vaultBox?.verifier);

  // Unlocked AES-256-GCM CryptoKey lives ONLY in memory & auto-locks after 5 minutes
  const [vaultKey, setVaultKey] = useState(null);
  const [decryptedMap, setDecryptedMap] = useState({});
  const [revealedIds, setRevealedIds] = useState(() => new Set());

  // Setup / Unlock form states
  const [passInput, setPassInput] = useState('');
  const [passConfirm, setPassConfirm] = useState('');
  const [hintInput, setHintInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showHintOnLock, setShowHintOnLock] = useState(false);
  const [busyAuth, setBusyAuth] = useState(false);

  // Filter / Search / Editor states
  const [kindFilter, setKindFilter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [editingItem, setEditingItem] = useState(null); // null | { ...itemOrNew }
  const [changePassOpen, setChangePassOpen] = useState(false);
  const importRef = useRef(null);

  const items = useMemo(() => vaultBox?.items || [], [vaultBox]);

  // Auto-lock after 5 minutes of inactivity
  useEffect(() => {
    if (!vaultKey) return undefined;
    const timer = setTimeout(() => {
      setVaultKey(null);
      setDecryptedMap({});
      setRevealedIds(new Set());
      toast('ล็อกตู้เซฟอัตโนมัติเพื่อความปลอดภัย');
    }, 5 * 60 * 1000);
    return () => clearTimeout(timer);
  }, [vaultKey, toast]);

  // Decrypt items into memory whenever unlocked or items update
  useEffect(() => {
    if (!vaultKey || !items.length) {
      setDecryptedMap({});
      return;
    }
    let cancelled = false;
    (async () => {
      const next = {};
      for (const it of items) {
        if (!it.cipher) continue;
        try {
          next[it.id] = await decryptVaultPayload(vaultKey, it.cipher);
        } catch {
          next[it.id] = { error: true };
        }
      }
      if (!cancelled) setDecryptedMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [vaultKey, items]);

  const lockNow = () => {
    sfx.tap();
    setVaultKey(null);
    setDecryptedMap({});
    setRevealedIds(new Set());
    setPassInput('');
    toast('ล็อกตู้เซฟเรียบร้อยแล้ว');
  };

  const handleFirstSetup = async (e) => {
    e?.preventDefault();
    if (busyAuth) return;
    if (passInput.length < 4) {
      toast('กรุณาตั้งรหัสตู้เซฟอย่างน้อย 4 ตัวอักษร');
      return;
    }
    if (passInput !== passConfirm) {
      toast('รหัสตู้เซฟทั้ง 2 ช่องไม่ตรงกัน');
      return;
    }
    setBusyAuth(true);
    try {
      const { key, vaultBox: nextBox } = await setupNewVault(passInput, hintInput);
      await updateSettings({ vaultBox: nextBox });
      setVaultKey(key);
      setPassInput('');
      setPassConfirm('');
      sfx.profileSave();
      toast('สร้างตู้เซฟเข้ารหัส AES-256 สำเร็จ!');
    } catch (err) {
      toast(err.message || 'ตั้งค่าตู้เซฟไม่สำเร็จ');
    } finally {
      setBusyAuth(false);
    }
  };

  const handleUnlock = async (e) => {
    e?.preventDefault();
    if (busyAuth || !passInput) return;
    setBusyAuth(true);
    try {
      const key = await unlockExistingVault(passInput, vaultBox);
      setVaultKey(key);
      setPassInput('');
      sfx.scanSuccess();
      toast('ปลดล็อกตู้เซฟสำเร็จ');
    } catch (err) {
      setShowHintOnLock(true);
      toast(err.message || 'รหัสตู้เซฟไม่ถูกต้อง');
    } finally {
      setBusyAuth(false);
    }
  };

  const toggleReveal = (id) => {
    sfx.tap();
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = async (txt, label = 'ข้อมูล') => {
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      sfx.tap();
      toast(`คัดลอก${label}แล้ว`);
    } catch {
      toast('ไม่สามารถคัดลอกอัตโนมัติได้');
    }
  };

  const togglePinItem = async (item) => {
    sfx.tap();
    const nextItems = items.map((x) => (x.id === item.id ? { ...x, pinned: !x.pinned } : x));
    await updateSettings({ vaultBox: { ...vaultBox, items: nextItems } });
  };

  const handleDeleteItem = async (item) => {
    const ok = await confirm({
      title: `ลบ "${item.title}" ออกจากตู้เซฟ?`,
      message: 'รายการลับนี้จะถูกลบออกจากตู้เซฟอย่างถาวร กรุณาตรวจสอบให้แน่ใจก่อนลบ',
      okText: 'ยืนยันการลบ',
      danger: true,
    });
    if (!ok) return;
    const nextItems = items.filter((x) => x.id !== item.id);
    await updateSettings({ vaultBox: { ...vaultBox, items: nextItems } });
    toast('ลบรายการออกจากตู้เซฟแล้ว');
  };

  const handleExportVault = () => {
    if (!vaultBox) return;
    const payload = {
      format: 'ce-encrypted-vault-v1',
      exportedAt: new Date().toISOString(),
      vaultBox,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ce-vault-encrypted-${new Date().toISOString().slice(0, 10)}.cevault.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('ดาวน์โหลดไฟล์สำรองตู้เซฟ (.cevault.json) แบบเข้ารหัสแล้ว');
  };

  const handleImportVault = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      const importedBox = parsed?.vaultBox || parsed;
      if (!importedBox?.salt || !importedBox?.verifier || !Array.isArray(importedBox?.items)) {
        throw new Error('ไฟล์สำรองตู้เซฟไม่ถูกต้อง');
      }
      const ok = await confirm({
        title: `นำเข้าไฟล์ตู้เซฟ (${importedBox.items.length} รายการ)?`,
        message: 'ระบบจะใช้ชุดตู้เซฟเข้ารหัสจากไฟล์นี้และล็อกเพื่อรอใส่รหัสผ่านของไฟล์นั้น',
        okText: 'นำเข้าตู้เซฟ',
      });
      if (!ok) return;
      await updateSettings({ vaultBox: importedBox });
      setVaultKey(null);
      setDecryptedMap({});
      setRevealedIds(new Set());
      toast(`นำเข้าตู้เซฟ ${importedBox.items.length} รายการสำเร็จ — กรุณาปลดล็อกด้วยรหัสของไฟล์นี้`);
    } catch (err) {
      toast(err.message || 'นำเข้าไฟล์ตู้เซฟไม่สำเร็จ');
    }
  };

  const counts = useMemo(() => {
    const c = { all: items.length, seed: 0, project: 0, credential: 0, note: 0 };
    for (const it of items) {
      if (c[it.kind] !== undefined) c[it.kind] += 1;
    }
    return c;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return [...items]
      .filter((it) => {
        if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
        if (q) {
          const prov = it.providerCode ? findProvider(it.providerCode) : null;
          const hit = [it.title, it.subtitle, it.locationHint, it.publicUrl, it.providerCode, prov?.th, prov?.en].some(
            (s) => s && String(s).toLowerCase().includes(q),
          );
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
  }, [items, kindFilter, searchQ]);

  const setupStep = !passInput ? 0 : !hintInput.trim() ? 1 : 2;

  return (
    <Sheet title="ตู้เซฟลับ & โปรเจกต์สำคัญ" onClose={onClose} full>
      <div className="stack" style={{ gap: 14 }}>
        <input ref={importRef} type="file" accept=".json,application/json" hidden onChange={handleImportVault} />

        {/* CASE 1: First-Time Guided Vault Setup */}
        {!isConfigured ? (
          <form onSubmit={handleFirstSetup} className="stack" style={{ gap: 14 }}>
            <Steps
              steps={['ตั้งรหัสตู้เซฟ', 'คำใบ้กันลืม', 'เริ่มเก็บข้อมูล']}
              activeStep={setupStep}
            />

            <section className="card hero-focal stack" style={{ gap: 12, padding: '18px' }}>
              <div className="row" style={{ gap: 12 }}>
                <Menu26Icon name="menu-vault" size={48} />
                <div className="col" style={{ gap: 2 }}>
                  <span style={{ fontWeight: 700, fontSize: 16 }}>สร้างตู้เซฟเข้ารหัสส่วนตัว (AES-256)</span>
                  <span className="label-xs" style={{ lineHeight: 1.45 }}>
                    เก็บ Seed Phrase 12/24 คำ, API Key โปรเจกต์สำคัญ, รหัสสำรอง และที่เก็บเอกสารสำคัญ ข้อมูลถูกเข้ารหัสในเครื่องก่อนบันทึก 100%
                  </span>
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="vault-setup-pass">1. ตั้งรหัสผ่านเปิดตู้เซฟ (อย่างน้อย 4 ตัวอักษร)</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="vault-setup-pass"
                    type={showPass ? 'text' : 'password'}
                    placeholder="ตั้งรหัสที่คุณจำง่ายแต่คนอื่นเดายาก"
                    value={passInput}
                    onChange={(e) => setPassInput(e.target.value)}
                    style={{ paddingRight: 44 }}
                  />
                  <button
                    type="button"
                    className="icon-btn plain"
                    style={{ position: 'absolute', right: 4, top: 4, width: 38, height: 38 }}
                    onClick={() => setShowPass((s) => !s)}
                    aria-label="แสดงหรือซ่อนรหัสผ่าน"
                  >
                    <PngIcon name={showPass ? 'eye-off' : 'eye'} size={18} />
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="vault-setup-confirm">ยืนยันรหัสผ่านตู้เซฟอีกครั้ง</label>
                <input
                  id="vault-setup-confirm"
                  type={showPass ? 'text' : 'password'}
                  placeholder="พิมพ์รหัสเดิมซ้ำอีกครั้ง"
                  value={passConfirm}
                  onChange={(e) => setPassConfirm(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="vault-setup-hint">2. คำใบ้ช่วยเตือนความจำกรณีลืมรหัส (แนะนำอย่างยิ่ง)</label>
                <input
                  id="vault-setup-hint"
                  placeholder="เช่น ชื่อแมวตัวแรก + เลขท้ายรถ (ห้ามเขียนรหัสตรงๆ)"
                  value={hintInput}
                  onChange={(e) => setHintInput(e.target.value)}
                />
                <span className="label-xs">คำใบ้นี้จะแสดงช่วยเตือนความจำให้คุณบนหน้าปลดล็อกกรณีคุณลืมรหัส</span>
              </div>

              <button
                id="btn-vault-create"
                type="submit"
                className="btn-gold"
                disabled={busyAuth || passInput.length < 4 || passInput !== passConfirm}
              >
                {busyAuth ? 'กำลังเข้ารหัส...' : 'เปิดใช้งานตู้เซฟส่วนตัว'}
              </button>

              <button
                type="button"
                className="btn-ghost"
                style={{ minHeight: 40, fontSize: 13 }}
                onClick={() => importRef.current?.click()}
              >
                <PngIcon name="download" size={15} /> นำเข้าไฟล์สำรองตู้เซฟเดิม (.cevault.json)
              </button>
            </section>
          </form>
        ) : !vaultKey ? (
          /* CASE 2: Configured & Currently Locked — Easy Unlock + Safe Visual Inventory Overview */
          <>
            <form onSubmit={handleUnlock} className="card hero-focal stack" style={{ gap: 12, padding: '18px' }}>
              <div className="between">
                <div className="row" style={{ gap: 11 }}>
                  <Menu26Icon name="menu-vault" size={44} />
                  <div className="col" style={{ gap: 1 }}>
                    <span style={{ fontWeight: 700, fontSize: 16 }}>ตู้เซฟล็อกอยู่ ({items.length} รายการสำคัญ)</span>
                    <span className="label-xs">กรอกรหัสตู้เซฟเพื่อเปิดดู Seed Phrase และความลับด้านใน</span>
                  </div>
                </div>
                <span className="vault-status-pill locked">ล็อกอยู่</span>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <div className="grow" style={{ position: 'relative' }}>
                  <input
                    id="vault-unlock-pass"
                    type={showPass ? 'text' : 'password'}
                    placeholder="กรอกรหัสผ่านตู้เซฟ..."
                    value={passInput}
                    onChange={(e) => setPassInput(e.target.value)}
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    className="icon-btn plain"
                    style={{ position: 'absolute', right: 3, top: 4, width: 36, height: 36 }}
                    onClick={() => setShowPass((s) => !s)}
                    aria-label="แสดงหรือซ่อนรหัส"
                  >
                    <PngIcon name={showPass ? 'eye-off' : 'eye'} size={17} />
                  </button>
                </div>
                <button
                  id="btn-vault-unlock"
                  type="submit"
                  className="btn-gold"
                  disabled={!passInput || busyAuth}
                  style={{ width: 'auto', padding: '0 18px', flexShrink: 0 }}
                >
                  {busyAuth ? '...' : 'ปลดล็อก'}
                </button>
              </div>

              <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
                {vaultBox?.passwordHint ? (
                  <button
                    type="button"
                    id="btn-vault-show-hint"
                    className="link"
                    style={{ fontSize: 12.5, minHeight: 26 }}
                    onClick={() => setShowHintOnLock((v) => !v)}
                  >
                    {showHintOnLock ? 'ซ่อนคำใบ้กันลืม' : 'ลืมรหัส? ดูคำใบ้ที่ตั้งไว้'}
                  </button>
                ) : (
                  <span className="label-xs">เข้ารหัส AES-256-GCM ในเบราว์เซอร์</span>
                )}
                <button
                  type="button"
                  className="link"
                  style={{ fontSize: 12.5, minHeight: 26 }}
                  onClick={() => importRef.current?.click()}
                >
                  นำเข้าไฟล์ .cevault.json
                </button>
              </div>

              {showHintOnLock && vaultBox?.passwordHint && (
                <div className="vault-hint-box">
                  <PngIcon name="sparkles" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <strong style={{ color: 'var(--text)' }}>คำใบ้ช่วยจำของคุณ:</strong> {vaultBox.passwordHint}
                  </div>
                </div>
              )}
            </form>

            {/* Safe Visual Inventory (Titles & Physical Location Hints visible at a glance, Secrets Encrypted!) */}
            {items.length > 0 && (
              <section className="stack" style={{ gap: 10 }}>
                <div className="between" style={{ padding: '0 4px' }}>
                  <span className="label" style={{ fontWeight: 600 }}>รายการที่เก็บไว้ในตู้เซฟ (ต้องปลดล็อกก่อนเปิดดูความลับ)</span>
                </div>
                {items.map((it) => {
                  const kMeta = VAULT_KINDS.find((k) => k.id === it.kind) || VAULT_KINDS[3];
                  return (
                    <div key={it.id} className={`vault-item-card ${it.pinned ? 'pinned' : ''}`}>
                      <div className="between">
                        <div className="row" style={{ gap: 10, minWidth: 0 }}>
                          {it.providerCode ? (
                            <WalletLogo code={it.providerCode} size={38} />
                          ) : (
                            <Menu26Icon name={it.kind === 'project' ? 'menu-brief' : 'menu-vault'} size={38} />
                          )}
                          <div className="col" style={{ gap: 2, minWidth: 0 }}>
                            <div className="row" style={{ gap: 6 }}>
                              <span className="truncate" style={{ fontWeight: 700, fontSize: 15 }}>{it.title}</span>
                            </div>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <span className={`vault-badge ${kMeta.badgeClass}`}>
                                {kMeta.label}
                                {it.kind === 'seed' && it.wordCount ? ` · ${it.wordCount} คำ` : ''}
                              </span>
                              {it.subtitle && <span className="label-xs truncate">{it.subtitle}</span>}
                            </div>
                          </div>
                        </div>
                        <span className="label-xs" style={{ flexShrink: 0 }}>🔒 เข้ารหัส</span>
                      </div>
                      {it.locationHint && (
                        <div className="vault-hint-box">
                          <PngIcon name="sticky-note" size={15} style={{ marginTop: 2, flexShrink: 0 }} />
                          <span><strong style={{ color: 'var(--text)' }}>ช่วยจำ / จุดเก็บสำรอง:</strong> {it.locationHint}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
          </>
        ) : (
          /* CASE 3: Unlocked Vault Dashboard — Easy, Color-Coded, Scannable */
          <>
            {/* Top Security Status + Primary Actions */}
            <section className="card stack" style={{ gap: 12, padding: '14px 16px' }}>
              <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row" style={{ gap: 8 }}>
                  <span className="vault-status-pill unlocked">ปลดล็อกแล้ว · AES-256</span>
                  <span className="label-xs">ล็อกอัตโนมัติใน 5 นาที</span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
                    onClick={handleExportVault}
                    title="ดาวน์โหลดไฟล์สำรองตู้เซฟแบบเข้ารหัส"
                  >
                    <PngIcon name="download" size={14} /> สำรองตู้เซฟ
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
                    onClick={() => setChangePassOpen((v) => !v)}
                  >
                    ตั้งรหัส/คำใบ้
                  </button>
                  <button
                    id="btn-vault-lock"
                    type="button"
                    className="btn-ghost"
                    style={{ minHeight: 34, padding: '0 11px', fontSize: 12, color: 'var(--expense)' }}
                    onClick={lockNow}
                  >
                    ล็อกทันที
                  </button>
                </div>
              </div>

              {changePassOpen && (
                <ChangePassPanel
                  vaultKey={vaultKey}
                  vaultBox={vaultBox}
                  onSaved={(newKey, newBox) => {
                    setVaultKey(newKey);
                    updateSettings({ vaultBox: newBox });
                    setChangePassOpen(false);
                    toast('อัปเดตรหัสตู้เซฟและคำใบ้ใหม่สำเร็จ');
                  }}
                  onCancel={() => setChangePassOpen(false)}
                />
              )}

              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  id="btn-vault-add-seed"
                  type="button"
                  className="btn-gold grow"
                  style={{ minHeight: 44, fontSize: 14 }}
                  onClick={() => setEditingItem({ kind: 'seed', wordCount: 12, providerCode: 'PHANTOM', status: 'critical', pinned: true })}
                >
                  <PngIcon name="plus" size={16} /> เพิ่ม Seed Phrase / ของสำคัญ
                </button>
                <button
                  id="btn-vault-add-project"
                  type="button"
                  className="btn-ghost"
                  style={{ minHeight: 44, padding: '0 14px', fontSize: 13.5 }}
                  onClick={() => setEditingItem({ kind: 'project', status: 'critical', pinned: true })}
                >
                  + โปรเจกต์สำคัญ
                </button>
              </div>
            </section>

            {/* 4-Category Visual Filter Grid (เข้าใจง่าย เห็นจำนวนทันที) */}
            <div className="vault-kind-grid" role="tablist" aria-label="หมวดหมู่ของสำคัญ">
              {VAULT_KINDS.map((k) => {
                const isOn = kindFilter === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    role="tab"
                    aria-selected={isOn}
                    className={`vault-kind-tile ${isOn ? 'on' : ''}`}
                    onClick={() => setKindFilter(isOn ? 'all' : k.id)}
                  >
                    <div className="between" style={{ width: '100%' }}>
                      <span className={`vault-badge ${k.badgeClass}`}>{k.label}</span>
                      <strong className="num" style={{ fontSize: 15 }}>{counts[k.id]}</strong>
                    </div>
                    <span className="label-xs truncate" style={{ fontSize: 11.5 }}>{k.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            {items.length > 0 && (
              <div className="row" style={{ gap: 8 }}>
                <div className="grow" style={{ position: 'relative' }}>
                  <PngIcon name="search" size={17} style={{ position: 'absolute', left: 13, top: 13, opacity: 0.7, pointerEvents: 'none' }} />
                  <input
                    id="vault-search"
                    placeholder="ค้นหาชื่อกระเป๋า โปรเจกต์ หรือคำช่วยจำ..."
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    style={{ minHeight: 42, paddingLeft: 38, fontSize: 14 }}
                  />
                </div>
                {kindFilter !== 'all' && (
                  <button type="button" className="btn-ghost" style={{ minHeight: 42, padding: '0 12px', fontSize: 12.5 }} onClick={() => setKindFilter('all')}>
                    ดูทั้งหมด ({counts.all})
                  </button>
                )}
              </div>
            )}

            {/* Vault Items List */}
            {filteredItems.length === 0 ? (
              <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 18px', gap: 10 }}>
                <Menu26Icon name="menu-security" size={52} />
                <div className="col" style={{ gap: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 16 }}>
                    {items.length === 0 ? 'เริ่มเก็บของสำคัญชิ้นแรกของคุณ' : 'ไม่พบรายการในหมวดที่เลือก'}
                  </span>
                  <span className="label-xs" style={{ maxWidth: 320 }}>
                    เก็บ Seed Phrase 12/24 คำของ Phantom / MetaMask / Bitget Wallet, รหัสโปรเจกต์สำคัญ หรือจุดเก็บเอกสารสำคัญกันลืมได้ทันที
                  </span>
                </div>
              </div>
            ) : (
              <div className="stack" style={{ gap: 12 }}>
                {filteredItems.map((it) => {
                  const kMeta = VAULT_KINDS.find((k) => k.id === it.kind) || VAULT_KINDS[3];
                  const stMeta = STATUS_META[it.status] || STATUS_META.active;
                  const dec = decryptedMap[it.id] || {};
                  const isRevealed = revealedIds.has(it.id);
                  const seedList = Array.isArray(dec.seedWords) ? dec.seedWords : [];

                  return (
                    <article key={it.id} className={`vault-item-card ${it.pinned ? 'pinned' : ''}`}>
                      {/* Card Header */}
                      <div className="between" style={{ alignItems: 'flex-start' }}>
                        <div className="row" style={{ gap: 10, minWidth: 0 }}>
                          {it.providerCode ? (
                            <WalletLogo code={it.providerCode} size={40} />
                          ) : (
                            <Menu26Icon name={it.kind === 'project' ? 'menu-brief' : 'menu-security'} size={40} />
                          )}
                          <div className="col" style={{ gap: 3, minWidth: 0 }}>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: 15.5 }}>{it.title}</span>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  color: stMeta.color,
                                  padding: '1px 7px',
                                  borderRadius: 99,
                                  background: 'var(--bg-2)',
                                }}
                              >
                                {stMeta.label}
                              </span>
                            </div>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <span className={`vault-badge ${kMeta.badgeClass}`}>
                                {kMeta.label}
                                {it.kind === 'seed' && (seedList.length || it.wordCount) ? ` · ${seedList.length || it.wordCount} คำ` : ''}
                              </span>
                              {it.subtitle && <span className="label-xs">{it.subtitle}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="icon-btn plain"
                            style={{ width: 32, height: 32, opacity: it.pinned ? 1 : 0.45 }}
                            onClick={() => togglePinItem(it)}
                            title={it.pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้บนสุด'}
                          >
                            <PngIcon name="sparkles" size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn plain"
                            style={{ width: 32, height: 32 }}
                            onClick={() => setEditingItem({ ...it, ...dec })}
                            title="แก้ไขรายการ"
                          >
                            <PngIcon name="pencil" size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn plain"
                            style={{ width: 32, height: 32 }}
                            onClick={() => handleDeleteItem(it)}
                            title="ลบรายการ"
                          >
                            <PngIcon name="trash" size={16} />
                          </button>
                        </div>
                      </div>

                      {/* Public Link (for Important Projects) */}
                      {it.publicUrl && (
                        <div className="between" style={{ padding: '7px 11px', borderRadius: 12, background: 'var(--bg-2)' }}>
                          <span className="label-xs truncate num" style={{ color: 'var(--accent)' }}>{it.publicUrl}</span>
                          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                            <button type="button" className="link" style={{ fontSize: 12, minHeight: 24 }} onClick={() => copyText(it.publicUrl, 'ลิงก์โปรเจกต์')}>
                              คัดลอก
                            </button>
                            {/^https?:\/\//i.test(it.publicUrl) && (
                              <a
                                href={it.publicUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="link"
                                style={{ fontSize: 12, minHeight: 24, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                              >
                                เปิดลิงก์ <PngIcon name="external-link" size={12} />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Memory / Physical Storage Location Hint */}
                      {it.locationHint && (
                        <div className="vault-hint-box">
                          <PngIcon name="sticky-note" size={15} style={{ marginTop: 2, flexShrink: 0 }} />
                          <span>
                            <strong style={{ color: 'var(--text)' }}>ช่วยจำ / ที่เก็บสำรอง:</strong> {it.locationHint}
                          </span>
                        </div>
                      )}

                      {/* Secret Reveal Shield vs Clear Visual Display */}
                      {!isRevealed ? (
                        <button
                          type="button"
                          className="vault-shield-btn reveal-secret-btn"
                          onClick={() => toggleReveal(it.id)}
                        >
                          <PngIcon name="eye" size={16} />
                          <span>
                            {it.kind === 'seed'
                              ? `แตะเพื่อเปิดดู Seed Phrase ทั้ง ${seedList.length || it.wordCount || 12} คำ`
                              : 'แตะเพื่อแสดงรหัสลับ / API Key ที่ซ่อนอยู่'}
                          </span>
                        </button>
                      ) : (
                        <div className="stack" style={{ gap: 8 }}>
                          {/* Numbered 3-Column Seed Phrase Grid */}
                          {it.kind === 'seed' && seedList.length > 0 && (
                            <div className="stack" style={{ gap: 8 }}>
                              <div className="seed-grid" aria-label="ตารางคำกู้คืนกระเป๋าเรียงตามลำดับ">
                                {seedList.map((w, idx) => (
                                  <div key={idx} className="seed-slot">
                                    <span className="seed-num">#{String(idx + 1).padStart(2, '0')}</span>
                                    <span className="seed-word">{w}</span>
                                  </div>
                                ))}
                              </div>
                              {dec.secretValue && (
                                <div className="vault-secret-box">
                                  <span className="label-xs" style={{ display: 'block', marginBottom: 2 }}>Passphrase / Private Key เพิ่มเติม:</span>
                                  {dec.secretValue}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Secret Value / API Key / Password for non-seed items */}
                          {it.kind !== 'seed' && dec.username && (
                            <div className="between vault-secret-box">
                              <span><span className="label-xs">ชื่อผู้ใช้ / ID: </span>{dec.username}</span>
                              <button type="button" className="link" style={{ fontSize: 12, minHeight: 24 }} onClick={() => copyText(dec.username, 'ชื่อผู้ใช้')}>
                                คัดลอก
                              </button>
                            </div>
                          )}

                          {it.kind !== 'seed' && dec.secretValue && (
                            <div className="stack" style={{ gap: 4 }}>
                              <span className="label-xs">รหัสลับ / API Key / ข้อมูลสำคัญ:</span>
                              <div className="vault-secret-box">{dec.secretValue}</div>
                            </div>
                          )}

                          {dec.privateNote && (
                            <div className="stack" style={{ gap: 4 }}>
                              <span className="label-xs">บันทึกลับเพิ่มเติม:</span>
                              <div className="vault-secret-box" style={{ fontFamily: 'var(--f-th)', fontWeight: 400 }}>{dec.privateNote}</div>
                            </div>
                          )}

                          <div className="between" style={{ paddingTop: 2 }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }}
                              onClick={() => toggleReveal(it.id)}
                            >
                              <PngIcon name="eye-off" size={14} /> ซ่อนข้อมูลลับ
                            </button>
                            <button
                              type="button"
                              className="btn-gold"
                              style={{ width: 'auto', minHeight: 34, padding: '0 14px', fontSize: 12.5 }}
                              onClick={() =>
                                copyText(
                                  it.kind === 'seed' && seedList.length > 0
                                    ? seedList.join(' ')
                                    : dec.secretValue || dec.privateNote || '',
                                  it.kind === 'seed' ? ' Seed Phrase ทั้งชุด' : 'ข้อมูลลับ',
                                )
                              }
                            >
                              <PngIcon name="copy" size={14} />{' '}
                              {it.kind === 'seed' ? 'คัดลอกทั้งชุด' : 'คัดลอกรหัสลับ'}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {editingItem && vaultKey && (
        <VaultItemEditorSheet
          initial={editingItem}
          vaultKey={vaultKey}
          onClose={() => setEditingItem(null)}
          onSaved={async (savedEntry) => {
            const exists = items.some((x) => x.id === savedEntry.id);
            const nextItems = exists
              ? items.map((x) => (x.id === savedEntry.id ? savedEntry : x))
              : [savedEntry, ...items];
            await updateSettings({ vaultBox: { ...vaultBox, items: nextItems } });
            setEditingItem(null);
            sfx.profileSave();
            toast(exists ? 'บันทึกการแก้ไขในตู้เซฟแล้ว' : 'เข้ารหัสและเก็บเข้าตู้เซฟเรียบร้อย!');
          }}
        />
      )}
    </Sheet>
  );
}

function ChangePassPanel({ vaultKey, vaultBox, onSaved, onCancel }) {
  const { toast } = useUi();
  const [newPass, setNewPass] = useState('');
  const [newHint, setNewHint] = useState(vaultBox?.passwordHint || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { key, vaultBox: nextBox } = await reencryptVaultBox(vaultKey, vaultBox, newPass, newHint);
      onSaved(key, nextBox);
    } catch (err) {
      toast(err.message || 'เปลี่ยนรหัสไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card stack" style={{ gap: 10, padding: '12px 14px', background: 'var(--bg-2)' }}>
      <span style={{ fontWeight: 700, fontSize: 13.5 }}>เปลี่ยนรหัสผ่านตู้เซฟ & คำใบ้ช่วยจำ</span>
      <input
        type="password"
        placeholder="รหัสผ่านตู้เซฟใหม่ (อย่างน้อย 4 ตัวอักษร)"
        value={newPass}
        onChange={(e) => setNewPass(e.target.value)}
      />
      <input
        placeholder="คำใบ้ช่วยจำรหัสใหม่ (กรณีลืม)"
        value={newHint}
        onChange={(e) => setNewHint(e.target.value)}
      />
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn-ghost" style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }} onClick={onCancel}>
          ยกเลิก
        </button>
        <button
          type="button"
          className="btn-gold"
          disabled={newPass.length < 4 || saving}
          style={{ width: 'auto', minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
          onClick={save}
        >
          {saving ? 'กำลังเข้ารหัสใหม่...' : 'บันทึกรหัสใหม่'}
        </button>
      </div>
    </div>
  );
}

function VaultItemEditorSheet({ initial, vaultKey, onClose, onSaved }) {
  const { toast } = useUi();
  const isEdit = Boolean(initial?.id);

  const [kind, setKind] = useState(initial?.kind || 'seed');
  const [title, setTitle] = useState(initial?.title || '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle || '');
  const [providerCode, setProviderCode] = useState(initial?.providerCode ?? (initial?.kind === 'seed' ? 'PHANTOM' : ''));
  const [status, setStatus] = useState(initial?.status || 'critical');
  const [publicUrl, setPublicUrl] = useState(initial?.publicUrl || '');
  const [locationHint, setLocationHint] = useState(initial?.locationHint || '');
  const [pinned, setPinned] = useState(initial?.pinned ?? true);

  // Encrypted fields
  const initCount = [12, 24].includes(initial?.wordCount) ? initial.wordCount : initial?.seedWords?.length === 24 ? 24 : 12;
  const [wordCount, setWordCount] = useState(initCount);
  const [seedWords, setSeedWords] = useState(() => {
    const base = Array.from({ length: 24 }, (_, i) => initial?.seedWords?.[i] || '');
    return base;
  });
  const [pasteRaw, setPasteRaw] = useState('');
  const [username, setUsername] = useState(initial?.username || '');
  const [secretValue, setSecretValue] = useState(initial?.secretValue || '');
  const [privateNote, setPrivateNote] = useState(initial?.privateNote || '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const prov = providerCode ? findProvider(providerCode) : null;

  const handleSmartPaste = (raw) => {
    setPasteRaw(raw);
    const parsed = parseSeedWords(raw);
    if (!parsed.length) return;
    const targetLen = parsed.length > 12 ? 24 : wordCount;
    if (targetLen !== wordCount) setWordCount(targetLen);
    setSeedWords((prev) => {
      const next = [...prev];
      for (let i = 0; i < 24; i++) {
        next[i] = parsed[i] || (i < parsed.length ? '' : prev[i] && parsed.length === 1 ? prev[i] : '');
      }
      return next;
    });
  };

  const activeWords = seedWords.slice(0, wordCount).map((w) => w.trim().toLowerCase());
  const filledSeedCount = activeWords.filter(Boolean).length;

  const save = async () => {
    const finalTitle = title.trim() || (prov ? `${prov.th}` : '');
    if (!finalTitle) {
      toast('กรุณาตั้งชื่อรายการให้จำง่าย เช่น Phantom พอร์ตหลัก หรือ โปรเจกต์หลัก');
      return;
    }
    if (kind === 'seed' && filledSeedCount === 0 && !secretValue.trim()) {
      toast('กรุณาวางหรือพิมพ์คำ Seed Phrase อย่างน้อย 1 ชุด');
      return;
    }
    setSaving(true);
    try {
      const cipher = await encryptVaultPayload(vaultKey, {
        seedWords: kind === 'seed' ? activeWords.filter(Boolean) : [],
        username: username.trim(),
        secretValue: secretValue.trim(),
        privateNote: privateNote.trim(),
      });
      const entry = {
        id: initial?.id || `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        title: finalTitle.slice(0, 100),
        subtitle: subtitle.trim().slice(0, 140),
        providerCode: providerCode || '',
        status,
        publicUrl: publicUrl.trim().slice(0, 240),
        locationHint: locationHint.trim().slice(0, 180),
        wordCount: kind === 'seed' ? wordCount : 0,
        pinned,
        cipher,
        updatedAt: new Date().toISOString(),
      };
      await onSaved(entry);
    } catch (err) {
      toast(err.message || 'เข้ารหัสไม่สำเร็จ');
      setSaving(false);
    }
  };

  return (
    <Sheet title={isEdit ? 'แก้ไขข้อมูลสำคัญ' : 'เก็บของสำคัญเข้าตู้เซฟ'} onClose={onClose}>
      <div className="stack" style={{ gap: 13 }}>
        {/* 1. Clear Type Selector */}
        <div className="field">
          <span className="label">เลือกประเภทของสำคัญ</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
            {VAULT_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                className={`vault-kind-tile ${kind === k.id ? 'on' : ''}`}
                style={{ padding: '9px 11px' }}
                onClick={() => {
                  sfx.tap();
                  setKind(k.id);
                  if (k.id === 'seed' && !providerCode) setProviderCode('PHANTOM');
                }}
              >
                <span className={`vault-badge ${k.badgeClass}`}>{k.label}</span>
                <span className="label-xs truncate" style={{ fontSize: 11 }}>{k.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Optional Wallet / Bank / App Logo */}
        <div className="field">
          <span className="label">โลโก้กระเป๋า / แอปที่เกี่ยวข้อง (ช่วยให้เห็นปุ๊บจำได้ปั๊บ)</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="pick-btn grow" onClick={() => setPickerOpen(true)}>
              {prov ? <WalletLogo code={prov.code} size={36} /> : <Menu26Icon name={kind === 'project' ? 'menu-brief' : 'menu-security'} size={36} />}
              <span className="col grow">
                <span className="truncate">{prov ? prov.th : 'เลือกโลโก้กระเป๋า / ธนาคาร (ไม่บังคับ)'}</span>
                <span className="label-xs">{prov ? prov.code : 'เช่น Phantom, MetaMask, Bitget Wallet, KKP'}</span>
              </span>
              <PngIcon name="chevron-right" size={17} />
            </button>
            {providerCode && (
              <button type="button" className="btn-ghost" style={{ minHeight: 46, padding: '0 10px' }} onClick={() => setProviderCode('')}>
                ล้าง
              </button>
            )}
          </div>
        </div>

        {/* 3. Title & Importance Status */}
        <div className="field">
          <label className="label" htmlFor="v-title">ชื่อเรียกที่เข้าใจง่าย</label>
          <input
            id="v-title"
            placeholder={
              kind === 'seed'
                ? 'เช่น Phantom พอร์ตหลักเก็บ SOL / Ledger เย็น'
                : kind === 'project'
                  ? 'เช่น CE Money Tracker Pro (Vercel + Bot)'
                  : 'เช่น รหัสหลัก Google / ที่เก็บสมุดบัญชีและโฉนด'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 6 }}>
            {Object.entries(STATUS_META).map(([k, m]) => (
              <button
                key={k}
                type="button"
                className={`chip ${status === k ? 'on' : ''}`}
                onClick={() => setStatus(k)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`chip ${pinned ? 'on' : ''}`}
            onClick={() => setPinned((p) => !p)}
          >
            {pinned ? '★ ปักหมุดบนสุด' : '☆ ปักหมุด'}
          </button>
        </div>

        {/* 4. Type-Specific Clear Secret Inputs */}
        {kind === 'seed' ? (
          <div className="card stack" style={{ gap: 10, padding: '14px', background: 'var(--bg-2)' }}>
            <div className="between">
              <span style={{ fontWeight: 700, fontSize: 13.5 }}>ตารางคำกู้กระเป๋า (Seed Phrase)</span>
              <div className="seg" style={{ width: 136, minHeight: 30 }}>
                <button
                  type="button"
                  className={wordCount === 12 ? 'on' : ''}
                  style={{ minHeight: 26, fontSize: 12 }}
                  onClick={() => setWordCount(12)}
                >
                  12 คำ
                </button>
                <button
                  type="button"
                  className={wordCount === 24 ? 'on' : ''}
                  style={{ minHeight: 26, fontSize: 12 }}
                  onClick={() => setWordCount(24)}
                >
                  24 คำ
                </button>
              </div>
            </div>

            <textarea
              id="v-seed-paste"
              rows={2}
              placeholder="วางทั้งชุด 12 หรือ 24 คำในช่องเดียวได้เลย (ระบบตัดตัวเลขและแยกช่อง #01–#12 ให้อัตโนมัติ)"
              value={pasteRaw}
              onChange={(e) => handleSmartPaste(e.target.value)}
              style={{ fontSize: 13 }}
            />

            <div className="between">
              <span className="label-xs">หรือพิมพ์/แก้ไขทีละช่องตามลำดับ:</span>
              <span
                className="label-xs num"
                style={{
                  fontWeight: 700,
                  color: filledSeedCount === wordCount ? 'var(--income)' : 'var(--accent)',
                }}
              >
                กรอกแล้ว {filledSeedCount}/{wordCount} คำ {filledSeedCount === wordCount ? '✓' : ''}
              </span>
            </div>

            <div className="seed-grid">
              {Array.from({ length: wordCount }).map((_, idx) => (
                <div key={idx} className="seed-slot">
                  <span className="seed-num">#{String(idx + 1).padStart(2, '0')}</span>
                  <input
                    aria-label={`คำที่ ${idx + 1}`}
                    placeholder={`คำที่ ${idx + 1}`}
                    value={seedWords[idx] || ''}
                    onChange={(e) => {
                      const val = e.target.value.trim().toLowerCase();
                      setSeedWords((prev) => {
                        const next = [...prev];
                        next[idx] = val;
                        return next;
                      });
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="field">
              <label className="label-xs" htmlFor="v-seed-extra">Private Key / Passphrase คำที่ 25 (ถ้ามี — เข้ารหัสลับ)</label>
              <input
                id="v-seed-extra"
                placeholder="ไม่บังคับ"
                value={secretValue}
                onChange={(e) => setSecretValue(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {kind === 'project' && (
              <div className="field">
                <label className="label" htmlFor="v-url">ลิงก์โปรเจกต์ / เว็บไซต์ / เซิร์ฟเวอร์ (ไม่บังคับ)</label>
                <input
                  id="v-url"
                  placeholder="เช่น https://ce-money-tracker-pro.vercel.app"
                  value={publicUrl}
                  onChange={(e) => setPublicUrl(e.target.value)}
                />
              </div>
            )}

            {kind === 'credential' && (
              <div className="field">
                <label className="label" htmlFor="v-user">ชื่อผู้ใช้ / อีเมล / เลขบัญชี</label>
                <input
                  id="v-user"
                  placeholder="เช่น email@domain.com หรือเบอร์ที่ผูกไว้"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label className="label" htmlFor="v-secret">
                {kind === 'project'
                  ? 'API Key / Token / รหัสเซิร์ฟเวอร์ / Env ลับ (เข้ารหัส AES-256)'
                  : kind === 'credential'
                    ? 'รหัสผ่าน / PIN / รหัสกู้คืน 2FA สำรอง (เข้ารหัส AES-256)'
                    : 'รายละเอียดความลับ / เลขสำคัญ (เข้ารหัส AES-256)'}
              </label>
              <textarea
                id="v-secret"
                rows={3}
                placeholder="ข้อมูลในช่องนี้จะถูกเข้ารหัสลับทันทีและซ่อนไว้จนกว่าคุณจะกดเปิดดู"
                value={secretValue}
                onChange={(e) => setSecretValue(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* 5. Anti-Forgetfulness Location / Reminder Box */}
        <div className="field">
          <label className="label" htmlFor="v-hint">โน้ตช่วยจำ / จุดเก็บเอกสารตัวจริง (แสดงเตือนความจำให้เห็นง่าย)</label>
          <input
            id="v-hint"
            placeholder="เช่น กระดาษสำรองอยู่ในซองสีดำลิ้นชักโต๊ะทำงาน / ต่อโดเมนทุกเดือน ธ.ค."
            value={locationHint}
            onChange={(e) => setLocationHint(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="label" htmlFor="v-priv-note">บันทึกลับเพิ่มเติม (เข้ารหัส AES-256 — ไม่บังคับ)</label>
          <textarea
            id="v-priv-note"
            rows={2}
            placeholder="รายละเอียดเพิ่มเติมสำหรับตัวคุณเองคนเดียว..."
            value={privateNote}
            onChange={(e) => setPrivateNote(e.target.value)}
          />
        </div>

        <button id="btn-vault-save-item" type="button" className="btn-gold" disabled={saving} onClick={save}>
          {saving ? 'กำลังเข้ารหัส AES-256...' : 'เข้ารหัสและบันทึกเข้าตู้เซฟ'}
        </button>
      </div>

      {pickerOpen && (
        <ProviderPicker
          value={providerCode}
          onClose={() => setPickerOpen(false)}
          onPick={(p) => {
            setProviderCode(p.code);
            if (!title.trim()) setTitle(p.th);
            setPickerOpen(false);
          }}
        />
      )}
    </Sheet>
  );
}
