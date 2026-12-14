/**
 * Bottom sheet.
 *
 * Built on the platform `Modal` so Android's back button dismisses it for
 * free, with a Reanimated slide-up and a scrim fade. Used for the sleep
 * check-in, the weekly check-in, exercise pickers, cardio editing and target
 * editing.
 */

import { type ReactNode, useEffect } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { control, motion, palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { IconButton } from './Button';
import { Icon } from './Icon';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Pinned action area below the scrolling content. */
  footer?: ReactNode;
  /** Let the sheet grow to most of the screen (exercise pickers). */
  tall?: boolean;
  /** Prevent dismissal by tapping the scrim. */
  dismissOnScrimPress?: boolean;
  contentStyle?: ViewStyle;
}

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  tall = false,
  dismissOnScrimPress = true,
  contentStyle,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(40);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      translateY.value = withTiming(0, { duration: motion.normal });
      opacity.value = withTiming(1, { duration: motion.normal });
    } else {
      translateY.value = 40;
      opacity.value = 0;
    }
  }, [visible, translateY, opacity]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  const scrimStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Animated.View style={[styles.scrim, scrimStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={StyleSheet.absoluteFill}
            onPress={dismissOnScrimPress ? onClose : undefined}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.panel,
            tall && styles.panelTall,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
            panelStyle,
          ]}
        >
          <View style={styles.grabber} />

          {(title || subtitle) && (
            <View style={styles.header}>
              <View style={styles.headerText}>
                {title && <AppText variant="h2">{title}</AppText>}
                {subtitle && (
                  <AppText variant="small" tone="muted" style={styles.subtitle}>
                    {subtitle}
                  </AppText>
                )}
              </View>
              <IconButton
                label="Close"
                onPress={onClose}
                size={36}
                icon={<Icon name="close" size={control.iconSm} color={palette.textMuted} />}
              />
            </View>
          )}

          <ScrollView
            style={tall ? styles.scrollTall : undefined}
            contentContainerStyle={[styles.content, contentStyle]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>

          {footer && <View style={styles.footer}>{footer}</View>}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: palette.scrim },
  panel: {
    backgroundColor: palette.surfaceHigh,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.borderStrong,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    maxHeight: '92%',
  },
  panelTall: { height: '88%' },
  scrollTall: { flex: 1 },
  grabber: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.borderStrong,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  headerText: { flex: 1 },
  subtitle: { marginTop: 2 },
  content: { paddingBottom: spacing.lg, gap: spacing.lg },
  footer: {
    paddingTop: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
  },
});
