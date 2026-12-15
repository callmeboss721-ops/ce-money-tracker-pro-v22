import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import {
  scopeBalance,
  walletBalance,
  walletBalanceTHB,
  periodTotals,
  stepAnchor,
  periodNavigatorLabel,
  last7DaysExpense,
  inPeriod,
  txTHB,
} from '../lib/calc';
import { fmtTHB, fmtCurrency, HIDDEN, TH_DAYS, round2 } from '../lib/format';
import {
  CategoryIcon,
  ExecutiveWalletCard,
  EmptyVisual,
  PngIcon,
  Menu26Icon,
  useUi,
} from '../components/ui';
import { ProfileAvatar, resolveUserProfile, getThaiTimeGreeting } from '../components/ProfileStudio';
import { QuickCommandBar } from '../components/ExecutiveSuites';
import { VaultQuickBanner } from '../components/VaultStudio';
import { compute30DayRunway } from '../lib/runwayCalc';
import NetWorthTrend from '../components/NetWorthTrend';
import SovereignPassbookHero from '../components/SovereignPassbookHero';
import { TxRow } from './Transactions';
import { computeHabitStreak } from './LifeOS';

const PERIODS = [
  { id: 'day', label: 'วันนี้' },
  { id: 'week', label: 'สัปดาห์' },
  { id: 'month', label: 'เดือน' },
];

