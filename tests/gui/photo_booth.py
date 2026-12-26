"""Photo Booth in a real window, on a test pattern: the camera's on only while you frame a picture, the
photo's layers move and turn without being cut, and saving never loses or replaces a photo."""
import math
import os
import tempfile
import threading
import time
from pathlib import Path

from harness import check, held_up, load, run, spin

from gi.repository import Gdk
from PIL import Image

booth = load("camera-controls")
booth.OUT_DIR = Path(tempfile.mkdtemp()) / "Photo Booth"
booth.Booth.SECOND = 120          # (countdowns run eight times as fast)


def ink(img, base):
    """The box of what differs between two pictures."""
    from PIL import ImageChops
    return ImageChops.difference(img.convert("RGB"), base.convert("RGB")).convert("L").point(
        lambda v: 255 if v > 24 else 0).getbbox()


def drawing():
    """A layer turned by any angle keeps its corners."""
    base = Image.new("RGB", (1000, 1000), (90, 90, 90))
    for item in ({"kind": "sticker", "text": "🔥"}, {"kind": "decal", "key": next(iter(booth.decals.DECALS))},
                 {"kind": "text", "text": "HELLO", "colour": (1, 1, 1), "font": "sans"}):
        sizes = {}
        for angle in (0, 90, 45):
            out, boxes = booth.draw_items(base, [dict(item, x=0.5, y=0.5, size=0.2, angle=float(angle))])
            x0, y0, x1, y1 = ink(out, base)
            sizes[angle] = (x1 - x0, y1 - y0)
        up, side = sizes[0], sizes[90]
        check(f"{item['kind']}: turned a quarter, nothing's cut off",
              abs(up[0] - side[1]) <= 6 and abs(up[1] - side[0]) <= 6, sizes)
        check(f"{item['kind']}: its box is where it's drawn", abs(boxes[0][0] - 500) < 1 and boxes[0][4] == 45.0)


def clean():
    """Nothing is added to a print that wasn't asked for, and nothing personal is left anywhere."""
    shot = Image.effect_noise((640, 360), 90).convert("RGB")
    nothing = {"style": None, "whole": True, "offset": (0.5, 0.5), "tint": "Blush", "items": [], "caption": "",
               "font": "sans", "date": None}
    check("a photo with nothing chosen is saved exactly as taken", booth.compose([shot], nothing)[0].tobytes() == shot.tobytes())
    card, cells, _cap = booth.photo.framed([shot] * 4, "white")
    paper = card.copy()
    for x, y, w, h in cells:
        paper.paste(booth.photo.CARD["white"], (x, y, x + w, y + h))
    check("a strip's paper is blank: no watermark, no name", paper.getcolors() == [(card.width * card.height, booth.photo.CARD["white"])])
    names = " ".join([v[0] for v in booth.decals.DECALS.values()] + [label for _k, label in booth.LOOKS]
                     + list(booth.photo.FRAMES.values()))
    check("no personal badge, no AR look", not any(t in names.lower().split() for t in ("mk", "havoc", "workstation", "mehul", "ar")), names)
    check("no AR code is left", not (Path(booth.photo.__file__).parent / "booth_ar.py").exists())


