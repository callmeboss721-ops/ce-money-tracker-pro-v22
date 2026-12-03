import crypto from 'node:crypto';
import { db } from './db.js';
import { logger } from './logger.js';

const NOTION_VERSION = '2022-06-28';

/** Extract a 32-hex Notion UUID (formatted with dashes) from any Notion URL or raw ID. */
export function extractNotionId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  // Match 32 hex chars (either dashed 8-4-4-4-12 or contiguous 32 hex at the end of a Notion URL)
  const dashed = raw.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (dashed) return dashed[1].toLowerCase();
  const contiguous = raw.match(/([0-9a-f]{32})/i);
  if (contiguous) {
    const h = contiguous[1].toLowerCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return null;
}

export function getUserLifeSyncRow(userId) {
  const row = db.prepare('SELECT life_sync_json FROM users WHERE id = ?').get(userId);
  let cfg = {};
  try {
    cfg = JSON.parse(row?.life_sync_json || '{}');
  } catch {
    cfg = {};
  }
  if (!cfg.calendarToken) {
    cfg.calendarToken = crypto.randomBytes(20).toString('hex');
    db.prepare('UPDATE users SET life_sync_json = ? WHERE id = ?').run(JSON.stringify(cfg), userId);
  }
  return cfg;
}

export function saveUserLifeSyncRow(userId, patch) {
  const cur = getUserLifeSyncRow(userId);
  const next = { ...cur, ...patch };
  db.prepare('UPDATE users SET life_sync_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(next),
    new Date().toISOString(),
    userId,
  );
  return next;
}

