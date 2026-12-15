/**
 * Progress dashboard.
 *
 * Split into five tabs rather than stacking every metric on one scroll, so
 * each view answers one question. Everything is computed from logged records;
 * sections with no data show what to record to populate them.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { LocalDate } from '@/types';
import { palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  DetailRow,
  EmptyState,
  Loading,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { SegmentedControl } from '@/components/Inputs';
import { BarChart, DistributionBar, LineChart } from '@/components/charts/Charts';
import { useAuth } from '@/providers/AuthProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  getDailyVolume,
  getExerciseReportRows,
  getMuscleGroupReportRows,
  getRecoverySnapshot,
  getStrengthProgression,
  getWeeklyConsistency,
  getWeightHistory,
} from '@/database/repositories/analyticsRepo';
import { getCardioTotalsInRange } from '@/database/repositories/cardioRepo';
import { getSleepInRange } from '@/database/repositories/sleepRepo';
import { getPersonalRecords } from '@/database/repositories/workoutRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { RECOVERY_LABEL_TEXT } from '@/utils/fatigue';
import { averageSleepMinutes } from '@/utils/sleep';
import { formatCalories } from '@/utils/calories';
import { addDays, formatDayMonth, todayLocalDate } from '@/utils/date';
import {
  formatDelta,
  formatDistance,
  formatHoursMinutes,
  formatPercent,
  formatVolume,
  formatWeight,
  pluralize,
  toDisplayWeight,
  trimNumber,
} from '@/utils/format';
import { prDisplayUnit, prDisplayValue, prKindLabel } from '@/utils/pr';

type Section = 'body' | 'strength' | 'consistency' | 'cardio' | 'recovery';

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'body', label: 'Body' },
  { value: 'strength', label: 'Strength' },
  { value: 'consistency', label: 'Habits' },
  { value: 'cardio', label: 'Cardio' },
  { value: 'recovery', label: 'Recovery' },
];

/** Analysis window for the progress screen. */
const WINDOW_DAYS = 90;

export default function ProgressTab() {
  const router = useRouter();
  const { userId, profile } = useAuth();
  const [section, setSection] = useState<Section>('body');

  const today = todayLocalDate();
  const windowStart = addDays(today, -(WINDOW_DAYS - 1));

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      return loadProgress(userId, windowStart, today);
    }, [userId, windowStart, today]),
  );

  const data = screen.data;
  const unit = profile?.weight_unit ?? 'kg';

  if (screen.initialLoading || !userId) {
    return (
      <Screen withTabBar glow>
        <Loading message="Crunching your numbers" />
      </Screen>
    );
  }

  return (
    <Screen withTabBar glow>
      <ScreenScroll withTabBar>
        <View style={styles.header}>
          <AppText variant="overline" tone="accent" uppercase>
            Progress
          </AppText>
          <AppText variant="h1">Last {WINDOW_DAYS} days</AppText>
          <AppText variant="small" tone="muted" style={styles.headerSub}>
            Computed from your logged sets, check-ins and sessions — nothing is
            estimated unless it says so.
          </AppText>
        </View>

        <SegmentedControl options={SECTIONS} value={section} onChange={setSection} />

        <Gap size={spacing.xl} />

        {section === 'body' && <BodySection data={data} unit={unit} />}
        {section === 'strength' && <StrengthSection data={data} unit={unit} onViewPRs={() => router.push('/prs')} />}
        {section === 'consistency' && <ConsistencySection data={data} unit={unit} />}
        {section === 'cardio' && <CardioSection data={data} />}
        {section === 'recovery' && <RecoverySection data={data} />}

        <Gap size={spacing.xl} />
        <Button
          label="Generate a report"
          onPress={() => router.push('/reports')}
          variant="secondary"
          fullWidth
          icon={<Icon name="file" size={15} color={palette.text} />}
        />
      </ScreenScroll>
    </Screen>
  );
}

/**
 * Everything the five sections need, loaded in one pass so switching tabs is
 * instant and does not re-query SQLite.
 */
