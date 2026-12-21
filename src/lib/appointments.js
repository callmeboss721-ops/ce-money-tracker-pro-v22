// Appointments are life tasks that carry a due date (and usually a time + a lead-time reminder).

export const REMINDER_LEADS = [
  { value: 0, label: 'ไม่เตือน' },
  { value: 15, label: '15 นาที' },
  { value: 30, label: '30 นาที' },
  { value: 60, label: '1 ชั่วโมง' },
  { value: 180, label: '3 ชั่วโมง' },
  { value: 1440, label: '1 วัน' },
];

export function ymd(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysYmd(baseYmd, days) {
  const [y, m, d] = String(baseYmd).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + Number(days || 0));
  return ymd(dt);
}

/** Local Date for an appointment's date + time (time defaults to 00:00). */
export function appointmentDate(task) {
  if (!task?.dueDate) return null;
  const [y, m, d] = String(task.dueDate).split('-').map(Number);
  const [hh, mm] = String(task.dueTime || '00:00').split(':').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

export function reminderLabel(minutes) {
  const m = Number(minutes) || 0;
  return REMINDER_LEADS.find((o) => o.value === m)?.label || `${m} นาที`;
}

export function timeText(task) {
  return task?.dueTime ? String(task.dueTime).slice(0, 5) : '';
}

/** 'past' | 'soon' (inside the lead window) | 'future' | 'none' */
export function appointmentState(task, now = new Date()) {
  const dt = appointmentDate(task);
  if (!dt) return 'none';
  const lead = Number(task.reminderLead) || 0;
  const diffMin = (dt.getTime() - now.getTime()) / 60000;
  if (diffMin < 0) return 'past';
  if (lead > 0 && diffMin <= lead) return 'soon';
  return 'future';
}

export function isOpenAppointment(task) {
  return Boolean(task && !task.deletedAt && task.dueDate && task.status !== 'done');
}

/**
 * Split open appointments into today / tomorrow / later / overdue buckets.
 * Everything is sorted by date + time so the next thing to do is always first.
 */
export function splitAppointments(tasks, now = new Date()) {
  const today = ymd(now);
  const tomorrow = addDaysYmd(today, 1);
  const open = (tasks || []).filter(isOpenAppointment);
  const byWhen = (a, b) => {
    const ka = `${a.dueDate || ''} ${a.dueTime || '99:99'}`;
    const kb = `${b.dueDate || ''} ${b.dueTime || '99:99'}`;
    return ka.localeCompare(kb);
  };
  return {
    overdue: open.filter((t) => t.dueDate < today).sort(byWhen),
    today: open.filter((t) => t.dueDate === today).sort(byWhen),
    tomorrow: open.filter((t) => t.dueDate === tomorrow).sort(byWhen),
    later: open.filter((t) => t.dueDate > tomorrow).sort(byWhen),
    done: (tasks || [])
      .filter((t) => !t.deletedAt && t.dueDate && t.status === 'done')
      .sort((a, b) => String(b.dueDate || '').localeCompare(String(a.dueDate || '')))
      .slice(0, 20),
  };
}

export function countToday(tasks, now = new Date()) {
  const today = ymd(now);
  return (tasks || []).filter((t) => isOpenAppointment(t) && t.dueDate <= today).length;
}
