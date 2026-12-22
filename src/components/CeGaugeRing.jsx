import { useId } from 'react';

/**
 * Circular gauge — cyan→gold arc over a glass track, with the figure in the core.
 * Presentational only: callers pass a 0-100 value and the centre content.
 */
export default function CeGaugeRing({ value = 0, size = 104, thickness = 9, over = false, children }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gid = `ce-gauge-${uid}`;
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  const r = (size - thickness) / 2;
  const len = 2 * Math.PI * r;
  const c = size / 2;
  const stroke = over ? '#f06e86' : `url(#${gid})`;
  const dash = {
    strokeDasharray: `${len} ${len}`,
    strokeDashoffset: len * (1 - pct / 100),
    transform: `rotate(-90 ${c} ${c})`,
  };

  return (
    <div className="ce-gauge" style={{ width: size, height: size }}>
      <span className="ce-gauge-halo" aria-hidden="true" />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3fe0ff" />
            <stop offset="52%" stopColor="#f0d77b" />
            <stop offset="100%" stopColor="#d4af37" />
          </linearGradient>
        </defs>
        <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(240,215,123,0.14)" strokeWidth={thickness} />
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth={thickness * 2.2}
          strokeLinecap="round"
          className="ce-gauge-bloom"
          {...dash}
        />
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth={thickness}
          strokeLinecap="round"
          className="ce-gauge-arc"
          {...dash}
        />
      </svg>
      <div className="ce-gauge-core">{children}</div>
    </div>
  );
}
