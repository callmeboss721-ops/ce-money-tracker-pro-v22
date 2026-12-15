import React, { useMemo, useState } from "react";

/**
 * SovereignPassbookHero
 * Drop-in Passbook Spine replacing the 11-card pastel SaaS stack on Overview.jsx
 * Preserves all existing DOM IDs (#total-wallet-balance, #btn-eye, #bento-safe-spend,
 * #btn-open-runway, #btn-open-brief, #btn-quick-income, #btn-quick-expense,
 * #btn-quick-transfer, #btn-batch-slips, #indigo-budget-banner, #btn-open-cloud-ai).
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
  const [unit, setUnit] = useState("THB");
  const [selectedDay, setSelectedDay] = useState(0);

  const safeRate = Number(usdtRate) > 0 ? Number(usdtRate) : 34.5;

  const fmt = (amountTHB, signed = false) => {
    if (hideBalance) return signed && Number(amountTHB) < 0 ? "-•••••" : "•••••";
    const num = Number(amountTHB) || 0;
    const prefix = num < 0 ? "-" : signed && num > 0 ? "+" : "";
    const abs = Math.abs(num);
    if (unit === "USDT") {
      const val = abs / safeRate;
      return `${prefix}$${val.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
    return `${prefix}฿${Math.round(abs).toLocaleString("en-US")}`;
  };

  const runwaySeries = useMemo(() => {
    const base = Number(forecast30d?.currentNetWorthTHB ?? totalNetWorthTHB) || 0;
    const items = Array.isArray(forecast30d?.upcomingItems) ? forecast30d.upcomingItems : [];
    const today = new Date();
    const byOffset = new Map();

    for (const ev of items) {
      if (!ev?.dateYmd) continue;
      const target = new Date(`${ev.dateYmd}T00:00:00`);
      const diff = Math.max(
        0,
        Math.min(30, Math.round((target.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000))
      );
      if (!byOffset.has(diff)) byOffset.set(diff, []);
      byOffset.get(diff).push(ev);
    }

    const pts = [];
    let running = base;
    for (let d = 0; d <= 30; d += 1) {
      const evs = byOffset.get(d) || [];
      for (const ev of evs) {
        const amt = Number(ev.amountTHB) || 0;
        running += ev.type === "income" ? amt : -amt;
      }
      pts.push({ day: d, balanceTHB: running, events: evs });
    }
    return pts;
  }, [forecast30d, totalNetWorthTHB]);

  const chartGeometry = useMemo(() => {
    const W = 360;
    const H = 82;
    const vals = runwaySeries.map((p) => p.balanceTHB);
    const minV = Math.min(...vals) * 0.985;
    const maxV = Math.max(...vals) * 1.015;
    const span = Math.max(1, maxV - minV);
    const xOf = (d) => 8 + (d / 30) * (W - 16);
    const yOf = (v) => H - 8 - ((v - minV) / span) * (H - 18);

    const pathD = runwaySeries
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${xOf(pt.day).toFixed(1)} ${yOf(pt.balanceTHB).toFixed(1)}`)
      .join(" ");

    const active = runwaySeries[selectedDay] || runwaySeries[0];
    return {
      W,
      H,
      pathD,
      selX: xOf(active.day),
      selY: yOf(active.balanceTHB),
      active,
      markers: runwaySeries
        .filter((p) => p.events.length > 0)
        .map((p) => {
          const net = p.events.reduce((s, e) => s + (e.type === "income" ? Number(e.amountTHB || 0) : -Number(e.amountTHB || 0)), 0);
          return { day: p.day, cx: xOf(p.day), cy: yOf(p.balanceTHB), positive: net >= 0 };
        }),
    };
  }, [runwaySeries, selectedDay]);

  const shortfalls = Array.isArray(forecast30d?.shortfallWallets) ? forecast30d.shortfallWallets : [];
  const upcomingCount = Array.isArray(forecast30d?.upcomingItems) ? forecast30d.upcomingItems.length : 0;
  const monthlyCap = Number(budgetStats?.monthlyCap) || 0;
  const safePerDay = budgetStats?.safePerDay;
  const daysLeft = budgetStats?.daysLeft || 1;
  const usedPctRaw = Number(budgetStats?.usedPctRaw) || 0;
  const usedPctClamped = Number(budgetStats?.usedPctClamped) || 0;
  const remainingBudget = budgetStats?.remainingMonthBudget;

  return (
    <section className="sp-passbook" aria-label="สมุดคู่ฝากสภาพคล่องและพยากรณ์ 30 วัน">
      {/* 1. Hero Band: Safe-to-Spend Today & Unit/Mask Controls */}
      <div className="sp-band">
        <div className="sp-top-row">
          <span className="sp-caption">
            {safePerDay != null ? `งบใช้ได้จริงวันนี้ (เหลืออีก ${daysLeft} วัน)` : "งบใช้ได้จริงวันนี้"}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <div className="sp-cur-seg" role="group" aria-label="สลับสกุลเงินที่แสดง">
              <button
                type="button"
                className="sp-cur-btn sp-mono"
                aria-pressed={unit === "THB"}
                onClick={() => setUnit("THB")}
              >
                THB ฿
              </button>
              <button
                type="button"
                className="sp-cur-btn sp-mono"
                aria-pressed={unit === "USDT"}
                onClick={() => setUnit("USDT")}
              >
                USDT $
              </button>
            </div>
            <button
              id="btn-eye"
              type="button"
              className="sp-cur-btn"
              style={{ border: "1px solid var(--line)", background: "var(--bg-2)" }}
              onClick={onToggleHide}
              aria-label={hideBalance ? "แสดงยอดเงิน" : "ซ่อนยอดเงิน"}
            >
              {hideBalance ? "แสดงยอด" : "ซ่อนยอด"}
            </button>
          </div>
        </div>

        <button
          id="bento-safe-spend"
          type="button"
          className="sp-safe-btn"
          onClick={onOpenProfileStudio}
          title="แตะเพื่อตั้งเพดานรายจ่ายต่อเดือน"
        >
          <div className="sp-safe-value sp-mono">
            {safePerDay != null ? fmt(safePerDay, false) : "ตั้งเพดานรายเดือน"}
          </div>
          <div className="sp-top-row">
            <span className="sp-caption">
              {monthlyCap > 0
                ? `คำนวณจากเพดานเดือน ${fmt(monthlyCap)} หักจ่ายจริง ${fmt(monthTotals.expense)}`
                : "แตะที่นี่เพื่อกำหนดเพดานรายจ่ายต่อเดือนในหน้าโปรไฟล์"}
            </span>
            <span className={`sp-status-tag ${shortfalls.length > 0 ? "is-warn" : ""}`}>
              {shortfalls.length > 0 ? `รอเติมเงิน ${shortfalls.length} บัญชี` : "สภาพคล่อง 30 วันปกติ"}
            </span>
          </div>
        </button>
      </div>

      {/* 2. Flush 3-Column Tabular Metrics Strip */}
      <div className="sp-metrics-strip">
        <div className="sp-metric-cell" id="total-wallet-balance">
          <span className="sp-metric-lbl">ทรัพย์สินสุทธิ</span>
          <span className="sp-metric-val sp-mono">{fmt(totalNetWorthTHB, false)}</span>
        </div>
        <div className="sp-metric-cell">
          <span className="sp-metric-lbl">รายรับเดือนนี้</span>
          <span className="sp-metric-val sp-mono income">{fmt(monthTotals.income, true)}</span>
        </div>
        <div className="sp-metric-cell">
          <span className="sp-metric-lbl">รายจ่ายเดือนนี้</span>
          <span className="sp-metric-val sp-mono expense">{fmt(-Math.abs(monthTotals.expense || 0), true)}</span>
        </div>
      </div>

      {/* 3. Signature Interactive 30-Day Liquidity Runway Scrubber */}
      <div className="sp-band">
        <div className="sp-top-row">
          <button
            id="btn-open-runway"
            type="button"
            onClick={onOpenRunway}
            style={{ fontWeight: 600, fontSize: 14, textAlign: "left" }}
          >
            เส้นทางสภาพคล่องล่วงหน้า 30 วัน
          </button>
          <span className="sp-mono gold" style={{ fontWeight: 600, fontSize: 13 }}>
            {selectedDay === 0 ? "วันนี้: " : `อีก ${selectedDay} วัน: `}
            {fmt(chartGeometry.active.balanceTHB, false)}
          </span>
        </div>

        <div className="sp-runway-chart">
          <svg
            className="sp-runway-svg"
            viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label="กราฟคาดการณ์เงินคงเหลือล่วงหน้า 30 วัน"
          >
            <line
              x1="8"
              y1={chartGeometry.H - 8}
              x2={chartGeometry.W - 8}
              y2={chartGeometry.H - 8}
              stroke="var(--line)"
              strokeWidth="1"
            />
            <path d={chartGeometry.pathD} fill="none" stroke="var(--text-2)" strokeWidth="1.75" />
            <line
              x1={chartGeometry.selX}
              y1="4"
              x2={chartGeometry.selX}
              y2={chartGeometry.H - 8}
              stroke="var(--gold)"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
            {chartGeometry.markers.map((mk) => (
              <circle
                key={mk.day}
                cx={mk.cx}
                cy={mk.cy}
                r="3.4"
                fill={mk.positive ? "var(--income)" : "var(--expense)"}
              />
            ))}
            <circle
              cx={chartGeometry.selX}
              cy={chartGeometry.selY}
              r="4.8"
              fill="var(--gold)"
              stroke="var(--surface)"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        <div className="sp-slider-row">
          <span className="sp-caption sp-code">D+{selectedDay}</span>
          <input
            type="range"
            min="0"
            max="30"
            value={selectedDay}
            onChange={(e) => setSelectedDay(Number(e.target.value) || 0)}
            className="sp-slider"
            aria-label="เลื่อนดูยอดคงเหลือล่วงหน้า 30 วัน"
          />
          <span className="sp-caption sp-code">D+30</span>
        </div>

        <div className="sp-runway-callout">
          {chartGeometry.active.events.length > 0 ? (
            <>
              <span className="truncate">
                {chartGeometry.active.events[0].dateYmd} / {chartGeometry.active.events[0].title}
              </span>
              <span
                className={`sp-mono sp-nowrap ${
                  chartGeometry.active.events[0].type === "income" ? "income" : "expense"
                }`}
              >
                {fmt(
                  chartGeometry.active.events[0].type === "income"
                    ? chartGeometry.active.events[0].amountTHB
                    : -chartGeometry.active.events[0].amountTHB,
                  true
                )}
              </span>
            </>
          ) : shortfalls.length > 0 ? (
            <>
              <span className="truncate">
                {shortfalls[0].name} ต้องเติม {fmt(shortfalls[0].shortfallTHB, false)} ก่อนตัดรอบ
              </span>
              <span className="sp-mono gold sp-nowrap">1 USDT = ฿{safeRate.toFixed(2)}</span>
            </>
          ) : (
            <>
              <span className="truncate">
                {upcomingCount > 0
                  ? `บิลและรายการประจำรอตัดรอบ ${upcomingCount} รายการใน 30 วัน`
                  : "แตะหัวข้อด้านบนเพื่อเปิดตารางพยากรณ์รายกระเป๋า 30 วัน"}
              </span>
              <span className="sp-mono gold sp-nowrap">1 USDT = ฿{safeRate.toFixed(2)}</span>
            </>
          )}
        </div>
      </div>

      {/* 4. Consolidated Single Monthly Ceiling Bar (Replaces Dual Budget Rings) */}
      <div className="sp-band">
        <button
          id="indigo-budget-banner"
          type="button"
          className="sp-ceiling-btn"
          onClick={onOpenBudgets}
        >
          <div className="sp-top-row">
            <span className="sp-caption">
              เพดานงบรายจ่ายเดือนนี้ {activeBudgetsCount > 0 ? `(${activeBudgetsCount} หมวด)` : "(เตือนที่ขีด 70%)"}
            </span>
            <span className="sp-mono sp-caption">
              {monthlyCap > 0 ? `${Math.min(999, usedPctRaw)}%` : "ตั้งงบหมวดหมู่"}
            </span>
          </div>
          <div className="sp-ceiling-track" aria-hidden="true">
            <div
              className={`sp-ceiling-fill ${usedPctRaw >= 85 ? "is-over" : ""}`}
              style={{ width: `${monthlyCap > 0 ? usedPctClamped : 0}%` }}
            />
            <div className="sp-ceiling-notch" />
          </div>
          <div className="sp-top-row">
            <span className="sp-caption sp-mono">
              {monthlyCap > 0 && remainingBudget != null
                ? remainingBudget >= 0
                  ? `คงเหลือในงบ ${fmt(remainingBudget, false)}`
                  : `เกินเพดาน ${fmt(Math.abs(remainingBudget), false)}`
                : `จ่ายเดือนนี้แล้ว ${fmt(monthTotals.expense, false)}`}
            </span>
            {budgetStats?.savingsRate != null && (
              <span className="sp-caption sp-mono">อัตราออมสุทธิ {budgetStats.savingsRate}%</span>
            )}
          </div>
        </button>
      </div>

      {/* 5. Single Unified Action Strip (Zero Duplicate Launchpad Cards) */}
      <div className="sp-band">
        <div className="sp-action-strip">
          <button
            id="btn-quick-income"
            type="button"
            className="sp-act-btn is-primary"
            onClick={() => onQuickAdd && onQuickAdd("income")}
          >
            + รายรับ
          </button>
          <button
            id="btn-quick-expense"
            type="button"
            className="sp-act-btn"
            onClick={() => onQuickAdd && onQuickAdd("expense")}
          >
            − รายจ่าย
          </button>
          <button
            id="btn-quick-transfer"
            type="button"
            className="sp-act-btn"
            onClick={() => onQuickAdd && onQuickAdd("transfer")}
          >
            โอนย้าย
          </button>
          {onOpenBatchSlips && (
            <button
              id="btn-batch-slips"
              type="button"
              className="sp-act-btn"
              onClick={onOpenBatchSlips}
            >
              สแกนสลิป QR
            </button>
          )}
          {onOpenBrief && (
            <button
              id="btn-open-brief"
              type="button"
              className="sp-act-btn"
              onClick={onOpenBrief}
            >
              การ์ดสรุป 1 หน้า
            </button>
          )}
          {onOpenCloudHub && (
            <button
              id="btn-open-cloud-ai"
              type="button"
              className="sp-act-btn"
              onClick={onOpenCloudHub}
            >
              AI CFO & Cloud
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
