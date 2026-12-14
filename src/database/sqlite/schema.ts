/**
 * Local SQLite schema.
 *
 * SQLite is the primary store: every write the user makes lands here first and
 * synchronously enough to survive the app being killed a second later.
 * Supabase is the cloud source of truth *after* a successful push.
 *
 * Shape rules that hold for every synchronised table:
 *
 * - `id` is a device-generated UUID and the primary key, both here and in
 *   Postgres. That is what makes retries idempotent.
 * - `updated_at` is an ISO-8601 instant, used for last-write-wins on the
 *   editable tables.
 * - `sync_state` is `pending` | `synced` | `failed`, for the status indicator
 *   and so the pull phase never overwrites un-pushed local edits.
 * - `deleted_at` is a tombstone. Rows are never hard-deleted while a delete is
 *   still pending, or the deletion would never reach the server.
 *
 * Booleans are stored as INTEGER 0/1 and `muscle_groups` as a JSON array of
 * strings, which SQLite handles natively via `json_each` if ever needed.
 *
 * Migrations are append-only and keyed off `PRAGMA user_version`. Never edit a
 * shipped migration; add a new one.
 */

/** Columns shared by every synchronised table. */
const SYNC_COLUMNS = `
  updated_at TEXT NOT NULL,
  sync_state TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('pending','synced','failed')),
  deleted_at TEXT
`;

const MIGRATION_1 = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT,
  email TEXT,
  avatar_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  weight_unit TEXT NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg','lb')),
  community_visibility TEXT NOT NULL DEFAULT 'private' CHECK (community_visibility IN ('private','public')),
  share_workouts INTEGER NOT NULL DEFAULT 0,
  share_weekly_summary INTEGER NOT NULL DEFAULT 0,
  share_body_metrics INTEGER NOT NULL DEFAULT 0,
  reminder_weekday INTEGER NOT NULL DEFAULT 1,
  reminder_hour INTEGER NOT NULL DEFAULT 19,
  reminder_minute INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);

