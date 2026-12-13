import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { periodTotals, scopeBalance, txTHB, inPeriod } from '../lib/calc';
import { fmtTHB, fmtCurrency, HIDDEN, TH_MONTHS, yearOf, round2 } from '../lib/format';
import { inferChannelFromWallet } from '../lib/channels';
import { parseQuickCommandLine } from '../lib/quickCommand';
import { compute30DayRunway } from '../lib/runwayCalc';
import { sfx } from '../lib/soundFx';
import { resolveUserProfile, ProfileAvatar } from './ProfileStudio';
import { computeHabitStreak } from '../screens/LifeOS';
import { Sheet, WalletLogo, CategoryIcon, PngIcon, Menu26Icon, useUi } from './ui';

/* ==========================================================================
   1. 1-Line Natural Quick Command Bar (พิมพ์บรรทัดเดียวลงบัญชีทันที)
   ========================================================================== */
const AI_QUICK_PROMPTS = [
  { label: '☕ กาแฟ 65', text: 'กาแฟ 65 ' },
  { label: '🍜 มื้อเที่ยง 120', text: 'อาหารกลางวัน 120 ' },
  { label: '⛽ เติมน้ำมัน 800', text: 'น้ำมัน 800 ' },
  { label: '💼 +15,000 รับงาน', text: '+15000 รับงาน ' },
];

