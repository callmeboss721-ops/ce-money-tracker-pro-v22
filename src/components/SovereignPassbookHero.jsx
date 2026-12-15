import React, { useMemo, useState } from 'react';
import { Menu26Icon, SpaceDiorama } from './ui';

/**
 * SovereignPassbookHero — CE EMPIRE Tactile Edition (v34)
 * Unifies the CE EMPIRE Obsidian Navy & 24K Bullion Gold Command Deck:
 *  - Total Net Worth + Safe-to-Spend Today + 3D Treasury Citadel Diorama
 *  - 4 Circular Tactile Action Orbs with bespoke 3D CE EMPIRE PNGs
 *  - Tactile 3D Obsidian & 24K Gold Rotary Dial (D+0..D+30 Liquidity Runway)
 *  - Dual-Arc Emerald (#44d895) + 24K Gold (#d4af37) Monthly Target Gauge
 *  - 4 Tactile Smart-Switch & Executive Command Tiles
 *
 * Preserves all 11 DOM IDs required by Overview & smoke tests:
 *  #total-wallet-balance, #btn-eye, #bento-safe-spend, #btn-open-runway,
 *  #btn-open-brief, #btn-quick-income, #btn-quick-expense, #btn-quick-transfer,
 *  #btn-batch-slips, #indigo-budget-banner, #btn-open-cloud-ai
 */
