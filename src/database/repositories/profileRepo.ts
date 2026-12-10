/**
 * Profile repository.
 *
 * The profile row is created locally the first time a user signs in, so the
 * app is fully usable before the first successful sync. Privacy defaults are
 * deliberately restrictive: `private` visibility and every sharing switch off,
 * including the separate body-metrics switch.
 */

import type { CommunityVisibility, ISODateTime, Profile, UUID, WeightUnit } from '@/types';
import { all, first, toBool } from '../sqlite/db';
import { saveRecord } from '../sync/records';
import { deviceTimezone } from '@/utils/date';

interface ProfileRow {
  id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  timezone: string;
  weight_unit: string;
  community_visibility: string;
  share_workouts: number;
  share_weekly_summary: number;
  share_body_metrics: number;
  reminder_weekday: number;
  reminder_hour: number;
  reminder_minute: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    display_name: row.display_name,
    email: row.email,
    avatar_url: row.avatar_url,
    timezone: row.timezone,
    weight_unit: (row.weight_unit === 'lb' ? 'lb' : 'kg') as WeightUnit,
    community_visibility: (row.community_visibility === 'public'
      ? 'public'
      : 'private') as CommunityVisibility,
    share_workouts: toBool(row.share_workouts),
    share_weekly_summary: toBool(row.share_weekly_summary),
    share_body_metrics: toBool(row.share_body_metrics),
    reminder_weekday: row.reminder_weekday,
    reminder_hour: row.reminder_hour,
    reminder_minute: row.reminder_minute,
    created_at: row.created_at,
    updated_at: row.updated_at,
    sync_state: row.sync_state as Profile['sync_state'],
    deleted_at: row.deleted_at,
  };
}

export async function getProfile(userId: UUID): Promise<Profile | null> {
  const row = await first<ProfileRow>(
    'SELECT * FROM profiles WHERE id = ? AND deleted_at IS NULL',
    [userId],
  );
  return row ? mapProfile(row) : null;
}

/** Any locally cached profile, used to render before auth resolves. */
export async function getAnyProfile(): Promise<Profile | null> {
  const rows = await all<ProfileRow>(
    'SELECT * FROM profiles WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1',
  );
  const row = rows[0];
  return row ? mapProfile(row) : null;
}

export interface AuthProfileInput {
  id: UUID;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * Create the profile on first sign-in, or refresh the identity fields Google
 * owns. Never touches the user's own preferences on an existing row.
 */
export async function ensureProfile(input: AuthProfileInput): Promise<Profile> {
  const existing = await getProfile(input.id);
  const now: ISODateTime = new Date().toISOString();

  if (existing) {
    const identityChanged =
      existing.email !== input.email ||
      (input.displayName != null && existing.display_name !== input.displayName) ||
      (input.avatarUrl != null && existing.avatar_url !== input.avatarUrl);

    if (!identityChanged) return existing;

    const updated: Profile = {
      ...existing,
      email: input.email,
      display_name: input.displayName ?? existing.display_name,
      avatar_url: input.avatarUrl ?? existing.avatar_url,
      updated_at: now,
      sync_state: 'pending',
    };
    await saveRecord('profiles', toRow(updated));
    return updated;
  }

  const created: Profile = {
    id: input.id,
    display_name: input.displayName,
    email: input.email,
    avatar_url: input.avatarUrl,
    timezone: deviceTimezone(),
    weight_unit: 'kg',
    community_visibility: 'private',
    share_workouts: false,
    share_weekly_summary: false,
    share_body_metrics: false,
    // Sunday 19:00 local, as specified.
    reminder_weekday: 1,
    reminder_hour: 19,
    reminder_minute: 0,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };
  await saveRecord('profiles', toRow(created));
  return created;
}

export type ProfilePatch = Partial<
  Pick<
    Profile,
    | 'display_name'
    | 'weight_unit'
    | 'timezone'
    | 'community_visibility'
    | 'share_workouts'
    | 'share_weekly_summary'
    | 'share_body_metrics'
    | 'reminder_weekday'
    | 'reminder_hour'
    | 'reminder_minute'
  >
>;

export async function updateProfile(userId: UUID, patch: ProfilePatch): Promise<Profile | null> {
  const existing = await getProfile(userId);
  if (!existing) return null;

  const next: Profile = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString(),
    sync_state: 'pending',
  };

  // Turning the profile private withdraws every sharing switch with it, so a
  // private profile can never retain an active share preference.
  if (next.community_visibility === 'private') {
    next.share_workouts = false;
    next.share_weekly_summary = false;
    next.share_body_metrics = false;
  }

  await saveRecord('profiles', toRow(next));
  return next;
}

function toRow(profile: Profile): Record<string, unknown> {
  return {
    id: profile.id,
    display_name: profile.display_name,
    email: profile.email,
    avatar_url: profile.avatar_url,
    timezone: profile.timezone,
    weight_unit: profile.weight_unit,
    community_visibility: profile.community_visibility,
    share_workouts: profile.share_workouts ? 1 : 0,
    share_weekly_summary: profile.share_weekly_summary ? 1 : 0,
    share_body_metrics: profile.share_body_metrics ? 1 : 0,
    reminder_weekday: profile.reminder_weekday,
    reminder_hour: profile.reminder_hour,
    reminder_minute: profile.reminder_minute,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
    deleted_at: profile.deleted_at,
  };
}
