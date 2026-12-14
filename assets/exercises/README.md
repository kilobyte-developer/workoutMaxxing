# Exercise artwork

Per-exercise artwork for the catalogue and in-workout cards. **Ships empty**,
for the same reason as `assets/athlete/`: nothing is bundled that is not
licensed for redistribution. Exercises without artwork render the generated
anatomy figure, which highlights that exercise's specific primary and secondary
muscle regions and is always available offline.

## Adding artwork

1. Drop the file here, named after the catalogue exercise id:
   `barbell-bench-press.webp`.
2. Register it in `ILLUSTRATION_REGISTRY` in
   `src/components/ExerciseIllustration.tsx`:

   ```ts
   export const ILLUSTRATION_REGISTRY = {
     'barbell-bench-press': { local: require('../../assets/exercises/barbell-bench-press.webp') },
   };
   ```

Keys are the catalogue exercise `id`, or an exercise's `illustrationKey` when
several variants should share one image. Exercise data is never edited to add
artwork — the registry is the only place that changes.

## Specification

Cards render artwork in a fixed **0.72 aspect ratio** frame (taller than wide),
so every image must share that crop or the cards will not line up.

| | |
|---|---|
| **Dimensions** | 540x750 minimum, aspect ratio 0.72 |
| **Subject** | The movement at its hardest point, full figure, centred |
| **Lighting** | Matches the athlete imagery: low-key, hard key, cool rim |
| **Background** | Transparent, or the graphite used by the card frame |
| **Anatomy** | Accurate musculature and natural proportions |
| **Format** | WebP preferred, PNG accepted (use PNG if transparency is needed) |

Keep the treatment identical across the whole set. One image graded differently
from the rest is more noticeable than no images at all.