async function loadProgress(userId: string, windowStart: LocalDate, today: LocalDate) {
  const bodyWeight = await getCurrentBodyWeightKg(userId);
  const [
    weights,
    exercises,
    muscleGroups,
    progression,
    consistency,
    dailyVolume,
    cardio,
    sleep,
    prs,
    recovery,
  ] = await Promise.all([
    getWeightHistory(userId, 26),
    getExerciseReportRows(userId, windowStart, today),
    getMuscleGroupReportRows(userId, windowStart, today),
    getStrengthProgression(userId, windowStart, today, 5),
    getWeeklyConsistency(userId, 8),
    getDailyVolume(userId, addDays(today, -27), today),
    getCardioTotalsInRange(userId, windowStart, today, bodyWeight),
    getSleepInRange(userId, addDays(today, -27), today),
    getPersonalRecords(userId, 12),
    getRecoverySnapshot(userId),
  ]);
  return {
    weights,
    exercises,
    muscleGroups,
    progression,
    consistency,
    dailyVolume,
    cardio,
    sleep,
    prs,
    recovery,
  };
}

type Data = Awaited<ReturnType<typeof loadProgress>>;

/* ------------------------------------------------------------------ */

function BodySection({ data, unit }: { data: Data | null; unit: 'kg' | 'lb' }) {
  const weights = data?.weights ?? [];
  const latest = weights[weights.length - 1];
  const previous = weights[weights.length - 2];
  const first = weights[0];

  const weightPoints = weights.map((point, index) => ({
    x: index,
    y: point.weightKg,
    label: formatDayMonth(point.date),
  }));
  const fatPoints = weights
    .filter((point) => point.bodyFatPercentage != null)
    .map((point, index) => ({
      x: index,
      y: point.bodyFatPercentage as number,
      label: formatDayMonth(point.date),
    }));

  if (weights.length === 0) {
    return (
      <EmptyState
        title="No check-ins yet"
        message="Record your body weight each week and this section fills with your trend, weekly change and body-fat history."
        icon={<Icon name="scale" size={24} color={palette.textFaint} />}
      />
    );
  }

  return (
    <View>
      <Row gap={spacing.md}>
        <StatTile
          label="Current"
          value={latest ? formatWeight(latest.weightKg, unit) : '—'}
          detail={
            previous && latest
              ? `${formatDelta(latest.weightKg - previous.weightKg, unit)} on last week`
              : 'One measurement so far'
          }
          size="sm"
        />
        <StatTile
          label="Since first"
          value={
            first && latest && weights.length > 1
              ? formatDelta(latest.weightKg - first.weightKg, unit)
              : '—'
          }
          detail={first ? `from ${formatDayMonth(first.date)}` : ''}
          size="sm"
        />
      </Row>

      <Gap size={spacing.lg} />
      <SectionHeader title="Weight trend" subtitle={`${weights.length} ${pluralize(weights.length, 'check-in')}`} />
      {weightPoints.length > 1 ? (
        <Card tone="sunken" padded={false} style={styles.chartCard}>
          <LineChart points={weightPoints} minSpan={2} width={300} height={176} />
        </Card>
      ) : (
        <EmptyState compact title="Need two check-ins" message="Record next week to draw the trend." />
      )}

      <Gap size={spacing.lg} />
      <SectionHeader title="Body fat" subtitle="Optional measurement" />
      {fatPoints.length > 1 ? (
        <Card tone="sunken" padded={false} style={styles.chartCard}>
          <LineChart points={fatPoints} color={palette.gold} minSpan={2} unit="%" width={300} height={150} />
        </Card>
      ) : (
        <EmptyState
          compact
          title={fatPoints.length === 1 ? 'One body-fat reading' : 'No body-fat readings'}
          message="Add body fat % during a weekly check-in to track it here."
        />
      )}

      <Gap size={spacing.lg} />
      <SectionHeader title="Weekly changes" />
      <Card tone="default" padded={false}>
        {weights
          .slice()
          .reverse()
          .slice(0, 8)
          .map((point, index, array) => {
            const older = array[index + 1];
            return (
              <View key={point.date}>
                {index > 0 && <Divider />}
                <View style={styles.row}>
                  <Row justify="space-between" align="center">
                    <View>
                      <AppText variant="bodyStrong" numeric>
                        {formatWeight(point.weightKg, unit)}
                      </AppText>
                      <AppText variant="caption" tone="faint">
                        week of {formatDayMonth(point.date)}
                        {point.bodyFatPercentage != null
                          ? ` · ${formatPercent(point.bodyFatPercentage)}`
                          : ''}
                      </AppText>
                    </View>
                    <AppText
                      variant="small"
                      tone={
                        older == null
                          ? 'faint'
                          : point.weightKg > older.weightKg
                            ? 'warning'
                            : 'success'
                      }
                      numeric
                    >
                      {older == null ? '—' : formatDelta(point.weightKg - older.weightKg, unit)}
                    </AppText>
                  </Row>
                </View>
              </View>
            );
          })}
      </Card>
    </View>
  );
}

