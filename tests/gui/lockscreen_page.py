"""MK Settings › Lock Screen: one lock screen, its choices written to the suite's keys and shown in the preview at once."""
import shutil
import subprocess

from harness import REPO, check, run, spin

from gi.repository import Adw

from mkcommon.paths import DATA_HOME
from mkworkstation import lockscreen_page as L
from mkworkstation.studio import SUITE, SUITE_SCHEMA, settings_for

CLIP = REPO / "tests/shell/clip.webm"
PICTURE = REPO / "assets/wallpapers/bauhaus-obsidian-topo.jpg"


def test(application):
    if not shutil.which("glib-compile-schemas"):
        print("skip glib-compile-schemas isn't here")
        return
    there = DATA_HOME / "gnome-shell/extensions" / SUITE / "schemas"
    there.mkdir(parents=True, exist_ok=True)
    subprocess.run(["glib-compile-schemas", "--strict", f"--targetdir={there}", str(REPO / "extensions" / SUITE / "schemas")], check=True)
    s = settings_for(SUITE, SUITE_SCHEMA)
    check("the other layouts and typefaces are gone", "lock-clock-layout" not in s.props.settings_schema.list_keys()
          and "digital" not in str(s.props.settings_schema.get_key("clock-style").get_range()))
    window = Adw.ApplicationWindow(application=application, default_width=1100, default_height=900)
    page = L.LockScreenPage(window)
    window.set_content(page.widget)
    window.present()
    spin(400)
    see = page.preview
    check("no video chosen: the still picture", L.background(s) == (L.desktop_picture(), False))
    s.set_string("background-video-path", str(CLIP))
    spin(300)
    check("the video plays in the preview", see.path == str(CLIP) and see.stream is not None)
    page.still.set_active(True)
    s.set_string("lockscreen-wallpaper-path", str(PICTURE))
    spin(300)
    check("still picture instead", not s.get_boolean("live-enabled") and see.path == str(PICTURE) and see.stream is None)
    check("only what a still picture needs", not page.video_file.get_visible() and page.still_file.get_sensitive())
    s.set_boolean("wallpaper-sync-mode", True)
    spin(200)
    check("the same as the desktop", see.path == L.desktop_picture() and not page.still_file.get_sensitive())
    s.set_boolean("wallpaper-sync-mode", False)
    top = see.clock.get_margin_top()
    s.set_string("lock-clock-placement", "center")
    s.set_string("clock-format", "24h")
    s.set_int("lock-vignette", 70)
    s.set_int("background-video-blur-radius", 40)
    s.set_string("clock-style", "serif")
    s.set_string("clock-weight", "thin")
    spin(300)
    css = see.css.to_string()
    check("place", see.clock.get_margin_top() > top + 30, see.clock.get_margin_top())
    check("vignette and blur", ("opacity: 0.7" in css or "opacity: 0.69" in css) and "blur(8.3" in css, css[:700])
    check("typeface and weight", "New York" in css and "font-weight: 200" in css)
    see.show_sign.set_active(True)
    page.found(set())
    check("no reader: no line, and it says why", not see.line.get_visible() and "No fingerprint" in page.line.get_subtitle())
    page.found({"finger"})
    check("a reader: its line", see.line.get_visible() and see.line.get_label() == "Touch the fingerprint reader")
    s.set_boolean("lock-biometric-line", False)
    s.set_boolean("show-avatar", False)
    spin(200)
    check("both can go", not see.line.get_visible() and not see.avatar.get_visible())
    s.set_int("animation-duration", 200)
    s.set_string("unlock-animation", "crossfade")
    see.play_unlock()
    lowest = []
    spin(900, lambda: lowest.append(see.lock.get_opacity()) or min(lowest) < 0.05)
    check("the unlock plays at its length", see.unlock.get_duration() == 200 and min(lowest) < 0.6, min(lowest))
    spin(1200, lambda: see.lock.get_opacity() == 1 and not see.replay)
    check("and it's locked again", see.lock.get_opacity() == 1)
    window.close()


run(Adw.Application(application_id="io.github.mehulk.Test"), test)
