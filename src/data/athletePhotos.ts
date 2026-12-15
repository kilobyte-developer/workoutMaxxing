/**
 * Athlete photography, one per muscle group plus a default and a rest day.
 *
 * The muscle-group and default photos are from Unsplash, under the Unsplash
 * License (https://unsplash.com/license); the rest-day photo is from Pexels,
 * under the Pexels License (https://www.pexels.com/license/). Neither requires
 * permission or attribution. Credit is given anyway, in Profile → About →
 * Image credits and in assets/athlete/CREDITS.md.
 *
 * Each source was cropped (subject in the right third, so the left of the hero
 * stays clear for text) and colour graded to the app's palette: desaturated,
 * lowered, cool shadows and a vignette into `palette.base`. The originals are
 * not bundled. `scripts/image-assets/` rebuilds both sizes from them.
 *
 * - `hero`: 1680x960, used behind the Today and Train headers and on sign-in.
 * - `tile`: 480x480, used by the muscle-group picker and as an exercise's
 *   picture when it has no drawing or photo of its own (custom exercises).
 */

import type { MuscleGroup } from '@/types';

export interface PhotoCredit {
  author: string;
  /** The photo's page on Unsplash or Pexels. */
  url: string;
  changes: string;
}

export interface AthletePhoto {
  /** Bundled asset module ids, as `require()` returns them. */
  hero: number;
  tile: number;
  credit: PhotoCredit;
}

export type AthletePhotoKey = MuscleGroup | 'default';

const UNSPLASH = 'https://unsplash.com/photos/';
const GRADED = 'cropped, colour graded';

export const ATHLETE_PHOTOS: Readonly<Record<AthletePhotoKey, AthletePhoto>> = {
  chest: {
    hero: require('../../assets/athlete/chest.webp'),
    tile: require('../../assets/athlete/chest-tile.webp'),
    credit: {
      author: 'Valery Sysoev',
      url: `${UNSPLASH}man-exercising-inside-dim-room-LDAirERNzew`,
      changes: GRADED,
    },
  },
  back: {
    hero: require('../../assets/athlete/back.webp'),
    tile: require('../../assets/athlete/back-tile.webp'),
    credit: {
      author: 'Anastase Maragos',
      url: `${UNSPLASH}topless-man-in-black-shorts-holding-orange-bar-IZw5zLHMfd4`,
      changes: GRADED,
    },
  },
  shoulders: {
    hero: require('../../assets/athlete/shoulders.webp'),
    tile: require('../../assets/athlete/shoulders-tile.webp'),
    credit: {
      author: 'Luke Witter',
      url: `${UNSPLASH}a-man-holding-a-dumbbell-in-a-gym-k47w6BeapCs`,
      changes: GRADED,
    },
  },
  biceps: {
    hero: require('../../assets/athlete/biceps.webp'),
    tile: require('../../assets/athlete/biceps-tile.webp'),
    credit: {
      author: 'Mehedi Hasan',
      url: `${UNSPLASH}person-lifting-dumbbell-in-gym-U-CnlqcYezA`,
      changes: `${GRADED}, brightened`,
    },
  },
  triceps: {
    hero: require('../../assets/athlete/triceps.webp'),
    tile: require('../../assets/athlete/triceps-tile.webp'),
    credit: {
      author: 'Rodrigo Rodrigues | WOLF ΛRT',
      url: `${UNSPLASH}man-doing-a-dip-exercise-on-parallel-bars-g8mHshBaOPE`,
      changes: GRADED,
    },
  },
  legs: {
    hero: require('../../assets/athlete/legs.webp'),
    tile: require('../../assets/athlete/legs-tile.webp'),
    credit: {
      author: 'Alef Morais',
      url: `${UNSPLASH}man-performing-a-barbell-squat-in-a-gym-YFeoyqrFsGA`,
      changes: GRADED,
    },
  },
  glutes: {
    hero: require('../../assets/athlete/glutes.webp'),
    tile: require('../../assets/athlete/glutes-tile.webp'),
    credit: {
      author: 'Rodrigo Rodrigues | WOLF ΛRT',
      url: `${UNSPLASH}woman-lifting-a-heavy-barbell-in-a-gym-78E-sY8mVsM`,
      changes: `${GRADED}, mirrored`,
    },
  },
  core: {
    hero: require('../../assets/athlete/core.webp'),
    tile: require('../../assets/athlete/core-tile.webp'),
    credit: {
      author: 'Vanishing Point Images',
      url: `${UNSPLASH}fit-woman-in-sports-bra-and-shorts-on-black-background-JGtzv8T43ck`,
      changes: GRADED,
    },
  },
  default: {
    hero: require('../../assets/athlete/default.webp'),
    tile: require('../../assets/athlete/default-tile.webp'),
    credit: {
      author: 'Anastase Maragos',
      url: `${UNSPLASH}man-lifting-barbell-in-dark-gym-4dlhin0ghOk`,
      changes: `${GRADED}, brightened`,
    },
  },
};

/**
 * The rest-day hero: a day off with nothing planned. Recovery, not a lift.
 * Shown undimmed; the dim wash is for a finished session's photo.
 */
export const REST_PHOTO = {
  hero: require('../../assets/athlete/rest.webp') as number,
  credit: {
    author: 'Ketut Subiyanto',
    url: 'https://www.pexels.com/photo/man-lying-with-a-foam-roller-on-his-back-4804294/',
    changes: `${GRADED}, brightened`,
  } satisfies PhotoCredit,
};

/** What the photo is used for, for the credits list. */
export const ATHLETE_PHOTO_USE: Readonly<Record<AthletePhotoKey, string>> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  legs: 'Legs',
  glutes: 'Glutes',
  core: 'Core',
  default: 'Default hero',
};

/** Attribution for the exercise drawings in assets/exercises/. */
export const EXERCISE_ART_CREDIT = {
  title: 'Everkinetic exercise illustrations',
  author: 'Greg Priday and contributors',
  url: 'https://github.com/everkinetic/data',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  changes:
    'Recoloured for the dark theme, background removed, frames trimmed and aligned. ' +
    'The adapted drawings are shared under the same licence.',
} as const;
