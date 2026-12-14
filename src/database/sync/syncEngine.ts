/**
 * Synchronisation engine.
 *
 * Push, then pull, both driven entirely from durable state in SQLite so a run
 * that is interrupted (killed app, dropped connection, token refresh) simply
 * resumes next time.
 *
 * Guarantees this module is responsible for:
 *
 * - **No data loss.** A failed operation is never removed from the outbox; it
 *   is retried with exponential backoff until it succeeds.
 * - **No duplicates.** Every push is an upsert on the device-generated UUID,
 *   so retrying a request that actually succeeded (but whose response was
 *   lost) converges on the same row.
 * - **No silent rewrites of history.** Immutable log tables are pushed with
 *   `ignoreDuplicates`, so the server copy of a logged set wins over any later
 *   re-push.
 * - **No clobbering of local work.** The pull phase skips rows that still have
 *   pending local changes.
 * - **No stalling behind a schema that has not caught up.** A column Postgres
 *   does not have yet is learned from the rejection and dropped for the rest
 *   of the session, so the rest of the row — and the rest of that table's
 *   queue — still gets through.
 */

import { IS_SUPABASE_CONFIGURED, SYNC_KEYS } from '@/constants/config';
import type { OutboxRow, SyncStatus, SyncableEntity } from '@/types';
import { getSyncMeta, run, setSyncMeta } from '../sqlite/db';
import { PULL_ORDER, PUSH_ORDER } from '../sqlite/schema';
import { isNetworkError, supabase } from '@/services/supabase';
import { ENTITY_MAP, toRemoteBody, type EntityDescriptor } from './entityMap';
import {
  applyRemoteRecord,
  finaliseDelete,
  markRecordSynced,
  unknownRemoteColumn,
  withoutColumns,
} from './records';
import {
  markFailed,
  markSynced,
  pendingCount,
  readyOperations,
  resetBackoff,
} from './outbox';

export type SyncTrigger = 'startup' | 'foreground' | 'connectivity' | 'manual' | 'post_write';

export interface SyncResult {
  pushed: number;
  failed: number;
  pulled: number;
  skipped: boolean;
  error: string | null;
}

type Listener = (status: SyncStatus) => void;

const PULL_PAGE_SIZE = 500;
const EPOCH = '1970-01-01T00:00:00.000Z';

class SyncEngine {
  private listeners = new Set<Listener>();
  private running = false;
  /** The sync currently in progress, so concurrent callers join it. */
  private inFlight: Promise<SyncResult> | null = null;
  private online = true;
  private userId: string | null = null;
  private status: SyncStatus = { kind: 'synced', lastSyncedAt: null };
  private lastError: string | null = null;
  /**
   * Columns Postgres rejected as unknown, per table, learned at runtime.
   *
   * Deliberately in memory only: it is a record of what the server looked like
   * a moment ago, not a fact about the data. Forgetting it on restart means at
   * most one rejected request per table per launch, and means a column stops
   * being skipped as soon as the migration that adds it has been applied.
   */
  private unknownRemoteColumns = new Map<string, Set<string>>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  setUser(userId: string | null): void {
    this.userId = userId;
  }

  /** Called by the connectivity watcher. Going online triggers a sync. */
  setOnline(online: boolean): void {
    const wasOffline = !this.online;
    this.online = online;
    if (online && wasOffline) {
      void this.sync('connectivity');
    } else {
      void this.refreshStatus();
    }
  }

  isOnline(): boolean {
    return this.online;
  }

  /** Recompute and broadcast the status badge from durable state. */
  async refreshStatus(): Promise<void> {
    const pending = await pendingCount();
    const lastSyncedAt = await getSyncMeta(SYNC_KEYS.lastSyncedAt);

    let next: SyncStatus;
    if (this.running) {
      next = { kind: 'syncing', pending };
    } else if (!this.online || !IS_SUPABASE_CONFIGURED) {
      next = { kind: 'offline', pending };
    } else if (pending > 0 && this.lastError) {
      next = { kind: 'failed', pending, error: this.lastError };
    } else if (pending > 0) {
      next = { kind: 'pending', pending };
    } else {
      next = { kind: 'synced', lastSyncedAt };
    }

    this.status = next;
    for (const listener of this.listeners) listener(next);
  }

