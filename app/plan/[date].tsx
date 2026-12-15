/**
 * Day planner.
 *
 * Flow, in the order the spec lays out: pick one or two muscle groups (or mark
 * the day as rest), browse the matching exercise catalogue, add as many or as
 * few exercises as you want, then reorder, remove, or tune sets / rep range /
 * rest per exercise. In the catalogue a tap adds and a second tap removes, so
 * changing your mind never means closing the picker to undo.
 *
 * No arbitrary exercise count is enforced by the app. "Check with AI" reviews
 * the day against recorded recovery and says whether the volume looks right,
 * but it only ever advises: the final plan is the user's.
 */

import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { DayReview, Exercise, MuscleGroup, PlannedExercise, PlanSuggestion } from '@/types';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton, PressableCard } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip, NumberStepper, SegmentedControl, TextField } from '@/components/Inputs';
import { Sheet } from '@/components/Sheet';
import { DayReviewSheet } from '@/components/DayReviewSheet';
import type { Decision } from '@/components/SuggestionCard';
import { ExerciseCatalogueCard } from '@/components/ExerciseCard';
import { ExerciseIllustration } from '@/components/ExerciseIllustration';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useSync } from '@/providers/SyncProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  addPlannedExercise,
  getPlanDayForDate,
  getOrCreatePlan,
  removePlannedExercise,
  reorderPlannedExercises,
  setDayMuscleGroups,
  setRestDay,
  updatePlannedExercise,
} from '@/database/repositories/planRepo';
import { reviewPlanDay } from '@/services/ai';
import { applySuggestion } from '@/features/planner/applySuggestion';
import { getPerformedExerciseIds } from '@/database/repositories/workoutRepo';
import {
  exerciseById,
  exerciseOrFallback,
  performedFirst,
  searchExercises,
} from '@/data/exerciseCatalog';
import { MUSCLE_GROUPS, muscleGroupLabel } from '@/constants/muscles';
import { formatLongDate, isValidLocalDate, todayLocalDate, weekStartDate } from '@/utils/date';
import { formatDuration, pluralize } from '@/utils/format';
import { tapLight, tapMedium } from '@/utils/haptics';

