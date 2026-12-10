/**
 * Informational components: stat tiles, section headers, empty states, badges,
 * progress rings and loading placeholders.
 *
 * The empty states carry real guidance rather than decorative text, because a
 * first-time user sees almost nothing but empty states.
 */

import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText, type TextTone } from './Text';
import { Button } from './Button';
import { Card, Row } from './Surface';
import { withAlpha } from './Inputs';
import type { RecoveryLabel, SyncStatus } from '@/types';
import { RECOVERY_LABEL_SHORT } from '@/utils/fatigue';
import { describeStatus } from '@/database/sync/syncEngine';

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
  style?: ViewStyle;
}

export function StatTile({
  label,
  value,
  detail,
  tone = 'default',
  icon,
  size = 'md',
  style,
}: StatTileProps) {
  return (
    <Card tone="raised" style={[styles.statTile, style]}>
      <Row justify="space-between" align="flex-start">
        <AppText variant="overline" tone="muted" uppercase style={styles.statLabel}>
          {label}
        </AppText>
        {icon}
      </Row>
      <AppText variant={size === 'lg' ? 'statLarge' : size === 'sm' ? 'statSmall' : 'stat'} tone={tone}>
        {value}
      </AppText>
      {detail && (
        <AppText variant="caption" tone="faint" style={styles.statDetail}>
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
  action,
  style,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.sectionText}>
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
      {icon && <View style={styles.emptyIcon}>{icon}</View>}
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
  accent: { bg: palette.accentSoft, border: withAlpha(palette.accent, 0.5), text: palette.accent },
  gold: { bg: palette.goldSoft, border: withAlpha(palette.gold, 0.5), text: palette.gold },
  success: { bg: palette.successSoft, border: withAlpha(palette.success, 0.5), text: palette.success },
  warning: { bg: palette.warningSoft, border: withAlpha(palette.warning, 0.5), text: palette.warning },
  danger: { bg: palette.dangerSoft, border: withAlpha(palette.danger, 0.5), text: palette.danger },
  info: { bg: palette.infoSoft, border: withAlpha(palette.info, 0.5), text: palette.info },
};

export function Badge({
  label,
  tone = 'neutral',
  style,
}: {
  label: string;
  tone?: BadgeTone;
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
      <AppText variant="caption" style={{ color: colors.text }}>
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
  return <Badge label={RECOVERY_LABEL_SHORT[label]} tone={RECOVERY_TONE[label]} />;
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
  return <Badge label={label} tone={SYNC_TONE[status.kind]} />;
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
}: {
  /** 0..1. Values outside the range are clamped. */
  progress: number;
  size?: number;
  thickness?: number;
  label?: string;
  sublabel?: string;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const radiusValue = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radiusValue;
  const dashOffset = circumference * (1 - clamped);

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="wm-ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor={withAlpha(color, 0.65)} />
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
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radiusValue}
          stroke="url(#wm-ring)"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={dashOffset}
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

/** Grey block used while a card's data is still resolving. */
export function Skeleton({ height = 16, width = '100%', style }: { height?: number; width?: number | `${number}%`; style?: ViewStyle }) {
  return <View style={[styles.skeleton, { height, width }, style]} />;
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
      <AppText variant="small" tone="muted">
        {label}
      </AppText>
      <AppText variant="bodyStrong" tone={tone} numeric>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  statTile: { gap: spacing.xs, minWidth: 0, flex: 1 },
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
  sectionSubtitle: { marginTop: 2 },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.xs },
  emptyCompact: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  emptyIcon: { marginBottom: spacing.sm },
  emptyMessage: { marginTop: spacing.xs, maxWidth: 300 },
  emptyAction: { marginTop: spacing.lg },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignSelf: 'flex-start',
  },
  ringCentre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  loading: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md },
  loadingText: { marginTop: spacing.sm },
  skeleton: { backgroundColor: palette.surfaceHigh, borderRadius: radius.sm, opacity: 0.6 },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    gap: spacing.lg,
  },
});
