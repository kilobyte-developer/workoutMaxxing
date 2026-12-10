/**
 * Runs before any module is imported.
 *
 * Supplies the two public Supabase values so `IS_SUPABASE_CONFIGURED` is true
 * under test — otherwise the sync engine short-circuits and the offline
 * guarantees would never be exercised. No real credentials are involved; the
 * network layer is replaced by `tests/helpers/fakeSupabase.ts`.
 */

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://test-project.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
  'test-publishable-key-0000000000000000000000';
