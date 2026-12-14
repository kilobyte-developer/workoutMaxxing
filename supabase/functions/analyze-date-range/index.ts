/**
 * `analyze-date-range`
 *
 * Same narrative analysis as the weekly report, for an arbitrary date range.
 *
 * The range is bounded: a request for several years would build a prompt too
 * large to be useful and would cost the project money for a worse answer. The
 * limit is stated in the error so the client can explain it.
 */

import { authenticate } from '../_shared/auth.ts';
import { buildTrainingContext, daysBetween } from '../_shared/context.ts';
import { callGemini } from '../_shared/gemini.ts';
import { failure, json, preflight, readJson } from '../_shared/http.ts';
import { reportPrompt, SYSTEM_INSTRUCTION_REPORT } from '../_shared/prompts.ts';
import {
  NARRATIVE_JSON_SCHEMA,
  NARRATIVE_LEGACY_SCHEMA,
  validateNarrative,
} from '../_shared/schemas.ts';

interface RequestBody {
  start?: string;
  end?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;

  const auth = await authenticate(request);
  if (!auth.ok) return failure(auth.status, auth.message);
  const { userId, db } = auth.context;

  const body = await readJson<RequestBody>(request);
  const start = body?.start;
  const end = body?.end;

  if (!start || !end || !ISO_DATE.test(start) || !ISO_DATE.test(end)) {
    return failure(400, 'start and end must be YYYY-MM-DD dates.');
  }
  if (start > end) {
    return failure(400, 'start must be on or before end.');
  }

  const spanDays = daysBetween(start, end) + 1;
  if (spanDays > MAX_RANGE_DAYS) {
    return failure(400, `Ranges longer than ${MAX_RANGE_DAYS} days cannot be analysed at once.`);
  }

  let context;
  try {
    // Look back over the range itself plus a fortnight of lead-in, so the model
    // can tell whether the period was a change in direction.
    context = await buildTrainingContext(db, userId, {
      today: end,
      lookbackDays: Math.min(MAX_RANGE_DAYS, spanDays + 14),
    });
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  if (context.exercises.length === 0 && context.sleep.length === 0) {
    return failure(422, 'There is not enough recorded data in that range to analyse.');
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION_REPORT,
    prompt: reportPrompt(context, { start, end }, `${spanDays} days`),
    legacySchema: NARRATIVE_LEGACY_SCHEMA,
    jsonSchema: NARRATIVE_JSON_SCHEMA,
    temperature: 0.4,
    maxOutputTokens: 5000,
  });

  if (!result.ok) return failure(result.status, result.message, result.detail);

  const validated = validateNarrative(result.data);
  if (!validated) {
    return failure(502, 'The AI response did not match the expected shape.', result.data);
  }

  return json({
    ...validated,
    generatedAt: new Date().toISOString(),
    model: result.model,
  });
});
