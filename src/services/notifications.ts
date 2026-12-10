/**
 * Local notifications.
 *
 * One scheduled notification: the weekly planning reminder, by default Sunday
 * at 19:00 *local* time. It is scheduled with the OS using a weekly trigger,
 * so it fires with no server, no cron job and no connectivity. Changing the
 * reminder time cancels and reschedules it.
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  NOTIFICATION_CHANNEL_ID,
  NOTIFICATION_IDS,
} from '@/constants/config';

/** Exact copy required by the spec. */
export const WEEKLY_REMINDER_TITLE = 'Your next week is waiting.';
export const WEEKLY_REMINDER_BODY = 'Plan your workouts on WorkoutMaxxing.';

export type PermissionOutcome = 'granted' | 'denied' | 'undetermined';

/**
 * Notifications are presented while the app is in the foreground too, so a
 * reminder that lands mid-session is still visible.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Android 8+ requires every notification to belong to a channel. Creating it
 * explicitly means the user sees "Reminders" in system settings rather than
 * expo's fallback "Miscellaneous" channel.
 */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    name: 'Reminders',
    description: 'Weekly planning reminders from WorkoutMaxxing.',
    importance: Notifications.AndroidImportance.DEFAULT,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: '#C8FF3C',
  });
}

export async function getPermissionStatus(): Promise<PermissionOutcome> {
  const settings = await Notifications.getPermissionsAsync();
  if (settings.granted) return 'granted';
  if (settings.status === 'undetermined') return 'undetermined';
  return 'denied';
}

/** Ask for permission, creating the channel first so the prompt is accurate. */
export async function requestPermission(): Promise<PermissionOutcome> {
  await ensureAndroidChannel();
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return 'granted';
  // Android returns `denied` permanently after two refusals; asking again is a
  // no-op rather than an error, so there is nothing to special-case.
  const result = await Notifications.requestPermissionsAsync();
  if (result.granted) return 'granted';
  return result.status === 'undetermined' ? 'undetermined' : 'denied';
}

export interface ReminderSchedule {
  /** 1 = Sunday through 7 = Saturday, matching `WeeklyTriggerInput`. */
  weekday: number;
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: ReminderSchedule = { weekday: 1, hour: 19, minute: 0 };

/**
 * Schedule (or reschedule) the weekly planning reminder.
 *
 * The existing notification is always cancelled first so changing the time can
 * never leave two reminders registered.
 */
export async function scheduleWeeklyPlanningReminder(
  schedule: ReminderSchedule = DEFAULT_REMINDER,
): Promise<{ scheduled: boolean; reason?: string }> {
  const permission = await getPermissionStatus();
  if (permission !== 'granted') {
    return { scheduled: false, reason: 'Notification permission has not been granted.' };
  }

  await ensureAndroidChannel();
  await cancelWeeklyPlanningReminder();

  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_IDS.weeklyPlanning,
    content: {
      title: WEEKLY_REMINDER_TITLE,
      body: WEEKLY_REMINDER_BODY,
      // Deep-links into the planner for next week when tapped.
      data: { route: '/plan', intent: 'plan_next_week' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: clampWeekday(schedule.weekday),
      hour: clampHour(schedule.hour),
      minute: clampMinute(schedule.minute),
      channelId: NOTIFICATION_CHANNEL_ID,
    },
  });

  return { scheduled: true };
}

export async function cancelWeeklyPlanningReminder(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(NOTIFICATION_IDS.weeklyPlanning);
  } catch {
    // Cancelling something that was never scheduled is not an error.
  }
}

/** Everything currently scheduled, for the settings screen to display. */
export async function getScheduledReminders(): Promise<Notifications.NotificationRequest[]> {
  return Notifications.getAllScheduledNotificationsAsync();
}

/** `Sunday at 19:00` — how the reminder time is shown in settings. */
export function describeSchedule(schedule: ReminderSchedule): string {
  const names = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const day = names[clampWeekday(schedule.weekday) - 1] ?? 'Sunday';
  const hour = String(clampHour(schedule.hour)).padStart(2, '0');
  const minute = String(clampMinute(schedule.minute)).padStart(2, '0');
  return `${day} at ${hour}:${minute}`;
}

const clampWeekday = (value: number): number => Math.min(7, Math.max(1, Math.round(value)));
const clampHour = (value: number): number => Math.min(23, Math.max(0, Math.round(value)));
const clampMinute = (value: number): number => Math.min(59, Math.max(0, Math.round(value)));
