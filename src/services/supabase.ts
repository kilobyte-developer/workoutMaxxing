/**
 * Supabase client.
 *
 * Session storage is AsyncStorage so an authenticated session survives the app
 * being closed, which is what lets an already-signed-in user keep logging sets
 * with no connectivity. `detectSessionInUrl` is off because this is a native
 * app: the OAuth callback arrives as a deep link and is handled explicitly in
 * `services/auth.ts`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  IS_SUPABASE_CONFIGURED,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from '@/constants/config';

/**
 * A client is always constructed, even without credentials, so no screen has
 * to null-check it. Calls simply fail, and `IS_SUPABASE_CONFIGURED` is what
 * the UI branches on.
 */
export const supabase: SupabaseClient = createClient(
  IS_SUPABASE_CONFIGURED ? SUPABASE_URL : 'http://localhost:54321',
  IS_SUPABASE_CONFIGURED ? SUPABASE_PUBLISHABLE_KEY : 'local-development-placeholder-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: {
      headers: { 'x-client-info': 'workoutmaxxing-android' },
    },
  },
);

/** True when a usable access token is in memory or storage. */
export async function hasValidSession(): Promise<boolean> {
  if (!IS_SUPABASE_CONFIGURED) return false;
  const { data } = await supabase.auth.getSession();
  return data.session != null;
}

export async function currentUserId(): Promise<string | null> {
  if (!IS_SUPABASE_CONFIGURED) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/**
 * Classify an error as "the network is not available right now" versus a real
 * failure. Only the latter is worth surfacing to the user as an error state;
 * the former is the normal offline path.
 */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  const message = (
    error instanceof Error ? error.message : String((error as { message?: string }).message ?? error)
  ).toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('network error') ||
    message.includes('timeout') ||
    message.includes('unable to resolve host') ||
    message.includes('connection') ||
    message.includes('offline')
  );
}
