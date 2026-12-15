/**
 * Exercise artwork.
 *
 * One resolver decides what picture an exercise shows, in this order:
 *
 * 1. An override registered in `ILLUSTRATION_REGISTRY` (a local asset or a
 *    remote URL, disk-cached by `expo-image` so it works offline once seen).
 * 2. The bundled line drawing for the exercise from `EXERCISE_ART`
 *    (`src/data/exerciseArt.ts`, adapted from Everkinetic, CC BY-SA 4.0).
 *    Cards show the finish position; `ExerciseMotion` plays start to finish.
 * 3. The bundled photo from `EXERCISE_PHOTOS` (`src/data/exercisePhotos.ts`,
 *    Pexels) for the holds, hangs and rotations no drawing shows accurately.
 * 4. The photo of the exercise's primary muscle group. Every catalogue
 *    exercise has 2 or 3; this is for custom exercises, and for an asset that
 *    fails to decode.
 *
 * There is deliberately no broken-image state: a failed asset falls through to
 * the muscle-group photo, and a failed muscle-group photo to the empty plate.
 */

import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { Exercise } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { EXERCISE_ART, type ExerciseArt } from '@/data/exerciseArt';
import { EXERCISE_PHOTOS, type ExercisePhoto } from '@/data/exercisePhotos';
import { AppText } from './Text';
import { muscleHeroFor, muscleTileFor } from './AthleteImage';

/**
 * Overrides for exercise artwork, checked before the bundled drawings and
 * photos.
 *
 * Keys are catalogue exercise ids (or an exercise's `illustrationKey`):
 *
 * ```ts
 * 'barbell-squat': { remote: 'https://cdn.example.com/squat.jpg', photo: true },
 * ```
 *
 * The bundled drawings live in `EXERCISE_ART` instead, because they come in
 * start/finish pairs, and the bundled photos in `EXERCISE_PHOTOS`, because
 * they come in two crops. Only licensed artwork belongs in any of them.
 */
export const ILLUSTRATION_REGISTRY: Record<string, IllustrationSource> = {};

/** A local asset (a `require()` module id or an `ImageSource`) or a remote URL. */
export interface IllustrationSource {
  local?: ImageSource | number;
  remote?: string;
  /** A photograph fills its frame; a drawing sits inside it with a margin. */
  photo?: boolean;
}

type ArtRef = Pick<Exercise, 'id' | 'illustrationKey'>;

export function illustrationFor(exercise: ArtRef): IllustrationSource | undefined {
  const key = exercise.illustrationKey;
  const override =
    (key ? ILLUSTRATION_REGISTRY[key] : undefined) ?? ILLUSTRATION_REGISTRY[exercise.id];
  if (override) return override;
  const art = exerciseArtFor(exercise);
  if (art) return { local: art.end };
  const photo = exercisePhotoFor(exercise);
  return photo ? { local: photo.card, photo: true } : undefined;
}

/** The bundled start/finish drawing for an exercise, if it has one. */
export function exerciseArtFor(exercise: ArtRef): ExerciseArt | undefined {
  const key = exercise.illustrationKey;
  return (key ? EXERCISE_ART[key] : undefined) ?? EXERCISE_ART[exercise.id];
}

/** The bundled photo for an exercise, if it has one. */
export function exercisePhotoFor(exercise: ArtRef): ExercisePhoto | undefined {
  const key = exercise.illustrationKey;
  return (key ? EXERCISE_PHOTOS[key] : undefined) ?? EXERCISE_PHOTOS[exercise.id];
}

export interface ExerciseIllustrationProps {
  exercise: Exercise;
  height?: number;
  /** Draw the rounded graphite plate behind the artwork. */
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
  // 0: the exercise's own artwork, 1: its muscle group's photo, 2: nothing.
  const [stage, setStage] = useState(0);
  const own = illustrationFor(exercise);
  const usingOwn = stage === 0 && !!own;
  const asset: IllustrationSource | undefined = usingOwn
    ? own
    : stage <= 1
      ? { local: muscleTileFor(exercise.muscleGroups[0]), photo: true }
      : undefined;

  const source = asset?.local ?? (asset?.remote ? { uri: asset.remote } : undefined);
  const content = source ? (
    <Image
      source={source}
      // Framed: a photo fills the plate; a drawing sits inside it with a small
      // inset so every card's drawing is at the same scale. Unframed: a box.
      style={
        framed
          ? asset?.photo
            ? styles.fill
            : styles.artInset
          : { width: height * 0.72, height, borderRadius: radius.md }
      }
      contentFit={asset?.photo ? 'cover' : 'contain'}
      transition={160}
      // Keep a remote asset usable with no connectivity once it has been seen.
      cachePolicy={asset?.remote ? 'disk' : undefined}
      onError={() => setStage(usingOwn ? 1 : 2)}
      accessibilityLabel={`${exercise.name} ${asset?.photo ? 'photo' : 'illustration'}`}
    />
  ) : null;

  if (!framed) return <View style={[style, faded && styles.faded]}>{content}</View>;

