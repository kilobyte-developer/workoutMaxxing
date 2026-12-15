/**
 * Report generation.
 *
 * The Markdown export is a context document for another language model, so the
 * properties that matter are: real numbers, stated units and conventions,
 * `Not recorded` wherever something is missing, and a clear separation between
 * recorded facts, documented estimates and AI interpretation.
 *
 * The PDF is checked structurally — it must be self-contained (no remote
 * fonts, scripts or images) so a report renders with no connectivity.
 */

import type { NarrativeAnalysis, ReportData } from '@/types';
import { palette } from '@/constants/theme';
import { fakeServer } from './helpers/fakeSupabase';
import { __resetDatabases } from './mocks/expo-sqlite';
import { closeDatabase, getDatabase } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile } from '@/database/repositories/profileRepo';
import { saveCheckin } from '@/database/repositories/checkinRepo';
import { saveSleep } from '@/database/repositories/sleepRepo';
import {
  finishSession,
  getSessionExercises,
  logSet,
  startSession,
} from '@/database/repositories/workoutRepo';
import { newDraft, saveCardioSegments } from '@/database/repositories/cardioRepo';
import {
  bodyFatDelta,
  buildReportData,
  isReportEmpty,
  totalCalories,
  weekRange,
  weightDelta,
} from '@/features/reports/reportData';
import { buildMarkdownReport, markdownFileName } from '@/features/reports/markdown';
import { buildPdfHtml, pdfFileName } from '@/features/reports/pdf';
import { exerciseById } from '@/data/exerciseCatalog';
import { currentWeekStart, todayLocalDate } from '@/utils/date';

/**
 * `jest.mock` is hoisted above the imports by babel-plugin-jest-hoist, so it
 * takes effect regardless of where it appears in the file.
 */
jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'test-user';
const TODAY = todayLocalDate();
const WEEK = currentWeekStart();
const bench = exerciseById('barbell-bench-press')!;

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  fakeServer.reset();
  syncEngine.setUser(USER_ID);
  syncEngine.setOnline(false);
  await getDatabase();
  await ensureProfile({ id: USER_ID, email: null, displayName: 'Tester', avatarUrl: null });
});

/** Record a realistic day: a session with sets, cardio and sleep. */
async function seedTrainingDay() {
  await saveCheckin({ userId: USER_ID, weightKg: 82.4, bodyFatPercentage: 16.8 });
  await saveSleep({
    userId: USER_ID,
    sleepStartedAt: new Date(
      new Date(`${TODAY}T00:00:00`).getTime() - 60 * 60 * 1000,
    ).toISOString(),
    wakeUpAt: new Date(new Date(`${TODAY}T00:00:00`).getTime() + 6 * 60 * 60 * 1000).toISOString(),
  });

  const session = await startSession({
    userId: USER_ID,
    date: TODAY,
    exercises: [{ exercise: bench, targetSets: 3, targetRepsMin: 6, targetRepsMax: 10 }],
  });
  const exercise = (await getSessionExercises(session.id))[0]!;

  for (const [index, weight] of [60, 65, 70].entries()) {
    await logSet({
      userId: USER_ID,
      workoutExercise: exercise,
      session,
      weightKg: weight,
      reps: 8 - index,
      restBeforeSeconds: index === 0 ? null : 120,
      bodyWeightKg: 82.4,
    });
  }

  await saveCardioSegments(
    session,
    [
      { ...newDraft('walking', 'treadmill'), duration_seconds: 600, distance_km: 0.8 },
      { ...newDraft('jogging', 'treadmill'), duration_seconds: 900, distance_km: 2 },
    ],
    82.4,
  );

  await finishSession(session.id, 'completed');
  return session;
}

const narrative = (): NarrativeAnalysis => ({
  summary: 'Three sets of bench press and 25 minutes of cardio.',
  observations: [
    {
      title: 'Pressing volume is low',
      detail: 'Only three working sets of horizontal pressing this period.',
      evidence: 'Chest: 3 sets, 1 session.',
    },
  ],
  nextPeriodSuggestions: ['Add a second pressing day.'],
  generatedAt: new Date().toISOString(),
  model: 'gemini-2.5-flash',
});

