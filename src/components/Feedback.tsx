/**
 * Informational components: stat tiles, section headers, empty states, badges,
 * progress rings and loading placeholders.
 *
 * The empty states carry real guidance rather than decorative text, because a
 * first-time user sees almost nothing but empty states.
 */

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { control, motion, palette, radius, spacing } from '@/constants/theme';
import { AppText, type TextTone } from './Text';
import { Button } from './Button';
import { Card, Row } from './Surface';
import { withAlpha } from './Inputs';
import { Icon } from './Icon';
import type { RecoveryLabel, SyncStatus } from '@/types';
import { RECOVERY_LABEL_SHORT } from '@/utils/fatigue';
import { describeStatus } from '@/database/sync/syncEngine';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/* ------------------------------------------------------------------ */
/* Stat tile                                                           */
/* ------------------------------------------------------------------ */

export interface StatTileProps {
  label: string;
  value: string;
  /** Secondary line under the value: a delta, a unit note, a date. */
  detail?: string;
  tone?: TextTone;
  icon?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /**
   * Direction of travel for `detail`, when the value is a trend. Colours the
   * detail line and prefixes an arrow — `'flat'` leaves it neutral.
   */
  trend?: 'up' | 'down' | 'flat';
  /** Lift the tile onto the accent tone. Use for one tile per screen at most. */
  emphasis?: boolean;
  style?: ViewStyle;
}

