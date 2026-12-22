"""Geometry for things you move, resize and turn on a page: Notes Studio's pictures and Photo Booth's
decals. No GTK in here, so tests/test_canvas_math.py can check every case.

Boxes are (x, y, w, h) of the *unrotated* object in page units; angles are degrees, clockwise (y points
down, as in Cairo). A drag is always the pointer's offset from where it went down, measured in the
page's own coordinates: an offset measured from the dragged widget swings as the widget moves."""
import math

HANDLES = ("nw", "n", "ne", "e", "se", "s", "sw", "w")
_SIDE = {"nw": (-1, -1), "n": (0, -1), "ne": (1, -1), "e": (1, 0),
         "se": (1, 1), "s": (0, 1), "sw": (-1, 1), "w": (-1, 0)}


def rotated_bounds(w, h, degrees):
    """The width and height of the upright box around a W x H rectangle turned by DEGREES."""
    a = math.radians(degrees)
    c, s = abs(math.cos(a)), abs(math.sin(a))
    if c < 1e-12:
        c = 0.0
    if s < 1e-12:
        s = 0.0
    return w * c + h * s, w * s + h * c


def overhang(w, h, degrees):
    """How far the turned rectangle sticks out of the upright one, per side: (x, y), never negative."""
    bw, bh = rotated_bounds(w, h, degrees)
    return max(0.0, (bw - w) / 2), max(0.0, (bh - h) / 2)


def to_local(dx, dy, degrees):
    """A page offset seen along the object's own (turned) axes."""
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return dx * c + dy * s, -dx * s + dy * c


def move_box(start, dx, dy, min_x=8.0, min_y=8.0):
    """START moved by the drag offset, never past the page's top or left margin."""
    x, y, w, h = start
    return max(min_x, x + dx), max(min_y, y + dy), w, h


def resize_box(start, handle, dx, dy, degrees=0.0, min_w=60.0, min_h=45.0, max_side=1400.0, free=False):
    """START resized by dragging HANDLE by (dx, dy). Corners keep the shape START has now (not the
    file's own), unless FREE; edges change one side. The opposite corner or edge stays exactly where
    it is on the page, turned or not."""
    x, y, w, h = (float(v) for v in start)
    sx, sy = _SIDE[handle]
    lx, ly = to_local(dx, dy, degrees)
    nw, nh = w + sx * lx, h + sy * ly
    if sx and sy and not free:
        # along the diagonal: follows the pointer in both directions, without jumping between them
        k = ((nw * w) + (nh * h)) / (w * w + h * h)
        k = max(k, min_w / w, min_h / h)
        k = min(k, max_side / max(w, h)) if max(w, h) <= max_side else min(k, 1.0)
        nw, nh = w * k, h * k
    else:
        nw = max(min_w, min(max(max_side, w), nw)) if sx else w
        nh = max(min_h, min(max(max_side, h), nh)) if sy else h
    # keep the anchor (opposite side) still: the centre moves by half the growth, along the turned axes
    gx, gy = sx * (nw - w) / 2, sy * (nh - h) / 2
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    cx = x + w / 2 + gx * c - gy * s
    cy = y + h / 2 + gx * s + gy * c
    return cx - nw / 2, cy - nh / 2, nw, nh


def pointer_angle(cx, cy, px, py, step=None, snap=3.0):
    """The angle of a rotate handle held at (px, py) around (cx, cy): 0 is straight up. STEP rounds to
    multiples (Shift: 15 degrees); otherwise right angles catch within SNAP degrees."""
    deg = math.degrees(math.atan2(px - cx, cy - py)) % 360
    if step:
        return round(deg / step) * step % 360
    for right in (0, 90, 180, 270, 360):
        if abs(deg - right) <= snap:
            return right % 360
    return deg


def fit_size(pw, ph, max_w, max_h, prefer=460.0):
    """A sensible first size for a PW x PH picture: at most PREFER wide, never larger than the page's
    text area or than the picture itself, never thinner than 24."""
    pw, ph = max(1.0, float(pw)), max(1.0, float(ph))
    k = min(1.0, prefer / pw, max_w / pw, max_h / ph)
    return max(24.0, pw * k), max(24.0, ph * k)
