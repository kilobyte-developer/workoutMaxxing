/**
 * Home dashboard.
 *
 * Shows what the user actually recorded. Every tile has either a real value or
 * an explicit empty state — nothing is filled with sample data, and a value
 * that was never measured says "Not recorded" rather than showing a zero.
 *
 * ### Hierarchy
 *
 * Today's workout is the hero in **every** state — planned, running, finished,
 * rest day, or not planned at all. It is the one thing the screen is for, so it
 * keeps the same position and the same visual weight rather than being
 * displaced by whatever else happens to need attention. Supporting information
 * (sync, the weekly check-in prompt, body stats, trends, records) sits below it
 * in descending order of how often it is acted on.
 *
 * The sync indicator is a pill in the header rather than the full-width card it
 * used to be: it still reports every state and still syncs on tap, but it no
 * longer costs the hero its position.
 */

import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import type { MuscleGroup, PlanDayDetail } from '@/types';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll, SCREEN_GUTTER } from '@/components/Surface';
import {
  DetailRow,
  EmptyState,
  HeroMetric,
  Loading,
  ProgressBar,
  RecoveryBadge,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { BrandMark, Wordmark } from '@/components/Brand';
import { AthleteImage } from '@/components/AthleteImage';
import { LineChart } from '@/components/charts/Charts';
import { Chip } from '@/components/Inputs';
import { CheckinSheet } from '@/features/checkin/CheckinSheet';
import { SleepCheckinSheet } from '@/features/sleep/SleepCheckinSheet';
import { shouldAskCheckin } from '@/features/prompts/prompts';
import { estimatePlannedSession, focusTitle } from '@/features/planner/estimate';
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
  formatDuration,
  formatHoursMinutes,
  formatPercent,
  formatVolume,
  formatWeight,
  pluralize,
  trimNumber,
} from '@/utils/format';
import { prDisplayUnit, prDisplayValue, prKindLabel } from '@/utils/pr';
import { describeStatus } from '@/database/sync/syncEngine';

/** Height of the hero's imagery band. */
const HERO_IMAGE_HEIGHT = 190;

