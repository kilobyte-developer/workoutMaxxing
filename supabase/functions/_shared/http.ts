/**
 * HTTP helpers shared by the Edge Functions.
 *
 * The functions are called from a native Android app rather than a browser, so
 * CORS is not strictly required — but `supabase functions serve` and any future
 * web client both need it, and getting it wrong produces confusing failures.
 */

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/**
 * Error responses deliberately carry a short, safe message. Nothing about the
 * database, the prompt or the upstream provider leaks to the client; details go
 * to the function logs instead.
 */
export function failure(status: number, message: string, logDetail?: unknown): Response {
  if (logDetail !== undefined) {
    console.error(`[${status}] ${message}`, logDetail);
  }
  return json({ error: message }, status);
}

export function preflight(request: Request): Response | null {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return failure(405, 'Method not allowed.');
  }
  return null;
}

/** Parse a JSON body, returning null rather than throwing on malformed input. */
export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
