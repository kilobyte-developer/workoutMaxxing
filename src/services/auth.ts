/**
 * Google authentication through Supabase Auth.
 *
 * Flow on Android:
 *
 * 1. `signInWithOAuth({ provider: 'google', skipBrowserRedirect: true })` asks
 *    Supabase for the Google consent URL. Nothing is opened automatically.
 * 2. The URL is opened in an auth session (Chrome Custom Tab) with the app's
 *    `workoutmaxxing://` redirect registered as the return target.
 * 3. Google redirects back to Supabase, which redirects to the deep link with
 *    either a PKCE `code` or tokens in the fragment. Both shapes are handled.
 * 4. The session is written to AsyncStorage, which is what lets an already
 *    signed-in user keep training with no connectivity.
 *
 * NextAuth/Auth.js is deliberately not used: this is a native Android app, not
 * a Next.js server, and there is no server-side session to manage.
 */

import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import type { Session, User } from '@supabase/supabase-js';
import { IS_SUPABASE_CONFIGURED, TEST_USER_EMAIL, TEST_USER_PASSWORD } from '@/constants/config';
import { isNetworkError, supabase } from './supabase';

/**
 * The deep link Supabase redirects back to. `makeRedirectUri` produces
 * `workoutmaxxing://auth-callback` in a standalone build and the Expo proxy
 * URL in Expo Go, which is why the native scheme must also be whitelisted in
 * the Supabase dashboard.
 */
export const AUTH_REDIRECT_URL = makeRedirectUri({ path: 'auth-callback' });

export type SignInOutcome =
  | { status: 'success'; session: Session }
  | { status: 'cancelled' }
  | { status: 'not_configured' }
  | { status: 'offline' }
  | { status: 'error'; message: string };

/**
 * Read the parameters out of an OAuth redirect URL.
 *
 * Supabase returns a PKCE `code` in the query string, or, on projects using
 * the implicit flow, tokens in the fragment. Both are parsed here rather than
 * through `expo-auth-session`'s `QueryParams` helper, which is not reachable
 * through that package's `exports` map.
 */
export function parseRedirectParams(url: string): {
  params: Record<string, string>;
  errorCode: string | null;
} {
  const params: Record<string, string> = {};

  const collect = (raw: string): void => {
    const trimmed = raw.replace(/^[?#]/, '');
    if (trimmed === '') return;
    for (const pair of trimmed.split('&')) {
      const separator = pair.indexOf('=');
      if (separator <= 0) continue;
      const key = decodeURIComponent(pair.slice(0, separator));
      const value = decodeURIComponent(pair.slice(separator + 1).replace(/\+/g, ' '));
      if (key !== '') params[key] = value;
    }
  };

  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  if (queryIndex >= 0) {
    collect(hashIndex > queryIndex ? url.slice(queryIndex, hashIndex) : url.slice(queryIndex));
  }
  if (hashIndex >= 0) {
    collect(hashIndex > queryIndex ? url.slice(hashIndex) : url.slice(hashIndex, queryIndex));
  }

  return { params, errorCode: params.error_code ?? params.error ?? null };
}

/**
 * Exchanges in flight, keyed by redirect URL.
 *
 * On Android one redirect reaches two consumers at once: the auth session
 * `signInWithGoogle` is waiting on, and AuthProvider's deep-link listener.
 * A PKCE code can be exchanged only once (supabase-js deletes the verifier
 * after the first attempt), so a second independent exchange always fails and
 * can report an error for a sign-in that actually succeeded. Concurrent
 * callers share one exchange instead. The entry is dropped once it settles, so
 * a stale URL seen later (a dev reload re-reading the launch link) is not
 * answered with an old session.
 */
const exchangesInFlight = new Map<string, Promise<Session | null>>();

/**
 * Turn a redirect URL into a session.
 *
 * Supports both the PKCE code flow and the implicit token flow, since which
 * one Supabase uses depends on the project's configuration.
 */
export function createSessionFromUrl(url: string): Promise<Session | null> {
  const pending = exchangesInFlight.get(url);
  if (pending) return pending;

  const exchange = exchangeRedirectUrl(url).finally(() => {
    exchangesInFlight.delete(url);
  });
  exchangesInFlight.set(url, exchange);
  return exchange;
}

async function exchangeRedirectUrl(url: string): Promise<Session | null> {
  const { params, errorCode } = parseRedirectParams(url);
  if (errorCode) throw new Error(params.error_description ?? errorCode);

  const { access_token: accessToken, refresh_token: refreshToken, code } = params;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session;
  }

  if (!accessToken || !refreshToken) return null;

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error) throw error;
  return data.session;
}

