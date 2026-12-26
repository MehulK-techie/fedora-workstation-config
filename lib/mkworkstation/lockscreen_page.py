"""MK Settings › Lock Screen: the Sonoma lock screen's background, clock, password field and unlock, beside a live
preview. It writes the suite's own keys (org.gnome.shell.extensions.wack-sonoma-lockscreen); the lock screen
follows, the next time it shows at the latest."""
import getpass
import subprocess
import threading
from datetime import datetime
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("Pango", "1.0")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk, Pango  # noqa: E402

from .studio import (COLOUR, IMAGE_TYPES, SUITE, SUITE_SCHEMA, VIDEO, avatar_path, colour_row, combo_row,  # noqa: E402
                     desktop_picture, file_row, missing, scale_row, scaled, settings_for, side_by_side, switch_row)

W, H = 400, 250                          # 16:10
SCALE = W / 1920                         # against a 1920 px wide screen
VIDEO_TYPES = ["video/mp4", "video/webm", "video/x-matroska", "video/quicktime", "image/gif"]
# the same as extension.js's CLOCK_FONTS and wackClock.js's CLOCK_WEIGHTS
FONTS = {"rounded": '"SF Pro Rounded", "Inter Display", Inter, Cantarell, sans-serif',
         "display": '"SF Pro Display", "Inter Display", Inter, Cantarell, sans-serif',
         "serif": '"New York", "Noto Serif Display", "Noto Serif", "DejaVu Serif", serif'}
WEIGHTS = {"thin": 200, "light": 300, "regular": 400, "medium": 500, "semibold": 600, "bold": 700, "heavy": 800}
DATES = {"full": "%A, %B {day}", "short": "%a, %b {day}", "numeric": "%x", "iso": "%Y-%m-%d"}
UNLOCKS = [("crossfade", "Crossfade"), ("slow-stop", "Slow stop, then slide away"), ("zoom", "Zoom"), ("none", "None")]


def background(s):
    """What's behind the clock: (path or None, does it move?). The same order as the lock screen's."""
    def there(key):
        path = Path(s.get_string(key)).expanduser() if s.get_string(key) else None
        return str(path) if path and path.is_file() else None
    same = s.get_boolean("wallpaper-sync-mode")
    if s.get_boolean("live-enabled"):
        video = (same and there("desktop-wallpaper-path")) or there("background-video-path")
        if video:
            return video, bool(VIDEO.search(video))
    return (None if same else there("lockscreen-wallpaper-path")) or desktop_picture(), False


def sign_in(user=None):
    """How this computer can recognise you, besides the password: a set of "face" and "finger". It runs programs:
    never on the main thread."""
    found = set()
    if Path("/run/mk-face.sock").exists():
        found.add("face")
    try:
        out = subprocess.run(["fprintd-list", user or getpass.getuser()], capture_output=True, text=True, timeout=6, env={"LC_ALL": "C", "PATH": "/usr/bin:/bin"})
        if " - #" in out.stdout:
            found.add("finger")
    except (OSError, subprocess.TimeoutExpired):
        pass
    return found


def biometric_text(found):
    return {frozenset({"finger"}): "Touch the fingerprint reader", frozenset({"face"}): "Look at the camera",
            frozenset({"face", "finger"}): "Look at the camera or touch the reader"}.get(frozenset(found), "")


