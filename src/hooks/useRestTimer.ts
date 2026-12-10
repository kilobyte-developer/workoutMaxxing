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
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { notifySuccess } from '@/utils/haptics';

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

export function useRestTimer(): RestTimerState {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [targetSeconds, setTargetSeconds] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingRestSeconds, setPendingRestSeconds] = useState<number | null>(null);
  const notified = useRef(false);

  const running = startedAt != null;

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

  const start = useCallback((target: number | null = null) => {
    notified.current = false;
    setTargetSeconds(target && target > 0 ? Math.round(target) : null);
    setElapsedSeconds(0);
    setStartedAt(Date.now());
  }, []);

  const stop = useCallback(() => {
    if (startedAt == null) return 0;
    const measured = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    setStartedAt(null);
    setTargetSeconds(null);
    setElapsedSeconds(0);
    notified.current = false;
    setPendingRestSeconds(measured);
    return measured;
  }, [startedAt]);

  const reset = useCallback(() => {
    setStartedAt(null);
    setTargetSeconds(null);
    setElapsedSeconds(0);
    setPendingRestSeconds(null);
    notified.current = false;
  }, []);

  const consumePendingRest = useCallback(() => {
    const value = pendingRestSeconds;
    setPendingRestSeconds(null);
    return value;
  }, [pendingRestSeconds]);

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
