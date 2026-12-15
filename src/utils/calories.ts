/**
 * Calorie estimation.
 *
 * ## Why MET and not a weight x reps formula
 *
 * Mechanical work (load x distance) cannot be converted to metabolic cost
 * without knowing bar path, tempo and movement efficiency, so a
 * weight-and-reps-only number is not defensible. Instead every estimate here
 * uses the standard ACSM metabolic equation driven by MET values from the
 * Compendium of Physical Activities:
 *
 *     kcal/min = MET x 3.5 x bodyWeightKg / 200
 *
 * ## Two deliberate conservative choices
 *
 * 1. **Net, not gross.** 1 MET is resting metabolism, which the user burns
 *    whether or not they train. Every figure here subtracts it
 *    (`MET - 1`), so the number means "extra energy spent on this activity".
 *    That is a smaller, more honest number than most apps display.
 * 2. **Work time only.** Strength estimates count time under load, never rest
 *    periods. Cardio is estimated per segment from its own duration.
 *
 * Because strength sets and cardio segments cover disjoint spans of time and
 * are summed separately, the daily total cannot double-count the same
 * activity.
 *
 * Everything produced here is an approximation and is always surfaced with a
 * `~` prefix in the UI. It is never presented as a measurement.
 */

import type {
  CardioActivity,
  CardioEnvironment,
  CardioSegmentDraft,
  CardioTotals,
  Exercise,
  LoadType,
} from '@/types';

/** Used only when the user has not recorded a body weight yet. */
export const DEFAULT_BODY_WEIGHT_KG = 70;

/** Resting metabolic baseline that every estimate subtracts. */
const RESTING_MET = 1;

/**
 * Core ACSM equation, net of resting metabolism.
 * Returns 0 rather than a negative number for sub-resting MET values.
 */
export function netCaloriesFromMet(
  met: number,
  bodyWeightKg: number,
  durationSeconds: number,
): number {
  if (durationSeconds <= 0 || bodyWeightKg <= 0) return 0;
  const netMet = Math.max(0, met - RESTING_MET);
  const minutes = durationSeconds / 60;
  return (netMet * 3.5 * bodyWeightKg * minutes) / 200;
}

/* ------------------------------------------------------------------ */
/* Strength training                                                   */
/* ------------------------------------------------------------------ */

/** Documented tempo assumption: ~3s per rep (concentric + eccentric). */
export const ASSUMED_SECONDS_PER_REP = 3;
const MIN_ESTIMATED_SET_SECONDS = 8;
const MAX_ESTIMATED_SET_SECONDS = 180;

/**
 * Time under load for a set. Prefers the measured duration; otherwise derives
 * it from rep count at the documented tempo. For isometric holds the `reps`
 * field already carries seconds.
 */
export function estimateSetDurationSeconds(
  reps: number,
  loadType: LoadType,
  measuredSeconds?: number | null,
): number {
  if (measuredSeconds != null && measuredSeconds > 0) {
    return Math.min(measuredSeconds, 60 * 60);
  }
  if (loadType === 'isometric') {
    return Math.max(1, Math.min(reps, MAX_ESTIMATED_SET_SECONDS));
  }
  const raw = Math.max(0, reps) * ASSUMED_SECONDS_PER_REP;
  return Math.min(Math.max(raw, MIN_ESTIMATED_SET_SECONDS), MAX_ESTIMATED_SET_SECONDS);
}

export interface StrengthSetCalorieInput {
  exercise: Pick<Exercise, 'met' | 'loadType'>;
  reps: number;
  bodyWeightKg: number;
  /** Measured time under load, when the UI captured it. */
  measuredSeconds?: number | null;
}

export interface StrengthSetCalorieResult {
  calories: number;
  durationSeconds: number;
  met: number;
  /** True when the duration was assumed rather than measured. */
  durationEstimated: boolean;
}

/** Conservative calorie estimate for a single logged set. */
export function estimateStrengthSetCalories(
  input: StrengthSetCalorieInput,
): StrengthSetCalorieResult {
  const { exercise, reps, bodyWeightKg, measuredSeconds } = input;
  const durationEstimated = !(measuredSeconds != null && measuredSeconds > 0);
  const durationSeconds = estimateSetDurationSeconds(
    reps,
    exercise.loadType,
    measuredSeconds,
  );
  const weight = bodyWeightKg > 0 ? bodyWeightKg : DEFAULT_BODY_WEIGHT_KG;
  return {
    calories: round1(netCaloriesFromMet(exercise.met, weight, durationSeconds)),
    durationSeconds,
    met: exercise.met,
    durationEstimated,
  };
}

/* ------------------------------------------------------------------ */
/* Cardio                                                             */
/* ------------------------------------------------------------------ */

/**
 * Speed (km/h) -> MET, from the 2011 Compendium of Physical Activities
 * walking (code 17190-17200) and running (code 12029-12150) entries.
 * Values between table rows are linearly interpolated; outside the table the
 * nearest endpoint is used, so an implausible speed cannot inflate a figure
 * without bound.
 */
const MET_BY_SPEED: Record<CardioActivity, [speedKmh: number, met: number][]> = {
  walking: [
    [3.2, 2.8],
    [4.0, 3.0],
    [4.8, 3.5],
    [5.5, 3.6],
    [6.4, 5.0],
    [7.2, 7.0],
  ],
  jogging: [
    [6.4, 6.0],
    [8.0, 8.3],
    [9.7, 9.8],
  ],
  running: [
    [8.0, 8.3],
    [9.7, 9.8],
    [10.8, 10.5],
    [11.3, 11.0],
    [12.1, 11.8],
    [12.9, 11.8],
    [13.8, 12.3],
    [14.5, 12.8],
    [16.1, 14.5],
  ],
};

