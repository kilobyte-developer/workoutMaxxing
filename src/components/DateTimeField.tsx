/**
 * Date + time field.
 *
 * Android's native picker shows one component at a time, so this opens the
 * date picker first and chains straight into the time picker. Both instants
 * must be independently settable to *any* date, which is what makes the sleep
 * check-in correct for sessions that do or do not cross midnight.
 */

import { Platform, StyleSheet, View } from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Row } from './Surface';
import { PressableCard } from './Button';
import { Icon } from './Icon';
import { formatClock, formatLongDate, localDateOf } from '@/utils/date';

export interface DateTimeFieldProps {
  label: string;
  value: Date;
  onChange: (next: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  /** Shown under the field, e.g. "Yesterday". */
  hint?: string;
}

export function DateTimeField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  hint,
}: DateTimeFieldProps) {
  // iOS has no imperative API, so it falls back to an inline picker. The app
  // targets Android, but keeping this working avoids a dead field on iOS.
  const [iosMode, setIosMode] = useState<'date' | 'time' | null>(null);

  const openAndroid = () => {
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      minimumDate,
      maximumDate,
      onChange: (event: DateTimePickerEvent, pickedDate?: Date) => {
        if (event.type !== 'set' || !pickedDate) return;

        // Carry the existing time across so picking a date alone does not
        // silently reset the clock to midnight.
        const withDate = new Date(value);
        withDate.setFullYear(pickedDate.getFullYear(), pickedDate.getMonth(), pickedDate.getDate());

        DateTimePickerAndroid.open({
          value: withDate,
          mode: 'time',
          is24Hour: true,
          onChange: (timeEvent: DateTimePickerEvent, pickedTime?: Date) => {
            if (timeEvent.type !== 'set' || !pickedTime) return;
            const result = new Date(withDate);
            result.setHours(pickedTime.getHours(), pickedTime.getMinutes(), 0, 0);
            onChange(result);
          },
        });
      },
    });
  };

  const open = () => {
    if (Platform.OS === 'android') openAndroid();
    else setIosMode('date');
  };

  return (
    <View>
      <AppText variant="overline" tone="muted" uppercase style={styles.label}>
        {label}
      </AppText>

      <PressableCard onPress={open} accessibilityLabel={`${label}: ${formatLongDate(localDateOf(value))} at ${formatClock(value)}`}>
        <View style={styles.field}>
          <Row justify="space-between" align="center">
            <View style={styles.text}>
              <AppText variant="h3" numeric>
                {formatClock(value)}
              </AppText>
              <AppText variant="caption" tone="muted">
                {formatLongDate(localDateOf(value))}
              </AppText>
            </View>
            <Icon name="clock" size={20} color={palette.accent} />
          </Row>
        </View>
      </PressableCard>

      {hint && (
        <AppText variant="caption" tone="faint" style={styles.hint}>
          {hint}
        </AppText>
      )}

      {iosMode && (
        <DateTimePicker
          value={value}
          mode={iosMode}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          themeVariant="dark"
          onChange={(event: DateTimePickerEvent, picked?: Date) => {
            if (event.type !== 'set' || !picked) {
              setIosMode(null);
              return;
            }
            if (iosMode === 'date') {
              const withDate = new Date(value);
              withDate.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
              onChange(withDate);
              setIosMode('time');
              return;
            }
            const result = new Date(value);
            result.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
            onChange(result);
            setIosMode(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: spacing.xs },
  field: {
    backgroundColor: palette.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  text: { flex: 1, gap: 2 },
  hint: { marginTop: spacing.xs },
});