export function StatTile({
  label,
  value,
  detail,
  tone = 'default',
  icon,
  size = 'md',
  trend,
  emphasis = false,
  style,
}: StatTileProps) {
  const detailTone: TextTone =
    trend === 'up' ? 'success' : trend === 'down' ? 'warning' : 'faint';

  return (
    <Card tone={emphasis ? 'accent' : 'raised'} style={[styles.statTile, style]}>
      {/*
        A tighter gap than the usual `sm`: two tiles side by side on a 360dp
        screen leave the label about 102dp once the card padding and the
        trailing icon are taken out, and "WEEKLY VOLUME" sets wider than that.
        The four dp recovered here, plus the tile's narrower horizontal
        padding, are what keep these labels off the ellipsis.
      */}
      <Row justify="space-between" align="center" gap={spacing.xs}>
        <AppText variant="overline" tone="muted" uppercase style={styles.statLabel} numberOfLines={1}>
          {label}
        </AppText>
        {icon}
      </Row>
      <AppText
        variant={size === 'lg' ? 'statLarge' : size === 'sm' ? 'statSmall' : 'stat'}
        tone={emphasis && tone === 'default' ? 'accent' : tone}
        numberOfLines={1}
        // Shrink rather than wrap: a long value should never change the tile's
        // height and break alignment with the tile beside it.
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {value}
      </AppText>
      {detail && (
        <AppText variant="caption" tone={detailTone} style={styles.statDetail} numberOfLines={2}>
          {trend === 'up' ? '↑ ' : trend === 'down' ? '↓ ' : ''}
          {detail}
        </AppText>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Section header                                                      */
/* ------------------------------------------------------------------ */

export function SectionHeader({
  title,
  subtitle,
  /** Small all-caps line above the title, for sections that need a category. */
  overline,
  action,
  style,
}: {
  title: string;
  subtitle?: string;
  overline?: string;
  action?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.sectionText}>
        {overline && (
          <AppText variant="overline" tone="accent" uppercase style={styles.sectionOverline}>
            {overline}
          </AppText>
        )}
        <AppText variant="h3">{title}</AppText>
        {subtitle && (
          <AppText variant="small" tone="muted" style={styles.sectionSubtitle}>
            {subtitle}
          </AppText>
        )}
      </View>
      {action}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Empty state                                                         */
/* ------------------------------------------------------------------ */

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
  icon,
  compact = false,
  style,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  compact?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Card tone="default" style={[compact ? styles.emptyCompact : styles.empty, style]}>
      {icon && <View style={[styles.emptyIcon, compact && styles.emptyIconCompact]}>{icon}</View>}
      <AppText variant={compact ? 'bodyStrong' : 'h3'} center>
        {title}
      </AppText>
      <AppText variant="small" tone="muted" center style={styles.emptyMessage}>
        {message}
      </AppText>
      {actionLabel && onAction && (
        <Button label={actionLabel} onPress={onAction} variant="primary" size="sm" style={styles.emptyAction} />
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Badges                                                              */
/* ------------------------------------------------------------------ */

export type BadgeTone = 'neutral' | 'accent' | 'gold' | 'success' | 'warning' | 'danger' | 'info';

const BADGE_COLORS: Record<BadgeTone, { bg: string; border: string; text: string }> = {
  neutral: { bg: palette.surfaceHigh, border: palette.border, text: palette.textMuted },
  accent: { bg: palette.accentSoft, border: palette.accentBorder, text: palette.accent },
  gold: { bg: palette.goldSoft, border: palette.goldBorder, text: palette.gold },
  success: { bg: palette.successSoft, border: palette.successBorder, text: palette.success },
  warning: { bg: palette.warningSoft, border: palette.warningBorder, text: palette.warning },
  danger: { bg: palette.dangerSoft, border: palette.dangerBorder, text: palette.danger },
  info: { bg: palette.infoSoft, border: palette.infoBorder, text: palette.info },
};

export function Badge({
  label,
  tone = 'neutral',
  /** Draw a filled dot in the tone's colour before the label. */
  dot = false,
  style,
}: {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  style?: ViewStyle;
}) {
  const colors = BADGE_COLORS[tone];
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colors.bg, borderColor: colors.border },
        style,
      ]}
    >
      {dot && <View style={[styles.badgeDot, { backgroundColor: colors.text }]} />}
      <AppText variant="caption" style={{ color: colors.text }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const RECOVERY_TONE: Record<RecoveryLabel, BadgeTone> = {
  well_recovered: 'success',
  moderate_fatigue: 'warning',
  recovery_may_be_insufficient: 'danger',
};

export function RecoveryBadge({ label }: { label: RecoveryLabel }) {
  return <Badge label={RECOVERY_LABEL_SHORT[label]} tone={RECOVERY_TONE[label]} dot />;
}

const SYNC_TONE: Record<SyncStatus['kind'], BadgeTone> = {
  synced: 'success',
  offline: 'neutral',
  pending: 'info',
  syncing: 'info',
  failed: 'danger',
};

/** The offline/synchronisation indicator. */
export function SyncBadge({ status }: { status: SyncStatus }) {
  const { label } = describeStatus(status);
  return <Badge label={label} tone={SYNC_TONE[status.kind]} dot />;
}

/* ------------------------------------------------------------------ */
/* Progress ring                                                       */
/* ------------------------------------------------------------------ */

export function ProgressRing({
  progress,
  size = 76,
  thickness = 8,
  label,
  sublabel,
  color = palette.accent,
  /**
   * Animate from empty on mount and between values. Off for rings that update
   * every second — a rest timer redraws often enough already.
   */
  animate = true,
}: {
  /** 0..1. Values outside the range are clamped. */
  progress: number;
  size?: number;
  thickness?: number;
  label?: string;
  sublabel?: string;
  color?: string;
  animate?: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const radiusValue = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radiusValue;

  // Driven on the UI thread so the sweep stays smooth while the screen is still
  // resolving its data.
  const sweep = useSharedValue(animate ? 0 : clamped);

  useEffect(() => {
    sweep.value = animate
      ? withTiming(clamped, { duration: motion.slow, easing: Easing.out(Easing.cubic) })
      : clamped;
  }, [clamped, animate, sweep]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - sweep.value),
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="wm-ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor={withAlpha(color, 0.6)} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radiusValue}
          stroke={palette.surfaceHigh}
          strokeWidth={thickness}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radiusValue}
          stroke="url(#wm-ring)"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          fill="none"
          // Start the arc at 12 o'clock instead of 3 o'clock.
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {(label || sublabel) && (
        <View style={styles.ringCentre} pointerEvents="none">
          {label && (
            <AppText variant="statSmall" numeric>
              {label}
            </AppText>
          )}
          {sublabel && (
            <AppText variant="caption" tone="faint">
              {sublabel}
            </AppText>
          )}
        </View>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Linear progress                                                      */
/* ------------------------------------------------------------------ */

/** Slim determinate bar, for places a ring would be too heavy. */
export function ProgressBar({
  progress,
  color = palette.accent,
  height = 6,
  style,
}: {
  progress: number;
  color?: string;
  height?: number;
  style?: ViewStyle;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const width = useSharedValue(0);

  useEffect(() => {
    width.value = withTiming(clamped, { duration: motion.slow, easing: Easing.out(Easing.cubic) });
  }, [clamped, width]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));

  return (
    <View style={[styles.progressTrack, { height, borderRadius: height / 2 }, style]}>
      <Animated.View
        style={[
          { backgroundColor: color, height, borderRadius: height / 2 },
          fillStyle,
        ]}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Metric row                                                           */
/* ------------------------------------------------------------------ */

/**
 * Icon + value + label, laid out vertically. Used in a row of three or four
 * inside hero cards, where full stat tiles would be too heavy.
 */
export function HeroMetric({
  icon,
  value,
  label,
  tone = 'default',
}: {
  icon: ReactNode;
  value: string;
  label: string;
  tone?: TextTone;
}) {
  return (
    <View style={styles.heroMetric}>
      <Row gap={spacing.xs} align="center">
        {icon}
        <AppText variant="statSmall" tone={tone} numeric numberOfLines={1}>
          {value}
        </AppText>
      </Row>
      <AppText variant="caption" tone="faint" uppercase numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

export function Loading({ message, style }: { message?: string; style?: ViewStyle }) {
  return (
    <View style={[styles.loading, style]}>
      <ActivityIndicator color={palette.accent} />
      {message && (
        <AppText variant="small" tone="muted" style={styles.loadingText}>
          {message}
        </AppText>
      )}
    </View>
  );
}

/**
 * Grey block used while a card's data is still resolving.
 *
 * Breathes rather than sitting flat, so a slow query reads as "working" instead
 * of "stuck", without the distraction of a sweeping shimmer.
 */
export function Skeleton({
  height = 16,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | `${number}%`;
  style?: ViewStyle;
}) {
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(0.8, { duration: 850, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [pulse]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View style={[styles.skeleton, { height, width }, pulseStyle, style]} />
  );
}

/** A labelled key/value row, used throughout summaries and reports. */
export function DetailRow({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: TextTone;
}) {
  return (
    <View style={styles.detailRow}>
      <AppText variant="small" tone="muted" style={styles.detailLabel} numberOfLines={2}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" tone={tone} numeric>
        {value}
      </AppText>
    </View>
  );
}

/**
 * A full-width inline notice. One shape for every "heads up" in the app, so a
 * warning on the planner looks the same as one in the workout.
 */
export function Notice({
  message,
  tone = 'info',
  title,
  icon,
  style,
}: {
  message: string;
  tone?: 'info' | 'warning' | 'danger' | 'accent';
  title?: string;
  icon?: ReactNode;
  style?: ViewStyle;
}) {
  const iconColor =
    tone === 'warning'
      ? palette.warning
      : tone === 'danger'
        ? palette.danger
        : tone === 'accent'
          ? palette.accent
          : palette.info;

  return (
    <Card tone={tone === 'info' ? 'raised' : tone === 'accent' ? 'accent' : tone} style={style}>
      <Row gap={spacing.md} align="flex-start">
        {icon ?? <Icon name="info" size={control.iconSm} color={iconColor} />}
        <View style={styles.noticeText}>
          {title && <AppText variant="bodyStrong">{title}</AppText>}
          <AppText variant="small" tone="muted">
            {message}
          </AppText>
        </View>
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  statTile: {
    gap: spacing.xs,
    minWidth: 0,
    flex: 1,
    // `flex` only sizes the main axis. Without this, two tiles in a `Row` —
    // which centres by default — take different heights the moment one
    // tile's detail line wraps and the other's does not, and their top edges
    // stop lining up. Measured at 7.5dp apart on Progress before this.
    alignSelf: 'stretch',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  statLabel: { flex: 1 },
  statDetail: { marginTop: 2 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sectionText: { flex: 1 },
  sectionOverline: { marginBottom: 3 },
  sectionSubtitle: { marginTop: 2 },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.xs },
  emptyCompact: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  emptyIcon: {
    marginBottom: spacing.md,
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCompact: { width: 42, height: 42, marginBottom: spacing.sm },
  emptyMessage: { marginTop: spacing.xs, maxWidth: 300 },
  emptyAction: { marginTop: spacing.lg },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignSelf: 'flex-start',
  },
  badgeDot: { width: 5, height: 5, borderRadius: 2.5 },
  ringCentre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { width: '100%', backgroundColor: palette.surfaceHigh, overflow: 'hidden' },
  heroMetric: { gap: 2, minWidth: 0, flex: 1 },
  loading: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md, flex: 1 },
  loadingText: { marginTop: spacing.sm },
  skeleton: { backgroundColor: palette.surfaceHigh, borderRadius: radius.sm },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    gap: spacing.lg,
  },
  detailLabel: { flex: 1 },
  noticeText: { flex: 1, gap: 2 },
});
