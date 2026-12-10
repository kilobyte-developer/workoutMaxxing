/**
 * Weekly planning.
 *
 * Covers persistence of the plan itself and, importantly, the rule that an AI
 * suggestion changes nothing until the user accepts that specific suggestion.
 */

import type { PlanSuggestion } from '@/types';
import { fakeServer } from './helpers/fakeSupabase';
import { __resetDatabases } from './mocks/expo-sqlite';
import { closeDatabase, getDatabase } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile } from '@/database/repositories/profileRepo';
import {
  addPlannedExercise,
  countPlannedSessions,
  defaultTargetsFor,
  getOrCreatePlan,
  getPlanDayForDate,
  getPlannedExercises,
  removePlannedExercise,
  reorderPlannedExercises,
  setDayMuscleGroups,
  setRestDay,
  totalPlannedSets,
  updatePlannedExercise,
} from '@/database/repositories/planRepo';
import { applySuggestion, actionLabel } from '@/features/planner/applySuggestion';
import { exerciseById } from '@/data/exerciseCatalog';
import { addDays, weekDates, weekStartDate } from '@/utils/date';

/**
 * `jest.mock` is hoisted above the imports by babel-plugin-jest-hoist, so it
 * takes effect regardless of where it appears in the file.
 */
jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'test-user';
const WEEK = weekStartDate('2026-12-09'); // Monday 2026-12-07
const MONDAY = WEEK;
const TUESDAY = addDays(WEEK, 1);

const bench = exerciseById('barbell-bench-press')!;
const incline = exerciseById('incline-dumbbell-press')!;
const fly = exerciseById('cable-chest-fly')!;
const pushdown = exerciseById('rope-triceps-pushdown')!;
const squat = exerciseById('barbell-squat')!;

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  fakeServer.reset();
  syncEngine.setUser(USER_ID);
  syncEngine.setOnline(false);
  await getDatabase();
  await ensureProfile({ id: USER_ID, email: null, displayName: 'Tester', avatarUrl: null });
});

describe('plan creation', () => {
  it('creates exactly seven days, Monday to Sunday', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    expect(plan.days).toHaveLength(7);
    expect(plan.days.map((entry) => entry.day.workout_date)).toEqual(weekDates(WEEK));
    expect(plan.plan.status).toBe('draft');
  });

  it('is idempotent — opening the planner twice does not duplicate days', async () => {
    const first = await getOrCreatePlan(USER_ID, WEEK);
    const second = await getOrCreatePlan(USER_ID, WEEK);
    expect(second.plan.id).toBe(first.plan.id);
    expect(second.days).toHaveLength(7);
  });

  it('normalises any date in the week to that week s Monday', async () => {
    const fromThursday = await getOrCreatePlan(USER_ID, addDays(WEEK, 3));
    expect(fromThursday.plan.week_start_date).toBe(WEEK);
  });
});

describe('muscle group selection', () => {
  it('accepts one group', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    const monday = plan.days[0]!.day;

    await setDayMuscleGroups(monday, ['chest'], exerciseById);

    const updated = await getPlanDayForDate(USER_ID, MONDAY);
    expect(updated?.day.muscle_groups).toEqual(['chest']);
  });

  it('accepts two groups', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    await setDayMuscleGroups(plan.days[0]!.day, ['chest', 'triceps'], exerciseById);

    const updated = await getPlanDayForDate(USER_ID, MONDAY);
    expect(updated?.day.muscle_groups).toEqual(['chest', 'triceps']);
  });

  it('caps the selection at two', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    await setDayMuscleGroups(
      plan.days[0]!.day,
      ['chest', 'triceps', 'shoulders', 'back'],
      exerciseById,
    );

    const updated = await getPlanDayForDate(USER_ID, MONDAY);
    expect(updated?.day.muscle_groups).toHaveLength(2);
  });

  it('drops exercises that no longer belong to any selected group', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;

    await setDayMuscleGroups(monday, ['chest', 'legs'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;

    await addPlannedExercise(monday, bench);
    await addPlannedExercise(monday, squat);
    expect(await getPlannedExercises(monday.id)).toHaveLength(2);

    // Dropping legs should remove the squat but keep the bench press.
    await setDayMuscleGroups(monday, ['chest'], exerciseById);

    const remaining = await getPlannedExercises(monday.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.exercise_id).toBe(bench.id);
  });
});

describe('rest days', () => {
  it('marks a day as rest and clears its exercises', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;

    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await addPlannedExercise(monday, bench);

    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await setRestDay(monday, true);

    const updated = await getPlanDayForDate(USER_ID, MONDAY);
    expect(updated?.day.is_rest_day).toBe(true);
    expect(updated?.day.muscle_groups).toEqual([]);
    expect(updated?.exercises).toHaveLength(0);
  });

  it('can be undone', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    await setRestDay(plan.days[0]!.day, true);

    const asRest = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await setRestDay(asRest, false);

    expect((await getPlanDayForDate(USER_ID, MONDAY))?.day.is_rest_day).toBe(false);
  });

  it('is excluded from the planned-session count', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await addPlannedExercise(monday, bench);

    await setRestDay(plan.days[1]!.day, true);

    // Only Monday has exercises; Tuesday is rest; the rest are empty.
    expect(await countPlannedSessions(USER_ID, WEEK, addDays(WEEK, 6))).toBe(1);
  });
});

