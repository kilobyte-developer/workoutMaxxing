/**
 * Choosing and combining step sources.
 *
 * The cardio screen asks this module two things and never touches a source
 * directly: *what can this phone do* (so the UI can offer the right thing),
 * and *what actually happened during this segment* (so it can fill the form).
 *
 * The division of roles is fixed and explained in `./types`:
 *
 * - **Authority** — whose total gets saved. Health Connect when it is there,
 *   because it kept counting while the phone was pocketed; the pedometer only
 *   when it is not.
 * - **Live** — what the on-screen counter ticks from. Always the pedometer,
 *   because Health Connect's providers write on their own schedule and have
 *   nothing to say about the last thirty seconds.
 *
 * On a Galaxy running Samsung Health both roles are filled and the two agree
 * closely. On a phone with no Health Connect provider only the live role is
 * filled, it is promoted to authority, and the result is honestly flagged as a
 * lower bound rather than passed off as a measurement.
 */

import type { CardioActivity } from '@/types';
import type { StepSource, StepSourceId, StepWindow } from './types';
import { healthConnectSource } from './healthConnect';
import { pedometerSource } from './pedometer';
import { estimateDistanceMeters } from './stride';

export type { StepSource, StepSourceId, StepWindow } from './types';
export { estimateDistanceMeters, estimateStepsFromMeters, STRIDE_METRES } from './stride';
export { resetPedometer } from './pedometer';

/** What this phone can actually do, resolved once per cardio screen mount. */
export interface StepCapability {
  /** Whose reading is saved. `null` when the phone offers nothing at all. */
  authority: StepSource | null;
  /** What drives the live counter. `null` on a phone with no step sensor. */
  live: StepSource | null;
  /** True when something still needs the user to grant access. */
  needsPermission: boolean;
}

/**
 * Work out which sources are usable right now.
 *
 * Deliberately does not prompt. A permission sheet that appears because a
 * screen mounted is the kind of thing users deny reflexively; the caller
 * decides when to ask, and {@link requestStepAccess} does the asking.
 */
export async function resolveStepCapability(): Promise<StepCapability> {
  const [hcAvailable, pedAvailable] = await Promise.all([
    healthConnectSource.isAvailable(),
    pedometerSource.isAvailable(),
  ]);

  const [hcPermitted, pedPermitted] = await Promise.all([
    hcAvailable ? healthConnectSource.hasPermission() : Promise.resolve(false),
    pedAvailable ? pedometerSource.hasPermission() : Promise.resolve(false),
  ]);

  const authority = hcPermitted
    ? healthConnectSource
    : pedPermitted
      ? pedometerSource
      : null;

  return {
    authority,
    live: pedPermitted ? pedometerSource : null,
    // Something is installed but not yet allowed — worth offering a prompt.
    needsPermission: (hcAvailable && !hcPermitted) || (pedAvailable && !pedPermitted),
  };
}

/**
 * Ask for everything available, then re-resolve.
 *
 * Both prompts are requested in sequence rather than in parallel: Android
 * shows them as separate sheets and firing both at once stacks them, which
 * reads as the app panicking.
 */
export async function requestStepAccess(): Promise<StepCapability> {
  if (await healthConnectSource.isAvailable()) {
    await healthConnectSource.requestPermission();
  }
  if (await pedometerSource.isAvailable()) {
    await pedometerSource.requestPermission();
  }
  return resolveStepCapability();
}

/** What a finished segment should be filled in with. */
export interface SegmentReading {
  steps: number;
  distanceKm: number;
  /**
   * True when `distanceKm` came from a source that measured it, false when it
   * was derived from the step count and a stride constant. The UI says which,
   * because the app does not present estimates as records.
   */
  distanceMeasured: boolean;
  source: StepSourceId;
}

/**
 * Read what happened during a segment.
 *
 * Every available source is asked, and the one that saw the most steps wins.
 *
 * That rule is not arbitrary. Both sources are watching the same walk and
 * neither can over-report: the pedometer counts actual sensor events, and a
 * Health Connect provider reports what it recorded. So a disagreement is
 * always one of them having missed something, and the higher number is the
 * one that missed less.
 *
 * This matters most for provider latency. Samsung Health writes to Health
 * Connect on its own schedule, so stopping a segment and reading immediately
 * can return a window that is minutes short. When that happens the live
 * pedometer total is the higher one and is used instead, which is right — a
 * partial window is not more authoritative for having been measured.
 *
 * Readings are taken whole rather than merged field by field. In the lag case
 * the provider's distance is clipped by the same amount as its step count, so
 * borrowing it would reintroduce the undercount this rule exists to avoid.
 *
 * A `null` return means "no source could account for this window", which is
 * not the same as zero, and the caller must not save it as one.
 */
export async function readSegment(
  capability: StepCapability,
  start: Date,
  end: Date,
  activity: CardioActivity,
): Promise<SegmentReading | null> {
  const candidates = [capability.authority, capability.live].filter(
    (source, index, all): source is StepSource =>
      source !== null && all.indexOf(source) === index,
  );

  const windows = await Promise.all(candidates.map((source) => source.readWindow(start, end)));
  const readings = windows
    .filter((window): window is StepWindow => window !== null)
    .map((window) => toReading(window, activity));

  if (readings.length === 0) return null;
  return readings.reduce((best, next) => (next.steps > best.steps ? next : best));
}

function toReading(window: StepWindow, activity: CardioActivity): SegmentReading {
  const measured = window.distanceMeters !== null && window.distanceMeters > 0;
  const meters = measured
    ? (window.distanceMeters as number)
    : estimateDistanceMeters(window.steps, activity);

  return {
    steps: window.steps,
    // Two decimals is the precision the cardio form already stores and
    // displays; carrying more would imply an accuracy neither source has.
    distanceKm: Math.round((meters / 1000) * 100) / 100,
    distanceMeasured: measured,
    source: window.source,
  };
}

/** Human-readable name for a source, for the one line of UI that names it. */
export function stepSourceLabel(id: StepSourceId): string {
  return id === 'health-connect' ? 'Health Connect' : 'Phone step counter';
}