export default function Home() {
  const router = useRouter();
  const { userId, profile, offlineGrace } = useAuth();
  const { status, syncNow } = useSync();
  // The trend chart used to be pinned at 300dp, which left it narrower than
  // its card on this screen and wrong on every other screen width. Derived
  // from the window instead: page gutters either side, then the chart card's
  // own horizontal padding.
  const { width: windowWidth } = useWindowDimensions();
  const chartWidth = windowWidth - SCREEN_GUTTER * 2 - spacing.sm * 2;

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
  const firstName = profile?.display_name?.split(' ')[0] ?? null;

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
        {/* --- Top navigation ------------------------------------- */}
        <Row justify="space-between" align="center" style={styles.topNav}>
          <Row gap={spacing.sm} align="center">
            <BrandMark size={22} />
            <Wordmark size="sm" />
          </Row>

          <Row gap={spacing.sm} align="center">
            <IconButton
              label="Reminders and settings"
              onPress={() => router.push('/profile')}
              size={38}
              icon={<Icon name="bell" size={control.iconSm} color={palette.textMuted} />}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile and settings"
              onPress={() => router.push('/profile')}
            >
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
                  <Icon name="user" size={control.iconMd} color={palette.accent} />
                </View>
              )}
            </Pressable>
          </Row>
        </Row>

        {/* --- Welcome -------------------------------------------- */}
        <View style={styles.welcome}>
          <AppText variant="overline" tone="muted" uppercase>
            {formatLongDate(today)}
          </AppText>
          <AppText variant="h1" style={styles.greeting}>
            {greetingForHour(now.getHours())}
            {firstName ? `,\n${firstName}` : ''}
          </AppText>
          <AppText variant="small" tone="muted" style={styles.greetingSub}>
            {describeDay({
              isRestDay: todayPlanned?.day.is_rest_day ?? false,
              exerciseCount: todayPlanned?.exercises.length ?? 0,
              completedSets,
              plannedSets,
              completed: data?.todaySession?.completion_status === 'completed',
              started: data?.todaySession != null,
            })}
          </AppText>

          <SyncPill
            label={describeStatus(status).label}
            detail={
              offlineGrace
                ? 'Signed in on this device. Reconnect to sync and use AI.'
                : describeStatus(status).detail
            }
            kind={status.kind}
            onPress={handleRefresh}
          />
        </View>

        {/* --- Today's workout: the hero -------------------------- */}
        <TodayHero
          plan={todayPlanned}
          completedSets={completedSets}
          plannedSets={plannedSets}
          progress={progress}
          started={data?.todaySession != null}
          completed={data?.todaySession?.completion_status === 'completed'}
          onStart={() => router.push('/(tabs)/train')}
          onPlan={() => router.push(`/plan/${today}`)}
        />

        {/* --- Check-in prompt ------------------------------------ */}
        {checkinDue && (
          <>
            <Gap size={spacing.lg} />
            <PressableCard
              onPress={() => setCheckinOpen(true)}
              accessibilityLabel="Record this week's check-in"
            >
              <Card tone="accent">
                <Row gap={spacing.md} align="center">
                  <View style={styles.promptIcon}>
                    <Icon name="scale" size={control.iconMd} color={palette.accent} />
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">Weekly check-in due</AppText>
                    <AppText variant="caption" tone="muted">
                      Record your body weight to keep volume and trends accurate.
                    </AppText>
                  </View>
                  <Icon name="chevronRight" size={control.iconSm} color={palette.accent} />
                </Row>
              </Card>
            </PressableCard>
          </>
        )}

        <Gap size={spacing.xxl} />

        {/* --- Quick statistics ----------------------------------- */}
        <SectionHeader title="Right now" subtitle="Your latest recorded measurements" />

        <Row gap={spacing.md}>
          <StatTile
            label="Body weight"
            value={data?.latestCheckin ? formatWeight(data.latestCheckin.weight_kg, unit) : '—'}
            detail={
              weightDelta != null
                ? `${formatDelta(weightDelta, unit)} vs last week`
                : data?.latestCheckin
                  ? `Week of ${formatDayMonth(data.latestCheckin.week_start_date)}`
                  : 'Not recorded yet'
            }
            trend={
              weightDelta == null || weightDelta === 0
                ? undefined
                : weightDelta > 0
                  ? 'up'
                  : 'down'
            }
            icon={<Icon name="scale" size={control.iconSm} color={palette.textFaint} />}
          />
          <StatTile
            label="Body fat"
            value={
              data?.latestCheckin?.body_fat_percentage != null
                ? formatPercent(data.latestCheckin.body_fat_percentage)
                : '—'
            }
            detail={
              data?.latestCheckin?.body_fat_percentage != null
                ? 'From your last check-in'
                : 'Optional measurement'
            }
            icon={<Icon name="target" size={control.iconSm} color={palette.textFaint} />}
          />
        </Row>

        <Gap size={spacing.md} />

        {/* `stretch`, not the default `center`: the recovery card runs two
            lines of reason text and the sleep tile one, and centred children
            would leave the pair with different top edges. */}
        <Row gap={spacing.md} align="stretch">
          <PressableCard
            onPress={() => setSleepOpen(true)}
            accessibilityLabel="Record sleep"
            style={styles.flex}
          >
            <StatTile
              label="Sleep"
              value={
                data?.todaySleepMinutes != null
                  ? formatHoursMinutes(data.todaySleepMinutes)
                  : '—'
              }
              detail={data?.todaySleepMinutes != null ? 'Recorded today' : 'Tap to add last night'}
              icon={<Icon name="moon" size={control.iconSm} color={palette.textFaint} />}
            />
          </PressableCard>

          <Card tone="raised" style={[styles.flex, styles.recoveryCard]}>
            <Row justify="space-between" align="center" gap={spacing.sm}>
              <AppText variant="overline" tone="muted" uppercase>
                Recovery
              </AppText>
              {data && <RecoveryBadge label={data.recovery.label} />}
            </Row>
            <AppText variant="stat" numeric>
              {data ? `${data.recovery.score}` : '—'}
            </AppText>
            <AppText variant="caption" tone="faint" numberOfLines={2}>
              {data?.recovery.reasons[0] ?? 'No training recorded yet.'}
            </AppText>
          </Card>
        </Row>

        <Gap size={spacing.xxl} />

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
              icon={<Icon name="chevronRight" size={control.iconSm} color={palette.textMuted} />}
            />
          }
        />

        <Card tone="sunken" padded={false} style={styles.weekCard}>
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
            size="sm"
            icon={<Icon name="dumbbell" size={control.iconSm} color={palette.textFaint} />}
          />
          <StatTile
            label="Weekly cardio"
            value={
              data && data.weeklyCardioMinutes > 0
                ? formatHoursMinutes(data.weeklyCardioMinutes)
                : 'None yet'
            }
            detail="Across all segments"
            size="sm"
            icon={<Icon name="activity" size={control.iconSm} color={palette.textFaint} />}
          />
        </Row>

        <Gap size={spacing.xxl} />

        {/* --- Progress ------------------------------------------ */}
        <SectionHeader title="Weight trend" subtitle="From your weekly check-ins" />
        {weightPoints.length > 1 ? (
          <Card tone="sunken" padded={false} style={styles.chartCard}>
            <LineChart points={weightPoints} unit="" minSpan={2} width={chartWidth} height={168} />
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
            icon={<Icon name="trending" size={control.iconLg} color={palette.textFaint} />}
          />
        )}

        <Gap size={spacing.xxl} />

        {/* --- Recent achievement -------------------------------- */}
        <SectionHeader
          title="Latest record"
          overline={data?.recentPR ? 'Personal best' : undefined}
          action={
            data?.recentPR ? (
              <IconButton
                label="All records"
                onPress={() => router.push('/prs')}
                size={36}
                tone="transparent"
                icon={<Icon name="chevronRight" size={control.iconSm} color={palette.textMuted} />}
              />
            ) : undefined
          }
        />

        {data?.recentPR ? (
          <PressableCard onPress={() => router.push('/prs')} accessibilityLabel="Personal record history">
            <Card tone="gold">
              <Row justify="space-between" align="center" gap={spacing.md}>
                <Row gap={spacing.md} align="center" style={styles.prText}>
                  <View style={styles.prIcon}>
                    <Icon name="trophy" size={control.iconMd} color={palette.gold} />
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
                    {trimNumber(prDisplayValue(data.recentPR.value, data.recentPR.kind, unit), 1)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {prDisplayUnit(data.recentPR.kind, unit)}
                  </AppText>
                </View>
              </Row>
              {data.recentPR.previous_value != null && (
                <DetailRow
                  label="Previous record"
                  value={`${trimNumber(prDisplayValue(data.recentPR.previous_value, data.recentPR.kind, unit), 1)} ${prDisplayUnit(data.recentPR.kind, unit)}`}
                />
              )}
            </Card>
          </PressableCard>
        ) : (
          <EmptyState
            compact
            title="No records yet"
            message="Log your first sets and WorkoutMaxxing will start tracking your bests automatically."
            icon={<Icon name="trophy" size={control.iconLg} color={palette.textFaint} />}
          />
        )}

        <Gap size={spacing.xxl} />

        {/* --- Shortcuts ----------------------------------------- */}
        {/* "Markdown + PDF exports" wraps to two lines and "Full PR history"
            does not, so these two have to stretch to stay level. */}
        <Row gap={spacing.md} align="stretch">
          <PressableCard onPress={() => router.push('/reports')} accessibilityLabel="Reports" style={styles.flex}>
            <Card tone="raised" style={styles.shortcut}>
              <View style={styles.shortcutIcon}>
                <Icon name="file" size={control.iconMd} color={palette.accent} />
              </View>
              <AppText variant="bodyStrong">Reports</AppText>
              <AppText variant="caption" tone="faint">
                Markdown + PDF exports
              </AppText>
            </Card>
          </PressableCard>
          <PressableCard onPress={() => router.push('/prs')} accessibilityLabel="Records" style={styles.flex}>
            <Card tone="raised" style={styles.shortcut}>
              <View style={[styles.shortcutIcon, styles.shortcutIconGold]}>
                <Icon name="trophy" size={control.iconMd} color={palette.gold} />
              </View>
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
                <Icon name="cloud" size={control.iconSm} color={palette.textMuted} />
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

/* ------------------------------------------------------------------ */
/* Hero                                                                 */
/* ------------------------------------------------------------------ */

/**
 * Today's workout.
 *
 * One component for all five states the day can be in, because they are the
 * same object at different points in its life and swapping layouts between them
 * would make the screen feel like it jumped. The imagery, the title, the metric
 * row and the action all change; the shape does not.
 */
function TodayHero({
  plan,
  completedSets,
  plannedSets,
  progress,
  started,
  completed,
  onStart,
  onPlan,
}: {
  plan: PlanDayDetail | null;
  completedSets: number;
  plannedSets: number;
  progress: number;
  started: boolean;
  completed: boolean;
  onStart: () => void;
  onPlan: () => void;
}) {
  const groups: MuscleGroup[] = plan?.day.muscle_groups ?? [];
  const isRestDay = plan?.day.is_rest_day ?? false;
  const hasExercises = (plan?.exercises.length ?? 0) > 0;

  // Derived from the same plan detail the dashboard already loaded, so the hero
  // costs no extra query.
  const estimate = estimatePlannedSession(plan);

  const title = isRestDay
    ? 'Rest day'
    : hasExercises
      ? (focusTitle(groups.map(muscleGroupLabel)) ?? 'Training day')
      : 'Nothing planned';

  const statusLabel = completed
    ? 'Completed'
    : started
      ? 'In progress'
      : isRestDay
        ? 'Recovery'
        : hasExercises
          ? 'Ready'
          : 'Unplanned';

  return (
    <Card tone="default" hero padded={false} style={styles.hero}>
      <AthleteImage
        // A rest day can still carry the groups picked before it was marked
        // as rest; the hero shows the day off, not those.
        muscleGroups={isRestDay ? [] : groups}
        height={HERO_IMAGE_HEIGHT}
        resting={isRestDay || completed}
      />

      <View style={[styles.heroTop, { height: HERO_IMAGE_HEIGHT }]}>
        <Row justify="space-between" align="flex-start" gap={spacing.sm}>
          <AppText variant="overline" tone="accent" uppercase>
            Today
          </AppText>
          <View style={styles.heroStatus}>
            <AppText variant="caption" tone="muted" uppercase>
              {statusLabel}
            </AppText>
          </View>
        </Row>

        <View style={styles.heroTitleBlock}>
          <AppText variant="h1" numberOfLines={2} style={styles.heroTitle}>
            {title}
          </AppText>
          {groups.length > 0 && !isRestDay && (
            <Row gap={spacing.xs} wrap style={styles.heroChips}>
              {groups.map((group) => (
                <Chip
                  key={group}
                  label={muscleGroupLabel(group)}
                  size="sm"
                  selected
                  color={muscleGroupColor(group)}
                />
              ))}
            </Row>
          )}
        </View>
      </View>

      <View style={styles.heroBody}>
        {isRestDay ? (
          <>
            <Row gap={spacing.md} align="center">
              <Icon name="moon" size={control.iconLg} color={palette.info} filled />
              <AppText variant="small" tone="muted" style={styles.flex}>
                Recovery is part of the plan. You can still log cardio or an
                unplanned session from Train.
              </AppText>
            </Row>
            <Button
              label="Open Train"
              onPress={onStart}
              variant="secondary"
              fullWidth
              style={styles.heroAction}
            />
          </>
        ) : hasExercises ? (
          <>
            <Row gap={spacing.md} align="center">
              <HeroMetric
                icon={<Icon name="clock" size={control.iconSm} color={palette.textFaint} />}
                value={formatDuration(estimate.durationSeconds)}
                label="Est. time"
              />
              <HeroMetric
                icon={<Icon name="dumbbell" size={control.iconSm} color={palette.textFaint} />}
                value={String(estimate.exerciseCount)}
                label={pluralize(estimate.exerciseCount, 'Exercise')}
              />
              <HeroMetric
                icon={<Icon name="target" size={control.iconSm} color={palette.textFaint} />}
                value={started ? `${completedSets}/${plannedSets}` : String(plannedSets)}
                label="Sets"
                tone={started ? 'accent' : 'default'}
              />
            </Row>

            {started && plannedSets > 0 && (
              <ProgressBar progress={progress} style={styles.heroProgress} />
            )}

            <Button
              label={
                completed ? 'View workout summary' : started ? 'Continue workout' : 'Start workout'
              }
              onPress={onStart}
              variant={completed ? 'secondary' : 'primary'}
              size="lg"
              fullWidth
              style={styles.heroAction}
              icon={
                completed ? undefined : (
                  <Icon name="play" size={14} color={palette.onAccent} filled />
                )
              }
            />
          </>
        ) : (
          <>
            <AppText variant="small" tone="muted">
              Pick one or two muscle groups for today and choose your exercises.
              It takes about a minute.
            </AppText>
            <Button
              label="Plan today"
              onPress={onPlan}
              fullWidth
              size="lg"
              style={styles.heroAction}
              icon={<Icon name="calendar" size={14} color={palette.onAccent} />}
            />
          </>
        )}
      </View>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Sync pill                                                            */
/* ------------------------------------------------------------------ */

/**
 * Compact sync state. Reports the same five states the old full-width card
 * did and still syncs on tap — it just does not take the hero's place to do it.
 */
function SyncPill({
  label,
  detail,
  kind,
  onPress,
}: {
  label: string;
  detail: string;
  kind: string;
  onPress: () => void;
}) {
  const tone =
    kind === 'failed'
      ? palette.danger
      : kind === 'synced'
        ? palette.success
        : kind === 'offline'
          ? palette.textFaint
          : palette.info;

  return (
    <Pressable
      accessibilityRole="button"
      // Some details end in a full stop and some do not; avoid reading "..".
      accessibilityLabel={`${label}. ${detail}${/[.!?…]$/.test(detail) ? '' : '.'} Tap to sync.`}
      onPress={onPress}
      style={styles.syncPill}
      hitSlop={8}
    >
      <View style={[styles.syncDot, { backgroundColor: tone }]} />
      <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.flex}>
        {label}
      </AppText>
      <Icon name="sync" size={12} color={palette.textFaint} />
    </Pressable>
  );
}

/**
 * The one-line subtitle under the greeting.
 *
 * Every branch reports something the user actually did or planned — there is
 * deliberately no generic motivational copy here, because a line that says the
 * same thing every morning stops being read by the second day.
 */
function describeDay({
  isRestDay,
  exerciseCount,
  completedSets,
  plannedSets,
  completed,
  started,
}: {
  isRestDay: boolean;
  exerciseCount: number;
  completedSets: number;
  plannedSets: number;
  completed: boolean;
  started: boolean;
}): string {
  if (completed) {
    return `Session done — ${completedSets} ${pluralize(completedSets, 'set')} logged today.`;
  }
  if (started) {
    return `${completedSets} of ${plannedSets} ${pluralize(plannedSets, 'set')} logged so far.`;
  }
  if (isRestDay) return 'Rest day. Recovery is part of the plan.';
  if (exerciseCount > 0) {
    return `${exerciseCount} ${pluralize(exerciseCount, 'exercise')} ready when you are.`;
  }
  return 'Nothing planned for today yet.';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },

  topNav: { paddingTop: spacing.sm, marginBottom: spacing.xl },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: palette.surfaceHigh },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.accentBorder,
  },

  welcome: { marginBottom: spacing.xl },
  greeting: { marginTop: spacing.xs },
  greetingSub: { marginTop: spacing.sm, maxWidth: 320 },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    paddingVertical: 5,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    maxWidth: '100%',
  },
  syncDot: { width: 6, height: 6, borderRadius: 3 },

  hero: { overflow: 'hidden' },
  heroTop: { padding: spacing.lg, justifyContent: 'space-between' },
  heroStatus: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  heroTitleBlock: { gap: spacing.sm },
  heroTitle: { maxWidth: '82%' },
  heroChips: { marginTop: 2 },
  heroBody: {
    padding: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
    backgroundColor: palette.surface,
  },
  heroProgress: { marginTop: spacing.md },
  heroAction: { marginTop: spacing.lg },

  promptIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  recoveryCard: { gap: spacing.xs, paddingVertical: spacing.md, paddingHorizontal: spacing.md },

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

  // `flex` so the card fills a row whose children stretch, rather than
  // collapsing to its own content height inside a taller pressable.
  shortcut: { gap: spacing.xs, alignItems: 'flex-start', flex: 1 },
  shortcutIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  shortcutIconGold: { backgroundColor: palette.goldSoft },
});
