/**
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Produced from `src/data/exercises.json` by
 * `scripts/generate-edge-exercise-meta.mjs`. Run `npm run exercises:sync`
 * after changing the catalogue.
 *
 * The Edge Functions need to resolve an `exercise_id` to its muscle groups and
 * movement pattern in order to compute per-muscle-group volume and to notice
 * duplicated movement patterns in a plan. Custom exercises are not here; the
 * functions read those from the `custom_exercises` table at request time.
 *
 * Catalogue version: 1
 * Exercises: 45
 */

export interface ExerciseMeta {
  name: string;
  primary: string;
  groups: string[];
  category: string;
  equipment: string;
}

export const EXERCISE_META: Record<string, ExerciseMeta> = {
  'barbell-bench-press': {
    name: "Barbell Bench Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'dumbbell-bench-press': {
    name: "Dumbbell Bench Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'incline-dumbbell-press': {
    name: "Incline Dumbbell Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'incline-barbell-bench-press': {
    name: "Incline Barbell Bench Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'decline-bench-press': {
    name: "Decline Bench Press",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'chest-press-machine': {
    name: "Chest Press Machine",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'pec-deck': {
    name: "Pec Deck",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'machine',
  },
  'cable-chest-fly': {
    name: "Cable Chest Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'cable',
  },
  'push-ups': {
    name: "Push-ups",
    primary: 'chest',
    groups: ["chest","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'lat-pulldown': {
    name: "Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'pull-ups': {
    name: "Pull-ups",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'bodyweight',
  },
  'assisted-pull-ups': {
    name: "Assisted Pull-ups",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'assisted_machine',
  },
  'seated-cable-row': {
    name: "Seated Cable Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'cable',
  },
  'barbell-bent-over-row': {
    name: "Barbell Bent-over Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'chest-supported-row': {
    name: "Chest-supported Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'machine',
  },
  'single-arm-dumbbell-row': {
    name: "Single-arm Dumbbell Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'dumbbell',
  },
  'straight-arm-pulldown': {
    name: "Straight-arm Pulldown",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'dumbbell-shoulder-press': {
    name: "Dumbbell Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'dumbbell',
  },
  'barbell-overhead-press': {
    name: "Barbell Overhead Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","core"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'lateral-raises': {
    name: "Lateral Raises",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'front-raises': {
    name: "Front Raises",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'rear-delt-fly': {
    name: "Rear Delt Fly",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'face-pulls': {
    name: "Face Pulls",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'dumbbell-bicep-curl': {
    name: "Dumbbell Bicep Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'hammer-curl': {
    name: "Hammer Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'ez-bar-curl': {
    name: "EZ Bar Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'preacher-curl': {
    name: "Preacher Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'cable-bicep-curl': {
    name: "Cable Bicep Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'rope-triceps-pushdown': {
    name: "Rope Triceps Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'straight-bar-pushdown': {
    name: "Straight Bar Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'overhead-cable-extension': {
    name: "Overhead Cable Triceps Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'skull-crushers': {
    name: "Skull Crushers",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'close-grip-bench-press': {
    name: "Close-grip Bench Press",
    primary: 'triceps',
    groups: ["triceps","chest"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'barbell-squat': {
    name: "Barbell Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'barbell',
  },
  'leg-press': {
    name: "Leg Press",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'squat',
    equipment: 'machine',
  },
  'romanian-deadlift': {
    name: "Romanian Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'leg-extension': {
    name: "Leg Extension",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'leg-curl': {
    name: "Leg Curl",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'walking-lunges': {
    name: "Walking Lunges",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'standing-calf-raises': {
    name: "Standing Calf Raises",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'hip-thrust': {
    name: "Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'cable-crunch': {
    name: "Cable Crunch",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'cable',
  },
  'hanging-knee-raises': {
    name: "Hanging Knee Raises",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'plank': {
    name: "Plank",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'ab-wheel-rollout': {
    name: "Ab Wheel Rollout",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
};

/** Resolve an exercise id, falling back to a neutral entry for custom ones. */
export function metaFor(exerciseId: string, fallbackName?: string | null): ExerciseMeta {
  return (
    EXERCISE_META[exerciseId] ?? {
      name: fallbackName || exerciseId,
      primary: 'unknown',
      groups: [],
      category: 'unknown',
      equipment: 'unknown',
    }
  );
}
