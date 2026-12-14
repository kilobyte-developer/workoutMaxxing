/**
 * Exercise illustration resolver.
 *
 * One component decides what artwork an exercise shows, in this order:
 *
 * 1. A bundled local asset registered in `ILLUSTRATION_REGISTRY` — this is
 *    where properly licensed 3D anatomical renders go if you install them.
 * 2. A remote URL registered for the exercise, cached on disk by `expo-image`
 *    so it keeps working offline after the first load.
 * 3. The generated anatomy figure, which is always available, always styled
 *    consistently, and highlights that specific exercise's muscles.
 *
 * There is deliberately no broken-image state: a missing asset falls through
 * to the generated figure.
 */

import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import type { Exercise } from '@/types';
import { palette, radius } from '@/constants/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { AnatomyFigure } from './anatomy/AnatomyFigure';
import { bestViewFor } from './anatomy/regions';

/**
 * Registry of exercise-specific artwork.
 *
 * Keys are catalogue exercise ids (or an exercise's `illustrationKey`). Add
 * entries as assets are licensed and dropped into `assets/exercises/`:
 *
 * ```ts
 * 'barbell-bench-press': { local: require('@/assets/exercises/barbell-bench-press.png') },
 * 'barbell-squat': { remote: 'https://cdn.example.com/squat.png' },
 * ```
 *
 * Until an entry exists, the exercise renders its generated anatomy figure.
 * The registry is intentionally empty in the repository: no artwork is bundled
 * that is not licensed for redistribution.
 */
export const ILLUSTRATION_REGISTRY: Record<
  string,
  { local?: ImageSource; remote?: string }
> = {};

export function illustrationFor(
  exercise: Pick<Exercise, 'id' | 'illustrationKey'>,
): { local?: ImageSource; remote?: string } | undefined {
  if (exercise.illustrationKey && ILLUSTRATION_REGISTRY[exercise.illustrationKey]) {
    return ILLUSTRATION_REGISTRY[exercise.illustrationKey];
  }
  return ILLUSTRATION_REGISTRY[exercise.id];
}

export interface ExerciseIllustrationProps {
  exercise: Exercise;
  height?: number;
  /** Draw the rounded graphite plate behind the figure. */
  framed?: boolean;
  faded?: boolean;
  style?: ViewStyle;
}

export function ExerciseIllustration({
  exercise,
  height = 120,
  framed = true,
  faded = false,
  style,
}: ExerciseIllustrationProps) {
  const [assetFailed, setAssetFailed] = useState(false);
  const asset = assetFailed ? undefined : illustrationFor(exercise);

  // Prefer the view that actually shows this exercise's primary muscles, so a
  // triceps movement is not drawn on a front view where triceps are hidden.
  const view = bestViewFor(exercise.primaryRegions, exercise.anatomyView);

  const content = asset?.local ? (
    <Image
      source={asset.local}
      style={{ width: height * 0.9, height }}
      contentFit="contain"
      transition={160}
      onError={() => setAssetFailed(true)}
      accessibilityLabel={`${exercise.name} illustration`}
    />
  ) : asset?.remote ? (
    <Image
      source={{ uri: asset.remote }}
      style={{ width: height * 0.9, height }}
      contentFit="contain"
      transition={160}
      // Keep the asset usable with no connectivity once it has been seen.
      cachePolicy="disk"
      onError={() => setAssetFailed(true)}
      accessibilityLabel={`${exercise.name} illustration`}
    />
  ) : (
    <AnatomyFigure
      view={view}
      primaryRegions={exercise.primaryRegions}
      secondaryRegions={exercise.secondaryRegions}
      height={height}
      faded={faded}
    />
  );

  if (!framed) return <View style={style}>{content}</View>;

  return (
    <View style={[styles.frame, { height }, style]}>
      {/* Key light from above, so the figure sits in a lit well rather than on
          a flat plate. Drawn behind the content, never over it. */}
      <LinearGradient
        colors={[palette.accentSoft, 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.85 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {content}
      {/* Vignette: grounds the figure and keeps the frame's lower edge from
          competing with the text beside it. */}
      <LinearGradient
        colors={['transparent', 'rgba(8,10,10,0.55)']}
        start={{ x: 0.5, y: 0.45 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.frameVignette}
        pointerEvents="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.md,
    backgroundColor: palette.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Every exercise frame shares this ratio, with or without artwork, so the
    // cards in a list line up. Registered assets are cut to match.
    aspectRatio: 0.72,
  },
  frameVignette: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '55%',
  },
});
