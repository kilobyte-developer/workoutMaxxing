/**
 * Local-date helpers.
 *
 * The app reasons about calendar days in the *user's device timezone*. Every
 * `LocalDate` is a `YYYY-MM-DD` string built from local date components, never
 * from `toISOString()` (which would shift the day for anyone east/west of UTC
 * and silently mis-attribute workouts, sleep and weeks).
 */

import type { ISODateTime, LocalDate } from '@/types';

const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

/** Format a `Date` as a `LocalDate` using its *local* calendar components. */
export function toLocalDate(date: Date): LocalDate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Parse a `LocalDate` into a `Date` at local midnight. */
export function parseLocalDate(value: LocalDate): Date {
  const [y, m, d] = value.split('-').map((part) => Number.parseInt(part, 10));
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0);
}

export function isValidLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseLocalDate(value);
  return toLocalDate(parsed) === value;
}

export function todayLocalDate(now: Date = new Date()): LocalDate {
  return toLocalDate(now);
}

export function nowISO(now: Date = new Date()): ISODateTime {
  return now.toISOString();
}

/** The local calendar day an absolute instant falls on. */
export function localDateOf(instant: ISODateTime | Date): LocalDate {
  return toLocalDate(instant instanceof Date ? instant : new Date(instant));
}

/** Shift a local date by whole days, staying on local calendar boundaries. */
export function addDays(value: LocalDate, days: number): LocalDate {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + days);
  return toLocalDate(date);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  const a = parseLocalDate(from).getTime();
  const b = parseLocalDate(to).getTime();
  // Round rather than floor: DST transitions make some local days 23h or 25h.
  return Math.round((b - a) / 86_400_000);
}

/**
 * Monday of the ISO week containing `value`. The planner is Monday-first
 * because the week plan runs Monday through Sunday.
 */
export function weekStartDate(value: LocalDate): LocalDate {
  const date = parseLocalDate(value);
  const dow = date.getDay(); // 0 = Sunday
  const offset = dow === 0 ? -6 : 1 - dow;
  date.setDate(date.getDate() + offset);
  return toLocalDate(date);
}

export function currentWeekStart(now: Date = new Date()): LocalDate {
  return weekStartDate(toLocalDate(now));
}

export function nextWeekStart(now: Date = new Date()): LocalDate {
  return addDays(currentWeekStart(now), 7);
}

/** The seven local dates of the week beginning at `weekStart` (Mon..Sun). */
export function weekDates(weekStart: LocalDate): LocalDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export const WEEKDAY_LABELS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const WEEKDAY_SHORT = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

/** 0 = Monday .. 6 = Sunday. */
export function weekdayIndex(value: LocalDate): number {
  const dow = parseLocalDate(value).getDay();
  return dow === 0 ? 6 : dow - 1;
}

export function weekdayLabel(value: LocalDate): string {
  return WEEKDAY_LABELS[weekdayIndex(value)] ?? '';
}

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** `12 Dec` */
export function formatDayMonth(value: LocalDate): string {
  const d = parseLocalDate(value);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/** `Thu, 10 Dec 2026` */
export function formatLongDate(value: LocalDate): string {
  const d = parseLocalDate(value);
  const short = WEEKDAY_SHORT[weekdayIndex(value)] ?? '';
  const nice = short.charAt(0) + short.slice(1).toLowerCase();
  return `${nice}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** `12 Dec – 18 Dec 2026` */
export function formatRange(start: LocalDate, end: LocalDate): string {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  const sameYear = s.getFullYear() === e.getFullYear();
  const left = `${s.getDate()} ${MONTHS_SHORT[s.getMonth()]}${sameYear ? '' : ` ${s.getFullYear()}`}`;
  const right = `${e.getDate()} ${MONTHS_SHORT[e.getMonth()]} ${e.getFullYear()}`;
  return `${left} – ${right}`;
}

/** `18:05` in local time. */
export function formatClock(instant: ISODateTime | Date): string {
  const d = instant instanceof Date ? instant : new Date(instant);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Build an absolute instant from a local date plus local wall-clock time. */
export function instantFromLocalParts(
  date: LocalDate,
  hour: number,
  minute: number,
): ISODateTime {
  const base = parseLocalDate(date);
  base.setHours(hour, minute, 0, 0);
  return base.toISOString();
}

/** The device's IANA timezone, or `UTC` when unavailable. */
export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Inclusive list of local dates between `start` and `end`. */
export function datesInRange(start: LocalDate, end: LocalDate): LocalDate[] {
  const total = daysBetween(start, end);
  if (total < 0) return [];
  return Array.from({ length: total + 1 }, (_, i) => addDays(start, i));
}

/** Greeting keyed off local hour. */
export function greetingForHour(hour: number): string {
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}
