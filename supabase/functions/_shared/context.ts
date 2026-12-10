/**
 * Training context assembly.
 *
 * Reads the signed-in user's own records through the RLS-scoped client and
 * reduces them to the compact, deterministic summary the model is given.
 *
 * ## What is deliberately *not* sent
 *
 * Email address, avatar URL, community visibility and the sharing switches.
 * None of them help analyse training, so none of them are included. What is
 * sent is training data plus the two body metrics the user explicitly records
 * for this purpose (weight, optional body fat).
 *
 * ## What is sent
 *
 * Per the spec: previous workouts, exercises performed, previous weights / reps
 * / sets, total working sets per muscle group, last training date per muscle
 * group, rest duration between sets, recent workout frequency, recent personal
 * records, recorded sleep, body-weight and body-fat trend, and the plan under
 * evaluation.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { metaFor, type ExerciseMeta } from './exerciseMeta.ts';

/** Weight a set carries toward a muscle group it works indirectly. */
const INDIRECT_SET_WEIGHT = 0.5;

export interface SetRow {
  exercise_id: string;
  workout_date: string;
  set_number: number;
  weight_kg: number;
  effective_load_kg: number;
  reps: number;
  rest_before_seconds: number | null;
  is_pr: boolean;
}

export interface MuscleGroupSummary {
  muscleGroup: string;
  setsLast7Days: number;
  setsLast28Days: number;
  volumeKgLast7Days: number;
  lastTrainedDate: string | null;
  daysSinceLastTrained: number | null;
}

export interface ExerciseSummary {
  exerciseId: string;
  name: string;
  primaryMuscleGroup: string;
  movementPattern: string;
  sessions: number;
  sets: number;
  topWeightKg: number;
  averageReps: number;
  lastPerformedDate: string | null;
  averageRestSeconds: number | null;
}

export interface TrainingContext {
  today: string;
  rangeStart: string;
  weightUnit: string;
  timezone: string;
  bodyWeightKg: number | null;
  bodyWeightTrend: { weekStart: string; weightKg: number; bodyFatPercentage: number | null }[];
  sessionsLast7Days: number;
  sessionsLast28Days: number;
  setsLast7Days: number;
  setsLast28Days: number;
  averageRestSeconds: number | null;
  sleep: { date: string; minutes: number }[];
  averageSleepMinutesLast7Days: number | null;
  cardioLast7Days: { activity: string; minutes: number; distanceKm: number }[];
  muscleGroups: MuscleGroupSummary[];
  exercises: ExerciseSummary[];
  recentPRs: {
    exercise: string;
    kind: string;
    value: number;
    previousValue: number | null;
    date: string;
  }[];
  /** Deterministic recovery read-out, so the model does not invent one. */
  recovery: { label: string; score: number; reasons: string[] };
}

/* ------------------------------------------------------------------ */
/* Date helpers (UTC-safe: all inputs are already `date` strings)      */
/* ------------------------------------------------------------------ */

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return isoDate(base);
}

export function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

const round = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/* ------------------------------------------------------------------ */
/* Builder                                                             */
/* ------------------------------------------------------------------ */

