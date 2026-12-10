-- ===================================================================
-- WorkoutMaxxing — initial schema
-- ===================================================================
--
-- Design notes that apply to every table here:
--
-- * **Primary keys are client-generated UUIDs.** The device creates the id
--   before the row ever reaches the network, so every push is an idempotent
--   `upsert` on a value the client already owns. A request that times out and
--   is retried converges on the same row instead of duplicating a workout.
--   A `gen_random_uuid()` default exists only as a safety net for rows
--   inserted by hand in the dashboard.
--
-- * **`updated_at` is supplied by the client**, not by `now()`. It is the basis
--   for last-write-wins on editable tables (see the conflict triggers
--   migration). A server-generated timestamp would make an offline device's
--   edit always look older than it is.
--
-- * **Deletes are soft.** Every table carries `deleted_at`. A device that
--   deletes a row while offline needs the deletion to propagate, which a hard
--   delete cannot do. Partial unique indexes are scoped to
--   `deleted_at IS NULL` so a deleted row never blocks a new one.
--
-- * **Dates.** `workout_date`, `week_start_date` and friends are `date`
--   columns holding the user's *local* calendar day. Instants are
--   `timestamptz`.
--
-- Row Level Security is enabled in the next migration. Nothing here is
-- readable until those policies exist.
-- ===================================================================

create extension if not exists "pgcrypto";

-- -------------------------------------------------------------------
-- profiles
-- -------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  email text,
  avatar_url text,
  timezone text not null default 'UTC',
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  community_visibility text not null default 'private'
    check (community_visibility in ('private', 'public')),
  -- Sharing switches. All default to false: a public profile still shares
  -- nothing until the user turns a specific switch on.
  share_workouts boolean not null default false,
  share_weekly_summary boolean not null default false,
  -- Body measurements are private even on a public profile. This is a separate,
  -- explicit opt-in, never implied by `community_visibility`.
  share_body_metrics boolean not null default false,
  -- Weekly planning reminder, in the user's local time. 1 = Sunday.
  reminder_weekday smallint not null default 1 check (reminder_weekday between 1 and 7),
  reminder_hour smallint not null default 19 check (reminder_hour between 0 and 23),
  reminder_minute smallint not null default 0 check (reminder_minute between 0 and 59),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

comment on table public.profiles is
  'One row per authenticated user. Created by the client on first sign-in so the app is usable before the first successful sync.';
comment on column public.profiles.share_body_metrics is
  'Separate opt-in for body weight / body fat in shared posts. Never implied by community_visibility.';

-- -------------------------------------------------------------------
-- weekly_checkins
-- -------------------------------------------------------------------
create table if not exists public.weekly_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Monday of the week the measurement belongs to.
  week_start_date date not null,
  weight_kg numeric(6, 2) not null check (weight_kg > 0 and weight_kg < 500),
  body_fat_percentage numeric(4, 1) check (body_fat_percentage > 0 and body_fat_percentage < 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_checkins_user_week
  on public.weekly_checkins (user_id, week_start_date desc);
create unique index if not exists uq_checkins_user_week
  on public.weekly_checkins (user_id, week_start_date)
  where deleted_at is null;

-- -------------------------------------------------------------------
-- sleep_logs
-- -------------------------------------------------------------------
create table if not exists public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The local date the user *woke up* on. Sleep is always attributed to the
  -- wake-up date, which is what makes midnight-crossing unambiguous.
  workout_date date not null,
  sleep_started_at timestamptz not null,
  wake_up_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Two absolute instants, in order. Rejects an inverted pair at the database
  -- level as well as in the app.
  constraint sleep_sequence_valid check (wake_up_at > sleep_started_at)
);

create index if not exists idx_sleep_user_date
  on public.sleep_logs (user_id, workout_date desc);
create unique index if not exists uq_sleep_user_date
  on public.sleep_logs (user_id, workout_date)
  where deleted_at is null;

comment on column public.sleep_logs.workout_date is
  'Local date of waking up. A session from Sunday 23:00 to Monday 06:00 is filed against Monday.';

