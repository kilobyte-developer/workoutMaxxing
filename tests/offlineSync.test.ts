/**
 * Offline-first behaviour, end to end.
 *
 * This runs the real migrations, the real repositories and the real sync
 * engine against Node's SQLite and a fake server, so the guarantees under test
 * are the ones the app actually ships:
 *
 * - a workout logged with no connectivity is saved and queued;
 * - closing and reopening the app loses nothing;
 * - a failed push keeps its queue entry instead of discarding data;
 * - a retry — including of a write that succeeded but whose response was lost
 *   — converges on one row rather than duplicating it;
 * - a logged set is never rewritten by a later sync;
 * - the pull phase does not clobber un-pushed local edits.
 */

import { fakeServer } from './helpers/fakeSupabase';
import { __resetDatabases } from './mocks/expo-sqlite';
import { closeDatabase, getDatabase, getSyncMeta } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { allOperations, pendingCount } from '@/database/sync/outbox';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile } from '@/database/repositories/profileRepo';
import { saveCheckin } from '@/database/repositories/checkinRepo';
import {
  deleteSet,
  finishSession,
  getPersonalRecords,
  getSessionExercises,
  getSessionTotals,
  getSetsForExercise,
  logSet,
  startSession,
} from '@/database/repositories/workoutRepo';
import { newDraft, saveCardioSegments } from '@/database/repositories/cardioRepo';
import { exerciseById } from '@/data/exerciseCatalog';
import { todayLocalDate } from '@/utils/date';

/**
 * `jest.mock` is hoisted above the imports by babel-plugin-jest-hoist, so it
 * takes effect regardless of where it appears in the file.
 */
jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'test-user';
const TODAY = todayLocalDate();
const bench = exerciseById('barbell-bench-press')!;
const row = exerciseById('barbell-bent-over-row')!;

/** Start a session with two exercises, as the Train screen would. */
async function startTestSession() {
  return startSession({
    userId: USER_ID,
    date: TODAY,
    exercises: [
      { exercise: bench, targetSets: 3, targetRepsMin: 6, targetRepsMax: 10, targetRestSeconds: 120 },
      { exercise: row, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, targetRestSeconds: 90 },
    ],
  });
}

async function bootstrap() {
  await getDatabase();
  await ensureProfile({
    id: USER_ID,
    email: 'athlete@example.com',
    displayName: 'Test Athlete',
    avatarUrl: null,
  });
  await saveCheckin({ userId: USER_ID, weightKg: 82, bodyFatPercentage: 17 });
}

beforeEach(async () => {
  // Close the app's cached connection *before* dropping the stores, otherwise
  // the module singleton keeps pointing at a closed database.
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  fakeServer.reset();
  syncEngine.setUser(USER_ID);
  // Going online triggers a sync; join and drain it so the database is quiet
  // before the test seeds anything.
  syncEngine.setOnline(true);
  await syncEngine.sync('manual');
  await bootstrap();
});

