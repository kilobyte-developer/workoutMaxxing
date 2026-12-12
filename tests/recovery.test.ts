/**
 * Recovery indicator.
 *
 * The score is deliberately a transparent, deterministic function of four
 * recorded quantities. These tests pin that behaviour, and in particular that
 * every deduction is reported back with the number that caused it — the app
 * claims the figure is an estimate derived from logs, not a measurement, and
 * that claim has to be true.
 */

import type { MuscleGroupLoad } from '@/types';
import {
  EXTRA_EXERCISE_THRESHOLDS,
  RECOVERY_LABEL_SHORT,
  RECOVERY_LABEL_TEXT,
  RECOVERY_THRESHOLDS,
  assessExerciseAddition,
  computeRecovery,
  emptyRecovery,
  labelForScore,
} from '@/utils/fatigue';

const group = (overrides: Partial<MuscleGroupLoad> = {}): MuscleGroupLoad => ({
  muscleGroup: 'chest',
  daysSinceLastTrained: 3,
  setsLast7Days: 10,
  volumeKgLast7Days: 4000,
  ...overrides,
});

const baseline = {
  sessionsLast7Days: 3,
  setsLast7Days: 45,
  byMuscleGroup: [group()],
  averageSleepMinutesLast7Days: 450,
  sleepNightsRecorded: 6,
};

describe('labels', () => {
  it('maps scores to the three documented labels', () => {
    expect(labelForScore(100)).toBe('well_recovered');
    expect(labelForScore(RECOVERY_THRESHOLDS.wellRecoveredScore)).toBe('well_recovered');
    expect(labelForScore(RECOVERY_THRESHOLDS.wellRecoveredScore - 1)).toBe('moderate_fatigue');
    expect(labelForScore(RECOVERY_THRESHOLDS.moderateScore)).toBe('moderate_fatigue');
    expect(labelForScore(RECOVERY_THRESHOLDS.moderateScore - 1)).toBe(
      'recovery_may_be_insufficient',
    );
    expect(labelForScore(0)).toBe('recovery_may_be_insufficient');
  });

  it('uses the exact wording the brief specifies', () => {
    expect(RECOVERY_LABEL_TEXT.well_recovered).toBe('Well recovered');
    expect(RECOVERY_LABEL_TEXT.moderate_fatigue).toBe('Moderate accumulated fatigue');
    expect(RECOVERY_LABEL_TEXT.recovery_may_be_insufficient).toBe(
      'Recovery may be insufficient',
    );
    expect(Object.keys(RECOVERY_LABEL_SHORT)).toHaveLength(3);
  });
});

describe('scoring', () => {
  it('reports a well-recovered athlete on reasonable load and sleep', () => {
    const result = computeRecovery(baseline);
    expect(result.label).toBe('well_recovered');
    expect(result.score).toBeGreaterThanOrEqual(RECOVERY_THRESHOLDS.wellRecoveredScore);
  });

  it('penalises short sleep', () => {
    const rested = computeRecovery(baseline);
    const tired = computeRecovery({ ...baseline, averageSleepMinutesLast7Days: 320 });

    expect(tired.score).toBeLessThan(rested.score);
    expect(tired.reasons.join(' ')).toMatch(/below 6h/);
  });

  it('rewards long sleep', () => {
    const normal = computeRecovery(baseline);
    const wellSlept = computeRecovery({ ...baseline, averageSleepMinutesLast7Days: 500 });
    expect(wellSlept.score).toBeGreaterThanOrEqual(normal.score);
  });

  it('penalises training every day', () => {
    const result = computeRecovery({ ...baseline, sessionsLast7Days: 7 });
    expect(result.score).toBeLessThan(computeRecovery(baseline).score);
    expect(result.reasons.join(' ')).toMatch(/no full rest day/i);
  });

  it('penalises a very high weekly set count', () => {
    const result = computeRecovery({ ...baseline, setsLast7Days: 140 });
    expect(result.score).toBeLessThan(computeRecovery(baseline).score);
    expect(result.reasons.join(' ')).toMatch(/140 working sets/);
  });

  it('flags a muscle group trained again too soon at high volume', () => {
    const result = computeRecovery({
      ...baseline,
      byMuscleGroup: [group({ daysSinceLastTrained: 0, setsLast7Days: 20 })],
    });
    expect(result.reasons.join(' ')).toMatch(/trained today/i);
    expect(result.score).toBeLessThan(computeRecovery(baseline).score);
  });

  it('does not flag a group trained recently at low volume', () => {
    const result = computeRecovery({
      ...baseline,
      byMuscleGroup: [group({ daysSinceLastTrained: 0, setsLast7Days: 4 })],
    });
    expect(result.reasons.join(' ')).not.toMatch(/trained today/i);
  });

  it('compounds into the lowest label when everything is adverse', () => {
    const result = computeRecovery({
      sessionsLast7Days: 7,
      setsLast7Days: 150,
      averageSleepMinutesLast7Days: 300,
      sleepNightsRecorded: 7,
      byMuscleGroup: [
        group({ muscleGroup: 'chest', daysSinceLastTrained: 0, setsLast7Days: 24 }),
        group({ muscleGroup: 'back', daysSinceLastTrained: 1, setsLast7Days: 22 }),
      ],
    });
    expect(result.label).toBe('recovery_may_be_insufficient');
  });

  it('clamps into 0..100', () => {
    const terrible = computeRecovery({
      sessionsLast7Days: 14,
      setsLast7Days: 400,
      averageSleepMinutesLast7Days: 120,
      sleepNightsRecorded: 7,
      byMuscleGroup: [
        group({ muscleGroup: 'chest', daysSinceLastTrained: 0, setsLast7Days: 40 }),
        group({ muscleGroup: 'back', daysSinceLastTrained: 0, setsLast7Days: 40 }),
        group({ muscleGroup: 'legs', daysSinceLastTrained: 0, setsLast7Days: 40 }),
      ],
    });
    expect(terrible.score).toBeGreaterThanOrEqual(0);
    expect(terrible.score).toBeLessThanOrEqual(100);
  });
});