/**
 * MET used when no distance was recorded, so no speed can be derived.
 * Each is the Compendium's "general" entry for that activity.
 */
const DEFAULT_MET: Record<CardioActivity, number> = {
  walking: 3.5, // walking, 3.0 mph, level, moderate pace
  jogging: 7.0, // jogging, general
  running: 9.8, // running, 6 mph (10 min/mile)
};

export function speedKmh(distanceKm: number | null, durationSeconds: number): number | null {
  if (distanceKm == null || distanceKm <= 0 || durationSeconds <= 0) return null;
  return distanceKm / (durationSeconds / 3600);
}

/**
 * MET for a cardio segment.
 *
 * `environment` is recorded for the user's own history but does not change the
 * estimate: the Compendium does not separate treadmill from level outdoor
 * walking/running at a matched speed, and inventing a correction factor would
 * add false precision.
 */
export function metForCardio(
  activity: CardioActivity,
  _environment: CardioEnvironment,
  speed: number | null,
): number {
  if (speed == null || !Number.isFinite(speed) || speed <= 0) {
    return DEFAULT_MET[activity];
  }
  const table = MET_BY_SPEED[activity];
  const first = table[0];
  const last = table[table.length - 1];
  if (!first || !last) return DEFAULT_MET[activity];
  if (speed <= first[0]) return first[1];
  if (speed >= last[0]) return last[1];

  for (let i = 1; i < table.length; i += 1) {
    const prev = table[i - 1];
    const next = table[i];
    if (!prev || !next) break;
    if (speed <= next[0]) {
      const span = next[0] - prev[0];
      const ratio = span === 0 ? 0 : (speed - prev[0]) / span;
      return prev[1] + ratio * (next[1] - prev[1]);
    }
  }
  return DEFAULT_MET[activity];
}

export interface CardioSegmentEstimate {
  calories: number;
  met: number;
  speedKmh: number | null;
  /** Minutes per km, meaningful only when a distance was recorded. */
  paceMinPerKm: number | null;
}

/** Estimate one cardio segment entirely on its own duration and distance. */
export function estimateCardioSegment(
  segment: Pick<
    CardioSegmentDraft,
    'activity_type' | 'environment' | 'duration_seconds' | 'distance_km'
  >,
  bodyWeightKg: number,
): CardioSegmentEstimate {
  const speed = speedKmh(segment.distance_km, segment.duration_seconds);
  const met = metForCardio(segment.activity_type, segment.environment, speed);
  const weight = bodyWeightKg > 0 ? bodyWeightKg : DEFAULT_BODY_WEIGHT_KG;
  return {
    calories: round1(netCaloriesFromMet(met, weight, segment.duration_seconds)),
    met: round1(met),
    speedKmh: speed == null ? null : round1(speed),
    // Unrounded: `formatPace` rounds to whole seconds. Rounding here to a
    // tenth of a minute would move the shown pace in 6-second steps
    // (8.333 min -> 8.3 -> "8:18" instead of "8:20").
    paceMinPerKm: speed == null || speed <= 0 ? null : 60 / speed,
  };
}

const emptyActivityTotals = () => ({ durationSeconds: 0, distanceKm: 0, calories: 0 });

/**
 * Sum a cardio session from its segments.
 *
 * The session total is the sum of the per-segment estimates and nothing else,
 * so a 30-minute session split into walk/jog/walk is never re-estimated as a
 * single generic 30-minute activity.
 */
export function sumCardioSegments(
  segments: {
    activity_type: CardioActivity;
    environment: CardioEnvironment;
    duration_seconds: number;
    distance_km: number | null;
    /** Use a stored estimate when present so totals match what was saved. */
    estimated_calories?: number;
  }[],
  bodyWeightKg: number,
): CardioTotals {
  const byActivity: Record<CardioActivity, ReturnType<typeof emptyActivityTotals>> = {
    walking: emptyActivityTotals(),
    jogging: emptyActivityTotals(),
    running: emptyActivityTotals(),
  };

  let durationSeconds = 0;
  let distanceKm = 0;
  let calories = 0;

  for (const segment of segments) {
    const perSegment =
      segment.estimated_calories != null && segment.estimated_calories > 0
        ? segment.estimated_calories
        : estimateCardioSegment(segment, bodyWeightKg).calories;

    const bucket = byActivity[segment.activity_type];
    bucket.durationSeconds += segment.duration_seconds;
    bucket.distanceKm += segment.distance_km ?? 0;
    bucket.calories = round1(bucket.calories + perSegment);

    durationSeconds += segment.duration_seconds;
    distanceKm += segment.distance_km ?? 0;
    calories += perSegment;
  }

  return {
    durationSeconds,
    distanceKm: round2(distanceKm),
    calories: round1(calories),
    byActivity,
  };
}

/* ------------------------------------------------------------------ */

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** `~2.1 kcal` — the approximation marker is part of the format, not optional. */
export function formatCalories(value: number): string {
  if (value < 10) return `~${value.toFixed(1)} kcal`;
  return `~${Math.round(value)} kcal`;
}
