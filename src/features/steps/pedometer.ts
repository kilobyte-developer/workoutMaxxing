/**
 * The platform step counter as a step source.
 *
 * This is the live one. It drives the number that moves on screen while a
 * segment is being recorded, and it is the *only* source on a device with no
 * Health Connect provider — which includes the project's own Android 11 test
 * handset, so it is not a hypothetical fallback.
 *
 * ### The background limitation is real and is not worked around here
 *
 * Expo's documentation states plainly that pedometer updates are not delivered
 * while the app is in the background, and that `getStepCountAsync` — the
 * historical query that would let us ask "how many steps since I started?" —
 * is iOS-only. There is no Android equivalent in `expo-sensors`.
 *
 * The consequence is specific and worth being precise about: if the user locks
 * the phone mid-segment, this source undercounts. It does not crash, drift or
 * report an error; it simply stops accruing and resumes on return. That makes
 * it a **lower bound**, which is why {@link StepSource.readWindow} here is
 * documented as returning what was observed rather than what happened.
 *
 * Closing that gap properly needs a foreground service, which is a native
 * module and a persistent notification. It is not built, because on the device
 * this app is actually used on, Health Connect already solves the same problem
 * for free and without the notification.
 */

import { Pedometer } from 'expo-sensors';
import type { StepSource, StepWindow } from './types';

/**
 * Steps observed since the current subscription began.
 *
 * Held at module scope rather than in the source object because the live
 * subscription and the eventual `readWindow` call are made by different parts
 * of the cardio screen, and threading a handle between them buys nothing.
 */
let observed = 0;
let subscription: { remove: () => void } | null = null;
let watchingSince: Date | null = null;

export const pedometerSource: StepSource = {
  id: 'pedometer',

  async isAvailable() {
    try {
      return await Pedometer.isAvailableAsync();
    } catch {
      return false;
    }
  },

  async hasPermission() {
    try {
      const { granted } = await Pedometer.getPermissionsAsync();
      return granted;
    } catch {
      return false;
    }
  },

  async requestPermission() {
    try {
      const { granted } = await Pedometer.requestPermissionsAsync();
      return granted;
    } catch {
      return false;
    }
  },

  /**
   * What this source observed during the window.
   *
   * It cannot query the past, so this answers from the live subscription and
   * only for the window that subscription covers. A request for any other
   * window — a segment recorded yesterday, say — correctly returns `null`.
   */
  async readWindow(start: Date): Promise<StepWindow | null> {
    if (!watchingSince) return null;
    // Tolerate the sub-second gap between starting the subscription and the
    // caller stamping the segment's start time, in either direction.
    if (Math.abs(watchingSince.getTime() - start.getTime()) > 5_000) return null;
    return { steps: observed, distanceMeters: null, source: 'pedometer' };
  },

  watchLive(onSteps: (stepsSinceSubscribe: number) => void) {
    resetPedometer();
    watchingSince = new Date();

    try {
      subscription = Pedometer.watchStepCount((result) => {
        observed = result.steps;
        onSteps(result.steps);
      });
    } catch {
      subscription = null;
      watchingSince = null;
    }

    return () => {
      subscription?.remove();
      subscription = null;
    };
  },
};

/**
 * Tear down any live subscription and forget what it observed.
 *
 * Separate from the unsubscribe function returned by `watchLive` because the
 * cardio screen needs to clear state when a segment is discarded, which can
 * happen after the subscription has already been removed.
 */
export function resetPedometer(): void {
  subscription?.remove();
  subscription = null;
  watchingSince = null;
  observed = 0;
}