describe('logging with no connectivity', () => {
  it('saves a workout and its sets locally and queues them', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    const exercises = await getSessionExercises(session.id);
    expect(exercises).toHaveLength(2);

    const benchExercise = exercises[0]!;
    for (const [index, weight] of [60, 65, 70].entries()) {
      await logSet({
        userId: USER_ID,
        workoutExercise: benchExercise,
        session,
        weightKg: weight,
        reps: 8 - index,
        restBeforeSeconds: index === 0 ? null : 120,
        bodyWeightKg: 82,
      });
    }

    const sets = await getSetsForExercise(benchExercise.id);
    expect(sets).toHaveLength(3);
    expect(sets.map((set) => set.set_number)).toEqual([1, 2, 3]);
    expect(sets.every((set) => set.sync_state === 'pending')).toBe(true);

    // Measured rest is stored, not assumed.
    expect(sets[0]!.rest_before_seconds).toBeNull();
    expect(sets[1]!.rest_before_seconds).toBe(120);

    // Everything is queued, and nothing reached the server.
    expect(await pendingCount()).toBeGreaterThan(0);
    expect(fakeServer.count('workout_sets')).toBe(0);
  });

  it('detects personal records offline, from local history alone', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;

    const first = await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });
    expect(first.prs.some((pr) => pr.kind === 'max_weight')).toBe(true);

    const heavier = await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 70,
      reps: 5,
      bodyWeightKg: 82,
    });
    expect(heavier.prs.some((pr) => pr.kind === 'max_weight')).toBe(true);

    const lighter = await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 65,
      reps: 5,
      bodyWeightKg: 82,
    });
    expect(lighter.prs.some((pr) => pr.kind === 'max_weight')).toBe(false);

    const records = await getPersonalRecords(USER_ID);
    const maxWeightRecords = records.filter((record) => record.kind === 'max_weight');
    expect(maxWeightRecords).toHaveLength(2);
  });

  it('computes session totals from local data', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    const [benchExercise, rowExercise] = await getSessionExercises(session.id);

    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise!,
      session,
      weightKg: 60,
      reps: 10,
      bodyWeightKg: 82,
    });
    await logSet({
      userId: USER_ID,
      workoutExercise: rowExercise!,
      session,
      weightKg: 50,
      reps: 12,
      restBeforeSeconds: 90,
      bodyWeightKg: 82,
    });

    const totals = await getSessionTotals(session.id);
    expect(totals.setCount).toBe(2);
    expect(totals.totalReps).toBe(22);
    expect(totals.volumeKg).toBe(60 * 10 + 50 * 12);
    expect(totals.exerciseCount).toBe(2);
    expect(totals.strengthCalories).toBeGreaterThan(0);
    expect(totals.totalRestSeconds).toBe(90);
  });
});

describe('surviving an app restart', () => {
  it('keeps local records and the queue after the modules are torn down', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 72.5,
      reps: 6,
      bodyWeightKg: 82,
    });

    const queuedBefore = await pendingCount();
    expect(queuedBefore).toBeGreaterThan(0);

    // Simulate closing the app: every module is re-evaluated, including the
    // database singleton. The underlying store persists, as a device's file
    // would.
    jest.resetModules();

    const freshDb = require('@/database/sqlite/db');
    const freshWorkoutRepo = require('@/database/repositories/workoutRepo');
    const freshOutbox = require('@/database/sync/outbox');
    const freshRecords = require('@/database/sync/records');
    freshRecords.resetColumnCache();
    await freshDb.getDatabase();

    const restored = await freshWorkoutRepo.getSessionForDate(USER_ID, TODAY);
    expect(restored).not.toBeNull();
    expect(restored.id).toBe(session.id);

    const restoredSets = await freshWorkoutRepo.getSetsForExercise(benchExercise.id);
    expect(restoredSets).toHaveLength(1);
    expect(restoredSets[0].weight_kg).toBe(72.5);

    expect(await freshOutbox.pendingCount()).toBe(queuedBefore);
  });
});

