/**
 * The database and the sync queue under load and at the edges.
 *
 * `offlineSync.test.ts` covers the sync contract on small, well-formed data.
 * This file pushes the same code paths with the volumes and the inputs a real
 * gym session produces, and with the ones a careless caller produces.
 *
 * **Every catalogue entry must be loggable.** The catalogue is 200+ entries
 * spanning four load types, and `logSet` branches on `loadType` to compute the
 * stored `effective_load_kg`. An entry whose load type and bodyweight factor
 * disagree produces a wrong number in a column that is never recomputed — the
 * set row carries the figure, so the error is permanent. Logging one set for
 * every exercise in the catalogue is the only way to see that from the outside.
 *
 * **Volume must not corrupt the queue.** Every local write enqueues an outbox
 * row, so a long session queues hundreds. The invariant is that the queue
 * drains to empty exactly once and that the server ends up with the same row
 * count the device has, with no duplicates — a retried upsert keyed on a
 * device-generated UUID is the mechanism that guarantees it.
 *
 * **A nonsense number must fail loudly, not quietly.** `logSet` trusts its
 * caller; what makes that safe is the `NumberStepper` the logging screen uses,
 * which clamps weight to 0-500 and reps to 1-600 and emits no other value. The
 * tests below pin both halves of that: the repository stores every value in
 * the reachable range correctly, and a NaN — which only a future caller
 * bypassing the stepper could produce — is rejected by the NOT NULL
 * constraint rather than written as a row whose volume silently reads zero.
 */

import { fakeServer } from './helpers/fakeSupabase';
import { __resetDatabases } from './mocks/expo-sqlite';
import { all, closeDatabase, getDatabase } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { allOperations, pendingCount } from '@/database/sync/outbox';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile } from '@/database/repositories/profileRepo';
import { saveCheckin } from '@/database/repositories/checkinRepo';
import {
  deleteSet,
  finishSession,
  getExerciseHistory,
  getPersonalRecords,
  getSessionExercises,
  getSessionTotals,
  getSetsForExercise,
  getSetsForSession,
  logSet,
  startSession,
} from '@/database/repositories/workoutRepo';
import {
  createCustomExercise,
  loadCustomExercises,
} from '@/database/repositories/customExerciseRepo';
import { BUNDLED_EXERCISES, exerciseById, registerCustomExercises } from '@/data/exerciseCatalog';
import { effectiveLoadKg } from '@/utils/volume';
import { todayLocalDate } from '@/utils/date';
import type { Exercise, WorkoutExercise, WorkoutSession } from '@/types';

jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'stress-user';
const TODAY = todayLocalDate();
const BODY_WEIGHT = 82;

async function bootstrap() {
  await getDatabase();
  await ensureProfile({
    id: USER_ID,
    email: 'athlete@example.com',
    displayName: 'Test Athlete',
    avatarUrl: null,
  });
  await saveCheckin({ userId: USER_ID, weightKg: BODY_WEIGHT, bodyFatPercentage: 17 });
}

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  registerCustomExercises([]);
  fakeServer.reset();
  syncEngine.setUser(USER_ID);
  syncEngine.setOnline(true);
  await syncEngine.sync('manual');
  await bootstrap();
});

/**
 * The effective load as persisted.
 *
 * `effective_load_kg` is a column, not a field on `WorkoutSet`: `logSet`
 * computes it at write time and `mapSet` does not read it back, so the only
 * way to assert it is to query the column.
 */
async function storedLoads(
  workoutExerciseId: string,
): Promise<{ effective_load_kg: number; reps: number }[]> {
  return all<{ effective_load_kg: number; reps: number }>(
    `SELECT effective_load_kg, reps FROM workout_sets
      WHERE workout_exercise_id = ? AND deleted_at IS NULL
      ORDER BY set_number ASC`,
    [workoutExerciseId],
  );
}

