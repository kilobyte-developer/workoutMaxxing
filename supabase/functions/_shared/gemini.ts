/**
 * Gemini client for the Edge Functions.
 *
 * `GEMINI_API_KEY` is read from Edge Function secrets and never leaves the
 * server. `GEMINI_MODEL` is configurable so the model can be changed without a
 * redeploy of the app.
 *
 * ## Two request shapes
 *
 * Google documents structured output two ways, and which one a model accepts
 * depends on its generation:
 *
 * - 2.x models: `generationConfig.responseMimeType` + `generationConfig.responseSchema`,
 *   with upper-case type names (`OBJECT`, `STRING`, `ARRAY`).
 * - 3.x models: `generationConfig.responseFormat.text.{ mimeType, schema }`,
 *   taking a standard JSON Schema.
 *
 * Because the model name is a deployment setting, the shape is chosen from it,
 * and a 400 that complains about the config is retried with the other shape.
 * Either way the parsed result is validated before it is returned — the schema
 * is an optimisation, not the guarantee.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

/** Schema in the "upper-case type" dialect used by the 2.x request shape. */
export type LegacySchema = Record<string, unknown>;
/** Standard JSON Schema, used by the 3.x request shape. */
export type JsonSchema = Record<string, unknown>;

export interface GeminiRequest {
  systemInstruction: string;
  prompt: string;
  /** Upper-case-type schema for 2.x models. */
  legacySchema: LegacySchema;
  /** JSON Schema for 3.x models. */
  jsonSchema: JsonSchema;
  /** Low by default: this is analysis, not creative writing. */
  temperature?: number;
  maxOutputTokens?: number;
}

export type GeminiResult =
  | { ok: true; data: unknown; model: string }
  | { ok: false; status: number; message: string; detail?: unknown };

function resolveModel(): string {
  const configured = Deno.env.get('GEMINI_MODEL');
  return configured && configured.trim() !== '' ? configured.trim() : DEFAULT_MODEL;
}

function buildBody(request: GeminiRequest, model: string, useResponseFormat: boolean) {
  const generationConfig: Record<string, unknown> = {
    temperature: request.temperature ?? 0.35,
    maxOutputTokens: request.maxOutputTokens ?? 4096,
  };

  if (useResponseFormat) {
    generationConfig.responseFormat = {
      text: { mimeType: 'APPLICATION_JSON', schema: request.jsonSchema },
    };
  } else {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = request.legacySchema;
  }

  return {
    systemInstruction: { parts: [{ text: request.systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
    generationConfig,
  };
}

async function post(
  model: string,
  body: unknown,
  apiKey: string,
): Promise<{ status: number; payload: unknown; raw: string }> {
  const response = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  const raw = await response.text();
  let payload: unknown = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = null;
  }
  return { status: response.status, payload, raw };
}

/**
 * Gemini answers 503 UNAVAILABLE ("This model is currently experiencing high
 * demand") when the model is overloaded, and occasionally 500 INTERNAL; both
 * usually clear within seconds. On 2026-12-15 half of the weekly-report calls
 * to gemini-3.5-flash-lite got a 503 and the next call succeeded, so a short
 * backoff turns most of them into a slower success instead of an error.
 */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([500, 503]);
export const GEMINI_RETRY_DELAYS_MS: readonly number[] = [800, 2000];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function postWithRetry(
  model: string,
  body: unknown,
  apiKey: string,
): Promise<{ status: number; payload: unknown; raw: string }> {
  let attempt = await post(model, body, apiKey);
  for (const delay of GEMINI_RETRY_DELAYS_MS) {
    if (!TRANSIENT_STATUSES.has(attempt.status)) break;
    await sleep(delay);
    attempt = await post(model, body, apiKey);
  }
  return attempt;
}

export async function callGemini(request: GeminiRequest): Promise<GeminiResult> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey || apiKey.trim() === '') {
    return {
      ok: false,
      status: 500,
      message: 'GEMINI_API_KEY is not configured for this project.',
    };
  }

  const model = resolveModel();
  // 3.x models expect `responseFormat`; everything else the older pair.
  const preferResponseFormat = /^gemini-([3-9]|\d{2,})/.test(model);

  let attempt = await postWithRetry(model, buildBody(request, model, preferResponseFormat), apiKey);

  // A 400 here is usually "unknown field in generationConfig". Retrying with
  // the other documented shape costs one request and makes the function work
  // across model generations.
  if (attempt.status === 400) {
    const retry = await postWithRetry(model, buildBody(request, model, !preferResponseFormat), apiKey);
    if (retry.status < 400) attempt = retry;
    else {
      return {
        ok: false,
        status: 502,
        message: 'The AI provider rejected the request.',
        detail: attempt.payload ?? attempt.raw,
      };
    }
  }

  if (attempt.status === 429) {
    return { ok: false, status: 429, message: 'The AI provider is rate limiting requests.' };
  }
  if (attempt.status >= 400) {
    return {
      ok: false,
      status: 502,
      message: 'The AI provider returned an error.',
      detail: attempt.payload ?? attempt.raw,
    };
  }

  const text = extractText(attempt.payload);
  if (!text) {
    return {
      ok: false,
      status: 502,
      message: 'The AI provider returned no usable content.',
      detail: attempt.payload,
    };
  }

  const parsed = parseJsonLoosely(text);
  if (parsed === undefined) {
    return {
      ok: false,
      status: 502,
      message: 'The AI response was not valid JSON.',
      detail: text.slice(0, 500),
    };
  }

  return { ok: true, data: parsed, model };
}

/** Pull the first text part out of the candidates array. */
function extractText(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;

  const chunks: string[] = [];
  for (const part of parts) {
    const value = (part as { text?: unknown }).text;
    if (typeof value === 'string') chunks.push(value);
  }
  const joined = chunks.join('').trim();
  return joined === '' ? null : joined;
}

/**
 * Parse model output as JSON, tolerating a markdown code fence or surrounding
 * prose. Returns `undefined` when nothing parseable is present — distinct from
 * a legitimate `null` result.
 */
export function parseJsonLoosely(text: string): unknown {
  const attempt = (candidate: string): unknown => {
    try {
      return JSON.parse(candidate);
    } catch {
      return undefined;
    }
  };

  const direct = attempt(text);
  if (direct !== undefined) return direct;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const result = attempt(fenced[1].trim());
    if (result !== undefined) return result;
  }

  // Last resort: the outermost object or array in the string.
  const firstBrace = text.search(/[[{]/);
  const lastBrace = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return attempt(text.slice(firstBrace, lastBrace + 1));
  }

  return undefined;
}
