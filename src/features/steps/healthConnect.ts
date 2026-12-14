/**
 * Health Connect as a step source.
 *
 * This is the authoritative path and the reason the feature works at all when
 * the phone is in a pocket. Health Connect is not a step counter — it is a
 * store. Something else (Samsung Health on a Galaxy, Google Fit, a watch) does
 * the counting, all day, in the background, and writes into it. We only read.
 *
 * That division of labour is the whole point: we get background counting with
 * no foreground service, no persistent notification and no battery cost of our
 * own, because the work is already being done by an app the user chose.
 *
 * ### Where this does and does not exist
 *
 * - **Android 14+**: Health Connect is part of the framework. Present always,
 *   though possibly with no provider writing to it.
 * - **Android 9–13**: a separate app the user installs. `getSdkStatus` reports
 *   `SDK_UNAVAILABLE`, and the honest response is to fall back to the
 *   pedometer rather than nag someone into installing something.
 * - **An empty store is not a failure.** A device with Health Connect but no
 *   provider returns zero steps for every window. {@link readWindow} reports
 *   `null` rather than a confident zero, so the caller can fall back.
 *
 * ### Reading in the background
 *
 * Deliberately not requested. Reading only happens when the user stops a
 * cardio segment, which is by definition a foreground moment, so the
 * `BackgroundAccessPermission` this library offers would be permission we
 * never exercise.
 */

import {
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';
import type { StepSource, StepWindow } from './types';

/**
 * Read-only access to the two record types a cardio segment needs.
 *
 * `Distance` matters as much as `Steps`: a provider that tracked a run by GPS
 * knows the real distance, and taking it straight beats deriving one from a
 * stride constant. Asking for both in one prompt also means the user sees a
 * single permission sheet rather than two.
 */
const PERMISSIONS = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'Distance' },
] as const;

/** Memoised across calls — `initialize` is idempotent but not free. */
let initialised: Promise<boolean> | null = null;

async function ensureInitialised(): Promise<boolean> {
  if (!initialised) {
    initialised = (async () => {
      try {
        const status = await getSdkStatus();
        if (status !== SdkAvailabilityStatus.SDK_AVAILABLE) return false;
        return await initialize();
      } catch {
        // A device with no Health Connect at all throws rather than reporting
        // a status. Indistinguishable from unavailable, and handled the same.
        return false;
      }
    })();
  }
  return initialised;
}

export const healthConnectSource: StepSource = {
  id: 'health-connect',

  async isAvailable() {
    return ensureInitialised();
  },

  async hasPermission() {
    if (!(await ensureInitialised())) return false;
    try {
      const granted = await getGrantedPermissions();
      return PERMISSIONS.every((needed) =>
        granted.some(
          (held) =>
            'recordType' in held &&
            held.recordType === needed.recordType &&
            'accessType' in held &&
            held.accessType === needed.accessType,
        ),
      );
    } catch {
      return false;
    }
  },

  async requestPermission() {
    if (!(await ensureInitialised())) return false;
    try {
      await requestPermission([...PERMISSIONS]);
      // The request resolves with what was granted, but the user can also
      // change their mind in Health Connect's own settings between calls, so
      // the granted list is re-read rather than trusted from the response.
      return await healthConnectSource.hasPermission();
    } catch {
      return false;
    }
  },

  async readWindow(start: Date, end: Date): Promise<StepWindow | null> {
    if (!(await ensureInitialised())) return null;
    if (!(await healthConnectSource.hasPermission())) return null;

    const timeRangeFilter = {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    } as const;

    try {
      // Distance is allowed to fail on its own: a provider may record steps
      // and no distance, and that is a usable reading rather than a dead end.
      const [steps, distance] = await Promise.all([
        aggregateRecord({ recordType: 'Steps', timeRangeFilter }),
        aggregateRecord({ recordType: 'Distance', timeRangeFilter }).catch(() => null),
      ]);

      const count = steps?.COUNT_TOTAL ?? 0;
      const meters = distance?.DISTANCE?.inMeters ?? null;

      // Nothing was written for this window. Reporting zero here would let a
      // real walk be saved as no walk at all, so the caller gets to fall back.
      if (count <= 0 && (meters === null || meters <= 0)) return null;

      return {
        steps: count,
        distanceMeters: meters !== null && meters > 0 ? meters : null,
        source: 'health-connect',
      };
    } catch {
      return null;
    }
  },
};
