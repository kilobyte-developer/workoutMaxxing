/**
 * Today's workout.
 *
 * Starting a session materialises the plan's exercises into
 * `workout_exercises` rows so the session is a record of what was actually
 * done, independent of later plan edits. Re-entering never creates a second
 * session for the same day.
 *
 * Live totals are read back from the database rather than kept in component
 * state, so they are correct after a background/foreground cycle or an app
 * restart mid-workout.
 *
 * ### Layout
 *
 * This screen is a console, not a dashboard. Once a session is running the top
 * of the screen is a single live readout — set count large enough to check from
 * arm's length, with duration, energy and rest in a sunken strip beneath it —
 * and everything below is the list of work left to do. It deliberately does not
 * reuse the dashboard's hero card: the dashboard is for deciding what to do,
 * this is for doing it.
 */

import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Exercise } from '@/types';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  EmptyState,
  HeroMetric,
  Loading,
  ProgressBar,
  ProgressRing,
  RecoveryBadge,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip, TextField } from '@/components/Inputs';
import { Sheet } from '@/components/Sheet';
import { SessionExerciseCard, ExerciseCatalogueCard } from '@/components/ExerciseCard';
import { AthleteImage } from '@/components/AthleteImage';
import { SleepCheckinSheet } from '@/features/sleep/SleepCheckinSheet';
import { shouldAskSleep } from '@/features/prompts/prompts';
import { estimatePlannedSession, focusTitle } from '@/features/planner/estimate';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { getPlanDayForDate } from '@/database/repositories/planRepo';
import {
  addExerciseToSession,
  finishSession,
  getExerciseHistory,
  getMaxWeightFor,
  getPerformedExerciseIds,
  getSessionExercises,
  getSessionForDate,
  getSessionTotals,
  getSetsForSession,
  startSession,
} from '@/database/repositories/workoutRepo';
import { getCardioTotalsForWorkout } from '@/database/repositories/cardioRepo';
import { getSleepForDate } from '@/database/repositories/sleepRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { getRecoverySnapshot } from '@/database/repositories/analyticsRepo';
import { exerciseOrFallback, performedFirst, searchExercises } from '@/data/exerciseCatalog';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { formatLongDate, todayLocalDate } from '@/utils/date';
import {
  formatCalories,
} from '@/utils/calories';
import { formatDuration, formatHoursMinutes, formatVolume, pluralize } from '@/utils/format';
import { tapHeavy } from '@/utils/haptics';
import { assessExerciseAddition, type ExtraExerciseWarning } from '@/utils/fatigue';

/** Height of the imagery band on the pre-session card. */
const READY_IMAGE_HEIGHT = 168;
/** Cards rendered in the add-exercise sheet before the user must search. */
const CATALOGUE_PAGE_SIZE = 40;