describe('exercise selection', () => {
  it('persists selections with sensible defaults and no arbitrary cap', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest', 'triceps'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;

    // The example from the brief: six exercises on one day.
    const chosen = [
      bench,
      incline,
      exerciseById('chest-press-machine')!,
      fly,
      pushdown,
      exerciseById('overhead-cable-extension')!,
    ];
    for (const exercise of chosen) {
      await addPlannedExercise(monday, exercise);
    }

    const stored = await getPlannedExercises(monday.id);
    expect(stored).toHaveLength(6);
    expect(stored.map((entry) => entry.exercise_id)).toEqual(chosen.map((e) => e.id));
    // Order is preserved.
    expect(stored.map((entry) => entry.sort_order)).toEqual([0, 1, 2, 3, 4, 5]);

    // A compound press gets a heavier default than an isolation movement.
    const benchDefaults = defaultTargetsFor(bench);
    const flyDefaults = defaultTargetsFor(fly);
    expect(benchDefaults.restSeconds).toBeGreaterThan(flyDefaults.restSeconds);
    expect(benchDefaults.sets).toBeGreaterThanOrEqual(flyDefaults.sets);

    // Names are snapshotted so a catalogue change cannot rewrite the plan.
    expect(stored[0]!.exercise_name_snapshot).toBe(bench.name);
  });

  it('allows as few as one exercise', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await addPlannedExercise(monday, bench);

    const detail = await getPlanDayForDate(USER_ID, MONDAY);
    expect(detail?.exercises).toHaveLength(1);
    expect(totalPlannedSets(detail)).toBe(detail!.exercises[0]!.target_sets);
  });

  it('removes and reorders', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;

    await addPlannedExercise(monday, bench);
    await addPlannedExercise(monday, incline);
    await addPlannedExercise(monday, fly);

    let stored = await getPlannedExercises(monday.id);
    // Move the last to the front.
    await reorderPlannedExercises([stored[2]!.id, stored[0]!.id, stored[1]!.id]);

    stored = await getPlannedExercises(monday.id);
    expect(stored.map((entry) => entry.exercise_id)).toEqual([fly.id, bench.id, incline.id]);

    await removePlannedExercise(stored[1]!.id);
    stored = await getPlannedExercises(monday.id);
    expect(stored.map((entry) => entry.exercise_id)).toEqual([fly.id, incline.id]);
  });

  it('updates target sets, rep range and rest', async () => {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    const entry = await addPlannedExercise(monday, bench);

    await updatePlannedExercise(entry, {
      target_sets: 5,
      target_reps_min: 3,
      target_reps_max: 5,
      target_rest_seconds: 210,
    });

    const [updated] = await getPlannedExercises(monday.id);
    expect(updated!.target_sets).toBe(5);
    expect(updated!.target_reps_min).toBe(3);
    expect(updated!.target_reps_max).toBe(5);
    expect(updated!.target_rest_seconds).toBe(210);
  });
});

