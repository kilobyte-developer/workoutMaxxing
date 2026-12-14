/**
 * The exercise catalogue, as data.
 *
 * The catalogue is a hand-maintained JSON file of 200+ entries that three
 * separate consumers read: the app's screens, the SQLite layer (which stores
 * only the id and a name snapshot), and the Edge Functions (through the
 * generated `exerciseMeta.ts`). A typo in one field does not fail the
 * typecheck — `exercises.json` is imported as an untyped JSON module and cast
 * — so it fails silently at runtime, in one screen, for one exercise.
 *
 * These tests are the type system the JSON file does not have:
 *
 * **Every enum value must be one the app knows.** An unrecognised region
 * silently fails to tint the anatomy figure; an unrecognised equipment or
 * category renders as a raw snake_case string in a badge, because both label
 * maps fall back to the key.
 *
 * **Ids are permanent.** `workout_sets.exercise_id` is a plain text column
 * holding these ids, so renaming or removing one orphans history. The guard
 * here is uniqueness and shape; `exerciseOrFallback` covers the orphan case.
 *
 * **`loadType` and `bodyweightFactor` must agree.** `effectiveLoadKg` adds a
 * share of bodyweight for `bodyweight` and subtracts it for `assisted`,
 * defaulting that share to 0.65 when it is absent. A bodyweight exercise with
 * no factor is therefore not a type error, just a wrong number in every volume
 * total it ever appears in.
 */

import catalogueJson from '@/data/exercises.json';
import {
  BUNDLED_EXERCISES,
  CATALOGUE_VERSION,
  allExercises,
  buildCustomExercise,
  exerciseById,
  exerciseCountByMuscleGroup,
  exerciseOrFallback,
  exercisesForMuscleGroup,
  exercisesForMuscleGroups,
  registerCustomExercises,
  searchExercises,
} from '@/data/exerciseCatalog';
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_GROUP_IDS,
  REGION_LABELS,
} from '@/constants/muscles';
import { bestViewFor } from '@/components/anatomy/regions';
import { defaultTargetsFor } from '@/database/repositories/planRepo';
import { effectiveLoadKg, setVolumeKg, weightStepFor } from '@/utils/volume';
import { estimateStrengthSetCalories } from '@/utils/calories';
import type { Exercise, MuscleGroup } from '@/types';

const EQUIPMENT_IDS = Object.keys(EQUIPMENT_LABELS);
/** Every region the illustration and the muscle chips can name. */
const REGION_IDS = Object.keys(REGION_LABELS);
const CATEGORY_IDS = Object.keys(CATEGORY_LABELS);
const LOAD_TYPES = ['external', 'bodyweight', 'assisted', 'isometric'];
const VIEWS = ['front', 'back'];

const exercises = BUNDLED_EXERCISES;

/** Every catalogue entry, as a table so a failure names the offender. */
const cases: [string, Exercise][] = exercises.map((exercise) => [exercise.id, exercise]);

afterEach(() => {
  // Several tests register custom exercises into the shared module-level
  // index. Clearing it keeps them from leaking into each other.
  registerCustomExercises([]);
});

