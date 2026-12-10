/**
 * Anatomy figure geometry.
 *
 * ## Why this exists instead of bitmap artwork
 *
 * Exercise cards need an illustration that is *specific to the exercise* and
 * that works with no connectivity. Licensed 3D anatomical renders are per-asset
 * licensed and cannot be redistributed in a repository, and shipping one
 * generic photo on every card is exactly the failure mode to avoid.
 *
 * So the illustration is generated: one consistently styled human figure, with
 * every muscle region addressable, shaded from the exercise's own
 * `primaryRegions` / `secondaryRegions` metadata. Bench press and incline press
 * genuinely render differently (lower vs upper pec), every card is consistent
 * with every other, and nothing needs to be downloaded.
 *
 * `ExerciseIllustration` can still prefer a licensed bitmap when one is
 * installed — see `components/ExerciseIllustration.tsx`. This is the always
 * available fallback, not a placeholder.
 *
 * Geometry notes: the viewBox is 200 x 400 and the figure is symmetric about
 * x = 100. Paired regions are declared once for the left side and rendered
 * twice, the second time through an SVG mirror transform, so the two halves can
 * never drift apart.
 */

import type { AnatomyView, MuscleRegion } from '@/types';

export const VIEW_BOX_WIDTH = 200;
export const VIEW_BOX_HEIGHT = 400;
/** Transform that reflects a shape across the figure's centre line. */
export const MIRROR_TRANSFORM = `translate(${VIEW_BOX_WIDTH}, 0) scale(-1, 1)`;

export type Shape =
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r?: number }
  | { kind: 'path'; d: string };

export interface RegionShapes {
  shapes: Shape[];
  /** When true the shapes are also drawn mirrored for the other side. */
  paired: boolean;
}

/* ------------------------------------------------------------------ */
/* Base silhouette (shared by both views)                              */
/* ------------------------------------------------------------------ */

/** Centred, non-paired parts of the body outline. */
export const BODY_CENTRE: Shape[] = [
  { kind: 'ellipse', cx: 100, cy: 34, rx: 19, ry: 22 },
  { kind: 'rect', x: 90, y: 50, w: 20, h: 16, r: 7 },
  {
    kind: 'path',
    d: 'M 68 68 Q 100 56 132 68 L 136 102 Q 138 128 128 156 L 122 190 L 78 190 L 72 156 Q 62 128 64 102 Z',
  },
  {
    kind: 'path',
    d: 'M 78 188 L 122 188 L 126 212 Q 100 222 74 212 Z',
  },
];

/** Paired parts of the body outline: declared left, mirrored to the right. */
export const BODY_PAIRED: Shape[] = [
  // Shoulder cap
  { kind: 'ellipse', cx: 61, cy: 78, rx: 17, ry: 16 },
  // Upper arm
  { kind: 'path', d: 'M 44 86 Q 56 81 63 93 L 65 138 Q 55 145 47 140 Z' },
  // Forearm
  { kind: 'path', d: 'M 47 142 Q 57 137 65 143 L 67 190 Q 57 196 49 191 Z' },
  // Hand
  { kind: 'ellipse', cx: 58, cy: 200, rx: 8, ry: 11 },
  // Thigh
  { kind: 'path', d: 'M 75 210 Q 89 205 98 214 L 97 294 Q 85 301 77 294 Z' },
  // Lower leg
  { kind: 'path', d: 'M 79 296 Q 89 291 97 298 L 95 366 Q 86 372 81 366 Z' },
  // Foot
  { kind: 'path', d: 'M 80 366 L 96 366 L 98 382 L 73 382 Q 72 372 80 366 Z' },
];

/* ------------------------------------------------------------------ */
/* Front-view regions                                                  */
/* ------------------------------------------------------------------ */

