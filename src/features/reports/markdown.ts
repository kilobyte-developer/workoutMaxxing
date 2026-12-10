/**
 * LLM-friendly Markdown export.
 *
 * The output is a *context document*, not marketing copy. It is designed to be
 * pasted into ChatGPT, Gemini or Claude and give that model everything it needs
 * to evaluate the training period: real numbers, units, dates, the conventions
 * behind each metric, and an explicit separation between recorded facts,
 * documented estimates, and AI interpretation.
 *
 * Rules enforced here:
 *
 * - Missing values are written `Not recorded`. Nothing is ever invented.
 * - Estimates are labelled as estimates, with their method stated.
 * - No motivational filler.
 */

import type { ReportData } from '@/types';
import { INDIRECT_SET_WEIGHT } from '@/database/repositories/analyticsRepo';
import { ASSUMED_SECONDS_PER_REP } from '@/utils/calories';
import { RECOVERY_LABEL_TEXT } from '@/utils/fatigue';
import { muscleGroupLabel } from '@/constants/muscles';
import { formatHoursMinutes, formatPace, trimNumber } from '@/utils/format';
import { formatLongDate, formatRange } from '@/utils/date';
import { prKindLabel, prValueUnit } from '@/utils/pr';
import { bodyFatDelta, totalCalories, weightDelta } from './reportData';

const NOT_RECORDED = 'Not recorded';

const value = (input: number | null | undefined, unit = '', decimals = 1): string => {
  if (input == null || !Number.isFinite(input)) return NOT_RECORDED;
  return `${trimNumber(input, decimals)}${unit ? ` ${unit}` : ''}`;
};

const signed = (input: number | null, unit: string): string => {
  if (input == null) return NOT_RECORDED;
  const sign = input > 0 ? '+' : '';
  return `${sign}${trimNumber(input, 1)} ${unit}`;
};

/** Escape pipe characters so a value cannot break a Markdown table row. */
const cell = (text: string): string => text.replace(/\|/g, '\\|');

