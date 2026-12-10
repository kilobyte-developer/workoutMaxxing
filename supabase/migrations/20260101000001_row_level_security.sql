-- ===================================================================
-- WorkoutMaxxing — Row Level Security
-- ===================================================================
--
-- Default posture: a user can read and write **only their own rows**, on every
-- table. `auth.uid()` comes from the verified JWT, so a client cannot widen its
-- own access by sending a different user_id — an insert whose user_id does not
-- match the token is rejected by the `with check` clause.
--
-- The one deliberate exception is community content, and even there the private
-- tables stay locked: other people's posts are reachable only through the
-- controlled views in the next migration, which project a fixed set of
-- non-sensitive columns and filter to profiles that opted in.
--
-- Private fitness data — body weight, body fat, sleep, plans, sessions, sets,
-- records, cardio, AI analyses — has no cross-user read path at all.
-- ===================================================================

-- -------------------------------------------------------------------
-- Helper: is a post publicly visible?
-- -------------------------------------------------------------------
-- Used by the comment and like policies so a user cannot attach a comment or a
-- like to a post they have no business seeing (for example by guessing an id
-- belonging to a private profile).
--
-- `security definer` is required: the check has to read the *author's* profile
-- row, which the caller's own RLS policy would hide. The function returns a
-- single boolean and leaks nothing else, the search_path is pinned, and
-- execute is granted only to authenticated users.
create or replace function public.is_post_publicly_visible(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.community_posts p
      join public.profiles pr on pr.id = p.user_id
     where p.id = target_post_id
       and p.deleted_at is null
       and pr.deleted_at is null
       and pr.community_visibility = 'public'
  );
$$;

revoke all on function public.is_post_publicly_visible(uuid) from public;
grant execute on function public.is_post_publicly_visible(uuid) to authenticated;

-- -------------------------------------------------------------------
-- Enable RLS everywhere
-- -------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.weekly_checkins     enable row level security;
alter table public.sleep_logs          enable row level security;
alter table public.custom_exercises    enable row level security;
alter table public.workout_plans       enable row level security;
alter table public.plan_days           enable row level security;
alter table public.planned_exercises   enable row level security;
alter table public.workout_sessions    enable row level security;
alter table public.workout_exercises   enable row level security;
alter table public.workout_sets        enable row level security;
alter table public.personal_records    enable row level security;
alter table public.cardio_sessions     enable row level security;
alter table public.cardio_segments     enable row level security;
alter table public.ai_recommendations  enable row level security;
alter table public.community_posts     enable row level security;
alter table public.community_comments  enable row level security;
alter table public.community_likes     enable row level security;

-- Force RLS for the table owner too, so a mistakenly-owner-privileged
-- connection does not bypass these policies.
alter table public.weekly_checkins     force row level security;
alter table public.sleep_logs          force row level security;
alter table public.workout_sets        force row level security;
alter table public.personal_records    force row level security;

-- -------------------------------------------------------------------
-- profiles — strictly own row
-- -------------------------------------------------------------------
-- Note there is intentionally **no** policy exposing other users' profile
-- rows. `profiles` holds the email address, and column-level RLS does not
-- exist, so cross-user access to display_name/avatar_url is served by the
-- `community_profiles` view instead.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- -------------------------------------------------------------------
-- Owner-only tables
-- -------------------------------------------------------------------
-- Same four policies for every table keyed on user_id. Written out rather than
-- generated so that `supabase db diff` output stays readable and a reviewer can
-- see each table's rules explicitly.

-- weekly_checkins
drop policy if exists checkins_select_own on public.weekly_checkins;
create policy checkins_select_own on public.weekly_checkins
  for select using (auth.uid() = user_id);
drop policy if exists checkins_insert_own on public.weekly_checkins;
create policy checkins_insert_own on public.weekly_checkins
  for insert with check (auth.uid() = user_id);
drop policy if exists checkins_update_own on public.weekly_checkins;
create policy checkins_update_own on public.weekly_checkins
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists checkins_delete_own on public.weekly_checkins;
create policy checkins_delete_own on public.weekly_checkins
  for delete using (auth.uid() = user_id);

-- sleep_logs
drop policy if exists sleep_select_own on public.sleep_logs;
create policy sleep_select_own on public.sleep_logs
  for select using (auth.uid() = user_id);
drop policy if exists sleep_insert_own on public.sleep_logs;
create policy sleep_insert_own on public.sleep_logs
  for insert with check (auth.uid() = user_id);
drop policy if exists sleep_update_own on public.sleep_logs;
create policy sleep_update_own on public.sleep_logs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists sleep_delete_own on public.sleep_logs;
create policy sleep_delete_own on public.sleep_logs
  for delete using (auth.uid() = user_id);

