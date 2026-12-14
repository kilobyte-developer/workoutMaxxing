/**
 * Floating bottom tab bar.
 *
 * Custom rather than the platform default so it can carry the app's visual
 * language: a rounded graphite slab lifted off the background, with the active
 * tab marked by an ice-cyan capsule that slides between positions rather than
 * cutting. The slide is what makes the bar feel like one object instead of five
 * separate buttons, and it doubles as the direction cue for where you just came
 * from. It slides only between *taps* — on first layout, and after a rotation,
 * it snaps, because a capsule gliding in from the left edge on mount reads as a
 * loading artefact rather than as navigation.
 *
 * Navigation itself is untouched — the routes, their order and `navigateToTab`
 * all come from the navigator, and accessibility roles come from its
 * descriptors, so screen readers still announce tabs correctly.
 */

import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { font, motion, palette, radius, shadow, spacing } from '@/constants/theme';
import { TAB_BAR_GAP, TAB_BAR_SLAB_HEIGHT } from './Surface';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';
import { tapLight } from '@/utils/haptics';

const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  plan: 'calendar',
  train: 'dumbbell',
  progress: 'trending',
  community: 'users',
};

const TAB_LABELS: Record<string, string> = {
  index: 'Home',
  plan: 'Plan',
  train: 'Train',
  progress: 'Progress',
  community: 'Community',
};

/** Inner padding of the slab, needed to place the sliding capsule. */
const BAR_INSET = spacing.xs;
const CAPSULE_HEIGHT = 30;

export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  // Measured rather than assumed, so the capsule lands correctly on any screen
  // width and after a rotation.
  const [barWidth, setBarWidth] = useState(0);

  const tabCount = state.routes.length;
  const tabWidth = barWidth > 0 ? (barWidth - BAR_INSET * 2) / tabCount : 0;

  // Driven from an effect rather than computed inside `useAnimatedStyle`, so
  // the first positioning — which happens only once `onLayout` has reported a
  // width, and would otherwise animate out of x=0 — is a snap. The same snap
  // covers a width change, leaving the timing curve for genuine tab changes.
  const translateX = useSharedValue(0);
  const lastWidth = useRef(0);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const target = BAR_INSET + state.index * tabWidth;
    const resized = lastWidth.current !== tabWidth;
    lastWidth.current = tabWidth;
    translateX.value = resized
      ? target
      : withTiming(target, { duration: motion.normal, easing: Easing.out(Easing.cubic) });
  }, [state.index, tabWidth, translateX]);

  const capsuleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View
      style={[
        styles.container,
        // A float needs somewhere to float: the slab clears the system
        // navigation bar rather than resting on its edge.
        { paddingBottom: Math.max(insets.bottom, spacing.md) + TAB_BAR_GAP },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.bar} onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}>
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[styles.capsule, { width: tabWidth, height: CAPSULE_HEIGHT }, capsuleStyle]}
          >
            <View style={styles.capsuleFill} />
          </Animated.View>
        )}

        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const iconName = TAB_ICONS[route.name] ?? 'home';
          const label = TAB_LABELS[route.name] ?? route.name;

          return (
            <TabButton
              key={route.key}
              focused={focused}
              label={label}
              iconName={iconName}
              onPress={() => {
                if (focused) return;
                tapLight();
                navigateToTab(route.key);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  focused,
  label,
  iconName,
  onPress,
}: {
  focused: boolean;
  label: string;
  iconName: IconName;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[styles.tabWrapper, animatedStyle]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={() => {
          scale.value = withTiming(0.9, { duration: motion.instant });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: motion.fast });
        }}
        style={styles.tab}
        hitSlop={10}
      >
        <View style={styles.iconSlot}>
          <Icon
            name={iconName}
            size={20}
            color={focused ? palette.accent : palette.textFaint}
            filled={focused && iconName === 'home'}
            strokeWidth={focused ? 2.1 : 1.8}
          />
        </View>
        <AppText
          variant="caption"
          style={focused ? styles.labelActive : styles.label}
          numberOfLines={1}
        >
          {label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    backgroundColor: 'transparent',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    // Pinned to the shared constant the scroll clearance is derived from, so
    // the bar's real height and the space reserved for it cannot drift.
    height: TAB_BAR_SLAB_HEIGHT,
    backgroundColor: palette.surfaceRaised,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
    paddingVertical: spacing.sm,
    paddingHorizontal: BAR_INSET,
    ...shadow.raised,
  },
  // Sits behind the icon row, aligned to the icon slot rather than the whole
  // button, so the label stays outside the tint.
  capsule: {
    position: 'absolute',
    top: spacing.sm,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleFill: {
    width: 46,
    height: CAPSULE_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.accentBorder,
  },
  tabWrapper: { flex: 1 },
  tab: { alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 0 },
  iconSlot: {
    height: CAPSULE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Size and line box come from the `caption` variant rather than being
  // hand-set here, so the slab's height stays derivable from the type scale.
  label: { color: palette.textFaint, letterSpacing: 0.2 },
  // Weight comes from the family, not `fontWeight` — see the type scale.
  labelActive: {
    color: palette.accent,
    fontFamily: font.bodyBold,
    letterSpacing: 0.2,
  },
});