export function QuickCommandBar({ onOpenAi, onOpenBatchSlips }) {
  const { activeWallets, categories, usdtRate, settings, saveTransaction } = useStore();
  const { toast } = useUi();
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(
    () => parseQuickCommandLine(line, { wallets: activeWallets, categories }),
    [line, activeWallets, categories],
  );

  const catObj = parsed ? categories.find((c) => c.id === parsed.categoryId) : null;
  const walObj = parsed ? activeWallets.find((w) => w.id === parsed.walletId) : null;

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!parsed || busy) {
      if (line.trim()) toast('ลองพิมพ์เช่น "กาแฟ 65 kbank" หรือ "+15000 ลูกค้าโอน scb"');
      return;
    }
    setBusy(true);
    try {
      const fxMap = { USDT: usdtRate || 34.5, ...(settings?.fxRates || {}) };
      const fx = parsed.currency === 'THB' ? 1 : Number(fxMap[parsed.currency] || usdtRate || 34.5);
      await saveTransaction({
        type: parsed.type,
        amount: parsed.amount,
        currency: parsed.currency,
        fxRate: fx,
        amountTHB: parsed.currency === 'THB' ? round2(parsed.amount) : round2(parsed.amount * fx),
        categoryId: parsed.categoryId,
        walletId: parsed.walletId || activeWallets[0]?.id,
        channel: inferChannelFromWallet(walObj),
        merchantCode: parsed.merchantCode || null,
        date: new Date().toISOString(),
        reference: '',
        note: parsed.note,
        tags: ['สั่งด่วน'],
      });
      setLine('');
      toast(
        `บันทึก${parsed.type === 'income' ? 'รายรับ' : 'รายจ่าย'} ${fmtCurrency(parsed.amount, parsed.currency)} (${parsed.note}) แล้ว`,
      );
    } catch (err) {
      toast(err.message || 'บันทึกด่วนไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="quick-cmd-wrap stack" style={{ gap: 9 }}>
      <div className="quick-cmd-head">
        <div className="row" style={{ gap: 7 }}>
          <Menu26Icon name="menu-ai" size={24} />
          <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)' }}>ผู้ช่วยสั่งด่วน AI</span>
        </div>
        {onOpenAi && (
          <button
            type="button"
            className="menu-hint-pill"
            style={{ color: 'var(--accent)', cursor: 'pointer' }}
            onClick={onOpenAi}
          >
            ถาม Gemini CFO ›
          </button>
        )}
      </div>

      <div className="quick-cmd-input-row">
        <PngIcon name="sparkles" size={16} style={{ flexShrink: 0, opacity: 0.8 }} />
        <input
          id="quick-command-input"
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder='พิมพ์สั่ง เช่น "กาแฟ 65 kbank" หรือ "+15000 รับงาน"'
          autoComplete="off"
        />
        {line.trim() && (
          <button
            id="btn-quick-command-submit"
            type="submit"
            disabled={!parsed || busy}
            className="btn-gold"
            style={{ width: 'auto', minHeight: 34, padding: '0 14px', borderRadius: 999, fontSize: 12.5, flexShrink: 0 }}
          >
            {busy ? '...' : 'บันทึก'}
          </button>
        )}
      </div>

      {parsed ? (
        <div className="quick-cmd-preview">
          <span
            className={`chip ${parsed.type === 'income' ? 'good' : ''}`}
            style={{
              whiteSpace: 'nowrap',
              flexShrink: 0,
              background: parsed.type === 'income' ? 'rgba(16,185,129,0.14)' : 'rgba(244,63,94,0.12)',
              color: parsed.type === 'income' ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {parsed.type === 'income' ? '+ รายรับ' : '- รายจ่าย'} {fmtCurrency(parsed.amount, parsed.currency)}
          </span>
          <span className="label-xs truncate">
            {catObj?.name || 'หมวดอัตโนมัติ'} · {walObj?.name || parsed.walletName} · “{parsed.note}”
          </span>
        </div>
      ) : (
        <div className="ai-prompt-chips" aria-label="คำสั่งด่วนแนะนำ">
          {onOpenBatchSlips && (
            <button type="button" className="ai-prompt-chip" onClick={onOpenBatchSlips}>
              📸 สแกนสลิป AI
            </button>
          )}
          {AI_QUICK_PROMPTS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="ai-prompt-chip"
              onClick={() => {
                sfx.tap();
                setLine(p.text);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

/* ==========================================================================
   2. 30-Day Cashflow Runway & Per-Wallet Bill Radar Sheet
   ========================================================================== */
export function RunwayRadarSheet({ onClose, go }) {
  const {
    activeWallets,
    transactions,
    activeRecurring,
    activeLifeTasks,
    categories,
    usdtRate,
    settings,
  } = useStore();
  const hide = settings.hideBalance;

  const forecast = useMemo(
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

  return (
    <Sheet title="พยากรณ์เงินคงเหลือล่วงหน้า 30 วัน" onClose={onClose}>
      <div className="stack" style={{ gap: 15 }}>
        {/* Hero Forecast Summary */}
        <section className="card hero-focal stack" style={{ gap: 12, padding: '18px' }}>
          <div className="between">
            <div className="row" style={{ gap: 8 }}>
              <Menu26Icon name="menu-runway" size={36} />
              <div className="col" style={{ gap: 0 }}>
                <span className="label-xs">คาดการณ์ทรัพย์สินสุทธิอีก 30 วัน</span>
                <span className="label-xs" style={{ fontSize: 11 }}>({forecast.todayYmd} → {forecast.endYmd})</span>
              </div>
            </div>
            {forecast.runwayDays != null && (
              <span className="menu-hint-pill num">
                Runway {forecast.runwayDays > 999 ? '999+' : forecast.runwayDays} วัน
              </span>
            )}
          </div>

          <div className="num-xl" style={{ color: forecast.projectedNetWorth30d < 0 ? 'var(--expense)' : 'var(--ink)' }}>
            {hide ? HIDDEN : fmtTHB(forecast.projectedNetWorth30d)}
          </div>

          <div className="between" style={{ paddingTop: 6, borderTop: '1px solid var(--line)' }}>
            <div className="col" style={{ gap: 1 }}>
              <span className="label-xs">ยอดจริงวันนี้</span>
              <span className="num-md">{hide ? '••••' : fmtTHB(forecast.currentNetWorthTHB)}</span>
            </div>
            <div className="col" style={{ gap: 1, alignItems: 'center' }}>
              <span className="label-xs">รายรับประจำรอเข้า</span>
              <span className="num-md income">+{hide ? '••••' : fmtTHB(forecast.scheduledIn30d)}</span>
            </div>
            <div className="col" style={{ gap: 1, alignItems: 'flex-end' }}>
              <span className="label-xs">บิล/ประจำรอตัด</span>
              <span className="num-md expense">-{hide ? '••••' : fmtTHB(forecast.scheduledOut30d)}</span>
            </div>
          </div>
        </section>

        {/* Per-Wallet Shortfall Protection Alert */}
        {forecast.shortfallWallets.length > 0 ? (
          <section
            className="card stack"
            style={{
              gap: 8,
              background: 'rgba(244, 63, 94, 0.08)',
              borderColor: 'rgba(244, 63, 94, 0.35)',
            }}
          >
            <div className="row" style={{ gap: 8 }}>
              <PngIcon name="alert-triangle" size={18} />
              <span style={{ fontWeight: 700, color: 'var(--expense)', fontSize: 14 }}>
                แจ้งเตือนบัญชีต้องเติมเงินก่อนตัดรอบ ({forecast.shortfallWallets.length} บัญชี)
              </span>
            </div>
            {forecast.shortfallWallets.map((w) => (
              <div key={w.id} className="between" style={{ fontSize: 13.5 }}>
                <div className="row" style={{ gap: 8 }}>
                  <WalletLogo code={w.providerCode} size={28} />
                  <span>{w.name}</span>
                </div>
                <strong className="num expense">ขาดอีก {hide ? '••••' : fmtTHB(w.shortfallTHB)}</strong>
              </div>
            ))}
          </section>
        ) : (
          <div
            className="card row"
            style={{
              gap: 10,
              padding: '12px 14px',
              background: 'rgba(16, 185, 129, 0.09)',
              borderColor: 'rgba(16, 185, 129, 0.28)',
            }}
          >
            <PngIcon name="check-circle" size={18} />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--income)' }}>
              ยอดเงินทุกกระเป๋าเพียงพอสำหรับบิลและรายการประจำใน 30 วันข้างหน้า
            </span>
          </div>
        )}

        {/* Per-Wallet 30d Projection */}
        <section className="inset-section">
          <div className="inset-header">
            <span className="label-xs" style={{ fontWeight: 600 }}>ยอดคาดการณ์รายกระเป๋า (30 วัน)</span>
          </div>
          <div className="inset-group">
            {forecast.walletForecasts.map((w) => (
              <div key={w.id} className="inset-row" style={{ cursor: 'default' }}>
                <WalletLogo code={w.providerCode} size={34} />
                <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                  <span className="truncate" style={{ fontWeight: 600, fontSize: 14 }}>{w.name}</span>
                  <span className="label-xs">
                    วันนี้ {hide ? '••••' : fmtTHB(w.balanceTHB)}
                    {w.upcomingOutTHB > 0 ? ` · รอตัด -${hide ? '••' : fmtTHB(w.upcomingOutTHB)}` : ''}
                  </span>
                </div>
                <span className={`num ${w.projectedTHB < 0 ? 'expense' : ''}`} style={{ fontWeight: 700, fontSize: 14 }}>
                  {hide ? '••••' : fmtTHB(w.projectedTHB)}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Chronological 30-Day Scheduled Bills & Income Timeline */}
        <section className="inset-section">
          <div className="inset-header">
            <span className="label-xs" style={{ fontWeight: 600 }}>
              ตารางนัดตัดรอบ 30 วันข้างหน้า ({forecast.upcomingItems.length} รายการ)
            </span>
            {go && (
              <button
                type="button"
                className="link"
                style={{ fontSize: 12.5 }}
                onClick={() => {
                  onClose();
                  go('recurring');
                }}
              >
                ตั้งค่ารายการประจำ
              </button>
            )}
          </div>
          {forecast.upcomingItems.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '18px 14px' }}>
              <span className="label-xs">
                ยังไม่มีรายการประจำหรือบิลรอจ่ายในช่วง 30 วันข้างหน้า — เพิ่มได้ที่เมนู “รายการประจำ” หรือผูกยอดเงินในแท็บ “ชีวิต”
              </span>
            </div>
          ) : (
            <div className="inset-group">
              {forecast.upcomingItems.slice(0, 18).map((item) => (
                <div key={item.id} className="inset-row" style={{ cursor: 'default' }}>
                  <CategoryIcon category={{ icon: item.type === 'income' ? 'trending-up' : 'calendar', color: item.type === 'income' ? '#10B981' : '#2563EB' }} size={34} />
                  <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                    <span className="truncate" style={{ fontWeight: 600, fontSize: 14 }}>{item.title}</span>
                    <span className="label-xs">
                      {item.dateYmd} · {item.walletName} · {item.source === 'life_task' ? 'งาน/บิล' : 'อัตโนมัติ'}
                    </span>
                  </div>
                  <span className={`num ${item.type === 'income' ? 'income' : 'expense'}`} style={{ fontWeight: 700 }}>
                    {item.type === 'income' ? '+' : '-'}{hide ? '••••' : fmtTHB(item.amountTHB)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}

/* ==========================================================================
   3. 1-Page Executive Wealth & Life Card (Export High-Res PNG / Print PDF)
   ========================================================================== */
function computeWealthGrade(savingsRate, doneTasksCount, bestStreak) {
  if (savingsRate != null && savingsRate >= 35) return { grade: 'S', label: 'Master Wealth Discipline', color: '#10B981' };
  if (savingsRate != null && savingsRate >= 20) return { grade: 'A+', label: 'Strong Growth Momentum', color: '#2563EB' };
  if ((savingsRate != null && savingsRate >= 5) || doneTasksCount >= 3 || bestStreak >= 3) {
    return { grade: 'A', label: 'Balanced Executive Flow', color: '#6366F1' };
  }
  return { grade: 'B+', label: 'Active Tracking Mode', color: '#F59E0B' };
}

export function ExecutiveBriefSheet({ onClose }) {
  const {
    serverUser,
    activeWallets,
    transactions,
    activeTx,
    categories,
    activeRecurring,
    activeLifeTasks,
    activeLifeHabits,
    usdtRate,
    fxMap,
    settings,
  } = useStore();
  const { toast } = useUi();
  const [exporting, setExporting] = useState(false);

  const profile = useMemo(() => resolveUserProfile(settings, serverUser), [settings, serverUser]);
  const now = new Date();
  const monthLabel = `${TH_MONTHS[now.getMonth()]} ${yearOf(now.getFullYear(), settings.yearFormat)}`;

  const netWorthTHB = scopeBalance(activeWallets, transactions, null, fxMap);
  const monthTotals = useMemo(() => periodTotals(activeTx, 'month', now, fxMap), [activeTx, fxMap]); // eslint-disable-line
  const savingsRate =
    monthTotals.income > 0
      ? Math.round(((monthTotals.income - monthTotals.expense) / monthTotals.income) * 100)
      : null;

  const topCats = useMemo(() => {
    const map = new Map();
    for (const t of activeTx) {
      if (t.type !== 'expense' || !inPeriod(t, 'month', now)) continue;
      const v = txTHB(t, fxMap);
      if (v > 0) map.set(t.categoryId, (map.get(t.categoryId) || 0) + v);
    }
    return [...map.entries()]
      .map(([id, val]) => ({ name: categories.find((c) => c.id === id)?.name || 'อื่นๆ', val: round2(val) }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 4);
  }, [activeTx, categories, fxMap]); // eslint-disable-line

  const forecast = useMemo(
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

  const doneTasksCount = activeLifeTasks.filter((t) => t.status === 'done').length;
  const pendingTasksCount = activeLifeTasks.filter((t) => t.status !== 'done').length;
  const bestStreak = activeLifeHabits.reduce((mx, h) => Math.max(mx, computeHabitStreak(h.completedDates)), 0);
  const gradeInfo = computeWealthGrade(savingsRate, doneTasksCount, bestStreak);
  const hide = settings.hideBalance;

  const downloadExecutivePng = async () => {
    setExporting(true);
    try {
      const W = 1080;
      const H = 1380;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      const isDark = settings.theme === 'slate';

      // Background
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      if (isDark) {
        bgGrad.addColorStop(0, '#0F131A');
        bgGrad.addColorStop(1, '#171E2C');
      } else {
        bgGrad.addColorStop(0, '#F4F7FB');
        bgGrad.addColorStop(1, '#E8EFF8');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Main Card Surface
      const roundRect = (x, y, w, h, r, fill, stroke) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
      };

      const cardBg = isDark ? '#19202E' : '#FFFFFF';
      const subBg = isDark ? '#222B3D' : '#F4F6FA';
      const ink = isDark ? '#F8FAFC' : '#0F172A';
      const muted = isDark ? '#94A3B8' : '#64748B';
      const lineCol = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';

      roundRect(56, 56, W - 112, H - 112, 44, cardBg, lineCol);

      // Top Accent Banner
      const accentGrad = ctx.createLinearGradient(56, 56, W - 56, 260);
      accentGrad.addColorStop(0, 'rgba(37, 99, 235, 0.16)');
      accentGrad.addColorStop(1, 'rgba(16, 185, 129, 0.08)');
      roundRect(56, 56, W - 112, 220, 44, accentGrad, null);

      // Header Text
      ctx.fillStyle = '#2563EB';
      ctx.font = '700 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(`CE EXECUTIVE WEALTH BRIEF · ${profile.badgeLabel}`, 108, 128);

      ctx.fillStyle = ink;
      ctx.font = '800 46px system-ui, -apple-system, sans-serif';
      ctx.fillText(profile.displayName, 108, 192);

      ctx.fillStyle = muted;
      ctx.font = '500 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(`ประจำเดือน ${monthLabel} · ${activeWallets.length} บัญชีที่ติดตาม`, 108, 236);

      // Grade Pill
      roundRect(W - 250, 108, 142, 118, 28, subBg, lineCol);
      ctx.fillStyle = gradeInfo.color;
      ctx.font = '800 52px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(gradeInfo.grade, W - 179, 178);
      ctx.fillStyle = muted;
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('DISCIPLINE', W - 179, 208);
      ctx.textAlign = 'left';

      // Net Worth Focal Box
      roundRect(104, 310, W - 208, 210, 32, subBg, lineCol);
      ctx.fillStyle = muted;
      ctx.font = '600 25px system-ui, -apple-system, sans-serif';
      ctx.fillText('ทรัพย์สินสุทธิรวมทุกบัญชี (Total Net Worth)', 144, 366);
      ctx.fillStyle = ink;
      ctx.font = '800 66px system-ui, -apple-system, sans-serif';
      ctx.fillText(hide ? '฿ ••••••' : fmtTHB(netWorthTHB), 144, 448);
      ctx.fillStyle = '#2563EB';
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `คาดการณ์อีก 30 วัน: ${hide ? '••••' : fmtTHB(forecast.projectedNetWorth30d)}`,
        144,
        494,
      );

      // 3 KPI Boxes (Income, Expense, Savings Rate)
      const boxW = (W - 208 - 32) / 3;
      const kpis = [
        { label: 'รายรับเดือนนี้', val: hide ? '••••' : `+${fmtTHB(monthTotals.income)}`, col: '#10B981' },
        { label: 'รายจ่ายเดือนนี้', val: hide ? '••••' : `-${fmtTHB(monthTotals.expense)}`, col: '#F43F5E' },
        { label: 'อัตราการออมสุทธิ', val: savingsRate != null ? `${savingsRate}%` : '—', col: '#2563EB' },
      ];
      kpis.forEach((k, idx) => {
        const bx = 104 + idx * (boxW + 16);
        roundRect(bx, 550, boxW, 150, 26, subBg, lineCol);
        ctx.fillStyle = muted;
        ctx.font = '500 22px system-ui, -apple-system, sans-serif';
        ctx.fillText(k.label, bx + 26, 602);
        ctx.fillStyle = k.col;
        ctx.font = '800 34px system-ui, -apple-system, sans-serif';
        ctx.fillText(k.val, bx + 26, 662);
      });

      // Top Expense Categories Section
      ctx.fillStyle = ink;
      ctx.font = '700 28px system-ui, -apple-system, sans-serif';
      ctx.fillText('หมวดหมู่รายจ่ายสูงสุดประจำเดือน', 104, 764);

      if (topCats.length === 0) {
        ctx.fillStyle = muted;
        ctx.font = '500 24px system-ui, -apple-system, sans-serif';
        ctx.fillText('ยังไม่มีรายการรายจ่ายในเดือนนี้', 104, 820);
      } else {
        const maxCat = Math.max(1, topCats[0].val);
        topCats.forEach((c, idx) => {
          const cy = 796 + idx * 72;
          ctx.fillStyle = ink;
          ctx.font = '600 24px system-ui, -apple-system, sans-serif';
          ctx.fillText(c.name, 104, cy + 24);
          ctx.textAlign = 'right';
          ctx.fillText(hide ? '••••' : fmtTHB(c.val), W - 104, cy + 24);
          ctx.textAlign = 'left';
          roundRect(104, cy + 36, W - 208, 12, 6, subBg, null);
          const barW = Math.max(24, Math.round(((W - 208) * c.val) / maxCat));
          roundRect(104, cy + 36, barW, 12, 6, '#2563EB', null);
        });
      }

      // Life OS Discipline Footer Box
      roundRect(104, 1110, W - 208, 140, 28, subBg, lineCol);
      ctx.fillStyle = ink;
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      ctx.fillText('วินัยและการจัดการชีวิต (Life OS)', 140, 1162);
      ctx.fillStyle = muted;
      ctx.font = '500 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `งานสำเร็จสะสม ${doneTasksCount} รายการ  ·  งานค้าง ${pendingTasksCount} รายการ  ·  กิจวัตรสูงสุด ${bestStreak} วันติด`,
        140,
        1212,
        W - 280,
      );

      // Footer Watermark
      ctx.fillStyle = muted;
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CE Money Tracker Pro · Executive Finance & Life OS', W / 2, H - 78);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CE-Executive-Brief-${now.toISOString().slice(0, 7)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      sfx.profileSave();
      toast('บันทึกรูปการ์ดสรุปผู้บริหาร (PNG) แล้ว');
    } catch (err) {
      toast(err.message || 'สร้างรูปการ์ดไม่สำเร็จ');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Sheet title="การ์ดสรุปงบผู้บริหาร 1 หน้า (Executive Card)" onClose={onClose}>
      <div className="stack" style={{ gap: 15 }}>
        {/* On-Screen 1-Page Executive Wealth Card */}
        <section id="executive-wealth-card" className="card hero-focal stack" style={{ gap: 14, padding: '20px 18px' }}>
          <div className="between" style={{ alignItems: 'flex-start' }}>
            <div className="row" style={{ gap: 12, minWidth: 0 }}>
              <ProfileAvatar profile={profile} size={48} />
              <div className="col" style={{ gap: 2, minWidth: 0 }}>
                <span className="en" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--accent)', letterSpacing: '0.06em' }}>
                  EXECUTIVE WEALTH BRIEF
                </span>
                <span className="truncate" style={{ fontWeight: 700, fontSize: 16.5 }}>{profile.displayName}</span>
                <span className="label-xs">{monthLabel}</span>
              </div>
            </div>
            <div
              style={{
                padding: '6px 12px',
                borderRadius: 14,
                background: 'var(--bg-2)',
                border: '1px solid var(--line)',
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              <div className="en" style={{ fontWeight: 800, fontSize: 20, color: gradeInfo.color, lineHeight: 1.1 }}>
                {gradeInfo.grade}
              </div>
              <div className="en" style={{ fontSize: 9.5, color: 'var(--muted)', fontWeight: 700 }}>GRADE</div>
            </div>
          </div>

          <div style={{ padding: '14px', borderRadius: 16, background: 'var(--bg-2)', border: '1px solid var(--line)' }}>
            <div className="label-xs">ทรัพย์สินสุทธิรวมทุกบัญชี</div>
            <div className="num-xl" style={{ marginTop: 2 }}>{hide ? HIDDEN : fmtTHB(netWorthTHB)}</div>
            <div className="label-xs" style={{ marginTop: 4, color: 'var(--accent)', fontWeight: 600 }}>
              คาดการณ์อีก 30 วัน: {hide ? '••••' : fmtTHB(forecast.projectedNetWorth30d)}
            </div>
          </div>

          <div className="between" style={{ gap: 8 }}>
            <div className="col" style={{ gap: 1 }}>
              <span className="label-xs">รายรับเดือนนี้</span>
              <span className="num-md income">+{hide ? '••••' : fmtTHB(monthTotals.income)}</span>
            </div>
            <div className="col" style={{ gap: 1, alignItems: 'center' }}>
              <span className="label-xs">อัตราออม</span>
              <span className="num-md" style={{ color: 'var(--accent)' }}>
                {savingsRate != null ? `${savingsRate}%` : '—'}
              </span>
            </div>
            <div className="col" style={{ gap: 1, alignItems: 'flex-end' }}>
              <span className="label-xs">รายจ่ายเดือนนี้</span>
              <span className="num-md expense">-{hide ? '••••' : fmtTHB(monthTotals.expense)}</span>
            </div>
          </div>

          {topCats.length > 0 && (
            <div className="stack" style={{ gap: 7, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
              <span className="label-xs" style={{ fontWeight: 600 }}>หมวดรายจ่ายสูงสุดเดือนนี้</span>
              {topCats.map((c) => (
                <div key={c.name} className="between" style={{ fontSize: 13 }}>
                  <span>{c.name}</span>
                  <strong className="num">{hide ? '••••' : fmtTHB(c.val)}</strong>
                </div>
              ))}
            </div>
          )}

          <div
            className="between"
            style={{ paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: 12.5, color: 'var(--muted)' }}
          >
            <span>งานสำเร็จสะสม {doneTasksCount} รายการ</span>
            <span>กิจวัตรสูงสุด {bestStreak} วันติด 🔥</span>
          </div>
        </section>

        <div className="row" style={{ gap: 10 }}>
          <button
            id="btn-download-brief-png"
            type="button"
            className="btn-gold grow"
            disabled={exporting}
            onClick={downloadExecutivePng}
          >
            <PngIcon name="download-dark" size={17} className="keep-tone" />
            {exporting ? 'กำลังสร้างรูป...' : 'บันทึกรูปการ์ด (PNG)'}
          </button>
          <button
            id="btn-print-brief-pdf"
            type="button"
            className="btn-ghost"
            style={{ minHeight: 46, padding: '0 16px' }}
            onClick={() => {
              sfx.tap();
              window.print();
            }}
          >
            พิมพ์ / PDF
          </button>
        </div>
      </div>
    </Sheet>
  );
}
