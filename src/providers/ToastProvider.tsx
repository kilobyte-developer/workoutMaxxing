/**
 * Lightweight toast layer.
 *
 * Used for confirmations that must not interrupt a workout — "Sleep recorded:
 * 5h 00m", "Set saved", "Synced" — so the user never loses their place in the
 * set-logging flow to a modal.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motion, palette, radius, shadow, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Icon, type IconName } from '@/components/Icon';

export type ToastTone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  icon?: IconName;
  durationMs?: number;
}

interface ToastState {
  show: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastState | null>(null);

const TONE_COLOR: Record<ToastTone, string> = {
  neutral: palette.borderStrong,
  success: palette.success,
  warning: palette.warning,
  danger: palette.danger,
  accent: palette.accent,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(-16);

  const show = useCallback((options: ToastOptions) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(options);
    opacity.value = withTiming(1, { duration: motion.fast });
    translateY.value = withTiming(0, { duration: motion.normal });

    timer.current = setTimeout(() => {
      opacity.value = withTiming(0, { duration: motion.fast });
      translateY.value = withTiming(-16, { duration: motion.fast });
      timer.current = setTimeout(() => setToast(null), motion.fast);
    }, options.durationMs ?? 2600);
  }, [opacity, translateY]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const value = useMemo<ToastState>(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <View
          style={[styles.host, { top: insets.top + spacing.md }]}
          pointerEvents="none"
        >
          <Animated.View
            style={[
              styles.toast,
              { borderColor: TONE_COLOR[toast.tone ?? 'neutral'] },
              animatedStyle,
            ]}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            {toast.icon && (
              <Icon name={toast.icon} size={18} color={TONE_COLOR[toast.tone ?? 'neutral']} />
            )}
            <AppText variant="small" style={styles.message}>
              {toast.message}
            </AppText>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastState {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>.');
  return context;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
    zIndex: 100,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: '100%',
    backgroundColor: palette.surfaceHigh,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...shadow.raised,
  },
  message: { flexShrink: 1 },
});
