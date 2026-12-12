/**
 * Chart geometry.
 *
 * Pure maths, shared by the on-screen React Native SVG charts and the SVG
 * strings embedded in the exported PDF, so a chart in a report is drawn with
 * exactly the same scale as the one in the app.
 */

export interface ChartPoint {
  /** Position along the x axis. Usually an index or a timestamp. */
  x: number;
  y: number;
  label?: string;
}

export interface ChartBox {
  width: number;
  height: number;
  padding: { top: number; right: number; bottom: number; left: number };
}

export interface Scale {
  x: (value: number) => number;
  y: (value: number) => number;
  yMin: number;
  yMax: number;
  xMin: number;
  xMax: number;
  plot: { left: number; top: number; width: number; height: number };
}

/**
 * Build a linear scale over the data.
 *
 * The y domain is padded by 8% and, for series that barely move, widened to a
 * minimum span so a flat line renders mid-chart instead of hugging an edge.
 */
export function buildScale(points: ChartPoint[], box: ChartBox, options: {
  /** Force the y axis to include zero (volume, counts). */
  includeZero?: boolean;
  /** Smallest y span to display, in data units. */
  minSpan?: number;
} = {}): Scale {
  const left = box.padding.left;
  const top = box.padding.top;
  const width = Math.max(1, box.width - box.padding.left - box.padding.right);
  const height = Math.max(1, box.height - box.padding.top - box.padding.bottom);

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  let xMin = xs.length > 0 ? Math.min(...xs) : 0;
  let xMax = xs.length > 0 ? Math.max(...xs) : 1;
  if (xMax === xMin) {
    xMin -= 0.5;
    xMax += 0.5;
  }

  let yMin = ys.length > 0 ? Math.min(...ys) : 0;
  let yMax = ys.length > 0 ? Math.max(...ys) : 1;
  if (options.includeZero) yMin = Math.min(0, yMin);

  const span = yMax - yMin;
  const minSpan = options.minSpan ?? 0;
  if (span < minSpan) {
    const centre = (yMax + yMin) / 2;
    yMin = centre - minSpan / 2;
    yMax = centre + minSpan / 2;
  } else {
    const pad = span * 0.08;
    yMin -= pad;
    yMax += pad;
  }
  if (options.includeZero && yMin > 0) yMin = 0;
  if (yMax === yMin) yMax = yMin + 1;

  return {
    x: (value) => left + ((value - xMin) / (xMax - xMin)) * width,
    y: (value) => top + height - ((value - yMin) / (yMax - yMin)) * height,
    xMin,
    xMax,
    yMin,
    yMax,
    plot: { left, top, width, height },
  };
}

/** `M x,y L x,y ...` for a polyline through the points. */
export function linePath(points: ChartPoint[], scale: Scale): string {
  if (points.length === 0) return '';
  return points
    .map((point, index) => {
      const command = index === 0 ? 'M' : 'L';
      return `${command} ${round(scale.x(point.x))},${round(scale.y(point.y))}`;
    })
    .join(' ');
}

/**
 * Smoothed path using Catmull-Rom converted to cubic Béziers. Reads better
 * than straight segments for body-weight trends, which are noisy.
 */
export function smoothPath(points: ChartPoint[], scale: Scale, tension = 0.5): string {
  if (points.length === 0) return '';
  if (points.length < 3) return linePath(points, scale);

  const coords = points.map((point) => ({ x: scale.x(point.x), y: scale.y(point.y) }));
  let path = `M ${round(coords[0]!.x)},${round(coords[0]!.y)}`;

  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)]!;
    const p1 = coords[i]!;
    const p2 = coords[i + 1]!;
    const p3 = coords[Math.min(coords.length - 1, i + 2)]!;

    const c1x = p1.x + ((p2.x - p0.x) / 6) * tension * 2;
    const c1y = p1.y + ((p2.y - p0.y) / 6) * tension * 2;
    const c2x = p2.x - ((p3.x - p1.x) / 6) * tension * 2;
    const c2y = p2.y - ((p3.y - p1.y) / 6) * tension * 2;

    path += ` C ${round(c1x)},${round(c1y)} ${round(c2x)},${round(c2y)} ${round(p2.x)},${round(p2.y)}`;
  }
  return path;
}

/** Close a line path down to the baseline so it can be filled. */
export function areaPath(points: ChartPoint[], scale: Scale, smooth = true): string {
  if (points.length === 0) return '';
  const line = smooth ? smoothPath(points, scale) : linePath(points, scale);
  const baseline = scale.plot.top + scale.plot.height;
  const firstX = round(scale.x(points[0]!.x));
  const lastX = round(scale.x(points[points.length - 1]!.x));
  return `${line} L ${lastX},${round(baseline)} L ${firstX},${round(baseline)} Z`;
}

/** Evenly spaced y-axis tick values, rounded to readable numbers. */
export function yTicks(scale: Scale, count = 4): number[] {
  const step = (scale.yMax - scale.yMin) / Math.max(1, count - 1);
  return Array.from({ length: count }, (_, index) => scale.yMin + step * index);
}

export interface BarLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  value: number;
  label: string;
}

/** Lay out a bar chart within the plot area. */
export function barLayout(
  values: { value: number; label: string }[],
  box: ChartBox,
  options: { gapRatio?: number; maxValue?: number } = {},
): { bars: BarLayout[]; max: number; baseline: number } {
  const left = box.padding.left;
  const top = box.padding.top;
  const width = Math.max(1, box.width - box.padding.left - box.padding.right);
  const height = Math.max(1, box.height - box.padding.top - box.padding.bottom);
  const baseline = top + height;

  const gapRatio = options.gapRatio ?? 0.35;
  const slot = width / Math.max(1, values.length);
  // Cap the bar at a sensible width instead of letting one category's slot
  // span the entire plot — without this, a single-point chart (e.g. one day
  // of volume) renders a bar edge-to-edge across the whole card.
  const maxBarWidth = 48;
  const barWidth = Math.min(maxBarWidth, Math.max(2, slot * (1 - gapRatio)));
  const rawMax = Math.max(options.maxValue ?? 0, ...values.map((entry) => entry.value), 1);
  // Headroom above the tallest value so a bar never touches the top of the
  // plot — for a single data point that would otherwise be 100% height with
  // no sense of scale at all.
  const max = rawMax * 1.15;

  const bars = values.map((entry, index) => {
    const barHeight = Math.max(0, (entry.value / max) * height);
    return {
      x: round(left + index * slot + (slot - barWidth) / 2),
      y: round(baseline - barHeight),
      width: round(barWidth),
      height: round(barHeight),
      value: entry.value,
      label: entry.label,
    };
  });

  return { bars, max, baseline };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
