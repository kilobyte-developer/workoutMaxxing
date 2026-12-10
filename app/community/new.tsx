/**
 * Post composer.
 *
 * Reached from the community tab or from a workout summary. When it is opened
 * for a session, the text and metrics are *pre-filled as a draft* that the
 * user can edit — the workout is never published automatically, and body
 * measurements are stripped unless the separate body-metrics switch is on.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CommunityPostMetrics, CommunityPostType } from '@/types';
import { palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, Loading, SectionHeader } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { SegmentedControl, TextField } from '@/components/Inputs';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { buildWorkoutPostDraft, createPost, sanitiseMetrics } from '@/features/community/community';
import {
  getPRsForSession,
  getSession,
  getSessionExerciseBreakdown,
  getSessionTotals,
} from '@/database/repositories/workoutRepo';
import { getCardioTotalsForWorkout } from '@/database/repositories/cardioRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { formatVolume, trimNumber } from '@/utils/format';
import { tapMedium } from '@/utils/haptics';

const TYPE_OPTIONS: { value: CommunityPostType; label: string }[] = [
  { value: 'progress', label: 'Progress' },
  { value: 'workout', label: 'Workout' },
  { value: 'pr', label: 'Record' },
  { value: 'weekly_summary', label: 'Weekly' },
];

export default function NewPost() {
  const params = useLocalSearchParams<{ session?: string; type?: string }>();
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { nudge } = useSync();
  const { show } = useToast();

  const [postType, setPostType] = useState<CommunityPostType>(
    TYPE_OPTIONS.some((option) => option.value === params.type)
      ? (params.type as CommunityPostType)
      : 'progress',
  );
  // Null until the user edits. Until then the text is *derived* from the
  // workout draft, so no effect is needed to prefill it and an edit is never
  // overwritten when the draft finishes loading.
  const [contentInput, setContent] = useState<string | null>(null);
  const [attachMetrics, setAttachMetrics] = useState(true);
  const [posting, setPosting] = useState(false);

  const draft = useAsyncData(
    useCallback(async () => {
      if (!userId || !params.session) return null;
      const session = await getSession(params.session);
      if (!session) return null;

      const bodyWeight = await getCurrentBodyWeightKg(userId);
      const [totals, prs, cardio, exercises] = await Promise.all([
        getSessionTotals(session.id),
        getPRsForSession(session.id),
        getCardioTotalsForWorkout(session.id, bodyWeight),
        getSessionExerciseBreakdown(session.id),
      ]);

      return buildWorkoutPostDraft(
        {
          session,
          totals,
          prs,
          cardio,
          sleepMinutes: null,
          exercises: exercises.map((entry) => ({
            name: entry.name,
            sets: entry.sets,
            topWeightKg: entry.topWeightKg,
            volumeKg: entry.volumeKg,
          })),
        },
        profile,
      );
    }, [userId, params.session, profile]),
    { refreshOnFocus: false },
  );

  const content = contentInput ?? draft.data?.content ?? '';
  const metrics: CommunityPostMetrics | null = draft.data?.metrics ?? null;

  const handlePost = async () => {
    if (!userId) return;
    if (content.trim().length < 3) {
      show({ message: 'Write something first.', tone: 'warning', icon: 'alert' });
      return;
    }
    setPosting(true);
    try {
      await createPost(
        {
          userId,
          postType,
          content,
          metrics: attachMetrics ? metrics : null,
        },
        profile,
      );
      tapMedium();
      nudge();
      show({
        message:
          profile?.community_visibility === 'public'
            ? 'Posted. It appears in the feed once synced.'
            : 'Saved. Make your profile public to share it.',
        tone: 'success',
        icon: 'check',
      });
      router.back();
    } finally {
      setPosting(false);
    }
  };

  if (!userId) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  const safeMetrics = sanitiseMetrics(metrics, profile);
  const hasMetrics = safeMetrics != null && Object.keys(safeMetrics).length > 0;

  return (
    <Screen>
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Cancel"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="close" size={18} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent" uppercase>
            New post
          </AppText>
          <AppText variant="h3">Share your progress</AppText>
        </View>
      </Row>

      <ScreenScroll>
        {profile?.community_visibility !== 'public' && (
          <>
            <Card tone="raised">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="info" size={18} color={palette.warning} />
                <AppText variant="small" tone="muted" style={styles.flex}>
                  Your profile is private, so this post is saved but not visible
                  to anyone. Turn on a public profile in Settings to share it.
                </AppText>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        <SectionHeader title="Post type" />
        <SegmentedControl options={TYPE_OPTIONS} value={postType} onChange={setPostType} />

        <Gap size={spacing.xl} />

        <TextField
          label="What do you want to say?"
          placeholder="Finished a hard session, hit a new bench PR…"
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={2000}
          hint={`${content.length} / 2000`}
          style={styles.editor}
        />

        {hasMetrics && (
          <>
            <Gap size={spacing.xl} />
            <SectionHeader
              title="Attached stats"
              subtitle="Only these numbers are shared"
              action={
                <Button
                  label={attachMetrics ? 'Remove' : 'Attach'}
                  onPress={() => setAttachMetrics((value) => !value)}
                  variant="ghost"
                  size="sm"
                />
              }
            />
            <Card tone={attachMetrics ? 'accent' : 'raised'}>
              <Row gap={spacing.xs} wrap>
                {safeMetrics!.sets != null && <Badge label={`${safeMetrics!.sets} sets`} />}
                {safeMetrics!.exercises != null && (
                  <Badge label={`${safeMetrics!.exercises} exercises`} />
                )}
                {safeMetrics!.volumeKg != null && (
                  <Badge label={formatVolume(safeMetrics!.volumeKg)} />
                )}
                {safeMetrics!.durationMinutes != null && (
                  <Badge label={`${safeMetrics!.durationMinutes} min`} />
                )}
                {safeMetrics!.prs != null && safeMetrics!.prs > 0 && (
                  <Badge label={`${safeMetrics!.prs} PR`} tone="gold" />
                )}
                {safeMetrics!.cardioMinutes != null && (
                  <Badge label={`${safeMetrics!.cardioMinutes} min cardio`} tone="info" />
                )}
                {safeMetrics!.cardioDistanceKm != null && (
                  <Badge label={`${trimNumber(safeMetrics!.cardioDistanceKm, 2)} km`} tone="info" />
                )}
              </Row>
              <AppText variant="caption" tone="faint" style={styles.gapTop}>
                {profile?.share_body_metrics
                  ? 'Body measurements are included because you enabled that in Settings.'
                  : 'Body weight and body fat are not included.'}
              </AppText>
            </Card>
          </>
        )}

        <Gap size={spacing.xxl} />
        <Button label="Publish post" onPress={handlePost} loading={posting} fullWidth size="lg" />
        <AppText variant="caption" tone="faint" center style={styles.gapTop}>
          You can delete your own posts at any time.
        </AppText>
      </ScreenScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  editor: { minHeight: 140 },
});
