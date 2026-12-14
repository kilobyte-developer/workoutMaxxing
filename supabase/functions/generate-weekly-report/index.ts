/**
 * `generate-weekly-report`
 *
 * Produces the narrative analysis section of a weekly report: a summary,
 * evidence-backed observations, and suggestions for the next week.
 *
 * The *numbers* in a report are computed on the device from logged records, so
 * a report can be generated with no connectivity. This function only supplies
 * the interpretation, which is why a failure here degrades the report rather
 * than blocking it.
 *
 * The user id comes from the verified JWT; only the week start date is read
 * from the body.
 */

import { authenticate } from '../_shared/auth.ts';
import { buildTrainingContext } from '../_shared/context.ts';
import { callGemini } from '../_shared/gemini.ts';
import { failure, json, preflight, readJson } from '../_shared/http.ts';
import { reportPrompt, SYSTEM_INSTRUCTION_REPORT } from '../_shared/prompts.ts';
import {
  NARRATIVE_JSON_SCHEMA,
  NARRATIVE_LEGACY_SCHEMA,
  validateNarrative,
} from '../_shared/schemas.ts';

interface RequestBody {
  weekStartDate?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;

  const auth = await authenticate(request);
  if (!auth.ok) return failure(auth.status, auth.message);
  const { userId, db } = auth.context;

  const body = await readJson<RequestBody>(request);
  const weekStartDate = body?.weekStartDate;
  if (!weekStartDate || !ISO_DATE.test(weekStartDate)) {
    return failure(400, 'weekStartDate must be a YYYY-MM-DD date.');
  }

  const start = weekStartDate;
  const end = addDays(weekStartDate, 6);

  let context;
  try {
    // The window reaches past the report period so the model can see whether
    // this week was a step up or down from the weeks before it.
    context = await buildTrainingContext(db, userId, { today: end, lookbackDays: 42 });
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  if (context.setsLast28Days === 0 && context.sessionsLast28Days === 0) {
    return failure(
      422,
      'There is not enough recorded training in this period to analyse.',
    );
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION_REPORT,
    prompt: reportPrompt(context, { start, end }, 'one training week'),
    legacySchema: NARRATIVE_LEGACY_SCHEMA,
    jsonSchema: NARRATIVE_JSON_SCHEMA,
    temperature: 0.4,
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

function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}
