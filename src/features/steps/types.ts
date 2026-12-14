/**
 * Automatic step and distance capture for cardio.
 *
 * ### The problem this solves
 *
 * A cardio segment needs a duration and a distance. Typing both in after a walk
 * is the last piece of manual entry left in the app, and it is the piece most
 * likely to be skipped or guessed. The phone already knows the answer — the
 * question is only which part of the phone to ask.
 *
 * ### Why there are two sources rather than one
 *
 * Neither available source is sufficient on its own, and they fail in opposite
 * directions:
 *
 * - **Health Connect** is the authoritative one. On a device where Samsung
 *   Health (or any other provider) is installed, steps *and measured distance*
 *   are already being recorded continuously — pocketed, screen off, app closed
 *   — at no cost to us. We read a closed window after the fact. What it cannot
 *   do is tell us anything *during* the session: providers write in their own
 *   time, so there is nothing to display live.
 *
 * - **The pedometer** (`expo-sensors`, over the platform step counter) is the
 *   live one, and the only one that works at all on a device with no Health
 *   Connect provider. Its limitation is the mirror image: Expo's documentation
 *   is explicit that *updates are not delivered while the app is in the
 *   background*, and `getStepCountAsync` — the historical query — is iOS-only.
 *   So it counts while the user is looking at the screen and stops when they
 *   are not.
 *
 * The cardio screen therefore uses the pedometer for the number that ticks
 * while you watch it, and Health Connect for the number that gets saved. On a
 * device with no provider the pedometer total is saved instead, and is honestly
 * reported as the lower bound it is.
 *
 * ### What is measured and what is estimated
 *
 * The app's reports draw a hard line between the two, and this module keeps it.
 * `distanceMeters` is only ever populated from a source that actually measured
 * it. Where a distance has to be derived from a step count it is computed by
 * {@link estimateDistanceMeters} at the point of use and labelled as an
 * estimate, never laundered into this type.
 */

/** Which mechanism produced a reading. Surfaced in the UI, so users can tell. */
export type StepSourceId = 'health-connect' | 'pedometer';

/** Totals for one closed time window. */
export interface StepWindow {
  steps: number;
  /**
   * Distance the source *measured*, in metres, or `null` when it does not
   * know. Null is not an error and must not be replaced with a derived value
   * here — see the note on measurement above.
   */
  distanceMeters: number | null;
  source: StepSourceId;
}

/**
 * One way of obtaining step data.
 *
 * Every method is allowed to fail softly: a source that is unavailable,
 * unpermitted or simply has no data for the window returns `false`/`null`
 * rather than throwing, because none of those are exceptional on a phone the
 * user controls.
 */
export interface StepSource {
  readonly id: StepSourceId;

  /** Is the underlying mechanism present on this device at all? */
  isAvailable(): Promise<boolean>;

  /** Has the user already granted what this source needs? */
  hasPermission(): Promise<boolean>;

  /**
   * Ask for access. Resolves to whether it was granted. Safe to call when
   * permission already exists.
   */
  requestPermission(): Promise<boolean>;

  /**
   * Totals between two instants. `null` when this source cannot answer for
   * that window — which includes "the provider has not written it yet".
   */
  readWindow(start: Date, end: Date): Promise<StepWindow | null>;

  /**
   * Subscribe to live step updates, if this source has them. The callback
   * receives the running total *since the subscription began*, not a delta.
   * Returns an unsubscribe function.
   *
   * Absent on sources that can only answer about the past.
   */
  watchLive?(onSteps: (stepsSinceSubscribe: number) => void): () => void;
}
