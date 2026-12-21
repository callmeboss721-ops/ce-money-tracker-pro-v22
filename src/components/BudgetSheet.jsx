import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { Sheet, useUi } from './ui';
import { periodTotals } from '../lib/calc';
import { fmtTHB } from '../lib/format';

/** One simple monthly spending target — nothing else. */
export default function BudgetSheet({ onClose }) {
  const { settings, updateSettings, activeTx, activeBudgets, fxMap } = useStore();
  const { toast } = useUi();
  const budgetSum = (activeBudgets || []).reduce((s, b) => s + Number(b.amount || 0), 0);
  const current = Number(settings?.monthlySpendTarget) > 0 ? Number(settings.monthlySpendTarget) : budgetSum;
  const [value, setValue] = useState(current > 0 ? String(Math.round(current)) : '');

  const totals = useMemo(() => periodTotals(activeTx, 'month', new Date(), fxMap), [activeTx, fxMap]);
  const target = Number(String(value).replace(/,/g, '')) || 0;
  const usedPct = target > 0 ? Math.round((totals.expense / target) * 100) : 0;
  const remaining = target - totals.expense;

  const save = async () => {
    await updateSettings({ monthlySpendTarget: Math.max(0, Math.round(target)) });
    toast(target > 0 ? `ตั้งงบเดือนนี้ ${fmtTHB(target)}` : 'ปิดงบรายเดือนแล้ว');
    onClose();
  };

  return (
    <Sheet title="งบรายเดือน" onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <div className="c-soft">
          <div className="between">
            <span className="c-label">ใช้ไปเดือนนี้</span>
            <span className="c-pill">{usedPct}%</span>
          </div>
          <div className="c-amount" style={{ marginTop: 6 }}>{fmtTHB(totals.expense)}</div>
          <div className={`c-progress ${usedPct > 100 ? 'over' : ''}`} style={{ marginTop: 12 }}>
            <i style={{ width: `${Math.min(100, Math.max(0, usedPct))}%` }} />
          </div>
          {target > 0 && (
            <div className="c-sub" style={{ marginTop: 8 }}>
              {remaining >= 0 ? `เหลือ ${fmtTHB(remaining)}` : `เกินงบ ${fmtTHB(Math.abs(remaining))}`}
            </div>
          )}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <span className="c-label">งบเดือนนี้</span>
          <input
            id="budget-input"
            className="c-input"
            inputMode="decimal"
            placeholder="เช่น 20000"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))}
            aria-label="งบรายเดือน"
          />
        </div>

        <button type="button" className="c-btn c-btn-primary" onClick={save}>
          บันทึกงบ
        </button>
      </div>
    </Sheet>
  );
}
