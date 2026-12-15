"""Photos for the exercises no Everkinetic drawing shows accurately.

Holds, hangs, rotations and cable chops either have no drawing at all or only one
of a different movement, so these exercises get a photograph instead. Each photo
is cut twice, around the same subject box:

  card  360x500  (0.72, the exercise card's frame)
  wide  1120x700 (1.6, the exercise screen's motion panel)

The card crop is sized to the subject's height, so a body lying or bridging
across the frame is cut at the sides: its 'card' box is centred on the part that
identifies the movement. The wide crop holds the whole subject; where a portrait
source can't give a wide frame around it (hangs, the captain's chair), the
subject sits at full height over a blurred fill of itself.

Both get the shared grade from grading.py, after bright backdrops (windows,
daylight) are compressed so they don't glare on a dark card.

Writes the WebPs, src/data/exercisePhotos.ts and the folder's CREDITS.md.

Usage: python -I build_exercise_photos.py <photos_dir> <out_assets_dir> <exercises.json> <exercisePhotos.ts>
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from grading import fit_box, grade, letterbox, tame_highlights  # noqa: E402

SRC, OUT, EXERCISES, TS = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)

CARD = (360, 500)
WIDE = (1120, 700)
CEILING = 205  # brightest a backdrop may be before grading (0-255)

# exercise id: (Pexels photo id, page slug, photographer,
#               subject box as fractions (x0, y0, x1, y1),
#               optional {'card': the box the portrait crop is centred and sized on})
PHOTOS = {
    'plank': ('6303466', 'serious-black-woman-doing-forearm-plank-6303466', 'Klaus Nielsen',
              (0.18, 0.50, 1.00, 0.93), {'card': (0.18, 0.40, 0.80, 0.95)}),
    'mountain-climbers': ('2294361', 'man-working-out-2294361', 'Li Sun',
                          (0.25, 0.40, 0.80, 0.78), {'card': (0.20, 0.20, 0.70, 0.90)}),
    'russian-twist': ('5128466', 'woman-in-blue-tank-top-and-black-leggings-sitting-on-black-floor-5128466',
                      'Web Daytona', (0.18, 0.08, 0.98, 0.80), {'card': (0.15, 0.05, 0.65, 0.85)}),
    'v-ups': ('8038638', 'woman-wearing-sports-bra-exercising-8038638', 'Roman Odintsov',
              (0.06, 0.12, 0.84, 0.74), {}),
    'dead-bug': ('14591573', 'woman-exercising-with-ball-14591573', 'Ali Alcántara',
                 (0.20, 0.46, 0.98, 0.88), {'card': (0.25, 0.42, 0.98, 0.92)}),
    'hollow-body-hold': ('8038640', 'woman-wearing-activewear-exercising-8038640', 'Roman Odintsov',
                         (0.04, 0.27, 0.90, 0.69), {'card': (0.45, 0.15, 0.92, 0.80)}),
    'pallof-press': ('14925388', 'woman-exercising-in-park-14925388', 'Atlantic Ambience',
                     (0.38, 0.14, 0.86, 0.96), {}),
    'cable-woodchop': ('17559311', 'man-in-tank-top-practicing-at-gym-17559311', 'Mohammad Ubaid',
                       (0.05, 0.04, 0.62, 1.00), {}),
    'hanging-knee-raises': ('5799860', 'a-shirtless-man-exercising-in-the-gym-5799860', 'Kong Khawlhring',
                            (0.35, 0.06, 0.71, 0.97), {}),
    'hanging-leg-raises': ('8520073', 'a-topless-man-exercising-8520073', 'KoolShooters',
                           (0.00, 0.02, 0.84, 0.80), {}),
    'captains-chair-knee-raise': ('6455949', 'serious-young-man-working-out-muscle-in-gym-6455949',
                                  'Julia Larson', (0.10, 0.06, 0.88, 0.88), {}),
    'barbell-wrist-curl': ('6550871', 'crop-man-lifting-dumbbell-on-bench-6550871', 'Andres Ayrton',
                           (0.28, 0.22, 0.84, 0.88), {}),
    'face-pulls': ('13865666', 'a-muscular-man-exercising-in-the-gym-13865666', 'Korhan Erdol',
                   (0.30, 0.04, 0.96, 1.00), {'card': (0.42, 0.04, 0.96, 1.00)}),
    'pike-push-ups': ('36764401', 'man-practicing-yoga-at-home-in-downward-dog-pose-36764401', 'Vitaly Gariev',
                      (0.27, 0.26, 1.00, 0.99), {'card': (0.35, 0.00, 0.85, 1.00)}),
}

# Exercises that share another's photo: same grip, same position, only the direction differs.
SHARED = {
    'barbell-reverse-wrist-curl': 'barbell-wrist-curl',
}

PEXELS = 'https://www.pexels.com/photo/'


def ts_str(text):
    """A single-quoted TypeScript string literal, as the codebase writes them."""
    return "'" + text.replace('\\', '\\\\').replace("'", "\\'") + "'"


names = {e['id']: e['name'] for e in json.load(open(EXERCISES, encoding='utf-8'))['exercises']}
for ex_id in list(PHOTOS) + list(SHARED):
    if ex_id not in names:
        sys.exit(f'unknown exercise id: {ex_id}')

total = 0
for ex_id, (pid, slug, author, box, opts) in PHOTOS.items():
    src = Image.open(os.path.join(SRC, f'pexels-{pid}.jpg'))
    src.load()
    src = src.convert('RGB')
    for label, size, subject in (('card', CARD, opts.get('card', box)), ('wide', WIDE, box)):
        card = label == 'card'
        crop, complete = fit_box(src.size, subject, size[0] / size[1], fill_height=card)
        if complete or card:
            im = src.crop(crop).resize(size, Image.LANCZOS)
        else:
            im = letterbox(src, subject, size)
        im = grade(tame_highlights(im, CEILING))
        path = os.path.join(OUT, f'{ex_id}-{label}.webp')
        im.save(path, 'WEBP', quality=80 if label == 'card' else 78, method=6)
        total += os.path.getsize(path)

# Registry --------------------------------------------------------------
users = {ex_id: [ex_id] for ex_id in PHOTOS}
for ex_id, owner in SHARED.items():
    users[owner].append(ex_id)

L = [
    '/**',
    ' * Exercise photos, keyed by catalogue exercise id: for the exercises no',
    ' * drawing in `exerciseArt.ts` shows accurately (holds, hangs, rotations).',
    ' *',
    ' * GENERATED by scripts/image-assets/build_exercise_photos.py. Do not edit by',
    ' * hand: change the PHOTOS table there and re-run the pipeline described in',
    ' * scripts/image-assets/README.md.',
    ' *',
    ' * Every photo is from Pexels and used under the Pexels License',
    ' * (https://www.pexels.com/license/): free to use and modify, no attribution',
    ' * required. Credit is given anyway, in Profile → About → Image credits and in',
    ' * assets/exercise-photos/CREDITS.md. Each was cropped and colour graded with',
    ' * the same grade as the hero photos.',
    ' */',
    '',
    "import type { PhotoCredit } from './athletePhotos';",
    '',
    'export interface ExercisePhoto {',
    '  /** Portrait crop (360x500, 0.72) for the exercise card frame. */',
    '  card: number;',
    '  /** Wide crop (1120x700, 1.6) for the exercise screen. */',
    '  wide: number;',
    '  credit: PhotoCredit;',
    '}',
    '',
    f"const PEXELS = '{PEXELS}';",
    "const GRADED = 'cropped, colour graded';",
    '',
    'const PHOTOS = {',
]
for ex_id, (pid, slug, author, _box, _opts) in sorted(PHOTOS.items()):
    L += [
        f"  '{ex_id}': {{",
        f"    card: require('../../assets/exercise-photos/{ex_id}-card.webp'),",
        f"    wide: require('../../assets/exercise-photos/{ex_id}-wide.webp'),",
        f"    credit: {{ author: {ts_str(author)}, url: `${{PEXELS}}{slug}/`, changes: GRADED }},",
        '  },',
    ]
L += [
    '} satisfies Record<string, ExercisePhoto>;',
    '',
    '/** Catalogue exercise id -> photo. */',
    'export const EXERCISE_PHOTOS: Readonly<Record<string, ExercisePhoto>> = {',
]
for ex_id in sorted(list(PHOTOS) + list(SHARED)):
    L.append(f"  '{ex_id}': PHOTOS['{SHARED.get(ex_id, ex_id)}'],")
L += [
    '};',
    '',
    '/** One credit per photo, labelled with the exercises it is used for. */',
    'export const EXERCISE_PHOTO_CREDITS: readonly { label: string; credit: PhotoCredit }[] = [',
]
for ex_id in sorted(PHOTOS, key=lambda i: names[i]):
    label = ' / '.join(names[i] for i in users[ex_id])
    L.append(f"  {{ label: {ts_str(label)}, credit: PHOTOS['{ex_id}'].credit }},")
L += ['];', '']
with open(TS, 'w', encoding='utf-8', newline='\n') as f:
    f.write('\n'.join(L))

# Credits ---------------------------------------------------------------
C = [
    '# Exercise photo credits',
    '',
    'Every `*.webp` in this folder is cut from a photo on [Pexels](https://www.pexels.com),',
    'used under the [Pexels License](https://www.pexels.com/license/): free to use',
    'and modify, attribution not required (given here anyway).',
    '',
    '**Changes made:** cropped twice around the athlete (`-card` 360x500 for the',
    'exercise cards, `-wide` 1120x700 for the exercise screen), bright backgrounds',
    'compressed, then desaturated, darkened, cool-toned and vignetted to match the',
    "app's palette. The originals are not bundled.",
    '',
    '| Files | Photo | Photographer | Used for |',
    '|---|---|---|---|',
]
for ex_id, (pid, slug, author, _box, _opts) in sorted(PHOTOS.items()):
    C.append(f'| `{ex_id}-*.webp` | [Pexels {pid}]({PEXELS}{slug}/) | {author} | '
             f'{", ".join(sorted(users[ex_id]))} |')
C.append('')
with open(os.path.join(OUT, 'CREDITS.md'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('\n'.join(C))
print('photos', len(PHOTOS), 'exercises', len(PHOTOS) + len(SHARED), 'bytes', total)
