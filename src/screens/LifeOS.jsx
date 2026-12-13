import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { fmtTHB, fmtCurrency, HIDDEN } from '../lib/format';
import { detectMerchantCode } from '../lib/merchantRules';
import { sfx } from '../lib/soundFx';
import {
  Sheet,
  MerchantLogo,
  HeroCaustics,
  EmptyVisual,
  Icon,
  PngBadge,
  PngIcon,
  Menu26Icon,
  NumericStepper,
  useUi,
} from '../components/ui';
import { ManifestLifeView } from '../components/manifest';

const AREAS = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'today', label: 'วันนี้ / ด่วน' },
  { id: 'personal', label: 'ชีวิตส่วนตัว' },
  { id: 'business', label: 'ธุรกิจ / งาน' },
  { id: 'finance', label: 'การเงิน / บิล' },
  { id: 'health', label: 'สุขภาพ' },
  { id: 'done', label: 'เสร็จแล้ว' },
];

const AREA_META = {
  personal: { label: 'ส่วนตัว', color: '#C4AEFF' },
  business: { label: 'ธุรกิจ/งาน', color: '#60A5FA' },
  finance: { label: 'การเงิน/บิล', color: '#E4C98B' },
  health: { label: 'สุขภาพ', color: '#34D399' },
};

const PRIO_META = {
  urgent: { label: 'ด่วนที่สุด', color: '#FF6472', bg: 'rgba(255, 100, 114, 0.14)' },
  high: { label: 'สำคัญสูง', color: '#F59E42', bg: 'rgba(245, 158, 66, 0.14)' },
  normal: { label: 'ปกติ', color: '#A5ACB8', bg: 'rgba(255, 255, 255, 0.06)' },
  low: { label: 'ทั่วไป', color: '#6E7685', bg: 'rgba(255, 255, 255, 0.04)' },
};

const STARTER_HABITS = [
  { title: 'เช็กบัญชี & สแกนสลิปประจำวัน', icon: 'wallet', color: '#E4C98B' },
  { title: 'ออกกำลังกาย / ขยับร่างกาย 30 นาที', icon: 'heart-pulse', color: '#34D399' },
  { title: 'โฟกัสงานสำคัญ (Deep Work)', icon: 'briefcase', color: '#60A5FA' },
  { title: 'อ่านหนังสือ / พัฒนาตัวเอง', icon: 'graduation-cap', color: '#C4AEFF' },
];

function localTodayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeHabitStreak(completedDates = []) {
  const set = new Set(completedDates);
  const base = new Date();
  const fmt = (dt) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const today = fmt(base);
  const yestDt = new Date(base);
  yestDt.setDate(yestDt.getDate() - 1);
  const yest = fmt(yestDt);

  let cursor = set.has(today) ? new Date(base) : set.has(yest) ? yestDt : null;
  if (!cursor) return 0;
  let streak = 0;
  while (set.has(fmt(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getLast7Days() {
  const thShort = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const out = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const ymd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    out.push({
      ymd,
      dayNum: dt.getDate(),
      dayLabel: thShort[dt.getDay()],
      isToday: i === 0,
    });
  }
  return out;
}

function buildGoogleCalendarAddUrl(task) {
  const title = encodeURIComponent(task.title || 'สิ่งที่ต้องทำ');
  const details = encodeURIComponent(
    [
      task.notes || '',
      task.linkedTx?.amount > 0
        ? `ยอดเชื่อมบัญชี: ${task.linkedTx.type === 'income' ? '+' : '-'}฿${task.linkedTx.amount}`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  const ymd = (task.dueDate || localTodayYmd()).replace(/-/g, '');
  let datesParam = `${ymd}/${ymd}`;
  if (task.dueDate && task.dueTime && /^\d{2}:\d{2}$/.test(task.dueTime)) {
    const start = new Date(`${task.dueDate}T${task.dueTime}:00+07:00`);
    const end = new Date(start.getTime() + 45 * 60 * 1000);
    const toG = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    datesParam = `${toG(start)}/${toG(end)}`;
  } else {
    const baseStr = task.dueDate || localTodayYmd();
    const [y, m, d] = baseStr.split('-').map(Number);
    const nextYmd = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, '');
    datesParam = `${ymd}/${nextYmd}`;
  }
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${datesParam}&details=${details}`;
}

export default function LifeOS({ go }) {
  const {
    activeLifeTasks,
    activeLifeHabits,
    activeLifeGoals,
    lifeSync,
    botConfigured,
    settings,
    saveLifeTask,
    deleteLifeTask,
    completeTaskWithTx,
    saveLifeHabit,
    toggleLifeHabit,
    deleteLifeHabit,
    saveLifeGoal,
    deleteLifeGoal,
    updateSettings,
  } = useStore();
  const { toast } = useUi();

  const [subTab, setSubTab] = useState('manifest');
  const [areaFilter, setAreaFilter] = useState('all');
  const [quickTitle, setQuickTitle] = useState('');
  const [taskModal, setTaskModal] = useState(null);
  const [habitModal, setHabitModal] = useState(null);
  const [goalModal, setGoalModal] = useState(null);
  const [syncSheet, setSyncSheet] = useState(false);
  const [bookingId, setBookingId] = useState(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [focusMins, setFocusMins] = useState(25);
  const [focusSecLeft, setFocusSecLeft] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  useEffect(() => {
    if (!focusRunning) return undefined;
    const t = setInterval(() => {
      setFocusSecLeft((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          sfx.taskDone({ force: true });
          toast('ครบเวลาโฟกัสแล้ว! ยอดเยี่ยมมาก 🎉');
          return focusMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [focusRunning, focusMins, toast]);

  const selectFocusPreset = (mins) => {
    sfx.tap();
    setFocusRunning(false);
    setFocusMins(mins);
    setFocusSecLeft(mins * 60);
  };

  const fmtTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const today = localTodayYmd();
  const hide = settings.hideBalance;
  const days7 = useMemo(() => getLast7Days(), []);

  const summary = useMemo(() => {
    const todo = activeLifeTasks.filter((t) => t.status !== 'done');
    const doneToday = activeLifeTasks.filter(
      (t) => t.status === 'done' && (t.completedAt || t.updatedAt || '').slice(0, 10) === today,
    );
    const urgentOrToday = todo.filter((t) => t.priority === 'urgent' || (t.dueDate && t.dueDate <= today));
    const pendingBillsThb = todo.reduce((sum, t) => {
      if (t.linkedTx?.enabled && t.linkedTx?.amount > 0 && !t.linkedTxId && t.linkedTx.type !== 'income') {
        return sum + Number(t.linkedTx.amount || 0);
      }
      return sum;
    }, 0);
    const habitsDoneToday = activeLifeHabits.filter((h) => (h.completedDates || []).includes(today)).length;
    const bestStreak = activeLifeHabits.reduce((mx, h) => Math.max(mx, computeHabitStreak(h.completedDates)), 0);
    return {
      todoCount: todo.length,
      doneTodayCount: doneToday.length,
      urgentCount: urgentOrToday.length,
      pendingBillsThb,
      habitsDoneToday,
      habitsTotal: activeLifeHabits.length,
      bestStreak,
    };
  }, [activeLifeTasks, activeLifeHabits, today]);

  const filteredTasks = useMemo(() => {
    const prioRank = { urgent: 0, high: 1, normal: 2, low: 3 };
    return activeLifeTasks
      .filter((t) => {
        if (areaFilter === 'done') return t.status === 'done';
        if (t.status === 'done') return false;
        if (areaFilter === 'today') return t.priority === 'urgent' || (t.dueDate && t.dueDate <= today);
        if (areaFilter === 'all') return true;
        return t.area === areaFilter;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'done' ? 1 : -1;
        const da = a.dueDate || '9999-12-31';
        const db = b.dueDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return (prioRank[a.priority] ?? 2) - (prioRank[b.priority] ?? 2);
      });
  }, [activeLifeTasks, areaFilter, today]);

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    const clean = quickTitle.trim();
    if (!clean) return;
    setQuickTitle('');
    await saveLifeTask({
      title: clean,
      area: ['personal', 'business', 'finance', 'health'].includes(areaFilter) ? areaFilter : 'personal',
      priority: areaFilter === 'today' ? 'urgent' : 'normal',
      dueDate: today,
    });
    sfx.tap();
    toast('เพิ่มสิ่งที่ต้องทำแล้ว');
  };

  const handleToggleTask = async (task) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    await saveLifeTask({ ...task, status: nextStatus });
    if (nextStatus === 'done') sfx.taskDone();
    else sfx.tap();
    toast(nextStatus === 'done' ? 'ทำเครื่องหมายเสร็จแล้ว ✓' : 'ย้ายกลับเป็นรอดำเนินการ');
  };

  const handleCompleteAndBook = async (task, e) => {
    e?.stopPropagation();
    if (bookingId) return;
    setBookingId(task.id);
    try {
      await completeTaskWithTx(task.id);
      toast(`สำเร็จ! ลงบัญชี ${fmtCurrency(task.linkedTx.amount, task.linkedTx.currency || 'THB')} เรียบร้อย`);
    } catch (err) {
      toast(err.message || 'ลงบัญชีไม่สำเร็จ');
    } finally {
      setBookingId(null);
    }
  };

  const syncConnectedCount =
    (lifeSync?.calendarPath ? 1 : 0) +
    (lifeSync?.hasNotionToken && lifeSync?.notionDatabaseId ? 1 : 0) +
    (botConfigured ? 1 : 0);

  const totalMomentumItems = summary.todoCount + summary.doneTodayCount + summary.habitsTotal;
  const doneMomentumItems = summary.doneTodayCount + summary.habitsDoneToday;
  const momentumPct = totalMomentumItems > 0 ? Math.round((doneMomentumItems / totalMomentumItems) * 100) : 0;
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (momentumPct / 100) * ringC;

  return (
    <main className="screen stack" style={{ gap: 16 }}>
      {/* Clean Uncluttered Header */}
      <header className="between" style={{ gap: 8 }}>
        <div className="col" style={{ gap: 1, minWidth: 0 }}>
          <h1 className="h1 truncate">ชีวิต</h1>
          <span className="label-xs truncate">Manifest · วินัย · เป้าหมาย</span>
        </div>
        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          <button
            id="btn-life-focus"
            type="button"
            className={`btn-ghost ${focusOpen || focusRunning ? 'on' : ''}`}
            style={{ minHeight: 38, padding: '0 10px', borderRadius: 12, fontSize: 13 }}
            onClick={() => {
              sfx.tap();
              setFocusOpen((v) => !v);
            }}
          >
            <Menu26Icon name="menu-focus" size={20} />
            <span className="num">{focusRunning ? fmtTimer(focusSecLeft) : 'โฟกัส'}</span>
          </button>
          <button
            id="btn-life-sync"
            type="button"
            className="btn-ghost"
            style={{ minHeight: 38, padding: '0 10px', borderRadius: 12, fontSize: 13 }}
            onClick={() => setSyncSheet(true)}
          >
            <PngIcon name="refresh" size={15} />
            <span>ซิงก์จริง</span>
            {syncConnectedCount > 0 && (
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'var(--ok)',
                  flexShrink: 0,
                }}
              />
            )}
          </button>
          <button
            id="btn-add-life"
            type="button"
            className="btn-gold"
            style={{ width: 'auto', minHeight: 38, padding: '0 12px', borderRadius: 12, fontSize: 13.5 }}
            onClick={() => {
              if (subTab === 'habits') setHabitModal({});
              else if (subTab === 'goals') setGoalModal({});
              else setTaskModal({});
            }}
          >
            <PngIcon name="plus" size={16} /> เพิ่ม
          </button>
        </div>
      </header>

      {/* Collapsible Executive Deep-Work Focus Timer */}
      {focusOpen && (
        <section className="card focus-timer-card stack" style={{ gap: 10, padding: '14px 16px' }}>
          <div className="between">
            <div className="row" style={{ gap: 10 }}>
              <Menu26Icon name="menu-focus" size={38} />
              <div className="col" style={{ gap: 1 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>โหมดจับเวลาโฟกัส (Deep Work)</span>
                <span className="label-xs">แจ้งเตือนด้วยเสียงคริสตัลเมื่อครบเวลา</span>
              </div>
            </div>
            <span className="num-lg" style={{ color: focusRunning ? 'var(--accent)' : 'var(--ink)' }}>
              {fmtTimer(focusSecLeft)}
            </span>
          </div>
          <div className="between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <NumericStepper
                value={focusMins}
                onChange={(m) => selectFocusPreset(m)}
                min={5}
                max={120}
                step={5}
                unit="น."
                ariaLabel="ปรับเวลาโฟกัสทีละ 5 นาที"
              />
              {[25, 50, 5].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`chip num ${focusMins === m ? 'on' : ''}`}
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 12.5 }}
                  onClick={() => selectFocusPreset(m)}
                >
                  {m === 5 ? 'พัก 5น.' : `${m}น.`}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ minHeight: 34, padding: '0 11px', fontSize: 12.5 }}
                onClick={() => {
                  sfx.tap();
                  setFocusRunning(false);
                  setFocusSecLeft(focusMins * 60);
                }}
              >
                รีเซ็ต
              </button>
              <button
                type="button"
                className="btn-gold"
                style={{ width: 'auto', minHeight: 34, padding: '0 14px', fontSize: 13 }}
                onClick={() => {
                  sfx.tap();
                  setFocusRunning((r) => !r);
                }}
              >
                {focusRunning ? 'หยุดชั่วคราว' : 'เริ่มโฟกัส'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Segmented Sub-views: Manifest (Primary) | งาน | กิจวัตร | เป้าหมาย */}
      <div className="period-seg" role="tablist" aria-label="หมวดจัดการชีวิต">
        <button
          id="life-tab-manifest"
          type="button"
          role="tab"
          aria-selected={subTab === 'manifest'}
          className={subTab === 'manifest' ? 'on' : ''}
          onClick={() => {
            sfx.tap();
            setSubTab('manifest');
          }}
        >
          Manifest
        </button>
        <button
          id="life-tab-tasks"
          type="button"
          role="tab"
          aria-selected={subTab === 'tasks'}
          className={subTab === 'tasks' ? 'on' : ''}
          onClick={() => {
            sfx.tap();
            setSubTab('tasks');
          }}
        >
          งาน ({summary.todoCount})
        </button>
        <button
          id="life-tab-habits"
          type="button"
          role="tab"
          aria-selected={subTab === 'habits'}
          className={subTab === 'habits' ? 'on' : ''}
          onClick={() => {
            sfx.tap();
            setSubTab('habits');
          }}
        >
          กิจวัตร ({activeLifeHabits.length})
        </button>
        <button
          id="life-tab-goals"
          type="button"
          role="tab"
          aria-selected={subTab === 'goals'}
          className={subTab === 'goals' ? 'on' : ''}
          onClick={() => {
            sfx.tap();
            setSubTab('goals');
          }}
        >
          เป้าหมาย ({activeLifeGoals.length})
        </button>
      </div>

      {/* ======================= PRIMARY TAB: MANIFEST-FIRST EXPERIENCE ======================= */}
      {subTab === 'manifest' && (
        <ManifestLifeView
          persistedState={settings?.manifestState}
          onPersistState={(nextManifest) => {
            sfx.tap();
            updateSettings({ manifestState: nextManifest }).catch(() => {});
          }}
          realSummary={{
            todoCount: summary.todoCount,
            doneTodayCount: summary.doneTodayCount,
            habitsDoneToday: summary.habitsDoneToday,
            habitsTotal: summary.habitsTotal,
            bestStreak: summary.bestStreak,
            goalsCount: activeLifeGoals.length,
          }}
          onSwitchSubTab={(target) => {
            sfx.tap();
            setSubTab(target);
          }}
        />
      )}

      {/* Lively Daily Momentum Hero Card on Tasks / Habits / Goals Sub-views */}
      {subTab !== 'manifest' && (
        <section className="card hero-focal stack" style={{ gap: 14, padding: '18px' }}>
          <div className="between" style={{ gap: 14 }}>
            <div className="row" style={{ gap: 14, minWidth: 0 }}>
              <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                <svg viewBox="0 0 64 64" width="64" height="64" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
                  <circle cx="32" cy="32" r={ringR} fill="none" stroke="var(--bg-2)" strokeWidth="6" />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke="var(--income)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringC}
                    strokeDashoffset={ringOffset}
                    style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                  />
                </svg>
                <span
                  className="num"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 13.5,
                    fontWeight: 800,
                  }}
                >
                  {momentumPct}%
                </span>
              </div>

              <div className="col" style={{ gap: 2, minWidth: 0 }}>
                <span className="label-xs">ความคืบหน้าวันนี้</span>
                <span className="num-lg">{summary.todoCount} งานค้าง</span>
                <span className="label-xs">สำเร็จแล้ววันนี้ {summary.doneTodayCount} รายการ</span>
              </div>
            </div>

            <button
              type="button"
              className="slip-pill"
              onClick={() => setSyncSheet(true)}
              title="ตั้งค่าซิงก์ปฏิทิน Notion และ Telegram"
            >
              <PngIcon name="link" size={13} />
              <span>Cal · Notion</span>
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              paddingTop: 12,
              borderTop: '1px solid var(--line-2)',
            }}
          >
            <div className="col" style={{ gap: 1 }}>
              <span className="label-xs">ด่วน / ถึงกำหนด</span>
              <span className="num-md" style={{ color: summary.urgentCount > 0 ? 'var(--warn)' : 'var(--text)' }}>
                {summary.urgentCount} รายการ
              </span>
            </div>
            <div className="col" style={{ gap: 1 }}>
              <span className="label-xs">กิจวัตรวันนี้</span>
              <span className="num-md row" style={{ color: 'var(--ok)', gap: 5 }}>
                <span>{summary.habitsDoneToday}/{summary.habitsTotal}</span>
                {summary.bestStreak > 0 && (
                  <span className="row" style={{ gap: 2 }}>
                    <PngIcon name="flame-orange" size={14} />
                    <span>{summary.bestStreak}</span>
                  </span>
                )}
              </span>
            </div>
            <div className="col" style={{ gap: 1 }}>
              <span className="label-xs">บิลรอจ่ายในงาน</span>
              <span className="num-md gold">{hide ? HIDDEN : fmtTHB(summary.pendingBillsThb)}</span>
            </div>
          </div>
        </section>
      )}

      {/* ======================= TAB 1: TO-DO & FINANCE BRIDGE ======================= */}
      {subTab === 'tasks' && (
        <div className="stack" style={{ gap: 12 }}>
          <form onSubmit={handleQuickAdd} className="row" style={{ gap: 8 }}>
            <input
              id="quick-task-input"
              placeholder="พิมพ์สิ่งที่ต้องทำด่วน... (กด + เพิ่มรายละเอียด/เชื่อมบิล)"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              style={{ minHeight: 46, flex: 1 }}
            />
            {quickTitle.trim() ? (
              <button id="btn-quick-task-submit" type="submit" className="btn-gold" style={{ width: 'auto', minHeight: 46, padding: '0 16px' }}>
                บันทึก
              </button>
            ) : (
              <button
                id="btn-open-task-modal"
                type="button"
                className="btn-ghost"
                style={{ minHeight: 46, padding: '0 14px', flexShrink: 0 }}
                onClick={() => setTaskModal({})}
              >
                <PngIcon name="plus" size={15} /> เชื่อมบิล
              </button>
            )}
          </form>

          <div className="filter-bar">
            {AREAS.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`f-chip ${areaFilter === a.id ? 'on' : ''}`}
                onClick={() => setAreaFilter(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyVisual
              kind="ledger"
              title={areaFilter === 'done' ? 'ยังไม่มีรายการที่ทำเสร็จ' : 'ไม่มีงานค้างในหมวดนี้'}
              subtitle="เพิ่มสิ่งที่ต้องทำ นัดหมาย หรือบิลที่ต้องจ่าย แล้วซิงก์เข้าปฏิทิน iPhone / Google / Notion ได้ทันที"
            >
              <button
                type="button"
                className="btn-ghost"
                style={{ marginTop: 6 }}
                onClick={() => setTaskModal({})}
              >
                <PngIcon name="plus" size={16} /> สร้างสิ่งที่ต้องทำรายการแรก
              </button>
            </EmptyVisual>
          ) : (
            <div className="stack" style={{ gap: 9 }}>
              {filteredTasks.map((t) => {
                const isDone = t.status === 'done';
                const isOverdue = !isDone && t.dueDate && t.dueDate < today;
                const isDueToday = !isDone && t.dueDate === today;
                const prio = PRIO_META[t.priority] || PRIO_META.normal;
                const area = AREA_META[t.area] || AREA_META.personal;
                const ltx = t.linkedTx?.enabled && t.linkedTx?.amount > 0 ? t.linkedTx : null;
                const mCode = ltx?.merchantCode || detectMerchantCode(t.title);
                const subDone = (t.subtasks || []).filter((s) => s.done).length;
                const subTotal = (t.subtasks || []).length;

                return (
                  <div
                    key={t.id}
                    data-testid="life-task-card"
                    className="card"
                    style={{
                      padding: '13px 14px',
                      opacity: isDone ? 0.68 : 1,
                      borderColor: isOverdue
                        ? 'rgba(255, 100, 114, 0.36)'
                        : ltx && !t.linkedTxId
                          ? 'rgba(228, 201, 139, 0.28)'
                          : undefined,
                    }}
                  >
                    <div className="row" style={{ gap: 11, alignItems: 'flex-start' }}>
                      <button
                        type="button"
                        aria-label={isDone ? 'ยกเลิกทำเสร็จ' : 'ทำเครื่องหมายเสร็จ'}
                        onClick={() => handleToggleTask(t)}
                        style={{ padding: 2, marginTop: 1, flexShrink: 0 }}
                      >
                        <PngIcon name={isDone ? 'check-circle' : 'circle-outline'} size={23} />
                      </button>

                      {mCode && <MerchantLogo code={mCode} size={36} rounded={10} />}

                      <div
                        className="col grow"
                        style={{ gap: 5, minWidth: 0, cursor: 'pointer' }}
                        onClick={() => setTaskModal(t)}
                      >
                        <div className="between" style={{ gap: 8, alignItems: 'flex-start' }}>
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: 15,
                              lineHeight: 1.35,
                              textDecoration: isDone ? 'line-through' : 'none',
                              color: isDone ? 'var(--text-2)' : 'var(--text)',
                            }}
                          >
                            {t.title}
                          </span>
                          {t.priority !== 'normal' && (
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: prio.color,
                                background: prio.bg,
                                flexShrink: 0,
                              }}
                            >
                              {prio.label}
                            </span>
                          )}
                        </div>

                        {t.notes && (
                          <span className="label-xs" style={{ lineHeight: 1.4 }}>
                            {t.notes}
                          </span>
                        )}

                        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 1 }}>
                          <span
                            style={{
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.05)',
                              fontSize: 11.5,
                              color: area.color,
                            }}
                          >
                            {area.label}
                          </span>

                          {t.dueDate && (
                            <span
                              className="num"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '2px 7px',
                                borderRadius: 6,
                                fontSize: 11.5,
                                background: isOverdue
                                  ? 'rgba(255,100,114,0.14)'
                                  : isDueToday
                                    ? 'rgba(228,201,139,0.14)'
                                    : 'rgba(255,255,255,0.05)',
                                color: isOverdue ? '#ff8a95' : isDueToday ? 'var(--gold)' : 'var(--text-2)',
                              }}
                            >
                              <PngIcon name="clock" size={12} />
                              {isDueToday ? 'วันนี้' : t.dueDate}
                              {t.dueTime ? ` ${t.dueTime}` : ''}
                            </span>
                          )}

                          {t.recurrence && t.recurrence !== 'none' && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '2px 7px',
                                borderRadius: 6,
                                fontSize: 11.5,
                                background: 'rgba(255,255,255,0.05)',
                                color: 'var(--text-2)',
                              }}
                            >
                              <PngIcon name="repeat" size={12} />
                              {t.recurrence === 'daily' ? 'ทุกวัน' : t.recurrence === 'weekly' ? 'ทุกสัปดาห์' : 'ทุกเดือน'}
                            </span>
                          )}

                          {subTotal > 0 && (
                            <span className="label-xs num" style={{ padding: '2px 6px' }}>
                              ☑ {subDone}/{subTotal}
                            </span>
                          )}

                          {t.notionPageId && (
                            <span
                              className="row"
                              style={{
                                gap: 3,
                                padding: '2px 7px',
                                borderRadius: 6,
                                fontSize: 11,
                                background: 'rgba(255,255,255,0.07)',
                                color: 'var(--text-2)',
                              }}
                            >
                              Notion <PngIcon name="check" size={11} />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {(ltx || t.dueDate) && (
                      <div
                        className="between"
                        style={{
                          marginTop: 10,
                          paddingTop: 9,
                          borderTop: '1px solid var(--line-2)',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div className="row" style={{ gap: 6 }}>
                          {t.dueDate && (
                            <a
                              href={buildGoogleCalendarAddUrl(t)}
                              target="_blank"
                              rel="noreferrer"
                              className="label-xs"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                padding: '5px 9px',
                                borderRadius: 8,
                                background: 'rgba(255,255,255,0.04)',
                                border: '1px solid var(--line-2)',
                                color: 'var(--text-2)',
                                textDecoration: 'none',
                              }}
                            >
                              <PngIcon name="calendar" size={13} /> + Google Calendar
                            </a>
                          )}
                        </div>

                        {ltx && (
                          t.linkedTxId ? (
                            <span
                              data-testid="badge-booked-tx"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                padding: '5px 10px',
                                borderRadius: 999,
                                background: 'rgba(52, 211, 153, 0.14)',
                                color: 'var(--ok)',
                                fontSize: 12.5,
                                fontWeight: 600,
                              }}
                            >
                              <PngIcon name="check" size={14} /> ลงบัญชีแล้ว{' '}
                              {fmtCurrency(ltx.amount, ltx.currency || 'THB')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              data-testid="btn-complete-book"
                              disabled={bookingId === t.id}
                              onClick={(e) => handleCompleteAndBook(t, e)}
                              className="btn-gold"
                              style={{
                                width: 'auto',
                                minHeight: 34,
                                padding: '0 13px',
                                borderRadius: 999,
                                fontSize: 12.5,
                                gap: 6,
                              }}
                            >
                              <PngIcon name="zap-dark" size={14} />
                              <span>
                                เสร็จ + ลงบัญชี {ltx.type === 'income' ? '+' : '-'}
                                {fmtCurrency(ltx.amount, ltx.currency || 'THB')}
                              </span>
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================= TAB 2: DAILY HABITS & 7-DAY STREAK ======================= */}
      {subTab === 'habits' && (
        <div className="stack" style={{ gap: 12 }}>
          {activeLifeHabits.length === 0 ? (
            <section className="card stack" style={{ gap: 12 }}>
              <EmptyVisual
                compact
                kind="shield"
                title="สร้างวินัยประจำวัน (Habit Tracker)"
                subtitle="แตะเลือกแม่แบบด้านล่างเพื่อเริ่มเช็กชื่อรายวันและสะสมสถิติต่อเนื่อง 🔥"
              />
              <div className="stack" style={{ gap: 8 }}>
                {STARTER_HABITS.map((sh, i) => (
                  <button
                    key={i}
                    type="button"
                    className="pick-btn between"
                    onClick={async () => {
                      await saveLifeHabit(sh);
                      toast(`เพิ่มกิจวัตร "${sh.title}" แล้ว`);
                    }}
                  >
                    <div className="row" style={{ gap: 10 }}>
                      <span className="cat-ic" style={{ width: 36, height: 36, background: sh.color }}>
                        <Icon name={sh.icon} size={19} />
                      </span>
                      <span style={{ fontWeight: 500, fontSize: 14 }}>{sh.title}</span>
                    </div>
                    <PngIcon name="plus" size={18} />
                  </button>
                ))}
              </div>
              <button type="button" className="btn-gold" onClick={() => setHabitModal({})}>
                <PngIcon name="plus-dark" size={18} /> สร้างกิจวัตรของฉันเอง
              </button>
            </section>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {activeLifeHabits.map((h) => {
                const streak = computeHabitStreak(h.completedDates || []);
                const doneSet = new Set(h.completedDates || []);
                return (
                  <div key={h.id} data-testid="life-habit-card" className="card stack" style={{ gap: 12 }}>
                    <div className="between">
                      <div
                        className="row"
                        style={{ gap: 10, cursor: 'pointer', minWidth: 0 }}
                        onClick={() => setHabitModal(h)}
                      >
                        <span className="cat-ic" style={{ width: 38, height: 38, background: h.color || '#E4C98B' }}>
                          <Icon name={h.icon || 'sparkles'} size={20} />
                        </span>
                        <div className="col" style={{ gap: 1, minWidth: 0 }}>
                          <span className="truncate" style={{ fontWeight: 600, fontSize: 15 }}>{h.title}</span>
                          <span className="label-xs">แตะวันที่เพื่อเช็กชื่อประจำวัน</span>
                        </div>
                      </div>
                      <span
                        data-testid="habit-streak-badge"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: streak > 0 ? 'rgba(245, 158, 66, 0.15)' : 'rgba(255,255,255,0.05)',
                          color: streak > 0 ? 'var(--warn)' : 'var(--text-3)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          flexShrink: 0,
                        }}
                      >
                        <PngIcon name="flame-orange" size={15} /> {streak} วัน
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
                      {days7.map((d) => {
                        const checked = doneSet.has(d.ymd);
                        return (
                          <button
                            key={d.ymd}
                            type="button"
                            data-testid={d.isToday ? 'habit-toggle-today' : undefined}
                            onClick={() => toggleLifeHabit(h.id, d.ymd)}
                            style={{
                              minHeight: 54,
                              borderRadius: 12,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 3,
                              background: checked
                                ? 'linear-gradient(145deg, rgba(52, 211, 153, 0.25), rgba(52, 211, 153, 0.1))'
                                : d.isToday
                                  ? 'rgba(228, 201, 139, 0.08)'
                                  : 'rgba(255, 255, 255, 0.03)',
                              border: checked
                                ? '1px solid rgba(52, 211, 153, 0.55)'
                                : d.isToday
                                  ? '1px solid var(--gold)'
                                  : '1px solid var(--line-2)',
                              color: checked ? 'var(--ok)' : d.isToday ? 'var(--gold)' : 'var(--text-2)',
                            }}
                          >
                            <span style={{ fontSize: 11, opacity: 0.85 }}>{d.dayLabel}</span>
                            <span className="num" style={{ fontWeight: 700, fontSize: 13.5, display: 'grid', placeItems: 'center', minHeight: 16 }}>
                              {checked ? <PngIcon name="check" size={14} /> : d.dayNum}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <button type="button" className="btn-ghost" onClick={() => setHabitModal({})}>
                <PngIcon name="plus" size={16} /> เพิ่มกิจวัตรใหม่
              </button>
            </div>
          )}
        </div>
      )}

      {/* ======================= TAB 3: LIFE & FINANCIAL GOALS ======================= */}
      {subTab === 'goals' && (
        <div className="stack" style={{ gap: 12 }}>
          {activeLifeGoals.length === 0 ? (
            <EmptyVisual
              kind="budget"
              title="ตั้งเป้าหมายชีวิต & การเงิน"
              subtitle="ติดตามความคืบหน้า เช่น เงินสำรองฉุกเฉิน เป้าหมายรายได้ อ่านหนังสือ หรือลดน้ำหนัก พร้อมวันครบกำหนดในปฏิทิน"
            >
              <button type="button" className="btn-gold" style={{ marginTop: 8 }} onClick={() => setGoalModal({})}>
                <PngIcon name="plus-dark" size={18} /> ตั้งเป้าหมายแรก
              </button>
            </EmptyVisual>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {activeLifeGoals.map((g) => {
                const pct = g.targetValue > 0 ? Math.min(100, Math.round((g.currentValue / g.targetValue) * 100)) : 0;
                const area = AREA_META[g.area] || AREA_META.personal;
                let daysLeft = null;
                if (g.deadline) {
                  const diff = Math.ceil((new Date(`${g.deadline}T23:59:59`).getTime() - Date.now()) / 86400000);
                  daysLeft = diff;
                }
                return (
                  <div
                    key={g.id}
                    data-testid="life-goal-card"
                    className="card stack"
                    style={{ gap: 10, cursor: 'pointer' }}
                    onClick={() => setGoalModal(g)}
                  >
                    <div className="between">
                      <div className="row" style={{ gap: 10, minWidth: 0 }}>
                        <span className="cat-ic" style={{ width: 38, height: 38, background: g.color || 'var(--gold)' }}>
                          <PngIcon name="target" size={20} />
                        </span>
                        <div className="col" style={{ gap: 1, minWidth: 0 }}>
                          <span className="truncate" style={{ fontWeight: 600, fontSize: 15 }}>{g.title}</span>
                          <div className="row" style={{ gap: 6 }}>
                            <span className="label-xs" style={{ color: area.color }}>{area.color && area.label}</span>
                            {daysLeft !== null && (
                              <span className="label-xs num">
                                · {daysLeft >= 0 ? `เหลืออีก ${daysLeft} วัน` : `เลยกำหนด ${Math.abs(daysLeft)} วัน`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="pct-badge" style={{ color: pct >= 100 ? 'var(--ok)' : 'var(--gold)' }}>
                        {pct}%
                      </span>
                    </div>

                    <div className="progress" style={{ height: 9 }}>
                      <i style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--ok)' : g.color || 'var(--gold)' }} />
                    </div>

                    <div className="between">
                      <span className="label-xs num">
                        {Number(g.currentValue).toLocaleString('en-US')} / {Number(g.targetValue).toLocaleString('en-US')}{' '}
                        {g.unit}
                      </span>
                      <button
                        type="button"
                        className="link"
                        style={{ minHeight: 32, fontSize: 13 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setGoalModal(g);
                        }}
                      >
                        + อัปเดตความคืบหน้า
                      </button>
                    </div>
                  </div>
                );
              })}

              <button type="button" className="btn-ghost" onClick={() => setGoalModal({})}>
                <PngIcon name="plus" size={16} /> เพิ่มเป้าหมายใหม่
              </button>
            </div>
          )}
        </div>
      )}

      {taskModal && (
        <TaskFormSheet
          initial={taskModal.id ? taskModal : null}
          onClose={() => setTaskModal(null)}
          onSave={saveLifeTask}
          onDelete={deleteLifeTask}
        />
      )}
      {habitModal && (
        <HabitFormSheet
          initial={habitModal.id ? habitModal : null}
          onClose={() => setHabitModal(null)}
          onSave={saveLifeHabit}
          onDelete={deleteLifeHabit}
        />
      )}
      {goalModal && (
        <GoalFormSheet
          initial={goalModal.id ? goalModal : null}
          onClose={() => setGoalModal(null)}
          onSave={saveLifeGoal}
          onDelete={deleteLifeGoal}
        />
      )}
      {syncSheet && <LifeSyncSheet onClose={() => setSyncSheet(false)} go={go} />}
    </main>
  );
}

function TaskFormSheet({ initial, onClose, onSave, onDelete }) {
  const { activeWallets, categories } = useStore();
  const { toast } = useUi();

  const [title, setTitle] = useState(initial?.title || '');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [area, setArea] = useState(initial?.area || 'personal');
  const [priority, setPriority] = useState(initial?.priority || 'normal');
  const [dueDate, setDueDate] = useState(initial?.dueDate || localTodayYmd());
  const [dueTime, setDueTime] = useState(initial?.dueTime || '');
  const [recurrence, setRecurrence] = useState(initial?.recurrence || 'none');
  const [subtasks, setSubtasks] = useState(initial?.subtasks || []);
  const [newSub, setNewSub] = useState('');

  const initLtx = initial?.linkedTx;
  const [linkTx, setLinkTx] = useState(Boolean(initLtx?.enabled && initLtx?.amount > 0));
  const [txType, setTxType] = useState(initLtx?.type || 'expense');
  const [txAmount, setTxAmount] = useState(initLtx?.amount ? String(initLtx.amount) : '');
  const [txWalletId, setTxWalletId] = useState(initLtx?.walletId || activeWallets[0]?.id || 'w-cash-default');
  const [txCatId, setTxCatId] = useState(initLtx?.categoryId || 'exp-bills');

  const filteredCats = categories.filter((c) => !c.deletedAt && c.type === txType);
  const detectedBrand = detectMerchantCode(title);

  const addSubtask = () => {
    const s = newSub.trim();
    if (!s) return;
    setSubtasks([...subtasks, { id: 'sub-' + Date.now(), title: s, done: false }]);
    setNewSub('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      toast('กรุณาระบุชื่อสิ่งที่ต้องทำ');
      return;
    }
    const amt = Number(txAmount || 0);
    if (linkTx && !(amt > 0)) {
      toast('กรุณาระบุจำนวนเงินสำหรับเชื่อมรายการบัญชี');
      return;
    }
    const chosenWallet = activeWallets.find((w) => w.id === txWalletId);
    await onSave({
      ...(initial || {}),
      title: title.trim(),
      notes: notes.trim(),
      area,
      priority,
      dueDate: dueDate || null,
      dueTime: dueTime || null,
      recurrence,
      subtasks,
      linkedTx:
        linkTx && amt > 0
          ? {
              enabled: true,
              type: txType,
              amount: amt,
              currency: chosenWallet?.currency || 'THB',
              walletId: txWalletId,
              categoryId: txCatId || filteredCats[0]?.id || 'exp-bills',
              merchantCode: detectedBrand || null,
            }
          : null,
    });
    toast(initial ? 'อัปเดตสิ่งที่ต้องทำแล้ว' : 'บันทึกสิ่งที่ต้องทำแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'แก้ไขสิ่งที่ต้องทำ' : 'เพิ่มสิ่งที่ต้องทำ'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="stack">
        <div className="field">
          <label className="label" htmlFor="task-title">สิ่งที่ต้องทำ *</label>
          <div className="row" style={{ gap: 8 }}>
            {detectedBrand && <MerchantLogo code={detectedBrand} size={40} rounded={10} />}
            <input
              id="task-title"
              autoFocus
              placeholder="เช่น จ่ายค่าไฟ PEA, ต่อประกันรถ, เก็บมัดจำลูกค้า"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="task-area">หมวดชีวิต</label>
            <select id="task-area" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="personal">ชีวิตส่วนตัว</option>
              <option value="business">ธุรกิจ / งาน</option>
              <option value="finance">การเงิน / บิล</option>
              <option value="health">สุขภาพ / พัฒนาตัวเอง</option>
            </select>
          </div>
          <div className="field grow">
            <label className="label" htmlFor="task-prio">ความสำคัญ</label>
            <select id="task-prio" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="urgent">🔥 ด่วนที่สุด</option>
              <option value="high">⚡ สำคัญสูง</option>
              <option value="normal">📌 ปกติ</option>
              <option value="low">ทั่วไป</option>
            </select>
          </div>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="task-date">วันที่กำหนด</label>
            <input id="task-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="field" style={{ width: 124 }}>
            <label className="label" htmlFor="task-time">เวลาแจ้งเตือน</label>
            <input id="task-time" type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="task-rec">ทำซ้ำอัตโนมัติเมื่อกดเสร็จ</label>
          <select id="task-rec" value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
            <option value="none">ไม่ทำซ้ำ (ครั้งเดียว)</option>
            <option value="daily">ทุกวัน (Daily)</option>
            <option value="weekly">ทุกสัปดาห์ (Weekly)</option>
            <option value="monthly">ทุกเดือน (Monthly — เหมาะกับค่าบิลรายเดือน)</option>
          </select>
        </div>

        <section
          className="card stack"
          style={{
            gap: 10,
            padding: '12px 14px',
            background: linkTx ? 'rgba(228, 201, 139, 0.08)' : 'rgba(255,255,255,0.025)',
            borderColor: linkTx ? 'rgba(228, 201, 139, 0.35)' : 'var(--line-2)',
          }}
        >
          <div className="between">
            <div className="col" style={{ gap: 1 }}>
              <span className="row" style={{ gap: 5, fontWeight: 600, fontSize: 14.5, color: 'var(--gold)' }}>
                <PngIcon name="zap-gold" size={16} /> เชื่อมกับการเงิน (กดเสร็จแล้วลงบัญชีได้ในปุ่มเดียว)
              </span>
              <span className="label-xs">สำหรับบิลที่ต้องจ่าย หรือรายรับที่ต้องติดตามเรียกเก็บ</span>
            </div>
            <button
              id="switch-link-tx"
              type="button"
              role="switch"
              aria-checked={linkTx}
              className={`switch ${linkTx ? 'on' : ''}`}
              onClick={() => {
                const next = !linkTx;
                setLinkTx(next);
                if (next && area === 'personal') setArea('finance');
              }}
            />
          </div>

          {linkTx && (
            <div className="stack" style={{ gap: 10, paddingTop: 6, borderTop: '1px solid var(--line-2)' }}>
              <div className="seg">
                <button
                  type="button"
                  className={txType === 'expense' ? 'on t-expense' : ''}
                  onClick={() => {
                    setTxType('expense');
                    setTxCatId('exp-bills');
                  }}
                >
                  รายจ่าย / จ่ายบิล
                </button>
                <button
                  type="button"
                  className={txType === 'income' ? 'on t-income' : ''}
                  onClick={() => {
                    setTxType('income');
                    setTxCatId('inc-salary');
                  }}
                >
                  รายรับ / เก็บเงิน
                </button>
              </div>

              <div className="row" style={{ gap: 10 }}>
                <div className="field grow">
                  <label className="label" htmlFor="task-tx-amount">จำนวนเงิน *</label>
                  <input
                    id="task-tx-amount"
                    type="number"
                    step="any"
                    inputMode="decimal"
                    className="num"
                    placeholder="0.00"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                  />
                </div>
                <div className="field grow">
                  <label className="label" htmlFor="task-tx-wallet">ตัด/เข้าวอลเล็ท</label>
                  <select id="task-tx-wallet" value={txWalletId} onChange={(e) => setTxWalletId(e.target.value)}>
                    {activeWallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="task-tx-cat">หมวดหมู่บัญชี</label>
                <select id="task-tx-cat" value={txCatId} onChange={(e) => setTxCatId(e.target.value)}>
                  {filteredCats.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        <div className="field">
          <span className="label">เช็กลิสต์ย่อย ({subtasks.length})</span>
          <div className="stack" style={{ gap: 6 }}>
            {subtasks.map((s, idx) => (
              <div key={s.id} className="between" style={{ padding: '6px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.03)' }}>
                <button
                  type="button"
                  className="row grow"
                  style={{ gap: 8, textAlign: 'left' }}
                  onClick={() => {
                    const copy = [...subtasks];
                    copy[idx] = { ...s, done: !s.done };
                    setSubtasks(copy);
                  }}
                >
                  <PngIcon name={s.done ? 'check-circle' : 'circle-outline'} size={17} />
                  <span style={{ textDecoration: s.done ? 'line-through' : 'none', fontSize: 14 }}>{s.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubtasks(subtasks.filter((_, i) => i !== idx))}
                  style={{ color: 'var(--text-3)', padding: 4 }}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="row" style={{ gap: 8 }}>
              <input
                placeholder="เพิ่มขั้นตอนย่อย..."
                value={newSub}
                onChange={(e) => setNewSub(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSubtask();
                  }
                }}
              />
              <button type="button" className="btn-ghost" onClick={addSubtask}>เพิ่ม</button>
            </div>
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="task-notes">โน้ตเพิ่มเติม</label>
          <textarea
            id="task-notes"
            rows={2}
            placeholder="รายละเอียด เลขสัญญา หรือลิงก์อ้างอิง"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <button id="btn-save-task" type="submit" className="btn-gold">
          {initial ? 'บันทึกการแก้ไข' : 'บันทึกสิ่งที่ต้องทำ'}
        </button>

        {initial?.id && (
          <button
            type="button"
            className="btn-danger"
            onClick={async () => {
              await onDelete(initial.id);
              toast('ย้ายไปถังขยะแล้ว (กู้คืนได้ตลอดเวลา)');
              onClose();
            }}
          >
            <PngIcon name="trash" size={17} /> ย้ายไปถังขยะ
          </button>
        )}
      </form>
    </Sheet>
  );
}

function HabitFormSheet({ initial, onClose, onSave, onDelete }) {
  const { toast } = useUi();
  const [title, setTitle] = useState(initial?.title || '');
  const [icon, setIcon] = useState(initial?.icon || 'sparkles');
  const [color, setColor] = useState(initial?.color || '#E4C98B');

  const ICONS = ['sparkles', 'heart-pulse', 'wallet', 'briefcase', 'graduation-cap', 'coffee', 'dumbbell', 'shield'];
  const COLORS = ['#E4C98B', '#34D399', '#60A5FA', '#C4AEFF', '#F59E42', '#FF6472'];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSave({ ...(initial || {}), title: title.trim(), icon, color });
    toast('บันทึกกิจวัตรแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'แก้ไขกิจวัตร' : 'สร้างกิจวัตรประจำวัน'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="stack">
        <div className="field">
          <label className="label" htmlFor="habit-title">ชื่อกิจวัตรประจำวัน *</label>
          <input
            id="habit-title"
            autoFocus
            placeholder="เช่น ออกกำลังกาย 30 นาที, เช็กบัญชีทุกคืน"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="field">
          <span className="label">สีสัญลักษณ์</span>
          <div className="row" style={{ gap: 10 }}>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: c,
                  boxShadow: color === c ? '0 0 0 2px var(--bg), 0 0 0 4px var(--gold)' : 'none',
                }}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">ไอคอน 3D PNG</span>
          <div className="icon-grid">
            {ICONS.map((ic) => (
              <button key={ic} type="button" className={icon === ic ? 'on' : ''} onClick={() => setIcon(ic)}>
                <Icon name={ic} size={22} />
              </button>
            ))}
          </div>
        </div>

        <button id="btn-save-habit" type="submit" className="btn-gold">บันทึกกิจวัตร</button>
        {initial?.id && (
          <button
            type="button"
            className="btn-danger"
            onClick={async () => {
              await onDelete(initial.id);
              toast('ย้ายกิจวัตรไปถังขยะแล้ว');
              onClose();
            }}
          >
            <PngIcon name="trash" size={17} /> ย้ายไปถังขยะ
          </button>
        )}
      </form>
    </Sheet>
  );
}

function GoalFormSheet({ initial, onClose, onSave, onDelete }) {
  const { toast } = useUi();
  const [title, setTitle] = useState(initial?.title || '');
  const [area, setArea] = useState(initial?.area || 'finance');
  const [currentValue, setCurrentValue] = useState(initial?.currentValue != null ? String(initial.currentValue) : '0');
  const [targetValue, setTargetValue] = useState(initial?.targetValue != null ? String(initial.targetValue) : '100000');
  const [unit, setUnit] = useState(initial?.unit || 'บาท');
  const [deadline, setDeadline] = useState(initial?.deadline || '');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSave({
      ...(initial || {}),
      title: title.trim(),
      area,
      currentValue: Number(currentValue || 0),
      targetValue: Math.max(1, Number(targetValue || 100)),
      unit: unit.trim() || '%',
      deadline: deadline || null,
    });
    toast('บันทึกเป้าหมายแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial ? 'อัปเดตเป้าหมาย' : 'ตั้งเป้าหมายชีวิต / การเงิน'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="stack">
        <div className="field">
          <label className="label" htmlFor="goal-title">ชื่อเป้าหมาย *</label>
          <input
            id="goal-title"
            autoFocus
            placeholder="เช่น เงินสำรองฉุกเฉิน 6 เดือน, อ่านหนังสือ 12 เล่ม"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="goal-cur">ทำได้แล้วตอนนี้</label>
            <input
              id="goal-cur"
              type="number"
              step="any"
              className="num"
              value={currentValue}
              onChange={(e) => setCurrentValue(e.target.value)}
            />
          </div>
          <div className="field grow">
            <label className="label" htmlFor="goal-target">เป้าหมายสูงสุด *</label>
            <input
              id="goal-target"
              type="number"
              step="any"
              className="num"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
            />
          </div>
          <div className="field" style={{ width: 92 }}>
            <label className="label" htmlFor="goal-unit">หน่วย</label>
            <input id="goal-unit" placeholder="บาท / เล่ม" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label" htmlFor="goal-area">หมวด</label>
            <select id="goal-area" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="finance">การเงิน / ความมั่งคั่ง</option>
              <option value="business">ธุรกิจ / การงาน</option>
              <option value="health">สุขภาพ</option>
              <option value="personal">ชีวิตส่วนตัว</option>
            </select>
          </div>
          <div className="field grow">
            <label className="label" htmlFor="goal-deadline">วันครบกำหนด (ซิงก์ลงปฏิทิน)</label>
            <input id="goal-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
        </div>

        <button id="btn-save-goal" type="submit" className="btn-gold">บันทึกเป้าหมาย</button>
        {initial?.id && (
          <button
            type="button"
            className="btn-danger"
            onClick={async () => {
              await onDelete(initial.id);
              toast('ย้ายเป้าหมายไปถังขยะแล้ว');
              onClose();
            }}
          >
            <PngIcon name="trash" size={17} /> ย้ายไปถังขยะ
          </button>
        )}
      </form>
    </Sheet>
  );
}

function LifeSyncSheet({ onClose, go }) {
  const {
    lifeSync,
    botConfigured,
    botMeta,
    updateLifeSyncConfig,
    createNotionDb,
    syncNotionNow,
    downloadCalendarIcs,
  } = useStore();
  const { toast } = useUi();

  const [notionToken, setNotionToken] = useState('');
  const [notionDbId, setNotionDbId] = useState(lifeSync?.notionDatabaseId || '');
  const [parentPage, setParentPage] = useState('');
  const [showAutoCreate, setShowAutoCreate] = useState(false);
  const [busy, setBusy] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ce-money-tracker-pro.vercel.app';
  const calHttpUrl = lifeSync?.calendarPath ? `${origin}${lifeSync.calendarPath}` : '';
  const calWebcalUrl = calHttpUrl ? calHttpUrl.replace(/^https?:\/\//i, 'webcal://') : '';
  const googleCalSubscribeUrl = calWebcalUrl
    ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calWebcalUrl)}`
    : '';

  const copyText = async (txt, msg) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast(msg || 'คัดลอกลิงก์แล้ว');
    } catch {
      toast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากช่องข้อความ');
    }
  };

  const handleSaveNotionConfig = async () => {
    setBusy(true);
    try {
      await updateLifeSyncConfig({
        ...(notionToken.trim() ? { notionToken: notionToken.trim() } : {}),
        notionDatabaseId: notionDbId.trim(),
      });
      setNotionToken('');
      toast('บันทึกการตั้งค่า Notion แล้ว');
    } catch (err) {
      toast(err.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNotion = async () => {
    setBusy(true);
    try {
      const res = await syncNotionNow({
        ...(notionToken.trim() ? { notionToken: notionToken.trim() } : {}),
        ...(notionDbId.trim() ? { notionDatabaseId: notionDbId.trim() } : {}),
      });
      setNotionToken('');
      toast(`ซิงก์ Notion สำเร็จ! ดึงเข้า ${res.pulled || 0} · ส่งออก ${res.pushed || 0} รายการ`);
    } catch (err) {
      toast(err.message || 'ซิงก์ Notion ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoCreateNotionDb = async () => {
    if (!parentPage.trim()) {
      toast('กรุณาวางลิงก์หน้า Notion Page ที่ต้องการสร้างตาราง');
      return;
    }
    setBusy(true);
    try {
      const res = await createNotionDb({
        notionToken: notionToken.trim() || undefined,
        parentPage: parentPage.trim(),
      });
      setNotionDbId(res.databaseId || '');
      setNotionToken('');
      setShowAutoCreate(false);
      toast(`สร้างตาราง "${res.title}" บน Notion และซิงก์สำเร็จ!`);
    } catch (err) {
      toast(err.message || 'สร้างตาราง Notion ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="ซิงก์แพลตฟอร์มจริง (ไม่ใช่ธนาคาร)" onClose={onClose} full>
      <div className="stack" style={{ gap: 14 }}>
        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <div className="row" style={{ gap: 10 }}>
              <PngBadge name="act-calendar" size={42} />
              <div className="col" style={{ gap: 1 }}>
                <span style={{ fontWeight: 600 }}>1. Google Calendar / Apple iPhone Calendar</span>
                <span className="label-xs">Live Subscribed Calendar (.ics มาตรฐาน RFC 5545 อัปเดตอัตโนมัติ)</span>
              </div>
            </div>
            <span
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 11.5,
                background: 'rgba(52,211,153,0.14)',
                color: 'var(--ok)',
                fontWeight: 600,
              }}
            >
              พร้อมใช้งานทันที
            </span>
          </div>

          <p className="label-xs" style={{ margin: 0, lineHeight: 1.5 }}>
            เมื่อกดเชื่อมแล้ว ทุกงานที่มีวันที่กำหนดและวันครบกำหนดเป้าหมายจะไปขึ้นแจ้งเตือนในแอปปฏิทินของ iPhone, Mac, iPad, Android และ Google Calendar ของคุณโดยอัตโนมัติ (แจ้งเตือนล่วงหน้า 30 นาที)
          </p>

          {calHttpUrl ? (
            <>
              <div className="row" style={{ gap: 8 }}>
                <input readOnly value={calHttpUrl} className="num" style={{ fontSize: 12, minHeight: 40 }} />
                <button
                  id="btn-copy-ics"
                  type="button"
                  className="btn-ghost"
                  style={{ minHeight: 40, flexShrink: 0 }}
                  onClick={() => copyText(calHttpUrl, 'คัดลอกลิงก์ปฏิทิน .ics แล้ว')}
                >
                  <PngIcon name="copy" size={15} /> คัดลอก
                </button>
              </div>

              <div className="quick-grid">
                <a
                  href={calWebcalUrl}
                  className="btn-gold"
                  style={{ minHeight: 44, fontSize: 13.5, textDecoration: 'none' }}
                >
                  <PngIcon name="calendar" size={16} /> เชื่อม Apple Calendar
                </a>
                <a
                  href={googleCalSubscribeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost"
                  style={{ minHeight: 44, fontSize: 13.5, textDecoration: 'none' }}
                >
                  <PngIcon name="external-link" size={15} /> เพิ่มเข้า Google Calendar
                </a>
              </div>
            </>
          ) : null}

          <div className="between" style={{ paddingTop: 4 }}>
            <button type="button" className="link" style={{ minHeight: 34, fontSize: 13 }} onClick={downloadCalendarIcs}>
              <PngIcon name="download" size={14} /> ดาวน์โหลดไฟล์ .ics
            </button>
            {calHttpUrl && (
              <button
                type="button"
                className="label-xs"
                style={{ color: 'var(--text-3)' }}
                onClick={async () => {
                  await updateLifeSyncConfig({ rotateCalendarToken: true });
                  toast('รีเซ็ตลิงก์ปฏิทินส่วนตัวใหม่แล้ว');
                }}
              >
                รีเซ็ตรหัสลิงก์ส่วนตัว
              </button>
            )}
          </div>
        </section>

        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <div className="row" style={{ gap: 10 }}>
              <PngBadge name="act-notion" size={42} />
              <div className="col" style={{ gap: 1 }}>
                <span style={{ fontWeight: 600 }}>2. Notion (2-Way Database Sync)</span>
                <span className="label-xs">ซิงก์งานไป-กลับ 2 ทางอัตโนมัติผ่าน Official Notion API</span>
              </div>
            </div>
            <span
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 11.5,
                background:
                  lifeSync?.hasNotionToken && lifeSync?.notionDatabaseId
                    ? 'rgba(52,211,153,0.14)'
                    : 'rgba(255,255,255,0.06)',
                color: lifeSync?.hasNotionToken && lifeSync?.notionDatabaseId ? 'var(--ok)' : 'var(--text-3)',
                fontWeight: 600,
              }}
            >
              {lifeSync?.hasNotionToken && lifeSync?.notionDatabaseId ? 'เชื่อมต่อแล้ว' : 'ตั้งค่าได้ทันที'}
            </span>
          </div>

          {lifeSync?.notionDatabaseTitle && (
            <div
              className="between"
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(52,211,153,0.08)',
                border: '1px solid rgba(52,211,153,0.25)',
              }}
            >
              <div className="col" style={{ gap: 1 }}>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ok)' }}>
                  ตาราง: {lifeSync.notionDatabaseTitle}
                </span>
                {lifeSync.notionLastSyncAt && (
                  <span className="label-xs">ซิงก์ล่าสุด: {new Date(lifeSync.notionLastSyncAt).toLocaleString('th-TH')}</span>
                )}
              </div>
              {lifeSync.notionDatabaseUrl && (
                <a
                  href={lifeSync.notionDatabaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost"
                  style={{ minHeight: 34, padding: '0 10px', fontSize: 12.5, textDecoration: 'none' }}
                >
                  เปิด Notion <PngIcon name="external-link" size={13} />
                </a>
              )}
            </div>
          )}

          <div className="field">
            <label className="label" htmlFor="notion-secret">
              Notion Integration Secret {lifeSync?.hasNotionToken ? '(บันทึกไว้แล้ว · เว้นว่างได้หากไม่เปลี่ยน)' : '*'}
            </label>
            <input
              id="notion-secret"
              type="password"
              placeholder={lifeSync?.hasNotionToken ? '•••••••••••••••••••• (บันทึกไว้แล้ว)' : 'ntn_... หรือ secret_... (สร้างจาก notion.so/profile/integrations)'}
              value={notionToken}
              onChange={(e) => setNotionToken(e.target.value)}
            />
          </div>

          <div className="field">
            <div className="between">
              <label className="label" htmlFor="notion-db-id">ลิงก์ตาราง Notion Database หรือ ID</label>
              <button
                type="button"
                className="label-xs gold"
                onClick={() => setShowAutoCreate((v) => !v)}
              >
                {showAutoCreate ? 'ซ่อนตัวช่วยสร้างตาราง' : '✨ สร้างตารางใหม่อัตโนมัติ'}
              </button>
            </div>
            <input
              id="notion-db-id"
              placeholder="วางลิงก์ https://www.notion.so/... หรือ Database ID 32 ตัวอักษร"
              value={notionDbId}
              onChange={(e) => setNotionDbId(e.target.value)}
            />
          </div>

          {showAutoCreate && (
            <div
              className="stack"
              style={{
                gap: 8,
                padding: 12,
                borderRadius: 12,
                background: 'rgba(228,201,139,0.07)',
                border: '1px solid var(--line)',
              }}
            >
              <span className="label-xs" style={{ color: 'var(--gold)' }}>
                วางลิงก์หน้า Notion Page เปล่าที่คุณกดจุด 3 จุด (...) → Connections → เลือก Integration ของคุณแล้ว ระบบจะสร้างตารางคอลัมน์ภาษาไทยให้อัตโนมัติ:
              </span>
              <div className="row" style={{ gap: 8 }}>
                <input
                  id="notion-parent-page"
                  placeholder="วางลิงก์หน้า Notion Page..."
                  value={parentPage}
                  onChange={(e) => setParentPage(e.target.value)}
                />
                <button
                  id="btn-create-notion-db"
                  type="button"
                  disabled={busy}
                  className="btn-gold"
                  style={{ width: 'auto', padding: '0 14px', flexShrink: 0 }}
                  onClick={handleAutoCreateNotionDb}
                >
                  สร้างตาราง
                </button>
              </div>
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            <button
              id="btn-sync-notion-now"
              type="button"
              disabled={busy}
              className="btn-gold grow"
              style={{ whiteSpace: 'nowrap' }}
              onClick={handleSyncNotion}
            >
              <PngIcon name="refresh-dark" size={16} className={busy ? 'spin' : ''} /> ซิงก์ Notion (2-Way)
            </button>
            <button
              id="btn-save-notion-cfg"
              type="button"
              disabled={busy}
              className="btn-ghost"
              onClick={handleSaveNotionConfig}
            >
              บันทึกค่า
            </button>
          </div>
        </section>

        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <div className="row" style={{ gap: 10 }}>
              <PngBadge name="act-telegram" size={42} />
              <div className="col" style={{ gap: 1 }}>
                <span style={{ fontWeight: 600 }}>3. Telegram Chat 2-Way Sync</span>
                <span className="label-xs">สั่งเพิ่มงาน · กดปุ่มติ๊กเสร็จ/ลงบัญชีจากแชท · แจ้งเตือนงานวันนี้</span>
              </div>
            </div>
            <span
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                fontSize: 11.5,
                background: botConfigured ? 'rgba(52,211,153,0.14)' : 'rgba(245,158,66,0.14)',
                color: botConfigured ? 'var(--ok)' : 'var(--warn)',
                fontWeight: 600,
              }}
            >
              {botConfigured ? `@${botMeta?.botUsername || 'Connected'}` : 'ตั้งค่าบอท'}
            </span>
          </div>

          <div
            className="stack"
            style={{
              gap: 6,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--line-2)',
              fontSize: 13,
            }}
          >
            <div><code className="gold">/todo จ่ายค่าไฟพรุ่งนี้ 14:00 2450 บาท</code> — เพิ่มงาน + ผูกยอดบิลอัตโนมัติ</div>
            <div><code className="gold">/tasks</code> — ดูงานค้างพร้อมปุ่มกด <b>✅ เสร็จ</b> / <b>💰 เสร็จ+ลงบัญชี</b> / <b>⏰ เลื่อน +1 วัน</b></div>
            <div><code className="gold">/habit</code> — เช็กชื่อกิจวัตรประจำวันจากในแชท Telegram ทันที</div>
          </div>

          {go && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                onClose();
                go('bot');
              }}
            >
              ตั้งค่าการแจ้งเตือน Telegram Bot <PngIcon name="chevron-right" size={16} />
            </button>
          )}
        </section>
      </div>
    </Sheet>
  );
}
