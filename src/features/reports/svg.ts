/**
 * SVG string builders for the PDF export.
 *
 * `expo-print` renders HTML, so the report's charts and anatomy figures are
 * emitted as inline SVG markup. The geometry comes from the same modules the
 * on-screen components use (`utils/chartScale`, `components/anatomy/regions`),
 * so a chart in a PDF is drawn to exactly the same scale as the one in the app
 * and nothing has to be downloaded to render a report offline.
 */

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
} from '@/components/anatomy/regions';
import {
  areaPath,
  barLayout,
  buildScale,
  type ChartPoint,
  smoothPath,
  yTicks,
} from '@/utils/chartScale';
import { trimNumber } from '@/utils/format';

/* ------------------------------------------------------------------ */
/* Anatomy                                                             */
/* ------------------------------------------------------------------ */

function shapeMarkup(shape: Shape, fill: string, opacity?: number): string {
  const op = opacity == null ? '' : ` opacity="${opacity}"`;
  switch (shape.kind) {
    case 'ellipse':
      return `<ellipse cx="${shape.cx}" cy="${shape.cy}" rx="${shape.rx}" ry="${shape.ry}" fill="${fill}"${op}/>`;
    case 'rect':
      return `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" rx="${shape.r ?? 0}" fill="${fill}"${op}/>`;
    case 'path':
      return `<path d="${shape.d}" fill="${fill}"${op}/>`;
    default:
      return '';
  }
}

function groupMarkup(
  shapes: Shape[],
  paired: boolean,
  fill: string,
  opacity?: number,
): string {
  const body = shapes.map((shape) => shapeMarkup(shape, fill, opacity)).join('');
  if (!paired) return body;
  return `${body}<g transform="${MIRROR_TRANSFORM}">${body}</g>`;
}

