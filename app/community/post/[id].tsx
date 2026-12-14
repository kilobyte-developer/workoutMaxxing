/**
 * Post detail with comments.
 *
 * Comments are written through the outbox like any other record, so a comment
 * typed offline posts when connectivity returns.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { TextField } from '@/components/Inputs';
import { Avatar } from '../../(tabs)/community';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  addComment,
  deletePost,
  fetchComments,
  fetchFeed,
  parseMetrics,
  POST_TYPE_LABEL,
  toggleLike,
} from '@/features/community/community';
import { formatVolume, pluralize, trimNumber } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

export default function PostDetail() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { online, nudge } = useSync();
  const { show } = useToast();

  const postId = params.id ?? '';
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId || !postId) return null;
      const [feed, comments] = await Promise.all([fetchFeed(userId, 60), fetchComments(postId)]);
      const post = feed.ok ? feed.data.find((entry) => entry.id === postId) ?? null : null;
      return {
        post,
        comments: comments.ok ? comments.data : [],
        error: feed.ok ? (comments.ok ? null : comments.message) : feed.message,
      };
    }, [userId, postId]),
  );

  const data = screen.data;
  const post = data?.post ?? null;
  const metrics = parseMetrics(post?.metrics_json ?? null);
  const isMine = post?.user_id === userId;

  const handleSend = async () => {
    if (!userId || comment.trim().length === 0) return;
    setSending(true);
    const content = comment.trim();
    try {
      const commentId = await addComment({ postId, userId, content });
      setComment('');
      nudge();
      show({
        message: online ? 'Comment added' : 'Comment saved — it posts when you reconnect',
        tone: 'success',
        icon: 'check',
      });
      const now = new Date().toISOString();
      // Patch locally instead of reloading from Supabase: the comment was
      // just queued for sync, so an immediate reload can still come back
      // without it and briefly hide what the user just posted.
      screen.mutate((current) =>
        current
          ? {
              ...current,
              post: current.post
                ? { ...current.post, comment_count: current.post.comment_count + 1 }
                : current.post,
              comments: [
                ...current.comments,
                {
                  id: commentId,
                  post_id: postId,
                  user_id: userId,
                  content,
                  created_at: now,
                  updated_at: now,
                  sync_state: 'pending',
                  deleted_at: null,
                  display_name: profile?.display_name ?? null,
                  avatar_url: profile?.avatar_url ?? null,
                },
              ],
            }
          : current,
      );
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    await deletePost(postId);
    nudge();
    show({ message: 'Post deleted', tone: 'neutral' });
    router.back();
  };

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Loading post" />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Back"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="chevronLeft" size={control.iconSm} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent" uppercase>
            Post
          </AppText>
          <AppText variant="h3">{post ? POST_TYPE_LABEL[post.post_type] : 'Community'}</AppText>
        </View>
        {isMine && (
          <IconButton
            label="Delete post"
            onPress={handleDelete}
            tone="danger"
            size={38}
            icon={<Icon name="trash" size={16} color={palette.danger} />}
          />
        )}
      </Row>

      <ScreenScroll>
        {!post ? (
          <EmptyState
            title={online ? 'Post not found' : 'Unavailable offline'}
            message={
              online
                ? 'It may have been deleted, or its author may have made their profile private.'
                : 'Reconnect to load this post.'
            }
            actionLabel="Back to community"
            onAction={() => router.back()}
          />
        ) : (
          <>
            <Card tone="default">
              <PressableCard
                onPress={() => router.push(`/community/user/${post.user_id}`)}
                accessibilityLabel="View profile"
              >
                <Row gap={spacing.md} align="center">
                  <Avatar uri={post.avatar_url} size={44} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">
                      {post.display_name ?? 'Anonymous'}
                      {isMine ? ' (you)' : ''}
                    </AppText>
                    <AppText variant="caption" tone="faint">
                      {new Date(post.created_at).toLocaleString()}
                    </AppText>
                  </View>
                </Row>
              </PressableCard>

              <AppText variant="body" style={styles.body}>
                {post.content}
              </AppText>

              {metrics && Object.keys(metrics).length > 0 && (
                <Row gap={spacing.xs} wrap style={styles.metrics}>
                  {metrics.sets != null && <Badge label={`${metrics.sets} sets`} />}
                  {metrics.exercises != null && <Badge label={`${metrics.exercises} exercises`} />}
                  {metrics.volumeKg != null && <Badge label={formatVolume(metrics.volumeKg)} />}
                  {metrics.durationMinutes != null && (
                    <Badge label={`${metrics.durationMinutes} min`} />
                  )}
                  {metrics.prs != null && metrics.prs > 0 && (
                    <Badge label={`${metrics.prs} PR`} tone="gold" />
                  )}
                  {metrics.cardioMinutes != null && (
                    <Badge label={`${metrics.cardioMinutes} min cardio`} tone="info" />
                  )}
                  {metrics.cardioDistanceKm != null && (
                    <Badge label={`${trimNumber(metrics.cardioDistanceKm, 2)} km`} tone="info" />
                  )}
                </Row>
              )}

              <Row gap={spacing.lg} align="center" style={styles.actions}>
                <PressableCard
                  onPress={async () => {
                    tapLight();
                    const nextLiked = !post.liked_by_me;
                    screen.mutate((current) =>
                      current?.post
                        ? {
                            ...current,
                            post: {
                              ...current.post,
                              liked_by_me: nextLiked,
                              like_count: current.post.like_count + (nextLiked ? 1 : -1),
                            },
                          }
                        : current,
                    );
                    await toggleLike({
                      postId: post.id,
                      userId,
                      currentlyLiked: post.liked_by_me,
                    });
                    nudge();
                  }}
                  accessibilityLabel={post.liked_by_me ? 'Unlike' : 'Like'}
                >
                  <Row gap={spacing.xs} align="center">
                    <Icon
                      name="heart"
                      size={20}
                      color={post.liked_by_me ? palette.danger : palette.textFaint}
                      filled={post.liked_by_me}
                    />
                    <AppText variant="small" tone={post.liked_by_me ? 'danger' : 'faint'} numeric>
                      {post.like_count}
                    </AppText>
                  </Row>
                </PressableCard>
              </Row>
            </Card>

            <Gap size={spacing.xl} />

            <SectionHeader
              title="Comments"
              subtitle={`${data?.comments.length ?? 0} ${pluralize(data?.comments.length ?? 0, 'comment')}`}
            />

            {(data?.comments.length ?? 0) === 0 ? (
              <EmptyState compact title="No comments yet" message="Be the first to reply." />
            ) : (
              <Card tone="default" padded={false}>
                {data!.comments.map((entry, index) => (
                  <View key={entry.id}>
                    {index > 0 && <Divider />}
                    <View style={styles.comment}>
                      <Row gap={spacing.md} align="flex-start">
                        <Avatar uri={entry.avatar_url} size={32} />
                        <View style={styles.flex}>
                          <Row justify="space-between" align="center">
                            <AppText variant="small" tone="muted">
                              {entry.display_name ?? 'Anonymous'}
                            </AppText>
                            <AppText variant="caption" tone="faint">
                              {new Date(entry.created_at).toLocaleDateString()}
                            </AppText>
                          </Row>
                          <AppText variant="small" style={styles.gapTop}>
                            {entry.content}
                          </AppText>
                        </View>
                      </Row>
                    </View>
                  </View>
                ))}
              </Card>
            )}

            <Gap size={spacing.lg} />
            <TextField
              label="Add a comment"
              placeholder="Nice session…"
              value={comment}
              onChangeText={setComment}
              multiline
              maxLength={1000}
            />
            <Gap size={spacing.md} />
            <Button
              label="Post comment"
              onPress={handleSend}
              loading={sending}
              disabled={comment.trim().length === 0}
              fullWidth
            />
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  body: { marginTop: spacing.lg },
  metrics: { marginTop: spacing.lg },
  actions: { marginTop: spacing.lg },
  comment: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
