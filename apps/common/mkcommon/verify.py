"""Screenshot mode for scripts/verify.sh.

Run any MK app with MK_VERIFY_SCREENSHOT=/tmp/mk-verify/<name>.png (and,
optionally, MK_VERIFY_PAGE=<page> and MK_VERIFY_DELAY_MS) and, once its window
has drawn, the window is rendered to that PNG and the app quits. The app calls
verify.attach(window) after presenting it; without the variable this does
nothing.
"""
import os
import sys


def requested():
    return os.environ.get("MK_VERIFY_SCREENSHOT") or None


def page():
    return os.environ.get("MK_VERIFY_PAGE") or None


def _save(window, path):
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Gsk", "4.0")
    from gi.repository import Graphene, Gtk

    width, height = window.get_width(), window.get_height()
    paintable = Gtk.WidgetPaintable.new(window)
    snapshot = Gtk.Snapshot()
    paintable.snapshot(snapshot, width, height)
    node = snapshot.to_node()
    if node is None:
        raise RuntimeError("the window drew nothing")
    renderer = window.get_native().get_renderer()
    texture = renderer.render_texture(node, Graphene.Rect().init(0, 0, width, height))
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    texture.save_to_png(path)


def attach(window, app=None, before=None):
    """Screenshot WINDOW after it has settled, then quit. `before` runs first (e.g. open a page)."""
    path = requested()
    if not path:
        return
    from gi.repository import GLib

    delay = int(os.environ.get("MK_VERIFY_DELAY_MS", "1500"))

    def shoot():
        try:
            _save(window, path)
            print(f"mk-verify: saved {path} ({window.get_width()}x{window.get_height()})", flush=True)
            code = 0
        except Exception as error:      # verification must report, never hang
            print(f"mk-verify: screenshot failed: {error}", file=sys.stderr, flush=True)
            code = 1
        (app or window.get_application()).quit()
        os.environ["MK_VERIFY_EXIT"] = str(code)
        return GLib.SOURCE_REMOVE

    def start():
        if before:
            try:
                before()
            except Exception as error:
                print(f"mk-verify: setup failed: {error}", file=sys.stderr, flush=True)
        GLib.timeout_add(delay, shoot)
        return GLib.SOURCE_REMOVE

    GLib.timeout_add(300, start)
