/**
 * Sleep check-in maths.
 *
 * Two rules drive everything here:
 *
 * 1. Sleep is stored as two absolute instants, never as time-of-day strings,
 *    so a session that crosses midnight is unambiguous.
 * 2. A sleep session is always attributed to the local calendar date the user
 *    *woke up* on. "Sunday 23:00 -> Monday 06:00" is 7h of Monday's sleep;
 *    "Monday 01:00 -> Monday 06:00" is 5h of Monday's sleep.
 */

import type { ISODateTime, LocalDate } from '@/types';
import { localDateOf } from './date';

/** Anything longer than this is almost certainly a mis-entered date. */
export const MAX_SLEEP_MINUTES = 20 * 60;
/** Shorter than this is treated as a mistake rather than a nap log. */
export const MIN_SLEEP_MINUTES = 15;

export type SleepValidationError =
  | 'wake_before_sleep'
  | 'wake_equals_sleep'
  | 'too_long'
  | 'too_short'
  | 'invalid_timestamp';

export type SleepValidation =
  | { ok: true; durationMinutes: number; workoutDate: LocalDate }
  | { ok: false; error: SleepValidationError; message: string };

const MESSAGES: Record<SleepValidationError, string> = {
  wake_before_sleep: 'Wake-up time must come after the time you fell asleep.',
  wake_equals_sleep: 'Wake-up time must be later than the time you fell asleep.',
  too_long: 'That is more than 20 hours — check the dates you picked.',
  too_short: 'That is under 15 minutes — check the times you picked.',
  invalid_timestamp: 'Those timestamps could not be read.',
};

/**
 * Minutes between two instants. Returns a negative number when the sequence is
 * invalid; callers should prefer `validateSleepWindow`.
 */
export function sleepDurationMinutes(
  sleepStartedAt: ISODateTime,
  wakeUpAt: ISODateTime,
): number {
  const start = new Date(sleepStartedAt).getTime();
  const end = new Date(wakeUpAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return Number.NaN;
  return Math.round((end - start) / 60_000);
}

/** The local date a sleep session belongs to: the date of waking up. */
export function sleepAttributionDate(wakeUpAt: ISODateTime): LocalDate {
  return localDateOf(wakeUpAt);
}

/** Validate a sleep window and, when valid, return its duration and date. */
export function validateSleepWindow(
  sleepStartedAt: ISODateTime,
  wakeUpAt: ISODateTime,
): SleepValidation {
  const duration = sleepDurationMinutes(sleepStartedAt, wakeUpAt);

  if (Number.isNaN(duration)) {
    return { ok: false, error: 'invalid_timestamp', message: MESSAGES.invalid_timestamp };
  }
  if (duration === 0) {
    return { ok: false, error: 'wake_equals_sleep', message: MESSAGES.wake_equals_sleep };
  }
  if (duration < 0) {
    return { ok: false, error: 'wake_before_sleep', message: MESSAGES.wake_before_sleep };
  }
  if (duration > MAX_SLEEP_MINUTES) {
    return { ok: false, error: 'too_long', message: MESSAGES.too_long };
  }
  if (duration < MIN_SLEEP_MINUTES) {
    return { ok: false, error: 'too_short', message: MESSAGES.too_short };
  }

  return {
    ok: true,
    durationMinutes: duration,
    workoutDate: sleepAttributionDate(wakeUpAt),
  };
}

/** `5h 00m` — the exact shape used in the save confirmation. */
export function formatSleepDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${mins < 10 ? `0${mins}` : mins}m`;
}

/** `7.5h` — compact form for charts and stat tiles. */
export function formatSleepHours(minutes: number): string {
  return `${(minutes / 60).toFixed(1)}h`;
}

/**
 * The default "fell asleep" time is never closer than this to the default
 * wake-up time. Without a floor, a check-in started shortly after midnight
 * (e.g. 00:42) would default to "yesterday 23:00 -> now", a technically
 * valid but misleadingly short ~1-2h window that is easy to save by mistake.
 */
const MIN_DEFAULT_SLEEP_MINUTES = 6 * 60;

/**
 * Sensible defaults for the check-in sheet: last night 23:00 to this morning
 * 07:00, expressed relative to "now" so the pickers open somewhere useful.
 * The user can always move either instant onto a different date.
 */
export function defaultSleepWindow(now: Date = new Date()): {
  sleepStartedAt: ISODateTime;
  wakeUpAt: ISODateTime;
} {
  const wake = new Date(now);
  wake.setHours(7, 0, 0, 0);
  // If it is before 07:00 the user is logging the night that just ended, so
  // default the wake-up to "now" rather than a time in the future.
  if (wake.getTime() > now.getTime()) {
    wake.setTime(now.getTime());
    wake.setSeconds(0, 0);
  }

  const sleep = new Date(wake);
  sleep.setDate(sleep.getDate() - 1);
  sleep.setHours(23, 0, 0, 0);

  const floor = wake.getTime() - MIN_DEFAULT_SLEEP_MINUTES * 60_000;
  if (sleep.getTime() > floor) {
    sleep.setTime(floor);
  }

  return { sleepStartedAt: sleep.toISOString(), wakeUpAt: wake.toISOString() };
}

/** Mean nightly sleep over a set of logs, or null when nothing is recorded. */
export function averageSleepMinutes(logs: { duration_minutes: number }[]): number | null {
  if (logs.length === 0) return null;
  const total = logs.reduce((sum, log) => sum + log.duration_minutes, 0);
  return Math.round(total / logs.length);
}
