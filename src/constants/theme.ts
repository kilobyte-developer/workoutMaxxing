/**
 * WorkoutMaxxing design system.
 *
 * The app is Android-first and dark-only by design: a premium
 * "performance lab" aesthetic built on cool graphite surfaces with a single
 * ice-cyan accent for action/progress and a warm amber accent reserved
 * exclusively for achievements and personal records.
 *
 * Everything visual in the app should resolve through these tokens. Screens
 * must not hardcode hex values.
 *
 * ### Surface ladder
 *
 * Depth is carried by five steps, each a deliberate stop rather than an
 * arbitrary tint, so two adjacent surfaces are always distinguishable without
 * a border doing the work:
 *
 *   base  →  sunken  →  surface  →  surfaceRaised  →  surfaceHigh
 *   page     inset       card        nested card       sheet / pressed
 *
 * The ladder carries a slight blue cast rather than being neutral grey, so
 * that frosted surfaces drawn over the lit field read as the same material
 * rather than as grey panels sitting on a blue page.
 *
 * ### Accent discipline
 *
 * Cyan is an *event* colour, not a background. It marks the primary action,
 * the active tab, live progress and the single most important number on a
 * screen. Graphite dominates; if more than roughly a tenth of a screen is
 * cyan, something is wrong.
 *
 * ### Glass and the lit field
 *
 * Large surfaces are frosted: a translucent fill over a dark field that is
 * lit from a few soft sources, so the blur has colour to pick up. A frosted
 * surface over flat black reads as a grey panel, not as glass — wherever
 * `glass` is used, `field` (or imagery) has to be behind it. The tokens for
 * both are below; `glass.fill` assumes a real blur under it (`expo-blur`),
 * and degrades to a plain translucent surface without one.
 */

/* ------------------------------------------------------------------ */
/* Typography families                                                  */
/* ------------------------------------------------------------------ */

/**
 * Registered font families, one per weight — see `constants/fonts.ts` for why
 * the faces are not grouped under a single family name.
 *
 * Space Grotesk carries headings, stats and the wordmark: its squared
 * terminals and wide, even figures read as technical and athletic, and its
 * digits stay legible at a glance across a gym. Inter carries everything that
 * is read rather than scanned — body copy, labels, captions — where its taller
 * x-height and narrower set width fit more words per line without strain.
 */
