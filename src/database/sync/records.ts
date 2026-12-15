/**
 * Generic local-row persistence.
 *
 * Repositories build a plain `Record<string, BindValue>` matching the table's
 * columns and hand it here. This module owns the two rules that make the sync
 * engine safe:
 *
 * - **Write-through with queueing.** `saveRecord` writes the row and appends
 *   its outbox operation inside one exclusive transaction, so a saved set is
 *   always a queued set.
 * - **Pull never clobbers un-pushed local work.** `applyRemoteRecord` skips any
 *   row that still has `sync_state = 'pending'`, and skips immutable log rows
 *   that already exist locally.
 *
 * Column lists come from `PRAGMA table_info` at runtime rather than being
 * duplicated in TypeScript, so adding a column to a migration cannot leave a
 * stale hand-written list behind.
 */

import type * as SQLite from 'expo-sqlite';
import type { ISODateTime, SyncableEntity, UUID } from '@/types';
import { IMMUTABLE_ENTITIES } from '../sqlite/schema';
import { all, exclusiveWrite, run, transaction } from '../sqlite/db';
import { enqueue } from './outbox';

export type DbValue = string | number | null;
export type DbRow = Record<string, DbValue>;

const columnCache = new Map<string, string[]>();

/** Column names of a local table, cached after the first lookup. */
export async function columnsOf(table: string): Promise<string[]> {
  const cached = columnCache.get(table);
  if (cached) return cached;
  const rows = await all<{ name: string }>(`PRAGMA table_info(${table})`);
  const names = rows.map((row) => row.name);
  columnCache.set(table, names);
  return names;
}

/** Drop any key that is not a real column, so remote payloads cannot break SQL. */
async function projectToColumns(table: string, row: Record<string, unknown>): Promise<DbRow> {
  const columns = await columnsOf(table);
  const projected: DbRow = {};
  for (const column of columns) {
    if (!(column in row)) continue;
    const value = row[column];
    if (value === undefined) continue;
    if (value === null) {
      projected[column] = null;
    } else if (typeof value === 'boolean') {
      projected[column] = value ? 1 : 0;
    } else if (typeof value === 'number' || typeof value === 'string') {
      projected[column] = value;
    } else {
      // Arrays and objects (muscle_groups, metrics) are stored as JSON text.
      projected[column] = JSON.stringify(value);
    }
  }
  return projected;
}

