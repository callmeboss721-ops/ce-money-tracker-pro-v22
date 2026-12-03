import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Search,
  Bell,
  ChevronRight,
  ChevronLeft,
  Plus,
  Coins,
  Images,
  Sparkles,
  CalendarCheck2,
  CheckCircle2,
  Circle,
  Zap,
  Flame,
} from 'lucide-react';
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
import { fmtTHB, fmtCurrency, HIDDEN, TH_DAYS, maskLast4, round2 } from '../lib/format';
import {
  WalletLogo,
  CategoryIcon,
  BrandMark,
  HeroCaustics,
  ExecutiveWalletCard,
  EmptyVisual,
  TitaniumCrest,
  useUi,
  STROKE,
} from '../components/ui';
import { TxRow } from './Transactions';
import { computeHabitStreak } from './LifeOS';

const PERIODS = [
  { id: 'day', label: 'วันนี้' },
  { id: 'week', label: 'สัปดาห์' },
  { id: 'month', label: 'เดือน' },
];

const THEME_CYCLE = [
  { id: 'titanium', label: 'TITANIUM' },
  { id: 'gold', label: 'GOLD' },
  { id: 'lavender', label: 'PLUM' },
];

export default function Overview({ go, openSearch, openNotifications, openTx, openQuickAdd, openBatchSlips }) {
  const {
    activeWallets,
    transactions,
    activeTx,
    categories,
    notifications,
    settings,
    usdtRate,
    updateSettings,
    activeLifeTasks,
    activeLifeHabits,
    saveLifeTask,
    completeTaskWithTx,
  } = useStore();
  const { toast } = useUi();
  const [period, setPeriod] = useState('day'); // 'day' | 'week' | 'month' — matches Ref image 1 default!
  const [anchor, setAnchor] = useState(() => new Date());

  const hide = settings.hideBalance;
  const yf = settings.yearFormat;
  const curTheme = settings.theme || 'titanium';
  const unread = notifications.filter((n) => !n.read).length;

  const cycleTheme = () => {
    const idx = THEME_CYCLE.findIndex((t) => t.id === curTheme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    updateSettings({ theme: next.id });
  };

  const fxMap = useMemo(() => ({ USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) }), [usdtRate, settings]);
  const totalWalletTHB = scopeBalance(activeWallets, transactions, null, usdtRate);
  const pTotals = useMemo(() => periodTotals(activeTx, period, anchor, fxMap), [activeTx, period, anchor, fxMap]);
  const week7 = useMemo(() => last7DaysExpense(activeTx, anchor, fxMap), [activeTx, anchor, fxMap]);

  // Top categories in selected period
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
  const todayName = TH_DAYS[new Date().getDay()];
  const periodBadge = PERIODS.find((p) => p.id === period)?.label || '';
  const themeBadge = THEME_CYCLE.find((t) => t.id === curTheme)?.label || 'TITANIUM';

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
      {/* Header matching Ref 1 + 2026 Titanium Crest */}
      <header className="between" style={{ paddingTop: 4 }}>
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <BrandMark size={44} rounded={14} />
          <div className="col" style={{ gap: 1, minWidth: 0 }}>
            <h1 className="en gold truncate" style={{ margin: 0, fontWeight: 800, fontSize: 15, letterSpacing: '0.12em' }}>
              CE MONEY TRACKER
            </h1>
            <div className="row" style={{ gap: 6 }}>
              <span className="label-xs">{todayName}</span>
              <button
                id="btn-theme-cycle"
                type="button"
                onClick={cycleTheme}
                title="แตะสลับโทนสี (Titanium / Gold / Plum)"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '2px 7px 2px 4px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.045)',
                  border: '1px solid var(--line)',
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: 'var(--gold)',
                }}
              >
                <TitaniumCrest size={14} />
                <span className="num">{themeBadge}</span>
              </button>
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button id="btn-search" className="icon-btn" onClick={openSearch} aria-label="ค้นหา">
            <Search size={20} strokeWidth={STROKE} />
          </button>
          <button id="btn-bell" className="icon-btn" onClick={openNotifications} aria-label={`การแจ้งเตือน ${unread} รายการที่ยังไม่อ่าน`}>
            <Bell size={20} strokeWidth={STROKE} />
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
        </div>
      </header>

      {/* Period segmented pills: วันนี้ | สัปดาห์ | เดือน */}
      <div className="period-seg" role="tablist" aria-label="เลือกช่วงเวลา">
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

      {/* Date / Week / Month stepper */}
      <div className="period-nav">
        <button className="icon-btn plain" onClick={() => setAnchor((a) => stepAnchor(period, a, -1))} aria-label="ย้อนกลับ">
          <ChevronLeft size={20} strokeWidth={STROKE} />
        </button>
        <span className="title">{periodNavigatorLabel(period, anchor, yf)}</span>
        <button className="icon-btn plain" onClick={() => setAnchor((a) => stepAnchor(period, a, 1))} aria-label="ถัดไป">
          <ChevronRight size={20} strokeWidth={STROKE} />
        </button>
      </div>

      {/* 2026 Volumetric Caustics Hero Summary Card */}
      <section className="card hero-starry" style={{ padding: '20px 18px' }}>
        <HeroCaustics />
        <div className="between">
          <span className="label">รายจ่ายรวม</span>
          <div className="row" style={{ gap: 6 }}>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
                fontSize: 14,
                color: 'var(--text-2)',
              }}
            >
              {periodBadge}
            </span>
            <button id="btn-eye" className="icon-btn plain" style={{ width: 36, height: 36 }} onClick={() => updateSettings({ hideBalance: !hide })} aria-label={hide ? 'แสดงยอด' : 'ซ่อนยอด'}>
              {hide ? <EyeOff size={18} strokeWidth={STROKE} /> : <Eye size={18} strokeWidth={STROKE} />}
            </button>
          </div>
        </div>

        <div className="num-xl" style={{ marginTop: 6 }}>
          {hide ? HIDDEN : fmtTHB(pTotals.expense)}
        </div>

        <div className="hero-split">
          <div className="col" style={{ gap: 2 }}>
            <span className="label-xs">รายรับ</span>
            <span className="num-md" style={{ color: 'var(--ok)' }}>
              {hide ? '••••' : fmtTHB(pTotals.income)}
            </span>
          </div>
          <i />
          <div className="col" style={{ gap: 2 }}>
            <span className="label-xs">สุทธิ</span>
            <span className={`num-md ${pTotals.net >= 0 ? 'income' : 'expense'}`}>
              {hide ? '••••' : `${pTotals.net < 0 ? '-' : '+'}${fmtTHB(pTotals.net)}`}
            </span>
          </div>
        </div>

        <div className="between" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <span className="label-xs">ยอดคงเหลือรวมทุกวอลเล็ท</span>
          <span id="total-wallet-balance" className="num-md gold">
            {hide ? HIDDEN : fmtTHB(totalWalletTHB)}
          </span>
        </div>
      </section>

      {/* Quick shortcut buttons: + รายรับ and + รายจ่าย + Batch Multi-Slip Auto-Import */}
      <div className="stack" style={{ gap: 8 }}>
        <div className="quick-grid">
          <button id="btn-quick-income" className="btn-quick inc" onClick={() => openQuickAdd('income')}>
            <Plus size={20} strokeWidth={2.2} /> รายรับ
          </button>
          <button id="btn-quick-expense" className="btn-quick exp" onClick={() => openQuickAdd('expense')}>
            <Plus size={20} strokeWidth={2.2} /> รายจ่าย
          </button>
        </div>
        {openBatchSlips && (
          <button
            id="btn-batch-slips"
            type="button"
            className="btn-ghost"
            style={{
              width: '100%',
              minHeight: 46,
              borderColor: 'var(--line)',
              background: 'linear-gradient(135deg, rgba(228,201,139,0.09), rgba(255,255,255,0.02))',
              color: 'var(--gold)',
              fontWeight: 600,
              gap: 8,
            }}
            onClick={openBatchSlips}
          >
            <Images size={18} strokeWidth={STROKE} />
            <span>สแกนนำเข้าสลิปหลายใบพร้อมกัน</span>
            <Sparkles size={15} strokeWidth={STROKE} style={{ opacity: 0.85 }} />
          </button>
        )}
      </div>

      {/* Executive Life OS Focus Card (Today's Tasks, 1-Tap Finance Bridge & Habit Streak) */}
      <section className="card stack" style={{ gap: 10 }}>
        <div className="between">
          <div className="row" style={{ gap: 8 }}>
            <CalendarCheck2 size={18} strokeWidth={STROKE} className="gold" />
            <h2 className="h2" style={{ margin: 0 }}>สิ่งที่ต้องทำ & กิจวัตร</h2>
            {activeLifeHabits.length > 0 && (
              <span
                className="num"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: 'rgba(52,211,153,0.12)',
                  color: 'var(--ok)',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                {habitsDoneToday}/{activeLifeHabits.length}
                {bestStreak > 0 && (
                  <>
                    <Flame size={12} style={{ color: 'var(--warn)', marginLeft: 2 }} />
                    {bestStreak}
                  </>
                )}
              </span>
            )}
          </div>
          <button id="link-life-os" className="link" style={{ minHeight: 34 }} onClick={() => go('life')}>
            จัดการชีวิต <ChevronRight size={16} strokeWidth={STROKE} />
          </button>
        </div>

        {pendingLifeTasks.length === 0 ? (
          <button
            type="button"
            className="pick-btn between"
            style={{ minHeight: 48, background: 'rgba(255,255,255,0.025)' }}
            onClick={() => go('life')}
          >
            <span className="label-xs">เพิ่มสิ่งที่ต้องทำ บิลรอจ่าย หรือซิงก์ปฏิทิน iPhone / Google / Notion</span>
            <Plus size={17} className="gold" />
          </button>
        ) : (
          <div className="stack" style={{ gap: 7 }}>
            {pendingLifeTasks.map((t) => {
              const ltx = t.linkedTx?.enabled && t.linkedTx?.amount > 0 && !t.linkedTxId ? t.linkedTx : null;
              return (
                <div
                  key={t.id}
                  className="between"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid var(--line-2)',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    className="row grow"
                    style={{ gap: 8, minWidth: 0, textAlign: 'left' }}
                    onClick={async () => {
                      await saveLifeTask({ ...t, status: 'done' });
                      toast('ทำเครื่องหมายเสร็จแล้ว ✓');
                    }}
                  >
                    <Circle size={18} strokeWidth={1.9} className="gold" style={{ flexShrink: 0 }} />
                    <div className="col" style={{ gap: 0, minWidth: 0 }}>
                      <span className="truncate" style={{ fontSize: 14, fontWeight: 500 }}>{t.title}</span>
                      {t.dueDate && (
                        <span className="label-xs num">
                          {t.dueDate === todayYmd ? 'วันนี้' : t.dueDate}
                          {t.dueTime ? ` ${t.dueTime}` : ''}
                        </span>
                      )}
                    </div>
                  </button>
                  {ltx ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await completeTaskWithTx(t.id);
                        toast(`ลงบัญชี ${fmtCurrency(ltx.amount, ltx.currency || 'THB')} แล้ว`);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '5px 9px',
                        borderRadius: 999,
                        background: 'rgba(228,201,139,0.16)',
                        border: '1px solid rgba(228,201,139,0.45)',
                        color: 'var(--gold)',
                        fontSize: 12,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      <Zap size={12} /> {fmtCurrency(ltx.amount, ltx.currency || 'THB')}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Executive Metallic Wallet Card Deck (2026 Apple Card × Mercury × Revolut Ultra) */}
      <section className="card" style={{ paddingBottom: 14 }}>
        <div className="card-title" style={{ marginBottom: 8 }}>
          <h2 className="h2">บัญชีและวอลเล็ท</h2>
          <button id="link-wallets" className="link" onClick={() => go('wallets')}>
            ดูทั้งหมด <ChevronRight size={16} strokeWidth={STROKE} />
          </button>
        </div>
        <div className="exec-deck" role="region" aria-label="การ์ดบัญชีและวอลเล็ท">
          {activeWallets.map((w) => {
            const b = walletBalance(w, transactions);
            const bThb = walletBalanceTHB(w, transactions, usdtRate);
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

      {/* 7-Day Capsule Bar Chart Card (exact Ref 1 style) */}
      <section className="card">
        <div className="between">
          <h2 className="h2">รายจ่าย 7 วันล่าสุด</h2>
          <span className="num-md gold">{hide ? '••••' : fmtTHB(week7.total)}</span>
        </div>
        <div className="capsule-chart" role="img" aria-label="กราฟรายจ่าย 7 วันล่าสุด">
          {week7.days.map((d) => {
            const hPct = d.expense > 0 ? Math.max(18, Math.round((d.expense / maxBar) * 92)) : 16;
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
                <span className="label-xs" style={{ color: d.isAnchor ? 'var(--gold)' : 'var(--text-3)', fontWeight: d.isAnchor ? 600 : 300 }}>
                  {d.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Categories breakdown for selected period (Ref 1) */}
      <section className="card">
        <div className="card-title">
          <h2 className="h2">หมวดหมู่ ({periodBadge})</h2>
          <button className="link" onClick={() => go('summary')}>
            ดูทั้งหมด <ChevronRight size={16} strokeWidth={STROKE} />
          </button>
        </div>
        {periodCats.rows.length === 0 ? (
          <EmptyVisual
            compact
            kind="ledger"
            title={`ยังไม่มีรายจ่ายใน${periodBadge === 'วันนี้' ? 'วันนี้' : `ช่วง${periodBadge}นี้`}`}
            subtitle="แตะปุ่ม + รายจ่าย เพื่อบันทึกธุรกรรมพร้อมแนบสลิปส่วนตัว"
          />
        ) : (
          <div className="list">
            {periodCats.rows.slice(0, 5).map((r, idx) => {
              const pct = periodCats.sum > 0 ? Math.round((r.val / periodCats.sum) * 100) : 0;
              return (
                <div key={idx} className="item" style={{ cursor: 'default' }}>
                  <CategoryIcon cat={r.cat} />
                  <div className="col grow" style={{ gap: 6 }}>
                    <div className="between">
                      <span className="truncate" style={{ fontWeight: 500 }}>{r.cat?.name || 'อื่นๆ'}</span>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="num-md">{hide ? '••••' : fmtTHB(r.val)}</span>
                        <span className="label-xs num">{pct}%</span>
                      </div>
                    </div>
                    <div className="progress">
                      <i style={{ width: `${pct}%`, background: r.cat?.color || 'var(--gold)' }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5 Recent transactions */}
      <section className="card">
        <div className="card-title">
          <h2 className="h2">5 รายการล่าสุด</h2>
          <button className="link" onClick={() => go('transactions')}>
            ดูทั้งหมด <ChevronRight size={16} strokeWidth={STROKE} />
          </button>
        </div>
        {activeTx.length === 0 ? (
          <div className="empty" style={{ padding: '20px 14px' }}>
            แตะปุ่ม "+ รายรับ" หรือ "+ รายจ่าย" เพื่อบันทึกรายการแรก
          </div>
        ) : (
          <div className="list">
            {activeTx.slice(0, 5).map((t) => (
              <TxRow key={t.id} tx={t} onClick={() => openTx(t)} showDate />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
