/**
 * Response schemas and server-side validation.
 *
 * Each shape is declared twice because the two Gemini request dialects use
 * different schema vocabularies (see `_shared/gemini.ts`). The validators below
 * are the actual guarantee: the client also validates, but a malformed response
 * must never reach the database, so it is rejected here first.
 *
 * Three shapes: the week plan review, the single-day review (the plan shape
 * plus a verdict), and the narrative used by both report functions.
 */

/* ------------------------------------------------------------------ */
/* Plan analysis                                                       */
/* ------------------------------------------------------------------ */

const PLAN_ACTIONS = [
  'remove_exercise',
  'replace_exercise',
  'reduce_volume',
  'increase_volume',
  'add_exercise',
  'add_rest',
] as const;

const SEVERITIES = ['info', 'suggested', 'important'] as const;

export const PLAN_ANALYSIS_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    undertrained: { type: 'ARRAY', items: { type: 'STRING' } },
    overloaded: { type: 'ARRAY', items: { type: 'STRING' } },
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          action: { type: 'STRING', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'STRING' },
          targetExerciseId: { type: 'STRING' },
          replacementExerciseId: { type: 'STRING' },
          what: { type: 'STRING' },
          why: { type: 'STRING' },
          evidence: { type: 'STRING' },
          suggestedSets: { type: 'INTEGER' },
          severity: { type: 'STRING', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['summary', 'suggestions'],
};

export const PLAN_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Two or three sentences on the plan as a whole.',
    },
    undertrained: { type: 'array', items: { type: 'string' } },
    overloaded: { type: 'array', items: { type: 'string' } },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          action: { type: 'string', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'string', description: 'YYYY-MM-DD of the plan day, or empty.' },
          targetExerciseId: { type: 'string' },
          replacementExerciseId: { type: 'string' },
          what: { type: 'string', description: 'What should change.' },
          why: { type: 'string', description: 'Why it should change.' },
          evidence: {
            type: 'string',
            description: 'Which recorded numbers support this, quoted from the context.',
          },
          suggestedSets: { type: 'integer' },
          severity: { type: 'string', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['summary', 'suggestions'],
};

export interface ValidatedPlanAnalysis {
  summary: string;
  undertrained: string[];
  overloaded: string[];
  suggestions: {
    id: string;
    action: string;
    targetDate: string | null;
    targetExerciseId: string | null;
    replacementExerciseId: string | null;
    what: string;
    why: string;
    evidence: string;
    suggestedSets: number | null;
    severity: string;
  }[];
}

/**
 * Validate a plan analysis.
 *
 * Suggestions missing any of what / why / evidence are dropped rather than
 * passed through: a recommendation the user cannot evaluate is worse than no
 * recommendation. Returns null only when the response is unusable entirely.
 */
export function validatePlanAnalysis(input: unknown): ValidatedPlanAnalysis | null {
  if (!isRecord(input)) return null;
  const summary = asText(input.summary);
  if (!summary) return null;

  const rawSuggestions = Array.isArray(input.suggestions) ? input.suggestions : [];
  const suggestions: ValidatedPlanAnalysis['suggestions'] = [];

  for (const [index, raw] of rawSuggestions.entries()) {
    if (!isRecord(raw)) continue;
    const action = asText(raw.action);
    const what = asText(raw.what);
    const why = asText(raw.why);
    const evidence = asText(raw.evidence);
    if (!action || !(PLAN_ACTIONS as readonly string[]).includes(action)) continue;
    if (!what || !why || !evidence) continue;

    const severity = asText(raw.severity);
    suggestions.push({
      id: asText(raw.id) ?? `suggestion-${index + 1}`,
      action,
      targetDate: asIsoDate(raw.targetDate),
      targetExerciseId: asText(raw.targetExerciseId),
      replacementExerciseId: asText(raw.replacementExerciseId),
      what,
      why,
      evidence,
      suggestedSets: asPositiveInt(raw.suggestedSets),
      severity: severity && (SEVERITIES as readonly string[]).includes(severity) ? severity : 'suggested',
    });
  }

  return {
    summary,
    undertrained: asTextArray(input.undertrained),
    overloaded: asTextArray(input.overloaded),
    suggestions,
  };
}

