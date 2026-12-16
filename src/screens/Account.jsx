import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { walletBalance, walletBalanceTHB } from '../lib/calc';
import { fmtTHB, fmtCurrency, HIDDEN, maskLast4, yearOf } from '../lib/format';
import { GROUPS, findProvider } from '../lib/logos';
import { Sheet, EmptyVisual, WalletLogo, CategoryIcon, BrandMark, Switch, PngBadge, PngIcon, Menu26Icon, useUi } from '../components/ui';
import { WalletForm, CategoryForm } from '../components/forms';
import { ExecutiveProfileCard, resolveUserProfile } from '../components/ProfileStudio';

export const DISCLAIMER = 'เครื่องหมายการค้าเป็นของเจ้าของแต่ละราย แอปนี้ไม่ได้เกี่ยวข้องหรือได้รับการรับรองจากธนาคาร';

const QUICK_BANK_SOURCES = [
  { code: 'KBANK', label: 'K PLUS (กสิกรไทย)', group: 'bank', currency: 'THB' },
  { code: 'SCB', label: 'SCB EASY (ไทยพาณิชย์)', group: 'bank', currency: 'THB' },
  { code: 'KKP', label: 'KKP Better (เกียรตินาคินภัทร)', group: 'bank', currency: 'THB' },
  { code: 'DIME', label: 'Dime! (โดย KKP)', group: 'bank', currency: 'THB' },
  { code: 'BBL', label: 'Bangkok Bank (กรุงเทพ)', group: 'bank', currency: 'THB' },
  { code: 'KTB', label: 'Krungthai NEXT', group: 'bank', currency: 'THB' },
  { code: 'BAY', label: 'Krungsri (KMA)', group: 'bank', currency: 'THB' },
  { code: 'KEPT', label: 'Kept by Krungsri', group: 'bank', currency: 'THB' },
  { code: 'TTB', label: 'ttb touch', group: 'bank', currency: 'THB' },
  { code: 'MAKE', label: 'MAKE by KBank', group: 'bank', currency: 'THB' },
  { code: 'KTC', label: 'บัตรเครดิต KTC', group: 'bank', currency: 'THB' },
  { code: 'INNOVESTX', label: 'InnovestX (พอร์ตลงทุน)', group: 'bank', currency: 'THB' },
  { code: 'TRUEMONEY', label: 'TrueMoney (ทรูมันนี่)', group: 'ewallet', currency: 'THB' },
  { code: 'SHOPEEPAY', label: 'ShopeePay (ช้อปปี้เพย์)', group: 'ewallet', currency: 'THB' },
  { code: 'PAOTANG', label: 'เป๋าตัง (Paotang)', group: 'ewallet', currency: 'THB' },
  { code: 'YOUTRIP', label: 'YouTrip (มัลติเคอร์เรนซี)', group: 'ewallet', currency: 'THB' },
];

const QUICK_CRYPTO_SOURCES = [
  { code: 'BINANCE', label: 'Binance (ไบแนนซ์)', group: 'crypto', currency: 'USDT' },
  { code: 'BINANCE_TH', label: 'Binance TH (กัลฟ์ ไบแนนซ์)', group: 'crypto', currency: 'THB' },
  { code: 'PHANTOM', label: 'Phantom Wallet (แฟนทอม)', group: 'crypto', currency: 'USDT' },
  { code: 'BITGET_WALLET', label: 'Bitget Wallet (Web3)', group: 'crypto', currency: 'USDT' },
  { code: 'BITGET', label: 'Bitget Exchange', group: 'crypto', currency: 'USDT' },
  { code: 'OKX', label: 'OKX Exchange', group: 'crypto', currency: 'USDT' },
  { code: 'OKX_WALLET', label: 'OKX Web3 Wallet', group: 'crypto', currency: 'USDT' },
  { code: 'BYBIT', label: 'Bybit (บายบิท)', group: 'crypto', currency: 'USDT' },
  { code: 'METAMASK', label: 'MetaMask (เมตามาสก์)', group: 'crypto', currency: 'USDT' },
  { code: 'TRUST', label: 'Trust Wallet', group: 'crypto', currency: 'USDT' },
  { code: 'BITKUB', label: 'Bitkub (บิทคับ)', group: 'crypto', currency: 'THB' },
  { code: 'ORBIX', label: 'orbix (กสิกร)', group: 'crypto', currency: 'THB' },
  { code: 'MAXBIT', label: 'Maxbit (แม็กซ์บิท)', group: 'crypto', currency: 'THB' },
  { code: 'COINBASE', label: 'Coinbase', group: 'crypto', currency: 'USDT' },
  { code: 'LEDGER', label: 'Ledger Live', group: 'crypto', currency: 'USDT' },
  { code: 'USDT', label: 'Tether (USDT)', group: 'crypto', currency: 'USDT' },
  { code: 'USDC', label: 'USD Coin (USDC)', group: 'crypto', currency: 'USDT' },
  { code: 'BTC', label: 'Bitcoin (BTC)', group: 'crypto', currency: 'USDT' },
  { code: 'SOL', label: 'Solana (SOL)', group: 'crypto', currency: 'USDT' },
  { code: 'ETH', label: 'Ethereum (ETH)', group: 'crypto', currency: 'USDT' },
];