function buildUpsert(table: string, row: DbRow): { sql: string; params: DbValue[] } {
  const columns = Object.keys(row);
  const placeholders = columns.map(() => '?').join(', ');
  const updates = columns
    .filter((column) => column !== 'id')
    .map((column) => `${column} = excluded.${column}`)
    .join(', ');
  const sql =
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})` +
    (updates ? ` ON CONFLICT(id) DO UPDATE SET ${updates}` : ' ON CONFLICT(id) DO NOTHING');
  return { sql, params: columns.map((column) => row[column] ?? null) };
}

export interface SaveOptions {
  /** Skip the outbox — used when seeding rows that came *from* the server. */
  queue?: boolean;
  /** Value for `sync_state`. Defaults to `pending` for local writes. */
  syncState?: 'pending' | 'synced' | 'failed';
  /** Reuse a transaction when the caller already has one open. */
  txn?: SQLite.SQLiteDatabase;
}

/**
 * Persist a locally created or edited row and queue it for push.
 *
 * The outbox payload is the projected row minus local-only bookkeeping
 * columns, which is exactly what Postgres expects.
 */
export async function saveRecord(
  entity: SyncableEntity,
  row: Record<string, unknown>,
  options: SaveOptions = {},
): Promise<void> {
  const now = new Date().toISOString();
  const withMeta = {
    ...row,
    updated_at: (row.updated_at as string | undefined) ?? now,
    sync_state: options.syncState ?? 'pending',
    deleted_at: (row.deleted_at as string | null | undefined) ?? null,
  };
  const projected = await projectToColumns(entity, withMeta);
  const { sql, params } = buildUpsert(entity, projected);
  const shouldQueue = options.queue !== false;
  const payload = toRemotePayload(projected);

  const apply = async (txn: SQLite.SQLiteDatabase) => {
    await txn.runAsync(sql, params);
    if (shouldQueue) {
      await enqueue(txn, entity, String(projected.id), 'upsert', payload);
    }
  };

  if (options.txn) {
    await apply(options.txn);
  } else {
    await transaction(apply);
  }
}

/** Save several rows of the same entity atomically. */
export async function saveRecords(
  entity: SyncableEntity,
  rows: Record<string, unknown>[],
  options: SaveOptions = {},
): Promise<void> {
  if (rows.length === 0) return;
  await transaction(async (txn) => {
    for (const row of rows) {
      await saveRecord(entity, row, { ...options, txn });
    }
  });
}

/**
 * Soft-delete a row: set the tombstone and queue a delete. The row stays in
 * SQLite until the server confirms, so the deletion is not lost offline.
 */
export async function deleteRecord(
  entity: SyncableEntity,
  id: UUID,
  options: { txn?: SQLite.SQLiteDatabase } = {},
): Promise<void> {
  const now = new Date().toISOString();
  const apply = async (txn: SQLite.SQLiteDatabase) => {
    await txn.runAsync(
      `UPDATE ${entity} SET deleted_at = ?, updated_at = ?, sync_state = 'pending' WHERE id = ?`,
      [now, now, id],
    );
    await enqueue(txn, entity, id, 'delete', { id });
  };
  if (options.txn) await apply(options.txn);
  else await transaction(apply);
}

/** Delete several rows of one entity atomically. */
export async function deleteRecords(entity: SyncableEntity, ids: UUID[]): Promise<void> {
  if (ids.length === 0) return;
  await transaction(async (txn) => {
    for (const id of ids) {
      await deleteRecord(entity, id, { txn });
    }
  });
}

/**
 * Remove a row outright, with no tombstone and no queued delete.
 *
 * Only correct for rows the server has never seen — a draft the user discarded
 * before it was ever pushed. Also drops any queued operation for it.
 */
export async function purgeRecord(entity: SyncableEntity, id: UUID): Promise<void> {
  await transaction(async (txn) => {
    await txn.runAsync(`DELETE FROM ${entity} WHERE id = ?`, [id]);
    await txn.runAsync('DELETE FROM outbox WHERE entity = ? AND entity_id = ?', [entity, id]);
  });
}

/* ------------------------------------------------------------------ */
/* Remote -> local                                                     */
/* ------------------------------------------------------------------ */

/**
 * Write a row pulled from Supabase into SQLite.
 *
 * Conflict policy, applied per row:
 *
 * - If the local row has pending local changes, the remote copy is **ignored**.
 *   The user's un-pushed edit wins until it has been pushed, after which the
 *   server copy and the local copy agree.
 * - For immutable log tables (`workout_sets`, `personal_records`,
 *   `community_likes`) an existing local row is never overwritten. A workout
 *   log is a historical fact; a later-arriving record cannot silently rewrite
 *   it.
 * - Otherwise last-write-wins on `updated_at`, with equal timestamps resolved
 *   in favour of the remote copy so devices converge.
 */
export async function applyRemoteRecord(
  entity: SyncableEntity,
  remote: Record<string, unknown>,
): Promise<'inserted' | 'updated' | 'skipped'> {
  const id = remote.id;
  if (typeof id !== 'string') return 'skipped';

  const projected = await projectToColumns(entity, { ...remote, sync_state: 'synced' });
  if (Object.keys(projected).length === 0) return 'skipped';
  const { sql, params } = buildUpsert(entity, projected);

  // The check and the upsert are one queued write, so a local edit cannot land
  // between them and be overwritten by the copy this check said was safe.
  return exclusiveWrite(async (db) => {
    const existing = await db.getFirstAsync<{
      sync_state: string;
      updated_at: string | null;
    }>(`SELECT sync_state, updated_at FROM ${entity} WHERE id = ?`, [id]);

    if (existing) {
      if (existing.sync_state === 'pending') return 'skipped';
      if (IMMUTABLE_ENTITIES.has(entity)) return 'skipped';

      const remoteUpdated = typeof remote.updated_at === 'string' ? remote.updated_at : null;
      if (
        remoteUpdated &&
        existing.updated_at &&
        new Date(remoteUpdated).getTime() < new Date(existing.updated_at).getTime()
      ) {
        return 'skipped';
      }
    }

    await db.runAsync(sql, params);
    return existing ? 'updated' : 'inserted';
  });
}

/** Mark a pushed row as confirmed by the server. */
export async function markRecordSynced(
  entity: SyncableEntity,
  id: UUID,
  updatedAt?: ISODateTime,
): Promise<void> {
  if (updatedAt) {
    await run(
      `UPDATE ${entity} SET sync_state = 'synced', updated_at = ? WHERE id = ? AND updated_at <= ?`,
      [updatedAt, id, updatedAt],
    );
  }
  await run(`UPDATE ${entity} SET sync_state = 'synced' WHERE id = ?`, [id]);
}

/**
 * Hard-delete a tombstoned row once the server has confirmed the delete, so
 * the local database does not accumulate tombstones forever.
 */
export async function finaliseDelete(entity: SyncableEntity, id: UUID): Promise<void> {
  await run(`DELETE FROM ${entity} WHERE id = ? AND deleted_at IS NOT NULL`, [id]);
}

/**
 * Columns that must never reach Postgres.
 *
 * `sync_state` is local bookkeeping and has no remote equivalent by design.
 * It is the only one: every other local column is real data and is pushed.
 *
 * A column the *server* does not have yet is a different problem, and is not
 * solved here — see `unknownRemoteColumn` below and its use in the sync
 * engine, which learns such a column from the rejection and retries without
 * it rather than stalling the queue behind a schema that has not caught up.
 */
const LOCAL_ONLY_COLUMNS = new Set(['sync_state']);

export function toRemotePayload(row: DbRow): Record<string, DbValue> {
  const payload: Record<string, DbValue> = {};
  for (const [key, value] of Object.entries(row)) {
    if (LOCAL_ONLY_COLUMNS.has(key)) continue;
    payload[key] = value;
  }
  return payload;
}

/**
 * The column name in a PostgREST rejection that names a column the server does
 * not have, or null when the error is about something else.
 *
 * This exists so a local migration can ship before the matching Postgres
 * migration has been applied. The push payload is every column of the local
 * row, so one unknown column would otherwise fail the whole upsert and the row
 * would retry forever — the data is not lost, but nothing else in that table
 * syncs either.
 *
 * Two message shapes are matched, because which one comes back depends on
 * whether PostgREST rejects the payload against its cached schema or Postgres
 * rejects the statement:
 *
 * - PGRST204: `Could not find the 'steps' column of 'cardio_segments' in the
 *   schema cache`
 * - 42703:    `column "steps" of relation "cardio_segments" does not exist`
 */
export function unknownRemoteColumn(message: string): string | null {
  const cached = /could not find the '([^']+)' column of '([^']+)'/i.exec(message);
  if (cached?.[1]) return cached[1];

  const missing = /column "([^"]+)" of relation "([^"]+)" does not exist/i.exec(message);
  if (missing?.[1]) return missing[1];

  return null;
}

/** Copy of `row` without the named keys. */
export function withoutColumns(
  row: Record<string, unknown>,
  drop: ReadonlySet<string>,
): Record<string, unknown> {
  if (drop.size === 0) return row;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (drop.has(key)) continue;
    result[key] = value;
  }
  return result;
}

/** Reset the cached column lists. Tests re-open a fresh database per case. */
export function resetColumnCache(): void {
  columnCache.clear();
}