export default function DayPlanner() {
  const params = useLocalSearchParams<{ date?: string }>();
  const router = useRouter();
  const { userId } = useAuth();
  const { show } = useToast();
  const { nudge, online } = useSync();

  const date = params.date && isValidLocalDate(params.date) ? params.date : todayLocalDate();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PlannedExercise | null>(null);
  const [busy, setBusy] = useState(false);
  /** Catalogue id currently being added or removed, if any. */
  const [toggling, setToggling] = useState<string | null>(null);

  /* The day check. Held in screen state and not persisted: it is a gate the
     user passes through now, and what survives it is the plan itself. The
     week review in `plan/review` is the analysis that gets stored. */
  const [checkOpen, setCheckOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [review, setReview] = useState<DayReview | null>(null);
  const [checkFailure, setCheckFailure] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [reviewStale, setReviewStale] = useState(false);

  const day = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      // Ensures the week (and therefore this day) exists before reading it.
      await getOrCreatePlan(userId, weekStartDate(date));
      return getPlanDayForDate(userId, date);
    }, [userId, date]),
  );

  /* Exercises with logged sets, most recent first, so what the user actually
     trains sits at the top of the catalogue for its muscle group. */
  const performed = useAsyncData(
    useCallback(async () => (userId ? getPerformedExerciseIds(userId) : []), [userId]),
  );

  const detail = day.data;

  const catalogue = useMemo(() => {
    if (!detail) return [];
    return performedFirst(
      searchExercises(query, detail.day.muscle_groups),
      performed.data ?? [],
    );
  }, [query, detail, performed.data]);

  /**
   * Every card draws an inline anatomy SVG, and the sheet is a plain view
   * rather than a virtualised list. Scoping to the day's muscle groups used to
   * keep this under about fifteen cards; with a 200+ entry catalogue a
   * two-group day matches four times that, which is enough mounted SVG to be
   * felt when the sheet opens. Paging keeps the first paint cheap and the
   * count below tells the user the rest are reachable by searching.
   */
  const visibleCatalogue = useMemo(
    () => catalogue.slice(0, CATALOGUE_PAGE_SIZE),
    [catalogue],
  );

  const selectedIds = useMemo(
    () => new Set((detail?.exercises ?? []).map((entry) => entry.exercise_id)),
    [detail],
  );

  if (day.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Opening the day" />
      </Screen>
    );
  }

  if (!detail) {
    return (
      <Screen>
        <Header date={date} onBack={() => router.back()} />
        <ScreenScroll>
          <EmptyState
            title="That day could not be opened"
            message="Go back to the planner and try again."
            actionLabel="Back to planner"
            onAction={() => router.back()}
          />
        </ScreenScroll>
      </Screen>
    );
  }

  const { day: planDay, exercises } = detail;

  const toggleGroup = async (group: MuscleGroup) => {
    const current = planDay.muscle_groups;
    const next = current.includes(group)
      ? current.filter((entry) => entry !== group)
      : current.length >= 2
        ? // Two groups is the cap; selecting a third replaces the oldest.
          [current[1]!, group]
        : [...current, group];

    setBusy(true);
    try {
      await setDayMuscleGroups(planDay, next, exerciseById);
      tapLight();
      await day.reload();
      nudge();
    } finally {
      setBusy(false);
    }
  };

  const toggleRest = async () => {
    setBusy(true);
    try {
      const wasRest = planDay.is_rest_day;
      await setRestDay(planDay, !wasRest);
      tapMedium();
      show({
        message: wasRest ? 'Rest day removed' : 'Marked as a rest day',
        tone: wasRest ? 'neutral' : 'accent',
        icon: wasRest ? 'close' : 'moon',
      });
      await day.reload();
      nudge();
    } finally {
      setBusy(false);
    }
  };

  /**
   * Tap a catalogue card to add it, tap it again to take it out.
   *
   * One write at a time: `selectedIds` is derived from the last loaded day, so
   * a second tap arriving before the reload would otherwise be decided against
   * stale state and add a duplicate (or remove the row twice). The guard is
   * per-screen rather than per-card because every toggle reloads the same day.
   */
  const toggleExercise = async (exercise: Exercise) => {
    if (toggling) return;
    setToggling(exercise.id);
    try {
      const planned = exercises.find((entry) => entry.exercise_id === exercise.id);
      if (planned) {
        await removePlannedExercise(planned.id);
        show({ message: `Removed ${exercise.name}`, tone: 'neutral', icon: 'close' });
      } else {
        await addPlannedExercise(planDay, exercise);
      }
      tapLight();
      await day.reload();
      nudge();
    } finally {
      setToggling(null);
    }
  };

  const remove = async (entry: PlannedExercise) => {
    await removePlannedExercise(entry.id);
    tapLight();
    show({ message: `Removed ${entry.exercise_name_snapshot}`, tone: 'neutral' });
    await day.reload();
    nudge();
  };

  const move = async (index: number, direction: -1 | 1) => {
    const next = [...exercises];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    await reorderPlannedExercises(next.map((entry) => entry.id));
    tapLight();
    await day.reload();
    nudge();
  };

  /**
   * Ask for a verdict on this day before committing to it.
   *
   * The whole week goes with the request: whether 14 sets of chest is too much
   * depends on what the days either side of it are already doing, and the week
   * may exist only on this device if it was planned offline.
   *
   * The sheet opens before the answer arrives, so the wait is visible.
   */
  const runCheck = async () => {
    if (!userId || checking) return;
    setCheckOpen(true);
    setChecking(true);
    setCheckFailure(null);
    try {
      const week = await getOrCreatePlan(userId, weekStartDate(date));
      const result = await reviewPlanDay(week, date);
      if (!result.ok) {
        setCheckFailure(result.message);
        setReview(null);
        return;
      }
      setReview(result.data);
      setDecisions({});
      setReviewStale(false);
      tapMedium();
    } finally {
      setChecking(false);
    }
  };

  /**
   * Apply one suggestion.
   *
   * Re-reads the plan first so the change lands on its current state rather
   * than on the snapshot the review was generated from — the user may have
   * accepted something else in between.
   */
  const acceptSuggestion = async (suggestion: PlanSuggestion) => {
    if (!userId) return;
    const fresh = await getOrCreatePlan(userId, weekStartDate(date));
    const outcome = await applySuggestion(suggestion, fresh);
    if (!outcome.ok) {
      show({ message: outcome.reason, tone: 'warning', icon: 'alert' });
      return;
    }
    setDecisions((previous) => ({ ...previous, [suggestion.id]: 'accepted' }));
    // The day no longer matches what was reviewed, so the verdict above it is
    // no longer current. Say so rather than letting it look fresh.
    setReviewStale(true);
    show({ message: outcome.description, tone: 'success', icon: 'check' });
    tapMedium();
    await day.reload();
    nudge();
  };

  const rejectSuggestion = (suggestion: PlanSuggestion) => {
    setDecisions((previous) => ({ ...previous, [suggestion.id]: 'rejected' }));
    tapLight();
  };

  const totalSets = exercises.reduce((sum, entry) => sum + entry.target_sets, 0);

  return (
    <Screen>
      <Header date={date} onBack={() => router.back()} />

      <ScreenScroll>
        {/* --- Rest day ------------------------------------------ */}
        <PressableCard onPress={toggleRest} accessibilityLabel="Toggle rest day" disabled={busy}>
          <Card tone={planDay.is_rest_day ? 'accent' : 'raised'}>
            <Row justify="space-between" align="center">
              <Row gap={spacing.md} align="center" style={styles.flex}>
                <Icon
                  name="moon"
                  size={20}
                  color={planDay.is_rest_day ? palette.accent : palette.textMuted}
                />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Rest day</AppText>
                  <AppText variant="caption" tone="faint">
                    {planDay.is_rest_day
                      ? 'No training planned. Tap to plan a session instead.'
                      : 'Mark this day as recovery.'}
                  </AppText>
                </View>
              </Row>
              <View style={[styles.restToggle, planDay.is_rest_day && styles.restToggleOn]}>
                {planDay.is_rest_day && <Icon name="check" size={16} color={palette.onAccent} />}
              </View>
            </Row>
          </Card>
        </PressableCard>

        {!planDay.is_rest_day && (
          <>
            <Gap size={spacing.xl} />

            {/* --- Muscle groups -------------------------------- */}
            <SectionHeader
              title="Muscle groups"
              subtitle="Pick one or two for this day"
            />
            <Row gap={spacing.sm} wrap>
              {MUSCLE_GROUPS.map((group) => (
                <Chip
                  key={group.id}
                  label={group.label}
                  color={group.color}
                  selected={planDay.muscle_groups.includes(group.id)}
                  onPress={() => void toggleGroup(group.id)}
                  disabled={busy}
                />
              ))}
            </Row>

            <Gap size={spacing.xl} />

            {/* --- Exercises ------------------------------------ */}
            <SectionHeader
              title="Exercises"
              subtitle={
                exercises.length > 0
                  ? `${exercises.length} ${pluralize(exercises.length, 'exercise')} · ${totalSets} sets`
                  : 'As many or as few as you want'
              }
              action={
                planDay.muscle_groups.length > 0 ? (
                  <Button
                    label="Add"
                    onPress={() => setPickerOpen(true)}
                    size="sm"
                    icon={<Icon name="plus" size={15} color={palette.onAccent} />}
                  />
                ) : undefined
              }
            />

            {planDay.muscle_groups.length === 0 ? (
              <EmptyState
                title="Choose a muscle group first"
                message="Pick one or two groups above and the matching exercise catalogue appears here."
                icon={<Icon name="target" size={24} color={palette.textFaint} />}
              />
            ) : exercises.length === 0 ? (
              <EmptyState
                title="No exercises yet"
                message={`Browse the ${planDay.muscle_groups.map(muscleGroupLabel).join(' and ').toLowerCase()} catalogue and add what you plan to do.`}
                actionLabel="Browse exercises"
                onAction={() => setPickerOpen(true)}
                icon={<Icon name="dumbbell" size={24} color={palette.textFaint} />}
              />
            ) : (
              <View style={styles.list}>
                {exercises.map((entry, index) => {
                  const exercise = exerciseOrFallback(
                    entry.exercise_id,
                    entry.exercise_name_snapshot,
                  );
                  return (
                    <Card key={entry.id} tone="default" style={styles.plannedCard}>
                      <Row gap={spacing.md} align="flex-start">
                        <ExerciseIllustration exercise={exercise} height={72} />

                        <View style={styles.plannedBody}>
                          <AppText variant="bodyStrong" numberOfLines={2}>
                            {entry.exercise_name_snapshot}
                          </AppText>
                          <Row gap={spacing.xs} wrap style={styles.gapTop}>
                            <Badge label={`${entry.target_sets} sets`} tone="accent" />
                            <Badge
                              label={
                                exercise.loadType === 'isometric'
                                  ? `${entry.target_reps_min}–${entry.target_reps_max}s`
                                  : `${entry.target_reps_min}–${entry.target_reps_max} reps`
                              }
                            />
                            <Badge label={`${formatDuration(entry.target_rest_seconds)} rest`} />
                          </Row>

                          <Row gap={spacing.xs} style={styles.gapTop}>
                            <Button
                              label="Edit targets"
                              onPress={() => setEditing(entry)}
                              variant="ghost"
                              size="sm"
                            />
                          </Row>
                        </View>

                        <View style={styles.plannedActions}>
                          <IconButton
                            label="Move up"
                            onPress={() => void move(index, -1)}
                            disabled={index === 0}
                            size={32}
                            icon={<Icon name="chevronDown" size={14} color={palette.textMuted} style={styles.flip} />}
                          />
                          <IconButton
                            label="Move down"
                            onPress={() => void move(index, 1)}
                            disabled={index === exercises.length - 1}
                            size={32}
                            icon={<Icon name="chevronDown" size={14} color={palette.textMuted} />}
                          />
                          <IconButton
                            label={`Remove ${entry.exercise_name_snapshot}`}
                            onPress={() => void remove(entry)}
                            tone="danger"
                            size={32}
                            icon={<Icon name="trash" size={14} color={palette.danger} />}
                          />
                        </View>
                      </Row>
                    </Card>
                  );
                })}
              </View>
            )}
          </>
        )}

        <Gap size={spacing.xxl} />

        {/* --- Finish ------------------------------------------- */}
        {!planDay.is_rest_day && exercises.length > 0 && (
          <>
            <Button
              label="Check this day with AI"
              onPress={() => void runCheck()}
              loading={checking}
              disabled={!online}
              fullWidth
              icon={<Icon name="sparkles" size={16} color={palette.onAccent} />}
            />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
              {online
                ? `${exercises.length} ${pluralize(exercises.length, 'exercise')}, ${totalSets} sets. The check compares that with your recent volume and recovery, and only advises — the plan stays yours.`
                : 'The check needs a connection. Your day is saved on this device.'}
            </AppText>
            <Gap size={spacing.lg} />
          </>
        )}

        <Button label="Done" onPress={() => router.back()} variant="secondary" fullWidth />
      </ScreenScroll>

      {/* --- Exercise picker ---------------------------------- */}
      <Sheet
        visible={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setQuery('');
        }}
        title="Add exercises"
        subtitle={`${planDay.muscle_groups.map(muscleGroupLabel).join(' · ')} — tap to add, tap again to remove`}
        tall
        footer={
          <Button
            label={`Done — ${exercises.length} ${pluralize(exercises.length, 'exercise')}`}
            onPress={() => {
              setPickerOpen(false);
              setQuery('');
            }}
            fullWidth
          />
        }
      >
        <TextField
          placeholder="Search exercises or equipment"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
        />

        {catalogue.length === 0 ? (
          <EmptyState
            compact
            title="Nothing matches"
            message="Try a different search, or add a custom exercise from Settings."
          />
        ) : (
          <>
            <View style={styles.list}>
              {visibleCatalogue.map((exercise) => (
                <ExerciseCatalogueCard
                  key={exercise.id}
                  exercise={exercise}
                  selected={selectedIds.has(exercise.id)}
                  onPress={() => void toggleExercise(exercise)}
                />
              ))}
            </View>
            {catalogue.length > visibleCatalogue.length && (
              <AppText variant="caption" tone="faint" center style={styles.catalogueNote}>
                {`Showing ${visibleCatalogue.length} of ${catalogue.length} for this day. Search to narrow it down.`}
              </AppText>
            )}
          </>
        )}
      </Sheet>

      {/* --- Day check ---------------------------------------- */}
      <DayReviewSheet
        visible={checkOpen}
        date={date}
        review={review}
        running={checking}
        failure={checkFailure}
        decisions={decisions}
        changed={reviewStale}
        onClose={() => setCheckOpen(false)}
        onRun={() => void runCheck()}
        onAccept={(suggestion) => void acceptSuggestion(suggestion)}
        onReject={rejectSuggestion}
      />

      {/* --- Target editor ------------------------------------ */}
      {/* Keyed on the row id so the stepper state resets per exercise rather
          than carrying the previous row's unsaved values across. */}
      {editing && (
        <TargetEditor
          key={editing.id}
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await day.reload();
            nudge();
          }}
        />
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