export async function buildTrainingContext(
  db: SupabaseClient,
  userId: string,
  options: { today?: string; lookbackDays?: number } = {},
): Promise<TrainingContext> {
  const today = options.today ?? isoDate(new Date());
  const lookbackDays = options.lookbackDays ?? 56;
  const rangeStart = shiftDays(today, -lookbackDays);
  const sevenDaysAgo = shiftDays(today, -6);
  const twentyEightDaysAgo = shiftDays(today, -27);

  const [profileResult, checkinsResult, setsResult, sessionsResult, sleepResult, prsResult, cardioResult, customResult] =
    await Promise.all([
      db
        .from('profiles')
        .select('weight_unit, timezone')
        .eq('id', userId)
        .maybeSingle(),
      db
        .from('weekly_checkins')
        .select('week_start_date, weight_kg, body_fat_percentage')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('week_start_date', shiftDays(today, -180))
        .order('week_start_date', { ascending: true }),
      db
        .from('workout_sets')
        .select(
          'exercise_id, workout_date, set_number, weight_kg, effective_load_kg, reps, rest_before_seconds, is_pr',
        )
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', rangeStart)
        .lte('workout_date', today)
        .order('workout_date', { ascending: true })
        .limit(4000),
      db
        .from('workout_sessions')
        .select('workout_date, completion_status')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .neq('completion_status', 'abandoned')
        .gte('workout_date', rangeStart)
        .lte('workout_date', today),
      db
        .from('sleep_logs')
        .select('workout_date, duration_minutes')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', twentyEightDaysAgo)
        .lte('workout_date', today)
        .order('workout_date', { ascending: true }),
      db
        .from('personal_records')
        .select('exercise_name_snapshot, kind, value, previous_value, workout_date')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', twentyEightDaysAgo)
        .order('workout_date', { ascending: false })
        .limit(20),
      db
        .from('cardio_segments')
        .select('activity_type, duration_seconds, distance_km, cardio_sessions!inner(workout_date)')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('cardio_sessions.workout_date', sevenDaysAgo),
      db
        .from('custom_exercises')
        .select('id, name, primary_muscle_group, muscle_groups')
        .eq('user_id', userId)
        .is('deleted_at', null),
    ]);

  const profile = (profileResult.data ?? null) as
    | { weight_unit: string; timezone: string }
    | null;

  const checkins = (checkinsResult.data ?? []) as {
    week_start_date: string;
    weight_kg: number;
    body_fat_percentage: number | null;
  }[];

  const sets = (setsResult.data ?? []) as SetRow[];
  const sessions = (sessionsResult.data ?? []) as { workout_date: string }[];
  const sleep = (sleepResult.data ?? []) as { workout_date: string; duration_minutes: number }[];
  const prs = (prsResult.data ?? []) as {
    exercise_name_snapshot: string;
    kind: string;
    value: number;
    previous_value: number | null;
    workout_date: string;
  }[];

  // Custom exercises let the summary name and group them properly instead of
  // showing a raw uuid.
  const customMeta = new Map<string, ExerciseMeta>();
  for (const row of (customResult.data ?? []) as {
    id: string;
    name: string;
    primary_muscle_group: string;
    muscle_groups: unknown;
  }[]) {
    customMeta.set(row.id, {
      name: row.name,
      primary: row.primary_muscle_group,
      groups: Array.isArray(row.muscle_groups)
        ? (row.muscle_groups as string[])
        : [row.primary_muscle_group],
      category: 'custom',
      equipment: 'custom',
    });
  }

  const resolve = (exerciseId: string): ExerciseMeta =>
    customMeta.get(exerciseId) ?? metaFor(exerciseId);

  /* --- Muscle groups ------------------------------------------- */
  const groupSets7 = new Map<string, number>();
  const groupSets28 = new Map<string, number>();
  const groupVolume7 = new Map<string, number>();
  const groupLastTrained = new Map<string, string>();

  /* --- Exercises ----------------------------------------------- */
  interface ExerciseAccumulator {
    meta: ExerciseMeta;
    dates: Set<string>;
    sets: number;
    topWeight: number;
    totalReps: number;
    restTotal: number;
    restCount: number;
    lastDate: string | null;
  }
  const exerciseAcc = new Map<string, ExerciseAccumulator>();

  let restTotal = 0;
  let restCount = 0;
  let setsLast7 = 0;
  let setsLast28 = 0;

  for (const set of sets) {
    const meta = resolve(set.exercise_id);
    const groups = meta.groups.length > 0 ? meta.groups : [meta.primary];
    const inLast7 = set.workout_date >= sevenDaysAgo;
    const inLast28 = set.workout_date >= twentyEightDaysAgo;

    if (inLast7) setsLast7 += 1;
    if (inLast28) setsLast28 += 1;

    for (const group of groups) {
      const weight = group === meta.primary ? 1 : INDIRECT_SET_WEIGHT;
      if (inLast7) {
        groupSets7.set(group, (groupSets7.get(group) ?? 0) + weight);
        groupVolume7.set(
          group,
          (groupVolume7.get(group) ?? 0) + set.effective_load_kg * set.reps * weight,
        );
      }
      if (inLast28) {
        groupSets28.set(group, (groupSets28.get(group) ?? 0) + weight);
      }
      const last = groupLastTrained.get(group);
      if (!last || set.workout_date > last) groupLastTrained.set(group, set.workout_date);
    }

    let accumulator = exerciseAcc.get(set.exercise_id);
    if (!accumulator) {
      accumulator = {
        meta,
        dates: new Set<string>(),
        sets: 0,
        topWeight: 0,
        totalReps: 0,
        restTotal: 0,
        restCount: 0,
        lastDate: null,
      };
      exerciseAcc.set(set.exercise_id, accumulator);
    }
    accumulator.dates.add(set.workout_date);
    accumulator.sets += 1;
    accumulator.topWeight = Math.max(accumulator.topWeight, set.weight_kg);
    accumulator.totalReps += set.reps;
    if (set.rest_before_seconds != null) {
      accumulator.restTotal += set.rest_before_seconds;
      accumulator.restCount += 1;
      restTotal += set.rest_before_seconds;
      restCount += 1;
    }
    if (!accumulator.lastDate || set.workout_date > accumulator.lastDate) {
      accumulator.lastDate = set.workout_date;
    }
  }

  const muscleGroups: MuscleGroupSummary[] = [
    ...new Set([...groupSets28.keys(), ...groupLastTrained.keys()]),
  ]
    .filter((group) => group !== 'unknown')
    .map((group) => {
      const lastTrained = groupLastTrained.get(group) ?? null;
      return {
        muscleGroup: group,
        setsLast7Days: Math.round(groupSets7.get(group) ?? 0),
        setsLast28Days: Math.round(groupSets28.get(group) ?? 0),
        volumeKgLast7Days: Math.round(groupVolume7.get(group) ?? 0),
        lastTrainedDate: lastTrained,
        daysSinceLastTrained: lastTrained ? daysBetween(lastTrained, today) : null,
      };
    })
    .sort((a, b) => b.setsLast7Days - a.setsLast7Days);

  const exercises: ExerciseSummary[] = [...exerciseAcc.entries()]
    .map(([exerciseId, accumulator]) => ({
      exerciseId,
      name: accumulator.meta.name,
      primaryMuscleGroup: accumulator.meta.primary,
      movementPattern: accumulator.meta.category,
      sessions: accumulator.dates.size,
      sets: accumulator.sets,
      topWeightKg: round(accumulator.topWeight),
      averageReps: accumulator.sets > 0 ? round(accumulator.totalReps / accumulator.sets) : 0,
      lastPerformedDate: accumulator.lastDate,
      averageRestSeconds:
        accumulator.restCount > 0 ? Math.round(accumulator.restTotal / accumulator.restCount) : null,
    }))
    .sort((a, b) => b.sets - a.sets)
    .slice(0, 40);

  /* --- Sessions, sleep, cardio --------------------------------- */
  const sessionDates = new Set(sessions.map((session) => session.workout_date));
  const sessionsLast7 = [...sessionDates].filter((date) => date >= sevenDaysAgo).length;
  const sessionsLast28 = [...sessionDates].filter((date) => date >= twentyEightDaysAgo).length;

  const sleepLast7 = sleep.filter((entry) => entry.workout_date >= sevenDaysAgo);
  const averageSleep =
    sleepLast7.length > 0
      ? Math.round(
          sleepLast7.reduce((sum, entry) => sum + entry.duration_minutes, 0) / sleepLast7.length,
        )
      : null;

  const cardioByActivity = new Map<string, { minutes: number; distanceKm: number }>();
  for (const row of (cardioResult.data ?? []) as {
    activity_type: string;
    duration_seconds: number;
    distance_km: number | null;
  }[]) {
    const bucket = cardioByActivity.get(row.activity_type) ?? { minutes: 0, distanceKm: 0 };
    bucket.minutes += row.duration_seconds / 60;
    bucket.distanceKm += row.distance_km ?? 0;
    cardioByActivity.set(row.activity_type, bucket);
  }

  const bodyWeightTrend = checkins.map((checkin) => ({
    weekStart: checkin.week_start_date,
    weightKg: Number(checkin.weight_kg),
    bodyFatPercentage:
      checkin.body_fat_percentage == null ? null : Number(checkin.body_fat_percentage),
  }));

  const recovery = computeRecovery({
    sessionsLast7Days: sessionsLast7,
    setsLast7Days: setsLast7,
    averageSleepMinutes: averageSleep,
    sleepNights: sleepLast7.length,
    muscleGroups,
  });

  return {
    today,
    rangeStart,
    weightUnit: profile?.weight_unit ?? 'kg',
    timezone: profile?.timezone ?? 'UTC',
    bodyWeightKg:
      bodyWeightTrend.length > 0 ? bodyWeightTrend[bodyWeightTrend.length - 1]!.weightKg : null,
    bodyWeightTrend,
    sessionsLast7Days: sessionsLast7,
    sessionsLast28Days: sessionsLast28,
    setsLast7Days: setsLast7,
    setsLast28Days: setsLast28,
    averageRestSeconds: restCount > 0 ? Math.round(restTotal / restCount) : null,
    sleep: sleep.map((entry) => ({ date: entry.workout_date, minutes: entry.duration_minutes })),
    averageSleepMinutesLast7Days: averageSleep,
    cardioLast7Days: [...cardioByActivity.entries()].map(([activity, bucket]) => ({
      activity,
      minutes: Math.round(bucket.minutes),
      distanceKm: round(bucket.distanceKm, 2),
    })),
    muscleGroups,
    exercises,
    recentPRs: prs.map((pr) => ({
      exercise: pr.exercise_name_snapshot,
      kind: pr.kind,
      value: Number(pr.value),
      previousValue: pr.previous_value == null ? null : Number(pr.previous_value),
      date: pr.workout_date,
    })),
    recovery,
  };
}

