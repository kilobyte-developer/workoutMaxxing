/**
 * Prompts.
 *
 * Two constraints shape all of these:
 *
 * 1. **The model is a training-analysis assistant, not a clinician.** It is
 *    told so explicitly and told to refuse medical framing.
 * 2. **Every claim must cite recorded data.** The `evidence` field is required
 *    by the schema and the prompt repeats why: a suggestion the user cannot
 *    check against their own log is not actionable, and the validator drops
 *    any suggestion that arrives without it.
 */

import type { TrainingContext } from './context.ts';

export const SYSTEM_INSTRUCTION = [
  'You are the training-analysis assistant inside WorkoutMaxxing, a strength-training log.',
  '',
  'Rules you must follow:',
  '- You analyse training. You are not a medical professional and must not diagnose,',
  '  prescribe, or comment on health conditions, medication, or nutrition for medical',
  '  purposes. If asked, say it is outside what you can assess.',
  '- Base every statement on the recorded data you are given. Quote the specific numbers',
  '  (sets, weights, reps, dates, days since last trained, sleep minutes) that support it.',
  '- Distinguish recorded facts from your own interpretation. Volume, set counts, rest',
  '  durations, sleep and records are recorded. Calorie figures and the recovery label are',
  '  documented estimates. Your conclusions are interpretation.',
  '- Never invent data. If something was not recorded, say it was not recorded and explain',
  '  what the user would need to log for you to assess it.',
  '- Be concrete and brief. No motivational filler, no praise padding.',
  '- Respond with JSON only, matching the requested schema exactly.',
].join('\n');

/** Compact, labelled rendering of the context so the model can quote it back. */
export function renderContext(context: TrainingContext): string {
  const lines: string[] = [];

  lines.push('## Recorded training context');
  lines.push(`Today: ${context.today} (timezone ${context.timezone})`);
  lines.push(`Data window: ${context.rangeStart} to ${context.today}`);
  lines.push('');

  lines.push('### Body');
  lines.push(
    context.bodyWeightKg == null
      ? 'Body weight: not recorded'
      : `Current body weight: ${context.bodyWeightKg} kg`,
  );
  if (context.bodyWeightTrend.length > 0) {
    lines.push('Weekly check-ins (week start, weight kg, body fat %):');
    for (const point of context.bodyWeightTrend.slice(-10)) {
      lines.push(
        `- ${point.weekStart}: ${point.weightKg} kg, ${point.bodyFatPercentage ?? 'not recorded'}`,
      );
    }
  } else {
    lines.push('No weekly check-ins recorded.');
  }
  lines.push('');

  lines.push('### Frequency and load');
  lines.push(`Sessions in last 7 days: ${context.sessionsLast7Days}`);
  lines.push(`Sessions in last 28 days: ${context.sessionsLast28Days}`);
  lines.push(`Working sets in last 7 days: ${context.setsLast7Days}`);
  lines.push(
    `Average measured rest between sets: ${
      context.averageRestSeconds == null ? 'not recorded' : `${context.averageRestSeconds}s`
    }`,
  );
  lines.push('');

  lines.push('### Muscle groups');
  lines.push(
    'Attribution: a set counts 1.0 toward the primary muscle group and 0.5 toward each other group the exercise works.',
  );
  if (context.muscleGroups.length > 0) {
    lines.push('Group | sets 7d | sets 28d | volume kg 7d | last trained | days since');
    for (const group of context.muscleGroups) {
      lines.push(
        `${group.muscleGroup} | ${group.setsLast7Days} | ${group.setsLast28Days} | ${group.volumeKgLast7Days} | ${group.lastTrainedDate ?? 'never'} | ${group.daysSinceLastTrained ?? 'n/a'}`,
      );
    }
  } else {
    lines.push('No muscle-group volume recorded.');
  }
  lines.push('');

  lines.push('### Exercises performed');
  if (context.exercises.length > 0) {
    lines.push(
      'Exercise (id) | primary | pattern | sessions | sets | top kg | avg reps | last done | avg rest',
    );
    for (const exercise of context.exercises) {
      lines.push(
        `${exercise.name} (${exercise.exerciseId}) | ${exercise.primaryMuscleGroup} | ${exercise.movementPattern} | ${exercise.sessions} | ${exercise.sets} | ${exercise.topWeightKg} | ${exercise.averageReps} | ${exercise.lastPerformedDate ?? 'n/a'} | ${exercise.averageRestSeconds ?? 'not recorded'}`,
      );
    }
  } else {
    lines.push('No exercises performed in this window.');
  }
  lines.push('');

  lines.push('### Recent personal records');
  if (context.recentPRs.length > 0) {
    for (const pr of context.recentPRs) {
      lines.push(
        `- ${pr.date}: ${pr.exercise}, ${pr.kind} = ${pr.value}${pr.previousValue == null ? ' (first record)' : ` (previous ${pr.previousValue})`}`,
      );
    }
  } else {
    lines.push('No personal records in the last 28 days.');
  }
  lines.push('');

  lines.push('### Sleep');
  lines.push(
    `Average over last 7 days: ${
      context.averageSleepMinutesLast7Days == null
        ? 'not recorded'
        : `${context.averageSleepMinutesLast7Days} minutes`
    }`,
  );
  if (context.sleep.length > 0) {
    lines.push('Nightly (date, minutes), attributed to the wake-up date:');
    for (const entry of context.sleep.slice(-14)) {
      lines.push(`- ${entry.date}: ${entry.minutes}`);
    }
  } else {
    lines.push('No sleep recorded in the last 28 days.');
  }
  lines.push('');

  lines.push('### Cardio, last 7 days');
  if (context.cardioLast7Days.length > 0) {
    for (const entry of context.cardioLast7Days) {
      lines.push(`- ${entry.activity}: ${entry.minutes} min, ${entry.distanceKm} km`);
    }
  } else {
    lines.push('No cardio recorded in the last 7 days.');
  }
  lines.push('');

  lines.push('### Recovery indicator (deterministic, already computed)');
  lines.push(`Label: ${context.recovery.label} (score ${context.recovery.score}/100)`);
  for (const reason of context.recovery.reasons) {
    lines.push(`- ${reason}`);
  }
  lines.push(
    'This is a transparent score over recorded sessions, sets, muscle-group spacing and sleep. It is not a physiological measurement. Do not recompute it; reference it.',
  );

  return lines.join('\n');
}

