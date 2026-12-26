"""What the window tests share: load an app from bin/, run its main loop for a while, note failures.

These open real windows (headless under Xvfb): run them with scripts/verify.sh --gui, which gives them a
private home. They drive the same handlers a pointer or key does."""
import importlib.machinery
import importlib.util
import os
import sys
import time
import traceback
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO / "lib"), str(REPO / "apps/common")]

import gi  # noqa: E402

gi.require_version("Gtk", "4.0")
gi.require_version("Gdk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Gdk, GdkPixbuf, GLib  # noqa: E402

FAILED = []


def check(name, ok, detail=""):
    print(("ok   " if ok else "FAIL ") + name + (f"   [{detail}]" if detail and not ok else ""), flush=True)
    if not ok:
        FAILED.append(name)


def load(program):
    loader = importlib.machinery.SourceFileLoader(program.replace("-", "_"), str(REPO / "bin" / program))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    sys.modules[loader.name] = module
    loader.exec_module(module)
    return module


def turns(ms, until=None):
    """Run the main loop for MS (or until UNTIL() is true): the longest turn it took, and the most work of its own the
    window did in one, in ms. (A key or a click gets its turn between two.)"""
    ctx, end, worst, own = GLib.MainContext.default(), time.monotonic() + ms / 1000, 0.0, 0.0
    while time.monotonic() < end and not (until and until()):
        while ctx.pending() and time.monotonic() < end + 1:
            start, cpu = time.monotonic(), time.thread_time()
            ctx.iteration(False)
            worst, own = max(worst, time.monotonic() - start), max(own, time.thread_time() - cpu)
        time.sleep(0.003)
    return worst * 1000, own * 1000


def spin(ms, until=None):
    """Run the main loop for MS (or until UNTIL() is true); the longest it was held up, in ms."""
    return turns(ms, until)[0]


def held_up(step, ms, limit=60):
    """How long STEP and the MS after it hold the window up, in ms: its own work the first time, or the wait, if that's
    over LIMIT five times running. (A single long wait is another program's turn on a busy machine.)"""
    waits, works = [], []
    for _again in range(5):
        start, cpu = time.monotonic(), time.thread_time()
        step()
        wait, work = (time.monotonic() - start) * 1000, (time.thread_time() - cpu) * 1000
        after = turns(ms)
        waits.append(max(wait, after[0]))
        works.append(max(work, after[1]))
        if waits[-1] < limit:
            break
    return max(works[0], min(waits))


def picture(path, width=2560, height=1600):
    """A screenshot-sized PNG at PATH, and its texture."""
    pix = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, False, 8, width, height)
    pix.fill(0x3A6EA5FF)
    pix.savev(str(path), "png", [], [])
    return Gdk.Texture.new_from_filename(str(path))


class Gesture:
    """Stands in for a Gtk.GestureDrag."""

    def __init__(self, modifiers=0):
        self.modifiers = Gdk.ModifierType(modifiers)

    def set_state(self, *_a):
        pass

    def get_current_event_state(self):
        return self.modifiers


def run(app, test):
    app.register(None)
    app.hold()
    try:
        test(app)
    except Exception:
        traceback.print_exc()
        FAILED.append("crashed")
    print(f"{len(FAILED)} failed" if FAILED else "all passed", flush=True)
    os._exit(1 if FAILED else 0)          # (the app's threads and timers don't hold the test up)