/* ------------------------------------------------------------------ */
/* Day review                                                          */
/* ------------------------------------------------------------------ */

/**
 * The day review is the same suggestion shape as the plan review, wrapped in a
 * verdict.
 *
 * Reusing the suggestion shape is deliberate: it means the client applies a
 * day-check suggestion through exactly the same audited path as a week-review
 * one (`applySuggestion`), so there is one place where AI output can touch a
 * plan, not two.
 *
 * The verdict exists because this call answers a yes/no question the user asked
 * at a specific moment — "is this day right?" — and the UI has to lead with the
 * answer rather than with a list.
 */
const DAY_VERDICTS = ['ready', 'reduce', 'add', 'reschedule'] as const;

/** Per-muscle-group recovery state. `unknown` when nothing was recorded. */
const READINESS_STATES = [
  'recovered',
  'partially_recovered',
  'not_recovered',
  'unknown',
] as const;

/** Systemic load across the whole week, not one muscle group. */
const LOAD_STATES = ['low', 'moderate', 'high', 'unknown'] as const;

export const DAY_REVIEW_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: [...DAY_VERDICTS] },
    headline: { type: 'STRING' },
    summary: { type: 'STRING' },
    readiness: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          muscleGroup: { type: 'STRING' },
          state: { type: 'STRING', enum: [...READINESS_STATES] },
          detail: { type: 'STRING' },
        },
        required: ['muscleGroup', 'state', 'detail'],
      },
    },
    wholeBody: {
      type: 'OBJECT',
      properties: {
        state: { type: 'STRING', enum: [...LOAD_STATES] },
        detail: { type: 'STRING' },
      },
      required: ['state', 'detail'],
    },
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          action: { type: 'STRING', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'STRING' },
          targetExerciseId: { type: 'STRING' },
          replacementExerciseId: { type: 'STRING' },
          what: { type: 'STRING' },
          why: { type: 'STRING' },
          evidence: { type: 'STRING' },
          suggestedSets: { type: 'INTEGER' },
          severity: { type: 'STRING', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['verdict', 'headline', 'summary', 'readiness', 'wholeBody', 'suggestions'],
};

export const DAY_REVIEW_JSON_SCHEMA = {
  type: 'object',
  properties: {
    verdict: {
      type: 'string',
      enum: [...DAY_VERDICTS],
      description: 'One verdict for this day. `ready` when nothing needs changing.',
    },
    headline: { type: 'string', description: 'One short line, read first.' },
    summary: { type: 'string', description: 'Two or three sentences explaining the verdict.' },
    readiness: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          muscleGroup: { type: 'string', description: 'A muscle group this day targets.' },
          state: { type: 'string', enum: [...READINESS_STATES] },
          detail: {
            type: 'string',
            description: 'The recorded numbers behind this state: sets this week, days since.',
          },
        },
        required: ['muscleGroup', 'state', 'detail'],
      },
    },
    wholeBody: {
      type: 'object',
      properties: {
        state: { type: 'string', enum: [...LOAD_STATES] },
        detail: {
          type: 'string',
          description: 'Systemic load: sessions, total sets, sleep, recovery score.',
        },
      },
      required: ['state', 'detail'],
    },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          action: { type: 'string', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'string', description: 'YYYY-MM-DD of the day under review.' },
          targetExerciseId: { type: 'string' },
          replacementExerciseId: { type: 'string' },
          what: { type: 'string' },
          why: { type: 'string' },
          evidence: {
            type: 'string',
            description: 'Which recorded numbers support this, quoted from the context.',
          },
          suggestedSets: { type: 'integer' },
          severity: { type: 'string', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['verdict', 'headline', 'summary', 'readiness', 'wholeBody', 'suggestions'],
};

