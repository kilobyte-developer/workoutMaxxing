/**
 * Font registration.
 *
 * Kept separate from `theme.ts` so the theme stays a pure token module with no
 * asset `require()`s in it — the theme is imported by tests and by the PDF
 * renderer, neither of which can resolve a `.ttf`.
 *
 * ### Why one family per weight
 *
 * `useFonts` also accepts an array of `FontFamilyDefinition`s, which registers
 * several faces under a single `fontFamily` and lets `fontWeight` pick between
 * them. That is tidier, but on Android it only works from API 29 (Android 10):
 * below that only the face closest to weight 400 loads and the rest are
 * synthesised. This app ships `minSdkVersion: 24`, so every weight is instead
 * registered as its own family and selected explicitly by `fontFamily`. The
 * type scale in `theme.ts` never relies on `fontWeight` to pick a face.
 *
 * Only the weights the type scale actually uses are bundled — each TTF is
 * ~35-110 KB of APK, so unused cuts are not loaded.
 */

import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';

/**
 * Passed to `useFonts`. Each key becomes a `fontFamily` value usable anywhere
 * in the app; the keys match the `font` constants in `theme.ts` exactly.
 */
export const FONT_MAP = {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} as const;
