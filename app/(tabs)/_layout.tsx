/**
 * Tab layout.
 *
 * Uses the JS tab navigator with a fully custom tab bar so the bottom
 * navigation matches the app's visual language. Also the place where the
 * weekly reminder is (re)scheduled once a signed-in user reaches the main
 * app, so the notification always reflects their current preference.
 */

import { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { palette } from '@/constants/theme';
import { TabBar } from '@/components/TabBar';
import { useAuth } from '@/providers/AuthProvider';
import {
  getPermissionStatus,
  scheduleWeeklyPlanningReminder,
} from '@/services/notifications';

export default function TabsLayout() {
  const { phase, profile } = useAuth();

  // Reschedule on every launch: the OS can drop scheduled notifications after
  // an app update or a "force stop", and rescheduling is idempotent.
  useEffect(() => {
    if (phase !== 'signed_in' || !profile) return;
    void (async () => {
      if ((await getPermissionStatus()) !== 'granted') return;
      await scheduleWeeklyPlanningReminder({
        weekday: profile.reminder_weekday,
        hour: profile.reminder_hour,
        minute: profile.reminder_minute,
      });
    })();
  }, [
    phase,
    profile?.reminder_weekday,
    profile?.reminder_hour,
    profile?.reminder_minute,
    profile,
  ]);

  if (phase === 'signed_out') return <Redirect href="/(auth)/sign-in" />;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.base },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
      <Tabs.Screen name="train" options={{ title: 'Train' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      <Tabs.Screen name="community" options={{ title: 'Community' }} />
    </Tabs>
  );
}
