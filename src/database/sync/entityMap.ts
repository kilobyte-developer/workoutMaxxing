/**
 * Per-entity sync descriptors.
 *
 * SQLite and Postgres disagree on two column types: SQLite has no boolean
 * (0/1 integers) and stores JSON as text. This map says which columns need
 * converting on the way out, and how each table resolves a conflict.
 *
 * Conflict strategies:
 *
 * - `immutable` — a workout log. Pushed with `ignoreDuplicates`, so once the
 *   server has the row a retry can never rewrite it. Logged history is a fact.
 * - `last_write_wins` — editable records (plans, profile, sleep, check-ins).
 *   Pushed as a normal upsert; a Postgres trigger additionally rejects writes
 *   carrying an older `updated_at` than the stored row, so an offline device
 *   coming back online cannot undo a newer edit made elsewhere.
 */

import type { SyncableEntity } from '@/types';

export type ConflictStrategy = 'immutable' | 'last_write_wins';

export interface EntityDescriptor {
  /** Remote table name. Identical to the local one for every entity. */
  table: string;
  /** Columns stored as 0/1 locally and boolean remotely. */
  booleanColumns: string[];
  /** Columns stored as JSON text locally and jsonb remotely. */
  jsonColumns: string[];
  conflict: ConflictStrategy;
  /** Column used to scope a pull to the signed-in user. */
  ownerColumn: 'user_id' | 'id';
  /** Columns that exist only locally and must be stripped before pushing. */
  localOnlyColumns?: string[];
}

export const ENTITY_MAP: Record<SyncableEntity, EntityDescriptor> = {
  profiles: {
    table: 'profiles',
    booleanColumns: ['share_workouts', 'share_weekly_summary', 'share_body_metrics'],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'id',
  },
  weekly_checkins: {
    table: 'weekly_checkins',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  sleep_logs: {
    table: 'sleep_logs',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  workout_plans: {
    table: 'workout_plans',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  plan_days: {
    table: 'plan_days',
    booleanColumns: ['is_rest_day'],
    jsonColumns: ['muscle_groups'],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  planned_exercises: {
    table: 'planned_exercises',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  workout_sessions: {
    table: 'workout_sessions',
    booleanColumns: [],
    jsonColumns: [],
    // A session row changes once, when it is finished, so it is editable.
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  workout_exercises: {
    table: 'workout_exercises',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  workout_sets: {
    table: 'workout_sets',
    booleanColumns: ['is_pr'],
    jsonColumns: [],
    conflict: 'immutable',
    ownerColumn: 'user_id',
  },
  personal_records: {
    table: 'personal_records',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'immutable',
    ownerColumn: 'user_id',
  },
  cardio_sessions: {
    table: 'cardio_sessions',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  cardio_segments: {
    table: 'cardio_segments',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  custom_exercises: {
    table: 'custom_exercises',
    booleanColumns: [],
    jsonColumns: ['muscle_groups'],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  ai_recommendations: {
    table: 'ai_recommendations',
    booleanColumns: [],
    jsonColumns: ['recommendation_json'],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  community_posts: {
    table: 'community_posts',
    booleanColumns: [],
    jsonColumns: ['metrics_json'],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  community_comments: {
    table: 'community_comments',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'last_write_wins',
    ownerColumn: 'user_id',
  },
  community_likes: {
    table: 'community_likes',
    booleanColumns: [],
    jsonColumns: [],
    conflict: 'immutable',
    ownerColumn: 'user_id',
  },
};

/**
 * Convert a local row snapshot into the JSON body Postgres expects: integers
 * become booleans, JSON text becomes real JSON, and local-only columns go.
 */
export function toRemoteBody(
  entity: SyncableEntity,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const descriptor = ENTITY_MAP[entity];
  const body: Record<string, unknown> = {};
  const localOnly = new Set(['sync_state', ...(descriptor.localOnlyColumns ?? [])]);

  for (const [key, value] of Object.entries(row)) {
    if (localOnly.has(key)) continue;

    if (descriptor.booleanColumns.includes(key)) {
      body[key] = value === 1 || value === true || value === '1';
      continue;
    }

    if (descriptor.jsonColumns.includes(key)) {
      if (value == null) {
        body[key] = null;
      } else if (typeof value === 'string') {
        try {
          body[key] = JSON.parse(value);
        } catch {
          // Not valid JSON: send it as a JSON string rather than dropping data.
          body[key] = value;
        }
      } else {
        body[key] = value;
      }
      continue;
    }

    body[key] = value;
  }

  return body;
}
