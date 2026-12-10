/**
 * Daily sleep check-in.
 *
 * Two questions, two instants, one derived duration. Both timestamps carry a
 * full date, which is what makes midnight-crossing unambiguous:
 *
 * - Sunday 23:00 -> Monday 06:00 = 7h 00m, attributed to Monday.
 * - Monday 01:00 -> Monday 06:00 = 5h 00m, attributed to Monday.
 *
 * The calculated duration and the date the sleep will be filed under are both
 * shown *before* saving, invalid sequences are refused with a reason, and the
 * whole thing is skippable so it never blocks a workout.
 */

import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { UUID } from '@/types';
import { palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button } from '@/components/Button';
import { Card, Row } from '@/components/Surface';
import { Sheet } from '@/components/Sheet';
import { DateTimeField } from '@/components/DateTimeField';
import { Badge } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { saveSleep } from '@/database/repositories/sleepRepo';
import { markSleepPrompted } from '@/features/prompts/prompts';
import { useToast } from '@/providers/ToastProvider';
import { useSync } from '@/providers/SyncProvider';
import {
  defaultSleepWindow,
  formatSleepDuration,
  validateSleepWindow,
} from '@/utils/sleep';
import { formatLongDate, localDateOf, todayLocalDate } from '@/utils/date';
import { tapMedium } from '@/utils/haptics';

export interface SleepCheckinSheetProps {
  /**
   * Parents render this component only while the check-in is open, so the
   * defaults below are computed fresh on every open and there is no effect
   * resetting stale state. `visible` is therefore always true here; it exists
   * so the prop surface still reads like the other sheets.
   */
  visible?: boolean;
  onClose: () => void;
  userId: UUID;
  /** Called after a successful save, so the caller can refresh. */
  onSaved?: () => void;
  /** Called when the user skips, so a workout can continue uninterrupted. */
  onSkipped?: () => void;
}

export function SleepCheckinSheet({
  onClose,
  userId,
  onSaved,
  onSkipped,
}: SleepCheckinSheetProps) {
  const { show } = useToast();
  const { nudge } = useSync();

  // Computed once, when the sheet mounts — which is when it opens.
  const [sleepStart, setSleepStart] = useState(() => new Date(defaultSleepWindow().sleepStartedAt));
  const [wakeUp, setWakeUp] = useState(() => new Date(defaultSleepWindow().wakeUpAt));
  const [saving, setSaving] = useState(false);

  const validation = useMemo(
    () => validateSleepWindow(sleepStart.toISOString(), wakeUp.toISOString()),
    [sleepStart, wakeUp],
  );

  const handleSave = async () => {
    if (!validation.ok) return;
    setSaving(true);
    try {
      const result = await saveSleep({
        userId,
        sleepStartedAt: sleepStart.toISOString(),
        wakeUpAt: wakeUp.toISOString(),
      });
      if (!result.ok) {
        show({ message: result.message, tone: 'danger', icon: 'alert' });
        return;
      }
      await markSleepPrompted(result.log.workout_date);
      tapMedium();
      show({
        message: `Sleep recorded: ${formatSleepDuration(result.log.duration_minutes)}.`,
        tone: 'success',
        icon: 'moon',
      });
      nudge();
      onSaved?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    await markSleepPrompted(todayLocalDate());
    onSkipped?.();
    onClose();
  };

  const crossesMidnight = localDateOf(sleepStart) !== localDateOf(wakeUp);

  return (
    <Sheet
      visible
      onClose={handleSkip}
      title="How did you sleep?"
      subtitle="Two taps. It gives recovery context to your training."
      footer={
        <>
          <Button
            label={validation.ok ? `Save ${formatSleepDuration(validation.durationMinutes)}` : 'Save sleep'}
            onPress={handleSave}
            loading={saving}
            disabled={!validation.ok}
            fullWidth
          />
          <Button label="Skip today" onPress={handleSkip} variant="ghost" fullWidth />
        </>
      }
    >
      <DateTimeField
        label="When did you fall asleep?"
        value={sleepStart}
        onChange={setSleepStart}
        hint={
          crossesMidnight
            ? 'A different day to your wake-up — that is handled correctly.'
            : 'Same day as your wake-up.'
        }
      />

      <DateTimeField
        label="When did you wake up?"
        value={wakeUp}
        onChange={setWakeUp}
        hint={`Sleep is filed against this date: ${formatLongDate(localDateOf(wakeUp))}.`}
      />

      {validation.ok ? (
        <Card tone="accent">
          <Row justify="space-between" align="center">
            <Row gap={spacing.md} align="center">
              <Icon name="moon" size={22} color={palette.accent} />
              <View>
                <AppText variant="statSmall" tone="accent">
                  {formatSleepDuration(validation.durationMinutes)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  Attributed to {validation.workoutDate}
                </AppText>
              </View>
            </Row>
            {crossesMidnight && <Badge label="Crosses midnight" tone="accent" />}
          </Row>
        </Card>
      ) : (
        <Card tone="danger">
          <Row gap={spacing.md} align="center">
            <Icon name="alert" size={20} color={palette.danger} />
            <AppText variant="small" tone="danger" style={styles.error}>
              {validation.message}
            </AppText>
          </Row>
        </Card>
      )}

      <AppText variant="caption" tone="faint">
        Saved on this device immediately and uploaded when you are back online.
        You will not be asked again today.
      </AppText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1 },
});
