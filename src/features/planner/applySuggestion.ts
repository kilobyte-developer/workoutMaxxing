/**
 * Applying an AI suggestion to a plan.
 *
 * This is the *only* code path that lets an AI recommendation modify a plan,
 * and it runs exclusively in response to the user tapping "Accept" on that
 * specific suggestion. Rejecting a suggestion, or leaving it alone, changes
 * nothing. The analysis itself is stored read-only.
 *
 * Every action validates its own preconditions and returns a plain-language
 * reason when it cannot be applied, so an accepted suggestion either does what
 * it said or explains why it did not.
 */

import type { PlanSuggestion, WeekPlanDetail } from '@/types';
import { exerciseById } from '@/data/exerciseCatalog';
import {
  addPlannedExercise,
  removePlannedExercise,
  setRestDay,
  updatePlannedExercise,
} from '@/database/repositories/planRepo';

export type ApplyOutcome =
  | { ok: true; description: string }
  | { ok: false; reason: string };

export async function applySuggestion(
  suggestion: PlanSuggestion,
  plan: WeekPlanDetail,
): Promise<ApplyOutcome> {
  const target = suggestion.targetDate
    ? plan.days.find((entry) => entry.day.workout_date === suggestion.targetDate)
    : undefined;

  switch (suggestion.action) {
    case 'remove_exercise': {
      if (!target) return { ok: false, reason: 'That day is not part of this plan.' };
      const entry = target.exercises.find(
        (exercise) => exercise.exercise_id === suggestion.targetExerciseId,
      );
      if (!entry) {
        return { ok: false, reason: 'That exercise is no longer planned for this day.' };
      }
      await removePlannedExercise(entry.id);
      return { ok: true, description: `Removed ${entry.exercise_name_snapshot}.` };
    }

    case 'replace_exercise': {
      if (!target) return { ok: false, reason: 'That day is not part of this plan.' };
      const entry = target.exercises.find(
        (exercise) => exercise.exercise_id === suggestion.targetExerciseId,
      );
      if (!entry) {
        return { ok: false, reason: 'That exercise is no longer planned for this day.' };
      }
      const replacement = suggestion.replacementExerciseId
        ? exerciseById(suggestion.replacementExerciseId)
        : undefined;
      if (!replacement) {
        return {
          ok: false,
          reason: 'The suggested replacement is not in the exercise catalogue.',
        };
      }
      await removePlannedExercise(entry.id);
      await addPlannedExercise(target.day, replacement);
      return {
        ok: true,
        description: `Replaced ${entry.exercise_name_snapshot} with ${replacement.name}.`,
      };
    }

    case 'add_exercise': {
      if (!target) return { ok: false, reason: 'That day is not part of this plan.' };
      const id = suggestion.replacementExerciseId ?? suggestion.targetExerciseId;
      const exercise = id ? exerciseById(id) : undefined;
      if (!exercise) {
        return { ok: false, reason: 'The suggested exercise is not in the catalogue.' };
      }
      if (target.exercises.some((entry) => entry.exercise_id === exercise.id)) {
        return { ok: false, reason: `${exercise.name} is already planned for this day.` };
      }
      await addPlannedExercise(target.day, exercise);
      return { ok: true, description: `Added ${exercise.name}.` };
    }

    case 'reduce_volume':
    case 'increase_volume': {
      if (!target) return { ok: false, reason: 'That day is not part of this plan.' };
      if (suggestion.suggestedSets == null) {
        return { ok: false, reason: 'The suggestion did not include a set count.' };
      }
      // Without a specific exercise, the change applies to the whole day.
      const entries = suggestion.targetExerciseId
        ? target.exercises.filter(
            (exercise) => exercise.exercise_id === suggestion.targetExerciseId,
          )
        : target.exercises;

      if (entries.length === 0) {
        return { ok: false, reason: 'There are no exercises to adjust on that day.' };
      }

      for (const entry of entries) {
        await updatePlannedExercise(entry, { target_sets: suggestion.suggestedSets });
      }
      return {
        ok: true,
        description: `Set ${entries.length === 1 ? entries[0]!.exercise_name_snapshot : `${entries.length} exercises`} to ${suggestion.suggestedSets} sets.`,
      };
    }

    case 'add_rest': {
      if (!target) return { ok: false, reason: 'That day is not part of this plan.' };
      if (target.day.is_rest_day) {
        return { ok: false, reason: 'That day is already a rest day.' };
      }
      await setRestDay(target.day, true);
      return { ok: true, description: 'Marked the day as rest.' };
    }

    default:
      return { ok: false, reason: 'That suggestion type cannot be applied automatically.' };
  }
}

/** Short label for the accept button, so it states what will happen. */
export function actionLabel(suggestion: PlanSuggestion): string {
  switch (suggestion.action) {
    case 'remove_exercise':
      return 'Remove it';
    case 'replace_exercise':
      return 'Swap it';
    case 'add_exercise':
      return 'Add it';
    case 'reduce_volume':
      return suggestion.suggestedSets ? `Use ${suggestion.suggestedSets} sets` : 'Reduce volume';
    case 'increase_volume':
      return suggestion.suggestedSets ? `Use ${suggestion.suggestedSets} sets` : 'Increase volume';
    case 'add_rest':
      return 'Make it rest';
    default:
      return 'Apply';
  }
}

/** Human description of a suggestion's target, for the card header. */
export function suggestionTarget(suggestion: PlanSuggestion): string | null {
  const exerciseName = suggestion.targetExerciseId
    ? exerciseById(suggestion.targetExerciseId)?.name
    : null;
  if (exerciseName && suggestion.targetDate) return `${exerciseName} · ${suggestion.targetDate}`;
  if (exerciseName) return exerciseName;
  return suggestion.targetDate;
}