/** Start a session seeded with the given exercises, as the Train screen does. */
async function sessionWith(exercises: Exercise[]): Promise<{
  session: WorkoutSession;
  entries: WorkoutExercise[];
}> {
  const session = await startSession({
    userId: USER_ID,
    date: TODAY,
    exercises: exercises.map((exercise) => ({
      exercise,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetRestSeconds: 90,
    })),
  });
  return { session, entries: await getSessionExercises(session.id) };
}

/* ------------------------------------------------------------------ */
/* The whole catalogue, logged                                         */
/* ------------------------------------------------------------------ */

describe('logging one set for every exercise in the catalogue', () => {
  // A session is capped at a realistic size, so the catalogue is logged in
  // chunks across several days rather than as one impossible workout.
  const CHUNK = 25;
  const chunks: Exercise[][] = [];
  for (let index = 0; index < BUNDLED_EXERCISES.length; index += CHUNK) {
    chunks.push([...BUNDLED_EXERCISES].slice(index, index + CHUNK));
  }

  it('stores the effective load that the load type implies, for all of them', async () => {
    fakeServer.online = false;
    let logged = 0;

    for (const [dayIndex, chunk] of chunks.entries()) {
      const date = `2026-11-${String(dayIndex + 1).padStart(2, '0')}`;
      const session = await startSession({
        userId: USER_ID,
        date,
        exercises: chunk.map((exercise) => ({ exercise, targetSets: 1 })),
      });
      const entries = await getSessionExercises(session.id);

      for (const entry of entries) {
        const exercise = exerciseById(entry.exercise_id);
        expect(exercise).toBeDefined();

        const { set, estimatedCalories } = await logSet({
          userId: USER_ID,
          workoutExercise: entry,
          session,
          weightKg: 40,
          reps: 10,
          bodyWeightKg: BODY_WEIGHT,
        });
        logged += 1;

        // The stored figure is what every volume total is later summed from,
        // and nothing recomputes it.
        const [stored] = await storedLoads(entry.id);
        const expected = effectiveLoadKg(exercise!, 40, BODY_WEIGHT);
        expect([entry.exercise_id, stored?.effective_load_kg]).toEqual([
          entry.exercise_id,
          expected,
        ]);
        expect(Number.isFinite(stored?.effective_load_kg)).toBe(true);
        expect(stored?.effective_load_kg).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(estimatedCalories)).toBe(true);
        expect(estimatedCalories).toBeGreaterThan(0);

        expect(set.exercise_id).toBe(exercise!.id);
        // The name snapshot lives on the parent `workout_exercises` row, not
        // on the set. It is what history renders if the catalogue entry is
        // ever removed.
        expect(entry.exercise_name_snapshot).toBe(exercise!.name);
      }
    }

    expect(logged).toBe(BUNDLED_EXERCISES.length);
  }, 60_000);

  it('queues every one of those writes and drains to empty once online', async () => {
    fakeServer.online = false;
    const chunk = chunks[0] ?? [];
    const { session, entries } = await sessionWith(chunk);

    for (const entry of entries) {
      await logSet({
        userId: USER_ID,
        workoutExercise: entry,
        session,
        weightKg: 50,
        reps: 8,
        bodyWeightKg: BODY_WEIGHT,
      });
    }
    await finishSession(session.id);

    expect(await pendingCount()).toBeGreaterThan(chunk.length);

    fakeServer.online = true;
    await syncEngine.sync('manual');

    expect(await pendingCount()).toBe(0);
    expect(fakeServer.rows('workout_sets')).toHaveLength(chunk.length);
    expect(fakeServer.rows('workout_exercises')).toHaveLength(chunk.length);
    expect(fakeServer.rows('workout_sessions')).toHaveLength(1);
  }, 60_000);

  it('does not duplicate anything when the push is retried', async () => {
    fakeServer.online = false;
    const chunk = (chunks[0] ?? []).slice(0, 10);
    const { session, entries } = await sessionWith(chunk);
    for (const entry of entries) {
      await logSet({
        userId: USER_ID,
        workoutExercise: entry,
        session,
        weightKg: 50,
        reps: 8,
        bodyWeightKg: BODY_WEIGHT,
      });
    }

    // The first push reaches the server and is applied, but the response is
    // lost. Upserts are keyed on the device-generated UUID, so the retry must
    // converge on the same rows rather than doubling them up.
    fakeServer.online = true;
    fakeServer.failAfterWrite = 1;
    await syncEngine.sync('manual');
    await syncEngine.sync('manual');

    expect(await pendingCount()).toBe(0);
    expect(fakeServer.rows('workout_sets')).toHaveLength(chunk.length);

    const ids = fakeServer.rows('workout_sets').map((entry) => (entry as { id: string }).id);
    expect(new Set(ids).size).toBe(ids.length);
  }, 60_000);
});

