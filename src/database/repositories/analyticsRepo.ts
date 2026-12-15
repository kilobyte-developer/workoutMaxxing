/**
 * Analytics repository: the deterministic numbers behind the dashboard, the
 * progress screens, the recovery indicator and every report.
 *
 * Nothing here is an AI output. Totals are SQL aggregates over logged rows;
 * muscle-group attribution is resolved in JavaScript because the mapping from
 * exercise to muscle group lives in the catalogue, not in the database.
 *
 * ### Muscle-group attribution model
 *
 * A set counts **1.0** toward the exercise's primary muscle group and **0.5**
 * toward each other group the exercise involves. Bench press therefore records
 * a full set of chest and a half set of triceps and shoulders, which is how
 * weekly volume is normally reasoned about. `daysSinceLastTrained` uses *any*
 * involvement, since indirect work still loads the tissue. Both conventions are
 * stated in the reports so the numbers are never mistaken for something else.
 */

import type {
  DashboardData,
  ExerciseReportRow,
  LocalDate,
  MuscleGroup,
  MuscleGroupLoad,
  MuscleGroupReportRow,
  RecoverySnapshot,
  StrengthProgressionSeries,
  UUID,
  WeightPoint,
} from '@/types';
import { all, first } from '../sqlite/db';
import { exerciseById, exerciseOrFallback } from '@/data/exerciseCatalog';
import { MUSCLE_GROUP_IDS } from '@/constants/muscles';
import { addDays, currentWeekStart, daysBetween, todayLocalDate } from '@/utils/date';
import { computeRecovery } from '@/utils/fatigue';
import { estimate1RM } from '@/utils/pr';
import {
  countPlannedSessions,
  getPlanDayForDate,
  getPlanDetail,
  totalPlannedSets,
} from './planRepo';
import { getCurrentBodyWeightKg, getRecentCheckins, getCheckinHistory } from './checkinRepo';
import { averageSleepInRange, getSleepForDate } from './sleepRepo';
import { getProfile } from './profileRepo';
import {
  countSetsForSession,
  getMostRecentPR,
  getSessionForDate,
} from './workoutRepo';
import { getCardioMinutesInRange } from './cardioRepo';

/** Weight given to a set for a muscle group the exercise works indirectly. */
export const INDIRECT_SET_WEIGHT = 0.5;

interface SetAggregateRow {
  exercise_id: string;
  workout_date: string;
  sets: number;
  reps: number | null;
  volume: number | null;
}

