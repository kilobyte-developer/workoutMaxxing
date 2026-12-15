/**
 * Workout summary.
 *
 * Shown after finishing, and reachable later from Train. Everything here is
 * read back from the database, so an abandoned-then-resumed session still
 * reports exactly what was logged.
 *
 * Sharing is opt-in and manual: the button only appears when the profile is
 * public, and it opens the composer rather than publishing.
 */

import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  Badge,
  DetailRow,
  EmptyState,
  Loading,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { useAuth } from '@/providers/AuthProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  getPRsForSession,
  getSession,
  getSessionExerciseBreakdown,
  getSessionTotals,
} from '@/database/repositories/workoutRepo';
import { getCardioTotalsForWorkout } from '@/database/repositories/cardioRepo';
import { getSleepForDate } from '@/database/repositories/sleepRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { formatCalories } from '@/utils/calories';
import { formatDayMonth, formatLongDate } from '@/utils/date';
import {
  formatDistance,
  formatDuration,
  formatHoursMinutes,
  formatVolume,
  formatWeight,
  pluralize,
  toDisplayWeight,
  trimNumber,
} from '@/utils/format';
import { prDisplayUnit, prDisplayValue, prKindLabel } from '@/utils/pr';

export default function WorkoutSummary() {
  const params = useLocalSearchParams<{ session?: string }>();
  const router = useRouter();
  const { userId, profile } = useAuth();

  const sessionId = params.session ?? '';

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId || !sessionId) return null;
      const session = await getSession(sessionId);
      if (!session) return null;

      const bodyWeight = await getCurrentBodyWeightKg(userId);
      const [totals, breakdown, prs, cardio, sleep] = await Promise.all([
        getSessionTotals(session.id),
        getSessionExerciseBreakdown(session.id),
        getPRsForSession(session.id),
        getCardioTotalsForWorkout(session.id, bodyWeight),
        getSleepForDate(userId, session.workout_date),
      ]);

      return { session, totals, breakdown, prs, cardio, sleepMinutes: sleep?.duration_minutes ?? null };
    }, [userId, sessionId]),
  );

  const data = screen.data;
  const unit = profile?.weight_unit ?? 'kg';

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Building your summary" />
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen>
        <ScreenScroll>
          <Gap size={spacing.xxl} />
          <EmptyState
            title="Workout not found"
            message="This session is no longer available on this device."
            actionLabel="Back"
            onAction={() => router.back()}
          />
        </ScreenScroll>
      </Screen>
    );
  }

  const { session, totals, breakdown, prs, cardio, sleepMinutes } = data;
  const totalEnergy = totals.strengthCalories + (cardio?.calories ?? 0);
  const incomplete = session.completion_status === 'in_progress';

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
          <AppText variant="overline" tone={incomplete ? 'warning' : 'accent'} uppercase>
            {incomplete ? 'Still in progress' : 'Workout complete'}
          </AppText>
          <AppText variant="h3">{formatLongDate(session.workout_date)}</AppText>
        </View>
      </Row>

      <ScreenScroll>
        {/* --- Headline ------------------------------------- */}
        <Card tone={prs.length > 0 ? 'gold' : 'accent'} hero>
          <Row justify="space-between" align="flex-start" gap={spacing.md}>
            <View style={styles.flex}>
              <AppText
                variant="overline"
                tone={prs.length > 0 ? 'gold' : 'accent'}
                uppercase
              >
                Total volume
              </AppText>
              <Row gap={spacing.sm} align="baseline">
                <AppText variant="display" numeric>
                  {trimNumber(toDisplayWeight(totals.volumeKg, unit), 0)}
                </AppText>
                <AppText variant="h3" tone="muted">
                  {unit}
                </AppText>
              </Row>
              <AppText variant="small" tone="muted" numeric>
                {totals.setCount} {pluralize(totals.setCount, 'set')} · {totals.totalReps} reps
              </AppText>
            </View>
            {prs.length > 0 && (
              <View style={styles.trophy}>
                <Icon name="trophy" size={control.iconLg} color={palette.gold} />
              </View>
            )}
          </Row>
        </Card>

        <Gap size={spacing.md} />

        <Row gap={spacing.md}>
          <StatTile
            label="Duration"
            value={formatDuration(totals.durationSeconds)}
            detail="start to finish"
            size="sm"
          />
          <StatTile
            label="Exercises"
            value={String(totals.exerciseCount)}
            detail="with logged sets"
            size="sm"
          />
          <StatTile
            label="Rest"
            value={formatDuration(totals.totalRestSeconds)}
            detail="measured"
            size="sm"
          />
        </Row>

        <Gap size={spacing.md} />

        <Row gap={spacing.md}>
          <StatTile
            label="Strength energy"
            value={formatCalories(totals.strengthCalories)}
            detail="time under load only"
            size="sm"
          />
          <StatTile
            label="Total energy"
            value={formatCalories(totalEnergy)}
            detail="strength + cardio"
            size="sm"
          />
        </Row>

        <Gap size={spacing.xl} />

        {/* --- PRs ----------------------------------------- */}
        {prs.length > 0 && (
          <>
            <SectionHeader
              title="Records set today"
              subtitle={`${prs.length} new ${pluralize(prs.length, 'record')}`}
            />
            <Card tone="gold" padded={false}>
              {prs.map((pr, index) => (
                <View key={pr.id}>
                  {index > 0 && <Divider />}
                  <View style={styles.prRow}>
                    <Row justify="space-between" align="center">
                      <View style={styles.flex}>
                        <AppText variant="bodyStrong" numberOfLines={1}>
                          {pr.exercise_name_snapshot}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {prKindLabel(pr.kind)} ·{' '}
                          {pr.previous_value == null
                            ? 'first record'
                            : `was ${trimNumber(prDisplayValue(pr.previous_value, pr.kind, unit), 1)} ${prDisplayUnit(pr.kind, unit)}`}
                        </AppText>
                      </View>
                      <AppText variant="statSmall" tone="gold" numeric>
                        {trimNumber(prDisplayValue(pr.value, pr.kind, unit), 1)} {prDisplayUnit(pr.kind, unit)}
                      </AppText>
                    </Row>
                  </View>
                </View>
              ))}
            </Card>
            <Gap size={spacing.xl} />
          </>
        )}

        {/* --- Exercises ----------------------------------- */}
        <SectionHeader title="Exercises completed" />
        {breakdown.length === 0 ? (
          <EmptyState
            compact
            title="No sets logged"
            message="This session has no recorded sets yet."
          />
        ) : (
          <Card tone="default" padded={false}>
            {breakdown.map((entry, index) => (
              <View key={`${entry.name}-${index}`}>
                {index > 0 && <Divider />}
                <View style={styles.exerciseRow}>
                  <Row justify="space-between" align="center">
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {entry.name}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {entry.sets} {pluralize(entry.sets, 'set')} · top{' '}
                        {formatWeight(entry.topWeightKg, unit)}
                      </AppText>
                    </View>
                    <AppText variant="small" tone="muted" numeric>
                      {formatVolume(entry.volumeKg, unit)}
                    </AppText>
                  </Row>
                </View>
              </View>
            ))}
          </Card>
        )}

        <Gap size={spacing.xl} />

        {/* --- Cardio ------------------------------------- */}
        <SectionHeader title="Cardio" />
        {cardio ? (
          <Card tone="default">
            <Row justify="space-between" align="center">
              <View style={styles.flex}>
                <AppText variant="statSmall" numeric>
                  {formatHoursMinutes(cardio.durationSeconds / 60)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {formatDistance(cardio.distanceKm)} · {formatCalories(cardio.calories)}
                </AppText>
              </View>
              <Icon name="activity" size={control.iconMd} color={palette.accent} />
            </Row>
            <Gap size={spacing.md} />
            {(['walking', 'jogging', 'running'] as const)
              .filter((activity) => cardio.byActivity[activity].durationSeconds > 0)
              .map((activity) => (
                <DetailRow
                  key={activity}
                  label={activity}
                  value={`${formatHoursMinutes(cardio.byActivity[activity].durationSeconds / 60)} · ${formatCalories(cardio.byActivity[activity].calories)}`}
                />
              ))}
          </Card>
        ) : (
          <EmptyState compact title="No cardio" message="Cardio was not recorded for this session." />
        )}

        <Gap size={spacing.xl} />

        {/* --- Recovery ----------------------------------- */}
        <SectionHeader title="Recovery context" />
        <Card tone="raised">
          <DetailRow
            label="Sleep recorded"
            value={sleepMinutes != null ? formatHoursMinutes(sleepMinutes) : 'Not recorded'}
          />
          <Divider />
          <DetailRow label="Workout date" value={formatDayMonth(session.workout_date)} />
          <Divider />
          <DetailRow
            label="Sync state"
            value={session.sync_state === 'synced' ? 'Uploaded' : 'Saved on this device'}
          />
        </Card>

        <Gap size={spacing.xxl} />

        {/* --- Actions ----------------------------------- */}
        {profile?.community_visibility === 'public' && totals.setCount > 0 && (
          <>
            <Button
              label="Share this workout"
              onPress={() =>
                router.push(`/community/new?session=${session.id}&type=workout`)
              }
              variant="secondary"
              fullWidth
              icon={<Icon name="share" size={14} color={palette.text} />}
            />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
              You choose what to write. Nothing is posted automatically.
            </AppText>
            <Gap size={spacing.md} />
          </>
        )}

        <Button
          label="Back to training"
          onPress={() => router.replace('/(tabs)/train')}
          fullWidth
        />

        {incomplete && (
          <>
            <Gap size={spacing.md} />
            <Badge
              label="This session is still open — your sets are safe"
              tone="warning"
              style={styles.centeredBadge}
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
  trophy: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: palette.goldSoft,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  exerciseRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  centeredBadge: { alignSelf: 'center' },
});
