/**
 * Weekly planner overview.
 *
 * Shows all seven days of a week with what is planned on each, lets the user
 * move between weeks, and gates on the body-weight check-in before a *new*
 * week is planned (the Sunday reminder's follow-up).
 *
 * The AI review is launched from here but never applied from here — see
 * `plan/review`.
 */

import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  Badge,
  EmptyState,
  Loading,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip } from '@/components/Inputs';
import { CheckinSheet } from '@/features/checkin/CheckinSheet';
import { shouldAskCheckin } from '@/features/prompts/prompts';
import { useAuth } from '@/providers/AuthProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { getOrCreatePlan, activatePlan } from '@/database/repositories/planRepo';
import { getLatestCheckin, getCheckinForWeek } from '@/database/repositories/checkinRepo';
import { getLatestRecommendation } from '@/database/repositories/aiRepo';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import {
  addDays,
  currentWeekStart,
  formatDayMonth,
  formatRange,
  todayLocalDate,
  WEEKDAY_LABELS,
  weekdayIndex,
} from '@/utils/date';
import { pluralize } from '@/utils/format';
import { useToast } from '@/providers/ToastProvider';

export default function PlanTab() {
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { show } = useToast();

  const [weekStart, setWeekStart] = useState(() => currentWeekStart());
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [checkinDue, setCheckinDue] = useState(false);
  const [activating, setActivating] = useState(false);

  const plan = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      const [detail, latestCheckin, weekCheckin, analysis] = await Promise.all([
        getOrCreatePlan(userId, weekStart),
        getLatestCheckin(userId),
        getCheckinForWeek(userId, weekStart),
        getLatestRecommendation(userId, 'plan_analysis'),
      ]);
      return { detail, latestCheckin, weekCheckin, analysis };
    }, [userId, weekStart]),
  );

  useEffect(() => {
    if (!userId) return;
    void shouldAskCheckin(userId, weekStart).then(setCheckinDue);
  }, [userId, weekStart, plan.data]);

  if (plan.initialLoading || !userId || !plan.data) {
    return (
      <Screen withTabBar glow>
        <Loading message="Opening your planner" />
      </Screen>
    );
  }

  const { detail, latestCheckin, weekCheckin, analysis } = plan.data;
  const today = todayLocalDate();
  const thisWeek = currentWeekStart();
  const isCurrentWeek = weekStart === thisWeek;
  const isFutureWeek = weekStart > thisWeek;

  const trainingDays = detail.days.filter(
    (entry) => !entry.day.is_rest_day && entry.exercises.length > 0,
  );
  const restDays = detail.days.filter((entry) => entry.day.is_rest_day);
  const totalExercises = detail.days.reduce((sum, entry) => sum + entry.exercises.length, 0);
  const totalSets = detail.days.reduce(
    (sum, entry) => sum + entry.exercises.reduce((inner, exercise) => inner + exercise.target_sets, 0),
    0,
  );
  const hasAnything = totalExercises > 0 || restDays.length > 0;

  const handleActivate = async () => {
    setActivating(true);
    try {
      await activatePlan(detail.plan);
      show({ message: 'Week locked in. Good luck.', tone: 'success', icon: 'check' });
      await plan.reload();
    } finally {
      setActivating(false);
    }
  };

  return (
    <Screen withTabBar glow>
      <ScreenScroll withTabBar>
        {/* --- Week switcher ------------------------------------- */}
        <Row justify="space-between" align="center" style={styles.header}>
          <IconButton
            label="Previous week"
            onPress={() => setWeekStart(addDays(weekStart, -7))}
            icon={<Icon name="chevronLeft" size={control.iconSm} color={palette.textMuted} />}
            size={40}
          />
          <View style={styles.headerCentre}>
            <AppText variant="overline" tone="accent" uppercase center>
              {isCurrentWeek ? 'This week' : isFutureWeek ? 'Upcoming week' : 'Past week'}
            </AppText>
            <AppText variant="h3" center>
              {formatRange(weekStart, addDays(weekStart, 6))}
            </AppText>
          </View>
          <IconButton
            label="Next week"
            onPress={() => setWeekStart(addDays(weekStart, 7))}
            icon={<Icon name="chevronRight" size={control.iconSm} color={palette.textMuted} />}
            size={40}
          />
        </Row>

        {!isCurrentWeek && (
          <>
            <Button
              label="Back to this week"
              onPress={() => setWeekStart(thisWeek)}
              variant="ghost"
              size="sm"
            />
            <Gap size={spacing.sm} />
          </>
        )}

        {/* --- Check-in gate ------------------------------------ */}
        {checkinDue && !weekCheckin && (
          <>
            <Card tone="accent">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="scale" size={control.iconMd} color={palette.accent} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Before you plan this week</AppText>
                  <AppText variant="small" tone="muted" style={styles.gapTop}>
                    Record your current body weight. It is used for volume,
                    calorie estimates and the AI review&apos;s recovery context.
                    Body fat is optional.
                  </AppText>
                  <Row gap={spacing.sm} style={styles.gapTop}>
                    <Button label="Record now" onPress={() => setCheckinOpen(true)} size="sm" />
                    <Button
                      label="Later"
                      onPress={() => setCheckinDue(false)}
                      variant="ghost"
                      size="sm"
                    />
                  </Row>
                </View>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Week summary ------------------------------------- */}
        {hasAnything && (
          <>
            <Row gap={spacing.md}>
              <StatTile
                label="Training days"
                value={String(trainingDays.length)}
                detail={`${restDays.length} rest ${pluralize(restDays.length, 'day')}`}
                size="sm"
              />
              <StatTile
                label="Exercises"
                value={String(totalExercises)}
                detail={`${totalSets} planned sets`}
                size="sm"
              />
            </Row>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Days --------------------------------------------- */}
        <SectionHeader
          title="Your week"
          subtitle="Tap a day to choose muscle groups and exercises"
        />

        <View style={styles.days}>
          {detail.days.map((entry) => {
            const { day, exercises } = entry;
            const isToday = day.workout_date === today;
            const setCount = exercises.reduce((sum, exercise) => sum + exercise.target_sets, 0);

            return (
              <PressableCard
                key={day.id}
                onPress={() => router.push(`/plan/${day.workout_date}`)}
                accessibilityLabel={`Plan ${WEEKDAY_LABELS[weekdayIndex(day.workout_date)]}`}
              >
                <Card
                  tone={day.is_rest_day ? 'raised' : exercises.length > 0 ? 'default' : 'raised'}
                  style={[styles.dayCard, isToday && styles.dayCardToday]}
                >
                  <Row justify="space-between" align="center">
                    <View style={styles.dayLeft}>
                      <Row gap={spacing.sm} align="center">
                        {/*
                          State reads from a dot rather than a bar down the
                          card's left edge: a 3dp border against the card's
                          1dp one mitres along an 18dp corner radius on
                          Android and renders as a crescent overhanging the
                          corner. The dot is also the same cue the dashboard's
                          week strip already uses for these three states.
                        */}
                        <View
                          style={[
                            styles.dayDot,
                            day.is_rest_day
                              ? styles.dayDotRest
                              : exercises.length > 0
                                ? styles.dayDotPlanned
                                : styles.dayDotEmpty,
                          ]}
                        />
                        <AppText variant="bodyStrong">
                          {WEEKDAY_LABELS[weekdayIndex(day.workout_date)]}
                        </AppText>
                        <AppText variant="caption" tone="faint">
                          {formatDayMonth(day.workout_date)}
                        </AppText>
                        {isToday && <Badge label="Today" tone="accent" />}
                      </Row>

                      {day.is_rest_day ? (
                        <Row gap={spacing.xs} align="center" style={styles.gapTop}>
                          <Icon name="moon" size={13} color={palette.info} filled />
                          <AppText variant="small" tone="muted">
                            Rest day
                          </AppText>
                        </Row>
                      ) : exercises.length > 0 ? (
                        <>
                          <Row gap={spacing.xs} wrap style={styles.gapTop}>
                            {day.muscle_groups.map((group) => (
                              <Chip
                                key={group}
                                label={muscleGroupLabel(group)}
                                size="sm"
                                selected
                                color={muscleGroupColor(group)}
                              />
                            ))}
                          </Row>
                          <AppText
                            variant="caption"
                            tone="muted"
                            numberOfLines={2}
                            style={styles.gapTop}
                          >
                            {exercises.map((exercise) => exercise.exercise_name_snapshot).join(' · ')}
                          </AppText>
                        </>
                      ) : (
                        <AppText variant="small" tone="faint" style={styles.gapTop}>
                          Nothing planned — tap to add
                        </AppText>
                      )}
                    </View>

                    <View style={styles.dayRight}>
                      {exercises.length > 0 && (
                        <>
                          <AppText variant="statSmall" numeric>
                            {exercises.length}
                          </AppText>
                          <AppText variant="caption" tone="faint">
                            {setCount} sets
                          </AppText>
                        </>
                      )}
                      <Icon name="chevronRight" size={control.iconSm} color={palette.textFaint} />
                    </View>
                  </Row>
                </Card>
              </PressableCard>
            );
          })}
        </View>

        <Gap size={spacing.xl} />

        {/* --- AI review ---------------------------------------- */}
        {totalExercises > 0 ? (
          <Card tone="default">
            <Row gap={spacing.md} align="flex-start">
              <View style={styles.aiIcon}>
                <Icon name="sparkles" size={control.iconMd} color={palette.accent} />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Analyse my week with AI</AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  Gemini compares this plan against your recorded history —
                  previous weights and reps, sets per muscle group, rest between
                  sets, sleep and recent records — and suggests changes you can
                  accept or reject one by one. It never edits your plan on its own.
                </AppText>
                {analysis && (
                  <Badge
                    label={`Last reviewed ${formatDayMonth(analysis.created_at.slice(0, 10))}`}
                    style={styles.gapTop}
                  />
                )}
                <Button
                  label="Analyse my week with AI"
                  onPress={() => router.push(`/plan/review?week=${weekStart}`)}
                  style={styles.gapTopLarge}
                  fullWidth
                />
              </View>
            </Row>
          </Card>
        ) : (
          <EmptyState
            title="Plan something first"
            message="Pick muscle groups and exercises for at least one day, then the AI review will have a plan to look at."
            icon={<Icon name="sparkles" size={control.iconLg} color={palette.textFaint} />}
          />
        )}

        {/* --- Activate ----------------------------------------- */}
        {totalExercises > 0 && detail.plan.status === 'draft' && (
          <>
            <Gap size={spacing.lg} />
            <Button
              label="Lock in this week"
              onPress={handleActivate}
              variant="secondary"
              loading={activating}
              fullWidth
            />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
              Locking in is optional and you can still edit any day afterwards.
            </AppText>
          </>
        )}

        {detail.plan.status === 'active' && (
          <>
            <Gap size={spacing.lg} />
            <Row gap={spacing.sm} align="center" justify="center">
              <Icon name="check" size={control.iconSm} color={palette.success} strokeWidth={2.4} />
              <AppText variant="small" tone="success">
                This week is locked in
              </AppText>
            </Row>
          </>
        )}
      </ScreenScroll>

      <CheckinSheet
        visible={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        userId={userId}
        weightUnit={profile?.weight_unit ?? 'kg'}
        weekStart={weekStart}
        previousWeightKg={latestCheckin?.weight_kg ?? null}
        previousBodyFat={latestCheckin?.body_fat_percentage ?? null}
        onSaved={() => {
          setCheckinDue(false);
          void plan.reload();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  gapTopLarge: { marginTop: spacing.lg },
  header: { paddingTop: spacing.md, marginBottom: spacing.md },
  headerCentre: { flex: 1 },
  days: { gap: spacing.sm },
  // Even padding now that nothing has to be offset against a 3dp left border.
  dayCard: { paddingVertical: spacing.md },
  dayCardToday: { borderColor: palette.accentBorder },
  dayDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  dayDotPlanned: { backgroundColor: palette.accent, borderColor: palette.accent },
  dayDotRest: { backgroundColor: palette.info, borderColor: palette.info },
  dayDotEmpty: { backgroundColor: palette.surfaceHigh, borderColor: palette.borderStrong },
  dayLeft: { flex: 1 },
  dayRight: { alignItems: 'flex-end', gap: 2, minWidth: 48 },
  aiIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
