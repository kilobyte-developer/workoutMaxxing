/**
 * Sleep check-in arithmetic.
 *
 * The scenarios named in the specification are covered verbatim, because this
 * is the part of the app most likely to be subtly wrong: a session that
 * crosses midnight and one that does not must both be attributed to the day
 * the user woke up.
 *
 * Instants are built from local components (`new Date(y, m, d, h, min)`) so the
 * tests assert the same local-time behaviour the app has, whatever timezone
 * they are run in.
 */

import {
  MAX_SLEEP_MINUTES,
  averageSleepMinutes,
  defaultSleepWindow,
  formatSleepDuration,
  formatSleepHours,
  sleepAttributionDate,
  sleepDurationMinutes,
  validateSleepWindow,
} from '@/utils/sleep';
import { localDateOf, toLocalDate } from '@/utils/date';

/** Local instant helper: month is 1-based for readability. */
const at = (year: number, month: number, day: number, hour: number, minute = 0): string =>
  new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();

describe('sleep duration', () => {
  it('Scenario A: Sunday 23:00 to Monday 06:00 is 7 hours, attributed to Monday', () => {
    // 2026-12-06 is a Sunday; 2026-12-07 is the Monday after it.
    const sleepStart = at(2026, 12, 6, 23, 0);
    const wakeUp = at(2026, 12, 7, 6, 0);

    expect(sleepDurationMinutes(sleepStart, wakeUp)).toBe(7 * 60);

    const result = validateSleepWindow(sleepStart, wakeUp);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.durationMinutes).toBe(420);
    expect(formatSleepDuration(result.durationMinutes)).toBe('7h 00m');
    expect(result.workoutDate).toBe('2026-12-07');
  });

  it('Scenario B: Monday 01:00 to Monday 06:00 is 5 hours, attributed to Monday', () => {
    const sleepStart = at(2026, 12, 7, 1, 0);
    const wakeUp = at(2026, 12, 7, 6, 0);

    expect(sleepDurationMinutes(sleepStart, wakeUp)).toBe(5 * 60);

    const result = validateSleepWindow(sleepStart, wakeUp);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.durationMinutes).toBe(300);
    // The confirmation copy the spec asks for, exactly.
    expect(`Sleep recorded: ${formatSleepDuration(result.durationMinutes)}.`).toBe(
      'Sleep recorded: 5h 00m.',
    );
    expect(result.workoutDate).toBe('2026-12-07');
  });

  it('does not assume a session starts before midnight', () => {
    // Both of the above wake up on the same date and are filed identically,
    // even though only one crosses midnight.
    const crossing = validateSleepWindow(at(2026, 12, 6, 23, 0), at(2026, 12, 7, 6, 0));
    const sameDay = validateSleepWindow(at(2026, 12, 7, 1, 0), at(2026, 12, 7, 6, 0));

    expect(crossing.ok && sameDay.ok).toBe(true);
    if (!crossing.ok || !sameDay.ok) return;
    expect(crossing.workoutDate).toBe(sameDay.workoutDate);
  });

  it('handles odd minute counts without rounding drift', () => {
    const result = validateSleepWindow(at(2026, 3, 9, 22, 47), at(2026, 3, 10, 6, 13));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.durationMinutes).toBe(7 * 60 + 26);
    expect(formatSleepDuration(result.durationMinutes)).toBe('7h 26m');
  });
});

describe('sleep attribution', () => {
  it('always uses the wake-up date, never the date sleep started', () => {
    expect(sleepAttributionDate(at(2026, 12, 7, 6, 0))).toBe('2026-12-07');
    expect(sleepAttributionDate(at(2026, 12, 31, 7, 30))).toBe('2026-12-31');
    // Waking on 1 January after falling asleep on 31 December.
    expect(sleepAttributionDate(at(2027, 1, 1, 5, 0))).toBe('2027-01-01');
  });

  it('agrees with the shared local-date helper', () => {
    const wake = at(2026, 7, 4, 7, 15);
    expect(sleepAttributionDate(wake)).toBe(localDateOf(wake));
    expect(sleepAttributionDate(wake)).toBe(toLocalDate(new Date(wake)));
  });
});

describe('invalid timestamp sequences are rejected', () => {
  it('rejects a wake-up before sleep started', () => {
    const result = validateSleepWindow(at(2026, 12, 7, 6, 0), at(2026, 12, 6, 23, 0));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('wake_before_sleep');
    expect(result.message).toMatch(/after/i);
  });

  it('rejects identical timestamps', () => {
    const instant = at(2026, 12, 7, 6, 0);
    const result = validateSleepWindow(instant, instant);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('wake_equals_sleep');
  });

  it('rejects an implausibly long window, which usually means a wrong date', () => {
    const result = validateSleepWindow(at(2026, 12, 5, 23, 0), at(2026, 12, 7, 6, 0));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('too_long');
    expect(sleepDurationMinutes(at(2026, 12, 5, 23, 0), at(2026, 12, 7, 6, 0))).toBeGreaterThan(
      MAX_SLEEP_MINUTES,
    );
  });

  it('rejects a window shorter than the minimum', () => {
    const result = validateSleepWindow(at(2026, 12, 7, 6, 0), at(2026, 12, 7, 6, 5));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('too_short');
  });

  it('rejects unparseable timestamps rather than producing NaN minutes', () => {
    const result = validateSleepWindow('not-a-date', at(2026, 12, 7, 6, 0));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe('invalid_timestamp');
  });
});

describe('formatting and defaults', () => {
  it('pads minutes to two digits', () => {
    expect(formatSleepDuration(0)).toBe('0h 00m');
    expect(formatSleepDuration(65)).toBe('1h 05m');
    expect(formatSleepDuration(480)).toBe('8h 00m');
    expect(formatSleepHours(450)).toBe('7.5h');
  });

  it('offers a valid default window', () => {
    // Midday, so the default wake-up of 07:00 is in the past.
    const now = new Date(2026, 11, 7, 12, 0, 0, 0);
    const { sleepStartedAt, wakeUpAt } = defaultSleepWindow(now);
    const validation = validateSleepWindow(sleepStartedAt, wakeUpAt);
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(validation.durationMinutes).toBe(8 * 60);
    expect(validation.workoutDate).toBe('2026-12-07');
  });

  it('never defaults the wake-up to a time in the future', () => {
    // 04:00: the usual 07:00 default has not happened yet today.
    const now = new Date(2026, 11, 7, 4, 30, 0, 0);
    const { sleepStartedAt, wakeUpAt } = defaultSleepWindow(now);
    expect(new Date(wakeUpAt).getTime()).toBeLessThanOrEqual(now.getTime());
    const validation = validateSleepWindow(sleepStartedAt, wakeUpAt);
    expect(validation.ok).toBe(true);
  });
});

describe('averages', () => {
  it('returns null rather than zero when nothing is recorded', () => {
    expect(averageSleepMinutes([])).toBeNull();
  });

  it('rounds to whole minutes', () => {
    expect(
      averageSleepMinutes([
        { duration_minutes: 400 },
        { duration_minutes: 420 },
        { duration_minutes: 455 },
      ]),
    ).toBe(425);
  });
});