describe('honesty about missing data', () => {
  it('says so rather than assuming, when no sleep is recorded', () => {
    const result = computeRecovery({
      ...baseline,
      averageSleepMinutesLast7Days: null,
      sleepNightsRecorded: 0,
    });
    expect(result.reasons.join(' ')).toMatch(/No sleep recorded/i);
    // Missing sleep must not be treated as bad sleep.
    expect(result.score).toBeGreaterThanOrEqual(
      computeRecovery({ ...baseline, averageSleepMinutesLast7Days: 300 }).score,
    );
  });

  it('reports no training rather than inventing a figure', () => {
    const result = computeRecovery({
      sessionsLast7Days: 0,
      setsLast7Days: 0,
      averageSleepMinutesLast7Days: null,
      sleepNightsRecorded: 0,
      byMuscleGroup: [],
    });
    expect(result.reasons.join(' ')).toMatch(/No sessions recorded/i);
    expect(result.label).toBe('well_recovered');
  });

  it('always gives at least one traceable reason', () => {
    for (const input of [
      baseline,
      { ...baseline, sessionsLast7Days: 7 },
      { ...baseline, setsLast7Days: 200 },
    ]) {
      const result = computeRecovery(input);
      expect(result.reasons.length).toBeGreaterThan(0);
      expect(result.reasons.every((reason) => reason.trim().length > 0)).toBe(true);
    }
  });

  it('echoes back the inputs so the score can be audited', () => {
    const result = computeRecovery(baseline);
    expect(result.sessionsLast7Days).toBe(baseline.sessionsLast7Days);
    expect(result.setsLast7Days).toBe(baseline.setsLast7Days);
    expect(result.averageSleepMinutesLast7Days).toBe(baseline.averageSleepMinutesLast7Days);
    expect(result.sleepNightsRecorded).toBe(baseline.sleepNightsRecorded);
    expect(result.byMuscleGroup).toEqual(baseline.byMuscleGroup);
  });

  it('provides a safe empty snapshot for a first-time user', () => {
    const empty = emptyRecovery();
    expect(empty.score).toBe(100);
    expect(empty.byMuscleGroup).toEqual([]);
    expect(empty.reasons.join(' ')).toMatch(/No training recorded/i);
  });
});

describe('determinism', () => {
  it('is a pure function of its input', () => {
    expect(computeRecovery(baseline)).toEqual(computeRecovery(baseline));
  });
});

describe('extra-exercise warning', () => {
  const wellRecovered = computeRecovery(baseline);
  const moderatelyFatigued = computeRecovery({ ...baseline, sessionsLast7Days: 7, setsLast7Days: 120 });
  const poorlyRecovered = computeRecovery({
    ...baseline,
    sessionsLast7Days: 7,
    setsLast7Days: 150,
    averageSleepMinutesLast7Days: 300,
    byMuscleGroup: [
      group({ muscleGroup: 'chest', daysSinceLastTrained: 0, setsLast7Days: 24 }),
      group({ muscleGroup: 'back', daysSinceLastTrained: 1, setsLast7Days: 22 }),
    ],
  });

  it('the same total reads as fine when well recovered but too much when it is not', () => {
    expect(wellRecovered.label).toBe('well_recovered');
    expect(poorlyRecovered.label).toBe('recovery_may_be_insufficient');

    const whenRested = assessExerciseAddition(wellRecovered, 4, ['legs']);
    const whenFatigued = assessExerciseAddition(poorlyRecovered, 4, ['legs']);

    expect(whenRested.level).toBe('none');
    expect(whenFatigued.level).toBe('high');
  });

  it('escalates moderate fatigue to a soft warning before it becomes a hard one', () => {
    expect(moderatelyFatigued.label).toBe('moderate_fatigue');
    const result = assessExerciseAddition(moderatelyFatigued, EXTRA_EXERCISE_THRESHOLDS.moderate_fatigue.moderate, ['legs']);
    expect(result.level).toBe('moderate');
    expect(result.reasons.join(' ')).toMatch(/exercises today/);
  });

  it('flags a specific muscle group that was just trained hard, independent of the daily total', () => {
    const result = assessExerciseAddition(poorlyRecovered, 2, ['chest']);
    expect(result.level).toBe('high');
    expect(result.reasons.join(' ')).toMatch(/Chest was trained today/);
  });

  it('does not warn on an untouched muscle group even under overall fatigue, below the count threshold', () => {
    const result = assessExerciseAddition(poorlyRecovered, 1, ['legs']);
    expect(result.level).toBe('none');
  });

  it('is a pure function of its input', () => {
    expect(assessExerciseAddition(poorlyRecovered, 4, ['chest'])).toEqual(
      assessExerciseAddition(poorlyRecovered, 4, ['chest']),
    );
  });
});
