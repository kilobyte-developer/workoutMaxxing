/**
 * Icon set.
 *
 * Hand-rolled stroked SVG paths rather than an icon font: the app needs about
 * two dozen glyphs, they all have to sit on the same 24x24 grid with the same
 * stroke weight, and SVG means no font files to load before the first frame
 * and no licence questions. The same paths are reused in the exported PDF.
 */

import Svg, { Circle, Path, type SvgProps } from 'react-native-svg';
import { palette } from '@/constants/theme';

export type IconName =
  | 'home'
  | 'calendar'
  | 'dumbbell'
  | 'trending'
  | 'users'
  | 'settings'
  | 'plus'
  | 'minus'
  | 'check'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronDown'
  | 'clock'
  | 'moon'
  | 'activity'
  | 'flame'
  | 'trophy'
  | 'sync'
  | 'download'
  | 'share'
  | 'close'
  | 'edit'
  | 'trash'
  | 'sparkles'
  | 'info'
  | 'alert'
  | 'cloud'
  | 'file'
  | 'scale'
  | 'target'
  | 'heart'
  | 'play'
  | 'pause'
  | 'skip'
  | 'logout'
  | 'drag'
  | 'bell'
  | 'user';

/** Stroked path data, or `{ d, fill: true }` for solid glyphs. */
const PATHS: Record<IconName, { d: string[]; circles?: [number, number, number][]; fill?: boolean }> = {
  home: { d: ['M3 10.6 12 3.2l9 7.4V20a1 1 0 0 1-1 1h-5.2v-6.2H9.2V21H4a1 1 0 0 1-1-1z'] },
  calendar: { d: ['M4 6.5h16V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M8 3.5v4', 'M16 3.5v4', 'M4 11h16'] },
  dumbbell: { d: ['M3 9.5v5', 'M6.5 7v10', 'M17.5 7v10', 'M21 9.5v5', 'M6.5 12h11'] },
  trending: { d: ['M3 20.5h18', 'M4 16l4.5-5.5 3.5 2.8 4-5.8 4 3.5'] },
  users: {
    d: ['M15.5 20.5v-1.8a3.8 3.8 0 0 0-7.6 0v1.8', 'M20.5 20.5v-1.6a3.5 3.5 0 0 0-2.6-3.3'],
    circles: [[11.7, 8.3, 3.4], [17.6, 8.6, 2.4]],
  },
  settings: {
    d: [
      'M12 2.8v2.4',
      'M12 18.8v2.4',
      'M4.5 7.2l2 1.2',
      'M17.5 15.6l2 1.2',
      'M4.5 16.8l2-1.2',
      'M17.5 8.4l2-1.2',
    ],
    circles: [[12, 12, 3.6]],
  },
  plus: { d: ['M12 5.5v13', 'M5.5 12h13'] },
  minus: { d: ['M5.5 12h13'] },
  check: { d: ['M4.5 12.8 9.6 18 19.5 6.6'] },
  chevronRight: { d: ['M9.5 5 16.5 12l-7 7'] },
  chevronLeft: { d: ['M14.5 5 7.5 12l7 7'] },
  chevronDown: { d: ['M5 9.5 12 16.5 19 9.5'] },
  clock: { d: ['M12 7.2V12l3.4 2'], circles: [[12, 12, 8.6]] },
  moon: { d: ['M20.2 14.6A8.6 8.6 0 0 1 9.4 3.8a8.6 8.6 0 1 0 10.8 10.8z'] },
  activity: { d: ['M2.8 12.5h4L9.3 5l4.2 14 2.5-6.5h5.2'] },
  flame: {
    d: [
      'M12 21.4c3.9 0 6.4-2.6 6.4-5.9 0-4.4-4.4-5.9-5.4-10.8-2.9 2.5-4.9 5.4-4.9 7.9 0-1-.6-2-1.5-2.7-1.1 1.7-1.4 3.4-1.4 5.2 0 3.7 2.5 6.3 6.8 6.3z',
    ],
  },
  trophy: {
    d: [
      'M8 3.8h8v4.1a4 4 0 0 1-8 0z',
      'M8 5.8H5.2v1.8a3 3 0 0 0 2.9 3',
      'M16 5.8h2.8v1.8a3 3 0 0 1-2.9 3',
      'M12 12v4',
      'M9 20.2h6',
      'M10 16.2h4',
    ],
  },
  sync: {
    d: ['M20 11.2A8.2 8.2 0 0 0 6.4 7.1', 'M4 12.8a8.2 8.2 0 0 0 13.6 4.1', 'M4.4 6.6v4.2h4.2', 'M19.6 17.4v-4.2h-4.2'],
  },
  download: { d: ['M12 4v11.2', 'M7.4 10.8 12 15.4l4.6-4.6', 'M5 19.6h14'] },
  share: { d: ['M12 3.2v11.6', 'M8 7.2 12 3.2l4 4', 'M5 14v5.8h14V14'] },
  close: { d: ['M6.2 6.2 17.8 17.8', 'M17.8 6.2 6.2 17.8'] },
  edit: { d: ['M4 20h4.2L19.4 8.8l-4.2-4.2L4 15.8z', 'M14.4 5.4l4.2 4.2'] },
  trash: { d: ['M4 7h16', 'M9.2 7V4.2h5.6V7', 'M6.2 7l1 13h9.6l1-13'] },
  sparkles: {
    d: [
      'M11 3.2l1.7 4 4 1.7-4 1.7-1.7 4-1.7-4-4-1.7 4-1.7z',
      'M18.4 14.6l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z',
    ],
  },
  info: { d: ['M12 11.2v5.2', 'M12 7.9h.01'], circles: [[12, 12, 8.6]] },
  alert: { d: ['M12 3.6 21.2 20H2.8z', 'M12 9.6v4.2', 'M12 16.8h.01'] },
  cloud: { d: ['M17.6 18.4a3.9 3.9 0 0 0-1.1-7.7 5.9 5.9 0 0 0-11.2.9 3.4 3.4 0 0 0 .3 6.8z'] },
  file: { d: ['M13.8 3.2H6.4a1 1 0 0 0-1 1v15.6a1 1 0 0 0 1 1h11.2a1 1 0 0 0 1-1V8z', 'M13.8 3.2V8h4.8'] },
  scale: { d: ['M4.6 8h14.8l-1.8 12.2H6.4z', 'M9.2 8a2.8 2.8 0 0 1 5.6 0', 'M12 11.4v4'] },
  target: { d: [], circles: [[12, 12, 8.6], [12, 12, 5], [12, 12, 1.6]] },
  heart: { d: ['M12 20.2S3.8 15.4 3.8 9.9A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 8.2 1.9c0 5.5-8.2 10.3-8.2 10.3z'] },
  play: { d: ['M8 5.2 18.4 12 8 18.8z'] },
  pause: { d: ['M9 5.5v13', 'M15 5.5v13'] },
  skip: { d: ['M6 5.5 14 12l-8 6.5z', 'M17.4 5.5v13'] },
  logout: { d: ['M14.4 6.2V4.4a1 1 0 0 0-1-1H5.4a1 1 0 0 0-1 1v15.2a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.8', 'M10 12h10', 'M16.8 8.6 20.4 12l-3.6 3.4'] },
  drag: { d: ['M5 9h14', 'M5 15h14'] },
  bell: { d: ['M18.2 16.4V11a6.2 6.2 0 1 0-12.4 0v5.4L4 18.4h16z', 'M10 21.2a2.2 2.2 0 0 0 4 0'] },
  user: { d: ['M19 20.6v-2a4.6 4.6 0 0 0-4.6-4.6H9.6A4.6 4.6 0 0 0 5 18.6v2'], circles: [[12, 8, 4]] },
};

const SOLID = new Set<IconName>(['home', 'play', 'skip', 'flame', 'moon', 'sparkles', 'trophy']);

export interface IconProps extends Omit<SvgProps, 'color'> {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Fill the glyph instead of stroking it. Defaults per-icon. */
  filled?: boolean;
}

export function Icon({
  name,
  size = 22,
  color = palette.text,
  strokeWidth = 1.9,
  filled,
  ...rest
}: IconProps) {
  const entry = PATHS[name];
  const solid = filled ?? (SOLID.has(name) && name !== 'trophy');

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...rest}>
      {entry.d.map((d, index) => (
        <Path
          key={index}
          d={d}
          stroke={solid ? 'none' : color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={solid ? color : 'none'}
        />
      ))}
      {entry.circles?.map(([cx, cy, r], index) => (
        <Circle
          key={`c-${index}`}
          cx={cx}
          cy={cy}
          r={r}
          stroke={solid ? 'none' : color}
          strokeWidth={strokeWidth}
          fill={solid ? color : 'none'}
        />
      ))}
    </Svg>
  );
}
