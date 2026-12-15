/**
 * Athlete imagery for hero surfaces.
 *
 * ### What this is
 *
 * The dashboard hero and the workout-overview header want a large, cinematic
 * image of an athlete behind the day's information. This module decides what
 * that image is, in the same order the exercise illustrations resolve:
 *
 * 1. A bundled local asset registered in `ATHLETE_IMAGE_REGISTRY` (filled from
 *    `src/data/athletePhotos.ts`).
 * 2. A remote URL registered for that focus, disk-cached by `expo-image` so it
 *    keeps working offline after the first load.
 * 3. The generated **light field** — a graded, empty lit stage, used only if a
 *    bundled photo fails to decode, so there is no broken-image state anywhere
 *    in this component.
 *
 * ### What ships
 *
 * Every muscle group and the default have a licensed, graded photo, listed in
 * `src/data/athletePhotos.ts` with its credit. A rest day with nothing planned
 * gets its own recovery photo (`REST_PHOTO`): a lifter mid-rep is the wrong
 * picture for a day off.
 *
 * ### Asset specification
 *
 * Images are consumed at a 16:10-ish crop behind left-aligned text, so:
 *
 * - **Dimensions**: 1200x750 minimum, 3:2 to 16:10. Larger is fine; `expo-image`
 *   downsamples.
 * - **Composition**: subject in the **right third**, facing or moving into the
 *   frame. The left two-thirds must stay quiet — that is where the workout
 *   title, duration and exercise count sit.
 * - **Treatment**: dark, low-key, single hard key light with cool rim.
 *   Graphite or black environment. No bright gym windows, no white walls, no
 *   watermarks, no visible brand logos on equipment or clothing.
 * - **Colour**: desaturated. The cyan accent must stay the brightest thing on
 *   the card, so nothing in frame should be more saturated than the UI.
 * - **Format**: WebP preferred, PNG accepted.
 *
 * `HERO_SCRIM` is applied over whatever loads, so a slightly-too-bright image
 * still keeps its text legible — but the scrim is a safety net, not a fix.
 */

import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { MuscleGroup } from '@/types';
import { palette, radius } from '@/constants/theme';
import { ATHLETE_PHOTOS, REST_PHOTO } from '@/data/athletePhotos';

/**
 * Registry of athlete photography, keyed by training focus.
 *
 * Keys are either a single muscle group (`'chest'`), a sorted pair joined by
 * `+` (`'chest+triceps'`), or the reserved key `'default'`. Every group has a
 * bundled photo; add a pair entry to give a common split its own image:
 *
 * ```ts
 * 'chest+triceps': { local: require('../../assets/athlete/chest-triceps.webp') },
 * 'legs':          { remote: 'https://cdn.example.com/athlete/legs.webp' },
 * ```
 *
 * Resolution tries the exact pair, then each group on its own, then
 * `'default'`.
 */
export const ATHLETE_IMAGE_REGISTRY: Record<string, AthleteImageSource> = Object.fromEntries(
  Object.entries(ATHLETE_PHOTOS).map(([key, photo]) => [key, { local: photo.hero }]),
);

/** A local asset (a `require()` module id or an `ImageSource`) or a remote URL. */
export interface AthleteImageSource {
  local?: ImageSource | number;
  remote?: string;
}

/**
 * The square photo for one muscle group: the muscle-group picker's tiles, and
 * the picture for an exercise with no drawing or photo of its own.
 */
export function muscleTileFor(group: MuscleGroup | undefined): number {
  return ((group && ATHLETE_PHOTOS[group]) || ATHLETE_PHOTOS.default).tile;
}

/** The wide hero photo for one muscle group, or the default. */
export function muscleHeroFor(group: MuscleGroup | undefined): number {
  return ((group && ATHLETE_PHOTOS[group]) || ATHLETE_PHOTOS.default).hero;
}

/** Build the lookup key for a set of muscle groups. Order-independent. */
export function athleteImageKey(groups: MuscleGroup[]): string {
  if (groups.length === 0) return 'default';
  return [...groups].sort().join('+');
}

/**
 * Resolve the registered image for a focus, widening from the exact pair to the
 * individual groups to the global default.
 */
export function athleteImageFor(groups: MuscleGroup[]): AthleteImageSource | undefined {
  const exact = ATHLETE_IMAGE_REGISTRY[athleteImageKey(groups)];
  if (exact) return exact;
  for (const group of groups) {
    const single = ATHLETE_IMAGE_REGISTRY[group];
    if (single) return single;
  }
  return ATHLETE_IMAGE_REGISTRY.default;
}

/**
 * Scrim applied over every hero image.
 *
 * Weighted to the left, because that is the side the text sits on: nearly
 * opaque at the leading edge and clear at the trailing edge, so the subject
 * stays visible while the copy keeps its contrast.
 */