-- custom_exercises
drop policy if exists custom_exercises_select_own on public.custom_exercises;
create policy custom_exercises_select_own on public.custom_exercises
  for select using (auth.uid() = user_id);
drop policy if exists custom_exercises_insert_own on public.custom_exercises;
create policy custom_exercises_insert_own on public.custom_exercises
  for insert with check (auth.uid() = user_id);
drop policy if exists custom_exercises_update_own on public.custom_exercises;
create policy custom_exercises_update_own on public.custom_exercises
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists custom_exercises_delete_own on public.custom_exercises;
create policy custom_exercises_delete_own on public.custom_exercises
  for delete using (auth.uid() = user_id);

-- workout_plans
drop policy if exists plans_select_own on public.workout_plans;
create policy plans_select_own on public.workout_plans
  for select using (auth.uid() = user_id);
drop policy if exists plans_insert_own on public.workout_plans;
create policy plans_insert_own on public.workout_plans
  for insert with check (auth.uid() = user_id);
drop policy if exists plans_update_own on public.workout_plans;
create policy plans_update_own on public.workout_plans
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists plans_delete_own on public.workout_plans;
create policy plans_delete_own on public.workout_plans
  for delete using (auth.uid() = user_id);

-- plan_days
drop policy if exists plan_days_select_own on public.plan_days;
create policy plan_days_select_own on public.plan_days
  for select using (auth.uid() = user_id);
drop policy if exists plan_days_insert_own on public.plan_days;
create policy plan_days_insert_own on public.plan_days
  for insert with check (auth.uid() = user_id);
drop policy if exists plan_days_update_own on public.plan_days;
create policy plan_days_update_own on public.plan_days
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists plan_days_delete_own on public.plan_days;
create policy plan_days_delete_own on public.plan_days
  for delete using (auth.uid() = user_id);

-- planned_exercises
drop policy if exists planned_select_own on public.planned_exercises;
create policy planned_select_own on public.planned_exercises
  for select using (auth.uid() = user_id);
drop policy if exists planned_insert_own on public.planned_exercises;
create policy planned_insert_own on public.planned_exercises
  for insert with check (auth.uid() = user_id);
drop policy if exists planned_update_own on public.planned_exercises;
create policy planned_update_own on public.planned_exercises
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists planned_delete_own on public.planned_exercises;
create policy planned_delete_own on public.planned_exercises
  for delete using (auth.uid() = user_id);

-- workout_sessions
drop policy if exists sessions_select_own on public.workout_sessions;
create policy sessions_select_own on public.workout_sessions
  for select using (auth.uid() = user_id);
drop policy if exists sessions_insert_own on public.workout_sessions;
create policy sessions_insert_own on public.workout_sessions
  for insert with check (auth.uid() = user_id);
drop policy if exists sessions_update_own on public.workout_sessions;
create policy sessions_update_own on public.workout_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists sessions_delete_own on public.workout_sessions;
create policy sessions_delete_own on public.workout_sessions
  for delete using (auth.uid() = user_id);

-- workout_exercises
drop policy if exists wexercises_select_own on public.workout_exercises;
create policy wexercises_select_own on public.workout_exercises
  for select using (auth.uid() = user_id);
drop policy if exists wexercises_insert_own on public.workout_exercises;
create policy wexercises_insert_own on public.workout_exercises
  for insert with check (auth.uid() = user_id);
drop policy if exists wexercises_update_own on public.workout_exercises;
create policy wexercises_update_own on public.workout_exercises
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists wexercises_delete_own on public.workout_exercises;
create policy wexercises_delete_own on public.workout_exercises
  for delete using (auth.uid() = user_id);

-- workout_sets
drop policy if exists sets_select_own on public.workout_sets;
create policy sets_select_own on public.workout_sets
  for select using (auth.uid() = user_id);
drop policy if exists sets_insert_own on public.workout_sets;
create policy sets_insert_own on public.workout_sets
  for insert with check (auth.uid() = user_id);
drop policy if exists sets_update_own on public.workout_sets;
create policy sets_update_own on public.workout_sets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists sets_delete_own on public.workout_sets;
create policy sets_delete_own on public.workout_sets
  for delete using (auth.uid() = user_id);

-- personal_records
drop policy if exists prs_select_own on public.personal_records;
create policy prs_select_own on public.personal_records
  for select using (auth.uid() = user_id);
drop policy if exists prs_insert_own on public.personal_records;
create policy prs_insert_own on public.personal_records
  for insert with check (auth.uid() = user_id);
