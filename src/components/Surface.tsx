/**
 * Layout surfaces: the screen frame, cards and dividers.
 *
 * `Screen` owns the dark background, the Android status-bar inset and the
 * bottom inset for the floating tab bar, so no screen has to recompute them.
 * Because the app targets an Android version where edge-to-edge is enforced,
 * the status bar is always drawn over — applying that inset here, once, is what
 * keeps every screen's first row of content clear of it.
 *
 * ### Glass
 *
 * `Screen` also owns the lit field that frosted cards blur. Android does not
 * blur "whatever happens to be behind you": a `BlurView` samples one declared
 * `BlurTargetView`. So the field is that target, and `Screen` publishes it on
 * a context that `Card` reads — which is also why a frosted card only ever
 * blurs the ground, never the rows scrolling past it. That is the intended
 * look, and it keeps the cost to one sampled layer per screen.
 */

import {
  createContext,
  useContext,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Platform,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { field, glass, palette, radius, shadow, spacing } from '@/constants/theme';

/**
 * The screen's lit field, for frosted surfaces to blur.
 *
 * `null` outside a `Screen`; a card there falls back to a plain translucent
 * surface rather than failing, which is what a card in a sheet or a modal
 * gets today.
 */
const FieldTarget = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null);

/**
 * Can this platform actually blur?
 *
 * `Card` asks for `dimezisBlurViewSdk31Plus`, which blurs on Android 12+ and
 * **falls back to no blur at all** below that. The app's `minSdkVersion` is
 * far below 31, so this is not an edge case. Knowing the answer up front lets a frosted
 * card swap its fill for the opaque equivalent rather than laying a thin light
 * wash over an unblurred gradient, which reads as muddy and costs the text on
 * it roughly three stops of contrast.
 */
const CAN_BLUR = Platform.OS === 'android' ? Number(Platform.Version) >= 31 : true;

/**
 * Height of the tab bar slab itself.
 *
 * Derived from the same tokens `TabBar` lays itself out with — icon slot, row
 * gap, label line box, vertical padding and the hairline edge — and imported
 * *by* `TabBar` to set its own height, so the bar and the clearance below it
 * cannot drift apart. It was previously a single hardcoded number covering
 * both, which under-reserved on a device with a navigation bar and
 * over-reserved on one with gestures.
 */
export const TAB_BAR_SLAB_HEIGHT =
  30 /* icon slot */ +
  3 /* row gap */ +
  15 /* caption line box */ +
  spacing.sm * 2 /* vertical padding */ +
  2; /* hairline edge, top and bottom */

/** Gap between the tab bar slab and the system navigation bar, so it floats. */
export const TAB_BAR_GAP = spacing.sm;

/**
 * Vertical space the floating tab bar occupies, including the bottom inset.
 *
 * A hook rather than a constant because the bottom inset is 44dp behind
 * three-button navigation and roughly a third of that behind gestures — a
 * fixed number is wrong on one of them.
 */
export function useTabBarClearance(): number {
  const insets = useSafeAreaInsets();
  return TAB_BAR_SLAB_HEIGHT + TAB_BAR_GAP + Math.max(insets.bottom, spacing.md);
}

/** Horizontal gutter used by every scrolling body in the app. */
export const SCREEN_GUTTER = spacing.lg;

export interface ScreenProps extends ViewProps {
  children: ReactNode;
  /** Add bottom padding so content clears the floating tab bar. */
  withTabBar?: boolean;
  /** Apply the top safe-area inset. Off for screens with their own header. */
  withTopInset?: boolean;
  /** Lift the field's key light, for a screen that leads with a hero. */
  glow?: boolean;
}

