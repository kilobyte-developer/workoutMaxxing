-- ===================================================================
-- WorkoutMaxxing — conflict resolution
-- ===================================================================
--
-- The app is offline-first, so two devices (or one device and a stale queue)
-- can try to write the same row. The resolution strategy differs by the nature
-- of the data, and both halves are enforced here rather than trusted to the
-- client:
--
-- 1. **Immutable logs** — `workout_sets` and `personal_records`. A logged set
--    is a historical fact. Once the server has it, nothing may rewrite its
--    measurements. The client already pushes these with `ON CONFLICT DO
--    NOTHING`; `protect_immutable_log()` makes that a guarantee rather than a
--    convention. Only the tombstone columns may change, so an explicit delete
--    (a mis-typed set the user corrected) still propagates.
--
-- 2. **Editable records** — profiles, plans, plan days, planned exercises,
--    sessions, check-ins, sleep, cardio, AI analyses, posts. Last write wins,
--    decided by the client-supplied `updated_at`. `reject_stale_update()`
--    silently discards an update carrying an older timestamp than the stored
--    row, so a device coming back online after a week cannot undo a newer edit
--    made elsewhere.
--
-- Both triggers are `before update` and work by returning a row: returning
-- `old` is a no-op, returning `new` lets the write through. Neither raises, so
-- a stale push is a successful request from the client's point of view and its
-- outbox entry is cleared instead of retrying forever.
-- ===================================================================

-- -------------------------------------------------------------------
-- Immutable log protection
-- -------------------------------------------------------------------
create or replace function public.protect_immutable_log()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- A tombstone (or un-tombstone) is the only mutation allowed.
  if (new.deleted_at is distinct from old.deleted_at) then
    return new;
  end if;

  -- Anything else: keep the stored row exactly as it is.
  return old;
end;
$$;

comment on function public.protect_immutable_log() is
  'Workout logs are append-only. Only deleted_at may change after insert, so a re-synced set can never rewrite recorded history.';

drop trigger if exists trg_workout_sets_immutable on public.workout_sets;
create trigger trg_workout_sets_immutable
  before update on public.workout_sets
  for each row execute function public.protect_immutable_log();

drop trigger if exists trg_personal_records_immutable on public.personal_records;
create trigger trg_personal_records_immutable
  before update on public.personal_records
  for each row execute function public.protect_immutable_log();

-- -------------------------------------------------------------------
-- Last-write-wins for editable records
-- -------------------------------------------------------------------
create or replace function public.reject_stale_update()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  -- A client that omitted updated_at gets the benefit of the doubt.
  if new.updated_at is null then
    new.updated_at := now();
    return new;
  end if;

  -- Strictly older than what is stored: discard it and keep the newer row.
  if old.updated_at is not null and new.updated_at < old.updated_at then
    return old;
  end if;

  return new;
end;
$$;

comment on function public.reject_stale_update() is
  'Last-write-wins on the client-supplied updated_at. An update carrying an older timestamp than the stored row is discarded, so a long-offline device cannot roll back a newer edit.';

drop trigger if exists trg_profiles_lww on public.profiles;
create trigger trg_profiles_lww
  before update on public.profiles
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_checkins_lww on public.weekly_checkins;
create trigger trg_checkins_lww
  before update on public.weekly_checkins
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_sleep_lww on public.sleep_logs;
create trigger trg_sleep_lww
  before update on public.sleep_logs
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_custom_exercises_lww on public.custom_exercises;
create trigger trg_custom_exercises_lww
  before update on public.custom_exercises
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_plans_lww on public.workout_plans;
create trigger trg_plans_lww
  before update on public.workout_plans
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_plan_days_lww on public.plan_days;
create trigger trg_plan_days_lww
  before update on public.plan_days
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_planned_exercises_lww on public.planned_exercises;
create trigger trg_planned_exercises_lww
  before update on public.planned_exercises
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_sessions_lww on public.workout_sessions;
create trigger trg_sessions_lww
  before update on public.workout_sessions
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_wexercises_lww on public.workout_exercises;
create trigger trg_wexercises_lww
  before update on public.workout_exercises
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_cardio_sessions_lww on public.cardio_sessions;
create trigger trg_cardio_sessions_lww
  before update on public.cardio_sessions
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_cardio_segments_lww on public.cardio_segments;
create trigger trg_cardio_segments_lww
  before update on public.cardio_segments
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_ai_lww on public.ai_recommendations;
create trigger trg_ai_lww
  before update on public.ai_recommendations
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_posts_lww on public.community_posts;
create trigger trg_posts_lww
  before update on public.community_posts
  for each row execute function public.reject_stale_update();

drop trigger if exists trg_comments_lww on public.community_comments;
create trigger trg_comments_lww
  before update on public.community_comments
  for each row execute function public.reject_stale_update();

-- -------------------------------------------------------------------
-- Ownership guard
-- -------------------------------------------------------------------
-- RLS already prevents writing a row owned by somebody else. This trigger
-- additionally stops a row's ownership being *reassigned* by an update, which
-- RLS alone permits when both the old and the new user_id belong to the caller
-- (and would otherwise be a quiet way to orphan a record).
create or replace function public.freeze_owner()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sets_owner on public.workout_sets;
create trigger trg_sets_owner
  before update on public.workout_sets
  for each row execute function public.freeze_owner();

drop trigger if exists trg_sessions_owner on public.workout_sessions;
create trigger trg_sessions_owner
  before update on public.workout_sessions
  for each row execute function public.freeze_owner();

drop trigger if exists trg_checkins_owner on public.weekly_checkins;
create trigger trg_checkins_owner
  before update on public.weekly_checkins
  for each row execute function public.freeze_owner();

drop trigger if exists trg_sleep_owner on public.sleep_logs;
create trigger trg_sleep_owner
  before update on public.sleep_logs
  for each row execute function public.freeze_owner();
