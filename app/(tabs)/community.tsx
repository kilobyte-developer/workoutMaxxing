/**
 * Community feed — "build in public".
 *
 * Opt-in: a private profile sees the opt-in explanation instead of a feed, and
 * is never listed publicly. The feed itself comes from the `community_feed`
 * view, which carries only display name, avatar, post type, content and
 * approved metrics.
 */

import { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import type { CommunityFeedItem } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  fetchFeed,
  fetchPublicProfiles,
  getOwnPosts,
  parseMetrics,
  POST_TYPE_LABEL,
  toggleLike,
} from '@/features/community/community';
import { formatVolume, pluralize, trimNumber } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

export default function CommunityTab() {
  const router = useRouter();
  const { userId, profile, saveProfile } = useAuth();
  const { online, nudge } = useSync();
  const { show } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [optingIn, setOptingIn] = useState(false);

  const isPublic = profile?.community_visibility === 'public';

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      const own = await getOwnPosts(userId, 20);
      if (!isPublic) return { feed: null, profiles: null, own, error: null as string | null };

      const [feed, profiles] = await Promise.all([fetchFeed(userId), fetchPublicProfiles(12)]);
      return {
        feed: feed.ok ? feed.data : null,
        profiles: profiles.ok ? profiles.data : null,
        own,
        error: feed.ok ? null : feed.message,
      };
    }, [userId, isPublic]),
  );

  const data = screen.data;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await screen.reload();
    } finally {
      setRefreshing(false);
    }
  };

  const handleOptIn = async () => {
    setOptingIn(true);
    try {
      await saveProfile({ community_visibility: 'public' });
      nudge();
      show({ message: 'Your profile is public now', tone: 'success', icon: 'users' });
      await screen.reload();
    } finally {
      setOptingIn(false);
    }
  };

  const handleLike = async (item: CommunityFeedItem) => {
    if (!userId) return;
    tapLight();
    const nextLiked = !item.liked_by_me;
    // Patch the card now: a reload here would race the debounced sync and
    // can come back with the pre-like count, which is what made the feed
    // list's heart counter look stuck until the user left and came back.
    screen.mutate((current) =>
      current?.feed
        ? {
            ...current,
            feed: current.feed.map((entry) =>
              entry.id === item.id
                ? { ...entry, liked_by_me: nextLiked, like_count: entry.like_count + (nextLiked ? 1 : -1) }
                : entry,
            ),
          }
        : current,
    );
    await toggleLike({ postId: item.id, userId, currentlyLiked: item.liked_by_me });
    nudge();
  };

  if (screen.initialLoading || !userId) {
    return (
      <Screen withTabBar glow>
        <Loading message="Loading the community" />
      </Screen>
    );
  }

  /* --- Private profile: opt-in explainer ------------------- */
  if (!isPublic) {
    return (
      <Screen withTabBar glow>
        <ScreenScroll withTabBar>
          <View style={styles.header}>
            <AppText variant="overline" tone="accent" uppercase>
              Community
            </AppText>
            <AppText variant="h1">Build in public</AppText>
          </View>

          <Card tone="default">
            <Row gap={spacing.md} align="flex-start">
              <View style={styles.iconSlot}>
                <Icon name="users" size={22} color={palette.accent} />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Your profile is private</AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  Nothing about you is visible to anyone. Turn on a public
                  profile to share progress with other WorkoutMaxxing users and
                  see their updates.
                </AppText>
              </View>
            </Row>

            <Gap size={spacing.lg} />
            <PrivacyPoint text="Your display name and picture become visible" allowed />
            <PrivacyPoint text="Only posts you write yourself are shared" allowed />
            <PrivacyPoint text="Body weight and body fat stay private" blocked />
            <PrivacyPoint text="Sleep records stay private" blocked />
            <PrivacyPoint text="Your workout history stays private" blocked />
            <PrivacyPoint text="Your email address is never shared" blocked />

            <Gap size={spacing.lg} />
            <Button
              label="Make my profile public"
              onPress={handleOptIn}
              loading={optingIn}
              fullWidth
            />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
              You can switch back to private at any time in Settings, which also
              turns every sharing option off.
            </AppText>
          </Card>

          {(data?.own.length ?? 0) > 0 && (
            <>
              <Gap size={spacing.xl} />
              <SectionHeader title="Your drafts" subtitle="Saved on this device" />
              {data!.own.map((post) => (
                <Card key={post.id} tone="raised" style={styles.ownPost}>
                  <Row justify="space-between" align="center">
                    <Badge label={POST_TYPE_LABEL[post.post_type as 'workout'] ?? post.post_type} />
                    {post.sync_state !== 'synced' && <Badge label="Not uploaded" tone="warning" />}
                  </Row>
                  <AppText variant="small" tone="muted" style={styles.gapTop}>
                    {post.content}
                  </AppText>
                </Card>
              ))}
            </>
          )}
        </ScreenScroll>
      </Screen>
    );
  }

  /* --- Public profile: feed -------------------------------- */
  return (
    <Screen withTabBar glow>
      <ScreenScroll
        withTabBar
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.surface}
          />
        }
      >
        <Row justify="space-between" align="center" style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="overline" tone="accent" uppercase>
              Community
            </AppText>
            <AppText variant="h1">Build in public</AppText>
          </View>
          <IconButton
            label="New post"
            onPress={() => router.push('/community/new')}
            tone="accent"
            icon={<Icon name="plus" size={18} color={palette.accent} />}
          />
        </Row>

        {!online && (
          <>
            <Card tone="raised">
              <Row gap={spacing.md} align="center">
                <Icon name="cloud" size={18} color={palette.textMuted} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  The feed needs a connection. Anything you post while offline is
                  saved here and uploaded later.
                </AppText>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {data?.error && online && (
          <>
            <Card tone="danger">
              <AppText variant="small" tone="muted">
                {data.error}
              </AppText>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Public profiles strip -------------------------- */}
        {(data?.profiles?.length ?? 0) > 0 && (
          <>
            <SectionHeader title="Building in public" subtitle="Public WorkoutMaxxing profiles" />
            <Row gap={spacing.sm} wrap>
              {data!.profiles!.map((entry) => (
                <PressableCard
                  key={entry.user_id}
                  onPress={() => router.push(`/community/user/${entry.user_id}`)}
                  accessibilityLabel={`View ${entry.display_name ?? 'profile'}`}
                >
                  <Card tone="raised" style={styles.profileChip}>
                    <Row gap={spacing.sm} align="center">
                      <Avatar uri={entry.avatar_url} size={28} />
                      <View>
                        <AppText variant="caption" numberOfLines={1}>
                          {entry.display_name ?? 'Anonymous'}
                        </AppText>
                        <AppText variant="caption" tone="faint">
                          {entry.post_count} {pluralize(entry.post_count, 'post')}
                        </AppText>
                      </View>
                    </Row>
                  </Card>
                </PressableCard>
              ))}
            </Row>
            <Gap size={spacing.xl} />
          </>
        )}

        {/* --- Feed ------------------------------------------ */}
        <SectionHeader
          title="Recent updates"
          subtitle={data?.feed ? `${data.feed.length} ${pluralize(data.feed.length, 'post')}` : undefined}
        />

        {!data?.feed || data.feed.length === 0 ? (
          <EmptyState
            title={online ? 'Nothing posted yet' : 'Feed unavailable offline'}
            message={
              online
                ? 'Be first. Share a workout, a weekly summary or a progress update — you choose exactly what it says.'
                : 'Reconnect to load the community feed.'
            }
            actionLabel={online ? 'Write a post' : undefined}
            onAction={online ? () => router.push('/community/new') : undefined}
            icon={<Icon name="users" size={24} color={palette.textFaint} />}
          />
        ) : (
          <View style={styles.list}>
            {data.feed.map((item) => (
              <FeedCard
                key={item.id}
                item={item}
                isMine={item.user_id === userId}
                onLike={() => void handleLike(item)}
                onOpen={() => router.push(`/community/post/${item.id}`)}
                onViewProfile={() => router.push(`/community/user/${item.user_id}`)}
              />
            ))}
          </View>
        )}

        <Gap size={spacing.xl} />
        <Button
          label="Write a post"
          onPress={() => router.push('/community/new')}
          variant="secondary"
          fullWidth
        />
      </ScreenScroll>
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

function FeedCard({
  item,
  isMine,
  onLike,
  onOpen,
  onViewProfile,
}: {
  item: CommunityFeedItem;
  isMine: boolean;
  onLike: () => void;
  onOpen: () => void;
  onViewProfile: () => void;
}) {
  const metrics = parseMetrics(item.metrics_json);

  return (
    <Card tone="default">
      <Row justify="space-between" align="center">
        <PressableCard onPress={onViewProfile} accessibilityLabel="View profile" style={styles.flex}>
          <Row gap={spacing.md} align="center">
            <Avatar uri={item.avatar_url} size={38} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong" numberOfLines={1}>
                {item.display_name ?? 'Anonymous'}
                {isMine ? ' (you)' : ''}
              </AppText>
              <AppText variant="caption" tone="faint">
                {new Date(item.created_at).toLocaleDateString()} ·{' '}
                {POST_TYPE_LABEL[item.post_type]}
              </AppText>
            </View>
          </Row>
        </PressableCard>
        {item.post_type === 'pr' && <Badge label="PR" tone="gold" />}
      </Row>

      <AppText variant="body" style={styles.postBody}>
        {item.content}
      </AppText>

      {metrics && Object.keys(metrics).length > 0 && (
        <Row gap={spacing.xs} wrap style={styles.metrics}>
          {metrics.sets != null && <Badge label={`${metrics.sets} sets`} />}
          {metrics.volumeKg != null && <Badge label={formatVolume(metrics.volumeKg)} />}
          {metrics.durationMinutes != null && <Badge label={`${metrics.durationMinutes} min`} />}
          {metrics.prs != null && metrics.prs > 0 && (
            <Badge label={`${metrics.prs} PR${metrics.prs === 1 ? '' : 's'}`} tone="gold" />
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
        <PressableCard onPress={onLike} accessibilityLabel={item.liked_by_me ? 'Unlike' : 'Like'}>
          <Row gap={spacing.xs} align="center">
            <Icon
              name="heart"
              size={18}
              color={item.liked_by_me ? palette.danger : palette.textFaint}
              filled={item.liked_by_me}
            />
            <AppText variant="small" tone={item.liked_by_me ? 'danger' : 'faint'} numeric>
              {item.like_count}
            </AppText>
          </Row>
        </PressableCard>

        <PressableCard onPress={onOpen} accessibilityLabel="Comments">
          <Row gap={spacing.xs} align="center">
            <Icon name="users" size={18} color={palette.textFaint} />
            <AppText variant="small" tone="faint" numeric>
              {item.comment_count}
            </AppText>
          </Row>
        </PressableCard>
      </Row>
    </Card>
  );
}

export function Avatar({ uri, size = 38 }: { uri: string | null; size?: number }) {
  if (!uri) {
    return (
      <View
        style={[
          styles.avatarFallback,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Icon name="user" size={size * 0.5} color={palette.textFaint} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      contentFit="cover"
      cachePolicy="disk"
      transition={120}
    />
  );
}

function PrivacyPoint({
  text,
  allowed,
  blocked,
}: {
  text: string;
  allowed?: boolean;
  blocked?: boolean;
}) {
  return (
    <Row gap={spacing.sm} align="center" style={styles.privacyRow}>
      <Icon
        name={blocked ? 'close' : 'check'}
        size={15}
        color={blocked ? palette.textFaint : palette.success}
      />
      <AppText variant="small" tone={allowed ? 'muted' : 'faint'} style={styles.flex}>
        {text}
      </AppText>
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingTop: spacing.md, marginBottom: spacing.lg },
  iconSlot: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyRow: { marginBottom: spacing.xs },
  list: { gap: spacing.md },
  postBody: { marginTop: spacing.md },
  metrics: { marginTop: spacing.md },
  actions: { marginTop: spacing.lg },
  avatarFallback: {
    backgroundColor: palette.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  profileChip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  ownPost: { marginBottom: spacing.sm },
});
