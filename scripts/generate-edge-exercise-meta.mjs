#!/usr/bin/env node
/**
 * Generates `supabase/functions/_shared/exerciseMeta.ts` from the bundled
 * exercise catalogue.
 *
 * Why this exists: the Edge Functions receive `exercise_id` strings from the
 * database, but the mapping from an exercise to its muscle groups and movement
 * pattern lives in `src/data/exercises.json`. The functions need that mapping
 * to compute per-muscle-group volume and to spot duplicated movement patterns.
 *
 * Generating the file instead of hand-maintaining a second copy means the two
 * can never drift. Re-run after editing the catalogue:
 *
 *     npm run exercises:sync
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const source = resolve(root, 'src/data/exercises.json');
const target = resolve(root, 'supabase/functions/_shared/exerciseMeta.ts');

const catalogue = JSON.parse(readFileSync(source, 'utf8'));

if (!Array.isArray(catalogue.exercises) || catalogue.exercises.length === 0) {
  throw new Error('exercises.json contains no exercises.');
}

const entries = catalogue.exercises
  .map((exercise) => {
    const groups = JSON.stringify(exercise.muscleGroups ?? []);
    return [
      `  '${exercise.id}': {`,
      `    name: ${JSON.stringify(exercise.name)},`,
      `    primary: '${exercise.primaryMuscleGroup}',`,
      `    groups: ${groups},`,
      `    category: '${exercise.category}',`,
      `    equipment: '${exercise.equipment}',`,
      `  },`,
    ].join('\n');
  })
  .join('\n');

const output = `/**
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Produced from \`src/data/exercises.json\` by
 * \`scripts/generate-edge-exercise-meta.mjs\`. Run \`npm run exercises:sync\`
 * after changing the catalogue.
 *
 * The Edge Functions need to resolve an \`exercise_id\` to its muscle groups and
 * movement pattern in order to compute per-muscle-group volume and to notice
 * duplicated movement patterns in a plan. Custom exercises are not here; the
 * functions read those from the \`custom_exercises\` table at request time.
 *
 * Catalogue version: ${catalogue.version}
 * Exercises: ${catalogue.exercises.length}
 */

export interface ExerciseMeta {
  name: string;
  primary: string;
  groups: string[];
  category: string;
  equipment: string;
}

export const EXERCISE_META: Record<string, ExerciseMeta> = {
${entries}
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
`;

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, output, 'utf8');

console.log(
  `Wrote ${target.replace(root, '.')} with ${catalogue.exercises.length} exercises (catalogue v${catalogue.version}).`,
);