export default function Account({ go, openProfileStudio, openSoundStudio, openRunway, openExecutiveBrief, openVault, openCloudHub }) {
  const {
    serverUser,
    settings,
    updateSettings,
    usdtRate,
    refreshRate,
    saveUsdtRate,
    hasPin,
    botConfigured,
    activeWallets,
    categories,
    activeRecurring,
    transactions,
    wallets,
    budgets,
    recurring,
    counterpartyRules,
    deleteCounterpartyRule,
    saveWallet,
    deleteWallet,
    restoreTrashItem,
    exportCsv,
    exportBackup,
    importBackup,
  } = useStore();
  const { toast, confirm } = useUi();
  const [sub, setSub] = useState(null);
  const [sourceTab, setSourceTab] = useState('bank');
  const [fxCode, setFxCode] = useState('USD');
  const [fxVal, setFxVal] = useState('34.50');
  const [ownerAliasesDraft, setOwnerAliasesDraft] = useState(settings.ownerAliases || '');
  const [geminiKeyDraft, setGeminiKeyDraft] = useState(settings.geminiApiKey || '');
  const [canInstall, setCanInstall] = useState(() => Boolean(typeof window !== 'undefined' && window.__ceInstallPrompt));
  const fileRef = useRef();

  useEffect(() => {
    const syncInstall = () => setCanInstall(Boolean(window.__ceInstallPrompt));
    window.addEventListener('ce-pwa-installable', syncInstall);
    window.addEventListener('appinstalled', () => {
      window.__ceInstallPrompt = null;
      setCanInstall(false);
    });
    return () => window.removeEventListener('ce-pwa-installable', syncInstall);
  }, []);

  const installPwa = async () => {
    const promptEvt = window.__ceInstallPrompt;
    if (!promptEvt) return;
    promptEvt.prompt();
    const choice = await promptEvt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      window.__ceInstallPrompt = null;
      setCanInstall(false);
      toast('ติดตั้งแอป CE Money สำเร็จ');
    }
  };

  const userProfile = resolveUserProfile(settings, serverUser);
  const soundEnabled = settings?.soundPrefs?.enabled !== false;

  const fxRates = { USDT: usdtRate || 34.5, ...(settings.fxRates || {}) };

  const trashCount =
    transactions.filter((t) => t.deletedAt).length +
    wallets.filter((w) => w.deletedAt).length +
    categories.filter((c) => c.deletedAt).length +
    budgets.filter((b) => b.deletedAt).length +
    recurring.filter((r) => r.deletedAt).length;

  const toggleSource = async (src, turnOn) => {
    const activeMatch = activeWallets.find((w) => w.providerCode === src.code);
    if (turnOn && !activeMatch) {
      const deletedMatch = wallets.find((w) => w.providerCode === src.code && w.deletedAt);
      if (deletedMatch) {
        await restoreTrashItem('wallet', deletedMatch.id);
      } else {
        const prov = findProvider(src.code);
        await saveWallet({
          providerCode: src.code,
          group: prov?.group || src.group,
          name: prov?.th || src.label,
          currency: src.currency,
          initialBalance: 0,
        });
      }
      toast(`เปิดใช้งาน ${src.label} แล้ว`);
    } else if (!turnOn && activeMatch) {
      if (activeWallets.length <= 1) {
        toast('ต้องมีอย่างน้อย 1 วอลเล็ทที่เปิดใช้งาน');
        return;
      }
      await deleteWallet(activeMatch.id);
      toast(`ปิดการแสดง ${src.label} แล้ว (ประวัติเดิมยังอยู่ครบ)`);
    }
  };

  const saveCustomFx = async () => {
    const code = fxCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const val = parseFloat(String(fxVal).replace(/,/g, ''));
    if (!code || code === 'THB' || !(val > 0)) {
      toast('กรุณาระบุสกุลเงินและเรทที่ถูกต้อง');
      return;
    }
    const nextFx = { ...fxRates, [code]: val };
    await updateSettings({ fxRates: nextFx });
    if (code === 'USDT') await saveUsdtRate(val);
    toast(`บันทึกเรท 1 ${code} = ${val} บาทแล้ว`);
    setSub(null);
  };

  const removeCustomFx = async (code) => {
    if (code === 'USDT') return;
    const nextFx = { ...fxRates };
    delete nextFx[code];
    await updateSettings({ fxRates: nextFx });
    toast(`ลบเรท ${code} แล้ว`);
  };

  const doExport = async () => {
    const blob = await exportBackup();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ce-money-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('ดาวน์โหลดไฟล์สำรองแล้ว');
  };

  const doImport = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const ok = await confirm({ title: 'กู้คืนข้อมูล?', message: 'ระบบจะรวมข้อมูลจากไฟล์เข้ากับข้อมูลปัจจุบัน โดยไม่ลบข้อมูลที่มีอยู่', okText: 'กู้คืน' });
    if (!ok) return;
    try {
      const n = await importBackup(f);
      toast(`กู้คืนสำเร็จ ${n} รายการ`);
    } catch (err) {
      toast(err.message || 'ไฟล์ไม่ถูกต้อง');
    }
  };

  const vaultCount = Array.isArray(settings?.vaultBox?.items) ? settings.vaultBox.items.length : 0;

  const featuredBento = [
    {
      id: 'secret_vault',
      menu26: 'menu-vault',
      tint: 'bento-tint-peach',
      title: 'ตู้เซฟ & Seed Phrase',
      sub: 'เก็บ 12/24 คำ · โปรเจกต์ลับ',
      hint: vaultCount > 0 ? `${vaultCount} รายการ` : 'AES-256',
      onClick: openVault,
    },
    {
      id: 'cloud_ai_hub',
      menu26: 'menu-ai',
      tint: 'bento-tint-sky',
      title: 'Gemini 4 & Multi-Cloud',
      sub: 'AI CFO · Firebase · Base44',
      hint: 'AI Hub',
      onClick: openCloudHub,
    },
    {
      id: 'runway_30d',
      menu26: 'menu-runway',
      tint: 'bento-tint-mint',
      title: 'พยากรณ์ 30 วัน',
      sub: 'เตือนบิล & เงินคงเหลือ',
      hint: 'Runway',
      onClick: openRunway,
    },
    {
      id: 'exec_brief',
      menu26: 'menu-brief',
      tint: 'bento-tint-sand',
      title: 'การ์ดสรุป 1 หน้า',
      sub: 'เซฟรูป PNG · พิมพ์ PDF',
      hint: 'Executive',
      onClick: openExecutiveBrief,
    },
  ];

  const menuGroups = [
    {
      title: 'คลาวด์ · AI · การตกแต่งส่วนตัว',
      rows: [
        ...(openCloudHub
          ? [
              {
                id: 'cloud_integrations',
                menu26: 'menu-ai',
                label: 'ศูนย์ AI & Multi-Cloud (Gemini 4 · Firebase · Base44)',
                hint: 'Neon Active',
                onClick: openCloudHub,
              },
            ]
          : []),
        {
          id: 'slip_ai_rules',
          menu26: 'menu-backup',
          label: 'ตั้งค่าสแกนสลิป AI & ชื่อบัญชีของฉัน',
          hint: settings.ownerAliases ? 'ตั้งชื่อแล้ว' : `${(counterpartyRules || []).length} ผู้รับ`,
          onClick: () => {
            setOwnerAliasesDraft(settings.ownerAliases || '');
            setGeminiKeyDraft(settings.geminiApiKey || '');
            setSub('slip_ai');
          },
        },
        {
          id: 'profile_studio',
          menu26: 'menu-profile',
          label: 'ตกแต่งโปรไฟล์ส่วนตัว (Profile Studio)',
          hint: userProfile.coverId.toUpperCase(),
          onClick: openProfileStudio,
        },
        {
          id: 'sound_studio',
          menu26: soundEnabled ? 'menu-sound' : 'menu-sound-off',
          label: 'เอฟเฟคเสียง & การสั่นสัมผัส',
          hint: soundEnabled ? (settings?.soundPrefs?.pack || 'crystal') : 'ปิดเสียง',
          onClick: openSoundStudio,
        },
        {
          id: 'display',
          menu26: 'menu-display',
          label: 'การแสดงผลและโทนสี',
          hint: `${settings.theme !== 'daylight' ? 'Sovereign Night' : 'Banknote Paper'} · ${settings.yearFormat === 'BE' ? 'พ.ศ.' : 'ค.ศ.'}`,
          onClick: () => setSub('display'),
        },
      ],
    },
    {
      title: 'รายงาน & ระบบอัตโนมัติ',
      rows: [
        { id: 'reports', menu26: 'menu-reports', label: 'รายงานขั้นสูง & ส่งออกบัญชี', hint: 'CSV / JSON', onClick: () => go('reports') },
        { id: 'recurring', menu26: 'menu-recurring', label: 'รายการประจำอัตโนมัติ', hint: `${activeRecurring.length} รายการ`, onClick: () => go('recurring') },
        { id: 'categories', menu26: 'menu-categories', label: 'หมวดหมู่รายรับ-รายจ่าย', hint: `${categories.filter((c) => !c.deletedAt).length} หมวด`, onClick: () => go('categories') },
        { id: 'budgets_jump', menu26: 'menu-budgets', label: 'งบประมาณรายเดือน', hint: `${budgets.filter((b) => !b.deletedAt).length} งบ`, onClick: () => go('budgets') },
        { id: 'bot', menu26: 'menu-bot', label: 'บอทแจ้งเตือน & สั่งด่วน Telegram', hint: botConfigured ? 'เชื่อมต่อแล้ว' : 'ตั้งค่า', onClick: () => go('bot') },
      ],
    },
    {
      title: 'ความปลอดภัย & ข้อมูลส่วนตัว',
      rows: [
        { id: 'security', menu26: 'menu-security', label: 'ความปลอดภัย (รหัส PIN)', hint: hasPin ? 'เปิด PIN' : 'ตั้งรหัส', onClick: () => go('security') },
        { id: 'trash', menu26: 'menu-trash', label: 'ถังขยะและประวัติการแก้ไข', hint: trashCount ? `${trashCount} รายการ` : 'ประวัติ', onClick: () => go('trash') },
        { id: 'backup', menu26: 'menu-backup', label: 'สำรองและกู้คืนข้อมูล', onClick: () => setSub('backup') },
        { id: 'privacy', menu26: 'menu-privacy', label: 'นโยบายความเป็นส่วนตัว', onClick: () => setSub('privacy') },
      ],
    },
  ];

  return (
    <main className="screen stack" style={{ gap: 18 }}>
      <h1 className="h1">เมนูและตั้งค่า</h1>

      {/* 1. โปรไฟล์ตกแต่งเองได้ (Customizable Executive Profile Card) */}
      <ExecutiveProfileCard
        profile={userProfile}
        onEditProfile={openProfileStudio}
        onOpenSound={openSoundStudio}
        soundEnabled={soundEnabled}
        canInstall={canInstall}
        onInstall={installPwa}
      />

      {/* 2. v28 Featured 2x2 Pastel Bento Menu Grid */}
      <section className="inset-section">
        <div className="inset-header">
          <span className="label-xs" style={{ fontWeight: 600 }}>ฟีเจอร์หลัก</span>
        </div>
        <div className="bento-menu-grid">
          {featuredBento.map((b) => (
            <button key={b.id} id={`menu-${b.id}`} type="button" className={`bento-menu-card ${b.tint || ''}`} onClick={b.onClick}>
              <div className="bento-menu-top">
                <Menu26Icon name={b.menu26} size={46} />
                {b.hint && <span className="menu-hint-pill">{b.hint}</span>}
              </div>
              <div>
                <div className="bento-menu-title">{b.title}</div>
                <div className="bento-menu-sub">{b.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Grouped Glass-Jewel Menus */}
      {menuGroups.map((grp) => (
        <section key={grp.title} className="inset-section">
          <div className="inset-header">
            <span className="label-xs" style={{ fontWeight: 600 }}>{grp.title}</span>
          </div>
          <div className="inset-group">
            {grp.rows.map((it) => (
              <button key={it.id} id={`menu-${it.id}`} className="inset-row" onClick={it.onClick}>
                <Menu26Icon name={it.menu26} size={38} />
                <span className="grow" style={{ fontWeight: 500, fontSize: 14.5 }}>{it.label}</span>
                {it.hint && <span className="menu-hint-pill">{it.hint}</span>}
                <PngIcon name="chevron-right" size={16} />
              </button>
            ))}
          </div>
        </section>
      ))}

      {/* 3. แหล่งธนาคาร & แอปเหรียญที่ติดตามด่วน */}
      <section className="inset-section">
        <div className="inset-header">
          <span className="label-xs" style={{ fontWeight: 600 }}>ธนาคาร & แอปเหรียญที่ติดตามด่วน</span>
          <button type="button" className="link" style={{ fontSize: 12.5, minHeight: 28 }} onClick={() => go('wallets')}>
            ดูทั้งหมด 66 แอป <PngIcon name="chevron-right" size={14} />
          </button>
        </div>

        <div className="seg" style={{ marginBottom: 8 }}>
          <button
            id="tab-quick-banks"
            type="button"
            className={sourceTab === 'bank' ? 'on' : ''}
            onClick={() => setSourceTab('bank')}
          >
            ธนาคาร & วอลเล็ท ({QUICK_BANK_SOURCES.length})
          </button>
          <button
            id="tab-quick-crypto"
            type="button"
            className={sourceTab === 'crypto' ? 'on' : ''}
            onClick={() => setSourceTab('crypto')}
          >
            แอปเหรียญ & Web3 ({QUICK_CRYPTO_SOURCES.length})
          </button>
        </div>

        <div className="inset-group">
          {(sourceTab === 'crypto' ? QUICK_CRYPTO_SOURCES : QUICK_BANK_SOURCES).map((src) => {
            const isOn = activeWallets.some((w) => w.providerCode === src.code);
            return (
              <div key={src.code} className="inset-row" style={{ cursor: 'default' }}>
                <WalletLogo code={src.code} />
                <div className="col grow" style={{ gap: 0, minWidth: 0 }}>
                  <span className="truncate" style={{ fontWeight: 600, fontSize: 14.5 }}>{src.label}</span>
                  <span className="label-xs">
                    {isOn ? `กำลังติดตาม (${src.currency})` : `แตะสวิตช์เพื่อเพิ่มกระเป๋า (${src.currency})`}
                  </span>
                </div>
                <Switch on={isOn} onChange={(v) => toggleSource(src, v)} label={`สลับ ${src.label}`} />
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. อัตราแลกเปลี่ยน */}
      <section className="inset-section">
        <div className="inset-header">
          <span className="label-xs" style={{ fontWeight: 600 }}>อัตราแลกเปลี่ยนสกุลเงิน</span>
          <button
            id="btn-add-fx"
            type="button"
            className="link"
            style={{ minHeight: 30 }}
            onClick={() => { setFxCode('USD'); setFxVal('34.50'); setSub('fx'); }}
          >
            <PngIcon name="plus" size={15} /> เพิ่มเรท
          </button>
        </div>
        <div className="inset-group">
          {Object.entries(fxRates).map(([code, rate]) => (
            <div key={code} className="inset-row" style={{ cursor: 'default' }}>
              <span className="num" style={{ fontWeight: 700, minWidth: 52 }}>{code}</span>
              <span className="label grow num" style={{ fontSize: 14 }}>1 {code} = ฿{Number(rate).toFixed(2)}</span>
              {code === 'USDT' ? (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 13 }}
                  onClick={async () => {
                    const r = await refreshRate();
                    await updateSettings({ fxRates: { ...fxRates, USDT: r.rate } });
                    toast(`อัปเดตเรท 1 USDT = ${r.rate} บาท`);
                  }}
                >
                  <PngIcon name="refresh" size={13} /> อัปเดต
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-btn plain"
                  style={{ width: 32, height: 32 }}
                  onClick={() => removeCustomFx(code)}
                  aria-label={`ลบเรท ${code}`}
                >
                  <PngIcon name="trash" size={15} />
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                style={{ minHeight: 32, padding: '0 10px', fontSize: 13 }}
                onClick={() => { setFxCode(code); setFxVal(String(rate)); setSub('fx'); }}
              >
                แก้เรท
              </button>
            </div>
          ))}
        </div>
      </section>

      <p className="disclaimer">{DISCLAIMER}</p>
      <p className="label-xs en" style={{ textAlign: 'center', margin: 0 }}>CE Money Tracker Pro · v35 CE EMPIRE Complete Master v3</p>

      {/* Add / Edit FX Rate Sheet */}
      {sub === 'fx' && (
        <Sheet title="ตั้งค่าอัตราแลกเปลี่ยน" onClose={() => setSub(null)}>
          <div className="stack">
            <div className="field">
              <label className="label" htmlFor="fx-code">รหัสสกุลเงิน (เช่น USDT, USD, EUR, JPY)</label>
              <input
                id="fx-code"
                className="num"
                placeholder="USD"
                value={fxCode}
                onChange={(e) => setFxCode(e.target.value.toUpperCase())}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="fx-val">อัตราแลกเปลี่ยนเป็นเงินบาท (บาท ต่อ 1 หน่วย)</label>
              <input
                id="fx-val"
                inputMode="decimal"
                className="num"
                placeholder="34.50"
                value={fxVal}
                onChange={(e) => setFxVal(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </div>
            <button id="btn-save-fx" className="btn-gold" onClick={saveCustomFx}>บันทึกอัตราแลกเปลี่ยน</button>
          </div>
        </Sheet>
      )}

      {/* Display Sheet */}
      {sub === 'display' && (
        <Sheet title="การแสดงผลและโทนสี" onClose={() => setSub(null)}>
          <div className="stack">
            <div className="card">
              <span className="label">โทนสีของแอป (Sovereign Passbook Dual-Mode)</span>
              <div className="seg" style={{ marginTop: 10 }}>
                <button className={settings.theme === 'daylight' ? 'on' : ''} onClick={() => updateSettings({ theme: 'daylight' })}>
                  Banknote Paper (สว่าง)
                </button>
                <button className={settings.theme !== 'daylight' ? 'on' : ''} onClick={() => updateSettings({ theme: 'slate' })}>
                  Sovereign Night (มืด)
                </button>
              </div>
            </div>

            <div className="card">
              <span className="label">รูปแบบปีปฏิทิน</span>
              <div className="seg" style={{ marginTop: 10 }}>
                <button className={settings.yearFormat === 'BE' ? 'on' : ''} onClick={() => updateSettings({ yearFormat: 'BE' })}>พ.ศ. ({yearOf(new Date().getFullYear(), 'BE')})</button>
                <button className={settings.yearFormat !== 'BE' ? 'on' : ''} onClick={() => updateSettings({ yearFormat: 'CE' })}>ค.ศ. ({new Date().getFullYear()})</button>
              </div>
            </div>

            <div className="card between">
              <div className="col" style={{ gap: 0 }}>
                <span>ซ่อนยอดเงิน</span>
                <span className="label-xs">แสดงเป็น ••••• ทุกหน้าจอ</span>
              </div>
              <Switch on={settings.hideBalance} onChange={(v) => updateSettings({ hideBalance: v })} label="ซ่อนยอดเงิน" />
            </div>
          </div>
        </Sheet>
      )}

      {/* Backup Sheet */}
      {sub === 'backup' && (
        <Sheet title="สำรองและกู้คืนข้อมูล" onClose={() => setSub(null)}>
          <div className="stack">
            <p className="muted" style={{ margin: 0, fontWeight: 300 }}>
              ส่งออกรายการเป็นไฟล์ CSV หรือดาวน์โหลดไฟล์สำรอง JSON การกู้คืนจะรวมข้อมูลเข้าด้วยกันโดยไม่ลบของเดิม
            </p>
            <button className="btn-gold" onClick={() => { exportCsv(''); toast('ส่งออก CSV ทั้งหมดแล้ว'); }}>
              <PngIcon name="download-dark" size={18} /> ส่งออกรายการทั้งหมด (CSV)
            </button>
            <button className="btn-ghost" style={{ width: '100%' }} onClick={doExport}>
              <PngIcon name="download" size={18} /> ดาวน์โหลดไฟล์สำรอง (JSON)
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
            <button className="btn-ghost" style={{ width: '100%' }} onClick={() => fileRef.current.click()}>
              <PngIcon name="upload" size={18} /> กู้คืนจากไฟล์ JSON
            </button>
          </div>
        </Sheet>
      )}

      {/* Smart Slip Auto-Reader & Owner Identity Sheet */}
      {sub === 'slip_ai' && (
        <Sheet title="สแกนสลิปอัจฉริยะ & ชื่อเจ้าของบัญชี" onClose={() => setSub(null)}>
          <div className="stack" style={{ gap: 14 }}>
            <section className="card stack" style={{ gap: 8 }}>
              <span style={{ fontWeight: 600 }}>1. ชื่อเจ้าของบัญชีบนสลิป (แยก รายจ่าย / รายรับ / โอนเอง)</span>
              <span className="label-xs" style={{ lineHeight: 1.5 }}>
                ระบุชื่อจริง นามสกุล หรือชื่อบริษัทของคุณที่ปรากฏบนสลิปธนาคาร (ทั้งภาษาไทยและอังกฤษ คั่นด้วยลูกน้ำ) ระบบจะใช้คู่กับเลขท้าย 4 ตัวของวอลเล็ท เพื่อแยกอัตโนมัติว่าสลิปใบนั้นเป็น รายจ่าย รายรับ หรือโอนย้ายระหว่างกระเป๋าตัวเอง
              </span>
              <input
                id="owner-aliases-input"
                placeholder="เช่น สมชาย ใจดี, SOMCHAI, บจก.ซีอี"
                value={ownerAliasesDraft}
                onChange={(e) => setOwnerAliasesDraft(e.target.value)}
              />
            </section>

            <section className="card stack" style={{ gap: 8 }}>
              <span style={{ fontWeight: 600 }}>2. Gemini API Key สำหรับ AI Vision ขั้นสูง (ไม่บังคับ)</span>
              <span className="label-xs" style={{ lineHeight: 1.5 }}>
                ระบบถอดรหัส Mini-QR และอ่านสลิปภาษาไทยได้ทันทีโดยไม่ต้องใช้คีย์ หากต้องการให้ AI Vision ช่วยอ่านใบเสร็จกระดาษยับๆ หรือบิลซับซ้อน สามารถใส่คีย์ส่วนตัวเพิ่มเติมได้
              </span>
              <input
                id="gemini-api-key-input"
                type="password"
                autoComplete="off"
                placeholder="AIza... หรือ AQ.... (เว้นว่างได้หากตั้ง GEMINI_API_KEY บน Vercel แล้ว)"
                value={geminiKeyDraft}
                onChange={(e) => setGeminiKeyDraft(e.target.value)}
              />
            </section>

            <button
              type="button"
              id="btn-save-slip-ai"
              className="btn-gold"
              onClick={async () => {
                await updateSettings({
                  ownerAliases: ownerAliasesDraft.trim(),
                  geminiApiKey: geminiKeyDraft.trim(),
                });
                toast('บันทึกตั้งค่าสแกนสลิปอัจฉริยะแล้ว');
                setSub(null);
              }}
            >
              บันทึกการตั้งค่า
            </button>

            <section className="card stack" style={{ gap: 8 }}>
              <div className="between">
                <span style={{ fontWeight: 600 }}>ผู้รับ/ผู้โอนประจำที่ระบบจดจำไว้ ({(counterpartyRules || []).length})</span>
              </div>
              <span className="label-xs">
                เมื่อคุณบันทึกสลิป ระบบจะจำหมวดหมู่ แบรนด์ และแท็กของชื่อผู้รับ/ผู้โอนนั้นให้อัตโนมัติในครั้งถัดไป โดยใช้รูปสลิปใบจริงเสมอ
              </span>
              {(!counterpartyRules || counterpartyRules.length === 0) ? (
                <div className="label-xs" style={{ padding: '8px 0', color: 'var(--text-3)' }}>
                  ยังไม่มีรายการจดจำ — ระบบจะเริ่มจำอัตโนมัติเมื่อคุณสแกนและบันทึกสลิปใบแรก
                </div>
              ) : (
                <div className="list">
                  {counterpartyRules.map((cp) => {
                    const cat = categories.find((c) => c.id === cp.categoryId);
                    return (
                      <div key={cp.key} className="item" style={{ cursor: 'default', minHeight: 50 }}>
                        {cat && <CategoryIcon cat={cat} size={34} />}
                        <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                          <span className="truncate" style={{ fontWeight: 600, fontSize: 14 }}>
                            {cp.displayName || cp.key}
                          </span>
                          <span className="label-xs truncate">
                            {cp.type === 'income' ? 'รายรับ' : 'รายจ่าย'} · {cat?.name || 'อื่นๆ'}
                            {cp.tags?.length ? ` · ${cp.tags.map((t) => `#${t}`).join(' ')}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn plain"
                          style={{ width: 34, height: 34 }}
                          onClick={() => {
                            deleteCounterpartyRule(cp.key);
                            toast(`ลบการจดจำ "${cp.displayName || cp.key}" แล้ว`);
                          }}
                          aria-label={`ลบ ${cp.displayName || cp.key}`}
                        >
                          <PngIcon name="trash" size={16} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </Sheet>
      )}

      {sub === 'privacy' && <PrivacyPolicySheet onClose={() => setSub(null)} />}
    </main>
  );
}

function PrivacyPolicySheet({ onClose }) {
  const sections = [
    {
      n: 1,
      title: 'การใช้งานเฉพาะเจ้าของบัญชี',
      body: 'CE Money Tracker Pro ออกแบบสำหรับการบันทึกรายรับ-รายจ่ายส่วนบุคคล ตรวจสอบตัวตนด้วยลายเซ็นดิจิทัล Telegram initData (HMAC-SHA256) ที่ฝั่งเซิร์ฟเวอร์ทุกคำขอ และรองรับการล็อกเฉพาะ OWNER_TELEGRAM_ID รวมถึงรหัส PIN ส่วนตัว',
    },
    {
      n: 2,
      title: 'การจัดเก็บข้อมูลและสลิปแบบส่วนตัว',
      body: 'ข้อมูลธุรกรรม วอลเล็ท หมวดหมู่ และงบประมาณถูกจัดเก็บในฐานข้อมูล SQLite แยกตามรหัสผู้ใช้ ไฟล์รูปสลิปถูกเก็บแยกในพื้นที่ Private นอกโฟลเดอร์สาธารณะ เข้าดูได้เฉพาะเจ้าของบัญชีเท่านั้น และเก็บเลขบัญชีเฉพาะ 4 ตัวท้าย',
    },
    {
      n: 3,
      title: 'การไม่แชร์ข้อมูลและไม่มีโฆษณา',
      body: 'แอปไม่มีโฆษณา ไม่มี SDK ติดตามพฤติกรรมของบุคคลที่สาม และไม่แชร์ ขาย หรือส่งต่อข้อมูลทางการเงินของคุณให้แก่บุคคลภายนอก',
    },
    {
      n: 4,
      title: 'ไฟล์สำรองข้อมูลและ CSV',
      body: 'คุณสามารถส่งออกข้อมูลทั้งหมดเป็นไฟล์ JSON และส่งออกรายงานเป็นไฟล์ CSV (UTF-8) ได้ด้วยตนเองตลอดเวลา',
    },
    {
      n: 5,
      title: 'การปกป้องข้อมูลจากการลบโดยไม่ตั้งใจ',
      body: 'การลบรายการในแอปเป็นการย้ายไปยังถังขยะ (Soft Delete) พร้อมบันทึกประวัติการแก้ไข (Audit History) เพื่อให้คุณกู้คืนข้อมูลกลับมาได้เสมอ และการอัปเดตเวอร์ชันจะไม่ลบข้อมูลเดิมของคุณ',
    },
  ];

  return (
    <Sheet title="นโยบายความเป็นส่วนตัว" onClose={onClose} full>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack" style={{ gap: 8, background: 'linear-gradient(145deg, rgba(212,175,55,0.12), rgba(11,22,48,0.85))' }}>
          <div className="row" style={{ gap: 10 }}>
            <PngBadge name="menu-security" size={38} />
            <span style={{ fontWeight: 600 }}>ข้อมูลส่วนตัวสำหรับคุณเท่านั้น</span>
          </div>
          <p className="label" style={{ margin: 0 }}>
            CE Money Tracker Pro เป็นแอปบันทึกรายรับ-รายจ่ายส่วนบุคคล ข้อมูลและรูปสลิปทั้งหมดอยู่ภายใต้การควบคุมของคุณ ไม่มีโฆษณาและไม่มีการวิเคราะห์ข้อมูลโดยบุคคลที่สาม
          </p>
        </section>

        {sections.map((s) => (
          <div key={s.n} className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
            <span className="step-num">{s.n}</span>
            <div className="col grow" style={{ gap: 4 }}>
              <h3 className="h2">{s.title}</h3>
              <p className="label" style={{ margin: 0, lineHeight: 1.6 }}>{s.body}</p>
            </div>
          </div>
        ))}

        <section className="card stack" style={{ gap: 8 }}>
          <h3 className="h2 en">Privacy Policy — English Summary</h3>
          <p className="label" style={{ margin: 0, lineHeight: 1.6 }}>
            CE Money Tracker Pro is a private personal finance tracker built as a Telegram Mini App. Every request is authenticated on the server via Telegram initData HMAC-SHA256 verification (plus optional PIN lock). All records and attached slip images are stored privately in an isolated SQLite database and private slip storage accessible only to the account owner. There are no ads, no third-party analytics, and full JSON backup & CSV export are available anytime.
          </p>
        </section>

        <p className="disclaimer">{DISCLAIMER}</p>
      </div>
    </Sheet>
  );
}

/* ---------- Wallets page ---------- */
export function WalletsPage({ onClose }) {
  const { activeWallets, transactions, settings, fxMap } = useStore();
  const [form, setForm] = useState(null);
  const hide = settings.hideBalance;
  return (
    <Sheet title="วอลเล็ทและบัญชี" onClose={onClose} full right={<button id="btn-add-wallet" className="icon-btn" onClick={() => setForm({})} aria-label="เพิ่มวอลเล็ท"><PngIcon name="plus" size={20} /></button>}>
      <div className="stack">
        {activeWallets.length === 0 && (
          <EmptyVisual kind="wallets" title="ยังไม่มีบัญชี" subtitle="เพิ่มบัญชีแรกเพื่อเริ่มใช้งาน">
            <button type="button" className="btn-gold" style={{ marginTop: 8 }} onClick={() => setForm({})}>+ เพิ่มบัญชี</button>
          </EmptyVisual>
        )}
        {GROUPS.map((g) => {
          const list = activeWallets.filter((w) => w.group === g.group);
          if (!list.length) return null;
          return (
            <section key={g.group} className="card" style={{ padding: '10px 12px' }}>
              <span className="label" style={{ paddingLeft: 4 }}>{g.label}</span>
              <div className="list">
                {list.map((w) => {
                  const b = walletBalance(w, transactions, null, fxMap);
                  const bThb = walletBalanceTHB(w, transactions, fxMap);
                  return (
                    <button key={w.id} className="item" onClick={() => setForm(w)}>
                      <WalletLogo code={w.providerCode} />
                      <div className="col grow" style={{ gap: 0 }}>
                        <span className="truncate">{w.name}</span>
                        <span className="label-xs">
                          <span className="num">{w.providerCode} · {w.currency || 'THB'}</span>
                          {w.last4 && <span className="num"> · {maskLast4(w.last4)}</span>}
                        </span>
                      </div>
                      <div className="col" style={{ alignItems: 'flex-end', gap: 0 }}>
                        <span className="num-md" style={{ color: b < 0 ? 'var(--expense)' : 'var(--text)' }}>
                          {hide ? HIDDEN : fmtCurrency(b, w.currency)}
                        </span>
                        {w.currency && w.currency !== 'THB' && !hide && <span className="label-xs num">≈ {fmtTHB(bThb)}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        <button className="btn-gold" onClick={() => setForm({})}><PngIcon name="plus-dark" size={18} /> เพิ่มวอลเล็ท</button>
        <p className="disclaimer">{DISCLAIMER}</p>
      </div>
      {form && <WalletForm initial={form.id ? form : null} onClose={() => setForm(null)} />}
    </Sheet>
  );
}

/* ---------- Categories page ---------- */
export function CategoriesPage({ onClose }) {
  const { categories } = useStore();
  const [type, setType] = useState('expense');
  const [form, setForm] = useState(null);
  const list = categories.filter((c) => c.type === type && !c.deletedAt);
  return (
    <Sheet title="หมวดหมู่" onClose={onClose} full right={<button id="btn-add-cat" className="icon-btn" onClick={() => setForm({})} aria-label="เพิ่มหมวดหมู่"><PngIcon name="plus" size={20} /></button>}>
      <div className="stack">
        <div className="seg">
          <button className={type === 'expense' ? 'on t-expense' : ''} onClick={() => setType('expense')}>รายจ่าย</button>
          <button className={type === 'income' ? 'on t-income' : ''} onClick={() => setType('income')}>รายรับ</button>
        </div>
        <section className="card" style={{ padding: '6px 12px' }}>
          <div className="list">
            {list.map((c) => (
              <button key={c.id} className="item" onClick={() => setForm(c)}>
                <CategoryIcon cat={c} />
                <span className="grow truncate">{c.name}</span>
                <PngIcon name="chevron-right" size={18} />
              </button>
            ))}
            <div className="item" style={{ cursor: 'default' }}>
              <CategoryIcon transfer />
              <div className="col grow" style={{ gap: 0 }}>
                <span>รายการโอน</span>
                <span className="label-xs">ใช้สำหรับโอนระหว่างวอลเล็ทในปุ่ม + แท็บ "โอน"</span>
              </div>
            </div>
          </div>
        </section>
        <button className="btn-gold" onClick={() => setForm({})}><PngIcon name="plus-dark" size={18} /> เพิ่มหมวด{type === 'income' ? 'รายรับ' : 'รายจ่าย'}</button>
      </div>
      {form && <CategoryForm initial={form.id ? form : null} type={type} onClose={() => setForm(null)} />}
    </Sheet>
  );
}
