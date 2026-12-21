import { useMemo } from 'react';
import { useStore } from '../lib/store';
import { periodTotals } from '../lib/calc';
import { fmtTHB, fmtCurrency, HIDDEN, TH_DAYS, TH_MONTHS_SHORT, yearOf } from '../lib/format';
import { CategoryIcon, PngIcon } from '../components/ui';
import CeGaugeRing from '../components/CeGaugeRing';
import { splitAppointments, timeText, reminderLabel, ymd } from '../lib/appointments';
import { weekKey } from '../lib/weeklyReport';

function greetingFor(hour) {
  if (hour < 5) return 'ดึกแล้ว';
  if (hour < 12) return 'สวัสดีตอนเช้า';
  if (hour < 17) return 'สวัสดีตอนบ่าย';
  return 'สวัสดีตอนเย็น';
}

export default function Today({ go, openTx, onQuickAdd, openMenu, openNotifications, onOpenBudget }) {
  const { activeTx, categories, settings, activeLifeTasks, activeBudgets, fxMap, notifications } = useStore();
  const now = new Date();
  const hide = Boolean(settings?.hideBalance);

  const totals = useMemo(() => periodTotals(activeTx, 'month', now, fxMap), [activeTx, fxMap]);
  const budgetSum = (activeBudgets || []).reduce((s, b) => s + Number(b.amount || 0), 0);
  const budget = Number(settings?.monthlySpendTarget) > 0 ? Number(settings.monthlySpendTarget) : budgetSum;
  const usedPct = budget > 0 ? Math.round((totals.expense / budget) * 100) : 0;
  const remaining = budget - totals.expense;

  const groups = useMemo(() => splitAppointments(activeLifeTasks, now), [activeLifeTasks]);
  const todayItems = [...groups.overdue, ...groups.today];
  const recent = activeTx.slice(0, 5);
  const unread = (notifications || []).filter((n) => !n.read).length;
  const weekPending = settings?.lastWeeklyReportSent !== weekKey(-1);

  const todayLabel = `${TH_DAYS[now.getDay()]} ${now.getDate()} ${TH_MONTHS_SHORT[now.getMonth()]} ${yearOf(now.getFullYear(), settings?.yearFormat)}`;

  return (
    <main className="c-screen">
      <header className="c-top">
        <div className="col" style={{ gap: 2 }}>
          <h1 className="c-title">{greetingFor(now.getHours())}</h1>
          <p className="c-sub">{todayLabel}</p>
        </div>
        <div className="c-top-actions">
          <button type="button" className="c-icon-btn" onClick={openNotifications} aria-label={`การแจ้งเตือน ${unread} รายการ`} style={{ position: 'relative' }}>
            <PngIcon name="bell-ring" size={18} />
            {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
          <button type="button" className="c-icon-btn" onClick={openMenu} aria-label="เมนูทั้งหมด">
            <PngIcon name="sliders" size={18} />
          </button>
        </div>
      </header>

      {/* เดือนนี้ */}
      <section className="c-card ce-hero">
        <div className="between">
          <span className="c-label">เดือนนี้ใช้ไป</span>
          <button type="button" className="c-link" onClick={onOpenBudget}>
            {budget > 0 ? 'แก้ไขงบ' : 'ตั้งงบ'} <PngIcon name="chevron-right" size={13} />
          </button>
        </div>
        <div className="ce-hero-main">
          <div className="col" style={{ gap: 8, minWidth: 0 }}>
            <div className="c-amount" style={{ color: 'var(--expense)' }}>
              {hide ? <span className="c-hide-num">฿ ••••••</span> : fmtTHB(totals.expense)}
            </div>
            <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
              <span className="c-sub">
                รับ <b className="c-num" style={{ color: 'var(--income)' }}>{hide ? '••••' : fmtTHB(totals.income)}</b>
              </span>
              <span className="c-sub">
                คงเหลือ <b className="c-num">{hide ? '••••' : `${totals.income - totals.expense < 0 ? '−' : '+'}${fmtTHB(totals.income - totals.expense)}`}</b>
              </span>
            </div>
          </div>
          <CeGaugeRing value={usedPct} over={usedPct > 100}>
            <span className="ce-gauge-val">{budget > 0 ? `${usedPct}%` : '—'}</span>
            <span className="ce-gauge-cap">{budget > 0 ? 'ของงบ' : 'ยังไม่ตั้งงบ'}</span>
          </CeGaugeRing>
        </div>
        {budget > 0 && (
          <div className="between ce-hero-foot">
            <span className="c-sub">งบ {fmtTHB(budget)}</span>
            <span className="c-sub" style={remaining < 0 ? { color: 'var(--expense)' } : undefined}>
              {remaining >= 0 ? `เหลือ ${fmtTHB(remaining)}` : `เกิน ${fmtTHB(Math.abs(remaining))}`}
            </span>
          </div>
        )}
      </section>

      {/* วันนี้มีอะไร */}
      <section className="c-section">
        <div className="c-section-head">
          <h2>วันนี้มีอะไร</h2>
          <button type="button" className="c-link" onClick={() => go('appointments')}>
            ทั้งหมด <PngIcon name="chevron-right" size={13} />
          </button>
        </div>
        {todayItems.length === 0 ? (
          <button type="button" className="c-soft c-empty" style={{ width: '100%' }} onClick={() => go('appointments')}>
            วันนี้ว่าง — แตะเพื่อเพิ่มนัดหมาย
          </button>
        ) : (
          <div className="c-group">
            {todayItems.map((t) => {
              const overdue = t.dueDate < ymd(now);
              return (
                <button key={t.id} type="button" className="c-row" onClick={() => go('appointments')}>
                  <span className="c-time" style={overdue ? { color: 'var(--expense)' } : undefined}>
                    {timeText(t) || '—'}
                  </span>
                  <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                    <span className="truncate c-row-title">{t.title}</span>
                    <span className="c-row-sub truncate">
                      {overdue ? 'เลยกำหนด' : Number(t.reminderLead) > 0 ? `เตือนก่อน ${reminderLabel(t.reminderLead)}` : 'วันนี้'}
                      {t.notes ? ` · ${t.notes}` : ''}
                    </span>
                  </div>
                  {overdue && <span className="c-pill warn">ค้าง</span>}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* บันทึกเร็ว */}
      <section className="c-split">
        <button type="button" className="c-btn c-btn-primary" onClick={() => onQuickAdd('expense')}>
          − รายจ่าย
        </button>
        <button type="button" className="c-btn c-btn-soft" onClick={() => onQuickAdd('income')}>
          + รายรับ
        </button>
      </section>

      {weekPending && (
        <button type="button" className="c-card" style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: 12 }} onClick={() => go('reports')}>
          <PngIcon name="file-spreadsheet" size={26} />
          <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
            <span className="c-row-title">สรุปสัปดาห์ที่แล้วพร้อมส่ง</span>
            <span className="c-row-sub">ดูแล้วส่งเข้า LINE หรือ Telegram</span>
          </div>
          <PngIcon name="chevron-right" size={16} />
        </button>
      )}

      {/* รายการล่าสุด */}
      <section className="c-section">
        <div className="c-section-head">
          <h2>รายการล่าสุด</h2>
          <button type="button" className="c-link" onClick={() => go('transactions')}>
            ดูทั้งหมด <PngIcon name="chevron-right" size={13} />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="c-soft c-empty">ยังไม่มีรายการ — เริ่มจากปุ่มด้านบน</div>
        ) : (
          <div className="c-group">
            {recent.map((t) => {
              const cat = categories.find((c) => c.id === t.categoryId);
              return (
                <button key={t.id} type="button" className="c-row" onClick={() => openTx(t)}>
                  <CategoryIcon cat={cat} size={34} />
                  <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                    <span className="truncate c-row-title">{t.note || cat?.name || 'รายการ'}</span>
                    <span className="c-row-sub truncate">
                      {cat?.name || (t.type === 'transfer' ? 'โอน' : 'ไม่ระบุหมวด')}
                    </span>
                  </div>
                  <span className="c-num" style={{ color: t.type === 'income' ? 'var(--income)' : 'var(--text)' }}>
                    {hide ? '••••' : `${t.type === 'income' ? '+' : '−'}${fmtCurrency(t.amount, t.currency)}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
