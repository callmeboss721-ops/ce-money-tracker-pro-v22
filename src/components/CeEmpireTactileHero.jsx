import React, { useMemo, useState } from 'react';
import { Menu26Icon, SpaceDiorama } from './ui';

/**
 * CeEmpireTactileHero — Mobile-first clean layer
 * L2 Primary Metric → L3 Quick Actions (48px+) → L4 Safe-to-Spend (collapsible)
 * Secondary switches moved off homepage.
 */
export default function CeEmpireTactileHero({
  totalNetWorthTHB = 0,
  monthTotals = { income: 0, expense: 0, net: 0 },
  budgetStats = {},
  forecast30d = {},
  activeBudgetsCount = 0,
  hideBalance = false,
  usdtRate = 34.5,
  onToggleHide,
  onQuickAdd,
  onOpenBatchSlips,
  onOpenProfileStudio,
  onOpenRunway,
  onOpenBrief,
  onOpenBudgets,
  onOpenCloudHub,
}) {
  const [unit, setUnit] = useState('THB');
  const [dialDay, setDialDay] = useState(0);
  const [safeOpen, setSafeOpen] = useState(false);

  const fx = Number(usdtRate) > 0 ? Number(usdtRate) : 34.5;

  const fmt = (thb, signed = false) => {
    if (hideBalance) return signed && Number(thb) < 0 ? '-•••••' : '•••••';
    const num = Number(thb) || 0;
    const prefix = num < 0 ? '-' : signed && num > 0 ? '+' : '';
    const abs = Math.abs(num);
    if (unit === 'USDT') {
      return `${prefix}$${(abs / fx).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
    return `${prefix}฿${Math.round(abs).toLocaleString('en-US')}`;
  };

  const runwaySeries = useMemo(() => {
    const base = Number(forecast30d?.currentNetWorthTHB ?? totalNetWorthTHB) || 0;
    const items = Array.isArray(forecast30d?.upcomingItems) ? forecast30d.upcomingItems : [];
    const now = new Date();
    const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const map = new Map();

    for (const ev of items) {
      if (!ev?.dateYmd) continue;
      const d = Math.max(
        0,
        Math.min(30, Math.round((new Date(`${ev.dateYmd}T00:00:00`).getTime() - anchor) / 86400000)),
      );
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(ev);
    }

    const list = [];
    let running = base;
    for (let i = 0; i <= 30; i += 1) {
      const evs = map.get(i) || [];
      for (const ev of evs) {
        const amt = Number(ev.amountTHB) || 0;
        running += ev.type === 'income' ? amt : -amt;
      }
      list.push({ day: i, balanceTHB: running, events: evs });
    }
    return list;
  }, [forecast30d, totalNetWorthTHB]);

  const activePoint = runwaySeries[dialDay] || runwaySeries[0];
  const shortfalls = Array.isArray(forecast30d?.shortfallWallets) ? forecast30d.shortfallWallets : [];
  const monthlyCap = Number(budgetStats?.monthlyCap) || 0;
  const safePerDay = budgetStats?.safePerDay;
  const usedPctRaw = Number(budgetStats?.usedPctRaw) || 0;
  const usedPctClamped = Number(budgetStats?.usedPctClamped) || 0;

  const ticks = useMemo(() => {
    const arr = [];
    for (let i = 0; i <= 30; i += 1) {
      const deg = -225 + (i / 30) * 270;
      const rad = (deg * Math.PI) / 180;
      const r1 = 84;
      const r2 = i % 5 === 0 ? 97 : 92;
      arr.push({
        i,
        x1: (108 + Math.cos(rad) * r1).toFixed(1),
        y1: (108 + Math.sin(rad) * r1).toFixed(1),
        x2: (108 + Math.cos(rad) * r2).toFixed(1),
        y2: (108 + Math.sin(rad) * r2).toFixed(1),
      });
    }
    return arr;
  }, []);

  return (
    <section className="ce-empire-deck stack" style={{ gap: 12 }} aria-label="แผงควบคุมสภาพคล่อง CE EMPIRE">
      {/* L2 — Primary Metric */}
      <div className="card ce-empire-card">
        <div className="between" style={{ marginBottom: 6 }}>
          <span className="label-xs">มูลค่าพอร์ตทรัพย์สินสุทธิรวม</span>
          <div className="row" style={{ gap: 6 }}>
            <div className="ce-unit-pill" role="group" aria-label="สกุลเงินที่แสดง">
              <button
                type="button"
                className={`ce-unit-btn num ${unit === 'THB' ? 'on' : ''}`}
                aria-pressed={unit === 'THB'}
                onClick={() => setUnit('THB')}
              >
                THB ฿
              </button>
              <button
                type="button"
                className={`ce-unit-btn num ${unit === 'USDT' ? 'on' : ''}`}
                aria-pressed={unit === 'USDT'}
                onClick={() => setUnit('USDT')}
              >
                USDT $
              </button>
            </div>
            <button
              id="btn-eye"
              type="button"
              className="ce-mini-ghost"
              onClick={onToggleHide}
              aria-label={hideBalance ? 'แสดงยอด' : 'ซ่อนยอด'}
            >
              {hideBalance ? 'แสดง' : 'ซ่อน'}
            </button>
          </div>
        </div>

        <div className="between" style={{ gap: 12, marginBottom: 16 }}>
          <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
            <div id="total-wallet-balance" className="num-xl">
              {fmt(totalNetWorthTHB, false)}
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <span className="label-xs num">
                รายรับ <strong className="income">{fmt(monthTotals.income, true)}</strong>
              </span>
              <span className="label-xs num">
                รายจ่าย <strong className="expense">{fmt(-Math.abs(monthTotals.expense || 0), true)}</strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            className="ce-citadel-mini"
            onClick={onOpenBudgets}
            title="เป้าหมายเงินออม & อาณาจักรการเงิน"
            aria-label="เปิดเป้าหมายเงินออมและงบประมาณ"
          >
            <SpaceDiorama name="space-treasury-citadel" size={48} />
          </button>
        </div>

        {/* L3 — Quick Actions (touch ≥ 48px) */}
        <div className="ce-orb-grid ce-orb-grid--touch">
          <button id="btn-quick-income" type="button" className="ce-orb-item ce-orb-item--touch" onClick={() => onQuickAdd?.('income')}>
            <Menu26Icon name="act-income" size={48} />
            <span>รายรับ</span>
          </button>
          <button id="btn-quick-expense" type="button" className="ce-orb-item ce-orb-item--touch" onClick={() => onQuickAdd?.('expense')}>
            <Menu26Icon name="act-expense" size={48} />
            <span>รายจ่าย</span>
          </button>
          <button id="btn-quick-transfer" type="button" className="ce-orb-item ce-orb-item--touch" onClick={() => onQuickAdd?.('transfer')}>
            <Menu26Icon name="act-transfer" size={48} />
            <span>โอนย้าย</span>
          </button>
          <button id="btn-batch-slips" type="button" className="ce-orb-item ce-orb-item--touch" onClick={onOpenBatchSlips}>
            <Menu26Icon name="act-scan" size={48} />
            <span>สแกน QR</span>
          </button>
        </div>

        {/* Monthly budget target — keep compact */}
        <button
          id="indigo-budget-banner"
          type="button"
          className="ce-target-well"
          onClick={onOpenBudgets}
        >
          <div className="between" style={{ width: '100%' }}>
            <span className="label-xs">
              เพดานงบเดือนนี้ {activeBudgetsCount > 0 ? `(${activeBudgetsCount} หมวด)` : ''}
            </span>
            <span className="num-md" style={{ color: usedPctRaw > 100 ? 'var(--al)' : 'var(--s)', fontSize: 13 }}>
              {monthlyCap > 0 ? `${Math.min(999, usedPctRaw)}%` : 'ตั้งเพดาน ›'}
            </span>
          </div>
          <svg viewBox="0 0 210 112" className="ce-arc-svg" aria-hidden="true">
            <path d="M 24 98 A 81 81 0 0 1 186 98" fill="none" stroke="rgba(154,176,204,0.18)" strokeWidth="10" strokeLinecap="round" />
            <path
              d="M 24 98 A 81 81 0 0 1 186 98"
              fill="none"
              stroke={usedPctRaw > 100 ? 'var(--al)' : 'var(--s)'}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray="254"
              strokeDashoffset={(254 * (1 - usedPctClamped / 100)).toFixed(1)}
            />
            <path d="M 40 98 A 65 65 0 0 1 170 98" fill="none" stroke="rgba(154,176,204,0.12)" strokeWidth="7" strokeLinecap="round" />
            <path
              d="M 40 98 A 65 65 0 0 1 170 98"
              fill="none"
              stroke="var(--g)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray="204"
              strokeDashoffset={(204 * (1 - Math.min(1, usedPctClamped / 85))).toFixed(1)}
            />
          </svg>
          <div className="ce-target-caption">
            <span className="num-lg">{fmt(monthTotals.expense, false)}</span>
            <span className="label-xs">
              {monthlyCap > 0 ? ` / ${fmt(monthlyCap, false)}` : ' แตะเพื่อตั้งงบรายเดือน'}
            </span>
          </div>
        </button>
      </div>

      {/* L4 — Safe-to-Spend collapsible */}
      <div className="card ce-empire-card">
        <div className="between" style={{ gap: 8 }}>
          <button
            id="btn-open-runway"
            type="button"
            onClick={() => setSafeOpen((v) => !v)}
            style={{ textAlign: 'left', flex: 1, minWidth: 0 }}
            aria-expanded={safeOpen}
          >
            <div style={{ fontWeight: 700, fontSize: 15 }}>Safe-to-Spend &amp; เส้นทาง 30 วัน</div>
            <div className="label-xs">
              {safeOpen
                ? 'แตะเพื่อย่อ'
                : shortfalls.length > 0
                  ? `เตือนเติมเงิน ${shortfalls.length} บัญชี`
                  : safePerDay != null
                    ? `วันนี้ใช้ได้ ${fmt(safePerDay, false)} · เหลือ ${budgetStats?.daysLeft || 1} วัน`
                    : 'แตะเพื่อเปิดดูสภาพคล่อง'}
            </div>
          </button>
          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button id="btn-open-brief" type="button" className="ce-mini-ghost" onClick={onOpenBrief}>
              สรุป
            </button>
            <button
              type="button"
              className="ce-mini-ghost"
              onClick={() => setSafeOpen((v) => !v)}
              aria-label={safeOpen ? 'ย่อ' : 'ขยาย'}
            >
              {safeOpen ? '▾' : '▸'}
            </button>
          </div>
        </div>

        {safeOpen && (
          <div className="ce-rotary-stage">
            <div className="ce-rotary-box">
              <svg viewBox="0 0 216 216" className="ce-rotary-svg" aria-hidden="true">
                <circle cx="108" cy="108" r="100" fill="none" stroke="rgba(240,215,123,0.14)" strokeWidth="1" />
                {ticks.map((tk) => (
                  <line
                    key={tk.i}
                    x1={tk.x1}
                    y1={tk.y1}
                    x2={tk.x2}
                    y2={tk.y2}
                    stroke={tk.i <= dialDay ? (tk.i > 15 ? '#d4af37' : '#3fe0ff') : 'rgba(154,176,204,0.25)'}
                    strokeWidth={tk.i === dialDay ? '2.6' : '1.7'}
                    strokeLinecap="round"
                  />
                ))}
              </svg>
              <button
                id="bento-safe-spend"
                type="button"
                className="ce-rotary-knob"
                onClick={onOpenProfileStudio}
                title="แตะเพื่อปรับเพดานรายจ่ายต่อเดือน"
              >
                <span className="ce-knob-eyebrow">
                  {dialDay === 0 ? 'SAFE TODAY' : `RUNWAY D+${dialDay}`}
                </span>
                <span className="ce-knob-num num">
                  {dialDay === 0
                    ? safePerDay != null
                      ? fmt(safePerDay, false)
                      : 'ตั้งงบวัน'
                    : fmt(activePoint.balanceTHB, false)}
                </span>
                <span className="ce-knob-sub truncate" style={{ maxWidth: 118 }}>
                  {dialDay === 0
                    ? `เหลืออีก ${budgetStats?.daysLeft || 1} วัน`
                    : activePoint.events[0]?.title || 'ยอดสุทธิคาดการณ์'}
                </span>
              </button>
            </div>

            <div className="ce-slider-wrap">
              <span className="label-xs num">D+0</span>
              <input
                type="range"
                min="0"
                max="30"
                value={dialDay}
                onChange={(e) => setDialDay(Number(e.target.value) || 0)}
                className="ce-dial-slider"
                aria-label="เลื่อนดูสภาพคล่องล่วงหน้า 30 วัน"
              />
              <span className="label-xs num">D+30</span>
            </div>

            <button
              type="button"
              className="link"
              style={{ marginTop: 10, alignSelf: 'center' }}
              onClick={onOpenRunway}
            >
              เปิดรายละเอียดเส้นทาง 30 วัน ›
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
