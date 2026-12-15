/**
 * Exercise catalogue access.
 *
 * The bundled JSON is the source of truth for stock exercises; user-created
 * exercises are loaded from SQLite at startup and merged in here. Nothing in
 * the UI ever hardcodes an exercise name — screens resolve names through
 * `exerciseById`, and historical rows carry their own `exercise_name_snapshot`
 * so renaming or removing a catalogue entry can never corrupt past workouts.
 */

import type { Exercise, MuscleGroup } from '@/types';
import catalogueJson from './exercises.json';

interface CatalogueFile {
  version: number;
  notes?: string;
  exercises: Exercise[];
}

const bundled = catalogueJson as unknown as CatalogueFile;

export const CATALOGUE_VERSION = bundled.version;

/** Stock exercises, frozen so no screen can mutate the shared catalogue. */
export const BUNDLED_EXERCISES: readonly Exercise[] = Object.freeze(
  bundled.exercises.map((exercise) => Object.freeze({ ...exercise, isCustom: false })),
);

/** Custom exercises registered from the local database at startup. */
let customExercises: Exercise[] = [];

const index = new Map<string, Exercise>();

function rebuildIndex(): void {
  index.clear();
  for (const exercise of BUNDLED_EXERCISES) index.set(exercise.id, exercise);
  for (const exercise of customExercises) index.set(exercise.id, exercise);
}

rebuildIndex();

/**
 * Replace the set of custom exercises. Called once after the local database
 * opens, and again whenever the user adds one.
 */
export function registerCustomExercises(exercises: Exercise[]): void {
  customExercises = exercises.map((exercise) => ({ ...exercise, isCustom: true }));
  rebuildIndex();
}

export function allExercises(): Exercise[] {
  return [...BUNDLED_EXERCISES, ...customExercises];
}

export function exerciseById(id: string): Exercise | undefined {
  return index.get(id);
}

/**
 * Resolve an exercise for display, falling back to a minimal synthetic entry
 * built from the snapshot name. A workout logged against an exercise that has
 * since been deleted still renders correctly rather than showing "undefined".
 */
export function exerciseOrFallback(id: string, snapshotName?: string | null): Exercise {
  const found = index.get(id);
  if (found) return found;
  return {
    id,
    name: snapshotName || 'Unknown exercise',
    primaryMuscleGroup: 'core',
    muscleGroups: [],
    primaryRegions: [],
    secondaryRegions: [],
    equipment: 'other',
    category: 'isolation',
    anatomyView: 'front',
    description: 'This exercise is no longer in the catalogue. Its recorded sets are unaffected.',
    instructions: [],
    met: 3.5,
    loadType: 'external',
    isCustom: true,
  };
}

/** Exercises whose `muscleGroups` include the given group, custom ones last. */
export function exercisesForMuscleGroup(group: MuscleGroup): Exercise[] {
  return allExercises()
    .filter((exercise) => exercise.muscleGroups.includes(group))
    .sort((a, b) => {
      // Primary-group exercises first, then alphabetical, custom at the end.
      const aPrimary = a.primaryMuscleGroup === group ? 0 : 1;
      const bPrimary = b.primaryMuscleGroup === group ? 0 : 1;
      if (aPrimary !== bPrimary) return aPrimary - bPrimary;
      if (!!a.isCustom !== !!b.isCustom) return a.isCustom ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
}

/** Exercises for one or two selected groups, de-duplicated and ordered. */
export function exercisesForMuscleGroups(groups: MuscleGroup[]): Exercise[] {
  const seen = new Set<string>();
  const result: Exercise[] = [];
  for (const group of groups) {
    for (const exercise of exercisesForMuscleGroup(group)) {
      if (!seen.has(exercise.id)) {
        seen.add(exercise.id);
        result.push(exercise);
      }
    }
  }
  return result;
}

export function searchExercises(query: string, groups?: MuscleGroup[]): Exercise[] {
  const needle = query.trim().toLowerCase();
  const pool = groups && groups.length > 0 ? exercisesForMuscleGroups(groups) : allExercises();
  if (needle === '') return pool;
  return pool.filter(
    (exercise) =>
      exercise.name.toLowerCase().includes(needle) ||
      exercise.equipment.toLowerCase().includes(needle) ||
      exercise.primaryMuscleGroup.includes(needle),
  );
}

/**
 * Move exercises the user has performed to the top of a list.
 *
 * `performedIds` is most recent first (see `getPerformedExerciseIds`), and the
 * performed entries keep that order. Everything else keeps the order it came
 * in, so the catalogue's own grouping and alphabetical order still hold below
 * them. Ids in `performedIds` that are not in `exercises` are ignored, which
 * is what keeps a triceps day showing only triceps work at the top.
 */
export function performedFirst(
  exercises: readonly Exercise[],
  performedIds: readonly string[],
): Exercise[] {
  if (performedIds.length === 0) return [...exercises];
  const rank = new Map<string, number>();
  performedIds.forEach((id, position) => {
    if (!rank.has(id)) rank.set(id, position);
  });
  const performed: Exercise[] = [];
  const rest: Exercise[] = [];
  for (const exercise of exercises) {
    (rank.has(exercise.id) ? performed : rest).push(exercise);
  }
  performed.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  return [...performed, ...rest];
}

/** Group counts for the planner's muscle-group picker. */
export function exerciseCountByMuscleGroup(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const exercise of allExercises()) {
    for (const group of exercise.muscleGroups) {
      counts[group] = (counts[group] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Build a custom exercise from the minimal input the "add your own" form
 * collects, filling the rest of the metadata with safe defaults so custom
 * entries behave identically to bundled ones everywhere else.
 */
export function buildCustomExercise(input: {
  id: string;
  name: string;
  primaryMuscleGroup: MuscleGroup;
  equipment: Exercise['equipment'];
  loadType?: Exercise['loadType'];
  description?: string;
}): Exercise {
  const groupRegions = CUSTOM_DEFAULT_REGIONS[input.primaryMuscleGroup];
  return {
    id: input.id,
    name: input.name.trim(),
    primaryMuscleGroup: input.primaryMuscleGroup,
    muscleGroups: [input.primaryMuscleGroup],
    primaryRegions: groupRegions,
    secondaryRegions: [],
    equipment: input.equipment,
    category: 'isolation',
    anatomyView: groupRegions.length > 0 && CUSTOM_VIEW[input.primaryMuscleGroup] === 'back' ? 'back' : 'front',
    description: input.description?.trim() || 'Custom exercise.',
    instructions: [],
    // Mid-range resistance-training MET: honest default for an unknown movement.
    met: 4,
    loadType: input.loadType ?? 'external',
    isCustom: true,
  };
}

const CUSTOM_DEFAULT_REGIONS: Record<MuscleGroup, Exercise['primaryRegions']> = {
  chest: ['pec_lower', 'pec_upper'],
  back: ['lat', 'traps_mid'],
  shoulders: ['delt_front', 'delt_side'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  legs: ['quad', 'hamstring'],
  glutes: ['glute'],
  core: ['abs_upper', 'abs_lower'],
};

const CUSTOM_VIEW: Record<MuscleGroup, 'front' | 'back'> = {
  chest: 'front',
  back: 'back',
  shoulders: 'front',
  biceps: 'front',
  triceps: 'back',
  legs: 'front',
  glutes: 'back',
  core: 'front',
};
