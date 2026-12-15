/**
 * Load and volume maths.
 *
 * The weight a user types means different things depending on the exercise: on
 * a bench press it is the whole load, on a weighted pull-up it is *added* to
 * bodyweight, and on an assisted pull-up machine it is *subtracted* from it.
 * `effectiveLoadKg` normalises all of those into "kg actually moved", which is
 * what gets stored on the set row and what volume totals are summed from.
 */

import type { Exercise, LoadType, WeightUnit } from '@/types';
import { lbToKg } from './format';

export interface LoadShape {
  loadType: LoadType;
  bodyweightFactor?: number;
}

/** Default share of bodyweight moved when an exercise does not specify one. */
const DEFAULT_BODYWEIGHT_FACTOR = 0.65;

/**
 * Convert the entered weight into kilograms actually moved.
 *
 * Isometric holds return 0: a plank has no load x reps volume, and counting
 * seconds as reps against a weight would produce a meaningless number.
 */
export function effectiveLoadKg(
  exercise: LoadShape,
  enteredWeightKg: number,
  bodyWeightKg: number,
): number {
  const factor = exercise.bodyweightFactor ?? DEFAULT_BODYWEIGHT_FACTOR;
  const bodyPortion = Math.max(0, bodyWeightKg) * factor;

  switch (exercise.loadType) {
    case 'external':
      return Math.max(0, enteredWeightKg);
    case 'bodyweight':
      return Math.max(0, bodyPortion + Math.max(0, enteredWeightKg));
    case 'assisted':
      return Math.max(0, bodyPortion - Math.max(0, enteredWeightKg));
    case 'isometric':
      return 0;
    default:
      return Math.max(0, enteredWeightKg);
  }
}

/** Volume for one set, in kg lifted. */
export function setVolumeKg(
  exercise: LoadShape,
  enteredWeightKg: number,
  reps: number,
  bodyWeightKg: number,
): number {
  return effectiveLoadKg(exercise, enteredWeightKg, bodyWeightKg) * Math.max(0, reps);
}

/** Sum volume over rows that already carry a stored effective load. */
export function sumVolumeKg(
  sets: { effective_load_kg: number; reps: number }[],
): number {
  return sets.reduce((total, set) => total + set.effective_load_kg * set.reps, 0);
}

/**
 * Weight increments offered by the stepper, chosen per equipment type:
 * plate-loaded bars move in 2.5 kg, dumbbells and cables in 2.5 kg, machines
 * often in 5 kg, and 1.25 kg micro-plates are available for pressing.
 */
export function weightStepFor(exercise: Pick<Exercise, 'equipment'>): number {
  switch (exercise.equipment) {
    case 'barbell':
    case 'ez_bar':
    case 'smith_machine':
      return 2.5;
    case 'machine':
    case 'assisted_machine':
      return 5;
    case 'cable':
    case 'dumbbell':
      return 2.5;
    case 'bodyweight':
      return 1.25;
    default:
      return 2.5;
  }
}

/** Round a weight onto a clean 0.25 kg grid to avoid float noise. */
export function normaliseWeight(value: number): number {
  return Math.round(value * 4) / 4;
}

/**
 * The stepper increment in the unit the user sees. Pound plates come in
 * steps twice the kilogram figure: 2.5 kg becomes 5 lb, 1.25 kg becomes 2.5 lb.
 */
export function weightStepInUnit(
  exercise: Pick<Exercise, 'equipment'>,
  unit: WeightUnit,
): number {
  const kgStep = weightStepFor(exercise);
  return unit === 'lb' ? kgStep * 2 : kgStep;
}

/**
 * The kilograms to store for a weight entered in `unit`.
 *
 * Kilograms snap to the 0.25 kg grid. Pounds round to 0.1 lb and convert
 * exactly: snapping the converted figure to 0.25 kg would turn 137.5 lb into
 * 62.25 kg, which reads back as 137.2 lb.
 */
export function storedWeightKg(value: number, unit: WeightUnit): number {
  if (unit === 'lb') return lbToKg(Math.round(value * 10) / 10);
  return normaliseWeight(value);
}
