/**
 * Form controls: text fields, numeric steppers, chips and segmented controls.
 *
 * The numeric stepper is the primary way weights and reps are entered during a
 * workout, so it is built for one-handed use: large tap targets, a value that
 * is directly editable, and increments chosen per equipment type.
 */

import { type ReactNode, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { clamp, parseNumber, trimNumber } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

/* ------------------------------------------------------------------ */
/* Text field                                                          */
/* ------------------------------------------------------------------ */

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  error?: string | null;
  suffix?: string;
  style?: ViewStyle;
}

export function TextField({ label, hint, error, suffix, style, ...rest }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={style}>
      {label && (
        <AppText variant="overline" tone="muted" uppercase style={styles.fieldLabel}>
          {label}
        </AppText>
      )}
      <View
        style={[
          styles.inputShell,
          focused && styles.inputShellFocused,
          error && styles.inputShellError,
        ]}
      >
        <TextInput
          {...rest}
          onFocus={(event) => {
            setFocused(true);
            rest.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            rest.onBlur?.(event);
          }}
          placeholderTextColor={palette.textFaint}
          style={styles.input}
        />
        {suffix && (
          <AppText variant="small" tone="faint" style={styles.suffix}>
            {suffix}
          </AppText>
        )}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.fieldHint}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="faint" style={styles.fieldHint}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Numeric stepper                                                     */
/* ------------------------------------------------------------------ */

export interface NumberStepperProps {
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  label?: string;
  suffix?: string;
  /** Decimals allowed when typing. 0 forces integers (reps). */
  decimals?: number;
  style?: ViewStyle;
}

export function NumberStepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  label,
  suffix,
  decimals = 1,
  style,
}: NumberStepperProps) {
  /**
   * Null except while the field has focus. Deriving the displayed text from
   * `value` the rest of the time means an external change (a preset, a reset)
   * shows immediately, with no effect to keep two sources of truth in step —
   * and never overwrites what the user is part-way through typing.
   */
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? trimNumber(value, decimals);

  const apply = (next: number) => {
    const clamped = clamp(Number(next.toFixed(decimals)), min, max);
    onChange(clamped);
  };

  return (
    <View style={style}>
      {label && (
        <AppText variant="overline" tone="muted" uppercase style={styles.fieldLabel}>
          {label}
        </AppText>
      )}
      <View style={styles.stepperRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label ?? 'value'}`}
          onPress={() => {
            tapLight();
            apply(value - step);
          }}
          style={styles.stepperButton}
        >
          <AppText variant="h3" tone="accent">
            −
          </AppText>
        </Pressable>

        <View style={styles.stepperValue}>
          <TextInput
            value={text}
            onChangeText={setDraft}
            onFocus={() => setDraft(trimNumber(value, decimals))}
            onBlur={() => {
              const parsed = parseNumber(text);
              if (parsed != null) apply(parsed);
              // Dropping the draft falls back to the derived display, which
              // discards unparseable input rather than leaving it on screen.
              setDraft(null);
            }}
            keyboardType={decimals > 0 ? 'decimal-pad' : 'number-pad'}
            selectTextOnFocus
            style={styles.stepperInput}
            accessibilityLabel={label}
          />
          {suffix && (
            <AppText variant="small" tone="faint" style={styles.stepperSuffix}>
              {suffix}
            </AppText>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label ?? 'value'}`}
          onPress={() => {
            tapLight();
            apply(value + step);
          }}
          style={styles.stepperButton}
        >
          <AppText variant="h3" tone="accent">
            +
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Chip                                                                */
/* ------------------------------------------------------------------ */

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Override the selected tint, used for per-muscle-group colours. */
  color?: string;
  icon?: ReactNode;
  size?: 'sm' | 'md';
  disabled?: boolean;
  style?: ViewStyle;
}

export function Chip({
  label,
  selected = false,
  onPress,
  color,
  icon,
  size = 'md',
  disabled = false,
  style,
}: ChipProps) {
  const tint = color ?? palette.accent;
  const body = (
    <View
      style={[
        styles.chip,
        size === 'sm' && styles.chipSmall,
        selected && { backgroundColor: withAlpha(tint, 0.16), borderColor: withAlpha(tint, 0.55) },
        disabled && styles.chipDisabled,
        style,
      ]}
    >
      {icon}
      <AppText
        variant={size === 'sm' ? 'caption' : 'small'}
        style={{ color: selected ? tint : palette.textMuted }}
      >
        {label}
      </AppText>
    </View>
  );

  if (!onPress) return body;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        tapLight();
        onPress();
      }}
    >
      {body}
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented control                                                   */
/* ------------------------------------------------------------------ */

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.segmented, style]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            onPress={() => {
              if (selected) return;
              tapLight();
              onChange(option.value);
            }}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <AppText variant="small" tone={selected ? 'onAccent' : 'muted'}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Switch row                                                          */
/* ------------------------------------------------------------------ */

export function ToggleRow({
  label,
  description,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      accessibilityHint={description}
      disabled={disabled}
      onPress={() => {
        tapLight();
        onChange(!value);
      }}
      style={[styles.toggleRow, disabled && styles.chipDisabled]}
    >
      <View style={styles.toggleText}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description && (
          <AppText variant="caption" tone="faint" style={styles.toggleDescription}>
            {description}
          </AppText>
        )}
      </View>
      <View style={[styles.track, value && styles.trackOn]}>
        <View style={[styles.thumb, value && styles.thumbOn]} />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */

/** Apply an alpha channel to a 6-digit hex colour. */
export function withAlpha(hex: string, alpha: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const styles = StyleSheet.create({
  fieldLabel: { marginBottom: spacing.xs },
  fieldHint: { marginTop: spacing.xs },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  inputShellFocused: { borderColor: palette.accent },
  inputShellError: { borderColor: palette.danger },
  input: {
    flex: 1,
    color: palette.text,
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: spacing.md,
  },
  suffix: { marginLeft: spacing.sm },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    overflow: 'hidden',
  },
  stepperButton: {
    width: 52,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceHigh,
  },
  stepperValue: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  stepperInput: {
    color: palette.text,
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    minWidth: 64,
    paddingVertical: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  stepperSuffix: { paddingBottom: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  chipSmall: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  chipDisabled: { opacity: 0.4 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: palette.surfaceRaised,
    borderRadius: radius.pill,
    padding: 3,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  segmentSelected: { backgroundColor: palette.accent },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    gap: spacing.lg,
  },
  toggleText: { flex: 1 },
  toggleDescription: { marginTop: 2 },
  track: {
    width: 50,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  trackOn: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.textFaint,
  },
  thumbOn: { backgroundColor: palette.accent, alignSelf: 'flex-end' },
});
