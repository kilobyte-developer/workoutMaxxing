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
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Exercise } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  EmptyState,
  Loading,
  ProgressRing,
  RecoveryBadge,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip, TextField } from '@/components/Inputs';
import { Sheet } from '@/components/Sheet';
import { SessionExerciseCard, ExerciseCatalogueCard } from '@/components/ExerciseCard';
import { SleepCheckinSheet } from '@/features/sleep/SleepCheckinSheet';
import { shouldAskSleep } from '@/features/prompts/prompts';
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
import { exerciseOrFallback, searchExercises } from '@/data/exerciseCatalog';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { formatLongDate, todayLocalDate } from '@/utils/date';
import {
  formatCalories,
} from '@/utils/calories';
import { formatDuration, formatHoursMinutes, formatVolume, pluralize } from '@/utils/format';
import { tapHeavy } from '@/utils/haptics';
import { assessExerciseAddition, type ExtraExerciseWarning } from '@/utils/fatigue';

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
    return (
      <Screen withTabBar glow>
        <ScreenScroll withTabBar>
          <Header date={today} subtitle="Train" />

          {planned?.day.is_rest_day ? (
            <>
              <Card tone="raised">
                <Row gap={spacing.lg} align="center">
                  <Icon name="moon" size={28} color={palette.info} />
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
              <Card tone="default">
                <Row gap={spacing.xs} wrap>
                  {planned.day.muscle_groups.map((group) => (
                    <Chip
                      key={group}
                      label={muscleGroupLabel(group)}
                      size="sm"
                      selected
                      color={muscleGroupColor(group)}
                    />
                  ))}
                </Row>
                <AppText variant="h2" style={styles.gapTop}>
                  {planned.exercises.length} {pluralize(planned.exercises.length, 'exercise')} ready
                </AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  {planned.exercises.map((entry) => entry.exercise_name_snapshot).join(' · ')}
                </AppText>
                <Button
                  label="Start workout"
                  onPress={handleStart}
                  loading={starting}
                  fullWidth
                  style={styles.gapTopLarge}
                  icon={<Icon name="play" size={15} color={palette.onAccent} filled />}
                />
              </Card>

              <Gap size={spacing.lg} />
              <Row gap={spacing.md}>
                <StatTile
                  label="Planned sets"
                  value={String(
                    planned.exercises.reduce((sum, entry) => sum + entry.target_sets, 0),
                  )}
                  detail="across all exercises"
                  size="sm"
                />
                <StatTile
                  label="Sleep"
                  value={
                    data?.sleepMinutes != null
                      ? formatHoursMinutes(data.sleepMinutes)
                      : 'Not recorded'
                  }
                  detail={data?.sleepMinutes != null ? 'Recorded today' : 'Asked before your first set'}
                  size="sm"
                />
              </Row>
            </>
          ) : (
            <>
              <EmptyState
                title="Nothing planned for today"
                message="Plan today in a few taps, or start an unplanned session and add exercises as you go."
                actionLabel="Plan today"
                onAction={() => router.push(`/plan/${today}`)}
                icon={<Icon name="calendar" size={26} color={palette.textFaint} />}
              />
              <Gap size={spacing.md} />
              <Button
                label="Start an unplanned session"
                onPress={handleStart}
                variant="secondary"
                loading={starting}
                fullWidth
              />
            </>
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
        <Header date={today} subtitle={completed ? 'Workout complete' : 'In progress'} />

        {/* --- Live summary ---------------------------------- */}
        <Card tone={completed ? 'accent' : 'default'}>
          <Row justify="space-between" align="center">
            <View style={styles.flex}>
              <AppText variant="overline" tone={completed ? 'accent' : 'muted'} uppercase>
                {completed ? 'Completed' : 'Session running'}
              </AppText>
              <AppText variant="statLarge" numeric>
                {totals?.setCount ?? 0}
                <AppText variant="body" tone="muted">
                  {' '}
                  {pluralize(totals?.setCount ?? 0, 'set')}
                </AppText>
              </AppText>
              <AppText variant="small" tone="muted">
                {formatVolume(totals?.volumeKg ?? 0, unit)} · {totals?.totalReps ?? 0} reps
              </AppText>
            </View>

            {plannedSets > 0 && (
              <ProgressRing
                progress={progress}
                label={`${Math.min(100, Math.round(progress * 100))}%`}
                sublabel="of plan"
                size={78}
              />
            )}
          </Row>
        </Card>

        <Gap size={spacing.md} />

        <Row gap={spacing.md}>
          <StatTile
            label="Duration"
            value={formatDuration(totals?.durationSeconds ?? 0)}
            detail="since you started"
            size="sm"
          />
          <StatTile
            label="Energy"
            value={formatCalories(totals?.strengthCalories ?? 0)}
            detail="from logged sets"
            size="sm"
          />
          <StatTile
            label="Rest"
            value={formatDuration(totals?.totalRestSeconds ?? 0)}
            detail="measured"
            size="sm"
          />
        </Row>

        {data?.sleepDue && !completed && (
          <>
            <Gap size={spacing.lg} />
            <PressableCard onPress={() => setSleepOpen(true)} accessibilityLabel="Record sleep">
              <Card tone="raised">
                <Row gap={spacing.md} align="center">
                  <Icon name="moon" size={20} color={palette.info} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">Add last night&apos;s sleep</AppText>
                    <AppText variant="caption" tone="faint">
                      Two taps. It gives the AI review recovery context.
                    </AppText>
                  </View>
                  <Icon name="chevronRight" size={18} color={palette.textFaint} />
                </Row>
              </Card>
            </PressableCard>
          </>
        )}

        <Gap size={spacing.xl} />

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
                icon={<Icon name="plus" size={16} color={palette.accent} />}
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
            icon={<Icon name="dumbbell" size={24} color={palette.textFaint} />}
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
                onPress={() => router.push(`/workout/exercise/${entry.id}`)}
              />
            ))}
          </View>
        )}

        <Gap size={spacing.xl} />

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
                  <Icon name="activity" size={20} color={palette.accent} />
                </View>
                <View style={styles.flex}>
                  {data?.cardio ? (
                    <>
                      <AppText variant="bodyStrong">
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
              <Icon name="chevronRight" size={18} color={palette.textFaint} />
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
          />
        ) : (
          <>
            <Button
              label="Finish workout"
              onPress={handleFinish}
              loading={finishing}
              fullWidth
              size="lg"
            />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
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
          {searchExercises(query).slice(0, 40).map((exercise) => (
            <ExerciseCatalogueCard
              key={exercise.id}
              exercise={exercise}
              onPress={() => void handleAddExercise(exercise)}
            />
          ))}
        </View>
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

function Header({ date, subtitle }: { date: string; subtitle: string }) {
  return (
    <Row justify="space-between" align="center" style={styles.header}>
      <View style={styles.flex}>
        <AppText variant="overline" tone="accent" uppercase>
          {subtitle}
        </AppText>
        <AppText variant="h2">{formatLongDate(date)}</AppText>
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  gapTopLarge: { marginTop: spacing.lg },
  header: { paddingTop: spacing.md, marginBottom: spacing.lg },
  list: { gap: spacing.sm },
  cardioIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
