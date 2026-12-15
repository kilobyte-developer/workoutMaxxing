"""Crop and grade the hero photos: one hero + tile per muscle group, a default and a rest day.

Hero: 1680x960 (matches the ~1.73 aspect of the dashboard/Train hero bands), subject pushed
towards the right third so the left-weighted scrim and title sit on quiet background.
Tile: 480x480, tight on the trained muscle, for the planner's muscle-group picker.
The rest-day photo has no tile.

Grade (identical for every photo so the set reads as one shoot): partial desaturation,
a cool shadow tint toward the app's graphite/cyan, low-key tone curve, soft vignette.

Usage: python -I build_photos.py <photos_dir> <out_dir> <credits_json>
"""
import json
import os
import sys

from PIL import Image, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from grading import grade  # noqa: E402

SRC = sys.argv[1]
OUT = sys.argv[2]
CREDITS = sys.argv[3]
os.makedirs(OUT, exist_ok=True)

HERO = (1680, 960)
TILE = 480

# key: (source file in <photos_dir> without .jpg, Unsplash slug or full photo page URL, photographer,
#         hero = (focus x, focus y, crop width as fraction of source width, focus y in output),
#         tile = (centre x, centre y, side as fraction of source width) or None,
#         optional {'flip': mirror horizontally, 'gain': exposure lift before grading})
PHOTOS = {
    'chest': ('1554344728-77cf90d9ed26', 'man-exercising-inside-dim-room-LDAirERNzew', 'Valery Sysoev',
              (0.50, 0.33, 0.80, 0.40), (0.50, 0.27, 0.42)),
    'back': ('1605296867424-35fc25c9212a', 'topless-man-in-black-shorts-holding-orange-bar-IZw5zLHMfd4',
             'Anastase Maragos', (0.56, 0.42, 0.85, 0.45), (0.57, 0.40, 0.50)),
    'shoulders': ('1641337221253-fdc7237f6b61', 'a-man-holding-a-dumbbell-in-a-gym-k47w6BeapCs', 'Luke Witter',
                  (0.47, 0.45, 0.65, 0.45), (0.48, 0.40, 0.42)),
    'biceps': ('1788004001463-2576f91f511e', 'person-lifting-dumbbell-in-gym-U-CnlqcYezA', 'Mehedi Hasan',
               (0.55, 0.45, 1.00, 0.50), (0.48, 0.47, 0.72), {'gain': 1.6}),
    'triceps': ('1766287453739-c3ffc3f37d05', 'man-doing-a-dip-exercise-on-parallel-bars-g8mHshBaOPE',
                'Rodrigo Rodrigues | WOLF ΛRT', (0.45, 0.53, 1.00, 0.50), (0.40, 0.52, 0.78)),
    'legs': ('1770664612843-b44e26070024', 'man-performing-a-barbell-squat-in-a-gym-YFeoyqrFsGA', 'Alef Morais',
             (0.50, 0.40, 1.00, 0.50), (0.55, 0.55, 0.80)),
    'glutes': ('1772450014622-1c209d012c2e', 'woman-lifting-a-heavy-barbell-in-a-gym-78E-sY8mVsM',
               'Rodrigo Rodrigues | WOLF ΛRT', (0.62, 0.57, 1.00, 0.50), (0.62, 0.56, 0.62), {'flip': True}),
    'core': ('1765045847158-11e23e972bb0', 'fit-woman-in-sports-bra-and-shorts-on-black-background-JGtzv8T43ck',
             'Vanishing Point Images', (0.52, 0.58, 0.85, 0.50), (0.51, 0.58, 0.55)),
    'default': ('1605296867724-fa87a8ef53fd', 'man-lifting-barbell-in-dark-gym-4dlhin0ghOk', 'Anastase Maragos',
                (0.58, 0.40, 0.52, 0.45), (0.58, 0.38, 0.40), {'gain': 1.55}),
    # Rest day: recovery, not a lift. From Pexels.
    'rest': ('pexels-4804294', 'https://www.pexels.com/photo/man-lying-with-a-foam-roller-on-his-back-4804294/',
             'Ketut Subiyanto', (0.60, 0.45, 0.85, 0.50), None, {'gain': 1.35}),
}


def crop_box(size, fx, fy, cw_frac, out_aspect, out_fx, out_fy):
    W, H = size
    cw = cw_frac * W
    ch = cw / out_aspect
    if ch > H:  # too tall: shrink to fit the height
        ch = H
        cw = ch * out_aspect
    left = fx * W - out_fx * cw
    top = fy * H - out_fy * ch
    left = min(max(0, left), W - cw)
    top = min(max(0, top), H - ch)
    return (round(left), round(top), round(left + cw), round(top + ch))


credits = {}
total = 0
for group, (pid, slug, author, hero, tile, *rest) in PHOTOS.items():
    opts = rest[0] if rest else {}
    src = Image.open(os.path.join(SRC, pid + '.jpg'))
    src.load()
    src = src.convert('RGB')
    if opts.get('flip'):
        # Mirrored so the athlete sits in the right third and faces into the frame.
        src = src.transpose(Image.FLIP_LEFT_RIGHT)
    if opts.get('gain'):
        # Lifts an underexposed source to the set's level before the shared grade.
        src = ImageEnhance.Brightness(src).enhance(opts['gain'])
    fx, fy, cw, out_fy = hero
    box = crop_box(src.size, fx, fy, cw, HERO[0] / HERO[1], 0.68, out_fy)
    h_img = grade(src.crop(box).resize(HERO, Image.LANCZOS))
    hp = os.path.join(OUT, f'{group}.webp')
    h_img.save(hp, 'WEBP', quality=78, method=6)

    total += os.path.getsize(hp)

    if tile:
        tx, ty, side = tile
        s = side * src.width
        left = min(max(0, tx * src.width - s / 2), src.width - s)
        top = min(max(0, ty * src.height - s / 2), src.height - s)
        t_img = grade(src.crop((round(left), round(top), round(left + s), round(top + s))).resize((TILE, TILE), Image.LANCZOS))
        tp = os.path.join(OUT, f'{group}-tile.webp')
        t_img.save(tp, 'WEBP', quality=80, method=6)
        total += os.path.getsize(tp)
    pexels = slug.startswith('https://www.pexels.com/')
    credits[group] = {
        'photo': slug if pexels else f'https://unsplash.com/photos/{slug}',
        'author': author,
        'license': 'Pexels License (https://www.pexels.com/license/)' if pexels
        else 'Unsplash License (https://unsplash.com/license)',
        'changes': 'cropped, colour graded'
        + (', mirrored' if opts.get('flip') else '')
        + (', brightened' if opts.get('gain') else ''),
    }

with open(CREDITS, 'w', encoding='utf-8') as f:
    json.dump(credits, f, indent=1, ensure_ascii=False)
print('photos', len(PHOTOS), 'bytes', total)
