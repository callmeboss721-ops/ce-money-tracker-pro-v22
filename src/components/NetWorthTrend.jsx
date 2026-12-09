import { useEffect, useMemo, useState } from 'react';
import { fetchDailySnapshots } from '../lib/cloudConnectors';
import { fmtTHB } from '../lib/format';

const RANGES = [7, 14, 30];

export default function NetWorthTrend({ hide = false }) {
  const [range, setRange] = useState(14);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchDailySnapshots(range)
      .then((d) => alive && setItems(Array.isArray(d?.items) ? d.items : []))
      .catch(() => alive && setItems([]))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [range]);

  const pts = useMemo(() => [...items].reverse(), [items]);
  const W = 320, H = 96, P = 6;
  const geo = useMemo(() => {
    if (!pts.length) return null;
    const vals = pts.map((p) => p.totalNetWorthTHB);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const xy = pts.map((p, i) => [
      pts.length === 1 ? W / 2 : P + (i * (W - P * 2)) / (pts.length - 1),
      H - P - ((p.totalNetWorthTHB - min) / span) * (H - P * 2),
    ]);
    const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${H} L${xy[0][0].toFixed(1)},${H} Z`;
    return { xy, line, area };
  }, [pts]);

  const first = pts[0]?.totalNetWorthTHB || 0;
  const last = pts[pts.length - 1]?.totalNetWorthTHB || 0;
  const delta = last - first;
  const pct = first ? (delta / Math.abs(first)) * 100 : 0;
  const sel = active != null ? pts[active] : pts[pts.length - 1];
  const mask = (v) => (hide ? '••••' : fmtTHB(v));

  return (
    <section className="card stack" id="networth-trend" style={{ gap: 10 }}>
      <div className="between">
        <div className="col" style={{ gap: 1 }}>
          <h2 className="h2">แนวโน้มความมั่งคั่งสุทธิ</h2>
          <span className="label-xs">Daily Snapshots · Neon Cron 20:00 น.</span>
        </div>
        <div className="row" style={{ gap: 4 }}>
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`chip ${range === r ? 'active' : ''}`}
              style={{ width: 'auto', flexShrink: 0, padding: '4px 10px', ...(range === r ? { background: 'var(--accent, #2563eb)', color: '#fff', borderColor: 'transparent' } : {}) }}
              onClick={() => { setActive(null); setRange(r); }}
            >
              {r}D
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <span className="label-xs">กำลังโหลด...</span>
      ) : !geo ? (
        <span className="label-xs">ยังไม่มี Snapshot — ระบบจะบันทึกอัตโนมัติทุกวัน 20:00 น. หรือกดบันทึกได้ที่ Cloud Hub › Neon</span>
      ) : (
        <>
          <div className="between">
            <div className="col" style={{ gap: 1 }}>
              <span className="num-md">{mask(sel?.totalNetWorthTHB || 0)}</span>
              <span className="label-xs">{sel?.snapDate}</span>
            </div>
            <span className={`label-xs ${delta >= 0 ? 'income' : 'expense'}`} style={{ fontWeight: 700 }}>
              {delta >= 0 ? '▲' : '▼'} {hide ? '••' : `${fmtTHB(Math.abs(delta))} (${pct.toFixed(1)}%)`}
            </span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="กราฟความมั่งคั่งสุทธิรายวัน" onMouseLeave={() => setActive(null)}>
            <defs>
              <linearGradient id="nwFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={delta >= 0 ? '#10b981' : '#ef4444'} stopOpacity="0.35" />
                <stop offset="100%" stopColor={delta >= 0 ? '#10b981' : '#ef4444'} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geo.area} fill="url(#nwFill)" />
            <path d={geo.line} fill="none" stroke={delta >= 0 ? '#10b981' : '#ef4444'} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {geo.xy.map(([x, y], i) => (
              <g key={i} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} style={{ cursor: 'pointer' }}>
                <rect x={x - 10} y={0} width={20} height={H} fill="transparent" />
                <circle cx={x} cy={y} r={(active ?? pts.length - 1) === i ? 4.5 : 2.5} fill="#fff" stroke={delta >= 0 ? '#10b981' : '#ef4444'} strokeWidth="2" />
              </g>
            ))}
          </svg>
        </>
      )}
    </section>
  );
}
