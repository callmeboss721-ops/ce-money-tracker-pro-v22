import { useMemo, useState } from 'react';
import { fmtTHB, round2 } from '../lib/format';
import { sfx } from '../lib/soundFx';

const FALLBACK_PALETTE = ['#2563EB', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#64748B'];

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180; // 0 deg => 12 o'clock!
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildSectorPath(cx, cy, outerR, innerR, startAngle, endAngle) {
  const sweep = Math.max(0.01, endAngle - startAngle);
  if (sweep >= 359.95) {
    // Full single-slice ring or circle
    if (innerR > 0) {
      return [
        `M ${cx} ${cy - outerR}`,
        `A ${outerR} ${outerR} 0 1 1 ${cx - 0.01} ${cy - outerR}`,
        `Z`,
        `M ${cx} ${cy - innerR}`,
        `A ${innerR} ${innerR} 0 1 0 ${cx - 0.01} ${cy - innerR}`,
        `Z`,
      ].join(' ');
    }
    return [
      `M ${cx} ${cy - outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx - 0.01} ${cy - outerR}`,
      `Z`,
    ].join(' ');
  }

  const largeArc = sweep > 180 ? 1 : 0;
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, endAngle);

  if (innerR <= 0) {
    return [`M ${cx} ${cy}`, `L ${p1.x} ${p1.y}`, `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x} ${p2.y}`, 'Z'].join(' ');
  }

  const p3 = polarToCartesian(cx, cy, innerR, endAngle);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

/**
 * NameThatUI Interactive Pie / Donut Chart (https://namethatui.com/web/pie-donut-chart)
 * - Starts strictly at 12 o'clock (0° in top-origin polar math)
 * - Normalizes values & enforces ≤ 6 slices (collapses tail into "อื่นๆ")
 * - Uniform angular gap (`paddingAngle`) between slices
 * - Hovering or tapping a slice OR its legend row pops that slice out & updates center label
 * - Supports Donut (default, innerRadius > 0) ⇄ Pie (innerRadius = 0) toggle
 */
export default function InteractiveDonut({
  items = [],
  hide = false,
  tone = 'expense',
  totalLabel = 'รวมทั้งหมด',
  allowModeToggle = true,
  horizontal = false,
  onSelectSlice,
}) {
  const [pinnedId, setPinnedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [mode, setMode] = useState('donut'); // 'donut' | 'pie'

  const { normalized, total } = useMemo(() => {
    const valid = items
      .map((it, idx) => ({
        id: it.id ?? `slice-${idx}`,
        name: it.name || 'ไม่ระบุ',
        value: Math.max(0, Number(it.value || 0)),
        color:
          it.color && it.color !== '#7A8497'
            ? it.color
            : FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
        raw: it,
      }))
      .filter((it) => it.value > 0)
      .sort((a, b) => b.value - a.value);

    const sum = round2(valid.reduce((s, r) => s + r.value, 0));
    if (sum <= 0) return { normalized: [], total: 0 };

    let capped = valid;
    if (valid.length > 6) {
      const top5 = valid.slice(0, 5);
      const restVal = round2(valid.slice(5).reduce((s, r) => s + r.value, 0));
      capped = [
        ...top5,
        {
          id: '__others__',
          name: 'อื่นๆ',
          value: restVal,
          color: '#64748B',
          raw: null,
        },
      ];
    }

    const gapDeg = capped.length > 1 ? 2.6 : 0;
    let cursor = 0;
    const withAngles = capped.map((s) => {
      const share = s.value / sum;
      const rawSweep = share * 360;
      const startAngle = cursor + gapDeg / 2;
      const endAngle = Math.max(startAngle + 0.8, cursor + rawSweep - gapDeg / 2);
      const midAngle = (startAngle + endAngle) / 2;
      cursor += rawSweep;
      return {
        ...s,
        pct: share * 100,
        startAngle,
        endAngle,
        midAngle,
      };
    });

    return { normalized: withAngles, total: sum };
  }, [items]);

  if (!normalized.length || total <= 0) return null;

  const effectiveId = hoveredId ?? pinnedId;
  const activeSlice = normalized.find((s) => s.id === effectiveId) || null;
  const cx = 92;
  const cy = 92;
  const outerR = 78;
  const innerR = mode === 'donut' ? 50 : 0;

  return (
    <div className="stack" style={{ gap: 10 }}>
      {allowModeToggle && (
        <div className="between">
          <span className="label-xs">แตะกลีบกราฟหรือชื่อหมวดเพื่อดูยอดเฉพาะส่วน</span>
          <div className="seg" style={{ width: 132, minHeight: 30 }}>
            <button
              type="button"
              style={{ minHeight: 26, fontSize: 11.5, padding: '0 8px' }}
              className={mode === 'donut' ? 'on' : ''}
              onClick={() => {
                sfx.tap();
                setMode('donut');
              }}
            >
              Donut
            </button>
            <button
              type="button"
              style={{ minHeight: 26, fontSize: 11.5, padding: '0 8px' }}
              className={mode === 'pie' ? 'on' : ''}
              onClick={() => {
                sfx.tap();
                setMode('pie');
              }}
            >
              Pie
            </button>
          </div>
        </div>
      )}

      <div className={`nt-donut-layout ${horizontal ? 'horizontal' : ''}`}>
        <div className="nt-donut-stage">
          <svg
            viewBox="0 0 184 184"
            width="184"
            height="184"
            role="img"
            aria-label={`กราฟสัดส่วน ${normalized.length} หมวดหมู่ ยอดรวม ${fmtTHB(total)}`}
          >
            {normalized.map((s) => {
              const isSelected = activeSlice?.id === s.id;
              const isDimmed = activeSlice && !isSelected;
              const rad = ((s.midAngle - 90) * Math.PI) / 180;
              const dx = isSelected ? Math.cos(rad) * 6 : 0;
              const dy = isSelected ? Math.sin(rad) * 6 : 0;
              const d = buildSectorPath(cx, cy, outerR, innerR, s.startAngle, s.endAngle);

              return (
                <path
                  key={s.id}
                  d={d}
                  fill={s.color}
                  fillRule="evenodd"
                  className="nt-donut-slice"
                  style={{
                    transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`,
                    opacity: isDimmed ? 0.45 : 1,
                  }}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setHoveredId(s.id)}
                  onPointerLeave={(e) => e.pointerType === 'mouse' && setHoveredId(null)}
                  onClick={() => {
                    sfx.tap();
                    setPinnedId((prev) => (prev === s.id ? null : s.id));
                    if (onSelectSlice && s.id !== '__others__') onSelectSlice(s);
                  }}
                />
              );
            })}
          </svg>

          {mode === 'donut' && (
            <div className="nt-donut-center">
              <span className="label-xs truncate" style={{ maxWidth: 102, fontSize: 11.5 }}>
                {activeSlice ? activeSlice.name : totalLabel}
              </span>
              <span className={`num-md ${tone}`} style={{ fontSize: 14.5, lineHeight: 1.2 }}>
                {hide ? '••••' : fmtTHB(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice && (
                <span className="label-xs num" style={{ fontWeight: 700, color: activeSlice.color, fontSize: 11.5 }}>
                  {activeSlice.pct.toFixed(1)}%
                </span>
              )}
            </div>
          )}
        </div>

        {/* Synchronized Legend in exact slice order & color */}
        <div className="nt-donut-legend">
          {normalized.map((s) => {
            const isSelected = activeSlice?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className={`nt-donut-legend-row ${isSelected ? 'active' : ''}`}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHoveredId(s.id)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setHoveredId(null)}
                onClick={() => {
                  sfx.tap();
                  setPinnedId((prev) => (prev === s.id ? null : s.id));
                  if (onSelectSlice && s.id !== '__others__') onSelectSlice(s);
                }}
              >
                <span className="nt-donut-dot" style={{ background: s.color }} />
                <span className="truncate grow" style={{ fontWeight: isSelected ? 600 : 500, fontSize: 13.5 }}>
                  {s.name}
                </span>
                <span className="label-xs num" style={{ minWidth: 44, textAlign: 'right' }}>
                  {s.pct.toFixed(1)}%
                </span>
                <span className={`num-md ${tone}`} style={{ minWidth: 84, textAlign: 'right', fontSize: 13.5 }}>
                  {hide ? '••••' : fmtTHB(s.value)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