export interface ValidatedDayReview {
  verdict: string;
  headline: string;
  summary: string;
  readiness: { muscleGroup: string; state: string; detail: string }[];
  wholeBody: { state: string; detail: string };
  suggestions: ValidatedPlanAnalysis['suggestions'];
}

/**
 * Validate a day review.
 *
 * A missing or unrecognised verdict is the one thing that cannot be defaulted:
 * the UI leads with it, and guessing `ready` on a malformed response would tell
 * the user their day is fine when the model never said so. Everything else
 * degrades — a readiness entry without its numbers is dropped, an unreadable
 * systemic state becomes `unknown`.
 */
export function validateDayReview(input: unknown): ValidatedDayReview | null {
  if (!isRecord(input)) return null;

  const verdict = asText(input.verdict);
  if (!verdict || !(DAY_VERDICTS as readonly string[]).includes(verdict)) return null;

  const summary = asText(input.summary);
  if (!summary) return null;

  const readiness: ValidatedDayReview['readiness'] = [];
  for (const raw of Array.isArray(input.readiness) ? input.readiness : []) {
    if (!isRecord(raw)) continue;
    const muscleGroup = asText(raw.muscleGroup);
    const detail = asText(raw.detail);
    if (!muscleGroup || !detail) continue;
    const state = asText(raw.state);
    readiness.push({
      muscleGroup,
      state: state && (READINESS_STATES as readonly string[]).includes(state) ? state : 'unknown',
      detail,
    });
  }

  const rawWholeBody = isRecord(input.wholeBody) ? input.wholeBody : {};
  const wholeBodyState = asText(rawWholeBody.state);

  // The suggestion list is validated by exactly the rules the week review uses,
  // so the two cannot diverge in what they let through.
  const asAnalysis = validatePlanAnalysis({ summary, suggestions: input.suggestions });

  return {
    verdict,
    headline: asText(input.headline) ?? summary,
    summary,
    readiness,
    wholeBody: {
      state:
        wholeBodyState && (LOAD_STATES as readonly string[]).includes(wholeBodyState)
          ? wholeBodyState
          : 'unknown',
      detail: asText(rawWholeBody.detail) ?? 'Not stated',
    },
    suggestions: asAnalysis?.suggestions ?? [],
  };
}

/* ------------------------------------------------------------------ */
/* Narrative analysis (reports)                                        */
/* ------------------------------------------------------------------ */

export const NARRATIVE_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    observations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          detail: { type: 'STRING' },
          evidence: { type: 'STRING' },
        },
        required: ['title', 'detail', 'evidence'],
      },
    },
    nextPeriodSuggestions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'observations', 'nextPeriodSuggestions'],
};

export const NARRATIVE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Three or four sentences on the period.' },
    observations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          detail: { type: 'string' },
          evidence: {
            type: 'string',
            description: 'The recorded numbers this observation rests on.',
          },
        },
        required: ['title', 'detail', 'evidence'],
      },
    },
    nextPeriodSuggestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'observations', 'nextPeriodSuggestions'],
};

export interface ValidatedNarrative {
  summary: string;
  observations: { title: string; detail: string; evidence: string }[];
  nextPeriodSuggestions: string[];
}

export function validateNarrative(input: unknown): ValidatedNarrative | null {
  if (!isRecord(input)) return null;
  const summary = asText(input.summary);
  if (!summary) return null;

  const observations: ValidatedNarrative['observations'] = [];
  for (const raw of Array.isArray(input.observations) ? input.observations : []) {
    if (!isRecord(raw)) continue;
    const title = asText(raw.title);
    const detail = asText(raw.detail);
    if (!title || !detail) continue;
    observations.push({
      title,
      detail,
      evidence: asText(raw.evidence) ?? 'Not stated',
    });
  }

  return {
    summary,
    observations,
    nextPeriodSuggestions: asTextArray(input.nextPeriodSuggestions),
  };
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function asTextArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => asText(entry))
    .filter((entry): entry is string => entry !== null);
}

function asIsoDate(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 && rounded <= 30 ? rounded : null;
}