  /**
   * Run a full sync.
   *
   * Concurrent calls join the run already in flight rather than starting a
   * second one. That matters for correctness as well as efficiency: tapping
   * "Sync now" while a reconnect-triggered sync is mid-push should report that
   * run's outcome, not an immediate no-op.
   */
  async sync(trigger: SyncTrigger): Promise<SyncResult> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.runSync(trigger).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async runSync(trigger: SyncTrigger): Promise<SyncResult> {
    if (!IS_SUPABASE_CONFIGURED) {
      await this.refreshStatus();
      return {
        pushed: 0,
        failed: 0,
        pulled: 0,
        skipped: true,
        error: 'Supabase is not configured.',
      };
    }

    // An authenticated session is required: pushing without one would hit RLS
    // and burn retry attempts for nothing.
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) {
      await this.refreshStatus();
      return { pushed: 0, failed: 0, pulled: 0, skipped: true, error: 'No session.' };
    }
    this.userId = session.user.id;

    if (trigger === 'manual') {
      await resetBackoff();
      // An explicit "Sync now" is also the moment to forget which columns the
      // server was missing: it is what the user taps after applying a pending
      // migration, and re-learning costs one rejected request per table.
      this.unknownRemoteColumns.clear();
    }

    this.running = true;
    this.lastError = null;
    await this.refreshStatus();

    let pushed = 0;
    let failed = 0;
    let pulled = 0;
    let error: string | null = null;

    try {
      const pushResult = await this.pushAll(this.userId);
      pushed = pushResult.pushed;
      failed = pushResult.failed;
      if (pushResult.error) error = pushResult.error;

      // Only pull when nothing is stuck: pulling on top of a failed push could
      // overwrite a local row whose newer version has not been accepted yet.
      if (failed === 0) {
        pulled = await this.pullAll(this.userId);
        await setSyncMeta(SYNC_KEYS.lastSyncedAt, new Date().toISOString());
      }
    } catch (caught) {
      error = describeError(caught);
    } finally {
      this.lastError = error;
      this.running = false;
      await this.refreshStatus();
    }

