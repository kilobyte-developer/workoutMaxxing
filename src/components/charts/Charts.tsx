/**
 * On-screen charts, built directly on react-native-svg.
 *
 * Deliberately no charting library: the app needs four chart shapes, they all
 * have to match the dark theme exactly, and the same geometry has to be
 * reusable for the SVG embedded in exported PDFs. `utils/chartScale` holds the
 * maths both paths share.
 */

import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, G, Line, LinearGradient, Path, Rect, Stop, Circle } from 'react-native-svg';
import { motion, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '../Text';
import { withAlpha } from '../Inputs';
import {
  areaPath,
  barLayout,
  buildScale,
  type ChartPoint,
  smoothPath,
  yTicks,
} from '@/utils/chartScale';
import { trimNumber } from '@/utils/format';

/**
 * Grid lines are deliberately at the edge of visible. They exist to let a value
 * be read off the axis, not to decorate the plot, so they sit just above the
 * card they are drawn on and no higher.
 */
const GRID_COLOR = 'rgba(245,246,243,0.055)';

/**
 * Fade-and-rise used by every chart on mount.
 *
 * Charts resolve after their screen does, so they would otherwise pop in. One
 * shared entrance keeps that from reading as a glitch — and it is a transform
 * and an opacity only, both of which stay on the UI thread.
 */
function useChartEntrance() {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, {
      duration: motion.slow,
      easing: Easing.out(Easing.cubic),
    });
  }, [progress]);

  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 10 }],
  }));
}

/* ------------------------------------------------------------------ */
/* Line chart                                                          */
/* ------------------------------------------------------------------ */

export interface LineChartProps {
  points: ChartPoint[];
  height?: number;
  width?: number;
  color?: string;
  /** Force the y axis through zero (counts, volume). */
  includeZero?: boolean;
  minSpan?: number;
  /** Suffix appended to axis labels, e.g. `kg`. */
  unit?: string;
  showDots?: boolean;
  style?: ViewStyle;
}

export function LineChart({
  points,
  height = 160,
  width = 320,
  color = palette.accent,
  includeZero = false,
  minSpan = 0,
  unit = '',
  showDots = true,
  style,
}: LineChartProps) {
  const box = {
    width,
    height,
    padding: { top: 12, right: 10, bottom: 24, left: 38 },
  };
  const scale = buildScale(points, box, { includeZero, minSpan });
  const ticks = yTicks(scale, 4);
  const entrance = useChartEntrance();

  return (
    <Animated.View style={[style, entrance]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="wm-line-area" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0.3" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {ticks.map((tick, index) => (
          <G key={index}>
            <Line
              x1={scale.plot.left}
              x2={scale.plot.left + scale.plot.width}
              y1={scale.y(tick)}
              y2={scale.y(tick)}
              stroke={GRID_COLOR}
              strokeWidth={1}
            />
          </G>
        ))}

        {points.length > 1 && (
          <>
            <Path d={areaPath(points, scale)} fill="url(#wm-line-area)" />
            <Path
              d={smoothPath(points, scale)}
              stroke={color}
              strokeWidth={2.5}
              strokeLinecap="round"
              fill="none"
            />
          </>
        )}

        {showDots &&
          points.map((point, index) => {
            const isLatest = index === points.length - 1;
            return (
              <G key={index}>
                {/* Halo on the most recent reading: on a trend line, "where I
                    am now" is the one point that gets looked for. */}
                {isLatest && (
                  <Circle
                    cx={scale.x(point.x)}
                    cy={scale.y(point.y)}
                    r={9}
                    fill={withAlpha(color, 0.18)}
                  />
                )}
                <Circle
                  cx={scale.x(point.x)}
                  cy={scale.y(point.y)}
                  r={isLatest ? 4.5 : 2.5}
                  fill={isLatest ? color : palette.base}
                  stroke={color}
                  strokeWidth={isLatest ? 0 : 2}
                />
              </G>
            );
          })}
      </Svg>

      {/* Axis labels are React Native text so they inherit the app's font. */}
      <View style={[styles.yAxis, { height: height - 36 }]} pointerEvents="none">
        {[...ticks].reverse().map((tick, index) => (
          <AppText key={index} variant="caption" tone="faint" numeric>
            {trimNumber(tick, tick >= 100 ? 0 : 1)}
            {unit}
          </AppText>
        ))}
      </View>

      {points.length > 0 && (
        <View style={styles.xAxis}>
          <AppText variant="caption" tone="faint">
            {points[0]?.label ?? ''}
          </AppText>
          {points.length > 1 && (
            <AppText variant="caption" tone="faint">
              {points[points.length - 1]?.label ?? ''}
            </AppText>
          )}
        </View>
      )}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Bar chart                                                           */