def strips(w):
    """The 4-photo strip: Auto, Pose, Retake Last, Retake All, Escape."""
    w.mode_strip.set_active(True)
    w.timing.set_selected(1)
    start = time.monotonic()
    w.take()
    check("Auto: a ring counts down, 0/4", w.ring.get_visible() and w.progress.get_label() == "0/4")
    seen, gaps = [], []
    while w.stack.get_visible_child_name() == "camera" and time.monotonic() - start < 15:
        spin(5)
        if len(w.shots) > len(seen):
            seen.append(w.progress.get_label())
            gaps.append(time.monotonic())
    check("Auto: four photos on their own, counted 1/4 to 4/4", seen == ["1/4", "2/4", "3/4", "4/4"] and len(w.shots) == 4, seen)
    apart = [b - a for a, b in zip(gaps, gaps[1:])]
    check("Auto: 3 seconds apart", all(2.7 < a / 0.12 < 4.5 for a in apart), [round(a / 0.12, 1) for a in apart])
    check("then the edit page, the camera off, on a frame", w.stack.get_visible_child_name() == "edit"
          and w.camera.pipeline is None and w._style() == "white")
    first, last = w.shots[:3], w.shots[3]
    w.caption.set_text("Us")
    w.retake_last()
    spin(6000, lambda: w.stack.get_visible_child_name() == "edit")
    check("Retake Last takes only the fourth again", w.shots[:3] == first and w.shots[3] is not last and len(w.shots) == 4)
    check("and keeps the caption", w.caption.get_text() == "Us")
    w.retake_all()
    check("Retake All starts over", not w.shots and w.stack.get_visible_child_name() == "camera")
    spin(3000, lambda: w.camera.frame is not None)

    w.timing.set_selected(2)
    check("Pose: it says what to press", w.hint.get_visible() and "photo 1" in w.hint.get_label())
    for n in range(1, 5):
        w._on_key(None, Gdk.KEY_space, 0, 0)
        check(f"Pose: Space starts 3-2-1 for photo {n}", w.ring.get_visible() and w._count[2] == 3)
        spin(4000, lambda n=n: len(w.shots) == n)
        if n < 4:
            spin(700)
            check(f"Pose: then it waits for you ({n}/4)", len(w.shots) == n and not w._counting and w.hint.get_visible())
        if n == 2:
            w._on_key(None, Gdk.KEY_BackSpace, 0, 0)
            check("Backspace retakes the last one", len(w.shots) == 1 and w.session)
            w._on_key(None, Gdk.KEY_space, 0, 0)
            w._on_key(None, Gdk.KEY_Escape, 0, 0)
            check("Escape stops the 3-2-1, not the strip", len(w.shots) == 1 and w.session and not w._counting)
            w._on_key(None, Gdk.KEY_space, 0, 0)
            spin(4000, lambda: len(w.shots) == 2)
    spin(2000, lambda: w.stack.get_visible_child_name() == "edit")
    check("Pose: four, then the edit page", w.stack.get_visible_child_name() == "edit" and len(w.shots) == 4)
    for style in booth.photo.FRAMES:
        w.frame_buttons[style].set_active(True)
        check(f"strip in {style}: shown", w._style() == style and w.view_img is not None)
    w.save()
    spin(9000, lambda: w.save_btn.get_sensitive())
    strip = max(booth.OUT_DIR.glob("*.png"), key=lambda p: p.stat().st_mtime)
    check("the saved print is full size", max(Image.open(strip).size) > 2500, Image.open(strip).size)
    strip.unlink()
    w.mode_photo.set_active(True)
    spin(3000, lambda: w.camera.frame is not None)


def smooth(w):
    """Browsing looks never holds the window up, with every tile live."""
    worst, frames, start = 0, w.frames_shown, time.monotonic()
    for key in w.look_buttons:
        worst = max(worst, held_up(lambda k=key: w.look_buttons[k].set_active(True), 250))
    rate = (w.frames_shown - frames) / (time.monotonic() - start)
    check("changing looks never holds the window up (under 60 ms)", worst < 60, f"{worst:.0f} ms")
    check("the viewfinder keeps running (12 fps or more)", rate >= 12, f"{rate:.0f} fps")
    check("every look's tile is live", all(p.get_paintable() for p in w.look_tiles.values()))
    check("the live picture is a small one", w.preview.get_paintable().get_width() == booth.PREVIEW_W)
    w.look_buttons[None].set_active(True)


