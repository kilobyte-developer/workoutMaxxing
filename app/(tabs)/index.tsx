/**
 * Home dashboard.
 *
 * Shows what the user actually recorded. Every tile has either a real value or
 * an explicit empty state — nothing is filled with sample data, and a value
 * that was never measured says "Not recorded" rather than showing a zero.
 */

import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  DetailRow,
  EmptyState,
  Loading,
  ProgressRing,
  RecoveryBadge,
  SectionHeader,
  StatTile,
  SyncBadge,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { LineChart } from '@/components/charts/Charts';
import { Chip } from '@/components/Inputs';
import { CheckinSheet } from '@/features/checkin/CheckinSheet';
import { SleepCheckinSheet } from '@/features/sleep/SleepCheckinSheet';
import { shouldAskCheckin } from '@/features/prompts/prompts';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { getDashboardData } from '@/database/repositories/analyticsRepo';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import {
  currentWeekStart,
  formatDayMonth,
  formatLongDate,
  greetingForHour,
  todayLocalDate,
  weekDates,
  weekdayIndex,
  WEEKDAY_SHORT,
} from '@/utils/date';
import {
  formatDelta,
  formatHoursMinutes,
  formatPercent,
  formatVolume,
  formatWeight,
  pluralize,
  trimNumber,
} from '@/utils/format';
import { prKindLabel, prValueUnit } from '@/utils/pr';
import { describeStatus } from '@/database/sync/syncEngine';

