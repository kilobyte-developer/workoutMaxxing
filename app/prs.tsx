/**
 * Personal record history.
 *
 * The complete PR list, grouped by exercise so progression on one lift reads
 * as a sequence rather than being scattered through a timeline.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { PersonalRecord } from '@/types';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader, StatTile } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { SegmentedControl } from '@/components/Inputs';
import { useAuth } from '@/providers/AuthProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { getPersonalRecords } from '@/database/repositories/workoutRepo';
import { prDisplayUnit, prDisplayValue, prKindLabel } from '@/utils/pr';
import { formatDayMonth, formatLongDate, localDateOf } from '@/utils/date';
import { formatWeight, pluralize, trimNumber } from '@/utils/format';

type Grouping = 'timeline' | 'exercise';

export default function PRHistory() {
  const router = useRouter();
  const { userId, profile } = useAuth();
  const [grouping, setGrouping] = useState<Grouping>('timeline');

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      return { records: await getPersonalRecords(userId, 300) };
    }, [userId]),
  );

  const records = screen.data?.records ?? [];
  const unit = profile?.weight_unit ?? 'kg';

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Loading your records" />
      </Screen>
    );
  }

  const byExercise = new Map<string, PersonalRecord[]>();
  for (const record of records) {
    const list = byExercise.get(record.exercise_id);
    if (list) list.push(record);
    else byExercise.set(record.exercise_id, [record]);
  }

  const maxWeightRecords = records.filter((record) => record.kind === 'max_weight');
  const latest = records[0];

  return (
    <Screen>
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Back"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="chevronLeft" size={control.iconSm} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="gold" uppercase>
            Records
          </AppText>
          <AppText variant="h3">Personal bests</AppText>
        </View>
      </Row>

      <ScreenScroll>
        {records.length === 0 ? (
          <EmptyState
            title="No records yet"
            message="WorkoutMaxxing watches every set you log. The first time you beat a previous weight, add reps at the same weight, or push your estimated one-rep max, it lands here."
            icon={<Icon name="trophy" size={26} color={palette.textFaint} />}
          />
        ) : (
          <>
            <Row gap={spacing.md}>
              <StatTile
                label="Total records"
                value={String(records.length)}
                detail={`across ${byExercise.size} ${pluralize(byExercise.size, 'exercise')}`}
                size="sm"
              />
              <StatTile
                label="Weight PRs"
                value={String(maxWeightRecords.length)}
                detail="heaviest-ever lifts"
                size="sm"
              />
            </Row>

            {latest && (
              <>
                <Gap size={spacing.lg} />
                <Card tone="gold">
                  <Row gap={spacing.md} align="center">
                    <View style={styles.trophy}>
                      <Icon name="trophy" size={22} color={palette.gold} />
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="overline" tone="gold" uppercase>
                        Most recent
                      </AppText>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {latest.exercise_name_snapshot}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {prKindLabel(latest.kind)} · {formatLongDate(localDateOf(latest.achieved_at))}
                      </AppText>
                    </View>
                    <AppText variant="stat" tone="gold" numeric>
                      {trimNumber(prDisplayValue(latest.value, latest.kind, unit), 1)}
                    </AppText>
                  </Row>
                </Card>
              </>
            )}

            <Gap size={spacing.xl} />
            <SegmentedControl
              options={[
                { value: 'timeline', label: 'Timeline' },
                { value: 'exercise', label: 'By exercise' },
              ]}
              value={grouping}
              onChange={setGrouping}
            />

            <Gap size={spacing.lg} />

            {grouping === 'timeline' ? (
              <Card tone="default" padded={false}>
                {records.map((record, index) => (
                  <View key={record.id}>
                    {index > 0 && <Divider />}
                    <RecordRow record={record} unit={unit} showExercise />
                  </View>
                ))}
              </Card>
            ) : (
              <View style={styles.list}>
                {[...byExercise.entries()].map(([exerciseId, list]) => (
                  <View key={exerciseId}>
                    <SectionHeader
                      title={list[0]?.exercise_name_snapshot ?? exerciseId}
                      subtitle={`${list.length} ${pluralize(list.length, 'record')}`}
                    />
                    <Card tone="default" padded={false}>
                      {list.map((record, index) => (
                        <View key={record.id}>
                          {index > 0 && <Divider />}
                          <RecordRow record={record} unit={unit} />
                        </View>
                      ))}
                    </Card>
                    <Gap size={spacing.md} />
                  </View>
                ))}
              </View>
            )}

            <Gap size={spacing.lg} />
            <Card tone="raised">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="info" size={16} color={palette.textMuted} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  Records are detected on this device the moment a set is saved,
                  so they work offline. Each record is tied to the set that
                  produced it, which is why re-syncing can never duplicate one.
                </AppText>
              </Row>
            </Card>
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

function RecordRow({
  record,
  unit,
  showExercise = false,
}: {
  record: PersonalRecord;
  unit: 'kg' | 'lb';
  showExercise?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Row justify="space-between" align="center">
        <View style={styles.flex}>
          {showExercise && (
            <AppText variant="bodyStrong" numberOfLines={1}>
              {record.exercise_name_snapshot}
            </AppText>
          )}
          <Row gap={spacing.xs} align="center">
            <Badge
              label={prKindLabel(record.kind)}
              tone={record.kind === 'max_weight' ? 'gold' : 'neutral'}
            />
            <AppText variant="caption" tone="faint">
              {formatDayMonth(record.workout_date)}
            </AppText>
          </Row>
          <AppText variant="caption" tone="muted" style={styles.gapTop}>
            {formatWeight(record.weight_kg, unit)} × {record.reps}
            {record.previous_value != null
              ? ` · previous ${trimNumber(prDisplayValue(record.previous_value, record.kind, unit), 1)} ${prDisplayUnit(record.kind, unit)}`
              : ' · first record'}
          </AppText>
        </View>
        <AppText variant="statSmall" tone="gold" numeric>
          {trimNumber(prDisplayValue(record.value, record.kind, unit), 1)}
          <AppText variant="caption" tone="muted">
            {' '}
            {prDisplayUnit(record.kind, unit)}
          </AppText>
        </AppText>
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: 2 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  trophy: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: 0 },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
