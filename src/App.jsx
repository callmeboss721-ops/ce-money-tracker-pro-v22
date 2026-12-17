import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import CeLoader from './components/CeLoader.jsx';
import { useStore } from './lib/store';
import { fmtCurrency, dateTimeLabel } from './lib/format';
import { channelInfo, inferChannelFromWallet } from './lib/channels';
import { resolveTxMerchant } from './lib/merchants';
import { sfx } from './lib/soundFx';
import { Sheet, PngBadge, PngIcon, Menu26Icon } from './components/ui';
import { TxForm, TxDetail, WalletForm } from './components/forms';
import CeBottomActionSheet from './components/CeBottomActionSheet';
const BatchSlipSheet = lazy(() => import('./components/BatchSlipSheet'));
const ProfileStudioSheet = lazy(() => import('./components/ProfileStudio').then((m) => ({ default: m.ProfileStudioSheet })));
const SoundStudioSheet = lazy(() => import('./components/ProfileStudio').then((m) => ({ default: m.SoundStudioSheet })));
const RunwayRadarSheet = lazy(() => import('./components/ExecutiveSuites').then((m) => ({ default: m.RunwayRadarSheet })));
const ExecutiveBriefSheet = lazy(() => import('./components/ExecutiveSuites').then((m) => ({ default: m.ExecutiveBriefSheet })));
const VaultStudioSheet = lazy(() => import('./components/VaultStudio').then((m) => ({ default: m.VaultStudioSheet })));
const CloudIntegrationsSheet = lazy(() => import('./components/CloudIntegrationsSheet'));
import Overview from './screens/Overview';
import CeRadialFab from './components/CeRadialFab';
import Transactions, { TxRow } from './screens/Transactions';
const LifeOS = lazy(() => import('./screens/LifeOS'));
const Summary = lazy(() => import('./screens/Summary'));
const Account = lazy(() => import('./screens/Account'));
const WalletsPage = lazy(() => import('./screens/Account').then((m) => ({ default: m.WalletsPage })));
const CategoriesPage = lazy(() => import('./screens/Account').then((m) => ({ default: m.CategoriesPage })));
import {
  PinLockScreen,
  RecurringPage,
  AdvancedReportsPage,
  SecurityPinPage,
  TrashAndHistoryPage,
  BotSettingsPage,
} from './screens/Phase3And4';

const TABS = [
  { id: 'overview', label: 'ภาพรวม', navKey: 'overview' },
  { id: 'transactions', label: 'รายการ', navKey: 'tx' },
  { id: 'life', label: 'ชีวิต', navKey: 'life' },
  { id: 'summary', label: 'บัญชี', navKey: 'wallet' },
  { id: 'account', label: 'เมนู', navKey: 'menu' },
];