-- -------------------------------------------------------------------
-- custom_exercises
-- -------------------------------------------------------------------
create table if not exists public.custom_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  primary_muscle_group text not null,
  muscle_groups jsonb not null default '[]'::jsonb,
  equipment text not null,
  load_type text not null default 'external'
    check (load_type in ('external', 'bodyweight', 'assisted', 'isometric')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_custom_exercises_user on public.custom_exercises (user_id);

comment on table public.custom_exercises is
  'User-created exercises. Historical rows reference exercises by a text id and also store a name snapshot, so deleting one never corrupts past workouts.';

-- -------------------------------------------------------------------
-- workout_plans / plan_days / planned_exercises
-- -------------------------------------------------------------------
create table if not exists public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start_date date not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index if not exists uq_plans_user_week
  on public.workout_plans (user_id, week_start_date)
  where deleted_at is null;

create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.workout_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_date date not null,
  is_rest_day boolean not null default false,
  -- One or two muscle groups, as a JSON array of strings.
  muscle_groups jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_plan_days_plan on public.plan_days (plan_id);
create index if not exists idx_plan_days_user_date on public.plan_days (user_id, workout_date);
create unique index if not exists uq_plan_days_plan_date
  on public.plan_days (plan_id, workout_date)
  where deleted_at is null;

create table if not exists public.planned_exercises (
  id uuid primary key default gen_random_uuid(),
  plan_day_id uuid not null references public.plan_days (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null,
  -- Captured at planning time so a renamed or removed catalogue entry cannot
  -- rewrite what the user actually planned.
  exercise_name_snapshot text not null,
  target_sets smallint not null default 3 check (target_sets between 1 and 30),
  target_reps_min smallint not null default 8 check (target_reps_min between 1 and 600),
  target_reps_max smallint not null default 12 check (target_reps_max between 1 and 600),
  target_rest_seconds integer not null default 90 check (target_rest_seconds between 0 and 3600),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_planned_day
  on public.planned_exercises (plan_day_id, sort_order);
create index if not exists idx_planned_user_exercise
  on public.planned_exercises (user_id, exercise_id);

-- -------------------------------------------------------------------
-- workout_sessions / workout_exercises / workout_sets
-- -------------------------------------------------------------------
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_date date not null,
  started_at timestamptz not null,
  completed_at timestamptz,
  completion_status text not null default 'in_progress'
    check (completion_status in ('in_progress', 'completed', 'abandoned')),
  plan_day_id uuid references public.plan_days (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_sessions_user_date
  on public.workout_sessions (user_id, workout_date desc);
create index if not exists idx_sessions_status
  on public.workout_sessions (user_id, completion_status);

create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null,
  exercise_name_snapshot text not null,
  sort_order smallint not null default 0,
  target_sets smallint,
  target_reps_min smallint,
  target_reps_max smallint,
  target_rest_seconds integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_wexercises_session
  on public.workout_exercises (session_id, sort_order);
create index if not exists idx_wexercises_user_exercise
  on public.workout_exercises (user_id, exercise_id);

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_exercise_id uuid not null
    references public.workout_exercises (id) on delete cascade,
  -- Denormalised so exercise history and PR queries need no three-table join.
  exercise_id text not null,
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  workout_date date not null,
  set_number smallint not null check (set_number > 0),
  -- What the user typed.
  weight_kg numeric(7, 2) not null default 0 check (weight_kg >= 0),
  -- Kilograms actually moved, after accounting for bodyweight and assisted
  -- exercises. Volume totals are summed from this, not from weight_kg.
  effective_load_kg numeric(7, 2) not null default 0 check (effective_load_kg >= 0),
  reps smallint not null default 0 check (reps >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  -- Actual rest taken before this set, measured by the in-app timer.
  rest_before_seconds integer check (rest_before_seconds >= 0),
  estimated_calories numeric(7, 2) not null default 0 check (estimated_calories >= 0),
  is_pr boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_sets_exercise_history
  on public.workout_sets (user_id, exercise_id, workout_date desc);
create index if not exists idx_sets_wexercise
  on public.workout_sets (workout_exercise_id, set_number);
create index if not exists idx_sets_session on public.workout_sets (session_id);
create index if not exists idx_sets_user_date
  on public.workout_sets (user_id, workout_date desc);

comment on column public.workout_sets.effective_load_kg is
  'Kilograms actually moved. For a weighted pull-up this is bodyweight plus added load; for an assisted machine it is bodyweight minus assistance; for an isometric hold it is 0.';

-- -------------------------------------------------------------------
-- personal_records
-- -------------------------------------------------------------------
create table if not exists public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null,
  exercise_name_snapshot text not null,
  kind text not null check (kind in ('max_weight', 'rep_record', 'estimated_1rm')),
  -- The set that produced the record. Together with the unique index below,
  -- this is what stops a re-synced set creating a second record row.
  source_set_id uuid not null references public.workout_sets (id) on delete cascade,
  weight_kg numeric(7, 2) not null,
  reps smallint not null,
  value numeric(8, 2) not null,
  previous_value numeric(8, 2),
  achieved_at timestamptz not null,
  workout_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_prs_user_exercise
  on public.personal_records (user_id, exercise_id, achieved_at desc);
create index if not exists idx_prs_user_date
  on public.personal_records (user_id, workout_date desc);
-- One record per (set, kind), enforced server side as well as locally.
create unique index if not exists uq_prs_source
  on public.personal_records (source_set_id, kind);

-- -------------------------------------------------------------------
-- cardio_sessions / cardio_segments
-- -------------------------------------------------------------------
create table if not exists public.cardio_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_session_id uuid not null
    references public.workout_sessions (id) on delete cascade,
  workout_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index if not exists uq_cardio_session
  on public.cardio_sessions (workout_session_id)
  where deleted_at is null;
create index if not exists idx_cardio_user_date
  on public.cardio_sessions (user_id, workout_date desc);

create table if not exists public.cardio_segments (
  id uuid primary key default gen_random_uuid(),
  cardio_session_id uuid not null
    references public.cardio_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_type text not null check (activity_type in ('walking', 'jogging', 'running')),
  environment text not null check (environment in ('treadmill', 'outdoor')),
  duration_seconds integer not null check (duration_seconds > 0),
  distance_km numeric(6, 3) check (distance_km >= 0),
  -- Estimated per segment from that segment's own activity and derived speed.
  -- A session total is the sum of these, never a re-estimate of the whole.
  estimated_calories numeric(7, 2) not null default 0 check (estimated_calories >= 0),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_segments_session
  on public.cardio_segments (cardio_session_id, sort_order);
create index if not exists idx_segments_user on public.cardio_segments (user_id);

-- -------------------------------------------------------------------
-- ai_recommendations
-- -------------------------------------------------------------------
create table if not exists public.ai_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  recommendation_type text not null
    check (recommendation_type in ('plan_analysis', 'weekly_report', 'range_report')),
  recommendation_json jsonb not null,
  -- The user's decision. AI output is never applied to a plan automatically;
  -- this only records what they chose to do with it.
  accepted_status text not null default 'pending'
    check (accepted_status in ('pending', 'accepted', 'rejected')),
  subject_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_ai_user_type
  on public.ai_recommendations (user_id, recommendation_type, created_at desc);
create index if not exists idx_ai_subject on public.ai_recommendations (subject_id);

-- -------------------------------------------------------------------
-- community_posts / community_comments / community_likes
-- -------------------------------------------------------------------
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  post_type text not null check (post_type in ('progress', 'workout', 'pr', 'weekly_summary')),
  content text not null check (char_length(content) between 1 and 2000),
  -- Only non-sensitive, user-approved stats. Body measurements are stripped by
  -- the client unless share_body_metrics is on.
  metrics_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_posts_user on public.community_posts (user_id, created_at desc);
create index if not exists idx_posts_created on public.community_posts (created_at desc)
  where deleted_at is null;

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_comments_post
  on public.community_comments (post_id, created_at);

create table if not exists public.community_likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- One like per (post, user). A double tap, or a retried request, cannot
-- produce two likes.
create unique index if not exists uq_likes_post_user
  on public.community_likes (post_id, user_id)
  where deleted_at is null;
create index if not exists idx_likes_post on public.community_likes (post_id)
  where deleted_at is null;