def test(app):
    drawing()
    clean()
    w = booth.Booth(app)
    w.present()
    spin(5000, lambda: w.frames_shown >= 3)
    check("the camera shows", w.frames_shown >= 3)
    check("Space takes the photo from the start", w.get_focus() is w.shutter, w.get_focus())
    check("it's never taller than a 768 px screen", w.measure(1, -1)[0] <= 700, w.measure(1, -1)[0])
    check("nor wider than 1366", w.measure(0, -1)[0] <= 1366, w.measure(0, -1)[0])

    w.timer_btn.set_active(True)
    w.take()
    check("the countdown runs", w.ring.get_visible())
    w._on_key(None, Gdk.KEY_Escape, 0, 0)
    spin(700)
    check("Escape calls it off", w.stack.get_visible_child_name() == "camera" and not w.ring.get_visible() and not w.shots)
    w.timer_btn.set_active(False)

    smooth(w)
    w.take()
    check("taking the photo lets go of the camera at once", w.camera.pipeline is None and
          w.stack.get_visible_child_name() == "edit")
    spin(400)
    check("at the camera's full size, not the preview's", w.shots[0].size == (1280, 720), w.shots[0].size)
    check("nothing keeps working on the camera's picture", not [t for t in threading.enumerate() if "_work" in t.name])
    w.retake_all()
    spin(3000, lambda: w.camera.frame is not None)
    check("Retake brings the camera back", w.camera.pipeline is not None and w.camera.frame is not None)
    strips(w)
    w.take()
    spin(400)
    before = w.view_img.size
    check("one photo, no frame unless you pick one", w._style() is None and before == booth.shrunk(w.shots[0], booth.EDIT_SIZE).size)

    # layers
    w.sticker = next(iter(booth.decals.DECALS))
    cx, cy = w.handles.get_width() / 2, w.handles.get_height() / 2
    w._place(cx, cy)
    check("a click places the stamp", len(w.items) == 1 and w.selected == 0)
    x0 = w.items[0]["x"]
    w._drag_begin(None, cx, cy)
    check("a press on it picks it up", w.drag_mode == "move")
    held = 0
    for i in range(30):
        held = max(held, held_up(lambda dx=i * 3: w._drag_update(None, dx, 0), 5))
    w._drag_end(None, 87, 0)
    k = w._to_view()[0]
    check("dragging it is smooth (under 60 ms a step)", held < 60, f"{held:.0f} ms")
    moved = (w.items[0]["x"] - x0) * w.view_photo_box[2] * k
    check("it follows the pointer exactly", abs(moved - 87) < 1.5, moved)
    _corners, knob, centre = w._box_points(0)
    w._drag_begin(None, *knob)
    r = math.dist(knob, centre)
    w._drag_update(None, centre[0] + r - knob[0], centre[1] - knob[1])
    w._drag_end(None, 100, 100)
    check("the knob turns it with the pointer", abs(w.items[0]["angle"] - 90) < 1, w.items[0]["angle"])
    for style in booth.photo.FRAMES:
        for whole in (False, True):
            w.frame_buttons[style].set_active(True)
            w.whole.set_active(whole)
            check(f"{style}, {'whole' if whole else 'crop'}: the layer stays on the photo", len(w.boxes) == 1)
    w.frame_buttons[None].set_active(True)
    w.text_entry.grab_focus()
    check("Backspace while typing leaves the layer alone",
          not w._on_key(None, Gdk.KEY_BackSpace, 0, 0) and len(w.items) == 1)
    w.save_btn.grab_focus()

    # leaving and coming back
    w.selected = None
    w._on_key(None, Gdk.KEY_Escape, 0, 0)
    check("Escape goes back to the camera", w.stack.get_visible_child_name() == "camera")
    w._return_to_photo()
    check("and Back to Photo has it all still", w.stack.get_visible_child_name() == "edit" and len(w.items) == 1
          and w.camera.pipeline is None)

    w.save()
    check("it can't be saved twice at once", not w.save_btn.get_sensitive())
    spin(6000, lambda: w.save_btn.get_sensitive())
    files = list(booth.OUT_DIR.iterdir())
    check("one PNG, no leftovers", len(files) == 1 and files[0].suffix == ".png", files)
    check("at the camera's full size", Image.open(files[0]).width == 1280, Image.open(files[0]).size)
    img = Image.new("RGB", (8, 8))
    names = {booth.save_png(img).name for _ in range(5)}
    check("five in one second are five files", len(names) == 5, names)
    w.take()
    spin(200, None)
    booth.OUT_DIR = Path("/proc/nowhere")
    spin(3000, lambda: w.camera.frame is not None)
    w.take()
    w.save()
    spin(3000, lambda: w.save_btn.get_sensitive())
    check("a save that fails keeps the photo on screen", w.stack.get_visible_child_name() == "edit")

    w.items.append({"kind": "sticker", "text": "🔥", "size": 0.1, "x": 0.5, "y": 0.5, "angle": 0.0})
    w._compose()
    w.selected = len(w.items) - 1
    w._on_key(None, Gdk.KEY_Delete, 0, 0)
    check("Delete removes the selected layer", not w.items)
    w.copy_result()
    spin(4000, lambda: w.get_clipboard().get_formats().contain_gtype(Gdk.Texture))
    check("Copy puts the picture on the clipboard", w.get_clipboard().get_formats().contain_gtype(Gdk.Texture))

    # a webcam that stops answering, or has no control to set
    booth.CONTROLS.set("/dev/video99", "brightness", 3)
    spin(500, lambda: not booth.CONTROLS.busy)
    check("a missing camera control is harmless", not booth.CONTROLS.busy)
    check("an audio or metadata node is no camera", booth.find_camera() is None or os.path.exists("/dev/video0"))
    w._back_to_camera()
    spin(3000, lambda: w.camera.frame is not None)
    w.close()
    spin(300)
    check("closing the window lets go of the camera", w.camera.pipeline is None)
    check("no save or grid thread is left", not any(not t.daemon and t is not threading.main_thread()
                                                     for t in threading.enumerate()))


run(booth.BoothApp(), test)