/**
 * Same deterministic recovery model the app uses, duplicated here so the model
 * is given the *computed* label rather than being asked to invent one. Kept
 * intentionally simple and in step with `src/utils/fatigue.ts`.
 */
function computeRecovery(input: {
  sessionsLast7Days: number;
  setsLast7Days: number;
  averageSleepMinutes: number | null;
  sleepNights: number;
  muscleGroups: MuscleGroupSummary[];
}): { label: string; score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 100;

  if (input.averageSleepMinutes == null || input.sleepNights === 0) {
    reasons.push('No sleep recorded in the last 7 days; sleep is excluded from this score.');
  } else if (input.averageSleepMinutes < 360) {
    score -= 22;
    reasons.push(
      `Average sleep ${Math.round(input.averageSleepMinutes)} minutes over ${input.sleepNights} recorded nights, below 6h.`,
    );
  } else if (input.averageSleepMinutes < 420) {
    score -= 10;
    reasons.push(
      `Average sleep ${Math.round(input.averageSleepMinutes)} minutes over ${input.sleepNights} recorded nights, below 7h.`,
    );
  } else if (input.averageSleepMinutes >= 480) {
    score += 5;
    reasons.push(`Average sleep ${Math.round(input.averageSleepMinutes)} minutes, at or above 8h.`);
  }

  if (input.sessionsLast7Days >= 7) {
    score -= 16;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days with no full rest day.`);
  } else if (input.sessionsLast7Days >= 6) {
    score -= 8;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days.`);
  }

  if (input.setsLast7Days >= 120) {
    score -= 16;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days, a high weekly workload.`);
  } else if (input.setsLast7Days >= 90) {
    score -= 8;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days.`);
  }

  const crowded = input.muscleGroups.filter(
    (group) =>
      group.daysSinceLastTrained != null &&
      group.daysSinceLastTrained <= 1 &&
      group.setsLast7Days >= 12,
  );
  if (crowded.length > 0) {
    score -= Math.min(20, crowded.length * 10);
    for (const group of crowded) {
      reasons.push(
        `${group.muscleGroup} trained ${group.daysSinceLastTrained === 0 ? 'today' : 'yesterday'} and already at ${group.setsLast7Days} sets this week.`,
      );
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const label =
    clamped >= 75
      ? 'well_recovered'
      : clamped >= 50
        ? 'moderate_fatigue'
        : 'recovery_may_be_insufficient';

  return { label, score: clamped, reasons };
}
