/**
 * `expo-constants` stand-in. `src/constants/config.ts` reads `expoConfig.extra`
 * as a fallback for environment variables; tests supply nothing, which is the
 * "Supabase not configured" path.
 */

export default {
  expoConfig: { extra: {} as Record<string, unknown> },
};
