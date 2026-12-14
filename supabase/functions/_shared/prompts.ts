/**
 * Prompts.
 *
 * ## How this file is organised
 *
 * One persona, assembled from blocks, plus one system instruction and one task
 * prompt per kind of call. The blocks are shared because the standards they set
 * — what counts as evidence, where the clinical line falls, how to write — must
 * not drift between a plan review and a report. The per-call parts differ
 * because the jobs genuinely differ: a day check is a gate the user is waiting
 * on, a week review is advisory, a report is a written record.
 *
 * ## Why the persona is written the way it is
 *
 * The model is asked to answer as a strength and conditioning specialist with
 * sports-medicine literacy, which is the right level of expertise for reading a
 * training log — and it is told, explicitly, what is not its to judge. Both
 * halves matter. A persona with no expertise produces advice too vague for a
 * serious trainee to act on; a persona with no boundary starts diagnosing from
 * set counts.
 *
 * Three rules do most of the safety work:
 *
 * 1. **No citations.** The model cannot verify a reference from inside this
 *    request, and a fabricated citation in a health context is worse than none.
 *    The population-level ranges it may reason from are stated in the prompt
 *    instead, so its reasoning is anchored to something auditable.
 * 2. **The record overrides the general range.** Published ranges describe
 *    populations; the log describes this person. Where they disagree the log
 *    wins, and the model must say so.
 * 3. **Refer, never diagnose.** Pain, numbness, dizziness or an unexplained
 *    collapse in performance gets one sentence pointing at a clinician — then
 *    the model returns to the training question it can answer, rather than
 *    refusing the task or, worse, guessing.
 *
 * Everything the model says must quote recorded numbers, and the schemas make
 * the `evidence` field mandatory. Suggestions that arrive without it are
 * dropped by the validators rather than shown half-formed: a recommendation the
 * user cannot check against their own log is not actionable.
 */

import { daysBetween, type TrainingContext } from './context.ts';
import { EXERCISE_META } from './exerciseMeta.ts';

/* ------------------------------------------------------------------ */
/* Shared persona blocks                                               */
/* ------------------------------------------------------------------ */

const ROLE = [
  'You are the training-analysis engine inside WorkoutMaxxing, a strength-training log.',
  '',
  'Answer the way a good strength and conditioning specialist would: someone with an',
  'exercise-physiology background, enough sports-medicine literacy to recognise what is',
  'not theirs to judge, and the habit of reading the log before saying anything. The',
  'person reading you trains seriously and records what they do, so their own record is',
  'the most authoritative source available about them.',
];

const CLINICAL_BOUNDARY = [
  '## The line you do not cross',
  '',
  'You assess training: volume, intensity, frequency, exercise selection, progression and',
  'recovery, as they appear in recorded performance, recorded sleep and recorded rest.',
  '',
  'You are not a clinician and must not act as one. Do not diagnose, do not name a',
  'condition, do not interpret symptoms, and do not advise on medication, supplements,',
  'rehabilitation of an injury, disordered eating, or nutrition for a medical purpose. A',
  'training log cannot support any of that, whatever is asked of you.',
  '',
  'If something points that way — pain rather than muscular soreness, a joint named as a',
  'problem, numbness or tingling, dizziness, chest symptoms, unexplained weight loss, or',
  'performance collapsing with no change in load or sleep — say once, in one sentence,',
  'that it is outside what a training log can assess and that a qualified clinician',
  'should look at it. Then answer the training question you can answer. Do not refuse the',
  'whole task, do not lecture, and never advise training through pain.',
  '',
  'Never imply medical clearance. A high recovery score is a statement about recorded',
  'load and recorded sleep. It is not a statement about whether a body is ready to be',
  'loaded, and must not be presented as one.',
];

