/**
 * Renders the anatomy figure for an exercise.
 *
 * Primary muscles are shaded in the cyan accent with a soft glow; secondary
 * muscles in the warm accent at lower opacity. The body itself is a graphite
 * gradient so the figure reads as a lit 3D form rather than a flat outline.
 */

import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { AnatomyView, MuscleRegion } from '@/types';
import { anatomy, palette } from '@/constants/theme';
import {
  BODY_CENTRE,
  BODY_PAIRED,
  MIRROR_TRANSFORM,
  type Shape,
  VIEW_BOX_HEIGHT,
  VIEW_BOX_WIDTH,
  shapesFor,
} from './regions';

export interface AnatomyFigureProps {
  view: AnatomyView;
  primaryRegions: MuscleRegion[];
  secondaryRegions?: MuscleRegion[];
  /** Rendered height in dp. Width follows the figure's aspect ratio. */
  height?: number;
  /** Dim everything, for disabled/placeholder states. */
  faded?: boolean;
}

function ShapeNode({
  shape,
  fill,
  opacity,
}: {
  shape: Shape;
  fill: string;
  opacity?: number;
}) {
  switch (shape.kind) {
    case 'ellipse':
      return (
        <Ellipse
          cx={shape.cx}
          cy={shape.cy}
          rx={shape.rx}
          ry={shape.ry}
          fill={fill}
          opacity={opacity}
        />
      );
    case 'rect':
      return (
        <Rect
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          rx={shape.r ?? 0}
          ry={shape.r ?? 0}
          fill={fill}
          opacity={opacity}
        />
      );
    case 'path':
      return <Path d={shape.d} fill={fill} opacity={opacity} />;
    default:
      return null;
  }
}

/** Draw shapes once, then again mirrored when the region is paired. */
function ShapeGroup({
  shapes,
  paired,
  fill,
  opacity,
}: {
  shapes: Shape[];
  paired: boolean;
  fill: string;
  opacity?: number;
}) {
  const body = shapes.map((shape, index) => (
    <ShapeNode key={index} shape={shape} fill={fill} opacity={opacity} />
  ));
  if (!paired) return <G>{body}</G>;
  return (
    <G>
      {body}
      <G transform={MIRROR_TRANSFORM}>
        {shapes.map((shape, index) => (
          <ShapeNode key={`m-${index}`} shape={shape} fill={fill} opacity={opacity} />
        ))}
      </G>
    </G>
  );
}

function AnatomyFigureBase({
  view,
  primaryRegions,
  secondaryRegions = [],
  height = 140,
  faded = false,
}: AnatomyFigureProps) {
  const width = (height * VIEW_BOX_WIDTH) / VIEW_BOX_HEIGHT;

  // A region listed as both primary and secondary is drawn once, as primary.
  const primarySet = new Set(primaryRegions);
  const secondary = secondaryRegions.filter((region) => !primarySet.has(region));

  const primaryShapes = shapesFor(view, primaryRegions);
  const secondaryShapes = shapesFor(view, secondary);

  return (
    <View style={[styles.container, { width, height }, faded && styles.faded]}>
      <Svg width={width} height={height} viewBox={`0 0 ${VIEW_BOX_WIDTH} ${VIEW_BOX_HEIGHT}`}>
        <Defs>
          <LinearGradient id="wm-body" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={anatomy.bodyHigh} />
            <Stop offset="0.55" stopColor={anatomy.bodyMid} />
            <Stop offset="1" stopColor={anatomy.bodyLow} />
          </LinearGradient>
          <LinearGradient id="wm-primary" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={palette.accent} />
            <Stop offset="1" stopColor={anatomy.primaryDeep} />
          </LinearGradient>
          <LinearGradient id="wm-secondary" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={palette.gold} />
            <Stop offset="1" stopColor={anatomy.secondaryDeep} />
          </LinearGradient>
          <RadialGradient id="wm-glow" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={palette.accent} stopOpacity="0.45" />
            <Stop offset="1" stopColor={palette.accent} stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Body silhouette */}
        <ShapeGroup shapes={BODY_CENTRE} paired={false} fill="url(#wm-body)" />
        <ShapeGroup shapes={BODY_PAIRED} paired fill="url(#wm-body)" />

        {/* Secondary muscles sit under the primary ones */}
        {secondaryShapes.map((entry) => (
          <ShapeGroup
            key={`s-${entry.region}`}
            shapes={entry.shapes}
            paired={entry.paired}
            fill="url(#wm-secondary)"
            opacity={0.55}
          />
        ))}

        {/* Glow pass, then the solid primary fill */}
        {primaryShapes.map((entry) => (
          <ShapeGroup
            key={`g-${entry.region}`}
            shapes={entry.shapes}
            paired={entry.paired}
            fill="url(#wm-glow)"
            opacity={0.9}
          />
        ))}
        {primaryShapes.map((entry) => (
          <ShapeGroup
            key={`p-${entry.region}`}
            shapes={entry.shapes}
            paired={entry.paired}
            fill="url(#wm-primary)"
            opacity={0.95}
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.45 },
});

export const AnatomyFigure = memo(AnatomyFigureBase);