/** Per-exercise, per-day aggregates over a range. The basis for most reports. */
async function setAggregates(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<SetAggregateRow[]> {
  return all<SetAggregateRow>(
    `SELECT exercise_id,
            workout_date,
            COUNT(*) as sets,
            SUM(reps) as reps,
            SUM(effective_load_kg * reps) as volume
       FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ?
      GROUP BY exercise_id, workout_date
      ORDER BY workout_date ASC`,
    [userId, start, end],
  );
}

/* ------------------------------------------------------------------ */
/* Muscle-group load and recovery                                      */
/* ------------------------------------------------------------------ */

export async function getMuscleGroupLoads(
  userId: UUID,
  days = 7,
): Promise<MuscleGroupLoad[]> {
  const today = todayLocalDate();
  const start = addDays(today, -(days - 1));
  const rows = await setAggregates(userId, start, today);

  const sets = new Map<MuscleGroup, number>();
  const volume = new Map<MuscleGroup, number>();

  for (const row of rows) {
    const exercise = exerciseById(row.exercise_id);
    if (!exercise) continue;
    const groups =
      exercise.muscleGroups.length > 0 ? exercise.muscleGroups : [exercise.primaryMuscleGroup];

    for (const group of groups) {
      const weight = group === exercise.primaryMuscleGroup ? 1 : INDIRECT_SET_WEIGHT;
      sets.set(group, (sets.get(group) ?? 0) + row.sets * weight);
      volume.set(group, (volume.get(group) ?? 0) + (row.volume ?? 0) * weight);
    }
  }

  // Last-trained looks further back than the volume window: a group untouched
  // for three weeks should report 21 days, not "no data".
  const lastTrained = await lastTrainedByMuscleGroup(userId);

  return MUSCLE_GROUP_IDS.map((group) => {
    const last = lastTrained.get(group) ?? null;
    return {
      muscleGroup: group,
      daysSinceLastTrained: last ? daysBetween(last, today) : null,
      setsLast7Days: Math.round(sets.get(group) ?? 0),
      volumeKgLast7Days: Math.round(volume.get(group) ?? 0),
    };
  });
}

/** Most recent date each muscle group received any work, direct or indirect. */
async function lastTrainedByMuscleGroup(
  userId: UUID,
): Promise<Map<MuscleGroup, LocalDate>> {
  const rows = await all<{ exercise_id: string; last_date: string }>(
    `SELECT exercise_id, MAX(workout_date) as last_date
       FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL
      GROUP BY exercise_id`,
    [userId],
  );

  const result = new Map<MuscleGroup, LocalDate>();
  for (const row of rows) {
    const exercise = exerciseById(row.exercise_id);
    if (!exercise) continue;
    const groups =
      exercise.muscleGroups.length > 0 ? exercise.muscleGroups : [exercise.primaryMuscleGroup];
    for (const group of groups) {
      const current = result.get(group);
      if (!current || row.last_date > current) result.set(group, row.last_date);
    }
  }
  return result;
}

export async function getRecoverySnapshot(userId: UUID): Promise<RecoverySnapshot> {
  const today = todayLocalDate();
  const weekAgo = addDays(today, -6);

  const [sessionCount, setCount, sleep, byMuscleGroup] = await Promise.all([
    first<{ count: number }>(
      `SELECT COUNT(*) as count FROM workout_sessions
        WHERE user_id = ? AND deleted_at IS NULL
          AND completion_status != 'abandoned'
          AND workout_date BETWEEN ? AND ?`,
      [userId, weekAgo, today],
    ),
    first<{ count: number }>(
      `SELECT COUNT(*) as count FROM workout_sets
        WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?`,
      [userId, weekAgo, today],
    ),
    averageSleepInRange(userId, weekAgo, today),
    getMuscleGroupLoads(userId, 7),
  ]);

  return computeRecovery({
    sessionsLast7Days: sessionCount?.count ?? 0,
    setsLast7Days: setCount?.count ?? 0,
    byMuscleGroup,
    averageSleepMinutesLast7Days: sleep.average,
    sleepNightsRecorded: sleep.nights,
  });
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export async function getDashboardData(userId: UUID): Promise<DashboardData> {
  const today = todayLocalDate();
  const weekStart = currentWeekStart();
  const weekEnd = addDays(weekStart, 6);

  const [
    profile,
    checkins,
    weekPlan,
    todayPlan,
    todaySession,
    weeklyVolume,
    weeklyCardioMinutes,
    weeklySessionsCompleted,
    weeklySessionsPlanned,
    recentPR,
    weightHistory,
    todaySleep,
    recovery,
  ] = await Promise.all([
    getProfile(userId),
    getRecentCheckins(userId, 2),
    getPlanDetail(userId, weekStart),
    getPlanDayForDate(userId, today),
    getSessionForDate(userId, today),
    getVolumeInRange(userId, weekStart, weekEnd),
    getCardioMinutesInRange(userId, weekStart, weekEnd),
    countCompletedSessions(userId, weekStart, weekEnd),
    countPlannedSessions(userId, weekStart, weekEnd),
    getMostRecentPR(userId),
    getWeightHistory(userId, 12),
    getSleepForDate(userId, today),
    getRecoverySnapshot(userId),
  ]);

  const completedSets = todaySession ? await countSetsForSession(todaySession.id) : 0;

  return {
    profile,
    latestCheckin: checkins[0] ?? null,
    previousCheckin: checkins[1] ?? null,
    weekPlan,
    todayPlan,
    todaySession,
    todayProgress: {
      completedSets,
      plannedSets: totalPlannedSets(todayPlan),
    },
    weeklyVolumeKg: weeklyVolume,
    weeklyCardioMinutes,
    weeklySessionsCompleted,
    weeklySessionsPlanned,
    recentPR,
    weightTrend: weightHistory,
    todaySleepMinutes: todaySleep?.duration_minutes ?? null,
    recovery,
  };
}

export async function getVolumeInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<number> {
  const row = await first<{ volume: number | null }>(
    `SELECT SUM(effective_load_kg * reps) as volume FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );
  return Math.round(row?.volume ?? 0);
}

export async function countCompletedSessions(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<number> {
  const row = await first<{ count: number }>(
    `SELECT COUNT(*) as count FROM workout_sessions
      WHERE user_id = ? AND deleted_at IS NULL
        AND completion_status = 'completed'
        AND workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );
  return row?.count ?? 0;
}

export async function countSessionsByStatus(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<{ completed: number; inProgress: number }> {
  const rows = await all<{ completion_status: string; count: number }>(
    `SELECT completion_status, COUNT(*) as count FROM workout_sessions
      WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?
      GROUP BY completion_status`,
    [userId, start, end],
  );
  let completed = 0;
  let inProgress = 0;
  for (const row of rows) {
    if (row.completion_status === 'completed') completed = row.count;
    if (row.completion_status === 'in_progress') inProgress = row.count;
  }
  return { completed, inProgress };
}

/* ------------------------------------------------------------------ */
/* Body composition                                                    */
/* ------------------------------------------------------------------ */

export async function getWeightHistory(userId: UUID, limit = 26): Promise<WeightPoint[]> {
  const history = await getCheckinHistory(userId, limit);
  return history.map((checkin) => ({
    date: checkin.week_start_date,
    weightKg: checkin.weight_kg,
    bodyFatPercentage: checkin.body_fat_percentage,
  }));
}

/* ------------------------------------------------------------------ */
/* Reporting aggregates                                                */
/* ------------------------------------------------------------------ */

export async function getDailyVolume(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<{ date: LocalDate; volumeKg: number; sets: number }[]> {
  const rows = await all<{ workout_date: string; volume: number | null; sets: number }>(
    `SELECT workout_date, SUM(effective_load_kg * reps) as volume, COUNT(*) as sets
       FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?
      GROUP BY workout_date
      ORDER BY workout_date ASC`,
    [userId, start, end],
  );
  return rows.map((row) => ({
    date: row.workout_date,
    volumeKg: Math.round(row.volume ?? 0),
    sets: row.sets,
  }));
}

export async function getExerciseReportRows(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<ExerciseReportRow[]> {
  const rows = await all<{
    exercise_id: string;
    name: string;
    sessions: number;
    sets: number;
    reps: number | null;
    volume: number | null;
    top_weight: number | null;
  }>(
    `SELECT ws.exercise_id as exercise_id,
            MAX(we.exercise_name_snapshot) as name,
            COUNT(DISTINCT ws.session_id) as sessions,
            COUNT(*) as sets,
            SUM(ws.reps) as reps,
            SUM(ws.effective_load_kg * ws.reps) as volume,
            MAX(ws.weight_kg) as top_weight
       FROM workout_sets ws
       LEFT JOIN workout_exercises we ON we.id = ws.workout_exercise_id
      WHERE ws.user_id = ? AND ws.deleted_at IS NULL
        AND ws.workout_date BETWEEN ? AND ?
      GROUP BY ws.exercise_id
      ORDER BY volume DESC`,
    [userId, start, end],
  );

  const best1RM = await bestEstimated1RMByExercise(userId, start, end);

  return rows.map((row) => {
    const exercise = exerciseOrFallback(row.exercise_id, row.name);
    return {
      exerciseId: row.exercise_id,
      exerciseName: exercise.name,
      primaryMuscleGroup: exerciseById(row.exercise_id)?.primaryMuscleGroup ?? null,
      sessions: row.sessions,
      sets: row.sets,
      reps: row.reps ?? 0,
      volumeKg: Math.round(row.volume ?? 0),
      topWeightKg: row.top_weight ?? 0,
      bestEstimated1RM: best1RM.get(row.exercise_id) ?? null,
    };
  });
}

async function bestEstimated1RMByExercise(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<Map<string, number>> {
  const rows = await all<{ exercise_id: string; weight_kg: number; reps: number }>(
    `SELECT exercise_id, weight_kg, reps FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ? AND reps <= 12`,
    [userId, start, end],
  );
  const best = new Map<string, number>();
  for (const row of rows) {
    const value = estimate1RM(row.weight_kg, row.reps);
    if (value == null) continue;
    const current = best.get(row.exercise_id);
    if (current == null || value > current) best.set(row.exercise_id, value);
  }
  return best;
}

export async function getMuscleGroupReportRows(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<MuscleGroupReportRow[]> {
  const rows = await setAggregates(userId, start, end);

  const sets = new Map<MuscleGroup, number>();
  const volume = new Map<MuscleGroup, number>();
  const days = new Map<MuscleGroup, Set<string>>();

  for (const row of rows) {
    const exercise = exerciseById(row.exercise_id);
    if (!exercise) continue;
    const groups =
      exercise.muscleGroups.length > 0 ? exercise.muscleGroups : [exercise.primaryMuscleGroup];
    for (const group of groups) {
      const weight = group === exercise.primaryMuscleGroup ? 1 : INDIRECT_SET_WEIGHT;
      sets.set(group, (sets.get(group) ?? 0) + row.sets * weight);
      volume.set(group, (volume.get(group) ?? 0) + (row.volume ?? 0) * weight);
      const dayset = days.get(group) ?? new Set<string>();
      dayset.add(row.workout_date);
      days.set(group, dayset);
    }
  }

  return MUSCLE_GROUP_IDS.map((group) => ({
    muscleGroup: group,
    sets: Math.round(sets.get(group) ?? 0),
    volumeKg: Math.round(volume.get(group) ?? 0),
    sessions: days.get(group)?.size ?? 0,
  })).filter((row) => row.sets > 0);
}

/**
 * Per-exercise strength curves for the progress charts, limited to the
 * exercises with the most recorded sessions so the screen stays readable.
 */
export async function getStrengthProgression(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
  topExercises = 5,
): Promise<StrengthProgressionSeries[]> {
  const rows = await all<{
    exercise_id: string;
    workout_date: string;
    weight_kg: number;
    reps: number;
  }>(
    `SELECT exercise_id, workout_date, weight_kg, reps
       FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?
      ORDER BY workout_date ASC, exercise_id ASC`,
    [userId, start, end],
  );

  // Both daily figures come from real sets. Taking MAX(weight) and MAX(reps)
  // separately paired the top weight with reps from a lighter set, inventing
  // a set nobody did: 65 x 8 and 60 x 10 became an e1RM for 65 x 10. The best
  // estimate is the best single set, the same rule PR detection uses.
  const days = new Map<string, Map<LocalDate, { topWeightKg: number; best1RM: number | null }>>();
  for (const row of rows) {
    const byDate = days.get(row.exercise_id) ?? new Map();
    const day = byDate.get(row.workout_date) ?? { topWeightKg: 0, best1RM: null };
    day.topWeightKg = Math.max(day.topWeightKg, row.weight_kg);
    const e1rm = estimate1RM(row.weight_kg, row.reps);
    if (e1rm != null && (day.best1RM == null || e1rm > day.best1RM)) day.best1RM = e1rm;
    byDate.set(row.workout_date, day);
    days.set(row.exercise_id, byDate);
  }

  const grouped = new Map<string, { date: LocalDate; topWeightKg: number; estimated1RM: number }[]>();
  for (const [exerciseId, byDate] of days) {
    grouped.set(
      exerciseId,
      [...byDate].map(([date, day]) => ({
        date,
        topWeightKg: day.topWeightKg,
        estimated1RM: day.best1RM ?? day.topWeightKg,
      })),
    );
  }

  return [...grouped.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, topExercises)
    .map(([exerciseId, points]) => ({
      exerciseId,
      exerciseName: exerciseOrFallback(exerciseId).name,
      points,
    }));
}

/** Completed sessions per ISO week, for the consistency chart. */
export async function getWeeklyConsistency(
  userId: UUID,
  weeks = 8,
): Promise<{ weekStart: LocalDate; completed: number; planned: number }[]> {
  const result: { weekStart: LocalDate; completed: number; planned: number }[] = [];
  let weekStart = addDays(currentWeekStart(), -7 * (weeks - 1));
  for (let index = 0; index < weeks; index += 1) {
    const weekEnd = addDays(weekStart, 6);
    const [completed, planned] = await Promise.all([
      countCompletedSessions(userId, weekStart, weekEnd),
      countPlannedSessions(userId, weekStart, weekEnd),
    ]);
    result.push({ weekStart, completed, planned });
    weekStart = addDays(weekStart, 7);
  }
  return result;
}

/** Totals over a range, used by the summary blocks in reports. */
export async function getRangeTotals(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<{
  setCount: number;
  totalReps: number;
  volumeKg: number;
  strengthCalories: number;
  totalRestSeconds: number;
  exerciseCount: number;
  durationSeconds: number;
}> {
  const row = await first<{
    set_count: number;
    total_reps: number | null;
    volume: number | null;
    calories: number | null;
    rest: number | null;
    exercise_count: number | null;
  }>(
    `SELECT COUNT(*) as set_count,
            SUM(reps) as total_reps,
            SUM(effective_load_kg * reps) as volume,
            SUM(estimated_calories) as calories,
            SUM(COALESCE(rest_before_seconds, 0)) as rest,
            COUNT(DISTINCT exercise_id) as exercise_count
       FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL AND workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );

  const duration = await first<{ total: number | null }>(
    `SELECT SUM(
              CAST((julianday(completed_at) - julianday(started_at)) * 86400 AS INTEGER)
            ) as total
       FROM workout_sessions
      WHERE user_id = ? AND deleted_at IS NULL
        AND completed_at IS NOT NULL
        AND workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );

  return {
    setCount: row?.set_count ?? 0,
    totalReps: row?.total_reps ?? 0,
    volumeKg: Math.round(row?.volume ?? 0),
    strengthCalories: Math.round((row?.calories ?? 0) * 10) / 10,
    totalRestSeconds: row?.rest ?? 0,
    exerciseCount: row?.exercise_count ?? 0,
    durationSeconds: Math.max(0, duration?.total ?? 0),
  };
}

/** Body weight used for calorie maths, falling back to null when unknown. */
export async function currentBodyWeight(userId: UUID): Promise<number | null> {
  return getCurrentBodyWeightKg(userId);
}
