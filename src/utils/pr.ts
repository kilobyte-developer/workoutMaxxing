/**
 * Personal-record detection.
 *
 * Detection runs **locally, once, at the moment a set is logged**, against the
 * history already on the device. That has two consequences that matter:
 *
 * - It works with no connectivity, which is the point of the whole app.
 * - Pulling rows down from Supabase never re-runs detection, so a set that
 *   syncs hours later cannot fire a second celebration. The `personal_records`
 *   row carries the originating `source_set_id` and is pushed as an idempotent
 *   upsert on its own device-generated UUID, so repeated syncs converge on the
 *   same single row.
 */

import type { PRDetection, PRKind, WeightUnit } from '@/types';
import { toDisplayWeight } from './format';

/** Weights are entered in 0.25 kg steps; compare with a float-safe epsilon. */
const EPSILON = 1e-6;

/** Epley's formula is only meaningful in the low-rep range. */
export const MAX_REPS_FOR_1RM = 12;

/**
 * Estimated one-rep max (Epley). Returns null above `MAX_REPS_FOR_1RM`, where
 * the formula's error grows large enough that reporting it would be misleading,
 * and for non-loaded sets.
 */
export function estimate1RM(weightKg: number, reps: number): number | null {
  if (weightKg <= 0 || reps <= 0 || reps > MAX_REPS_FOR_1RM) return null;
  return round2(weightKg * (1 + reps / 30));
}

/** One previously logged set, as PR detection needs to see it. */
export interface HistoricalSet {
  weight_kg: number;
  reps: number;
}

export interface PRHistory {
  /** Heaviest weight ever used on this exercise. */
  maxWeightKg: number | null;
  /** Best reps achieved at each distinct weight. */
  bestRepsByWeight: Map<number, number>;
  /** Best estimated 1RM ever achieved. */
  bestEstimated1RM: number | null;
}

const weightKey = (weightKg: number): number => Math.round(weightKg * 100) / 100;

/** Reduce a set list into the three comparisons PR detection needs. */
export function buildPRHistory(sets: HistoricalSet[]): PRHistory {
  let maxWeightKg: number | null = null;
  let bestEstimated1RM: number | null = null;
  const bestRepsByWeight = new Map<number, number>();

  for (const set of sets) {
    if (maxWeightKg == null || set.weight_kg > maxWeightKg) {
      maxWeightKg = set.weight_kg;
    }
    const key = weightKey(set.weight_kg);
    const currentBest = bestRepsByWeight.get(key) ?? 0;
    if (set.reps > currentBest) bestRepsByWeight.set(key, set.reps);

    const e1rm = estimate1RM(set.weight_kg, set.reps);
    if (e1rm != null && (bestEstimated1RM == null || e1rm > bestEstimated1RM)) {
      bestEstimated1RM = e1rm;
    }
  }

  return { maxWeightKg, bestRepsByWeight, bestEstimated1RM };
}

export interface CandidateSet {
  weight_kg: number;
  reps: number;
  exercise_name: string;
}

/**
 * Compare a freshly logged set against prior history.
 *
 * Returns every record kind the set beat, most impressive first. An empty array
 * means no celebration — a lighter or equal set never produces a PR.
 */
export function detectPRs(candidate: CandidateSet, history: PRHistory): PRDetection[] {
  const found: PRDetection[] = [];
  const { weight_kg: weight, reps, exercise_name: name } = candidate;

  if (reps <= 0) return found;

  // 1. Heaviest weight ever moved on this exercise.
  const beatsMaxWeight =
    weight > 0 && (history.maxWeightKg == null || weight > history.maxWeightKg + EPSILON);
  if (beatsMaxWeight) {
    found.push({
      kind: 'max_weight',
      value: round2(weight),
      previousValue: history.maxWeightKg,
      weightKg: weight,
      reps,
      label:
        history.maxWeightKg == null
          ? `First recorded ${name} — ${formatKg(weight)}`
          : `New heaviest ${name} — ${formatKg(weight)}`,
    });
  }

  // 2. More reps than ever before at this exact weight. Only counts when the
  //    weight has been used before; otherwise it is a first attempt, not a
  //    rep record.
  const key = weightKey(weight);
  const priorRepsAtWeight = history.bestRepsByWeight.get(key);
  if (priorRepsAtWeight != null && reps > priorRepsAtWeight) {
    found.push({
      kind: 'rep_record',
      value: reps,
      previousValue: priorRepsAtWeight,
      weightKg: weight,
      reps,
      label: `New rep record — ${reps} reps at ${formatKg(weight)}`,
    });
  }

  // 3. Best estimated 1RM, which catches progress made by adding reps at a
  //    weight below the all-time heaviest.
  const e1rm = estimate1RM(weight, reps);
  if (
    e1rm != null &&
    (history.bestEstimated1RM == null || e1rm > history.bestEstimated1RM + 0.1)
  ) {
    found.push({
      kind: 'estimated_1rm',
      value: e1rm,
      previousValue: history.bestEstimated1RM,
      weightKg: weight,
      reps,
      label: `New estimated 1RM — ${formatKg(e1rm)}`,
    });
  }

  return found.sort((a, b) => priority(a.kind) - priority(b.kind));
}

function priority(kind: PRKind): number {
  if (kind === 'max_weight') return 0;
  if (kind === 'rep_record') return 1;
  return 2;
}

export function prKindLabel(kind: PRKind): string {
  switch (kind) {
    case 'max_weight':
      return 'Heaviest weight';
    case 'rep_record':
      return 'Rep record';
    case 'estimated_1rm':
      return 'Estimated 1RM';
    default:
      return 'Record';
  }
}

/** Unit for a PR's `value`, which differs by kind. */
export function prValueUnit(kind: PRKind): string {
  return kind === 'rep_record' ? 'reps' : 'kg';
}

/**
 * A record's value in the unit the user reads. Records are stored in kg;
 * rep records are counts and never convert. Exports keep kg on purpose (their
 * conventions table says so) and use `prValueUnit` instead.
 */
export function prDisplayValue(value: number, kind: PRKind, unit: WeightUnit): number {
  return kind === 'rep_record' ? value : toDisplayWeight(value, unit);
}

/** The label for a value returned by `prDisplayValue`. */
export function prDisplayUnit(kind: PRKind, unit: WeightUnit): string {
  return kind === 'rep_record' ? 'reps' : unit;
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(rounded * 10 % 1 === 0 ? 1 : 2)} kg`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
