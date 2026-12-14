"""Screenshot mode for scripts/verify.sh.

Run any MK app with MK_VERIFY_SCREENSHOT=/tmp/mk-verify/<name>.png (and, optionally,
MK_VERIFY_PAGE=<page>, MK_VERIFY_SCHEME=dark|light, MK_VERIFY_DELAY_MS). The app calls
verify.attach(window) after presenting its main window; without the variable that does nothing.

Once the window has settled, the screen as it really looks is captured:
  * on X11 (scripts/verify.sh runs apps under Xvfb with GDK_BACKEND=x11): ImageMagick's
    `import -window XID` grabs the window exactly as the X server shows it
  * elsewhere (a Wayland desktop): GTK renders the window's widgets to the PNG itself
Then the app quits. Nothing here touches the app's data; apps must also skip loading real
user data while MK_VERIFY_SCREENSHOT is set (verify.sh gives them a private HOME anyway).
"""
import os
import shutil
import subprocess
import sys


def requested():
    return os.environ.get("MK_VERIFY_SCREENSHOT") or None


def page():
    return os.environ.get("MK_VERIFY_PAGE") or None


def _xid(window):
    try:
        import gi
        gi.require_version("GdkX11", "4.0")
        from gi.repository import GdkX11
        surface = window.get_surface()
        if isinstance(surface, GdkX11.X11Surface):
            return surface.get_xid()
    except (ImportError, ValueError, AttributeError):
        pass
    return None


def _save_x11(window, path):
    xid = _xid(window)
    if xid is None or not shutil.which("import"):
        return False
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    # Grab the whole screen and crop to the window: `import -window XID` mis-crops GTK's
    # client-side-decorated windows (their shadow margin shifts the grab), while the root
    # window always holds exactly what the X server shows.
    target = os.environ.get("MK_VERIFY_CAPTURE", "root")
    cmd = ["import", "-window", "root" if target == "root" else str(xid), path]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if result.returncode != 0 or os.path.getsize(path) == 0:
        return False
    if target == "root" and shutil.which("convert"):
        # Xvfb has no window manager, so the window sits at 0,0 on a black screen: trim it off.
        subprocess.run(["convert", path, "-bordercolor", "black", "-border", "1",
                        "-trim", "+repage", path], capture_output=True, timeout=30)
    return True


def _save_gtk(window, path):
    import gi
    gi.require_version("Gtk", "4.0")
    from gi.repository import Graphene, Gtk

    width, height = window.get_width(), window.get_height()
    paintable = Gtk.WidgetPaintable.new(window)
    snapshot = Gtk.Snapshot()
    paintable.snapshot(snapshot, width, height)
    node = snapshot.to_node()
    if node is None:
        raise RuntimeError("the window drew nothing")
    texture = window.get_renderer().render_texture(node, Graphene.Rect().init(0, 0, width, height))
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
        if os.environ.get("MK_VERIFY_DEBUG"):
            _dump(window)
        try:
            if not _save_x11(window, path):
                _save_gtk(window, path)
            print(f"mk-verify: saved {path}", flush=True)
        except Exception as error:      # verification must report, never hang
            print(f"mk-verify: screenshot failed: {error}", file=sys.stderr, flush=True)
        (app or window.get_application()).quit()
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


def _dump(window):
    """MK_VERIFY_DEBUG=1: print every widget wider than its window, with its allocation."""
    from gi.repository import Gtk
    limit = window.get_width()

    def walk(widget, depth=0):
        ok, r = widget.compute_bounds(window)
        if ok and r.get_x() + r.get_width() > limit + 1:
            m = widget.measure(Gtk.Orientation.HORIZONTAL, -1)
            print(f"mk-verify: {'  ' * depth}{type(widget).__name__} {widget.get_css_classes()[:3]} "
                  f"x={r.get_x():.0f} w={r.get_width():.0f} min={m[0]} nat={m[1]}", file=sys.stderr)
        child = widget.get_first_child()
        while child is not None:
            walk(child, depth + 1)
            child = child.get_next_sibling()
    print(f"mk-verify: window {window.get_width()}x{window.get_height()}", file=sys.stderr)
    walk(window)

    def stacks(widget):
        if isinstance(widget, Gtk.Stack):
            for child in widget.get_pages():
                m = child.get_child().measure(Gtk.Orientation.HORIZONTAL, -1)
                if m[0] > limit // 2:
                    print(f"mk-verify: stack page {child.get_name()} min={m[0]}", file=sys.stderr)
        child = widget.get_first_child()
        while child is not None:
            stacks(child)
            child = child.get_next_sibling()
    stacks(window)


def auto(app, before=None):
    """For apps without their own attach() call: shoot the first window APP shows.
    Does nothing unless scripts/verify.sh asked for a screenshot."""
    if not requested():
        return
    state = {"done": False}

    def added(_app, window):
        if state["done"]:
            return
        state["done"] = True
        from . import theme
        theme._verify_scheme()
        attach(window, app, before=(lambda: before(window)) if before else None)
    app.connect("window-added", added)
