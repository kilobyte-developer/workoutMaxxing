/**
 * The AI boundary under hostile input.
 *
 * `aiReview.test.ts` checks that the right thing gets through. This file
 * checks that nothing else does — the model is a remote service returning
 * free-form JSON, and every field it sends crosses into either a prompt, the
 * UI, or `applySuggestion`, which mutates the user's plan.
 *
 * Three properties are asserted against a shared corpus of malformed values
 * rather than against hand-picked cases, because the failure mode that matters
 * is the input nobody thought of:
 *
 * **Never throw.** A parser that throws on `{summary: {}}` turns a bad
 * response into a crash on the review screen. Every parser must return `null`
 * or a trimmed value for every input, including `Infinity`, `__proto__` keys,
 * and values nested the wrong way round.
 *
 * **Never invent.** The verdict, the muscle groups and the exercise ids are
 * all closed sets. A response naming a group or an id outside them is not
 * about this user's plan, and passing it through would render an untinted
 * chip or offer a suggestion that cannot be applied.
 *
 * **Never leave a mutation reachable.** `remove_exercise` and
 * `replace_exercise` act on an id; a suggestion naming an id that is not in
 * the plan must be dropped server-side rather than shown as a tappable card
 * that fails on tap.
 *
 * The expanded catalogue raises the stakes on the prompt side: with 200+
 * exercises the candidate list the model is given has to stay bounded, and
 * every id in it has to be real, or the model is invited to hallucinate from a
 * truncated list.
 */

import { join } from 'node:path';
import {
  describeInvokeFailure,
  parseDayReview,
  parseNarrative,
  parsePlanAnalysis,
  toPlanPayload,
} from '@/services/ai';
import { MUSCLE_GROUP_IDS } from '@/constants/muscles';
import { BUNDLED_EXERCISES, exerciseById } from '@/data/exerciseCatalog';

jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

/* ------------------------------------------------------------------ */
/* Edge Function modules, loaded the way aiReview.test.ts loads them    */
/* ------------------------------------------------------------------ */

const SHARED = join(__dirname, '..', 'supabase', 'functions', '_shared');

interface SchemasModule {
  validatePlanAnalysis: (input: unknown) => unknown | null;
  validateDayReview: (input: unknown) => unknown | null;
  validateNarrative: (input: unknown) => unknown | null;
}
interface PlanModule {
  sanitisePlan: (input: unknown, weekStartDate: string) => PlanPayloadish | null;
  keepApplicableSuggestions: <T extends Suggestionish>(
    suggestions: T[],
    plan: PlanPayloadish,
  ) => T[];
}
interface PromptsModule {
  renderCandidates: (muscleGroups: string[], plannedIds: string[], limit?: number) => string;
  planAnalysisPrompt: (context: unknown, plan: unknown) => string;
  dayReviewPrompt: (context: unknown, plan: unknown, focusDate: string) => string;
}
interface MetaModule {
  EXERCISE_META: Record<
    string,
    { name: string; primary: string; groups: string[]; category: string; equipment: string }
  >;
  metaFor: (
    id: string,
    fallbackName?: string | null,
  ) => { name: string; primary: string; groups: string[]; category: string; equipment: string };
}

