/**
 * `analyze-workout-plan`
 *
 * Reviews a planned training week against the user's recorded history.
 *
 * Security contract:
 * - The user id comes from the verified JWT. A `userId` in the body is ignored.
 * - All history is read through an RLS-scoped client, so the function can only
 *   see the caller's own rows even if it tried to do otherwise.
 * - `GEMINI_API_KEY` stays in Edge Function secrets.
 *
 * The plan itself is accepted from the request body (see `_shared/plan.ts` for
 * why that is safe) and falls back to the stored plan when the body does not
 * carry one.
 */

import { authenticate } from '../_shared/auth.ts';
import { buildTrainingContext } from '../_shared/context.ts';
import { callGemini } from '../_shared/gemini.ts';
import { failure, json, preflight, readJson } from '../_shared/http.ts';
import {
  ISO_DATE,
  keepApplicableSuggestions,
  loadStoredPlan,
  sanitisePlan,
} from '../_shared/plan.ts';
import {
  planAnalysisPrompt,
  SYSTEM_INSTRUCTION_WEEK_PLAN,
  type PlanPayload,
} from '../_shared/prompts.ts';
import {
  PLAN_ANALYSIS_JSON_SCHEMA,
  PLAN_ANALYSIS_LEGACY_SCHEMA,
  validatePlanAnalysis,
} from '../_shared/schemas.ts';

interface RequestBody {
  weekStartDate?: string;
  plan?: PlanPayload;
}

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;

  const auth = await authenticate(request);
  if (!auth.ok) return failure(auth.status, auth.message);
  const { userId, db } = auth.context;

  const body = await readJson<RequestBody>(request);
  if (!body) return failure(400, 'Expected a JSON body.');

  const weekStartDate = body.weekStartDate;
  if (!weekStartDate || !ISO_DATE.test(weekStartDate)) {
    return failure(400, 'weekStartDate must be a YYYY-MM-DD date.');
  }

  // Prefer the plan the client sent (it may be newer than what has synced),
  // but fall back to the stored plan so the function is useful on its own.
  let plan = sanitisePlan(body.plan, weekStartDate);
  if (!plan) {
    plan = await loadStoredPlan(db, userId, weekStartDate);
  }
  if (!plan || plan.days.every((day) => day.isRestDay || day.exercises.length === 0)) {
    return failure(400, 'There is nothing planned for that week to review.');
  }

  let context;
  try {
    context = await buildTrainingContext(db, userId);
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION_WEEK_PLAN,
    prompt: planAnalysisPrompt(context, plan),
    legacySchema: PLAN_ANALYSIS_LEGACY_SCHEMA,
    jsonSchema: PLAN_ANALYSIS_JSON_SCHEMA,
    temperature: 0.3,
  });

  if (!result.ok) return failure(result.status, result.message, result.detail);

  const validated = validatePlanAnalysis(result.data);
  if (!validated) {
    return failure(502, 'The AI response did not match the expected shape.', result.data);
  }

  // Never offer an action that cannot be applied: a suggestion naming a day or
  // an exercise that is not in the plan is dropped before the user sees it.
  const suggestions = keepApplicableSuggestions(validated.suggestions, plan);

  return json({
    summary: validated.summary,
    suggestions,
    undertrained: validated.undertrained,
    overloaded: validated.overloaded,
    generatedAt: new Date().toISOString(),
    model: result.model,
  });
});
