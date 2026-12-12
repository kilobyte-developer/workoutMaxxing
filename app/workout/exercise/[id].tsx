/**
 * Set logging.
 *
 * The reliability-critical screen. Saving a set:
 *
 * 1. Writes the set, its PR rows and all outbox entries in one transaction.
 * 2. Starts the rest timer immediately and records the rest that preceded the
 *    *next* set, so actual rest is measured rather than assumed.
 * 3. Shows the per-set calorie estimate and, only for a genuine new record,
 *    the PR celebration.
 *
 * The sleep check-in is offered before the first set of a new calendar day and
 * is always skippable — it never blocks logging.
 */

import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { PRDetection, WorkoutSet } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  Badge,
  DetailRow,
  EmptyState,
  Loading,
  ProgressRing,
  SectionHeader,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip, NumberStepper, TextField } from '@/components/Inputs';
import { ExerciseIllustration } from '@/components/ExerciseIllustration';
import { MuscleLegend } from '@/components/ExerciseCard';
import { PRCelebration } from '@/components/PRCelebration';
import { SleepCheckinSheet } from '@/features/sleep/SleepCheckinSheet';
import { shouldAskSleep } from '@/features/prompts/prompts';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useRestTimer } from '@/hooks/useRestTimer';
import {
  deleteSet,
  getBestEstimated1RM,
  getExerciseHistory,
  getMaxWeightFor,
  getSession,
  getSetsForExercise,
  getWorkoutExercise,
  logSet,
} from '@/database/repositories/workoutRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import { exerciseOrFallback } from '@/data/exerciseCatalog';
import { muscleGroupColor, muscleGroupLabel, EQUIPMENT_LABELS } from '@/constants/muscles';
import { formatCalories } from '@/utils/calories';
import { normaliseWeight, weightStepFor } from '@/utils/volume';
import { formatDayMonth, todayLocalDate } from '@/utils/date';
import { formatTimer, formatVolume, formatWeight, pluralize, trimNumber } from '@/utils/format';
import { tapLight, tapMedium } from '@/utils/haptics';

