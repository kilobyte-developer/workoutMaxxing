/**
 * Root layout.
 *
 * Mounts the provider stack in dependency order — gestures, safe area, toasts,
 * auth (which opens SQLite), then sync (which needs to know who is signed in)
 * — and holds the splash screen until the local database is ready and the
 * bundled typefaces are registered, so no screen ever renders against a
 * database that has not been migrated or in a fallback system font that would
 * reflow a frame later.
 */

import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { palette } from '@/constants/theme';
import { FONT_MAP } from '@/constants/fonts';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { SyncProvider } from '@/providers/SyncProvider';
import { ToastProvider } from '@/providers/ToastProvider';

void SplashScreen.preventAutoHideAsync();
// Paint the window background before the first frame so there is no white flash.
void SystemUI.setBackgroundColorAsync(palette.base);

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        {/*
          Light glyphs on the dark base. The bar is already translucent and
          drawn over — the app targets Android SDK 37, where edge-to-edge is
          enforced — so `Screen` is what applies the top inset.
        */}
        <StatusBar style="light" />
        <ToastProvider>
          <AuthProvider>
            <SyncProvider>
              <AppStack />
            </SyncProvider>
          </AuthProvider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function AppStack() {
  const { phase, databaseReady } = useAuth();
  // Bundled in the APK, so this resolves without a network round trip. The
  // error is surfaced rather than swallowed: if a face fails to register the
  // app still starts, just in the platform fallback font.
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);

  useEffect(() => {
    // The splash stays up until auth has resolved, SQLite is open and the
    // typefaces are registered.
    const ready = (phase !== 'loading' || !databaseReady) && (fontsLoaded || !!fontError);
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [phase, databaseReady, fontsLoaded, fontError]);

  // Render nothing under the splash until type is available, so no screen is
  // ever painted in a fallback font and then re-laid out.
  if (!fontsLoaded && !fontError) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.base },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen name="plan/[date]" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="plan/review" />
      <Stack.Screen name="workout/exercise/[id]" />
      <Stack.Screen name="workout/cardio" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="workout/summary" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="reports/index" />
      <Stack.Screen name="profile/index" />
      <Stack.Screen name="prs" />
      <Stack.Screen name="community/new" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="community/post/[id]" />
      <Stack.Screen name="community/user/[id]" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.base },
});
