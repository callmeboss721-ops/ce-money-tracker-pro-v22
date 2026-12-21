import { txTHB } from './calc';
import { round2, fmtTHB, TH_MONTHS_SHORT, yearOf } from './format';

const DAY_MS = 86400000;

/** Monday 00:00 of the week containing `date`. */
export function startOfWeek(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function weekRange(offset = 0) {
  const start = startOfWeek();
  start.setDate(start.getDate() + Number(offset || 0) * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function weekLabel({ start, end }, yearFormat = 'BE') {
  const sameMonth = start.getMonth() === end.getMonth();
  const left = sameMonth ? String(start.getDate()) : `${start.getDate()} ${TH_MONTHS_SHORT[start.getMonth()]}`;
  return `${left}–${end.getDate()} ${TH_MONTHS_SHORT[end.getMonth()]} ${yearOf(end.getFullYear(), yearFormat)}`;
}

export function weekKey(offset = 0) {
  const { start } = weekRange(offset);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
}

/** Build the numbers behind the weekly report for the week at `offset` (0 = this week). */
export function buildWeeklyReport({ transactions, categories, offset = 0, fxMap, yearFormat = 'BE' }) {
  const { start, end } = weekRange(offset);
  const rows = (transactions || []).filter((t) => {
    if (t.deletedAt) return false;
    const time = new Date(t.date).getTime();
    return time >= start.getTime() && time <= end.getTime();
  });

  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    days.push({ date: d, income: 0, expense: 0 });
  }

  let income = 0;
  let expense = 0;
  const catMap = new Map();
  for (const t of rows) {
    const value = Number(txTHB(t, fxMap)) || 0;
    const d = new Date(t.date);
    const dayIdx = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / DAY_MS);
    if (t.type === 'income') {
      income += value;
      if (days[dayIdx]) days[dayIdx].income += value;
    } else if (t.type === 'expense') {
      expense += value;
      if (days[dayIdx]) days[dayIdx].expense += value;
      catMap.set(t.categoryId, (catMap.get(t.categoryId) || 0) + value);
    }
  }

  const topCategories = [...catMap.entries()]
    .map(([id, value]) => {
      const cat = (categories || []).find((c) => c.id === id);
      return { id, name: cat?.name || 'อื่นๆ', color: cat?.color || 'var(--accent)', value: round2(value) };
    })
    .sort((a, b) => b.value - a.value);
  const totalExpense = expense || 1;
  topCategories.forEach((c) => {
    c.pct = Math.round((c.value / totalExpense) * 100);
  });

  return {
    start,
    end,
    label: weekLabel({ start, end }, yearFormat),
    key: weekKey(offset),
    income: round2(income),
    expense: round2(expense),
    net: round2(income - expense),
    count: rows.length,
    topCategories,
    days,
  };
}

/** Plain-text report, ready for Telegram / LINE / clipboard. */
export function reportToText(report) {
  const lines = [
    `📊 สรุปสัปดาห์ ${report.label}`,
    `รายรับ ${fmtTHB(report.income)} · รายจ่าย ${fmtTHB(report.expense)}`,
    `คงเหลือ ${report.net >= 0 ? '+' : '−'}${fmtTHB(report.net)}`,
  ];
  if (report.topCategories.length > 0) {
    lines.push('', 'ใช้จ่ายมากสุด');
    report.topCategories.slice(0, 5).forEach((c, i) => {
      lines.push(`${i + 1}. ${c.name} ${fmtTHB(c.value)} (${c.pct}%)`);
    });
  }
  lines.push('', report.count > 0 ? `ทั้งหมด ${report.count} รายการ` : 'สัปดาห์นี้ยังไม่มีรายการ');
  lines.push('— CE Money Tracker');
  return lines.join('\n');
}
