/**
 * Prompt gating for the two check-ins.
 *
 * Both follow the same rule: ask at most once per period, remember that the
 * question was asked (not just answered), and never block the thing the user
 * actually opened the app to do.
 *
 * - **Sleep** is asked before the first set of a new local calendar day.
 * - **Body weight** is asked before planning a new week, and again on first
 *   opening that week's planner or starting that week's first workout if the
 *   Sunday reminder was skipped.
 */

import type { LocalDate, UUID } from '@/types';
import { META_KEYS } from '@/constants/config';
import { getMeta, setMeta } from '@/database/sqlite/db';
import { hasSleepForDate } from '@/database/repositories/sleepRepo';
import { getCheckinForWeek } from '@/database/repositories/checkinRepo';
import { currentWeekStart, todayLocalDate } from '@/utils/date';

/**
 * Should the sleep check-in be shown before logging today's first set?
 *
 * False once a record exists for today, and false once the question has been
 * dismissed today — a skip is an answer, and re-asking mid-workout would be
 * exactly the nagging the spec rules out.
 */
export async function shouldAskSleep(
  userId: UUID,
  date: LocalDate = todayLocalDate(),
): Promise<boolean> {
  if (await hasSleepForDate(userId, date)) return false;
  const prompted = await getMeta(META_KEYS.sleepPromptedDate);
  return prompted !== date;
}

/** Record that the sleep question was put to the user today. */
export async function markSleepPrompted(date: LocalDate = todayLocalDate()): Promise<void> {
  await setMeta(META_KEYS.sleepPromptedDate, date);
}

/** Should the weekly body-weight check-in be shown for this week? */
export async function shouldAskCheckin(
  userId: UUID,
  weekStart: LocalDate = currentWeekStart(),
): Promise<boolean> {
  if (await getCheckinForWeek(userId, weekStart)) return false;
  const prompted = await getMeta(META_KEYS.checkinPromptedWeek);
  return prompted !== weekStart;
}

export async function markCheckinPrompted(
  weekStart: LocalDate = currentWeekStart(),
): Promise<void> {
  await setMeta(META_KEYS.checkinPromptedWeek, weekStart);
}

/**
 * Clear the "already asked" markers. Used when the user explicitly opens a
 * check-in from settings, so the sheet is never suppressed by the gate.
 */
export async function clearPromptMarkers(): Promise<void> {
  await setMeta(META_KEYS.sleepPromptedDate, null);
  await setMeta(META_KEYS.checkinPromptedWeek, null);
}