interface PlanPayloadish {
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
interface Suggestionish {
  action: string;
  targetDate: string | null;
  targetExerciseId: string | null;
}

const { validateDayReview, validateNarrative, validatePlanAnalysis } = require(
  join(SHARED, 'schemas.ts'),
) as SchemasModule;
const { keepApplicableSuggestions, sanitisePlan } = require(join(SHARED, 'plan.ts')) as PlanModule;
const { dayReviewPrompt, planAnalysisPrompt, renderCandidates } = require(
  join(SHARED, 'prompts.ts'),
) as PromptsModule;
const { EXERCISE_META, metaFor } = require(join(SHARED, 'exerciseMeta.ts')) as MetaModule;

/* ------------------------------------------------------------------ */
/* The corpus                                                          */
/* ------------------------------------------------------------------ */

/**
 * Values a parser must survive. Named so a failure says which one broke it.
 *
 * `__proto__` and `constructor` are here because the parsers read properties
 * off an object literal parsed from untrusted JSON; a key-copying parser that
 * did `{...input}` would carry them through.
 */
const HOSTILE: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['empty string', ''],
  ['string', 'summary'],
  ['number', 42],
  ['zero', 0],
  ['NaN', Number.NaN],
  ['Infinity', Number.POSITIVE_INFINITY],
  ['boolean', true],
  ['empty array', []],
  ['array of objects', [{ summary: 'nope' }]],
  ['empty object', {}],
  ['summary as object', { summary: {} }],
  ['summary as array', { summary: ['a'] }],
  ['summary as number', { summary: 7 }],
  ['summary as null', { summary: null }],
  ['summary blank', { summary: '   ' }],
  ['prototype keys', { __proto__: { summary: 'injected' }, constructor: 'x' }],
  ['deeply nested', { summary: { summary: { summary: 'deep' } } }],
  ['suggestions as string', { summary: 'ok', suggestions: 'lots' }],
  ['suggestions as object', { summary: 'ok', suggestions: { a: 1 } }],
  ['suggestions of nulls', { summary: 'ok', suggestions: [null, undefined, 3, 'x', []] }],
  ['observations as string', { summary: 'ok', observations: 'text' }],
  ['readiness as string', { summary: 'ok', verdict: 'ready', readiness: 'fine' }],
  ['wholeBody as array', { summary: 'ok', verdict: 'ready', wholeBody: [] }],
  ['huge string', { summary: 'x'.repeat(200_000) }],
  ['unicode', { summary: '🏋️‍♂️ 胸 — ok' }],
  ['date-like keys', { summary: 'ok', generatedAt: 12345, model: {} }],
];

const FOCUS_DATE = '2026-12-14';

/* ------------------------------------------------------------------ */
/* Client-side parsers                                                 */
/* ------------------------------------------------------------------ */

describe.each(HOSTILE)('client parsers given %s', (_label, value) => {
  it('returns a value or null without throwing', () => {
    const plan = (): unknown => parsePlanAnalysis(value);
    const day = (): unknown => parseDayReview(value, FOCUS_DATE);
    const narrative = (): unknown => parseNarrative(value);

    expect(plan).not.toThrow();
    expect(day).not.toThrow();
    expect(narrative).not.toThrow();

    for (const parsed of [plan(), day(), narrative()]) {
      expect(parsed === null || typeof parsed === 'object').toBe(true);
    }
  });

  it('never fabricates a verdict from an unreadable day review', () => {
    // The sheet leads with the verdict, so defaulting it to `ready` would tell
    // the user their day is fine when nothing said so.
    const parsed = parseDayReview(value, FOCUS_DATE);
    if (parsed !== null) {
      expect(['ready', 'reduce', 'add', 'reschedule']).toContain(parsed.verdict);
    }
  });
});

describe.each(HOSTILE)('edge validators given %s', (_label, value) => {
  it('returns a value or null without throwing', () => {
    expect(() => validatePlanAnalysis(value)).not.toThrow();
    expect(() => validateDayReview(value)).not.toThrow();
    expect(() => validateNarrative(value)).not.toThrow();
  });
});