export function Screen({
  children,
  withTabBar = false,
  withTopInset = true,
  glow = false,
  style,
  ...rest
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const fieldRef = useRef<ComponentRef<typeof View> | null>(null);
  return (
    <View
      {...rest}
      style={[
        styles.screen,
        {
          paddingTop: withTopInset ? insets.top : 0,
          paddingBottom: withTabBar ? 0 : insets.bottom,
        },
        style,
      ]}
    >
      {/* Always drawn, not just under `glow`: a frosted card over flat black
          has nothing to blur and reads as a grey panel. */}
      <BlurTargetView ref={fieldRef} style={StyleSheet.absoluteFill} pointerEvents="none">
        <AmbientField bright={glow} />
      </BlurTargetView>
      <FieldTarget.Provider value={fieldRef}>{children}</FieldTarget.Provider>
    </View>
  );
}

/**
 * The lit ground.
 *
 * Three soft lights over near-black: a cyan key off the top-right, a cooler
 * fill upper-left and a low light near the foot, so a sheet anywhere down the
 * page has something to pick up rather than only the ones near the header.
 * Each stays well under a third opacity — at a glance it has to register as
 * light, not as colour, or the accent stops being an event.
 */
function AmbientField({ bright = false }: { bright?: boolean }) {
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="wm-screen-fill" cx="0.04" cy="0.28" r="0.82">
          <Stop offset="0" stopColor={field.fillLight} stopOpacity="0.26" />
          <Stop offset="1" stopColor={field.fillLight} stopOpacity="0" />
        </RadialGradient>
        {/* A screen is far taller than it is wide, so it needs a light around
            its waist as well: without one, every sheet below the header has
            flat black behind it and stops reading as glass. */}
        <RadialGradient id="wm-screen-mid" cx="0.92" cy="0.52" r="0.8">
          <Stop offset="0" stopColor={field.low} stopOpacity="0.20" />
          <Stop offset="1" stopColor={field.low} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="wm-screen-low" cx="0.16" cy="0.84" r="0.85">
          <Stop offset="0" stopColor={field.low} stopOpacity="0.22" />
          <Stop offset="1" stopColor={field.low} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="wm-screen-key" cx="0.9" cy="0.05" r="0.8">
          <Stop offset="0" stopColor={field.key} stopOpacity={bright ? '0.32' : '0.22'} />
          <Stop offset="1" stopColor={field.key} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-screen-fill)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-screen-mid)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-screen-low)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#wm-screen-key)" />
    </Svg>
  );
}

export interface ScreenScrollProps extends ScrollViewProps {
  children: ReactNode;
  withTabBar?: boolean;
  /**
   * Centre the body in whatever height is left over.
   *
   * For screens whose entire content is a single empty state. Pinned to the
   * top of an otherwise blank screen, an empty state reads as a page that
   * failed to load; centred, it reads as the state it is. Content still
   * scrolls normally once it outgrows the viewport.
   */
  center?: boolean;
}

/** Scrolling body with consistent horizontal gutters. */
export function ScreenScroll({
  children,
  withTabBar = false,
  center = false,
  contentContainerStyle,
  ...rest
}: ScreenScrollProps) {
  const tabBarClearance = useTabBarClearance();
  return (
    <ScrollView
      {...rest}
      showsVerticalScrollIndicator={false}
      // Android's default glow would flash the wrong colour at the top.
      overScrollMode="never"
      contentContainerStyle={[
        styles.scrollContent,
        // The bar's own height plus a full section gap, so the last card ends
        // on the page's rhythm rather than stopping just short of the bar.
        withTabBar && { paddingBottom: tabBarClearance + spacing.xxl },
        center && styles.scrollCentred,
        contentContainerStyle,
      ]}
    >
      {children}
    </ScrollView>
  );
}

export type CardTone =
  | 'default'
  | 'raised'
  | 'sunken'
  | 'accent'
  | 'gold'
  | 'warning'
  | 'danger'
  | 'flat';

export interface CardProps extends ViewProps {
  children: ReactNode;
  tone?: CardTone;
  padded?: boolean;
  /** Use the larger hero radius and a deeper shadow. */
  hero?: boolean;
}

const TONE_STYLE: Record<CardTone, ViewStyle> = {
  default: { backgroundColor: glass.fill, borderColor: glass.border },
  raised: { backgroundColor: glass.fillStrong, borderColor: glass.border },
  sunken: { backgroundColor: glass.recess, borderColor: glass.border },
  // Opaque, pre-composited tints — see `palette.*Surface` for why a card does
  // not use the `*Soft` alpha washes that badges and icon wells do.
  accent: { backgroundColor: palette.accentSurface, borderColor: palette.accentBorder },
  gold: { backgroundColor: palette.goldSurface, borderColor: palette.goldBorder },
  warning: { backgroundColor: palette.warningSurface, borderColor: palette.warningBorder },
  danger: { backgroundColor: palette.dangerSurface, borderColor: palette.dangerBorder },
  flat: { backgroundColor: 'transparent', borderColor: 'transparent' },
};

