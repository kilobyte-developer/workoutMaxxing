/**
 * Typography primitive.
 *
 * Every piece of text in the app goes through this component so the type scale,
 * the registered font families and the colour tokens stay in one place. Numeric
 * variants enable tabular figures so live-updating values (timers, weights,
 * volume) do not shift width as the digits change.
 *
 * Note that no variant sets `fontWeight` — see the scale in `constants/theme`
 * for why weight is carried by the family name instead.
 */

import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { palette, type TypeVariant, type as typeScale } from '@/constants/theme';

export type TextTone =
  | 'default'
  | 'muted'
  | 'faint'
  | 'accent'
  | 'gold'
  | 'success'
  | 'danger'
  | 'warning'
  | 'onAccent';

const TONE_COLORS: Record<TextTone, string> = {
  default: palette.text,
  muted: palette.textMuted,
  faint: palette.textFaint,
  accent: palette.accent,
  gold: palette.gold,
  success: palette.success,
  danger: palette.danger,
  warning: palette.warning,
  onAccent: palette.onAccent,
};

const NUMERIC_VARIANTS = new Set<TypeVariant>([
  'display',
  'readout',
  'statLarge',
  'stat',
  'statSmall',
]);

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  /** Force tabular figures on a non-numeric variant. */
  numeric?: boolean;
  center?: boolean;
  uppercase?: boolean;
}

export function AppText({
  variant = 'body',
  tone = 'default',
  numeric,
  center,
  uppercase,
  style,
  children,
  ...rest
}: AppTextProps) {
  const scale = typeScale[variant] as TextStyle;
  const useTabular = numeric ?? NUMERIC_VARIANTS.has(variant);

  return (
    <RNText
      {...rest}
      style={[
        scale,
        { color: TONE_COLORS[tone] },
        useTabular && styles.tabular,
        center && styles.center,
        uppercase && styles.uppercase,
        style,
      ]}
    >
      {children}
    </RNText>
  );
}

const styles = StyleSheet.create({
  // Keeps digit columns aligned while a timer counts down.
  tabular: { fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  uppercase: { textTransform: 'uppercase' },
});