export default function Overview({
  go,
  openSearch,
  openNotifications,
  openTx,
  openQuickAdd,
  openBatchSlips,
  openAppMenu,
  openProfileStudio,
  openRunway,
  openExecutiveBrief,
  openVault,
  openCloudHub,
}) {
  const {
    serverUser,
    activeWallets,
    activeBudgets,
    activeRecurring,
    transactions,
    activeTx,
    categories,
    notifications,
    settings,
    usdtRate,
    fxMap,
    updateSettings,
    activeLifeTasks,
    activeLifeHabits,
    saveLifeTask,
    completeTaskWithTx,
  } = useStore();
  const { toast } = useUi();
  const [period, setPeriod] = useState('month');
  const [anchor, setAnchor] = useState(() => new Date());

  const hide = settings.hideBalance;
  const isDark = settings.theme !== 'daylight';
  const unread = notifications.filter((n) => !n.read).length;
  const userProfile = useMemo(() => resolveUserProfile(settings, serverUser), [settings, serverUser]);
  const greeting = getThaiTimeGreeting();

  const toggleTheme = () => {
    const next = isDark ? 'daylight' : 'slate';
    updateSettings({ theme: next });
    toast(
      next === 'daylight'
        ? 'สลับเป็นโหมด Banknote Paper (สว่าง)'
        : 'สลับเป็นโหมด Sovereign Night (มืด)',
    );
  };

  const totalWalletTHB = scopeBalance(activeWallets, transactions, null, fxMap);
  const thisMonthTotals = useMemo(() => periodTotals(activeTx, 'month', new Date(), fxMap), [activeTx, fxMap]);
  const week7 = useMemo(() => last7DaysExpense(activeTx, anchor, fxMap), [activeTx, anchor, fxMap]);

  // Executive Financial Pulse: Daily Safe-to-Spend & Net Savings Rate
  const pulse = useMemo(() => {
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
    const budgetSum = (activeBudgets || []).reduce((s, b) => s + Number(b.amount || 0), 0);
    const monthlyCap = Number(settings?.monthlySpendTarget) > 0 ? Number(settings.monthlySpendTarget) : budgetSum;
    const remainingMonthBudget = monthlyCap > 0 ? monthlyCap - thisMonthTotals.expense : null;
    const safePerDay = remainingMonthBudget != null ? Math.max(0, Math.round(remainingMonthBudget / daysLeft)) : null;
    const usedPctRaw = monthlyCap > 0 ? Math.round((thisMonthTotals.expense / monthlyCap) * 100) : 0;
    const usedPctClamped = Math.max(0, Math.min(100, usedPctRaw));
    const remainPctClamped = monthlyCap > 0 ? Math.max(0, Math.min(100, 100 - usedPctRaw)) : 100;
    const savingsRate =
      thisMonthTotals.income > 0
        ? Math.round(((thisMonthTotals.income - thisMonthTotals.expense) / thisMonthTotals.income) * 100)
        : null;
    return {
      monthlyCap,
      safePerDay,
      remainingMonthBudget,
      daysLeft,
      savingsRate,
      usedPctRaw,
      usedPctClamped,
      remainPctClamped,
    };
  }, [activeBudgets, settings?.monthlySpendTarget, thisMonthTotals]);

  const runway = useMemo(
    () =>
      compute30DayRunway({
        wallets: activeWallets,
        transactions,
        recurring: activeRecurring,
        lifeTasks: activeLifeTasks,
        categories,
        usdtRate,
        fxRates: settings?.fxRates || {},
      }),
    [activeWallets, transactions, activeRecurring, activeLifeTasks, categories, usdtRate, settings?.fxRates],
  );

  const periodCats = useMemo(() => {
    const map = new Map();
    for (const t of activeTx) {
      if (t.type !== 'expense' || !inPeriod(t, period, anchor)) continue;
      const valThb = txTHB(t, fxMap);
      if (valThb <= 0) continue;
      map.set(t.categoryId, (map.get(t.categoryId) || 0) + valThb);
    }
    const rows = [...map.entries()]
      .map(([id, val]) => ({ cat: categories.find((c) => c.id === id), val: round2(val) }))
      .sort((a, b) => b.val - a.val);
    const sum = rows.reduce((s, r) => s + r.val, 0);
    return { rows, sum };
  }, [activeTx, period, anchor, fxMap, categories]);

  const maxBar = Math.max(1, ...week7.days.map((d) => d.expense));
  const avg7 = round2(week7.total / 7);
  const todayName = TH_DAYS[new Date().getDay()];

  const todayYmd = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const pendingLifeTasks = useMemo(
    () =>
      activeLifeTasks
        .filter((t) => t.status !== 'done')
        .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'))
        .slice(0, 3),
    [activeLifeTasks],
  );
  const habitsDoneToday = useMemo(
    () => activeLifeHabits.filter((h) => (h.completedDates || []).includes(todayYmd)).length,
    [activeLifeHabits, todayYmd],
  );
  const bestStreak = useMemo(
    () => activeLifeHabits.reduce((mx, h) => Math.max(mx, computeHabitStreak(h.completedDates)), 0),
    [activeLifeHabits],
  );

  return (
    <main className="screen stack" style={{ gap: 15 }}>
      {/* Personalized Profile Header + Soft-Frosted 3D Pill Micro-Keys */}
      <header className="between" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
          <ProfileAvatar profile={userProfile} size={42} onClick={openProfileStudio} />
          <button
            id="btn-header-profile"
            type="button"
            onClick={openProfileStudio}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              textAlign: 'left',
              cursor: 'pointer',
              minWidth: 0,
              flex: 1,
            }}
          >
            <div className="truncate" style={{ fontWeight: 700, fontSize: 15.5, color: 'var(--ink)', lineHeight: 1.22 }}>
              {userProfile.displayName}
            </div>
            <div className="label-xs truncate" style={{ fontSize: 11.5 }}>
              {greeting} · {todayName}
            </div>
          </button>
        </div>
        <div className="row" style={{ gap: 5, flexShrink: 0 }}>
          {openAppMenu && (
            <button id="btn-app-menu" type="button" className="icon-btn hdr-3d" onClick={openAppMenu} title="ศูนย์เมนูและคำสั่งด่วน" aria-label="เปิดศูนย์เมนู">
              <Menu26Icon name="hdr-menu" size={39} />
            </button>
          )}
          <button
            id="btn-theme-cycle"
            type="button"
            className="icon-btn hdr-3d"
            onClick={toggleTheme}
            title={isDark ? 'สลับเป็นโหมด Banknote Paper (สว่าง)' : 'สลับเป็นโหมด Sovereign Night (มืด)'}
            aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
          >
            <Menu26Icon name={isDark ? 'hdr-sun' : 'hdr-moon'} size={39} />
          </button>
          <button id="btn-search" type="button" className="icon-btn hdr-3d" onClick={openSearch} aria-label="ค้นหา">
            <Menu26Icon name="hdr-search" size={39} />
          </button>
          <button id="btn-bell" type="button" className="icon-btn hdr-3d" onClick={openNotifications} aria-label={`การแจ้งเตือน ${unread} รายการที่ยังไม่อ่าน`}>
            <Menu26Icon name="hdr-bell" size={39} />
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
        </div>
      </header>

      {/* Consolidated Sovereign Passbook Spine (Safe-to-Spend + 3-Col Tabular Strip + 30-Day Liquidity Runway Scrubber + Monthly Ceiling + Unified Action Strip) */}
      <SovereignPassbookHero
        totalNetWorthTHB={totalWalletTHB}
        monthTotals={thisMonthTotals}
        budgetStats={pulse}
        forecast30d={runway}
        activeBudgetsCount={activeBudgets.length}
        hideBalance={hide}
        usdtRate={usdtRate}
        onToggleHide={() => updateSettings({ hideBalance: !hide })}
        onQuickAdd={openQuickAdd}
        onOpenBatchSlips={openBatchSlips}
        onOpenProfileStudio={openProfileStudio}
        onOpenRunway={openRunway}
        onOpenBrief={openExecutiveBrief}
        onOpenBudgets={() => go('budgets')}
        onOpenCloudHub={openCloudHub}
      />

      {/* Smart AI Assistant Natural Prompt Bar + 1-Tap Prompt Chips */}
      <QuickCommandBar onOpenAi={openCloudHub} onOpenBatchSlips={openBatchSlips} />

      {/* Encrypted Secret Vault & Important Projects Quick Entry */}
      {openVault && <VaultQuickBanner onOpen={openVault} />}

      {/* Horizontal Modern Account Deck (Zero Outer Card Wrapper — No Nested Boxes!) */}
      <section className="inset-section">
        <div className="inset-header">
          <h2 className="h2">บัญชีและวอลเล็ท</h2>
          <button id="link-wallets" className="link" onClick={() => go('wallets')}>
            จัดการบัญชี <PngIcon name="chevron-right" size={15} />
          </button>
        </div>
        <div className="exec-deck" role="region" aria-label="การ์ดบัญชีและวอลเล็ท">
          {activeWallets.map((w) => {
            const b = walletBalance(w, transactions, null, fxMap);
            const bThb = walletBalanceTHB(w, transactions, fxMap);
            return (
              <ExecutiveWalletCard
                key={w.id}
                wallet={w}
                balance={b}
                balanceThb={bThb}
                hide={hide}
                onClick={() => go('wallets')}
              />
            );
          })}
        </div>
      </section>

      {/* Today's Life Focus (Clean Grouped Inset Section) */}
      <section className="inset-section">
        <div className="inset-header">
          <div className="row" style={{ gap: 8 }}>
            <h2 className="h2">สิ่งที่ต้องทำ & กิจวัตร</h2>
            {activeLifeHabits.length > 0 && (
              <span className="pct-badge" style={{ background: 'var(--income-soft)', color: 'var(--income)' }}>
                {habitsDoneToday}/{activeLifeHabits.length}
                {bestStreak > 0 && (
                  <>
                    {' '}
                    <PngIcon name="flame-orange" size={12} /> {bestStreak}
                  </>
                )}
              </span>
            )}
          </div>
          <button id="link-life-os" className="link" onClick={() => go('life')}>
            เปิดจัดการชีวิต <PngIcon name="chevron-right" size={15} />
          </button>
        </div>

        <div className="inset-group">
          {pendingLifeTasks.length === 0 ? (
            <button type="button" className="inset-row between" onClick={() => go('life')}>
              <span className="label" style={{ fontSize: 13.5 }}>เพิ่มสิ่งที่ต้องทำ บิลรอจ่าย หรือซิงก์ปฏิทิน / Notion</span>
              <PngIcon name="plus" size={17} />
            </button>
          ) : (
            pendingLifeTasks.map((t) => {
              const ltx = t.linkedTx?.enabled && t.linkedTx?.amount > 0 && !t.linkedTxId ? t.linkedTx : null;
              return (
                <div key={t.id} className="inset-row between">
                  <button
                    type="button"
                    className="row grow"
                    style={{ gap: 10, minWidth: 0, textAlign: 'left' }}
                    onClick={async () => {
                      await saveLifeTask({ ...t, status: 'done' });
                      toast('ทำเครื่องหมายเสร็จแล้ว');
                    }}
                  >
                    <PngIcon name="circle-outline" size={19} />
                    <div className="col" style={{ gap: 0, minWidth: 0 }}>
                      <span className="truncate" style={{ fontSize: 14.5, fontWeight: 500 }}>{t.title}</span>
                      {t.dueDate && (
                        <span className="label-xs num">
                          {t.dueDate === todayYmd ? 'ครบกำหนดวันนี้' : t.dueDate}
                          {t.dueTime ? ` · ${t.dueTime}` : ''}
                        </span>
                      )}
                    </div>
                  </button>
                  {ltx && (
                    <button
                      type="button"
                      className="slip-pill"
                      onClick={async () => {
                        await completeTaskWithTx(t.id);
                        toast(`ลงบัญชี ${fmtCurrency(ltx.amount, ltx.currency || 'THB')} แล้ว`);
                      }}
                    >
                      <PngIcon name="zap-gold" size={13} /> {fmtCurrency(ltx.amount, ltx.currency || 'THB')}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* v22 Net-Worth Trend from Neon Daily Snapshots */}
      <NetWorthTrend hide={hide} />

      {/* Interactive 7-Day Trend + Category Top Breakdown */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="between">
          <div className="col" style={{ gap: 1 }}>
            <h2 className="h2">แนวโน้มรายจ่าย 7 วัน</h2>
            <span className="label-xs">เฉลี่ยวันละ {hide ? '••••' : fmtTHB(avg7)}</span>
          </div>
          <span className="num-md expense">{hide ? '••••' : fmtTHB(week7.total)}</span>
        </div>
        <div className="capsule-chart" role="img" aria-label="กราฟรายจ่าย 7 วันล่าสุด">
          {week7.days.map((d) => {
            const hPct = d.expense > 0 ? Math.max(16, Math.round((d.expense / maxBar) * 88)) : 10;
            return (
              <button
                key={d.key}
                type="button"
                className="cap-col"
                title={`${d.label}: ${fmtTHB(d.expense)}`}
                onClick={() => {
                  setPeriod('day');
                  setAnchor(d.date);
                }}
              >
                <span className={`cap-bar ${d.isAnchor ? 'active' : ''}`} style={{ height: `${hPct}px` }} />
                <span className="label-xs" style={{ color: d.isAnchor ? 'var(--accent)' : 'var(--text-3)', fontWeight: d.isAnchor ? 600 : 400 }}>
                  {d.label}
                </span>
              </button>
            );
          })}
        </div>

        {periodCats.rows.length > 0 && (
          <div className="list" style={{ paddingTop: 6, borderTop: '1px solid var(--line-2)' }}>
            {periodCats.rows.slice(0, 4).map((r, idx) => {
              const pct = periodCats.sum > 0 ? Math.round((r.val / periodCats.sum) * 100) : 0;
              return (
                <div key={idx} className="item" style={{ cursor: 'default', minHeight: 50 }}>
                  <CategoryIcon cat={r.cat} size={36} />
                  <div className="col grow" style={{ gap: 5 }}>
                    <div className="between">
                      <span className="truncate" style={{ fontWeight: 500, fontSize: 14 }}>{r.cat?.name || 'อื่นๆ'}</span>
                      <span className="num-md" style={{ fontSize: 14.5 }}>
                        {hide ? '••••' : fmtTHB(r.val)}{' '}
                        <span className="label-xs num">({pct}%)</span>
                      </span>
                    </div>
                    <div className="progress" style={{ height: 6 }}>
                      <i style={{ width: `${pct}%`, background: r.cat?.color || 'var(--accent)' }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Transactions (Clean Inset Group) */}
      <section className="inset-section">
        <div className="inset-header">
          <h2 className="h2">รายการล่าสุด</h2>
          <button className="link" onClick={() => go('transactions')}>
            ดูทั้งหมด <PngIcon name="chevron-right" size={15} />
          </button>
        </div>
        {activeTx.length === 0 ? (
          <EmptyVisual
            compact
            kind="ledger"
            title="ยังไม่มีรายการธุรกรรม"
            subtitle="แตะปุ่ม + ด้านล่าง หรือนำเข้าสลิปเพื่อให้ระบบลงบัญชีอัตโนมัติ"
          />
        ) : (
          <div className="inset-group">
            {activeTx.slice(0, 5).map((t) => (
              <TxRow key={t.id} tx={t} showDate onClick={() => openTx(t)} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
