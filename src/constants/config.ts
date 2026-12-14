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

function readEnv(...names: string[]): string | undefined {
  const env = process.env as Record<string, string | undefined>;
  for (const name of names) {
    const value = env[name];
    if (value && value.trim() !== '') return value.trim();
  }
  // `extra` lets a value be supplied through app.config at build time.
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  for (const name of names) {
    const value = extra[name];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

export const SUPABASE_URL = readEnv('EXPO_PUBLIC_SUPABASE_URL') ?? '';

/**
 * Supabase calls this the *publishable* key (formerly the anon key). Both
 * names are accepted so an older `.env` keeps working.
 */
export const SUPABASE_PUBLISHABLE_KEY =
  readEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY') ?? '';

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
 * per developer via `.env` since this never ships to production.
 */
export const TEST_USER_EMAIL =
  readEnv('EXPO_PUBLIC_TEST_USER_EMAIL') ?? 'test-access@workoutmaxxing.local';
export const TEST_USER_PASSWORD =
  readEnv('EXPO_PUBLIC_TEST_USER_PASSWORD') ?? 'WorkoutMaxxing-Test-Access-2026';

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
