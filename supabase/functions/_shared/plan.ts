/**
 * The plan under review: accepting it, and falling back to the stored one.
 *
 * Both plan-reviewing functions take the plan from the request body, because a
 * week planned offline may not have reached Postgres yet and the user should
 * still be able to ask for a review the moment they reconnect. That is input to
 * analyse, not a claim about identity — the user id always comes from the
 * verified JWT, and the fallback reads through the same RLS-scoped client, so a
 * caller can only ever get their own plan back.
 *
 * Everything from the body is clamped to sane bounds here rather than trusted:
 * the numbers end up inside a prompt, and a request claiming 10,000 sets would
 * otherwise spend the whole token budget describing itself.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { PlanPayload } from './prompts.ts';

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Validate and trim a client-supplied plan. Returns null when unusable. */
export function sanitisePlan(input: unknown, weekStartDate: string): PlanPayload | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.days)) return null;

  const days: PlanPayload['days'] = [];
  for (const entry of raw.days.slice(0, 7)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const day = entry as Record<string, unknown>;
    const date = typeof day.date === 'string' && ISO_DATE.test(day.date) ? day.date : null;
    if (!date) continue;

    const exercises: PlanPayload['days'][number]['exercises'] = [];
    for (const item of Array.isArray(day.exercises) ? day.exercises.slice(0, 20) : []) {
      if (typeof item !== 'object' || item === null) continue;
      const exercise = item as Record<string, unknown>;
      const exerciseId = typeof exercise.exerciseId === 'string' ? exercise.exerciseId : null;
      if (!exerciseId) continue;
      exercises.push({
        exerciseId,
        name: typeof exercise.name === 'string' ? exercise.name : exerciseId,
        targetSets: clampInt(exercise.targetSets, 1, 30, 3),
        targetRepsMin: clampInt(exercise.targetRepsMin, 1, 600, 8),
        targetRepsMax: clampInt(exercise.targetRepsMax, 1, 600, 12),
        targetRestSeconds: clampInt(exercise.targetRestSeconds, 0, 3600, 90),
      });
    }

    days.push({
      date,
      isRestDay: day.isRestDay === true,
      muscleGroups: Array.isArray(day.muscleGroups)
        ? day.muscleGroups.filter((group): group is string => typeof group === 'string').slice(0, 2)
        : [],
      exercises,
    });
  }

  if (days.length === 0) return null;
  return { weekStartDate, days };
}

/** Read the plan from Postgres when the client did not send one. */
export async function loadStoredPlan(
  db: SupabaseClient,
  userId: string,
  weekStartDate: string,
): Promise<PlanPayload | null> {
  const { data: planRow } = await db
    .from('workout_plans')
    .select('id')
    .eq('user_id', userId)
    .eq('week_start_date', weekStartDate)
    .is('deleted_at', null)
    .maybeSingle();

  const planId = (planRow as { id?: string } | null)?.id;
  if (!planId) return null;

  const { data: dayRows } = await db
    .from('plan_days')
    .select('id, workout_date, is_rest_day, muscle_groups')
    .eq('plan_id', planId)
    .is('deleted_at', null)
    .order('workout_date', { ascending: true });

  const days = (dayRows ?? []) as {
    id: string;
    workout_date: string;
    is_rest_day: boolean;
    muscle_groups: unknown;
  }[];
  if (days.length === 0) return null;

  const { data: exerciseRows } = await db
    .from('planned_exercises')
    .select(
      'plan_day_id, exercise_id, exercise_name_snapshot, target_sets, target_reps_min, target_reps_max, target_rest_seconds, sort_order',
    )
    .in('plan_day_id', days.map((day) => day.id))
    .is('deleted_at', null)
    .order('sort_order', { ascending: true });

  const byDay = new Map<string, PlanPayload['days'][number]['exercises']>();
  for (const row of (exerciseRows ?? []) as {
    plan_day_id: string;
    exercise_id: string;
    exercise_name_snapshot: string;
    target_sets: number;
    target_reps_min: number;
    target_reps_max: number;
    target_rest_seconds: number;
  }[]) {
    const list = byDay.get(row.plan_day_id) ?? [];
    list.push({
      exerciseId: row.exercise_id,
      name: row.exercise_name_snapshot,
      targetSets: row.target_sets,
      targetRepsMin: row.target_reps_min,
      targetRepsMax: row.target_reps_max,
      targetRestSeconds: row.target_rest_seconds,
    });
    byDay.set(row.plan_day_id, list);
  }

  return {
    weekStartDate,
    days: days.map((day) => ({
      date: day.workout_date,
      isRestDay: day.is_rest_day,
      muscleGroups: Array.isArray(day.muscle_groups) ? (day.muscle_groups as string[]) : [],
      exercises: byDay.get(day.id) ?? [],
    })),
  };
}

/**
 * Drop suggestions that point at something not in the plan.
 *
 * The client would reject these anyway — `applySuggestion` validates its own
 * preconditions — but it would do so *after* showing the user a card they can
 * tap. Filtering here means an unapplicable suggestion is never offered.
 */
export function keepApplicableSuggestions<
  T extends {
    action: string;
    targetDate: string | null;
    targetExerciseId: string | null;
  },
>(suggestions: T[], plan: PlanPayload): T[] {
  const planDates = new Set(plan.days.map((day) => day.date));
  const plannedExerciseIds = new Set(
    plan.days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseId)),
  );

  return suggestions.filter((suggestion) => {
    if (suggestion.targetDate && !planDates.has(suggestion.targetDate)) return false;
    if (
      (suggestion.action === 'remove_exercise' || suggestion.action === 'replace_exercise') &&
      (!suggestion.targetExerciseId || !plannedExerciseIds.has(suggestion.targetExerciseId))
    ) {
      return false;
    }
    return true;
  });
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}
