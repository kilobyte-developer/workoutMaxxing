/**
 * WorkoutMaxxing brand marks.
 *
 * Three pieces, so every surface that needs the brand uses the same geometry
 * rather than re-drawing it:
 *
 * - `BrandMark`    — the glyph alone. A single stroke that reads as a **W** and
 *                    as a trend line at the same time: down, up, down, up, with
 *                    the final stroke finishing highest. It is the whole logo,
 *                    deliberately not a dumbbell.
 * - `Wordmark`     — `WORKOUT` + `MAXXING` set in the display face, tightly
 *                    tracked, with the accent carried by the second half only.
 * - `BrandLockup`  — mark and wordmark together, for headers and the splash.
 *
 * The glyph is drawn rather than bundled as a raster so it stays crisp at any
 * size and can be tinted from the palette.
 */

import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { font, palette, spacing } from '@/constants/theme';
import { AppText } from './Text';

/** Stroke geometry of the mark, on a 24x24 grid. */
const MARK_PATH = 'M2.4 4.6 L7.4 19.4 L12 11.2 L16.6 19.4 L21.6 4.6';

export interface BrandMarkProps {
  size?: number;
  /** Seat the glyph on a graphite tile with a hairline edge. */
  tile?: boolean;
  color?: string;
  style?: ViewStyle;
}

export function BrandMark({ size = 28, tile = false, color, style }: BrandMarkProps) {
  const glyph = (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="wm-mark" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={color ?? palette.accent} />
          <Stop offset="1" stopColor={color ?? palette.accentPressed} />
        </LinearGradient>
      </Defs>
      <Path
        d={MARK_PATH}
        stroke={color ? color : 'url(#wm-mark)'}
        strokeWidth={2.6}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );

  if (!tile) return <View style={style}>{glyph}</View>;

  const box = size * 1.6;
  return (
    <View style={[styles.tile, { width: box, height: box, borderRadius: box * 0.3 }, style]}>
      {glyph}
    </View>
  );
}

export type WordmarkSize = 'sm' | 'md' | 'lg';

const WORDMARK_TYPE: Record<WordmarkSize, { fontSize: number; letterSpacing: number }> = {
  sm: { fontSize: 13, letterSpacing: 1.3 },
  md: { fontSize: 16, letterSpacing: 1.1 },
  lg: { fontSize: 22, letterSpacing: 0.6 },
};

/**
 * The name set as a wordmark.
 *
 * `WORKOUT` stays in primary text and `MAXXING` takes the accent, so the cyan
 * is a highlight on the distinctive half of the name rather than a wash over
 * the whole thing. Letter-spacing opens up as the size comes down, which is
 * what keeps the all-caps setting readable at header sizes.
 */
export function Wordmark({
  size = 'md',
  muted = false,
  style,
}: {
  size?: WordmarkSize;
  /** Drop the accent — for places where cyan would compete with an action. */
  muted?: boolean;
  style?: ViewStyle;
}) {
  const scale = WORDMARK_TYPE[size];
  return (
    <AppText
      style={[styles.wordmark, scale, style]}
      accessibilityRole="header"
      // Read as one word, not two, by a screen reader.
      accessibilityLabel="WorkoutMaxxing"
      numberOfLines={1}
    >
      WORKOUT
      <AppText style={[styles.wordmark, scale, !muted && styles.wordmarkAccent]}>
        MAXXING
      </AppText>
    </AppText>
  );
}

/** Mark plus wordmark, optionally over a tagline. */
export function BrandLockup({
  size = 'md',
  tagline,
  style,
}: {
  size?: WordmarkSize;
  tagline?: string;
  style?: ViewStyle;
}) {
  const markSize = size === 'lg' ? 34 : size === 'md' ? 24 : 20;
  return (
    <View style={[styles.lockup, style]}>
      <BrandMark size={markSize} />
      <View style={styles.lockupText}>
        <Wordmark size={size} />
        {tagline && (
          <AppText variant="caption" tone="faint" uppercase style={styles.tagline}>
            {tagline}
          </AppText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    backgroundColor: palette.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontFamily: font.displayBold,
    color: palette.text,
  },
  wordmarkAccent: { color: palette.accent },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  lockupText: { justifyContent: 'center' },
  tagline: { marginTop: 1, letterSpacing: 1.4 },
});