function Header({ date, onBack }: { date: string; onBack: () => void }) {
  return (
    <Row gap={spacing.md} align="center" style={styles.header}>
      <IconButton
        label="Back"
        onPress={onBack}
        size={40}
        icon={<Icon name="chevronLeft" size={control.iconSm} color={palette.text} />}
      />
      <View style={styles.flex}>
        <AppText variant="overline" tone="accent" uppercase>
          Plan a day
        </AppText>
        <AppText variant="h3">{formatLongDate(date)}</AppText>
      </View>
    </Row>
  );
}

function TargetEditor({
  entry,
  onClose,
  onSaved,
}: {
  entry: PlannedExercise;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [sets, setSets] = useState(entry.target_sets);
  const [repsMin, setRepsMin] = useState(entry.target_reps_min);
  const [repsMax, setRepsMax] = useState(entry.target_reps_max);
  const [rest, setRest] = useState(entry.target_rest_seconds);
  const [saving, setSaving] = useState(false);

  const isIsometric = exerciseOrFallback(entry.exercise_id).loadType === 'isometric';

  const handleSave = async () => {
    setSaving(true);
    try {
      await updatePlannedExercise(entry, {
        target_sets: sets,
        target_reps_min: Math.min(repsMin, repsMax),
        target_reps_max: Math.max(repsMin, repsMax),
        target_rest_seconds: rest,
      });
      tapLight();
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={entry.exercise_name_snapshot}
      subtitle="Sets, rep range and preferred rest"
      footer={<Button label="Save targets" onPress={handleSave} loading={saving} fullWidth />}
    >
      <NumberStepper
        label="Target sets"
        value={sets}
        onChange={setSets}
        step={1}
        min={1}
        max={12}
        decimals={0}
      />

      <Row gap={spacing.md}>
        <NumberStepper
          label={isIsometric ? 'Min seconds' : 'Min reps'}
          value={repsMin}
          onChange={setRepsMin}
          step={1}
          min={1}
          max={200}
          decimals={0}
          style={styles.flex}
        />
        <NumberStepper
          label={isIsometric ? 'Max seconds' : 'Max reps'}
          value={repsMax}
          onChange={setRepsMax}
          step={1}
          min={1}
          max={200}
          decimals={0}
          style={styles.flex}
        />
      </Row>

      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.restLabel}>
          Preferred rest
        </AppText>
        <SegmentedControl
          options={[
            { value: '45', label: '45s' },
            { value: '60', label: '60s' },
            { value: '90', label: '90s' },
            { value: '150', label: '2:30' },
          ]}
          value={String([45, 60, 90, 150].includes(rest) ? rest : 90)}
          onChange={(next) => setRest(Number(next))}
        />
        <Divider style={styles.restDivider} />
        <NumberStepper
          value={rest}
          onChange={setRest}
          step={15}
          min={15}
          max={600}
          decimals={0}
          suffix="sec"
        />
        <AppText variant="caption" tone="faint" style={styles.gapTop}>
          The rest timer starts automatically after each set and records how long
          you actually rested, which is what the AI review uses.
        </AppText>
      </View>
    </Sheet>
  );
}

/** Cards drawn in the add-exercise sheet before the user must search. */
const CATALOGUE_PAGE_SIZE = 40;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flip: { transform: [{ rotate: '180deg' }] },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  restToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth * 3,
    borderColor: palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restToggleOn: { backgroundColor: palette.accent, borderColor: palette.accent },
  list: { gap: spacing.sm },
  catalogueNote: { marginTop: spacing.md },
  plannedCard: { padding: spacing.md },
  plannedBody: { flex: 1, minWidth: 0 },
  plannedActions: { gap: spacing.xs, alignItems: 'center' },
  restLabel: { marginBottom: spacing.xs },
  restDivider: { marginVertical: spacing.md },
});
