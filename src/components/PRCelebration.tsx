/**
 * Personal-record celebration.
 *
 * Shown only when `detectPRs` found a genuine record at the moment a set was
 * logged. Records arriving later from a sync pull never reach this component,
 * so a set that uploads hours after the fact cannot re-trigger the animation.
 */

import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Path, RadialGradient, Stop, Circle } from 'react-native-svg';
import type { PRDetection, WeightUnit } from '@/types';
import { motion, palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Button } from './Button';
import { Badge } from './Feedback';
import { Row } from './Surface';
import { prDisplayUnit, prDisplayValue, prKindLabel } from '@/utils/pr';
import { celebrate } from '@/utils/haptics';
import { formatWeight, trimNumber } from '@/utils/format';

export interface PRCelebrationProps {
  visible: boolean;
  detections: PRDetection[];
  exerciseName: string;
  /** Display unit for weights. Records are stored in kg. */
  unit?: WeightUnit;
  onDismiss: () => void;
}

export function PRCelebration({
  visible,
  detections,
  exerciseName,
  unit = 'kg',
  onDismiss,
}: PRCelebrationProps) {
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);
  const glow = useSharedValue(0.6);
  const lift = useSharedValue(24);

  useEffect(() => {
    if (!visible) {
      scale.value = 0.6;
      opacity.value = 0;
      lift.value = 24;
      return;
    }

    celebrate();
    opacity.value = withTiming(1, { duration: motion.fast });
    scale.value = withSequence(
      withSpring(1.06, { damping: 9, stiffness: 160 }),
      withSpring(1, { damping: 14, stiffness: 180 }),
    );
    lift.value = withSpring(0, { damping: 16, stiffness: 150 });
    glow.value = withDelay(
      120,
      withRepeat(
        withTiming(1, { duration: motion.celebrate, easing: Easing.inOut(Easing.quad) }),
        // Three breaths, then it rests. An indefinite pulse behind a dialog the
        // user has to dismiss turns a reward into a distraction.
        3,
        true,
      ),
    );
  }, [visible, scale, opacity, glow, lift]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { translateY: lift.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + glow.value * 0.45,
    transform: [{ scale: 0.9 + glow.value * 0.25 }],
  }));

  const headline = detections[0];

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={StyleSheet.absoluteFill}
          onPress={onDismiss}
        />

        <Animated.View style={[styles.glowLayer, glowStyle]} pointerEvents="none">
          <Svg width={320} height={320}>
            <Defs>
              <RadialGradient id="wm-pr-glow" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0" stopColor={palette.gold} stopOpacity="0.5" />
                <Stop offset="0.6" stopColor={palette.gold} stopOpacity="0.12" />
                <Stop offset="1" stopColor={palette.gold} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={160} cy={160} r={160} fill="url(#wm-pr-glow)" />
          </Svg>
        </Animated.View>

        <Animated.View style={[styles.card, cardStyle]}>
          <View style={styles.trophy}>
            <Svg width={44} height={44} viewBox="0 0 24 24">
              {/* Simple medal glyph: avoids pulling in an icon font. */}
              <Path
                d="M12 2.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 15.8l-5.2 2.7 1-5.8L3.5 8.6l5.9-.8z"
                fill={palette.gold}
              />
            </Svg>
          </View>

          <AppText variant="overline" tone="gold" uppercase center>
            New personal record
          </AppText>
          <AppText variant="h1" center style={styles.headline}>
            NEW PR!
          </AppText>
          <AppText variant="body" tone="muted" center>
            {headline?.previousValue == null
              ? `Your first recorded ${exerciseName.toLowerCase()} best.`
              : `You just beat your previous ${exerciseName.toLowerCase()} record.`}
          </AppText>

          {headline && (
            <View style={styles.record}>
              <Row justify="space-between" align="center">
                <AppText variant="small" tone="muted">
                  {prKindLabel(headline.kind)}
                </AppText>
                <Badge label={`${detections.length} record${detections.length === 1 ? '' : 's'}`} tone="gold" />
              </Row>

              <Row justify="space-between" align="flex-end" style={styles.recordValues}>
                <View>
                  <AppText variant="caption" tone="faint" uppercase>
                    New
                  </AppText>
                  <AppText variant="statLarge" tone="gold">
                    {trimNumber(prDisplayValue(headline.value, headline.kind, unit), 1)}
                    <AppText variant="body" tone="gold">
                      {' '}
                      {prDisplayUnit(headline.kind, unit)}
                    </AppText>
                  </AppText>
                </View>
                <View style={styles.previousBlock}>
                  <AppText variant="caption" tone="faint" uppercase>
                    Previous
                  </AppText>
                  <AppText variant="stat" tone="faint">
                    {headline.previousValue == null
                      ? '—'
                      : `${trimNumber(prDisplayValue(headline.previousValue, headline.kind, unit), 1)} ${prDisplayUnit(headline.kind, unit)}`}
                  </AppText>
                </View>
              </Row>

              <AppText variant="caption" tone="muted" style={styles.recordDetail}>
                {formatWeight(headline.weightKg, unit)} × {headline.reps} reps
              </AppText>
            </View>
          )}

          {detections.length > 1 && (
            <View style={styles.extras}>
              {detections.slice(1).map((detection) => (
                <Row key={detection.kind} justify="space-between">
                  <AppText variant="caption" tone="muted">
                    {prKindLabel(detection.kind)}
                  </AppText>
                  <AppText variant="caption" tone="gold" numeric>
                    {trimNumber(prDisplayValue(detection.value, detection.kind, unit), 1)}{' '}
                    {prDisplayUnit(detection.kind, unit)}
                    {detection.previousValue != null
                      ? ` (was ${trimNumber(prDisplayValue(detection.previousValue, detection.kind, unit), 1)})`
                      : ''}
                  </AppText>
                </Row>
              ))}
            </View>
          )}

          <Button label="Keep going" onPress={onDismiss} variant="gold" fullWidth style={styles.action} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  glowLayer: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: palette.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth * 3,
    borderColor: palette.goldBorder,
    padding: spacing.xl,
    alignItems: 'stretch',
    gap: spacing.xs,
    elevation: 12,
  },
  trophy: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: palette.goldSoft,
    borderWidth: StyleSheet.hairlineWidth * 3,
    borderColor: palette.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  headline: { marginTop: -2 },
  record: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    gap: spacing.sm,
  },
  recordValues: { marginTop: spacing.xs },
  previousBlock: { alignItems: 'flex-end' },
  recordDetail: { marginTop: spacing.xs },
  extras: {
    marginTop: spacing.md,
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
  },
  action: { marginTop: spacing.xl },
});
