/**
 * Buttons.
 *
 * All variants share one press behaviour: a subtle scale-down driven by
 * Reanimated plus a light haptic tick, so every tap in the app feels the same.
 */

import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, palette, radius, shadow, spacing } from '@/constants/theme';
import { AppText, type TextTone } from './Text';
import { tapLight } from '@/utils/haptics';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Rendered before the label. */
  icon?: ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
  /** Suppress the haptic tick, for buttons pressed in rapid succession. */
  silent?: boolean;
  accessibilityHint?: string;
}

const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 48, lg: 56 };
const PADDING: Record<ButtonSize, number> = { sm: spacing.md, md: spacing.xl, lg: spacing.xxl };

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  icon,
  fullWidth = false,
  style,
  silent = false,
  accessibilityHint,
}: ButtonProps) {
  const scale = useSharedValue(1);
  const inactive = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const handlePressIn = () => {
    scale.value = withTiming(0.97, { duration: motion.instant });
  };
  const handlePressOut = () => {
    scale.value = withTiming(1, { duration: motion.fast });
  };
  const handlePress = () => {
    if (inactive) return;
    if (!silent) tapLight();
    onPress();
  };

  const textTone: TextTone =
    variant === 'primary' ? 'onAccent' : variant === 'gold' ? 'onAccent' : variant === 'danger' ? 'danger' : 'default';

  const content = (
    <View style={styles.content}>
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' || variant === 'gold' ? palette.onAccent : palette.text}
        />
      ) : (
        <>
          {icon}
          <AppText
            variant={size === 'sm' ? 'small' : 'bodyStrong'}
            tone={textTone}
            style={styles.label}
          >
            {label}
          </AppText>
        </>
      )}
    </View>
  );

  return (
    <Animated.View style={[fullWidth && styles.fullWidth, animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive, busy: loading }}
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={inactive}
        style={[
          styles.base,
          { height: HEIGHT[size], paddingHorizontal: PADDING[size] },
          variant === 'secondary' && styles.secondary,
          variant === 'ghost' && styles.ghost,
          variant === 'danger' && styles.danger,
          inactive && styles.inactive,
        ]}
      >
        {variant === 'primary' && !inactive && (
          <LinearGradient
            colors={[palette.accent, palette.accentPressed]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        {variant === 'gold' && !inactive && (
          <LinearGradient
            colors={[palette.gold, palette.goldPressed]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        {variant === 'primary' && inactive && <View style={styles.disabledFill} />}
        {variant === 'gold' && inactive && <View style={styles.disabledFill} />}
        {content}
      </Pressable>
    </Animated.View>
  );
}

/**
 * Icon-only pressable. `label` is used as the accessibility label since there
 * is no visible text.
 */
export function IconButton({
  icon,
  onPress,
  label,
  tone = 'default',
  size = 44,
  disabled = false,
  style,
}: {
  icon: ReactNode;
  onPress: () => void;
  label: string;
  tone?: 'default' | 'accent' | 'danger' | 'transparent';
  size?: number;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          if (disabled) return;
          tapLight();
          onPress();
        }}
        onPressIn={() => {
          scale.value = withTiming(0.92, { duration: motion.instant });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: motion.fast });
        }}
        style={[
          styles.iconButton,
          { width: size, height: size, borderRadius: size / 2 },
          tone === 'accent' && styles.iconAccent,
          tone === 'danger' && styles.iconDanger,
          tone === 'transparent' && styles.iconTransparent,
          disabled && styles.inactive,
        ]}
      >
        {icon}
      </Pressable>
    </Animated.View>
  );
}

/** Pressable card wrapper with the same press feel as the buttons. */
export function PressableCard({
  children,
  onPress,
  disabled = false,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          if (disabled) return;
          tapLight();
          onPress();
        }}
        onPressIn={() => {
          scale.value = withTiming(0.985, { duration: motion.instant });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: motion.fast });
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'transparent',
    ...shadow.card,
  },
  fullWidth: { width: '100%' },
  content: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { letterSpacing: 0.2 },
  secondary: {
    backgroundColor: palette.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
  },
  ghost: { backgroundColor: 'transparent', elevation: 0 },
  danger: {
    backgroundColor: palette.dangerSoft,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(255,95,109,0.4)',
  },
  inactive: { opacity: 0.45 },
  disabledFill: { ...StyleSheet.absoluteFill, backgroundColor: palette.surfaceHigh },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
  },
  iconAccent: { backgroundColor: palette.accentSoft, borderColor: 'rgba(200,255,60,0.4)' },
  iconDanger: { backgroundColor: palette.dangerSoft, borderColor: 'rgba(255,95,109,0.4)' },
  iconTransparent: { backgroundColor: 'transparent', borderColor: 'transparent' },
});
