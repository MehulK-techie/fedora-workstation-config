"""A plain GTK window for the shell tests: window.py APP_ID [TITLE]"""
import sys

import gi

gi.require_version("Gtk", "4.0")
from gi.repository import Gtk  # noqa: E402

app = Gtk.Application(application_id=sys.argv[1], flags=1 << 5)      # (NON_UNIQUE: one per call)


def show(app):
    window = Gtk.ApplicationWindow(application=app, title=sys.argv[2] if len(sys.argv) > 2 else sys.argv[1],
                                   default_width=640, default_height=420)
    window.set_child(Gtk.Label(label=sys.argv[1]))
    window.present()


app.connect("activate", show)
app.run([])
