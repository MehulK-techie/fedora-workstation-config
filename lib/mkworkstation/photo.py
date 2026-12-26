"""Photo edits for Photo Booth and MK Notes' image editor (Pillow): rotate, flip, crop, resize, a short set
of looks, and the frames a photo or a 4-photo strip is printed in.

  photographic  Warm Film, Golden Daylight, Crisp Portrait, Soft B&W, High-Contrast Noir
  party         Fisheye, Funhouse Warp, Mirror Twins (real optical distortions, best with a group), Comic,
                Pop Art, Retro VHS
  frames        FRAMES: Classic White, Matte Black, Retro Film, Minimal Pastel, Wide Group 16:9. framed()
                prints one photo or a strip of them; WHOLE keeps every photo's own shape, so nobody is cut out

Every function takes a PIL image (framed: a list) and returns a new one; nothing is written to disk here,
and nothing is ever stamped on a photo that wasn't asked for.
"""
import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

try:                                  # (faster warps when OpenCV is there; Pillow otherwise)
    import cv2 as _cv2
    import numpy as _np
except ImportError:
    _cv2 = _np = None

FILTERS = {}


def look(name, label, kind):
    """Register a look; KIND is "photo" (photographic) or "party"."""
    def register(fn):
        fn.label, fn.kind = label, kind
        FILTERS[name] = fn
        return fn
    return register


def rgb(img):
    """Flatten transparency onto white, the way notes show images."""
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        base = Image.new("RGB", img.size, (255, 255, 255))
        base.paste(img, mask=img.split()[-1])
        return base
    return img.convert("RGB")


def rotate(img, clockwise=True):
    return img.transpose(Image.Transpose.ROTATE_270 if clockwise else Image.Transpose.ROTATE_90)


def flip(img):
    return img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)


def crop(img, box):
    """box: (left, top, right, bottom) in image pixels, clamped to the image."""
    left, top, right, bottom = box
    left, right = sorted((max(0, min(img.width, int(left))), max(0, min(img.width, int(right)))))
    top, bottom = sorted((max(0, min(img.height, int(top))), max(0, min(img.height, int(bottom)))))
    if right - left < 4 or bottom - top < 4:
        return img
    return img.crop((left, top, right, bottom))


def resize(img, percent):
    scale = max(5, min(400, percent)) / 100
    return img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))),
                      Image.Resampling.LANCZOS)


_CACHE = {}