class LockPreview(Gtk.Box):
    """The lock screen, small: its background with your blur, dimming and vignette; the clock, or the password
    field (which one is a switch under it). The desktop is under it all, for the unlock."""
    serial = 0

    def __init__(self, s):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=10, halign=Gtk.Align.CENTER)
        LockPreview.serial += 1
        self.id = i = f"mklock{LockPreview.serial}"
        self.s = s
        self.path = self.stream = None
        self.found = set()
        self.idle = self.tick = self.replay = 0
        screen = Gtk.Overlay(width_request=W, height_request=H, css_classes=[f"{i}-screen"])
        screen.set_overflow(Gtk.Overflow.HIDDEN)
        self.desktop = Gtk.Picture(content_fit=Gtk.ContentFit.COVER, can_shrink=True)
        screen.set_child(Gtk.Box(width_request=W, height_request=H))
        screen.add_overlay(self.desktop)
        self.lock = Gtk.Overlay()
        self.lock.set_overflow(Gtk.Overflow.HIDDEN)
        screen.add_overlay(self.lock)
        self.picture = Gtk.Picture(content_fit=Gtk.ContentFit.COVER, can_shrink=True, css_classes=[f"{i}-picture"])
        self.lock.set_child(self.picture)
        self.lock.add_overlay(Gtk.Box(css_classes=[f"{i}-dim"]))
        self.lock.add_overlay(Gtk.Box(css_classes=[f"{i}-vignette"]))

        self.clock = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, valign=Gtk.Align.START, halign=Gtk.Align.CENTER)
        self.date = Gtk.Label(css_classes=[f"{i}-date"])
        self.time = Gtk.Label(css_classes=[f"{i}-time"])
        self.tagline = Gtk.Label(css_classes=[f"{i}-tagline"])
        self.pill = Gtk.Label(label="82 %  ·  21°C", halign=Gtk.Align.CENTER, css_classes=[f"{i}-pill"])
        for w in (self.date, self.time, self.tagline, self.pill):
            self.clock.append(w)
        self.lock.add_overlay(self.clock)

        self.sign = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, valign=Gtk.Align.CENTER, halign=Gtk.Align.CENTER, spacing=8)
        self.greeting = Gtk.Label(css_classes=[f"{i}-tagline"])
        self.avatar = Gtk.Image(halign=Gtk.Align.CENTER, pixel_size=44, css_classes=[f"{i}-avatar"])
        self.avatar.set_overflow(Gtk.Overflow.HIDDEN)
        face = avatar_path()
        tex = scaled(face, 88) if face else None
        if tex:
            self.avatar.set_from_paintable(tex)
        else:
            self.avatar.set_from_icon_name("avatar-default-symbolic")
        field = Gtk.Label(label="Password", xalign=0, width_request=120, css_classes=[f"{i}-field"])
        self.line = Gtk.Label(css_classes=[f"{i}-line"])
        for w in (self.greeting, self.avatar, field, self.line):
            self.sign.append(w)
        self.lock.add_overlay(self.sign)
        self.append(screen)

        pick = Gtk.Box(css_classes=["linked"], halign=Gtk.Align.CENTER)
        self.show_clock = Gtk.ToggleButton(label="Clock", active=True)
        self.show_sign = Gtk.ToggleButton(label="Password", group=self.show_clock)
        pick.append(self.show_clock)
        pick.append(self.show_sign)
        self.show_sign.connect("toggled", lambda *_: self.sync())
        self.append(pick)

        self.css = Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), self.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        target = Adw.CallbackAnimationTarget.new(self._unlock_step)
        self.unlock = Adw.TimedAnimation(widget=self, value_from=0, value_to=1, duration=300, target=target, easing=Adw.Easing.EASE_OUT_CUBIC)
        self.unlock.connect("done", lambda *_: self._later(700, self._locked_again))
        s.connect("changed", lambda _s, key: self._changed(key))
        # a video and a clock only while someone looks
        self.connect("map", lambda *_: self._shown())
        self.connect("unmap", lambda *_: self._hidden())
        self.sync()

    # ---- following
    def _changed(self, key):
        if key in ("animation-duration", "unlock-animation"):
            self._later(450, self.play_unlock)               # (once the slider rests)
        if not self.idle:
            self.idle = GLib.idle_add(self._idle_sync)

    def _idle_sync(self):
        self.idle = 0
        self.sync()
        return GLib.SOURCE_REMOVE

    def _later(self, ms, do):
        if self.replay:
            GLib.source_remove(self.replay)

        def fire():
            self.replay = 0
            do()
            return GLib.SOURCE_REMOVE
        self.replay = GLib.timeout_add(ms, fire)

    def _shown(self):
        self.sync()
        if self.stream:
            self.stream.play()
        if not self.tick:
            self.tick = GLib.timeout_add_seconds(15, lambda: (self.sync(), GLib.SOURCE_CONTINUE)[1])

    def _hidden(self):
        if self.stream:
            self.stream.pause()
        if self.tick:
            GLib.source_remove(self.tick)
            self.tick = 0

    # ---- the unlock, at its real length
    def play_unlock(self):
        self.unlock.set_duration(self.s.get_int("animation-duration") if self.s.get_string("unlock-animation") != "none" else 0)
        self.unlock.play()

    def _unlock_step(self, value):
        self.lock.set_opacity(1 - value)
        slide = self.s.get_string("unlock-animation") == "slow-stop"
        self.lock.set_margin_bottom(round(H * value) if slide else 0)

    def _locked_again(self):
        self.lock.set_opacity(1)
        self.lock.set_margin_bottom(0)

    # ---- what it shows
    def _media(self):
        path, moves = background(self.s)
        if path == self.path:
            return
        self.path = path
        if self.stream:
            self.stream.pause()
            self.stream = None
        if path and moves:
            self.stream = Gtk.MediaFile.new_for_filename(path)
            self.stream.set_muted(True)
            self.stream.set_loop(True)
            if self.get_mapped():
                self.stream.play()
            self.picture.set_paintable(self.stream)
        else:
            self.picture.set_paintable(scaled(path, 900) if path else None)
        desktop = desktop_picture()
        self.desktop.set_paintable(scaled(desktop, 900) if desktop else None)

    def sync(self):
        s, i = self.s, self.id
        self._media()
        signing = self.show_sign.get_active()
        self.clock.set_visible(not signing)
        self.sign.set_visible(signing)
        now = datetime.now()
        fmt = s.get_string("clock-format")
        if fmt == "system":
            fmt = Gio.Settings(schema_id="org.gnome.desktop.interface").get_string("clock-format")
        self.time.set_label(now.strftime("%I:%M").lstrip("0") if fmt == "12h" else now.strftime("%H:%M"))
        self.date.set_label(now.strftime(DATES.get(s.get_string("lock-date-format"), DATES["full"]).replace("{day}", str(now.day))))
        self.tagline.set_label(s.get_string("lock-tagline").strip() or s.get_string("cupertino-lockscreen-message-text").strip() or "MK Workstation")
        self.pill.set_visible(s.get_boolean("lock-status-pill"))
        greeting = s.get_string("lock-greeting").strip()
        self.greeting.set_label(greeting)
        self.greeting.set_visible(bool(greeting))
        self.avatar.set_visible(s.get_boolean("show-avatar"))
        text = biometric_text(self.found) if s.get_boolean("lock-biometric-line") else ""
        self.line.set_label(text)
        self.line.set_visible(bool(text))

        def colour(key, default):
            value = s.get_string(key)
            return value if value and COLOUR.match(value) else default
        style = s.get_string("clock-style")
        family = FONTS.get(style, FONTS["rounded"])
        if style == "custom" and s.get_string("clock-font"):
            name = (Pango.FontDescription.from_string(s.get_string("clock-font")).get_family() or "").replace('"', "")
            family = f'"{name}"' if name else family
        size = s.get_int("lock-clock-size") * SCALE
        # (the time's middle at 42 % of the height, or a tenth of the way down: clockLayoutManager.js)
        top = H * 0.42 - 25 * SCALE - size * 0.62 if s.get_string("lock-clock-placement") == "center" else H * 0.09
        self.clock.set_margin_top(max(0, round(top + s.get_int("clock-offset") * SCALE)))
        glow = s.get_int("lock-clock-glow")
        shadow = f"text-shadow: 0 {glow / 60:.1f}px {1 + glow * 0.06:.1f}px rgba(0,0,0,{0.2 + glow / 160:.2f});" if glow else ""
        blur = s.get_int("background-video-blur-radius")
        if signing:
            blur = max(blur, s.get_int("prompt-blur-radius") if self.stream else 50)
        self.css.load_from_string(f"""
            .{i}-screen {{ border-radius: 14px; background-color: #14161c; }}
            .{i}-picture {{ filter: blur({blur * SCALE:.1f}px); }}
            .{i}-dim {{ background-color: rgba(12, 14, 20, {s.get_int('dim-opacity') / 100:.2f}); }}
            .{i}-vignette {{ opacity: {s.get_int('lock-vignette') / 100:.2f};
                background-image: radial-gradient(farthest-corner, transparent 25%, rgba(0,0,0,0.22) 55%, rgba(0,0,0,0.68) 81%, black); }}
            .{i}-time {{ font-family: {family}; font-weight: {WEIGHTS.get(s.get_string('clock-weight'), 700)}; font-size: {size:.1f}px;
                letter-spacing: {-2 * SCALE:.2f}px; line-height: 1.0; color: {colour('clock-color', 'rgba(255,255,255,0.85)')}; {shadow} }}
            .{i}-date {{ font-size: {30 * SCALE:.1f}px; font-weight: 600; color: {colour('date-color', 'rgba(255,255,255,0.65)')}; }}
            .{i}-tagline {{ font-size: 7px; font-weight: 600; color: rgba(255,255,255,0.82); }}
            .{i}-pill {{ font-size: 6px; font-weight: 600; color: white; background-color: rgba(255,255,255,0.14);
                border-radius: 99px; padding: 1px 6px; margin-top: 3px; }}
            image.{i}-avatar {{ border-radius: 99px; color: white; background-color: rgba(236,236,236,0.18); }}
            .{i}-field {{ font-size: 8px; color: rgba(255,255,255,0.62); background-color: rgba(28,31,40,0.54);
                border: 1px solid rgba(255,255,255,0.46); border-radius: 99px; padding: 4px 11px; }}
            .{i}-line {{ font-size: 7px; font-weight: 500; color: rgba(255,255,255,0.66); }}
        """)


