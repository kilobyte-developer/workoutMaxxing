/**
 * Async data loading for screens.
 *
 * Deliberately small: all reads hit local SQLite and are fast, so there is no
 * need for a caching layer. What is needed is reloading when a screen regains
 * focus, since another screen may have logged a set or changed the plan.
 *
 * Callers pass a `useCallback`-wrapped loader. That identity is the hook's
 * dependency, which keeps the data in step with the screen's own inputs
 * without a ref written during render.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export interface AsyncData<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** Re-run the loader. Does not clear existing data, so there is no flash. */
  reload: () => Promise<void>;
  /**
   * Patch the cached data in place, e.g. an optimistic update right after a
   * local write. Use this instead of `reload()` when the server read is known
   * to race a debounced background sync — a reload can come back with
   * pre-sync data and clobber the change the user just made.
   */
  mutate: (updater: (current: T | null) => T | null) => void;
  /** True only for the very first load, for skeleton versus spinner. */
  initialLoading: boolean;
}

export function useAsyncData<T>(
  loader: () => Promise<T>,
  options: { refreshOnFocus?: boolean; enabled?: boolean } = {},
): AsyncData<T> {
  const { refreshOnFocus = true, enabled = true } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [initialLoading, setInitialLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const result = await loader();
      if (!mounted.current) return;
      setData(result);
      setError(null);
    } catch (caught) {
      if (!mounted.current) return;
      setError(caught instanceof Error ? caught.message : 'Something went wrong.');
    } finally {
      if (mounted.current) {
        setLoading(false);
        setInitialLoading(false);
      }
    }
  }, [enabled, loader]);

  useEffect(() => {
    if (enabled) {
      void run();
    } else {
      setLoading(false);
      setInitialLoading(false);
    }
  }, [enabled, run]);

  useFocusEffect(
    useCallback(() => {
      if (refreshOnFocus && enabled) void run();
    }, [refreshOnFocus, enabled, run]),
  );

  const mutate = useCallback((updater: (current: T | null) => T | null) => {
    setData((current) => updater(current));
  }, []);

  return { data, loading, error, reload: run, mutate, initialLoading };
}