def _vignette_mask(w, h, start=0.45, strength=0.55):
    """A radial mask, dark at the corners; cached per size (live preview)."""
    key = ("vignette", w, h, start, strength)
    if key not in _CACHE:
        inner = Image.new("L", (max(1, w // 8), max(1, h // 8)))
        for y in range(inner.height):
            for x in range(inner.width):
                d = math.hypot((x + 0.5) / inner.width - 0.5, (y + 0.5) / inner.height - 0.5) / 0.7071
                inner.putpixel((x, y), round(255 * max(0, d - start) / (1 - start) * strength))
        _CACHE[key] = inner.resize((w, h), Image.Resampling.BICUBIC)
    return _CACHE[key]


def _grain(size, seed=5):
    """Mid-grey film grain (128 = no change) for an overlay; cached."""
    key = ("film-grain", size, seed)
    if key not in _CACHE:
        rand = random.Random(seed)
        w, h = size
        noise = Image.new("L", (w // 2 + 1, h // 2 + 1))
        noise.putdata([rand.randint(96, 160) for _ in range(noise.width * noise.height)])
        _CACHE[key] = noise.resize(size, Image.Resampling.BILINEAR)
    return _CACHE[key]


@look("warm", "Warm Film", "photo")
def warm_film(img):
    """Portrait colour film: warm skin, gentle contrast, lifted blacks, a touch of grain."""
    photo = ImageEnhance.Contrast(rgb(img)).enhance(0.94)
    r, g, b = photo.split()
    r = r.point(lambda v: min(255, round(v * 1.05 + 7)))
    g = g.point(lambda v: min(255, round(v * 1.01 + 3)))
    b = b.point(lambda v: round(v * 0.89 + 12))
    photo = ImageEnhance.Color(Image.merge("RGB", (r, g, b))).enhance(0.95)
    grain = Image.merge("RGB", [_grain(photo.size)] * 3).point(lambda v: 128 + (v - 128) // 3)
    return ImageChops.overlay(photo.point(lambda v: 10 + v * 0.945), grain)


@look("golden", "Golden Daylight", "photo")
def golden(img):
    """Late afternoon sun: bright, golden highlights, natural shadows."""
    photo = ImageEnhance.Brightness(rgb(img)).enhance(1.06)
    r, g, b = photo.split()
    r = r.point(lambda v: min(255, round(v + 26 * math.sin(math.pi * v / 510) ** 2)))
    g = g.point(lambda v: min(255, round(v + 9 * math.sin(math.pi * v / 510) ** 2)))
    b = b.point(lambda v: round(v * 0.86 + 4))
    return ImageEnhance.Color(Image.merge("RGB", (r, g, b))).enhance(1.12)


@look("portrait", "Crisp Portrait", "photo")
def portrait(img):
    """Even skin, sharp eyes: small blemishes smoothed, edges kept and sharpened, a little brighter."""
    photo = rgb(img)
    if _cv2 is not None:
        d = max(3, min(9, photo.width // 160))
        smooth = Image.fromarray(_cv2.bilateralFilter(_np.asarray(photo), d, 28, d * 2), "RGB")
    else:
        smooth = photo.filter(ImageFilter.GaussianBlur(max(0.6, photo.width / 900)))
    photo = Image.blend(photo, smooth, 0.6)
    photo = photo.filter(ImageFilter.UnsharpMask(radius=max(1, photo.width / 640), percent=70, threshold=4))
    return ImageEnhance.Contrast(ImageEnhance.Brightness(photo).enhance(1.05)).enhance(1.05)


@look("softbw", "Soft B&W", "photo")
def soft_bw(img):
    """Silver print: soft greys, no harsh blacks."""
    gray = ImageOps.autocontrast(rgb(img).convert("L"), cutoff=1)
    return gray.point(lambda v: round(20 + 222 * (v / 255) ** 0.92)).convert("RGB")


@look("noir", "High-Contrast Noir", "photo")
def noir(img):
    """Deep blacks, bright faces."""
    gray = ImageOps.autocontrast(rgb(img).convert("L"), cutoff=2)
    gray = ImageEnhance.Contrast(gray).enhance(1.4)
    return Image.composite(Image.new("L", gray.size, 0), gray, _vignette_mask(*gray.size, 0.5, 0.45)).convert("RGB")


_MESHES = {}


def _warp(img, source, grid=32):
    """IMG remapped: each output point (x, y) shows the source at
    source(x, y, w, h). A mesh of GRID x GRID quads (Pillow interpolates
    inside each), so smooth warps stay smooth at any size. The mesh depends only
    on the warp and the size, so it's worked out once and reused (the live
    preview asks for the same one 30 times a second)."""
    src = rgb(img)
    w, h = src.size
    key = (source.__code__, tuple(c.cell_contents for c in source.__closure__ or ()), w, h, grid)
    if _cv2 is not None:
        # OpenCV: the warp sampled on the grid's corners once, spread to every pixel (two float
        # maps, made once per warp and size), then one remap a frame: ~10x faster than the mesh
        maps = _MESHES.get(("cv2",) + key)
        if maps is None:
            xs = [w * gx / grid for gx in range(grid + 1)]
            ys = [h * gy / grid for gy in range(grid + 1)]
            pts = [[source(x, y, w, h) for x in xs] for y in ys]
            mx = _np.array([[p[0] for p in row] for row in pts], _np.float32)
            my = _np.array([[p[1] for p in row] for row in pts], _np.float32)
            maps = (_cv2.resize(mx, (w, h), interpolation=_cv2.INTER_LINEAR),
                    _cv2.resize(my, (w, h), interpolation=_cv2.INTER_LINEAR))
            if len(_MESHES) > 96:
                _MESHES.clear()
            _MESHES[("cv2",) + key] = maps
        out = _cv2.remap(_np.asarray(src), maps[0], maps[1], _cv2.INTER_LINEAR, borderMode=_cv2.BORDER_REFLECT)
        return Image.fromarray(out, "RGB")
    mesh = _MESHES.get(key)
    if mesh is None:
        mesh = []
        for gy in range(grid):
            for gx in range(grid):
                x0, x1 = w * gx / grid, w * (gx + 1) / grid
                y0, y1 = h * gy / grid, h * (gy + 1) / grid
                quad = (*source(x0, y0, w, h), *source(x0, y1, w, h), *source(x1, y1, w, h), *source(x1, y0, w, h))
                mesh.append(((round(x0), round(y0), round(x1), round(y1)), quad))
        if len(_MESHES) > 96:
            _MESHES.clear()
        _MESHES[key] = mesh
    return src.transform((w, h), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)


def _radial(power):
    """A radial remap inside the circle around the middle: d ** POWER (with d
    the distance over the radius). POWER > 1 magnifies the middle (bulge),
    < 1 squeezes it (pinch)."""
    def source(x, y, w, h):
        cx, cy, radius = w / 2, h / 2, min(w, h) / 2
        dx, dy = x - cx, y - cy
        d = math.hypot(dx, dy) / radius
        if d >= 1 or d == 0:
            return x, y
        k = d ** power / d
        return cx + dx * k, cy + dy * k
    return source


@look("fisheye", "Fisheye", "party")
def fisheye(img, strength=0.55, grid=32):
    """A bulge: each output point looks closer to the middle of the source."""
    return _warp(img, _radial(1 + strength), grid)


@look("funhouse", "Funhouse Warp", "party")
def funhouse(img):
    """A funhouse mirror: wide through the middle, narrow at the top and bottom,
    with a gentle wave down the sides."""
    def source(x, y, w, h):
        cx = w / 2
        widen = 1 + 0.38 * math.sin(math.pi * y / h)          # 1.38x in the middle row
        sx = cx + (x - cx) / widen
        sy = y + 0.035 * h * math.sin(2 * math.pi * x / w)
        return min(w - 1, max(0, sx)), min(h - 1, max(0, sy))
    return _warp(img, source)


@look("mirror", "Mirror Twins", "party")
def mirror(img):
    """The left half and its reflection: everyone gets a twin."""
    photo = rgb(img)
    w, h = photo.size
    half = photo.crop((0, 0, w // 2, h))
    out = photo.copy()
    out.paste(ImageOps.mirror(half), (w - w // 2, 0))
    return out


@look("popart", "Pop Art", "party")
def popart(img):
    small = rgb(img)
    small.thumbnail((900, 900))
    # Equalised first, so dark photos still split into clear light and dark areas.
    gray = ImageOps.posterize(ImageOps.equalize(small.convert("L")).convert("RGB"), 2).convert("L")
    pairs = [((255, 0, 128), (255, 235, 0)), ((0, 60, 255), (0, 255, 200)),
             ((255, 90, 0), (120, 255, 60)), ((120, 0, 255), (255, 140, 220))]
    w, h = small.size
    out = Image.new("RGB", (w * 2, h * 2))
    for i, (dark, light) in enumerate(pairs):
        out.paste(ImageOps.colorize(gray, dark, light), ((i % 2) * w, (i // 2) * h))
    return out


@look("comic", "Comic", "party")
def comic(img):
    """Flat, loud colours with inked outlines."""
    photo = rgb(img)
    flat = ImageOps.posterize(ImageEnhance.Color(photo).enhance(1.6), 3)
    edges = photo.convert("L").filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > 40 else 0)
    return Image.composite(Image.new("RGB", photo.size, (15, 15, 20)), flat, edges)


@look("vhs", "Retro VHS", "party")
def vhs(img):
    """A worn tape: colour bleeding sideways, scanlines and a glitch band."""
    photo = rgb(img)
    w, h = photo.size
    r, g, b = photo.split()
    shift = max(2, w // 160)
    r = ImageChops.offset(r, shift, 0)
    b = ImageChops.offset(b, -shift, 0)
    photo = ImageEnhance.Color(Image.merge("RGB", (r, g, b))).enhance(1.2)
    key = ("scan", w, h)
    if key not in _CACHE:
        lines = Image.new("L", (1, h))
        row = max(1, h // 240)               # (the same scanlines on a preview and on the full photo)
        lines.putdata([200 if y // row % 3 == 0 else 255 for y in range(h)])
        _CACHE[key] = lines.resize((w, h))
    photo = ImageChops.multiply(photo, Image.merge("RGB", [_CACHE[key]] * 3))
    band_y = int(h * 0.62)
    band = photo.crop((0, band_y, w, band_y + max(4, h // 18)))
    photo.paste(ImageChops.offset(band, w // 25, 0), (0, band_y))
    return photo


def fit(photo, aspect, offset=(0.5, 0.5)):
    """The largest ASPECT (width / height) part of PHOTO, placed by OFFSET."""
    w, h = photo.size
    cw, ch = (w, round(w / aspect)) if w / h < aspect else (round(h * aspect), h)
    x = round((w - cw) * min(1.0, max(0.0, offset[0])))
    y = round((h - ch) * min(1.0, max(0.0, offset[1])))
    return photo.crop((x, y, x + cw, y + ch))


def apply(img, name):
    return FILTERS[name](img) if name in FILTERS else img


# ---------------------------------------------------------------- frames
FRAMES = {"white": "Classic White", "black": "Matte Black", "film": "Retro Film", "pastel": "Minimal Pastel",
          "wide": "Wide Group 16:9"}
PASTELS = {"Blush": (249, 221, 224), "Butter": (252, 239, 207), "Mint": (214, 238, 225), "Sky": (212, 230, 246),
           "Lilac": (228, 219, 245)}
CARD = {"white": (250, 249, 246), "black": (24, 24, 27), "film": (17, 16, 15), "wide": (250, 249, 246)}
CAPTION_INK = {"black": (0.93, 0.92, 0.89), "film": (0.93, 0.92, 0.89)}      # (the others: dark ink)
STRIP_SHOTS = 4


def _round(photo, radius):
    """An L mask of PHOTO's size with rounded corners (smooth: drawn at 4x)."""
    key = ("round", photo.size, radius)
    if key not in _CACHE:
        mask = Image.new("L", (photo.width * 2, photo.height * 2), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, mask.width - 1, mask.height - 1), radius * 2, fill=255)
        _CACHE[key] = mask.resize(photo.size, Image.Resampling.LANCZOS)
    return _CACHE[key]


def _sprockets(card, band, down):
    """The film's holes along both edges: left and right (DOWN), or top and bottom."""
    d = ImageDraw.Draw(card)
    along, across = round(band * 0.36), round(band * 0.46)
    step, length = round(along * 1.9), card.height if down else card.width
    count = max(1, length // step)
    first = (length - (count - 1) * step - along) // 2
    far = (card.width if down else card.height) - band
    for i in range(count):
        at = first + i * step
        for edge in (0, far):
            side = edge + (band - across) // 2
            box = (side, at, side + across, at + along) if down else (at, side, at + along, side + across)
            d.rounded_rectangle(box, radius=max(1, along // 5), fill=(234, 231, 224))


def framed(shots, style=None, whole=True, offset=(0.5, 0.5), tint="Blush"):
    """SHOTS (one photo, or a strip of them) in frame STYLE (a FRAMES key; None: a single photo as it is).
    WHOLE: every photo in its own shape, nothing cut off; otherwise cropped to the frame's shape, the part that
    shows chosen by OFFSET. Returns (image, the box of each photo, caption box or None), boxes as (x, y, w, h)."""
    shots = [rgb(s) for s in shots]
    if not style and len(shots) == 1:
        photo = shots[0]
        return photo, [(0, 0, photo.width, photo.height)], None
    style = style if style in FRAMES else "white"
    own = shots[0].width / shots[0].height
    aspect = own if whole else 16 / 9 if style == "wide" else 4 / 3 if own >= 1 else 3 / 4
    cells = [fit(s, aspect, offset) for s in shots]
    w, h = cells[0].size                         # (photos of a strip opened from disk may differ: all as the first)
    cells = [c if c.size == (w, h) else c.resize((w, h), Image.Resampling.LANCZOS) for c in cells]
    s, many = min(w, h), len(cells) > 1
    paper = PASTELS.get(tint, PASTELS["Blush"]) if style == "pastel" else CARD[style]
    if style == "wide":
        # two by two (or one), centred on a 16:9 card: a wide group is never cut to fit the print
        cols = 2 if many else 1
        rows = math.ceil(len(cells) / cols)
        gap, pad = round(s * 0.045), round(s * 0.06)
        inner_w, inner_h = cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap
        card_w = max(inner_w + 2 * pad, round((inner_h + 2 * pad) * 16 / 9))
        card_h = max(inner_h + 2 * pad, round(card_w * 9 / 16))
        x0, y0 = (card_w - inner_w) // 2, (card_h - inner_h) // 2
        places = [(x0 + (i % cols) * (w + gap), y0 + (i // cols) * (h + gap)) for i in range(len(cells))]
        chin = 0
    else:
        band = round(s * 0.15) if style == "film" else 0
        pad = round(s * {"white": 0.07, "black": 0.07, "film": 0.05, "pastel": 0.11}[style])
        gap = round(s * {"white": 0.05, "black": 0.05, "film": 0.05, "pastel": 0.08}[style])
        chin = 0 if style == "film" else round(s * (0.26 if many else 0.2))
        side = band if many else pad                 # (a strip's holes run down its sides, a single's along the top)
        top = pad if many or not band else band
        card_w = w + 2 * (side if style == "film" else pad)
        x0 = side if style == "film" else pad
        places = [(x0, top + i * (h + gap)) for i in range(len(cells))]
        card_h = places[-1][1] + h + (chin or top)
    card = Image.new("RGB", (card_w, card_h), paper)
    for cell, place in zip(cells, places):
        if style == "pastel":
            card.paste(cell, place, _round(cell, round(s * 0.045)))
        else:
            card.paste(cell, place)
    if style == "film":
        _sprockets(card, band, many)
    return card, [(x, y, w, h) for x, y in places], (pad, card_h - chin, card_w - 2 * pad, chin) if chin else None
