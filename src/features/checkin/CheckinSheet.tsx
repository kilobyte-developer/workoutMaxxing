/**
 * Weekly body-composition check-in.
 *
 * Two fields: body weight (required) and body-fat percentage (optional). No
 * health questionnaire. The measurement is filed against the Monday of the
 * week it belongs to, so recording it on a Tuesday after a skipped Sunday
 * prompt still lands on the right week.
 */

import { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import type { LocalDate, UUID, WeightUnit } from '@/types';
import { spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button } from '@/components/Button';
import { Card, Row } from '@/components/Surface';
import { Sheet } from '@/components/Sheet';
import { NumberStepper } from '@/components/Inputs';
import { Badge } from '@/components/Feedback';
import { saveCheckin, getCheckinForWeek } from '@/database/repositories/checkinRepo';
import { markCheckinPrompted } from '@/features/prompts/prompts';
import { useToast } from '@/providers/ToastProvider';
import { useSync } from '@/providers/SyncProvider';
import { addDays, currentWeekStart, formatRange } from '@/utils/date';
import { toDisplayWeight, toStoredWeight, trimNumber } from '@/utils/format';
import { tapMedium } from '@/utils/haptics';

export interface CheckinSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: UUID;
  weightUnit: WeightUnit;
  /** Which week the measurement belongs to. Defaults to the current week. */
  weekStart?: LocalDate;
  /** Last recorded weight, used to seed the stepper. */
  previousWeightKg?: number | null;
  previousBodyFat?: number | null;
  onSaved?: () => void;
}

export function CheckinSheet({
  visible,
  onClose,
  userId,
  weightUnit,
  weekStart,
  previousWeightKg,
  previousBodyFat,
  onSaved,
}: CheckinSheetProps) {
  const week = weekStart ?? currentWeekStart();
  const { show } = useToast();
  const { nudge } = useSync();

  const [weight, setWeight] = useState(() =>
    Number(toDisplayWeight(previousWeightKg ?? 75, weightUnit).toFixed(1)),
  );
  const [bodyFat, setBodyFat] = useState(previousBodyFat ?? 0);
  const [includeBodyFat, setIncludeBodyFat] = useState(previousBodyFat != null);
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState<boolean>(false);

  // Seed from an existing record so re-opening the sheet corrects rather than
  // replaces blindly.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const current = await getCheckinForWeek(userId, week);
      if (cancelled) return;
      setExisting(current != null);
      if (current) {
        setWeight(Number(toDisplayWeight(current.weight_kg, weightUnit).toFixed(1)));
        if (current.body_fat_percentage != null) {
          setBodyFat(current.body_fat_percentage);
          setIncludeBodyFat(true);
        }
      } else if (previousWeightKg != null) {
        setWeight(Number(toDisplayWeight(previousWeightKg, weightUnit).toFixed(1)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, userId, week, weightUnit, previousWeightKg]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const weightKg = toStoredWeight(weight, weightUnit);
      await saveCheckin({
        userId,
        weightKg,
        bodyFatPercentage: includeBodyFat && bodyFat > 0 ? bodyFat : null,
        forDate: week,
      });
      await markCheckinPrompted(week);
      tapMedium();
      show({
        message: `Check-in saved: ${trimNumber(weight, 1)} ${weightUnit}`,
        tone: 'success',
        icon: 'check',
      });
      nudge();
      onSaved?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    await markCheckinPrompted(week);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={handleSkip}
      title={existing ? 'Update this week' : 'Weekly check-in'}
      subtitle={`For the week of ${formatRange(week, addDays(week, 6))}`}
      footer={
        <>
          <Button
            label={existing ? 'Update check-in' : 'Save check-in'}
            onPress={handleSave}
            loading={saving}
            fullWidth
          />
          <Button label="Skip for now" onPress={handleSkip} variant="ghost" fullWidth />
        </>
      }
    >
      <NumberStepper
        label={`Current body weight (${weightUnit})`}
        value={weight}
        onChange={setWeight}
        step={weightUnit === 'kg' ? 0.1 : 0.2}
        min={25}
        max={weightUnit === 'kg' ? 300 : 660}
        decimals={1}
        suffix={weightUnit}
      />

      <Card tone="raised">
        <Row justify="space-between" align="center">
          <View style={styles.optionalText}>
            <AppText variant="bodyStrong">Body fat percentage</AppText>
            <AppText variant="caption" tone="faint">
              Optional. Leave it out if you do not measure it.
            </AppText>
          </View>
          <Badge label={includeBodyFat ? 'Included' : 'Skipped'} tone={includeBodyFat ? 'accent' : 'neutral'} />
        </Row>

        {includeBodyFat ? (
          <View style={styles.bodyFatBlock}>
            <NumberStepper
              value={bodyFat}
              onChange={setBodyFat}
              step={0.1}
              min={3}
              max={60}
              decimals={1}
              suffix="%"
            />
            <Button
              label="Remove body fat"
              onPress={() => setIncludeBodyFat(false)}
              variant="ghost"
              size="sm"
            />
          </View>
        ) : (
          <Button
            label="Add body fat %"
            onPress={() => {
              setIncludeBodyFat(true);
              if (bodyFat <= 0) setBodyFat(previousBodyFat ?? 18);
            }}
            variant="secondary"
            size="sm"
            style={styles.addButton}
          />
        )}
      </Card>

      <AppText variant="caption" tone="faint">
        Body measurements stay private. They are never included in community
        posts unless you turn that on separately in Settings.
      </AppText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  optionalText: { flex: 1 },
  bodyFatBlock: { marginTop: spacing.md, gap: spacing.sm },
  addButton: { marginTop: spacing.md, alignSelf: 'flex-start' },
});
