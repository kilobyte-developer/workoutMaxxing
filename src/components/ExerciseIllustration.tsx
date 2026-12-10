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
      <View style={styles.frameGlow} />
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.md,
    backgroundColor: palette.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    aspectRatio: 0.72,
  },
  frameGlow: {
    position: 'absolute',
    top: -30,
    left: -10,
    right: -10,
    height: 90,
    backgroundColor: 'rgba(200,255,60,0.06)',
    borderRadius: radius.pill,
  },
});
