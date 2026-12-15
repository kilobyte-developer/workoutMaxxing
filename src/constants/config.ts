/**
 * Runtime configuration.
 *
 * Only two public values are read by the app. **No AI credential is ever read
 * here**: the Gemini key lives exclusively in Supabase Edge Function secrets,
 * so it is never bundled into the APK. Anything prefixed `EXPO_PUBLIC_` is
 * inlined into the JavaScript bundle at build time and must be treated as
 * public.
 */

import Constants from 'expo-constants';

/** The first value that is a non-blank string, trimmed. */
function firstNonBlank(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

/** A value supplied through `extra` in app.config at build time. */
function fromExtra(name: string): unknown {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  return extra[name];
}

/**
 * Dynamic lookup by name. **Development only, on purpose.**
 *
 * The Expo dev server injects every `EXPO_PUBLIC_` variable into
 * `process.env` at runtime, so this finds them there. A release bundle has no
 * such object: Expo inlines a variable only where it is written as a static
 * member expression (`process.env.EXPO_PUBLIC_SUPABASE_URL`), and this lookup returns
 * undefined. That is exactly right for the dev-only test credentials below,
 * which must never be baked into an APK — and exactly wrong for anything a
 * release build needs, which is why the Supabase values are read statically.
 */
function readDevEnv(name: string): string | undefined {
  const env = process.env as Record<string, string | undefined>;
  return firstNonBlank(env[name], fromExtra(name));
}

/*
 * The Supabase values are read with static `process.env.EXPO_PUBLIC_*`
 * references so Expo inlines them into the release bundle. Do not route them
 * through a helper that takes the name as a string: a dynamic read works under
 * the dev server and silently comes back empty in every release APK, which
 * shows up as "Supabase is not configured" on the sign-in screen.
 */
export const SUPABASE_URL =
  firstNonBlank(process.env.EXPO_PUBLIC_SUPABASE_URL, fromExtra('EXPO_PUBLIC_SUPABASE_URL')) ?? '';

/**
 * Supabase calls this the *publishable* key (formerly the anon key). Both
 * names are accepted so an older `.env` keeps working.
 */
export const SUPABASE_PUBLISHABLE_KEY =
  firstNonBlank(
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    fromExtra('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
    fromExtra('EXPO_PUBLIC_SUPABASE_ANON_KEY'),
  ) ?? '';

/**
 * True when Supabase credentials are present. When false the app runs in
 * local-only mode: everything except sign-in, sync and AI still works, and the
 * UI says so plainly rather than pretending the backend is configured.
 */
export const IS_SUPABASE_CONFIGURED =
  SUPABASE_URL.startsWith('http') && SUPABASE_PUBLISHABLE_KEY.length > 20;

/**
 * Dev-only "Continue as test user" sign-in that skips Google entirely. Gated
 * to development builds so the button and its credentials can never reach a
 * release APK.
 */
export const ENABLE_TEST_ACCESS = typeof __DEV__ !== 'undefined' && __DEV__;

/**
 * Fixed credentials for the test account. The account is created lazily on
 * first use (see `signInAsTestUser`) and reused on every later attempt, so
 * all test-access activity accumulates under one identity. Safe to override
 * per developer via `.env`: the override is read with `readDevEnv`, which Expo
 * never inlines into a release bundle.
 *
 * Both are empty in a release build, defaults included. `__DEV__` is written
 * out in each expression, not via `ENABLE_TEST_ACCESS`, because Metro replaces
 * the global with `false` and folds the branch away, but does not fold through
 * a variable. Through `ENABLE_TEST_ACCESS` the strings shipped in every APK.
 */
export const TEST_USER_EMAIL =
  typeof __DEV__ !== 'undefined' && __DEV__
    ? (readDevEnv('EXPO_PUBLIC_TEST_USER_EMAIL') ?? 'test-access@workoutmaxxing.local')
    : '';
export const TEST_USER_PASSWORD =
  typeof __DEV__ !== 'undefined' && __DEV__
    ? (readDevEnv('EXPO_PUBLIC_TEST_USER_PASSWORD') ?? 'WorkoutMaxxing-Test-Access-2026')
    : '';

export const APP_NAME = 'WorkoutMaxxing';
export const APP_TAGLINE = 'Train with evidence.';
export const APP_SCHEME = 'workoutmaxxing';
export const APP_BUNDLE_ID = 'com.workoutmaxxing.app';

/** Edge Function names, kept in one place so callers cannot drift. */
export const EDGE_FUNCTIONS = {
  analyzeWorkoutPlan: 'analyze-workout-plan',
  reviewPlanDay: 'review-plan-day',
  generateWeeklyReport: 'generate-weekly-report',
  analyzeDateRange: 'analyze-date-range',
} as const;

/** Local notification identifiers. */
export const NOTIFICATION_IDS = {
  weeklyPlanning: 'weekly-planning-reminder',
} as const;

export const NOTIFICATION_CHANNEL_ID = 'workoutmaxxing-reminders';

/** Keys used in the `app_meta` table. */
export const META_KEYS = {
  /** Local date the sleep check-in was last shown (so it is asked once a day). */
  sleepPromptedDate: 'sleep_prompted_date',
  /** Week start the body-weight check-in was last offered for. */
  checkinPromptedWeek: 'checkin_prompted_week',
  /** Whether the notification permission flow has run. */
  notificationsRequested: 'notifications_requested',
  /** Cached last-known user id, so the app can open offline before auth resolves. */
  lastUserId: 'last_user_id',
  onboardingComplete: 'onboarding_complete',
} as const;

/** Keys used in the `sync_meta` table. */
export const SYNC_KEYS = {
  lastSyncedAt: 'last_synced_at',
  pullCursorPrefix: 'pull_cursor:',
} as const;