/** Start the Google sign-in flow. Requires connectivity. */
export async function signInWithGoogle(): Promise<SignInOutcome> {
  if (!IS_SUPABASE_CONFIGURED) return { status: 'not_configured' };

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: AUTH_REDIRECT_URL,
        // The app opens the URL itself so it can await the result.
        skipBrowserRedirect: true,
        queryParams: {
          // Minimum scopes: identity, email, profile. Nothing else is needed.
          prompt: 'select_account',
        },
      },
    });

    if (error) throw error;
    if (!data?.url) return { status: 'error', message: 'Google sign-in could not be started.' };

    const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT_URL, {
      showInRecents: false,
    });

    // The user backed out of the consent screen; that is not an error.
    if (result.type === 'cancel' || result.type === 'dismiss') {
      return { status: 'cancelled' };
    }
    if (result.type !== 'success') {
      return { status: 'error', message: 'Google sign-in did not complete.' };
    }

    const session = await createSessionFromUrl(result.url);
    if (!session) {
      return { status: 'error', message: 'Google did not return a usable session.' };
    }
    return { status: 'success', session };
  } catch (caught) {
    if (isNetworkError(caught)) return { status: 'offline' };
    return { status: 'error', message: describe(caught) };
  }
}

/**
 * Dev-only sign-in that skips Google. Signs in to a fixed test account, and
 * creates it on the very first attempt (`signUp`), so the same identity is
 * reused on every later call — all test-access activity lands on one real,
 * RLS-compliant Supabase user rather than a local fake that sync would
 * silently drop.
 */
export async function signInAsTestUser(): Promise<SignInOutcome> {
  if (!IS_SUPABASE_CONFIGURED) return { status: 'not_configured' };
  // Release builds carry no test credentials (see config.ts).
  if (!TEST_USER_EMAIL || !TEST_USER_PASSWORD) {
    return { status: 'error', message: 'Test access is only available in development builds.' };
  }

  try {
    const signedIn = await supabase.auth.signInWithPassword({
      email: TEST_USER_EMAIL,
      password: TEST_USER_PASSWORD,
    });
    if (signedIn.data.session) return { status: 'success', session: signedIn.data.session };

    const created = await supabase.auth.signUp({
      email: TEST_USER_EMAIL,
      password: TEST_USER_PASSWORD,
    });
    if (created.error) throw created.error;
    if (created.data.session) return { status: 'success', session: created.data.session };

    return {
      status: 'error',
      message:
        `The test account (${TEST_USER_EMAIL}) exists but needs email confirmation. ` +
        'Disable "Confirm email" for the Email provider in the Supabase dashboard ' +
        '(Authentication -> Providers -> Email), or confirm that user manually, then try again.',
    };
  } catch (caught) {
    if (isNetworkError(caught)) return { status: 'offline' };
    return { status: 'error', message: describe(caught) };
  }
}

export async function signOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    // A failed network call must not trap the user in a signed-in state; the
    // local session is cleared regardless by the caller wiping storage.
  }
}

export async function getSession(): Promise<Session | null> {
  if (!IS_SUPABASE_CONFIGURED) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/**
 * Profile fields Google provides, normalised. Only identity, email and
 * picture are read — no other Google data is requested or stored.
 */
export function identityFromUser(user: User): {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
} {
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const value = metadata[key];
      if (typeof value === 'string' && value.trim() !== '') return value;
    }
    return null;
  };

  return {
    id: user.id,
    email: user.email ?? pick('email'),
    displayName: pick('full_name', 'name', 'preferred_username'),
    avatarUrl: pick('avatar_url', 'picture'),
  };
}

/**
 * Handle a cold start that was triggered by the auth deep link. Returns the
 * session when the launch URL carried one.
 */
export async function consumeInitialAuthUrl(): Promise<Session | null> {
  const url = await Linking.getInitialURL();
  if (!url || !url.includes('auth-callback')) return null;
  try {
    return await createSessionFromUrl(url);
  } catch {
    return null;
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Sign-in failed.';
}
