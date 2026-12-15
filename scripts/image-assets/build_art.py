"""Turn the mapped Everkinetic drawings into app assets.

For each distinct source drawing:
  * flatten to grayscale and turn ink darkness into alpha (white paper -> transparent),
  * recolour the ink to the app's cool light ink,
  * trim each frame to its ink, then place both frames on one shared canvas so the
    figure keeps the same scale between start and end (needed for the cross-fade),
  * downscale so the canvas' long side is LONG_SIDE px and save as WebP with alpha.

Usage: python -I build_art.py <sources_dir> <out_assets_dir> <out_manifest_json>
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mapping import ALIGN_TOP, MAPPING  # noqa: E402

SRC = sys.argv[1]
OUT_DIR = sys.argv[2]
MANIFEST = sys.argv[3]
os.makedirs(OUT_DIR, exist_ok=True)

INK = (226, 240, 245)  # a hair under palette.text (#EAF5F8) so labels stay the brightest thing
LONG_SIDE = 768
ALPHA_LEVELS = 16  # anti-aliasing steps kept; 16 is indistinguishable and ~3x smaller
PAD = 0.04  # canvas padding, fraction of the long side
NOISE = 10  # alpha below this is paper grain, not ink


def source_files(src):
    if src[0] == 'ek':
        return [os.path.join(SRC, f'ek-{src[1]}-{f}.png') for f in ('relaxation', 'tension')]
    if src[0] == 'ek1':
        return [os.path.join(SRC, f'ek-{src[1]}-{src[2]}.png')]
    return [os.path.join(SRC, f'web-{src[1]}-{n}.png') for n in src[2]]


def ink_alpha(path):
    """Return an 'L' image whose value is ink coverage (0 = paper, 255 = solid line)."""
    im = Image.open(path)
    im.load()
    rgba = im.convert('RGBA')
    paper = Image.new('RGBA', rgba.size, (255, 255, 255, 255))
    gray = Image.alpha_composite(paper, rgba).convert('L')
    alpha = gray.point(lambda v: 0 if 255 - v < NOISE else 255 - v)
    box = alpha.getbbox()
    return alpha.crop(box) if box else alpha


def key_for(src):
    if src[0] == 'ek1':
        return f'ek1:{src[1]}/{src[2]}'
    return f'{src[0]}:{src[1]}'


# First catalogue id that uses a source names its files.
groups = {}
for ex_id, src in MAPPING.items():
    groups.setdefault(key_for(src), {'src': src, 'ids': []})['ids'].append(ex_id)

manifest = {'art': {}, 'exercises': {}}
total = 0
for key, group in groups.items():
    src = group['src']
    name = group['ids'][0]
    frames = [ink_alpha(p) for p in source_files(src)]
    cw = max(f.width for f in frames)
    ch = max(f.height for f in frames)
    pad = int(max(cw, ch) * PAD)
    cw += pad * 2
    ch += pad * 2
    scale = LONG_SIDE / max(cw, ch)
    out_w, out_h = round(cw * scale), round(ch * scale)
    top = key in ALIGN_TOP

    names = []
    labels = ['start', 'end'] if len(frames) == 2 else ['end']
    for frame, label in zip(frames, labels):
        canvas = Image.new('L', (cw, ch), 0)
        x = (cw - frame.width) // 2
        y = pad if top else ch - pad - frame.height
        canvas.paste(frame, (x, y))
        canvas = canvas.resize((out_w, out_h), Image.LANCZOS)
        step = 255 / (ALPHA_LEVELS - 1)
        canvas = canvas.point(lambda v: int(round(round(v / step) * step)))
        rgba = Image.new('RGBA', canvas.size, INK + (0,))
        rgba.putalpha(canvas)
        filename = f'{name}-{label}.webp'
        path = os.path.join(OUT_DIR, filename)
        rgba.save(path, 'WEBP', lossless=True, quality=100, method=6, exact=False)
        total += os.path.getsize(path)
        names.append(filename)

    manifest['art'][name] = {
        'source': key,
        'files': names,
        'width': out_w,
        'height': out_h,
    }
    for ex_id in group['ids']:
        manifest['exercises'][ex_id] = name

with open(MANIFEST, 'w', encoding='utf-8') as f:
    json.dump(manifest, f, indent=1)
print('drawings', len(groups), 'exercises', len(MAPPING), 'bytes', total)