class LockScreenPage:
    def __init__(self, window):
        page = Adw.PreferencesPage()
        self.s = s = settings_for(SUITE, SUITE_SCHEMA)
        if not s or "lock-vignette" not in s.props.settings_schema.list_keys():
            self.widget = missing(page, "MehulK Workstation &amp; Sonoma Suite")
            return
        px, percent = (lambda v: f"{round(v)} px"), (lambda v: f"{round(v)} %")

        # ---- behind the clock
        back = Adw.PreferencesGroup(title="Background")
        row = Adw.ActionRow(title="Show", subtitle="The video is closed whenever the screen is off or the computer sleeps")
        box = Gtk.Box(css_classes=["linked"], valign=Gtk.Align.CENTER)
        self.video, self.still = Gtk.ToggleButton(label="Live video"), Gtk.ToggleButton(label="Still picture")
        self.still.set_group(self.video)
        s.bind("live-enabled", self.video, "active", Gio.SettingsBindFlags.DEFAULT)
        self.still.set_active(not s.get_boolean("live-enabled"))
        box.append(self.video)
        box.append(self.still)
        row.add_suffix(box)
        back.add(row)
        back.add(switch_row(s, "wallpaper-sync-mode", "Same as the desktop", "The desktop's own wallpaper"))
        self.video_file = file_row(window, s, "background-video-path", "Video", VIDEO_TYPES, "None: the still picture shows",
                                   GLib.UserDirectory.DIRECTORY_VIDEOS)
        self.still_file = file_row(window, s, "lockscreen-wallpaper-path", "Still picture", [t for t in IMAGE_TYPES if "svg" not in t],
                                   "The desktop's wallpaper", GLib.UserDirectory.DIRECTORY_PICTURES)
        back.add(self.video_file)
        back.add(self.still_file)
        back.add(scale_row(s, "background-video-blur-radius", "Blur", 0, 100, 1, lambda v: "Off" if v < 0.5 else px(v)))
        back.add(scale_row(s, "dim-opacity", "Dimming", 0, 85, 1, percent))
        back.add(scale_row(s, "lock-vignette", "Vignette", 0, 80, 1, percent, subtitle="Darker towards the corners"))
        sound = switch_row(s, "lockscreen-audio-enabled", "Video sound")
        level = scale_row(s, "lockscreen-audio-volume", "Volume", 0, 100, 1, percent, "pct")
        s.bind("lockscreen-audio-enabled", level, "sensitive", Gio.SettingsBindFlags.GET)
        back.add(sound)
        back.add(level)
        page.add(back)

        def sources(*_):
            live, same = s.get_boolean("live-enabled"), s.get_boolean("wallpaper-sync-mode")
            for w in (self.video_file, sound, level):
                w.set_visible(live)
            self.still_file.set_sensitive(not same)
            self.still_file.set_title("Still picture until it plays" if live else "Still picture")
        for key in ("live-enabled", "wallpaper-sync-mode"):
            s.connect(f"changed::{key}", sources)
        sources()

        # ---- the clock
        clock = Adw.PreferencesGroup(title="Clock")
        clock.add(combo_row(s, "clock-style", "Typeface", [("rounded", "Rounded"), ("display", "Display"), ("serif", "Serif"), ("custom", "One of yours")]))
        self.font = Adw.ActionRow(title="Your typeface")
        font = Gtk.FontDialogButton(dialog=Gtk.FontDialog(title="Clock typeface"), level=Gtk.FontLevel.FAMILY, use_font=True, valign=Gtk.Align.CENTER)
        if s.get_string("clock-font"):
            font.set_font_desc(Pango.FontDescription.from_string(s.get_string("clock-font")))
        font.connect("notify::font-desc", lambda b, _p: b.get_font_desc() and s.set_string("clock-font", b.get_font_desc().to_string()))
        self.font.add_suffix(font)
        s.connect("changed::clock-style", lambda *_: self.font.set_visible(s.get_string("clock-style") == "custom"))
        self.font.set_visible(s.get_string("clock-style") == "custom")
        clock.add(self.font)
        clock.add(combo_row(s, "clock-weight", "Weight", [(w, w.capitalize()) for w in WEIGHTS]))
        clock.add(scale_row(s, "lock-clock-size", "Size", 64, 200, 1, px))
        clock.add(combo_row(s, "lock-clock-placement", "Place", [("top", "Near the top"), ("center", "In the middle")]))
        clock.add(scale_row(s, "clock-offset", "Move up or down", -200, 200, 5, lambda v: f"{round(v):+d} px" if round(v) else "0"))
        clock.add(combo_row(s, "clock-format", "Hours", [("system", "As in GNOME's settings"), ("12h", "12-hour"), ("24h", "24-hour")]))
        clock.add(combo_row(s, "lock-date-format", "Date", [("full", "Monday, November 9"), ("short", "Mon, Nov 9"),
                                                           ("numeric", "Numeric (your locale)"), ("iso", "2026-11-09")]))
        clock.add(colour_row(s, "clock-color", "Clock colour"))
        clock.add(colour_row(s, "date-color", "Date colour"))
        clock.add(scale_row(s, "lock-clock-glow", "Shadow", 0, 100, 5, percent))
        clock.add(self._entry("lock-tagline", "Line under the clock"))
        page.add(clock)

        # ---- the password field
        sign = Adw.PreferencesGroup(title="Password")
        sign.add(switch_row(s, "show-avatar", "Your picture"))
        self.line = switch_row(s, "lock-biometric-line", "Face and fingerprint line", "Looking at what this computer has…")
        sign.add(self.line)
        sign.add(self._entry("lock-greeting", "Greeting above the field"))
        sign.add(switch_row(s, "wake-to-password", "Straight to the password on waking"))
        page.add(sign)

        # ---- the unlock
        unlock = Adw.PreferencesGroup(title="Unlock")
        unlock.add(combo_row(s, "unlock-animation", "Animation", UNLOCKS))
        length = scale_row(s, "animation-duration", "Length", 120, 900, 10, lambda v: f"{round(v)} ms",
                           subtitle="The picture's fade, the video slowing down and its sound going quiet")
        unlock.add(length)
        s.connect("changed::unlock-animation", lambda *_: length.set_sensitive(s.get_string("unlock-animation") != "none"))
        length.set_sensitive(s.get_string("unlock-animation") != "none")
        page.add(unlock)

        # ---- what else is on it
        extra = Adw.PreferencesGroup(title="Also on it")
        extra.add(switch_row(s, "lock-media-controls", "Now Playing"))
        extra.add(switch_row(s, "lock-status-pill", "Battery and weather"))
        extra.add(switch_row(s, "weather-enabled", "Live weather", "Open-Meteo, for where your connection is; no account"))
        extra.add(switch_row(s, "show-notifications", "Notifications"))
        extra.add(switch_row(s, "compact-notifications", "Compact notifications", "Three at a time, and a count of the rest"))
        extra.add(switch_row(s, "lock-power-button", "Power button"))
        page.add(extra)

        self.preview = LockPreview(s)
        lock = Gtk.Button(label="Lock Now to See It", halign=Gtk.Align.CENTER, css_classes=["pill"], tooltip_text="Your password unlocks it")
        lock.connect("clicked", lambda _b: subprocess.Popen(["loginctl", "lock-session"]))
        again = Gtk.Button(label="Play the Unlock", halign=Gtk.Align.CENTER, css_classes=["pill"])
        again.connect("clicked", lambda _b: self.preview.play_unlock())
        buttons = Gtk.Box(spacing=8, halign=Gtk.Align.CENTER)
        buttons.append(again)
        buttons.append(lock)
        self.widget = side_by_side([self.preview, buttons], page, W)
        threading.Thread(target=lambda: GLib.idle_add(self.found, sign_in()), daemon=True).start()

    def _entry(self, key, title):
        row = Adw.EntryRow(title=title, text=self.s.get_string(key), show_apply_button=True)
        row.connect("apply", lambda e: self.s.set_string(key, e.get_text().strip()))
        return row

    def found(self, ways):
        """What this computer can recognise you by: the line in the preview, or why there's none."""
        text = biometric_text(ways)
        self.line.set_subtitle(f"“{text}”, under the field" if text else
                               "No fingerprint enrolled and no face unlock here, so no line shows")
        self.preview.found = ways
        self.preview.sync()
        return GLib.SOURCE_REMOVE