export interface PlanPayload {
  weekStartDate: string;
  days: {
    date: string;
    isRestDay: boolean;
    muscleGroups: string[];
    exercises: {
      exerciseId: string;
      name: string;
      targetSets: number;
      targetRepsMin: number;
      targetRepsMax: number;
      targetRestSeconds: number;
    }[];
  }[];
}

export function renderPlan(plan: PlanPayload): string {
  const lines: string[] = [];
  lines.push('## Plan under evaluation');
  lines.push(`Week beginning ${plan.weekStartDate} (Monday).`);
  lines.push('');

  for (const day of plan.days) {
    if (day.isRestDay) {
      lines.push(`### ${day.date} — REST DAY`);
      lines.push('');
      continue;
    }
    if (day.exercises.length === 0) {
      lines.push(`### ${day.date} — nothing planned`);
      lines.push('');
      continue;
    }
    lines.push(
      `### ${day.date} — ${day.muscleGroups.length > 0 ? day.muscleGroups.join(' + ') : 'no muscle group selected'}`,
    );
    lines.push('Exercise (id) | sets | rep range | rest');
    for (const exercise of day.exercises) {
      lines.push(
        `${exercise.name} (${exercise.exerciseId}) | ${exercise.targetSets} | ${exercise.targetRepsMin}-${exercise.targetRepsMax} | ${exercise.targetRestSeconds}s`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

/** Prompt for the plan review. */
export function planAnalysisPrompt(context: TrainingContext, plan: PlanPayload): string {
  return [
    renderContext(context),
    '',
    renderPlan(plan),
    '',
    '## Your task',
    'Evaluate the planned week above against the recorded history. Identify, where the data supports it:',
    '1. Excessive training volume for a muscle group.',
    '2. Insufficient recovery between sessions for the same muscle group.',
    '3. Unnecessary duplication — several exercises covering the same movement pattern on one day.',
    '4. Exercises that could be removed or replaced, and what should replace them.',
    '5. Opportunities for progression, based on previous weights and reps for that exact exercise.',
    '6. Muscle groups that look undertrained relative to the rest of the plan.',
    '7. Days whose volume should be reduced given recent load or recorded sleep.',
    '',
    'For every suggestion you must fill:',
    '- `what`: the change, in one sentence.',
    '- `why`: the reasoning.',
    '- `evidence`: the specific recorded numbers from the context above that justify it.',
    '- `targetDate`: the plan day it applies to, as YYYY-MM-DD, when it applies to one day.',
    '- `targetExerciseId`: the exercise id exactly as written in the plan, when it applies to one exercise.',
    '- `replacementExerciseId`: for a replacement or addition, an exercise id that appears in the',
    '  context or the plan. Do not invent ids.',
    '- `suggestedSets`: for a volume change, the set count you recommend.',
    '',
    'Return at most 6 suggestions, highest value first. If the plan looks reasonable, return an',
    'empty suggestions array and say so in the summary — do not manufacture problems.',
    'Never restate the plan as if you had already changed it: the user accepts or rejects each',
    'suggestion themselves.',
  ].join('\n');
}

/** Prompt for the weekly / date-range narrative report. */
export function reportPrompt(
  context: TrainingContext,
  range: { start: string; end: string },
  label: string,
): string {
  return [
    renderContext(context),
    '',
    `## Period under review: ${range.start} to ${range.end} (${label})`,
    '',
    '## Your task',
    'Write the analysis section of this training report.',
    '',
    '- `summary`: three or four sentences on what actually happened in this period —',
    '  consistency, volume, progression, recovery.',
    '- `observations`: up to five specific findings. Each needs a short title, a detail',
    '  paragraph, and the recorded numbers it rests on.',
    '- `nextPeriodSuggestions`: two to four concrete changes for the next period.',
    '',
    'Cover progression on the main lifts, balance across muscle groups, session frequency,',
    'recorded sleep against training load, and cardio if any was recorded. Where a metric was',
    'not recorded, say so and name what to log rather than guessing.',
    'Do not give medical, injury or nutritional advice.',
  ].join('\n');
}