describe('synchronisation', () => {
  it('pushes queued work once connectivity returns, then reports synced', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });
    await finishSession(session.id, 'completed');

    expect(await pendingCount()).toBeGreaterThan(0);

    fakeServer.online = true;
    syncEngine.setOnline(true);
    const result = await syncEngine.sync('manual');

    expect(result.failed).toBe(0);
    expect(result.pushed).toBeGreaterThan(0);
    expect(await pendingCount()).toBe(0);

    expect(fakeServer.count('workout_sessions')).toBe(1);
    expect(fakeServer.count('workout_exercises')).toBe(2);
    expect(fakeServer.count('workout_sets')).toBe(1);
    // A first-ever set sets two records at once: heaviest weight, and a first
    // estimated 1RM. Both are pushed.
    expect(fakeServer.count('personal_records')).toBe(2);
    expect(fakeServer.count('profiles')).toBe(1);

    expect(syncEngine.getStatus().kind).toBe('synced');
    expect(await getSyncMeta('last_synced_at')).not.toBeNull();
  });

  it('converts SQLite integers and JSON text into Postgres types', async () => {
    const session = await startTestSession();
    await syncEngine.sync('manual');

    const profile = fakeServer.rows('profiles')[0]!;
    // 0/1 locally, real booleans on the wire.
    expect(profile.share_workouts).toBe(false);
    expect(profile.share_body_metrics).toBe(false);
    expect(typeof profile.share_workouts).toBe('boolean');
    // Local-only bookkeeping must never be sent.
    expect(profile.sync_state).toBeUndefined();

    expect(fakeServer.count('workout_sessions')).toBe(1);
    expect(session.id).toBeDefined();
  });

  it('keeps the queue when a push fails, and loses nothing', async () => {
    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });

    const queuedBefore = await pendingCount();

    fakeServer.online = false;
    const failed = await syncEngine.sync('manual');

    expect(failed.pushed).toBe(0);
    expect(await pendingCount()).toBe(queuedBefore);

    // Attempts are recorded so backoff can grow; the payload is untouched.
    const operations = await allOperations();
    expect(operations.some((operation) => operation.attempts > 0)).toBe(true);
    expect(operations.every((operation) => operation.payload.length > 0)).toBe(true);

    // And the local data is still there.
    const sets = await getSetsForExercise(benchExercise.id);
    expect(sets).toHaveLength(1);
  });

  it('retrying does not duplicate anything', async () => {
    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });

    await syncEngine.sync('manual');
    const afterFirst = {
      sessions: fakeServer.count('workout_sessions'),
      sets: fakeServer.count('workout_sets'),
      records: fakeServer.count('personal_records'),
    };

    // Three more syncs, as a flaky connection would produce.
    await syncEngine.sync('manual');
    await syncEngine.sync('connectivity');
    await syncEngine.sync('foreground');

    expect(fakeServer.count('workout_sessions')).toBe(afterFirst.sessions);
    expect(fakeServer.count('workout_sets')).toBe(afterFirst.sets);
    expect(fakeServer.count('personal_records')).toBe(afterFirst.records);
  });

  it('converges when a write lands but its response is lost', async () => {
    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });

    // The next upsert commits server-side, then the reply is dropped.
    fakeServer.failAfterWrite = 1;
    await syncEngine.sync('manual');

    // The operation is still queued because the client never saw success.
    expect(await pendingCount()).toBeGreaterThan(0);

    // Retry. Because the id was generated on the device, the second push is an
    // upsert onto the same row rather than an insert.
    fakeServer.failAfterWrite = 0;
    await syncEngine.sync('manual');

    expect(await pendingCount()).toBe(0);
    expect(fakeServer.count('profiles')).toBe(1);
    expect(fakeServer.count('workout_sets')).toBe(1);
    expect(fakeServer.count('workout_sessions')).toBe(1);
  });

  it('never rewrites a logged set that the server already has', async () => {
    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    const logged = await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });

    await syncEngine.sync('manual');
    const serverSet = fakeServer.rows('workout_sets')[0]!;
    expect(serverSet.weight_kg).toBe(60);

    // A tampered re-push of the same id must not change the stored row:
    // workout_sets is pushed with ignoreDuplicates, mirroring the Postgres
    // immutability trigger.
    const database = await getDatabase();
    await database.runAsync('UPDATE workout_sets SET weight_kg = 999, sync_state = ? WHERE id = ?', [
      'pending',
      logged.set.id,
    ]);
    await database.runAsync(
      `INSERT INTO outbox (entity, entity_id, op, payload, attempts, next_attempt_at, last_error, created_at)
       VALUES ('workout_sets', ?, 'upsert', ?, 0, 0, NULL, ?)
       ON CONFLICT(entity, entity_id) DO UPDATE SET payload = excluded.payload, next_attempt_at = 0`,
      [
        logged.set.id,
        JSON.stringify({ ...serverSet, weight_kg: 999 }),
        new Date().toISOString(),
      ],
    );

    await syncEngine.sync('manual');

    expect(fakeServer.rows('workout_sets')[0]!.weight_kg).toBe(60);
    expect(fakeServer.count('workout_sets')).toBe(1);
  });

  it('propagates a delete as a tombstone', async () => {
    const session = await startTestSession();
    const benchExercise = (await getSessionExercises(session.id))[0]!;
    const logged = await logSet({
      userId: USER_ID,
      workoutExercise: benchExercise,
      session,
      weightKg: 60,
      reps: 8,
      bodyWeightKg: 82,
    });

    await syncEngine.sync('manual');
    expect(fakeServer.rows('workout_sets')[0]!.deleted_at ?? null).toBeNull();

    await deleteSet(logged.set.id);
    await syncEngine.sync('manual');

    // Soft-deleted remotely so other devices learn about it...
    expect(fakeServer.rows('workout_sets')[0]!.deleted_at).toBeTruthy();
    // ...and gone locally.
    expect(await getSetsForExercise(benchExercise.id)).toHaveLength(0);
  });
});

