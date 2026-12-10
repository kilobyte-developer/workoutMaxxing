/**
 * Entry gate. Sends the user to the tabs or to sign-in once auth has resolved.
 *
 * While resolving, it shows the branded loading state rather than flashing a
 * sign-in screen at a user who is already authenticated.
 */

import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { APP_NAME, APP_TAGLINE } from '@/constants/config';
import { palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Loading } from '@/components/Feedback';
import { useAuth } from '@/providers/AuthProvider';

export default function Index() {
  const { phase, databaseReady } = useAuth();

  if (phase === 'loading' || !databaseReady) {
    return (
      <View style={styles.root}>
        <Wordmark />
        <AppText variant="h2" center style={styles.name}>
          {APP_NAME}
        </AppText>
        <AppText variant="small" tone="muted" center>
          {APP_TAGLINE}
        </AppText>
        <Loading message="Opening your training log" />
      </View>
    );
  }

  return <Redirect href={phase === 'signed_in' ? '/(tabs)' : '/(auth)/sign-in'} />;
}

/** The lime "W" chevron used as the app's mark. */
export function Wordmark({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M2.4 4.6 L7.4 19.4 L12 11.2 L16.6 19.4 L21.6 4.6"
        stroke={palette.accent}
        strokeWidth={2.6}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.base,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  name: { marginTop: spacing.lg, letterSpacing: 1 },
});
