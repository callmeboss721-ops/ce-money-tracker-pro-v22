import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { PngIcon, Sheet, useUi } from '../components/ui';
import { REMINDER_LEADS, addDaysYmd, reminderLabel, splitAppointments, timeText, ymd } from '../lib/appointments';
import { TH_DAYS, TH_MONTHS_SHORT, yearOf } from '../lib/format';

function dayHeading(ymdStr, yearFormat) {
  const [y, m, d] = String(ymdStr).split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  const today = ymd();
  if (ymdStr === today) return 'วันนี้';
  if (ymdStr === addDaysYmd(today, 1)) return 'พรุ่งนี้';
  return `${TH_DAYS[date.getDay()]} ${date.getDate()} ${TH_MONTHS_SHORT[date.getMonth()]} ${yearOf(date.getFullYear(), yearFormat)}`;
}

export default function Appointments() {
  const { activeLifeTasks, saveLifeTask, settings } = useStore();
  const { toast } = useUi();
  const [form, setForm] = useState(null);
  const groups = useMemo(() => splitAppointments(activeLifeTasks), [activeLifeTasks]);

  const complete = async (task) => {
    await saveLifeTask({ ...task, status: 'done' });
    toast('ทำเสร็จแล้ว');
  };

  return (
    <main className="c-screen">
      <header className="c-top">
        <div className="col" style={{ gap: 2 }}>
          <h1 className="c-title">นัดหมาย</h1>
          <p className="c-sub">
            {groups.today.length + groups.overdue.length > 0
              ? `วันนี้ ${groups.today.length + groups.overdue.length} รายการ`
              : 'วันนี้ยังไม่มีนัด'}
          </p>
        </div>
        <button
          type="button"
          className="c-icon-btn"
          onClick={() => setForm({ title: '', dueDate: ymd(), dueTime: '', reminderLead: 30, notes: '' })}
          aria-label="เพิ่มนัดหมาย"
        >
          <PngIcon name="plus" size={18} />
        </button>
      </header>

      <button
        type="button"
        className="c-btn c-btn-primary"
        onClick={() => setForm({ title: '', dueDate: ymd(), dueTime: '', reminderLead: 30, notes: '' })}
      >
        + เพิ่มนัดหมาย
      </button>

      {groups.overdue.length + groups.today.length + groups.tomorrow.length + groups.later.length === 0 ? (
        <div className="c-soft c-empty ce-empty-home">
          <p className="ce-empty-title">ยังไม่มีนัดหมาย</p>
          <p className="c-sub">ใส่รายการแรก ระบบจะเตือนก่อนเวลา</p>
          <ul className="ce-empty-samples">
            <li><span>จ่ายค่าเช่า</span><b>วันที่ 1 · 09:00</b></li>
            <li><span>นัดลูกค้า</span><b>เตือน 30 นาที</b></li>
          </ul>
          <button
            type="button"
            className="c-btn c-btn-primary"
            onClick={() => setForm({ title: '', dueDate: ymd(), dueTime: '', reminderLead: 30, notes: '' })}
          >
            เพิ่มนัดหมายแรก
          </button>
        </div>
      ) : (
        <>
          <AppointmentGroup title="เลยกำหนด" items={groups.overdue} tone="warn" onOpen={setForm} onComplete={complete} yearFormat={settings?.yearFormat} />
          <AppointmentGroup title="วันนี้" items={groups.today} onOpen={setForm} onComplete={complete} yearFormat={settings?.yearFormat} />
          <AppointmentGroup title="พรุ่งนี้" items={groups.tomorrow} onOpen={setForm} onComplete={complete} yearFormat={settings?.yearFormat} />
          <AppointmentGroup title="ต่อไป" items={groups.later} onOpen={setForm} onComplete={complete} yearFormat={settings?.yearFormat} />
        </>
      )}

      {groups.done.length > 0 && (
        <section className="c-section">
          <div className="c-section-head">
            <h2>เสร็จแล้ว</h2>
            <span className="c-pill ok">{groups.done.length}</span>
          </div>
          <div className="c-group">
            {groups.done.slice(0, 6).map((t) => (
              <div key={t.id} className="c-row">
                <PngIcon name="check-circle" size={18} />
                <div className="col grow" style={{ gap: 1, minWidth: 0 }}>
                  <span className="truncate c-row-title" style={{ color: 'var(--text-3)', textDecoration: 'line-through' }}>{t.title}</span>
                  <span className="c-row-sub">{dayHeading(t.dueDate, settings?.yearFormat)}</span>
                </div>
                <button
                  type="button"
                  className="c-link"
                  onClick={async () => {
                    await saveLifeTask({ ...t, status: 'todo' });
                  }}
                >
                  คืนค่า
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {form && <AppointmentSheet initial={form} onClose={() => setForm(null)} />}
    </main>
  );
}

function AppointmentSheet({ initial, onClose }) {
  const { saveLifeTask, deleteLifeTask } = useStore();
  const { toast } = useUi();
  const [title, setTitle] = useState(initial.title || '');
  const [date, setDate] = useState(initial.dueDate || ymd());
  const [time, setTime] = useState(initial.dueTime || '');
  const [lead, setLead] = useState(Number(initial.reminderLead) || 0);
  const [notes, setNotes] = useState(initial.notes || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      toast('ใส่ชื่อนัดก่อน');
      return;
    }
    setSaving(true);
    try {
      await saveLifeTask({
        id: initial.id,
        title: title.trim(),
        dueDate: date || null,
        dueTime: time || null,
        reminderLead: Number(lead) || 0,
        notes: notes.trim(),
        area: initial.area || 'personal',
        priority: initial.priority || 'normal',
        status: initial.status === 'done' ? 'done' : 'todo',
        recurrence: initial.recurrence || 'none',
        subtasks: initial.subtasks || [],
        linkedTx: initial.linkedTx || null,
      });
      toast('บันทึกนัดหมายแล้ว');
      onClose();
    } catch (err) {
      toast(err?.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    await deleteLifeTask(initial.id);
    toast('ลบนัดหมายแล้ว');
    onClose();
  };

  return (
    <Sheet title={initial.id ? 'แก้ไขนัดหมาย' : 'เพิ่มนัดหมาย'} onClose={onClose}>
      <div className="stack" style={{ gap: 14 }}>
        <input
          id="appt-title"
          className="c-input"
          placeholder="ชื่อนัด เช่น ทำฟัน"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="ชื่อนัดหมาย"
        />
        <div className="c-split">
          <input
            className="c-input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="วันที่"
          />
          <input
            className="c-input"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-label="เวลา"
          />
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <span className="c-label">เตือนล่วงหน้า</span>
          <div className="c-chips">
            {REMINDER_LEADS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`c-chip ${Number(lead) === o.value ? 'on' : ''}`}
                onClick={() => setLead(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          className="c-input"
          placeholder="รายละเอียด (ไม่บังคับ)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-label="รายละเอียด"
        />

        <button type="button" className="c-btn c-btn-primary" onClick={save} disabled={saving}>
          {saving ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
        {initial.id && (
          <button type="button" className="c-btn c-btn-line c-btn-sm" style={{ width: '100%' }} onClick={remove}>
            ลบนัดหมาย
          </button>
        )}
      </div>
    </Sheet>
  );
}

function AppointmentGroup({ title, items, tone, onOpen, onComplete, yearFormat }) {
  if (items.length === 0) return null;
  return (
    <section className="c-section">
      <div className="c-section-head">
        <h2>{title}</h2>
        <span className="c-pill">{items.length}</span>
      </div>
      <div className="c-group">
        {items.map((t) => (
          <div key={t.id} className="c-row">
            <span className="c-time" style={tone === 'warn' ? { color: 'var(--expense)' } : undefined}>
              {timeText(t) || '—'}
            </span>
            <button type="button" className="col grow" style={{ gap: 1, minWidth: 0, textAlign: 'left' }} onClick={() => onOpen(t)}>
              <span className="truncate c-row-title">{t.title}</span>
              <span className="c-row-sub truncate">
                {t.dueDate === ymd() ? 'วันนี้' : dayHeading(t.dueDate, yearFormat)}
                {Number(t.reminderLead) > 0 ? ` · เตือนก่อน ${reminderLabel(t.reminderLead)}` : ''}
                {t.notes ? ` · ${t.notes}` : ''}
              </span>
            </button>
            <button type="button" className="c-icon-btn" onClick={() => onComplete(t)} aria-label={`ทำ ${t.title} เสร็จ`}>
              <PngIcon name="circle-outline" size={18} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
