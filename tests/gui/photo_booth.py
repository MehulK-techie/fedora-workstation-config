"""Photo Booth in a real window, on a test pattern: the camera's on only while you frame a picture, the
photo's layers move and turn without being cut, and saving never loses or replaces a photo."""
import math
import os
import tempfile
import threading
from pathlib import Path

from harness import check, load, run, spin

from gi.repository import Gdk
from PIL import Image

booth = load("camera-controls")
booth.OUT_DIR = Path(tempfile.mkdtemp()) / "MK Booth"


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


def test(app):
    drawing()
    w = booth.Booth(app)
    w.present()
    spin(5000, lambda: w.frames_shown >= 3)
    check("the camera shows", w.frames_shown >= 3)
    check("Space takes the photo from the start", w.get_focus() is w.shutter, w.get_focus())
    check("it's never taller than a 768 px screen", w.measure(1, -1)[0] <= 700, w.measure(1, -1)[0])
    check("nor wider than 1366", w.measure(0, -1)[0] <= 1366, w.measure(0, -1)[0])

    w.timer_btn.set_active(True)
    w.take()
    check("the countdown runs", w.countdown.get_visible())
    w._on_key(None, Gdk.KEY_Escape, 0, 0)
    spin(3500)
    check("Escape calls it off", w.stack.get_visible_child_name() == "camera" and not w.countdown.get_visible())
    w.timer_btn.set_active(False)

    w.grid_btn.set_active(True)
    spin(1500, lambda: all(p.get_paintable() for _k, p, _c in w.grid_cells))
    check("every look shows live in the grid", all(p.get_paintable() for _k, p, _c in w.grid_cells))
    w.take()
    check("taking the photo lets go of the camera at once", w.pipeline is None and
          w.stack.get_visible_child_name() == "decorate")
    w._grid_thread.join(2)
    check("and nothing keeps working on the grid", not w._grid_thread.is_alive())
    w._back_to_camera()
    spin(3000, lambda: w.frame is not None)
    check("Retake brings the camera back", w.pipeline is not None and w.frame is not None)
    before = w.grid_cells[0][1].get_paintable()
    spin(2000, lambda: w.grid_cells[0][1].get_paintable() is not before)
    check("and the grid is live again", w.grid_cells[0][1].get_paintable() is not before)
    w.grid_btn.set_active(False)
    w.take()
    spin(400)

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
        w._drag_update(None, i * 3, 0)
        held = max(held, spin(5))
    w._drag_end(None, 87, 0)
    k = w._to_view()[0]
    moved = (w.items[0]["x"] - x0) * w.view_photo_box[2] * k
    check("it follows the pointer exactly", abs(moved - 87) < 1.5, moved)
    _corners, knob, centre = w._box_points(0)
    w._drag_begin(None, *knob)
    r = math.dist(knob, centre)
    w._drag_update(None, centre[0] + r - knob[0], centre[1] - knob[1])
    w._drag_end(None, 100, 100)
    check("the knob turns it with the pointer", abs(w.items[0]["angle"] - 90) < 1, w.items[0]["angle"])
    for ratio in range(len(w.ratio_keys)):
        for fit in (0, 1):
            w.ratio.set_selected(ratio)
            w.fit_mode.set_selected(fit)
            check(f"{w.ratio_keys[ratio]}, {'whole' if fit else 'crop'}: the layer stays on the photo", len(w.boxes) == 1)
    w.ratio.set_selected(w.ratio_keys.index("auto"))
    w.fit_mode.set_selected(0)
    w.text_entry.grab_focus()
    check("Backspace while typing leaves the layer alone",
          not w._on_key(None, Gdk.KEY_BackSpace, 0, 0) and len(w.items) == 1)
    w.save_btn.grab_focus()

    # leaving and coming back
    w.selected = None
    w._on_key(None, Gdk.KEY_Escape, 0, 0)
    check("Escape goes back to the camera", w.stack.get_visible_child_name() == "camera")
    w._return_to_photo()
    check("and Back to Photo has it all still", w.stack.get_visible_child_name() == "decorate" and len(w.items) == 1
          and w.pipeline is None)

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
    spin(3000, lambda: w.frame is not None)
    w.take()
    w.save()
    spin(3000, lambda: w.save_btn.get_sensitive())
    check("a save that fails keeps the photo on screen", w.stack.get_visible_child_name() == "decorate")

    w.items.append({"kind": "sticker", "text": "🔥", "size": 0.1, "x": 0.5, "y": 0.5, "angle": 0.0})
    w._compose()
    w.selected = len(w.items) - 1
    w._on_key(None, Gdk.KEY_Delete, 0, 0)
    check("Delete removes the selected layer", not w.items)
    w.copy_result()
    check("Copy puts the picture on the clipboard", w.get_clipboard().get_formats().contain_gtype(Gdk.Texture))

    # a webcam that stops answering, or has no control to set
    booth.CONTROLS.set("/dev/video99", "brightness", 3)
    spin(500, lambda: not booth.CONTROLS.busy)
    check("a missing camera control is harmless", not booth.CONTROLS.busy)
    check("an audio or metadata node is no camera", booth.find_camera() is None or os.path.exists("/dev/video0"))
    w._back_to_camera()
    spin(3000, lambda: w.frame is not None)
    w.close()
    spin(300)
    check("closing the window lets go of the camera", w.pipeline is None)
    check("no save or grid thread is left", not any(not t.daemon and t is not threading.main_thread()
                                                     for t in threading.enumerate()))


run(booth.BoothApp(), test)
