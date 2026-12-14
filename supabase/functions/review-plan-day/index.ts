/**
 * `review-plan-day`
 *
 * Checks **one** planned day against the user's recorded recovery, at the
 * moment they finish adding exercises to it and ask whether it is right.
 *
 * Why this is a separate function from `analyze-workout-plan` rather than a
 * parameter on it: it answers a different question. The week review is
 * advisory and open-ended — here are up to six things you might change. This
 * one is a gate the user is waiting on, and it has to lead with a verdict:
 * train it as planned, cut it back, add to it, or move it. Different question,
 * different output shape, different prompt, and a model asked to do both at
 * once does neither well.
 *
 * The whole week is still sent and still read, because whether one day is too
 * much depends entirely on the days either side of it.
 *
 * Security contract, identical to the other functions:
 * - The user id comes from the verified JWT. A `userId` in the body is ignored.
 * - History is read through an RLS-scoped client, so the function cannot see
 *   anything but the caller's own rows.
 * - `GEMINI_API_KEY` stays in Edge Function secrets.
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
import { dayReviewPrompt, SYSTEM_INSTRUCTION_DAY_REVIEW } from '../_shared/prompts.ts';
import type { PlanPayload } from '../_shared/prompts.ts';
import {
  DAY_REVIEW_JSON_SCHEMA,
  DAY_REVIEW_LEGACY_SCHEMA,
  validateDayReview,
} from '../_shared/schemas.ts';

interface RequestBody {
  weekStartDate?: string;
  focusDate?: string;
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

  const focusDate = body.focusDate;
  if (!focusDate || !ISO_DATE.test(focusDate)) {
    return failure(400, 'focusDate must be a YYYY-MM-DD date.');
  }

  let plan = sanitisePlan(body.plan, weekStartDate);
  if (!plan) {
    plan = await loadStoredPlan(db, userId, weekStartDate);
  }
  if (!plan) {
    return failure(400, 'There is no plan for that week to review.');
  }

  // The focus day must be in the week that was sent, or the review would be
  // about a day the model cannot see.
  if (!plan.days.some((day) => day.date === focusDate)) {
    return failure(400, 'focusDate is not a day in that week.');
  }

  let context;
  try {
    context = await buildTrainingContext(db, userId);
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION_DAY_REVIEW,
    prompt: dayReviewPrompt(context, plan, focusDate),
    legacySchema: DAY_REVIEW_LEGACY_SCHEMA,
    jsonSchema: DAY_REVIEW_JSON_SCHEMA,
    // Lower than the week review: this is a verdict, and the same day asked
    // about twice should not come back with two different answers.
    temperature: 0.2,
    maxOutputTokens: 2048,
  });

  if (!result.ok) return failure(result.status, result.message, result.detail);

  const validated = validateDayReview(result.data);
  if (!validated) {
    return failure(502, 'The AI response did not match the expected shape.', result.data);
  }

  // Every suggestion from this call belongs to the day under review. One
  // carrying no date, or another day's date, is about something the user did
  // not ask about and cannot act on from this screen.
  const forFocusDay = validated.suggestions
    .filter((suggestion) => suggestion.targetDate == null || suggestion.targetDate === focusDate)
    .map((suggestion) => ({ ...suggestion, targetDate: focusDate }));

  return json({
    focusDate,
    verdict: validated.verdict,
    headline: validated.headline,
    summary: validated.summary,
    readiness: validated.readiness,
    wholeBody: validated.wholeBody,
    suggestions: keepApplicableSuggestions(forFocusDay, plan),
    generatedAt: new Date().toISOString(),
    model: result.model,
  });
});
