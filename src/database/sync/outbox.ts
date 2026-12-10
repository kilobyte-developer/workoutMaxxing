/**
 * Persistent synchronisation outbox.
 *
 * Every local mutation appends an operation here in the same transaction that
 * writes the row, so a change can never be saved locally yet lost from the
 * sync queue. Operations survive app restarts, are retried with exponential
 * backoff, and are **only** removed once the server has confirmed them.
 *
 * Coalescing: the unique index on `(entity, entity_id)` means repeated edits to
 * the same record while offline collapse into one pending operation carrying
 * the newest snapshot. An `upsert` followed by a `delete` becomes a `delete`.
 * That keeps the queue proportional to the number of changed records rather
 * than the number of taps.
 */

import type * as SQLite from 'expo-sqlite';
import type { OutboxOp, OutboxRow, SyncableEntity, UUID } from '@/types';
import { all, first, run, scalar } from '../sqlite/db';

/** First retry waits this long; each subsequent attempt doubles it. */
const BASE_BACKOFF_MS = 5_000;
/** Backoff never grows past this, so a long outage still retries regularly. */
const MAX_BACKOFF_MS = 15 * 60_000;
/** Jitter spreads retries so a reconnect does not fire everything at once. */
const JITTER_MS = 2_000;

export function backoffDelayMs(attempts: number): number {
  const exponential = BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1);
  const capped = Math.min(exponential, MAX_BACKOFF_MS);
  return capped + Math.floor(Math.random() * JITTER_MS);
}

/**
 * Queue an operation. Must be called inside the same transaction as the local
 * row write; pass the transaction's connection as `txn`.
 */
export async function enqueue(
  txn: SQLite.SQLiteDatabase,
  entity: SyncableEntity,
  entityId: UUID,
  op: OutboxOp,
  payload: unknown,
): Promise<void> {
  await txn.runAsync(
    `INSERT INTO outbox (entity, entity_id, op, payload, attempts, next_attempt_at, last_error, created_at)
     VALUES (?, ?, ?, ?, 0, 0, NULL, ?)
     ON CONFLICT(entity, entity_id) DO UPDATE SET
       op = excluded.op,
       payload = excluded.payload,
       attempts = 0,
       next_attempt_at = 0,
       last_error = NULL`,
    [entity, entityId, op, JSON.stringify(payload), new Date().toISOString()],
  );
}

/** Operations whose backoff has elapsed, oldest first. */
export async function readyOperations(limit = 200): Promise<OutboxRow[]> {
  return all<OutboxRow>(
    `SELECT * FROM outbox WHERE next_attempt_at <= ? ORDER BY seq ASC LIMIT ?`,
    [Date.now(), limit],
  );
}

/** Every pending operation, regardless of backoff. Used by the status UI. */
export async function allOperations(): Promise<OutboxRow[]> {
  return all<OutboxRow>('SELECT * FROM outbox ORDER BY seq ASC');
}

export async function pendingCount(): Promise<number> {
  return (await scalar<number>('SELECT COUNT(*) FROM outbox')) ?? 0;
}

export async function failedCount(): Promise<number> {
  return (await scalar<number>('SELECT COUNT(*) FROM outbox WHERE attempts > 0')) ?? 0;
}

export async function firstError(): Promise<string | null> {
  const row = await first<{ last_error: string | null }>(
    'SELECT last_error FROM outbox WHERE last_error IS NOT NULL ORDER BY seq ASC LIMIT 1',
  );
  return row?.last_error ?? null;
}

/**
 * Remove a confirmed operation. The row is matched on `seq` *and* `payload` so
 * that an edit made while the push was in flight is not silently discarded —
 * if the payload changed, the newer operation stays queued.
 */
export async function markSynced(operation: OutboxRow): Promise<void> {
  await run('DELETE FROM outbox WHERE seq = ? AND payload = ?', [
    operation.seq,
    operation.payload,
  ]);
}

/**
 * Record a failure and schedule the next attempt. The operation is *kept*: a
 * failed request must never discard the user's data.
 */
export async function markFailed(operation: OutboxRow, error: string): Promise<void> {
  const attempts = operation.attempts + 1;
  await run(
    `UPDATE outbox
        SET attempts = ?, next_attempt_at = ?, last_error = ?
      WHERE seq = ?`,
    [attempts, Date.now() + backoffDelayMs(attempts), error.slice(0, 500), operation.seq],
  );
}

/** Clear retry backoff so a manual "Sync now" tap takes effect immediately. */
export async function resetBackoff(): Promise<void> {
  await run('UPDATE outbox SET next_attempt_at = 0');
}

export async function clearOutbox(): Promise<void> {
  await run('DELETE FROM outbox');
}

/** Count of pending operations grouped by entity, for the diagnostics screen. */
export async function pendingByEntity(): Promise<{ entity: string; count: number }[]> {
  return all<{ entity: string; count: number }>(
    'SELECT entity, COUNT(*) as count FROM outbox GROUP BY entity ORDER BY entity',
  );
}
