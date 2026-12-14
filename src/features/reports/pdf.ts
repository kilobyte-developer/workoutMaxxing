/**
 * Premium PDF report.
 *
 * Built as styled HTML for `expo-print`. Everything is self-contained — inline
 * SVG charts, inline SVG anatomy figures, no remote fonts, no remote images —
 * so a report renders identically with no connectivity.
 *
 * The layout is deliberately editorial rather than a dump of tables: a dark
 * cover page, a stat band, then one themed section per topic with its chart
 * first and its table as supporting detail.
 */

import type { MuscleGroup, ReportData } from '@/types';
import { palette } from '@/constants/theme';
import { MUSCLE_GROUPS, muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { exerciseById } from '@/data/exerciseCatalog';
import { RECOVERY_LABEL_TEXT } from '@/utils/fatigue';
import { formatHoursMinutes, formatPace, trimNumber } from '@/utils/format';
import { formatDayMonth, formatRange, parseLocalDate } from '@/utils/date';
import { prKindLabel, prValueUnit } from '@/utils/pr';
import { bodyFatDelta, totalCalories, weightDelta } from './reportData';
import {
  anatomySvg,
  barChartSvg,
  distributionSvg,
  emptyChartSvg,
  escapeXml,
  lineChartSvg,
} from './svg';

const NOT_RECORDED = 'Not recorded';

const num = (input: number | null | undefined, decimals = 1): string =>
  input == null || !Number.isFinite(input) ? NOT_RECORDED : trimNumber(input, decimals);

const signed = (input: number | null, unit: string): string => {
  if (input == null) return NOT_RECORDED;
  if (input === 0) return `0 ${unit}`;
  return `${input > 0 ? '+' : '−'}${trimNumber(Math.abs(input), 1)} ${unit}`;
};

export function buildPdfHtml(report: ReportData): string {
  const period = formatRange(report.range.start, report.range.end);
  const athlete = report.profile?.display_name?.trim() || 'Athlete';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>WorkoutMaxxing Report — ${escapeXml(period)}</title>
<style>${styles()}</style>
</head>
<body>
${coverPage(report, athlete, period)}
${summaryPage(report)}
${bodyCompositionPage(report)}
${strengthPage(report)}
${muscleGroupPage(report)}
${cardioSleepPage(report)}
${aiPage(report)}
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* Pages                                                              */
/* ------------------------------------------------------------------ */

function coverPage(report: ReportData, athlete: string, period: string): string {
  const days =
    1 +
    Math.round(
      (parseLocalDate(report.range.end).getTime() - parseLocalDate(report.range.start).getTime()) /
        86_400_000,
    );

  return `<section class="page cover">
  <div class="cover-glow"></div>
  <header class="brand">
    <span class="brand-mark">${wordmarkSvg()}</span>
    <span class="brand-name">WORKOUT<strong>MAXXING</strong></span>
  </header>

  <div class="cover-body">
    <p class="eyebrow">Performance report</p>
    <h1 class="cover-title">${escapeXml(period)}</h1>
    <p class="cover-sub">${escapeXml(athlete)} · ${days} day${days === 1 ? '' : 's'} · ${report.range.start} to ${report.range.end}</p>

    <div class="cover-stats">
      ${coverStat('Workouts', String(report.sessionsCompleted), `of ${report.sessionsPlanned} planned`)}
      ${coverStat('Total volume', `${num(report.totals.volumeKg, 0)}`, 'kg lifted')}
      ${coverStat('Working sets', String(report.totals.setCount), `${report.totals.totalReps} reps`)}
      ${coverStat('Records set', String(report.prs.length), report.prs.length === 1 ? 'personal record' : 'personal records')}
    </div>

    <div class="cover-figures">
      ${topMuscleFigures(report, 3)}
    </div>
  </div>

  <footer class="cover-footer">
    <span>Generated ${new Date(report.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
    <span>${report.ai ? 'Includes AI analysis' : 'Recorded metrics only'}</span>
  </footer>
</section>`;
}

function coverStat(label: string, value: string, detail: string): string {
  return `<div class="cover-stat">
    <span class="cover-stat-label">${escapeXml(label)}</span>
    <span class="cover-stat-value">${escapeXml(value)}</span>
    <span class="cover-stat-detail">${escapeXml(detail)}</span>
  </div>`;
}

function summaryPage(report: ReportData): string {
  const completion =
    report.sessionsPlanned > 0
      ? Math.round((report.sessionsCompleted / report.sessionsPlanned) * 100)
      : null;

  const volumePoints = report.dailyVolume.map((entry, index) => ({
    x: index,
    y: entry.volumeKg,
    label: formatDayMonth(entry.date),
  }));

  return `<section class="page">
  ${pageHeader('01', 'Summary', 'What was recorded in this period')}

  <div class="stat-grid">
    ${statCard('Workouts completed', String(report.sessionsCompleted), completion == null ? 'No plan for this period' : `${completion}% of plan`)}
    ${statCard('Working sets', String(report.totals.setCount), `${report.totals.exerciseCount} distinct exercises`)}
    ${statCard('Total volume', `${num(report.totals.volumeKg, 0)} kg`, 'effective load × reps')}
    ${statCard('Total reps', String(report.totals.totalReps), 'across all exercises')}
    ${statCard('Training time', report.totals.durationSeconds > 0 ? formatHoursMinutes(report.totals.durationSeconds / 60) : NOT_RECORDED, 'logged session duration')}
    ${statCard('Rest recorded', report.totals.totalRestSeconds > 0 ? formatHoursMinutes(report.totals.totalRestSeconds / 60) : NOT_RECORDED, 'measured between sets')}
    ${statCard('Strength energy', `${num(report.totals.strengthCalories, 0)} kcal`, 'estimated, net of rest', true)}
    ${statCard('Cardio energy', `${num(report.cardio.calories, 0)} kcal`, 'estimated, per segment', true)}
    ${statCard('Total energy', `${num(totalCalories(report), 0)} kcal`, 'strength + cardio, no overlap', true)}
  </div>

  <h3 class="section-title">Daily training load</h3>
  <div class="chart">${
    volumePoints.length > 0
      ? barChartSvg({
          data: report.dailyVolume.map((entry) => ({
            value: entry.volumeKg,
            label: formatDayMonth(entry.date),
          })),
          width: 500,
          height: 170,
          showValues: report.dailyVolume.length <= 10,
          idSuffix: 'vol',
        })
      : emptyChartSvg(500, 170, 'No training days recorded in this period')
  }</div>

  <h3 class="section-title">Training consistency</h3>
  <table class="table">
    <tbody>
      <tr><th>Workouts planned</th><td>${report.sessionsPlanned}</td></tr>
      <tr><th>Workouts completed</th><td>${report.sessionsCompleted}</td></tr>
      <tr><th>Workouts still in progress</th><td>${report.sessionsInProgress}</td></tr>
      <tr><th>Completion rate</th><td>${completion == null ? NOT_RECORDED : `${completion}%`}</td></tr>
      <tr><th>Recovery indicator</th><td>${RECOVERY_LABEL_TEXT[report.recovery.label]} (${report.recovery.score}/100)</td></tr>
    </tbody>
  </table>

  <p class="note"><strong>Energy figures are estimates.</strong> They use the ACSM metabolic
  equation with MET values from the Compendium of Physical Activities, net of resting
  metabolism, counting only time under load for strength work and each cardio segment's own
  duration. They are approximations, not measurements.</p>
</section>`;
}

function bodyCompositionPage(report: ReportData): string {
  const weightPoints = report.checkins.map((checkin, index) => ({
    x: index,
    y: checkin.weight_kg,
    label: formatDayMonth(checkin.week_start_date),
  }));
  const fatPoints = report.checkins
    .filter((checkin) => checkin.body_fat_percentage != null)
    .map((checkin, index) => ({
      x: index,
      y: checkin.body_fat_percentage as number,
      label: formatDayMonth(checkin.week_start_date),
    }));

  return `<section class="page">
  ${pageHeader('02', 'Body composition', 'Recorded weekly check-ins')}

  <div class="duo">
    ${statCard('Weight change', signed(weightDelta(report), 'kg'), `${num(report.startWeightKg)} → ${num(report.endWeightKg)} kg`)}
    ${statCard('Body fat change', signed(bodyFatDelta(report), '%'), `${num(report.startBodyFat)} → ${num(report.endBodyFat)} %`)}
  </div>

  <h3 class="section-title">Body weight trend</h3>
  <div class="chart">${
    weightPoints.length > 1
      ? lineChartSvg({ points: weightPoints, width: 500, height: 180, unit: '', minSpan: 2, idSuffix: 'w' })
      : emptyChartSvg(500, 180, weightPoints.length === 1 ? 'Only one check-in recorded — a trend needs at least two' : 'No body-weight check-ins recorded')
  }</div>

  <h3 class="section-title">Body fat trend</h3>
  <div class="chart">${
    fatPoints.length > 1
      ? lineChartSvg({ points: fatPoints, width: 500, height: 150, color: palette.gold, minSpan: 2, idSuffix: 'bf' })
      : emptyChartSvg(500, 150, 'Body fat percentage is optional and was not recorded often enough to chart')
  }</div>

  ${
    report.checkins.length > 0
      ? `<table class="table">
    <thead><tr><th>Week starting</th><th>Weight (kg)</th><th>Body fat (%)</th></tr></thead>
    <tbody>${report.checkins
      .map(
        (checkin) =>
          `<tr><td>${checkin.week_start_date}</td><td>${num(checkin.weight_kg)}</td><td>${num(checkin.body_fat_percentage)}</td></tr>`,
      )
      .join('')}</tbody>
  </table>`
      : '<p class="note">No check-ins were recorded, so no body-composition figures appear in this report.</p>'
  }
</section>`;
}

function strengthPage(report: ReportData): string {
  const series = report.strengthProgression[0];
  const points =
    series?.points.map((point, index) => ({
      x: index,
      y: point.estimated1RM,
      label: formatDayMonth(point.date),
    })) ?? [];

  const rows = report.exercises
    .slice(0, 18)
    .map(
      (row) =>
        `<tr>
          <td class="strong">${escapeXml(row.exerciseName)}</td>
          <td>${row.primaryMuscleGroup ? muscleGroupLabel(row.primaryMuscleGroup) : '—'}</td>
          <td>${row.sessions}</td>
          <td>${row.sets}</td>
          <td>${row.reps}</td>
          <td>${num(row.volumeKg, 0)}</td>
          <td>${num(row.topWeightKg)}</td>
          <td>${num(row.bestEstimated1RM)}</td>
        </tr>`,
    )
    .join('');

  return `<section class="page">
  ${pageHeader('03', 'Strength progression', 'Per-exercise performance from logged sets')}

  <h3 class="section-title">
    ${series ? `Estimated 1RM — ${escapeXml(series.exerciseName)}` : 'Estimated 1RM'}
  </h3>
  <div class="chart">${
    points.length > 1
      ? lineChartSvg({ points, width: 500, height: 180, unit: '', minSpan: 5, idSuffix: 'e1rm' })
      : emptyChartSvg(500, 180, 'Not enough sessions to chart progression for any exercise')
  }</div>
  <p class="caption">Estimated one-rep max uses the Epley formula and is only calculated for
  sets of 12 reps or fewer, where the formula is reasonably reliable.</p>

  <h3 class="section-title">Exercise-wise performance</h3>
  ${
    report.exercises.length > 0
      ? `<table class="table compact">
    <thead><tr><th>Exercise</th><th>Muscle</th><th>Sess.</th><th>Sets</th><th>Reps</th><th>Volume</th><th>Top kg</th><th>Est. 1RM</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  ${report.exercises.length > 18 ? `<p class="caption">Showing the 18 highest-volume exercises of ${report.exercises.length} performed.</p>` : ''}`
      : '<p class="note">No sets were logged in this period.</p>'
  }

  <h3 class="section-title">Personal records</h3>
  ${
    report.prs.length > 0
      ? `<table class="table">
    <thead><tr><th>Date</th><th>Exercise</th><th>Type</th><th>New</th><th>Previous</th></tr></thead>
    <tbody>${report.prs
      .map(
        (pr) =>
          `<tr>
            <td>${pr.workout_date}</td>
            <td class="strong">${escapeXml(pr.exercise_name_snapshot)}</td>
            <td>${prKindLabel(pr.kind)}</td>
            <td class="gold">${num(pr.value)} ${prValueUnit(pr.kind)}</td>
            <td>${pr.previous_value == null ? 'First record' : `${num(pr.previous_value)} ${prValueUnit(pr.kind)}`}</td>
          </tr>`,
      )
      .join('')}</tbody>
  </table>`
      : '<p class="note">No personal records were set in this period.</p>'
  }
</section>`;
}

function muscleGroupPage(report: ReportData): string {
  const sorted = report.muscleGroups.slice().sort((a, b) => b.sets - a.sets);

  const segments = sorted.map((row) => ({
    value: row.sets,
    color: muscleGroupColor(row.muscleGroup),
  }));

  return `<section class="page">
  ${pageHeader('04', 'Muscle-group volume', 'Where the work actually went')}

  <div class="chart">${
    sorted.length > 0
      ? barChartSvg({
          data: sorted.map((row) => ({
            value: row.sets,
            label: muscleGroupLabel(row.muscleGroup),
            color: muscleGroupColor(row.muscleGroup),
          })),
          width: 500,
          height: 180,
          showValues: true,
          idSuffix: 'mg',
        })
      : emptyChartSvg(500, 180, 'No muscle-group volume recorded in this period')
  }</div>

  ${sorted.length > 0 ? `<div class="chart tight">${distributionSvg({ segments, width: 500, height: 12 })}</div>` : ''}

  ${
    sorted.length > 0
      ? `<table class="table">
    <thead><tr><th>Muscle group</th><th>Working sets</th><th>Volume (kg)</th><th>Days trained</th><th>Days since last</th></tr></thead>
    <tbody>${sorted
      .map((row) => {
        const load = report.recovery.byMuscleGroup.find(
          (entry) => entry.muscleGroup === row.muscleGroup,
        );
        return `<tr>
          <td class="strong">${muscleGroupLabel(row.muscleGroup)}</td>
          <td>${row.sets}</td>
          <td>${num(row.volumeKg, 0)}</td>
          <td>${row.sessions}</td>
          <td>${load?.daysSinceLastTrained == null ? 'Never' : load.daysSinceLastTrained}</td>
        </tr>`;
      })
      .join('')}</tbody>
  </table>
  <p class="caption">A set counts 1.0 toward the exercise's primary muscle group and 0.5 toward
  each other group it involves, so a bench press records a full set of chest and a half set of
  triceps and shoulders.</p>`
      : ''
  }

  <h3 class="section-title">Most trained regions</h3>
  <div class="figure-row">${topMuscleFigures(report, 4, true)}</div>

  <h3 class="section-title">Recovery observations</h3>
  <div class="callout">
    <p class="callout-title">${RECOVERY_LABEL_TEXT[report.recovery.label]} — ${report.recovery.score}/100</p>
    <ul>${report.recovery.reasons.map((reason) => `<li>${escapeXml(reason)}</li>`).join('')}</ul>
    <p class="callout-note">Deterministic score over recorded sessions, sets, muscle-group
    spacing and sleep. Not a physiological measurement.</p>
  </div>
</section>`;
}

function cardioSleepPage(report: ReportData): string {
  const activities = (['walking', 'jogging', 'running'] as const).filter(
    (activity) => report.cardio.byActivity[activity].durationSeconds > 0,
  );

  const sleepPoints = report.sleep.map((log, index) => ({
    x: index,
    y: Math.round((log.duration_minutes / 60) * 10) / 10,
    label: formatDayMonth(log.workout_date),
  }));

  return `<section class="page">
  ${pageHeader('05', 'Cardio & recovery', 'Segment-level cardio and recorded sleep')}

  <div class="trio">
    ${statCard('Cardio time', report.cardio.durationSeconds > 0 ? formatHoursMinutes(report.cardio.durationSeconds / 60) : NOT_RECORDED, 'total across segments')}
    ${statCard('Distance', report.cardio.distanceKm > 0 ? `${num(report.cardio.distanceKm, 2)} km` : NOT_RECORDED, 'where recorded')}
    ${statCard('Cardio energy', report.cardio.calories > 0 ? `${num(report.cardio.calories, 0)} kcal` : NOT_RECORDED, 'sum of segments', true)}
  </div>

  ${
    activities.length > 0
      ? `<h3 class="section-title">Activity breakdown</h3>
  <div class="chart">${barChartSvg({
    data: activities.map((activity) => ({
      value: Math.round(report.cardio.byActivity[activity].calories),
      label: activity,
      color: activity === 'running' ? palette.danger : activity === 'jogging' ? palette.gold : palette.info,
    })),
    width: 500,
    height: 150,
    showValues: true,
    unit: '',
    idSuffix: 'cardio',
  })}</div>
  <table class="table">
    <thead><tr><th>Activity</th><th>Duration</th><th>Distance (km)</th><th>Energy (kcal, est.)</th></tr></thead>
    <tbody>${activities
      .map((activity) => {
        const bucket = report.cardio.byActivity[activity];
        return `<tr>
          <td class="strong">${activity}</td>
          <td>${formatHoursMinutes(bucket.durationSeconds / 60)}</td>
          <td>${bucket.distanceKm > 0 ? num(bucket.distanceKm, 2) : '—'}</td>
          <td>${num(bucket.calories, 0)}</td>
        </tr>`;
      })
      .join('')}</tbody>
  </table>`
      : '<p class="note">No cardio was recorded in this period. Cardio is optional every day.</p>'
  }

  ${
    report.cardioSegments.length > 0
      ? `<h3 class="section-title">Segments</h3>
  <table class="table compact">
    <thead><tr><th>Date</th><th>Activity</th><th>Where</th><th>Duration</th><th>Distance</th><th>Pace</th><th>kcal</th></tr></thead>
    <tbody>${report.cardioSegments
      .slice(0, 24)
      .map((segment) => {
        const minutes = segment.duration_seconds / 60;
        const pace =
          segment.distance_km && segment.distance_km > 0
            ? formatPace(minutes / segment.distance_km)
            : '—';
        return `<tr>
          <td>${segment.workout_date}</td>
          <td>${segment.activity_type}</td>
          <td>${segment.environment}</td>
          <td>${formatHoursMinutes(minutes)}</td>
          <td>${segment.distance_km == null ? '—' : `${num(segment.distance_km, 2)} km`}</td>
          <td>${pace}</td>
          <td>${num(segment.estimated_calories)}</td>
        </tr>`;
      })
      .join('')}</tbody>
  </table>`
      : ''
  }

  <h3 class="section-title">Sleep</h3>
  <div class="chart">${
    sleepPoints.length > 1
      ? lineChartSvg({ points: sleepPoints, width: 500, height: 160, color: palette.info, unit: 'h', includeZero: true, idSuffix: 'sleep' })
      : emptyChartSvg(500, 160, sleepPoints.length === 1 ? 'One night recorded — a trend needs at least two' : 'No sleep recorded in this period')
  }</div>
  <div class="duo">
    ${statCard('Nights recorded', String(report.sleep.length), `of ${report.dailyVolume.length || '—'} training days`)}
    ${statCard('Average sleep', report.averageSleepMinutes == null ? NOT_RECORDED : formatHoursMinutes(report.averageSleepMinutes), 'per recorded night')}
  </div>
  <p class="caption">Sleep is stored as two absolute timestamps and attributed to the date the
  user woke up, so a session crossing midnight is counted once, on the correct day.</p>
</section>`;
}

function aiPage(report: ReportData): string {
  if (!report.ai) {
    return `<section class="page">
  ${pageHeader('06', 'AI analysis', 'Model-generated interpretation')}
  <div class="callout warn">
    <p class="callout-title">AI analysis was not available for this report</p>
    <p>${escapeXml(report.aiUnavailableReason ?? 'The analysis was not requested.')}</p>
    <p class="callout-note">Every figure elsewhere in this report is recorded or
    deterministically derived and is unaffected by this.</p>
  </div>
</section>`;
  }

  return `<section class="page">
  ${pageHeader('06', 'AI analysis', `Generated by ${escapeXml(report.ai.model)}`)}

  <div class="callout accent">
    <p class="callout-title">Summary</p>
    <p>${escapeXml(report.ai.summary)}</p>
  </div>

  ${
    report.ai.observations.length > 0
      ? `<h3 class="section-title">Observations</h3>
  ${report.ai.observations
    .map(
      (observation) => `<div class="observation">
      <p class="observation-title">${escapeXml(observation.title)}</p>
      <p>${escapeXml(observation.detail)}</p>
      <p class="observation-evidence"><span>Supporting data</span> ${escapeXml(observation.evidence)}</p>
    </div>`,
    )
    .join('')}`
      : ''
  }

  ${
    report.ai.nextPeriodSuggestions.length > 0
      ? `<h3 class="section-title">Next training period</h3>
  <ol class="suggestions">${report.ai.nextPeriodSuggestions
    .map((entry) => `<li>${escapeXml(entry)}</li>`)
    .join('')}</ol>`
      : ''
  }

  <p class="note"><strong>This section is AI interpretation, not recorded data.</strong>
  It was produced from the metrics in this report. Treat it as training analysis, not medical
  advice.</p>
</section>`;
}

/* ------------------------------------------------------------------ */
/* Pieces                                                             */
/* ------------------------------------------------------------------ */

function pageHeader(index: string, title: string, subtitle: string): string {
  return `<header class="page-header">
    <div>
      <span class="page-index">${index}</span>
      <h2 class="page-title">${escapeXml(title)}</h2>
      <p class="page-subtitle">${escapeXml(subtitle)}</p>
    </div>
    <span class="page-brand">WORKOUT<strong>MAXXING</strong></span>
  </header>`;
}

function statCard(label: string, value: string, detail: string, estimate = false): string {
  return `<div class="stat-card${estimate ? ' estimate' : ''}">
    <span class="stat-label">${escapeXml(label)}</span>
    <span class="stat-value">${escapeXml(value)}</span>
    <span class="stat-detail">${escapeXml(detail)}${estimate ? ' <em>est.</em>' : ''}</span>
  </div>`;
}

/**
 * Anatomy figures for the most-trained muscle groups. Uses the exercise that
 * drove the most volume for that group so the highlight is specific rather
 * than a whole-group block.
 */
function topMuscleFigures(report: ReportData, count: number, labelled = false): string {
  const groups = report.muscleGroups
    .slice()
    .sort((a, b) => b.sets - a.sets)
    .slice(0, count);

  if (groups.length === 0) return '';

  return groups
    .map((row, index) => {
      const representative = report.exercises.find(
        (exercise) => exercise.primaryMuscleGroup === row.muscleGroup,
      );
      const catalogue = representative ? exerciseById(representative.exerciseId) : undefined;
      const meta = MUSCLE_GROUPS.find((entry) => entry.id === row.muscleGroup);

      const primary = catalogue?.primaryRegions ?? meta?.regions ?? [];
      const secondary = catalogue?.secondaryRegions ?? [];
      const view = catalogue?.anatomyView ?? viewForGroup(row.muscleGroup);

      return `<div class="figure">
        ${anatomySvg({ view, primaryRegions: primary, secondaryRegions: secondary, height: labelled ? 128 : 112, idSuffix: `f${index}` })}
        ${
          labelled
            ? `<span class="figure-label">${muscleGroupLabel(row.muscleGroup)}</span>
               <span class="figure-detail">${row.sets} sets</span>`
            : ''
        }
      </div>`;
    })
    .join('');
}

function viewForGroup(group: MuscleGroup): 'front' | 'back' {
  return group === 'back' || group === 'glutes' || group === 'triceps' ? 'back' : 'front';
}

/** Small geometric mark used as the report's logo. */
function wordmarkSvg(): string {
  return `<svg width="22" height="22" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path d="M2.4 4.6 L7.4 19.4 L12 11.2 L16.6 19.4 L21.6 4.6"
          stroke="${palette.accent}" stroke-width="2.6" fill="none"
          stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Styles                                                             */
/* ------------------------------------------------------------------ */

function styles(): string {
  return `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0; padding: 0;
    background: ${palette.base};
    color: ${palette.text};
    font-family: Roboto, 'Helvetica Neue', Arial, sans-serif;
    font-size: 11px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .page {
    position: relative;
    padding: 34px 38px 40px;
    min-height: 1120px;
    page-break-after: always;
    background: ${palette.base};
    overflow: hidden;
  }
  .page:last-child { page-break-after: auto; }

  /* --- Cover --- */
  .cover {
    background: linear-gradient(160deg, ${palette.surfaceSunken} 0%, ${palette.base} 55%, #040505 100%);
    display: flex; flex-direction: column;
  }
  .cover-glow {
    position: absolute; top: -220px; right: -160px;
    width: 620px; height: 620px; border-radius: 50%;
    background: radial-gradient(circle, ${palette.accentGlow} 0%, ${palette.accentSoft} 45%, transparent 70%);
  }
  .brand { display: flex; align-items: center; gap: 9px; position: relative; }
  .brand-mark { display: inline-flex; }
  .brand-name { font-size: 13px; letter-spacing: 3.6px; color: ${palette.textMuted}; font-weight: 500; }
  .brand-name strong { color: ${palette.text}; font-weight: 800; }
  .cover-body { margin-top: 150px; position: relative; flex: 1; }
  .eyebrow {
    margin: 0 0 10px; font-size: 10px; letter-spacing: 3.2px;
    text-transform: uppercase; color: ${palette.accent}; font-weight: 800;
  }
  .cover-title { margin: 0; font-size: 46px; line-height: 1.05; font-weight: 800; letter-spacing: -1.2px; }
  .cover-sub { margin: 14px 0 0; color: ${palette.textMuted}; font-size: 13px; }
  .cover-stats {
    margin-top: 54px; display: flex; gap: 14px;
    border-top: 1px solid ${palette.border}; padding-top: 26px;
  }
  .cover-stat { flex: 1; }
  .cover-stat-label {
    display: block; font-size: 9px; letter-spacing: 1.4px; text-transform: uppercase;
    color: ${palette.textFaint}; font-weight: 700;
  }
  .cover-stat-value {
    display: block; font-size: 30px; font-weight: 800; margin-top: 6px;
    color: ${palette.text}; font-variant-numeric: tabular-nums;
  }
  .cover-stat-detail { display: block; font-size: 10px; color: ${palette.textMuted}; margin-top: 2px; }
  .cover-figures { margin-top: 58px; display: flex; gap: 26px; align-items: flex-end; opacity: 0.95; }
  .cover-footer {
    display: flex; justify-content: space-between;
    font-size: 9.5px; color: ${palette.textFaint};
    border-top: 1px solid ${palette.border}; padding-top: 14px; position: relative;
  }

  /* --- Page chrome --- */
  .page-header {
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 1px solid ${palette.border}; padding-bottom: 16px; margin-bottom: 24px;
  }
  .page-index {
    display: inline-block; font-size: 9px; font-weight: 800; letter-spacing: 2px;
    color: ${palette.accent};
  }
  .page-title { margin: 4px 0 0; font-size: 25px; font-weight: 800; letter-spacing: -0.4px; }
  .page-subtitle { margin: 3px 0 0; font-size: 10.5px; color: ${palette.textMuted}; }
  .page-brand { font-size: 8.5px; letter-spacing: 2.6px; color: ${palette.textFaint}; }
  .page-brand strong { color: ${palette.textMuted}; }

  .section-title {
    margin: 26px 0 12px; font-size: 12px; font-weight: 800;
    letter-spacing: 1.6px; text-transform: uppercase; color: ${palette.textMuted};
  }

  /* --- Stat cards --- */
  .stat-grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .stat-grid .stat-card { width: calc(33.333% - 7px); }
  .duo { display: flex; gap: 10px; }
  .duo .stat-card { flex: 1; }
  .trio { display: flex; gap: 10px; }
  .trio .stat-card { flex: 1; }
  .stat-card {
    background: ${palette.surfaceRaised};
    border: 1px solid ${palette.border};
    border-radius: 12px; padding: 13px 14px;
  }
  .stat-card.estimate { border-left: 2px solid ${palette.goldBorder}; }
  .stat-label {
    display: block; font-size: 8.5px; letter-spacing: 1.3px; text-transform: uppercase;
    color: ${palette.textFaint}; font-weight: 700;
  }
  .stat-value {
    display: block; font-size: 21px; font-weight: 800; margin-top: 5px;
    font-variant-numeric: tabular-nums;
  }
  .stat-detail { display: block; font-size: 9.5px; color: ${palette.textMuted}; margin-top: 2px; }
  .stat-detail em { color: ${palette.gold}; font-style: normal; }

  /* --- Charts --- */
  .chart {
    background: ${palette.surface};
    border: 1px solid ${palette.border};
    border-radius: 14px; padding: 14px 10px 6px; margin-bottom: 6px;
  }
  .chart.tight { padding: 10px; }
  .caption { font-size: 9.5px; color: ${palette.textFaint}; margin: 8px 0 0; }

  /* --- Tables --- */
  .table {
    width: 100%; border-collapse: collapse; margin-top: 12px;
    font-variant-numeric: tabular-nums;
  }
  .table thead th {
    text-align: left; font-size: 8.5px; letter-spacing: 1.1px; text-transform: uppercase;
    color: ${palette.textFaint}; font-weight: 800;
    padding: 0 8px 7px; border-bottom: 1px solid ${palette.borderStrong};
  }
  .table tbody th {
    text-align: left; font-weight: 500; color: ${palette.textMuted};
    padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,0.05);
  }
  .table tbody td {
    padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,0.05);
    color: ${palette.text};
  }
  .table.compact thead th, .table.compact tbody td { padding: 5px 6px; font-size: 10px; }
  .table .strong { font-weight: 700; }
  .table .gold { color: ${palette.gold}; font-weight: 700; }

  /* --- Figures --- */
  .figure-row { display: flex; gap: 20px; align-items: flex-end; }
  .figure { text-align: center; }
  .figure-label {
    display: block; font-size: 10px; font-weight: 700; margin-top: 6px; color: ${palette.text};
  }
  .figure-detail { display: block; font-size: 9px; color: ${palette.textFaint}; }

  /* --- Callouts --- */
  .callout {
    margin-top: 12px; padding: 15px 17px; border-radius: 13px;
    background: ${palette.surfaceRaised}; border: 1px solid ${palette.border};
  }
  .callout.accent { background: ${palette.accentSoft}; border-color: ${palette.accentBorder}; }
  .callout.warn { background: rgba(255,200,61,0.07); border-color: rgba(255,200,61,0.3); }
  .callout-title { margin: 0 0 7px; font-weight: 800; font-size: 12px; }
  .callout p { margin: 0 0 6px; }
  .callout ul { margin: 6px 0 0; padding-left: 17px; }
  .callout li { margin-bottom: 4px; color: ${palette.textMuted}; }
  .callout-note { font-size: 9.5px; color: ${palette.textFaint}; margin-top: 9px !important; }

  .observation {
    margin-bottom: 11px; padding: 13px 15px; border-radius: 12px;
    background: ${palette.surface}; border: 1px solid ${palette.border};
    border-left: 2px solid ${palette.accent};
  }
  .observation p { margin: 0 0 5px; }
  .observation-title { font-weight: 800; font-size: 11.5px; }
  .observation-evidence { font-size: 9.5px; color: ${palette.textFaint}; margin-bottom: 0 !important; }
  .observation-evidence span {
    display: inline-block; text-transform: uppercase; letter-spacing: 1.1px;
    font-weight: 800; color: ${palette.accent}; margin-right: 5px; font-size: 8.5px;
  }

  .suggestions { margin: 10px 0 0; padding-left: 19px; }
  .suggestions li { margin-bottom: 7px; }

  .note {
    margin-top: 20px; padding: 12px 14px; border-radius: 11px;
    background: rgba(255,255,255,0.03); border: 1px solid ${palette.border};
    font-size: 9.5px; color: ${palette.textMuted};
  }
  .note strong { color: ${palette.text}; }
  `;
}

/** `workoutmaxxing-report-2026-12-07-to-2026-12-13.pdf` */
export function pdfFileName(report: ReportData): string {
  return `workoutmaxxing-report-${report.range.start}-to-${report.range.end}.pdf`;
}
