/**
 * Form controls: text fields, numeric steppers, chips and segmented controls.
 *
 * The numeric stepper is the primary way weights and reps are entered during a
 * workout, so it is built for one-handed use: large tap targets, a value that
 * is directly editable, and increments chosen per equipment type.
 */

import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { control, font, motion, palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Icon } from './Icon';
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

/** Font size for a stepper value `length` characters long. */
export function stepperFontSize(length: number): number {
  // Sized so the number and a short suffix fit ~68dp; digits run ~0.56em.
  if (length <= 2) return 30;
  if (length === 3) return 24;
  if (length === 4) return 20;
  if (length === 5) return 17;
  return 14;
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
  // Half-width steppers leave the number about 70dp between the buttons.
  // Longer numbers (102.5, 143.3) step down in size rather than sliding
  // under the minus button.
  const fontSize = stepperFontSize(text.length);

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
          hitSlop={6}
        >
          <Icon name="minus" size={control.iconMd} color={palette.accent} strokeWidth={2.4} />
        </Pressable>

        <View style={styles.stepperValue}>
          <TextInput
            value={text}
            onChangeText={(next) => {
              setDraft(next);
              // Commit as the user types, not only on blur. Screens that keep
              // the keyboard up (`keyboardShouldPersistTaps="handled"`) deliver
              // a tap on "Log set" or "Save" while this field still has focus,
              // and that tap must save the number on screen, not the last one.
              const parsed = parseNumber(next);
              if (parsed != null) apply(parsed);
            }}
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
            style={[styles.stepperInput, { fontSize }]}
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
          hitSlop={6}
        >
          <Icon name="plus" size={control.iconMd} color={palette.accent} strokeWidth={2.4} />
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
      // A chip stands 36dp tall at `md` and 28dp at `sm`; the muscle-group
      // chips are the primary interaction on the planner, so the hit area is
      // padded out to Android's 48dp minimum without changing the shape.
      hitSlop={size === 'sm' ? 10 : 6}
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

/** Inner padding of the track, needed to place the sliding pill. */
const SEGMENT_INSET = 3;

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
  // Measured so the selected pill can slide between positions the way the tab
  // bar's capsule does, rather than cutting from one segment to the next —
  // the same affordance should not have two different motion answers.
  const [trackWidth, setTrackWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const segmentWidth = trackWidth > 0 ? trackWidth / options.length : 0;

  const slide = useSharedValue(0);
  const lastWidth = useRef(0);

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const target = index * segmentWidth;
    const resized = lastWidth.current !== segmentWidth;
    lastWidth.current = segmentWidth;
    // Snap on first measurement and on resize; animate only real changes.
    slide.value = resized
      ? target
      : withTiming(target, { duration: motion.normal, easing: Easing.out(Easing.cubic) });
  }, [index, segmentWidth, slide]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }] }));

  return (
    <View
      style={[styles.segmented, style]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width - SEGMENT_INSET * 2)}
    >
      {segmentWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.segmentPill, { width: segmentWidth }, pillStyle]}
        />
      )}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            // The segment itself stands 40dp; the extra 4dp top and bottom
            // takes the target to Android's 48dp minimum. Vertical only —
            // widening it sideways would overlap the neighbouring segment.
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => {
              if (selected) return;
              tapLight();
              onChange(option.value);
            }}
            style={styles.segment}
          >
            <AppText
              variant="small"
              tone={selected ? 'onAccent' : 'muted'}
              numberOfLines={1}
              // Five options on a 360dp screen give each segment about 64dp.
              // Shrinking a long label slightly is better than eliding it,
              // and it is what keeps the control intact at larger font scales.
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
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
    fontFamily: font.bodyMedium,
    fontSize: 15,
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
    width: 44,
    height: 64,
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
    fontFamily: font.displayBold,
    fontSize: 30,
    letterSpacing: -1,
    textAlign: 'center',
    // Wide enough to tap when empty; anything more overflows half-width rows.
    minWidth: 28,
    // Android pads a TextInput ~5dp a side, which half-width rows cannot spare.
    paddingHorizontal: 0,
    paddingVertical: spacing.sm,
    // Tabular so tapping from 9 to 10 does not shift the +/- buttons.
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
    padding: SEGMENT_INSET,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // Brings the control to 48dp overall, Android's touch minimum — the
    // segments were a 34dp target before.
    minHeight: control.touchMin - SEGMENT_INSET * 2 - 2,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
  },
  // Sits behind the labels and slides, rather than each segment switching its
  // own background on and off.
  segmentPill: {
    position: 'absolute',
    top: SEGMENT_INSET,
    bottom: SEGMENT_INSET,
    left: SEGMENT_INSET,
    borderRadius: radius.pill,
    backgroundColor: palette.accent,
  },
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