function StrengthSection({
  data,
  unit,
  onViewPRs,
}: {
  data: Data | null;
  unit: 'kg' | 'lb';
  onViewPRs: () => void;
}) {
  const progression = data?.progression ?? [];
  const exercises = data?.exercises ?? [];
  const prs = data?.prs ?? [];
  const dailyVolume = data?.dailyVolume ?? [];

  if (exercises.length === 0) {
    return (
      <EmptyState
        title="No sets logged yet"
        message="Log a few workouts and this section shows your top weights, estimated one-rep maxes, PR timeline and total volume trend."
        icon={<Icon name="dumbbell" size={24} color={palette.textFaint} />}
      />
    );
  }

  return (
    <View>
      <SectionHeader
        title="Estimated 1RM"
        subtitle={progression[0] ? progression[0].exerciseName : 'Your most-trained lift'}
      />
      {progression[0] && progression[0].points.length > 1 ? (
        <Card tone="sunken" padded={false} style={styles.chartCard}>
          <LineChart
            points={progression[0].points.map((point, index) => ({
              x: index,
              y: point.estimated1RM,
              label: formatDayMonth(point.date),
            }))}
            minSpan={5}
            width={300}
            height={170}
          />
        </Card>
      ) : (
        <EmptyState
          compact
          title="Not enough sessions"
          message="Two or more sessions of the same exercise are needed to draw a progression line."
        />
      )}
      <AppText variant="caption" tone="faint" style={styles.note}>
        Estimated from the Epley formula, for sets of 12 reps or fewer.
      </AppText>

      <Gap size={spacing.lg} />
      <SectionHeader title="Volume trend" subtitle="Last 28 days" />
      {dailyVolume.length > 0 ? (
        <Card tone="sunken" padded={false} style={styles.chartCard}>
          <BarChart
            data={dailyVolume.slice(-14).map((entry) => ({
              value: entry.volumeKg,
              label: formatDayMonth(entry.date).split(' ')[0] ?? '',
            }))}
            width={300}
            height={150}
          />
        </Card>
      ) : (
        <EmptyState compact title="No volume recorded" message="Log sets to see your load trend." />
      )}

      <Gap size={spacing.lg} />
      <SectionHeader title="Exercise bests" subtitle="Top weight and estimated 1RM" />
      <Card tone="default" padded={false}>
        {exercises.slice(0, 10).map((row, index) => (
          <View key={row.exerciseId}>
            {index > 0 && <Divider />}
            <View style={styles.row}>
              <Row justify="space-between" align="center">
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {row.exerciseName}
                  </AppText>
                  <AppText variant="caption" tone="faint">
                    {row.sets} {pluralize(row.sets, 'set')} · {formatVolume(row.volumeKg, unit)}
                  </AppText>
                </View>
                <View style={styles.right}>
                  <AppText variant="bodyStrong" tone="gold" numeric>
                    {formatWeight(row.topWeightKg, unit)}
                  </AppText>
                  <AppText variant="caption" tone="faint" numeric>
                    {row.bestEstimated1RM == null
                      ? 'no 1RM est.'
                      : `1RM ~${trimNumber(toDisplayWeight(row.bestEstimated1RM, unit), 1)}`}
                  </AppText>
                </View>
              </Row>
            </View>
          </View>
        ))}
      </Card>

      <Gap size={spacing.lg} />
      <SectionHeader
        title="PR timeline"
        subtitle={prs.length > 0 ? `${prs.length} recent ${pluralize(prs.length, 'record')}` : 'None yet'}
        action={
          prs.length > 0 ? (
            <Button label="All" onPress={onViewPRs} variant="ghost" size="sm" />
          ) : undefined
        }
      />
      {prs.length === 0 ? (
        <EmptyState compact title="No records yet" message="Beat a previous best and it appears here." />
      ) : (
        <Card tone="default" padded={false}>
          {prs.slice(0, 6).map((pr, index) => (
            <View key={pr.id}>
              {index > 0 && <Divider />}
              <View style={styles.row}>
                <Row justify="space-between" align="center">
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {pr.exercise_name_snapshot}
                    </AppText>
                    <AppText variant="caption" tone="faint">
                      {prKindLabel(pr.kind)} · {formatDayMonth(pr.workout_date)}
                    </AppText>
                  </View>
                  <AppText variant="bodyStrong" tone="gold" numeric>
                    {trimNumber(prDisplayValue(pr.value, pr.kind, unit), 1)} {prDisplayUnit(pr.kind, unit)}
                  </AppText>
                </Row>
              </View>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function ConsistencySection({ data, unit }: { data: Data | null; unit: 'kg' | 'lb' }) {
  const consistency = data?.consistency ?? [];
  const muscleGroups = data?.muscleGroups ?? [];
  const totalCompleted = consistency.reduce((sum, week) => sum + week.completed, 0);
  const totalPlanned = consistency.reduce((sum, week) => sum + week.planned, 0);

  if (totalCompleted === 0 && totalPlanned === 0) {
    return (
      <EmptyState
        title="No workouts yet"
        message="Plan a week and complete a session. This section then shows frequency, planned versus completed, and how often each muscle group gets trained."
        icon={<Icon name="calendar" size={24} color={palette.textFaint} />}
      />
    );
  }

  return (
    <View>
      <Row gap={spacing.md}>
        <StatTile
          label="Completed"
          value={String(totalCompleted)}
          detail="last 8 weeks"
          size="sm"
        />
        <StatTile
          label="Planned"
          value={String(totalPlanned)}
          detail={
            totalPlanned > 0
              ? `${Math.round((totalCompleted / totalPlanned) * 100)}% done`
              : 'nothing planned'
          }
          size="sm"
        />
        <StatTile
          label="Per week"
          value={trimNumber(totalCompleted / Math.max(1, consistency.length), 1)}
          detail="average"
          size="sm"
        />
      </Row>

      <Gap size={spacing.lg} />
      <SectionHeader title="Weekly frequency" subtitle="Completed workouts per week" />
      <Card tone="sunken" padded={false} style={styles.chartCard}>
        <BarChart
          data={consistency.map((week) => ({
            value: week.completed,
            label: formatDayMonth(week.weekStart).split(' ')[0] ?? '',
          }))}
          width={300}
          height={150}
          showValues
        />
      </Card>

      <Gap size={spacing.lg} />
      <SectionHeader title="Planned vs completed" />
      <Card tone="default" padded={false}>
        {consistency
          .slice()
          .reverse()
          .map((week, index) => (
            <View key={week.weekStart}>
              {index > 0 && <Divider />}
              <View style={styles.row}>
                <Row justify="space-between" align="center">
                  <AppText variant="small" tone="muted">
                    Week of {formatDayMonth(week.weekStart)}
                  </AppText>
                  <Row gap={spacing.sm} align="center">
                    <AppText variant="bodyStrong" numeric>
                      {week.completed}
                    </AppText>
                    <AppText variant="caption" tone="faint" numeric>
                      / {week.planned} planned
                    </AppText>
                  </Row>
                </Row>
              </View>
            </View>
          ))}
      </Card>

      <Gap size={spacing.lg} />
      <SectionHeader title="Muscle-group frequency" subtitle="Working sets, last 90 days" />
      {muscleGroups.length === 0 ? (
        <EmptyState compact title="No muscle-group volume" message="Log sets to populate this." />
      ) : (
        <>
          <Card tone="sunken" padded={false} style={styles.chartCard}>
            <BarChart
              data={muscleGroups
                .slice()
                .sort((a, b) => b.sets - a.sets)
                .map((row) => ({
                  value: row.sets,
                  label: muscleGroupLabel(row.muscleGroup).slice(0, 5),
                  color: muscleGroupColor(row.muscleGroup),
                }))}
              width={300}
              height={160}
              showValues
            />
          </Card>
          <Gap size={spacing.md} />
          <Card tone="default">
            <DistributionBar
              segments={muscleGroups.map((row) => ({
                value: row.sets,
                color: muscleGroupColor(row.muscleGroup),
                label: muscleGroupLabel(row.muscleGroup),
              }))}
            />
            <Gap size={spacing.md} />
            {muscleGroups
              .slice()
              .sort((a, b) => b.sets - a.sets)
              .map((row) => (
                <DetailRow
                  key={row.muscleGroup}
                  label={`${muscleGroupLabel(row.muscleGroup)} · ${row.sessions} ${pluralize(row.sessions, 'day')}`}
                  value={`${row.sets} sets · ${formatVolume(row.volumeKg, unit)}`}
                />
              ))}
            <AppText variant="caption" tone="faint" style={styles.note}>
              A set counts fully toward the exercise&apos;s primary group and half
              toward each other group it works.
            </AppText>
          </Card>
        </>
      )}
    </View>
  );
}

function CardioSection({ data }: { data: Data | null }) {
  const cardio = data?.cardio;
  const activities = (['walking', 'jogging', 'running'] as const).filter(
    (activity) => (cardio?.byActivity[activity].durationSeconds ?? 0) > 0,
  );

  if (!cardio || cardio.durationSeconds === 0) {
    return (
      <EmptyState
        title="No cardio recorded"
        message="Add cardio segments to a workout and this section shows weekly duration, distance and a per-activity calorie breakdown."
        icon={<Icon name="activity" size={24} color={palette.textFaint} />}
      />
    );
  }

  return (
    <View>
      <Row gap={spacing.md}>
        <StatTile
          label="Total time"
          value={formatHoursMinutes(cardio.durationSeconds / 60)}
          detail="last 90 days"
          size="sm"
        />
        <StatTile
          label="Distance"
          value={formatDistance(cardio.distanceKm)}
          detail="where recorded"
          size="sm"
        />
        <StatTile
          label="Energy"
          value={formatCalories(cardio.calories)}
          detail="estimated"
          size="sm"
        />
      </Row>

      <Gap size={spacing.lg} />
      <SectionHeader title="Energy by activity" />
      <Card tone="sunken" padded={false} style={styles.chartCard}>
        <BarChart
          data={activities.map((activity) => ({
            value: Math.round(cardio.byActivity[activity].calories),
            label: activity,
            color:
              activity === 'running'
                ? palette.danger
                : activity === 'jogging'
                  ? palette.gold
                  : palette.info,
          }))}
          width={300}
          height={150}
          showValues
        />
      </Card>

      <Gap size={spacing.lg} />
      <SectionHeader title="Breakdown" subtitle="Walking, jogging and running" />
      <Card tone="default">
        {activities.map((activity) => {
          const bucket = cardio.byActivity[activity];
          return (
            <View key={activity}>
              <Row justify="space-between" align="center" style={styles.activityRow}>
                <Row gap={spacing.sm} align="center">
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor:
                          activity === 'running'
                            ? palette.danger
                            : activity === 'jogging'
                              ? palette.gold
                              : palette.info,
                      },
                    ]}
                  />
                  <AppText variant="bodyStrong">{activity}</AppText>
                </Row>
                <AppText variant="small" tone="muted" numeric>
                  {formatHoursMinutes(bucket.durationSeconds / 60)} ·{' '}
                  {formatDistance(bucket.distanceKm)} · {formatCalories(bucket.calories)}
                </AppText>
              </Row>
            </View>
          );
        })}
      </Card>
    </View>
  );
}

function RecoverySection({ data }: { data: Data | null }) {
  const recovery = data?.recovery;
  const sleep = data?.sleep ?? [];
  const average = averageSleepMinutes(sleep);

  const sleepPoints = sleep.map((log, index) => ({
    x: index,
    y: Math.round((log.duration_minutes / 60) * 10) / 10,
    label: formatDayMonth(log.workout_date),
  }));

  return (
    <View>
      {recovery && (
        <Card tone="raised">
          <Row justify="space-between" align="center">
            <View style={styles.flex}>
              <AppText variant="overline" tone="muted" uppercase>
                Recovery indicator
              </AppText>
              <AppText variant="h3">{RECOVERY_LABEL_TEXT[recovery.label]}</AppText>
            </View>
            <AppText variant="statLarge" numeric>
              {recovery.score}
            </AppText>
          </Row>
          <Gap size={spacing.md} />
          {recovery.reasons.map((reason, index) => (
            <Row key={index} gap={spacing.sm} align="flex-start" style={styles.reason}>
              <View style={styles.bullet} />
              <AppText variant="small" tone="muted" style={styles.flex}>
                {reason}
              </AppText>
            </Row>
          ))}
          <AppText variant="caption" tone="faint" style={styles.note}>
            A transparent score over recorded sessions, sets, muscle-group
            spacing and sleep. Not a physiological measurement.
          </AppText>
        </Card>
      )}

      <Gap size={spacing.lg} />
      <Row gap={spacing.md}>
        <StatTile
          label="Nights recorded"
          value={String(sleep.length)}
          detail="last 28 days"
          size="sm"
        />
        <StatTile
          label="Average sleep"
          value={average == null ? 'Not recorded' : formatHoursMinutes(average)}
          detail="per recorded night"
          size="sm"
        />
      </Row>

      <Gap size={spacing.lg} />
      <SectionHeader title="Sleep" subtitle="Hours per night" />
      {sleepPoints.length > 1 ? (
        <Card tone="sunken" padded={false} style={styles.chartCard}>
          <LineChart points={sleepPoints} color={palette.info} unit="h" includeZero width={300} height={160} />
        </Card>
      ) : (
        <EmptyState
          compact
          title={sleepPoints.length === 1 ? 'One night recorded' : 'No sleep recorded'}
          message="The sleep check-in appears before your first set each day. Two nights are needed to draw a trend."
        />
      )}

      <Gap size={spacing.lg} />
      <SectionHeader title="Muscle-group spacing" subtitle="Days since last trained" />
      {recovery && recovery.byMuscleGroup.length > 0 ? (
        <Card tone="default">
          {recovery.byMuscleGroup.map((group) => (
            <DetailRow
              key={group.muscleGroup}
              label={muscleGroupLabel(group.muscleGroup)}
              value={
                group.daysSinceLastTrained == null
                  ? 'Never trained'
                  : group.daysSinceLastTrained === 0
                    ? `Today · ${group.setsLast7Days} sets this week`
                    : `${group.daysSinceLastTrained}d ago · ${group.setsLast7Days} sets this week`
              }
              tone={
                group.daysSinceLastTrained != null && group.daysSinceLastTrained <= 1
                  ? 'warning'
                  : 'default'
              }
            />
          ))}
        </Card>
      ) : (
        <EmptyState compact title="No training recorded" message="Log a session to populate this." />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { paddingTop: spacing.sm, marginBottom: spacing.lg },
  headerSub: { marginTop: spacing.sm, maxWidth: 330 },
  chartCard: { paddingVertical: spacing.lg, paddingHorizontal: spacing.sm, alignItems: 'center' },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  right: { alignItems: 'flex-end' },
  note: { marginTop: spacing.sm },
  reason: { marginBottom: spacing.xs },
  bullet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: palette.accent,
    marginTop: 7,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  activityRow: { paddingVertical: spacing.sm },
});
