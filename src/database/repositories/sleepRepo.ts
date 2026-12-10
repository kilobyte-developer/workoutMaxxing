/**
 * Sleep log repository.
 *
 * One record per wake-up date. Writes go straight to SQLite and queue for
 * sync, so the check-in works with no connectivity and is never asked twice
 * for the same day.
 */

import type { ISODateTime, LocalDate, SleepLog, UUID } from '@/types';
import { all, first } from '../sqlite/db';
import { saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { addDays, todayLocalDate } from '@/utils/date';
import { validateSleepWindow } from '@/utils/sleep';

interface SleepRow {
  id: string;
  user_id: string;
  workout_date: string;
  sleep_started_at: string;
  wake_up_at: string;
  duration_minutes: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const map = (row: SleepRow): SleepLog => ({
  id: row.id,
  user_id: row.user_id,
  workout_date: row.workout_date,
  sleep_started_at: row.sleep_started_at,
  wake_up_at: row.wake_up_at,
  duration_minutes: row.duration_minutes,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as SleepLog['sync_state'],
  deleted_at: row.deleted_at,
});

export async function getSleepForDate(
  userId: UUID,
  date: LocalDate,
): Promise<SleepLog | null> {
  const row = await first<SleepRow>(
    `SELECT * FROM sleep_logs
      WHERE user_id = ? AND workout_date = ? AND deleted_at IS NULL`,
    [userId, date],
  );
  return row ? map(row) : null;
}

export async function hasSleepForDate(userId: UUID, date: LocalDate): Promise<boolean> {
  return (await getSleepForDate(userId, date)) != null;
}

export async function getSleepInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<SleepLog[]> {
  const rows = await all<SleepRow>(
    `SELECT * FROM sleep_logs
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ?
      ORDER BY workout_date ASC`,
    [userId, start, end],
  );
  return rows.map(map);
}

/** The last 7 nights including today, for the recovery snapshot. */
export async function getRecentSleep(userId: UUID, days = 7): Promise<SleepLog[]> {
  const today = todayLocalDate();
  return getSleepInRange(userId, addDays(today, -(days - 1)), today);
}

export interface SaveSleepInput {
  userId: UUID;
  sleepStartedAt: ISODateTime;
  wakeUpAt: ISODateTime;
}

export type SaveSleepResult =
  | { ok: true; log: SleepLog }
  | { ok: false; message: string };

/**
 * Validate and store a sleep session.
 *
 * The duration and the date it is filed under are both derived here rather
 * than taken from the caller, so an invalid pair of timestamps can never reach
 * the database.
 */
export async function saveSleep(input: SaveSleepInput): Promise<SaveSleepResult> {
  const validation = validateSleepWindow(input.sleepStartedAt, input.wakeUpAt);
  if (!validation.ok) return { ok: false, message: validation.message };

  const now = new Date().toISOString();
  const existing = await getSleepForDate(input.userId, validation.workoutDate);

  const record: SleepLog = {
    id: existing?.id ?? newId(),
    user_id: input.userId,
    workout_date: validation.workoutDate,
    sleep_started_at: input.sleepStartedAt,
    wake_up_at: input.wakeUpAt,
    duration_minutes: validation.durationMinutes,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  await saveRecord('sleep_logs', { ...record });
  return { ok: true, log: record };
}

/** Mean nightly minutes over a date range, or null when nothing is recorded. */
export async function averageSleepInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<{ average: number | null; nights: number }> {
  const row = await first<{ avg_minutes: number | null; nights: number }>(
    `SELECT AVG(duration_minutes) as avg_minutes, COUNT(*) as nights
       FROM sleep_logs
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );
  const nights = row?.nights ?? 0;
  return {
    average: nights > 0 && row?.avg_minutes != null ? Math.round(row.avg_minutes) : null,
    nights,
  };
}