/* ------------------------------------------------------------------ */
/* A long session                                                      */
/* ------------------------------------------------------------------ */

describe('a long session', () => {
  it('numbers sets per exercise and totals them correctly', async () => {
    const exercises = [
      exerciseById('barbell-bench-press')!,
      exerciseById('incline-dumbbell-press')!,
      exerciseById('low-to-high-cable-fly')!,
    ];
    const { session, entries } = await sessionWith(exercises);

    const SETS_EACH = 12;
    for (const entry of entries) {
      for (let index = 0; index < SETS_EACH; index += 1) {
        await logSet({
          userId: USER_ID,
          workoutExercise: entry,
          session,
          weightKg: 60,
          reps: 10,
          bodyWeightKg: BODY_WEIGHT,
        });
      }
    }

    for (const entry of entries) {
      const sets = await getSetsForExercise(entry.id);
      expect(sets).toHaveLength(SETS_EACH);
      // Set numbers are per exercise and must be a dense 1..n run.
      expect(sets.map((set) => set.set_number)).toEqual(
        Array.from({ length: SETS_EACH }, (_unused, index) => index + 1),
      );
    }

    const all = await getSetsForSession(session.id);
    expect(all).toHaveLength(SETS_EACH * exercises.length);

    const totals = await getSessionTotals(session.id);
    expect(totals.setCount).toBe(SETS_EACH * exercises.length);
    expect(totals.exerciseCount).toBe(exercises.length);
    expect(totals.totalReps).toBe(SETS_EACH * exercises.length * 10);

    const expectedVolume = (
      await Promise.all(entries.map((entry) => storedLoads(entry.id)))
    )
      .flat()
      .reduce((sum, row) => sum + row.effective_load_kg * row.reps, 0);
    // Totals are rounded to one decimal for display.
    expect(totals.volumeKg).toBeCloseTo(expectedVolume, 1);
    expect(Number.isFinite(totals.volumeKg)).toBe(true);
    expect(totals.volumeKg).toBeGreaterThan(0);
  }, 60_000);

  it('keeps remaining sets intact when one in the middle is deleted', async () => {
    const { session, entries } = await sessionWith([exerciseById('barbell-squat')!]);
    const entry = entries[0]!;

    for (let index = 0; index < 5; index += 1) {
      await logSet({
        userId: USER_ID,
        workoutExercise: entry,
        session,
        weightKg: 100 + index,
        reps: 5,
        bodyWeightKg: BODY_WEIGHT,
      });
    }

    const before = await getSetsForExercise(entry.id);
    await deleteSet(before[2]!.id);

    const after = await getSetsForExercise(entry.id);
    expect(after).toHaveLength(4);
    expect(after.map((set) => set.id)).not.toContain(before[2]!.id);
    // The deleted set must propagate as a tombstone, not vanish silently.
    const ops = await allOperations();
    expect(ops.some((op) => op.entity === 'workout_sets' && op.op === 'delete')).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Numbers that should never reach a column                            */
/* ------------------------------------------------------------------ */

describe('numbers at the edge of what the logging screen can emit', () => {
  /** Weights the `NumberStepper` can actually produce: 0-500, one decimal. */
  const reachableWeights: [string, number][] = [
    ['zero', 0],
    ['one decimal', 42.5],
    ['the stepper maximum', 500],
    ['a micro-plate increment', 1.25],
  ];

  it.each(reachableWeights)('stores weight = %s exactly as entered', async (_label, weight) => {
    const { session, entries } = await sessionWith([exerciseById('barbell-bench-press')!]);
    await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: weight,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });

    const [stored] = await storedLoads(entries[0]!.id);
    // An external-load exercise stores the entered weight untouched.
    expect(stored?.effective_load_kg).toBe(weight);

    const totals = await getSessionTotals(session.id);
    expect(Number.isNaN(totals.volumeKg)).toBe(false);
    expect(totals.volumeKg).toBeCloseTo(weight * 10, 1);
  });

  it.each([
    ['the stepper minimum', 1],
    ['a normal set', 10],
    ['a long rep-out', 100],
  ])('stores reps = %s and totals them', async (_label, reps) => {
    const { session, entries } = await sessionWith([exerciseById('barbell-bench-press')!]);
    await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 60,
      reps,
      bodyWeightKg: BODY_WEIGHT,
    });

    const totals = await getSessionTotals(session.id);
    expect(totals.totalReps).toBe(reps);
    expect(totals.volumeKg).toBeCloseTo(60 * reps, 1);
  });

  it('counts an isometric hold as seconds with no volume', async () => {
    // For `isometric` the reps field carries seconds, and `effectiveLoadKg`
    // returns 0 — counting a 60-second plank as 60 reps against a weight
    // would put a meaningless number into every volume chart.
    const { session, entries } = await sessionWith([exerciseById('plank')!]);
    await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 0,
      reps: 600,
      bodyWeightKg: BODY_WEIGHT,
    });

    const [stored] = await storedLoads(entries[0]!.id);
    expect(stored?.effective_load_kg).toBe(0);

    const totals = await getSessionTotals(session.id);
    expect(totals.volumeKg).toBe(0);
    // The hold still earns calories: time under load is real work.
    expect(totals.strengthCalories).toBeGreaterThan(0);
  });

  it.each([
    ['NaN weight', { weightKg: Number.NaN, reps: 10 }],
    ['NaN reps', { weightKg: 60, reps: Number.NaN }],
  ])('rejects %s rather than writing a silently broken row', async (_label, input) => {
    const { session, entries } = await sessionWith([exerciseById('barbell-bench-press')!]);

    // No caller in the app can produce these — the stepper clamps — so the
    // contract being pinned is that a future one fails loudly. A row written
    // with a NaN load would read as zero volume forever, in every chart that
    // sums the column, with nothing to indicate it was wrong.
    await expect(
      logSet({
        userId: USER_ID,
        workoutExercise: entries[0]!,
        session,
        bodyWeightKg: BODY_WEIGHT,
        ...input,
      }),
    ).rejects.toThrow();

    // And nothing was half-written: the transaction rolled back.
    expect(await getSetsForExercise(entries[0]!.id)).toHaveLength(0);
    const totals = await getSessionTotals(session.id);
    expect(totals.setCount).toBe(0);
    expect(totals.volumeKg).toBe(0);
  });

  it('treats a missing body weight as no added load rather than NaN', async () => {
    const { session, entries } = await sessionWith([exerciseById('pull-ups')!]);
    const { estimatedCalories } = await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 10,
      reps: 8,
      // No check-in recorded yet: a bodyweight exercise still has to log.
      bodyWeightKg: null,
    });

    const [stored] = await storedLoads(entries[0]!.id);
    expect(Number.isNaN(stored?.effective_load_kg)).toBe(false);
    // Bodyweight share of 0, so only the added plates count.
    expect(stored?.effective_load_kg).toBe(10);
    expect(Number.isNaN(estimatedCalories)).toBe(false);
    expect(estimatedCalories).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