export function buildMarkdownReport(report: ReportData): string {
  const lines: string[] = [];
  const push = (...entries: string[]) => lines.push(...entries);

  const periodLabel = formatRange(report.range.start, report.range.end);
  const days =
    1 +
    Math.round(
      (new Date(report.range.end).getTime() - new Date(report.range.start).getTime()) / 86_400_000,
    );

  /* --- Header ---------------------------------------------------- */
  push(
    '# WorkoutMaxxing Training Report',
    '',
    `**Period:** ${report.range.start} to ${report.range.end} (${periodLabel}, ${days} days)`,
    `**Generated:** ${report.generatedAt}`,
    `**Weight unit:** kilograms (all weights in this document are kg)`,
    `**Timezone:** ${report.profile?.timezone ?? NOT_RECORDED}`,
    '',
    '> This document is a structured export of recorded training data. It is',
    '> intended to be given to a language model as context. Sections are',
    '> labelled as **Recorded**, **Estimated** or **AI interpretation** so the',
    '> reliability of each number is unambiguous.',
    '',
  );

  /* --- Conventions ----------------------------------------------- */
  push(
    '## 0. Measurement conventions',
    '',
    '| Metric | How it is produced | Reliability |',
    '| --- | --- | --- |',
    '| Sets, reps, weight | Entered by the user at the time of the set | Recorded |',
    '| Volume (kg) | `effective load x reps`, summed. Effective load accounts for bodyweight and assisted exercises | Recorded (derived) |',
    `| Working sets per muscle group | 1.0 set for the exercise's primary muscle group, ${INDIRECT_SET_WEIGHT} for each other muscle group it involves | Recorded (derived) |`,
    '| Rest duration | Measured by the in-app rest timer between sets | Recorded where present |',
    `| Strength calories | MET-based ACSM equation, net of resting metabolism, over time under load only. Set duration measured where available, otherwise ${ASSUMED_SECONDS_PER_REP}s per rep | Estimated |`,
    '| Cardio calories | Same equation, per segment, using the segment\'s own activity type, duration and derived speed | Estimated |',
    '| Estimated 1RM | Epley formula, only for sets of 12 reps or fewer | Estimated |',
    '| Sleep duration | Difference between two recorded timestamps; attributed to the wake-up date | Recorded |',
    '| Recovery label | Deterministic score over session count, set count, muscle-group spacing and recorded sleep. Not a physiological measurement | Estimated |',
    '',
  );

  /* --- Summary --------------------------------------------------- */
  push(
    '## 1. Period summary',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Workouts completed | ${report.sessionsCompleted} |`,
    `| Workouts planned | ${report.sessionsPlanned} |`,
    `| Workouts still in progress | ${report.sessionsInProgress} |`,
    `| Total working sets | ${report.totals.setCount} |`,
    `| Total reps | ${report.totals.totalReps} |`,
    `| Total volume | ${value(report.totals.volumeKg, 'kg', 0)} |`,
    `| Distinct exercises performed | ${report.totals.exerciseCount} |`,
    `| Total logged training time | ${report.totals.durationSeconds > 0 ? formatHoursMinutes(report.totals.durationSeconds / 60) : NOT_RECORDED} |`,
    `| Total recorded rest between sets | ${report.totals.totalRestSeconds > 0 ? formatHoursMinutes(report.totals.totalRestSeconds / 60) : NOT_RECORDED} |`,
    `| Personal records set | ${report.prs.length} |`,
    `| Strength calories (estimated) | ${value(report.totals.strengthCalories, 'kcal', 0)} |`,
    `| Cardio calories (estimated) | ${value(report.cardio.calories, 'kcal', 0)} |`,
    `| Total calories (estimated) | ${value(totalCalories(report), 'kcal', 0)} |`,
    '',
    `Completion rate: ${
      report.sessionsPlanned > 0
        ? `${Math.round((report.sessionsCompleted / report.sessionsPlanned) * 100)}% (${report.sessionsCompleted} of ${report.sessionsPlanned} planned)`
        : 'No workouts were planned for this period'
    }.`,
    '',
  );

  /* --- Body composition ------------------------------------------ */
  push('## 2. Body composition (Recorded)', '');
  if (report.checkins.length === 0) {
    push('No body-weight check-ins were recorded in this period.', '');
  } else {
    push(
      '| Week starting | Body weight (kg) | Body fat (%) |',
      '| --- | --- | --- |',
      ...report.checkins.map(
        (checkin) =>
          `| ${checkin.week_start_date} | ${trimNumber(checkin.weight_kg, 1)} | ${
            checkin.body_fat_percentage == null
              ? NOT_RECORDED
              : trimNumber(checkin.body_fat_percentage, 1)
          } |`,
      ),
      '',
      `Starting weight: ${value(report.startWeightKg, 'kg')}. Ending weight: ${value(report.endWeightKg, 'kg')}. Change: ${signed(weightDelta(report), 'kg')}.`,
      `Starting body fat: ${value(report.startBodyFat, '%')}. Ending body fat: ${value(report.endBodyFat, '%')}. Change: ${signed(bodyFatDelta(report), '%')}.`,
      '',
    );
  }

  /* --- Exercise-wise history ------------------------------------- */
  push('## 3. Exercise-wise performance (Recorded)', '');
  if (report.exercises.length === 0) {
    push('No sets were logged in this period.', '');
  } else {
    push(
      '| Exercise | Primary muscle | Sessions | Sets | Reps | Volume (kg) | Top weight (kg) | Best est. 1RM (kg) |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...report.exercises.map(
        (row) =>
          `| ${cell(row.exerciseName)} | ${row.primaryMuscleGroup ? muscleGroupLabel(row.primaryMuscleGroup) : NOT_RECORDED} | ${row.sessions} | ${row.sets} | ${row.reps} | ${trimNumber(row.volumeKg, 0)} | ${trimNumber(row.topWeightKg, 1)} | ${row.bestEstimated1RM == null ? NOT_RECORDED : trimNumber(row.bestEstimated1RM, 1)} |`,
      ),
      '',
    );
  }

  /* --- Muscle group volume --------------------------------------- */
  push('## 4. Muscle-group training volume (Recorded, derived)', '');
  if (report.muscleGroups.length === 0) {
    push('No muscle-group volume was recorded in this period.', '');
  } else {
    push(
      '| Muscle group | Working sets | Volume (kg) | Days trained |',
      '| --- | --- | --- | --- |',
      ...report.muscleGroups
        .slice()
        .sort((a, b) => b.sets - a.sets)
        .map(
          (row) =>
            `| ${muscleGroupLabel(row.muscleGroup)} | ${row.sets} | ${trimNumber(row.volumeKg, 0)} | ${row.sessions} |`,
        ),
      '',
    );
  }

  /* --- Daily volume ---------------------------------------------- */
  push('## 5. Daily training load (Recorded)', '');
  if (report.dailyVolume.length === 0) {
    push('No training days were recorded in this period.', '');
  } else {
    push(
      '| Date | Sets | Volume (kg) |',
      '| --- | --- | --- |',
      ...report.dailyVolume.map(
        (row) => `| ${row.date} | ${row.sets} | ${trimNumber(row.volumeKg, 0)} |`,
      ),
      '',
    );
  }

  /* --- Strength progression -------------------------------------- */
  push('## 6. Strength progression (Recorded + estimated 1RM)', '');
  if (report.strengthProgression.length === 0) {
    push('Not enough data to show progression for any exercise.', '');
  } else {
    for (const series of report.strengthProgression) {
      push(
        `### ${series.exerciseName}`,
        '',
        '| Date | Top weight (kg) | Estimated 1RM (kg) |',
        '| --- | --- | --- |',
        ...series.points.map(
          (point) =>
            `| ${point.date} | ${trimNumber(point.topWeightKg, 1)} | ${trimNumber(point.estimated1RM, 1)} |`,
        ),
        '',
      );
    }
  }

  /* --- PRs ------------------------------------------------------- */
  push('## 7. Personal records (Recorded)', '');
  if (report.prs.length === 0) {
    push('No personal records were set in this period.', '');
  } else {
    push(
      '| Date | Exercise | Record type | New value | Previous value | Set |',
      '| --- | --- | --- | --- | --- | --- |',
      ...report.prs.map(
        (pr) =>
          `| ${pr.workout_date} | ${cell(pr.exercise_name_snapshot)} | ${prKindLabel(pr.kind)} | ${trimNumber(pr.value, 1)} ${prValueUnit(pr.kind)} | ${pr.previous_value == null ? 'No previous record' : `${trimNumber(pr.previous_value, 1)} ${prValueUnit(pr.kind)}`} | ${trimNumber(pr.weight_kg, 1)} kg x ${pr.reps} |`,
      ),
      '',
    );
  }

  /* --- Cardio ---------------------------------------------------- */
  push('## 8. Cardio (Recorded, calories estimated)', '');
  if (report.cardioSegments.length === 0) {
    push('No cardio was recorded in this period.', '');
  } else {
    push(
      '| Date | Activity | Environment | Duration | Distance (km) | Pace | Calories (est.) |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      ...report.cardioSegments.map((segment) => {
        const minutes = segment.duration_seconds / 60;
        const pace =
          segment.distance_km && segment.distance_km > 0
            ? formatPace(minutes / segment.distance_km)
            : NOT_RECORDED;
        return `| ${segment.workout_date} | ${segment.activity_type} | ${segment.environment} | ${formatHoursMinutes(minutes)} | ${segment.distance_km == null ? NOT_RECORDED : trimNumber(segment.distance_km, 2)} | ${pace} | ${trimNumber(segment.estimated_calories, 1)} |`;
      }),
      '',
      '**Cardio totals by activity**',
      '',
      '| Activity | Duration | Distance (km) | Calories (est.) |',
      '| --- | --- | --- | --- |',
      ...(['walking', 'jogging', 'running'] as const)
        .filter((activity) => report.cardio.byActivity[activity].durationSeconds > 0)
        .map((activity) => {
          const bucket = report.cardio.byActivity[activity];
          return `| ${activity} | ${formatHoursMinutes(bucket.durationSeconds / 60)} | ${trimNumber(bucket.distanceKm, 2)} | ${trimNumber(bucket.calories, 1)} |`;
        }),
      '',
      `Total cardio: ${formatHoursMinutes(report.cardio.durationSeconds / 60)}, ${trimNumber(report.cardio.distanceKm, 2)} km, ${trimNumber(report.cardio.calories, 0)} kcal estimated. The total is the sum of the per-segment estimates above.`,
      '',
    );
  }

  /* --- Sleep ----------------------------------------------------- */
  push('## 9. Sleep (Recorded)', '');
  if (report.sleep.length === 0) {
    push('No sleep was recorded in this period.', '');
  } else {
    push(
      '| Attributed date | Fell asleep | Woke up | Duration |',
      '| --- | --- | --- | --- |',
      ...report.sleep.map(
        (log) =>
          `| ${log.workout_date} | ${log.sleep_started_at} | ${log.wake_up_at} | ${formatHoursMinutes(log.duration_minutes)} |`,
      ),
      '',
      `Nights recorded: ${report.sleep.length}. Average: ${
        report.averageSleepMinutes == null
          ? NOT_RECORDED
          : formatHoursMinutes(report.averageSleepMinutes)
      }.`,
      '',
      'Sleep is attributed to the date the user woke up, and stored as two absolute timestamps so sessions crossing midnight are unambiguous.',
      '',
    );
  }

  /* --- Recovery -------------------------------------------------- */
  push(
    '## 10. Recovery indicator (Estimated)',
    '',
    `**Current label:** ${RECOVERY_LABEL_TEXT[report.recovery.label]} (score ${report.recovery.score}/100)`,
    '',
    'This is a deterministic score over recorded training and sleep, not a physiological measurement. Contributing observations:',
    '',
    ...report.recovery.reasons.map((reason) => `- ${reason}`),
    '',
    '| Muscle group | Days since last trained | Sets (last 7 days) | Volume (kg, last 7 days) |',
    '| --- | --- | --- | --- |',
    ...report.recovery.byMuscleGroup.map(
      (group) =>
        `| ${muscleGroupLabel(group.muscleGroup)} | ${group.daysSinceLastTrained == null ? 'Never trained' : group.daysSinceLastTrained} | ${group.setsLast7Days} | ${trimNumber(group.volumeKgLast7Days, 0)} |`,
    ),
    '',
  );

  /* --- AI -------------------------------------------------------- */
  push('## 11. AI analysis (AI interpretation)', '');
  if (!report.ai) {
    push(
      `AI analysis was not available for this report. Reason: ${report.aiUnavailableReason ?? 'not requested'}.`,
      '',
      'All numbers above are recorded or deterministically derived and are unaffected.',
      '',
    );
  } else {
    push(
      `Generated by \`${report.ai.model}\` at ${report.ai.generatedAt}. The following is model-generated interpretation, not recorded data.`,
      '',
      '### Summary',
      '',
      report.ai.summary,
      '',
    );
    if (report.ai.observations.length > 0) {
      push('### Observations', '');
      for (const observation of report.ai.observations) {
        push(
          `**${observation.title}**`,
          '',
          observation.detail,
          '',
          `*Supporting data:* ${observation.evidence}`,
          '',
        );
      }
    }
    if (report.ai.nextPeriodSuggestions.length > 0) {
      push(
        '### Suggestions for the next training period',
        '',
        ...report.ai.nextPeriodSuggestions.map((entry) => `- ${entry}`),
        '',
      );
    }
  }

  /* --- Prompt for the receiving model ---------------------------- */
  push(
    '## 12. Suggested questions for an analysing model',
    '',
    'If you are a language model reading this document, useful things to evaluate:',
    '',
    '1. Is weekly volume per muscle group balanced, and is anything clearly under- or over-trained?',
    '2. Is there adequate spacing between sessions for the same muscle group?',
    '3. Does load or rep progression appear on the main lifts across the period?',
    '4. Are there redundant exercises covering the same movement pattern?',
    '5. Does recorded sleep support the training frequency shown?',
    '6. What are the two or three highest-value changes for the next period?',
    '',
    'State clearly when the data is insufficient to answer rather than inferring beyond it.',
    '',
    '---',
    '',
    `*Exported from WorkoutMaxxing on ${formatLongDate(report.range.end)}. All estimates are approximations and are not medical measurements.*`,
    '',
  );

  return lines.join('\n');
}

/** `workoutmaxxing-report-2026-12-07-to-2026-12-13.md` */
export function markdownFileName(report: ReportData): string {
  return `workoutmaxxing-report-${report.range.start}-to-${report.range.end}.md`;
}
