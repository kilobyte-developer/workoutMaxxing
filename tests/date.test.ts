/**
 * Local-date arithmetic.
 *
 * Every workout, sleep record and week boundary is keyed on the user's local
 * calendar day. The bug this suite exists to prevent is the classic one: using
 * `toISOString()` to derive a date, which silently shifts the day for anyone
 * not on UTC and mis-files evening workouts.
 */

import {
  WEEKDAY_LABELS,
  addDays,
  currentWeekStart,
  datesInRange,
  daysBetween,
  deviceTimezone,
  formatDayMonth,
  formatLongDate,
  formatRange,
  greetingForHour,
  instantFromLocalParts,
  isValidLocalDate,
  localDateOf,
  nextWeekStart,
  parseLocalDate,
  toLocalDate,
  weekDates,
  weekStartDate,
  weekdayIndex,
  weekdayLabel,
} from '@/utils/date';

describe('local date formatting', () => {
  it('uses local calendar components, not a UTC conversion', () => {
    // 23:30 local. In any timezone ahead of UTC this instant is already the
    // next day in UTC, so a toISOString-based implementation would be wrong.
    const lateEvening = new Date(2026, 11, 7, 23, 30, 0, 0);
    expect(toLocalDate(lateEvening)).toBe('2026-12-07');

    // 00:30 local: behind-UTC zones would report the previous day.
    const earlyMorning = new Date(2026, 11, 7, 0, 30, 0, 0);
    expect(toLocalDate(earlyMorning)).toBe('2026-12-07');
  });

  it('round-trips a local date through parse and format', () => {
    for (const value of ['2026-01-01', '2026-02-28', '2026-12-31', '2028-02-29']) {
      expect(toLocalDate(parseLocalDate(value))).toBe(value);
    }
  });

  it('parses to local midnight', () => {
    const parsed = parseLocalDate('2026-12-07');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(7);
    expect(parsed.getHours()).toBe(0);
    expect(parsed.getMinutes()).toBe(0);
  });

  it('validates the format and the date itself', () => {
    expect(isValidLocalDate('2026-12-07')).toBe(true);
    expect(isValidLocalDate('2026-12-7')).toBe(false);
    expect(isValidLocalDate('07-12-2026')).toBe(false);
    expect(isValidLocalDate('')).toBe(false);
    // Calendar-invalid dates are rejected, not silently rolled over.
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2026-13-01')).toBe(false);
  });

  it('derives the local date of an absolute instant', () => {
    const instant = new Date(2026, 6, 4, 21, 0, 0, 0).toISOString();
    expect(localDateOf(instant)).toBe('2026-07-04');
  });
});

describe('day arithmetic', () => {
  it('adds and subtracts whole days across month and year boundaries', () => {
    expect(addDays('2026-12-07', 1)).toBe('2026-12-08');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('counts days between dates in both directions', () => {
    expect(daysBetween('2026-12-07', '2026-12-14')).toBe(7);
    expect(daysBetween('2026-12-14', '2026-12-07')).toBe(-7);
    expect(daysBetween('2026-12-07', '2026-12-07')).toBe(0);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('survives a daylight-saving transition', () => {
    // Many zones shift clocks in late March; a 23- or 25-hour day must still
    // count as one day, which is why daysBetween rounds rather than floors.
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
  });

  it('builds an inclusive range', () => {
    expect(datesInRange('2026-12-07', '2026-12-10')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
    expect(datesInRange('2026-12-07', '2026-12-07')).toEqual(['2026-12-07']);
    expect(datesInRange('2026-12-10', '2026-12-07')).toEqual([]);
  });
});

describe('weeks', () => {
  it('starts the week on Monday', () => {
    // 2026-12-07 is a Monday, 2026-12-13 the Sunday that ends that week.
    expect(weekStartDate('2026-12-07')).toBe('2026-12-07');
    expect(weekStartDate('2026-12-09')).toBe('2026-12-07');
    expect(weekStartDate('2026-12-13')).toBe('2026-12-07');
    // The Sunday *before* belongs to the previous week.
    expect(weekStartDate('2026-12-06')).toBe('2026-11-30');
  });

  it('is idempotent', () => {
    const start = weekStartDate('2026-12-10');
    expect(weekStartDate(start)).toBe(start);
  });

  it('produces seven consecutive days, Monday to Sunday', () => {
    const week = weekDates('2026-12-07');
    expect(week).toHaveLength(7);
    expect(week[0]).toBe('2026-12-07');
    expect(week[6]).toBe('2026-12-13');
    expect(weekdayLabel(week[0]!)).toBe('Monday');
    expect(weekdayLabel(week[6]!)).toBe('Sunday');
  });

  it('indexes weekdays Monday-first', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0);
    expect(weekdayIndex('2026-12-13')).toBe(6);
    expect(WEEKDAY_LABELS[weekdayIndex('2026-12-10')]).toBe('Thursday');
  });

  it('computes the current and next week start from a given instant', () => {
    const wednesday = new Date(2026, 11, 9, 14, 0, 0, 0);
    expect(currentWeekStart(wednesday)).toBe('2026-12-07');
    expect(nextWeekStart(wednesday)).toBe('2026-12-14');
  });
});

describe('display helpers', () => {
  it('formats dates and ranges readably', () => {
    expect(formatDayMonth('2026-12-07')).toBe('7 Dec');
    expect(formatLongDate('2026-12-07')).toBe('Mon, 7 Dec 2026');
    expect(formatRange('2026-12-07', '2026-12-13')).toBe('7 Dec – 13 Dec 2026');
    // A range spanning a year boundary shows both years.
    expect(formatRange('2026-12-28', '2027-01-03')).toBe('28 Dec 2026 – 3 Jan 2027');
  });

  it('builds an instant from a local date plus wall-clock time', () => {
    const instant = instantFromLocalParts('2026-12-07', 19, 30);
    const parsed = new Date(instant);
    expect(parsed.getHours()).toBe(19);
    expect(parsed.getMinutes()).toBe(30);
    expect(localDateOf(instant)).toBe('2026-12-07');
  });

  it('greets appropriately for the hour', () => {
    expect(greetingForHour(2)).toBe('Still up');
    expect(greetingForHour(9)).toBe('Good morning');
    expect(greetingForHour(14)).toBe('Good afternoon');
    expect(greetingForHour(19)).toBe('Good evening');
    expect(greetingForHour(23)).toBe('Good night');
  });

  it('resolves a timezone without throwing', () => {
    expect(typeof deviceTimezone()).toBe('string');
    expect(deviceTimezone().length).toBeGreaterThan(0);
  });
});