describe('report assembly', () => {
  it('builds a report from logged records', async () => {
    await seedTrainingDay();
    const report = await buildReportData({ userId: USER_ID, range: weekRange(WEEK) });

    expect(report.sessionsCompleted).toBe(1);
    expect(report.totals.setCount).toBe(3);
    expect(report.totals.totalReps).toBe(8 + 7 + 6);
    expect(report.totals.volumeKg).toBe(60 * 8 + 65 * 7 + 70 * 6);
    expect(report.exercises).toHaveLength(1);
    expect(report.exercises[0]!.exerciseName).toBe(bench.name);
    expect(report.cardio.durationSeconds).toBe(1500);
    expect(report.sleep).toHaveLength(1);
    expect(report.prs.length).toBeGreaterThan(0);
    expect(isReportEmpty(report)).toBe(false);
  });

  it('plots the estimated 1RM of a real set, not top weight with another set\'s reps', async () => {
    await seedTrainingDay();
    const report = await buildReportData({ userId: USER_ID, range: weekRange(WEEK) });
    const series = report.strengthProgression.find((entry) => entry.exerciseId === bench.id)!;

    // 70 x 6 is the best set: 70 * (1 + 6/30) = 84. Pairing 70 kg with the
    // 8 reps done at 60 kg used to claim 88.67.
    expect(series.points).toEqual([{ date: TODAY, topWeightKg: 70, estimated1RM: 84 }]);
    expect(series.points[0]!.estimated1RM).toBe(report.exercises[0]!.bestEstimated1RM);
  });

  it('adds strength and cardio energy without double counting', async () => {
    await seedTrainingDay();
    const report = await buildReportData({ userId: USER_ID, range: weekRange(WEEK) });

    expect(totalCalories(report)).toBe(
      Math.round(report.totals.strengthCalories + report.cardio.calories),
    );
    expect(report.totals.strengthCalories).toBeGreaterThan(0);
    expect(report.cardio.calories).toBeGreaterThan(0);
  });

  it('reports an empty period honestly rather than inventing figures', async () => {
    const report = await buildReportData({
      userId: USER_ID,
      range: { start: '2020-01-06', end: '2020-01-12' },
    });

    expect(isReportEmpty(report)).toBe(true);
    expect(report.totals.setCount).toBe(0);
    expect(report.startWeightKg).toBeNull();
    expect(report.endWeightKg).toBeNull();
    expect(weightDelta(report)).toBeNull();
    expect(bodyFatDelta(report)).toBeNull();
  });

  it('records why AI analysis is missing when it is', async () => {
    await seedTrainingDay();
    const report = await buildReportData({
      userId: USER_ID,
      range: weekRange(WEEK),
      aiUnavailableReason: 'The device was offline.',
    });

    expect(report.ai).toBeNull();
    expect(report.aiUnavailableReason).toBe('The device was offline.');
  });
});

describe('markdown export', () => {
  let report: ReportData;

  beforeEach(async () => {
    await seedTrainingDay();
    report = await buildReportData({
      userId: USER_ID,
      range: weekRange(WEEK),
      ai: narrative(),
    });
  });

  it('states the period, units and generation time up front', () => {
    const markdown = buildMarkdownReport(report);
    expect(markdown).toContain('# WorkoutMaxxing Training Report');
    expect(markdown).toContain(`**Period:** ${report.range.start} to ${report.range.end}`);
    expect(markdown).toContain('**Weight unit:** kilograms');
    expect(markdown).toContain(report.generatedAt);
  });

  it('explains how every metric is produced and how reliable it is', () => {
    const markdown = buildMarkdownReport(report);
    expect(markdown).toContain('## 0. Measurement conventions');
    expect(markdown).toContain('| Metric | How it is produced | Reliability |');
    expect(markdown).toContain('Recorded');
    expect(markdown).toContain('Estimated');
    expect(markdown).toMatch(/Epley/);
    expect(markdown).toMatch(/net of resting metabolism/i);
  });

  it('separates recorded facts from AI interpretation', () => {
    const markdown = buildMarkdownReport(report);
    expect(markdown).toContain('## 11. AI analysis (AI interpretation)');
    expect(markdown).toContain('model-generated interpretation, not recorded data');
    expect(markdown).toContain('Pressing volume is low');
    expect(markdown).toContain('*Supporting data:*');
  });

  it('includes real numbers in structured tables', () => {
    const markdown = buildMarkdownReport(report);
    expect(markdown).toContain('## 3. Exercise-wise performance (Recorded)');
    expect(markdown).toContain(bench.name);
    expect(markdown).toContain('| Exercise | Primary muscle | Sessions | Sets |');
    expect(markdown).toContain('## 8. Cardio (Recorded, calories estimated)');
    expect(markdown).toContain('walking');
    expect(markdown).toContain('jogging');
  });

  it('writes "Not recorded" rather than fabricating a missing value', async () => {
    const empty = await buildReportData({
      userId: USER_ID,
      range: { start: '2020-01-06', end: '2020-01-12' },
      aiUnavailableReason: 'Not requested.',
    });
    const markdown = buildMarkdownReport(empty);

    expect(markdown).toContain('Not recorded');
    expect(markdown).toContain('No body-weight check-ins were recorded in this period.');
    expect(markdown).toContain('No sets were logged in this period.');
    expect(markdown).toContain('No cardio was recorded in this period.');
    expect(markdown).toContain('No sleep was recorded in this period.');
    expect(markdown).toContain('AI analysis was not available for this report.');
    // And it must not claim zeroes are measurements.
    expect(markdown).not.toMatch(/Starting weight: 0 kg/);
  });

  it('carries no motivational filler', () => {
    const markdown = buildMarkdownReport(report).toLowerCase();
    for (const filler of ['keep it up', 'crush it', 'amazing work', 'you got this', 'beast mode']) {
      expect(markdown).not.toContain(filler);
    }
  });

  it('ends with questions that help another model use the document', () => {
    const markdown = buildMarkdownReport(report);
    expect(markdown).toContain('## 12. Suggested questions for an analysing model');
    expect(markdown).toContain('State clearly when the data is insufficient');
  });

  it('names the file by its date range', () => {
    expect(markdownFileName(report)).toBe(
      `workoutmaxxing-report-${report.range.start}-to-${report.range.end}.md`,
    );
  });

  it('escapes pipes so a value cannot break a table row', async () => {
    const withPipe = {
      ...report,
      exercises: [
        { ...report.exercises[0]!, exerciseName: 'Bench | Press' },
      ],
    };
    const markdown = buildMarkdownReport(withPipe);
    expect(markdown).toContain('Bench \\| Press');
  });
});