export const HERO_SCRIM = [
  'rgba(8,10,10,0.95)',
  'rgba(8,10,10,0.78)',
  'rgba(8,10,10,0.35)',
] as const;

/**
 * The scrim used over the **generated** field instead.
 *
 * `HERO_SCRIM` is sized for photography — a bright, unpredictable image that
 * has to be beaten down until text survives on it. The generated `LightField`
 * is not that: it is already a low-key composition on `surfaceSunken`, graded
 * by this module. Laying the photographic scrim over it a second time crushes
 * the whole band to roughly #0A0B0C and the hero reads as a black hole with a
 * title in it rather than as a lit stage.
 *
 * So the generated path gets its own, much lighter grade: still weighted to
 * the left so the title keeps its contrast, but clearing entirely by the right
 * edge so the key light is actually visible.
 */
const FIELD_SCRIM = [
  'rgba(8,10,10,0.82)',
  'rgba(8,10,10,0.46)',
  'rgba(8,10,10,0.00)',
] as const;

export interface AthleteImageProps {
  /** The day's focus. Drives both the lookup and the fallback's highlights. */
  muscleGroups: MuscleGroup[];
  height: number;
  /**
   * A rest day (with no muscle groups: shows the rest-day photo) or a
   * completed session (with its groups: shows their photo, dimmed).
   */
  resting?: boolean;
  style?: ViewStyle;
}

/**
 * The hero backdrop. Absolute-positioned inside its card by the caller; it
 * never affects layout and is always `pointerEvents="none"`.
 */
export function AthleteImage({
  muscleGroups,
  height,
  resting = false,
  style,
}: AthleteImageProps) {
  const [assetFailed, setAssetFailed] = useState(false);
  // A day off with nothing planned gets the recovery photo; a completed
  // session still shows the photo for what was trained, dimmed.
  const restDay = resting && muscleGroups.length === 0;
  const asset: AthleteImageSource | undefined = assetFailed
    ? undefined
    : restDay
      ? { local: REST_PHOTO.hero }
      : athleteImageFor(muscleGroups);
  const hasPhoto = !!(asset?.local || asset?.remote);

  return (
    <View style={[styles.container, { height }, style]} pointerEvents="none">
      {hasPhoto ? (
        <Image
          source={asset!.local ?? { uri: asset!.remote! }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="right center"
          transition={220}
          // Keeps the hero usable with no connectivity once it has been seen.
          cachePolicy="disk"
          onError={() => setAssetFailed(true)}
          // Decorative: the same information is in the text beside it.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <LightField height={height} resting={resting} />
      )}

      <LinearGradient
        colors={hasPhoto ? [...HERO_SCRIM] : [...FIELD_SCRIM]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      {hasPhoto && resting && !restDay && (
        <View style={[StyleSheet.absoluteFill, styles.restingDim]} />
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Generated fallback                                                   */
/* ------------------------------------------------------------------ */

/**
 * The stage shown if a bundled photo fails to decode.
 *
 * Not a placeholder box: a cool key light falls from the upper right, a
 * neutral bounce lifts the lower left and a pool of light sits on the floor,
 * so the hero still reads as a lit, empty room behind its text.
 */
function LightField({ height, resting }: { height: number; resting: boolean }) {
  return (
    <Svg width="100%" height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="wm-field-key" cx="0.70" cy="0.22" r="1">
          <Stop offset="0" stopColor={palette.accent} stopOpacity={resting ? '0.13' : '0.26'} />
          <Stop offset="0.45" stopColor={palette.accent} stopOpacity="0.07" />
          <Stop offset="1" stopColor={palette.base} stopOpacity="0" />
        </RadialGradient>
        {/* Ambient bounce into the left of the band, where the scrim weighs
            hardest. Neutral rather than accent: the cyan has to stay the
            brightest thing on the card. */}
        <RadialGradient id="wm-field-ambient" cx="0.18" cy="0.85" r="0.95">
          <Stop offset="0" stopColor={palette.surfaceHigh} stopOpacity={resting ? '0.22' : '0.34'} />
          <Stop offset="1" stopColor={palette.base} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="wm-field-floor" cx="0.62" cy="1" r="0.8">
          <Stop offset="0" stopColor={palette.surfaceHigh} stopOpacity="0.55" />
          <Stop offset="1" stopColor={palette.base} stopOpacity="0" />
        </RadialGradient>
      </Defs>

      <Rect x="0" y="0" width="100%" height="100%" fill={palette.surfaceSunken} />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-field-ambient)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-field-floor)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-field-key)" />
      <Ellipse cx="68%" cy="103%" rx="48%" ry="19%" fill={palette.accentSoft} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: palette.surfaceSunken,
  },
  // A finished session's photo gets a flat wash; the field dims itself.
  restingDim: {
    // Light: the photos are already graded low-key and sit under HERO_SCRIM,
    // so a heavier wash makes a completed day's photo disappear entirely.
    backgroundColor: 'rgba(6,9,12,0.3)',
  },
});
