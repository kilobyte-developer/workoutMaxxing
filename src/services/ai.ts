/**
 * AI client.
 *
 * Every Gemini call goes through a Supabase Edge Function. The app never holds
 * the Gemini key, never sends a user id (the function derives it from the
 * verified JWT) and never trusts the response shape — `parsePlanAnalysis` and
 * `parseNarrative` validate before anything reaches the UI or the database.
 *
 * The plan under review *is* sent from the device, because a week planned
 * offline may not have reached Postgres yet and the user should still be able
 * to ask for a review the moment they reconnect. Authorisation is unaffected:
 * it comes from the session token, not from the payload.
 */

import { EDGE_FUNCTIONS, IS_SUPABASE_CONFIGURED } from '@/constants/config';
import type {
  LocalDate,
  MuscleGroup,
  NarrativeAnalysis,
  PlanAnalysis,
  PlanSuggestion,
  PlanSuggestionAction,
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
    const { data, error } = await supabase.functions.invoke(functionName, { body });

    if (error) {
      if (isNetworkError(error)) {
        return { ok: false, reason: 'offline', message: FAILURE_MESSAGES.offline };
      }
      const status = (error as { status?: number }).status;
      if (status === 401 || status === 403) {
        return { ok: false, reason: 'unauthenticated', message: FAILURE_MESSAGES.unauthenticated };
      }
      if (status === 429) {
        return { ok: false, reason: 'rate_limited', message: FAILURE_MESSAGES.rate_limited };
      }
      return { ok: false, reason: 'server_error', message: error.message || FAILURE_MESSAGES.server_error };
    }

    return { ok: true, data: data as T };
  } catch (caught) {
    if (isNetworkError(caught)) {
      return { ok: false, reason: 'offline', message: FAILURE_MESSAGES.offline };
    }
    return {
      ok: false,
      reason: 'server_error',
      message: caught instanceof Error ? caught.message : FAILURE_MESSAGES.server_error,
    };
  }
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

  const rawSuggestions = Array.isArray(input.suggestions) ? input.suggestions : [];
  const suggestions: PlanSuggestion[] = [];

  for (const [index, raw] of rawSuggestions.entries()) {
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

  return {
    summary,
    suggestions,
    undertrained: asMuscleGroups(input.undertrained),
    overloaded: asMuscleGroups(input.overloaded),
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