/* PRs across many exercises                                           */
/* ------------------------------------------------------------------ */

describe('personal records across a wide catalogue', () => {
  it('detects a record per exercise without crossing between them', async () => {
    const exercises = [
      exerciseById('barbell-bench-press')!,
      exerciseById('smith-machine-bench-press')!,
      exerciseById('plate-loaded-chest-press')!,
    ];
    const { session, entries } = await sessionWith(exercises);

    for (const entry of entries) {
      await logSet({
        userId: USER_ID,
        workoutExercise: entry,
        session,
        weightKg: 80,
        reps: 5,
        bodyWeightKg: BODY_WEIGHT,
      });
    }

    const records = await getPersonalRecords(USER_ID);
    const byExercise = new Map<string, number>();
    for (const record of records) {
      byExercise.set(record.exercise_id, (byExercise.get(record.exercise_id) ?? 0) + 1);
    }

    // Each exercise keeps its own record history; a bench PR is not a PR on
    // the Smith machine press, however similar the movement.
    for (const exercise of exercises) {
      expect(byExercise.get(exercise.id) ?? 0).toBeGreaterThan(0);
    }
  });

  it('does not let a set beat itself', async () => {
    const { session, entries } = await sessionWith([exerciseById('barbell-squat')!]);
    const first = await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 120,
      reps: 5,
      bodyWeightKg: BODY_WEIGHT,
    });
    const second = await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 120,
      reps: 5,
      bodyWeightKg: BODY_WEIGHT,
    });

    expect(first.prs.length).toBeGreaterThan(0);
    // Identical set: nothing was beaten.
    expect(second.prs).toEqual([]);
  });

  it('reads history for an exercise with no sets as empty, not as an error', async () => {
    const history = await getExerciseHistory(USER_ID, 'nordic-curl');
    expect(Array.isArray(history)).toBe(true);
    expect(history).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* Custom exercises                                                    */
/* ------------------------------------------------------------------ */

describe('custom exercises in the database', () => {
  it.each([
    ['unicode', 'Zercher Squat 🏋️ — 胸'],
    ['quotes', `O'Brien's "special" press`],
    ['sql-looking', "Robert'); DROP TABLE workout_sets;--"],
    ['padded', '   Padded Name   '],
    ['very long', 'A'.repeat(300)],
  ])('stores and reads back a %s name without corrupting the row', async (_label, name) => {
    const created = await createCustomExercise({
      userId: USER_ID,
      name,
      primaryMuscleGroup: 'legs',
      equipment: 'other',
    });

    const loaded = await loadCustomExercises(USER_ID);
    const found = loaded.find((exercise) => exercise.id === created.id);
    expect(found).toBeDefined();
    expect(found?.name).toBe(name.trim());
    expect(found?.isCustom).toBe(true);

    // The table must still be there, which a successful read proves.
    expect(await pendingCount()).toBeGreaterThan(0);
  });

  it('logs sets against a custom exercise and syncs them', async () => {
    const created = await createCustomExercise({
      userId: USER_ID,
      name: 'Belt Squat',
      primaryMuscleGroup: 'legs',
      equipment: 'other',
    });
    registerCustomExercises(await loadCustomExercises(USER_ID));

    const { session, entries } = await sessionWith([exerciseById(created.id)!]);
    const { set } = await logSet({
      userId: USER_ID,
      workoutExercise: entries[0]!,
      session,
      weightKg: 90,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });

    const [stored] = await storedLoads(entries[0]!.id);
    expect(stored?.effective_load_kg).toBe(90);
    expect(set.exercise_id).toBe(created.id);
    expect(entries[0]!.exercise_name_snapshot).toBe('Belt Squat');

    await syncEngine.sync('manual');
    expect(await pendingCount()).toBe(0);
    expect(fakeServer.rows('custom_exercises')).toHaveLength(1);
  });
});
