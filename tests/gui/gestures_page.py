"""MK Settings › Touchpad Gestures: presets, one gesture at a time, a shortcut and a command, live in the engine's keys."""
import shutil
import subprocess

from harness import REPO, check, run, spin

from gi.repository import Adw, Gio

from mkcommon import apply
from mkcommon.paths import DATA_HOME
from mkworkstation import center_pages as pages, gestures as G
from mkworkstation.gestures_page import GesturesPage


class Window(Adw.ApplicationWindow):
    def say(self, text):
        self.said = text


def test(application):
    if not shutil.which("glib-compile-schemas"):
        print("skip glib-compile-schemas isn't here")
        return
    there = DATA_HOME / "gnome-shell/extensions" / apply.ENGINE_UUID / "schemas"
    there.mkdir(parents=True, exist_ok=True)
    subprocess.run(["glib-compile-schemas", "--strict", f"--targetdir={there}",
                    str(REPO / "extensions" / apply.ENGINE_UUID / "schemas")], check=True)
    window = Window(application=application, default_width=900, default_height=900)
    window.toast = Adw.ToastOverlay()
    window.set_content(window.toast)
    settings = pages.engine_settings()
    page = GesturesPage(window, settings)
    window.toast.set_child(page.widget)
    window.present()
    spin(300)
    names = [name for _id, name in G.ACTIONS]
    up = page.rows[(3, "up")]
    check("MK's preset to start with", page.buttons["mk"].get_active() and up.get_selected() == names.index("Overview"))
    page.buttons["mac"].set_active(True)
    check("macOS in one click", G.current(settings) == "mac" and settings.get_string("gesture-4-in") == "appGrid")
    check("the rows follow", page.rows[(4, "in")].get_selected() == names.index("App grid"))
    up.set_selected(names.index("Dynamic Island"))
    check("one of your own", settings.get_string("gesture-3-up") == "island")
    check("no preset is lit then", not any(b.get_active() for b in page.buttons.values()))
    down = page.rows[(3, "down")]
    before = settings.get_string("gesture-3-down")
    down.set_selected(len(names))
    check("a shortcut asks first", settings.get_string("gesture-3-down") == before and page.ask.get_title() == "A shortcut")
    page.ask.accel = "<Control><Alt>t"
    page.ask._finish("replace")
    check("the shortcut", settings.get_string("gesture-3-down") == "keys:<Control><Alt>t")
    check("shown by its keys", down.get_selected_item().get_string() == "Ctrl+Alt+T", down.get_selected_item().get_string())
    down.set_selected(len(names) + 1)
    page.ask.emit("response", "cancel")
    check("a cancelled command changes nothing", settings.get_string("gesture-3-down") == "keys:<Control><Alt>t")
    page.ask.force_close()
    settings.set_string("gesture-3-down", "command:Build|make all")
    check("a command", down.get_selected_item().get_string() == "Build" and down.get_subtitle() == "make all")
    page.buttons["mk"].set_active(True)
    check("and back", G.current(settings) == "mk" and down.get_selected() == names.index("Show desktop"))
    settings.set_boolean("gesture-natural-horizontal", False)
    check("turned round is not the preset", G.current(settings) is None)
    if page.shell:
        page.shell.set_strv("enabled-extensions", [G.OTHER, "mine@example.org"])
        spin(50)
        check("says so while the other extension runs", page.banner.get_revealed())
        page.take_over()
        spin(50)
        check("and takes over", not page.banner.get_revealed() and page.shell.get_strv("enabled-extensions") == ["mine@example.org"])
    Gio.Settings.sync()


run(Adw.Application(application_id="io.github.mehulk.Test"), test)
