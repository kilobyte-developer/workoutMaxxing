/**
 * The Google sign-in redirect.
 *
 * On Android the redirect `workoutmaxxing:///auth-callback?code=…` is a
 * `Linking` url event, and every url listener sees it: the auth session
 * `signInWithGoogle` waits on, AuthProvider's listener, and Expo Router. Two
 * failures followed from that:
 *
 * 1. The router tried to open `/auth-callback` and showed "Unmatched Route".
 * 2. The code was exchanged twice. A PKCE code is single-use, so whichever
 *    exchange came second failed and reported an error for a sign-in that had
 *    in fact succeeded.
 */

import type { Session } from '@supabase/supabase-js';
import { createSessionFromUrl } from '@/services/auth';
import { redirectSystemPath } from '../app/+native-intent';

/*
 * `jest.mock` is hoisted above the imports by babel-plugin-jest-hoist, so the
 * native modules auth.ts pulls in are replaced before it loads.
 */
const mockExchangeCode = jest.fn();

jest.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      // Looked up per call: this factory runs before the const above is assigned.
      exchangeCodeForSession: (...args: unknown[]) => mockExchangeCode(...args),
      setSession: jest.fn(),
    },
  },
  isNetworkError: () => false,
}));
jest.mock('expo-linking', () => ({}));
jest.mock('expo-web-browser', () => ({}));
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'workoutmaxxing:///auth-callback',
}));

const CALLBACK = 'workoutmaxxing:///auth-callback?code=84f02c41-fde9-4969-a994-e5df1cb9726f';

describe('router handling of the auth callback', () => {
  it('ignores the callback while the app is running', () => {
    expect(redirectSystemPath({ path: CALLBACK, initial: false })).toBeNull();
    expect(
      redirectSystemPath({ path: 'workoutmaxxing://auth-callback?code=x', initial: false }),
    ).toBeNull();
    expect(
      redirectSystemPath({
        path: 'com.workoutmaxxing.app://auth-callback#access_token=x',
        initial: false,
      }),
    ).toBeNull();
  });

  it('opens the entry gate when the callback cold-starts the app', () => {
    expect(redirectSystemPath({ path: CALLBACK, initial: true })).toBe('/');
  });

  it('leaves every other link alone', () => {
    for (const initial of [true, false]) {
      expect(redirectSystemPath({ path: 'workoutmaxxing:///prs', initial })).toBe(
        'workoutmaxxing:///prs',
      );
      expect(redirectSystemPath({ path: '/community/post/abc', initial })).toBe(
        '/community/post/abc',
      );
    }
  });
});

describe('createSessionFromUrl', () => {
  const session = { access_token: 'a', refresh_token: 'r' } as unknown as Session;

  /** Behaves like supabase-js PKCE: a code exchanges once, then its verifier is gone. */
  function singleUseCodes(): void {
    const used = new Set<string>();
    mockExchangeCode.mockImplementation(async (code: string) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (used.has(code)) {
        return { data: { session: null }, error: new Error('PKCE code verifier not found in storage.') };
      }
      used.add(code);
      return { data: { session }, error: null };
    });
  }

  it('shares one exchange between the two listeners that receive the same redirect', async () => {
    singleUseCodes();

    const [fromAuthSession, fromDeepLinkListener] = await Promise.all([
      createSessionFromUrl(CALLBACK),
      createSessionFromUrl(CALLBACK),
    ]);

    expect(fromAuthSession).toBe(session);
    expect(fromDeepLinkListener).toBe(session);
    expect(mockExchangeCode).toHaveBeenCalledTimes(1);
  });

  it('does not answer a later replay of a used link with the old session', async () => {
    singleUseCodes();

    await expect(createSessionFromUrl(CALLBACK)).resolves.toBe(session);
    // e.g. a dev reload re-reading the launch URL after the user signed out.
    await expect(createSessionFromUrl(CALLBACK)).rejects.toThrow('PKCE code verifier');
    expect(mockExchangeCode).toHaveBeenCalledTimes(2);
  });

  it('gives both callers the same error when the exchange fails', async () => {
    mockExchangeCode.mockResolvedValue({
      data: { session: null },
      error: new Error('Flow state expired'),
    });

    const results = await Promise.allSettled([
      createSessionFromUrl(CALLBACK),
      createSessionFromUrl(CALLBACK),
    ]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(mockExchangeCode).toHaveBeenCalledTimes(1);
  });
});