  return (
    <View style={[styles.frame, { height }, style]}>
      {/* Key light from above, so a drawing sits in a lit well rather than on
          a flat plate. Drawn behind the content, never over it. */}
      <LinearGradient
        colors={[palette.accentSoft, 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.85 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {content && faded ? <View style={styles.fadedArt}>{content}</View> : content}
      {/* Vignette: grounds the artwork and keeps the frame's lower edge from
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

/* ------------------------------------------------------------------ */
/* Start-to-finish motion                                              */
/* ------------------------------------------------------------------ */

/** How long each position holds before the crossfade, and the fade itself. */
const MOTION_HOLD = 900;
const MOTION_FADE = 700;

type MotionRef = Pick<Exercise, 'id' | 'illustrationKey' | 'name' | 'muscleGroups'>;

/**
 * The exercise's large picture, for the exercise screen.
 *
 * With a drawing, it plays from start to finish and back as a slow crossfade
 * between the two registered positions. Nothing is tweened between them: the
 * drawings are two poses, and morphing line art reads as a glitch. With
 * reduced motion on, it holds the finish position. A single-frame drawing is
 * shown still, without the position labels.
 *
 * Without a drawing it shows the exercise's photo, wide crop, still; without
 * either, the photo of its primary muscle group.
 */
export function ExerciseMotion({ exercise, style }: { exercise: MotionRef; style?: ViewStyle }) {
  const art = exerciseArtFor(exercise);
  if (art) return <DrawingMotion exercise={exercise} art={art} style={style} />;
  return <PhotoPanel exercise={exercise} style={style} />;
}

function PhotoPanel({ exercise, style }: { exercise: MotionRef; style?: ViewStyle }) {
  // 0: the exercise's own photo, 1: its muscle group's photo, 2: nothing.
  const [stage, setStage] = useState(0);
  const own = exercisePhotoFor(exercise)?.wide;
  const usingOwn = stage === 0 && own != null;
  const source = usingOwn ? own : stage <= 1 ? muscleHeroFor(exercise.muscleGroups[0]) : undefined;

  return (
    <View
      style={[styles.motionPanel, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${exercise.name} photo`}
    >
      {source != null && (
        <Image
          source={source}
          style={styles.fill}
          contentFit="cover"
          transition={160}
          onError={() => setStage(usingOwn ? 1 : 2)}
        />
      )}
    </View>
  );
}

function DrawingMotion({
  exercise,
  art,
  style,
}: {
  exercise: MotionRef;
  art: ExerciseArt;
  style?: ViewStyle;
}) {
  const reduceMotion = useReducedMotion();
  const animated = !!art.start && !reduceMotion;

  // 0 = start position on screen, 1 = finish.
  const progress = useSharedValue(animated ? 0 : 1);
  useEffect(() => {
    if (!animated) {
      progress.value = 1;
      return;
    }
    const fade = { duration: MOTION_FADE, easing: Easing.inOut(Easing.cubic) };
    progress.value = 0;
    progress.value = withRepeat(
      withSequence(
        withDelay(MOTION_HOLD, withTiming(1, fade)),
        withDelay(MOTION_HOLD, withTiming(0, fade)),
      ),
      -1,
    );
    return () => cancelAnimation(progress);
  }, [animated, progress]);

  const startStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const endStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const startPip = useAnimatedStyle(() => ({
    backgroundColor: progress.value < 0.5 ? palette.textMuted : palette.border,
  }));
  const endPip = useAnimatedStyle(() => ({
    backgroundColor: progress.value >= 0.5 ? palette.textMuted : palette.border,
  }));

  const label = art.start
    ? `${exercise.name}: start and finish positions`
    : `${exercise.name} illustration`;

  return (
    <View
      style={[styles.motionPanel, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      <LinearGradient
        colors={[palette.accentSoft, 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.9 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.motionFloor} />

      {art.start && (
        <Animated.View style={[StyleSheet.absoluteFill, startStyle]}>
          <Image source={art.start} style={styles.motionArt} contentFit="contain" />
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, endStyle]}>
        <Image source={art.end} style={styles.motionArt} contentFit="contain" />
      </Animated.View>

      {art.start && (
        <View style={styles.motionLabels} pointerEvents="none">
          <View style={styles.motionLabelSlot}>
            {animated && (
              <Animated.View style={[StyleSheet.absoluteFill, startStyle]}>
                <AppText variant="overline" tone="muted" uppercase>
                  Start
                </AppText>
              </Animated.View>
            )}
            <Animated.View style={animated ? endStyle : undefined}>
              <AppText variant="overline" tone="muted" uppercase>
                Finish
              </AppText>
            </Animated.View>
          </View>
          {animated && (
            <View style={styles.motionTrack}>
              <Animated.View style={[styles.motionPip, startPip]} />
              <Animated.View style={[styles.motionPip, endPip]} />
            </View>
          )}
        </View>
      )}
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
    // Every exercise frame shares this ratio, drawing or photo, so the cards
    // in a list line up. The bundled photos are cut to match.
    aspectRatio: 0.72,
  },
  frameVignette: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '55%',
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  artInset: {
    position: 'absolute',
    top: '8%',
    bottom: '6%',
    left: '7%',
    right: '7%',
  },
  fadedArt: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    opacity: 0.45,
  },
  faded: { opacity: 0.45 },
  motionPanel: {
    width: '100%',
    aspectRatio: 1.6,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    overflow: 'hidden',
  },
  motionArt: {
    position: 'absolute',
    top: spacing.xxl + spacing.xs,
    bottom: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
  },
  motionFloor: {
    position: 'absolute',
    left: '18%',
    right: '18%',
    bottom: spacing.sm,
    height: 2,
    borderRadius: 1,
    backgroundColor: palette.border,
  },
  motionLabels: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  motionLabelSlot: {
    minWidth: 52,
  },
  motionTrack: {
    flexDirection: 'row',
    gap: 3,
  },
  motionPip: {
    width: 14,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: palette.border,
  },
});
