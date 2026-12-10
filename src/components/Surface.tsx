/**
 * Layout surfaces: the screen frame, cards and dividers.
 *
 * `Screen` owns the dark background, the Android status-bar inset and the
 * bottom inset for the floating tab bar, so no screen has to recompute them.
 */

import type { ReactNode } from 'react';
import {
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette, radius, shadow, spacing } from '@/constants/theme';

/** Height reserved for the floating tab bar plus its bottom margin. */
export const TAB_BAR_CLEARANCE = 92;

export interface ScreenProps extends ViewProps {
  children: ReactNode;
  /** Add bottom padding so content clears the floating tab bar. */
  withTabBar?: boolean;
  /** Apply the top safe-area inset. Off for screens with their own header. */
  withTopInset?: boolean;
  /** Paint the ambient accent glow behind the top of the screen. */
  glow?: boolean;
}

export function Screen({
  children,
  withTabBar = false,
  withTopInset = true,
  glow = false,
  style,
  ...rest
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      {...rest}
      style={[
        styles.screen,
        {
          paddingTop: withTopInset ? insets.top : 0,
          paddingBottom: withTabBar ? 0 : insets.bottom,
        },
        style,
      ]}
    >
      {glow && (
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(200,255,60,0.10)', 'rgba(200,255,60,0.02)', 'transparent']}
          style={styles.glow}
        />
      )}
      {children}
    </View>
  );
}

export interface ScreenScrollProps extends ScrollViewProps {
  children: ReactNode;
  withTabBar?: boolean;
}

/** Scrolling body with consistent horizontal gutters. */
export function ScreenScroll({
  children,
  withTabBar = false,
  contentContainerStyle,
  ...rest
}: ScreenScrollProps) {
  return (
    <ScrollView
      {...rest}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.scrollContent,
        withTabBar && { paddingBottom: TAB_BAR_CLEARANCE + spacing.xl },
        contentContainerStyle,
      ]}
    >
      {children}
    </ScrollView>
  );
}

export type CardTone = 'default' | 'raised' | 'accent' | 'gold' | 'danger' | 'flat';

export interface CardProps extends ViewProps {
  children: ReactNode;
  tone?: CardTone;
  padded?: boolean;
}

const TONE_STYLE: Record<CardTone, ViewStyle> = {
  default: { backgroundColor: palette.surface, borderColor: palette.border },
  raised: { backgroundColor: palette.surfaceRaised, borderColor: palette.borderStrong },
  accent: { backgroundColor: palette.accentSoft, borderColor: 'rgba(200,255,60,0.35)' },
  gold: { backgroundColor: palette.goldSoft, borderColor: 'rgba(255,154,60,0.38)' },
  danger: { backgroundColor: palette.dangerSoft, borderColor: 'rgba(255,95,109,0.38)' },
  flat: { backgroundColor: 'transparent', borderColor: 'transparent' },
};

export function Card({ children, tone = 'default', padded = true, style, ...rest }: CardProps) {
  return (
    <View
      {...rest}
      style={[
        styles.card,
        TONE_STYLE[tone],
        tone !== 'flat' && shadow.card,
        padded && styles.cardPadded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ style, ...rest }: ViewProps) {
  return <View {...rest} style={[styles.divider, style]} />;
}

/** Fixed-gap vertical spacer, for places where margins would fight. */
export function Gap({ size = spacing.lg }: { size?: number }) {
  return <View style={{ height: size }} />;
}

/** Simple horizontal row with a configurable gap. */
export function Row({
  children,
  gap = spacing.sm,
  align = 'center',
  justify = 'flex-start',
  wrap = false,
  style,
  ...rest
}: ViewProps & {
  children: ReactNode;
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
}) {
  return (
    <View
      {...rest}
      style={[
        {
          flexDirection: 'row',
          alignItems: align,
          justifyContent: justify,
          flexWrap: wrap ? 'wrap' : 'nowrap',
          gap,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.base,
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 260,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
  },
  cardPadded: {
    padding: spacing.lg,
  },
  divider: {
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: palette.border,
    width: '100%',
  },
});
