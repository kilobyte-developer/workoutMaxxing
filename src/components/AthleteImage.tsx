/**
 * Athlete imagery for hero surfaces.
 *
 * ### What this is
 *
 * The dashboard hero and the workout-overview header want a large, cinematic
 * image of an athlete behind the day's information. This module decides what
 * that image is, in the same order the exercise illustrations resolve:
 *
 * 1. A bundled local asset registered in `ATHLETE_IMAGE_REGISTRY`.
 * 2. A remote URL registered for that focus, disk-cached by `expo-image` so it
 *    keeps working offline after the first load.
 * 3. The generated **performance field** — a graded light composition with the
 *    day's own muscle groups rim-lit on an anatomy figure.
 *
 * ### Why the registry ships empty
 *
 * No photography is bundled in the repository, because none has been licensed
 * for redistribution. The registry is the seam where it goes: drop files into
 * `assets/athlete/`, add one line per focus below, and every hero in the app
 * picks them up with no other change. Until then the generated fallback runs,
 * and it is built to look deliberate rather than like a missing asset — there
 * is no broken-image state anywhere in this component.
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
import type { MuscleGroup, MuscleRegion } from '@/types';
import { palette, radius } from '@/constants/theme';
import { muscleGroupMeta } from '@/constants/muscles';
import { AnatomyFigure } from './anatomy/AnatomyFigure';
import { bestViewFor } from './anatomy/regions';

/**
 * Registry of athlete photography, keyed by training focus.
 *
 * Keys are either a single muscle group (`'chest'`), a sorted pair joined by
 * `+` (`'chest+triceps'`), or one of the reserved keys `'rest'` and
 * `'default'`. Add entries as assets are licensed:
 *
 * ```ts
 * 'chest+triceps': { local: require('../../assets/athlete/chest-triceps.webp') },
 * 'legs':          { remote: 'https://cdn.example.com/athlete/legs.webp' },
 * ```
 *
 * Resolution tries the exact pair, then each group on its own, then
 * `'default'`. A focus with no entry anywhere renders the generated field.
 */
export const ATHLETE_IMAGE_REGISTRY: Record<
  string,
  { local?: ImageSource; remote?: string }
> = {};

/** Build the lookup key for a set of muscle groups. Order-independent. */
export function athleteImageKey(groups: MuscleGroup[]): string {
  if (groups.length === 0) return 'default';
  return [...groups].sort().join('+');
}

/**
 * Resolve the registered image for a focus, widening from the exact pair to the
 * individual groups to the global default.
 */
export function athleteImageFor(
  groups: MuscleGroup[],
): { local?: ImageSource; remote?: string } | undefined {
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
 * has to be beaten down until text survives on it. The generated
 * `PerformanceField` is not that: it is already a low-key composition on
 * `surfaceSunken`, graded by this module. Laying the photographic scrim over
 * it a second time crushes the whole band to roughly #0A0B0C and the hero
 * reads as a black hole with a title in it rather than as a lit stage.
 *
 * So the generated path gets its own, much lighter grade: still weighted to
 * the left so the title keeps its contrast, but clearing entirely by the right
 * edge so the figure and the key light are actually visible.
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
  /** Dim the whole thing — used for rest days and completed sessions. */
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
  const asset = assetFailed ? undefined : athleteImageFor(muscleGroups);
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
        <PerformanceField muscleGroups={muscleGroups} height={height} resting={resting} />
      )}

      <LinearGradient
        colors={hasPhoto ? [...HERO_SCRIM] : [...FIELD_SCRIM]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Generated fallback                                                   */
/* ------------------------------------------------------------------ */

/**
 * The composition shown until real photography is registered.
 *
 * It is not a placeholder box: a cool key light falls from the upper right, a
 * warm bounce lifts the lower edge, and the figure is shaded with the muscle
 * groups actually planned for the day — so the hero carries information even in
 * its fallback form, and changes as the week's plan changes.
 */
function PerformanceField({
  muscleGroups,
  height,
  resting,
}: {
  muscleGroups: MuscleGroup[];
  height: number;
  resting: boolean;
}) {
  const regions: MuscleRegion[] = muscleGroups.flatMap(
    (group) => muscleGroupMeta(group)?.regions ?? [],
  );
  const view = bestViewFor(regions, 'front');
  // Fills the card's height with a little overscan so the figure is cropped by
  // the card edge rather than floating inside it.
  //
  // This multiplier does not go meaningfully higher inside a fixed-height
  // hero. The figure is 200x400, anchored bottom, in a band of `height`: every
  // dp of extra size is paid for in crop, and crop removes exactly what this
  // composition exists to show. Upward the head goes first and then the chest,
  // shoulders and arms — the most commonly trained groups. Downward the calves
  // go. At 1.18 the crop costs only the top of the scalp. Making the figure
  // genuinely larger is a question of giving the hero more height, which is a
  // layout decision in `TodayHero`, not a grading decision here.
  const figureHeight = height * 1.18;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          {/*
            Lowered and brought in from the corner. At cx 0.78 / cy 0.12 the
            key light's useful falloff sat almost entirely in the top-right
            corner, so the middle of the band never received any of it.
          */}
          <RadialGradient id="wm-field-key" cx="0.70" cy="0.22" r="1">
            <Stop offset="0" stopColor={palette.accent} stopOpacity={resting ? '0.13' : '0.26'} />
            <Stop offset="0.45" stopColor={palette.accent} stopOpacity="0.07" />
            <Stop offset="1" stopColor={palette.base} stopOpacity="0" />
          </RadialGradient>
          {/*
            Ambient bounce into the left of the band. This is the part the
            scrim weighs on hardest, so without it the two-thirds of the card
            carrying the title is flat surfaceSunken, lit by nothing — which is
            what made the hero read as a void rather than as a dark room.
            Neutral rather than accent: the cyan has to stay the brightest
            thing on the card.
          */}
          <RadialGradient id="wm-field-ambient" cx="0.18" cy="0.85" r="0.95">
            <Stop
              offset="0"
              stopColor={palette.surfaceHigh}
              stopOpacity={resting ? '0.22' : '0.34'}
            />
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
        {/* Soft pool of light the figure stands in, widened so the floor
            carries across the band instead of pooling under the figure. */}
        <Ellipse cx="68%" cy="103%" rx="48%" ry="19%" fill={palette.accentSoft} />
      </Svg>

      <View style={styles.figureSlot}>
        <AnatomyFigure
          view={view}
          primaryRegions={regions}
          height={figureHeight}
          faded={resting}
        />
      </View>
    </View>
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
  // Anchored right so the left two-thirds stay clear for the card's text,
  // matching the crop the registered photography is specified for.
  figureSlot: {
    position: 'absolute',
    right: -10,
    bottom: -14,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
});
