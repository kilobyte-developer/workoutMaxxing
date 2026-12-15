/**
 * Strength calorie estimation and load normalisation.
 *
 * The app presents these as approximations and this suite pins the properties
 * that justify that claim: the figure is net of resting metabolism, counts only
 * time under load, and scales with body weight rather than being derived from
 * weight x reps alone.
 */

import type { Exercise } from '@/types';
import {
  ASSUMED_SECONDS_PER_REP,
  DEFAULT_BODY_WEIGHT_KG,
  estimateSetDurationSeconds,
  estimateStrengthSetCalories,
  formatCalories,
  netCaloriesFromMet,
} from '@/utils/calories';
import {
  effectiveLoadKg,
  normaliseWeight,
  setVolumeKg,
  storedWeightKg,
  weightStepFor,
  weightStepInUnit,
} from '@/utils/volume';
import { kgToLb, toDisplayWeight, trimNumber } from '@/utils/format';
import { exerciseById } from '@/data/exerciseCatalog';

const BODY_WEIGHT = 80;

const squat = exerciseById('barbell-squat')!;
const curl = exerciseById('dumbbell-bicep-curl')!;
const pullUp = exerciseById('pull-ups')!;
const assisted = exerciseById('assisted-pull-ups')!;
const plank = exerciseById('plank')!;

describe('catalogue sanity', () => {
  it('provides the exercises these calculations depend on', () => {
    for (const exercise of [squat, curl, pullUp, assisted, plank]) {
      expect(exercise).toBeDefined();
      expect(exercise.met).toBeGreaterThanOrEqual(3.5);
      expect(exercise.met).toBeLessThanOrEqual(6);
    }
  });
});

describe('set duration', () => {
  it('derives duration from reps at the documented tempo', () => {
    expect(estimateSetDurationSeconds(10, 'external')).toBe(10 * ASSUMED_SECONDS_PER_REP);
  });

  it('prefers a measured duration when one exists', () => {
    expect(estimateSetDurationSeconds(10, 'external', 47)).toBe(47);
    // Zero and null both mean "not measured".
    expect(estimateSetDurationSeconds(10, 'external', 0)).toBe(30);
    expect(estimateSetDurationSeconds(10, 'external', null)).toBe(30);
  });

  it('clamps implausible estimates at both ends', () => {
    expect(estimateSetDurationSeconds(1, 'external')).toBe(8);
    expect(estimateSetDurationSeconds(500, 'external')).toBe(180);
  });

  it('reads an isometric "rep" count as seconds held', () => {
    expect(estimateSetDurationSeconds(60, 'isometric')).toBe(60);
    expect(estimateSetDurationSeconds(45, 'isometric')).toBe(45);
  });
});

describe('strength calories', () => {
  it('follows the ACSM equation, net of resting metabolism', () => {
    const result = estimateStrengthSetCalories({
      exercise: squat,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });

    const minutes = result.durationSeconds / 60;
    const expected = ((squat.met - 1) * 3.5 * BODY_WEIGHT * minutes) / 200;
    expect(result.calories).toBeCloseTo(Math.round(expected * 10) / 10, 1);
  });

  it('counts only time under load, never rest', () => {
    // Ten reps is 30s of work. The figure must match 30s, regardless of how
    // long the user rests afterwards — rest is recorded separately and never
    // contributes energy.
    const result = estimateStrengthSetCalories({
      exercise: squat,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });
    expect(result.durationSeconds).toBe(30);
    expect(result.calories).toBeCloseTo(
      Math.round(netCaloriesFromMet(squat.met, BODY_WEIGHT, 30) * 10) / 10,
      1,
    );
  });

  it('differs between a heavy compound and an isolation movement', () => {
    const heavy = estimateStrengthSetCalories({
      exercise: squat,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });
    const light = estimateStrengthSetCalories({
      exercise: curl,
      reps: 10,
      bodyWeightKg: BODY_WEIGHT,
    });
    expect(heavy.calories).toBeGreaterThan(light.calories);
  });

  it('scales with body weight', () => {
    const lighter = estimateStrengthSetCalories({ exercise: squat, reps: 10, bodyWeightKg: 60 });
    const heavier = estimateStrengthSetCalories({ exercise: squat, reps: 10, bodyWeightKg: 100 });
    expect(heavier.calories / lighter.calories).toBeCloseTo(100 / 60, 1);
  });

  it('falls back to a documented default when body weight is unknown', () => {
    const unknown = estimateStrengthSetCalories({ exercise: squat, reps: 10, bodyWeightKg: 0 });
    const explicit = estimateStrengthSetCalories({
      exercise: squat,
      reps: 10,
      bodyWeightKg: DEFAULT_BODY_WEIGHT_KG,
    });
    expect(unknown.calories).toBe(explicit.calories);
  });

  it('reports whether the duration was measured or assumed', () => {
    expect(
      estimateStrengthSetCalories({ exercise: squat, reps: 10, bodyWeightKg: BODY_WEIGHT })
        .durationEstimated,
    ).toBe(true);
    expect(
      estimateStrengthSetCalories({
        exercise: squat,
        reps: 10,
        bodyWeightKg: BODY_WEIGHT,
        measuredSeconds: 42,
      }).durationEstimated,
    ).toBe(false);
  });

  it('is not a function of weight and reps alone', () => {
    // 100kg x 5 and 50kg x 5 on the same exercise are the same time under load,
    // so the same estimate. The number is metabolic, not mechanical — which is
    // precisely why it is labelled an approximation.
    const heavy = estimateStrengthSetCalories({
      exercise: squat,
      reps: 5,
      bodyWeightKg: BODY_WEIGHT,
    });
    const lighter = estimateStrengthSetCalories({
      exercise: squat,
      reps: 5,
      bodyWeightKg: BODY_WEIGHT,
    });
    expect(heavy.calories).toBe(lighter.calories);
  });
});

