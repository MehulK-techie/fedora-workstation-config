"""MK Settings › Shell & Presets › Window border: each control writes the engine's key at once."""
import shutil
import subprocess

from harness import REPO, check, run, spin

from gi.repository import Adw, Gio

from mkcommon import apply
from mkcommon.paths import DATA_HOME
from mkworkstation import center_pages as pages


class Window(Adw.ApplicationWindow):
    def say(self, text):
        print("     ", text)


def test(application):
    if not shutil.which("glib-compile-schemas"):
        print("skip glib-compile-schemas isn't here")
        return
    there = DATA_HOME / "gnome-shell/extensions" / apply.ENGINE_UUID / "schemas"
    there.mkdir(parents=True, exist_ok=True)
    subprocess.run(["glib-compile-schemas", "--strict", f"--targetdir={there}",
                    str(REPO / "extensions" / apply.ENGINE_UUID / "schemas")], check=True)
    window = Window(application=application, default_width=900, default_height=900)
    page = pages.ShellPage(window)
    window.set_content(page.widget)
    window.present()
    spin(400)
    s = page.settings
    check("a quiet hairline is the default", page.border_style.get_selected() == 1 and s.get_int("focus-ring-width") == 1)
    page.border_style.set_selected(2)
    page.border_colour.set_selected(3)
    spin(500)
    check("Soft accent, with a width and opacity that suit it", s.get_string("focus-ring-style") == "accent" and
          s.get_int("focus-ring-width") == 2 and s.get_int("focus-ring-opacity") == 55, s.get_int("focus-ring-opacity"))
    check("the colour", s.get_string("focus-ring-color") == "#5ac8fa", s.get_string("focus-ring-color"))
    page.border_width.scale.set_value(3)
    page.border_opacity.scale.set_value(80)
    spin(500)
    check("the sliders", s.get_int("focus-ring-width") == 3 and s.get_int("focus-ring-opacity") == 80)
    page.border_style.set_selected(0)
    check("Off turns it off", not s.get_boolean("focus-ring") and not page.border_width.get_sensitive())
    Gio.Settings.sync()


run(Adw.Application(application_id="io.github.mehulk.Test"), test)
