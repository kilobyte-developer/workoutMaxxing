/**
 * The Edge Functions' Gemini client retries an overloaded model.
 *
 * On 2026-12-15 about half of the weekly-report calls got Gemini's
 * 503 UNAVAILABLE ("This model is currently experiencing high demand"), and
 * the next call succeeded. Without a retry each of those reached the app as
 * "AI insights unavailable".
 *
 * `gemini.ts` is part of the Deno program, so it is loaded through a computed
 * `require` (see `aiReview.test.ts` for why) with `Deno.env` supplied here.
 * `fetch` is replaced; nothing leaves the machine.
 */
import { join } from 'node:path';

interface GeminiModule {
  callGemini: (request: {
    systemInstruction: string;
    prompt: string;
    legacySchema: Record<string, unknown>;
    jsonSchema: Record<string, unknown>;
  }) => Promise<
    | { ok: true; data: unknown; model: string }
    | { ok: false; status: number; message: string }
  >;
  GEMINI_RETRY_DELAYS_MS: readonly number[];
}

const ENV: Record<string, string> = {
  GEMINI_API_KEY: 'test-key-not-real',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
};
(globalThis as { Deno?: unknown }).Deno = { env: { get: (key: string) => ENV[key] } };

const { callGemini, GEMINI_RETRY_DELAYS_MS } = require(
  join(__dirname, '..', 'supabase', 'functions', '_shared', 'gemini.ts'),
) as GeminiModule;

const request = {
  systemInstruction: 'system',
  prompt: 'prompt',
  legacySchema: { type: 'OBJECT' },
  jsonSchema: { type: 'object' },
};

function reply(status: number) {
  const body =
    status === 200
      ? { candidates: [{ content: { parts: [{ text: '{"summary":"ok"}' }] } }] }
      : { error: { code: status, status: status === 503 ? 'UNAVAILABLE' : 'ERROR' } };
  return { status, text: async () => JSON.stringify(body) };
}

const realFetch = globalThis.fetch;
let fetchMock: jest.Mock;

/** Answer each request with the next status in turn; the last one repeats. */
function answer(...statuses: number[]) {
  let index = 0;
  fetchMock.mockImplementation(async () => reply(statuses[Math.min(index++, statuses.length - 1)]));
}

/** Run a call to completion with fake timers, so the backoff costs no time. */
async function run() {
  const pending = callGemini(request);
  await jest.runAllTimersAsync();
  return pending;
}

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = realFetch;
});

describe('Gemini retries', () => {
  it('turns a 503 followed by a success into a success', async () => {
    answer(503, 200);
    const result = await run();
    expect(result).toEqual({ ok: true, data: { summary: 'ok' }, model: 'gemini-3.5-flash-lite' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a 500 as well, once per configured delay', async () => {
    answer(500, 503, 200);
    expect((await run()).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1 + GEMINI_RETRY_DELAYS_MS.length);
  });

  it('gives up after the last retry and reports the provider error', async () => {
    answer(503);
    const result = await run();
    expect(result).toEqual({
      ok: false,
      status: 502,
      message: 'The AI provider returned an error.',
      detail: expect.anything(),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1 + GEMINI_RETRY_DELAYS_MS.length);
  });

  it('waits before retrying instead of hammering an overloaded model', async () => {
    answer(503, 200);
    const pending = callGemini(request);
    await jest.advanceTimersByTimeAsync(GEMINI_RETRY_DELAYS_MS[0] - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await pending).ok).toBe(true);
  });

  it.each([
    [429, 429],
    [403, 502],
    [404, 502],
  ])('does not retry a %s', async (status, reported) => {
    answer(status, 200);
    const result = await run();
    expect(result.ok).toBe(false);
    expect((result as { status: number }).status).toBe(reported);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('still falls back to the other request shape on a 400', async () => {
    answer(400, 200);
    expect((await run()).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const shapes = fetchMock.mock.calls.map(([, init]) =>
      Object.keys(JSON.parse((init as { body: string }).body).generationConfig),
    );
    expect(shapes[0]).toContain('responseFormat');
    expect(shapes[1]).toContain('responseSchema');
  });
});
