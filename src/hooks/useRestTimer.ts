/**
 * Rest timer.
 *
 * Elapsed time is always *derived from wall-clock timestamps*, never
 * accumulated by counting interval ticks. That matters because Android
 * throttles timers in the background: a counter incremented once per tick
 * would under-report rest while the screen was off, and the recorded rest
 * duration feeds AI analysis.
 *
 * The interval and the foreground listener both do the same thing — recompute
 * elapsed from `Date.now() - startedAt`. Returning to the app after any length
 * of time therefore shows the correct value on the next frame, and the render
 * itself stays pure.
 *
 * Pass the workout-exercise id as `key` so the timer survives the screen
 * unmounting mid-rest (see `restTimerStore`). Without a key it lives and dies
 * with the component.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { notifySuccess } from '@/utils/haptics';
import {
  IDLE_REST_TIMER,
  loadRestTimer,
  saveRestTimer,
  type RestTimerSnapshot,
} from './restTimerStore';

export interface RestTimerState {
  running: boolean;
  /** Seconds since the timer started, derived from wall-clock time. */
  elapsedSeconds: number;
  /** Target rest in seconds, or null when counting up with no target. */
  targetSeconds: number | null;
  /** Seconds left, or 0 once the target has passed. Null without a target. */
  remainingSeconds: number | null;
  /** 0..1 progress toward the target. 0 when there is no target. */
  progress: number;
  /** True once the target has elapsed. */
  complete: boolean;
  start: (targetSeconds?: number | null) => void;
  /** Stop and return the measured rest in whole seconds. */
  stop: () => number;
  /** Clear without reading a duration (set deleted, exercise changed). */
  reset: () => void;
  /**
   * Rest measured for the *next* set. Set when the timer is stopped so the set
   * being logged can record the rest that preceded it.
   */
  pendingRestSeconds: number | null;
  consumePendingRest: () => number | null;
}

const elapsedSince = (startedAt: number): number =>
  Math.max(0, Math.floor((Date.now() - startedAt) / 1000));

export function useRestTimer(key: string | null = null): RestTimerState {
  // Read the saved timer once, on mount.
  const [restored] = useState(() => {
    const saved = loadRestTimer(key);
    const elapsed = saved.startedAt == null ? 0 : elapsedSince(saved.startedAt);
    const pastTarget = saved.targetSeconds != null && saved.startedAt != null && elapsed >= saved.targetSeconds;
    return { saved, elapsed, pastTarget };
  });
  const [snapshot, setSnapshot] = useState<RestTimerSnapshot>(restored.saved);
  const [elapsedSeconds, setElapsedSeconds] = useState(restored.elapsed);
  // The latest snapshot, read by the actions below. A save calls `stop` and
  // then `start` without a render in between, so reading the render's copy
  // would start from stale values.
  const latest = useRef(restored.saved);
  // A timer restored after its target passed has already had its moment;
  // buzzing as the screen reopens would be noise.
  const notified = useRef(restored.pastTarget);

  const { startedAt, targetSeconds, pendingRestSeconds } = snapshot;
  const running = startedAt != null;

  const commit = useCallback(
    (next: RestTimerSnapshot) => {
      latest.current = next;
      saveRestTimer(key, next);
      setSnapshot(next);
    },
    [key],
  );

  // Recompute once a second while running, and again immediately on resume so
  // time that passed in the background is accounted for rather than skipped.
  useEffect(() => {
    if (startedAt == null) return;

    const update = () => setElapsedSeconds(elapsedSince(startedAt));
    update();

    const interval = setInterval(update, 1000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') update();
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [startedAt]);

  const remainingSeconds =
    targetSeconds == null ? null : Math.max(0, targetSeconds - elapsedSeconds);
  const complete = targetSeconds != null && elapsedSeconds >= targetSeconds;
  const progress =
    targetSeconds == null || targetSeconds <= 0
      ? 0
      : Math.min(1, elapsedSeconds / targetSeconds);

  // One haptic when the target is reached, even if the app was backgrounded
  // through the moment it elapsed.
  useEffect(() => {
    if (!running || !complete || notified.current) return;
    notified.current = true;
    notifySuccess();
  }, [running, complete]);

  const start = useCallback(
    (target: number | null = null) => {
      notified.current = false;
      setElapsedSeconds(0);
      commit({
        ...latest.current,
        startedAt: Date.now(),
        targetSeconds: target && target > 0 ? Math.round(target) : null,
      });
    },
    [commit],
  );

  const stop = useCallback(() => {
    const current = latest.current;
    if (current.startedAt == null) return 0;
    const measured = Math.max(0, Math.round((Date.now() - current.startedAt) / 1000));
    setElapsedSeconds(0);
    notified.current = false;
    commit({ startedAt: null, targetSeconds: null, pendingRestSeconds: measured });
    return measured;
  }, [commit]);

  const reset = useCallback(() => {
    setElapsedSeconds(0);
    notified.current = false;
    commit(IDLE_REST_TIMER);
  }, [commit]);

  const consumePendingRest = useCallback(() => {
    const value = latest.current.pendingRestSeconds;
    if (value != null) commit({ ...latest.current, pendingRestSeconds: null });
    return value;
  }, [commit]);

  return {
    running,
    elapsedSeconds,
    targetSeconds,
    remainingSeconds,
    progress,
    complete,
    start,
    stop,
    reset,
    pendingRestSeconds,
    consumePendingRest,
  };
}