export default function TrainTab() {
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { nudge } = useSync();
  const { show } = useToast();

  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pendingExercise, setPendingExercise] = useState<Exercise | null>(null);
  const [fatigueWarning, setFatigueWarning] = useState<ExtraExerciseWarning | null>(null);
  const [addingAnyway, setAddingAnyway] = useState(false);

  /**
   * The add-exercise sheet renders plain cards rather than a virtualised list,
   * so the catalogue is capped. With 200+ entries the cap is reached long
   * before the end of the list, and the ordering is by muscle group — so
   * without the count below, browsing without typing would look like the
   * catalogue holds nothing past the first group or two.
   *
   * Exercises the user has logged sets of go first, most recent first, so the
   * cap never hides the movements they actually do.
   */
  const performed = useAsyncData(
    useCallback(async () => (userId ? getPerformedExerciseIds(userId) : []), [userId]),
  );
  const catalogueMatches = useMemo(
    () => performedFirst(searchExercises(query), performed.data ?? []),
    [query, performed.data],
  );
  const visibleCatalogue = useMemo(
    () => catalogueMatches.slice(0, CATALOGUE_PAGE_SIZE),
    [catalogueMatches],
  );

  const today = todayLocalDate();

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;

      const [plan, session, bodyWeight, sleep, sleepDue, recovery] = await Promise.all([
        getPlanDayForDate(userId, today),
        getSessionForDate(userId, today),
        getCurrentBodyWeightKg(userId),
        getSleepForDate(userId, today),
        shouldAskSleep(userId, today),
        getRecoverySnapshot(userId),
      ]);

      if (!session) {
        return {
          plan,
          session: null,
          exercises: [],
          totals: null,
          cardio: null,
          bodyWeight,
          sleepMinutes: sleep?.duration_minutes ?? null,
          sleepDue,
          recovery,
          setCounts: new Map<string, number>(),
          maxWeights: new Map<string, number | null>(),
          lastSessions: new Map<string, Awaited<ReturnType<typeof getExerciseHistory>>[number] | null>(),
        };
      }

      const [exercises, totals, sets, cardio] = await Promise.all([
        getSessionExercises(session.id),
        getSessionTotals(session.id),
        getSetsForSession(session.id),
        getCardioTotalsForWorkout(session.id, bodyWeight),
      ]);

      const setCounts = new Map<string, number>();
      for (const set of sets) {
        setCounts.set(set.workout_exercise_id, (setCounts.get(set.workout_exercise_id) ?? 0) + 1);
      }

      // Per-exercise context for the cards: all-time best and last session.
      const maxWeights = new Map<string, number | null>();
      const lastSessions = new Map<
        string,
        Awaited<ReturnType<typeof getExerciseHistory>>[number] | null
      >();
      for (const entry of exercises) {
        const [max, history] = await Promise.all([
          getMaxWeightFor(userId, entry.exercise_id),
          getExerciseHistory(userId, entry.exercise_id, {
            limit: 1,
            excludeSessionId: session.id,
          }),
        ]);
        maxWeights.set(entry.id, max);
        lastSessions.set(entry.id, history[0] ?? null);
      }

      return {
        plan,
        session,
        exercises,
        totals,
        cardio,
        bodyWeight,
        sleepMinutes: sleep?.duration_minutes ?? null,
        sleepDue,
        recovery,
        setCounts,
        maxWeights,
        lastSessions,
      };
    }, [userId, today]),
  );

  const data = screen.data;
  const unit = profile?.weight_unit ?? 'kg';

  const handleStart = async () => {
    if (!userId) return;
    setStarting(true);
    try {
      const planned = data?.plan;
      await startSession({
        userId,
        date: today,
        planDayId: planned?.day.id ?? null,
        exercises: (planned?.exercises ?? []).map((entry) => ({
          exercise: exerciseOrFallback(entry.exercise_id, entry.exercise_name_snapshot),
          targetSets: entry.target_sets,
          targetRepsMin: entry.target_reps_min,
          targetRepsMax: entry.target_reps_max,
          targetRestSeconds: entry.target_rest_seconds,
        })),
      });
      nudge();
      await screen.reload();
      if (data?.sleepDue) setSleepOpen(true);
    } finally {
      setStarting(false);
    }
  };

  const commitAddExercise = async (exercise: Exercise) => {
    if (!data?.session) return;
    await addExerciseToSession(data.session, exercise);
    setPickerOpen(false);
    setQuery('');
    setPendingExercise(null);
    setFatigueWarning(null);
    nudge();
    await screen.reload();
  };

  const handleAddExercise = async (exercise: Exercise) => {
    if (!data?.session) return;

    const totalIfAdded = data.exercises.length + 1;
    const groups = exercise.muscleGroups.length > 0 ? exercise.muscleGroups : [exercise.primaryMuscleGroup];
    const warning = data.recovery
      ? assessExerciseAddition(data.recovery, totalIfAdded, groups)
      : { level: 'none' as const, reasons: [] };

    if (warning.level === 'high') {
      setPickerOpen(false);
      setQuery('');
      setPendingExercise(exercise);
      setFatigueWarning(warning);
      return;
    }

    if (warning.level === 'moderate') {
      show({ message: warning.reasons[0] ?? 'Keep an eye on recovery today.', tone: 'warning', icon: 'alert' });
    }

    await commitAddExercise(exercise);
  };

  const handleConfirmAddAnyway = async () => {
    if (!pendingExercise) return;
    setAddingAnyway(true);
    try {
      await commitAddExercise(pendingExercise);
    } finally {
      setAddingAnyway(false);
    }
  };

  const handleCancelAdd = () => {
    setPendingExercise(null);
    setFatigueWarning(null);
  };

  const handleFinish = async () => {
    if (!data?.session) return;
    if ((data.totals?.setCount ?? 0) === 0) {
      show({
        message: 'Log at least one set before finishing.',
        tone: 'warning',
        icon: 'alert',
      });
      return;
    }
    setFinishing(true);
    try {
      await finishSession(data.session.id, 'completed');
      tapHeavy();
      nudge();
      router.push(`/workout/summary?session=${data.session.id}`);
    } finally {
      setFinishing(false);
    }
  };

  if (screen.initialLoading || !userId) {
    return (
      <Screen withTabBar glow>
        <Loading message="Loading today's workout" />
      </Screen>
    );
  }

  const session = data?.session ?? null;
  const planned = data?.plan ?? null;
  const completed = session?.completion_status === 'completed';

  /* --- Nothing planned, nothing started --------------------- */
  if (!session) {
    const estimate = estimatePlannedSession(planned);
    const groups = planned?.day.muscle_groups ?? [];

    return (
      <Screen withTabBar glow>
        {/* Grows to the viewport so a short branch can centre itself in the
            leftover space; no effect once the content is taller. */}
        <ScreenScroll withTabBar contentContainerStyle={styles.grow}>
          <Header date={today} subtitle="Train" />

          {planned?.day.is_rest_day ? (
            <>
              <Card tone="raised">
                <Row gap={spacing.lg} align="center">
                  <View style={styles.restIcon}>
                    <Icon name="moon" size={control.iconLg} color={palette.info} filled />
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="h3">Rest day</AppText>
                    <AppText variant="small" tone="muted">
                      Nothing is planned. You can still start an unplanned
                      session or log cardio if you want to move.
                    </AppText>
                  </View>
                </Row>
              </Card>
              <Gap size={spacing.lg} />
              <Button
                label="Start an unplanned session"
                onPress={handleStart}
                variant="secondary"
                loading={starting}
                fullWidth
              />
            </>
          ) : planned && planned.exercises.length > 0 ? (
            <>
              {/* Pre-session: the plan presented as something to walk into. */}
              <Card tone="default" hero padded={false} style={styles.readyCard}>
                <AthleteImage muscleGroups={groups} height={READY_IMAGE_HEIGHT} />

                <View style={[styles.readyTop, { height: READY_IMAGE_HEIGHT }]}>
                  <AppText variant="overline" tone="accent" uppercase>
                    Ready to train
                  </AppText>
                  <View>
                    <AppText variant="h1" numberOfLines={2} style={styles.readyTitle}>
                      {focusTitle(groups.map(muscleGroupLabel)) ?? 'Training day'}
                    </AppText>
                    <Row gap={spacing.xs} wrap style={styles.readyChips}>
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
                  </View>
                </View>

                <View style={styles.readyBody}>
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
                      value={String(estimate.setCount)}
                      label="Sets"
                    />
                  </Row>

                  <AppText variant="small" tone="muted" style={styles.readyList} numberOfLines={3}>
                    {planned.exercises.map((entry) => entry.exercise_name_snapshot).join(' · ')}
                  </AppText>

                  <Button
                    label="Start workout"
                    onPress={handleStart}
                    loading={starting}
                    fullWidth
                    size="lg"
                    style={styles.gapTopLarge}
                    icon={<Icon name="play" size={14} color={palette.onAccent} filled />}
                  />
                </View>
              </Card>

              <Gap size={spacing.lg} />
              <Row gap={spacing.md}>
                <StatTile
                  label="Recovery"
                  value={data?.recovery ? String(data.recovery.score) : '—'}
                  detail={data?.recovery.reasons[0] ?? 'No training recorded yet.'}
                  size="sm"
                  icon={<Icon name="heart" size={control.iconSm} color={palette.textFaint} />}
                />
                <StatTile
                  label="Sleep"
                  value={
                    data?.sleepMinutes != null
                      ? formatHoursMinutes(data.sleepMinutes)
                      : '—'
                  }
                  detail={data?.sleepMinutes != null ? 'Recorded today' : 'Asked before your first set'}
                  size="sm"
                  icon={<Icon name="moon" size={control.iconSm} color={palette.textFaint} />}
                />
              </Row>
            </>
          ) : (
            // Centred in the space under the header rather than stacked at
            // the top: this branch is short, and pinned up there it left
            // roughly 290dp of blank screen below it.
            <View style={styles.emptyBody}>
              <EmptyState
                title="Nothing planned for today"
                message="Plan today in a few taps, or start an unplanned session and add exercises as you go."
                actionLabel="Plan today"
                onAction={() => router.push(`/plan/${today}`)}
                icon={<Icon name="calendar" size={control.iconLg} color={palette.textFaint} />}
              />
              <Gap size={spacing.md} />
              <Button
                label="Start an unplanned session"
                onPress={handleStart}
                variant="secondary"
                loading={starting}
                fullWidth
              />
            </View>
          )}
        </ScreenScroll>

        {sleepOpen && (
          <SleepCheckinSheet
            onClose={() => setSleepOpen(false)}
            userId={userId}
            onSaved={() => void screen.reload()}
          />
        )}
      </Screen>
    );
  }

  /* --- Active or completed session -------------------------- */
  const totals = data?.totals;
  const plannedSets =
    data?.exercises.reduce((sum, entry) => sum + (entry.target_sets ?? 0), 0) ?? 0;
  const progress = plannedSets > 0 ? (totals?.setCount ?? 0) / plannedSets : 0;

  return (
    <Screen withTabBar glow>
      <ScreenScroll withTabBar>
        <Header date={today} subtitle={completed ? 'Workout complete' : 'In progress'} live={!completed} />

        {/* --- Live console --------------------------------- */}
        <Card tone={completed ? 'accent' : 'default'} padded={false} style={styles.console}>
          <View style={styles.consoleTop}>
            <Row justify="space-between" align="center" gap={spacing.lg}>
              <View style={styles.flex}>
                <Row gap={spacing.sm} align="center">
                  {!completed && <LiveDot />}
                  <AppText variant="overline" tone={completed ? 'accent' : 'muted'} uppercase>
                    {completed ? 'Completed' : 'Session running'}
                  </AppText>
                </Row>
                <Row gap={spacing.sm} align="baseline" style={styles.gapTop}>
                  <AppText variant="readout" numeric>
                    {totals?.setCount ?? 0}
                  </AppText>
                  <AppText variant="body" tone="muted">
                    {pluralize(totals?.setCount ?? 0, 'set')}
                  </AppText>
                </Row>
                <AppText variant="small" tone="muted" numeric>
                  {formatVolume(totals?.volumeKg ?? 0, unit)} · {totals?.totalReps ?? 0} reps
                </AppText>
              </View>

              {plannedSets > 0 && (
                <ProgressRing
                  progress={progress}
                  label={`${Math.min(100, Math.round(progress * 100))}%`}
                  sublabel="of plan"
                  size={84}
                />
              )}
            </Row>

            {plannedSets > 0 && (
              <ProgressBar progress={progress} style={styles.consoleBar} />
            )}
          </View>

          <Divider />

          {/* Secondary numbers sit in a recessed strip: present when looked
              for, never competing with the set count. */}
          <Row gap={spacing.md} align="center" style={styles.consoleStrip}>
            <HeroMetric
              icon={<Icon name="clock" size={control.iconSm} color={palette.textFaint} />}
              value={formatDuration(totals?.durationSeconds ?? 0)}
              label="Elapsed"
            />
            <HeroMetric
              icon={<Icon name="flame" size={control.iconSm} color={palette.textFaint} filled />}
              value={formatCalories(totals?.strengthCalories ?? 0)}
              label="Energy"
            />
            <HeroMetric
              icon={<Icon name="pause" size={control.iconSm} color={palette.textFaint} />}
              value={formatDuration(totals?.totalRestSeconds ?? 0)}
              label="Rest"
            />
          </Row>
        </Card>

        {data?.sleepDue && !completed && (
          <>
            <Gap size={spacing.lg} />
            <PressableCard onPress={() => setSleepOpen(true)} accessibilityLabel="Record sleep">
              <Card tone="raised">
                <Row gap={spacing.md} align="center">
                  <Icon name="moon" size={control.iconMd} color={palette.info} filled />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">Add last night&apos;s sleep</AppText>
                    <AppText variant="caption" tone="faint">
                      Two taps. It gives the AI review recovery context.
                    </AppText>
                  </View>
                  <Icon name="chevronRight" size={control.iconSm} color={palette.textFaint} />
                </Row>
              </Card>
            </PressableCard>
          </>
        )}

        <Gap size={spacing.xxl} />

        {/* --- Exercises ------------------------------------- */}
        <SectionHeader
          title="Exercises"
          subtitle={`${data?.exercises.length ?? 0} in this session`}
          action={
            completed ? undefined : (
              <IconButton
                label="Add an exercise"
                onPress={() => setPickerOpen(true)}
                tone="accent"
                size={36}
                icon={<Icon name="plus" size={control.iconSm} color={palette.accent} />}
              />
            )
          }
        />

        {(data?.exercises.length ?? 0) === 0 ? (
          <EmptyState
            title="No exercises in this session"
            message="Add the exercises you are doing and start logging sets."
            actionLabel="Add an exercise"
            onAction={() => setPickerOpen(true)}
            icon={<Icon name="dumbbell" size={control.iconLg} color={palette.textFaint} />}
          />
        ) : (
          <View style={styles.list}>
            {data!.exercises.map((entry) => (
              <SessionExerciseCard
                key={entry.id}
                exercise={exerciseOrFallback(entry.exercise_id, entry.exercise_name_snapshot)}
                completedSets={data!.setCounts.get(entry.id) ?? 0}
                targetSets={entry.target_sets}
                maxWeightKg={data!.maxWeights.get(entry.id) ?? null}
                lastSession={data!.lastSessions.get(entry.id) ?? null}
                unit={unit}
                onPress={() => router.push(`/workout/exercise/${entry.id}`)}
              />
            ))}
          </View>
        )}

        <Gap size={spacing.xxl} />

        {/* --- Cardio --------------------------------------- */}
        <SectionHeader title="Cardio" subtitle="Optional, every day" />
        <PressableCard
          onPress={() => router.push(`/workout/cardio?session=${session.id}`)}
          accessibilityLabel="Cardio session"
        >
          <Card tone={data?.cardio ? 'default' : 'raised'}>
            <Row justify="space-between" align="center">
              <Row gap={spacing.md} align="center" style={styles.flex}>
                <View style={styles.cardioIcon}>
                  <Icon name="activity" size={control.iconMd} color={palette.accent} />
                </View>
                <View style={styles.flex}>
                  {data?.cardio ? (
                    <>
                      <AppText variant="bodyStrong" numeric>
                        {formatHoursMinutes(data.cardio.durationSeconds / 60)}
                        {data.cardio.distanceKm > 0 ? ` · ${data.cardio.distanceKm} km` : ''}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {formatCalories(data.cardio.calories)} across segments
                      </AppText>
                    </>
                  ) : (
                    <>
                      <AppText variant="bodyStrong">Add cardio</AppText>
                      <AppText variant="caption" tone="faint">
                        Split one session into walking, jogging and running segments
                      </AppText>
                    </>
                  )}
                </View>
              </Row>
              <Icon name="chevronRight" size={control.iconSm} color={palette.textFaint} />
            </Row>
          </Card>
        </PressableCard>

        <Gap size={spacing.xxl} />

        {/* --- Finish --------------------------------------- */}
        {completed ? (
          <Button
            label="View workout summary"
            onPress={() => router.push(`/workout/summary?session=${session.id}`)}
            fullWidth
            size="lg"
          />
        ) : (
          <>
            <Button
              label="Finish workout"
              onPress={handleFinish}
              loading={finishing}
              fullWidth
              size="lg"
              icon={<Icon name="check" size={15} color={palette.onAccent} strokeWidth={2.6} />}
            />
            <AppText variant="caption" tone="faint" center style={styles.finishNote}>
              You can finish with exercises left — every set you logged is kept.
            </AppText>
          </>
        )}
      </ScreenScroll>

      {/* --- Add exercise ---------------------------------- */}
      <Sheet
        visible={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setQuery('');
        }}
        title="Add an exercise"
        subtitle="Anything from the catalogue, not just today's plan"
        tall
      >
        <TextField
          placeholder="Search exercises"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
        <View style={styles.list}>
          {visibleCatalogue.map((exercise) => (
            <ExerciseCatalogueCard
              key={exercise.id}
              exercise={exercise}
              onPress={() => void handleAddExercise(exercise)}
            />
          ))}
        </View>
        {catalogueMatches.length > visibleCatalogue.length && (
          <AppText variant="caption" tone="faint" center style={styles.pickerNote}>
            {`Showing ${visibleCatalogue.length} of ${catalogueMatches.length} exercises. Search to narrow it down.`}
          </AppText>
        )}
      </Sheet>

      {sleepOpen && (
        <SleepCheckinSheet
          onClose={() => setSleepOpen(false)}
          userId={userId}
          onSaved={() => void screen.reload()}
          onSkipped={() => void screen.reload()}
        />
      )}

      {/* --- Fatigue warning on a risky add -------------------- */}
      <Sheet
        visible={!!(pendingExercise && fatigueWarning)}
        onClose={handleCancelAdd}
        title="That might be too much today"
        subtitle={pendingExercise ? `Adding ${pendingExercise.name}` : undefined}
        footer={
          <>
            <Button
              label="Not today"
              onPress={handleCancelAdd}
              fullWidth
            />
            <Button
              label={`Add ${pendingExercise?.name ?? 'anyway'}`}
              onPress={() => void handleConfirmAddAnyway()}
              loading={addingAnyway}
              variant="secondary"
              fullWidth
            />
          </>
        }
      >
        {data?.recovery && (
          <Row gap={spacing.sm} align="center">
            <RecoveryBadge label={data.recovery.label} />
            <AppText variant="small" tone="muted" style={styles.flex}>
              Based on this week&apos;s sessions, sets and sleep.
            </AppText>
          </Row>
        )}
        <View style={styles.list}>
          {fatigueWarning?.reasons.map((reason) => (
            <AppText key={reason} variant="small" tone="muted">
              {reason}
            </AppText>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}

/** Pulsing dot marking a session that is genuinely running right now. */
function LiveDot() {
  return (
    <View style={styles.liveDotOuter}>
      <View style={styles.liveDot} />
    </View>
  );
}

function Header({
  date,
  subtitle,
  live = false,
}: {
  date: string;
  subtitle: string;
  live?: boolean;
}) {
  return (
    <Row justify="space-between" align="center" style={styles.header}>
      <View style={styles.flex}>
        <AppText variant="overline" tone={live ? 'accent' : 'muted'} uppercase>
          {subtitle}
        </AppText>
        <AppText variant="h2">{formatLongDate(date)}</AppText>
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  emptyBody: { flex: 1, justifyContent: 'center' },
  gapTop: { marginTop: spacing.xs },
  gapTopLarge: { marginTop: spacing.lg },
  header: { paddingTop: spacing.sm, marginBottom: spacing.lg },
  list: { gap: spacing.sm },

  restIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: palette.infoSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  readyCard: { overflow: 'hidden' },
  readyTop: { padding: spacing.lg, justifyContent: 'space-between' },
  readyTitle: { maxWidth: '82%' },
  readyChips: { marginTop: spacing.sm },
  readyBody: {
    padding: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
    backgroundColor: palette.surface,
  },
  readyList: { marginTop: spacing.md },

  console: { overflow: 'hidden' },
  consoleTop: { padding: spacing.lg },
  consoleBar: { marginTop: spacing.lg },
  consoleStrip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: palette.surfaceSunken,
  },

  liveDotOuter: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent },

  cardioIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  finishNote: { marginTop: spacing.md },
  pickerNote: { marginTop: spacing.md },
});
