"""Photo Booth's shapes and frames (lib/mkworkstation/photo.py): nothing stretched, nobody cut out."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))
try:
    import gi  # noqa: F401  (mkworkstation needs it)
    from PIL import Image
except ImportError:
    Image = None
if Image:
    from mkworkstation import photo


def marked(w, h):
    """A grey picture with a red left edge and a blue right edge."""
    img = Image.new("RGB", (w, h), (128, 128, 128))
    img.paste((255, 0, 0), (0, 0, w // 20, h))
    img.paste((0, 0, 255), (w - w // 20, 0, w, h))
    return img


@unittest.skipUnless(Image, "needs Pillow")
class Prints(unittest.TestCase):
    def test_whole_keeps_everyone(self):
        """Full image: both edges of every photo are on the print, in every frame, one photo or four."""
        for size in ((1280, 720), (640, 480), (480, 640)):
            for count in (1, 4):
                for style in photo.FRAMES:
                    card, cells, _cap = photo.framed([marked(*size)] * count, style)
                    self.assertEqual(len(cells), count)
                    for x, y, w, h in cells:
                        self.assertAlmostEqual(w / h, size[0] / size[1], delta=0.01, msg=style)
                        self.assertEqual(card.getpixel((x + w // 40, y + h // 2)), (255, 0, 0), style)
                        self.assertEqual(card.getpixel((x + w - 1 - w // 40, y + h // 2)), (0, 0, 255), style)

    def test_photos_never_meet_or_leave_the_card(self):
        for count in (1, 4):
            for style in photo.FRAMES:
                for whole in (True, False):
                    card, cells, cap = photo.framed([marked(1280, 720)] * count, style, whole)
                    for x, y, w, h in cells + ([cap] if cap else []):
                        self.assertTrue(x >= 0 and y >= 0 and x + w <= card.width and y + h <= card.height, style)
                    boxes = cells + ([cap] if cap else [])
                    for i, a in enumerate(boxes):
                        for b in boxes[i + 1:]:
                            self.assertTrue(a[0] + a[2] <= b[0] or a[1] + a[3] <= b[1] or b[0] + b[2] <= a[0], style)

    def test_wide_is_sixteen_nine(self):
        for size in ((1280, 720), (640, 480), (480, 640)):
            for count in (1, 4):
                card = photo.framed([marked(*size)] * count, "wide")[0]
                self.assertAlmostEqual(card.width / card.height, 16 / 9, delta=0.01)

    def test_no_frame_is_the_photo(self):
        img = marked(640, 360)
        self.assertEqual(photo.framed([img])[0].tobytes(), img.tobytes())

    def test_looks(self):
        """Every look keeps the picture's shape, at any size, and there are no more than a trayful."""
        self.assertLessEqual(len(photo.FILTERS), 12)
        self.assertEqual({f.kind for f in photo.FILTERS.values()}, {"photo", "party"})
        for name in photo.FILTERS:
            for size in ((160, 90), (641, 479), (90, 160)):
                out = photo.apply(marked(*size), name)
                self.assertAlmostEqual(out.width / out.height, size[0] / size[1], delta=0.02, msg=name)


if __name__ == "__main__":
    unittest.main()
