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
  const yf = settings.yearFormat;
  const isDark = settings.theme === 'slate';
  const unread = notifications.filter((n) => !n.read).length;
  const userProfile = useMemo(() => resolveUserProfile(settings, serverUser), [settings, serverUser]);
  const greeting = getThaiTimeGreeting();
  const activeHeroStyle = ['navy', 'azure', 'crypto', 'classic'].includes(settings.heroStyle)
    ? settings.heroStyle
    : isDark
      ? 'crypto'
      : 'classic';
  const isThemedHero = activeHeroStyle !== 'classic';

  const selectHeroStyle = (styleId, labelTh) => {
    updateSettings({ heroStyle: styleId });
    toast(`เปลี่ยนดีไซน์การ์ดหลักเป็น ${labelTh}`);
  };

  const toggleTheme = () => {
    const next = isDark ? 'daylight' : 'slate';
    updateSettings({ theme: next });
    toast(next === 'daylight' ? 'สลับเป็นโหมดสว่างสบายตา (Daylight)' : 'สลับเป็นโหมดมืดนุ่มตา (Slate Dark)');
  };

  const totalWalletTHB = scopeBalance(activeWallets, transactions, null, fxMap);
  const pTotals = useMemo(() => periodTotals(activeTx, period, anchor, fxMap), [activeTx, period, anchor, fxMap]);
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

  // Portfolio Allocation Breakdown for Azure & Crypto Reference Hero Skins
  const portfolioAlloc = useMemo(() => {
    let bankThb = 0;
    let cryptoThb = 0;
    let ewalletThb = 0;
    for (const w of activeWallets) {
      const bal = Math.max(0, walletBalanceTHB(w, transactions, fxMap));
      if (w.group === 'crypto' || ['USDT', 'USDC', 'BTC', 'ETH', 'SOL', 'BNB'].includes(w.currency)) cryptoThb += bal;
      else if (w.group === 'ewallet') ewalletThb += bal;
      else bankThb += bal;
    }
    const posSum = bankThb + cryptoThb + ewalletThb;
    if (posSum <= 0) return { bankPct: 100, cryptoPct: 0, ewalletPct: 0 };
    const bankPct = Math.round((bankThb / posSum) * 100);
    const cryptoPct = Math.round((cryptoThb / posSum) * 100);
    const ewalletPct = Math.max(0, 100 - bankPct - cryptoPct);
    return { bankPct, cryptoPct, ewalletPct };
  }, [activeWallets, transactions, fxMap]);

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
  const periodBadge = PERIODS.find((p) => p.id === period)?.label || '';

  // Cashflow visual ratio (Income vs Expense)
  const flowSum = pTotals.income + pTotals.expense;
  const incPct = flowSum > 0 ? Math.max(6, Math.round((pTotals.income / flowSum) * 100)) : 50;
  const expPct = flowSum > 0 ? Math.max(6, 100 - incPct) : 50;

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

  // SVG Ring circumferences: r=22 -> 138.23 (56x56 Tracker ring), r=17 -> 106.81 (44x44 Mint ring)
  const indigoCircumference = 138.23;
  const indigoOffset = indigoCircumference * (1 - (pulse.monthlyCap > 0 ? pulse.usedPctClamped : 35) / 100);
  const mintCircumference = 106.81;
  const mintOffset = mintCircumference * (1 - (pulse.monthlyCap > 0 ? pulse.remainPctClamped : 75) / 100);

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
            title={isDark ? 'สลับเป็นโหมดสว่าง (Daylight)' : 'สลับเป็นโหมดมืด (Slate Dark)'}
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

      {/* Dribbble v28 Soft Pastel Bento Grid + 4-Skin Switchable Portfolio Hero */}
      <section className="nt-bento" aria-label="ตารางเบนโตะภาพรวมการเงิน">
        {/* Compartment 1: Pastel Cloud (Default) + Navy / Azure / Crypto Switchable Hero Card */}
        <div
          id="hero-balance-card"
          data-hero-skin={activeHeroStyle}
          className={`bento-tile bento-hero hero-focal ${isThemedHero ? `hero-themed hero-${activeHeroStyle}` : ''}`}
        >
          <div className="between" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="label" style={{ fontWeight: 600 }}>
              {activeHeroStyle === 'azure'
                ? 'มูลค่าพอร์ตทรัพย์สินรวม'
                : activeHeroStyle === 'crypto'
                  ? 'CE X-Wallet & สินทรัพย์ดิจิทัล'
                  : 'ทรัพย์สินสุทธิรวมทุกบัญชี'}
            </span>
            <div className="row" style={{ gap: 4 }}>
              <div className="hero-skin-pills" role="group" aria-label="เปลี่ยนสไตล์การ์ดหลัก">
                {[
                  { id: 'classic', label: 'Pastel', th: 'Soft Pastel Cloud' },
                  { id: 'navy', label: 'Navy', th: 'Navy Banking' },
                  { id: 'azure', label: 'Azure', th: 'Azure Portfolio' },
                  { id: 'crypto', label: 'Crypto', th: 'Dark X-Wallet' },
                ].map((sk) => (
                  <button
                    key={sk.id}
                    id={`btn-hero-skin-${sk.id}`}
                    type="button"
                    className={`hero-skin-pill ${activeHeroStyle === sk.id ? 'on' : ''}`}
                    onClick={() => selectHeroStyle(sk.id, sk.th)}
                    aria-pressed={activeHeroStyle === sk.id}
                  >
                    {sk.label}
                  </button>
                ))}
              </div>
              <button
                id="btn-eye"
                className="icon-btn plain"
                style={{ width: 30, height: 30 }}
                onClick={() => updateSettings({ hideBalance: !hide })}
                aria-label={hide ? 'แสดงยอด' : 'ซ่อนยอด'}
              >
                <PngIcon name={hide ? 'eye-off' : 'eye'} size={17} />
              </button>
            </div>
          </div>

          <div className="col" style={{ gap: 6 }}>
            <div id="total-wallet-balance" className="num-xl" style={{ marginTop: -4 }}>
              {hide ? HIDDEN : fmtTHB(totalWalletTHB)}
            </div>

            {(activeHeroStyle === 'azure' || activeHeroStyle === 'classic') && (
              <div className={`hero-delta-pill ${pTotals.net < 0 ? 'neg' : ''}`}>
                <span>{pTotals.net >= 0 ? '▲' : '▼'}</span>
                <span>
                  {hide ? '••••' : `${pTotals.net >= 0 ? '+' : '-'}${fmtTHB(Math.abs(pTotals.net))}`} ({periodBadge})
                </span>
              </div>
            )}
          </div>

          {(activeHeroStyle === 'azure' || activeHeroStyle === 'crypto' || activeHeroStyle === 'classic') && (
            <div className="hero-alloc-strip" aria-label="สัดส่วนพอร์ตทรัพย์สิน">
              <span>
                <i className="hero-alloc-dot" style={{ background: '#38bdf8' }} />
                ธนาคาร/เงินสด {portfolioAlloc.bankPct}%
              </span>
              <span>
                <i className="hero-alloc-dot" style={{ background: '#14b8a6' }} />
                คริปโต {portfolioAlloc.cryptoPct}%
              </span>
              <span>
                <i className="hero-alloc-dot" style={{ background: '#f59e0b' }} />
                วอลเล็ท {portfolioAlloc.ewalletPct}%
              </span>
            </div>
          )}

          <div className="period-bar" style={{ paddingTop: 2 }}>
            <div className="period-seg" role="tablist" aria-label="เลือกช่วงเวลา" style={{ flex: 1 }}>
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  id={`ov-period-${p.id}`}
                  role="tab"
                  aria-selected={period === p.id}
                  className={period === p.id ? 'on' : ''}
                  onClick={() => {
                    setPeriod(p.id);
                    setAnchor(new Date());
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="period-stepper">
              <button className="icon-btn plain" style={{ width: 28, height: 28 }} onClick={() => setAnchor((a) => stepAnchor(period, a, -1))} aria-label="ย้อนกลับ">
                <PngIcon name="chevron-left" size={16} />
              </button>
              <span className="title">{periodNavigatorLabel(period, anchor, yf)}</span>
              <button className="icon-btn plain" style={{ width: 28, height: 28 }} onClick={() => setAnchor((a) => stepAnchor(period, a, 1))} aria-label="ถัดไป">
                <PngIcon name="chevron-right" size={16} />
              </button>
            </div>
          </div>

          <div className="stack" style={{ gap: 7, paddingTop: 2 }}>
            <div className="between">
              <div className="col" style={{ gap: 1 }}>
                <span className="label-xs">รายรับ ({periodBadge})</span>
                <span className="num-md income">+{hide ? '••••' : fmtTHB(pTotals.income)}</span>
              </div>
              <div className="col" style={{ gap: 1, alignItems: 'center' }}>
                <span className="label-xs">สุทธิ</span>
                <span className={`num-md ${pTotals.net >= 0 ? 'income' : 'expense'}`}>
                  {hide ? '••••' : `${pTotals.net < 0 ? '-' : '+'}${fmtTHB(Math.abs(pTotals.net))}`}
                </span>
              </div>
              <div className="col" style={{ gap: 1, alignItems: 'flex-end' }}>
                <span className="label-xs">รายจ่าย ({periodBadge})</span>
                <span className="num-md expense">-{hide ? '••••' : fmtTHB(pTotals.expense)}</span>
              </div>
            </div>

            <div className="flow-meter" aria-hidden="true">
              {flowSum > 0 ? (
                <>
                  {pTotals.income > 0 && <span style={{ width: `${incPct}%`, background: isThemedHero ? '#34d399' : 'var(--income)' }} />}
                  {pTotals.expense > 0 && <span style={{ width: `${expPct}%`, background: isThemedHero ? '#fb7185' : 'var(--expense)' }} />}
                </>
              ) : (
                <span style={{ width: '100%', background: isThemedHero ? 'rgba(255,255,255,0.2)' : 'var(--line)' }} />
              )}
            </div>
          </div>

          {activeHeroStyle === 'classic' ? (
            <div className="hero-cta-row">
              <button
                type="button"
                className="hero-cta-btn pastel-mint"
                onClick={() => openQuickAdd('income')}
              >
                <span>+ บันทึกรายรับ</span>
              </button>
              <button
                type="button"
                className="hero-cta-btn pastel-rose"
                onClick={() => openQuickAdd('expense')}
              >
                <span>− บันทึกรายจ่าย</span>
              </button>
            </div>
          ) : (
            (activeHeroStyle === 'navy' || activeHeroStyle === 'crypto') && (
              <div className="hero-cta-row">
                <button
                  type="button"
                  className={`hero-cta-btn ${activeHeroStyle === 'crypto' ? 'primary-cobalt' : 'primary-indigo'}`}
                  onClick={() => openQuickAdd(activeHeroStyle === 'crypto' ? 'transfer' : 'income')}
                >
                  <span>{activeHeroStyle === 'crypto' ? '↗ โอน / จ่ายด่วน' : '+ ฝาก / รายรับ'}</span>
                </button>
                <button
                  type="button"
                  className="hero-cta-btn glass-dark"
                  onClick={() => openQuickAdd(activeHeroStyle === 'crypto' ? 'income' : 'expense')}
                >
                  <span>{activeHeroStyle === 'crypto' ? '↙ รับเข้าพอร์ต' : '− ถอน / รายจ่าย'}</span>
                </button>
              </div>
            )
          )}
        </div>

        {/* Compartment 2: 1×1 Safe-to-Spend Pastel Sky Tile */}
        <button
          type="button"
          id="bento-safe-spend"
          className="bento-tile bento-tint-sky interactive"
          onClick={openProfileStudio}
          title="แตะเพื่อตั้งเพดานรายจ่ายต่อเดือน"
        >
          <div className="between" style={{ width: '100%' }}>
            <span className="label-xs" style={{ fontWeight: 600 }}>ใช้ได้วันนี้</span>
            <Menu26Icon name="menu-budgets" size={24} />
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className="num-lg" style={{ color: pulse.safePerDay != null ? 'var(--accent)' : 'var(--text)', fontSize: 18 }}>
              {pulse.safePerDay != null ? (hide ? '••••' : fmtTHB(pulse.safePerDay)) : 'ตั้งงบรายวัน'}
            </span>
            <span className="label-xs truncate" style={{ fontSize: 11.5 }}>
              {pulse.safePerDay != null ? `เหลืออีก ${pulse.daysLeft} วันในเดือนนี้` : 'แตะกำหนดเพดานเดือน'}
            </span>
          </div>
        </button>

        {/* Compartment 3: 1×1 30-Day Runway Pastel Mint Tile */}
        <button
          type="button"
          id="btn-open-runway"
          className="bento-tile bento-tint-mint interactive"
          onClick={openRunway}
        >
          <div className="between" style={{ width: '100%' }}>
            <span className="label-xs" style={{ fontWeight: 600 }}>พยากรณ์ 30 วัน</span>
            <Menu26Icon name="menu-runway" size={24} />
          </div>
          <div className="col" style={{ gap: 2 }}>
            <span className={`num-lg ${runway.projectedNetWorth30d >= 0 ? 'income' : 'expense'}`} style={{ fontSize: 18 }}>
              {hide ? '••••' : fmtTHB(runway.projectedNetWorth30d)}
            </span>
            <span className="label-xs truncate" style={{ fontSize: 11.5, color: runway.shortfallWallets.length > 0 ? 'var(--expense)' : 'var(--text-2)' }}>
              {runway.shortfallWallets.length > 0 ? `ต้องเติม ${runway.shortfallWallets.length} บัญชี` : `บิลรอตัด ${runway.upcomingItems.length} รายการ`}
            </span>
          </div>
        </button>

        {/* Compartment 4: 2×1 Spanning Savings & Executive Brief Warm Honey Tile */}
        <button
          type="button"
          id="btn-open-brief"
          className="bento-tile bento-span-2 bento-tint-sand interactive"
          onClick={openExecutiveBrief}
        >
          <div className="between" style={{ width: '100%' }}>
            <div className="row" style={{ gap: 11, minWidth: 0 }}>
              <Menu26Icon name="menu-brief" size={38} />
              <div className="col" style={{ gap: 1, minWidth: 0 }}>
                <span className="truncate" style={{ fontWeight: 700, fontSize: 14 }}>การ์ดสรุปผู้บริหาร 1 หน้า</span>
                <span className="label-xs truncate" style={{ fontSize: 11.5 }}>
                  ส่งออกภาพ PNG / PDF คมชัดสูงพร้อมสัดส่วนรายเดือน
                </span>
              </div>
            </div>
            <div className="col" style={{ alignItems: 'flex-end', gap: 1, flexShrink: 0 }}>
              <span className="label-xs" style={{ fontSize: 11 }}>อัตราออม</span>
              <span className={`num-md ${pulse.savingsRate != null && pulse.savingsRate >= 20 ? 'income' : pulse.savingsRate != null && pulse.savingsRate < 0 ? 'expense' : 'gold'}`}>
                {pulse.savingsRate != null ? `${pulse.savingsRate}%` : '—'}
              </span>
            </div>
          </div>
        </button>
      </section>

      {/* Multi-Category Soft Pastel Quick Launchpad (Dribbble Shot 2 Multi-Category Grid) */}
      <div className="launchpad-grid">
        <button id="btn-quick-income" type="button" className="launchpad-tile lp-mint" onClick={() => openQuickAdd('income')}>
          <Menu26Icon name="act-income" size={46} />
          <span className="lp-title">รายรับ</span>
          <span className="lp-sub">เงินเข้า</span>
        </button>
        <button id="btn-quick-expense" type="button" className="launchpad-tile lp-rose" onClick={() => openQuickAdd('expense')}>
          <Menu26Icon name="act-expense" size={46} />
          <span className="lp-title">รายจ่าย</span>
          <span className="lp-sub">บันทึกจ่าย</span>
        </button>
        <button id="btn-quick-transfer" type="button" className="launchpad-tile lp-sky" onClick={() => openQuickAdd('transfer')}>
          <Menu26Icon name="act-transfer" size={46} />
          <span className="lp-title">โอนเงิน</span>
          <span className="lp-sub">ย้ายบัญชี</span>
        </button>
        {openBatchSlips && (
          <button id="btn-batch-slips" type="button" className="launchpad-tile lp-peach" onClick={openBatchSlips}>
            <Menu26Icon name="act-scan" size={46} />
            <span className="lp-title">หลายสลิป</span>
            <span className="lp-sub">AI สแกน</span>
          </button>
        )}
      </div>

      {/* Smart AI Assistant Natural Prompt Bar + 1-Tap Prompt Chips (Dribbble Shot 1 AI Assistant) */}
      <QuickCommandBar onOpenAi={openCloudHub} onOpenBatchSlips={openBatchSlips} />

      {/* Soft Pastel Monthly Spend Tracker Ring Banner (Dribbble Shot 3 Growth & Health Tracker) */}
      <button
        id="indigo-budget-banner"
        type="button"
        className="indigo-limit-banner"
        onClick={() => go('budgets')}
      >
        <div className="ring-box-56" aria-hidden="true">
          <svg width="56" height="56" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(37, 99, 235, 0.14)" strokeWidth="5" />
            <circle
              cx="28"
              cy="28"
              r="22"
              fill="none"
              stroke={pulse.usedPctRaw > 100 ? '#e11d48' : '#0284c7'}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={indigoCircumference}
              strokeDashoffset={indigoOffset}
            />
          </svg>
          <span className="ring-center-pct" style={{ color: pulse.usedPctRaw > 100 ? 'var(--expense)' : 'var(--accent)' }}>
            {pulse.monthlyCap > 0 ? `${Math.min(999, pulse.usedPctRaw)}%` : 'งบ'}
          </span>
        </div>
        <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
          <div className="between" style={{ gap: 6 }}>
            <span className="truncate" style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text)' }}>
              เพดานงบรายจ่ายเดือนนี้
            </span>
            <span className="tracker-pill-tag">
              {activeBudgets.length > 0 ? `${activeBudgets.length} หมวดงบ` : 'ตั้งเพดาน'}
            </span>
          </div>
          <span className="truncate" style={{ fontSize: 12.5, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
            {pulse.monthlyCap > 0
              ? `ใช้ไป ${hide ? '••••' : fmtTHB(thisMonthTotals.expense)} จากวงเงิน ${hide ? '••••' : fmtTHB(pulse.monthlyCap)}`
              : `จ่ายเดือนนี้ ${hide ? '••••' : fmtTHB(thisMonthTotals.expense)} · แตะเพื่อตั้งงบรายเดือน`}
          </span>
        </div>
        <PngIcon name="chevron-right" size={16} />
      </button>

      {/* Soft Pastel Budget Remaining Ring + Gemini 4 Multi-Cloud Hub Duo Grid */}
      <div className="fintech-duo-grid">
        <button
          id="mint-budget-card"
          type="button"
          className="mint-budget-card"
          onClick={() => (pulse.monthlyCap > 0 ? go('budgets') : openProfileStudio())}
        >
          <div className="ring-box-44" aria-hidden="true">
            <svg width="44" height="44" viewBox="0 0 44 44" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="22" cy="22" r="17" fill="none" stroke="rgba(13, 148, 136, 0.16)" strokeWidth="4.5" />
              <circle
                cx="22"
                cy="22"
                r="17"
                fill="none"
                stroke={pulse.remainingMonthBudget != null && pulse.remainingMonthBudget < 0 ? '#e11d48' : '#0d9488'}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={mintCircumference}
                strokeDashoffset={mintOffset}
              />
            </svg>
            <span className="ring-center-pct" style={{ fontSize: 10.5, color: 'var(--ok)' }}>
              {pulse.monthlyCap > 0 ? `${pulse.remainPctClamped}%` : '75%'}
            </span>
          </div>
          <div className="col" style={{ gap: 1, minWidth: 0 }}>
            <span className="label-xs truncate" style={{ fontWeight: 600, color: 'var(--text-2)' }}>งบคงเหลือเดือนนี้</span>
            <span className="num-md truncate" style={{ fontSize: 14.5, color: pulse.remainingMonthBudget != null && pulse.remainingMonthBudget < 0 ? 'var(--expense)' : 'var(--ok)' }}>
              {pulse.remainingMonthBudget != null ? (hide ? '••••' : fmtTHB(Math.max(0, pulse.remainingMonthBudget))) : 'ตั้งเป้าเดือน'}
            </span>
          </div>
        </button>

        {openCloudHub && (
          <button
            id="btn-open-cloud-ai"
            type="button"
            className="cloud-ai-card"
            onClick={openCloudHub}
          >
            <div className="cloud-ai-orb">
              <Menu26Icon name="menu-ai" size={32} />
            </div>
            <div className="col" style={{ gap: 1, minWidth: 0 }}>
              <span className="truncate" style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink)' }}>
                Gemini 4 AI
              </span>
              <span className="label-xs truncate" style={{ fontSize: 11, color: 'var(--text-2)' }}>
                CFO · Cloud Sync
              </span>
            </div>
          </button>
        )}
      </div>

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
