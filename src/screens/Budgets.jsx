import { useState } from 'react';
import { useStore } from '../lib/store';
import { categorySpent, budgetLevel } from '../lib/calc';
import { fmtTHB, monthLabel, daysInMonth } from '../lib/format';
import { CategoryIcon, EmptyVisual, PngIcon, Menu26Icon, useUi } from '../components/ui';
import { BudgetForm } from '../components/forms';

const LEVEL_COLOR = { ok: 'var(--ok)', warn: 'var(--warn)', over: 'var(--expense)' };

const SMART_DEFAULT_BUDGETS = [
  ['exp-food', 9000],
  ['exp-travel', 4500],
  ['exp-utility', 3500],
  ['exp-tools', 3000],
  ['exp-shopping', 5000],
];

export default function Budgets({ embedded = false }) {
  const { activeBudgets, categories, transactions, settings, fxMap, saveBudget } = useStore();
  const { toast } = useUi();
  const [form, setForm] = useState(null);
  const [autoBusy, setAutoBusy] = useState(false);

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const hide = settings.hideBalance;
  const totalDays = daysInMonth(y, m);
  const daysLeft = Math.max(1, totalDays - now.getDate() + 1);
  const elapsedPct = Math.round((now.getDate() / totalDays) * 100);

  const rows = activeBudgets
    .map((b) => {
      const cat = categories.find((c) => c.id === b.categoryId);
      const spent = categorySpent(transactions, b.categoryId, y, m, fxMap);
      return { b, cat, spent, ...budgetLevel(spent, b.amount) };
    })
    .sort((a, b) => b.pct - a.pct);

  const totalBudget = rows.reduce((s, r) => s + r.b.amount, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  const totalLv = budgetLevel(totalSpent, totalBudget);
  const totalRemaining = Math.max(0, totalBudget - totalSpent);
  const safePerDay = totalBudget > 0 ? Math.round(totalRemaining / daysLeft) : 0;
  const paceOk = totalLv.pct <= elapsedPct + 5;

  const ringR = 26;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc - (Math.min(100, totalLv.pct) / 100) * ringCirc;

  const handleAutoSuggestBudgets = async () => {
    if (autoBusy) return;
    setAutoBusy(true);
    try {
      const existingIds = new Set(activeBudgets.map((b) => b.categoryId));
      const expCats = categories.filter((c) => c.type === 'expense' && !c.deletedAt);
      const candidates = [];

      // 1. Prioritize categories with actual spending this month
      for (const c of expCats) {
        if (existingIds.has(c.id)) continue;
        const spent = categorySpent(transactions, c.id, y, m, fxMap);
        if (spent > 0) {
          const suggested = Math.max(1000, Math.ceil((spent * 1.25) / 500) * 500);
          candidates.push([c.id, suggested]);
        }
      }

      // 2. Fill up with smart executive defaults if fewer than 4 budgets exist
      for (const [catId, defAmt] of SMART_DEFAULT_BUDGETS) {
        if (existingIds.has(catId) || candidates.some(([id]) => id === catId)) continue;
        if (expCats.some((c) => c.id === catId)) {
          candidates.push([catId, defAmt]);
        }
        if (existingIds.size + candidates.length >= 5) break;
      }

      if (candidates.length === 0) {
        toast('ตั้งงบประมาณครอบคลุมหมวดหลักครบแล้ว');
        return;
      }

      for (const [categoryId, amount] of candidates) {
        await saveBudget({ categoryId, amount });
      }
      toast(`สร้างงบประมาณอัจฉริยะเพิ่ม ${candidates.length} หมวดเรียบร้อย`);
    } catch (err) {
      toast(err?.message || 'ตั้งงบอัตโนมัติไม่สำเร็จ');
    } finally {
      setAutoBusy(false);
    }
  };

  const content = (
    <>
      <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="label-xs">
          {monthLabel(y, m, settings.yearFormat)} · เหลือ {daysLeft} วัน ({elapsedPct}% ของเดือน)
        </span>
        <div className="row" style={{ gap: 6 }}>
          <button
            id="btn-auto-budget"
            type="button"
            className="btn-ghost"
            style={{ minHeight: 36, padding: '0 11px', fontSize: 12.5, borderRadius: 999 }}
            disabled={autoBusy}
            onClick={handleAutoSuggestBudgets}
            title="วิเคราะห์และตั้งงบประมาณหมวดหลักอัตโนมัติ"
          >
            <Menu26Icon name="menu-ai" size={20} />
            <span>{autoBusy ? 'กำลังตั้งงบ…' : 'ตั้งงบอัตโนมัติ'}</span>
          </button>
          <button
            id="btn-add-budget"
            type="button"
            className="btn-ghost"
            style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5, borderRadius: 999 }}
            onClick={() => setForm({})}
          >
            <PngIcon name="plus" size={15} />
            <span>เพิ่มงบ</span>
          </button>
        </div>
      </div>

      {rows.length > 0 && (
        <section
          className="card stack"
          style={{
            gap: 12,
            background: totalLv.level === 'over' ? 'var(--pastel-rose)' : totalLv.level === 'warn' ? 'var(--pastel-peach)' : 'var(--pastel-mint)',
            borderColor: totalLv.level === 'over' ? 'var(--pastel-rose-bd)' : totalLv.level === 'warn' ? 'var(--pastel-peach-bd)' : 'var(--pastel-mint-bd)',
          }}
        >
          <div className="between" style={{ gap: 12 }}>
            <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="label-xs" style={{ fontWeight: 700, letterSpacing: '0.05em', color: LEVEL_COLOR[totalLv.level] }}>
                  BUDGET PACE TRACKER
                </span>
                <span className="menu-hint-pill">
                  {paceOk ? '✓ จังหวะใช้จ่ายตามแผน' : '⚡ ใช้เร็วกว่าสัดส่วนวัน'}
                </span>
              </div>
              <div className="row" style={{ alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
                <span className="num-lg" style={{ color: 'var(--text)' }}>
                  {hide ? '••••' : fmtTHB(totalSpent)}
                </span>
                <span className="label-xs num">/ {hide ? '••••' : fmtTHB(totalBudget)}</span>
              </div>
              <span className="label-xs">
                งบใช้ได้ปลอดภัยเฉลี่ย <strong className="num" style={{ color: 'var(--text)' }}>{hide ? '••••' : fmtTHB(safePerDay)}/วัน</strong> · คงเหลือรวม{' '}
                <strong className="num">{hide ? '••••' : fmtTHB(totalRemaining)}</strong>
              </span>
            </div>

            <div style={{ position: 'relative', width: 66, height: 66, flexShrink: 0 }}>
              <svg width="66" height="66" viewBox="0 0 66 66" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="33" cy="33" r={ringR} fill="none" stroke="var(--line)" strokeWidth="6" />
                <circle
                  cx="33"
                  cy="33"
                  r={ringR}
                  fill="none"
                  stroke={LEVEL_COLOR[totalLv.level]}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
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
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: LEVEL_COLOR[totalLv.level],
                }}
              >
                {totalLv.pct.toFixed(0)}%
              </div>
            </div>
          </div>

          <div className="progress">
            <i style={{ width: `${Math.min(100, totalLv.pct)}%`, background: LEVEL_COLOR[totalLv.level] }} />
          </div>
        </section>
      )}

      {rows.length === 0 ? (
        <EmptyVisual
          kind="budget"
          title="ยังไม่ได้ตั้งงบประมาณรายหมวด"
          subtitle="คุมเพดานรายจ่ายรายเดือน คำนวณงบใช้ได้ต่อวัน และแจ้งเตือนอัตโนมัติเมื่อถึง 70% และ 100%"
        >
          <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn-gold"
              style={{ width: 'auto', padding: '0 18px' }}
              disabled={autoBusy}
              onClick={handleAutoSuggestBudgets}
            >
              <Menu26Icon name="menu-ai" size={20} />
              <span>ตั้งงบอัตโนมัติในแตะเดียว</span>
            </button>
            <button
              type="button"
              className="btn-ghost"
              style={{ width: 'auto', padding: '0 16px' }}
              onClick={() => setForm({})}
            >
              <PngIcon name="plus" size={16} />
              <span>กำหนดเอง</span>
            </button>
          </div>
        </EmptyVisual>
      ) : (
        rows.map(({ b, cat, spent, pct, level }) => {
          const left = b.amount - spent;
          const catDailyLeft = left > 0 ? Math.round(left / daysLeft) : 0;
          return (
            <button
              key={b.id}
              type="button"
              className={`card ${level === 'ok' ? '' : level}`}
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => setForm(b)}
            >
              <div className="row">
                <CategoryIcon cat={cat} />
                <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                  <span className="truncate" style={{ fontWeight: 600 }}>{cat?.name || 'หมวดหมู่'}</span>
                  <span className="label-xs">
                    เพดาน <span className="num">{hide ? '••••' : fmtTHB(b.amount)}</span>
                    {left > 0 && !hide ? ` · เฉลี่ยเหลือ ${fmtTHB(catDailyLeft)}/วัน` : ''}
                  </span>
                </div>
                {level === 'ok' && pct <= elapsedPct && (
                  <span className="menu-hint-pill" style={{ color: 'var(--ok)' }}>ตามเกณฑ์</span>
                )}
                {level === 'warn' && (
                  <span className="chip warn"><PngIcon name="alert" size={14} />ใกล้ลิมิต</span>
                )}
                {level === 'over' && (
                  <span className="chip over"><PngIcon name="alert-danger" size={14} />เกินงบ</span>
                )}
              </div>
              <div className="progress" style={{ margin: '11px 0 8px' }}>
                <i style={{ width: `${Math.min(100, pct)}%`, background: LEVEL_COLOR[level] }} />
              </div>
              <div className="between">
                <span className="label-xs">
                  ใช้ไป <span className="num">{hide ? '••••' : fmtTHB(spent)}</span> ({pct.toFixed(0)}%)
                </span>
                {left >= 0 ? (
                  <span className="label" style={{ color: LEVEL_COLOR[level] }}>
                    เหลือ <b className="num">{hide ? '••••' : fmtTHB(left)}</b>
                  </span>
                ) : (
                  <span className="label expense">
                    เกินไป <b className="num">{hide ? '••••' : fmtTHB(Math.abs(left))}</b>
                  </span>
                )}
              </div>
            </button>
          );
        })
      )}

      {form && <BudgetForm initial={form.id ? form : null} onClose={() => setForm(null)} />}
    </>
  );

  if (embedded) return <div className="stack" style={{ gap: 14 }}>{content}</div>;
  return (
    <main className="screen stack" style={{ gap: 16 }}>
      <h1 className="h1" style={{ paddingTop: 4 }}>งบประมาณ</h1>
      {content}
    </main>
  );
}
