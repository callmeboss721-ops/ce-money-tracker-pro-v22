import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { inMonth, monthTotals, txTHB, walletBalance, walletBalanceTHB, scopeBalance } from '../lib/calc';
import { fmtTHB, fmtCurrency, HIDDEN, maskLast4, monthLabel, monthKey, round2, daysInMonth, TH_MONTHS_SHORT } from '../lib/format';
import { GROUPS } from '../lib/logos';
import { CHANNELS, inferChannelFromWallet } from '../lib/channels';
import { CategoryIcon, WalletLogo, ExecutiveWalletCard, EmptyVisual, useUi, Icon, PngIcon, Menu26Icon } from '../components/ui';
import { WalletForm } from '../components/forms';
import InteractiveDonut from '../components/InteractiveDonut';
import Budgets from './Budgets';
import GoalsAndDebts from './GoalsAndDebts';

const COLORS = { expense: 'var(--expense)', income: 'var(--income)' };

function compact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(a));
}

function MonthlyBarChart({ series }) {
  const W = 320, H = 175, P = { l: 44, r: 8, t: 12, b: 30 };
  const max = Math.max(1, ...series.flatMap((m) => [m.income, m.expense])) * 1.12;
  const slot = (W - P.l - P.r) / series.length;
  const bw = Math.min(14, slot / 2.8);
  const y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="กราฟรายรับ-รายจ่ายรายเดือน">
      {[0, 0.5, 1].map((f, i) => (
        <g key={i}>
          <line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeDasharray={i === 0 ? undefined : '3 3'} />
          <text x={P.l - 6} y={y(max * f) + 4} textAnchor="end" fill="var(--text-3)" fontSize="12" fontFamily="var(--f-display)">{compact(max * f)}</text>
        </g>
      ))}
      {series.map((m, i) => {
        const cx = P.l + slot * i + slot / 2;
        return (
          <g key={i}>
            <rect x={cx - bw - 1.5} y={y(m.income)} width={bw} height={Math.max(0, y(0) - y(m.income))} rx="4" fill={COLORS.income} opacity={m.active ? 1 : 0.72} />
            <rect x={cx + 1.5} y={y(m.expense)} width={bw} height={Math.max(0, y(0) - y(m.expense))} rx="4" fill={COLORS.expense} opacity={m.active ? 1 : 0.72} />
            <text x={cx} y={H - 8} textAnchor="middle" fill={m.active ? 'var(--accent)' : 'var(--text-3)'} fontWeight={m.active ? '700' : '500'} fontSize="12.5" fontFamily="var(--f-th)">
              {m.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function Summary({ defaultView = 'wallets', openQuickAdd }) {
  const { activeTx, activeWallets, transactions, categories, wallets, settings, fxMap: storeFxMap, syncCryptoRates, exportCsv } = useStore();
  const { toast } = useUi();
  const [view, setView] = useState(defaultView);
  const [wForm, setWForm] = useState(null);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const now = new Date();
  const [sel, setSel] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [catType, setCatType] = useState('expense');
  const [exporting, setExporting] = useState(false);
  const hide = settings.hideBalance;
  const yf = settings.yearFormat;
  const isDark = settings.theme !== 'daylight';
  const activeHeroStyle = ['navy', 'azure', 'crypto', 'classic'].includes(settings.heroStyle)
    ? settings.heroStyle
    : isDark
      ? 'crypto'
      : 'classic';
  const isThemedHero = activeHeroStyle !== 'classic';

  const shiftMonth = (delta) => {
    const d = new Date(sel.y, sel.m + delta, 1);
    setSel({ y: d.getFullYear(), m: d.getMonth() });
  };

  const fxMap = storeFxMap;
  const monthTx = useMemo(() => activeTx.filter((t) => inMonth(t, sel.y, sel.m)), [activeTx, sel]);
  const totals = useMemo(() => monthTotals(activeTx, sel.y, sel.m, fxMap), [activeTx, sel, fxMap]);
  const prevTotals = useMemo(() => {
    const pd = new Date(sel.y, sel.m - 1, 1);
    return monthTotals(activeTx, pd.getFullYear(), pd.getMonth(), fxMap);
  }, [activeTx, sel, fxMap]);
  const net = round2(totals.income - totals.expense);

  const monthInsights = useMemo(() => {
    const isCurrentMonth = sel.y === now.getFullYear() && sel.m === now.getMonth();
    const elapsedDays = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth(sel.y, sel.m);
    const dailyAvgSpend = round2(totals.expense / elapsedDays);
    const savingsRate =
      totals.income > 0
        ? Math.round(((totals.income - totals.expense) / totals.income) * 100)
        : totals.expense === 0
          ? 100
          : 0;
    const momExpenseDeltaPct =
      prevTotals.expense > 0
        ? Math.round(((totals.expense - prevTotals.expense) / prevTotals.expense) * 100)
        : null;
    const scoreRaw =
      totals.income > 0
        ? 55 + Math.max(-35, Math.min(40, Math.round(savingsRate * 0.75))) + (momExpenseDeltaPct != null && momExpenseDeltaPct <= 0 ? 5 : 0)
        : totals.expense === 0
          ? 85
          : 60;
    const healthScore = Math.max(20, Math.min(100, scoreRaw));
    return { dailyAvgSpend, savingsRate, momExpenseDeltaPct, healthScore };
  }, [sel.y, sel.m, totals, prevTotals]);

  const series = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const d = new Date(sel.y, sel.m - 5 + i, 1);
        const yy = d.getFullYear();
        const mm = d.getMonth();
        return {
          ...monthTotals(activeTx, yy, mm, fxMap),
          label: TH_MONTHS_SHORT[mm],
          active: yy === sel.y && mm === sel.m,
        };
      }),
    [activeTx, sel, fxMap],
  );

  const catRows = useMemo(() => {
    const map = new Map();
    for (const t of monthTx) {
      if (t.type === catType) map.set(t.categoryId, (map.get(t.categoryId) || 0) + txTHB(t, fxMap));
    }
    return [...map.entries()]
      .map(([id, v]) => ({ cat: categories.find((c) => c.id === id), v: round2(v) }))
      .sort((a, b) => b.v - a.v);
  }, [monthTx, catType, categories, fxMap]);

  const catTotal = catRows.reduce((s, r) => s + r.v, 0);

  const channelRows = useMemo(() => {
    return CHANNELS.map((ch) => {
      let inc = 0;
      let exp = 0;
      for (const t of monthTx) {
        if (t.type === 'transfer') continue;
        const w = wallets.find((x) => x.id === txWalletId(t));
        const code = t.channel || inferChannelFromWallet(w);
        if (code !== ch.code) continue;
        const v = txTHB(t, fxMap);
        if (t.type === 'income') inc += v;
        else exp += v;
      }
      return { ...ch, income: round2(inc), expense: round2(exp) };
    }).filter((r) => r.income > 0 || r.expense > 0);
  }, [monthTx, wallets, fxMap]);

  function txWalletId(t) {
    return t.walletId;
  }

  const handleExport = async (onlyMonth) => {
    if (exporting) return;
    setExporting(true);
    try {
      const mk = onlyMonth ? monthKey(sel.y, sel.m) : '';
      await exportCsv(mk);
      toast(onlyMonth ? `ส่งออก CSV เดือน${monthLabel(sel.y, sel.m, yf, true)}แล้ว` : 'ส่งออก CSV ทั้งหมดแล้ว');
    } catch (err) {
      toast(err.message || 'ส่งออก CSV ไม่สำเร็จ');
    } finally {
      setExporting(false);
    }
  };

  const handleSyncPrices = async () => {
    if (syncingPrices) return;
    setSyncingPrices(true);
    try {
      const res = await syncCryptoRates();
      toast(`อัปเดตราคาเหรียญ & เรทสดสำเร็จ (${res?.source || 'live'})`);
    } catch (err) {
      toast(err.message || 'ดึงราคาตลาดไม่สำเร็จ');
    } finally {
      setSyncingPrices(false);
    }
  };

  let acc = 0;
  const R = 52;
  const C = 2 * Math.PI * R;
  const grandTotal = scopeBalance(activeWallets, transactions, null, fxMap);

  const allocation = useMemo(() => {
    const meta = [
      { group: 'bank', label: 'ธนาคาร', color: '#2563EB' },
      { group: 'crypto', label: 'คริปโต & Web3', color: '#F59E0B' },
      { group: 'ewallet', label: 'อีวอลเล็ท', color: '#10B981' },
      { group: 'cash', label: 'เงินสด', color: '#64748B' },
    ];
    const items = meta.map((m) => {
      const val = activeWallets
        .filter((w) => w.group === m.group)
        .reduce((s, w) => s + Math.max(0, walletBalanceTHB(w, transactions, fxMap)), 0);
      return { ...m, val: round2(val) };
    });
    const posSum = items.reduce((s, i) => s + i.val, 0);
    return items.map((i) => ({ ...i, pct: posSum > 0 ? Math.round((i.val / posSum) * 100) : 0 }));
  }, [activeWallets, transactions, fxMap]);

  const TICKER_COINS = [
    { sym: 'BTC', provider: 'BTC' },
    { sym: 'ETH', provider: 'ETH' },
    { sym: 'SOL', provider: 'SOL' },
    { sym: 'BNB', provider: 'BNB' },
    { sym: 'USDT', provider: 'USDT' },
    { sym: 'USDC', provider: 'USDC' },
  ];

  const healthRingR = 25;
  const healthRingCirc = 2 * Math.PI * healthRingR;
  const healthRingOffset = healthRingCirc - (monthInsights.healthScore / 100) * healthRingCirc;

  return (
    <main className="screen stack" style={{ gap: 16 }}>
      <header className="between" style={{ gap: 8 }}>
        <h1 className="h1">
          {view === 'wallets'
            ? 'บัญชีและพอร์ตทรัพย์สิน'
            : view === 'summary'
              ? 'สรุปรายเดือน'
              : view === 'goals'
                ? 'เป้าหมายออม & ผ่อนชำระ'
                : 'งบประมาณ'}
        </h1>
        {view === 'wallets' && (
          <div className="row" style={{ gap: 6 }}>
            {openQuickAdd && (
              <button
                type="button"
                className="btn-ghost"
                style={{ minHeight: 36, padding: '0 11px 0 7px', fontSize: 12.5, borderRadius: 999 }}
                onClick={() => openQuickAdd('transfer')}
              >
                <Menu26Icon name="act-transfer" size={22} />
                <span>โอนย้าย</span>
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              style={{ minHeight: 36, padding: '0 12px 0 7px', fontSize: 12.5, borderRadius: 999 }}
              onClick={() => setWForm({})}
            >
              <Menu26Icon name="menu-wallets" size={22} />
              <span>เพิ่มบัญชี</span>
            </button>
          </div>
        )}
      </header>

      <div className="period-seg" role="tablist">
        <button role="tab" aria-selected={view === 'wallets'} className={view === 'wallets' ? 'on' : ''} onClick={() => setView('wallets')}>บัญชี & เหรียญ</button>
        <button id="tab-summary-sub" role="tab" aria-selected={view === 'summary'} className={view === 'summary' ? 'on' : ''} onClick={() => setView('summary')}>สรุป & CSV</button>
        <button id="tab-budgets-sub" role="tab" aria-selected={view === 'budgets'} className={view === 'budgets' ? 'on' : ''} onClick={() => setView('budgets')}>งบประมาณ</button>
        <button id="tab-goals-sub" role="tab" aria-selected={view === 'goals'} className={view === 'goals' ? 'on' : ''} onClick={() => setView('goals')}>เป้าหมาย & ผ่อน</button>
      </div>

      {view === 'wallets' ? (
        <div className="stack" style={{ gap: 16 }}>
          <div className="nt-bento">
            <section
              className={`bento-tile bento-hero hero-focal ${isThemedHero ? `hero-themed hero-${activeHeroStyle}` : ''}`}
              style={{ gap: 12 }}
            >
              <div className="col" style={{ gap: 6 }}>
                <span className="label" style={isThemedHero ? { color: 'rgba(255,255,255,0.82)' } : undefined}>
                  มูลค่าพอร์ตทรัพย์สินสุทธิรวม (บาท)
                </span>
                <div className="num-xl" style={{ marginTop: -2, ...(isThemedHero ? { color: '#ffffff' } : {}) }}>
                  {hide ? HIDDEN : fmtTHB(grandTotal)}
                </div>
              </div>

              {/* Asset Allocation Bar */}
              <div className="stack" style={{ gap: 8 }}>
                <div className="flow-meter" style={{ height: 8 }} aria-hidden="true">
                  {allocation.some((a) => a.val > 0) ? (
                    allocation
                      .filter((a) => a.val > 0)
                      .map((a) => <span key={a.group} style={{ width: `${Math.max(4, a.pct)}%`, background: a.color }} />)
                  ) : (
                    <span style={{ width: '100%', background: 'var(--line)' }} />
                  )}
                </div>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  {allocation.map((a) => (
                    <span
                      key={a.group}
                      className="row label-xs"
                      style={{ gap: 5, ...(isThemedHero ? { color: 'rgba(255,255,255,0.88)' } : {}) }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: a.color, flexShrink: 0 }} />
                      {a.label} <strong className="num">{a.pct}%</strong>
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Live Crypto & FX Price Board */}
            <section className="bento-tile bento-span-2" style={{ gap: 10 }}>
              <div className="between">
                <div className="col" style={{ gap: 1 }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>กระดานราคาเหรียญ & เรทสด (THB)</span>
                  <span className="label-xs">คำนวณมูลค่าคริปโตและเงินตราต่างประเทศอัตโนมัติ</span>
                </div>
                <button
                  id="btn-sync-crypto-rates"
                  type="button"
                  className="btn-ghost"
                  disabled={syncingPrices}
                  style={{ minHeight: 34, padding: '0 11px', fontSize: 12.5, flexShrink: 0, borderRadius: 999 }}
                  onClick={handleSyncPrices}
                >
                  <PngIcon name="refresh" size={13} className={syncingPrices ? 'spin' : ''} />
                  {syncingPrices ? 'กำลังดึง...' : 'อัปเดตราคาสด'}
                </button>
              </div>
              <div className="bento-menu-grid">
                {TICKER_COINS.map((c) => (
                  <div
                    key={c.sym}
                    className="row"
                    style={{
                      gap: 9,
                      padding: '9px 11px',
                      borderRadius: 14,
                      background: 'var(--bg-2)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <WalletLogo code={c.provider} size={28} />
                    <div className="col" style={{ gap: 0, minWidth: 0 }}>
                      <span className="en" style={{ fontWeight: 700, fontSize: 12.5 }}>{c.sym}</span>
                      <span className="num label-xs" style={{ fontWeight: 600, color: 'var(--text)' }}>
                        {fmtTHB(fxMap[c.sym] || 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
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
                  onClick={() => setWForm(w)}
                />
              );
            })}
          </div>
          {GROUPS.map((g) => {
            const list = activeWallets.filter((w) => w.group === g.group);
            if (!list.length) return null;
            return (
              <section key={g.group} className="inset-section">
                <div className="inset-header">
                  <span className="label" style={{ fontWeight: 600 }}>{g.label}</span>
                </div>
                <div className="inset-group">
                  {list.map((w) => {
                    const b = walletBalance(w, transactions, null, fxMap);
                    const bThb = walletBalanceTHB(w, transactions, fxMap);
                    return (
                      <button key={w.id} className="inset-row" onClick={() => setWForm(w)}>
                        <WalletLogo code={w.providerCode} />
                        <div className="col grow" style={{ gap: 0 }}>
                          <span className="truncate" style={{ fontWeight: 500 }}>{w.name}</span>
                          <span className="label-xs num">{w.providerCode} · {w.currency || 'THB'}{w.last4 ? ` · ${maskLast4(w.last4)}` : ''}</span>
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
          {wForm && <WalletForm initial={wForm.id ? wForm : null} onClose={() => setWForm(null)} />}
        </div>
      ) : view === 'budgets' ? (
        <Budgets embedded />
      ) : view === 'goals' ? (
        <GoalsAndDebts />
      ) : (
        <>
          <section className="card between" style={{ padding: '10px 12px' }}>
            <button className="icon-btn plain" onClick={() => shiftMonth(-1)} aria-label="เดือนก่อนหน้า">
              <PngIcon name="chevron-left" size={19} />
            </button>
            <span style={{ fontWeight: 700, fontSize: 15.5 }}>{monthLabel(sel.y, sel.m, yf)}</span>
            <button className="icon-btn plain" onClick={() => shiftMonth(1)} aria-label="เดือนถัดไป">
              <PngIcon name="chevron-right" size={19} />
            </button>
          </section>

          {/* Financial Health Score & Month-over-Month Insights Card */}
          <section
            className="card between"
            style={{
              gap: 12,
              background: net >= 0 ? 'var(--pastel-mint)' : 'var(--pastel-rose)',
              borderColor: net >= 0 ? 'var(--pastel-mint-bd)' : 'var(--pastel-rose-bd)',
            }}
          >
            <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
              <span className="label-xs" style={{ fontWeight: 700, letterSpacing: '0.05em', color: net >= 0 ? 'var(--ok)' : 'var(--expense)' }}>
                FINANCIAL HEALTH SCORE
              </span>
              <div style={{ fontWeight: 800, fontSize: 15.5 }}>
                อัตราออมสุทธิ {monthInsights.savingsRate}% · เฉลี่ยจ่าย {hide ? '••••' : fmtTHB(monthInsights.dailyAvgSpend)}/วัน
              </div>
              <div className="label-xs">
                {monthInsights.momExpenseDeltaPct != null
                  ? `เทียบเดือนก่อน: รายจ่าย ${monthInsights.momExpenseDeltaPct > 0 ? `▲ +${monthInsights.momExpenseDeltaPct}%` : `▼ ${monthInsights.momExpenseDeltaPct}%`}`
                  : 'วิเคราะห์จากกระแสเงินสดจริงในเดือนที่เลือก'}
                {catRows[0]?.cat?.name ? ` · หมวดหลัก: ${catRows[0].cat.name}` : ''}
              </div>
            </div>

            <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
              <svg width="64" height="64" viewBox="0 0 64 64" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="32" cy="32" r={healthRingR} fill="none" stroke="var(--line)" strokeWidth="6" />
                <circle
                  cx="32"
                  cy="32"
                  r={healthRingR}
                  fill="none"
                  stroke={net >= 0 ? 'var(--ok)' : 'var(--expense)'}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={healthRingCirc}
                  strokeDashoffset={healthRingOffset}
                />
              </svg>
              <div
                className="num"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 800,
                  color: net >= 0 ? 'var(--ok)' : 'var(--expense)',
                }}
              >
                {monthInsights.healthScore}
              </div>
            </div>
          </section>

          <section className="card stack" style={{ gap: 10 }}>
            <div className="between">
              <div className="col" style={{ gap: 0 }}>
                <span className="label-xs">รายรับเดือนนี้ (บาท)</span>
                <span className="num-lg income">{hide ? '••••' : fmtTHB(totals.income)}</span>
              </div>
              <div className="col" style={{ gap: 0, alignItems: 'flex-end' }}>
                <span className="label-xs">รายจ่ายเดือนนี้ (บาท)</span>
                <span className="num-lg expense">{hide ? '••••' : fmtTHB(totals.expense)}</span>
              </div>
            </div>
            <div className="between" style={{ paddingTop: 10, borderTop: '1px solid var(--line-2)' }}>
              <span className="label">คงเหลือสุทธิ ({monthTx.length} รายการ)</span>
              <span className={`num-md ${net >= 0 ? 'income' : 'expense'}`}>{hide ? '••••' : fmtTHB(net)}</span>
            </div>
            <div className="row" style={{ gap: 10, marginTop: 2 }}>
              <button id="btn-export-csv" className="btn-gold grow" style={{ minHeight: 46, fontSize: 14 }} disabled={exporting} onClick={() => handleExport(true)}>
                <PngIcon name="download-dark" size={18} /> ส่งออก CSV เดือนนี้
              </button>
              <button id="btn-export-csv-all" className="btn-ghost" disabled={exporting} onClick={() => handleExport(false)}>
                <PngIcon name="file-spreadsheet" size={18} /> ทั้งหมด
              </button>
            </div>
          </section>

          <section className="card stack" style={{ gap: 10 }}>
            <div className="between">
              <h2 className="h2">กราฟรายรับ-รายจ่ายรายเดือน</h2>
              <span className="label-xs">6 เดือน</span>
            </div>
            <MonthlyBarChart series={series} />
            <div className="legend">
              <span><i style={{ background: COLORS.income }} />รายรับ</span>
              <span><i style={{ background: COLORS.expense }} />รายจ่าย</span>
            </div>
          </section>

          <section className="card stack" style={{ gap: 12 }}>
            <div className="between">
              <h2 className="h2">สัดส่วนตามหมวดหมู่</h2>
              <div className="seg" style={{ width: 176 }}>
                <button className={catType === 'expense' ? 'on t-expense' : ''} onClick={() => setCatType('expense')}>รายจ่าย</button>
                <button className={catType === 'income' ? 'on t-income' : ''} onClick={() => setCatType('income')}>รายรับ</button>
              </div>
            </div>

            {catRows.length === 0 ? (
              <EmptyVisual compact kind="ledger" title={`ไม่มีรายการ${catType === 'expense' ? 'รายจ่าย' : 'รายรับ'}ในเดือนนี้`} />
            ) : (
              <InteractiveDonut
                items={catRows.map((r, i) => ({
                  id: r.cat?.id || `cat-${i}`,
                  name: r.cat?.name || 'ไม่ระบุ',
                  value: r.v,
                  color: r.cat?.color || '#7A8497',
                }))}
                hide={hide}
                tone={catType}
                totalLabel={catType === 'expense' ? 'รายจ่ายรวม' : 'รายรับรวม'}
              />
            )}
          </section>

          {channelRows.length > 0 && (
            <section className="card stack" style={{ gap: 8 }}>
              <h2 className="h2">สรุปตามช่องทาง</h2>
              <div className="list">
                {channelRows.map((ch) => (
                  <div key={ch.code} className="item" style={{ cursor: 'default' }}>
                    <span className="icon-btn" style={{ color: 'var(--gold)' }}><Icon name={ch.icon} size={18} /></span>
                    <span className="grow">{ch.label}</span>
                    <div className="col" style={{ alignItems: 'flex-end', gap: 0 }}>
                      {ch.income > 0 && <span className="num-md income">{hide ? '••••' : `+ ${fmtTHB(ch.income)}`}</span>}
                      {ch.expense > 0 && <span className="num-md expense">{hide ? '••••' : `- ${fmtTHB(ch.expense)}`}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
