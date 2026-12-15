/**
 * Where the rest timer lives between mounts of the exercise screen.
 *
 * The timer used to be plain component state, so going back to the session
 * overview mid-rest unmounted it: the countdown vanished, and the next set on
 * that exercise recorded no rest at all. Rest feeds the reports and the AI
 * review, so losing it silently was a data bug, not a cosmetic one.
 *
 * There is one slot, keyed by workout-exercise id, not one per exercise.
 * Starting a rest on a different exercise replaces it, which keeps the old
 * rule that changing exercise clears the timer. Times are wall-clock
 * timestamps, so a restored timer shows the right elapsed time however long
 * the screen was away. The slot is memory only: an app restart clears it.
 */

export interface RestTimerSnapshot {
  /** `Date.now()` when the rest began, or null when not resting. */
  startedAt: number | null;
  /** Target rest in whole seconds, or null when counting up. */
  targetSeconds: number | null;
  /** Rest measured by the last stop, waiting for the next set to claim it. */
  pendingRestSeconds: number | null;
}

export const IDLE_REST_TIMER: RestTimerSnapshot = Object.freeze({
  startedAt: null,
  targetSeconds: null,
  pendingRestSeconds: null,
});

let slot: { key: string; snapshot: RestTimerSnapshot } | null = null;

const isIdle = (snapshot: RestTimerSnapshot): boolean =>
  snapshot.startedAt == null &&
  snapshot.targetSeconds == null &&
  snapshot.pendingRestSeconds == null;

/** The saved timer for `key`, or an idle one when the slot holds another key. */
export function loadRestTimer(key: string | null): RestTimerSnapshot {
  if (key == null || slot == null || slot.key !== key) return IDLE_REST_TIMER;
  return slot.snapshot;
}

/**
 * Save the timer for `key`. Saving an idle timer frees the slot only when
 * `key` owns it, so a screen that never started a rest cannot wipe another
 * exercise's.
 */
export function saveRestTimer(key: string | null, snapshot: RestTimerSnapshot): void {
  if (key == null) return;
  if (isIdle(snapshot)) {
    if (slot?.key === key) slot = null;
    return;
  }
  slot = { key, snapshot: { ...snapshot } };
}

/**
 * Forget any saved timer. Used by tests. Sign-out needs no call: keys are
 * workout-exercise ids, which another account never shares.
 */
export function clearRestTimer(): void {
  slot = null;
}