/**
 * Which tones are frosted.
 *
 * The neutral surfaces are glass; the tinted ones stay as flat washes. A
 * status colour laid over a blur loses the very thing it is there to do —
 * read as one unmistakable colour — and a warning that changes shade with
 * whatever it happens to be sitting over is not a warning.
 */
const FROSTED: Record<CardTone, boolean> = {
  default: true,
  raised: true,
  sunken: true,
  accent: false,
  gold: false,
  warning: false,
  danger: false,
  flat: false,
};

/**
 * What a frosted tone becomes when the platform cannot blur.
 *
 * One rung of the opaque surface ladder each, matching the depth the frosted
 * version is meant to read at.
 */
const SOLID_FILL: Partial<Record<CardTone, string>> = {
  default: glass.solidFill,
  raised: glass.solidFillStrong,
  sunken: glass.solidRecess,
};

export function Card({
  children,
  tone = 'default',
  padded = true,
  hero = false,
  style,
  ...rest
}: CardProps) {
  const target = useContext(FieldTarget);
  const frosted = FROSTED[tone];
  const { backgroundColor, borderColor } = TONE_STYLE[tone];
  const filled = tone !== 'flat';
  // A frosted tone with nothing to blur stands in the opaque rung instead of
  // laying its thin wash over a live gradient.
  const fill = frosted && !CAN_BLUR ? (SOLID_FILL[tone] ?? backgroundColor) : backgroundColor;

  return (
    <View
      {...rest}
      style={[
        styles.card,
        hero && styles.cardHero,
        { borderColor },
        filled && (hero ? shadow.hero : shadow.card),
        padded && styles.cardPadded,
        style,
      ]}
    >
      {frosted && CAN_BLUR && (
        <BlurView
          blurTarget={target ?? undefined}
          // Real blur on Android 12+ only; below that this method is a no-op,
          // which is why `fill` has already swapped to the opaque rung.
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={glass.blur}
          tint={glass.tint}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}
      {/*
        Every fill is an overlay layer, never the parent's `backgroundColor`.
        Set as a background on the padded card view, a translucent tone renders
        its padding ring at roughly half strength on Android — a visible
        hard-edged box inside the box, measured at #164452 against #1a4f60 on
        an `accent` card. Composited as an absolutely-positioned child it is
        uniform edge to edge.
      */}
      {filled && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} pointerEvents="none" />
      )}
      {frosted && <View style={styles.cardSheen} pointerEvents="none" />}
      {children}
    </View>
  );
}

export function Divider({ style, ...rest }: ViewProps) {
  return <View {...rest} style={[styles.divider, style]} />;
}

/** Fixed-gap vertical spacer, for places where margins would fight. */
export function Gap({ size = spacing.lg }: { size?: number }) {
  return <View style={{ height: size }} />;
}

/** Simple horizontal row with a configurable gap. */
export function Row({
  children,
  gap = spacing.sm,
  align = 'center',
  justify = 'flex-start',
  wrap = false,
  style,
  ...rest
}: ViewProps & {
  children: ReactNode;
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
}) {
  return (
    <View
      {...rest}
      style={[
        {
          flexDirection: 'row',
          alignItems: align,
          justifyContent: justify,
          flexWrap: wrap ? 'wrap' : 'nowrap',
          gap,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.base,
  },
  /** The bright line along a sheet's top edge that makes it read as a pane. */
  cardSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: glass.highlight,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_GUTTER,
    paddingBottom: spacing.xxxl,
  },
  scrollCentred: { flexGrow: 1, justifyContent: 'center' },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
  },
  cardHero: { borderRadius: radius.xl },
  cardPadded: {
    padding: spacing.lg,
  },
  divider: {
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: palette.border,
    width: '100%',
  },
});
