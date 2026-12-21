import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './lib/store';
import { fmtCurrency, dateTimeLabel } from './lib/format';
import { channelInfo, inferChannelFromWallet } from './lib/channels';
import { resolveTxMerchant } from './lib/merchants';
import { sfx } from './lib/soundFx';
import { countToday } from './lib/appointments';
import { Sheet, PngIcon, Menu26Icon } from './components/ui';
import { TxForm, TxDetail, WalletForm } from './components/forms';
import Today from './screens/Today';
import Transactions, { TxRow } from './screens/Transactions';
import Appointments from './screens/Appointments';
import Vault from './screens/Vault';
import Reports from './screens/Reports';
import QuickAddSheet from './components/QuickAddSheet';
import CeLoader from './components/CeLoader';
import BudgetSheet from './components/BudgetSheet';
import AutoRulesSheet from './components/AutoRulesSheet';
const BatchSlipSheet = lazy(() => import('./components/BatchSlipSheet'));
const ProfileStudioSheet = lazy(() => import('./components/ProfileStudio').then((m) => ({ default: m.ProfileStudioSheet })));
const SoundStudioSheet = lazy(() => import('./components/ProfileStudio').then((m) => ({ default: m.SoundStudioSheet })));
const RunwayRadarSheet = lazy(() => import('./components/ExecutiveSuites').then((m) => ({ default: m.RunwayRadarSheet })));
const ExecutiveBriefSheet = lazy(() => import('./components/ExecutiveSuites').then((m) => ({ default: m.ExecutiveBriefSheet })));
const CloudIntegrationsSheet = lazy(() => import('./components/CloudIntegrationsSheet'));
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
  { id: 'today', label: 'วันนี้', icon: 'nav-overview-chart' },
  { id: 'transactions', label: 'รายการ', icon: 'nav-portfolio-emerald' },
  { id: 'appointments', label: 'นัดหมาย', icon: 'act-calendar' },
  { id: 'vault', label: 'เซฟ', icon: 'onboard-vault-biometric' },
  { id: 'reports', label: 'รายงาน', icon: 'stat-cashflow-bars' },
];

const OVERLAY_PAGES = new Set(['wallets', 'categories', 'recurring', 'reports', 'security', 'trash', 'bot']);