export default function SovereignPassbookHero({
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
  const [selectedDay, setSelectedDay] = useState(0);

  const safeRate = Number(usdtRate) > 0 ? Number(usdtRate) : 34.5;

  const fmt = (amountTHB, signed = false) => {
    if (hideBalance) return signed && Number(amountTHB) < 0 ? '-•••••' : '•••••';
    const num = Number(amountTHB) || 0;
    const prefix = num < 0 ? '-' : signed && num > 0 ? '+' : '';
    const abs = Math.abs(num);
    if (unit === 'USDT') {
      const val = abs / safeRate;
      return `${prefix}$${val.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
    return `${prefix}฿${Math.round(abs).toLocaleString('en-US')}`;
  };

  const runwaySeries = useMemo(() => {
    const base = Number(forecast30d?.currentNetWorthTHB ?? totalNetWorthTHB) || 0;
    const items = Array.isArray(forecast30d?.upcomingItems) ? forecast30d.upcomingItems : [];
    const today = new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const byOffset = new Map();

    for (const ev of items) {
      if (!ev?.dateYmd) continue;
      const target = new Date(`${ev.dateYmd}T00:00:00`);
      const diff = Math.max(0, Math.min(30, Math.round((target.getTime() - todayMidnight) / 86400000)));
      if (!byOffset.has(diff)) byOffset.set(diff, []);
      byOffset.get(diff).push(ev);
    }

    const pts = [];
    let running = base;
    for (let d = 0; d <= 30; d += 1) {
      const evs = byOffset.get(d) || [];
      for (const ev of evs) {
        const amt = Number(ev.amountTHB) || 0;
        running += ev.type === 'income' ? amt : -amt;
      }
      pts.push({ day: d, balanceTHB: running, events: evs });
    }
    return pts;
  }, [forecast30d, totalNetWorthTHB]);

  const activePoint = runwaySeries[selectedDay] || runwaySeries[0] || { day: 0, balanceTHB: totalNetWorthTHB, events: [] };
  const shortfalls = Array.isArray(forecast30d?.shortfallWallets) ? forecast30d.shortfallWallets : [];
  const upcomingCount = Array.isArray(forecast30d?.upcomingItems) ? forecast30d.upcomingItems.length : 0;

  const monthlyCap = Number(budgetStats?.monthlyCap) || 0;
  const safePerDay = budgetStats?.safePerDay;
  const daysLeft = budgetStats?.daysLeft || 1;
  const usedPctRaw = Number(budgetStats?.usedPctRaw) || 0;
  const usedPctClamped = Number(budgetStats?.usedPctClamped) || 0;
  const remainingBudget = budgetStats?.remainingMonthBudget;
  const savingsRate = budgetStats?.savingsRate;

  // Dual-Arc SVG Geometry (viewBox="0 0 210 118")
  // Outer Emerald Arc: R = 83 -> semicircle length = pi * 83 = 260.75
  // Inner 24K Gold Arc: R = 67 -> semicircle length = pi * 67 = 210.49
  const outerLen = 260.8;
  const innerLen = 210.5;
  const outerFillPct = monthlyCap > 0 ? usedPctClamped : Math.min(100, Math.round(((monthTotals.expense || 0) / Math.max(1, monthTotals.income || 30000)) * 100));
  const innerFillPct = savingsRate != null ? Math.max(0, Math.min(100, savingsRate)) : Math.max(0, 100 - outerFillPct);
  const outerOffset = outerLen * (1 - outerFillPct / 100);
  const innerOffset = innerLen * (1 - innerFillPct / 100);

  // Rotary Dial SVG Geometry (214x214, cx=107, cy=107, r=90)
  // 270deg active sweep from -135deg to +135deg
  const dialR = 90;
  const dialCirc = 2 * Math.PI * dialR; // ~565.49
  const dialMaxArc = dialCirc * 0.75; // ~424.11
  const dialProgress = selectedDay === 0 ? 0.08 : selectedDay / 30;
  const dialFilled = dialMaxArc * dialProgress;
  const knobAngleDeg = -135 + (selectedDay / 30) * 270;

  const dialTicks = useMemo(() => {
    const arr = [];
    for (let i = 0; i <= 30; i += 1) {
      const deg = -225 + (i / 30) * 270;
      const rad = (deg * Math.PI) / 180;
      const r1 = i % 5 === 0 ? 97 : 99;
      const r2 = 104;
      const hasEvent = (runwaySeries[i]?.events?.length || 0) > 0;
      arr.push({
        i,
        x1: 107 + Math.cos(rad) * r1,
        y1: 107 + Math.sin(rad) * r1,
        x2: 107 + Math.cos(rad) * r2,
        y2: 107 + Math.sin(rad) * r2,
        active: i <= selectedDay,
        major: i % 5 === 0,
        hasEvent,
      });
    }
    return arr;
  }, [runwaySeries, selectedDay]);

  return (
    <section className="ce-empire-card sp-passbook" aria-label="CE EMPIRE Tactile Command Deck">
      {/* BAND 1: Total Net Balance + Treasury Citadel Diorama + 4 Circular 3D Action Orbs */}
      <div className="ce-emp-band">
        <div className="ce-emp-top">
          <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
            <span className="label-xs" style={{ fontWeight: 700, color: 'var(--accent-2)' }}>
              CE EMPIRE TREASURY
            </span>
            <span
              className="num"
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(63, 224, 255, 0.12)',
                border: '1px solid rgba(63, 224, 255, 0.25)',
                color: 'var(--c, #3fe0ff)',
              }}
            >
              1 USDT = ฿{safeRate.toFixed(2)}
            </span>
          </div>

          <div className="row" style={{ gap: 6 }}>
            <div className="ce-unit-pill" role="group" aria-label="สกุลเงินหลัก">
              <button
                type="button"
                className="ce-unit-btn num"
                aria-pressed={unit === 'THB'}
                onClick={() => setUnit('THB')}
              >
                THB ฿
              </button>
              <button
                type="button"
                className="ce-unit-btn num"
                aria-pressed={unit === 'USDT'}
                onClick={() => setUnit('USDT')}
              >
                USDT $
              </button>
            </div>
            <button
              id="btn-eye"
              type="button"
              className="ce-ghost-pill"
              onClick={onToggleHide}
              aria-pressed={Boolean(hideBalance)}
              aria-label={hideBalance ? 'แสดงยอดเงิน' : 'ซ่อนยอดเงิน'}
            >
              {hideBalance ? 'แสดงยอด' : 'ซ่อนยอด'}
            </button>
          </div>
        </div>

        <div className="ce-net-row">
          <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
            <span className="label-xs">มูลค่าพอร์ตสุทธิรวม (66 แอป &amp; Web3)</span>
            <div id="total-wallet-balance" className="ce-net-val num">
              {fmt(totalNetWorthTHB, false)}
            </div>
            <button
              id="bento-safe-spend"
              type="button"
              onClick={onOpenProfileStudio}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                textAlign: 'left',
                marginTop: 2,
              }}
              title="แตะเพื่อตั้งเพดานรายจ่ายต่อเดือน"
            >
              <span className="label-xs" style={{ color: 'var(--text-2)' }}>
                งบใช้ได้จริงวันนี้:
              </span>
              <span className="num" style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--accent-2)' }}>
                {safePerDay != null ? fmt(safePerDay, false) : 'ตั้งเพดานเดือน ›'}
              </span>
              {safePerDay != null && (
                <span className="label-xs">· เหลือ {daysLeft} วัน</span>
              )}
            </button>
          </div>

          <button
            type="button"
            className="ce-citadel-mini"
            onClick={onOpenBudgets}
            title="เป้าหมายเงินออม & อาณาจักรการเงิน"
            aria-label="เปิดเป้าหมายเงินออมและงบประมาณ"
          >
            <SpaceDiorama name="space-treasury-citadel" size={58} />
          </button>
        </div>

        {/* 4 Circular Tactile Action Orbs with Bespoke 3D CE EMPIRE PNGs */}
        <div className="ce-circle-actions">
          <button
            id="btn-quick-income"
            type="button"
            className="ce-circle-act"
            onClick={() => onQuickAdd && onQuickAdd('income')}
          >
            <span className="ce-circle-orb" aria-hidden="true">
              <Menu26Icon name="act-income" size={34} />
            </span>
            <span>+ รายรับ</span>
          </button>

          <button
            id="btn-quick-expense"
            type="button"
            className="ce-circle-act"
            onClick={() => onQuickAdd && onQuickAdd('expense')}
          >
            <span className="ce-circle-orb" aria-hidden="true">
              <Menu26Icon name="act-expense" size={34} />
            </span>
            <span>− รายจ่าย</span>
          </button>

          <button
            id="btn-quick-transfer"
            type="button"
            className="ce-circle-act"
            onClick={() => onQuickAdd && onQuickAdd('transfer')}
          >
            <span className="ce-circle-orb" aria-hidden="true">
              <Menu26Icon name="act-transfer" size={34} />
            </span>
            <span>โอนย้าย</span>
          </button>

          <button
            id="btn-batch-slips"
            type="button"
            className="ce-circle-act"
            onClick={onOpenBatchSlips}
          >
            <span className="ce-circle-orb" aria-hidden="true">
              <Menu26Icon name="act-scan" size={34} />
            </span>
            <span>สแกน QR</span>
          </button>
        </div>
      </div>

      {/* Flush 3-Column Tabular Metrics Strip */}
      <div className="ce-metrics-strip">
        <div className="ce-metric-cell">
          <span className="ce-metric-lbl">งบใช้ได้วันนี้</span>
          <span className="ce-metric-val num" style={{ color: 'var(--accent-2)' }}>
            {safePerDay != null ? fmt(safePerDay, false) : fmt(Math.max(0, monthTotals.net || 0), false)}
          </span>
        </div>
        <div className="ce-metric-cell">
          <span className="ce-metric-lbl">รายรับเดือนนี้</span>
          <span className="ce-metric-val num income">{fmt(monthTotals.income, true)}</span>
        </div>
        <div className="ce-metric-cell">
          <span className="ce-metric-lbl">รายจ่ายเดือนนี้</span>
          <span className="ce-metric-val num expense">{fmt(-Math.abs(monthTotals.expense || 0), true)}</span>
        </div>
      </div>

      {/* BAND 2 (CENTER SIGNATURE): Tactile 3D Obsidian & 24K Gold Rotary Dial + Dual-Arc Monthly Target */}
      <div className="ce-emp-band">
        <div className="ce-rotary-grid">
          {/* Left: Tactile 3D Obsidian & 24K Gold Rotary Dial (30-Day Liquidity Runway) */}
          <div className="ce-rotary-wrap">
            <div className="ce-rotary-dial-box">
              <svg className="ce-rotary-svg" viewBox="0 0 214 214" aria-hidden="true">
                <defs>
                  <linearGradient id="ceDialGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#3fe0ff" />
                    <stop offset="52%" stopColor="#44d895" />
                    <stop offset="100%" stopColor="#d4af37" />
                  </linearGradient>
                </defs>

                {/* Precision Bezel Ticks (31 days: D+0..D+30) */}
                {dialTicks.map((tk) => (
                  <line
                    key={tk.i}
                    x1={tk.x1}
                    y1={tk.y1}
                    x2={tk.x2}
                    y2={tk.y2}
                    stroke={
                      tk.hasEvent
                        ? '#f0d77b'
                        : tk.active
                          ? '#3fe0ff'
                          : 'rgba(154, 176, 204, 0.24)'
                    }
                    strokeWidth={tk.major || tk.hasEvent ? 2 : 1.15}
                    strokeLinecap="round"
                  />
                ))}

                {/* 270° Background Track */}
                <circle
                  cx="107"
                  cy="107"
                  r={dialR}
                  fill="none"
                  stroke="rgba(154, 176, 204, 0.14)"
                  strokeWidth="7.5"
                  strokeLinecap="round"
                  strokeDasharray={`${dialMaxArc} ${dialCirc}`}
                  transform="rotate(135 107 107)"
                />

                {/* 270° Active Cyan -> Emerald -> 24K Gold Runway Sweep */}
                <circle
                  cx="107"
                  cy="107"
                  r={dialR}
                  fill="none"
                  stroke="url(#ceDialGrad)"
                  strokeWidth="7.5"
                  strokeLinecap="round"
                  strokeDasharray={`${dialFilled} ${dialCirc}`}
                  transform="rotate(135 107 107)"
                />
              </svg>

              <button
                type="button"
                className="ce-rotary-knob"
                onClick={() => setSelectedDay((d) => (d >= 30 ? 0 : d + 5))}
                title="แตะหมุนดูสภาพคล่องล่วงหน้า หรือเลื่อนแถบด้านล่าง"
              >
                {/* Physical Gold Indicator Dot on Knob Rim */}
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 6,
                    borderRadius: '50%',
                    transform: `rotate(${knobAngleDeg}deg)`,
                    pointerEvents: 'none',
                  }}
                >
                  <span
                    style={{
                      display: 'block',
                      width: 7,
                      height: 7,
                      margin: '0 auto',
                      borderRadius: '50%',
                      background: '#f0d77b',
                      boxShadow: '0 0 8px rgba(240, 215, 123, 0.85)',
                    }}
                  />
                </span>

                <span className="ce-knob-tag num">
                  {selectedDay === 0 ? 'D+0 · วันนี้' : `D+${selectedDay} · พยากรณ์`}
                </span>
                <span className="ce-knob-val num">
                  {fmt(activePoint.balanceTHB, false)}
                </span>
                <span className="ce-knob-sub truncate" style={{ maxWidth: 114 }}>
                  {activePoint.events.length > 0
                    ? `${activePoint.events.length} รายการตัดรอบ`
                    : shortfalls.length > 0
                      ? `รอเติม ${shortfalls.length} บัญชี`
                      : 'สภาพคล่องปกติ'}
                </span>
              </button>
            </div>

            <div className="ce-scrubber-row">
              <span className="label-xs num" style={{ fontWeight: 700, minWidth: 34 }}>
                D+{selectedDay}
              </span>
              <input
                type="range"
                min="0"
                max="30"
                value={selectedDay}
                onChange={(e) => setSelectedDay(Number(e.target.value) || 0)}
                className="ce-empire-slider"
                aria-label="หมุนลูกบิดดูสภาพคล่องล่วงหน้า 30 วัน"
              />
              <button
                id="btn-open-runway"
                type="button"
                onClick={onOpenRunway}
                className="label-xs"
                style={{ fontWeight: 700, color: 'var(--accent-2)', whiteSpace: 'nowrap' }}
              >
                ตาราง 30 วัน ›
              </button>
            </div>
          </div>

          {/* Right: Dual-Arc Emerald + 24K Gold Monthly Target Well */}
          <button
            id="indigo-budget-banner"
            type="button"
            className="ce-target-well"
            onClick={onOpenBudgets}
          >
            <div className="ce-emp-top" style={{ marginBottom: 2 }}>
              <span className="label-xs" style={{ fontWeight: 700 }}>
                เพดานงบรายเดือน {activeBudgetsCount > 0 ? `(${activeBudgetsCount} หมวด)` : ''}
              </span>
              <span
                className={`num ${usedPctRaw >= 85 ? 'expense' : 'income'}`}
                style={{ fontSize: 12, fontWeight: 800 }}
              >
                {monthlyCap > 0 ? `${Math.min(999, usedPctRaw)}%` : 'ตั้งงบ ›'}
              </span>
            </div>

            <svg className="ce-arc-svg" viewBox="0 0 210 118" aria-hidden="true">
              {/* Outer Track & Emerald Spending Progress Arc */}
              <path
                d="M 22 104 A 83 83 0 0 1 188 104"
                fill="none"
                stroke="rgba(154, 176, 204, 0.16)"
                strokeWidth="11"
                strokeLinecap="round"
              />
              <path
                d="M 22 104 A 83 83 0 0 1 188 104"
                fill="none"
                stroke={usedPctRaw >= 85 ? '#f06e86' : '#44d895'}
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={outerLen}
                strokeDashoffset={outerOffset}
              />

              {/* Inner Track & 24K Bullion Gold Savings/Buffer Arc */}
              <path
                d="M 38 104 A 67 67 0 0 1 172 104"
                fill="none"
                stroke="rgba(154, 176, 204, 0.12)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M 38 104 A 67 67 0 0 1 172 104"
                fill="none"
                stroke="#d4af37"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={innerLen}
                strokeDashoffset={innerOffset}
              />
            </svg>

            <div className="ce-target-readout">
              <div className="ce-target-spent num">
                {monthlyCap > 0 && remainingBudget != null
                  ? remainingBudget >= 0
                    ? `เหลือ ${fmt(remainingBudget, false)}`
                    : `เกินงบ ${fmt(Math.abs(remainingBudget), false)}`
                  : fmt(monthTotals.expense, false)}
              </div>
              <div className="ce-target-cap num">
                {monthlyCap > 0
                  ? `จ่ายแล้ว ${fmt(monthTotals.expense, false)} / งบ ${fmt(monthlyCap, false)}`
                  : 'แตะเพื่อตั้งงบรายหมวด & เป้าหมายออมเงิน'}
              </div>
              {savingsRate != null && (
                <div className="label-xs num" style={{ marginTop: 4, color: 'var(--accent-2)', fontWeight: 700 }}>
                  วงในทองคำ: อัตราออมสุทธิ {savingsRate}%
                </div>
              )}
            </div>
          </button>
        </div>

        {/* Live 30-Day Runway Event / Shortfall Callout */}
        <div className="ce-runway-callout">
          {activePoint.events.length > 0 ? (
            <>
              <span className="truncate">
                {activePoint.events[0].dateYmd} · {activePoint.events[0].title}
              </span>
              <span
                className={`num ${activePoint.events[0].type === 'income' ? 'income' : 'expense'}`}
                style={{ fontWeight: 700, whiteSpace: 'nowrap' }}
              >
                {fmt(
                  activePoint.events[0].type === 'income'
                    ? activePoint.events[0].amountTHB
                    : -activePoint.events[0].amountTHB,
                  true,
                )}
              </span>
            </>
          ) : shortfalls.length > 0 ? (
            <>
              <span className="truncate">
                {shortfalls[0].name} ต้องเติม {fmt(shortfalls[0].shortfallTHB, false)} ก่อนรอบบิล
              </span>
              <span className="num" style={{ color: 'var(--accent-2)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                เช็คตาราง ›
              </span>
            </>
          ) : (
            <>
              <span className="truncate">
                {upcomingCount > 0
                  ? `บิล & รายการประจำรอตัดรอบ ${upcomingCount} รายการใน 30 วันข้างหน้า`
                  : 'หมุนลูกบิด D+0..D+30 เพื่อจำลองกระแสเงินสดล่วงหน้า'}
              </span>
              <span className="num" style={{ color: 'var(--accent-2)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                30D RUNWAY
              </span>
            </>
          )}
        </div>
      </div>

      {/* BAND 3: 4 Tactile Smart-Switch & Executive Command Tiles */}
      <div className="ce-emp-band">
        <div className="ce-switch-grid">
          <button
            type="button"
            className="ce-switch-tile"
            aria-pressed={Boolean(hideBalance)}
            onClick={onToggleHide}
          >
            <div style={{ minWidth: 0 }}>
              <span className="ce-sw-name truncate">โหมดซ่อนยอด</span>
              <span className="ce-sw-sub truncate">Privacy Shield</span>
            </div>
            <span className="ce-sw-track" aria-hidden="true">
              <span className="ce-sw-knob" />
            </span>
          </button>

          <button
            type="button"
            className="ce-switch-tile"
            aria-pressed={unit === 'USDT'}
            onClick={() => setUnit((u) => (u === 'USDT' ? 'THB' : 'USDT'))}
          >
            <div style={{ minWidth: 0 }}>
              <span className="ce-sw-name truncate">หน่วย USDT $</span>
              <span className="ce-sw-sub num truncate">฿{safeRate.toFixed(2)} / USDT</span>
            </div>
            <span className="ce-sw-track" aria-hidden="true">
              <span className="ce-sw-knob" />
            </span>
          </button>

          {onOpenBrief && (
            <button
              id="btn-open-brief"
              type="button"
              className="ce-switch-tile"
              onClick={onOpenBrief}
            >
              <div style={{ minWidth: 0 }}>
                <span className="ce-sw-name truncate">การ์ดสรุป 1 หน้า</span>
                <span className="ce-sw-sub truncate">ส่งออก PNG / PDF</span>
              </div>
              <Menu26Icon name="menu-brief" size={28} />
            </button>
          )}

          {onOpenCloudHub && (
            <button
              id="btn-open-cloud-ai"
              type="button"
              className="ce-switch-tile"
              onClick={onOpenCloudHub}
            >
              <div style={{ minWidth: 0 }}>
                <span className="ce-sw-name truncate">AI CFO &amp; Cloud</span>
                <span className="ce-sw-sub truncate">Gemini · Base44</span>
              </div>
              <Menu26Icon name="menu-ai" size={28} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
