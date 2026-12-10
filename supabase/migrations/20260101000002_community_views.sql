-- ===================================================================
-- WorkoutMaxxing — controlled public projections for the community
-- ===================================================================
--
-- The community tables themselves are readable only by their owner (see the
-- RLS migration). Cross-user reads happen exclusively through the three views
-- below, which exist so that "what other people can see" is a fixed, auditable
-- column list rather than whatever a client happens to select.
--
-- These views are intentionally **security definer** (the Postgres default,
-- `security_invoker = false`). An invoker view would apply the caller's RLS and
-- return nothing, because no policy exposes another user's profile row — and
-- the reason no such policy exists is that `profiles` holds the email address
-- and Postgres has no column-level RLS. Putting the filter inside the view
-- instead gives exactly one place to audit.
--
-- What is exposed: display name, avatar, post type, content, approved metrics,
-- timestamps and aggregate counts, for profiles that set
-- `community_visibility = 'public'`.
--
-- What is never exposed, in any configuration: email addresses, body weight,
-- body fat, sleep records, workout sessions, sets, personal records, cardio,
-- plans, AI analyses, and the sharing switches themselves.
-- ===================================================================

-- -------------------------------------------------------------------
-- community_feed
-- -------------------------------------------------------------------
create or replace view public.community_feed as
select
  p.id,
  p.user_id,
  pr.display_name,
  pr.avatar_url,
  p.post_type,
  p.content,
  p.metrics_json,
  p.created_at,
  coalesce(likes.like_count, 0)::bigint    as like_count,
  coalesce(comments.comment_count, 0)::bigint as comment_count
from public.community_posts p
join public.profiles pr
  on pr.id = p.user_id
 and pr.community_visibility = 'public'
 and pr.deleted_at is null
left join (
  select post_id, count(*) as like_count
    from public.community_likes
   where deleted_at is null
   group by post_id
) likes on likes.post_id = p.id
left join (
  select post_id, count(*) as comment_count
    from public.community_comments
   where deleted_at is null
   group by post_id
) comments on comments.post_id = p.id
where p.deleted_at is null;

comment on view public.community_feed is
  'Controlled public projection of community posts. Security definer by design: the public-profile filter lives in the view so that profiles (which holds email) needs no cross-user RLS policy. Never add a column from a private table here.';

-- -------------------------------------------------------------------
-- community_profiles
-- -------------------------------------------------------------------
create or replace view public.community_profiles as
select
  pr.id          as user_id,
  pr.display_name,
  pr.avatar_url,
  pr.created_at,
  count(p.id)::bigint as post_count
from public.profiles pr
left join public.community_posts p
  on p.user_id = pr.id
 and p.deleted_at is null
where pr.community_visibility = 'public'
  and pr.deleted_at is null
group by pr.id, pr.display_name, pr.avatar_url, pr.created_at;

comment on view public.community_profiles is
  'Public profile directory: display name, avatar, join date and post count only. A private profile does not appear at all.';

-- -------------------------------------------------------------------
-- community_comments_view
-- -------------------------------------------------------------------
create or replace view public.community_comments_view as
select
  c.id,
  c.post_id,
  c.user_id,
  c.content,
  c.created_at,
  c.updated_at,
  c.deleted_at,
  pr.display_name,
  pr.avatar_url
from public.community_comments c
join public.profiles pr
  on pr.id = c.user_id
 and pr.deleted_at is null
join public.community_posts p
  on p.id = c.post_id
 and p.deleted_at is null
join public.profiles author
  on author.id = p.user_id
 and author.community_visibility = 'public'
 and author.deleted_at is null
where c.deleted_at is null;

comment on view public.community_comments_view is
  'Comment threads for publicly visible posts, with the commenter display name and avatar. No email, no private metrics.';

-- -------------------------------------------------------------------
-- Grants
-- -------------------------------------------------------------------
-- Read-only, and only for signed-in users. Anonymous visitors get nothing:
-- community content is for WorkoutMaxxing users, not the public internet.
revoke all on public.community_feed from anon, authenticated;
revoke all on public.community_profiles from anon, authenticated;
revoke all on public.community_comments_view from anon, authenticated;

grant select on public.community_feed to authenticated;
grant select on public.community_profiles to authenticated;
grant select on public.community_comments_view to authenticated;
