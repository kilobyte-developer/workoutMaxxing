/**
 * WorkoutMaxxing design system.
 *
 * The app is Android-first and dark-only by design: a premium
 * "performance lab" aesthetic built on deep graphite surfaces with a single
 * electric-lime accent for action/progress and a warm orange accent reserved
 * exclusively for achievements and personal records.
 *
 * Everything visual in the app should resolve through these tokens. Screens
 * must not hardcode hex values.
 */

export const palette = {
  /** Page background. Near-black graphite, slightly blue-shifted. */
  base: '#0A0B0E',
  /** Default card / surface. */
  surface: '#13151B',
  /** Raised surface (nested cards, inputs). */
  surfaceRaised: '#1A1D25',
  /** Highest surface (sheets, menus, pressed states). */
  surfaceHigh: '#232731',
  /** Hairline dividers and card borders. */
  border: '#2B313D',
  borderStrong: '#3A4252',

  /** Primary accent: electric lime. Actions, progress, "live" state. */
  accent: '#C8FF3C',
  accentPressed: '#AEE32B',
  accentSoft: 'rgba(200, 255, 60, 0.14)',
  accentGlow: 'rgba(200, 255, 60, 0.28)',
  /** Readable text/icon colour when placed on top of `accent`. */
  onAccent: '#0A0B0E',

  /** Achievement accent: warm orange. PRs and milestones only. */
  gold: '#FF9A3C',
  goldPressed: '#E8832A',
  goldSoft: 'rgba(255, 154, 60, 0.15)',
  goldGlow: 'rgba(255, 154, 60, 0.3)',

  text: '#F3F6FA',
  textMuted: '#939CAC',
  textFaint: '#626B7B',

  success: '#3FDD8C',
  successSoft: 'rgba(63, 221, 140, 0.14)',
  warning: '#FFC83D',
  warningSoft: 'rgba(255, 200, 61, 0.14)',
  danger: '#FF5F6D',
  dangerSoft: 'rgba(255, 95, 109, 0.14)',
  info: '#55A8FF',
  infoSoft: 'rgba(85, 168, 255, 0.14)',

  /** Transparent overlay behind modals and sheets. */
  scrim: 'rgba(5, 6, 8, 0.72)',
} as const;

/** 4pt spacing scale. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 44,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/**
 * Android elevation + shadow pairs. Android only renders `elevation`, but the
 * shadow props keep the tokens meaningful if the app is ever run on iOS.
 */
export const shadow = {
  none: {},
  card: {
    elevation: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  raised: {
    elevation: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  accent: {
    elevation: 6,
    shadowColor: palette.accent,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
} as const;

/**
 * Typography scale. `numeric` variants opt into tabular figures so that
 * live-updating stats (weights, timers, volume) do not jitter.
 */
export const type = {
  display: { fontSize: 44, lineHeight: 48, fontWeight: '800' },
  h1: { fontSize: 30, lineHeight: 36, fontWeight: '800' },
  h2: { fontSize: 23, lineHeight: 29, fontWeight: '700' },
  h3: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '500' },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  /** All-caps section eyebrow. */
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '800', letterSpacing: 1.1 },
  statLarge: { fontSize: 36, lineHeight: 40, fontWeight: '800' },
  stat: { fontSize: 26, lineHeight: 30, fontWeight: '800' },
  statSmall: { fontSize: 19, lineHeight: 23, fontWeight: '700' },
} as const;

export type TypeVariant = keyof typeof type;

/** Duration tokens (ms) for Reanimated transitions. */
export const motion = {
  instant: 90,
  fast: 160,
  normal: 240,
  slow: 380,
  celebrate: 900,
} as const;

/** Stable colour-per-muscle-group mapping used by charts and chips. */
export const muscleColors: Record<string, string> = {
  chest: '#FF7A5C',
  back: '#55A8FF',
  shoulders: '#C58CFF',
  biceps: '#3FDD8C',
  triceps: '#FFC83D',
  legs: '#FF9A3C',
  core: '#5BE7D8',
  glutes: '#FF6FA5',
  cardio: '#C8FF3C',
};

export const theme = { palette, spacing, radius, shadow, type, motion } as const;
