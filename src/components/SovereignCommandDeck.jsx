import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Settings, Check, Clock, Sparkles } from 'lucide-react';
import { Sheet, useUi } from './ui';
import { useStore } from '../lib/store';
import { periodTotals } from '../lib/calc';
import { resolveUserProfile } from './ProfileStudio';

const DEFAULT_HABITS = [
  { id: 'deep_work', label: 'Deep Work', sub: '90 นาที', done: true },
  { id: 'movement', label: 'Movement', sub: '20 นาที+', done: true },
  { id: 'self_care', label: 'Self Care', sub: '1 อย่าง', done: true },
  { id: 'appearance', label: 'Appearance', sub: 'เช้า', done: true },
  { id: 'no_impulse', label: 'No Impulse', sub: 'ทั้งวัน', done: false },
  { id: 'evening_review', label: 'Evening Review', sub: '5 นาที', done: false },
];

const DEFAULT_MUSTS = [
  { id: 'm1', title: 'Deep Work 90 นาที', status: 'ยังไม่เริ่ม' },
  { id: 'm2', title: 'ปิดดีล CT รอบนี้', status: 'กำลังทำ' },
  { id: 'm3', title: 'ตรวจพอร์ต + บันทึก', status: 'รอ' },
];

function getThaiGreeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'สวัสดีตอนเช้า';
  if (h >= 12 && h < 18) return 'สวัสดีตอนบ่าย';
  return 'สวัสดีตอนเย็น';
}

const dayKey = () => {
  const d = new Date();
  return `ce-lifeos-day-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
function loadDay() {
  try { return JSON.parse(localStorage.getItem(dayKey()) || 'null'); } catch { return null; }
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

function getThaiDateLine() {
  const d = new Date();
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} • ${days[d.getDay()]}`;
}