CREATE TABLE IF NOT EXISTS weekly_checkins (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  week_start_date TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  body_fat_percentage REAL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_checkins_user_week ON weekly_checkins (user_id, week_start_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_checkins_user_week ON weekly_checkins (user_id, week_start_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS sleep_logs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  sleep_started_at TEXT NOT NULL,
  wake_up_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_sleep_user_date ON sleep_logs (user_id, workout_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sleep_user_date ON sleep_logs (user_id, workout_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS workout_plans (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  week_start_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_plans_user_week ON workout_plans (user_id, week_start_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS plan_days (
  id TEXT PRIMARY KEY NOT NULL,
  plan_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  is_rest_day INTEGER NOT NULL DEFAULT 0,
  muscle_groups TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_plan_days_plan ON plan_days (plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_days_user_date ON plan_days (user_id, workout_date);
CREATE UNIQUE INDEX IF NOT EXISTS uq_plan_days_plan_date ON plan_days (plan_id, workout_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS planned_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  plan_day_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  exercise_name_snapshot TEXT NOT NULL,
  target_sets INTEGER NOT NULL DEFAULT 3,
  target_reps_min INTEGER NOT NULL DEFAULT 8,
  target_reps_max INTEGER NOT NULL DEFAULT 12,
  target_rest_seconds INTEGER NOT NULL DEFAULT 90,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_planned_day ON planned_exercises (plan_day_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_planned_user_exercise ON planned_exercises (user_id, exercise_id);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  completion_status TEXT NOT NULL DEFAULT 'in_progress' CHECK (completion_status IN ('in_progress','completed','abandoned')),
  plan_day_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON workout_sessions (user_id, workout_date DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON workout_sessions (user_id, completion_status);

CREATE TABLE IF NOT EXISTS workout_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  exercise_name_snapshot TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  target_sets INTEGER,
  target_reps_min INTEGER,
  target_reps_max INTEGER,
  target_rest_seconds INTEGER,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_wexercises_session ON workout_exercises (session_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_wexercises_user_exercise ON workout_exercises (user_id, exercise_id);

CREATE TABLE IF NOT EXISTS workout_sets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  workout_exercise_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  set_number INTEGER NOT NULL,
  weight_kg REAL NOT NULL DEFAULT 0,
  effective_load_kg REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  rest_before_seconds INTEGER,
  estimated_calories REAL NOT NULL DEFAULT 0,
  is_pr INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_sets_exercise_history ON workout_sets (user_id, exercise_id, workout_date DESC);
CREATE INDEX IF NOT EXISTS idx_sets_wexercise ON workout_sets (workout_exercise_id, set_number);
CREATE INDEX IF NOT EXISTS idx_sets_session ON workout_sets (session_id);
CREATE INDEX IF NOT EXISTS idx_sets_user_date ON workout_sets (user_id, workout_date DESC);

CREATE TABLE IF NOT EXISTS personal_records (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  exercise_name_snapshot TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('max_weight','rep_record','estimated_1rm')),
  source_set_id TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  reps INTEGER NOT NULL,
  value REAL NOT NULL,
  previous_value REAL,
  achieved_at TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_prs_user_exercise ON personal_records (user_id, exercise_id, achieved_at DESC);
CREATE INDEX IF NOT EXISTS idx_prs_user_date ON personal_records (user_id, workout_date DESC);
-- One record per (set, kind). This is what stops a re-synced set producing a
-- second PR row, and therefore a second celebration.
CREATE UNIQUE INDEX IF NOT EXISTS uq_prs_source ON personal_records (source_set_id, kind);

CREATE TABLE IF NOT EXISTS cardio_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  workout_session_id TEXT NOT NULL,
  workout_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cardio_session ON cardio_sessions (workout_session_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_cardio_user_date ON cardio_sessions (user_id, workout_date DESC);

CREATE TABLE IF NOT EXISTS cardio_segments (
  id TEXT PRIMARY KEY NOT NULL,
  cardio_session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('walking','jogging','running')),
  environment TEXT NOT NULL CHECK (environment IN ('treadmill','outdoor')),
  duration_seconds INTEGER NOT NULL,
  distance_km REAL,
  -- NOTE: the steps column is deliberately absent here and added by
  -- MIGRATION_2. Migrations are append-only, so a column added later must
  -- never also be written into an earlier migration CREATE TABLE: a fresh
  -- database runs every migration in order and would try to add it twice.
  estimated_calories REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_segments_session ON cardio_segments (cardio_session_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_segments_user ON cardio_segments (user_id);

CREATE TABLE IF NOT EXISTS custom_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_muscle_group TEXT NOT NULL,
  muscle_groups TEXT NOT NULL DEFAULT '[]',
  equipment TEXT NOT NULL,
  load_type TEXT NOT NULL DEFAULT 'external',
  description TEXT,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_custom_exercises_user ON custom_exercises (user_id);

CREATE TABLE IF NOT EXISTS ai_recommendations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  recommendation_type TEXT NOT NULL CHECK (recommendation_type IN ('plan_analysis','weekly_report','range_report')),
  recommendation_json TEXT NOT NULL,
  accepted_status TEXT NOT NULL DEFAULT 'pending' CHECK (accepted_status IN ('pending','accepted','rejected')),
  subject_id TEXT,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_ai_user_type ON ai_recommendations (user_id, recommendation_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_subject ON ai_recommendations (subject_id);

CREATE TABLE IF NOT EXISTS community_posts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  post_type TEXT NOT NULL CHECK (post_type IN ('progress','workout','pr','weekly_summary')),
  content TEXT NOT NULL,
  metrics_json TEXT,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_posts_user ON community_posts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON community_comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS community_likes (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ${SYNC_COLUMNS}
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_likes_post_user ON community_likes (post_id, user_id) WHERE deleted_at IS NULL;

-- ------------------------------------------------------------------
-- Sync infrastructure
-- ------------------------------------------------------------------

-- Persistent outbox. One row per (entity, entity_id): repeated offline edits to
-- the same record coalesce into a single pending operation carrying the latest
-- snapshot, instead of queueing N redundant pushes.
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('upsert','delete')),
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_outbox_entity ON outbox (entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_outbox_ready ON outbox (next_attempt_at, seq);

-- Per-entity pull cursors plus engine-wide bookkeeping.
CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT
);

-- Small app-level key/value store: onboarding flags, the date the sleep
-- check-in was last offered, cached report payloads.
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT
);
`;

/**
 * Adds automatic step capture to cardio segments.
 *
 * Nullable on purpose: null means "this segment predates step capture, or
 * was entered by hand", which is different from a recorded zero.
 */
const MIGRATION_2 = `
ALTER TABLE cardio_segments ADD COLUMN steps INTEGER;
`;

/**
 * Append-only migration list. The array index + 1 is the `user_version` the
 * migration brings the database to.
 */
export const MIGRATIONS: string[] = [MIGRATION_1, MIGRATION_2];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Tables whose rows are immutable logs: never overwritten by a later sync. */
export const IMMUTABLE_ENTITIES = new Set([
  'workout_sets',
  'personal_records',
  'community_likes',
]);

/**
 * Tables the pull phase reads from Supabase, in dependency order so that
 * parents land before children.
 */
export const PULL_ORDER = [
  'profiles',
  'custom_exercises',
  'weekly_checkins',
  'sleep_logs',
  'workout_plans',
  'plan_days',
  'planned_exercises',
  'workout_sessions',
  'workout_exercises',
  'workout_sets',
  'personal_records',
  'cardio_sessions',
  'cardio_segments',
  'ai_recommendations',
  'community_posts',
] as const;

/**
 * Push order is the same dependency order: a child row must never reach
 * Postgres before the parent its foreign key points at.
 */
export const PUSH_ORDER = [
  'profiles',
  'custom_exercises',
  'weekly_checkins',
  'sleep_logs',
  'workout_plans',
  'plan_days',
  'planned_exercises',
  'workout_sessions',
  'workout_exercises',
  'workout_sets',
  'personal_records',
  'cardio_sessions',
  'cardio_segments',
  'ai_recommendations',
  'community_posts',
  'community_comments',
  'community_likes',
] as const;
