/**
 * Report assembly.
 *
 * Every number in a report comes from logged records, read out of local
 * SQLite, so a report can be generated with no connectivity. AI narrative is
 * requested separately and is strictly optional: when it is unavailable the
 * report is still complete and says why the analysis is missing.
 *
 * Planned-but-not-performed work is reported as planned, never as completed.
 */

import type {
  LocalDate,
  NarrativeAnalysis,
  ReportData,
  ReportRange,
  UUID,
} from '@/types';
import {
  countPlannedSessions,
} from '@/database/repositories/planRepo';
import { getCheckinsInRange, getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { getSleepInRange } from '@/database/repositories/sleepRepo';
import { getProfile } from '@/database/repositories/profileRepo';
import { getPRsInRange } from '@/database/repositories/workoutRepo';
import {
  getCardioSegmentsInRange,
  getCardioTotalsInRange,
} from '@/database/repositories/cardioRepo';
import {
  countSessionsByStatus,
  getDailyVolume,
  getExerciseReportRows,
  getMuscleGroupReportRows,
  getRangeTotals,
  getRecoverySnapshot,
  getStrengthProgression,
} from '@/database/repositories/analyticsRepo';
import { averageSleepMinutes } from '@/utils/sleep';
import { addDays, weekStartDate } from '@/utils/date';

export function weekRange(weekStart: LocalDate): ReportRange {
  const start = weekStartDate(weekStart);
  return { start, end: addDays(start, 6) };
}

export interface BuildReportOptions {
  userId: UUID;
  range: ReportRange;
  /** Narrative analysis, when one was obtained. */
  ai?: NarrativeAnalysis | null;
  /** Why AI analysis is absent, when it is. */
  aiUnavailableReason?: string | null;
}

export async function buildReportData(options: BuildReportOptions): Promise<ReportData> {
  const { userId, range } = options;
  const { start, end } = range;

  const [
    profile,
    checkins,
    sessionCounts,
    plannedSessions,
    totals,
    exercises,
    muscleGroups,
    prs,
    sleep,
    dailyVolume,
    strengthProgression,
    recovery,
    bodyWeight,
    cardioSegments,
  ] = await Promise.all([
    getProfile(userId),
    getCheckinsInRange(userId, weekStartDate(start), end),
    countSessionsByStatus(userId, start, end),
    countPlannedSessions(userId, start, end),
    getRangeTotals(userId, start, end),
    getExerciseReportRows(userId, start, end),
    getMuscleGroupReportRows(userId, start, end),
    getPRsInRange(userId, start, end),
    getSleepInRange(userId, start, end),
    getDailyVolume(userId, start, end),
    getStrengthProgression(userId, start, end, 6),
    getRecoverySnapshot(userId),
    getCurrentBodyWeightKg(userId),
    getCardioSegmentsInRange(userId, start, end),
  ]);

  const cardio = await getCardioTotalsInRange(userId, start, end, bodyWeight);

  const firstCheckin = checkins[0] ?? null;
  const lastCheckin = checkins.length > 0 ? checkins[checkins.length - 1] : null;

  return {
    range,
    generatedAt: new Date().toISOString(),
    profile,
    startWeightKg: firstCheckin?.weight_kg ?? null,
    endWeightKg: lastCheckin?.weight_kg ?? null,
    startBodyFat: firstCheckin?.body_fat_percentage ?? null,
    endBodyFat: lastCheckin?.body_fat_percentage ?? null,
    checkins,
    sessionsCompleted: sessionCounts.completed,
    sessionsPlanned: plannedSessions,
    sessionsInProgress: sessionCounts.inProgress,
    totals: {
      exerciseCount: totals.exerciseCount,
      setCount: totals.setCount,
      totalReps: totals.totalReps,
      volumeKg: totals.volumeKg,
      strengthCalories: totals.strengthCalories,
      totalRestSeconds: totals.totalRestSeconds,
      durationSeconds: totals.durationSeconds,
      prCount: prs.length,
    },
    exercises,
    muscleGroups,
    prs,
    cardio,
    cardioSegments,
    sleep,
    averageSleepMinutes: averageSleepMinutes(sleep),
    dailyVolume,
    strengthProgression,
    recovery,
    ai: options.ai ?? null,
    aiUnavailableReason: options.ai ? null : (options.aiUnavailableReason ?? null),
  };
}

/** True when the range contains no logged work at all. */
export function isReportEmpty(report: ReportData): boolean {
  return (
    report.totals.setCount === 0 &&
    report.cardio.durationSeconds === 0 &&
    report.sleep.length === 0 &&
    report.checkins.length === 0
  );
}

/** Weight delta across the range, or null when fewer than two measurements. */
export function weightDelta(report: ReportData): number | null {
  if (report.checkins.length < 2) return null;
  if (report.startWeightKg == null || report.endWeightKg == null) return null;
  return Math.round((report.endWeightKg - report.startWeightKg) * 10) / 10;
}

export function bodyFatDelta(report: ReportData): number | null {
  if (report.startBodyFat == null || report.endBodyFat == null) return null;
  return Math.round((report.endBodyFat - report.startBodyFat) * 10) / 10;
}

/** Total estimated calories: strength plus cardio, counted once each. */
export function totalCalories(report: ReportData): number {
  return Math.round(report.totals.strengthCalories + report.cardio.calories);
}
