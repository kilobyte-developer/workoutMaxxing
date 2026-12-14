/**
 * Turning a step count into a distance, when nothing measured one.
 *
 * This is an estimate and the app says so wherever it is shown. It exists
 * because a step count on its own cannot be fed to the calorie model — that
 * model works from speed, and speed needs a distance.
 *
 * ### Why the numbers below are constants rather than a calculation
 *
 * The usual formula is stride ≈ 0.415 × height, which the app cannot use: it
 * has never asked for the user's height and adding a required field to make an
 * estimate slightly better is a poor trade. What it does know is the activity
 * the user selected for the segment, and activity moves stride far more than
 * height does — the gap between a walk and a run is roughly double, where the
 * gap between a short and a tall adult walking is perhaps fifteen per cent.
 *
 * So these are mid-range adult stride lengths per activity, and the resulting
 * distance should be read as "about right", not as a measurement. Any source
 * that reports a real distance overrides this entirely.
 */

import type { CardioActivity } from '@/types';

/**
 * Mid-range adult stride length in metres, by activity.
 *
 * Walking and running strides are well characterised; jogging sits between and
 * is the least precise of the three, which is also the activity where users
 * are most likely to have a real distance from a provider anyway.
 */
export const STRIDE_METRES: Record<CardioActivity, number> = {
  walking: 0.72,
  jogging: 1.05,
  running: 1.35,
};

/**
 * Derive a distance from a step count.
 *
 * Returns metres. A zero or negative step count yields 0 rather than null,
 * because "you took no steps" is a real answer and the caller should be able
 * to add it to a total without a guard.
 */
export function estimateDistanceMeters(steps: number, activity: CardioActivity): number {
  if (!Number.isFinite(steps) || steps <= 0) return 0;
  return steps * STRIDE_METRES[activity];
}

/**
 * Derive a step count from a distance.
 *
 * The inverse of the above, for the case where a provider measured a distance
 * but reported no steps — a GPS-based run, typically. Rounded, because a
 * fractional step is meaningless.
 */
export function estimateStepsFromMeters(meters: number, activity: CardioActivity): number {
  if (!Number.isFinite(meters) || meters <= 0) return 0;
  return Math.round(meters / STRIDE_METRES[activity]);
}