export const font = {
  /** Space Grotesk — headings, stats, wordmark. */
  displayMedium: 'SpaceGrotesk_500Medium',
  displaySemi: 'SpaceGrotesk_600SemiBold',
  displayBold: 'SpaceGrotesk_700Bold',
  /** Inter — body copy, labels, captions. */
  bodyRegular: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export const palette = {
  /** Page background. Near-black graphite, cooled. */
  base: '#06090C',
  /** Inset / recessed areas: tab bar, strips, chart wells. */
  surfaceSunken: '#0F1419',
  /** Default card / surface. */
  surface: '#171D23',
  /** Raised surface (nested cards, inputs, stat tiles). */
  surfaceRaised: '#202730',
  /** Highest surface (sheets, menus, pressed states). */
  surfaceHigh: '#29323B',
  /** Hairline dividers and card borders. */
  border: '#313B44',
  borderStrong: '#3E4A55',

  /** Primary accent: ice cyan. Actions, progress, "live" state. */
  accent: '#4FD8F5',
  accentPressed: '#2FB8D6',
  accentSoft: 'rgba(79, 216, 245, 0.13)',
  accentGlow: 'rgba(79, 216, 245, 0.26)',
  /** Readable text/icon colour when placed on top of `accent`. */
  onAccent: '#04222C',

  /** Achievement accent: warm amber. PRs and milestones only. */
  gold: '#F2A03C',
  goldPressed: '#D9872A',
  goldSoft: 'rgba(242, 160, 60, 0.14)',
  goldGlow: 'rgba(242, 160, 60, 0.28)',

  /**
   * Text ramp.
   *
   * Three steps, all of which have to clear WCAG AA (4.5:1) against the
   * surface ladder — `textFaint` is not decorative here: it carries the
   * planner's "tap to add" affordance, every stat tile's detail line and the
   * community privacy guarantees. The ramp was measured against
   * `surface`/`surfaceRaised`/`surfaceHigh` and lifted until the weakest pair
   * (`textFaint` on `surfaceHigh`) cleared the threshold at 4.88:1.
   */
  text: '#EAF5F8',
  textMuted: '#AFBEC5',
  textFaint: '#90A1AB',

  success: '#5BE3A8',
  successSoft: 'rgba(91, 227, 168, 0.13)',
  warning: '#F0B45B',
  warningSoft: 'rgba(240, 180, 91, 0.13)',
  danger: '#EF6565',
  dangerSoft: 'rgba(239, 101, 101, 0.13)',
  /**
   * Informational / rest state. Indigo rather than the blue it used to be:
   * rest-day UI sits directly beside accent UI, and a blue that close to the
   * cyan accent reads as a washed-out version of it rather than as its own
   * status.
   */
  info: '#8193F2',
  infoSoft: 'rgba(129, 147, 242, 0.13)',

  /**
   * Tinted card/control edges.
   *
   * A tonal card pairs its `*Soft` fill with the matching `*Border` so the two
   * are never mixed by hand at a slightly different alpha in each screen.
   */
  accentBorder: 'rgba(79, 216, 245, 0.38)',
  goldBorder: 'rgba(242, 160, 60, 0.40)',
  warningBorder: 'rgba(240, 180, 91, 0.40)',
  dangerBorder: 'rgba(239, 101, 101, 0.40)',
  successBorder: 'rgba(91, 227, 168, 0.40)',
  infoBorder: 'rgba(129, 147, 242, 0.40)',

  /**
   * Tinted **card** surfaces, pre-composited.
   *
   * The `*Soft` values above are alpha washes, which is right for a badge or
   * an icon well sitting on a known surface. For a whole card they are not:
   * a translucent card fill over the lit field renders with its padding ring
   * visibly weaker than its content area on Android — a hard-edged box inside
   * the box, measured at #31453d against #344f49 on a `gold` card, and still
   * present with elevation removed and with the fill composited as an overlay
   * layer. Every opaque card on the same screen is uniform.
   *
   * So card tones use these instead: the same `*Soft` wash already flattened
   * over `surface`, so a tinted card reads at exactly the depth a neutral card
   * does and carries no alpha for the platform to band.
   */
  accentSurface: '#1E353E',
  goldSurface: '#362F27',
  warningSurface: '#33312A',
  dangerSurface: '#33262C',

  /** Transparent overlay behind modals and sheets. */
  scrim: 'rgba(3, 6, 9, 0.74)',
} as const;

/**
 * Frosted surfaces.
 *
 * `fill` is laid over a blur of whatever is behind it; `border` is the
 * hairline that keeps the sheet's edge legible against a light part of the
 * field, and `highlight` is the single bright line along its top edge that
 * makes it read as a pane of glass rather than a flat wash.
 *
 * These only work over `field` or imagery. Over flat `base` the blur has
 * nothing to pick up and the surface reads as a grey panel — use `surface`
 * there instead.
 */
export const glass = {
  /** The cool wash that makes a sheet read lighter than the ground it sits on. */
  fill: 'rgba(158, 206, 226, 0.10)',
  /** A sheet that has to lift off an already-light part of the field. */
  fillStrong: 'rgba(158, 206, 226, 0.16)',
  /** A recessed sheet — darker than its ground rather than lighter. */
  recess: 'rgba(4, 10, 14, 0.40)',
  border: 'rgba(255, 255, 255, 0.11)',
  highlight: 'rgba(255, 255, 255, 0.16)',

  /**
   * The same three surfaces for platforms that cannot blur.
   *
   * `blurMethod: 'dimezisBlurViewSdk31Plus'` falls back to `none` below
   * Android 12 (SDK 31), well above this app's `minSdkVersion` — so on a large
   * share of devices the frosted fills above are laid over an *unblurred*
   * field.
   * A 10%-alpha wash over a live gradient with nothing averaging it reads as
   * muddy rather than as glass, and it drags text contrast down with it: the
   * same caption measures 1.89:1 over the wash and 5.65:1 over `surface`.
   *
   * This is the case the token doc already calls out — "over flat `base` the
   * blur has nothing to pick up and the surface reads as a grey panel — use
   * `surface` there instead". These are that substitution, kept beside the
   * glass values so the two ladders stay in step. The hairline border and the
   * top highlight still apply; only the fill changes.
   */
  solidFill: palette.surface,
  solidFillStrong: palette.surfaceRaised,
  solidRecess: palette.surfaceSunken,

  /** `expo-blur` intensity (1–100). */
  blur: 48,
  /**
   * The thinnest dark material. A plain `dark` tint lays enough black over the
   * blur to leave the sheet darker than the field, which reads as a hole
   * rather than as glass.
   */
  tint: 'systemUltraThinMaterialDark',
} as const;

/**
 * The lit field behind glass.
 *
 * Gradient stops for `expo-linear-gradient`, written dark-to-light in the
 * direction they are drawn. `page` is the app's ground; `lit` is a session
 * still to come and `rest` the same surface with its light down, for one
 * already logged or a rest day. The pair is what makes a completed session
 * read as finished without a second accent colour.
 */
export const field = {
  page: ['#06111A', '#050C12', '#04080C'],
  lit: ['#0F5F7E', '#0A3851', '#06202F'],
  rest: ['#27404D', '#1B2F3C', '#121F2A'],
  /**
   * The three soft lights dropped over the ground. Hex rather than rgba
   * because they are drawn as SVG radial stops, which take colour and opacity
   * separately: `key` top-right, `fill` upper-left, `low` lower-left.
   */
  key: '#5CE6FF',
  fillLight: '#2C84C8',
  low: '#22B4D8',
} as const;

/**
 * Shading for the generated anatomy figures.
 *
 * The body is a three-stop graphite gradient rather than a flat silhouette, so
 * the figure reads as a lit form. Kept as tokens because the same ramp is
 * reproduced in the SVG embedded in exported PDF reports, and the two must not
 * drift apart.
 */
export const anatomy = {
  bodyHigh: '#3B454E',
  bodyMid: '#2A333B',
  bodyLow: '#1C242B',
  /** Deep end of the primary-muscle ramp, under `palette.accent`. */
  primaryDeep: '#1C7E99',
  /** Deep end of the secondary-muscle ramp, under `palette.gold`. */
  secondaryDeep: '#C06F1C',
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
  lg: 18,
  xl: 24,
  xxl: 30,
  pill: 999,
} as const;

/**
 * Android elevation + shadow pairs. Android only renders `elevation`, but the
 * shadow props keep the tokens meaningful if the app is ever run on iOS.
 */
export const shadow = {
  none: {},
  card: {
    elevation: 2,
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
  /** Hero surfaces: the dashboard workout card, the PR celebration. */
  hero: {
    elevation: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.55,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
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
 * Typography scale.
 *
 * Each variant names its `fontFamily` outright and deliberately sets **no**
 * `fontWeight`. One family is registered per weight, so the family alone
 * already selects the face; adding a matching `fontWeight` on Android makes the
 * platform apply faux-bold *on top of* an already-bold file, which thickens
 * headings unevenly. Weight is chosen by picking the right `font.*` constant.
 *
 * Optical sizing is applied through negative tracking that grows with size:
 * large display type is set tight so it reads as one shape, while body copy
 * keeps its natural spacing for legibility.
 *
 * `numeric` variants opt into tabular figures so that live-updating stats
 * (weights, timers, volume) do not jitter as digits change. Both bundled
 * families ship the OpenType `tnum` feature this relies on.
 */
export const type = {
  display: {
    fontFamily: font.displayBold,
    fontSize: 44,
    lineHeight: 48,
    letterSpacing: -1.1,
  },
  h1: {
    fontFamily: font.displayBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
  },
  h2: {
    fontFamily: font.displayBold,
    fontSize: 23,
    lineHeight: 29,
    letterSpacing: -0.45,
  },
  h3: {
    fontFamily: font.displaySemi,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.25,
  },
  body: { fontFamily: font.bodyMedium, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: font.bodySemi, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: font.bodyMedium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: font.bodyMedium, fontSize: 11, lineHeight: 15 },
  /** All-caps section eyebrow. */
  overline: {
    fontFamily: font.bodyBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.2,
  },
  statLarge: {
    fontFamily: font.displayBold,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -1.2,
  },
  stat: {
    fontFamily: font.displayBold,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.7,
  },
  statSmall: {
    fontFamily: font.displaySemi,
    fontSize: 19,
    lineHeight: 23,
    letterSpacing: -0.35,
  },
  /**
   * The timer / hero readout. Oversized, tightly tracked, tabular — built to
   * be read from arm's length with a barbell in the way.
   */
  readout: {
    fontFamily: font.displayBold,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: -1.8,
  },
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

/**
 * Shared geometry so a card, a button and an input never disagree about how
 * tall or how round they are.
 */
export const control = {
  /** Button heights by size token. */
  heightSm: 36,
  heightMd: 48,
  heightLg: 56,
  /** Minimum Android touch target. */
  touchMin: 48,
  /** Standard card padding. */
  cardPadding: spacing.lg,
  /** Standard icon sizes. */
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,
} as const;

/** Stable colour-per-muscle-group mapping used by charts and chips. */
export const muscleColors: Record<string, string> = {
  chest: '#FF8A63',
  back: '#5AA9F0',
  shoulders: '#BC8DF5',
  biceps: '#52DDA0',
  triceps: '#F0B45B',
  legs: '#F2A03C',
  core: '#4FD9CC',
  glutes: '#F2719F',
  cardio: '#4FD8F5',
};

export const theme = {
  palette,
  glass,
  field,
  spacing,
  radius,
  shadow,
  type,
  motion,
  control,
  font,
  anatomy,
} as const;
