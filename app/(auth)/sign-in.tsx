/**
 * Sign-in.
 *
 * Carries WorkoutMaxxing branding, not the Supabase project name — the name
 * shown on Google's own consent screen is configured in the Google Auth
 * Platform branding settings (see README section 4).
 *
 * The screen is honest about configuration: when Supabase credentials are
 * missing it says so and explains the next step instead of showing a button
 * that cannot work.
 *
 * Layout note: the hero scrolls and the actions are pinned. On a short Android
 * screen the three selling points can scroll away, but "Continue with Google"
 * never does.
 */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { APP_TAGLINE, ENABLE_TEST_ACCESS, IS_SUPABASE_CONFIGURED } from '@/constants/config';
import { control, palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button } from '@/components/Button';
import { Card, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Icon, type IconName } from '@/components/Icon';
import { BrandLockup } from '@/components/Brand';
import { AnatomyFigure } from '@/components/anatomy/AnatomyFigure';
import { useAuth } from '@/providers/AuthProvider';

export default function SignIn() {
  const { signInWithGoogle, signInAsTestUser, signingIn, lastSignInOutcome, dismissSignInOutcome } =
    useAuth();
  const [cancelledOnce, setCancelledOnce] = useState(false);

  const handleSignIn = async () => {
    dismissSignInOutcome();
    const outcome = await signInWithGoogle();
    if (outcome.status === 'cancelled') setCancelledOnce(true);
  };

  const handleTestSignIn = async () => {
    dismissSignInOutcome();
    await signInAsTestUser();
  };

  return (
    <Screen glow>
      <ScreenScroll contentContainerStyle={styles.scroll}>
        <BrandLockup size="md" tagline={APP_TAGLINE} style={styles.lockup} />

        {/* --- Hero figures ------------------------------------- */}
        <View style={styles.stage}>
          <LinearGradient
            colors={[palette.accentSoft, 'transparent']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={styles.figures}>
            <AnatomyFigure
              view="front"
              primaryRegions={['pec_upper', 'pec_lower', 'quad']}
              secondaryRegions={['delt_front', 'abs_upper']}
              height={176}
            />
            <AnatomyFigure
              view="back"
              primaryRegions={['lat', 'glute', 'hamstring']}
              secondaryRegions={['triceps', 'calf']}
              height={176}
            />
          </View>
        </View>

        <AppText variant="h1" style={styles.headline}>
          Plan the week.{'\n'}Log every set.{'\n'}
          <AppText variant="h1" tone="accent">
            See what changed.
          </AppText>
        </AppText>

        <AppText variant="body" tone="muted" style={styles.subhead}>
          A training log that keeps working when the gym Wi-Fi does not, and
          tells you what your own data actually shows.
        </AppText>

        <View style={styles.points}>
          <Point icon="dumbbell" text="Log sets offline — nothing is ever lost" />
          <Point icon="sparkles" text="AI reviews your plan against real history" />
          <Point icon="file" text="Export Markdown and PDF training reports" />
        </View>
      </ScreenScroll>

      {/* --- Actions (pinned) ----------------------------------- */}
      <View style={styles.actions}>
        {!IS_SUPABASE_CONFIGURED ? (
          <Card tone="danger" style={styles.notice}>
            <Row gap={spacing.sm} align="flex-start">
              <Icon name="alert" size={control.iconSm} color={palette.danger} />
              <View style={styles.noticeText}>
                <AppText variant="bodyStrong" tone="danger">
                  Supabase is not configured
                </AppText>
                <AppText variant="small" tone="muted" style={styles.noticeBody}>
                  Google sign-in needs `EXPO_PUBLIC_SUPABASE_URL` and
                  `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in your `.env`, and the
                  Google provider enabled in the Supabase dashboard. README
                  sections 2 to 7 walk through it.
                </AppText>
              </View>
            </Row>
          </Card>
        ) : (
          <>
            {lastSignInOutcome?.status === 'error' && (
              <Card tone="danger" style={styles.notice}>
                <AppText variant="small" tone="danger">
                  {lastSignInOutcome.message}
                </AppText>
              </Card>
            )}
            {lastSignInOutcome?.status === 'offline' && (
              <Card tone="danger" style={styles.notice}>
                <AppText variant="small" tone="muted">
                  No connection. The first sign-in needs internet; after that the
                  app works offline.
                </AppText>
              </Card>
            )}
            {cancelledOnce && lastSignInOutcome?.status === 'cancelled' && (
              <Card tone="raised" style={styles.notice}>
                <AppText variant="small" tone="muted">
                  Sign-in was cancelled. Tap below whenever you are ready.
                </AppText>
              </Card>
            )}

            <Button
              label="Continue with Google"
              onPress={handleSignIn}
              loading={signingIn}
              size="lg"
              fullWidth
              icon={<GoogleMark />}
              accessibilityHint="Opens Google sign-in in a secure browser tab"
            />

            {ENABLE_TEST_ACCESS && (
              <Button
                label="Continue as Test User (Dev)"
                onPress={handleTestSignIn}
                loading={signingIn}
                size="lg"
                fullWidth
                variant="secondary"
                accessibilityHint="Signs in with a local test account, skipping Google"
              />
            )}
          </>
        )}

        <AppText variant="caption" tone="faint" center style={styles.legal}>
          WorkoutMaxxing requests only your name, email address and profile
          picture. Your training records stay private unless you explicitly
          share them.
        </AppText>
      </View>
    </Screen>
  );
}

function Point({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Row gap={spacing.md} align="center">
      <View style={styles.pointIcon}>
        <Icon name={icon} size={control.iconSm} color={palette.accent} />
      </View>
      <AppText variant="small" tone="muted" style={styles.pointText}>
        {text}
      </AppText>
    </Row>
  );
}

/** Google's four-colour "G", drawn inline so no remote asset is needed. */
function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path
        fill="#4285F4"
        d="M45.1 24.5c0-1.6-.1-2.8-.4-4H24v7.6h11.9c-.2 2-1.5 5-4.4 7l6.7 5.2c4-3.7 6.9-9.1 6.9-15.8z"
      />
      <Path
        fill="#34A853"
        d="M24 46c5.9 0 10.9-2 14.2-5.3l-6.7-5.2c-1.8 1.3-4.3 2.2-7.5 2.2-5.8 0-10.7-3.8-12.4-9.1l-7 5.4C8 40.3 15.4 46 24 46z"
      />
      <Path
        fill="#FBBC05"
        d="M11.6 28.6c-.5-1.3-.7-2.7-.7-4.1s.3-2.8.7-4.1l-7-5.5C3.6 17.8 3 20.8 3 24s.6 6.2 1.6 9.1z"
      />
      <Path
        fill="#EA4335"
        d="M24 10.8c4.1 0 7 1.8 8.6 3.3l6.3-6.1C35 4.5 29.9 2 24 2 15.4 2 8 7.7 4.6 15l7 5.4c1.7-5.3 6.6-9.6 12.4-9.6z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  lockup: { marginTop: spacing.xl, marginBottom: spacing.lg },
  stage: {
    borderRadius: radius.xl,
    backgroundColor: palette.surfaceSunken,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: palette.border,
    overflow: 'hidden',
    paddingVertical: spacing.lg,
    marginBottom: spacing.xxl,
  },
  figures: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  headline: { marginTop: spacing.sm },
  subhead: { marginTop: spacing.md, maxWidth: 340 },
  points: { marginTop: spacing.xl, gap: spacing.md },
  pointIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: palette.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { flex: 1 },
  actions: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: palette.border,
    backgroundColor: palette.base,
  },
  notice: { marginBottom: spacing.xs },
  noticeText: { flex: 1 },
  noticeBody: { marginTop: spacing.xs },
  legal: { maxWidth: 330, alignSelf: 'center', marginTop: spacing.xs },
});
