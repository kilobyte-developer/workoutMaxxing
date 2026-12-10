/**
 * Request authentication for the Edge Functions.
 *
 * Two rules, both load-bearing:
 *
 * 1. **The user id comes from the verified JWT, never from the request body.**
 *    A client that posts `{ "userId": "<someone else>" }` is ignored — the
 *    body is only ever read for non-authorising input such as a date range.
 *
 * 2. **Database access is user-scoped.** The client is constructed with the
 *    caller's own `Authorization` header and the publishable key, so every
 *    query runs under that user's RLS policies. The service-role key is never
 *    read here and is never sent to the device.
 */

import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export interface AuthContext {
  user: User;
  userId: string;
  /** RLS-scoped client. Can only see this user's rows. */
  db: SupabaseClient;
}

export type AuthResult =
  | { ok: true; context: AuthContext }
  | { ok: false; status: number; message: string };

function env(...names: string[]): string | undefined {
  for (const name of names) {
    const value = Deno.env.get(name);
    if (value && value.trim() !== '') return value.trim();
  }
  return undefined;
}

export async function authenticate(request: Request): Promise<AuthResult> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, message: 'Missing bearer token.' };
  }

  const supabaseUrl = env('SUPABASE_URL');
  // Supabase injects these automatically. Both the new "publishable" name and
  // the legacy "anon" name are accepted so the function works on either.
  const publishableKey = env('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY');

  if (!supabaseUrl || !publishableKey) {
    return {
      ok: false,
      status: 500,
      message: 'Function is missing its Supabase configuration.',
    };
  }

  const db = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verifies the token against the auth server. The gateway also enforces
  // `verify_jwt`, but checking here means the function is safe even if that
  // setting is ever changed.
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    return { ok: false, status: 401, message: 'Invalid or expired session.' };
  }

  return { ok: true, context: { user: data.user, userId: data.user.id, db } };
}

export function requireEnv(name: string): string | null {
  return env(name) ?? null;
}
