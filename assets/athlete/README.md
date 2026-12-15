# Athlete imagery

Graded photography for the hero cards (Today and Train), the sign-in screen
and the muscle-group picker on the plan screen. One photo per muscle group
plus a `default`, each in two sizes, and a rest-day hero:

| File | Size | Used by |
|---|---|---|
| `<group>.webp` | 1680x960, q78 | `AthleteImage` hero backdrop; `default` also on sign-in |
| `<group>-tile.webp` | 480x480, q80 | `MuscleGroupTile` in the planner; the picture for a custom exercise |
| `rest.webp` | 1680x960, q78 | `AthleteImage` on a rest day with nothing planned |

They are registered in `src/data/athletePhotos.ts`, which also holds each
photo's credit. `src/components/AthleteImage.tsx` resolves a day's focus to a
photo (exact pair, then each group, then `default`). A rest day with nothing
planned shows `rest.webp`, undimmed. If a file ever fails to decode, the hero
falls back to a generated light field (an empty lit stage, no figure).

## Licensing

The muscle-group and default photos are from Unsplash under the
[Unsplash License](https://unsplash.com/license), which allows copying,
modifying and distributing them, commercially included, without permission or
attribution. It does not allow selling unaltered copies or compiling Unsplash
photos into a competing service, and it does not license any trademarks or
the likeness of the people in them beyond ordinary editorial-style use, so
don't use these in ads or anything that implies a person endorses the app.

`rest.webp` is from Pexels under the
[Pexels License](https://www.pexels.com/license/), which has the same shape:
free to use and modify without attribution; no selling unaltered copies, no
redistribution on other stock sites, no implied endorsement by the people in
it.

Credits are in `CREDITS.md` and in the app under Profile → About → Image
credits.

## Adding or replacing a photo

1. Pick a photo whose licence allows redistribution in an app.
2. Run it through `scripts/image-assets/build_photos.py` so it gets the same
   crop and grade as the set (see `scripts/image-assets/README.md`).
3. Drop both sizes here and update the entry and credit in
   `src/data/athletePhotos.ts` and `CREDITS.md`.

A pair-specific hero (e.g. `chest+triceps`) can be registered directly in
`ATHLETE_IMAGE_REGISTRY`; keys are a **sorted** `+`-joined pair.

## Specification

The image sits behind left-aligned text, so the brief is specific:

| | |
|---|---|
| **Composition** | Subject in the **right third**, moving into frame. The left two-thirds carry the workout title, duration and exercise count and must stay quiet |
| **Lighting** | Low-key, single hard key light, cool rim. Dramatic but controlled |
| **Environment** | Graphite or black. No bright windows, no white walls |
| **Colour** | Desaturated. The cyan accent must remain the brightest, most saturated thing on the card |
| **Anatomy** | Real proportions and real equipment. Not 3D renders, not illustration |
| **Clean** | No watermarks, no legible brand logos on equipment or clothing |

A left-weighted scrim (`HERO_SCRIM`) is composited over every image as a safety
net for contrast. It is not a substitute for grading the file correctly.