/** Inline SVG for one exercise's anatomy figure, sized in points. */
export function anatomySvg(options: {
  view: AnatomyView;
  primaryRegions: MuscleRegion[];
  secondaryRegions?: MuscleRegion[];
  height?: number;
  /** Unique suffix so multiple figures on one page do not share gradient ids. */
  idSuffix?: string;
}): string {
  const height = options.height ?? 120;
  const width = (height * VIEW_BOX_WIDTH) / VIEW_BOX_HEIGHT;
  const uid = options.idSuffix ?? 'a';

  const primarySet = new Set(options.primaryRegions);
  const secondary = (options.secondaryRegions ?? []).filter(
    (region) => !primarySet.has(region),
  );

  const primary = shapesFor(options.view, options.primaryRegions);
  const secondaryShapes = shapesFor(options.view, secondary);

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${VIEW_BOX_WIDTH} ${VIEW_BOX_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="body-${uid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${anatomy.bodyHigh}"/>
      <stop offset="0.55" stop-color="${anatomy.bodyMid}"/>
      <stop offset="1" stop-color="${anatomy.bodyLow}"/>
    </linearGradient>
    <linearGradient id="primary-${uid}" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="${palette.accent}"/>
      <stop offset="1" stop-color="${anatomy.primaryDeep}"/>
    </linearGradient>
    <linearGradient id="secondary-${uid}" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="${palette.gold}"/>
      <stop offset="1" stop-color="${anatomy.secondaryDeep}"/>
    </linearGradient>
  </defs>
  ${groupMarkup(BODY_CENTRE, false, `url(#body-${uid})`)}
  ${groupMarkup(BODY_PAIRED, true, `url(#body-${uid})`)}
  ${secondaryShapes.map((entry) => groupMarkup(entry.shapes, entry.paired, `url(#secondary-${uid})`, 0.55)).join('')}
  ${primary.map((entry) => groupMarkup(entry.shapes, entry.paired, `url(#primary-${uid})`, 0.95)).join('')}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Charts                                                              */
/* ------------------------------------------------------------------ */

const AXIS_TEXT = '#8A93A3';
const GRID = 'rgba(255,255,255,0.08)';

export function lineChartSvg(options: {
  points: ChartPoint[];
  width?: number;
  height?: number;
  color?: string;
  unit?: string;
  includeZero?: boolean;
  minSpan?: number;
  idSuffix?: string;
}): string {
  const width = options.width ?? 480;
  const height = options.height ?? 180;
  const color = options.color ?? palette.accent;
  const uid = options.idSuffix ?? 'l';
  const points = options.points;

  if (points.length === 0) {
    return emptyChartSvg(width, height, 'No data recorded for this period');
  }

  const box = { width, height, padding: { top: 16, right: 16, bottom: 30, left: 46 } };
  const scale = buildScale(points, box, {
    includeZero: options.includeZero,
    minSpan: options.minSpan,
  });
  const ticks = yTicks(scale, 4);

  const grid = ticks
    .map(
      (tick) =>
        `<line x1="${scale.plot.left}" x2="${scale.plot.left + scale.plot.width}" y1="${scale.y(tick)}" y2="${scale.y(tick)}" stroke="${GRID}" stroke-width="1"/>` +
        `<text x="${scale.plot.left - 8}" y="${scale.y(tick) + 4}" fill="${AXIS_TEXT}" font-size="10" text-anchor="end">${trimNumber(tick, tick >= 100 ? 0 : 1)}${options.unit ?? ''}</text>`,
    )
    .join('');

  const area =
    points.length > 1 ? `<path d="${areaPath(points, scale)}" fill="url(#area-${uid})"/>` : '';
  const line =
    points.length > 1
      ? `<path d="${smoothPath(points, scale)}" stroke="${color}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
      : '';

  const dots = points
    .map(
      (point, index) =>
        `<circle cx="${scale.x(point.x)}" cy="${scale.y(point.y)}" r="${index === points.length - 1 ? 4 : 2.2}" fill="${index === points.length - 1 ? color : '#12151B'}" stroke="${color}" stroke-width="1.6"/>`,
    )
    .join('');

  const firstLabel = points[0]?.label ?? '';
  const lastLabel = points[points.length - 1]?.label ?? '';
  const axisLabels =
    `<text x="${scale.plot.left}" y="${height - 8}" fill="${AXIS_TEXT}" font-size="10">${escapeXml(firstLabel)}</text>` +
    (points.length > 1
      ? `<text x="${scale.plot.left + scale.plot.width}" y="${height - 8}" fill="${AXIS_TEXT}" font-size="10" text-anchor="end">${escapeXml(lastLabel)}</text>`
      : '');

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="area-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity="0.32"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${grid}${area}${line}${dots}${axisLabels}
</svg>`;
}

export function barChartSvg(options: {
  data: { value: number; label: string; color?: string }[];
  width?: number;
  height?: number;
  color?: string;
  unit?: string;
  showValues?: boolean;
  idSuffix?: string;
}): string {
  const width = options.width ?? 480;
  const height = options.height ?? 180;
  const color = options.color ?? palette.accent;
  const uid = options.idSuffix ?? 'b';

  if (options.data.length === 0) {
    return emptyChartSvg(width, height, 'No data recorded for this period');
  }

  const box = {
    width,
    height,
    padding: { top: options.showValues ? 24 : 14, right: 10, bottom: 30, left: 10 },
  };
  const { bars, baseline } = barLayout(options.data, box);

  const rects = bars
    .map((bar, index) => {
      const fill = options.data[index]?.color ?? `url(#bar-${uid})`;
      const barHeight = Math.max(2, bar.height);
      const y = bar.height < 2 ? baseline - 2 : bar.y;
      const valueLabel =
        options.showValues && bar.value > 0
          ? `<text x="${bar.x + bar.width / 2}" y="${y - 6}" fill="${AXIS_TEXT}" font-size="9" text-anchor="middle">${trimNumber(bar.value, 0)}${options.unit ?? ''}</text>`
          : '';
      return (
        `<rect x="${bar.x}" y="${y}" width="${bar.width}" height="${barHeight}" rx="${Math.min(5, bar.width / 2)}" fill="${fill}"/>` +
        valueLabel +
        `<text x="${bar.x + bar.width / 2}" y="${height - 10}" fill="${AXIS_TEXT}" font-size="9" text-anchor="middle">${escapeXml(bar.label)}</text>`
      );
    })
    .join('');

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bar-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity="0.95"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0.35"/>
    </linearGradient>
  </defs>
  <line x1="${box.padding.left}" x2="${width - box.padding.right}" y1="${baseline}" y2="${baseline}" stroke="${GRID}" stroke-width="1"/>
  ${rects}
</svg>`;
}

/** Honest placeholder: says there is no data instead of drawing an empty axis. */
export function emptyChartSvg(width: number, height: number, message: string): string {
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="none" stroke="${GRID}" stroke-dasharray="5 5"/>
  <text x="${width / 2}" y="${height / 2 + 4}" fill="${AXIS_TEXT}" font-size="11" text-anchor="middle">${escapeXml(message)}</text>
</svg>`;
}

/** Proportional stacked bar for the muscle-group split. */
export function distributionSvg(options: {
  segments: { value: number; color: string }[];
  width?: number;
  height?: number;
}): string {
  const width = options.width ?? 480;
  const height = options.height ?? 12;
  const total = options.segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) {
    return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="${width}" height="${height}" rx="${height / 2}" fill="#23272F"/></svg>`;
  }

  let offset = 0;
  const parts = options.segments
    .filter((segment) => segment.value > 0)
    .map((segment) => {
      const segmentWidth = (segment.value / total) * width;
      const rect = `<rect x="${offset}" y="0" width="${segmentWidth}" height="${height}" fill="${segment.color}"/>`;
      offset += segmentWidth;
      return rect;
    })
    .join('');

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <clipPath id="dist-clip"><rect width="${width}" height="${height}" rx="${height / 2}"/></clipPath>
  <g clip-path="url(#dist-clip)">${parts}</g>
</svg>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
