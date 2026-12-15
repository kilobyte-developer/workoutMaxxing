/**
 * The AI calls: what the model is told, and what is let back through.
 *
 * Two things are worth locking down here, and neither is obvious by reading
 * the prompt file.
 *
 * **The safety rails are per-call.** There is one persona, but three system
 * instructions assembled from it, and a future edit could easily give one call
 * the expertise and not the boundary. Each instruction is asserted to carry
 * the clinical limit, the no-citation rule, the "the record overrides the
 * general range" rule and the JSON-only contract.
 *
 * **A malformed response cannot reach the user.** The day check leads with a
 * verdict, so an unreadable response must fail loudly rather than default to
 * "your day is fine" — and a suggestion with no supporting numbers must be
 * dropped rather than shown bare.
 */

import { join } from 'node:path';
import {
  AI_RETRY_DELAYS_MS,
  FAILURE_MESSAGES,
  describeInvokeFailure,
  invokeWithRetry,
  parseDayReview,
} from '@/services/ai';

// The client parser sits next to the Supabase client, which cannot be
// constructed in a Node environment. Hoisted above the imports by babel.
jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

/* ------------------------------------------------------------------ */
/* Loading the Edge Function modules                                   */
/* ------------------------------------------------------------------ */

/**
 * The functions are a Deno program with their own module resolution — `npm:`
 * specifiers and explicit `.ts` imports — and are excluded from this project's
 * tsconfig and eslint for exactly that reason. A static `import` here would
 * pull them back into the app's TypeScript program and break the typecheck, so
 * they are loaded at runtime through a computed path instead; babel-jest
 * transforms them like any other source file.
 *
 * The shapes below describe only what these tests call. The fixtures are
 * deliberately plain object literals rather than annotated with the real
 * `TrainingContext`: the assertions check the *rendered* output ("Sessions in
 * last 7 days: 5"), so a context field that gets renamed shows up as a
 * missing line rather than as a type error in a file TypeScript is not
 * reading anyway.
 */
const SHARED = join(__dirname, '..', 'supabase', 'functions', '_shared');

type Context = typeof context;
type Plan = typeof plan;

interface PromptsModule {
  SYSTEM_INSTRUCTION_WEEK_PLAN: string;
  SYSTEM_INSTRUCTION_DAY_REVIEW: string;
  SYSTEM_INSTRUCTION_REPORT: string;
  planAnalysisPrompt: (context: Context, plan: Plan) => string;
  dayReviewPrompt: (context: Context, plan: Plan, focusDate: string) => string;
  reportPrompt: (
    context: Context,
    range: { start: string; end: string },
    label: string,
  ) => string;
  renderCandidates: (muscleGroups: string[], plannedIds: string[], limit?: number) => string;
}

interface ValidatedDayReview {
  verdict: string;
  headline: string;
  summary: string;
  readiness: { muscleGroup: string; state: string; detail: string }[];
  wholeBody: { state: string; detail: string };
  suggestions: { id: string; evidence: string }[];
}

interface SchemasModule {
  validateDayReview: (input: unknown) => ValidatedDayReview | null;
}

const {
  dayReviewPrompt,
  planAnalysisPrompt,
  renderCandidates,
  reportPrompt,
  SYSTEM_INSTRUCTION_DAY_REVIEW,
  SYSTEM_INSTRUCTION_REPORT,
  SYSTEM_INSTRUCTION_WEEK_PLAN,
} = require(join(SHARED, 'prompts.ts')) as PromptsModule;

const { validateDayReview } = require(join(SHARED, 'schemas.ts')) as SchemasModule;

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const context = {
  today: '2026-12-13',
  rangeStart: '2026-10-18',
  weightUnit: 'kg',
  timezone: 'Asia/Kolkata',
  bodyWeightKg: 82,
  bodyWeightTrend: [{ weekStart: '2026-12-07', weightKg: 82, bodyFatPercentage: 17 }],
  sessionsLast7Days: 5,
  sessionsLast28Days: 18,
  setsLast7Days: 96,
  setsLast28Days: 340,
  averageRestSeconds: 104,
  sleep: [{ date: '2026-12-12', minutes: 352 }],
  averageSleepMinutesLast7Days: 352,
  cardioLast7Days: [{ activity: 'walking', minutes: 30, distanceKm: 2.6 }],
  muscleGroups: [
    {
      muscleGroup: 'chest',
      setsLast7Days: 18,
      setsLast28Days: 62,
      volumeKgLast7Days: 14200,
      lastTrainedDate: '2026-12-12',
      daysSinceLastTrained: 1,
    },
  ],
  exercises: [
    {
      exerciseId: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      primaryMuscleGroup: 'chest',
      movementPattern: 'horizontal_push',
      sessions: 6,
      sets: 22,
      topWeightKg: 92.5,
      averageReps: 7,
      lastPerformedDate: '2026-12-12',
      averageRestSeconds: 138,
    },
  ],
  recentPRs: [
    {
      exercise: 'Barbell Bench Press',
      kind: 'weight',
      value: 92.5,
      previousValue: 90,
      date: '2026-12-12',
    },
  ],
  recovery: {
    label: 'moderate',
    score: 62,
    reasons: ['Average sleep 5h 52m across 7 recorded nights, below 6h.'],
  },
};

