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

export const APP_NAME = 'WorkoutMaxxing';
export const APP_TAGLINE = 'Train with evidence.';
export const APP_SCHEME = 'workoutmaxxing';
export const APP_BUNDLE_ID = 'com.workoutmaxxing.app';

/** Edge Function names, kept in one place so callers cannot drift. */
export const EDGE_FUNCTIONS = {
  analyzeWorkoutPlan: 'analyze-workout-plan',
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
