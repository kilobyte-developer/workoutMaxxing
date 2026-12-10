/**
 * Weekly body-composition check-in repository.
 *
 * One measurement per week, keyed on the Monday of the week it belongs to, so
 * recording it late (or on the Tuesday after a skipped Sunday prompt) still
 * files it against the correct week.
 */

import type { ISODateTime, LocalDate, UUID, WeeklyCheckin } from '@/types';
import { all, first } from '../sqlite/db';
import { saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { currentWeekStart, weekStartDate } from '@/utils/date';

interface CheckinRow {
  id: string;
  user_id: string;
  week_start_date: string;
  weight_kg: number;
  body_fat_percentage: number | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const map = (row: CheckinRow): WeeklyCheckin => ({
  id: row.id,
  user_id: row.user_id,
  week_start_date: row.week_start_date,
  weight_kg: row.weight_kg,
  body_fat_percentage: row.body_fat_percentage,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as WeeklyCheckin['sync_state'],
  deleted_at: row.deleted_at,
});

export async function getCheckinForWeek(
  userId: UUID,
  weekStart: LocalDate,
): Promise<WeeklyCheckin | null> {
  const row = await first<CheckinRow>(
    `SELECT * FROM weekly_checkins
      WHERE user_id = ? AND week_start_date = ? AND deleted_at IS NULL`,
    [userId, weekStart],
  );
  return row ? map(row) : null;
}

export async function getLatestCheckin(userId: UUID): Promise<WeeklyCheckin | null> {
  const row = await first<CheckinRow>(
    `SELECT * FROM weekly_checkins
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY week_start_date DESC LIMIT 1`,
    [userId],
  );
  return row ? map(row) : null;
}

/** The two most recent check-ins, for the week-on-week delta on the dashboard. */
export async function getRecentCheckins(userId: UUID, limit = 2): Promise<WeeklyCheckin[]> {
  const rows = await all<CheckinRow>(
    `SELECT * FROM weekly_checkins
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY week_start_date DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(map);
}

export async function getCheckinHistory(userId: UUID, limit = 52): Promise<WeeklyCheckin[]> {
  const rows = await all<CheckinRow>(
    `SELECT * FROM weekly_checkins
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY week_start_date ASC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(map);
}

export async function getCheckinsInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<WeeklyCheckin[]> {
  const rows = await all<CheckinRow>(
    `SELECT * FROM weekly_checkins
      WHERE user_id = ? AND deleted_at IS NULL
        AND week_start_date BETWEEN ? AND ?
      ORDER BY week_start_date ASC`,
    [userId, start, end],
  );
  return rows.map(map);
}

/** The body weight to use for calorie estimates: the most recent measurement. */
export async function getCurrentBodyWeightKg(userId: UUID): Promise<number | null> {
  const latest = await getLatestCheckin(userId);
  return latest?.weight_kg ?? null;
}

export interface SaveCheckinInput {
  userId: UUID;
  weightKg: number;
  bodyFatPercentage?: number | null;
  /** Defaults to the current week. Pass a date to file it against that week. */
  forDate?: LocalDate;
}

/**
 * Save (or correct) a week's check-in. Re-saving the same week updates the
 * existing row rather than creating a second one, which keeps the unique index
 * on `(user_id, week_start_date)` satisfied.
 */
export async function saveCheckin(input: SaveCheckinInput): Promise<WeeklyCheckin> {
  const weekStart = input.forDate ? weekStartDate(input.forDate) : currentWeekStart();
  const now: ISODateTime = new Date().toISOString();
  const existing = await getCheckinForWeek(input.userId, weekStart);

  const record: WeeklyCheckin = {
    id: existing?.id ?? newId(),
    user_id: input.userId,
    week_start_date: weekStart,
    weight_kg: round1(input.weightKg),
    body_fat_percentage:
      input.bodyFatPercentage == null ? null : round1(input.bodyFatPercentage),
    created_at: existing?.created_at ?? now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  await saveRecord('weekly_checkins', { ...record });
  return record;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
