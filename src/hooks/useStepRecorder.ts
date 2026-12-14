/**
 * Recording one cardio segment from the phone's own sensors.
 *
 * Owns the whole lifecycle — what the phone can do, the live counter, the
 * wall clock, and the reconciliation that happens on stop — so the cardio
 * screen stays a screen and not a state machine.
 *
 * ### Why the stop path re-reads instead of trusting the live number
 *
 * The number that ticks while you watch it comes from the pedometer, which
 * stops accruing when the app is backgrounded. The number that gets saved
 * comes from whichever source `readSegment` ranks highest, which on a phone
 * with Health Connect is a provider that kept counting in your pocket. Those
 * are usually different, and the second one is right — so the live value is
 * display only and is discarded at stop.
 *
 * The wall clock is treated the same way: elapsed time is computed from two
 * timestamps rather than accumulated by a ticking counter, because a counter
 * that only runs while the screen is awake would undercount exactly as the
 * pedometer does.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { CardioActivity, CardioEnvironment } from '@/types';
import {
  readSegment,
  requestStepAccess,
  resetPedometer,
  resolveStepCapability,
  type SegmentReading,
  type StepCapability,
} from '@/features/steps';

export interface RecorderState {
  /** What the phone can do. `null` until the first probe resolves. */
  capability: StepCapability | null;
  recording: boolean;
  /** Seconds since start, derived from the clock, updated once a second. */
  elapsedSeconds: number;
  /** Live steps from the pedometer. Display only — see the note above. */
  liveSteps: number;
  /** True while the stop path is reconciling with the authoritative source. */
  finishing: boolean;
}

export interface StepRecorder extends RecorderState {
  start: (activity: CardioActivity, environment: CardioEnvironment) => void;
  /**
   * End the segment and return what to fill the form with.
   *
   * Resolves `null` when no source could account for the window, which is a
   * real outcome — a phone with no provider and no step sensor, or a walk so
   * short nothing was written. The caller should fall back to manual entry
   * rather than saving zeroes.
   */
  stop: () => Promise<{ durationSeconds: number; reading: SegmentReading | null } | null>;
  cancel: () => void;
  requestAccess: () => Promise<void>;
}

export function useStepRecorder(): StepRecorder {
  const [capability, setCapability] = useState<StepCapability | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsed] = useState(0);
  const [liveSteps, setLiveSteps] = useState(0);
  const [finishing, setFinishing] = useState(false);

  const startedAt = useRef<Date | null>(null);
  const activityRef = useRef<CardioActivity>('walking');
  const unwatch = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    resolveStepCapability().then((next) => {
      if (!cancelled) setCapability(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-probe on return from the background: the user may have granted access
  // in Health Connect's own settings, which produces no callback to us.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') resolveStepCapability().then(setCapability);
    });
    return () => sub.remove();
  }, []);

  // Elapsed time from the clock, not from a tick count, so a backgrounded
  // screen resumes with the right number instead of a frozen one.
  useEffect(() => {
    if (!recording) return;
    const tick = () => {
      const began = startedAt.current;
      if (began) setElapsed(Math.max(0, Math.round((Date.now() - began.getTime()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => () => unwatch.current?.(), []);

  const start = useCallback(
    (activity: CardioActivity, _environment: CardioEnvironment) => {
      activityRef.current = activity;
      startedAt.current = new Date();
      setElapsed(0);
      setLiveSteps(0);
      setRecording(true);

      const live = capability?.live;
      if (live?.watchLive) {
        unwatch.current = live.watchLive(setLiveSteps);
      }
    },
    [capability],
  );

  const stop = useCallback(async () => {
    const began = startedAt.current;
    if (!began) return null;

    const ended = new Date();
    const durationSeconds = Math.max(1, Math.round((ended.getTime() - began.getTime()) / 1000));

    setFinishing(true);
    try {
      const current = capability ?? (await resolveStepCapability());
      const reading = await readSegment(current, began, ended, activityRef.current);
      return { durationSeconds, reading };
    } finally {
      unwatch.current?.();
      unwatch.current = null;
      resetPedometer();
      startedAt.current = null;
      setRecording(false);
      setFinishing(false);
    }
  }, [capability]);

  const cancel = useCallback(() => {
    unwatch.current?.();
    unwatch.current = null;
    resetPedometer();
    startedAt.current = null;
    setRecording(false);
    setElapsed(0);
    setLiveSteps(0);
  }, []);

  const requestAccess = useCallback(async () => {
    setCapability(await requestStepAccess());
  }, []);

  return {
    capability,
    recording,
    elapsedSeconds,
    liveSteps,
    finishing,
    start,
    stop,
    cancel,
    requestAccess,
  };
}