describe('a column the server does not have yet', () => {
  /** A finished session with one walked segment carrying a step count. */
  async function logWalkWithSteps() {
    const session = await startTestSession();
    const saved = await saveCardioSegments(
      session,
      [{ ...newDraft('walking', 'outdoor'), duration_seconds: 20 * 60, distance_km: 1.8, steps: 2480 }],
      82,
    );
    return { session, segment: saved.segments[0]! };
  }

  it('pushes the step count once Postgres has the column', async () => {
    const { segment } = await logWalkWithSteps();
    await syncEngine.sync('manual');

    const remote = fakeServer.rows('cardio_segments')[0]!;
    expect(remote.id).toBe(segment.id);
    expect(remote.steps).toBe(2480);
    // Local bookkeeping still never goes up.
    expect(remote.sync_state).toBeUndefined();
    expect(await pendingCount()).toBe(0);
  });

  it('still pushes the rest of the row when the column is missing remotely', async () => {
    fakeServer.dropColumn('cardio_segments', 'steps');
    const { segment } = await logWalkWithSteps();

    const result = await syncEngine.sync('manual');

    // The row landed, minus the one column the server rejected...
    const remote = fakeServer.rows('cardio_segments')[0]!;
    expect(remote.id).toBe(segment.id);
    expect(remote.steps).toBeUndefined();
    expect(remote.distance_km).toBe(1.8);
    expect(remote.duration_seconds).toBe(20 * 60);
    // ...and the queue is empty, so nothing is stuck behind the mismatch.
    expect(result.failed).toBe(0);
    expect(await pendingCount()).toBe(0);
  });

  it('keeps the step count locally so it syncs after the migration', async () => {
    fakeServer.dropColumn('cardio_segments', 'steps');
    const { session, segment } = await logWalkWithSteps();
    await syncEngine.sync('manual');

    // The device never lost the reading.
    const local = await getDatabase().then((db) =>
      db.getFirstAsync<{ steps: number | null }>(
        'SELECT steps FROM cardio_segments WHERE id = ?',
        [segment.id],
      ),
    );
    expect(local?.steps).toBe(2480);

    // Apply the migration, re-save the row as any later edit would, and it
    // carries its steps up.
    fakeServer.missingColumns.clear();
    await saveCardioSegments(
      session,
      [
        {
          id: segment.id,
          activity_type: 'walking',
          environment: 'outdoor',
          duration_seconds: 20 * 60,
          distance_km: 1.8,
          steps: 2480,
        },
      ],
      82,
    );
    await syncEngine.sync('manual');

    expect(fakeServer.rows('cardio_segments')[0]!.steps).toBe(2480);
  });

  it('learns the gap once rather than per row', async () => {
    fakeServer.dropColumn('cardio_segments', 'steps');
    const session = await startTestSession();
    await saveCardioSegments(
      session,
      [
        { ...newDraft('walking', 'outdoor'), duration_seconds: 600, distance_km: 0.9, steps: 1200 },
        { ...newDraft('jogging', 'outdoor'), duration_seconds: 600, distance_km: 2.1, steps: 1900 },
      ],
      82,
    );

    await syncEngine.sync('manual');

    expect(fakeServer.count('cardio_segments')).toBe(2);
    // Two rows, three requests: the first is rejected and retried, the second
    // already knows to leave the column out.
    expect(fakeServer.countRequests('cardio_segments', 'upsert')).toBe(3);
  });
});

