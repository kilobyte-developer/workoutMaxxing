# Image asset pipeline

Rebuilds the bundled exercise drawings (`assets/exercises/`), the exercise
photos (`assets/exercise-photos/`), the athlete photos (`assets/athlete/`) and
the generated registries (`src/data/exerciseArt.ts`,
`src/data/exercisePhotos.ts`). Needs Python 3 with Pillow 10+ (WebP support).

Every catalogue exercise has either a drawing or a photo;
`tests/exerciseImages.test.ts` fails if one doesn't, so add new catalogue
exercises here too.

| Script | Does |
|---|---|
| `mapping.py` | Which Everkinetic drawing each catalogue exercise uses. **Edit this** to add or fix a drawing |
| `build_exercise_photos.py` | Which photo each remaining exercise uses (**edit its `PHOTOS` table**), and builds them: card + wide WebPs, `src/data/exercisePhotos.ts`, `assets/exercise-photos/CREDITS.md` |
| `fetch_sources.py` | Downloads the mapped drawings and the Unsplash and Pexels originals |
| `build_art.py` | Drawings → recoloured, registered WebP pairs + a manifest |
| `build_photos.py` | Hero photos → cropped, graded hero and tile WebPs + credits JSON |
| `build_registry.py` | Manifest → `src/data/exerciseArt.ts` and `assets/exercises/CREDITS.md` |
| `grading.py` | The one colour grade and the crop helpers every photo goes through |

## Run

From the repo root, with downloads kept **outside** the repo (they are
untrusted data; `-I` stops anything in them from shadowing a module):

```sh
DL="$TEMP/wm-image-sources"
OUT="$TEMP/wm-image-build"
python -I scripts/image-assets/fetch_sources.py "$DL"
python -I scripts/image-assets/build_art.py "$DL/sources" "$OUT/exercises" "$OUT/art.json"
python -I scripts/image-assets/build_photos.py "$DL/photos" "$OUT/athlete" "$OUT/photo-credits.json"
python -I scripts/image-assets/build_registry.py "$OUT/art.json" src/data/exerciseArt.ts assets/exercises/CREDITS.md
python -I scripts/image-assets/build_exercise_photos.py "$DL/photos" assets/exercise-photos src/data/exercises.json src/data/exercisePhotos.ts
cp "$OUT"/exercises/*.webp assets/exercises/
cp "$OUT"/athlete/*.webp assets/athlete/
```

`build_art.py` takes a few minutes: lossless WebP at `method=6` is slow.

## Choosing a drawing

A drawing goes in `mapping.py` when it shows the same movement, or the nearest
one that moves the same joints against the same muscles: close variants (grip
width, machine vs. plate-loaded) share one drawing, and so do near matches
where only the support changes (a seated barbell press for a standing one, a
floor bridge for a hip thrust, a lying leg curl for a Nordic curl). Where no
drawing moves the same way (holds, hangs, rotations, cable chops), the
exercise gets a photo in `build_exercise_photos.py` instead.

A photo shows the exact exercise. Its `PHOTOS` entry gives the subject's box
in the original as fractions; the card crop (0.72) is sized to the box's
height and centred on an optional tighter `card` box, the wide crop (1.6)
holds the whole box.

`ek` sources use Everkinetic's `relaxation` frame as the start and `tension`
as the end. For `web` sources the order tuple says which numbered file is the
start. Hanging and pulldown movements go in `ALIGN_TOP`, so their frames are
registered at the bar rather than the floor.

## Licences

- Everkinetic drawings: CC BY-SA 4.0. The adapted files must keep that
  licence, with credit and a note of changes. `build_registry.py` writes the
  per-file credits; the in-app credit is in `ImageCreditsSheet`.
- Unsplash photos: Unsplash License. Credit is optional and given anyway, in
  `src/data/athletePhotos.ts` and `assets/athlete/CREDITS.md`.
- Pexels photos (exercise photos, the rest-day hero): Pexels License. Free to
  use and modify, credit optional and given anyway, in
  `src/data/exercisePhotos.ts`, `assets/exercise-photos/CREDITS.md` and the
  in-app sheet. Check each photo page says "License: Free" before adding it.

Other sources checked and rejected: free-exercise-db (its images are not
public domain, despite the repo's licence) and wger (mixed user uploads, and
its line art duplicates Everkinetic).
