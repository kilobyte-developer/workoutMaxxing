/**
 * Muscle-group metadata.
 *
 * `MuscleGroup` is what the user picks in the planner. `MuscleRegion` is the
 * finer-grained anatomy the illustration engine shades, so an incline press can
 * highlight the upper pec specifically rather than "chest" as a block.
 */

import type { AnatomyView, MuscleGroup, MuscleGroupMeta, MuscleRegion } from '@/types';
import { muscleColors } from './theme';

export const MUSCLE_GROUPS: MuscleGroupMeta[] = [
  {
    id: 'chest',
    label: 'Chest',
    regions: ['pec_upper', 'pec_lower'],
    color: muscleColors.chest!,
  },
  {
    id: 'back',
    label: 'Back',
    regions: ['lat', 'traps_mid', 'traps_upper', 'lower_back'],
    color: muscleColors.back!,
  },
  {
    id: 'shoulders',
    label: 'Shoulders',
    regions: ['delt_front', 'delt_side', 'delt_rear'],
    color: muscleColors.shoulders!,
  },
  {
    id: 'biceps',
    label: 'Biceps',
    regions: ['biceps', 'forearm'],
    color: muscleColors.biceps!,
  },
  {
    id: 'triceps',
    label: 'Triceps',
    regions: ['triceps'],
    color: muscleColors.triceps!,
  },
  {
    id: 'legs',
    label: 'Legs',
    regions: ['quad', 'hamstring', 'calf', 'adductor'],
    color: muscleColors.legs!,
  },
  {
    id: 'glutes',
    label: 'Glutes',
    regions: ['glute'],
    color: muscleColors.glutes!,
  },
  {
    id: 'core',
    label: 'Core',
    regions: ['abs_upper', 'abs_lower', 'oblique'],
    color: muscleColors.core!,
  },
];

export const MUSCLE_GROUP_IDS: MuscleGroup[] = MUSCLE_GROUPS.map((group) => group.id);

const BY_ID = new Map<MuscleGroup, MuscleGroupMeta>(
  MUSCLE_GROUPS.map((group) => [group.id, group]),
);

export function muscleGroupMeta(id: MuscleGroup): MuscleGroupMeta | undefined {
  return BY_ID.get(id);
}

export function muscleGroupLabel(id: MuscleGroup): string {
  return BY_ID.get(id)?.label ?? id;
}

export function muscleGroupColor(id: MuscleGroup): string {
  return BY_ID.get(id)?.color ?? muscleColors.cardio!;
}

/** Human labels for the anatomy legend and exercise cards. */
export const REGION_LABELS: Record<MuscleRegion, string> = {
  pec_upper: 'Upper chest',
  pec_lower: 'Lower chest',
  lat: 'Lats',
  traps_upper: 'Upper traps',
  traps_mid: 'Mid traps',
  lower_back: 'Lower back',
  delt_front: 'Front delts',
  delt_side: 'Side delts',
  delt_rear: 'Rear delts',
  biceps: 'Biceps',
  forearm: 'Forearms',
  triceps: 'Triceps',
  abs_upper: 'Upper abs',
  abs_lower: 'Lower abs',
  oblique: 'Obliques',
  quad: 'Quads',
  hamstring: 'Hamstrings',
  glute: 'Glutes',
  calf: 'Calves',
  adductor: 'Adductors',
};

/** Which regions are drawn on which side of the body. */
export const REGION_VIEW: Record<MuscleRegion, AnatomyView> = {
  pec_upper: 'front',
  pec_lower: 'front',
  lat: 'back',
  traps_upper: 'back',
  traps_mid: 'back',
  lower_back: 'back',
  delt_front: 'front',
  delt_side: 'front',
  delt_rear: 'back',
  biceps: 'front',
  forearm: 'front',
  triceps: 'back',
  abs_upper: 'front',
  abs_lower: 'front',
  oblique: 'front',
  quad: 'front',
  hamstring: 'back',
  glute: 'back',
  calf: 'back',
  adductor: 'front',
};

export function regionLabel(region: MuscleRegion): string {
  return REGION_LABELS[region] ?? region;
}

/** Equipment labels used on exercise cards. */
export const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  ez_bar: 'EZ bar',
  cable: 'Cable',
  machine: 'Machine',
  smith_machine: 'Smith machine',
  bodyweight: 'Bodyweight',
  assisted_machine: 'Assisted machine',
  other: 'Other',
};

/** Movement-pattern labels, used to spot duplicated patterns in a plan. */
export const CATEGORY_LABELS: Record<string, string> = {
  horizontal_push: 'Horizontal push',
  vertical_push: 'Vertical push',
  horizontal_pull: 'Horizontal pull',
  vertical_pull: 'Vertical pull',
  squat: 'Squat',
  hinge: 'Hinge',
  lunge: 'Lunge',
  isolation: 'Isolation',
  core: 'Core',
  carry: 'Carry',
};