export default function ExerciseLogger() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { nudge } = useSync();
  const { show } = useToast();
  const timer = useRestTimer();

  const workoutExerciseId = params.id ?? '';

  // Null until the user touches a stepper. Until then the displayed values are
  // *derived* from history, so a reload cannot clobber a typed value and no
  // effect is needed to seed them.
  const [weightInput, setWeight] = useState<number | null>(null);
  const [repsInput, setReps] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [celebration, setCelebration] = useState<PRDetection[] | null>(null);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [lastCalories, setLastCalories] = useState<number | null>(null);

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId || !workoutExerciseId) return null;

      const workoutExercise = await getWorkoutExercise(workoutExerciseId);
      if (!workoutExercise) return null;

      const [session, sets, history, maxWeight, best1RM, bodyWeight] = await Promise.all([
        getSession(workoutExercise.session_id),
        getSetsForExercise(workoutExercise.id),
        getExerciseHistory(userId, workoutExercise.exercise_id, {
          limit: 4,
          excludeSessionId: workoutExercise.session_id,
        }),
        getMaxWeightFor(userId, workoutExercise.exercise_id),
        getBestEstimated1RM(userId, workoutExercise.exercise_id),
        getCurrentBodyWeightKg(userId),
      ]);

      return { workoutExercise, session, sets, history, maxWeight, best1RM, bodyWeight };
    }, [userId, workoutExerciseId]),
  );

  const data = screen.data;
  const exercise = data
    ? exerciseOrFallback(
        data.workoutExercise.exercise_id,
        data.workoutExercise.exercise_name_snapshot,
      )
    : null;
  const isIsometric = exercise?.loadType === 'isometric';
  const unit = profile?.weight_unit ?? 'kg';

  /**
   * Suggested starting values: continue from this session's last set, else the
   * previous session's top set, else the planned rep target.
   */
  const seed = useMemo(() => {
    const fallbackReps = isIsometric ? 30 : 10;
    if (!data) return { weight: 0, reps: fallbackReps };

    const lastThisSession = data.sets[data.sets.length - 1];
    if (lastThisSession) {
      return { weight: lastThisSession.weight_kg, reps: lastThisSession.reps };
    }

    const topSet = data.history[0]?.sets.reduce(
      (best, set) => (best == null || set.weightKg > best.weightKg ? set : best),
      undefined as { weightKg: number; reps: number } | undefined,
    );
    if (topSet) return { weight: topSet.weightKg, reps: topSet.reps };

    return {
      weight: 0,
      reps: data.workoutExercise.target_reps_min ?? fallbackReps,
    };
  }, [data, isIsometric]);

  const weight = weightInput ?? seed.weight;
  const reps = repsInput ?? seed.reps;

  const handleSave = async () => {
    if (!userId || !data || !data.session || !exercise) return;

    // The sleep check-in is offered before the very first set of the day.
    if (await shouldAskSleep(userId, todayLocalDate())) {
      setSleepOpen(true);
      return;
    }

    await persistSet();
  };

  const persistSet = async () => {
    if (!userId || !data || !data.session || !exercise) return;
    if (reps <= 0) {
      show({ message: 'Enter at least one rep.', tone: 'warning', icon: 'alert' });
      return;
    }

    setSaving(true);
    try {
      const restBefore = timer.running ? timer.stop() : timer.consumePendingRest();

      const result = await logSet({
        userId,
        workoutExercise: data.workoutExercise,
        session: data.session,
        weightKg: normaliseWeight(weight),
        reps,
        restBeforeSeconds: restBefore,
        notes: notes.trim() === '' ? null : notes.trim(),
        bodyWeightKg: data.bodyWeight,
      });

      setLastCalories(result.estimatedCalories);
      setNotes('');
      nudge();

      if (result.prs.length > 0) {
        setCelebration(result.prs);
      } else {
        tapMedium();
        show({
          message: `Set ${result.set.set_number} saved · ${formatCalories(result.estimatedCalories)}`,
          tone: 'success',
          icon: 'check',
        });
      }

      // Start resting immediately; the user can skip it at any time.
      timer.start(data.workoutExercise.target_rest_seconds ?? 90);
      await screen.reload();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (set: WorkoutSet) => {
    await deleteSet(set.id);
    tapLight();
    show({ message: `Set ${set.set_number} deleted`, tone: 'neutral' });
    nudge();
    await screen.reload();
  };

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Opening the exercise" />
      </Screen>
    );
  }

  if (!data || !exercise) {
    return (
      <Screen>
        <ScreenScroll>
          <Gap size={spacing.xxl} />
          <EmptyState
            title="Exercise not found"
            message="This exercise is no longer part of the session."
            actionLabel="Back to workout"
            onAction={() => router.back()}
          />
        </ScreenScroll>
      </Screen>
    );
  }

  const { sets, history, maxWeight, best1RM, workoutExercise } = data;
  const sessionVolume = sets.reduce((sum, set) => sum + set.weight_kg * set.reps, 0);
  const step = weightStepFor(exercise);
  const targetSets = workoutExercise.target_sets;
  const done = targetSets != null && sets.length >= targetSets;
  const nextSetNumber = sets.length + 1;
  const extraSetNumber = done ? nextSetNumber - (targetSets as number) : null;

  return (
    <Screen>
      {/* --- Header ------------------------------------------- */}
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Back"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="chevronLeft" size={18} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent" uppercase>
            {extraSetNumber != null
              ? `Extra set ${extraSetNumber}`
              : targetSets != null
                ? `Set ${nextSetNumber} of ${targetSets}`
                : `Set ${nextSetNumber}`}
          </AppText>
          <AppText variant="h3" numberOfLines={1}>
            {exercise.name}
          </AppText>
        </View>
        {done && <Badge label="Target met" tone="accent" />}
      </Row>

      <ScreenScroll>
        {/* --- Exercise card --------------------------------- */}
        <Card tone="default">
          <Row gap={spacing.lg} align="flex-start">
            <ExerciseIllustration exercise={exercise} height={120} />
            <View style={styles.flex}>
              <Row gap={spacing.xs} wrap>
                {exercise.muscleGroups.map((group) => (
                  <Chip
                    key={group}
                    label={muscleGroupLabel(group)}
                    size="sm"
                    selected
                    color={muscleGroupColor(group)}
                  />
                ))}
              </Row>
              <AppText variant="caption" tone="faint" style={styles.gapTop}>
                {EQUIPMENT_LABELS[exercise.equipment] ?? exercise.equipment}
              </AppText>
              <MuscleLegend exercise={exercise} />
              {maxWeight != null && (
                <AppText variant="caption" tone="gold" style={styles.gapTop}>
                  Best ever: {formatWeight(maxWeight, unit)}
                  {best1RM != null ? ` · est. 1RM ${trimNumber(best1RM, 1)} kg` : ''}
                </AppText>
              )}
            </View>
          </Row>
        </Card>

        <Gap size={spacing.lg} />

        {/* --- Rest timer ------------------------------------ */}
        {timer.running && (
          <>
            <Card tone={timer.complete ? 'accent' : 'raised'}>
              <Row justify="space-between" align="center">
                <Row gap={spacing.lg} align="center" style={styles.flex}>
                  <ProgressRing
                    progress={timer.progress}
                    label={formatTimer(
                      timer.remainingSeconds != null && !timer.complete
                        ? timer.remainingSeconds
                        : timer.elapsedSeconds,
                    )}
                    sublabel={timer.complete ? 'over' : 'rest'}
                    size={72}
                    color={timer.complete ? palette.success : palette.accent}
                  />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">
                      {timer.complete ? 'Rest complete' : 'Resting'}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {timer.targetSeconds != null
                        ? `Target ${formatTimer(timer.targetSeconds)} · actual rest is recorded`
                        : 'Counting up — actual rest is recorded'}
                    </AppText>
                  </View>
                </Row>
                <IconButton
                  label="Skip rest"
                  onPress={() => {
                    timer.stop();
                    tapLight();
                  }}
                  size={40}
                  icon={<Icon name="skip" size={16} color={palette.textMuted} filled />}
                />
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Entry ---------------------------------------- */}
        <SectionHeader
          title={extraSetNumber != null ? `Log extra set ${extraSetNumber}` : `Log set ${nextSetNumber}`}
          subtitle={
            timer.pendingRestSeconds != null
              ? `Rest recorded: ${formatTimer(timer.pendingRestSeconds)}`
              : 'Saved instantly, online or offline'
          }
        />

        <Row gap={spacing.md}>
          <NumberStepper
            label={isIsometric ? `Added weight (${unit})` : `Weight (${unit})`}
            value={weight}
            onChange={setWeight}
            step={step}
            min={0}
            max={500}
            decimals={1}
            suffix={unit}
            style={styles.flex}
          />
          <NumberStepper
            label={isIsometric ? 'Hold (seconds)' : 'Reps'}
            value={reps}
            onChange={setReps}
            step={1}
            min={1}
            max={isIsometric ? 600 : 100}
            decimals={0}
            style={styles.flex}
          />
        </Row>

        {notesOpen ? (
          <>
            <Gap size={spacing.md} />
            <TextField
              label="Note for this set"
              placeholder="Felt heavy, left side lagging, belt on…"
              value={notes}
              onChangeText={setNotes}
              multiline
              maxLength={300}
            />
          </>
        ) : (
          <>
            <Gap size={spacing.sm} />
            <Button
              label="Add a note"
              onPress={() => setNotesOpen(true)}
              variant="ghost"
              size="sm"
            />
          </>
        )}

        <Gap size={spacing.md} />
        <Button
          label={extraSetNumber != null ? `Save extra set ${extraSetNumber}` : `Save set ${nextSetNumber}`}
          onPress={handleSave}
          loading={saving}
          size="lg"
          fullWidth
        />

        {lastCalories != null && (
          <AppText variant="caption" tone="faint" center style={styles.gapTop}>
            Last set: {formatCalories(lastCalories)} — an approximation, not a
            measurement.
          </AppText>
        )}

        <Gap size={spacing.xl} />

        {/* --- This session -------------------------------- */}
        <SectionHeader
          title="This session"
          subtitle={
            sets.length > 0
              ? `${sets.length} ${pluralize(sets.length, 'set')} · ${formatVolume(sessionVolume, unit)}`
              : 'No sets logged yet'
          }
        />

        {sets.length === 0 ? (
          <EmptyState
            compact
            title="Nothing logged yet"
            message="Set your weight and reps above, then hit save. The rest timer starts on its own."
            icon={<Icon name="dumbbell" size={22} color={palette.textFaint} />}
          />
        ) : (
          <Card tone="default" padded={false}>
            {sets.map((set, index) => (
              <View key={set.id}>
                {index > 0 && <Divider />}
                <Row justify="space-between" align="center" style={styles.setRow}>
                  <Row gap={spacing.md} align="center" style={styles.flex}>
                    <View style={[styles.setNumber, set.is_pr && styles.setNumberPR]}>
                      <AppText variant="caption" tone={set.is_pr ? 'gold' : 'muted'} numeric>
                        {set.set_number}
                      </AppText>
                    </View>
                    <View style={styles.flex}>
                      <Row gap={spacing.sm} align="center">
                        <AppText variant="bodyStrong" numeric>
                          {trimNumber(set.weight_kg, 1)} {unit} × {set.reps}
                        </AppText>
                        {set.is_pr && <Badge label="PR" tone="gold" />}
                      </Row>
                      <AppText variant="caption" tone="faint">
                        {formatCalories(set.estimated_calories)}
                        {set.rest_before_seconds != null
                          ? ` · ${formatTimer(set.rest_before_seconds)} rest before`
                          : ''}
                        {set.sync_state === 'pending' ? ' · saved locally' : ''}
                      </AppText>
                      {set.notes && (
                        <AppText variant="caption" tone="muted" style={styles.gapTop}>
                          {set.notes}
                        </AppText>
                      )}
                    </View>
                  </Row>
                  <IconButton
                    label={`Delete set ${set.set_number}`}
                    onPress={() => void handleDelete(set)}
                    tone="transparent"
                    size={34}
                    icon={<Icon name="trash" size={14} color={palette.textFaint} />}
                  />
                </Row>
              </View>
            ))}
          </Card>
        )}

        <Gap size={spacing.xl} />

        {/* --- Previous sessions -------------------------- */}
        <SectionHeader
          title="Previous performance"
          subtitle={history.length > 0 ? `Last ${history.length} ${pluralize(history.length, 'session')}` : 'No history yet'}
          action={
            history.length > 1 ? (
              <Button
                label={historyOpen ? 'Show less' : 'Show all'}
                onPress={() => setHistoryOpen((value) => !value)}
                variant="ghost"
                size="sm"
              />
            ) : undefined
          }
        />

        {history.length === 0 ? (
          <EmptyState
            compact
            title="First time on this exercise"
            message="Once you log a session here, your previous weights and reps show up in this spot."
            icon={<Icon name="clock" size={22} color={palette.textFaint} />}
          />
        ) : (
          <View style={styles.list}>
            {(historyOpen ? history : history.slice(0, 1)).map((entry) => (
              <Card key={entry.sessionId} tone="raised">
                <Row justify="space-between" align="center">
                  <AppText variant="bodyStrong">{formatDayMonth(entry.workoutDate)}</AppText>
                  <AppText variant="caption" tone="muted" numeric>
                    top {trimNumber(entry.topWeightKg, 1)} {unit}
                  </AppText>
                </Row>
                <Gap size={spacing.sm} />
                {entry.sets.map((set) => (
                  <DetailRow
                    key={`${entry.sessionId}-${set.setNumber}`}
                    label={`Set ${set.setNumber}`}
                    value={`${trimNumber(set.weightKg, 1)} ${unit} × ${set.reps}${set.isPR ? '  PR' : ''}`}
                    tone={set.isPR ? 'gold' : 'default'}
                  />
                ))}
              </Card>
            ))}
          </View>
        )}

        <Gap size={spacing.xl} />

        {/* --- Instructions ------------------------------- */}
        {exercise.instructions.length > 0 && (
          <PressableCard onPress={() => tapLight()} accessibilityLabel="How to perform">
            <Card tone="raised">
              <AppText variant="overline" tone="muted" uppercase>
                How to perform
              </AppText>
              <Gap size={spacing.sm} />
              {exercise.instructions.map((line, index) => (
                <Row key={index} gap={spacing.sm} align="flex-start" style={styles.instruction}>
                  <AppText variant="caption" tone="accent" numeric>
                    {index + 1}
                  </AppText>
                  <AppText variant="small" tone="muted" style={styles.flex}>
                    {line}
                  </AppText>
                </Row>
              ))}
            </Card>
          </PressableCard>
        )}
      </ScreenScroll>

      <PRCelebration
        visible={celebration != null}
        detections={celebration ?? []}
        exerciseName={exercise.name}
        onDismiss={() => setCelebration(null)}
      />

      {sleepOpen && (
        <SleepCheckinSheet
          onClose={() => setSleepOpen(false)}
          userId={userId}
          onSaved={() => {
            // Continue straight into the set the user was trying to save.
            void persistSet();
          }}
          onSkipped={() => {
            void persistSet();
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  list: { gap: spacing.sm },
  setRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  setNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: palette.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  setNumberPR: {
    backgroundColor: palette.goldSoft,
    borderColor: 'rgba(255,154,60,0.5)',
  },
  instruction: { marginBottom: spacing.sm, borderRadius: radius.sm },
});
