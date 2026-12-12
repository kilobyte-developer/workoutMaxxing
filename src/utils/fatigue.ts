/**
 * Deterministic recovery / accumulated-load indicator.
 *
 * This is **not** a physiological fatigue measurement and the UI never claims
 * it is. It is a transparent score over four recorded quantities — session
 * count, working sets, per-muscle-group spacing and recorded sleep — where
 * every deduction is reported back to the user with the number that caused it.
 *
 * Gemini receives this snapshot as context but does not produce it: metrics
 * stay deterministic, and only the interpretation is AI-generated.
 */

import type {
  MuscleGroup,
  MuscleGroupLoad,
  RecoveryLabel,
  RecoverySnapshot,
} from '@/types';
import { formatHoursMinutes } from './format';

export interface RecoveryInput {
  sessionsLast7Days: number;
  setsLast7Days: number;
  byMuscleGroup: MuscleGroupLoad[];
  /** Mean nightly sleep over the last 7 days, or null when none recorded. */
  averageSleepMinutesLast7Days: number | null;
  sleepNightsRecorded: number;
}

/** Thresholds are module-level so tests and the UI can reference them. */
export const RECOVERY_THRESHOLDS = {
  /** Sleep below this is treated as a meaningful recovery deficit. */
  lowSleepMinutes: 6 * 60,
  moderateSleepMinutes: 7 * 60,
  goodSleepMinutes: 8 * 60,
  /** Weekly session counts that start to indicate accumulated load. */
  highSessions: 6,
  veryHighSessions: 7,
  /** Weekly working-set counts across all muscle groups. */
  highSets: 90,
  veryHighSets: 120,
  /** Per-group weekly sets above which same-day repeat training is flagged. */
  groupHighSets: 12,
  /** Score boundaries for the three labels. */
  wellRecoveredScore: 75,
  moderateScore: 50,
} as const;