const FRONT_REGIONS: Partial<Record<MuscleRegion, RegionShapes>> = {
  pec_upper: {
    paired: false,
    shapes: [
      { kind: 'path', d: 'M 74 74 Q 100 66 126 74 L 124 92 Q 100 85 76 92 Z' },
    ],
  },
  pec_lower: {
    paired: false,
    shapes: [
      { kind: 'path', d: 'M 76 93 Q 100 86 124 93 L 120 116 Q 100 124 80 116 Z' },
    ],
  },
  delt_front: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 63, cy: 79, rx: 14, ry: 13 }],
  },
  delt_side: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 52, cy: 81, rx: 9, ry: 13 }],
  },
  biceps: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 56, cy: 108, rx: 10, ry: 21 }],
  },
  forearm: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 58, cy: 163, rx: 9, ry: 23 }],
  },
  abs_upper: {
    paired: false,
    shapes: [{ kind: 'rect', x: 86, y: 120, w: 28, h: 33, r: 9 }],
  },
  abs_lower: {
    paired: false,
    shapes: [{ kind: 'rect', x: 86, y: 155, w: 28, h: 31, r: 9 }],
  },
  oblique: {
    paired: true,
    shapes: [
      { kind: 'path', d: 'M 76 122 Q 69 150 79 184 L 85 184 L 84 122 Z' },
    ],
  },
  quad: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 87, cy: 248, rx: 12, ry: 42 }],
  },
  adductor: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 96, cy: 244, rx: 5, ry: 31 }],
  },
  calf: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 88, cy: 330, rx: 8, ry: 28 }],
  },
};

/* ------------------------------------------------------------------ */
/* Back-view regions                                                   */
/* ------------------------------------------------------------------ */

const BACK_REGIONS: Partial<Record<MuscleRegion, RegionShapes>> = {
  traps_upper: {
    paired: false,
    shapes: [
      { kind: 'path', d: 'M 78 64 Q 100 56 122 64 L 118 85 Q 100 77 82 85 Z' },
    ],
  },
  traps_mid: {
    paired: false,
    shapes: [
      { kind: 'path', d: 'M 81 86 Q 100 80 119 86 L 117 116 Q 100 110 83 116 Z' },
    ],
  },
  lat: {
    paired: true,
    shapes: [
      { kind: 'path', d: 'M 70 90 Q 63 120 76 150 L 92 148 Q 86 118 86 90 Z' },
    ],
  },
  lower_back: {
    paired: false,
    shapes: [{ kind: 'rect', x: 85, y: 148, w: 30, h: 38, r: 9 }],
  },
  delt_rear: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 60, cy: 80, rx: 15, ry: 14 }],
  },
  triceps: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 54, cy: 110, rx: 10, ry: 23 }],
  },
  forearm: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 58, cy: 163, rx: 9, ry: 23 }],
  },
  glute: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 88, cy: 208, rx: 16, ry: 17 }],
  },
  hamstring: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 87, cy: 254, rx: 12, ry: 40 }],
  },
  calf: {
    paired: true,
    shapes: [{ kind: 'ellipse', cx: 88, cy: 328, rx: 10, ry: 29 }],
  },
  oblique: {
    paired: true,
    shapes: [
      { kind: 'path', d: 'M 76 122 Q 69 148 79 180 L 85 180 L 84 122 Z' },
    ],
  },
  abs_upper: { paired: false, shapes: [] },
  abs_lower: { paired: false, shapes: [] },
};

export function regionsForView(view: AnatomyView): Partial<Record<MuscleRegion, RegionShapes>> {
  return view === 'back' ? BACK_REGIONS : FRONT_REGIONS;
}

/**
 * Resolve an exercise's regions into drawable shapes for one view.
 *
 * Regions that belong to the other side of the body are dropped rather than
 * drawn in the wrong place — a bench press shown from the front simply does
 * not render its triceps highlight, and the card's muscle chips still list it.
 */
export function shapesFor(
  view: AnatomyView,
  regions: MuscleRegion[],
): { region: MuscleRegion; shapes: Shape[]; paired: boolean }[] {
  const table = regionsForView(view);
  const result: { region: MuscleRegion; shapes: Shape[]; paired: boolean }[] = [];
  for (const region of regions) {
    const entry = table[region];
    if (!entry || entry.shapes.length === 0) continue;
    result.push({ region, shapes: entry.shapes, paired: entry.paired });
  }
  return result;
}

/** Which view shows the most of an exercise's primary regions. */
export function bestViewFor(
  primary: MuscleRegion[],
  fallback: AnatomyView,
): AnatomyView {
  const front = shapesFor('front', primary).length;
  const back = shapesFor('back', primary).length;
  if (front === back) return fallback;
  return front > back ? 'front' : 'back';
}