    return { pushed, failed, pulled, skipped: false, error };
  }

  /* ---------------------------------------------------------------- */
  /* Push                                                             */
  /* ---------------------------------------------------------------- */

  private async pushAll(userId: string): Promise<{ pushed: number; failed: number; error: string | null }> {
    const operations = await readyOperations();
    if (operations.length === 0) return { pushed: 0, failed: 0, error: null };

    // Group by entity and replay in dependency order so a child row never
    // reaches Postgres before the parent its foreign key references.
    const byEntity = new Map<string, OutboxRow[]>();
    for (const operation of operations) {
      const bucket = byEntity.get(operation.entity);
      if (bucket) bucket.push(operation);
      else byEntity.set(operation.entity, [operation]);
    }

    let pushed = 0;
    let failed = 0;
    let error: string | null = null;

    for (const entity of PUSH_ORDER) {
      const bucket = byEntity.get(entity);
      if (!bucket) continue;
      for (const operation of bucket.sort((a, b) => a.seq - b.seq)) {
        try {
          await this.pushOne(operation, userId);
          await markSynced(operation);
          pushed += 1;
        } catch (caught) {
          const message = describeError(caught);
          await markFailed(operation, message);
          failed += 1;
          if (!error) error = message;
          // A dropped connection fails everything that follows; stop early
          // rather than burning retry attempts on the whole queue.
          if (isNetworkError(caught)) {
            this.online = false;
            return { pushed, failed, error };
          }
        }
      }
    }

    // Entities not listed in PUSH_ORDER would otherwise sit in the queue
    // forever; surface them rather than ignoring them.
    for (const [entity, bucket] of byEntity) {
      if ((PUSH_ORDER as readonly string[]).includes(entity)) continue;
      for (const operation of bucket) {
        await markFailed(operation, `Unknown sync entity "${entity}".`);
        failed += 1;
      }
    }

    return { pushed, failed, error };
  }

  private async pushOne(operation: OutboxRow, userId: string): Promise<void> {
    const entity = operation.entity as SyncableEntity;
    const descriptor = ENTITY_MAP[entity];
    if (!descriptor) throw new Error(`No descriptor for entity "${entity}".`);

    if (operation.op === 'delete') {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from(descriptor.table)
        .update({ deleted_at: now, updated_at: now })
        .eq('id', operation.entity_id);
      // A row that was created and deleted entirely offline never reached the
      // server, so matching zero rows is success, not failure.
      if (error) throw new Error(error.message);
      await finaliseDelete(entity, operation.entity_id);
      return;
    }

    const snapshot = JSON.parse(operation.payload) as Record<string, unknown>;
    const body = toRemoteBody(entity, snapshot);

    // Authorisation is derived from the verified session, never from whatever
    // the local row happens to claim.
    if (descriptor.ownerColumn === 'user_id') body.user_id = userId;
    else body.id = body.id ?? userId;

    await this.upsertRow(descriptor, body);
    await markRecordSynced(entity, operation.entity_id);
  }

  /**
   * Upsert one row, retrying without any column the server says it does not
   * have.
   *
   * The payload is every column of the local row, so a local migration that
   * has shipped ahead of its Postgres counterpart would otherwise fail the
   * whole upsert and block that table's queue — the row keeps its data and
   * retries, but nothing else in the table gets through either. Dropping the
   * one column the server named lets the rest of the row land now, and the
   * column resumes syncing on the row's next edit once the migration is
   * applied.
   *
   * The loop is bounded by how many columns the row actually has, since each
   * pass must name a column not already dropped, and any other error is
   * re-thrown on the spot.
   */
  private async upsertRow(
    descriptor: EntityDescriptor,
    body: Record<string, unknown>,
  ): Promise<void> {
    const skip = this.unknownRemoteColumns.get(descriptor.table) ?? new Set<string>();

    for (let attempt = 0; attempt <= Object.keys(body).length; attempt += 1) {
      const { error } = await supabase
        .from(descriptor.table)
        .upsert(withoutColumns(body, skip), {
          onConflict: 'id',
          // Immutable logs: if the server already has this row, leave it alone.
          ignoreDuplicates: descriptor.conflict === 'immutable',
        });

      if (!error) return;

      const column = unknownRemoteColumn(error.message);
      if (!column || skip.has(column) || !(column in body)) {
        throw new Error(error.message);
      }

      skip.add(column);
      this.unknownRemoteColumns.set(descriptor.table, skip);
    }

    throw new Error(`Could not push a ${descriptor.table} row the server accepts.`);
  }

  /* ---------------------------------------------------------------- */
  /* Pull                                                            */
  /* ---------------------------------------------------------------- */

  private async pullAll(userId: string): Promise<number> {
    let total = 0;
    for (const entity of PULL_ORDER) {
      total += await this.pullEntity(entity, userId);
    }
    await this.purgeConfirmedTombstones();
    return total;
  }

  private async pullEntity(entity: SyncableEntity, userId: string): Promise<number> {
    const descriptor = ENTITY_MAP[entity];
    const cursorKey = `${SYNC_KEYS.pullCursorPrefix}${entity}`;
    let cursor = (await getSyncMeta(cursorKey)) ?? EPOCH;
    let applied = 0;

    // Page until a short page comes back, so a long offline stretch catches up
    // across several requests instead of truncating at the page limit.
    for (;;) {
      const { data, error } = await supabase
        .from(descriptor.table)
        .select('*')
        .eq(descriptor.ownerColumn, userId)
        .gt('updated_at', cursor)
        .order('updated_at', { ascending: true })
        .limit(PULL_PAGE_SIZE);

      if (error) throw new Error(error.message);
      const rows = data ?? [];
      if (rows.length === 0) break;

      for (const row of rows) {
        const record = row as Record<string, unknown>;
        const result = await applyRemoteRecord(entity, record);
        if (result !== 'skipped') applied += 1;
        const updatedAt = record.updated_at;
        if (typeof updatedAt === 'string' && updatedAt > cursor) cursor = updatedAt;
      }

      await setSyncMeta(cursorKey, cursor);
      if (rows.length < PULL_PAGE_SIZE) break;
    }

    return applied;
  }

  /**
   * Drop rows the server has confirmed deleted. Only rows whose local state is
   * `synced` are removed — a tombstone that is still pending belongs to this
   * device and has not been pushed yet.
   */
  private async purgeConfirmedTombstones(): Promise<void> {
    for (const entity of PULL_ORDER) {
      await run(
        `DELETE FROM ${entity} WHERE deleted_at IS NOT NULL AND sync_state = 'synced'`,
      );
    }
  }
}

export const syncEngine = new SyncEngine();

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown synchronisation error.';
  }
}

/** Human-readable text for each sync state, used by the status badge. */
export function describeStatus(status: SyncStatus): { label: string; detail: string } {
  switch (status.kind) {
    case 'synced':
      return {
        label: 'Synced',
        detail: status.lastSyncedAt
          ? `Last synced ${new Date(status.lastSyncedAt).toLocaleTimeString()}`
          : 'All changes are on the server.',
      };
    case 'offline':
      return {
        label: 'Offline',
        detail:
          status.pending > 0
            ? `${status.pending} change${status.pending === 1 ? '' : 's'} saved on this device.`
            : 'Changes are saved on this device.',
      };
    case 'pending':
      return {
        label: 'Sync pending',
        detail: `${status.pending} change${status.pending === 1 ? '' : 's'} waiting to upload.`,
      };
    case 'syncing':
      return { label: 'Syncing', detail: 'Uploading your changes…' };
    case 'failed':
      return {
        label: 'Sync failed',
        detail: `${status.pending} change${status.pending === 1 ? '' : 's'} still saved locally. ${status.error}`,
      };
    default:
      return { label: 'Unknown', detail: '' };
  }
}