export default function App() {
  const { ready, authError, hasPin, pinUnlocked, reload, activeLifeTasks, notifications } = useStore();
  const [tab, setTab] = useState('overview');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['overview']));
  const scrollPosRef = useRef({ overview: 0 });
  const [summaryMode, setSummaryMode] = useState('wallets');
  const [page, setPage] = useState(null);
  const [txForm, setTxForm] = useState(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [txView, setTxView] = useState(null);
  const [search, setSearch] = useState(false);
  const [notif, setNotif] = useState(false);
  const [walletForm, setWalletForm] = useState(false);
  const [batchSlips, setBatchSlips] = useState(false);
  const [appMenu, setAppMenu] = useState(false);
  const [profileStudio, setProfileStudio] = useState(false);
  const [soundStudio, setSoundStudio] = useState(false);
  const [runwayOpen, setRunwayOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [cloudHubOpen, setCloudHubOpen] = useState(false);

  const switchTab = (nextTab) => {
    scrollPosRef.current[tab] = window.scrollY || 0;
    setVisitedTabs((prev) => {
      if (prev.has(nextTab)) return prev;
      const next = new Set(prev);
      next.add(nextTab);
      return next;
    });
    setTab(nextTab);
    requestAnimationFrame(() => {
      window.scrollTo(0, scrollPosRef.current[nextTab] || 0);
    });
  };

  // Count badges for Bottom Navigation destinations
  const pendingLifeBadge = useMemo(() => {
    const d = new Date();
    const todayYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return (activeLifeTasks || []).filter((t) => t.status !== 'done' && (!t.dueDate || t.dueDate <= todayYmd)).length;
  }, [activeLifeTasks]);
  const unreadNotifBadge = useMemo(() => (notifications || []).filter((n) => !n.read).length, [notifications]);

  // Subtle global tactile sound feedback for navigation tabs, launchpad tiles, bento cards, and segmented controls
  useEffect(() => {
    const onPointerClick = (e) => {
      const btn = e.target?.closest?.('.nav-item, .nt-fab-plus, .launchpad-tile, .bento-menu-card, .bento-tile.interactive, .vault-entry-card, .seg button, .inset-row');
      if (btn) sfx.tap();
    };
    document.addEventListener('click', onPointerClick, { passive: true });
    return () => document.removeEventListener('click', onPointerClick);
  }, []);

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <span className="en gold" style={{ letterSpacing: '0.16em', fontWeight: 700 }}>CE MONEY TRACKER</span>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="app" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="card stack" style={{ textAlign: 'center', alignItems: 'center', maxWidth: 360 }}>
          <Menu26Icon name="menu-security" size={56} />
          <h1 className="h1">ต้องเข้าใช้งานผ่าน Telegram</h1>
          <p className="label" style={{ margin: 0 }}>{authError}</p>
          <button className="btn-gold" onClick={() => reload().then(() => window.location.reload())}>ลองใหม่อีกครั้ง</button>
        </div>
      </div>
    );
  }

  if (hasPin && !pinUnlocked) {
    return <PinLockScreen />;
  }

  const OVERLAY_PAGES = new Set(['wallets', 'categories', 'recurring', 'reports', 'security', 'trash', 'bot']);
  const go = (where) => {
    if (OVERLAY_PAGES.has(where)) setPage(where);
    else if (where === 'budgets') { setSummaryMode('budgets'); switchTab('summary'); }
    else if (where === 'goals') { setSummaryMode('goals'); switchTab('summary'); }
    else if (where === 'summary') { setSummaryMode('summary'); switchTab('summary'); }
    else switchTab(where);
  };
  const openTx = (t) => setTxView(t);
  const openQuickAdd = (defaultType) => {
    sfx.sheetOpen();
    setTxForm({ defaultType });
  };
  const common = {
    go,
    openTx,
    openQuickAdd,
    openBatchSlips: () => { sfx.sheetOpen(); setBatchSlips(true); },
    openSearch: () => { sfx.sheetOpen(); setSearch(true); },
    openNotifications: () => { sfx.sheetOpen(); setNotif(true); },
    openAppMenu: () => { sfx.sheetOpen(); setAppMenu(true); },
    openProfileStudio: () => { sfx.sheetOpen(); setProfileStudio(true); },
    openSoundStudio: () => { sfx.sheetOpen(); setSoundStudio(true); },
    openRunway: () => { sfx.sheetOpen(); setRunwayOpen(true); },
    openExecutiveBrief: () => { sfx.sheetOpen(); setBriefOpen(true); },
    openVault: () => { sfx.sheetOpen(); setVaultOpen(true); },
    openCloudHub: () => { sfx.sheetOpen(); setCloudHubOpen(true); },
  };

  return (
    <div className="app">
      {visitedTabs.has('overview') && (
        <div className={tab === 'overview' ? '' : 'tab-pane-hidden'}>
          <Overview {...common} />
        </div>
      )}
      {visitedTabs.has('transactions') && (
        <div className={tab === 'transactions' ? '' : 'tab-pane-hidden'}>
          <Transactions {...common} />
        </div>
      )}
      {visitedTabs.has('life') && (
        <div className={tab === 'life' ? '' : 'tab-pane-hidden'}>
          <Suspense fallback={<CeLoader tier="medium" label="กำลังโหลด…" />}><LifeOS {...common} /></Suspense>
        </div>
      )}
      {visitedTabs.has('summary') && (
        <div className={tab === 'summary' ? '' : 'tab-pane-hidden'}>
          <Suspense fallback={<CeLoader tier="medium" label="กำลังโหลด…" />}><Summary key={summaryMode} defaultView={summaryMode} {...common} /></Suspense>
        </div>
      )}
      {visitedTabs.has('account') && (
        <div className={tab === 'account' ? '' : 'tab-pane-hidden'}>
          <Suspense fallback={<CeLoader tier="medium" label="กำลังโหลด…" />}><Account {...common} /></Suspense>
        </div>
      )}

      {/* Floating Quick-Add Action Button (separated from pure 5-destination Tab Bar per NameThatUI) */}
      <CeRadialFab
        className="nt-fab-plus"
        items={[
          { icon: 'act-income-in', label: '+ รายรับ', run: () => openQuickAdd('income') },
          { icon: 'act-expense-out', label: '- รายจ่าย', run: () => openQuickAdd('expense') },
          { icon: 'act-scan-slip', label: 'สแกนสลิป', run: () => { sfx.sheetOpen(); setBatchSlips(true); } },
          { icon: 'act-voice-mic', label: 'สั่งเสียง', run: () => { go('overview'); setTimeout(() => window.dispatchEvent(new CustomEvent('ce:voice-command')), 80); } },
        ]}
      />

      <nav className="nav nt-tabbar" aria-label="เมนูหลัก">
        {TABS.map((t) => {
          const isOn = tab === t.id;
          const badgeCount = t.id === 'life' ? pendingLifeBadge : t.id === 'account' ? unreadNotifBadge : 0;
          return (
            <button
              key={t.id}
              id={`nav-${t.id}`}
              type="button"
              className={`nav-item ${isOn ? 'on' : ''}`}
              onClick={() => {
                if (t.id === 'summary' && tab !== 'summary') setSummaryMode('wallets');
                switchTab(t.id);
              }}
              aria-current={isOn ? 'page' : undefined}
            >
              <span className="nt-tab-ic-wrap">
                <Menu26Icon name={`nav-${t.navKey}-${isOn ? 'on' : 'off'}`} size={isOn ? 28 : 23} />
                {badgeCount > 0 && (
                  <span className="nt-tab-badge" aria-label={`${badgeCount} รายการรอดำเนินการ`}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </span>
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      <Suspense fallback={null}>
      {page === 'wallets' && <WalletsPage onClose={() => setPage(null)} />}
      {page === 'categories' && <CategoriesPage onClose={() => setPage(null)} />}
      {page === 'recurring' && <RecurringPage onClose={() => setPage(null)} />}
      {page === 'reports' && <AdvancedReportsPage onClose={() => setPage(null)} />}
      {page === 'security' && <SecurityPinPage onClose={() => setPage(null)} />}
      {page === 'trash' && <TrashAndHistoryPage onClose={() => setPage(null)} />}
      {page === 'bot' && <BotSettingsPage onClose={() => setPage(null)} />}

      {appMenu && (
        <CommandMenuSheet
          onClose={() => setAppMenu(false)}
          go={(dest) => { setAppMenu(false); go(dest); }}
          openQuickAdd={(tp) => { setAppMenu(false); openQuickAdd(tp); }}
          openBatchSlips={() => { setAppMenu(false); setBatchSlips(true); }}
          openProfileStudio={() => { setAppMenu(false); setProfileStudio(true); }}
          openSoundStudio={() => { setAppMenu(false); setSoundStudio(true); }}
          openRunway={() => { setAppMenu(false); setRunwayOpen(true); }}
          openExecutiveBrief={() => { setAppMenu(false); setBriefOpen(true); }}
          openVault={() => { setAppMenu(false); setVaultOpen(true); }}
          openCloudHub={() => { setAppMenu(false); setCloudHubOpen(true); }}
        />
      )}
      {cloudHubOpen && <CloudIntegrationsSheet onClose={() => setCloudHubOpen(false)} />}
      {vaultOpen && <VaultStudioSheet onClose={() => setVaultOpen(false)} />}
      {profileStudio && <ProfileStudioSheet onClose={() => setProfileStudio(false)} />}
      {soundStudio && <SoundStudioSheet onClose={() => setSoundStudio(false)} />}
      {runwayOpen && <RunwayRadarSheet onClose={() => setRunwayOpen(false)} go={go} />}
      {briefOpen && <ExecutiveBriefSheet onClose={() => setBriefOpen(false)} />}
      {search && <SearchSheet onClose={() => setSearch(false)} openTx={openTx} />}
      {notif && <NotificationsSheet onClose={() => setNotif(false)} />}
      {batchSlips && <BatchSlipSheet onClose={() => setBatchSlips(false)} />}
      </Suspense>
      {txView && (
        <TxDetail
          tx={txView}
          onClose={() => setTxView(null)}
          onEdit={() => { setTxForm(txView); setTxView(null); }}
        />
      )}
      {txForm && (
        <TxForm
          initial={txForm.id ? txForm : null}
          defaultType={txForm.defaultType}
          onClose={() => setTxForm(null)}
          onAddWallet={() => setWalletForm(true)}
        />
      )}
      <CeBottomActionSheet isOpen={quickOpen} onClose={() => setQuickOpen(false)} onFullForm={() => { setQuickOpen(false); setTxForm({}); }} />
      {walletForm && <WalletForm onClose={() => setWalletForm(false)} />}
    </div>
  );
}

function SearchSheet({ onClose, openTx }) {
  const { activeTx, categories, wallets } = useStore();
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return activeTx
      .filter((t) => {
        const cat = categories.find((c) => c.id === t.categoryId);
        const w = wallets.find((x) => x.id === t.walletId);
        const toW = t.toWalletId ? wallets.find((x) => x.id === t.toWalletId) : null;
        const ch = channelInfo(t.channel || inferChannelFromWallet(w)).label;
        const merch = resolveTxMerchant(t);
        return [
          t.reference,
          t.note,
          merch?.name,
          merch?.code,
          cat?.name,
          w?.name,
          toW?.name,
          w?.providerCode,
          ch,
          ...(t.tags || []),
          String(t.amount),
          fmtCurrency(t.amount, t.currency),
        ].some((x) => x?.toLowerCase().includes(s));
      })
      .slice(0, 100);
  }, [q, activeTx, categories, wallets]);
  return (
    <Sheet title="ค้นหารายการ" onClose={onClose}>
      <div className="stack">
        <div style={{ position: 'relative' }}>
          <PngIcon name="search" size={19} style={{ position: 'absolute', left: 13, top: 14, opacity: 0.78 }} />
          <input id="search-input" autoFocus placeholder="ค้นหาอ้างอิง โน้ต แท็ก หมวด ช่องทาง หรือยอดเงิน" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 42 }} />
        </div>
        {q && results.length === 0 && <div className="empty">ไม่พบรายการ</div>}
        <div className="list">
          {results.map((t) => <TxRow key={t.id} tx={t} showDate onClick={() => { onClose(); openTx(t); }} />)}
        </div>
      </div>
    </Sheet>
  );
}

function NotificationsSheet({ onClose }) {
  const { notifications, markAllRead, settings } = useStore();
  const close = () => {
    markAllRead();
    onClose();
  };
  return (
    <Sheet title="การแจ้งเตือน" onClose={close}>
      {notifications.length === 0 ? (
        <div className="empty">
          <PngIcon name="bell-off" size={28} />
          ยังไม่มีการแจ้งเตือน
        </div>
      ) : (
        <div className="list">
          {notifications.map((n) => (
            <div key={n.id} className="item" style={{ alignItems: 'flex-start', cursor: 'default' }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, marginTop: 9, background: n.read ? 'transparent' : 'var(--gold)', flexShrink: 0 }} />
              <div className="col grow" style={{ gap: 2 }}>
                <span style={{ fontWeight: 500, color: n.id.endsWith('over') ? '#ff8a95' : 'var(--warn)' }}>{n.title}</span>
                <span className="label">{n.body}</span>
                <span className="label-xs">{dateTimeLabel(n.createdAt, settings.yearFormat)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/** 2026 Signature Bento Command Menu Launcher */
function CommandMenuSheet({ onClose, go, openQuickAdd, openBatchSlips, openProfileStudio, openSoundStudio, openRunway, openExecutiveBrief, openVault, openCloudHub }) {
  const { activeWallets, activeBudgets, activeLifeTasks, settings, updateSettings } = useStore();
  const pendingTasks = activeLifeTasks.filter((t) => t.status !== 'done').length;
  const vaultCount = Array.isArray(settings?.vaultBox?.items) ? settings.vaultBox.items.length : 0;
  const isDark = settings.theme !== 'daylight';
  const soundOn = settings?.soundPrefs?.enabled !== false;

  return (
    <Sheet title="ศูนย์เมนูและคำสั่งด่วน" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        {/* 1. 4-Tile Multi-Category Pastel Quick Action Launchpad */}
        <div className="launchpad-grid">
          <button type="button" className="launchpad-tile lp-mint" onClick={() => openQuickAdd('income')}>
            <Menu26Icon name="act-income" size={46} />
            <span className="lp-title">รายรับ</span>
            <span className="lp-sub">เงินเข้า</span>
          </button>
          <button type="button" className="launchpad-tile lp-rose" onClick={() => openQuickAdd('expense')}>
            <Menu26Icon name="act-expense" size={46} />
            <span className="lp-title">รายจ่าย</span>
            <span className="lp-sub">บันทึกจ่าย</span>
          </button>
          <button type="button" className="launchpad-tile lp-sky" onClick={() => openQuickAdd('transfer')}>
            <Menu26Icon name="act-transfer" size={46} />
            <span className="lp-title">โอนเงิน</span>
            <span className="lp-sub">ย้ายบัญชี</span>
          </button>
          <button type="button" className="launchpad-tile lp-peach" onClick={openBatchSlips}>
            <Menu26Icon name="act-scan" size={46} />
            <span className="lp-title">หลายสลิป</span>
            <span className="lp-sub">AI สแกน</span>
          </button>
        </div>

        {/* Highlighted Vault Banner inside Quick Menu */}
        <button type="button" className="vault-entry-card" onClick={openVault}>
          <Menu26Icon name="menu-vault" size={44} />
          <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 14.5 }}>ตู้เซฟลับ & โปรเจกต์สำคัญ</span>
            <span className="label-xs truncate">เก็บ Seed Phrase 12/24 คำ · API Key · ของสำคัญกันลืม</span>
          </div>
          <span className="menu-hint-pill">{vaultCount > 0 ? `${vaultCount} รายการ` : 'AES-256'}</span>
        </button>

        {/* 2. 2x2 Featured Pastel Bento Feature Cards */}
        <div className="bento-menu-grid">
          <button type="button" className="bento-menu-card bento-tint-mint" onClick={openRunway}>
            <div className="bento-menu-top">
              <Menu26Icon name="menu-runway" size={44} />
              <span className="menu-hint-pill">30 วัน</span>
            </div>
            <div>
              <div className="bento-menu-title">พยากรณ์เงินคงเหลือ</div>
              <div className="bento-menu-sub">เตือนบิลตัดรอบล่วงหน้า</div>
            </div>
          </button>

          <button type="button" className="bento-menu-card bento-tint-sand" onClick={openExecutiveBrief}>
            <div className="bento-menu-top">
              <Menu26Icon name="menu-brief" size={44} />
              <span className="menu-hint-pill">PNG / PDF</span>
            </div>
            <div>
              <div className="bento-menu-title">การ์ดสรุปผู้บริหาร</div>
              <div className="bento-menu-sub">สรุปงบดุล & ชีวิต 1 หน้า</div>
            </div>
          </button>

          <button type="button" className="bento-menu-card bento-tint-sky" onClick={() => go('wallets')}>
            <div className="bento-menu-top">
              <Menu26Icon name="menu-wallets" size={44} />
              <span className="menu-hint-pill">{activeWallets.length} บัญชี</span>
            </div>
            <div>
              <div className="bento-menu-title">บัญชี & วอลเล็ท</div>
              <div className="bento-menu-sub">ธนาคาร · USDT · เงินสด</div>
            </div>
          </button>

          <button type="button" className="bento-menu-card bento-tint-peach" onClick={() => go('life')}>
            <div className="bento-menu-top">
              <Menu26Icon name="menu-life" size={44} />
              <span className="menu-hint-pill">{pendingTasks} งานค้าง</span>
            </div>
            <div>
              <div className="bento-menu-title">จัดการชีวิต</div>
              <div className="bento-menu-sub">โฟกัส · ปฏิทิน · Notion</div>
            </div>
          </button>
        </div>

        {/* 3. Clean Grouped System Shortcuts */}
        <div className="inset-group">
          {openCloudHub && (
            <button type="button" className="inset-row" onClick={openCloudHub}>
              <Menu26Icon name="menu-ai" size={36} />
              <span className="grow" style={{ fontWeight: 600 }}>ศูนย์ AI & Multi-Cloud (Gemini · Firebase · Base44)</span>
              <span className="menu-hint-pill">v35</span>
            </button>
          )}
          <button type="button" className="inset-row" onClick={openProfileStudio}>
            <Menu26Icon name="menu-profile" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>ตกแต่งโปรไฟล์ส่วนตัว (Profile Studio)</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button type="button" className="inset-row" onClick={openSoundStudio}>
            <Menu26Icon name={soundOn ? 'menu-sound' : 'menu-sound-off'} size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>เอฟเฟคเสียง & การสั่นสัมผัส</span>
            <span className="menu-hint-pill">{soundOn ? 'เปิดเสียง' : 'ปิดเสียง'}</span>
          </button>
          <button type="button" className="inset-row" onClick={() => go('goals')}>
            <Menu26Icon name="act-income" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>เป้าหมายเงินออม & ผ่อนชำระ / ลูกหนี้</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('budgets')}>
            <Menu26Icon name="menu-budgets" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>งบประมาณรายเดือน</span>
            <span className="menu-hint-pill">{activeBudgets.length} งบ</span>
          </button>
          <button type="button" className="inset-row" onClick={() => go('reports')}>
            <Menu26Icon name="menu-reports" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>รายงานขั้นสูง (PDF / CSV / JSON)</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('recurring')}>
            <Menu26Icon name="menu-recurring" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>รายการประจำอัตโนมัติ</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('categories')}>
            <Menu26Icon name="menu-categories" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>จัดการหมวดหมู่รายรับ-รายจ่าย</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('bot')}>
            <Menu26Icon name="menu-bot" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>บอทแจ้งเตือน Telegram 24 ชม.</span>
            <PngIcon name="chevron-right" size={16} />
          </button>
          <button
            type="button"
            className="inset-row"
            onClick={() => updateSettings({ theme: isDark ? 'daylight' : 'slate' })}
          >
            <Menu26Icon name="menu-display" size={36} />
            <span className="grow" style={{ fontWeight: 500 }}>โหมดสีการแสดงผล</span>
            <span className="menu-hint-pill">{isDark ? 'Sovereign Night' : 'Banknote Paper'}</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