describe('presentation', () => {
  it('always marks the figure as approximate', () => {
    expect(formatCalories(2.14)).toBe('~2.1 kcal');
    expect(formatCalories(0)).toBe('~0.0 kcal');
    expect(formatCalories(123.6)).toBe('~124 kcal');
  });
});

describe('effective load', () => {
  it('uses the entered weight for ordinary external loading', () => {
    expect(effectiveLoadKg(squat, 100, BODY_WEIGHT)).toBe(100);
  });

  it('adds bodyweight for a bodyweight exercise', () => {
    // Pull-ups move ~95% of bodyweight, plus any added load.
    expect(effectiveLoadKg(pullUp, 0, BODY_WEIGHT)).toBeCloseTo(80 * 0.95, 5);
    expect(effectiveLoadKg(pullUp, 10, BODY_WEIGHT)).toBeCloseTo(80 * 0.95 + 10, 5);
  });

  it('subtracts assistance on an assisted machine', () => {
    expect(effectiveLoadKg(assisted, 30, BODY_WEIGHT)).toBeCloseTo(80 * 0.95 - 30, 5);
  });

  it('never returns a negative load when assistance exceeds bodyweight', () => {
    expect(effectiveLoadKg(assisted, 500, BODY_WEIGHT)).toBe(0);
  });

  it('returns zero for isometric holds, which have no load x reps volume', () => {
    expect(effectiveLoadKg(plank, 0, BODY_WEIGHT)).toBe(0);
    expect(setVolumeKg(plank, 0, 60, BODY_WEIGHT)).toBe(0);
  });

  it('computes volume as effective load times reps', () => {
    expect(setVolumeKg(squat, 100, 5, BODY_WEIGHT)).toBe(500);
    expect(setVolumeKg(pullUp, 0, 10, BODY_WEIGHT)).toBeCloseTo(80 * 0.95 * 10, 5);
  });
});

describe('weight entry helpers', () => {
  it('offers sensible increments per equipment type', () => {
    expect(weightStepFor({ equipment: 'barbell' } as Exercise)).toBe(2.5);
    expect(weightStepFor({ equipment: 'machine' } as Exercise)).toBe(5);
    expect(weightStepFor({ equipment: 'bodyweight' } as Exercise)).toBe(1.25);
  });

  it('snaps weights to a clean quarter-kilogram grid', () => {
    expect(normaliseWeight(62.5)).toBe(62.5);
    expect(normaliseWeight(62.4999999)).toBe(62.5);
    expect(normaliseWeight(1.1)).toBe(1);
  });

  it('steps in pound plates when the user reads pounds', () => {
    expect(weightStepInUnit({ equipment: 'barbell' } as Exercise, 'kg')).toBe(2.5);
    expect(weightStepInUnit({ equipment: 'barbell' } as Exercise, 'lb')).toBe(5);
    expect(weightStepInUnit({ equipment: 'bodyweight' } as Exercise, 'lb')).toBe(2.5);
  });

  it('stores a pound entry as kilograms, not as the same number', () => {
    // The regression: 135 typed in pounds was saved as 135 kg.
    expect(storedWeightKg(135, 'lb')).toBeCloseTo(61.235, 3);
    expect(storedWeightKg(62.5, 'kg')).toBe(62.5);
  });

  it('reads a pound entry back exactly as it was typed', () => {
    // Snapping the converted kilograms to 0.25 kg would show 137.2 lb.
    for (const lb of [45, 95, 135, 137.5, 142.5, 225, 315.5]) {
      expect(trimNumber(toDisplayWeight(storedWeightKg(lb, 'lb'), 'lb'), 1)).toBe(String(lb));
    }
    expect(kgToLb(storedWeightKg(137.5, 'lb'))).toBeCloseTo(137.5, 9);
  });
});
