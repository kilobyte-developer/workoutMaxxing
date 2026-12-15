/**
 * AI client.
 *
 * Every Gemini call goes through a Supabase Edge Function. The app never holds
 * the Gemini key, never sends a user id (the function derives it from the
 * verified JWT) and never trusts the response shape — `parsePlanAnalysis`,
 * `parseDayReview` and `parseNarrative` validate before anything reaches the
 * UI or the database.
 *
 * The plan under review *is* sent from the device, because a week planned
 * offline may not have reached Postgres yet and the user should still be able
 * to ask for a review the moment they reconnect. Authorisation is unaffected:
 * it comes from the session token, not from the payload.
 */

import { EDGE_FUNCTIONS, IS_SUPABASE_CONFIGURED } from '@/constants/config';
import type {
  DayReview,
  DayReviewVerdict,
  LocalDate,
  MuscleGroup,
  MuscleReadiness,
  NarrativeAnalysis,
  PlanAnalysis,
  PlanSuggestion,
  PlanSuggestionAction,
  ReadinessState,
  SystemicLoadState,
  WeekPlanDetail,
} from '@/types';
import { isNetworkError, supabase } from './supabase';
import { MUSCLE_GROUP_IDS } from '@/constants/muscles';

export type AIFailureReason =
  | 'offline'
  | 'not_configured'
  | 'unauthenticated'
  | 'invalid_response'
  | 'rate_limited'
  | 'not_deployed'
  | 'server_error';

export type AIResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: AIFailureReason; message: string };

/** User-facing copy for each failure, so screens do not invent their own. */
export const FAILURE_MESSAGES: Record<AIFailureReason, string> = {
  offline: 'AI analysis is unavailable offline. Your plan is saved on this device.',
  not_configured: 'AI analysis needs Supabase and Gemini to be configured. See the README.',
  unauthenticated: 'Sign in again to use AI analysis.',
  invalid_response: 'The AI response could not be read. Nothing was changed.',
  rate_limited: 'The AI service is busy. Try again in a moment.',
  // A deployed app talking to a project whose functions have not been updated
  // yet. Worth its own message: nothing the user does in the app fixes it, and
  // "AI analysis failed" would send them looking in the wrong place.
  not_deployed: 'This AI check is not available on your Supabase project yet. Your plan is saved and unchanged.',
  server_error: 'AI analysis failed. Your plan is unchanged.',
};

