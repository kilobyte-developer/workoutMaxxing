/**
 * Authentication and session state.
 *
 * ## Offline grace
 *
 * The app's central promise is that an already-signed-in user keeps training
 * with no connectivity. Supabase stores the session in AsyncStorage, but
 * `getSession()` can still return null when an expired token cannot be
 * refreshed because the device is offline.
 *
 * So the last authenticated user id is cached locally. When there is no live
 * session *and* the device is offline *and* a cached profile exists for that
 * id, the user stays signed in locally: they can log sets, record sleep, plan
 * weeks — everything queues in the outbox. Sync and AI stay unavailable until
 * a real session returns, and the UI says so.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import type { Profile, UUID } from '@/types';
import { IS_SUPABASE_CONFIGURED, META_KEYS } from '@/constants/config';
import { supabase } from '@/services/supabase';
import {
  type SignInOutcome,
  createSessionFromUrl,
  identityFromUser,
  signInAsTestUser as runTestSignIn,
  signInWithGoogle as runGoogleSignIn,
  signOut as runSignOut,
} from '@/services/auth';
import {
  clearAllUserData,
  getDatabase,
  getMeta,
  setMeta,
} from '@/database/sqlite/db';
import {
  ensureProfile,
  getAnyProfile,
  getProfile,
  type ProfilePatch,
  updateProfile,
} from '@/database/repositories/profileRepo';
import { loadCustomExercises } from '@/database/repositories/customExerciseRepo';
import { syncEngine } from '@/database/sync/syncEngine';
import { cancelWeeklyPlanningReminder } from '@/services/notifications';

export type AuthPhase = 'loading' | 'signed_out' | 'signed_in';

export interface AuthState {
  phase: AuthPhase;
  session: Session | null;
  userId: UUID | null;
  profile: Profile | null;
  /** True when the user is signed in from cache with no live session. */
  offlineGrace: boolean;
  /** True once SQLite is open and migrated. */
  databaseReady: boolean;
  signingIn: boolean;
  lastSignInOutcome: SignInOutcome | null;
  signInWithGoogle: () => Promise<SignInOutcome>;
  /** Dev-only: signs in to a fixed test account, skipping Google entirely. */
  signInAsTestUser: () => Promise<SignInOutcome>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  saveProfile: (patch: ProfilePatch) => Promise<void>;
  /** Clears the stored sign-in error so the button can be retried cleanly. */
  dismissSignInOutcome: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<AuthPhase>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState<UUID | null>(null);
  const [offlineGrace, setOfflineGrace] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [lastSignInOutcome, setLastSignInOutcome] = useState<SignInOutcome | null>(null);
  const bootstrapped = useRef(false);

  /** Create/refresh the local profile row and publish it to context. */
  const adoptSession = useCallback(async (next: Session) => {
    const identity = identityFromUser(next.user);
    const created = await ensureProfile(identity);
    await setMeta(META_KEYS.lastUserId, identity.id);
    syncEngine.setUser(identity.id);
    setSession(next);
    setUserId(identity.id);
    setProfile(created);
    setOfflineGrace(false);
    setPhase('signed_in');
    // Custom exercises must be in the catalogue before any screen renders a
    // workout that uses one.
    await loadCustomExercises(identity.id);
  }, []);

  /** Fall back to the cached identity when offline with no live session. */
  const adoptCachedUser = useCallback(async (): Promise<boolean> => {
    const cachedId = await getMeta(META_KEYS.lastUserId);
    if (!cachedId) return false;
    const cached = (await getProfile(cachedId)) ?? (await getAnyProfile());
    if (!cached) return false;

    syncEngine.setUser(cached.id);
    setUserId(cached.id);
    setProfile(cached);
    setSession(null);
    setOfflineGrace(true);
    setPhase('signed_in');
    await loadCustomExercises(cached.id);
    return true;
  }, []);

  /* ---------------------------------------------------------------- */
  /* Bootstrap                                                        */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    let cancelled = false;

    const boot = async () => {
      // SQLite first: without it there is nothing to render, online or not.
      try {
        await getDatabase();
        if (!cancelled) setDatabaseReady(true);
      } catch (error) {
        console.error('[WorkoutMaxxing] Local database failed to open', error);
        if (!cancelled) {
          setDatabaseReady(false);
          setPhase('signed_out');
        }
        return;
      }

      if (!IS_SUPABASE_CONFIGURED) {
        // Without credentials there is no auth to restore. The sign-in screen
        // explains what is missing rather than pretending to be configured.
        if (!cancelled) setPhase('signed_out');
        return;
      }

      // A cold start from the OAuth deep link carries the session in the URL.
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl && initialUrl.includes('auth-callback')) {
          const fromUrl = await createSessionFromUrl(initialUrl);
          if (fromUrl && !cancelled) {
            await adoptSession(fromUrl);
            return;
          }
        }
      } catch {
        // A malformed callback is not fatal; fall through to the stored session.
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        if (data.session) {
          await adoptSession(data.session);
          return;
        }
      } catch {
        // Network failure while refreshing: handled by the cache path below.
      }

      if (cancelled) return;
      const restored = await adoptCachedUser();
      if (!restored && !cancelled) setPhase('signed_out');
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [adoptSession, adoptCachedUser]);

  /* ---------------------------------------------------------------- */
  /* Auth state changes and deep links                                */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!IS_SUPABASE_CONFIGURED) return;

    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT') {
        setSession(null);
        return;
      }
      if (next) void adoptSession(next);
    });

    return () => data.subscription.unsubscribe();
  }, [adoptSession]);

  useEffect(() => {
    if (!IS_SUPABASE_CONFIGURED) return;

    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (!url.includes('auth-callback')) return;
      void createSessionFromUrl(url)
        .then((next) => {
          if (next) return adoptSession(next);
          return undefined;
        })
        .catch(() => {
          setLastSignInOutcome({
            status: 'error',
            message: 'The sign-in link could not be completed. Please try again.',
          });
        });
    });

    return () => subscription.remove();
  }, [adoptSession]);

  /* ---------------------------------------------------------------- */
  /* Actions                                                          */
  /* ---------------------------------------------------------------- */

  const signInWithGoogle = useCallback(async (): Promise<SignInOutcome> => {
    setSigningIn(true);
    setLastSignInOutcome(null);
    try {
      const outcome = await runGoogleSignIn();
      setLastSignInOutcome(outcome);
      if (outcome.status === 'success') await adoptSession(outcome.session);
      return outcome;
    } finally {
      setSigningIn(false);
    }
  }, [adoptSession]);

  const signInAsTestUser = useCallback(async (): Promise<SignInOutcome> => {
    setSigningIn(true);
    setLastSignInOutcome(null);
    try {
      const outcome = await runTestSignIn();
      setLastSignInOutcome(outcome);
      if (outcome.status === 'success') await adoptSession(outcome.session);
      return outcome;
    } finally {
      setSigningIn(false);
    }
  }, [adoptSession]);

  const signOut = useCallback(async () => {
    await runSignOut();
    await cancelWeeklyPlanningReminder();
    // Wipe the local cache so a second account on this device cannot read the
    // first account's records.
    await clearAllUserData();
    syncEngine.setUser(null);
    setSession(null);
    setProfile(null);
    setUserId(null);
    setOfflineGrace(false);
    setLastSignInOutcome(null);
    setPhase('signed_out');
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    const next = await getProfile(userId);
    if (next) setProfile(next);
  }, [userId]);

  const saveProfile = useCallback(
    async (patch: ProfilePatch) => {
      if (!userId) return;
      const next = await updateProfile(userId, patch);
      if (next) setProfile(next);
    },
    [userId],
  );

  const dismissSignInOutcome = useCallback(() => setLastSignInOutcome(null), []);

  const value = useMemo<AuthState>(
    () => ({
      phase,
      session,
      userId,
      profile,
      offlineGrace,
      databaseReady,
      signingIn,
      lastSignInOutcome,
      signInWithGoogle,
      signInAsTestUser,
      signOut,
      refreshProfile,
      saveProfile,
      dismissSignInOutcome,
    }),
    [
      phase,
      session,
      userId,
      profile,
      offlineGrace,
      databaseReady,
      signingIn,
      lastSignInOutcome,
      signInWithGoogle,
      signInAsTestUser,
      signOut,
      refreshProfile,
      saveProfile,
      dismissSignInOutcome,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}

/**
 * The signed-in user's id, for screens that only render when authenticated.
 * Throws rather than returning null so a bug cannot silently query with an
 * empty user id and show another account's data.
 */
export function useUserId(): UUID {
  const { userId } = useAuth();
  if (!userId) throw new Error('useUserId requires an authenticated user.');
  return userId;
}