/* ------------------------------------------------------------------ */

export interface BarChartProps {
  data: { value: number; label: string; color?: string }[];
  height?: number;
  width?: number;
  color?: string;
  /** Show the numeric value above each bar. */
  showValues?: boolean;
  unit?: string;
  style?: ViewStyle;
}

export function BarChart({
  data,
  height = 150,
  width = 320,
  color = palette.accent,
  showValues = false,
  unit = '',
  style,
}: BarChartProps) {
  const box = { width, height, padding: { top: showValues ? 20 : 10, right: 4, bottom: 22, left: 4 } };
  const { bars, baseline } = barLayout(data, box);
  const entrance = useChartEntrance();

  return (
    <Animated.View style={[style, entrance]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="wm-bar" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0.95" />
            <Stop offset="1" stopColor={color} stopOpacity="0.35" />
          </LinearGradient>
        </Defs>

        <Line
          x1={box.padding.left}
          x2={width - box.padding.right}
          y1={baseline}
          y2={baseline}
          stroke={GRID_COLOR}
          strokeWidth={1}
        />

        {bars.map((bar, index) => (
          <Rect
            key={index}
            x={bar.x}
            y={bar.height < 2 ? baseline - 2 : bar.y}
            width={bar.width}
            height={Math.max(2, bar.height)}
            rx={Math.min(6, bar.width / 2)}
            fill={data[index]?.color ? withAlpha(data[index]!.color!, 0.85) : 'url(#wm-bar)'}
          />
        ))}
      </Svg>

      <View style={[styles.barLabels, { width }]}>
        {data.map((entry, index) => (
          <View key={index} style={styles.barLabel}>
            {showValues && (
              <AppText variant="caption" tone="muted" numeric>
                {entry.value > 0 ? `${trimNumber(entry.value, 0)}${unit}` : ''}
              </AppText>
            )}
            <AppText variant="caption" tone="faint" numberOfLines={1}>
              {entry.label}
            </AppText>
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */

export function Sparkline({
  points,
  width = 90,
  height = 32,
  color = palette.accent,
}: {
  points: ChartPoint[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (points.length < 2) return <View style={{ width, height }} />;
  const scale = buildScale(points, {
    width,
    height,
    padding: { top: 4, right: 2, bottom: 4, left: 2 },
  });
  return (
    <Svg width={width} height={height}>
      <Path d={smoothPath(points, scale)} stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal distribution bar                                         */
/* ------------------------------------------------------------------ */

/** Stacked proportional bar, used for muscle-group and activity splits. */
export function DistributionBar({
  segments,
  height = 10,
  style,
}: {
  segments: { value: number; color: string; label: string }[];
  height?: number;
  style?: ViewStyle;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) {
    return <View style={[styles.distributionEmpty, { height }, style]} />;
  }
  return (
    <View style={[styles.distribution, { height }, style]}>
      {segments
        .filter((segment) => segment.value > 0)
        .map((segment, index) => (
          <View
            key={index}
            style={{
              flex: segment.value / total,
              backgroundColor: segment.color,
            }}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  yAxis: {
    position: 'absolute',
    left: 0,
    top: 6,
    width: 34,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  xAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: 38,
    marginTop: -16,
  },
  barLabels: { flexDirection: 'row', marginTop: -18 },
  barLabel: { flex: 1, alignItems: 'center', gap: 2 },
  distribution: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: palette.surfaceHigh,
  },
  distributionEmpty: {
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceHigh,
    marginVertical: spacing.xs,
  },
});