export default function App() {
  const { ready, authError, hasPin, pinUnlocked, reload, activeLifeTasks, notifications } = useStore();
  const [tab, setTab] = useState('today');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['today']));
  const scrollPosRef = useRef({ today: 0 });
  const [page, setPage] = useState(null);
  const [legacy, setLegacy] = useState(null);
  const [txForm, setTxForm] = useState(null);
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
  const [cloudHubOpen, setCloudHubOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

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

  const appointmentsBadge = useMemo(() => countToday(activeLifeTasks), [activeLifeTasks]);
  const unreadNotifBadge = useMemo(() => (notifications || []).filter((n) => !n.read).length, [notifications]);

  useEffect(() => {
    const onPointerClick = (e) => {
      const btn = e.target?.closest?.('.nav-item, .nt-fab-plus, .c-btn, .c-row, .c-icon-btn, .seg button, .inset-row');
      if (btn) sfx.tap();
    };
    document.addEventListener('click', onPointerClick, { passive: true });
    return () => document.removeEventListener('click', onPointerClick);
  }, []);

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
          <CeLoader tier="hard" />
          <span className="en gold" style={{ letterSpacing: '0.16em', fontWeight: 700 }}>CE MONEY TRACKER</span>
        </div>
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

  const LEGACY_SCREENS = { life: 'จัดการชีวิต', summary: 'บัญชี & เป้าหมาย', goals: 'เป้าหมาย & หนี้สิน', account: 'เมนูเดิม' };

  const go = (where) => {
    if (OVERLAY_PAGES.has(where)) setPage(where);
    else if (where === 'budgets') setBudgetOpen(true);
    else if (LEGACY_SCREENS[where]) setLegacy(where);
    else if (TABS.some((t) => t.id === where)) switchTab(where);
  };

  const openTx = (t) => setTxView(t);
  const openQuickAdd = (defaultType) => {
    sfx.sheetOpen();
    setQuickAdd({ defaultType: defaultType === 'income' ? 'income' : 'expense' });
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
    openVault: () => switchTab('vault'),
    openCloudHub: () => { sfx.sheetOpen(); setCloudHubOpen(true); },
    openBudget: () => setBudgetOpen(true),
  };

  const renderTab = (t) => {
    const isOn = tab === t.id;
    const badgeCount = t.id === 'appointments' ? appointmentsBadge : 0;
    return (
      <button
        key={t.id}
        id={`nav-${t.id}`}
        type="button"
        className={`nav-item ${isOn ? 'on' : ''}`}
        onClick={() => switchTab(t.id)}
        aria-current={isOn ? 'page' : undefined}
      >
        <span className="nt-tab-ic-wrap">
          <Menu26Icon name={t.icon} size={isOn ? 27 : 22} />
          {badgeCount > 0 && (
            <span className="nt-tab-badge" aria-label={`${badgeCount} รายการวันนี้`}>
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </span>
        <span>{t.label}</span>
      </button>
    );
  };

  return (
    <div className="app">
      {visitedTabs.has('today') && (
        <div className={tab === 'today' ? '' : 'tab-pane-hidden'}>
          <Today
            {...common}
            openMenu={common.openAppMenu}
            onQuickAdd={common.openQuickAdd}
            onOpenBudget={() => setBudgetOpen(true)}
          />
        </div>
      )}
      {visitedTabs.has('transactions') && (
        <div className={tab === 'transactions' ? '' : 'tab-pane-hidden'}>
          <Transactions {...common} />
        </div>
      )}
      {visitedTabs.has('appointments') && (
        <div className={tab === 'appointments' ? '' : 'tab-pane-hidden'}>
          <Appointments {...common} />
        </div>
      )}
      {visitedTabs.has('vault') && (
        <div className={tab === 'vault' ? '' : 'tab-pane-hidden'}>
          <Vault {...common} />
        </div>
      )}
      {visitedTabs.has('reports') && (
        <div className={tab === 'reports' ? '' : 'tab-pane-hidden'}>
          <Reports {...common} />
        </div>
      )}

      <nav className="nav nt-tabbar nt-tabbar--fab" aria-label="เมนูหลัก">
        {TABS.slice(0, 2).map(renderTab)}
        <button
          id="nav-plus"
          type="button"
          className="nav-fab"
          onClick={() => openQuickAdd('expense')}
          aria-label="บันทึกด่วน"
          title="บันทึกด่วน"
        >
          <i /><i />
        </button>
        {TABS.slice(2).map(renderTab)}
      </nav>

      <Suspense fallback={null}>
        {page === 'wallets' && <WalletsPage onClose={() => setPage(null)} />}
        {page === 'categories' && <CategoriesPage onClose={() => setPage(null)} />}
        {page === 'recurring' && <RecurringPage onClose={() => setPage(null)} />}
        {page === 'reports' && <AdvancedReportsPage onClose={() => setPage(null)} />}
        {page === 'security' && <SecurityPinPage onClose={() => setPage(null)} />}
        {page === 'trash' && <TrashAndHistoryPage onClose={() => setPage(null)} />}
        {page === 'bot' && <BotSettingsPage onClose={() => setPage(null)} />}

        {legacy && (
          <div className="legacy-overlay">
            <div className="legacy-bar">
              <button type="button" className="c-icon-btn" onClick={() => setLegacy(null)} aria-label="ย้อนกลับ">
                <PngIcon name="chevron-left" size={18} />
              </button>
              <span className="c-row-title">{LEGACY_SCREENS[legacy]}</span>
            </div>
            <div>
              {legacy === 'life' && <LifeOS {...common} />}
              {legacy === 'summary' && <Summary defaultView="summary" {...common} />}
              {legacy === 'goals' && <Summary defaultView="goals" {...common} />}
              {legacy === 'account' && <Account {...common} />}
            </div>
          </div>
        )}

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
            openCloudHub={() => { setAppMenu(false); setCloudHubOpen(true); }}
            openRules={() => { setAppMenu(false); setRulesOpen(true); }}
            openSearch={() => { setAppMenu(false); setSearch(true); }}
          />
        )}
        {cloudHubOpen && <CloudIntegrationsSheet onClose={() => setCloudHubOpen(false)} />}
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
      {quickAdd && (
        <QuickAddSheet
          defaultType={quickAdd.defaultType}
          onClose={() => setQuickAdd(null)}
          onOpenRules={() => setRulesOpen(true)}
          onFullForm={() => { const type = quickAdd.defaultType; setQuickAdd(null); setTxForm({ defaultType: type }); }}
        />
      )}
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {rulesOpen && <AutoRulesSheet onClose={() => setRulesOpen(false)} />}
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
          <input id="search-input" autoFocus placeholder="ค้นหาโน้ต หมวด ยอดเงิน" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 42 }} />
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