drop policy if exists prs_update_own on public.personal_records;
create policy prs_update_own on public.personal_records
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists prs_delete_own on public.personal_records;
create policy prs_delete_own on public.personal_records
  for delete using (auth.uid() = user_id);

-- cardio_sessions
drop policy if exists cardio_select_own on public.cardio_sessions;
create policy cardio_select_own on public.cardio_sessions
  for select using (auth.uid() = user_id);
drop policy if exists cardio_insert_own on public.cardio_sessions;
create policy cardio_insert_own on public.cardio_sessions
  for insert with check (auth.uid() = user_id);
drop policy if exists cardio_update_own on public.cardio_sessions;
create policy cardio_update_own on public.cardio_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists cardio_delete_own on public.cardio_sessions;
create policy cardio_delete_own on public.cardio_sessions
  for delete using (auth.uid() = user_id);

-- cardio_segments
drop policy if exists segments_select_own on public.cardio_segments;
create policy segments_select_own on public.cardio_segments
  for select using (auth.uid() = user_id);
drop policy if exists segments_insert_own on public.cardio_segments;
create policy segments_insert_own on public.cardio_segments
  for insert with check (auth.uid() = user_id);
drop policy if exists segments_update_own on public.cardio_segments;
create policy segments_update_own on public.cardio_segments
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists segments_delete_own on public.cardio_segments;
create policy segments_delete_own on public.cardio_segments
  for delete using (auth.uid() = user_id);

-- ai_recommendations
drop policy if exists ai_select_own on public.ai_recommendations;
create policy ai_select_own on public.ai_recommendations
  for select using (auth.uid() = user_id);
drop policy if exists ai_insert_own on public.ai_recommendations;
create policy ai_insert_own on public.ai_recommendations
  for insert with check (auth.uid() = user_id);
drop policy if exists ai_update_own on public.ai_recommendations;
create policy ai_update_own on public.ai_recommendations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists ai_delete_own on public.ai_recommendations;
create policy ai_delete_own on public.ai_recommendations
  for delete using (auth.uid() = user_id);

-- -------------------------------------------------------------------
-- community_posts
-- -------------------------------------------------------------------
-- Writes are own-row only. Reads are own-row only *on the table*: everyone
-- else's posts are served by the `community_feed` view, which applies the
-- public-profile filter and projects a fixed column list. Keeping the table
-- itself private means a client cannot `select *` its way to anything the view
-- does not expose.
drop policy if exists posts_select_own on public.community_posts;
create policy posts_select_own on public.community_posts
  for select using (auth.uid() = user_id);

drop policy if exists posts_insert_own on public.community_posts;
create policy posts_insert_own on public.community_posts
  for insert with check (auth.uid() = user_id);

drop policy if exists posts_update_own on public.community_posts;
create policy posts_update_own on public.community_posts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists posts_delete_own on public.community_posts;
create policy posts_delete_own on public.community_posts
  for delete using (auth.uid() = user_id);

-- -------------------------------------------------------------------
-- community_comments
-- -------------------------------------------------------------------
-- A user may write a comment on any post that is publicly visible, and may
-- read back their own. Reading the whole thread goes through
-- `community_comments_view`.
drop policy if exists comments_select_own on public.community_comments;
create policy comments_select_own on public.community_comments
  for select using (auth.uid() = user_id);

drop policy if exists comments_insert_own on public.community_comments;
create policy comments_insert_own on public.community_comments
  for insert with check (
    auth.uid() = user_id
    and public.is_post_publicly_visible(post_id)
  );

drop policy if exists comments_update_own on public.community_comments;
create policy comments_update_own on public.community_comments
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists comments_delete_own on public.community_comments;
create policy comments_delete_own on public.community_comments
  for delete using (auth.uid() = user_id);

-- -------------------------------------------------------------------
-- community_likes
-- -------------------------------------------------------------------
-- Own likes only. The client reads these purely to know which posts it has
-- already liked; aggregate counts come from the feed view.
drop policy if exists likes_select_own on public.community_likes;
create policy likes_select_own on public.community_likes
  for select using (auth.uid() = user_id);

drop policy if exists likes_insert_own on public.community_likes;
create policy likes_insert_own on public.community_likes
  for insert with check (
    auth.uid() = user_id
    and public.is_post_publicly_visible(post_id)
  );

drop policy if exists likes_update_own on public.community_likes;
create policy likes_update_own on public.community_likes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists likes_delete_own on public.community_likes;
create policy likes_delete_own on public.community_likes
  for delete using (auth.uid() = user_id);