describe('what the client lets through', () => {
  const wellFormedSuggestion = {
    id: 's1',
    action: 'reduce_volume',
    targetDate: FOCUS_DATE,
    what: 'Drop a set',
    why: 'Chest volume is high',
    evidence: '18 sets in 7 days',
  };

  it('drops a suggestion missing what, why or evidence', () => {
    for (const field of ['what', 'why', 'evidence'] as const) {
      const broken = { ...wellFormedSuggestion, [field]: undefined };
      const parsed = parsePlanAnalysis({ summary: 'ok', suggestions: [broken] });
      expect(parsed?.suggestions).toEqual([]);
    }

    // And keeps the complete one, so the test above is not vacuous.
    const parsed = parsePlanAnalysis({ summary: 'ok', suggestions: [wellFormedSuggestion] });
    expect(parsed?.suggestions).toHaveLength(1);
  });

  it('drops a suggestion whose action the app cannot perform', () => {
    for (const action of ['delete_account', 'drop table', '', 'REDUCE_VOLUME', 42, null]) {
      const parsed = parsePlanAnalysis({
        summary: 'ok',
        suggestions: [{ ...wellFormedSuggestion, action }],
      });
      expect(parsed?.suggestions).toEqual([]);
    }
  });

  it('keeps only muscle groups the app can render', () => {
    const parsed = parsePlanAnalysis({
      summary: 'ok',
      undertrained: ['chest', 'forearms', 'neck', '', null, 7, 'CHEST', 'legs'],
      overloaded: 'not an array',
    });
    expect(parsed?.undertrained).toEqual(['chest', 'legs']);
    expect(parsed?.overloaded).toEqual([]);
    for (const group of parsed?.undertrained ?? []) {
      expect(MUSCLE_GROUP_IDS).toContain(group);
    }
  });

  it('rejects a day review whose verdict is not one of the four', () => {
    for (const verdict of ['ready', 'reduce', 'add', 'reschedule']) {
      expect(parseDayReview({ verdict, summary: 'ok' }, FOCUS_DATE)?.verdict).toBe(verdict);
    }
    for (const verdict of ['fine', 'READY', '', 'proceed', null, 3, {}]) {
      expect(parseDayReview({ verdict, summary: 'ok' }, FOCUS_DATE)).toBeNull();
    }
  });

  it('attributes a review to the day that was asked about, not the one claimed', () => {
    const parsed = parseDayReview(
      { verdict: 'ready', summary: 'ok', focusDate: '2020-01-01' },
      FOCUS_DATE,
    );
    expect(parsed?.focusDate).toBe(FOCUS_DATE);
  });

  it('drops day suggestions aimed at a different day', () => {
    const parsed = parseDayReview(
      {
        verdict: 'reduce',
        summary: 'ok',
        suggestions: [
          { ...wellFormedSuggestion, id: 'keep', targetDate: FOCUS_DATE },
          { ...wellFormedSuggestion, id: 'keep-undated', targetDate: null },
          { ...wellFormedSuggestion, id: 'drop', targetDate: '2026-12-20' },
        ],
      },
      FOCUS_DATE,
    );
    expect(parsed?.suggestions.map((entry) => entry.id)).toEqual(['keep', 'keep-undated']);
  });

  it('falls back to unknown rather than guessing a readiness or load state', () => {
    const parsed = parseDayReview(
      {
        verdict: 'ready',
        summary: 'ok',
        readiness: [
          { muscleGroup: 'chest', state: 'super_recovered', detail: 'd' },
          { muscleGroup: 'neck', state: 'recovered', detail: 'd' },
          { muscleGroup: 'legs', state: 'recovered', detail: '' },
          { muscleGroup: 'back', state: 'recovered', detail: 'd' },
        ],
        wholeBody: { state: 'extreme', detail: 'd' },
      },
      FOCUS_DATE,
    );

    // Unknown group and missing detail are dropped; unknown state degrades.
    expect(parsed?.readiness.map((entry) => entry.muscleGroup)).toEqual(['chest', 'back']);
    expect(parsed?.readiness[0]?.state).toBe('unknown');
    expect(parsed?.wholeBody.state).toBe('unknown');
  });

  it('trims whitespace rather than rendering it', () => {
    const parsed = parseNarrative({
      summary: '  tidy  ',
      observations: [{ title: ' t ', detail: ' d ', evidence: '  ' }],
      nextPeriodSuggestions: [' a ', '', null, 3, '  b'],
    });
    expect(parsed?.summary).toBe('tidy');
    expect(parsed?.observations[0]).toEqual({ title: 't', detail: 'd', evidence: 'Not stated' });
    expect(parsed?.nextPeriodSuggestions).toEqual(['a', 'b']);
  });

  it('stamps a generatedAt and a model when the response omits them', () => {
    const parsed = parseNarrative({ summary: 'ok' });
    expect(parsed?.model).toBe('unknown');
    expect(Number.isNaN(Date.parse(parsed?.generatedAt ?? ''))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Failure mapping                                                     */
/* ------------------------------------------------------------------ */

describe('how an invocation failure is reported', () => {
  it.each([
    [401, 'unauthenticated'],
    [403, 'unauthenticated'],
    [429, 'rate_limited'],
    [404, 'not_deployed'],
    [500, 'server_error'],
    [502, 'server_error'],
    [418, 'server_error'],
  ])('maps status %s to %s', (status, reason) => {
    // supabase-js hangs the status on `context`, not on the error.
    expect(describeInvokeFailure({ name: 'FunctionsHttpError', context: { status } }).reason).toBe(
      reason,
    );
    // A status read directly off the error works too.
    expect(describeInvokeFailure({ name: 'FunctionsHttpError', status }).reason).toBe(reason);
  });

  it('treats a fetch failure as offline, whatever its message says', () => {
    expect(
      describeInvokeFailure({
        name: 'FunctionsFetchError',
        message: 'Failed to send a request to the Edge Function',
      }).reason,
    ).toBe('offline');
  });

  it.each(HOSTILE)('never throws on %s', (_label, value) => {
    const described = describeInvokeFailure(value);
    expect(typeof described.reason).toBe('string');
    expect(typeof described.message).toBe('string');
    expect(described.message.length).toBeGreaterThan(0);
  });

  it('always produces a message the UI can show', () => {
    for (const value of [null, {}, { message: '' }, { message: '   ' }, new Error('')]) {
      expect(describeInvokeFailure(value).message.trim().length).toBeGreaterThan(0);
    }
  });
});

/* ------------------------------------------------------------------ */
/* The plan on the way in                                              */
/* ------------------------------------------------------------------ */

describe('sanitising a client-supplied plan', () => {
  it('rejects a payload with no usable days', () => {
    for (const value of [null, undefined, 'plan', 42, [], {}, { days: 'x' }, { days: [] }]) {
      expect(sanitisePlan(value, '2026-12-07')).toBeNull();
    }
    expect(sanitisePlan({ days: [{ date: 'not-a-date' }] }, '2026-12-07')).toBeNull();
  });

  it('clamps a plan that would otherwise spend the whole token budget', () => {
    const hostile = {
      days: Array.from({ length: 50 }, (_unused, index) => ({
        date: `2026-12-${String((index % 28) + 1).padStart(2, '0')}`,
        muscleGroups: ['chest', 'back', 'legs', 'core'],
        exercises: Array.from({ length: 200 }, () => ({
          exerciseId: 'barbell-bench-press',
          targetSets: 10_000,
          targetRepsMin: -5,
          targetRepsMax: Number.POSITIVE_INFINITY,
          targetRestSeconds: Number.NaN,
        })),
      })),
    };

    const clean = sanitisePlan(hostile, '2026-12-07');
    expect(clean).not.toBeNull();
    expect(clean?.days).toHaveLength(7);
    for (const day of clean?.days ?? []) {
      expect(day.exercises.length).toBeLessThanOrEqual(20);
      expect(day.muscleGroups.length).toBeLessThanOrEqual(2);
      for (const exercise of day.exercises) {
        expect(exercise.targetSets).toBeLessThanOrEqual(30);
        expect(exercise.targetRepsMin).toBeGreaterThanOrEqual(1);
        expect(Number.isFinite(exercise.targetRepsMax)).toBe(true);
        expect(Number.isFinite(exercise.targetRestSeconds)).toBe(true);
        // A name is required downstream; the id stands in when none was sent.
        expect(exercise.name).toBe('barbell-bench-press');
      }
    }
  });

  it('keeps the week start from the verified request, not from the body', () => {
    const clean = sanitisePlan(
      { weekStartDate: '1999-01-01', days: [{ date: '2026-12-07' }] },
      '2026-12-07',
    );
    expect(clean?.weekStartDate).toBe('2026-12-07');
  });

  it('round-trips a real plan built from the app payload shape', () => {
    const detail = {
      plan: { week_start_date: '2026-12-07' },
      days: [
        {
          day: { workout_date: '2026-12-07', is_rest_day: false, muscle_groups: ['chest'] },
          exercises: [
            {
              exercise_id: 'low-to-high-cable-fly',
              exercise_name_snapshot: 'Low-to-High Cable Fly',
              target_sets: 3,
              target_reps_min: 10,
              target_reps_max: 15,
              target_rest_seconds: 75,
            },
          ],
        },
      ],
    };

    // `toPlanPayload` takes the full WeekPlanDetail; this fixture carries only
    // the fields it reads, which is what makes a renamed field show up here.
    const payload = toPlanPayload(detail as unknown as Parameters<typeof toPlanPayload>[0]);
    const clean = sanitisePlan(payload, '2026-12-07');
    expect(clean?.days[0]?.exercises[0]?.exerciseId).toBe('low-to-high-cable-fly');
    expect(clean?.days[0]?.exercises[0]?.targetSets).toBe(3);
  });
});

/* ------------------------------------------------------------------ */
/* Suggestions that act on the plan                                    */
/* ------------------------------------------------------------------ */

describe('suggestions that would mutate the plan', () => {
  const plan: PlanPayloadish = {
    weekStartDate: '2026-12-07',
    days: [
      {
        date: '2026-12-07',
        isRestDay: false,
        muscleGroups: ['chest'],
        exercises: [
          {
            exerciseId: 'barbell-bench-press',
            name: 'Barbell Bench Press',
            targetSets: 4,
            targetRepsMin: 6,
            targetRepsMax: 10,
            targetRestSeconds: 150,
          },
        ],
      },
    ],
  };

  it('drops a removal or replacement aimed at an exercise not in the plan', () => {
    const suggestions = [
      { action: 'remove_exercise', targetDate: '2026-12-07', targetExerciseId: 'pec-deck' },
      {
        action: 'replace_exercise',
        targetDate: '2026-12-07',
        targetExerciseId: 'incline-dumbbell-fly',
      },
      { action: 'remove_exercise', targetDate: '2026-12-07', targetExerciseId: null },
      {
        action: 'remove_exercise',
        targetDate: '2026-12-07',
        targetExerciseId: 'barbell-bench-press',
      },
    ];

    const kept = keepApplicableSuggestions(suggestions, plan);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.targetExerciseId).toBe('barbell-bench-press');
  });

  it('drops a suggestion aimed at a date outside the plan', () => {
    const kept = keepApplicableSuggestions(
      [
        { action: 'add_rest', targetDate: '2026-12-25', targetExerciseId: null },
        { action: 'add_rest', targetDate: '2026-12-07', targetExerciseId: null },
        { action: 'add_rest', targetDate: null, targetExerciseId: null },
      ],
      plan,
    );
    expect(kept).toHaveLength(2);
  });

  it('keeps an addition naming an exercise that is not planned yet', () => {
    // `add_exercise` is the one action whose target is deliberately absent
    // from the plan, so the id check must not apply to it.
    const kept = keepApplicableSuggestions(
      [
        {
          action: 'add_exercise',
          targetDate: '2026-12-07',
          targetExerciseId: 'high-to-low-cable-fly',
        },
      ],
      plan,
    );
    expect(kept).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ */
/* The catalogue the model is shown                                    */
/* ------------------------------------------------------------------ */

describe('the candidate list under an expanded catalogue', () => {
  it('mirrors the bundled catalogue exactly', () => {
    // `exerciseMeta.ts` is generated from exercises.json. If the two drift the
    // functions compute volume against a catalogue the app does not have.
    const metaIds = Object.keys(EXERCISE_META).sort();
    const appIds = BUNDLED_EXERCISES.map((exercise) => exercise.id).sort();
    expect(metaIds).toEqual(appIds);

    for (const exercise of BUNDLED_EXERCISES) {
      const meta = EXERCISE_META[exercise.id];
      expect(meta).toBeDefined();
      expect(meta?.name).toBe(exercise.name);
      expect(meta?.primary).toBe(exercise.primaryMuscleGroup);
      expect(meta?.groups).toEqual(exercise.muscleGroups);
      expect(meta?.category).toBe(exercise.category);
      expect(meta?.equipment).toBe(exercise.equipment);
    }
  });

  it('resolves an unknown id to a neutral entry rather than throwing', () => {
    const unknown = metaFor('custom-uuid-1234', 'My Thing');
    expect(unknown.name).toBe('My Thing');
    expect(unknown.primary).toBe('unknown');
    expect(unknown.groups).toEqual([]);

    // With no fallback name the id itself is the least-wrong label.
    expect(metaFor('custom-uuid-1234').name).toBe('custom-uuid-1234');
    expect(metaFor('custom-uuid-1234', null).name).toBe('custom-uuid-1234');
  });

  it.each(MUSCLE_GROUP_IDS)('offers real, bounded candidates for %s', (group) => {
    const rendered = renderCandidates([group], []);
    const lines = rendered.split('\n');
    const rows = lines.filter((line) => line.includes(' | ') && !line.startsWith('id |'));

    expect(rows.length).toBeGreaterThan(0);
    // The default limit is the contract that keeps a 200-entry catalogue from
    // eating the token budget.
    expect(rows.length).toBeLessThanOrEqual(24);

    for (const row of rows) {
      const id = row.split(' | ')[0] ?? '';
      // Every id offered must be one the app can actually resolve, or the
      // model is being invited to suggest something that cannot be applied.
      expect(exerciseById(id)).toBeDefined();
      expect(EXERCISE_META[id]).toBeDefined();
      expect(
        EXERCISE_META[id]?.groups.includes(group) || EXERCISE_META[id]?.primary === group,
      ).toBe(true);
    }
  });

  it('puts exercises whose primary group matches the day first', () => {
    const rows = renderCandidates(['glutes'], [])
      .split('\n')
      .filter((line) => line.includes(' | ') && !line.startsWith('id |'));

    const primaries = rows.map((row) => EXERCISE_META[row.split(' | ')[0] ?? '']?.primary);
    const lastGlute = primaries.lastIndexOf('glutes');
    const firstOther = primaries.findIndex((primary) => primary !== 'glutes');
    if (firstOther !== -1) expect(lastGlute).toBeLessThan(firstOther);
  });

  it('marks what is already planned so the model does not suggest it again', () => {
    const rendered = renderCandidates(['chest'], ['barbell-bench-press']);
    const row = rendered
      .split('\n')
      .find((line) => line.startsWith('barbell-bench-press | '));
    expect(row).toBeDefined();
    expect(row?.endsWith('| yes')).toBe(true);
  });

  it('says so plainly when a day has no muscle groups', () => {
    const rendered = renderCandidates([], []);
    expect(rendered).toContain('nothing to suggest from');
    expect(rendered).not.toContain(' | ');
  });

  it('stays bounded even when every group is selected at once', () => {
    const rendered = renderCandidates([...MUSCLE_GROUP_IDS], []);
    const rows = rendered
      .split('\n')
      .filter((line) => line.includes(' | ') && !line.startsWith('id |'));
    expect(rows.length).toBeLessThanOrEqual(24);
  });
});

describe('prompt assembly with the full catalogue', () => {
  const context = {
    today: '2026-12-14',
    rangeStart: '2026-10-19',
    weightUnit: 'kg',
    timezone: 'Asia/Kolkata',
    bodyWeightKg: 82,
    bodyWeightTrend: [],
    sessionsLast7Days: 4,
    sessionsLast28Days: 15,
    setsLast7Days: 80,
    setsLast28Days: 300,
    averageRestSeconds: 100,
    sleep: [],
    averageSleepMinutesLast7Days: 400,
    cardioLast7Days: [],
    muscleGroups: [],
    exercises: [],
    recentPRs: [],
    recovery: { label: 'moderate', score: 60, reasons: [] },
  };

  /** A week referencing one exercise from every muscle group. */
  const plan = {
    weekStartDate: '2026-12-14',
    days: MUSCLE_GROUP_IDS.map((group, index) => {
      const exercise = BUNDLED_EXERCISES.find(
        (candidate) => candidate.primaryMuscleGroup === group,
      );
      return {
        date: `2026-12-${String(14 + index).padStart(2, '0')}`,
        isRestDay: false,
        muscleGroups: [group],
        exercises: [
          {
            exerciseId: exercise?.id ?? 'barbell-bench-press',
            name: exercise?.name ?? 'Barbell Bench Press',
            targetSets: 4,
            targetRepsMin: 6,
            targetRepsMax: 10,
            targetRestSeconds: 120,
          },
        ],
      };
    }),
  };

  it('builds a week prompt that stays a sane size', () => {
    const prompt = planAnalysisPrompt(context, plan);
    expect(prompt.length).toBeGreaterThan(200);
    // A 200-entry catalogue must not end up pasted into the prompt wholesale.
    expect(prompt.length).toBeLessThan(60_000);
  });

  it.each(MUSCLE_GROUP_IDS.map((group, index) => [group, `2026-12-${String(14 + index).padStart(2, '0')}`]))(
    'builds a day prompt for the %s day',
    (_group, date) => {
      const prompt = dayReviewPrompt(context, plan, date as string);
      expect(prompt).toContain(`Focus day: ${date}`);
      expect(prompt.length).toBeLessThan(60_000);
    },
  );

  it('does not throw on a focus date that is not in the plan', () => {
    expect(() => dayReviewPrompt(context, plan, '2030-01-01')).not.toThrow();
  });
});
