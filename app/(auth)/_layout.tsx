import { Redirect, Stack } from 'expo-router';
import { palette } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function AuthLayout() {
  const { phase } = useAuth();

  // An authenticated user should never see the sign-in screen, including after
  // a deep-link callback resolves while this group is mounted.
  if (phase === 'signed_in') return <Redirect href="/(tabs)" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.base },
      }}
    />
  );
}