export default function Home() {
  const router = useRouter();
  const { userId, profile, offlineGrace } = useAuth();
  const { status, syncNow } = useSync();

  const [checkinOpen, setCheckinOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [checkinDue, setCheckinDue] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const dashboard = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      return getDashboardData(userId);
    }, [userId]),
  );

  // Surface the weekly check-in prompt if the Sunday reminder was skipped.
  useEffect(() => {
    if (!userId) return;
    void shouldAskCheckin(userId).then(setCheckinDue);
  }, [userId, dashboard.data]);

  const data = dashboard.data;
  const unit = profile?.weight_unit ?? 'kg';
  const today = todayLocalDate();
  const now = new Date();

  const handleRefresh = async () => {
    setSyncing(true);
    try {
      await syncNow();
      await dashboard.reload();
    } finally {
      setSyncing(false);
    }
  };

  if (dashboard.initialLoading || !userId) {
    return (
      <Screen withTabBar glow>
        <Loading message="Loading your dashboard" />
      </Screen>
    );
  }

  const weightDelta =
    data?.latestCheckin && data.previousCheckin
      ? data.latestCheckin.weight_kg - data.previousCheckin.weight_kg
      : null;

  const weightPoints = (data?.weightTrend ?? []).map((point, index) => ({
    x: index,
    y: point.weightKg,
    label: formatDayMonth(point.date),
  }));

  const todayPlanned = data?.todayPlan ?? null;
  const plannedSets = data?.todayProgress.plannedSets ?? 0;
  const completedSets = data?.todayProgress.completedSets ?? 0;
  const progress = plannedSets > 0 ? completedSets / plannedSets : 0;

  return (
    <Screen withTabBar glow withTopInset>
      <ScreenScroll
        withTabBar
        refreshControl={
          <RefreshControl
            refreshing={syncing}
            onRefresh={handleRefresh}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.surface}
          />
        }
      >
        {/* --- Header --------------------------------------------- */}
        <Row justify="space-between" align="center" style={styles.header}>
          <View style={styles.headerText}>
            <AppText variant="small" tone="muted">
              {greetingForHour(now.getHours())}
              {profile?.display_name ? `, ${profile.display_name.split(' ')[0]}` : ''}
            </AppText>
            <AppText variant="h2">{formatLongDate(today)}</AppText>
          </View>

          <PressableCard onPress={() => router.push('/profile')} accessibilityLabel="Profile and settings">
              {profile?.avatar_url ? (
                <Image
                  source={{ uri: profile.avatar_url }}
                  style={styles.avatar}
                  contentFit="cover"
                  cachePolicy="disk"
                  transition={120}
                />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Icon name="user" size={20} color={palette.accent} />
                </View>
            )}
          </PressableCard>
        </Row>

        {/* --- Sync state ----------------------------------------- */}
        <PressableCard onPress={handleRefresh} accessibilityLabel="Synchronisation status, tap to sync">
          <Card tone={status.kind === 'failed' ? 'danger' : 'raised'} style={styles.syncCard}>
            <Row justify="space-between" align="center">
              <Row gap={spacing.md} align="center" style={styles.syncText}>
                <Icon
                  name={status.kind === 'synced' ? 'cloud' : status.kind === 'failed' ? 'alert' : 'sync'}
                  size={18}
                  color={status.kind === 'failed' ? palette.danger : palette.textMuted}
                />
                <View style={styles.syncCopy}>
                  <AppText variant="small" tone={status.kind === 'failed' ? 'danger' : 'default'}>
                    {describeStatus(status).label}
                  </AppText>
                  <AppText variant="caption" tone="faint" numberOfLines={2}>
                    {offlineGrace
                      ? 'Signed in on this device. Reconnect to sync and use AI.'
                      : describeStatus(status).detail}
                  </AppText>
                </View>
              </Row>
              <SyncBadge status={status} />
            </Row>
          </Card>
        </PressableCard>

        <Gap size={spacing.lg} />

        {/* --- Check-in prompt ------------------------------------ */}
        {checkinDue && (
          <>
            <Card tone="accent">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="scale" size={22} color={palette.accent} />
                <View style={styles.promptText}>
                  <AppText variant="bodyStrong">Weekly check-in</AppText>
                  <AppText variant="small" tone="muted" style={styles.promptBody}>
                    Record this week&apos;s body weight so volume, calorie estimates
                    and trends stay accurate.
                  </AppText>
                  <Button
                    label="Record check-in"
                    onPress={() => setCheckinOpen(true)}
                    size="sm"
                    style={styles.promptAction}
                  />
                </View>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Today ---------------------------------------------- */}
        <SectionHeader
          title="Today"
          subtitle={
            todayPlanned?.day.is_rest_day
              ? 'Planned rest day'
              : todayPlanned && todayPlanned.exercises.length > 0
                ? `${todayPlanned.exercises.length} ${pluralize(todayPlanned.exercises.length, 'exercise')} planned`
                : 'Nothing planned yet'
          }
        />

        {todayPlanned?.day.is_rest_day ? (
          <Card tone="raised">
            <Row gap={spacing.lg} align="center">
              <Icon name="moon" size={26} color={palette.info} />
              <View style={styles.restText}>
                <AppText variant="bodyStrong">Rest day</AppText>
                <AppText variant="small" tone="muted">
                  Recovery is part of the plan. You can still log cardio or an
                  unplanned session from Train.
                </AppText>
              </View>
            </Row>
          </Card>
        ) : todayPlanned && todayPlanned.exercises.length > 0 ? (
          <PressableCard onPress={() => router.push('/(tabs)/train')} accessibilityLabel="Open today's workout">
            <Card tone="default">
              <Row justify="space-between" align="center">
                <View style={styles.todayText}>
                  <Row gap={spacing.xs} wrap>
                    {todayPlanned.day.muscle_groups.map((group) => (
                      <Chip
                        key={group}
                        label={muscleGroupLabel(group)}
                        size="sm"
                        selected
                        color={muscleGroupColor(group)}
                      />
                    ))}
                  </Row>
                  <AppText variant="h3" style={styles.todayTitle}>
                    {todayPlanned.exercises
                      .slice(0, 2)
                      .map((entry) => entry.exercise_name_snapshot)
                      .join(' · ')}
                    {todayPlanned.exercises.length > 2
                      ? ` +${todayPlanned.exercises.length - 2}`
                      : ''}
                  </AppText>
                  <AppText variant="small" tone="muted">
                    {completedSets} of {plannedSets} planned {pluralize(plannedSets, 'set')} logged
                  </AppText>
                </View>

                <ProgressRing
                  progress={progress}
                  label={`${Math.round(progress * 100)}%`}
                  sublabel="done"
                  size={78}
                />
              </Row>

              <Button
                label={
                  data?.todaySession?.completion_status === 'completed'
                    ? 'View workout summary'
                    : completedSets > 0
                      ? 'Continue workout'
                      : 'Start workout'
                }
                onPress={() => router.push('/(tabs)/train')}
                fullWidth
                style={styles.todayAction}
              />
            </Card>
          </PressableCard>
        ) : (
          <EmptyState
            title="No workout planned for today"
            message="Pick one or two muscle groups for today and choose your exercises. It takes about a minute."
            actionLabel="Plan today"
            onAction={() => router.push(`/plan/${today}`)}
            icon={<Icon name="calendar" size={26} color={palette.textFaint} />}
          />
        )}

        <Gap size={spacing.xl} />

        {/* --- Body + recovery ------------------------------------ */}
        <SectionHeader title="Right now" />
        <Row gap={spacing.md}>
          <StatTile
            label="Body weight"
            value={data?.latestCheckin ? formatWeight(data.latestCheckin.weight_kg, unit) : 'Not recorded'}
            detail={
              weightDelta != null
                ? `${formatDelta(weightDelta, unit)} vs last week`
                : data?.latestCheckin
                  ? `Week of ${formatDayMonth(data.latestCheckin.week_start_date)}`
                  : 'Record it to track trends'
            }
            icon={<Icon name="scale" size={16} color={palette.textFaint} />}
          />
          <StatTile
            label="Body fat"
            value={
              data?.latestCheckin?.body_fat_percentage != null
                ? formatPercent(data.latestCheckin.body_fat_percentage)
                : 'Not recorded'
            }
            detail="Optional measurement"
            icon={<Icon name="target" size={16} color={palette.textFaint} />}
          />
        </Row>

        <Gap size={spacing.md} />

        <Row gap={spacing.md}>
          <StatTile
            label="Sleep last night"
            value={
              data?.todaySleepMinutes != null
                ? formatHoursMinutes(data.todaySleepMinutes)
                : 'Not recorded'
            }
            detail={data?.todaySleepMinutes != null ? 'Recorded today' : 'Tap to add'}
            icon={<Icon name="moon" size={16} color={palette.textFaint} />}
          />
          <PressableCard onPress={() => setSleepOpen(true)} accessibilityLabel="Record sleep" style={styles.flex}>
            <Card tone="raised" style={styles.recoveryCard}>
              <Row justify="space-between" align="flex-start">
                <AppText variant="overline" tone="muted" uppercase>
                  Recovery
                </AppText>
                {data && <RecoveryBadge label={data.recovery.label} />}
              </Row>
              <AppText variant="stat">{data ? `${data.recovery.score}` : '—'}</AppText>
              <AppText variant="caption" tone="faint" numberOfLines={2}>
                {data?.recovery.reasons[0] ?? 'No training recorded yet.'}
              </AppText>
            </Card>
          </PressableCard>
        </Row>

        <Gap size={spacing.xl} />

        {/* --- This week ----------------------------------------- */}
        <SectionHeader
          title="This week"
          subtitle={`${data?.weeklySessionsCompleted ?? 0} of ${data?.weeklySessionsPlanned ?? 0} planned workouts done`}
          action={
            <IconButton
              label="Open planner"
              onPress={() => router.push('/(tabs)/plan')}
              size={36}
              tone="transparent"
              icon={<Icon name="chevronRight" size={18} color={palette.textMuted} />}
            />
          }
        />

        <Card tone="default" padded={false} style={styles.weekCard}>
          <Row gap={0} style={styles.weekStrip}>
            {weekDates(currentWeekStart()).map((date) => {
              const day = data?.weekPlan?.days.find((entry) => entry.day.workout_date === date);
              const isToday = date === today;
              const hasPlan = (day?.exercises.length ?? 0) > 0;
              const isRest = day?.day.is_rest_day ?? false;

              return (
                <PressableCard
                  key={date}
                  onPress={() => router.push(`/plan/${date}`)}
                  accessibilityLabel={`Plan ${formatLongDate(date)}`}
                  style={styles.weekDay}
                >
                  <View style={[styles.weekDayInner, isToday && styles.weekDayToday]}>
                    <AppText variant="caption" tone={isToday ? 'accent' : 'faint'}>
                      {WEEKDAY_SHORT[weekdayIndex(date)]}
                    </AppText>
                    <View
                      style={[
                        styles.weekDot,
                        isRest && styles.weekDotRest,
                        hasPlan && styles.weekDotPlanned,
                      ]}
                    />
                    <AppText variant="caption" tone={hasPlan ? 'default' : 'faint'} numeric>
                      {hasPlan ? day!.exercises.length : isRest ? '—' : '+'}
                    </AppText>
                  </View>
                </PressableCard>
              );
            })}
          </Row>
        </Card>

        <Gap size={spacing.md} />

        <Row gap={spacing.md}>
          <StatTile
            label="Weekly volume"
            value={data && data.weeklyVolumeKg > 0 ? formatVolume(data.weeklyVolumeKg, unit) : '0'}
            detail="Load × reps, this week"
            icon={<Icon name="dumbbell" size={16} color={palette.textFaint} />}
          />
          <StatTile
            label="Weekly cardio"
            value={
              data && data.weeklyCardioMinutes > 0
                ? formatHoursMinutes(data.weeklyCardioMinutes)
                : 'None yet'
            }
            detail="Across all segments"
            icon={<Icon name="activity" size={16} color={palette.textFaint} />}
          />
        </Row>

        <Gap size={spacing.xl} />

        {/* --- Recent PR ----------------------------------------- */}
        <SectionHeader
          title="Latest record"
          action={
            data?.recentPR ? (
              <IconButton
                label="All records"
                onPress={() => router.push('/prs')}
                size={36}
                tone="transparent"
                icon={<Icon name="chevronRight" size={18} color={palette.textMuted} />}
              />
            ) : undefined
          }
        />

        {data?.recentPR ? (
          <PressableCard onPress={() => router.push('/prs')} accessibilityLabel="Personal record history">
            <Card tone="gold">
              <Row justify="space-between" align="center">
                <Row gap={spacing.md} align="center" style={styles.prText}>
                  <View style={styles.prIcon}>
                    <Icon name="trophy" size={22} color={palette.gold} />
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {data.recentPR.exercise_name_snapshot}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {prKindLabel(data.recentPR.kind)} · {formatDayMonth(data.recentPR.workout_date)}
                    </AppText>
                  </View>
                </Row>
                <View style={styles.prValue}>
                  <AppText variant="stat" tone="gold" numeric>
                    {trimNumber(data.recentPR.value, 1)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {prValueUnit(data.recentPR.kind)}
                  </AppText>
                </View>
              </Row>
              {data.recentPR.previous_value != null && (
                <DetailRow
                  label="Previous record"
                  value={`${trimNumber(data.recentPR.previous_value, 1)} ${prValueUnit(data.recentPR.kind)}`}
                />
              )}
            </Card>
          </PressableCard>
        ) : (
          <EmptyState
            compact
            title="No records yet"
            message="Log your first sets and WorkoutMaxxing will start tracking your bests automatically."
            icon={<Icon name="trophy" size={22} color={palette.textFaint} />}
          />
        )}

        <Gap size={spacing.xl} />

        {/* --- Weight trend -------------------------------------- */}
        <SectionHeader title="Weight trend" subtitle="From your weekly check-ins" />
        {weightPoints.length > 1 ? (
          <Card tone="default" padded={false} style={styles.chartCard}>
            <LineChart points={weightPoints} unit="" minSpan={2} width={300} height={168} />
          </Card>
        ) : (
          <EmptyState
            compact
            title={weightPoints.length === 1 ? 'One check-in so far' : 'No check-ins yet'}
            message={
              weightPoints.length === 1
                ? 'Record next week to see your first trend line.'
                : 'Record your body weight to start the trend.'
            }
            actionLabel="Record check-in"
            onAction={() => setCheckinOpen(true)}
            icon={<Icon name="trending" size={22} color={palette.textFaint} />}
          />
        )}

        <Gap size={spacing.xl} />

        {/* --- Shortcuts ----------------------------------------- */}
        <Row gap={spacing.md}>
          <PressableCard onPress={() => router.push('/reports')} accessibilityLabel="Reports" style={styles.flex}>
            <Card tone="raised" style={styles.shortcut}>
              <Icon name="file" size={20} color={palette.accent} />
              <AppText variant="bodyStrong">Reports</AppText>
              <AppText variant="caption" tone="faint">
                Markdown + PDF exports
              </AppText>
            </Card>
          </PressableCard>
          <PressableCard onPress={() => router.push('/prs')} accessibilityLabel="Records" style={styles.flex}>
            <Card tone="raised" style={styles.shortcut}>
              <Icon name="trophy" size={20} color={palette.gold} />
              <AppText variant="bodyStrong">Records</AppText>
              <AppText variant="caption" tone="faint">
                Full PR history
              </AppText>
            </Card>
          </PressableCard>
        </Row>

        {status.kind === 'offline' && status.pending > 0 && (
          <>
            <Gap size={spacing.lg} />
            <Card tone="raised">
              <Row gap={spacing.md} align="center">
                <Icon name="cloud" size={18} color={palette.textMuted} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  {status.pending} {pluralize(status.pending, 'change')} saved on this device.
                  They will upload automatically when you are back online.
                </AppText>
              </Row>
            </Card>
          </>
        )}
      </ScreenScroll>

      <CheckinSheet
        visible={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        userId={userId}
        weightUnit={unit}
        previousWeightKg={data?.latestCheckin?.weight_kg ?? null}
        previousBodyFat={data?.latestCheckin?.body_fat_percentage ?? null}
        onSaved={() => {
          setCheckinDue(false);
          void dashboard.reload();
        }}
      />

      {sleepOpen && (
        <SleepCheckinSheet
          onClose={() => setSleepOpen(false)}
          userId={userId}
          onSaved={() => void dashboard.reload()}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { paddingTop: spacing.md, marginBottom: spacing.lg },
  headerText: { flex: 1 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: palette.surfaceHigh },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  syncCard: { paddingVertical: spacing.md },
  syncText: { flex: 1 },
  syncCopy: { flex: 1 },
  promptText: { flex: 1 },
  promptBody: { marginTop: 2 },
  promptAction: { marginTop: spacing.md, alignSelf: 'flex-start' },
  restText: { flex: 1 },
  todayText: { flex: 1, gap: spacing.xs },
  todayTitle: { marginTop: spacing.xs },
  todayAction: { marginTop: spacing.lg },
  recoveryCard: { gap: spacing.xs },
  weekCard: { paddingVertical: spacing.md },
  weekStrip: { paddingHorizontal: spacing.xs },
  weekDay: { flex: 1 },
  weekDayInner: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  weekDayToday: { backgroundColor: palette.accentSoft },
  weekDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
  },
  weekDotPlanned: { backgroundColor: palette.accent, borderColor: palette.accent },
  weekDotRest: { backgroundColor: palette.info, borderColor: palette.info },
  prText: { flex: 1 },
  prIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prValue: { alignItems: 'flex-end' },
  chartCard: { paddingVertical: spacing.lg, paddingHorizontal: spacing.sm, alignItems: 'center' },
  shortcut: { gap: spacing.xs, alignItems: 'flex-start' },
});