describe('AI suggestions never modify the plan on their own', () => {
  const suggestion = (overrides: Partial<PlanSuggestion>): PlanSuggestion => ({
    id: 'suggestion-1',
    action: 'remove_exercise',
    targetDate: MONDAY,
    targetExerciseId: incline.id,
    replacementExerciseId: null,
    what: 'Drop one pressing variation.',
    why: 'Three horizontal presses in one session is redundant.',
    evidence: 'Chest received 22 sets in the last 7 days.',
    suggestedSets: null,
    severity: 'suggested',
    ...overrides,
  });

  async function seedChestDay() {
    const plan = await getOrCreatePlan(USER_ID, WEEK);
    let monday = plan.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest', 'triceps'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await addPlannedExercise(monday, bench);
    await addPlannedExercise(monday, incline);
    await addPlannedExercise(monday, fly);
    return getOrCreatePlan(USER_ID, WEEK);
  }

  it('leaves the plan untouched until a suggestion is accepted', async () => {
    await seedChestDay();
    const before = await getPlanDayForDate(USER_ID, MONDAY);
    expect(before?.exercises).toHaveLength(3);

    // Merely holding a suggestion changes nothing — there is no code path that
    // applies one except `applySuggestion`, called from an explicit tap.
    const pending = suggestion({});
    expect(pending.what).toBeTruthy();

    const after = await getPlanDayForDate(USER_ID, MONDAY);
    expect(after?.exercises).toHaveLength(3);
    expect(after?.exercises.map((entry) => entry.exercise_id)).toEqual(
      before?.exercises.map((entry) => entry.exercise_id),
    );
  });

  it('removes an exercise only when the user accepts that suggestion', async () => {
    const plan = await seedChestDay();
    const outcome = await applySuggestion(suggestion({}), plan);

    expect(outcome.ok).toBe(true);
    const after = await getPlanDayForDate(USER_ID, MONDAY);
    expect(after?.exercises.map((entry) => entry.exercise_id)).toEqual([bench.id, fly.id]);
  });

  it('replaces an exercise with the named replacement', async () => {
    const plan = await seedChestDay();
    const outcome = await applySuggestion(
      suggestion({
        action: 'replace_exercise',
        targetExerciseId: incline.id,
        replacementExerciseId: pushdown.id,
      }),
      plan,
    );

    expect(outcome.ok).toBe(true);
    const after = await getPlanDayForDate(USER_ID, MONDAY);
    const ids = after?.exercises.map((entry) => entry.exercise_id) ?? [];
    expect(ids).toContain(pushdown.id);
    expect(ids).not.toContain(incline.id);
  });

  it('changes volume to the suggested set count', async () => {
    const plan = await seedChestDay();
    const outcome = await applySuggestion(
      suggestion({ action: 'reduce_volume', targetExerciseId: bench.id, suggestedSets: 2 }),
      plan,
    );

    expect(outcome.ok).toBe(true);
    const after = await getPlanDayForDate(USER_ID, MONDAY);
    const benchEntry = after?.exercises.find((entry) => entry.exercise_id === bench.id);
    expect(benchEntry?.target_sets).toBe(2);
  });

  it('converts a day to rest when that suggestion is accepted', async () => {
    const plan = await seedChestDay();
    const outcome = await applySuggestion(suggestion({ action: 'add_rest' }), plan);

    expect(outcome.ok).toBe(true);
    const after = await getPlanDayForDate(USER_ID, MONDAY);
    expect(after?.day.is_rest_day).toBe(true);
  });

  it('refuses, with a reason, when the target no longer exists', async () => {
    const plan = await seedChestDay();

    const wrongDay = await applySuggestion(suggestion({ targetDate: '2030-01-01' }), plan);
    expect(wrongDay.ok).toBe(false);
    if (!wrongDay.ok) expect(wrongDay.reason).toMatch(/not part of this plan/i);

    const missingExercise = await applySuggestion(
      suggestion({ targetExerciseId: squat.id }),
      plan,
    );
    expect(missingExercise.ok).toBe(false);

    const unknownReplacement = await applySuggestion(
      suggestion({
        action: 'replace_exercise',
        replacementExerciseId: 'not-a-real-exercise',
      }),
      plan,
    );
    expect(unknownReplacement.ok).toBe(false);
    if (!unknownReplacement.ok) expect(unknownReplacement.reason).toMatch(/catalogue/i);

    // The plan is untouched by all three refusals.
    const after = await getPlanDayForDate(USER_ID, MONDAY);
    expect(after?.exercises).toHaveLength(3);
  });

  it('refuses to add an exercise that is already planned', async () => {
    const plan = await seedChestDay();
    const outcome = await applySuggestion(
      suggestion({ action: 'add_exercise', replacementExerciseId: bench.id }),
      plan,
    );
    expect(outcome.ok).toBe(false);
    expect((await getPlanDayForDate(USER_ID, MONDAY))?.exercises).toHaveLength(3);
  });

  it('labels the accept button with what will happen', () => {
    expect(actionLabel(suggestion({ action: 'remove_exercise' }))).toBe('Remove it');
    expect(actionLabel(suggestion({ action: 'replace_exercise' }))).toBe('Swap it');
    expect(actionLabel(suggestion({ action: 'reduce_volume', suggestedSets: 3 }))).toBe(
      'Use 3 sets',
    );
    expect(actionLabel(suggestion({ action: 'add_rest' }))).toBe('Make it rest');
  });
});

describe('other weeks are independent', () => {
  it('keeps each week s plan separate', async () => {
    const thisWeek = await getOrCreatePlan(USER_ID, WEEK);
    let monday = thisWeek.days[0]!.day;
    await setDayMuscleGroups(monday, ['chest'], exerciseById);
    monday = (await getPlanDayForDate(USER_ID, MONDAY))!.day;
    await addPlannedExercise(monday, bench);

    const nextWeek = await getOrCreatePlan(USER_ID, addDays(WEEK, 7));
    expect(nextWeek.plan.id).not.toBe(thisWeek.plan.id);
    expect(nextWeek.days.every((entry) => entry.exercises.length === 0)).toBe(true);

    // And the original week is unaffected.
    expect((await getPlanDayForDate(USER_ID, MONDAY))?.exercises).toHaveLength(1);
    expect((await getPlanDayForDate(USER_ID, TUESDAY))?.exercises).toHaveLength(0);
  });
});
