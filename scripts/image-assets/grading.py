"""The colour grade and crop helpers shared by every photo the app bundles.

One grade for every photo, so heroes, tiles and exercise photos read as one shoot:
partial desaturation, a low-key tone curve, cool shadows and a vignette into the
app's base colour.
"""
from PIL import Image, ImageEnhance, ImageFilter

BASE = (6, 9, 12)  # palette.base


def grade(im):
    im = im.convert('RGB')
    # 1. Desaturate: the cyan UI has to stay the most saturated thing on the card.
    im = ImageEnhance.Color(im).enhance(0.42)
    # 2. Low-key curve: pull mids and shadows down, keep the rim highlights.
    lut = []
    for v in range(256):
        x = v / 255
        y = x ** 1.35 * 0.92
        lut.append(int(round(min(1, y) * 255)))
    im = im.point(lut * 3)
    # 3. Cool split-tone: shadows lean toward graphite-cyan, highlights stay neutral.
    r, g, b = im.split()
    lum = im.convert('L')
    shadow = lum.point(lambda v: int(255 * max(0, 1 - v / 150) ** 1.4))
    tint = Image.merge('RGB', (r.point(lambda v: max(0, v - 6)), g.point(lambda v: min(255, v + 3)),
                               b.point(lambda v: min(255, v + 9))))
    im = Image.composite(tint, im, shadow)
    # 4. Vignette, so edges fall to the card's surface rather than ending on a hard line.
    w, h = im.size
    mask = Image.new('L', (w, h), 0)
    inner = Image.new('L', (int(w * 0.78), int(h * 0.74)), 255)
    mask.paste(inner, ((w - inner.width) // 2, (h - inner.height) // 2))
    mask = mask.filter(ImageFilter.GaussianBlur(min(w, h) * 0.16))
    dark = Image.new('RGB', (w, h), BASE)
    return Image.composite(im, dark, mask.point(lambda v: int(90 + v * (165 / 255))))


def tame_highlights(im, ceiling):
    """Compress the top of the range so a bright backdrop (a window, a white wall,
    daylight) sits below `ceiling` (0-255) instead of glaring on a dark card."""
    knee = ceiling * 0.7
    lut = []
    for v in range(256):
        if v <= knee:
            lut.append(v)
        else:
            t = (v - knee) / (255 - knee)
            lut.append(int(round(knee + (ceiling - knee) * (1 - (1 - t) ** 2))))
    return im.point(lut * 3)


def _place(size, bbox, cw, ch):
    W, H = size
    x0, y0, x1, y1 = bbox
    cx = (x0 + x1) / 2 * W
    cy = (y0 + y1) / 2 * H
    left = min(max(0, cx - cw / 2), W - cw)
    top = min(max(0, cy - ch / 2), H - ch)
    return (round(left), round(top), round(left + cw), round(top + ch))


def fit_box(size, bbox, aspect, margin=0.06, fill_height=False):
    """A crop of `aspect` (w/h) around `bbox` (fractions x0, y0, x1, y1) plus
    `margin`, centred on it and kept inside the image.

    By default the crop holds the whole box. With `fill_height` it is sized to
    the box's height alone, so a subject wider than `aspect` is cut at the sides
    (centre the box on the part that identifies the movement).

    Returns (box, complete): `complete` is False when the image is too small in
    one direction to give that crop, and the box is the largest crop of `aspect`
    that fits instead, still centred on the subject."""
    W, H = size
    x0, y0, x1, y1 = bbox
    bw = (x1 - x0) * W * (1 + 2 * margin)
    bh = min(H, (y1 - y0) * H * (1 + 2 * margin))
    if fill_height or bw / bh <= aspect:
        cw, ch = bh * aspect, bh
    else:
        cw, ch = bw, bw / aspect
    complete = cw <= W + 1 and ch <= H + 1
    # Losing only margin, not subject, is not worth a letterbox.
    if not complete and not fill_height:
        subject_h = (y1 - y0) * H
        complete = min(ch, W / aspect) >= 0.92 * subject_h
    if cw > W:
        cw, ch = W, W / aspect
    if ch > H:
        cw, ch = H * aspect, H
    return _place(size, bbox, cw, ch), complete


def letterbox(src, bbox, size, margin=0.06):
    """Fit a subject that the image cannot frame at `size`'s aspect: the subject's
    own crop at full height, centred, feathered into a dark field that carries
    only a faint, heavily blurred trace of the crop's colour. It reads as the
    subject under a spotlight rather than as a picture with bars beside it."""
    W, H = src.size
    tw, th = size
    x0, y0, x1, y1 = bbox
    bh = min(H, (y1 - y0) * H * (1 + 2 * margin))
    bw = min(W, max((x1 - x0) * W * (1 + 2 * margin), bh * 0.5))
    box = _place(src.size, bbox, bw, bh)
    sharp = src.crop(box)
    sw = round(sharp.width * th / sharp.height)
    sharp = sharp.resize((sw, th), Image.LANCZOS)
    # Fill: the same crop scaled to cover the frame, blurred and pulled down.
    scale = max(tw / sharp.width, th / sharp.height)
    fill = sharp.resize((round(sharp.width * scale), round(sharp.height * scale)), Image.LANCZOS)
    fill = fill.crop(((fill.width - tw) // 2, (fill.height - th) // 2,
                      (fill.width - tw) // 2 + tw, (fill.height - th) // 2 + th))
    fill = fill.filter(ImageFilter.GaussianBlur(th * 0.06))
    fill = Image.blend(fill, Image.new('RGB', size, BASE), 0.8)
    mask = Image.new('L', (sw, th), 255)
    feather = max(1, round(sw * 0.16))
    for x in range(feather):
        v = round(255 * (x + 1) / feather)
        for col in (x, sw - 1 - x):
            mask.paste(v, (col, 0, col + 1, th))
    fill.paste(sharp, ((tw - sw) // 2, 0), mask)
    return fill
