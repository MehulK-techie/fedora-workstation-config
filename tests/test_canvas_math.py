"""lib/mkworkstation/canvas_math.py: rotation envelopes, drag and resize that never drift."""
import importlib.util
import math
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("mk_canvas_math", REPO / "lib/mkworkstation/canvas_math.py")
cm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cm)


def corners(box, deg):
    x, y, w, h = box
    cx, cy, a = x + w / 2, y + h / 2, math.radians(deg)
    out = {}
    for name, sx, sy in (("nw", -1, -1), ("ne", 1, -1), ("se", 1, 1), ("sw", -1, 1)):
        px, py = sx * w / 2, sy * h / 2
        out[name] = (cx + px * math.cos(a) - py * math.sin(a), cy + px * math.sin(a) + py * math.cos(a))
    return out


class Bounds(unittest.TestCase):
    def test_known_angles(self):
        for deg, want in ((0, (400, 300)), (90, (300, 400)), (180, (400, 300)), (270, (300, 400))):
            got = cm.rotated_bounds(400, 300, deg)
            self.assertAlmostEqual(got[0], want[0], 6, deg)
            self.assertAlmostEqual(got[1], want[1], 6, deg)
        side = (400 + 300) / math.sqrt(2)
        self.assertAlmostEqual(cm.rotated_bounds(400, 300, 45)[0], side, 6)
        self.assertAlmostEqual(cm.rotated_bounds(400, 300, 45)[1], side, 6)

    def test_every_corner_is_inside(self):
        for deg in (0, 45, 90, 180, -33, 12.5, 359):
            bw, bh = cm.rotated_bounds(400, 300, deg)
            pts = corners((-200, -150, 400, 300), deg).values()
            self.assertAlmostEqual(max(p[0] for p in pts) * 2, bw, 6)
            self.assertAlmostEqual(max(p[1] for p in pts) * 2, bh, 6)

    def test_minus_33_equals_33(self):
        self.assertEqual(cm.rotated_bounds(400, 300, -33), cm.rotated_bounds(400, 300, 33))

    def test_overhang_is_never_negative(self):
        self.assertEqual(cm.overhang(400, 100, 90), (0.0, 150.0))


class Drag(unittest.TestCase):
    def test_move_is_one_to_one_and_repeatable(self):
        start = (100, 100, 400, 300)
        # the same pointer offset always gives the same place, whatever was drawn in between
        path = [(3, 1), (50, 20), (-10, 7), (50, 20)]
        got = [cm.move_box(start, *p)[:2] for p in path]
        self.assertEqual(got[1], got[3])
        self.assertEqual(got[1], (150, 120))

    def test_move_stops_at_the_margin(self):
        self.assertEqual(cm.move_box((20, 20, 10, 10), -500, -500)[:2], (8.0, 8.0))

    def test_opposite_corner_stays_put(self):
        opposite = {"se": "nw", "nw": "se", "ne": "sw", "sw": "ne"}
        for deg in (0, 45, 90, 180, -33):
            for handle, anchor in opposite.items():
                for free in (False, True):
                    box = (200, 200, 400, 300)
                    new = cm.resize_box(box, handle, 37, -22, deg, free=free)
                    a, b = corners(box, deg)[anchor], corners(new, deg)[anchor]
                    self.assertAlmostEqual(a[0], b[0], 6, (deg, handle))
                    self.assertAlmostEqual(a[1], b[1], 6, (deg, handle))

    def test_corner_keeps_the_current_shape(self):
        # stretched by an edge handle earlier: a corner drag must not snap back to the file's shape
        _x, _y, w, h = cm.resize_box((0, 0, 400, 100), "se", 80, 20)
        self.assertAlmostEqual(w / h, 4.0, 6)
        self.assertAlmostEqual(w, 480, 6)

    def test_zero_drag_changes_nothing(self):
        for handle in cm.HANDLES:
            for deg in (0, 90, -33):
                got = cm.resize_box((10, 20, 300, 200), handle, 0, 0, deg)
                for a, b in zip(got, (10, 20, 300, 200)):
                    self.assertAlmostEqual(a, b, 6)

    def test_edges_change_one_side(self):
        self.assertEqual(cm.resize_box((0, 0, 300, 200), "e", 50, 99)[2:], (350, 200))
        x, _y, w, h = cm.resize_box((100, 0, 300, 200), "w", 50, 99)
        self.assertEqual((x, w, h), (150, 250, 200))

    def test_limits(self):
        self.assertEqual(cm.resize_box((0, 0, 300, 200), "e", -900, 0)[2], 60.0)
        _x, _y, w, h = cm.resize_box((0, 0, 300, 200), "se", -900, -900)
        self.assertGreaterEqual(w, 60.0 - 1e-9)
        self.assertGreaterEqual(h, 45.0 - 1e-9)

    def test_edge_of_a_turned_box_follows_its_own_axis(self):
        # turned 90 degrees clockwise, the "e" edge points down
        self.assertAlmostEqual(cm.resize_box((0, 0, 300, 200), "e", 0, 40, 90)[2], 340, 6)


class Rotate(unittest.TestCase):
    def test_pointer_angle(self):
        self.assertEqual(cm.pointer_angle(0, 0, 0, -10), 0)
        self.assertEqual(cm.pointer_angle(0, 0, 10, 0.2), 90)      # catches the right angle
        self.assertAlmostEqual(cm.pointer_angle(0, 0, 10, -10), 45, 6)
        self.assertEqual(cm.pointer_angle(0, 0, 10, -8, step=15), 45)


class Fit(unittest.TestCase):
    def test_first_size(self):
        self.assertEqual(cm.fit_size(2560, 1600, 736, 1000), (460.0, 287.5))
        self.assertEqual(cm.fit_size(120, 80, 736, 1000), (120.0, 80.0))   # never blown up
        w, h = cm.fit_size(1000, 9000, 736, 1000)
        self.assertLessEqual(h, 1000)
        self.assertLessEqual(cm.fit_size(2000, 1000, 300, 1000)[0], 300)


if __name__ == "__main__":
    unittest.main()
