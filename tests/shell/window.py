"""A plain GTK window for the shell tests: window.py APP_ID [TITLE [KEYS]]
With KEYS, a file: each key pressed in it is a line there, and each Ctrl+V what the clipboard held ("v text WORDS",
"v picture 640x400")."""
import sys

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Gdk", "4.0")
from gi.repository import Gdk, Gtk  # noqa: E402

app = Gtk.Application(application_id=sys.argv[1], flags=1 << 5)      # (NON_UNIQUE: one per call)


def note(line):
    with open(sys.argv[3], "a") as f:
        f.write(line + "\n")


def pressed(_c, key, _code, state, window):
    if not (key == Gdk.KEY_v and state & Gdk.ModifierType.CONTROL_MASK):
        if not Gdk.keyval_name(key).endswith(("_L", "_R")):       # (Ctrl, Shift alone)
            note(Gdk.keyval_name(key))
        return True
    shift = "V" if state & Gdk.ModifierType.SHIFT_MASK else "v"
    clipboard = window.get_clipboard()
    if clipboard.get_formats().contain_mime_type("image/png"):
        def got(c, res):
            texture = c.read_texture_finish(res)
            note(f"{shift} picture {texture.get_width()}x{texture.get_height()}")
        clipboard.read_texture_async(None, got)
    else:
        clipboard.read_text_async(None, lambda c, res: note(f"{shift} text {c.read_text_finish(res)}"))
    return True


def show(app):
    window = Gtk.ApplicationWindow(application=app, title=sys.argv[2] if len(sys.argv) > 2 else sys.argv[1],
                                   default_width=640, default_height=420)
    window.set_child(Gtk.Label(label=sys.argv[1]))
    if len(sys.argv) > 3:
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", pressed, window)
        window.add_controller(keys)
    window.present()


app.connect("activate", show)
app.run([])