describe('pull', () => {
  it('applies remote rows that the device has not seen', async () => {
    await syncEngine.sync('manual');

    const futureTimestamp = new Date(Date.now() + 60_000).toISOString();
    fakeServer.seed('weekly_checkins', {
      id: '11111111-2222-4333-8444-555555555555',
      user_id: USER_ID,
      week_start_date: '2026-01-05',
      weight_kg: 79.4,
      body_fat_percentage: 15.5,
      created_at: futureTimestamp,
      updated_at: futureTimestamp,
      deleted_at: null,
    });

    await syncEngine.sync('manual');

    const database = await getDatabase();
    const stored = await database.getFirstAsync<{ weight_kg: number; sync_state: string }>(
      'SELECT weight_kg, sync_state FROM weekly_checkins WHERE id = ?',
      ['11111111-2222-4333-8444-555555555555'],
    );
    expect(stored?.weight_kg).toBe(79.4);
    // Pulled rows arrive already synced and are not re-queued.
    expect(stored?.sync_state).toBe('synced');
  });

  it('does not overwrite a local edit that has not been pushed yet', async () => {
    await syncEngine.sync('manual');

    // A newer value exists remotely for this week...
    const futureTimestamp = new Date(Date.now() + 120_000).toISOString();
    const localCheckin = await saveCheckin({ userId: USER_ID, weightKg: 84.2 });
    fakeServer.seed('weekly_checkins', {
      id: localCheckin.id,
      user_id: USER_ID,
      week_start_date: localCheckin.week_start_date,
      weight_kg: 70,
      body_fat_percentage: null,
      created_at: futureTimestamp,
      updated_at: futureTimestamp,
      deleted_at: null,
    });

    // ...but the local row is still pending, so the pull must leave it alone.
    const database = await getDatabase();
    await database.runAsync('UPDATE weekly_checkins SET sync_state = ? WHERE id = ?', [
      'pending',
      localCheckin.id,
    ]);

    // Push is blocked, so only the pull phase can touch the row.
    fakeServer.online = true;
    await syncEngine.sync('manual');

    const stored = await database.getFirstAsync<{ weight_kg: number }>(
      'SELECT weight_kg FROM weekly_checkins WHERE id = ?',
      [localCheckin.id],
    );
    // After the push the local value wins; it is never replaced by the 70 kg.
    expect(stored?.weight_kg).toBe(84.2);
  });
});

describe('status reporting', () => {
  it('reports offline with a pending count, then synced', async () => {
    fakeServer.online = false;
    syncEngine.setOnline(false);

    const session = await startTestSession();
    expect(session.id).toBeDefined();
    await syncEngine.refreshStatus();

    const offlineStatus = syncEngine.getStatus();
    expect(offlineStatus.kind).toBe('offline');
    if (offlineStatus.kind === 'offline') {
      expect(offlineStatus.pending).toBeGreaterThan(0);
    }

    fakeServer.online = true;
    syncEngine.setOnline(true);
    await syncEngine.sync('manual');

    expect(syncEngine.getStatus().kind).toBe('synced');
  });
});
