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
 */

import { StyleSheet, View } from 'react-native';
import type { Exercise, ExerciseHistoryEntry } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Card, Row } from './Surface';
import { PressableCard } from './Button';
import { Badge, DetailRow } from './Feedback';
import { Chip } from './Inputs';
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
        <Row gap={spacing.lg} align="flex-start">
          <ExerciseIllustration exercise={exercise} height={104} />

          <View style={styles.body}>
            <Row justify="space-between" align="flex-start" gap={spacing.sm}>
              <AppText variant="bodyStrong" style={styles.name} numberOfLines={2}>
                {exercise.name}
              </AppText>
              {selected && <Badge label="Added" tone="accent" />}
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
  onPress,
}: {
  exercise: Exercise;
  completedSets: number;
  targetSets: number | null;
  maxWeightKg: number | null;
  lastSession: ExerciseHistoryEntry | null;
  onPress: () => void;
}) {
  const done = targetSets != null && completedSets >= targetSets;

  return (
    <PressableCard onPress={onPress} accessibilityLabel={`Open ${exercise.name}`}>
      <Card tone={done ? 'accent' : 'default'} style={styles.card}>
        <Row gap={spacing.lg} align="flex-start">
          <ExerciseIllustration exercise={exercise} height={96} />

          <View style={styles.body}>
            <Row justify="space-between" align="flex-start" gap={spacing.sm}>
              <AppText variant="bodyStrong" style={styles.name} numberOfLines={2}>
                {exercise.name}
              </AppText>
              <Badge
                label={
                  targetSets != null
                    ? `${completedSets}/${targetSets}`
                    : `${completedSets} ${pluralize(completedSets, 'set')}`
                }
                tone={done ? 'accent' : completedSets > 0 ? 'info' : 'neutral'}
              />
            </Row>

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
              <DetailRow label="All-time best" value={formatWeight(maxWeightKg)} tone="gold" />
            )}

            {lastSession ? (
              <View style={styles.previous}>
                <AppText variant="caption" tone="faint" uppercase>
                  Last session
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {lastSession.sets
                    .map((set) => `${set.weightKg}kg × ${set.reps}`)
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
  description: { marginTop: 2 },
  legend: { marginTop: spacing.xs, gap: 3 },
  legendText: { flex: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  previous: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
    borderRadius: radius.sm,
    gap: 2,
  },
});
