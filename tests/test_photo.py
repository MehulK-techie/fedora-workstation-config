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
class Shapes(unittest.TestCase):
    def test_auto_follows_the_picture(self):
        for size, want in (((1280, 720), 16 / 9), ((1280, 800), 16 / 9), ((640, 480), 4 / 3), ((500, 500), 1),
                           ((480, 640), 3 / 4), ((720, 1280), 9 / 16)):
            self.assertAlmostEqual(photo.auto_ratio(Image.new("RGB", size)), want, msg=size)

    def test_auto_never_cuts_more_than_an_eighth(self):
        for w in range(200, 3000, 70):
            img = Image.new("RGB", (w, 900))
            out, _box, _cap = photo.plain(img, "auto")
            self.assertGreaterEqual(out.width * out.height, img.width * img.height * 7 / 8 - 3000, w)

    def test_crop_and_contain(self):
        img = marked(1280, 720)
        for _label, ratio in photo.RATIOS.values():
            if not isinstance(ratio, float):
                continue
            crop = photo.shape(img, ratio)
            whole = photo.shape(img, ratio, contain=True)
            self.assertAlmostEqual(crop.width / crop.height, ratio, delta=0.01)
            self.assertAlmostEqual(whole.width / whole.height, ratio, delta=0.01)
            self.assertGreaterEqual(whole.width, img.width)
            y = whole.height // 2
            self.assertEqual(whole.getpixel(((whole.width - 1280) // 2 + 5, y)), (255, 0, 0))
            self.assertEqual(whole.getpixel(((whole.width + 1280) // 2 - 5, y)), (0, 0, 255))

    def test_every_frame_in_every_shape(self):
        img = marked(640, 360)
        for style in list(photo.FRAME_COLOURS) + list(photo.FRAME_STYLES_EXTRA):
            for _label, ratio in photo.RATIOS.values():
                for contain in (False, True):
                    card, (x, y, w, h), _cap = photo.frame(img, style, (0.5, 0.5), ratio, contain)
                    self.assertTrue(x >= 0 and y >= 0 and x + w <= card.width and y + h <= card.height, style)
                    if isinstance(ratio, float):
                        self.assertAlmostEqual(w / h, ratio, delta=0.02, msg=style)


if __name__ == "__main__":
    unittest.main()
