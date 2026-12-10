/**
 * Haptics wrapper.
 *
 * Every call is fire-and-forget and swallows errors: a device without a
 * vibrator, or with haptics disabled in system settings, must never turn a
 * successful set log into a crash.
 */

import * as Haptics from 'expo-haptics';

const safe = (run: () => Promise<unknown>): void => {
  void run().catch(() => {
    /* Haptics are a nicety, never a requirement. */
  });
};

/** Light tick: selection changes, chips, steppers. */
export const tapLight = (): void =>
  safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

/** Medium thud: a set was saved, a day was planned. */
export const tapMedium = (): void =>
  safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));

/** Heavy: workout finished. */
export const tapHeavy = (): void =>
  safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));

export const notifySuccess = (): void =>
  safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

export const notifyWarning = (): void =>
  safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));

export const notifyError = (): void =>
  safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));

/**
 * PR celebration pattern: a rising double-tap followed by a success notch.
 * Distinct enough from an ordinary set save to be felt without looking.
 */
export function celebrate(): void {
  safe(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await new Promise((resolve) => setTimeout(resolve, 90));
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    await new Promise((resolve) => setTimeout(resolve, 110));
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  });
}
