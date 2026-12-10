/**
 * Connectivity and synchronisation wiring.
 *
 * Owns the three triggers the spec requires:
 *
 * - connectivity returning (NetInfo),
 * - the app coming back to the foreground (AppState),
 * - a manual "Sync now" tap.
 *
 * Plus one opportunistic trigger after a local write, debounced, so a set
 * logged with a live connection reaches the server in seconds rather than
 * waiting for the next app resume.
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
import { AppState, type AppStateStatus } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type { SyncStatus } from '@/types';
import { IS_SUPABASE_CONFIGURED } from '@/constants/config';
import { syncEngine, type SyncResult } from '@/database/sync/syncEngine';
import { pendingByEntity } from '@/database/sync/outbox';
import { useAuth } from './AuthProvider';

export interface SyncState {
  status: SyncStatus;
  online: boolean;
  /** Run a sync now, clearing retry backoff first. */
  syncNow: () => Promise<SyncResult>;
  /** Fire-and-forget nudge after a local write. Debounced. */
  nudge: () => void;
  /** Per-entity pending counts, for the diagnostics panel. */
  loadPendingBreakdown: () => Promise<{ entity: string; count: number }[]>;
}

const SyncContext = createContext<SyncState | null>(null);

/** How long to wait after a write before pushing, to batch rapid logging. */
const NUDGE_DEBOUNCE_MS = 4_000;

export function SyncProvider({ children }: { children: ReactNode }) {
  const { phase, userId, databaseReady } = useAuth();
  const [status, setStatus] = useState<SyncStatus>(() => syncEngine.getStatus());
  const [online, setOnline] = useState(true);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => syncEngine.subscribe(setStatus), []);

  /* --- Connectivity ---------------------------------------------- */
  useEffect(() => {
    if (!databaseReady) return;

    const unsubscribe = NetInfo.addEventListener((state) => {
      // `isInternetReachable` is null while unknown; treat that as connected
      // and let the request itself fail rather than blocking writes.
      const reachable = state.isConnected === true && state.isInternetReachable !== false;
      setOnline(reachable);
      syncEngine.setOnline(reachable);
    });

    void NetInfo.fetch().then((state) => {
      const reachable = state.isConnected === true && state.isInternetReachable !== false;
      setOnline(reachable);
      syncEngine.setOnline(reachable);
    });

    return unsubscribe;
  }, [databaseReady]);

  /* --- Foreground ------------------------------------------------ */
  useEffect(() => {
    if (phase !== 'signed_in' || !databaseReady) return;

    const handler = (next: AppStateStatus) => {
      if (next === 'active') void syncEngine.sync('foreground');
    };
    const subscription = AppState.addEventListener('change', handler);
    return () => subscription.remove();
  }, [phase, databaseReady]);

  /* --- Startup --------------------------------------------------- */
  useEffect(() => {
    if (phase !== 'signed_in' || !userId || !databaseReady) return;
    if (!IS_SUPABASE_CONFIGURED) {
      void syncEngine.refreshStatus();
      return;
    }
    void syncEngine.sync('startup');
  }, [phase, userId, databaseReady]);

  /* --- Actions --------------------------------------------------- */
  const syncNow = useCallback(() => syncEngine.sync('manual'), []);

  const nudge = useCallback(() => {
    if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    nudgeTimer.current = setTimeout(() => {
      nudgeTimer.current = null;
      // Keep the badge honest even when the push itself cannot run.
      void syncEngine.sync('post_write').catch(() => syncEngine.refreshStatus());
    }, NUDGE_DEBOUNCE_MS);
  }, []);

  useEffect(
    () => () => {
      if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    },
    [],
  );

  const loadPendingBreakdown = useCallback(() => pendingByEntity(), []);

  const value = useMemo<SyncState>(
    () => ({ status, online, syncNow, nudge, loadPendingBreakdown }),
    [status, online, syncNow, nudge, loadPendingBreakdown],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncState {
  const context = useContext(SyncContext);
  if (!context) throw new Error('useSync must be used inside <SyncProvider>.');
  return context;
}
