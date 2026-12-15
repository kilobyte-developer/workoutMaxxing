/**
 * Photo tile for picking a muscle group.
 *
 * The planner's group picker used to be a wrap of text chips. Tiles carry the
 * same choice with a graded photo of the group being trained, so the eight
 * options read at a glance rather than one word at a time.
 *
 * Unselected tiles sit back: photo dimmed, label muted. A selected tile comes
 * up to full brightness, takes a ring in the group's own colour (the colour the
 * charts and chips already use for it) and a check badge, so the state never
 * rests on colour alone.
 *
 * Laid out by `MuscleGroupGrid`, four to a row. On a 360dp phone each tile is
 * about 76dp wide; the label shrinks slightly rather than wrapping.
 */

import { useEffect } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { MuscleGroup } from '@/types';
import { motion, palette, radius, spacing } from '@/constants/theme';
import { MUSCLE_GROUPS } from '@/constants/muscles';
import { AppText } from './Text';
import { Icon } from './Icon';
import { muscleTileFor } from './AthleteImage';

/** Photo opacity on an unselected tile: set back, but still recognisable. */
const DIMMED = 0.6;

export interface MuscleGroupTileProps {
  group: MuscleGroup;
  label: string;
  color: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}

export function MuscleGroupTile({
  group,
  label,
  color,
  selected,
  onPress,
  disabled = false,
  style,
}: MuscleGroupTileProps) {
  const lit = useSharedValue(selected ? 1 : DIMMED);
  useEffect(() => {
    lit.value = withTiming(selected ? 1 : DIMMED, { duration: motion.normal });
  }, [selected, lit]);
  const photoStyle = useAnimatedStyle(() => ({ opacity: lit.value }));

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        selected && { borderColor: color },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, photoStyle]}>
        <Image
          source={muscleTileFor(group)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={motion.fast}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Animated.View>

      {/* Lower scrim: the label always sits on near-black, whatever the photo
          does behind it. */}
      <LinearGradient
        colors={['transparent', 'rgba(6,9,12,0.92)']}
        start={{ x: 0.5, y: 0.35 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {selected && (
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Icon name="check" size={11} color={palette.onAccent} strokeWidth={3} />
        </View>
      )}

      <AppText
        variant="small"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.82}
        style={[styles.label, { color: selected ? palette.text : palette.textMuted }]}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/** All eight groups, four to a row. */
export function MuscleGroupGrid({
  selected,
  onToggle,
  disabled,
}: {
  selected: MuscleGroup[];
  onToggle: (group: MuscleGroup) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.grid}>
      {MUSCLE_GROUPS.map((group) => (
        <MuscleGroupTile
          key={group.id}
          group={group.id}
          label={group.label}
          color={group.color}
          selected={selected.includes(group.id)}
          onPress={() => onToggle(group.id)}
          disabled={disabled}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tile: {
    // Four per row: the basis leaves room for three gaps, grow takes up the rest.
    flexBasis: '22%',
    flexGrow: 1,
    aspectRatio: 0.82,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: palette.surfaceSunken,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.6,
  },
  badge: {
    position: 'absolute',
    top: spacing.xs + 2,
    right: spacing.xs + 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    paddingHorizontal: spacing.xs + 2,
    paddingBottom: spacing.sm - 2,
  },
});