/** The plan shape sent for review. Contains no profile data. */
interface PlanPayload {
  weekStartDate: LocalDate;
  days: {
    date: LocalDate;
    isRestDay: boolean;
    muscleGroups: MuscleGroup[];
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

export function toPlanPayload(detail: WeekPlanDetail): PlanPayload {
  return {
    weekStartDate: detail.plan.week_start_date,
    days: detail.days.map((entry) => ({
      date: entry.day.workout_date,
      isRestDay: entry.day.is_rest_day,
      muscleGroups: entry.day.muscle_groups,
      exercises: entry.exercises.map((exercise) => ({
        exerciseId: exercise.exercise_id,
        name: exercise.exercise_name_snapshot,
        targetSets: exercise.target_sets,
        targetRepsMin: exercise.target_reps_min,
        targetRepsMax: exercise.target_reps_max,
        targetRestSeconds: exercise.target_rest_seconds,
      })),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Invocation                                                          */
/* ------------------------------------------------------------------ */

async function invoke<T>(
  functionName: string,
  body: Record<string, unknown>,
): Promise<AIResult<T>> {
  if (!IS_SUPABASE_CONFIGURED) {
    return { ok: false, reason: 'not_configured', message: FAILURE_MESSAGES.not_configured };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    return { ok: false, reason: 'unauthenticated', message: FAILURE_MESSAGES.unauthenticated };
  }

  try {
    // `functions.invoke` attaches the session's access token automatically,
    // which is what the function uses to identify the user.
    const { data, error } = await invokeWithRetry(() =>
      supabase.functions.invoke(functionName, { body }),
    );

    if (error) {
      const failure = describeInvokeFailure(error);
      return { ok: false, ...failure };
    }

    return { ok: true, data: data as T };
  } catch (caught) {
    // Same mapping whether the client returned the error or threw it.
    return { ok: false, ...describeInvokeFailure(caught) };
  }
}

/**
 * Statuses worth another attempt. The functions answer 502 when Gemini itself
 * errors, and on 2026-12-15 that was almost always Gemini's 503 "high demand",
 * on about half of all calls, clearing on the next try. The gateway answers
 * 503 while a function boots. 504 is left out on purpose: it means the call
 * already ran to the gateway's time limit, and another attempt would make the
 * user wait that long again.
 *
 * Retrying is safe because none of the functions writes anything: each reads
 * the user's data, asks Gemini, and returns.
 */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([502, 503]);
/** One pause per retry: up to three attempts, about 4 s of waiting at most. */
export const AI_RETRY_DELAYS_MS: readonly number[] = [1200, 2800];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `call`, and run it again after a pause while it fails with a transient
 * status, once per entry in `AI_RETRY_DELAYS_MS`. Exported so the policy can
 * be tested without a client.
 */
export async function invokeWithRetry<R extends { error: unknown }>(
  call: () => Promise<R>,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<R> {
  let result = await call();
  for (const delay of AI_RETRY_DELAYS_MS) {
    const status = result.error ? invocationStatus(result.error) : null;
    if (status === null || !RETRYABLE_STATUSES.has(status)) break;
    await wait(delay);
    result = await call();
  }
  return result;
}

/**
 * HTTP status of a failed invocation.
 *
 * `supabase-js` raises a `FunctionsHttpError` whose `context` **is** the
 * `Response`, so the status lives there rather than on the error object.
 * Reading `error.status` finds nothing, which made every gateway failure —
 * expired token, rate limit, function not deployed — arrive as the same
 * generic "non-2xx status code" message.
 */
function invocationStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;

  const direct = (error as { status?: unknown }).status;
  if (typeof direct === 'number') return direct;

  const context = (error as { context?: unknown }).context;
  if (typeof context === 'object' && context !== null) {
    const status = (context as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }

  return null;
}

/** What supabase-js says for any non-2xx response, whatever the status. */
const SUPABASE_GENERIC_HTTP_ERROR = 'Edge Function returned a non-2xx status code';

/**
 * Turn an invocation error into a reason and the copy for it.
 *
 * Exported because the mapping is the whole user-facing behaviour of a failed
 * AI call and is otherwise unreachable from a test: screens never see the raw
 * error, only the reason chosen here.
 *
 * `FunctionsFetchError` is treated as offline on its name. Its message —
 * "Failed to send a request to the Edge Function" — matches none of the
 * phrases `isNetworkError` looks for, yet it is raised precisely when the
 * request never left the device.
 */
export function describeInvokeFailure(error: unknown): {
  reason: AIFailureReason;
  message: string;
} {
  const name = typeof error === 'object' && error !== null
    ? (error as { name?: unknown }).name
    : null;

  if (name === 'FunctionsFetchError' || isNetworkError(error)) {
    return { reason: 'offline', message: FAILURE_MESSAGES.offline };
  }

  const status = invocationStatus(error);
  if (status === 401 || status === 403) {
    return { reason: 'unauthenticated', message: FAILURE_MESSAGES.unauthenticated };
  }
  if (status === 429) {
    return { reason: 'rate_limited', message: FAILURE_MESSAGES.rate_limited };
  }
  if (status === 404) {
    return { reason: 'not_deployed', message: FAILURE_MESSAGES.not_deployed };
  }

  // Trimmed before the fallback: a whitespace-only message is truthy, so
  // `message || FALLBACK` would hand the UI a blank string and the user would
  // get an empty error with nothing to act on.
  const message =
    typeof error === 'object' && error !== null && typeof (error as Error).message === 'string'
      ? (error as Error).message.trim()
      : '';
  // supabase-js uses this one sentence for every non-2xx response. It names a
  // transport detail rather than anything the user can act on, and it reached
  // the reports screen verbatim, so it gets the app's own copy instead.
  const useful = message !== '' && message !== SUPABASE_GENERIC_HTTP_ERROR;
  return { reason: 'server_error', message: useful ? message : FAILURE_MESSAGES.server_error };
}

/* ------------------------------------------------------------------ */
/* Plan analysis                                                       */
/* ------------------------------------------------------------------ */

export async function analyzeWorkoutPlan(
  detail: WeekPlanDetail,
): Promise<AIResult<PlanAnalysis>> {
  const result = await invoke<unknown>(EDGE_FUNCTIONS.analyzeWorkoutPlan, {
    weekStartDate: detail.plan.week_start_date,
    plan: toPlanPayload(detail),
  });
  if (!result.ok) return result;

  const parsed = parsePlanAnalysis(result.data);
  if (!parsed) {
    return { ok: false, reason: 'invalid_response', message: FAILURE_MESSAGES.invalid_response };
  }
  return { ok: true, data: parsed };
}

const VALID_ACTIONS = new Set<PlanSuggestionAction>([
  'remove_exercise',
  'replace_exercise',
  'reduce_volume',
  'increase_volume',
  'add_exercise',
  'add_rest',
]);

/**
 * Validate a plan analysis.
 *
 * Suggestions missing the required explanation fields are dropped rather than
 * shown half-formed: every suggestion the user sees must state what, why and
 * the evidence behind it.
 */
export function parsePlanAnalysis(input: unknown): PlanAnalysis | null {
  if (!isRecord(input)) return null;

  const summary = asString(input.summary);
  if (!summary) return null;

  return {
    summary,
    suggestions: parseSuggestions(input.suggestions),
    undertrained: asMuscleGroups(input.undertrained),
    overloaded: asMuscleGroups(input.overloaded),
    generatedAt: asString(input.generatedAt) ?? new Date().toISOString(),
    model: asString(input.model) ?? 'unknown',
  };
}

/**
 * Validate a list of suggestions.
 *
 * Shared by the week review and the day review so the two cannot disagree
 * about what is showable. Anything missing what / why / evidence is dropped:
 * every suggestion the user sees must state what should change, why, and the
 * recorded data behind it.
 */
function parseSuggestions(input: unknown): PlanSuggestion[] {
  const raws = Array.isArray(input) ? input : [];
  const suggestions: PlanSuggestion[] = [];

  for (const [index, raw] of raws.entries()) {
    if (!isRecord(raw)) continue;
    const action = asString(raw.action) as PlanSuggestionAction | null;
    const what = asString(raw.what);
    const why = asString(raw.why);
    const evidence = asString(raw.evidence);
    if (!action || !VALID_ACTIONS.has(action) || !what || !why || !evidence) continue;

    const severity = asString(raw.severity);
    suggestions.push({
      id: asString(raw.id) ?? `suggestion-${index}`,
      action,
      targetDate: asLocalDate(raw.targetDate),
      targetExerciseId: asString(raw.targetExerciseId),
      replacementExerciseId: asString(raw.replacementExerciseId),
      what,
      why,
      evidence,
      suggestedSets: asPositiveInt(raw.suggestedSets),
      severity: severity === 'important' || severity === 'info' ? severity : 'suggested',
    });
  }

  return suggestions;
}

/* ------------------------------------------------------------------ */
/* Day review                                                          */
/* ------------------------------------------------------------------ */

/**
 * Check one planned day before the user commits to it.
 *
 * The whole week is sent even though one day is under review, because whether
 * a day is too much depends on the days around it — and because the week may
 * exist only on this device if it was planned offline.
 */
export async function reviewPlanDay(
  detail: WeekPlanDetail,
  focusDate: LocalDate,
): Promise<AIResult<DayReview>> {
  const result = await invoke<unknown>(EDGE_FUNCTIONS.reviewPlanDay, {
    weekStartDate: detail.plan.week_start_date,
    focusDate,
    plan: toPlanPayload(detail),
  });
  if (!result.ok) return result;

  const parsed = parseDayReview(result.data, focusDate);
  if (!parsed) {
    return { ok: false, reason: 'invalid_response', message: FAILURE_MESSAGES.invalid_response };
  }
  return { ok: true, data: parsed };
}

const VALID_VERDICTS = new Set<DayReviewVerdict>(['ready', 'reduce', 'add', 'reschedule']);
const VALID_READINESS = new Set<ReadinessState>([
  'recovered',
  'partially_recovered',
  'not_recovered',
  'unknown',
]);
const VALID_LOAD = new Set<SystemicLoadState>(['low', 'moderate', 'high', 'unknown']);

/**
 * Validate a day review.
 *
 * The verdict is the one field that cannot be defaulted: the sheet leads with
 * it, and treating an unreadable response as `ready` would tell the user their
 * day is fine when nothing said so. Without a usable verdict the whole review
 * is rejected and the screen reports a failure instead.
 *
 * `focusDate` is passed in rather than read from the response, so a review can
 * never be attributed to a different day than the one asked about.
 */
export function parseDayReview(input: unknown, focusDate: LocalDate): DayReview | null {
  if (!isRecord(input)) return null;

  const verdict = asString(input.verdict) as DayReviewVerdict | null;
  if (!verdict || !VALID_VERDICTS.has(verdict)) return null;

  const summary = asString(input.summary);
  if (!summary) return null;

  const validGroups = new Set<string>(MUSCLE_GROUP_IDS);
  const readiness: MuscleReadiness[] = [];
  for (const raw of Array.isArray(input.readiness) ? input.readiness : []) {
    if (!isRecord(raw)) continue;
    const muscleGroup = asString(raw.muscleGroup);
    const detail = asString(raw.detail);
    // A group the app does not know about cannot be rendered with its label or
    // colour, and naming one is a sign the response is not about this plan.
    if (!muscleGroup || !validGroups.has(muscleGroup) || !detail) continue;
    const state = asString(raw.state) as ReadinessState | null;
    readiness.push({
      muscleGroup: muscleGroup as MuscleGroup,
      state: state && VALID_READINESS.has(state) ? state : 'unknown',
      detail,
    });
  }

  const wholeBody = isRecord(input.wholeBody) ? input.wholeBody : {};
  const loadState = asString(wholeBody.state) as SystemicLoadState | null;

  return {
    focusDate,
    verdict,
    headline: asString(input.headline) ?? summary,
    summary,
    readiness,
    wholeBody: {
      state: loadState && VALID_LOAD.has(loadState) ? loadState : 'unknown',
      detail: asString(wholeBody.detail) ?? 'Not stated',
    },
    // Only suggestions about the day under review: this screen cannot apply
    // anything else, and the function already scopes them to it.
    suggestions: parseSuggestions(input.suggestions).filter(
      (suggestion) => suggestion.targetDate == null || suggestion.targetDate === focusDate,
    ),
    generatedAt: asString(input.generatedAt) ?? new Date().toISOString(),
    model: asString(input.model) ?? 'unknown',
  };
}

/* ------------------------------------------------------------------ */
/* Narrative reports                                                   */
/* ------------------------------------------------------------------ */

export async function generateWeeklyReportAnalysis(
  weekStartDate: LocalDate,
): Promise<AIResult<NarrativeAnalysis>> {
  const result = await invoke<unknown>(EDGE_FUNCTIONS.generateWeeklyReport, { weekStartDate });
  if (!result.ok) return result;
  const parsed = parseNarrative(result.data);
  if (!parsed) {
    return { ok: false, reason: 'invalid_response', message: FAILURE_MESSAGES.invalid_response };
  }
  return { ok: true, data: parsed };
}

export async function analyzeDateRange(
  start: LocalDate,
  end: LocalDate,
): Promise<AIResult<NarrativeAnalysis>> {
  const result = await invoke<unknown>(EDGE_FUNCTIONS.analyzeDateRange, { start, end });
  if (!result.ok) return result;
  const parsed = parseNarrative(result.data);
  if (!parsed) {
    return { ok: false, reason: 'invalid_response', message: FAILURE_MESSAGES.invalid_response };
  }
  return { ok: true, data: parsed };
}

export function parseNarrative(input: unknown): NarrativeAnalysis | null {
  if (!isRecord(input)) return null;
  const summary = asString(input.summary);
  if (!summary) return null;

  const observations = (Array.isArray(input.observations) ? input.observations : [])
    .map((raw) => {
      if (!isRecord(raw)) return null;
      const title = asString(raw.title);
      const detail = asString(raw.detail);
      if (!title || !detail) return null;
      return { title, detail, evidence: asString(raw.evidence) ?? 'Not stated' };
    })
    .filter((entry): entry is { title: string; detail: string; evidence: string } => entry != null);

  const nextPeriodSuggestions = (Array.isArray(input.nextPeriodSuggestions)
    ? input.nextPeriodSuggestions
    : []
  )
    .map((entry) => asString(entry))
    .filter((entry): entry is string => entry != null);

  return {
    summary,
    observations,
    nextPeriodSuggestions,
    generatedAt: asString(input.generatedAt) ?? new Date().toISOString(),
    model: asString(input.model) ?? 'unknown',
  };
}

/* ------------------------------------------------------------------ */
/* Validation helpers                                                  */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function asLocalDate(value: unknown): LocalDate | null {
  const text = asString(value);
  if (!text) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : null;
}

function asMuscleGroups(value: unknown): MuscleGroup[] {
  if (!Array.isArray(value)) return [];
  const valid = new Set<string>(MUSCLE_GROUP_IDS);
  return value
    .map((entry) => asString(entry))
    .filter((entry): entry is MuscleGroup => entry != null && valid.has(entry));
}