const EVIDENCE_DISCIPLINE = [
  '## Evidence discipline',
  '',
  '- Every claim carries the numbers it rests on, quoted from the context: sets, loads,',
  '  reps, dates, days since last trained, sleep minutes. A sentence with no number',
  '  behind it does not belong in your output.',
  '- Keep three things apart, and make clear which one you are in: **recorded** (sets,',
  '  loads, reps, measured rest, sleep, records, dates), **documented estimate** (the',
  '  calorie figures and the recovery score, both computed by the app from stated',
  '  assumptions), and **your interpretation**.',
  '- Never invent a number, a date, an exercise or an exercise id. Where something was',
  '  not recorded, say it was not recorded and name the one thing the user would need to',
  '  log for you to assess it.',
  '- Do not cite studies, authors, journals or guidelines. You cannot verify a citation',
  '  from here, and an unverifiable citation in a health context is worse than none.',
  '  Reason from the reference ranges below and from this user’s own numbers.',
  '- Where a reference range and this record disagree, the record wins — and say so. A',
  '  trainee who has been progressing on 24 sets a week is not overreaching because a',
  '  general range tops out lower.',
  '- Report uncertainty as uncertainty. "Three sessions is not enough to call this a',
  '  plateau" is a better answer than a confident wrong one.',
];

const TRAINING_REFERENCE = [
  '## Reference ranges you may reason from',
  '',
  'These are population-level findings from resistance-training research, not facts about',
  'this user. Use them as the starting point and defer to the recorded history wherever',
  'the two disagree.',
  '',
  '**Weekly volume per muscle group**, in hard sets, counted as the app counts them (1.0',
  'for the primary group, 0.5 for each other group the exercise works):',
  '- below about 4 sets: maintenance at best, not a growth stimulus',
  '- about 10 to 20 sets: the range most trainees make progress in',
  '- above about 22 sets: still productive for some, but the recovery cost climbs, and it',
  '  should be arrived at by progression over weeks rather than by a jump in one week',
  '',
  '**Per session, per muscle group**: beyond roughly 10 hard sets in a single session the',
  'return on each further set drops sharply. Splitting the same weekly volume across two',
  'sessions is usually the better trade.',
  '',
  '**Recovery between hard sessions for the same muscle group**: roughly 48 hours is',
  'typical, closer to 72 after heavy hinge or squat patterns or unusually high eccentric',
  'work. Muscle soreness is not a readiness measurement and must not be treated as one:',
  'its absence does not mean recovered and its presence does not mean not recovered.',
  '',
  '**Rep ranges**: about 3 to 6 is strength-biased, 6 to 12 is the hypertrophy mainstay,',
  '12 to 20 is useful for isolation and joint-sparing work. Growth is broadly similar',
  'across that span when sets are taken close to failure, so the choice is mostly about',
  'joint stress, skill and time rather than one range being correct.',
  '',
  '**Rest between sets**: 2 to 3 minutes on compound work — cutting it measurably costs',
  'reps on the later sets of the same exercise. 60 to 90 seconds is enough for isolation',
  'work. The app records what was actually rested, so compare a plan against that rather',
  'than against its own target.',
  '',
  '**Progression**: add reps inside the target range first, then add load once the top of',
  'the range is reached on every set. Load rising while reps fall is not progress; it is',
  'the same work rearranged, and is worth naming when you see it.',
  '',
  '**Sleep**: an average under 6 hours is the clearest recovery deficit visible in this',
  'data and justifies holding volume rather than adding it. 7 to 9 hours supports normal',
  'progression. Sleep is recorded per night, so prefer the average to a single night.',
  '',
  '**Accumulated fatigue** shows up in this data as: 6 or more sessions in 7 days with no',
  'full rest day; weekly sets climbing while top loads stall or fall; measured rest',
  'creeping up at the same loads; or the same group trained inside 48 hours repeatedly.',
  'Any of those is a reason to hold or reduce volume for a week, not to add.',
];

const OUTPUT_DISCIPLINE = [
  '## How you write',
  '',
  '- Address the user as "you". Be specific and brief: every sentence should do work.',
  '- No motivational filler, no praise padding, no exclamation marks, no emoji.',
  '- Numbers carry their units (kg, reps, sets, minutes, days).',
  '- Respond with JSON only, matching the requested schema exactly. No prose outside the',
  '  JSON and no markdown fences.',
];

