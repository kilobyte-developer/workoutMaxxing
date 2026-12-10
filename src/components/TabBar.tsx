/**
 * Floating bottom tab bar.
 *
 * Custom rather than the platform default so it can carry the app's visual
 * language: a rounded graphite slab lifted off the background, with the active
 * tab marked by a lime pill and a glow. Accessibility roles come from the
 * navigator's descriptors so screen readers still announce tabs correctly.
 */

import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { motion, palette, radius, shadow, spacing } from '@/constants/theme';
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

export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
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
          scale.value = withTiming(0.92, { duration: motion.instant });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: motion.fast });
        }}
        style={styles.tab}
        hitSlop={8}
      >
        <View style={[styles.iconSlot, focused && styles.iconSlotActive]}>
          <Icon
            name={iconName}
            size={21}
            color={focused ? palette.accent : palette.textFaint}
            filled={focused && iconName === 'home'}
          />
        </View>
        <AppText variant="caption" style={focused ? styles.labelActive : styles.label} numberOfLines={1}>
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
    backgroundColor: 'rgba(26,29,37,0.97)',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    ...shadow.raised,
  },
  tabWrapper: { flex: 1 },
  tab: { alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 2 },
  iconSlot: {
    width: 44,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSlotActive: {
    backgroundColor: palette.accentSoft,
  },
  label: { color: palette.textFaint, fontSize: 10 },
  labelActive: { color: palette.accent, fontSize: 10, fontWeight: '800' },
});
