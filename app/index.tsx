/**
 * Entry gate. Sends the user to the tabs or to sign-in once auth has resolved.
 *
 * While resolving, it shows the branded loading state rather than flashing a
 * sign-in screen at a user who is already authenticated. The marks themselves
 * live in `components/Brand` so this route holds routing logic only.
 */

import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { APP_TAGLINE } from '@/constants/config';
import { palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { BrandMark, Wordmark } from '@/components/Brand';
import { Loading } from '@/components/Feedback';
import { useAuth } from '@/providers/AuthProvider';

export default function Index() {
  const { phase, databaseReady } = useAuth();

  if (phase === 'loading' || !databaseReady) {
    return (
      <View style={styles.root}>
        <BrandMark size={56} />
        <View style={styles.name}>
          <Wordmark size="lg" />
        </View>
        <AppText variant="caption" tone="faint" center uppercase style={styles.tagline}>
          {APP_TAGLINE}
        </AppText>
        <Loading message="Opening your training log" />
      </View>
    );
  }

  return <Redirect href={phase === 'signed_in' ? '/(tabs)' : '/(auth)/sign-in'} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.base,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  name: { marginTop: spacing.lg },
  tagline: { marginTop: spacing.sm, letterSpacing: 1.6 },
});