describe('pdf export', () => {
  let report: ReportData;

  beforeEach(async () => {
    await seedTrainingDay();
    report = await buildReportData({
      userId: USER_ID,
      range: weekRange(WEEK),
      ai: narrative(),
    });
  });

  it('produces a complete HTML document', () => {
    const html = buildPdfHtml(report);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('</html>');
    expect(html).toContain('<title>WorkoutMaxxing Report');
  });

  it('is entirely self-contained, so it renders offline', () => {
    const html = buildPdfHtml(report);
    // No remote fonts, stylesheets, images or scripts of any kind.
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/i);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img[^>]+src=["']https?:/i);
    expect(html).not.toContain('@import');
    expect(html).not.toContain('fonts.googleapis.com');
  });

  it('includes charts and anatomy figures as inline SVG', () => {
    const html = buildPdfHtml(report);
    expect(html).toContain('<svg');
    expect(html).toContain('xmlns="http://www.w3.org/2000/svg"');
    // The anatomy figure's mirror transform, proving a figure was rendered.
    expect(html).toContain('scale(-1, 1)');
  });

  it('uses the app theme and carries the branding', () => {
    const html = buildPdfHtml(report);
    // Asserted against the tokens rather than literal hexes: the point of the
    // test is that the export tracks the app's theme, so retuning the palette
    // should not require editing this file.
    expect(html).toContain(palette.accent);
    expect(html).toContain(palette.base);
    expect(html).toContain('WORKOUT<strong>MAXXING</strong>');
  });

  it('covers every required section', () => {
    const html = buildPdfHtml(report);
    for (const heading of [
      'Summary',
      'Body composition',
      'Strength progression',
      'Muscle-group volume',
      'Cardio &amp; recovery',
      'AI analysis',
    ]) {
      expect(html).toContain(heading);
    }
    expect(html).toContain('Personal records');
  });

  it('labels estimates as estimates', () => {
    const html = buildPdfHtml(report);
    expect(html).toMatch(/Energy figures are estimates/i);
    expect(html).toMatch(/approximations, not measurements/i);
    expect(html).toMatch(/not a physiological measurement/i);
  });

  it('says so plainly when AI analysis is unavailable', async () => {
    const withoutAI = await buildReportData({
      userId: USER_ID,
      range: weekRange(WEEK),
      aiUnavailableReason: 'The device was offline.',
    });
    const html = buildPdfHtml(withoutAI);

    expect(html).toContain('AI analysis was not available for this report');
    expect(html).toContain('The device was offline.');
    expect(html).toContain('deterministically derived and is unaffected');
  });

  it('shows honest placeholders instead of empty axes for a blank period', async () => {
    const empty = await buildReportData({
      userId: USER_ID,
      range: { start: '2020-01-06', end: '2020-01-12' },
    });
    const html = buildPdfHtml(empty);

    expect(html).toContain('No training days recorded in this period');
    expect(html).toContain('No body-weight check-ins recorded');
    expect(html).toContain('No cardio was recorded in this period');
  });

  it('escapes user-supplied text', async () => {
    const injected = {
      ...report,
      profile: report.profile
        ? { ...report.profile, display_name: '<script>alert(1)</script>' }
        : null,
    };
    const html = buildPdfHtml(injected);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('names the file by its date range', () => {
    expect(pdfFileName(report)).toBe(
      `workoutmaxxing-report-${report.range.start}-to-${report.range.end}.pdf`,
    );
  });
});
