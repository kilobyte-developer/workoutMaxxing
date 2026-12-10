/**
 * Custom exercise repository.
 *
 * Custom exercises are stored as rows and merged into the in-memory catalogue
 * at startup, so they behave exactly like bundled exercises everywhere else in
 * the app. Historical sets reference them by id and also carry an
 * `exercise_name_snapshot`, so deleting one never corrupts past workouts.
 */

import type { Equipment, Exercise, LoadType, MuscleGroup, UUID } from '@/types';
import { all, parseJsonColumn } from '../sqlite/db';
import { saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { buildCustomExercise, registerCustomExercises } from '@/data/exerciseCatalog';

interface Row {
  id: string;
  user_id: string;
  name: string;
  primary_muscle_group: string;
  muscle_groups: string;
  equipment: string;
  load_type: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

function toExercise(row: Row): Exercise {
  const base = buildCustomExercise({
    id: row.id,
    name: row.name,
    primaryMuscleGroup: row.primary_muscle_group as MuscleGroup,
    equipment: row.equipment as Equipment,
    loadType: row.load_type as LoadType,
    description: row.description ?? undefined,
  });
  const groups = parseJsonColumn<MuscleGroup[]>(row.muscle_groups, []);
  return {
    ...base,
    muscleGroups: groups.length > 0 ? groups : base.muscleGroups,
  };
}

export async function getCustomExercises(userId: UUID): Promise<Exercise[]> {
  const rows = await all<Row>(
    `SELECT * FROM custom_exercises
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY name ASC`,
    [userId],
  );
  return rows.map(toExercise);
}

/**
 * Load the user's custom exercises into the shared catalogue. Called once after
 * sign-in and again after a custom exercise is created.
 */
export async function loadCustomExercises(userId: UUID): Promise<Exercise[]> {
  const exercises = await getCustomExercises(userId);
  registerCustomExercises(exercises);
  return exercises;
}

export interface CreateCustomExerciseInput {
  userId: UUID;
  name: string;
  primaryMuscleGroup: MuscleGroup;
  equipment: Equipment;
  loadType?: LoadType;
  description?: string;
  /** Additional groups this exercise contributes to. */
  muscleGroups?: MuscleGroup[];
}

export async function createCustomExercise(
  input: CreateCustomExerciseInput,
): Promise<Exercise> {
  const now = new Date().toISOString();
  const id = newId();
  const groups = Array.from(
    new Set<MuscleGroup>([input.primaryMuscleGroup, ...(input.muscleGroups ?? [])]),
  );

  await saveRecord('custom_exercises', {
    id,
    user_id: input.userId,
    name: input.name.trim(),
    primary_muscle_group: input.primaryMuscleGroup,
    muscle_groups: JSON.stringify(groups),
    equipment: input.equipment,
    load_type: input.loadType ?? 'external',
    description: input.description?.trim() ?? null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  });

  await loadCustomExercises(input.userId);

  const created = buildCustomExercise({
    id,
    name: input.name,
    primaryMuscleGroup: input.primaryMuscleGroup,
    equipment: input.equipment,
    loadType: input.loadType,
    description: input.description,
  });
  return { ...created, muscleGroups: groups };
}
