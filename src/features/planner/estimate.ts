/**
 * Planned-session estimates for the UI.
 *
 * The dashboard hero and the workout overview want to say how long today's
 * session should take *before* a single set exists. That number has to come
 * from somewhere defensible, so this module derives it from the plan's own
 * targets using the app's existing tempo assumption
 * (`estimateSetDurationSeconds`, ~3s per rep) rather than inventing a figure.
 *
 * Nothing here is persisted, synced or fed back into any calculation — it is
 * display only, and every surface that shows it labels it as an estimate.
 *
 * Deliberately **not** estimated: calories. A calorie figure needs the load
 * that was actually lifted, which does not exist until sets are logged, so the
 * UI shows real `strengthCalories` from the session totals once there is a
 * session and shows nothing before that.
 */

import type { PlanDayDetail, PlannedExercise } from '@/types';
import { estimateSetDurationSeconds } from '@/utils/calories';
import { exerciseOrFallback } from '@/data/exerciseCatalog';

export interface PlannedSessionEstimate {
  /** Number of exercises in the day. */
  exerciseCount: number;
  /** Total target sets across every exercise. */
  setCount: number;
  /** Rough wall-clock seconds: time under load plus the planned rests. */
  durationSeconds: number;
}

const EMPTY: PlannedSessionEstimate = {
  exerciseCount: 0,
  setCount: 0,
  durationSeconds: 0,
};

/** Time under load plus rest for one planned exercise, in seconds. */
function estimateExerciseSeconds(entry: PlannedExercise): number {
  const exercise = exerciseOrFallback(entry.exercise_id, entry.exercise_name_snapshot);

  // Midpoint of the planned rep range — the honest centre of the target.
  const reps = Math.round((entry.target_reps_min + entry.target_reps_max) / 2);
  const perSet = estimateSetDurationSeconds(reps, exercise.loadType);

  const sets = Math.max(0, entry.target_sets);
  if (sets === 0) return 0;

  // One fewer rest than sets: nobody rests after the final set of the session's
  // last exercise, and over a whole session that difference is minutes.
  return sets * perSet + (sets - 1) * Math.max(0, entry.target_rest_seconds);
}

/**
 * Estimate a planned day. Returns zeroes for a rest day or an empty plan, so
 * callers can branch on `exerciseCount` rather than null-checking.
 */
export function estimatePlannedSession(
  detail: PlanDayDetail | null,
): PlannedSessionEstimate {
  if (!detail || detail.day.is_rest_day || detail.exercises.length === 0) return EMPTY;

  let durationSeconds = 0;
  let setCount = 0;

  for (const entry of detail.exercises) {
    durationSeconds += estimateExerciseSeconds(entry);
    setCount += Math.max(0, entry.target_sets);
  }

  // Transitions between exercises: finding a bench, loading a bar. Charged once
  // per changeover, not per exercise.
  const changeovers = Math.max(0, detail.exercises.length - 1);
  durationSeconds += changeovers * 60;

  return {
    exerciseCount: detail.exercises.length,
    setCount,
    durationSeconds: Math.round(durationSeconds),
  };
}

/**
 * The day's focus as a title: `Chest + Triceps`.
 *
 * Returns null when the day has no muscle groups chosen, so callers fall back
 * to their own copy rather than rendering an empty heading.
 */
export function focusTitle(labels: string[]): string | null {
  if (labels.length === 0) return null;
  return labels.join(' + ');
}