export default function SovereignCommandDeck({ onOpenSettings, onQuickAdd }) {
  const { toast } = useUi();
  const { activeTx, activeBudgets, settings, serverUser, fxMap } = useStore();
  const displayName = useMemo(() => resolveUserProfile(settings, serverUser)?.displayName || 'YOUNGBOSS', [settings, serverUser]);
  const [hideBalance, setHideBalance] = useState(false);
  const onToggleHide = () => setHideBalance((v) => !v);
  const money = useMemo(() => {
    const now = new Date();
    const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const left = Math.max(1, dim - now.getDate() + 1);
    const month = periodTotals(activeTx || [], 'month', now, fxMap);
    const day = periodTotals(activeTx || [], 'day', now, fxMap);
    const sum = (activeBudgets || []).reduce((a, b) => a + Number(b.amount || 0), 0);
    const cap = Number(settings?.monthlySpendTarget) > 0 ? Number(settings.monthlySpendTarget) : sum;
    const safe = cap > 0 ? Math.max(0, Math.round((cap - month.expense + day.expense) / left)) : 0;
    return { safePerDay: safe, daysLeft: left, todayIncome: day.income, todayExpense: day.expense };
  }, [activeTx, activeBudgets, settings, fxMap]);
  const { safePerDay, todayIncome, todayExpense } = money;
  const saved = useMemo(loadDay, []);
  const [habits, setHabits] = useState(() => DEFAULT_HABITS.map((h) => ({ ...h, done: Boolean(saved?.habits?.[h.id]) })));
  const [musts, setMusts] = useState(() => DEFAULT_MUSTS.map((m) => ({ ...m, status: saved?.musts?.[m.id] || m.status })));
  const [closedAt, setClosedAt] = useState(saved?.closedAt || null);
  const [scoreOpen, setScoreOpen] = useState(false);
  const closed = Boolean(closedAt);
  useEffect(() => {
    try {
      localStorage.setItem(dayKey(), JSON.stringify({
        habits: Object.fromEntries(habits.map((h) => [h.id, h.done])),
        musts: Object.fromEntries(musts.map((m) => [m.id, m.status])),
        closedAt,
      }));
    } catch { /* ignore */ }
  }, [habits, musts, closedAt]);
  const [aiLoading, setAiLoading] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const doneHabits = habits.filter((h) => h.done).length;
  const doneMusts = musts.filter((m) => m.status === 'เสร็จ').length;

  const scores = useMemo(() => {
    const habitPct = Math.round((doneHabits / habits.length) * 100);
    const deep = habits.find((h) => h.id === 'deep_work')?.done;
    const focusPct = Math.min(100, 40 + (deep ? 30 : 0) + doneMusts * 10 + (doneMusts === 3 ? 10 : 0));
    const moneyPct = safePerDay > 0 ? Math.round(clamp(((safePerDay - todayExpense) / safePerDay) * 100, 20, 100)) : 20;
    const total = Math.round(moneyPct * 0.35 + habitPct * 0.4 + focusPct * 0.25);
    return { total, money: moneyPct, habit: habitPct, focus: focusPct };
  }, [doneHabits, habits, doneMusts, safePerDay, todayExpense]);

  const scoreColor = scores.total >= 70 ? '#34D399' : scores.total >= 50 ? '#F5B82E' : '#F87171';
  const r = 54;
  const circ = 2 * Math.PI * r;
  const offset = circ - (scores.total / 100) * circ;

  const fmtVal = (n, signed = false) => {
    if (hideBalance) return '•••••';
    const num = Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-US');
    if (!signed) return `฿${num}`;
    return `${Number(n) < 0 ? '-' : '+'}฿${num}`;
  };

  const toggleHabit = (id) => {
    if (closed) return;
    setHabits((prev) => prev.map((h) => (h.id === id ? { ...h, done: !h.done } : h)));
  };

  const updateMust = (id, status) => {
    if (closed) return;
    setMusts((prev) => prev.map((m) => (m.id === id ? { ...m, status } : m)));
  };

  const handleCloseDay = () => {
    setAiLoading(true);
    setTimeout(() => {
      setAiLoading(false);
      setSummaryOpen(true);
    }, 450);
  };

  return (
    <div
      className="stack"
      style={{
        gap: 14,
        background: '#070B14',
        borderRadius: 22,
        padding: 16,
        border: '1px solid rgba(245,184,46,0.18)',
        color: '#fff',
      }}
    >
      {/* Header */}
      <div className="between">
        <div className="row" style={{ gap: 8 }}>
          <img src="./icons/mark-192.png" alt="CE" width={28} height={28} style={{ borderRadius: 8 }} />
          <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: '-0.01em' }}>CE Life OS</span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 36, height: 36, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(245,184,46,0.18)' }}
            onClick={onToggleHide}
            aria-label="ซ่อนหรือแสดงยอด"
          >
            {hideBalance ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 36, height: 36, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(245,184,46,0.18)' }}
            onClick={onOpenSettings}
            aria-label="ตั้งค่า"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      {/* Greeting */}
      <div>
        <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
          {getThaiGreeting()}, {displayName}
        </div>
        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)' }}>{getThaiDateLine()}</div>
        {closed && <div style={{ fontSize: 12.5, color: '#F5B82E' }}>วันนี้ปิดแล้ว • สรุปเมื่อ {new Date(closedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false })}</div>}
      </div>

      {/* Life Score Ring */}
      <section
        role="button"
        tabIndex={0}
        onClick={() => setScoreOpen(true)}
        onKeyDown={(e) => e.key === 'Enter' && setScoreOpen(true)}
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(245,184,46,0.15)',
          borderRadius: 18,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          cursor: 'pointer',
        }}
      >
        <div style={{ position: 'relative', width: 126, height: 126, display: 'grid', placeItems: 'center' }}>
          <svg width={126} height={126} viewBox="0 0 126 126" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx="63" cy="63" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="10" />
            <circle
              cx="63"
              cy="63"
              r={r}
              fill="none"
              stroke={scoreColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
            />
          </svg>
          <div style={{ position: 'absolute', textAlign: 'center' }}>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>Life Score</div>
            <div className="num" style={{ fontSize: 30, fontWeight: 700, color: scoreColor, lineHeight: 1.1 }}>
              {scores.total}
            </div>
          </div>
        </div>
        <div className="num" style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.7)' }}>
          Money {scores.money} • Habit {scores.habit} • Focus {scores.focus}
        </div>
      </section>

      {/* Today's 3 Must */}
      <section className="stack" style={{ gap: 8 }}>
        <div style={{ fontSize: 14.5, fontWeight: 700 }}>3 สิ่งที่ต้องทำวันนี้</div>
        {musts.map((m, idx) => (
          <div
            key={m.id}
            className="between"
            style={{
              background: 'rgba(255,255,255,0.04)',
              border: `1px solid ${m.status === 'เสร็จ' ? 'rgba(52,211,153,0.4)' : 'rgba(245,184,46,0.15)'}`,
              borderRadius: 14,
              padding: '11px 13px',
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                {idx + 1}. {m.title}
              </div>
              <div style={{ fontSize: 11.5, color: m.status === 'เสร็จ' ? '#34D399' : 'rgba(255,255,255,0.55)' }}>
                สถานะ: {m.status}
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => updateMust(m.id, 'เสร็จ')}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  fontWeight: 700,
                  background: 'rgba(52,211,153,0.15)',
                  color: '#34D399',
                }}
              >
                เสร็จ
              </button>
              <button
                type="button"
                onClick={() => updateMust(m.id, 'เลื่อน')}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: 'rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.65)',
                }}
              >
                เลื่อน
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Habit Tracker (6-slot 2x3 grid) */}
      <section className="stack" style={{ gap: 8 }}>
        <div className="between">
          <span style={{ fontSize: 14.5, fontWeight: 700 }}>วินัยวันนี้</span>
          <span className="num" style={{ fontSize: 13, fontWeight: 700, color: '#F5B82E' }}>
            {doneHabits} / {habits.length}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {habits.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => toggleHabit(h.id)}
              disabled={closed}
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: `1px solid ${h.done ? '#F5B82E' : 'rgba(255,255,255,0.14)'}`,
                borderRadius: 13,
                padding: '10px 8px',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <div className="between" style={{ width: '100%' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}><img src={`./assets/ui/png/v9/life/habit-${h.id.replace(/_/g, '-')}.png`} alt="" width={22} height={22} style={{ objectFit: 'contain', background: 'transparent', border: 0 }} />{h.label}</span>
                {h.done && <Check size={13} color="#F5B82E" />}
              </div>
              <span style={{ fontSize: 11, color: h.done ? '#F5B82E' : 'rgba(255,255,255,0.55)' }}>
                {h.done ? '✓ เสร็จ' : h.sub}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Money Snapshot */}
      <section
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(245,184,46,0.15)',
          borderRadius: 18,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 700 }}>เงินวันนี้</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          <div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>งบใช้ได้</div>
            <div className="num" style={{ fontSize: 15, fontWeight: 700, color: '#F5B82E' }}>
              {fmtVal(safePerDay)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>รายรับ</div>
            <div className="num" style={{ fontSize: 15, fontWeight: 700, color: '#34D399' }}>
              {fmtVal(todayIncome, true)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>รายจ่าย</div>
            <div className="num" style={{ fontSize: 15, fontWeight: 700, color: '#F06E86' }}>
              {fmtVal(-Math.abs(todayExpense), true)}
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onQuickAdd?.('income')}
            style={{ minHeight: 38, fontSize: 13, color: '#34D399', borderColor: 'rgba(52,211,153,0.35)' }}
          >
            + รายรับ
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onQuickAdd?.('expense')}
            style={{ minHeight: 38, fontSize: 13, color: '#F06E86', borderColor: 'rgba(240,110,134,0.35)' }}
          >
            − รายจ่าย
          </button>
        </div>
      </section>


      {/* Close Day */}
      <button
        type="button"
        disabled={closed || aiLoading}
        onClick={handleCloseDay}
        style={{
          width: '100%', minHeight: 54, borderRadius: 14, fontWeight: 700, fontSize: 15,
          background: closed ? 'rgba(255,255,255,0.12)' : '#F5B82E',
          color: closed ? 'rgba(255,255,255,0.5)' : '#070B14',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}
      >
        {!closed && <Sparkles size={16} />}
        <span>{closed ? 'วันนี้ปิดแล้ว' : aiLoading ? 'กำลังประมวลผล...' : 'ปิดวัน • ให้ AI สรุป'}</span>
      </button>

      {scoreOpen && (
        <Sheet title="รายละเอียด Life Score" onClose={() => setScoreOpen(false)}>
          <div className="card stack" style={{ gap: 8 }}>
            <div className="between"><span className="label-xs">Money × 0.35</span><strong className="num">{scores.money}</strong></div>
            <div className="between"><span className="label-xs">Habit × 0.40</span><strong className="num">{scores.habit}</strong></div>
            <div className="between"><span className="label-xs">Focus × 0.25</span><strong className="num">{scores.focus}</strong></div>
            <div className="between"><span className="label-xs">รวม</span><strong className="num" style={{ color: scoreColor }}>{scores.total}</strong></div>
          </div>
        </Sheet>
      )}

      {/* End-of-Day AI Summary Bottom Sheet */}
      {summaryOpen && (
        <Sheet title="สรุปวันนี้" onClose={() => setSummaryOpen(false)}>
          <div className="stack" style={{ gap: 12 }}>
            <div className="card" style={{ gap: 6, display: 'flex', flexDirection: 'column' }}>
              <div className="between">
                <span className="label-xs">Life Score</span>
                <strong className="num" style={{ color: scoreColor }}>{scores.total}</strong>
              </div>
              <div className="between">
                <span className="label-xs">นิสัย</span>
                <strong className="num">{doneHabits}/{habits.length}</strong>
              </div>
              <div className="between">
                <span className="label-xs">งบใช้ไป / งบวันนี้</span>
                <strong className="num">
                  {fmtVal(todayExpense)} จาก {fmtVal(safePerDay)}
                </strong>
              </div>
            </div>

            <div className="card">
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, color: '#F5B82E' }}>AI แนะนำพรุ่งนี้</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.65 }}>
                <li>เน้น Deep Work ช่วงเช้า</li>
                <li>ปิดดีล CT ให้จบภายในวัน</li>
                <li>เก็บ Evening Review ก่อนนอน</li>
              </ul>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="btn-gold"
                onClick={() => {
                  setSummaryOpen(false);
                  setClosedAt(new Date().toISOString());
                  toast(`บันทึกแล้ว ${getThaiGreeting().replace('สวัสดี', 'สวัสดี')}`, 2800);
                }}
              >
                บันทึกและปิดวัน
              </button>
              <button type="button" className="btn-ghost" onClick={() => setSummaryOpen(false)}>
                แก้ไขก่อน
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