describe('catalogue shape', () => {
  it('is a non-trivial catalogue covering every muscle group', () => {
    expect(exercises.length).toBeGreaterThanOrEqual(200);
    expect(CATALOGUE_VERSION).toBeGreaterThanOrEqual(2);

    const counts = exerciseCountByMuscleGroup();
    for (const group of MUSCLE_GROUP_IDS) {
      // Every group needs enough entries that a user can build a session from
      // it without the catalogue forcing a particular exercise on them.
      expect(counts[group] ?? 0).toBeGreaterThanOrEqual(10);
    }
  });

  it('has a unique id and a unique name for every entry', () => {
    const ids = exercises.map((exercise) => exercise.id);
    const names = exercises.map((exercise) => exercise.name.toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it('carries the same entries in the JSON file and the frozen export', () => {
    const raw = (catalogueJson as unknown as { exercises: Exercise[] }).exercises;
    expect(raw.length).toBe(exercises.length);
    expect(raw.map((entry) => entry.id).sort()).toEqual(
      exercises.map((entry) => entry.id).sort(),
    );
  });

  it('freezes bundled entries so no screen can mutate the shared catalogue', () => {
    const [first] = exercises;
    expect(first).toBeDefined();
    expect(Object.isFrozen(first)).toBe(true);
    expect(first?.isCustom).toBe(false);
  });
});

describe.each(cases)('%s', (id, exercise) => {
  it('uses only ids, enum values and regions the app knows', () => {
    expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(exercise.name.trim()).toBe(exercise.name);
    expect(exercise.name.length).toBeGreaterThan(2);

    expect(MUSCLE_GROUP_IDS).toContain(exercise.primaryMuscleGroup);
    expect(EQUIPMENT_IDS).toContain(exercise.equipment);
    expect(CATEGORY_IDS).toContain(exercise.category);
    expect(LOAD_TYPES).toContain(exercise.loadType);
    expect(VIEWS).toContain(exercise.anatomyView);

    // Both label maps fall back to the raw key, so an unknown value renders as
    // snake_case in a badge rather than failing.
    expect(EQUIPMENT_LABELS[exercise.equipment]).toBeDefined();
    expect(CATEGORY_LABELS[exercise.category]).toBeDefined();
  });

  it('lists muscle groups that include its own primary group, without repeats', () => {
    expect(exercise.muscleGroups.length).toBeGreaterThan(0);
    expect(exercise.muscleGroups).toContain(exercise.primaryMuscleGroup);
    expect(new Set(exercise.muscleGroups).size).toBe(exercise.muscleGroups.length);
    for (const group of exercise.muscleGroups) expect(MUSCLE_GROUP_IDS).toContain(group);
  });

  it('highlights regions the anatomy figure can draw, with no region counted twice', () => {
    expect(exercise.primaryRegions.length).toBeGreaterThan(0);
    for (const region of exercise.primaryRegions) expect(REGION_IDS).toContain(region);
    for (const region of exercise.secondaryRegions) expect(REGION_IDS).toContain(region);

    // A region in both lists would be tinted twice at different opacities.
    const overlap = exercise.primaryRegions.filter((region) =>
      exercise.secondaryRegions.includes(region),
    );
    expect(overlap).toEqual([]);
    expect(new Set(exercise.primaryRegions).size).toBe(exercise.primaryRegions.length);
    expect(new Set(exercise.secondaryRegions).size).toBe(exercise.secondaryRegions.length);
  });

  it('carries a description and usable instructions', () => {
    expect(exercise.description.length).toBeGreaterThanOrEqual(20);
    expect(exercise.instructions.length).toBeGreaterThanOrEqual(3);
    for (const step of exercise.instructions) {
      expect(step.trim().length).toBeGreaterThan(10);
    }
  });

  it('has a MET inside the Compendium resistance-training range', () => {
    expect(Number.isFinite(exercise.met)).toBe(true);
    expect(exercise.met).toBeGreaterThanOrEqual(2);
    expect(exercise.met).toBeLessThanOrEqual(10);
  });

  it('declares a bodyweight share exactly when the load type needs one', () => {
    const needsFactor =
      exercise.loadType === 'bodyweight' || exercise.loadType === 'assisted';
    if (needsFactor) {
      // Without this the volume maths silently falls back to 0.65.
      expect(typeof exercise.bodyweightFactor).toBe('number');
      expect(exercise.bodyweightFactor).toBeGreaterThan(0);
      expect(exercise.bodyweightFactor).toBeLessThanOrEqual(1);
    } else {
      expect(exercise.bodyweightFactor).toBeUndefined();
    }
  });

  it('produces finite volume, load and calorie figures', () => {
    const load = effectiveLoadKg(exercise, 40, 82);
    expect(Number.isFinite(load)).toBe(true);
    expect(load).toBeGreaterThanOrEqual(0);

    const volume = setVolumeKg(exercise, 40, 10, 82);
    expect(Number.isFinite(volume)).toBe(true);
    expect(volume).toBeGreaterThanOrEqual(0);

    // Isometric holds carry no load x reps volume by design.
    if (exercise.loadType === 'isometric') expect(volume).toBe(0);

    const { calories, durationSeconds } = estimateStrengthSetCalories({
      exercise,
      reps: 10,
      bodyWeightKg: 82,
    });
    expect(Number.isFinite(calories)).toBe(true);
    expect(calories).toBeGreaterThan(0);
    expect(durationSeconds).toBeGreaterThan(0);

    expect(weightStepFor(exercise)).toBeGreaterThan(0);
  });

  it('gets plan targets that make sense for how it is loaded', () => {
    const targets = defaultTargetsFor(exercise);
    expect(targets.sets).toBeGreaterThan(0);
    expect(targets.repsMin).toBeGreaterThan(0);
    expect(targets.repsMax).toBeGreaterThanOrEqual(targets.repsMin);
    expect(targets.restSeconds).toBeGreaterThan(0);

    // For an isometric the reps field holds seconds, so a 10-15 "rep" default
    // would prescribe a 10-second plank.
    if (exercise.loadType === 'isometric') {
      expect(targets.repsMin).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('load semantics across the whole catalogue', () => {
  it('adds bodyweight for bodyweight work and subtracts it for assisted work', () => {
    const bodyWeight = 80;
    for (const exercise of exercises) {
      const load = effectiveLoadKg(exercise, 20, bodyWeight);
      const share = (exercise.bodyweightFactor ?? 0.65) * bodyWeight;
      switch (exercise.loadType) {
        case 'external':
          expect(load).toBe(20);
          break;
        case 'bodyweight':
          expect(load).toBeCloseTo(share + 20, 6);
          break;
        case 'assisted':
          expect(load).toBeCloseTo(share - 20, 6);
          break;
        case 'isometric':
          expect(load).toBe(0);
          break;
      }
    }
  });

  it('never returns a negative load when the assist exceeds bodyweight', () => {
    const assisted = exercises.filter((exercise) => exercise.loadType === 'assisted');
    expect(assisted.length).toBeGreaterThan(0);
    for (const exercise of assisted) {
      expect(effectiveLoadKg(exercise, 500, 80)).toBe(0);
    }
  });

  it('treats a missing body weight as zero added load rather than NaN', () => {
    for (const exercise of exercises) {
      expect(effectiveLoadKg(exercise, 0, 0)).toBe(0);
      expect(Number.isNaN(effectiveLoadKg(exercise, 0, 0))).toBe(false);
    }
  });
});

describe('variation coverage', () => {
  /** Ids whose name contains every one of the given words. */
  const matching = (...words: string[]) =>
    exercises.filter((exercise) => {
      const name = exercise.name.toLowerCase();
      return words.every((word) => name.includes(word));
    });

  it.each([
    ['chest', 'barbell'],
    ['chest', 'dumbbell'],
    ['chest', 'cable'],
    ['chest', 'machine'],
    ['chest', 'bodyweight'],
    ['back', 'barbell'],
    ['back', 'dumbbell'],
    ['back', 'cable'],
    ['back', 'machine'],
    ['back', 'bodyweight'],
    ['shoulders', 'barbell'],
    ['shoulders', 'dumbbell'],
    ['shoulders', 'cable'],
    ['shoulders', 'machine'],
    ['biceps', 'dumbbell'],
    ['biceps', 'cable'],
    ['triceps', 'cable'],
    ['triceps', 'dumbbell'],
    ['legs', 'barbell'],
    ['legs', 'machine'],
    ['legs', 'dumbbell'],
    ['glutes', 'cable'],
    ['glutes', 'machine'],
    ['core', 'cable'],
    ['core', 'bodyweight'],
  ])('offers %s work with %s', (group, equipment) => {
    const found = exercises.filter(
      (exercise) =>
        exercise.muscleGroups.includes(group as MuscleGroup) &&
        exercise.equipment === equipment,
    );
    expect(found.length).toBeGreaterThan(0);
  });

  it('covers flat, incline and decline for both barbell and dumbbell pressing', () => {
    for (const implement of ['barbell', 'dumbbell'] as const) {
      const presses = exercises.filter(
        (exercise) =>
          exercise.equipment === implement &&
          exercise.muscleGroups.includes('chest') &&
          exercise.category === 'horizontal_push',
      );
      const names = presses.map((exercise) => exercise.name.toLowerCase()).join(' | ');
      expect(names).toContain('incline');
      expect(names).toContain('decline');
      // The flat variant is the one named neither way.
      expect(
        presses.some(
          (exercise) =>
            !exercise.name.toLowerCase().includes('incline') &&
            !exercise.name.toLowerCase().includes('decline'),
        ),
      ).toBe(true);
    }
  });

  it('covers the three cable fly angles', () => {
    expect(matching('cable', 'fly').length).toBeGreaterThanOrEqual(3);
    expect(exerciseById('low-to-high-cable-fly')).toBeDefined();
    expect(exerciseById('high-to-low-cable-fly')).toBeDefined();
    expect(exerciseById('cable-chest-fly')).toBeDefined();
  });

  it('biases the regions each press angle claims to bias', () => {
    // An incline press that highlights the lower pec is a data entry error the
    // illustration would show and nothing else would catch.
    //
    // Two exclusions, both real rather than convenient. A *push-up* named for
    // an angle is named for where the feet are, not where the load goes:
    // decline push-ups put the feet up, which presses at an incline angle and
    // biases the upper pec — the opposite of a decline bench press. And a dip
    // is a chest movement or a triceps movement depending on torso lean, so
    // only the chest-primary ones owe a pec_lower highlight.
    for (const exercise of exercises) {
      const name = exercise.name.toLowerCase();
      if (exercise.primaryMuscleGroup !== 'chest') continue;
      if (name.includes('push-up')) continue;

      if (name.includes('incline') || name.includes('low-to-high')) {
        expect([exercise.id, exercise.primaryRegions]).toEqual([exercise.id, ['pec_upper']]);
      }
      if (name.includes('decline') || name.includes('high-to-low') || name.includes('dips')) {
        expect([exercise.id, exercise.primaryRegions]).toEqual([exercise.id, ['pec_lower']]);
      }
    }
  });

  it('points a feet-elevated push-up at the upper chest, not the lower', () => {
    // Guards the exclusion above: the naming really is inverted, and someone
    // "correcting" it to pec_lower would be making the data wrong.
    expect(exerciseById('decline-push-ups')?.primaryRegions).toEqual(['pec_upper']);
    expect(exerciseById('incline-push-ups')?.primaryRegions).toEqual([
      'pec_lower',
      'pec_upper',
    ]);
  });

  it('shows pulling work on the back view', () => {
    for (const exercise of exercises) {
      if (exercise.category === 'vertical_pull' || exercise.category === 'horizontal_pull') {
        expect(exercise.anatomyView).toBe('back');
      }
    }
  });

  it('declares the view that actually shows its primary regions', () => {
    // `bestViewFor` overrides a wrong `anatomyView` at render time, so a
    // mismatch is invisible in the UI but means the JSON disagrees with
    // itself — and the override only breaks the tie, it does not fix a
    // deliberate wrong answer in the figure's chips.
    for (const exercise of exercises) {
      expect([exercise.id, bestViewFor(exercise.primaryRegions, exercise.anatomyView)]).toEqual([
        exercise.id,
        exercise.anatomyView,
      ]);
    }
  });
});

describe('queries over a large catalogue', () => {
  it('orders a group with its primary exercises first, then alphabetically', () => {
    const chest = exercisesForMuscleGroup('chest');
    expect(chest.length).toBeGreaterThan(20);

    const firstSecondary = chest.findIndex(
      (exercise) => exercise.primaryMuscleGroup !== 'chest',
    );
    const lastPrimary = chest.reduce(
      (last, exercise, index) => (exercise.primaryMuscleGroup === 'chest' ? index : last),
      -1,
    );
    if (firstSecondary !== -1) expect(lastPrimary).toBeLessThan(firstSecondary);

    const primaries = chest
      .filter((exercise) => exercise.primaryMuscleGroup === 'chest')
      .map((exercise) => exercise.name);
    expect(primaries).toEqual([...primaries].sort((a, b) => a.localeCompare(b)));
  });

  it('de-duplicates an exercise that serves both selected groups', () => {
    const combined = exercisesForMuscleGroups(['chest', 'triceps']);
    const ids = combined.map((exercise) => exercise.id);
    expect(new Set(ids).size).toBe(ids.length);

    // Bench press counts towards both, and must appear once.
    expect(ids.filter((id) => id === 'barbell-bench-press')).toHaveLength(1);
  });

  it('finds exercises by name, equipment and muscle group', () => {
    expect(searchExercises('incline').length).toBeGreaterThan(3);
    expect(searchExercises('smith_machine').length).toBeGreaterThan(3);
    expect(searchExercises('glutes').length).toBeGreaterThan(5);

    // Case and surrounding whitespace must not matter.
    expect(searchExercises('  INCLINE ').length).toBe(searchExercises('incline').length);
    // An empty query returns the pool rather than nothing.
    expect(searchExercises('').length).toBe(allExercises().length);
    expect(searchExercises('   ').length).toBe(allExercises().length);
    expect(searchExercises('zzzzz-not-a-real-exercise')).toEqual([]);
  });

  it('scopes a search to the selected groups', () => {
    const scoped = searchExercises('press', ['legs']);
    for (const exercise of scoped) expect(exercise.muscleGroups).toContain('legs');
    expect(scoped.some((exercise) => exercise.id === 'leg-press')).toBe(true);
    expect(scoped.some((exercise) => exercise.id === 'barbell-bench-press')).toBe(false);
  });
});

describe('custom exercises alongside the bundled set', () => {
  it('merges customs in, sorts them last and resolves them by id', () => {
    const custom = buildCustomExercise({
      id: 'custom-1',
      name: 'Aardvark Press',
      primaryMuscleGroup: 'chest',
      equipment: 'other',
    });
    registerCustomExercises([custom]);

    expect(allExercises().length).toBe(exercises.length + 1);
    expect(exerciseById('custom-1')?.name).toBe('Aardvark Press');

    // Alphabetically first, but custom, so it must sort last *within* the
    // exercises whose primary group is chest. Entries that only reach the
    // chest as a secondary group — triceps dips, close-grip bench — sort
    // after all of those, custom included, because the primary-group test runs
    // before the custom test.
    const chest = exercisesForMuscleGroup('chest');
    const primaryChest = chest.filter(
      (exercise) => exercise.primaryMuscleGroup === 'chest',
    );
    expect(primaryChest[primaryChest.length - 1]?.id).toBe('custom-1');
    expect(chest.indexOf(custom)).toBeLessThan(
      chest.findIndex((exercise) => exercise.primaryMuscleGroup !== 'chest'),
    );
  });

  it('replaces the previous custom set rather than appending to it', () => {
    registerCustomExercises([
      buildCustomExercise({
        id: 'custom-1',
        name: 'First',
        primaryMuscleGroup: 'back',
        equipment: 'other',
      }),
    ]);
    registerCustomExercises([
      buildCustomExercise({
        id: 'custom-2',
        name: 'Second',
        primaryMuscleGroup: 'back',
        equipment: 'other',
      }),
    ]);

    expect(exerciseById('custom-1')).toBeUndefined();
    expect(exerciseById('custom-2')).toBeDefined();
    expect(allExercises().length).toBe(exercises.length + 1);
  });

  it('builds a custom entry that behaves like a bundled one everywhere', () => {
    for (const group of MUSCLE_GROUP_IDS) {
      const custom = buildCustomExercise({
        id: `custom-${group}`,
        name: `  ${group} thing  `,
        primaryMuscleGroup: group,
        equipment: 'other',
      });

      expect(custom.name).toBe(`${group} thing`);
      expect(custom.isCustom).toBe(true);
      expect(custom.muscleGroups).toEqual([group]);
      expect(custom.primaryRegions.length).toBeGreaterThan(0);
      for (const region of custom.primaryRegions) expect(REGION_IDS).toContain(region);
      expect(VIEWS).toContain(custom.anatomyView);
      expect(defaultTargetsFor(custom).sets).toBeGreaterThan(0);
      expect(Number.isFinite(effectiveLoadKg(custom, 10, 80))).toBe(true);
    }
  });

  it('falls back to the snapshot name for an exercise no longer in the catalogue', () => {
    const fallback = exerciseOrFallback('deleted-exercise', 'Deleted Thing');
    expect(fallback.name).toBe('Deleted Thing');
    expect(fallback.isCustom).toBe(true);
    expect(Number.isFinite(effectiveLoadKg(fallback, 50, 80))).toBe(true);
    expect(defaultTargetsFor(fallback).sets).toBeGreaterThan(0);

    // With no snapshot at all it must still render something, not "undefined".
    expect(exerciseOrFallback('deleted-exercise').name).toBe('Unknown exercise');
    expect(exerciseOrFallback('deleted-exercise', null).name).toBe('Unknown exercise');
    expect(exerciseOrFallback('deleted-exercise', '').name).toBe('Unknown exercise');
  });

  it('prefers a real catalogue entry over the fallback', () => {
    const real = exerciseOrFallback('barbell-bench-press', 'Stale Snapshot Name');
    expect(real.name).toBe('Barbell Bench Press');
    expect(real.isCustom).toBe(false);
  });
});
