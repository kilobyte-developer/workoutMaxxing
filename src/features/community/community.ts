/**
 * Community — "build in public".
 *
 * Reads come live from Supabase through the `community_feed` view, which is the
 * only public projection: it exposes display name, avatar, post type, content
 * and approved metrics. It never exposes email, sleep records, body
 * measurements or workout history, and it only includes posts from profiles
 * that have explicitly opted into a public profile.
 *
 * Writes go through the local outbox like any other record, so a post composed
 * on the train still publishes when connectivity returns.
 *
 * Nothing here publishes automatically. `buildWorkoutPostDraft` prepares text
 * for the composer; publishing requires the user to tap through it.
 */

import type {
  CommunityCommentView,
  CommunityFeedItem,
  CommunityPostMetrics,
  CommunityPostType,
  Profile,
  PublicProfileSummary,
  UUID,
  WorkoutSummary,
} from '@/types';
import { IS_SUPABASE_CONFIGURED } from '@/constants/config';
import { isNetworkError, supabase } from '@/services/supabase';
import { deleteRecord, saveRecord } from '@/database/sync/records';
import { all, first } from '@/database/sqlite/db';
import { newId } from '@/utils/id';
import { formatHoursMinutes, trimNumber } from '@/utils/format';

export type CommunityError = 'offline' | 'not_configured' | 'unauthenticated' | 'failed';

export type CommunityResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: CommunityError; message: string };

const MESSAGES: Record<CommunityError, string> = {
  offline: 'The community feed needs a connection. Your own posts are saved on this device.',
  not_configured: 'Community needs Supabase to be configured. See the README.',
  unauthenticated: 'Sign in again to use the community.',
  failed: 'The community feed could not be loaded.',
};

function fail<T>(error: CommunityError, message?: string): CommunityResult<T> {
  return { ok: false, error, message: message ?? MESSAGES[error] };
}

function classify(caught: unknown): CommunityError {
  return isNetworkError(caught) ? 'offline' : 'failed';
}

/* ------------------------------------------------------------------ */
/* Feed                                                               */
/* ------------------------------------------------------------------ */

interface FeedRow {
  id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  post_type: string;
  content: string;
  metrics_json: unknown;
  created_at: string;
  like_count: number | null;
  comment_count: number | null;
}

function toFeedItem(row: FeedRow, likedIds: Set<string>): CommunityFeedItem {
  return {
    id: row.id,
    user_id: row.user_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    post_type: row.post_type as CommunityPostType,
    content: row.content,
    metrics_json:
      row.metrics_json == null
        ? null
        : typeof row.metrics_json === 'string'
          ? row.metrics_json
          : JSON.stringify(row.metrics_json),
    created_at: row.created_at,
    like_count: row.like_count ?? 0,
    comment_count: row.comment_count ?? 0,
    liked_by_me: likedIds.has(row.id),
  };
}

export async function fetchFeed(
  userId: UUID,
  limit = 30,
): Promise<CommunityResult<CommunityFeedItem[]>> {
  if (!IS_SUPABASE_CONFIGURED) return fail('not_configured');

  try {
    const { data, error } = await supabase
      .from('community_feed')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(error.message);
    const rows = (data ?? []) as FeedRow[];

    // Which of these posts the viewer has already liked. A separate query
    // keeps the public view free of per-viewer state.
    const ids = rows.map((row) => row.id);
    const likedIds = new Set<string>();
    if (ids.length > 0) {
      const { data: likes } = await supabase
        .from('community_likes')
        .select('post_id')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .in('post_id', ids);
      for (const like of likes ?? []) {
        const postId = (like as { post_id?: string }).post_id;
        if (postId) likedIds.add(postId);
      }
    }

    return { ok: true, data: rows.map((row) => toFeedItem(row, likedIds)) };
  } catch (caught) {
    return fail(classify(caught));
  }
}

export async function fetchPublicProfiles(
  limit = 20,
): Promise<CommunityResult<PublicProfileSummary[]>> {
  if (!IS_SUPABASE_CONFIGURED) return fail('not_configured');
  try {
    const { data, error } = await supabase
      .from('community_profiles')
      .select('*')
      .order('post_count', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return { ok: true, data: (data ?? []) as PublicProfileSummary[] };
  } catch (caught) {
    return fail(classify(caught));
  }
}

export async function fetchUserPosts(
  userId: UUID,
  viewerId: UUID,
): Promise<CommunityResult<CommunityFeedItem[]>> {
  if (!IS_SUPABASE_CONFIGURED) return fail('not_configured');
  try {
    const { data, error } = await supabase
      .from('community_feed')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as FeedRow[];

    const likedIds = new Set<string>();
    if (rows.length > 0) {
      const { data: likes } = await supabase
        .from('community_likes')
        .select('post_id')
        .eq('user_id', viewerId)
        .is('deleted_at', null)
        .in('post_id', rows.map((row) => row.id));
      for (const like of likes ?? []) {
        const postId = (like as { post_id?: string }).post_id;
        if (postId) likedIds.add(postId);
      }
    }

    return { ok: true, data: rows.map((row) => toFeedItem(row, likedIds)) };
  } catch (caught) {
    return fail(classify(caught));
  }
}

/* ------------------------------------------------------------------ */
/* Comments                                                           */
/* ------------------------------------------------------------------ */

export async function fetchComments(
  postId: UUID,
): Promise<CommunityResult<CommunityCommentView[]>> {
  if (!IS_SUPABASE_CONFIGURED) return fail('not_configured');
  try {
    const { data, error } = await supabase
      .from('community_comments_view')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) throw new Error(error.message);
    return { ok: true, data: (data ?? []) as CommunityCommentView[] };
  } catch (caught) {
    return fail(classify(caught));
  }
}

