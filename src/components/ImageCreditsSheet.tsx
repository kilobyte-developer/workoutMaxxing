/**
 * Attribution for the bundled imagery, opened from Profile → About.
 *
 * The exercise drawings are CC BY-SA 4.0, which requires credit, a link to the
 * licence and a note of what was changed, all reachable from inside the app.
 * The photos are under the Unsplash and Pexels licences, which require none of
 * that, but the photographers are credited the same way regardless.
 */

import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { palette, spacing } from '@/constants/theme';
import {
  ATHLETE_PHOTOS,
  ATHLETE_PHOTO_USE,
  EXERCISE_ART_CREDIT,
  REST_PHOTO,
  type AthletePhotoKey,
} from '@/data/athletePhotos';
import { EXERCISE_PHOTO_CREDITS } from '@/data/exercisePhotos';
import { Sheet } from './Sheet';
import { AppText } from './Text';
import { Divider } from './Surface';
import { Icon } from './Icon';

function open(url: string) {
  // A failed open (no browser installed) has nothing useful to recover to.
  void Linking.openURL(url).catch(() => undefined);
}

function LinkRow({ label, detail, url }: { label: string; detail: string; url: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${detail}`}
      accessibilityHint="Opens in your browser"
      onPress={() => open(url)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.rowText}>
        <AppText variant="small" tone="muted">
          {label}
        </AppText>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <Icon name="chevronRight" size={16} color={palette.textFaint} />
    </Pressable>
  );
}

const PHOTO_KEYS = Object.keys(ATHLETE_PHOTOS) as AthletePhotoKey[];
const PEXELS_LICENSE = 'https://www.pexels.com/license/';

export function ImageCreditsSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Image credits"
      subtitle="Artwork and photography used in the app"
      tall
    >
      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.heading}>
          Exercise drawings
        </AppText>
        <AppText variant="small" tone="muted">
          {EXERCISE_ART_CREDIT.title} by {EXERCISE_ART_CREDIT.author}, licensed under{' '}
          {EXERCISE_ART_CREDIT.license}. {EXERCISE_ART_CREDIT.changes}
        </AppText>
        <LinkRow label="Source" detail="github.com/everkinetic/data" url={EXERCISE_ART_CREDIT.url} />
        <Divider />
        <LinkRow
          label="Licence"
          detail={EXERCISE_ART_CREDIT.license}
          url={EXERCISE_ART_CREDIT.licenseUrl}
        />
      </View>

      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.heading}>
          Exercise photos
        </AppText>
        <AppText variant="small" tone="muted">
          From Pexels, used under the Pexels License. Cropped and colour graded for the app.
        </AppText>
        {EXERCISE_PHOTO_CREDITS.map(({ label, credit }, index) => (
          <View key={credit.url}>
            {index > 0 && <Divider />}
            <LinkRow label={label} detail={credit.author} url={credit.url} />
          </View>
        ))}
        <Divider />
        <LinkRow label="Licence" detail="Pexels License" url={PEXELS_LICENSE} />
      </View>

      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.heading}>
          Muscle group photos
        </AppText>
        <AppText variant="small" tone="muted">
          From Unsplash, used under the Unsplash License; the rest-day photo from Pexels.
          Cropped and colour graded for the app.
        </AppText>
        {PHOTO_KEYS.map((key, index) => (
          <View key={key}>
            {index > 0 && <Divider />}
            <LinkRow
              label={ATHLETE_PHOTO_USE[key]}
              detail={ATHLETE_PHOTOS[key].credit.author}
              url={ATHLETE_PHOTOS[key].credit.url}
            />
          </View>
        ))}
        <Divider />
        <LinkRow label="Rest day" detail={REST_PHOTO.credit.author} url={REST_PHOTO.credit.url} />
        <Divider />
        <LinkRow label="Licence" detail="Unsplash License" url="https://unsplash.com/license" />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
  },
  rowText: { flex: 1 },
  pressed: { opacity: 0.6 },
});
