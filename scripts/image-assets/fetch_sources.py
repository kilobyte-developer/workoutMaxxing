"""Download every source image the pipeline needs into one folder.

  <downloads>/sources/ek-<id>-relaxation.png, ek-<id>-tension.png   Everkinetic dist/png
  <downloads>/sources/web-<name>-<n>.png                            Everkinetic src/images-web
  <downloads>/photos/<unsplash photo id>.jpg                        Unsplash originals
  <downloads>/photos/pexels-<pexels photo id>.jpg                   Pexels, 2000 px wide

Everything downloaded is data: keep <downloads> outside this folder and run
the build scripts with `python -I` so nothing in it can shadow a module.

Usage: python -I fetch_sources.py <downloads_dir>
"""
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mapping import MAPPING  # noqa: E402

ROOT = sys.argv[1]
SOURCES = os.path.join(ROOT, 'sources')
PHOTOS = os.path.join(ROOT, 'photos')
os.makedirs(SOURCES, exist_ok=True)
os.makedirs(PHOTOS, exist_ok=True)

EK = 'https://raw.githubusercontent.com/everkinetic/data/main/'

# Unsplash photo ids used by build_photos.py.
PHOTO_IDS = [
    '1554344728-77cf90d9ed26',
    '1605296867424-35fc25c9212a',
    '1641337221253-fdc7237f6b61',
    '1788004001463-2576f91f511e',
    '1766287453739-c3ffc3f37d05',
    '1770664612843-b44e26070024',
    '1772450014622-1c209d012c2e',
    '1765045847158-11e23e972bb0',
    '1605296867724-fa87a8ef53fd',
]

# Pexels photo ids used by build_exercise_photos.py and build_photos.py ('rest').
PEXELS_IDS = [
    '6303466', '2294361', '5128466', '8038638', '14591573', '8038640', '14925388',
    '17559311', '5799860', '8520073', '6455949', '6550871', '13865666', '36764401',
    '4804294',
]

jobs = {}
for src in MAPPING.values():
    if src[0] in ('ek', 'ek1'):
        for frame in ('relaxation', 'tension') if src[0] == 'ek' else (src[2],):
            jobs[os.path.join(SOURCES, f'ek-{src[1]}-{frame}.png')] = (
                f'{EK}dist/png/{src[1]}-{frame}.png'
            )
    else:
        for n in src[2]:
            jobs[os.path.join(SOURCES, f'web-{src[1]}-{n}.png')] = (
                f'{EK}src/images-web/{src[1]}-{n}.png'
            )
for pid in PHOTO_IDS:
    jobs[os.path.join(PHOTOS, f'{pid}.jpg')] = (
        f'https://images.unsplash.com/photo-{pid}?w=2400&q=90&fm=jpg'
    )
for pid in PEXELS_IDS:
    jobs[os.path.join(PHOTOS, f'pexels-{pid}.jpg')] = (
        f'https://images.pexels.com/photos/{pid}/pexels-photo-{pid}.jpeg?auto=compress&cs=tinysrgb&w=2000'
    )


def get(item):
    dest, url = item
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return dest, 'cached'
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    with open(dest, 'wb') as f:
        f.write(data)
    return dest, len(data)


with ThreadPoolExecutor(8) as pool:
    for dest, result in pool.map(get, jobs.items()):
        if result != 'cached' and result < 1000:
            print('SUSPECT', dest, result)
print('files', len(jobs))