export async function addComment(input: {
  postId: UUID;
  userId: UUID;
  content: string;
}): Promise<UUID> {
  const now = new Date().toISOString();
  const id = newId();
  await saveRecord('community_comments', {
    id,
    post_id: input.postId,
    user_id: input.userId,
    content: input.content.trim().slice(0, 1000),
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
  return id;
}

/* ------------------------------------------------------------------ */
/* Likes                                                              */
/* ------------------------------------------------------------------ */

/**
 * Toggle a like. The row is created with a device UUID and the unique index on
 * `(post_id, user_id)` means a double-tap can never produce two likes, even if
 * the first request was retried after a timeout.
 */
export async function toggleLike(input: {
  postId: UUID;
  userId: UUID;
  currentlyLiked: boolean;
}): Promise<void> {
  const existing = await first<{ id: string }>(
    'SELECT id FROM community_likes WHERE post_id = ? AND user_id = ? AND deleted_at IS NULL',
    [input.postId, input.userId],
  );

  if (input.currentlyLiked || existing) {
    if (existing) await deleteRecord('community_likes', existing.id);
    return;
  }

  const now = new Date().toISOString();
  await saveRecord('community_likes', {
    id: newId(),
    post_id: input.postId,
    user_id: input.userId,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });
}

/* ------------------------------------------------------------------ */
/* Posting                                                            */
/* ------------------------------------------------------------------ */

export interface CreatePostInput {
  userId: UUID;
  postType: CommunityPostType;
  content: string;
  metrics?: CommunityPostMetrics | null;
}

/**
 * Create a post locally and queue it for publication.
 *
 * Callers are responsible for having obtained consent; `sanitiseMetrics`
 * strips body measurements unless the profile's separate body-metrics switch
 * is on, so a mistake upstream still cannot leak them.
 */
export async function createPost(
  input: CreatePostInput,
  profile: Profile | null,
): Promise<UUID> {
  const now = new Date().toISOString();
  const id = newId();
  const metrics = sanitiseMetrics(input.metrics ?? null, profile);

  await saveRecord('community_posts', {
    id,
    user_id: input.userId,
    post_type: input.postType,
    content: input.content.trim().slice(0, 2000),
    metrics_json: metrics ? JSON.stringify(metrics) : null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });

  return id;
}

export async function deletePost(postId: UUID): Promise<void> {
  await deleteRecord('community_posts', postId);
}

/** The user's own posts from the local database, available offline. */
export async function getOwnPosts(userId: UUID, limit = 50) {
  return all<{
    id: string;
    post_type: string;
    content: string;
    metrics_json: string | null;
    created_at: string;
    sync_state: string;
  }>(
    `SELECT id, post_type, content, metrics_json, created_at, sync_state
       FROM community_posts
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
}

/**
 * Remove body measurements unless the user has separately opted into sharing
 * them. Weight and body fat are private by default even on a public profile.
 */
export function sanitiseMetrics(
  metrics: CommunityPostMetrics | null,
  profile: Profile | null,
): CommunityPostMetrics | null {
  if (!metrics) return null;
  if (profile?.share_body_metrics) return metrics;

  const { weightKg: _weight, bodyFatPercentage: _fat, ...safe } = metrics;
  return Object.keys(safe).length > 0 ? safe : null;
}

/**
 * Prepare the composer's initial text and metrics for a finished workout.
 * Returns a draft; the user edits and confirms before anything is published.
 */
export function buildWorkoutPostDraft(
  summary: WorkoutSummary,
  profile: Profile | null,
): { content: string; metrics: CommunityPostMetrics } {
  const { totals, prs, cardio } = summary;
  const parts: string[] = [];

  parts.push(
    `Finished ${totals.exerciseCount} exercise${totals.exerciseCount === 1 ? '' : 's'}, ${totals.setCount} sets, ${trimNumber(totals.volumeKg, 0)} kg of volume.`,
  );
  if (totals.durationSeconds > 0) {
    parts.push(`Session time ${formatHoursMinutes(totals.durationSeconds / 60)}.`);
  }
  if (prs.length > 0) {
    parts.push(
      `${prs.length} new personal record${prs.length === 1 ? '' : 's'}: ${prs
        .map((pr) => pr.exercise_name_snapshot)
        .join(', ')}.`,
    );
  }
  if (cardio && cardio.durationSeconds > 0) {
    parts.push(
      `Cardio ${formatHoursMinutes(cardio.durationSeconds / 60)}${cardio.distanceKm > 0 ? `, ${trimNumber(cardio.distanceKm, 2)} km` : ''}.`,
    );
  }

  const metrics: CommunityPostMetrics = {
    exercises: totals.exerciseCount,
    sets: totals.setCount,
    volumeKg: Math.round(totals.volumeKg),
    durationMinutes: Math.round(totals.durationSeconds / 60),
    prs: prs.length,
  };
  if (cardio && cardio.durationSeconds > 0) {
    metrics.cardioMinutes = Math.round(cardio.durationSeconds / 60);
    if (cardio.distanceKm > 0) metrics.cardioDistanceKm = cardio.distanceKm;
  }

  return {
    content: parts.join(' '),
    metrics: sanitiseMetrics(metrics, profile) ?? {},
  };
}

/** Parse the metrics blob stored on a feed item. */
export function parseMetrics(json: string | null): CommunityPostMetrics | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as unknown;
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as CommunityPostMetrics)
      : null;
  } catch {
    return null;
  }
}

export const POST_TYPE_LABEL: Record<CommunityPostType, string> = {
  progress: 'Progress',
  workout: 'Workout',
  pr: 'Personal record',
  weekly_summary: 'Weekly summary',
};