/** Grouped shortcuts for everything that is not one of the five main tabs. */
function CommandMenuSheet({ onClose, go, openQuickAdd, openBatchSlips, openProfileStudio, openSoundStudio, openRunway, openExecutiveBrief, openCloudHub, openRules, openSearch }) {
  const { activeWallets, activeBudgets, activeLifeTasks, settings, updateSettings } = useStore();
  const pendingTasks = activeLifeTasks.filter((t) => t.status !== 'done').length;
  const isDark = settings.theme !== 'daylight';
  const soundOn = settings?.soundPrefs?.enabled !== false;

  return (
    <Sheet title="เมนู" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="c-split">
          <button type="button" className="c-btn c-btn-primary" onClick={() => openQuickAdd('expense')}>
            − รายจ่าย
          </button>
          <button type="button" className="c-btn c-btn-soft" onClick={() => openQuickAdd('income')}>
            + รายรับ
          </button>
        </div>

        <div className="inset-group">
          <button type="button" className="inset-row" onClick={() => go('wallets')}>
            <Menu26Icon name="menu-wallets" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>บัญชี & วอลเล็ท</span>
            <span className="c-pill">{activeWallets.length}</span>
          </button>
          <button type="button" className="inset-row" onClick={() => go('budgets')}>
            <Menu26Icon name="menu-budgets" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>งบรายเดือน</span>
            <span className="c-pill">{activeBudgets.length}</span>
          </button>
          <button type="button" className="inset-row" onClick={() => go('categories')}>
            <Menu26Icon name="cat-misc-box" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>หมวดหมู่</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openRules}>
            <Menu26Icon name="act-bolt-fast" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>กฎจัดหมวดอัตโนมัติ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('recurring')}>
            <Menu26Icon name="menu-recurring" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>รายการประจำ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('reports')}>
            <Menu26Icon name="stat-cashflow-bars" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>รายงานขั้นสูง (PDF / CSV)</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openSearch}>
            <Menu26Icon name="hdr-search" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>ค้นหารายการ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openBatchSlips}>
            <Menu26Icon name="act-scan-slip" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>สแกนสลิป</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
        </div>

        <div className="inset-group">
          <button type="button" className="inset-row" onClick={() => go('life')}>
            <Menu26Icon name="menu-life" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>สิ่งที่ต้องทำ & กิจวัตร</span>
            <span className="c-pill">{pendingTasks}</span>
          </button>
          <button type="button" className="inset-row" onClick={() => go('goals')}>
            <Menu26Icon name="badge-goal-diamond" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>เป้าหมาย & หนี้สิน</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openRunway}>
            <Menu26Icon name="nav-overview-chart" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>พยากรณ์เงินคงเหลือ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openExecutiveBrief}>
            <Menu26Icon name="stat-budget-ring" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>การ์ดสรุปผู้บริหาร</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
        </div>

        <div className="inset-group">
          <button type="button" className="inset-row" onClick={() => go('bot')}>
            <Menu26Icon name="act-cloud-sync" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>บอท Telegram & สรุปอัตโนมัติ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('security')}>
            <Menu26Icon name="menu-security" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>PIN ล็อกแอป</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={() => go('trash')}>
            <Menu26Icon name="cat-misc-pearl" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>ถังขยะ & ประวัติ</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          {openCloudHub && (
            <button type="button" className="inset-row" onClick={openCloudHub}>
              <Menu26Icon name="menu-ai" size={34} />
              <span className="grow" style={{ fontWeight: 500 }}>AI & Cloud สำรองข้อมูล</span>
              <PngIcon name="chevron-right" size={15} />
            </button>
          )}
          <button type="button" className="inset-row" onClick={openProfileStudio}>
            <Menu26Icon name="menu-profile" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>โปรไฟล์</span>
            <PngIcon name="chevron-right" size={15} />
          </button>
          <button type="button" className="inset-row" onClick={openSoundStudio}>
            <Menu26Icon name={soundOn ? 'menu-sound' : 'menu-sound-off'} size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>เสียง & การสั่น</span>
            <span className="c-pill">{soundOn ? 'เปิด' : 'ปิด'}</span>
          </button>
          <button type="button" className="inset-row" onClick={() => updateSettings({ theme: isDark ? 'daylight' : 'slate' })}>
            <Menu26Icon name="menu-display" size={34} />
            <span className="grow" style={{ fontWeight: 500 }}>ธีม</span>
            <span className="c-pill">{isDark ? 'มืด' : 'สว่าง'}</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