export function verifyCalendarFeedToken(userId, token) {
  if (!userId || !token) return false;
  const row = db.prepare('SELECT life_sync_json FROM users WHERE id = ?').get(userId);
  if (!row) return false;
  try {
    const cfg = JSON.parse(row.life_sync_json || '{}');
    if (!cfg.calendarToken) return false;
    const a = Buffer.from(String(token));
    const b = Buffer.from(String(cfg.calendarToken));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/* ======================= 1. RFC 5545 Live Subscribed Calendar (.ics) ======================= */
function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsUtcStamp(isoStr) {
  const dt = isoStr ? new Date(isoStr) : new Date();
  const valid = Number.isNaN(dt.getTime()) ? new Date() : dt;
  return valid.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generate live RFC 5545 iCalendar (.ics) feed for Apple Calendar (iPhone/Mac), Google Calendar & Outlook.
 * Includes active To-Do tasks with due dates, linked financial amounts, VALARM reminders, and Goal deadlines.
 */
export function generateLifeIcsFeed(userId) {
  const tasks = db
    .prepare('SELECT * FROM life_tasks WHERE user_id = ? AND deleted_at IS NULL ORDER BY due_date ASC')
    .all(userId);
  const goals = db
    .prepare('SELECT * FROM life_goals WHERE user_id = ? AND deleted_at IS NULL AND deadline IS NOT NULL')
    .all(userId);

  const nowStamp = toIcsUtcStamp(new Date().toISOString());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CE Money Tracker Pro//Life & Tasks OS//TH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:CE ชีวิต & สิ่งที่ต้องทำ',
    'X-WR-TIMEZONE:Asia/Bangkok',
    'X-PUBLISHED-TTL:PT15M',
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M',
  ];

  const prioMap = { urgent: 1, high: 3, normal: 5, low: 9 };
  const areaLabel = { personal: 'ชีวิตส่วนตัว', business: 'ธุรกิจ/งาน', finance: 'การเงิน/บิล', health: 'สุขภาพ/พัฒนาตัวเอง' };

  for (const t of tasks) {
    if (!t.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(t.due_date)) continue;
    const isDone = t.status === 'done';
    const prefix = isDone ? '✅ ' : t.priority === 'urgent' ? '🔥 ' : '📌 ';
    let linkedInfo = '';
    if (t.linked_tx_json) {
      try {
        const ltx = JSON.parse(t.linked_tx_json);
        if (ltx?.amount > 0) {
          linkedInfo = ` [${ltx.type === 'income' ? '+' : '-'}฿${Number(ltx.amount).toLocaleString('en-US')}]`;
        }
      } catch {
        /* ignore */
      }
    }

    const summary = escapeIcsText(`${prefix}${t.title}${linkedInfo}`);
    const descParts = [
      `หมวด: ${areaLabel[t.area] || 'ทั่วไป'}`,
      t.notes ? `รายละเอียด: ${t.notes}` : '',
      isDone ? 'สถานะ: ทำเสร็จแล้ว' : 'สถานะ: รอดำเนินการ',
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:ce-task-${t.id}@ce-money-tracker-pro`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`LAST-MODIFIED:${toIcsUtcStamp(t.updated_at)}`);

    if (t.due_time && /^\d{2}:\d{2}$/.test(t.due_time)) {
      // Timed event in Asia/Bangkok (+07:00) converted to UTC Z for universal compatibility across Google & Apple Calendar
      const startIso = new Date(`${t.due_date}T${t.due_time}:00+07:00`);
      const endIso = new Date(startIso.getTime() + 45 * 60 * 1000);
      lines.push(`DTSTART:${toIcsUtcStamp(startIso.toISOString())}`);
      lines.push(`DTEND:${toIcsUtcStamp(endIso.toISOString())}`);
    } else {
      // All-day event
      const ymd = t.due_date.replace(/-/g, '');
      const [y, m, d] = t.due_date.split('-').map(Number);
      const nextDay = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      lines.push(`DTEND;VALUE=DATE:${nextDay}`);
    }

    lines.push(`SUMMARY:${summary}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    lines.push(`PRIORITY:${prioMap[t.priority] || 5}`);
    lines.push(`STATUS:${isDone ? 'COMPLETED' : 'CONFIRMED'}`);

    if (!isDone) {
      lines.push('BEGIN:VALARM');
      lines.push('TRIGGER:-PT30M');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${summary}`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  for (const g of goals) {
    if (!g.deadline || !/^\d{4}-\d{2}-\d{2}$/.test(g.deadline)) continue;
    const ymd = g.deadline.replace(/-/g, '');
    const [y, m, d] = g.deadline.split('-').map(Number);
    const nextDay = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, '');
    const pct = g.target_value > 0 ? Math.min(100, Math.round((g.current_value / g.target_value) * 100)) : 0;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:ce-goal-${g.id}@ce-money-tracker-pro`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${ymd}`);
    lines.push(`DTEND;VALUE=DATE:${nextDay}`);
    lines.push(`SUMMARY:${escapeIcsText(`🎯 เป้าหมาย: ${g.title} (${pct}%)`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(`ความคืบหน้า: ${g.current_value} / ${g.target_value} ${g.unit}`)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/* ======================= 2. Real Notion API v1 Two-Way Sync ======================= */
async function notionFetch(token, endpoint, { method = 'GET', body } = {}) {
  const apiBase = (process.env.NOTION_API_BASE || 'https://api.notion.com/v1').replace(/\/+$/, '');
  const res = await fetch(`${apiBase}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || `Notion API HTTP ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status === 401 ? 400 : res.status });
  }
  return data;
}

/** Auto-create a ready-to-use "CE Life & Tasks OS" database inside a user's Notion Page. */
export async function createNotionDatabaseOnPage(token, rawParentPageInput) {
  const pageId = extractNotionId(rawParentPageInput);
  if (!pageId) {
    throw Object.assign(new Error('กรุณาวางลิงก์หรือ Page ID ของหน้า Notion ที่แชร์สิทธิ์ให้ Integration แล้ว'), { status: 400 });
  }
  const created = await notionFetch(token, '/databases', {
    method: 'POST',
    body: {
      parent: { type: 'page_id', page_id: pageId },
      title: [{ type: 'text', text: { content: 'CE Life & Money OS — สิ่งที่ต้องทำ' } }],
      properties: {
        ชื่องาน: { title: {} },
        เสร็จแล้ว: { checkbox: {} },
        กำหนดส่ง: { date: {} },
        ความสำคัญ: {
          select: {
            options: [
              { name: 'urgent', color: 'red' },
              { name: 'high', color: 'yellow' },
              { name: 'normal', color: 'blue' },
              { name: 'low', color: 'gray' },
            ],
          },
        },
        หมวดชีวิต: {
          select: {
            options: [
              { name: 'personal', color: 'purple' },
              { name: 'business', color: 'blue' },
              { name: 'finance', color: 'green' },
              { name: 'health', color: 'pink' },
            ],
          },
        },
        ยอดเงินเชื่อมบัญชี: { number: { format: 'baht' } },
        รายละเอียด: { rich_text: {} },
      },
    },
  });
  return { databaseId: created.id, title: created.title?.[0]?.plain_text || 'CE Life & Money OS', url: created.url };
}

/** Inspect any Notion Database schema dynamically so custom user databases work seamlessly. */
function mapNotionDbSchema(dbObj) {
  const props = dbObj?.properties || {};
  const findByType = (t, rxHint) => {
    const entries = Object.entries(props).filter(([, v]) => v.type === t);
    if (!entries.length) return null;
    if (rxHint) {
      const preferred = entries.find(([k]) => rxHint.test(k));
      if (preferred) return preferred[0];
    }
    return entries[0][0];
  };

  return {
    titleKey: findByType('title'),
    checkboxKey: findByType('checkbox', /เสร็จ|done|complete|status/i),
    statusKey: findByType('status'),
    dateKey: findByType('date', /กำหนด|due|date|วัน/i),
    prioKey: findByType('select', /สำคัญ|priority|prio/i),
    areaKey: findByType('select', /หมวด|area|category|tag/i),
    amountKey: findByType('number', /ยอด|amount|เงิน|price|cost/i),
    notesKey: findByType('rich_text', /รายละเอียด|note|desc/i),
    rawProps: props,
  };
}

function buildNotionProperties(task, schema) {
  const out = {};
  if (schema.titleKey) {
    out[schema.titleKey] = {
      title: [{ type: 'text', text: { content: String(task.title || 'งาน').slice(0, 200) } }],
    };
  }
  const isDone = task.status === 'done';
  if (schema.checkboxKey) {
    out[schema.checkboxKey] = { checkbox: isDone };
  } else if (schema.statusKey) {
    const statusOpts = schema.rawProps[schema.statusKey]?.status?.options || [];
    const doneOpt = statusOpts.find((o) => /done|complete|เสร็จ/i.test(o.name)) || statusOpts[statusOpts.length - 1];
    const todoOpt = statusOpts.find((o) => /to-?do|not started|รอ/i.test(o.name)) || statusOpts[0];
    const chosen = isDone ? doneOpt : todoOpt;
    if (chosen) out[schema.statusKey] = { status: { name: chosen.name } };
  }

  if (schema.dateKey) {
    if (task.due_date) {
      const start =
        task.due_time && /^\d{2}:\d{2}$/.test(task.due_time)
          ? `${task.due_date}T${task.due_time}:00+07:00`
          : task.due_date;
      out[schema.dateKey] = { date: { start } };
    } else {
      out[schema.dateKey] = { date: null };
    }
  }

  if (schema.prioKey && task.priority) {
    out[schema.prioKey] = { select: { name: task.priority } };
  }
  if (schema.areaKey && task.area && schema.areaKey !== schema.prioKey) {
    out[schema.areaKey] = { select: { name: task.area } };
  }
  if (schema.notesKey) {
    out[schema.notesKey] = {
      rich_text: task.notes ? [{ type: 'text', text: { content: String(task.notes).slice(0, 1000) } }] : [],
    };
  }
  if (schema.amountKey) {
    let amt = null;
    if (task.linked_tx_json) {
      try {
        const ltx = JSON.parse(task.linked_tx_json);
        if (ltx?.amount > 0) amt = Number(ltx.amount);
      } catch {
        /* ignore */
      }
    }
    out[schema.amountKey] = { number: amt };
  }
  return out;
}

function readTaskFromNotionPage(page, schema) {
  const p = page.properties || {};
  const titleArr = schema.titleKey ? p[schema.titleKey]?.title : [];
  const title = (titleArr || []).map((x) => x.plain_text || '').join('').trim();
  if (!title) return null;

  let done = false;
  if (schema.checkboxKey && p[schema.checkboxKey]?.type === 'checkbox') {
    done = Boolean(p[schema.checkboxKey].checkbox);
  } else if (schema.statusKey && p[schema.statusKey]?.status?.name) {
    done = /done|complete|เสร็จ/i.test(p[schema.statusKey].status.name);
  }

  let dueDate = null;
  let dueTime = null;
  if (schema.dateKey && p[schema.dateKey]?.date?.start) {
    const rawStart = String(p[schema.dateKey].date.start);
    dueDate = rawStart.slice(0, 10);
    if (rawStart.includes('T')) {
      const dt = new Date(rawStart);
      if (!Number.isNaN(dt.getTime())) {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Bangkok',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(dt);
        dueTime = parts;
      }
    }
  }

  const rawPrio = schema.prioKey ? p[schema.prioKey]?.select?.name?.toLowerCase() : null;
  const priority = ['urgent', 'high', 'normal', 'low'].includes(rawPrio) ? rawPrio : 'normal';

  const rawArea = schema.areaKey && schema.areaKey !== schema.prioKey ? p[schema.areaKey]?.select?.name?.toLowerCase() : null;
  const area = ['personal', 'business', 'finance', 'health'].includes(rawArea) ? rawArea : 'personal';

  const notes =
    schema.notesKey && Array.isArray(p[schema.notesKey]?.rich_text)
      ? p[schema.notesKey].rich_text.map((x) => x.plain_text || '').join('').trim()
      : '';

  const numAmt = schema.amountKey ? p[schema.amountKey]?.number : null;

  return {
    notionPageId: page.id,
    archived: Boolean(page.archived || page.in_trash),
    lastEditedAt: page.last_edited_time || new Date().toISOString(),
    title,
    notes,
    status: done ? 'done' : 'todo',
    dueDate,
    dueTime,
    priority,
    area,
    amountHint: numAmt > 0 ? Number(numAmt) : null,
  };
}

/**
 * Full 2-Way Notion Database Sync:
 * 1. Pulls new & modified Notion pages into `life_tasks`
 * 2. Pushes new & modified local `life_tasks` up to Notion
 */
export async function syncTasksWithNotion(userId) {
  const cfg = getUserLifeSyncRow(userId);
  const token = String(cfg.notionToken || process.env.NOTION_API_KEY || '').trim();
  const dbId = extractNotionId(cfg.notionDatabaseId || process.env.NOTION_DATABASE_ID || '');
  if (!token || !dbId) {
    throw Object.assign(new Error('กรุณาตั้งค่า Notion Integration Token และ Database ID ก่อนซิงก์'), { status: 400 });
  }

  const dbMeta = await notionFetch(token, `/databases/${dbId}`);
  const schema = mapNotionDbSchema(dbMeta);
  if (!schema.titleKey) {
    throw Object.assign(new Error('ไม่พบคอลัมน์ประเภท Title ในฐานข้อมูล Notion นี้'), { status: 400 });
  }

  // Query up to 100 active pages from Notion Database
  const queryRes = await notionFetch(token, `/databases/${dbId}/query`, {
    method: 'POST',
    body: { page_size: 100 },
  });
  const remotePages = queryRes.results || [];
  const remoteByPageId = new Map();

  let pulled = 0;
  let pushed = 0;
  const now = new Date().toISOString();

  // 1. Reconcile Remote -> Local
  for (const page of remotePages) {
    const parsed = readTaskFromNotionPage(page, schema);
    if (!parsed) continue;
    remoteByPageId.set(parsed.notionPageId, parsed);

    const existing = db
      .prepare('SELECT * FROM life_tasks WHERE user_id = ? AND notion_page_id = ?')
      .get(userId, parsed.notionPageId);

    if (!existing) {
      if (parsed.archived) continue;
      const newId = crypto.randomUUID();
      const linkedTxJson =
        parsed.amountHint > 0
          ? JSON.stringify({ enabled: true, type: 'expense', amount: parsed.amountHint, currency: 'THB', categoryId: 'exp-other' })
          : null;
      db.prepare(
        `INSERT INTO life_tasks (
           user_id, id, title, notes, area, priority, status, due_date, due_time,
           recurrence, subtasks_json, linked_tx_json, notion_page_id, completed_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', '[]', ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        newId,
        parsed.title,
        parsed.notes,
        parsed.area,
        parsed.priority,
        parsed.status,
        parsed.dueDate,
        parsed.dueTime,
        linkedTxJson,
        parsed.notionPageId,
        parsed.status === 'done' ? parsed.lastEditedAt : null,
        parsed.lastEditedAt,
        parsed.lastEditedAt,
      );
      pulled++;
    } else {
      // Compare timestamps: Notion rounds `last_edited_time` to the minute (`...00.000Z`), so add 60s buffer before overwriting newer local edits
      const remoteMs = new Date(parsed.lastEditedAt).getTime();
      const localMs = new Date(existing.updated_at).getTime();
      if (remoteMs > localMs + 1000) {
        db.prepare(
          `UPDATE life_tasks
           SET title = ?, notes = ?, area = ?, priority = ?, status = ?, due_date = ?, due_time = ?,
               completed_at = CASE WHEN ? = 'done' THEN COALESCE(completed_at, ?) ELSE NULL END,
               deleted_at = CASE WHEN ? = 1 THEN COALESCE(deleted_at, ?) ELSE deleted_at END,
               updated_at = ?
           WHERE user_id = ? AND id = ?`,
        ).run(
          parsed.title,
          parsed.notes || existing.notes,
          parsed.area,
          parsed.priority,
          parsed.status,
          parsed.dueDate,
          parsed.dueTime,
          parsed.status,
          now,
          parsed.archived ? 1 : 0,
          now,
          parsed.lastEditedAt,
          userId,
          existing.id,
        );
        pulled++;
      }
    }
  }

  // 2. Push Local -> Remote (new tasks without `notion_page_id` OR modified local tasks)
  const localTasks = db.prepare('SELECT * FROM life_tasks WHERE user_id = ?').all(userId);
  for (const lt of localTasks) {
    if (!lt.notion_page_id) {
      if (lt.deleted_at) continue;
      const createdPage = await notionFetch(token, '/pages', {
        method: 'POST',
        body: {
          parent: { database_id: dbId },
          properties: buildNotionProperties(lt, schema),
        },
      });
      if (createdPage?.id) {
        db.prepare('UPDATE life_tasks SET notion_page_id = ? WHERE user_id = ? AND id = ?').run(
          createdPage.id,
          userId,
          lt.id,
        );
        pushed++;
      }
    } else {
      const rem = remoteByPageId.get(lt.notion_page_id);
      const localMs = new Date(lt.updated_at).getTime();
      const remoteMs = rem ? new Date(rem.lastEditedAt).getTime() : 0;
      const needsArchive = Boolean(lt.deleted_at) && (!rem || !rem.archived);
      const needsUpdate = !lt.deleted_at && (!rem || localMs > remoteMs + 1000);

      if (needsArchive || needsUpdate) {
        await notionFetch(token, `/pages/${lt.notion_page_id}`, {
          method: 'PATCH',
          body: {
            archived: Boolean(lt.deleted_at),
            ...(needsUpdate ? { properties: buildNotionProperties(lt, schema) } : {}),
          },
        }).catch((err) => logger.warn(`Notion page patch warning: ${err.message}`));
        pushed++;
      }
    }
  }

  const dbTitle = (dbMeta.title || []).map((x) => x.plain_text || '').join('') || 'Notion Database';
  const saved = saveUserLifeSyncRow(userId, {
    notionDatabaseId: dbId,
    notionDatabaseTitle: dbTitle,
    notionDatabaseUrl: dbMeta.url || null,
    notionLastSyncAt: now,
  });

  return {
    ok: true,
    pulled,
    pushed,
    databaseTitle: dbTitle,
    databaseUrl: dbMeta.url || null,
    lastSyncAt: saved.notionLastSyncAt,
  };
}

/** Background fire-and-forget push of a single modified task when `autoSyncNotion` is active. */
export async function maybeAutoPushTaskToNotion(userId, taskId) {
  try {
    const cfg = getUserLifeSyncRow(userId);
    const token = String(cfg.notionToken || process.env.NOTION_API_KEY || '').trim();
    const dbId = extractNotionId(cfg.notionDatabaseId || process.env.NOTION_DATABASE_ID || '');
    if (!token || !dbId || cfg.autoSyncNotion === false) return;

    const lt = db.prepare('SELECT * FROM life_tasks WHERE user_id = ? AND id = ?').get(userId, taskId);
    if (!lt) return;

    const dbMeta = await notionFetch(token, `/databases/${dbId}`);
    const schema = mapNotionDbSchema(dbMeta);
    if (!schema.titleKey) return;

    if (!lt.notion_page_id && !lt.deleted_at) {
      const created = await notionFetch(token, '/pages', {
        method: 'POST',
        body: { parent: { database_id: dbId }, properties: buildNotionProperties(lt, schema) },
      });
      if (created?.id) {
        db.prepare('UPDATE life_tasks SET notion_page_id = ? WHERE user_id = ? AND id = ?').run(created.id, userId, lt.id);
      }
    } else if (lt.notion_page_id) {
      await notionFetch(token, `/pages/${lt.notion_page_id}`, {
        method: 'PATCH',
        body: {
          archived: Boolean(lt.deleted_at),
          ...(!lt.deleted_at ? { properties: buildNotionProperties(lt, schema) } : {}),
        },
      });
    }
  } catch (err) {
    logger.warn(`Auto Notion push warning: ${err.message}`);
  }
}
