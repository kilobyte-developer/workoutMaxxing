# Exercise photos

Photos for the catalogue exercises that no drawing in `../exercises/` shows
accurately: holds, hangs, rotations and cable chops (plank, dead bug, hanging
leg raise, Pallof press, woodchop and so on). Every other exercise uses a
drawing; between them, all 205 catalogue exercises have a picture.

Each photo is cut twice from one original:

| File | Size | Used by |
|---|---|---|
| `<exercise>-card.webp` | 360x500 (0.72), q80 | `ExerciseIllustration`: exercise cards in the planner, picker and session |
| `<exercise>-wide.webp` | 1120x700 (1.6), q78 | `ExerciseMotion`: the exercise screen |

They get the same grade as the hero photos in `../athlete/` (desaturated,
low-key, cool shadows, vignette), after bright backgrounds are compressed so a
window or daylight doesn't glare on a dark card. Where a portrait original
can't give a wide frame around a hanging athlete, the wide crop puts them at
full height over a dark fill.

## Licence and credits

All from Pexels under the [Pexels License](https://www.pexels.com/license/):
free to use and modify, no attribution required (given anyway). Per-file
photographers and links are in `CREDITS.md`, and in the app under Profile →
About → Image credits.

## Changing them

`src/data/exercisePhotos.ts` and `CREDITS.md` are **generated** by
`scripts/image-assets/build_exercise_photos.py`, from its `PHOTOS` table. Edit
the table and re-run it (see `scripts/image-assets/README.md`); don't edit the
generated files by hand.
