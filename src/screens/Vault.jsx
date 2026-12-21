import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { PngIcon, Sheet, useUi } from '../components/ui';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  setupNewVault,
  unlockExistingVault,
} from '../lib/vaultCrypto';

const KINDS = [
  { id: 'credential', label: 'รหัสผ่าน', icon: 'lock' },
  { id: 'note', label: 'ข้อมูลสำคัญ', icon: 'sticky-note' },
  { id: 'project', label: 'โปรเจกต์', icon: 'code' },
  { id: 'seed', label: 'Seed phrase', icon: 'shield-gold' },
];
const LOCK_MS = 5 * 60 * 1000;

const kindMeta = (id) => KINDS.find((k) => k.id === id) || KINDS[0];

function secretOf(payload) {
  if (!payload) return '';
  if (payload.secretValue) return payload.secretValue;
  if (Array.isArray(payload.seedWords) && payload.seedWords.length > 0) return payload.seedWords.join(' ');
  return '';
}

export default function Vault() {
  const { settings, updateSettings } = useStore();
  const { toast } = useUi();
  const vaultBox = settings?.vaultBox;
  const configured = Boolean(vaultBox?.salt && vaultBox?.verifier);
  const items = useMemo(() => (Array.isArray(vaultBox?.items) ? vaultBox.items : []), [vaultBox]);

  const [key, setKey] = useState(null);
  const [payloads, setPayloads] = useState({});
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [detail, setDetail] = useState(null);
  const [editor, setEditor] = useState(null);
  const [pass, setPass] = useState('');
  const [hintText, setHintText] = useState('');
  const [busy, setBusy] = useState(false);

  // Decrypt every item once the vault is unlocked.
  useEffect(() => {
    let alive = true;
    if (!key || items.length === 0) {
      setPayloads({});
      return undefined;
    }
    (async () => {
      const map = {};
      for (const it of items) {
        try {
          map[it.id] = await decryptVaultPayload(key, it.cipher);
        } catch {
          map[it.id] = {};
        }
      }
      if (alive) setPayloads(map);
    })();
    return () => {
      alive = false;
    };
  }, [key, items]);

  // Auto-lock after a few idle minutes.
  useEffect(() => {
    if (!key) return undefined;
    const t = setTimeout(() => {
      setKey(null);
      setDetail(null);
      setEditor(null);
      toast('ล็อกตู้เซฟอัตโนมัติ');
    }, LOCK_MS);
    return () => clearTimeout(t);
  }, [key, toast]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items
      .filter((it) => kind === 'all' || it.kind === kind)
      .filter((it) => {
        if (!s) return true;
        const p = payloads[it.id] || {};
        return [it.title, it.subtitle, p.username, p.privateNote, secretOf(p)]
          .some((v) => String(v || '').toLowerCase().includes(s));
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }, [items, kind, q, payloads]);

  const copy = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(`คัดลอก${label}แล้ว`);
    } catch {
      toast('คัดลอกไม่สำเร็จ');
    }
  };

  const handleSetup = async () => {
    if (pass.trim().length < 4) {
      toast('รหัสอย่างน้อย 4 ตัวอักษร');
      return;
    }
    setBusy(true);
    try {
      const { key: newKey, vaultBox: box } = await setupNewVault(pass.trim(), hintText.trim());
      await updateSettings({ vaultBox: box });
      setKey(newKey);
      setPass('');
      setHintText('');
      toast('สร้างตู้เซฟแล้ว');
    } catch (err) {
      toast(err?.message || 'สร้างตู้เซฟไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    if (!pass) {
      toast('ใส่รหัสก่อน');
      return;
    }
    setBusy(true);
    try {
      const unlocked = await unlockExistingVault(pass, vaultBox);
      setKey(unlocked);
      setPass('');
    } catch (err) {
      toast(err?.message || 'รหัสไม่ถูกต้อง');
    } finally {
      setBusy(false);
    }
  };

  const saveItem = async (draft) => {
    if (!key) return;
    const seedWords = draft.kind === 'seed' ? String(draft.secret || '').split(/\s+/).filter(Boolean) : [];
    const cipher = await encryptVaultPayload(key, {
      username: draft.username || '',
      secretValue: draft.secret || '',
      privateNote: draft.note || '',
      seedWords,
    });
    const nextItem = {
      id: draft.id || `v_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      kind: draft.kind,
      title: String(draft.title || '').slice(0, 100),
      subtitle: String(draft.subtitle || '').slice(0, 140),
      providerCode: '',
      status: 'active',
      publicUrl: '',
      locationHint: '',
      wordCount: seedWords.length,
      pinned: Boolean(draft.pinned),
      cipher,
      updatedAt: new Date().toISOString(),
    };
    const nextItems = draft.id ? items.map((it) => (it.id === draft.id ? nextItem : it)) : [nextItem, ...items];
    await updateSettings({ vaultBox: { ...vaultBox, items: nextItems } });
    setEditor(null);
    setDetail(null);
    toast('บันทึกแล้ว');
  };

  const removeItem = async (id) => {
    await updateSettings({ vaultBox: { ...vaultBox, items: items.filter((it) => it.id !== id) } });
    setDetail(null);
    toast('ลบแล้ว');
  };

  // ---------- not created yet ----------
  if (!configured) {
    return (
      <main className="c-screen">
        <header className="c-top">
          <h1 className="c-title">ตู้เซฟ</h1>
        </header>
        <div className="c-card stack" style={{ gap: 14 }}>
          <PngIcon name="shield-gold" size={34} />
          <div className="col" style={{ gap: 4 }}>
            <span className="c-row-title">ตั้งรหัสตู้เซฟ</span>
            <span className="c-sub">ข้อมูลถูกเข้ารหัสในเครื่องด้วย AES-256</span>
          </div>
          <input
            className="c-input"
            type="password"
            placeholder="รหัสอย่างน้อย 4 ตัว"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            aria-label="รหัสตู้เซฟ"
          />
          <input
            className="c-input"
            placeholder="คำใบ้ (ไม่บังคับ)"
            value={hintText}
            onChange={(e) => setHintText(e.target.value)}
            aria-label="คำใบ้"
          />
          <button type="button" className="c-btn c-btn-primary" onClick={handleSetup} disabled={busy}>
            {busy ? 'กำลังสร้าง…' : 'สร้างตู้เซฟ'}
          </button>
        </div>
      </main>
    );
  }

  // ---------- locked ----------
  if (!key) {
    return (
      <main className="c-screen">
        <header className="c-top">
          <h1 className="c-title">ตู้เซฟ</h1>
        </header>
        <div className="c-card stack" style={{ gap: 14 }}>
          <PngIcon name="lock" size={30} />
          <div className="col" style={{ gap: 4 }}>
            <span className="c-row-title">ล็อกอยู่</span>
            <span className="c-sub">{items.length} รายการที่เก็บไว้</span>
          </div>
          <input
            className="c-input"
            type="password"
            placeholder="รหัสตู้เซฟ"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleUnlock();
            }}
            aria-label="รหัสตู้เซฟ"
          />
          {vaultBox?.passwordHint && <span className="c-sub">ใบ้: {vaultBox.passwordHint}</span>}
          <button type="button" className="c-btn c-btn-primary" onClick={handleUnlock} disabled={busy}>
            {busy ? 'กำลังปลดล็อก…' : 'ปลดล็อก'}
          </button>
        </div>
      </main>
    );
  }

  // ---------- unlocked ----------
  return (
    <main className="c-screen">
      <header className="c-top">
        <div className="col" style={{ gap: 2 }}>
          <h1 className="c-title">ตู้เซฟ</h1>
          <p className="c-sub">{items.length} รายการ</p>
        </div>
        <div className="c-top-actions">
          <button type="button" className="c-icon-btn" onClick={() => setEditor({ kind: 'credential' })} aria-label="เพิ่มรายการ">
            <PngIcon name="plus" size={18} />
          </button>
          <button
            type="button"
            className="c-icon-btn"
            onClick={() => {
              setKey(null);
              setDetail(null);
              toast('ล็อกตู้เซฟแล้ว');
            }}
            aria-label="ล็อกตู้เซฟ"
          >
            <PngIcon name="lock" size={18} />
          </button>
        </div>
      </header>

      <div style={{ position: 'relative' }}>
        <PngIcon name="search" size={17} style={{ position: 'absolute', left: 15, top: 17, opacity: 0.6 }} />
        <input
          id="vault-search"
          className="c-input"
          style={{ paddingLeft: 42 }}
          placeholder="ค้นหา"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="ค้นหาในตู้เซฟ"
        />
      </div>

      <div className="c-chips">
        <button type="button" className={`c-chip ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>
          ทั้งหมด
        </button>
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={`c-chip ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="c-soft c-empty ce-empty-home">
          {items.length === 0 ? (
            <>
              <p className="ce-empty-title">ตู้เซฟยังว่าง</p>
              <p className="c-sub">เก็บรหัสหรือโน้ตที่ไม่อยากให้ปนกับรายการเงิน</p>
              <ul className="ce-empty-samples">
                <li><span>รหัสธนาคาร</span><b>รหัสผ่าน</b></li>
                <li><span>Seed กระเป๋า</span><b>ล็อกในเครื่อง</b></li>
              </ul>
            </>
          ) : (
            <p className="ce-empty-title">ไม่พบรายการที่ค้นหา</p>
          )}
        </div>
      ) : (
        <div className="c-group">
          {filtered.map((it) => {
            const p = payloads[it.id] || {};
            const meta = kindMeta(it.kind);
            return (
              <button key={it.id} type="button" className="c-row" onClick={() => setDetail(it)}>
                <PngIcon name={meta.icon} size={19} />
                <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                  <span className="truncate c-row-title">{it.title || 'ไม่มีชื่อ'}</span>
                  <span className="c-row-sub truncate">{p.username || it.subtitle || meta.label}</span>
                </div>
                <span className="c-pill">{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {detail && (
        <ItemDetailSheet
          item={detail}
          payload={payloads[detail.id] || {}}
          onCopy={copy}
          onEdit={() => setEditor({ ...detail, ...payloads[detail.id], secret: secretOf(payloads[detail.id]) })}
          onDelete={() => removeItem(detail.id)}
          onClose={() => setDetail(null)}
        />
      )}
      {editor && <ItemEditorSheet initial={editor} onSave={saveItem} onClose={() => setEditor(null)} />}
    </main>
  );
}

function ItemDetailSheet({ item, payload, onCopy, onEdit, onDelete, onClose }) {
  const secret = secretOf(payload);
  return (
    <Sheet title={item.title || 'รายการ'} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        {payload.username && <FieldRow label="ชื่อผู้ใช้" value={payload.username} onCopy={() => onCopy(payload.username, 'ชื่อผู้ใช้')} />}
        {secret && <FieldRow label={item.kind === 'seed' ? 'Seed phrase' : 'ข้อมูล'} value={secret} mono onCopy={() => onCopy(secret, 'ข้อมูล')} />}
        {payload.privateNote && <FieldRow label="โน้ต" value={payload.privateNote} onCopy={() => onCopy(payload.privateNote, 'โน้ต')} />}
        {!payload.username && !secret && !payload.privateNote && <div className="c-empty">รายการนี้ยังไม่มีข้อมูล</div>}
        <button type="button" className="c-btn c-btn-soft" onClick={onEdit}>
          แก้ไข
        </button>
        <button type="button" className="c-btn c-btn-line c-btn-sm" style={{ width: '100%' }} onClick={onDelete}>
          ลบ
        </button>
      </div>
    </Sheet>
  );
}

function FieldRow({ label, value, mono, onCopy }) {
  return (
    <div className="c-soft between" style={{ gap: 10 }}>
      <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
        <span className="c-label">{label}</span>
        <span className="truncate" style={{ fontSize: 14, fontFamily: mono ? 'var(--f-num)' : undefined }}>{value}</span>
      </div>
      <button type="button" className="c-icon-btn" onClick={onCopy} aria-label={`คัดลอก${label}`}>
        <PngIcon name="copy" size={16} />
      </button>
    </div>
  );
}

function ItemEditorSheet({ initial, onSave, onClose }) {
  const { toast } = useUi();
  const [title, setTitle] = useState(initial.title || '');
  const [kind, setKind] = useState(initial.kind || 'credential');
  const [username, setUsername] = useState(initial.username || '');
  const [secret, setSecret] = useState(initial.secret || '');
  const [note, setNote] = useState(initial.privateNote || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      toast('ใส่ชื่อรายการก่อน');
      return;
    }
    setSaving(true);
    try {
      await onSave({ id: initial.id, title: title.trim(), kind, username, secret, note, subtitle: '' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet title={initial.id ? 'แก้ไขรายการ' : 'เพิ่มรายการ'} onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <input className="c-input" placeholder="ชื่อ เช่น Facebook, Wi-Fi บ้าน" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="ชื่อรายการ" />
        <div className="c-chips">
          {KINDS.map((k) => (
            <button key={k.id} type="button" className={`c-chip ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </div>
        <input className="c-input" placeholder="ชื่อผู้ใช้ / อีเมล" value={username} onChange={(e) => setUsername(e.target.value)} aria-label="ชื่อผู้ใช้" />
        <textarea
          className="c-input"
          placeholder={kind === 'seed' ? 'วาง seed phrase' : 'รหัสผ่าน / ข้อมูลสำคัญ'}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          aria-label="ข้อมูลสำคัญ"
        />
        <textarea className="c-input" placeholder="โน้ต (ไม่บังคับ)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="โน้ต" />
        <button type="button" className="c-btn c-btn-primary" onClick={save} disabled={saving}>
          {saving ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
    </Sheet>
  );
}