export function computeRecovery(input: RecoveryInput): RecoverySnapshot {
  const reasons: string[] = [];
  let score = 100;

  /* --- Sleep ----------------------------------------------------- */
  const sleep = input.averageSleepMinutesLast7Days;
  if (sleep == null || input.sleepNightsRecorded === 0) {
    reasons.push('No sleep recorded in the last 7 days, so sleep is not part of this score.');
  } else if (sleep < RECOVERY_THRESHOLDS.lowSleepMinutes) {
    score -= 22;
    reasons.push(
      `Average sleep ${formatHoursMinutes(sleep)} across ${input.sleepNightsRecorded} recorded ${nights(input.sleepNightsRecorded)}, below 6h.`,
    );
  } else if (sleep < RECOVERY_THRESHOLDS.moderateSleepMinutes) {
    score -= 10;
    reasons.push(
      `Average sleep ${formatHoursMinutes(sleep)} across ${input.sleepNightsRecorded} recorded ${nights(input.sleepNightsRecorded)}, below 7h.`,
    );
  } else if (sleep >= RECOVERY_THRESHOLDS.goodSleepMinutes) {
    score += 5;
    reasons.push(`Average sleep ${formatHoursMinutes(sleep)}, at or above 8h.`);
  } else {
    reasons.push(`Average sleep ${formatHoursMinutes(sleep)}.`);
  }

  /* --- Session frequency ----------------------------------------- */
  if (input.sessionsLast7Days >= RECOVERY_THRESHOLDS.veryHighSessions) {
    score -= 16;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days with no full rest day.`);
  } else if (input.sessionsLast7Days >= RECOVERY_THRESHOLDS.highSessions) {
    score -= 8;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days.`);
  } else if (input.sessionsLast7Days === 0) {
    reasons.push('No sessions recorded in the last 7 days.');
  } else {
    reasons.push(`${input.sessionsLast7Days} ${sessions(input.sessionsLast7Days)} in the last 7 days.`);
  }

  /* --- Total working sets ---------------------------------------- */
  if (input.setsLast7Days >= RECOVERY_THRESHOLDS.veryHighSets) {
    score -= 16;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days, a high weekly workload.`);
  } else if (input.setsLast7Days >= RECOVERY_THRESHOLDS.highSets) {
    score -= 8;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days.`);
  } else if (input.setsLast7Days > 0) {
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days.`);
  }

  /* --- Muscle groups trained again too soon ---------------------- */
  const crowded = input.byMuscleGroup.filter(
    (group) =>
      group.daysSinceLastTrained != null &&
      group.daysSinceLastTrained <= 1 &&
      group.setsLast7Days >= RECOVERY_THRESHOLDS.groupHighSets,
  );
  if (crowded.length > 0) {
    score -= Math.min(20, crowded.length * 10);
    for (const group of crowded) {
      reasons.push(
        `${labelFor(group.muscleGroup)} trained ${group.daysSinceLastTrained === 0 ? 'today' : 'yesterday'} and already at ${group.setsLast7Days} sets this week.`,
      );
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));

  return {
    label: labelForScore(clamped),
    score: clamped,
    reasons,
    sessionsLast7Days: input.sessionsLast7Days,
    setsLast7Days: input.setsLast7Days,
    averageSleepMinutesLast7Days: input.averageSleepMinutesLast7Days,
    sleepNightsRecorded: input.sleepNightsRecorded,
    byMuscleGroup: input.byMuscleGroup,
  };
}

export function labelForScore(score: number): RecoveryLabel {
  if (score >= RECOVERY_THRESHOLDS.wellRecoveredScore) return 'well_recovered';
  if (score >= RECOVERY_THRESHOLDS.moderateScore) return 'moderate_fatigue';
  return 'recovery_may_be_insufficient';
}

/* ------------------------------------------------------------------ */
/* Extra-exercise warning                                              */
/* ------------------------------------------------------------------ */

export type ExtraExerciseWarningLevel = 'none' | 'moderate' | 'high';

export interface ExtraExerciseWarning {
  level: ExtraExerciseWarningLevel;
  /** Plain-language reasons, same traceability convention as recovery reasons. */
  reasons: string[];
}

/**
 * Total-exercises-for-the-day thresholds, keyed by the recovery label already
 * computed for the week. The same count (e.g. 4) reads differently depending
 * on how recovered the person is: a crowded week makes it "too much", a
 * well-recovered one makes it merely "moderate".
 */
export const EXTRA_EXERCISE_THRESHOLDS: Record<RecoveryLabel, { moderate: number; high: number }> = {
  well_recovered: { moderate: 6, high: 8 },
  moderate_fatigue: { moderate: 4, high: 6 },
  recovery_may_be_insufficient: { moderate: 3, high: 4 },
};

/**
 * Should adding one more exercise today prompt a warning? Two independent
 * signals, either of which can raise the level:
 *
 * - The running total of exercises today, judged against this week's
 *   recovery label (session count, working sets, sleep).
 * - Whether the muscle group(s) this exercise works are already "crowded":
 *   trained within the last day and already at a high weekly set count —
 *   the same per-group signal `computeRecovery` uses, applied to the
 *   specific group being added rather than the whole week.
 */
export function assessExerciseAddition(
  recovery: RecoverySnapshot,
  totalExercisesIfAdded: number,
  addedMuscleGroups: MuscleGroup[],
): ExtraExerciseWarning {
  const thresholds = EXTRA_EXERCISE_THRESHOLDS[recovery.label];
  const reasons: string[] = [];
  let level: ExtraExerciseWarningLevel = 'none';

  if (totalExercisesIfAdded >= thresholds.high) {
    level = 'high';
    reasons.push(
      `That would be ${totalExercisesIfAdded} exercises today, with ${RECOVERY_LABEL_TEXT[recovery.label].toLowerCase()} this week.`,
    );
  } else if (totalExercisesIfAdded >= thresholds.moderate) {
    level = 'moderate';
    reasons.push(
      `That would be ${totalExercisesIfAdded} exercises today — worth noting given ${RECOVERY_LABEL_TEXT[recovery.label].toLowerCase()} this week.`,
    );
  }

  const crowdedGroups = recovery.byMuscleGroup.filter(
    (group) =>
      addedMuscleGroups.includes(group.muscleGroup) &&
      group.daysSinceLastTrained != null &&
      group.daysSinceLastTrained <= 1 &&
      group.setsLast7Days >= RECOVERY_THRESHOLDS.groupHighSets,
  );
  if (crowdedGroups.length > 0) {
    for (const group of crowdedGroups) {
      reasons.push(
        `${labelFor(group.muscleGroup)} was trained ${group.daysSinceLastTrained === 0 ? 'today' : 'yesterday'} and is already at ${group.setsLast7Days} sets this week.`,
      );
    }
    // Direct, specific overlap outweighs a merely "moderate" overall read.
    level = recovery.label === 'well_recovered' ? (level === 'none' ? 'moderate' : level) : 'high';
  }

  return { level, reasons };
}

export const RECOVERY_LABEL_TEXT: Record<RecoveryLabel, string> = {
  well_recovered: 'Well recovered',
  moderate_fatigue: 'Moderate accumulated fatigue',
  recovery_may_be_insufficient: 'Recovery may be insufficient',
};

/** Short form for tight spaces such as the dashboard tile. */
export const RECOVERY_LABEL_SHORT: Record<RecoveryLabel, string> = {
  well_recovered: 'Recovered',
  moderate_fatigue: 'Moderate load',
  recovery_may_be_insufficient: 'Low recovery',
};

/** An empty snapshot for a first-time user, so the UI never has to handle null. */
export function emptyRecovery(): RecoverySnapshot {
  return {
    label: 'well_recovered',
    score: 100,
    reasons: ['No training recorded yet.'],
    sessionsLast7Days: 0,
    setsLast7Days: 0,
    averageSleepMinutesLast7Days: null,
    sleepNightsRecorded: 0,
    byMuscleGroup: [],
  };
}

const GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  legs: 'Legs',
  glutes: 'Glutes',
  core: 'Core',
};

function labelFor(group: MuscleGroup): string {
  return GROUP_LABELS[group] ?? group;
}

const nights = (n: number): string => (n === 1 ? 'night' : 'nights');
const sessions = (n: number): string => (n === 1 ? 'session' : 'sessions');
