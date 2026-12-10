/**
 * Response schemas and server-side validation.
 *
 * Each shape is declared twice because the two Gemini request dialects use
 * different schema vocabularies (see `_shared/gemini.ts`). The validators below
 * are the actual guarantee: the client also validates, but a malformed response
 * must never reach the database, so it is rejected here first.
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
