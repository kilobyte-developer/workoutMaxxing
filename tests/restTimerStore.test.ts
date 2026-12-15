/**
 * Rest timer persistence between mounts of the exercise screen.
 *
 * The regression: leaving the exercise screen mid-rest unmounted the timer,
 * so the next set on that exercise recorded no rest. The store keeps it, but
 * only for the exercise that started it.
 */

import {
  IDLE_REST_TIMER,
  clearRestTimer,
  loadRestTimer,
  saveRestTimer,
} from '@/hooks/restTimerStore';

const resting = (startedAt: number) => ({
  startedAt,
  targetSeconds: 90,
  pendingRestSeconds: null,
});

beforeEach(() => clearRestTimer());

describe('rest timer store', () => {
  it('gives back a running rest when the same exercise screen remounts', () => {
    saveRestTimer('we-1', resting(1_000));
    expect(loadRestTimer('we-1')).toEqual(resting(1_000));
  });

  it('keeps a measured rest that the next set has not claimed yet', () => {
    saveRestTimer('we-1', { startedAt: null, targetSeconds: null, pendingRestSeconds: 75 });
    expect(loadRestTimer('we-1').pendingRestSeconds).toBe(75);
  });

  it('does not hand one exercise the rest of another', () => {
    saveRestTimer('we-1', resting(1_000));
    expect(loadRestTimer('we-2')).toEqual(IDLE_REST_TIMER);
  });

  it('replaces the rest when a different exercise starts one', () => {
    saveRestTimer('we-1', resting(1_000));
    saveRestTimer('we-2', resting(2_000));
    expect(loadRestTimer('we-1')).toEqual(IDLE_REST_TIMER);
    expect(loadRestTimer('we-2').startedAt).toBe(2_000);
  });

  it('lets an idle screen for another exercise leave the rest alone', () => {
    saveRestTimer('we-1', resting(1_000));
    saveRestTimer('we-2', IDLE_REST_TIMER);
    expect(loadRestTimer('we-1').startedAt).toBe(1_000);
  });

  it('frees the slot when its own exercise goes idle', () => {
    saveRestTimer('we-1', resting(1_000));
    saveRestTimer('we-1', IDLE_REST_TIMER);
    expect(loadRestTimer('we-1')).toEqual(IDLE_REST_TIMER);
  });

  it('keeps nothing for a screen without a key', () => {
    saveRestTimer(null, resting(1_000));
    expect(loadRestTimer(null)).toEqual(IDLE_REST_TIMER);
    expect(loadRestTimer('we-1')).toEqual(IDLE_REST_TIMER);
  });

  it('stores a copy, so a later change to the caller object does not leak in', () => {
    const snapshot = resting(1_000);
    saveRestTimer('we-1', snapshot);
    snapshot.startedAt = 9_999;
    expect(loadRestTimer('we-1').startedAt).toBe(1_000);
  });
});