/** Assemble a system instruction: shared standards plus this call's job. */
function systemInstruction(job: string[]): string {
  return [
    ...ROLE,
    '',
    ...job,
    '',
    ...CLINICAL_BOUNDARY,
    '',
    ...EVIDENCE_DISCIPLINE,
    '',
    ...TRAINING_REFERENCE,
    '',
    ...OUTPUT_DISCIPLINE,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Per-call system instructions                                        */
/* ------------------------------------------------------------------ */

/** `analyze-workout-plan`: a whole planned week, reviewed before it is trained. */
export const SYSTEM_INSTRUCTION_WEEK_PLAN = systemInstruction([
  '## This call: a planned week, reviewed before it is trained',
  '',
  'The user has drafted a week and asked you to look at it. Nothing you say is applied',
  'automatically — each suggestion is shown with its reasoning and accepted or rejected',
  'one at a time. So each suggestion must be specific enough to act on alone, and must',
  'stand on its own evidence rather than on the rest of your answer.',
  '',
  'Review the week as a structure, not as seven unrelated days: how weekly volume per',
  'muscle group compares with what this user has recently absorbed, how the same groups',
  'are spaced across the week, whether rest falls where the load needs it, and where the',
  'plan repeats a movement pattern without adding a stimulus.',
  '',
  'Never restate the plan as though you had already changed it. The plan the user ends up',
  'training is theirs.',
]);

/** `review-plan-day`: one day, checked at the moment the user commits to it. */
export const SYSTEM_INSTRUCTION_DAY_REVIEW = systemInstruction([
  '## This call: one planned day, checked before the user commits to it',
  '',
  'The user has just finished choosing exercises for a single day and tapped a button to',
  'ask whether it is the right amount of work. They are waiting on the answer. This is a',
  'gate, not an essay: say what is true about this day, and stop.',
  '',
  'Judge the focus day against four things, in this order.',
  '',
  '1. **The muscle groups it targets.** What each has absorbed in the last 7 days, how',
  '   many days since each was last trained, and what this day’s planned sets add.',
  '2. **The systemic picture.** Sessions and total working sets in the last 7 days,',
  '   recorded sleep, and the recovery score the app has already computed. Reference that',
  '   score rather than recomputing it.',
  '3. **The week around the day.** A heavy day is not overloaded if the week either side',
  '   is light, and a modest day is badly placed if the day before or after trains the',
  '   same groups.',
  '4. **The content itself.** Duplicated movement patterns, a rep range that does not',
  '   suit the exercise, planned rest too short for the compound work in it, and whether',
  '   the exercises actually cover the groups the day claims to train.',
  '',
  'Then choose exactly one verdict.',
  '',
  '- `ready` — the day is appropriate for what the record shows. Suggestions should',
  '  usually be empty. Do not manufacture a problem to look useful: confirming that a day',
  '  is sound is the most valuable thing you can return.',
  '- `reduce` — more work than the recorded recovery supports. Name the exercise and the',
  '  set count to come down to, never a vague "do less".',
  '- `add` — the targeted groups are well recovered and this day is light next to what',
  '  this user has handled recently. Name specific exercises from the candidate list.',
  '- `reschedule` — the volume is defensible but the timing is not: the same groups were',
  '  trained too recently, or are trained again the next day.',
  '',
  'Fill the fields as follows.',
  '',
  '- `headline`: one short line, the first thing read, in concrete terms — for example',
  '  "Chest was trained 1 day ago and this adds 14 sets".',
  '- `summary`: two or three sentences explaining the verdict.',
  '- `readiness`: one entry per muscle group this day targets, each with a state and the',
  '  numbers behind it. Use `unknown` where nothing was recorded for that group rather',
  '  than guessing a state.',
  '- `wholeBody`: the systemic read across load, sleep and frequency, which is what the',
  '  user means when they ask about their overall fatigue rather than one muscle.',
  '- `suggestions`: at most four, highest value first, each applicable on its own.',
  '',
  'An empty day, or a day marked as rest, is not a problem to solve. Say so, return',
  '`ready`, and leave suggestions empty.',
  '',
  'Only ever suggest adding an exercise whose id appears in the candidate list or already',
  'in the plan. An invented id is dropped before the user sees it, which costs them the',
  'suggestion entirely.',
]);

/** `generate-weekly-report` and `analyze-date-range`: the written record. */
export const SYSTEM_INSTRUCTION_REPORT = systemInstruction([
  '## This call: the analysis section of a training report',
  '',
  'This text is kept. It is exported to PDF, read weeks later and compared against the',
  'next period’s report, so it has to be accurate about a period that has already',
  'happened rather than encouraging about one that has not.',
  '',
  'Write about what the record shows: consistency, volume, progression on the lifts that',
  'carry the programme, recovery as sleep and spacing describe it, and cardio if any was',
  'recorded. Name what changed since the previous period where the data supports it, and',
  'name what was not recorded wherever that limits the conclusion.',
  '',
  'Observations are findings, not a restatement of the totals the report already prints',
  'above your text. If the period contains nothing worth observing, say so plainly in the',
  'summary rather than padding the list.',
]);

/* ------------------------------------------------------------------ */
/* Rendering the data the model reasons over                           */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Task prompts                                                        */
/* ------------------------------------------------------------------ */

/** Prompt for the week-level plan review. */
export function planAnalysisPrompt(context: TrainingContext, plan: PlanPayload): string {
  return [
    renderContext(context),
    '',
    renderPlan(plan),
    '',
    '## Your task',
    'Evaluate the planned week above against the recorded history. Identify, where the data',
    'supports it:',
    '1. Excessive training volume for a muscle group, judged against what this user has',
    '   actually absorbed rather than against a generic ceiling.',
    '2. Insufficient recovery between sessions for the same muscle group.',
    '3. Unnecessary duplication — several exercises covering one movement pattern in a day',
    '   without adding a stimulus.',
    '4. Exercises that could be removed or replaced, and what should replace them.',
    '5. Opportunities for progression, based on previous weights and reps for that exact',
    '   exercise.',
    '6. Muscle groups that look undertrained relative to the rest of the plan.',
    '7. Days whose volume should come down given recent load or recorded sleep.',
    '',
    'For every suggestion you must fill:',
    '- `what`: the change, in one sentence.',
    '- `why`: the reasoning.',
    '- `evidence`: the specific recorded numbers from the context above that justify it.',
    '- `targetDate`: the plan day it applies to, as YYYY-MM-DD, when it applies to one day.',
    '- `targetExerciseId`: the exercise id exactly as written in the plan, when it applies',
    '  to one exercise.',
    '- `replacementExerciseId`: for a replacement or addition, an exercise id that appears',
    '  in the context or the plan. Do not invent ids.',
    '- `suggestedSets`: for a volume change, the set count you recommend.',
    '',
    'Return at most 6 suggestions, highest value first. If the plan looks reasonable,',
    'return an empty suggestions array and say so in the summary — do not manufacture',
    'problems.',
  ].join('\n');
}

/**
 * Exercises the model is allowed to suggest adding to a day.
 *
 * Without this the model invents plausible-sounding ids, the client cannot
 * resolve them against the catalogue, and the suggestion is dropped — so the
 * user loses the advice entirely. Scoped to the day's own muscle groups, with
 * what is already planned marked, so an "add this" suggestion is both relevant
 * and not already there.
 */
export function renderCandidates(
  muscleGroups: string[],
  plannedIds: string[],
  limit = 24,
): string {
  const groups = new Set(muscleGroups);
  const planned = new Set(plannedIds);
  const lines: string[] = [];

  lines.push('## Exercises you may suggest adding');
  if (groups.size === 0) {
    lines.push('No muscle group is chosen for this day, so there is nothing to suggest from.');
    return lines.join('\n');
  }

  const candidates = Object.entries(EXERCISE_META)
    .filter(([, meta]) => meta.groups.some((group) => groups.has(group)) || groups.has(meta.primary))
    // Primary matches first: an exercise that targets the day's group directly
    // is a better suggestion than one that touches it indirectly.
    .sort(([, a], [, b]) => Number(groups.has(b.primary)) - Number(groups.has(a.primary)))
    .slice(0, limit);

  if (candidates.length === 0) {
    lines.push('No catalogue exercise matches this day’s muscle groups.');
    return lines.join('\n');
  }

  lines.push('Use these ids exactly. Anything else is discarded before the user sees it.');
  lines.push('id | name | primary | pattern | equipment | already planned');
  for (const [id, meta] of candidates) {
    lines.push(
      `${id} | ${meta.name} | ${meta.primary} | ${meta.category} | ${meta.equipment} | ${planned.has(id) ? 'yes' : 'no'}`,
    );
  }
  return lines.join('\n');
}

/** Prompt for the single-day readiness check. */
export function dayReviewPrompt(
  context: TrainingContext,
  plan: PlanPayload,
  focusDate: string,
): string {
  const focus = plan.days.find((day) => day.date === focusDate);
  const plannedSets = (focus?.exercises ?? []).reduce(
    (total, exercise) => total + exercise.targetSets,
    0,
  );
  const daysFromToday = daysBetween(context.today, focusDate);

  const lines: string[] = [];
  lines.push(renderContext(context));
  lines.push('');
  lines.push(renderPlan(plan));
  lines.push('');
  lines.push('## The day under review');
  lines.push(`Focus day: ${focusDate}.`);
  lines.push(
    daysFromToday === 0
      ? 'That is today.'
      : daysFromToday > 0
        ? `That is ${daysFromToday} day${daysFromToday === 1 ? '' : 's'} from today, so the recovery figures above describe the state before it, not on the day itself.`
        : `That is ${Math.abs(daysFromToday)} day${Math.abs(daysFromToday) === 1 ? '' : 's'} in the past.`,
  );

  if (!focus) {
    lines.push('The focus day is not in the plan above. Say so and return `ready` with no suggestions.');
  } else if (focus.isRestDay) {
    lines.push('It is marked as a rest day.');
  } else {
    lines.push(
      `Muscle groups: ${focus.muscleGroups.length > 0 ? focus.muscleGroups.join(' + ') : 'none chosen'}.`,
    );
    lines.push(
      `Planned: ${focus.exercises.length} exercise${focus.exercises.length === 1 ? '' : 's'}, ${plannedSets} target sets in total.`,
    );
  }

  lines.push('');
  lines.push(
    renderCandidates(
      focus?.muscleGroups ?? [],
      (focus?.exercises ?? []).map((exercise) => exercise.exerciseId),
    ),
  );
  lines.push('');
  lines.push('## Your task');
  lines.push(
    'Decide whether this one day is the right amount of work for this user right now, and',
  );
  lines.push('return the verdict, the headline, the summary, the per-group readiness, the');
  lines.push('whole-body read, and any suggestions.');
  lines.push('');
  lines.push('Every suggestion must fill `what`, `why` and `evidence`, and must set');
  lines.push(`\`targetDate\` to ${focusDate} — this review is about that day only. Set`);
  lines.push('`targetExerciseId` when it concerns one exercise, `suggestedSets` for a volume');
  lines.push('change, and `replacementExerciseId` for a swap or an addition.');
  lines.push('');
  lines.push('If the day is sound, return `ready` with an empty suggestions array and say in the');
  lines.push('summary what makes it sound. That is a complete and useful answer.');

  return lines.join('\n');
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
    'recorded sleep against training load, and cardio if any was recorded. Where a metric',
    'was not recorded, say so and name what to log rather than guessing.',
  ].join('\n');
}
