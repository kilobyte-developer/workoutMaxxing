/**
 * Exercise cards.
 *
 * `ExerciseCatalogueCard` is the selection card used by the planner: it shows
 * the illustration, equipment, movement pattern, primary and secondary muscles
 * and a short description, so an exercise can be chosen on its merits.
 *
 * `SessionExerciseCard` is the in-workout card: same visual language, but the
 * supporting text becomes live performance data — previous session, all-time
 * best, planned sets and progress.
 *
 * Both share one geometry so a list of either reads as a single column: the
 * illustration frame on the left at a fixed aspect ratio, the body on the
 * right, and the card's state carried by its tone rather than by moving things
 * around.
 */

import { StyleSheet, View } from 'react-native';
import type { Exercise, ExerciseHistoryEntry, WeightUnit } from '@/types';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Card, Row } from './Surface';
import { PressableCard } from './Button';
import { Badge, DetailRow, ProgressBar } from './Feedback';
import { Chip } from './Inputs';
import { Icon } from './Icon';
import { ExerciseIllustration } from './ExerciseIllustration';
import { CATEGORY_LABELS, EQUIPMENT_LABELS, muscleGroupColor, regionLabel } from '@/constants/muscles';
import { formatWeight, pluralize } from '@/utils/format';

/* ------------------------------------------------------------------ */
/* Catalogue card                                                      */
/* ------------------------------------------------------------------ */

export function ExerciseCatalogueCard({
  exercise,
  selected = false,
  onPress,
}: {
  exercise: Exercise;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableCard onPress={onPress} accessibilityLabel={exercise.name}>
      <Card tone={selected ? 'accent' : 'default'} style={styles.card}>
        <Row gap={spacing.md} align="flex-start">
          <ExerciseIllustration exercise={exercise} height={104} />

          <View style={styles.body}>
            <Row justify="space-between" align="flex-start" gap={spacing.sm}>
              <AppText variant="bodyStrong" style={styles.name} numberOfLines={2}>
                {exercise.name}
              </AppText>
              {selected && (
                <View style={styles.check}>
                  <Icon name="check" size={13} color={palette.onAccent} strokeWidth={2.8} />
                </View>
              )}
            </Row>

            <Row gap={spacing.xs} wrap style={styles.metaRow}>
              <Badge label={EQUIPMENT_LABELS[exercise.equipment] ?? exercise.equipment} />
              <Badge label={CATEGORY_LABELS[exercise.category] ?? exercise.category} />
              {exercise.isCustom && <Badge label="Custom" tone="info" />}
            </Row>

            <AppText variant="caption" tone="muted" numberOfLines={3} style={styles.description}>
              {exercise.description}
            </AppText>

            <MuscleLegend exercise={exercise} />
          </View>
        </Row>
      </Card>
    </PressableCard>
  );
}

/** Primary / secondary muscle readout shared by both card types. */
export function MuscleLegend({ exercise }: { exercise: Exercise }) {
  const primary = exercise.primaryRegions.map(regionLabel);
  const secondary = exercise.secondaryRegions.map(regionLabel);

  return (
    <View style={styles.legend}>
      {primary.length > 0 && (
        <Row gap={spacing.xs} align="center">
          <View style={[styles.dot, { backgroundColor: palette.accent }]} />
          <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.legendText}>
            {primary.join(' · ')}
          </AppText>
        </Row>
      )}
      {secondary.length > 0 && (
        <Row gap={spacing.xs} align="center">
          <View style={[styles.dot, { backgroundColor: palette.gold }]} />
          <AppText variant="caption" tone="faint" numberOfLines={1} style={styles.legendText}>
            {secondary.join(' · ')}
          </AppText>
        </Row>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Session card                                                        */
/* ------------------------------------------------------------------ */

export function SessionExerciseCard({
  exercise,
  completedSets,
  targetSets,
  maxWeightKg,
  lastSession,
  unit = 'kg',
  onPress,
}: {
  exercise: Exercise;
  completedSets: number;
  targetSets: number | null;
  maxWeightKg: number | null;
  lastSession: ExerciseHistoryEntry | null;
  /** Display unit for weights, which are stored in kg. */
  unit?: WeightUnit;
  onPress: () => void;
}) {
  const done = targetSets != null && completedSets >= targetSets;
  const progress = targetSets != null && targetSets > 0 ? completedSets / targetSets : 0;

  return (
    <PressableCard onPress={onPress} accessibilityLabel={`Open ${exercise.name}`}>
      <Card tone={done ? 'accent' : 'default'} style={styles.card}>
        <Row gap={spacing.md} align="flex-start">
          <ExerciseIllustration exercise={exercise} height={96} faded={done} />

          <View style={styles.body}>
            <Row justify="space-between" align="flex-start" gap={spacing.sm}>
              <AppText variant="bodyStrong" style={styles.name} numberOfLines={2}>
                {exercise.name}
              </AppText>
              {done ? (
                <View style={styles.check}>
                  <Icon name="check" size={13} color={palette.onAccent} strokeWidth={2.8} />
                </View>
              ) : (
                <Icon name="chevronRight" size={control.iconSm} color={palette.textFaint} />
              )}
            </Row>

            {/* Set progress reads as a number first, bar second — the number is
                what gets checked mid-set, from arm's length. */}
            <Row gap={spacing.sm} align="center" style={styles.metaRow}>
              <AppText variant="statSmall" tone={done ? 'accent' : 'default'} numeric>
                {targetSets != null ? `${completedSets}/${targetSets}` : String(completedSets)}
              </AppText>
              <AppText variant="caption" tone="faint" uppercase>
                {pluralize(targetSets ?? completedSets, 'set')}
              </AppText>
            </Row>

            {targetSets != null && (
              <ProgressBar
                progress={progress}
                height={4}
                color={done ? palette.accent : palette.accentPressed}
                style={styles.progress}
              />
            )}

            <Row gap={spacing.xs} wrap style={styles.metaRow}>
              {exercise.muscleGroups.map((group) => (
                <Chip
                  key={group}
                  label={group}
                  size="sm"
                  selected
                  color={muscleGroupColor(group)}
                />
              ))}
            </Row>

            {maxWeightKg != null && (
              <DetailRow label="All-time best" value={formatWeight(maxWeightKg, unit)} tone="gold" />
            )}

            {lastSession ? (
              <View style={styles.previous}>
                <AppText variant="caption" tone="faint" uppercase>
                  Last session
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2} numeric>
                  {lastSession.sets
                    .map((set) => `${formatWeight(set.weightKg, unit)} × ${set.reps}`)
                    .join('  ·  ')}
                </AppText>
              </View>
            ) : (
              <AppText variant="caption" tone="faint" style={styles.previous}>
                No history yet — this will be your first recorded session.
              </AppText>
            )}
          </View>
        </Row>
      </Card>
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md },
  body: { flex: 1, gap: spacing.xs, minWidth: 0 },
  name: { flex: 1 },
  metaRow: { marginTop: 2 },
  progress: { marginTop: spacing.xs, marginBottom: spacing.xs },
  description: { marginTop: 2 },
  legend: { marginTop: spacing.xs, gap: 3 },
  legendText: { flex: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previous: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
    borderRadius: radius.sm,
    gap: 2,
  },
});
