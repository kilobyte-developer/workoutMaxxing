/**
 * Performed exercises first.
 *
 * Once a set of an exercise is logged, that exercise moves to the top of every
 * exercise picker for its muscle group, most recently performed first. The
 * query is checked against real SQL (logged, deleted and other users' sets),
 * and the ordering against the real catalogue.
 */

import { __resetDatabases } from './mocks/expo-sqlite';
import { closeDatabase, getDatabase } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile } from '@/database/repositories/profileRepo';
import {
  deleteSet,
  getPerformedExerciseIds,
  getSessionExercises,
  logSet,
  startSession,
} from '@/database/repositories/workoutRepo';
import {
  exerciseById,
  exercisesForMuscleGroups,
  performedFirst,
  searchExercises,
} from '@/data/exerciseCatalog';
import type { Exercise } from '@/types';

jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'test-user';

const skull = exerciseById('skull-crushers')!;
const rope = exerciseById('rope-triceps-pushdown')!;
const bench = exerciseById('barbell-bench-press')!;

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  syncEngine.setUser(USER_ID);
  syncEngine.setOnline(false);
  await getDatabase();
  await ensureProfile({ id: USER_ID, email: null, displayName: 'Tester', avatarUrl: null });
});

/** Start a session on `date` and log one set of each exercise, in order. */
async function logDay(date: string, exercises: Exercise[], userId = USER_ID) {
  const session = await startSession({
    userId,
    date,
    exercises: exercises.map((exercise) => ({ exercise })),
  });
  const rows = await getSessionExercises(session.id);
  const sets = [];
  for (const row of rows) {
    const { set } = await logSet({
      userId,
      workoutExercise: row,
      session,
      weightKg: 20,
      reps: 10,
      bodyWeightKg: 80,
    });
    sets.push(set);
  }
  return sets;
}

describe('getPerformedExerciseIds', () => {
  it('is empty before anything is logged', async () => {
    expect(await getPerformedExerciseIds(USER_ID)).toEqual([]);
  });

  it('lists each performed exercise once, most recent workout date first', async () => {
    await logDay('2026-12-01', [skull, bench]);
    await logDay('2026-12-08', [rope]);
    await logDay('2026-12-10', [bench]);

    expect(await getPerformedExerciseIds(USER_ID)).toEqual([
      bench.id,
      rope.id,
      skull.id,
    ]);
  });

  it('ignores exercises that were planned into a session but never logged', async () => {
    await startSession({
      userId: USER_ID,
      date: '2026-12-08',
      exercises: [{ exercise: skull }],
    });
    expect(await getPerformedExerciseIds(USER_ID)).toEqual([]);
  });

  it('drops an exercise again when its only set is deleted', async () => {
    const [set] = await logDay('2026-12-08', [skull]);
    expect(await getPerformedExerciseIds(USER_ID)).toEqual([skull.id]);

    await deleteSet(set!.id);
    expect(await getPerformedExerciseIds(USER_ID)).toEqual([]);
  });

  it("does not count another user's sets", async () => {
    await ensureProfile({ id: 'someone-else', email: null, displayName: 'Other', avatarUrl: null });
    await logDay('2026-12-08', [skull], 'someone-else');
    expect(await getPerformedExerciseIds(USER_ID)).toEqual([]);
  });
});

describe('performedFirst', () => {
  it('puts a logged skull crusher at the top of the triceps catalogue', async () => {
    const triceps = exercisesForMuscleGroups(['triceps']);
    expect(triceps[0]?.id).not.toBe(skull.id);

    await logDay('2026-12-08', [skull]);
    const ordered = performedFirst(triceps, await getPerformedExerciseIds(USER_ID));

    expect(ordered[0]?.id).toBe(skull.id);
    // Same entries, nothing lost or duplicated.
    expect(ordered.map((exercise) => exercise.id).sort()).toEqual(
      triceps.map((exercise) => exercise.id).sort(),
    );
  });

  it('keeps the catalogue order for everything that was not performed', () => {
    const triceps = exercisesForMuscleGroups(['triceps']);
    const ordered = performedFirst(triceps, [rope.id, skull.id]);

    expect(ordered.slice(0, 2).map((exercise) => exercise.id)).toEqual([rope.id, skull.id]);
    expect(ordered.slice(2)).toEqual(
      triceps.filter((exercise) => exercise.id !== rope.id && exercise.id !== skull.id),
    );
  });

  it('ignores performed exercises outside the list, such as another muscle group', () => {
    const legs = exercisesForMuscleGroups(['legs']);
    expect(performedFirst(legs, [skull.id])).toEqual(legs);
  });

  it('applies to search results too', () => {
    // "triceps" matches skull crushers through their primary muscle group.
    const matches = searchExercises('triceps');
    expect(matches.map((exercise) => exercise.id)).toContain(skull.id);
    expect(matches[0]?.id).not.toBe(skull.id);

    expect(performedFirst(matches, [skull.id])[0]?.id).toBe(skull.id);
  });

  it('returns a copy, never the list it was given', () => {
    const triceps = exercisesForMuscleGroups(['triceps']);
    expect(performedFirst(triceps, [])).not.toBe(triceps);
    expect(performedFirst(triceps, [])).toEqual(triceps);
  });
});
