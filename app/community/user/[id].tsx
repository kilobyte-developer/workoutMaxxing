/**
 * Public profile.
 *
 * Shows only what the `community_feed` view exposes: display name, avatar, and
 * the user's own posts. No email, no body measurements, no sleep records, no
 * workout history. A private profile returns nothing and the screen says so
 * rather than leaking the fact that an account exists with data behind it.
 */

import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader, StatTile } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Avatar } from '../../(tabs)/community';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { fetchUserPosts, parseMetrics, POST_TYPE_LABEL } from '@/features/community/community';
import { formatVolume, pluralize } from '@/utils/format';

export default function PublicProfile() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { userId } = useAuth();
  const { online } = useSync();

  const targetId = params.id ?? '';

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId || !targetId) return null;
      const result = await fetchUserPosts(targetId, userId);
      return {
        posts: result.ok ? result.data : [],
        error: result.ok ? null : result.message,
      };
    }, [userId, targetId]),
  );

  const posts = screen.data?.posts ?? [];
  const first = posts[0];
  const isMe = targetId === userId;

  const totalLikes = posts.reduce((sum, post) => sum + post.like_count, 0);

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Loading profile" />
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
            Public profile
          </AppText>
          <AppText variant="h3" numberOfLines={1}>
            {first?.display_name ?? (isMe ? 'You' : 'Profile')}
          </AppText>
        </View>
      </Row>

      <ScreenScroll>
        {posts.length === 0 ? (
          <EmptyState
            title={online ? 'Nothing public here' : 'Unavailable offline'}
            message={
              online
                ? 'This user has not shared anything publicly, or their profile is private.'
                : 'Reconnect to load this profile.'
            }
            actionLabel="Back to community"
            onAction={() => router.back()}
            icon={<Icon name="user" size={24} color={palette.textFaint} />}
          />
        ) : (
          <>
            <Card tone="default">
              <Row gap={spacing.lg} align="center">
                <Avatar uri={first?.avatar_url ?? null} size={64} />
                <View style={styles.flex}>
                  <AppText variant="h3" numberOfLines={1}>
                    {first?.display_name ?? 'Anonymous'}
                  </AppText>
                  <AppText variant="caption" tone="faint">
                    Building in public on WorkoutMaxxing
                  </AppText>
                  {isMe && <Badge label="This is you" tone="accent" style={styles.gapTop} />}
                </View>
              </Row>
            </Card>

            <Gap size={spacing.md} />
            <Row gap={spacing.md}>
              <StatTile
                label="Public posts"
                value={String(posts.length)}
                detail="shared updates"
                size="sm"
              />
              <StatTile
                label="Likes received"
                value={String(totalLikes)}
                detail="across all posts"
                size="sm"
              />
            </Row>

            <Gap size={spacing.xl} />
            <SectionHeader title="Updates" subtitle={`${posts.length} ${pluralize(posts.length, 'post')}`} />

            <View style={styles.list}>
              {posts.map((post) => {
                const metrics = parseMetrics(post.metrics_json);
                return (
                  <PressableCard
                    key={post.id}
                    onPress={() => router.push(`/community/post/${post.id}`)}
                    accessibilityLabel="Open post"
                  >
                    <Card tone="default">
                      <Row justify="space-between" align="center">
                        <Badge label={POST_TYPE_LABEL[post.post_type]} />
                        <AppText variant="caption" tone="faint">
                          {new Date(post.created_at).toLocaleDateString()}
                        </AppText>
                      </Row>
                      <AppText variant="small" style={styles.gapTop} numberOfLines={4}>
                        {post.content}
                      </AppText>
                      {metrics && Object.keys(metrics).length > 0 && (
                        <Row gap={spacing.xs} wrap style={styles.gapTop}>
                          {metrics.sets != null && <Badge label={`${metrics.sets} sets`} />}
                          {metrics.volumeKg != null && (
                            <Badge label={formatVolume(metrics.volumeKg)} />
                          )}
                          {metrics.prs != null && metrics.prs > 0 && (
                            <Badge label={`${metrics.prs} PR`} tone="gold" />
                          )}
                        </Row>
                      )}
                      <Row gap={spacing.lg} align="center" style={styles.gapTop}>
                        <Row gap={spacing.xs} align="center">
                          <Icon
                            name="heart"
                            size={15}
                            color={post.liked_by_me ? palette.danger : palette.textFaint}
                            filled={post.liked_by_me}
                          />
                          <AppText variant="caption" tone="faint" numeric>
                            {post.like_count}
                          </AppText>
                        </Row>
                        <Row gap={spacing.xs} align="center">
                          <Icon name="users" size={15} color={palette.textFaint} />
                          <AppText variant="caption" tone="faint" numeric>
                            {post.comment_count}
                          </AppText>
                        </Row>
                      </Row>
                    </Card>
                  </PressableCard>
                );
              })}
            </View>

            <Gap size={spacing.xl} />
            <Card tone="raised">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="info" size={16} color={palette.textMuted} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  Public profiles show shared posts only. Body measurements,
                  sleep records, full workout history and email addresses are
                  never exposed.
                </AppText>
              </Row>
            </Card>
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
  list: { gap: spacing.md },
});