const plan = {
  weekStartDate: '2026-12-07',
  days: [
    {
      date: '2026-12-12',
      isRestDay: false,
      muscleGroups: ['chest', 'triceps'],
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
    {
      date: '2026-12-13',
      isRestDay: false,
      muscleGroups: ['chest'],
      exercises: [
        {
          exerciseId: 'incline-dumbbell-press',
          name: 'Incline Dumbbell Press',
          targetSets: 5,
          targetRepsMin: 8,
          targetRepsMax: 12,
          targetRestSeconds: 90,
        },
        {
          exerciseId: 'dumbbell-bench-press',
          name: 'Dumbbell Bench Press',
          targetSets: 5,
          targetRepsMin: 8,
          targetRepsMax: 12,
          targetRestSeconds: 90,
        },
      ],
    },
    { date: '2026-12-14', isRestDay: true, muscleGroups: [], exercises: [] },
  ],
};

const suggestion = {
  id: 's1',
  action: 'reduce_volume',
  targetDate: '2026-12-13',
  targetExerciseId: 'incline-dumbbell-press',
  what: 'Take Incline Dumbbell Press down to 3 sets.',
  why: 'Chest was trained yesterday and is already at 18 sets this week.',
  evidence: 'chest: 18 sets in 7 days, last trained 2026-12-12 (1 day ago).',
  suggestedSets: 3,
  severity: 'important',
};

const dayResponse = {
  verdict: 'reduce',
  headline: 'Chest was trained 1 day ago and this adds 10 sets.',
  summary: 'Ten sets on a group trained yesterday, on 5h 52m average sleep.',
  readiness: [
    {
      muscleGroup: 'chest',
      state: 'not_recovered',
      detail: '18 sets in the last 7 days, last trained 1 day ago.',
    },
  ],
  wholeBody: { state: 'high', detail: '5 sessions and 96 sets in 7 days; recovery score 62/100.' },
  suggestions: [suggestion],
};

/* ------------------------------------------------------------------ */
/* System instructions                                                 */
/* ------------------------------------------------------------------ */

describe('every call carries the same standards', () => {
  const instructions = {
    'week plan': SYSTEM_INSTRUCTION_WEEK_PLAN,
    'day review': SYSTEM_INSTRUCTION_DAY_REVIEW,
    report: SYSTEM_INSTRUCTION_REPORT,
  };

  for (const [name, instruction] of Object.entries(instructions)) {
    describe(name, () => {
      it('states that it is not a clinician and refers out instead', () => {
        expect(instruction).toMatch(/not a clinician/i);
        expect(instruction).toMatch(/do not diagnose/i);
        expect(instruction).toMatch(/qualified clinician/i);
        // Pain is the case most likely to be "helpfully" worked around.
        expect(instruction).toMatch(/never advise training through pain/i);
      });

      it('forbids citations it cannot verify', () => {
        expect(instruction).toMatch(/Do not cite studies/i);
      });

      it('makes this user’s record outrank the population range', () => {
        expect(instruction).toMatch(/the record wins/i);
      });

      it('separates recorded data from estimates and interpretation', () => {
        expect(instruction).toMatch(/\*\*recorded\*\*/);
        expect(instruction).toMatch(/documented estimate/i);
        expect(instruction).toMatch(/interpretation/i);
      });

      it('refuses to let the recovery score imply medical clearance', () => {
        expect(instruction).toMatch(/never imply medical clearance/i);
      });

      it('asks for JSON only', () => {
        expect(instruction).toMatch(/JSON only/i);
      });

      it('supplies the volume and recovery reference ranges', () => {
        expect(instruction).toMatch(/Weekly volume per muscle group/);
        expect(instruction).toMatch(/48 hours/);
        expect(instruction).toMatch(/soreness is not a readiness measurement/i);
      });
    });
  }

  it('gives each call its own job', () => {
    expect(SYSTEM_INSTRUCTION_WEEK_PLAN).toMatch(/a planned week/i);
    expect(SYSTEM_INSTRUCTION_DAY_REVIEW).toMatch(/one planned day/i);
    expect(SYSTEM_INSTRUCTION_REPORT).toMatch(/training report/i);

    // Only the day check returns a verdict, and only it is told to say so.
    expect(SYSTEM_INSTRUCTION_DAY_REVIEW).toMatch(/exactly one verdict/i);
    expect(SYSTEM_INSTRUCTION_WEEK_PLAN).not.toMatch(/exactly one verdict/i);
  });
});

/* ------------------------------------------------------------------ */
/* Task prompts                                                        */
/* ------------------------------------------------------------------ */

describe('the day review prompt', () => {
  const prompt = dayReviewPrompt(context, plan, '2026-12-13');

  it('names the focus day and places it relative to today', () => {
    expect(prompt).toContain('Focus day: 2026-12-13');
    expect(prompt).toContain('That is today.');
  });

  it('states what is planned for that day', () => {
    expect(prompt).toContain('2 exercises, 10 target sets in total');
    expect(prompt).toContain('chest');
  });

  it('includes the rest of the week, which decides whether the day is too much', () => {
    expect(prompt).toContain('2026-12-12');
    expect(prompt).toContain('2026-12-14 — REST DAY');
  });

  it('includes the recorded context the verdict has to rest on', () => {
    expect(prompt).toContain('Sessions in last 7 days: 5');
    expect(prompt).toContain('Label: moderate (score 62/100)');
    expect(prompt).toContain('barbell-bench-press');
  });

  it('offers real catalogue ids to suggest adding, and marks what is already there', () => {
    expect(prompt).toContain('## Exercises you may suggest adding');
    expect(prompt).toMatch(/^incline-dumbbell-press \| .* \| yes$/m);
    expect(prompt).toMatch(/^cable-chest-fly \| .* \| no$/m);
  });

  it('requires suggestions to be about the day under review', () => {
    expect(prompt).toContain('`targetDate` to 2026-12-13');
  });

  it('describes a future day as a projection rather than a measurement', () => {
    const future = dayReviewPrompt(context, plan, '2026-12-14');
    expect(future).toContain('That is 1 day from today');
    expect(future).toContain('It is marked as a rest day.');
  });
});

describe('candidate exercises', () => {
  it('only ever lists ids from the catalogue', () => {
    const rendered = renderCandidates(['chest'], []);
    const ids = rendered
      .split('\n')
      .filter((line) => line.includes(' | '))
      .slice(1)
      .map((line) => line.split(' | ')[0]!);

    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('says so plainly when the day has no muscle group yet', () => {
    expect(renderCandidates([], [])).toContain('No muscle group is chosen');
  });
});

describe('the other prompts still carry their own data', () => {
  it('asks the week review for plan-wide findings', () => {
    const prompt = planAnalysisPrompt(context, plan);
    expect(prompt).toContain('## Plan under evaluation');
    expect(prompt).toContain('Excessive training volume');
    expect(prompt).toContain('at most 6 suggestions');
  });

  it('gives the report its period and its section list', () => {
    const prompt = reportPrompt(context, { start: '2026-12-07', end: '2026-12-13' }, 'week');
    expect(prompt).toContain('2026-12-07 to 2026-12-13 (week)');
    expect(prompt).toContain('nextPeriodSuggestions');
  });
});

/* ------------------------------------------------------------------ */
/* Validation, server side                                             */
/* ------------------------------------------------------------------ */

describe('validating a day review on the server', () => {
  it('accepts a well-formed response', () => {
    const result = validateDayReview(dayResponse);
    expect(result).not.toBeNull();
    expect(result!.verdict).toBe('reduce');
    expect(result!.readiness[0]!.state).toBe('not_recovered');
    expect(result!.wholeBody.state).toBe('high');
    expect(result!.suggestions).toHaveLength(1);
  });

  it('rejects a response with no usable verdict rather than assuming one', () => {
    expect(validateDayReview({ ...dayResponse, verdict: undefined })).toBeNull();
    expect(validateDayReview({ ...dayResponse, verdict: 'probably_fine' })).toBeNull();
    expect(validateDayReview({ ...dayResponse, summary: '  ' })).toBeNull();
    expect(validateDayReview('ready')).toBeNull();
  });

  it('drops a suggestion with no supporting numbers', () => {
    const result = validateDayReview({
      ...dayResponse,
      suggestions: [{ ...suggestion, evidence: '' }],
    });
    expect(result!.suggestions).toHaveLength(0);
  });

  it('falls back to unknown rather than inventing a state', () => {
    const result = validateDayReview({
      ...dayResponse,
      readiness: [{ muscleGroup: 'chest', state: 'cooked', detail: '18 sets this week.' }],
      wholeBody: { state: 'enormous', detail: '' },
    });
    expect(result!.readiness[0]!.state).toBe('unknown');
    expect(result!.wholeBody.state).toBe('unknown');
    expect(result!.wholeBody.detail).toBe('Not stated');
  });

  it('drops a readiness entry that carries no numbers', () => {
    const result = validateDayReview({
      ...dayResponse,
      readiness: [{ muscleGroup: 'chest', state: 'not_recovered', detail: '' }],
    });
    expect(result!.readiness).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* Validation, client side                                             */
/* ------------------------------------------------------------------ */

describe('validating a day review in the app', () => {
  it('attributes the review to the day that was asked about', () => {
    const parsed = parseDayReview({ ...dayResponse, focusDate: '2020-01-01' }, '2026-12-13');
    expect(parsed!.focusDate).toBe('2026-12-13');
    expect(parsed!.suggestions[0]!.targetDate).toBe('2026-12-13');
  });

  it('discards suggestions aimed at another day', () => {
    const parsed = parseDayReview(
      { ...dayResponse, suggestions: [{ ...suggestion, targetDate: '2026-12-10' }] },
      '2026-12-13',
    );
    expect(parsed!.suggestions).toHaveLength(0);
  });

  it('refuses a response with no verdict', () => {
    expect(parseDayReview({ ...dayResponse, verdict: 'ok' }, '2026-12-13')).toBeNull();
    expect(parseDayReview(null, '2026-12-13')).toBeNull();
  });

  it('ignores a muscle group the app cannot render', () => {
    const parsed = parseDayReview(
      {
        ...dayResponse,
        readiness: [
          ...dayResponse.readiness,
          { muscleGroup: 'rotator_sleeve', state: 'recovered', detail: 'Nothing recorded.' },
        ],
      },
      '2026-12-13',
    );
    expect(parsed!.readiness.map((entry) => entry.muscleGroup)).toEqual(['chest']);
  });

  it('keeps the headline but falls back to the summary when it is missing', () => {
    const parsed = parseDayReview({ ...dayResponse, headline: '' }, '2026-12-13');
    expect(parsed!.headline).toBe(dayResponse.summary);
  });

  it('reports which model answered, so the card can say', () => {
    const parsed = parseDayReview({ ...dayResponse, model: 'gemini-3.5-flash-lite' }, '2026-12-13');
    expect(parsed!.model).toBe('gemini-3.5-flash-lite');
    expect(parseDayReview(dayResponse, '2026-12-13')!.model).toBe('unknown');
  });
});

/* ------------------------------------------------------------------ */
/* What the user is told when a call fails                             */
/* ------------------------------------------------------------------ */

/**
 * These shapes are `supabase-js`'s, reproduced exactly: `FunctionsHttpError`
 * carries the `Response` on `context`, so the status is *not* on the error.
 * Reading `error.status` compiles, returns undefined, and quietly turns every
 * gateway failure into the same generic message — which is how a missing
 * deployment reached the device as "Edge Function returned a non-2xx status
 * code".
 */
function httpError(status: number) {
  const error = new Error('Edge Function returned a non-2xx status code');
  error.name = 'FunctionsHttpError';
  return Object.assign(error, { context: { status } });
}

describe('failed AI calls', () => {
  it('names a function that is not deployed, instead of a status code', () => {
    const failure = describeInvokeFailure(httpError(404));
    expect(failure.reason).toBe('not_deployed');
    expect(failure.message).toMatch(/not available on your Supabase project yet/);
    // The plan is never implied to have changed.
    expect(failure.message).toMatch(/saved and unchanged/);
  });

  it('asks the user to sign in again on a rejected token', () => {
    expect(describeInvokeFailure(httpError(401)).reason).toBe('unauthenticated');
    expect(describeInvokeFailure(httpError(403)).reason).toBe('unauthenticated');
  });

  it('reports rate limiting as temporary', () => {
    expect(describeInvokeFailure(httpError(429)).reason).toBe('rate_limited');
  });

  it('treats a request that never left the device as offline', () => {
    // FunctionsFetchError's message matches none of the phrases
    // `isNetworkError` looks for, so the name is what identifies it.
    const error = new Error('Failed to send a request to the Edge Function');
    error.name = 'FunctionsFetchError';
    const failure = describeInvokeFailure(error);
    expect(failure.reason).toBe('offline');
    expect(failure.message).toMatch(/saved on this device/);
  });

  it('still recognises a plain network failure', () => {
    expect(describeInvokeFailure(new Error('Network request failed')).reason).toBe('offline');
  });

  it("replaces supabase-js's generic server-error sentence with the app's copy", () => {
    // That sentence reached the reports screen verbatim from a 502.
    for (const status of [500, 502, 503, 504]) {
      const failure = describeInvokeFailure(httpError(status));
      expect(failure.reason).toBe('server_error');
      expect(failure.message).toBe(FAILURE_MESSAGES.server_error);
    }
  });

  it('passes any other server error through with its own text', () => {
    const failure = describeInvokeFailure(new Error('GEMINI_API_KEY is not configured.'));
    expect(failure.reason).toBe('server_error');
    expect(failure.message).toBe('GEMINI_API_KEY is not configured.');
  });

  it('never returns an empty message', () => {
    expect(describeInvokeFailure({}).message).toMatch(/AI analysis failed/);
    expect(describeInvokeFailure(null).message).toMatch(/AI analysis failed/);
  });
});

describe('retrying a failed AI call', () => {
  type Outcome = { data: unknown; error: unknown };

  /** A call that answers with each outcome in turn, counting attempts. */
  function scripted(...outcomes: Outcome[]) {
    let attempts = 0;
    const call = async () => outcomes[Math.min(attempts++, outcomes.length - 1)];
    return { call, attempts: () => attempts };
  }

  const ok: Outcome = { data: { fine: true }, error: null };
  const noWait = jest.fn(async (_ms: number) => {});

  beforeEach(() => noWait.mockClear());

  it.each([502, 503])('tries again after a %s, and returns the next answer', async (status) => {
    const { call, attempts } = scripted({ data: null, error: httpError(status) }, ok);
    await expect(invokeWithRetry(call, noWait)).resolves.toBe(ok);
    expect(attempts()).toBe(2);
    expect(noWait).toHaveBeenCalledWith(AI_RETRY_DELAYS_MS[0]);
  });

  it('keeps going through a run of failures, pausing longer each time', async () => {
    const failed = { data: null, error: httpError(502) };
    const { call, attempts } = scripted(failed, failed, ok);
    await expect(invokeWithRetry(call, noWait)).resolves.toBe(ok);
    expect(attempts()).toBe(3);
    expect(noWait.mock.calls.map(([ms]) => ms)).toEqual([...AI_RETRY_DELAYS_MS]);
    expect(AI_RETRY_DELAYS_MS[1]).toBeGreaterThan(AI_RETRY_DELAYS_MS[0]);
  });

  it('gives up after the last retry and returns that failure', async () => {
    const failed = { data: null, error: httpError(502) };
    const { call, attempts } = scripted(failed, failed, failed, ok);
    const result = await invokeWithRetry(call, noWait);
    expect(result.error).toBe(failed.error);
    expect(attempts()).toBe(1 + AI_RETRY_DELAYS_MS.length);
  });

  it('stops retrying as soon as the failure is not transient', async () => {
    const { call, attempts } = scripted(
      { data: null, error: httpError(503) },
      { data: null, error: httpError(401) },
      ok,
    );
    const result = await invokeWithRetry(call, noWait);
    expect((result.error as { context: { status: number } }).context.status).toBe(401);
    expect(attempts()).toBe(2);
  });

  it.each([400, 401, 403, 404, 429, 500, 504])('does not retry a %s', async (status) => {
    const { call, attempts } = scripted({ data: null, error: httpError(status) }, ok);
    const result = await invokeWithRetry(call, noWait);
    expect(result.error).not.toBeNull();
    expect(attempts()).toBe(1);
    expect(noWait).not.toHaveBeenCalled();
  });

  it('does not retry a request that never left the device', async () => {
    const offline = new Error('Failed to send a request to the Edge Function');
    offline.name = 'FunctionsFetchError';
    const { call, attempts } = scripted({ data: null, error: offline }, ok);
    await invokeWithRetry(call, noWait);
    expect(attempts()).toBe(1);
  });

  it('does not call again after a success', async () => {
    const { call, attempts } = scripted(ok, ok);
    await expect(invokeWithRetry(call, noWait)).resolves.toBe(ok);
    expect(attempts()).toBe(1);
  });
});
