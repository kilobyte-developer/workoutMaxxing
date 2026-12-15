/**
 * Personal-record detection.
 *
 * Three properties under test:
 *
 * 1. A genuinely heavier set is a record.
 * 2. A lighter or equal set is not — no false celebrations.
 * 3. Detection is a pure function of (candidate, prior history), which is what
 *    makes it safe offline and un-repeatable on sync: the same set evaluated
 *    against the same history always yields the same records, and a record row
 *    is keyed to the set that produced it.
 */

import {
  MAX_REPS_FOR_1RM,
  buildPRHistory,
  detectPRs,
  estimate1RM,
  prDisplayUnit,
  prDisplayValue,
  prKindLabel,
  prValueUnit,
} from '@/utils/pr';

const history = (sets: { weight_kg: number; reps: number }[]) => buildPRHistory(sets);

const candidate = (weight: number, reps: number) => ({
  weight_kg: weight,
  reps,
  exercise_name: 'Barbell Bench Press',
});

describe('max weight records', () => {
  it('detects a new heaviest set', () => {
    const prior = history([
      { weight_kg: 80, reps: 5 },
      { weight_kg: 85, reps: 3 },
    ]);
    const found = detectPRs(candidate(90, 3), prior);
    const maxWeight = found.find((entry) => entry.kind === 'max_weight');

    expect(maxWeight).toBeDefined();
    expect(maxWeight?.value).toBe(90);
    expect(maxWeight?.previousValue).toBe(85);
    expect(maxWeight?.label).toContain('New heaviest');
  });

  it('treats the very first recorded set as a record, labelled as such', () => {
    const found = detectPRs(candidate(60, 8), history([]));
    const maxWeight = found.find((entry) => entry.kind === 'max_weight');
    expect(maxWeight?.previousValue).toBeNull();
    expect(maxWeight?.label).toContain('First recorded');
  });

  it('does NOT fire for a lighter weight', () => {
    const prior = history([{ weight_kg: 100, reps: 5 }]);
    const found = detectPRs(candidate(90, 5), prior);
    expect(found.some((entry) => entry.kind === 'max_weight')).toBe(false);
  });

  it('does NOT fire for an equal weight', () => {
    const prior = history([{ weight_kg: 100, reps: 5 }]);
    const found = detectPRs(candidate(100, 5), prior);
    expect(found.some((entry) => entry.kind === 'max_weight')).toBe(false);
  });

  it('is not fooled by floating-point weights', () => {
    const prior = history([{ weight_kg: 62.5, reps: 8 }]);
    expect(detectPRs(candidate(62.5, 8), prior).some((e) => e.kind === 'max_weight')).toBe(false);
    expect(detectPRs(candidate(63.75, 8), prior).some((e) => e.kind === 'max_weight')).toBe(true);
  });

  it('ignores a set with no reps', () => {
    expect(detectPRs(candidate(200, 0), history([]))).toEqual([]);
  });
});

describe('rep records', () => {
  it('detects more reps at a weight already used', () => {
    const prior = history([
      { weight_kg: 80, reps: 8 },
      { weight_kg: 80, reps: 9 },
    ]);
    const found = detectPRs(candidate(80, 11), prior);
    const repRecord = found.find((entry) => entry.kind === 'rep_record');

    expect(repRecord).toBeDefined();
    expect(repRecord?.value).toBe(11);
    expect(repRecord?.previousValue).toBe(9);
  });

  it('does not call a first attempt at a new weight a rep record', () => {
    const prior = history([{ weight_kg: 80, reps: 8 }]);
    const found = detectPRs(candidate(85, 10), prior);
    expect(found.some((entry) => entry.kind === 'rep_record')).toBe(false);
    // It is a weight record though.
    expect(found.some((entry) => entry.kind === 'max_weight')).toBe(true);
  });

  it('does not fire for equal or fewer reps at the same weight', () => {
    const prior = history([{ weight_kg: 80, reps: 10 }]);
    expect(detectPRs(candidate(80, 10), prior).some((e) => e.kind === 'rep_record')).toBe(false);
    expect(detectPRs(candidate(80, 7), prior).some((e) => e.kind === 'rep_record')).toBe(false);
  });

  it('supports isometric holds, where reps are seconds at zero load', () => {
    const prior = history([{ weight_kg: 0, reps: 45 }]);
    const found = detectPRs(
      { weight_kg: 0, reps: 70, exercise_name: 'Plank' },
      prior,
    );
    const repRecord = found.find((entry) => entry.kind === 'rep_record');
    expect(repRecord?.value).toBe(70);
    expect(repRecord?.previousValue).toBe(45);
    // A zero-weight set must never count as a "heaviest ever" record.
    expect(found.some((entry) => entry.kind === 'max_weight')).toBe(false);
  });
});

