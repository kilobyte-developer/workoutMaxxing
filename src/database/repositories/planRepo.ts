/**
 * Weekly plan repository.
 *
 * A plan always owns exactly seven `plan_days` (Monday through Sunday) created
 * up-front, so the planner never has to deal with a missing day and the AI
 * review always sees a complete week. Everything here works offline; the plan
 * is queued for sync like any other record.
 */

import type {
  Exercise,
  ISODateTime,
  LocalDate,
  MuscleGroup,
  PlanDay,
  PlanDayDetail,
  PlannedExercise,
  UUID,
  WeekPlanDetail,
  WorkoutPlan,
} from '@/types';
import { all, first, parseJsonColumn, toBool, transaction } from '../sqlite/db';
import { deleteRecord, saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { weekDates, weekStartDate } from '@/utils/date';

/* ------------------------------------------------------------------ */
/* Row mapping                                                         */
/* ------------------------------------------------------------------ */

interface PlanRow {
  id: string;
  user_id: string;
  week_start_date: string;
  status: string;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface DayRow {
  id: string;
  plan_id: string;
  user_id: string;
  workout_date: string;
  is_rest_day: number;
  muscle_groups: string;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface PlannedRow {
  id: string;
  plan_day_id: string;
  user_id: string;
  exercise_id: string;
  exercise_name_snapshot: string;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  target_rest_seconds: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const mapPlan = (row: PlanRow): WorkoutPlan => ({
  id: row.id,
  user_id: row.user_id,
  week_start_date: row.week_start_date,
  status: row.status as WorkoutPlan['status'],
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as WorkoutPlan['sync_state'],
  deleted_at: row.deleted_at,
});

const mapDay = (row: DayRow): PlanDay => ({
  id: row.id,
  plan_id: row.plan_id,
  user_id: row.user_id,
  workout_date: row.workout_date,
  is_rest_day: toBool(row.is_rest_day),
  muscle_groups: parseJsonColumn<MuscleGroup[]>(row.muscle_groups, []),
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as PlanDay['sync_state'],
  deleted_at: row.deleted_at,
});

const mapPlanned = (row: PlannedRow): PlannedExercise => ({
  id: row.id,
  plan_day_id: row.plan_day_id,
  user_id: row.user_id,
  exercise_id: row.exercise_id,
  exercise_name_snapshot: row.exercise_name_snapshot,
  target_sets: row.target_sets,
  target_reps_min: row.target_reps_min,
  target_reps_max: row.target_reps_max,
  target_rest_seconds: row.target_rest_seconds,
  sort_order: row.sort_order,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as PlannedExercise['sync_state'],
  deleted_at: row.deleted_at,
});

const dayRowValues = (day: PlanDay): Record<string, unknown> => ({
  id: day.id,
  plan_id: day.plan_id,
  user_id: day.user_id,
  workout_date: day.workout_date,
  is_rest_day: day.is_rest_day ? 1 : 0,
  muscle_groups: JSON.stringify(day.muscle_groups),
  created_at: day.created_at,
  updated_at: day.updated_at,
  deleted_at: day.deleted_at,
});

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export async function getPlan(
  userId: UUID,
  weekStart: LocalDate,
): Promise<WorkoutPlan | null> {
  const row = await first<PlanRow>(
    `SELECT * FROM workout_plans
      WHERE user_id = ? AND week_start_date = ? AND deleted_at IS NULL`,
    [userId, weekStart],
  );
  return row ? mapPlan(row) : null;
}

export async function getPlanDetail(
  userId: UUID,
  weekStart: LocalDate,
): Promise<WeekPlanDetail | null> {
  const plan = await getPlan(userId, weekStart);
  if (!plan) return null;

  const dayRows = await all<DayRow>(
    `SELECT * FROM plan_days
      WHERE plan_id = ? AND deleted_at IS NULL
      ORDER BY workout_date ASC`,
    [plan.id],
  );
  const plannedRows = await all<PlannedRow>(
    `SELECT pe.* FROM planned_exercises pe
       JOIN plan_days pd ON pd.id = pe.plan_day_id
      WHERE pd.plan_id = ? AND pe.deleted_at IS NULL AND pd.deleted_at IS NULL
      ORDER BY pe.sort_order ASC, pe.created_at ASC`,
    [plan.id],
  );

  const byDay = new Map<string, PlannedExercise[]>();
  for (const row of plannedRows) {
    const list = byDay.get(row.plan_day_id);
    if (list) list.push(mapPlanned(row));
    else byDay.set(row.plan_day_id, [mapPlanned(row)]);
  }

  return {
    plan,
    days: dayRows.map((row) => {
      const day = mapDay(row);
      return { day, exercises: byDay.get(day.id) ?? [] };
    }),
  };
}

export async function getPlanDayForDate(
  userId: UUID,
  date: LocalDate,
): Promise<PlanDayDetail | null> {
  const dayRow = await first<DayRow>(
    `SELECT * FROM plan_days
      WHERE user_id = ? AND workout_date = ? AND deleted_at IS NULL
      ORDER BY updated_at DESC LIMIT 1`,
    [userId, date],
  );
  if (!dayRow) return null;

  const day = mapDay(dayRow);
  const exercises = await getPlannedExercises(day.id);
  return { day, exercises };
}

export async function getPlannedExercises(planDayId: UUID): Promise<PlannedExercise[]> {
  const rows = await all<PlannedRow>(
    `SELECT * FROM planned_exercises
      WHERE plan_day_id = ? AND deleted_at IS NULL
      ORDER BY sort_order ASC, created_at ASC`,
    [planDayId],
  );
  return rows.map(mapPlanned);
}

/** Planned (non-rest) days in a range — the "planned" half of planned-vs-done. */
export async function countPlannedSessions(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<number> {
  const row = await first<{ count: number }>(
    `SELECT COUNT(DISTINCT pd.workout_date) as count
       FROM plan_days pd
      WHERE pd.user_id = ? AND pd.deleted_at IS NULL
        AND pd.is_rest_day = 0
        AND pd.workout_date BETWEEN ? AND ?
        AND EXISTS (
          SELECT 1 FROM planned_exercises pe
           WHERE pe.plan_day_id = pd.id AND pe.deleted_at IS NULL
        )`,
    [userId, start, end],
  );
  return row?.count ?? 0;
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

/**
 * Fetch the plan for a week, creating it (and its seven days) if absent.
 * Idempotent: calling it twice returns the same plan.
 */
export async function getOrCreatePlan(
  userId: UUID,
  weekStart: LocalDate,
): Promise<WeekPlanDetail> {
  const normalisedWeek = weekStartDate(weekStart);
  const existing = await getPlanDetail(userId, normalisedWeek);
  if (existing && existing.days.length === 7) return existing;

  const now: ISODateTime = new Date().toISOString();
  const plan: WorkoutPlan = existing?.plan ?? {
    id: newId(),
    user_id: userId,
    week_start_date: normalisedWeek,
    status: 'draft',
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  const existingDates = new Set((existing?.days ?? []).map((entry) => entry.day.workout_date));
  const missing = weekDates(normalisedWeek).filter((date) => !existingDates.has(date));

  await transaction(async (txn) => {
    if (!existing) {
      await saveRecord('workout_plans', { ...plan }, { txn });
    }
    for (const date of missing) {
      const day: PlanDay = {
        id: newId(),
        plan_id: plan.id,
        user_id: userId,
        workout_date: date,
        is_rest_day: false,
        muscle_groups: [],
        created_at: now,
        updated_at: now,
        sync_state: 'pending',
        deleted_at: null,
      };
      await saveRecord('plan_days', dayRowValues(day), { txn });
    }
  });

  const detail = await getPlanDetail(userId, normalisedWeek);
  if (!detail) throw new Error('Plan could not be created.');
  return detail;
}

/**
 * Set the one or two muscle groups for a day. Selecting any group clears the
 * rest-day flag, and dropping a group removes the exercises that belonged
 * only to it, so the day never keeps exercises the user can no longer see.
 */
export async function setDayMuscleGroups(
  day: PlanDay,
  groups: MuscleGroup[],
  exerciseLookup: (id: string) => Exercise | undefined,
): Promise<void> {
  const limited = groups.slice(0, 2);
  const next: PlanDay = {
    ...day,
    muscle_groups: limited,
    is_rest_day: limited.length === 0 ? day.is_rest_day : false,
    updated_at: new Date().toISOString(),
    sync_state: 'pending',
  };

  const planned = await getPlannedExercises(day.id);
  const orphaned = planned.filter((entry) => {
    const exercise = exerciseLookup(entry.exercise_id);
    if (!exercise) return false;
    return !exercise.muscleGroups.some((group) => limited.includes(group));
  });

  await transaction(async (txn) => {
    await saveRecord('plan_days', dayRowValues(next), { txn });
    for (const entry of orphaned) {
      await deleteRecord('planned_exercises', entry.id, { txn });
    }
  });
}

/** Mark a day as rest, which clears its muscle groups and planned exercises. */
export async function setRestDay(day: PlanDay, isRest: boolean): Promise<void> {
  const next: PlanDay = {
    ...day,
    is_rest_day: isRest,
    muscle_groups: isRest ? [] : day.muscle_groups,
    updated_at: new Date().toISOString(),
    sync_state: 'pending',
  };
  const planned = isRest ? await getPlannedExercises(day.id) : [];

  await transaction(async (txn) => {
    await saveRecord('plan_days', dayRowValues(next), { txn });
    for (const entry of planned) {
      await deleteRecord('planned_exercises', entry.id, { txn });
    }
  });
}

/** Sensible per-category defaults so adding an exercise needs no extra taps. */
export function defaultTargetsFor(exercise: Exercise): {
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
} {
  if (exercise.loadType === 'isometric') {
    return { sets: 3, repsMin: 30, repsMax: 60, restSeconds: 60 };
  }
  switch (exercise.category) {
    case 'squat':
    case 'hinge':
      return { sets: 4, repsMin: 5, repsMax: 8, restSeconds: 180 };
    case 'horizontal_push':
    case 'vertical_push':
    case 'horizontal_pull':
    case 'vertical_pull':
      return { sets: 4, repsMin: 6, repsMax: 10, restSeconds: 150 };
    case 'lunge':
      return { sets: 3, repsMin: 8, repsMax: 12, restSeconds: 120 };
    case 'core':
      return { sets: 3, repsMin: 10, repsMax: 20, restSeconds: 60 };
    default:
      return { sets: 3, repsMin: 10, repsMax: 15, restSeconds: 75 };
  }
}

export async function addPlannedExercise(
  day: PlanDay,
  exercise: Exercise,
): Promise<PlannedExercise> {
  const existing = await getPlannedExercises(day.id);
  const defaults = defaultTargetsFor(exercise);
  const now = new Date().toISOString();

  const record: PlannedExercise = {
    id: newId(),
    plan_day_id: day.id,
    user_id: day.user_id,
    exercise_id: exercise.id,
    exercise_name_snapshot: exercise.name,
    target_sets: defaults.sets,
    target_reps_min: defaults.repsMin,
    target_reps_max: defaults.repsMax,
    target_rest_seconds: defaults.restSeconds,
    sort_order: existing.length,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  await saveRecord('planned_exercises', { ...record });
  return record;
}

export async function removePlannedExercise(id: UUID): Promise<void> {
  await deleteRecord('planned_exercises', id);
}

export type PlannedExercisePatch = Partial<
  Pick<
    PlannedExercise,
    'target_sets' | 'target_reps_min' | 'target_reps_max' | 'target_rest_seconds'
  >
>;

export async function updatePlannedExercise(
  entry: PlannedExercise,
  patch: PlannedExercisePatch,
): Promise<PlannedExercise> {
  const next: PlannedExercise = {
    ...entry,
    ...patch,
    updated_at: new Date().toISOString(),
    sync_state: 'pending',
  };
  await saveRecord('planned_exercises', { ...next });
  return next;
}

/** Persist a new order. `orderedIds` is the full list for the day. */
export async function reorderPlannedExercises(orderedIds: UUID[]): Promise<void> {
  const now = new Date().toISOString();
  await transaction(async (txn) => {
    for (let index = 0; index < orderedIds.length; index += 1) {
      const id = orderedIds[index];
      if (!id) continue;
      const row = await txn.getFirstAsync<PlannedRow>(
        'SELECT * FROM planned_exercises WHERE id = ?',
        [id],
      );
      if (!row) continue;
      await saveRecord(
        'planned_exercises',
        { ...mapPlanned(row), sort_order: index, updated_at: now },
        { txn },
      );
    }
  });
}

/** Mark the plan active — the user's commitment to the week as it stands. */
export async function activatePlan(plan: WorkoutPlan): Promise<WorkoutPlan> {
  const next: WorkoutPlan = {
    ...plan,
    status: 'active',
    updated_at: new Date().toISOString(),
    sync_state: 'pending',
  };
  await saveRecord('workout_plans', { ...next });
  return next;
}

/** Total planned sets across a week, used by the dashboard progress ring. */
export function totalPlannedSets(detail: PlanDayDetail | null): number {
  if (!detail) return 0;
  return detail.exercises.reduce((sum, entry) => sum + entry.target_sets, 0);
}
