import { neon } from '@neondatabase/serverless';
import { logger } from './logger.js';

/**
 * Serverless Cloud Persistence Layer for Vercel.
 * Primary: Vercel-managed Neon Postgres (`DATABASE_URL` via `@neondatabase/serverless`)
 * Fallback: Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_*`)
 *
 * By default runs on Vercel Serverless (`process.env.VERCEL`) or when `ENABLE_LOCAL_CLOUD_SYNC=true`,
 * keeping local `./data/ce-money-tracker.sqlite` isolated during local development.
 */
const CLOUD_KEY = process.env.CLOUD_STATE_KEY || 'ce_money_tracker_pro_db_v1';

const TABLES = [
  {
    name: 'users',
    cols: ['id', 'telegram_id', 'first_name', 'last_name', 'username', 'photo_url', 'settings_json', 'pin_hash', 'usdt_rate', 'bot_prefs_json', 'life_sync_json', 'created_at', 'updated_at'],
    pk: ['id'],
  },
  {
    name: 'wallets',
    cols: ['user_id', 'id', 'provider_code', 'grp', 'name', 'last4', 'initial_balance', 'currency', 'sort_order', 'deleted_at', 'created_at', 'updated_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'categories',
    cols: ['user_id', 'id', 'type', 'name', 'icon', 'color', 'sort_order', 'is_default', 'deleted_at', 'created_at', 'updated_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'slips',
    cols: ['user_id', 'id', 'mime_type', 'size_bytes', 'rel_path', 'orig_name', 'data_b64', 'created_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'transactions',
    cols: [
      'user_id', 'id', 'type', 'amount', 'currency', 'fx_rate', 'amount_thb',
      'category_id', 'wallet_id', 'to_wallet_id', 'to_amount', 'fee',
      'channel', 'merchant_code', 'tx_date', 'reference', 'note', 'slip_id', 'slip_hash', 'counterparty_name', 'tags_json',
      'deleted_at', 'created_at', 'updated_at',
    ],
    pk: ['user_id', 'id'],
  },
  {
    name: 'budgets',
    cols: ['user_id', 'id', 'category_id', 'amount', 'period', 'deleted_at', 'created_at', 'updated_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'notifications',
    cols: ['user_id', 'id', 'title', 'body', 'is_read', 'created_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'recurring_rules',
    cols: [
      'user_id', 'id', 'type', 'amount', 'currency', 'fx_rate', 'category_id',
      'wallet_id', 'to_wallet_id', 'channel', 'merchant_code', 'frequency', 'next_run_date',
      'reference', 'note', 'tags_json', 'active', 'deleted_at', 'created_at', 'updated_at',
    ],
    pk: ['user_id', 'id'],
  },
  {
    name: 'tx_history',
    cols: ['user_id', 'id', 'tx_id', 'action', 'summary', 'snapshot_json', 'changed_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'counterparty_rules',
    cols: ['user_id', 'key', 'display_name', 'category_id', 'merchant_code', 'tags_json', 'tx_type', 'updated_at'],
    pk: ['user_id', 'key'],
  },
  {
    name: 'life_tasks',
    cols: [
      'user_id', 'id', 'title', 'notes', 'area', 'priority', 'status',
      'due_date', 'due_time', 'recurrence', 'subtasks_json', 'linked_tx_json', 'linked_tx_id',
      'notion_page_id', 'reminded_at', 'completed_at', 'deleted_at', 'created_at', 'updated_at',
    ],
    pk: ['user_id', 'id'],
  },
  {
    name: 'life_habits',
    cols: ['user_id', 'id', 'title', 'icon', 'color', 'frequency', 'completed_dates_json', 'sort_order', 'deleted_at', 'created_at', 'updated_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'life_goals',
    cols: ['user_id', 'id', 'title', 'area', 'target_value', 'current_value', 'unit', 'deadline', 'color', 'milestones_json', 'deleted_at', 'created_at', 'updated_at'],
    pk: ['user_id', 'id'],
  },
  {
    name: 'daily_snapshots',
    cols: [
      'user_id', 'snap_date', 'total_net_worth_thb', 'month_income_thb', 'month_expense_thb',
      'wallets_count', 'transactions_count', 'base44_synced', 'source', 'payload_json', 'created_at', 'updated_at',
    ],
    pk: ['user_id', 'snap_date'],
  },
];

let _neonSql = null;
let _neonSchemaEnsured = false;

function cloudSyncEnabled() {
  return Boolean(process.env.VERCEL || process.env.ENABLE_LOCAL_CLOUD_SYNC === 'true');
}

function getNeonSql() {
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  if (!dbUrl) return null;
  if (!_neonSql) {
    _neonSql = neon(dbUrl);
  }
  return _neonSql;
}

async function ensureNeonTable(sql) {
  if (_neonSchemaEnsured) return;
  await sql`
    CREATE TABLE IF NOT EXISTS ce_cloud_state (
      key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS ce_daily_snapshots (
      user_id TEXT NOT NULL,
      snap_date TEXT NOT NULL,
      total_net_worth_thb DOUBLE PRECISION NOT NULL DEFAULT 0,
      month_income_thb DOUBLE PRECISION NOT NULL DEFAULT 0,
      month_expense_thb DOUBLE PRECISION NOT NULL DEFAULT 0,
      wallets_count INTEGER NOT NULL DEFAULT 0,
      transactions_count INTEGER NOT NULL DEFAULT 0,
      base44_synced BOOLEAN NOT NULL DEFAULT FALSE,
      source TEXT NOT NULL DEFAULT 'cron',
      payload_json TEXT NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, snap_date)
    )
  `;
  _neonSchemaEnsured = true;
}

export async function writeNeonDailySnapshot(row) {
  if (!cloudSyncEnabled()) return false;
  const sql = getNeonSql();
  if (!sql) return false;
  try {
    await ensureNeonTable(sql);
    await sql`
      INSERT INTO ce_daily_snapshots (
        user_id, snap_date, total_net_worth_thb, month_income_thb, month_expense_thb,
        wallets_count, transactions_count, base44_synced, source, payload_json, updated_at
      )
      VALUES (
        ${row.user_id}, ${row.snap_date}, ${row.total_net_worth_thb}, ${row.month_income_thb}, ${row.month_expense_thb},
        ${row.wallets_count}, ${row.transactions_count}, ${Boolean(row.base44_synced)}, ${row.source}, ${row.payload_json}, NOW()
      )
      ON CONFLICT (user_id, snap_date) DO UPDATE SET
        total_net_worth_thb = EXCLUDED.total_net_worth_thb,
        month_income_thb = EXCLUDED.month_income_thb,
        month_expense_thb = EXCLUDED.month_expense_thb,
        wallets_count = EXCLUDED.wallets_count,
        transactions_count = EXCLUDED.transactions_count,
        base44_synced = EXCLUDED.base44_synced,
        source = EXCLUDED.source,
        payload_json = EXCLUDED.payload_json,
        updated_at = NOW()
    `;
    return true;
  } catch (err) {
    logger.warn(`Neon daily snapshot write warning: ${err.message}`);
    return false;
  }
}

function redisCredentials() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').replace(/\/$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url, token };
}

export function isCloudConfigured() {
  if (!cloudSyncEnabled()) return false;
  return Boolean(getNeonSql() || redisCredentials());
}

let lastHydratedAt = 0;

function applySnapshotToSqlite(db, rawPayload) {
  if (!rawPayload) return true;
  const snapshot = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
  if (!snapshot?.tables) return false;

  db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      const rows = snapshot.tables[t.name];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const placeholders = t.cols.map(() => '?').join(', ');
      const updateCols = t.cols.filter((c) => !t.pk.includes(c));
      const updateSet = updateCols.map((c) => `${c} = excluded.${c}`).join(', ');
      const stmt = db.prepare(
        `INSERT INTO ${t.name} (${t.cols.join(', ')}) VALUES (${placeholders})
         ON CONFLICT(${t.pk.join(', ')}) DO UPDATE SET ${updateSet}`,
      );
      for (const r of rows) {
        stmt.run(...t.cols.map((c) => (r[c] === undefined ? null : r[c])));
      }
    }
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export async function hydrateFromCloud(db, { force = false } = {}) {
  if (!cloudSyncEnabled()) return false;
  const now = Date.now();
  if (!force && lastHydratedAt > 0 && now - lastHydratedAt < 2500) return true;

  const sql = getNeonSql();
  if (sql) {
    try {
      await ensureNeonTable(sql);
      const rows = await sql`SELECT payload FROM ce_cloud_state WHERE key = ${CLOUD_KEY} LIMIT 1`;
      const ok = applySnapshotToSqlite(db, rows?.[0]?.payload || null);
      if (ok) lastHydratedAt = Date.now();
      return ok;
    } catch (err) {
      logger.warn(`Neon cloud hydrate warning: ${err.message}`);
    }
  }

  const creds = redisCredentials();
  if (!creds) return false;

  try {
    const res = await fetch(`${creds.url}/get/${encodeURIComponent(CLOUD_KEY)}`, {
      headers: { Authorization: `Bearer ${creds.token}` },
    });
    if (!res.ok) return false;
    const payload = await res.json().catch(() => null);
    const ok = applySnapshotToSqlite(db, payload?.result || null);
    if (ok) lastHydratedAt = Date.now();
    return ok;
  } catch (err) {
    logger.warn(`Redis cloud hydrate warning: ${err.message}`);
    return false;
  }
}

export async function flushToCloud(db) {
  if (!cloudSyncEnabled()) return false;

  const tables = {};
  for (const t of TABLES) {
    tables[t.name] = db.prepare(`SELECT ${t.cols.join(', ')} FROM ${t.name}`).all();
  }
  const serialized = JSON.stringify({ version: 1, savedAt: new Date().toISOString(), tables });

  const sql = getNeonSql();
  if (sql) {
    try {
      await ensureNeonTable(sql);
      await sql`
        INSERT INTO ce_cloud_state (key, payload, updated_at)
        VALUES (${CLOUD_KEY}, ${serialized}, NOW())
        ON CONFLICT (key) DO UPDATE SET
          payload = EXCLUDED.payload,
          updated_at = NOW()
      `;
      lastHydratedAt = Date.now();
      return true;
    } catch (err) {
      logger.warn(`Neon cloud flush warning: ${err.message}`);
    }
  }

  const creds = redisCredentials();
  if (!creds) return false;

  try {
    const res = await fetch(`${creds.url}/set/${encodeURIComponent(CLOUD_KEY)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: serialized,
    });
    if (res.ok) lastHydratedAt = Date.now();
    return res.ok;
  } catch (err) {
    logger.warn(`Redis cloud flush warning: ${err.message}`);
    return false;
  }
}
