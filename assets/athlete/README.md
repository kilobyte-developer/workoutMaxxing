# Athlete imagery

Hero photography for the dashboard and the workout overview. **This folder
ships empty**: no photography is bundled in the repository because none has
been licensed for redistribution. Until files are added, every hero renders the
generated "performance field" fallback in
`src/components/AthleteImage.tsx` — a graded light composition with the day's
own muscle groups rim-lit on an anatomy figure. Nothing is broken; the app is
designed to look finished without these files.

## Adding images

1. Drop the file in this folder, named after its focus:
   `chest-triceps.webp`, `back-biceps.webp`, `legs.webp`, `default.webp`.
2. Register it in `ATHLETE_IMAGE_REGISTRY` in
   `src/components/AthleteImage.tsx`:

   ```ts
   export const ATHLETE_IMAGE_REGISTRY = {
     'chest+triceps': { local: require('../../assets/athlete/chest-triceps.webp') },
     'back+biceps':   { local: require('../../assets/athlete/back-biceps.webp') },
     'legs':          { local: require('../../assets/athlete/legs.webp') },
     'default':       { local: require('../../assets/athlete/default.webp') },
   };
   ```

Keys are a single muscle group (`'legs'`), a **sorted** `+`-joined pair
(`'chest+triceps'`, not `'triceps+chest'`), or the reserved key `'default'`.
Lookup widens from the exact pair, to each group alone, to `'default'`.

No other code changes are needed. Remote URLs work too — use
`{ remote: 'https://…' }` and `expo-image` will disk-cache it so the hero keeps
working offline after the first load.

## Specification

The image sits behind left-aligned text, so the brief is specific:

| | |
|---|---|
| **Dimensions** | 1200x750 minimum, 3:2 to 16:10 |
| **Composition** | Subject in the **right third**, moving into frame. The left two-thirds carry the workout title, duration and exercise count and must stay quiet |
| **Lighting** | Low-key, single hard key light, cool rim. Dramatic but controlled |
| **Environment** | Graphite or black. No bright windows, no white walls |
| **Colour** | Desaturated. The lime accent must remain the brightest, most saturated thing on the card |
| **Anatomy** | Real proportions and real equipment. Not 3D renders, not illustration |
| **Clean** | No watermarks, no legible brand logos on equipment or clothing |
| **Format** | WebP preferred, PNG accepted |

A left-weighted scrim (`HERO_SCRIM`) is composited over every image as a safety
net for contrast. It is not a substitute for grading the file correctly.

## Licensing

Whatever is added here is redistributed inside the APK. Use imagery you have an
explicit licence to redistribute in an application — a standard "free to use"
stock licence frequently does not cover this.