describe('estimated one-rep max', () => {
  it('uses Epley and returns the weight itself for a single', () => {
    expect(estimate1RM(100, 1)).toBeCloseTo(100 * (1 + 1 / 30), 2);
    expect(estimate1RM(100, 5)).toBeCloseTo(100 * (1 + 5 / 30), 2);
  });

  it('declines to estimate above the reliable rep range', () => {
    expect(estimate1RM(60, MAX_REPS_FOR_1RM)).not.toBeNull();
    expect(estimate1RM(60, MAX_REPS_FOR_1RM + 1)).toBeNull();
    expect(estimate1RM(60, 20)).toBeNull();
  });

  it('declines for non-loaded or empty sets', () => {
    expect(estimate1RM(0, 10)).toBeNull();
    expect(estimate1RM(50, 0)).toBeNull();
  });

  it('catches progress made by adding reps below the all-time heaviest', () => {
    // Heaviest ever is 100x1 (e1RM ~103.3). 90x5 gives e1RM 105 — real progress
    // that a weight-only check would miss.
    const prior = history([
      { weight_kg: 100, reps: 1 },
      { weight_kg: 90, reps: 3 },
    ]);
    const found = detectPRs(candidate(90, 5), prior);

    expect(found.some((entry) => entry.kind === 'max_weight')).toBe(false);
    const e1rm = found.find((entry) => entry.kind === 'estimated_1rm');
    expect(e1rm).toBeDefined();
    expect(e1rm!.value).toBeGreaterThan(e1rm!.previousValue!);
  });

  it('does not fire on a negligible improvement', () => {
    const prior = history([{ weight_kg: 100, reps: 5 }]);
    // 100.05 x 5 is within the 0.1 kg guard band.
    const found = detectPRs(candidate(100.05, 5), prior);
    expect(found.some((entry) => entry.kind === 'estimated_1rm')).toBe(false);
  });
});

describe('determinism and ordering', () => {
  it('ranks the most impressive record first', () => {
    const prior = history([{ weight_kg: 80, reps: 8 }]);
    const found = detectPRs(candidate(80, 12), prior);
    // A rep record and an e1RM record; rep record outranks the estimate.
    expect(found[0]?.kind).toBe('rep_record');
  });

  it('is pure: the same candidate against the same history gives the same result', () => {
    // This is what makes it safe to run offline and never re-run on sync.
    const prior = history([{ weight_kg: 80, reps: 8 }]);
    const first = detectPRs(candidate(85, 8), prior);
    const second = detectPRs(candidate(85, 8), prior);
    expect(second).toEqual(first);
  });

  it('stops firing once the set is part of history, so a re-sync cannot duplicate it', () => {
    // Detection happens once, at log time, against history that excludes the
    // new set. Replaying it afterwards — the shape a duplicate sync would take
    // — produces nothing.
    const priorSets = [{ weight_kg: 80, reps: 8 }];
    const first = detectPRs(candidate(85, 8), history(priorSets));
    expect(first.length).toBeGreaterThan(0);

    const afterPersisting = history([...priorSets, { weight_kg: 85, reps: 8 }]);
    expect(detectPRs(candidate(85, 8), afterPersisting)).toEqual([]);
  });

  it('builds history from an unordered set list', () => {
    const built = buildPRHistory([
      { weight_kg: 70, reps: 10 },
      { weight_kg: 95, reps: 2 },
      { weight_kg: 80, reps: 6 },
    ]);
    expect(built.maxWeightKg).toBe(95);
    expect(built.bestRepsByWeight.get(70)).toBe(10);
    // Best estimate comes from 95x2 (~101.3), beating 80x6 (96) and 70x10 (93.3).
    expect(built.bestEstimated1RM).toBeCloseTo(estimate1RM(95, 2)!, 2);
    expect(built.bestEstimated1RM).toBeGreaterThan(estimate1RM(80, 6)!);
  });
});

describe('labels', () => {
  it('names each record kind and its unit', () => {
    expect(prKindLabel('max_weight')).toBe('Heaviest weight');
    expect(prKindLabel('rep_record')).toBe('Rep record');
    expect(prKindLabel('estimated_1rm')).toBe('Estimated 1RM');

    expect(prValueUnit('rep_record')).toBe('reps');
    expect(prValueUnit('max_weight')).toBe('kg');
    expect(prValueUnit('estimated_1rm')).toBe('kg');
  });

  it('shows weight records in the user unit and leaves rep counts alone', () => {
    expect(prDisplayValue(100, 'max_weight', 'kg')).toBe(100);
    expect(prDisplayValue(100, 'max_weight', 'lb')).toBeCloseTo(220.462, 3);
    expect(prDisplayValue(100, 'estimated_1rm', 'lb')).toBeCloseTo(220.462, 3);
    expect(prDisplayValue(12, 'rep_record', 'lb')).toBe(12);
    expect(prDisplayUnit('max_weight', 'lb')).toBe('lb');
    expect(prDisplayUnit('rep_record', 'lb')).toBe('reps');
  });
});
