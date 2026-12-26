"""MK Settings › Island: the sets of quick actions are added, changed, put in order and deleted, live in the engine's keys."""
import shutil
import subprocess

from harness import REPO, check, run, spin

from gi.repository import Adw, Gio

from mkcommon import apply
from mkcommon.paths import DATA_HOME
from mkworkstation import center_pages as pages
from mkworkstation.island_page import IslandPage, command_dialog, command_parts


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
    page = IslandPage(window, pages.engine_settings())
    window.toast.set_child(page.widget)
    window.present()
    spin(400)

    def now():
        return dict(page.sets())

    check("four sets, six actions each", list(now()) == ["Work", "Study", "Chill", "Custom"] and len(page.rows) == 6)
    check("a full set takes no more", not page.add_button.get_sensitive())
    first = now()["Work"]
    page.move(0, 1)
    check("one goes down", now()["Work"][:2] == [first[1], first[0]], now()["Work"])
    page.change(lambda ids: ids.pop())
    check("one goes out", len(now()["Work"]) == 5 and len(page.rows) == 5 and page.add_button.get_sensitive())
    page.change(lambda ids: ids.append("command:Build|make -j 'all it'"))
    check("a command of your own", page.rows[-1].get_title() == "Build" and "all it" in page.rows[-1].get_subtitle(),
          page.rows[-1].get_subtitle())
    check("its parts", command_parts("command:|htop -d 5") == ("htop", "htop -d 5") and command_parts("command:x|") is None)
    page.new_set("Exams & tests")
    check("a new set is the one in use", page.settings.get_string("island-profile") == "Exams & tests" and len(page.rows) == 3)
    page.new_set("Work")
    check("no name twice", list(now()).count("Work") == 1 and "already" in window.said)
    page.rename_to("Exams")
    check("a new name", list(now())[-1] == "Exams" and page.settings.get_string("island-profile") == "Exams")
    page.delete_set()
    check("deleted", "Exams" not in now() and page.settings.get_string("island-profile") == "Custom")
    page.tabs.get_first_child().set_active(True)
    spin(100)
    check("another set", page.settings.get_string("island-profile") == "Work" and len(page.rows) == 6)
    got = []
    dialog = command_dialog(window, lambda name, line: got.append((name, line)), "A|B", "echo 'open")
    check("a quote that isn't closed can't be saved", not dialog.get_response_enabled("ok"))
    dialog.emit("response", "ok")
    check("no | in a name", got == [("A B", "echo 'open")], got)
    dialog.force_close()
    Gio.Settings.sync()


run(Adw.Application(application_id="io.github.mehulk.Test"), test)
