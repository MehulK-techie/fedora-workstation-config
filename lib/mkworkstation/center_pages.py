"""MK Control Center's newer pages: Dashboard, Shell & Presets, Modules, Audio & DSP and
System Health (bin/mk-center builds the window; the older pages are in bin/mk-center and
studio.py). Every page reads hardware through mkcommon.hardware, writes choices through
mkcommon.config (validated) and pushes them live with mkcommon.apply.
"""
import shutil
import subprocess
import threading
import time
from datetime import datetime

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk  # noqa: E402

from mkcommon import apply, config, hardware  # noqa: E402
from mkcommon import widgets as W  # noqa: E402

PROFILES = [("power-saver", "Quiet", "Blue LED · cool and silent, longest battery"),
            ("balanced", "Balanced", "White LED · the everyday default"),
            ("performance", "Performance", "Red LED · full speed, fans up")]

MODULES = [
    ("topBar", "Top bar", "Glass islands, the active app, the clock, the battery pill"),
    ("dock", "Dock", "Magnifying dock with intellihide"),
    ("quickSettings", "Quick Settings", "The bento grid and its glass"),
    ("dynamicIsland", "Dynamic Island", "Volume, brightness, power and track notices in the clock"),
    ("nowPlaying", "Now playing", "The song and its buttons beside the time"),
    ("overviewBlur", "Overview wallpaper", "The wallpaper, blurred and dimmed, behind the Overview"),
    ("brightnessSync", "Brightness sync", "The brightness slider follows changes made outside the shell"),
    ("calendar", "Calendar", "Glass calendar cards and day reminders"),
    ("notificationCentre", "Notification centre", "Grouped notifications"),
    ("presetMenu", "Preset menu", "The top-bar pill that switches presets"),
    ("snapLayouts", "Snap layouts", "Super+Z layouts, Snap Assist, Super+Left/Right"),
    ("windowAnimations", "Window animations", "A little spring when windows open and close"),
    ("genie", "Minimize glide", "Windows glide into the dock"),
    ("workspaceFlow", "Workspace glide", "Workspace switches with depth"),
    ("appSwitcher", "App switcher", "Super+Tab"),
    ("commandPalette", "Command palette", "Super+Space: windows, actions, math"),
    ("focusRing", "Window border", "A border around the window you work in; its look is under Shell &amp; Presets"),
    ("showDesktop", "Show desktop", "Super+D per workspace"),
    ("colorPicker", "Colour picker", "The eyedropper in the top bar"),
    ("glassControls", "Glass controls", "Frost and tint for the shell's glass"),
    ("deepFocus", "Deep Focus", "Super+Alt+F: DND, quiet dock, paused wallpaper"),
    ("wallpaperShuffle", "Wallpaper shuffle", "Super+W picks one, Super+Shift+W shows the next"),
    ("liveWallpaper", "Live wallpaper", "A video as the desktop (when the lock screen suite isn't playing it)"),
    ("touchpadGestures", "Touchpad gestures", "3 and 4 fingers; what they do is under Touchpad Gestures"),
    ("snip", "Area screenshots", "Fresh selection, taken on release"),
    ("screenshotActions", "Screenshot actions", "Annotate, OCR, Open Folder on the notification"),
    ("mediaKeys", "Media keys", "One press, one skip"),
    ("dbusBridge", "D-Bus bridge", "Lets MK's apps talk to the shell (Focus Timer, Spidey)"),
]

PRESET_CARDS = [("mac-glass", "MacGlass", "Floating translucent pills, a springy magnifying dock, warm glass"),
                ("hypr-minimal", "HyprMinimal", "An ultra-slim sharp bar, minimal telemetry, crisp workspace dots"),
                ("fedora-clean", "FedoraClean", "GNOME's own proportions, solid and calm, with MK's polish")]


def greeting(now=None):
    hour = (now or datetime.now()).hour
    return ("Good night" if hour < 5 else "Good morning" if hour < 12 else
            "Good afternoon" if hour < 17 else "Good evening" if hour < 22 else "Good night")


def _page(title, subtitle, *children, width=W.READING_WIDTH):
    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16, margin_top=24, margin_bottom=32,
                  margin_start=24, margin_end=24)
    box.append(W.page_header(title, subtitle))
    for c in children:
        box.append(c)
    return W.scrolled(W.clamp(box, width)), box


def engine_settings():
    try:
        return apply._settings()
    except Exception:
        return None


def push_engine(window):
    """config.json -> the engine now; a toast when the engine isn't installed."""
    try:
        apply.apply_engine()
        return True
    except Exception as error:
        window.say(f"Saved; it applies after the next sync ({error})")
        return False


# ── Dashboard ──────────────────────────────────────────────────────────────
class Dashboard:
    REFRESH_S = 2

    def __init__(self, window):
        self.window = window
        self._timer = 0
        model = hardware.model_name()
        hero = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, css_classes=["mk-hero"])
        self.hello = W.label(greeting(), ["mk-display"])
        hero.append(self.hello)
        row = Gtk.Box(spacing=8)
        row.append(W.label(model, ["mk-muted"]))
        self.preset_pill = W.pill(dict((p[0], p[1]) for p in PRESET_CARDS).get(config.get("preset"), "MacGlass"), "accent")
        row.append(self.preset_pill)
        hero.append(row)

        tiles = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=4, min_children_per_line=1,
                            column_spacing=12, row_spacing=12, homogeneous=True)
        self.cpu_tile, self.set_cpu = W.stat_tile("Processor", "cpu-symbolic" if Gtk.IconTheme.get_for_display(
            window.get_display()).has_icon("cpu-symbolic") else "computer-symbolic")
        self.gpu_tile, self.set_gpu = W.stat_tile("Discrete GPU", "video-display-symbolic")
        self.igpu_tile, self.set_igpu = W.stat_tile("Integrated GPU", "video-display-symbolic")
        self.mem_tile, self.set_mem = W.stat_tile("Memory", "drive-harddisk-solidstate-symbolic")
        for t in (self.cpu_tile, self.gpu_tile, self.igpu_tile, self.mem_tile):
            tiles.append(t)

        # power: LED + the three modes as one linked group
        power = W.card()
        top = Gtk.Box(spacing=10)
        self.led = W.led("balanced")
        top.append(self.led)
        top.append(W.label("Power mode", ["mk-heading"], hexpand=True))
        self.boot_note = W.label("", ["mk-caption"])
        top.append(self.boot_note)
        power.append(top)
        modes = Gtk.Box(css_classes=["linked", "mk-segmented"], homogeneous=True)
        self.mode_buttons = {}
        first = None
        for pid, name, tip in PROFILES:
            b = Gtk.ToggleButton(label=name, tooltip_text=tip, group=first)
            first = first or b
            b.connect("toggled", self._mode_toggled, pid)
            self.mode_buttons[pid] = b
            modes.append(b)
        power.append(modes)
        self.power_hint = W.label("", ["mk-caption"], wrap=True)
        power.append(self.power_hint)

        # battery: level, the state pill, conservation
        battery = W.card()
        top = Gtk.Box(spacing=10)
        top.append(Gtk.Image(icon_name="battery-good-symbolic"))
        top.append(W.label("Battery", ["mk-heading"], hexpand=True))
        self.batt_pill = W.pill("–")
        top.append(self.batt_pill)
        battery.append(top)
        self.batt_value = W.label("–", ["mk-stat-value"])
        battery.append(self.batt_value)
        self.batt_bar = Gtk.LevelBar(min_value=0, max_value=100, css_classes=["mk-meter"])
        battery.append(self.batt_bar)
        crow = Gtk.Box(spacing=10, margin_top=4)
        cl = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True)
        cl.append(W.label("Conservation mode", ["mk-body"]))
        cl.append(W.label("Charging stops around 80 % to protect the battery on long desk days", ["mk-caption"], wrap=True))
        crow.append(cl)
        self.cons_switch = Gtk.Switch(valign=Gtk.Align.CENTER)
        self._cons_handler = self.cons_switch.connect("notify::active", self._conservation_toggled)
        crow.append(self.cons_switch)
        self.cons_row = crow
        battery.append(crow)

        # side by side when there's room, stacked when not
        pair = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=2, min_children_per_line=1,
                           column_spacing=12, row_spacing=12, homogeneous=True)
        for c in (power, battery):
            c.set_valign(Gtk.Align.FILL)
            pair.append(c)
        self._pair = pair
        self.widget, box = _page("Dashboard", None, hero, W.section("Live"), tiles, W.section("Power"), pair, width=1040)
        # (the page's own header would repeat the hero: drop it)
        box.remove(box.get_first_child())
        self.box = box
        self.refresh()

    # a narrow window: one column
    def set_narrow(self, narrow):
        self._pair.set_max_children_per_line(1 if narrow else 2)

    def start(self):
        if not self._timer:
            self._timer = GLib.timeout_add_seconds(self.REFRESH_S, self._tick)
        self.refresh()

    def stop(self):
        if self._timer:
            GLib.source_remove(self._timer)
            self._timer = 0

    def _tick(self):
        if not self.window.get_mapped():
            self._timer = 0
            return GLib.SOURCE_REMOVE
        self.refresh()
        return GLib.SOURCE_CONTINUE

    def refresh(self):
        self.hello.set_label(greeting())
        cpu = hardware.cpu_percent()
        temp = hardware.cpu_temp()
        self.set_cpu(f"{cpu:.0f} %" if cpu is not None else "…", f"{temp:.0f} °C" if temp is not None else "Temperature: no sensor")
        nv = hardware.nvidia_gpu()
        if nv is None:
            self.gpu_tile.set_visible(False)
        elif not nv["awake"]:
            self.set_gpu("Asleep", "Off, saving battery")
        else:
            bits = [f"{nv['temp']:.0f} °C" if nv["temp"] is not None else None,
                    f"{nv['power']:.0f} W" if nv["power"] is not None else None]
            self.set_gpu(f"{nv['busy']:.0f} %" if nv["busy"] is not None else "Awake", " · ".join(b for b in bits if b) or "In use")
        amd = hardware.amd_gpu()
        if amd is None:
            self.igpu_tile.set_visible(False)
        else:
            self.set_igpu(f"{amd['busy']} %" if amd["busy"] is not None else "–",
                          f"{amd['temp']:.0f} °C" if amd["temp"] is not None else "")
        mem = hardware.memory()
        if mem:
            self.set_mem(f"{mem['used_percent']:.0f} %", f"of {mem['total_gb']:.0f} GB")
        self._refresh_power()
        self._refresh_battery()
        return True

    def _refresh_power(self):
        profile, available = hardware.power_profile()
        if profile is None:
            # no power-profiles service: show the firmware's profile, read-only
            fw = hardware.platform_profile()
            profile = {"low-power": "power-saver", "quiet": "power-saver", "cool": "power-saver"}.get(fw, fw)
            for b in self.mode_buttons.values():
                b.set_sensitive(False)
            self.power_hint.set_label("No power-profiles service: sudo ./setup.sh --hardware installs tuned-ppd")
        else:
            for pid, b in self.mode_buttons.items():
                b.set_sensitive(pid in available)
            self.power_hint.set_label("Fn+Q and Quick Settings change it too; all three stay in step.")
        W.set_led(self.led, profile)
        self._syncing = True
        if profile in self.mode_buttons:
            self.mode_buttons[profile].set_active(True)
        self._syncing = False
        boot = config.get("power.bootProfile", "balanced")
        self.boot_note.set_label("At login: " + {"keep": "as left", "power-saver": "Quiet"}.get(boot, boot.title()))

    def _mode_toggled(self, button, pid):
        if getattr(self, "_syncing", False) or not button.get_active():
            return
        try:
            hardware.set_power_profile(pid)
            W.set_led(self.led, pid)
            self.window.say(f"Power mode: {dict((p[0], p[1]) for p in PROFILES)[pid]}")
        except Exception as error:
            self.window.say(f"Couldn't change the power mode: {error}")
            self._refresh_power()

    def _refresh_battery(self):
        b = hardware.battery()
        if b is None:
            self.batt_value.set_label("No battery")
            W.set_pill(self.batt_pill, "Mains power", "accent")
            self.batt_bar.set_visible(False)
            self.cons_row.set_visible(False)
            return
        self.batt_value.set_label(f"{b['percent']} %")
        self.batt_bar.set_value(b["percent"])
        kind = {"conservation": "accent", "charging": "success", "full": "success", "plugged": "accent"}.get(
            b["state"], "warning" if b["percent"] < 20 else None)
        W.set_pill(self.batt_pill, b["label"], kind)
        self.cons_row.set_visible(b["conservation"] is not None)
        if b["conservation"] is not None:
            self.cons_switch.handler_block(self._cons_handler)
            self.cons_switch.set_active(bool(b["conservation"]))
            self.cons_switch.handler_unblock(self._cons_handler)

    def _conservation_toggled(self, switch, _pspec):
        want = "on" if switch.get_active() else "off"
        tool = shutil.which("mk-legion") or str(self.window.tool("mk-legion"))

        def work():
            try:
                p = subprocess.run([tool, "conservation", want], capture_output=True, text=True, timeout=60)
                ok, out = p.returncode == 0, (p.stdout + p.stderr).strip().splitlines()
            except (OSError, subprocess.SubprocessError) as e:
                ok, out = False, [str(e)]
            GLib.idle_add(done, ok, out[-1] if out else "")

        def done(ok, last):
            self.window.say(f"Conservation {want}" if ok else f"Not changed: {last}")
            self._refresh_battery()
            return False
        threading.Thread(target=work, daemon=True).start()


# ── Shell & Presets ────────────────────────────────────────────────────────
class PresetPreview(Gtk.DrawingArea):
    """A small drawing of each preset: wallpaper, bar and dock as the preset shapes them."""

    def __init__(self, preset):
        super().__init__(content_width=220, content_height=124)
        self.preset = preset
        self.set_draw_func(self._draw)

    def _draw(self, _area, cr, w, h):
        rgba = self.get_color()
        dark = (rgba.red + rgba.green + rgba.blue) / 3 > 0.5      # light text -> dark theme
        # wallpaper
        import cairo
        g = cairo.LinearGradient(0, 0, w, h)
        g.add_color_stop_rgb(0, 0.20, 0.30, 0.55)
        g.add_color_stop_rgb(1, 0.55, 0.30, 0.50)
        rounded(cr, 0, 0, w, h, 12)
        cr.set_source(g)
        cr.fill()
        p = self.preset
        if p == "mac-glass":
            for x, bw in ((8, 46), (w / 2 - 36, 72), (w - 70, 62)):
                rounded(cr, x, 6, bw, 14, 7)
                cr.set_source_rgba(1, 1, 1, 0.28)
                cr.fill()
            dock_w, dock_r, alpha, icon = 120, 12, 0.30, 12
        elif p == "hypr-minimal":
            cr.rectangle(0, 0, w, 10)
            cr.set_source_rgba(0.05, 0.05, 0.07, 0.92)
            cr.fill()
            for i in range(5):
                cr.rectangle(8 + i * 9, 3.5, 5, 3)
                cr.set_source_rgba(1, 1, 1, 0.95 if i == 1 else 0.35)
                cr.fill()
            dock_w, dock_r, alpha, icon = 100, 3, 0.85, 10
        else:
            cr.rectangle(0, 0, w, 14)
            cr.set_source_rgba(0, 0, 0, 0.88)
            cr.fill()
            dock_w, dock_r, alpha, icon = 110, 9, 0.55, 11
        dx, dy, dh = (w - dock_w) / 2, h - 26, 20
        rounded(cr, dx, dy, dock_w, dh, dock_r)
        cr.set_source_rgba(1, 1, 1, alpha) if p != "hypr-minimal" else cr.set_source_rgba(0.08, 0.08, 0.1, alpha)
        cr.fill()
        n = 6
        gap = (dock_w - n * icon) / (n + 1)
        for i in range(n):
            size = icon * (1.35 if p == "mac-glass" and i == 2 else 1)
            rounded(cr, dx + gap + i * (icon + gap) - (size - icon) / 2, dy + (dh - size) / 2 - (size - icon) / 2,
                    size, size, 3 if p == "hypr-minimal" else size / 3)
            cr.set_source_rgba(*[(0.98, 0.75, 0.35), (0.45, 0.80, 0.95), (0.95, 0.45, 0.55),
                                 (0.55, 0.90, 0.60), (0.80, 0.60, 0.95), (0.95, 0.95, 0.95)][i], 1)
            cr.fill()
        del dark


def rounded(cr, x, y, w, h, r):
    import math
    r = min(r, w / 2, h / 2)
    cr.new_sub_path()
    cr.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    cr.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    cr.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    cr.close_path()


class ShellPage:
    def __init__(self, window):
        self.window = window
        self.settings = engine_settings()
        cards = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=3, min_children_per_line=1,
                            column_spacing=12, row_spacing=12, homogeneous=True)
        current = config.get("preset", "mac-glass")
        self.cards = {}
        first = None
        for pid, name, blurb in PRESET_CARDS:
            b = Gtk.ToggleButton(group=first, css_classes=["mk-card", "flat"], hexpand=True)
            first = first or b
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
            box.append(PresetPreview(pid))
            box.append(W.label(name, ["mk-heading"]))
            box.append(W.label(blurb, ["mk-caption"], wrap=True, lines=2))
            b.set_child(box)
            b.set_active(pid == current)
            b.connect("toggled", self._preset_toggled, pid)
            self.cards[pid] = b
            cards.append(b)

        tune = Adw.PreferencesGroup(title="Fine tuning", description="On top of the preset; choosing a preset again resets these")
        self.blur_row = Adw.SwitchRow(title="Blur", subtitle="Frosted glass behind the dock, islands and switcher",
                                      active=bool(config.get("shell.blur", True)))
        self.blur_row.connect("notify::active", lambda r, _p: self._set_shell("blur", r.get_active()))
        tune.add(self.blur_row)
        self.bar_row = self._bar_style_row()
        tune.add(self.bar_row)
        self.size_row = self._slider("Dock icon size", "dock-icon-size", 36, 68, 2, "dockIconSize", integer=True)
        tune.add(self.size_row)
        self.scale_row = self._slider("Dock hover magnification", "dock-hover-scale", 1.0, 1.5, 0.02, "dockHoverScale")
        tune.add(self.scale_row)
        tune.add(self._slider("Dock opacity", "dock-opacity", 0.1, 0.95, 0.05, None))
        tune.add(self._slider("Top bar blur strength", "panel-blur-sigma", 0, 64, 2, None, integer=True))
        if self.settings is None:
            tune.set_sensitive(False)
            tune.set_description("MK Shell Engine isn't installed here: run ./sync.sh, then log in again")
        border = self._border_group()
        self.widget, _box = _page("Shell & Presets", "Pick a look; it changes live. The pill in the top bar does the same.",
                                  cards, tune, border)

    BAR_STYLES = [("islands", "Floating Islands"), ("edge", "Streamlined Bar"), ("minimal", "Ultra-Minimal")]

    def _bar_style_row(self):
        row = Adw.ComboRow(title="Top bar", subtitle="Three glass islands, one seamless bar, or a slim borderless strip",
                           model=Gtk.StringList.new([name for _id, name in self.BAR_STYLES]))
        ids = [i for i, _name in self.BAR_STYLES]
        if self.settings is not None and "top-bar-style" in self.settings.props.settings_schema.list_keys():
            current = self.settings.get_string("top-bar-style")
            row.set_selected(ids.index(current) if current in ids else 0)
        else:
            row.set_sensitive(False)

        def changed(r, _p):
            if self.settings is not None:
                self.settings.set_string("top-bar-style", ids[r.get_selected()])
        row.connect("notify::selected", changed)
        return row

    # Window border: [style, name, the width and opacity that suit it]
    BORDERS = [("off", "Off", None), ("hairline", "Subtle hairline", (1, 30)), ("accent", "Soft accent", (2, 55)),
               ("glow", "Glow", (1, 60))]
    BORDER_COLOURS = [("auto", "Automatic (accent and wallpaper)"), ("white", "Neutral white"), ("#7c83c4", "Slate indigo"),
                      ("#5ac8fa", "Sky"), ("#34d399", "Mint"), ("#f59e0b", "Amber"), ("#f472b6", "Rose")]

    def _border_group(self):
        """The border around the focused window: every control writes the engine's key at once."""
        group = Adw.PreferencesGroup(title="Window border", description="Around the window you're working in, live. "
                                     "Never on maximized or full-screen windows")
        s = self.settings
        if s is None or "focus-ring-style" not in s.props.settings_schema.list_keys():
            group.set_sensitive(False)
            return group
        styles = [b[0] for b in self.BORDERS]
        style = s.get_string("focus-ring-style") if s.get_boolean("focus-ring") else "off"
        self.border_style = Adw.ComboRow(title="Style", model=Gtk.StringList.new([b[1] for b in self.BORDERS]),
                                         selected=styles.index(style))
        colours, names = [c[0] for c in self.BORDER_COLOURS], [c[1] for c in self.BORDER_COLOURS]
        colour = s.get_string("focus-ring-color")
        if colour not in colours:                       # (one set by hand stays on the list)
            colours, names = colours + [colour], names + [f"Custom ({colour})"]
        self.border_colour = Adw.ComboRow(title="Colour", model=Gtk.StringList.new(names), selected=colours.index(colour))
        self.border_width = self._slider("Width (px)", "focus-ring-width", 1, 3, 1, None, integer=True)
        self.border_opacity = self._slider("Opacity (%)", "focus-ring-opacity", 10, 80, 5, None, integer=True)
        details = (self.border_colour, self.border_width, self.border_opacity)

        def style_changed(row, _p):
            name, _title, suits = self.BORDERS[row.get_selected()]
            s.set_boolean("focus-ring", name != "off")
            s.set_string("focus-ring-style", name)
            if suits:
                self.border_width.scale.set_value(suits[0])
                self.border_opacity.scale.set_value(suits[1])
            for r in details:
                r.set_sensitive(name != "off")
        self.border_style.connect("notify::selected", style_changed)
        self.border_colour.connect("notify::selected", lambda r, _p: s.set_string("focus-ring-color", colours[r.get_selected()]))
        for r in details:
            r.set_sensitive(style != "off")
        for r in (self.border_style, *details):
            group.add(r)
        return group

    def _slider(self, title, key, lo, hi, step, config_key, integer=False):
        row = Adw.ActionRow(title=title)
        scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, lo, hi, step)
        scale.set_hexpand(True)
        scale.set_size_request(220, -1)
        scale.set_draw_value(True)
        scale.set_value_pos(Gtk.PositionType.RIGHT)
        scale.set_digits(0 if integer else 2)
        if self.settings is not None and key in self.settings.props.settings_schema.list_keys():
            v = self.settings.get_value(key).unpack()
            scale.set_value(v)
        else:
            scale.set_value((lo + hi) / 2)
        pending = {"id": 0}

        def changed(sc):
            if pending["id"]:
                GLib.source_remove(pending["id"])

            def commit():
                pending["id"] = 0
                v = int(round(sc.get_value())) if integer else round(sc.get_value(), 2)
                if config_key:
                    self._set_shell(config_key, v)
                elif self.settings is not None:
                    self.settings.set_value(key, GLib.Variant("i" if integer else "d", v))
                return False
            pending["id"] = GLib.timeout_add(200, commit)
        scale.connect("value-changed", changed)
        row.add_suffix(scale)
        row.scale = scale
        return row

    def _set_shell(self, key, value):
        try:
            config.set(f"shell.{key}", value)
        except ValueError as error:
            self.window.say(str(error))
            return
        push_engine(self.window)

    def _preset_toggled(self, button, pid):
        if not button.get_active():
            return
        if config.get("preset") == pid:
            return
        try:
            # a preset resets the fine tuning: drop the shell overrides
            data = config.user()
            data.pop("shell", None)
            data["preset"] = pid
            config.save(data)
        except (OSError, ValueError) as error:
            self.window.say(f"Couldn't save: {error}")
            return
        if push_engine(self.window):
            self.window.say(f"{dict((p[0], p[1]) for p in PRESET_CARDS)[pid]} applied")
        self.window.refresh_preset()


# ── Modules ────────────────────────────────────────────────────────────────
class ModulesPage:
    def __init__(self, window):
        self.window = window
        group = Adw.PreferencesGroup(title="Shell engine modules",
                                     description="Each one starts on its own; turning one off restarts the engine's "
                                                 "modules in a moment, nothing else")
        mods = config.get("modules", {}) or {}
        for mid, title, sub in MODULES:
            row = Adw.SwitchRow(title=title, subtitle=sub, active=mods.get(mid, True) is not False)
            row.connect("notify::active", self._toggled, mid)
            group.add(row)
        apps = Adw.PreferencesGroup(title="Apps in the app grid", description="Hidden apps stay installed; "
                                    "the change shows after the next sync")
        names = {"notes": "MK Notes and Notes Studio", "controlCenter": "MK Control Center", "photoBooth": "Photo Booth",
                 "focusTimer": "Focus Timer", "vault": "Vault", "speedtest": "Speedtest", "screensaver": "Screensaver",
                 "shortcuts": "Keyboard Shortcuts", "companion": "Companion", "ocr": "Copy Text from Screen",
                 "tour": "MK Workstation Tour"}
        shown = config.get("apps", {}) or {}
        for aid, name in names.items():
            row = Adw.SwitchRow(title=name, active=shown.get(aid, True) is not False)
            row.connect("notify::active", lambda r, _p, a=aid: self._app(a, r.get_active()))
            apps.add(row)
        self.widget, _box = _page("Modules", "Everything MK adds can be switched off on its own.", group, apps)

    def _toggled(self, row, _pspec, mid):
        try:
            config.set(f"modules.{mid}", row.get_active())
        except ValueError as error:
            self.window.say(str(error))
            return
        push_engine(self.window)

    def _app(self, aid, on):
        try:
            config.set(f"apps.{aid}", on)
            self.window.say("Saved: the app grid follows after mk sync")
        except ValueError as error:
            self.window.say(str(error))


# ── Audio & DSP ────────────────────────────────────────────────────────────
class AudioPage:
    def __init__(self, window):
        self.window = window
        dsp = Adw.PreferencesGroup(title="Speaker tuning (DSP)",
                                   description="Laptop speakers sound thin without the maker's Windows software; "
                                               "a tuning profile restores warmth and bass")
        self.dsp_row = Adw.ComboRow(title="Preset", model=Gtk.StringList.new(
            ["Automatic (match this laptop)", "MK Laptop Speakers (EasyEffects)", "B&O tuning (PipeWire)", "Off"]))
        current = config.get("audio.dspPreset", "auto")
        self.dsp_row.set_selected({"auto": 0, "easyeffects": 1, "bang-olufsen": 2, "off": 3}.get(current, 0))
        self.dsp_row.connect("notify::selected", self._dsp)
        dsp.add(self.dsp_row)
        self.status_row = Adw.ActionRow(title="Now", subtitle="…")
        dsp.add(self.status_row)

        behave = Adw.PreferencesGroup(title="Behaviour")
        pause = Adw.SwitchRow(title="Auto-pause ambient sound", subtitle="Focus Timer's ambient sound pauses while "
                              "other media plays", active=bool(config.get("audio.autoPause", True)))
        pause.connect("notify::active", lambda r, _p: self._set("audio.autoPause", r.get_active()))
        behave.add(pause)
        self.widget, _box = _page("Audio & DSP", "Output tuning and how MK's sounds behave.", dsp, behave)
        self._status()

    def _set(self, key, value):
        try:
            config.set(key, value)
        except ValueError as error:
            self.window.say(str(error))

    def _status(self):
        mk = self.window.tool("mk")

        def work():
            try:
                out = subprocess.run([mk, "sound", "status"], capture_output=True, text=True, timeout=10)
                # only a clean answer is shown; a shell error is not a status
                text = out.stdout.strip().splitlines() if out.returncode == 0 else []
            except (OSError, subprocess.SubprocessError):
                text = []
            GLib.idle_add(lambda: (self.status_row.set_subtitle(text[0] if text else "Not set up yet: mk sync installs the sound tools"), False)[1])
        threading.Thread(target=work, daemon=True).start()

    def _dsp(self, row, _p):
        choice = ["auto", "easyeffects", "bang-olufsen", "off"][row.get_selected()]
        self._set("audio.dspPreset", choice)
        argv = {"easyeffects": ["sound", "on"], "bang-olufsen": ["sound", "bo", "install", "--now"],
                "off": ["sound", "off"], "auto": None}[choice]
        if argv is None:
            self.window.say("Automatic: chosen at the next sync")
            return
        mk = self.window.tool("mk")

        def work():
            try:
                p = subprocess.run([mk, *argv], capture_output=True, text=True, timeout=120)
                last = ((p.stdout + p.stderr).strip().splitlines() or ["Done"])[-1]
            except (OSError, subprocess.SubprocessError) as e:
                last = str(e)
            GLib.idle_add(lambda: (self.window.say(last), self._status(), False)[-1])
        threading.Thread(target=work, daemon=True).start()


# ── System Health ──────────────────────────────────────────────────────────
class HealthPage:
    def __init__(self, window):
        self.window = window
        checks = Adw.PreferencesGroup(title="Checks", description="Read-only: nothing here changes your system")
        self.rows = {}
        for key, title in (("engine", "Shell engine"), ("journal", "GNOME errors this boot"),
                           ("power", "Power profile service"), ("gpu", "Graphics"), ("config", "Your config.json")):
            row = Adw.ActionRow(title=title, subtitle="…")
            icon = Gtk.Image(icon_name="content-loading-symbolic")
            row.add_prefix(icon)
            row.mk_icon = icon
            checks.add(row)
            self.rows[key] = row
        run = Gtk.Button(label="Run again", css_classes=["pill"], halign=Gtk.Align.START)
        run.connect("clicked", lambda *_: self.run())

        tools = Adw.PreferencesGroup(title="Tools")
        for title, sub, argv in (("Full health check", "mk doctor, in a terminal", "doctor"),
                                 ("Re-apply settings", "mk sync, in a terminal", "sync")):
            r = Adw.ActionRow(title=title, subtitle=sub, activatable=True)
            r.add_suffix(Gtk.Image(icon_name="utilities-terminal-symbolic"))
            r.connect("activated", lambda _r, a=argv: self.window.in_terminal(f"mk {a}"))
            tools.add(r)

        reset = Adw.PreferencesGroup(title="Reset")
        rr = Adw.ActionRow(title="Reset MK to defaults", subtitle="Your config.json is moved aside (config.json.bak) "
                           "and MK's defaults apply: preset, modules, power at login")
        b = Gtk.Button(label="Reset…", css_classes=["destructive-action", "pill"], valign=Gtk.Align.CENTER)
        b.connect("clicked", self._confirm_reset)
        rr.add_suffix(b)
        reset.add(rr)
        self.widget, _box = _page("System Health", "Quick, safe diagnostics.", checks, run, tools, reset)
        self.run()

    def _set(self, key, ok, text):
        row = self.rows[key]
        row.set_subtitle(text)
        row.mk_icon.set_from_icon_name({True: "emblem-ok-symbolic", False: "dialog-warning-symbolic",
                                        None: "dialog-information-symbolic"}[ok])
        for c in ("success", "warning"):
            row.mk_icon.remove_css_class(c)
        if ok is not None:
            row.mk_icon.add_css_class("success" if ok else "warning")

    def run(self):
        def work():
            results = {}
            s = engine_settings()
            if s is None:
                results["engine"] = (False, "Not installed for this user: ./sync.sh, then log in again")
            else:
                off = s.get_strv("disabled-modules") if "disabled-modules" in s.props.settings_schema.list_keys() else []
                results["engine"] = (True, f"Installed · preset {s.get_string('shell-preset') if 'shell-preset' in s.props.settings_schema.list_keys() else '?'}"
                                           + (f" · off: {', '.join(off)}" if off else ""))
            if shutil.which("journalctl"):
                try:
                    out = subprocess.run(["journalctl", "-b", "-o", "cat", "--no-pager", "/usr/bin/gnome-shell"],
                                         capture_output=True, text=True, timeout=15).stdout
                    errs = [ln for ln in out.splitlines()
                            if any(k in ln for k in ("mk-shell-engine", "mk-indicator", "mehulk", "already disposed"))
                            and any(k in ln for k in ("JS ERROR", "Error", "error", "disposed", "didn't start"))]
                    results["journal"] = (not errs, "None from MK's code" if not errs else f"{len(errs)} lines: {errs[-1][:90]}")
                except (OSError, subprocess.SubprocessError):
                    results["journal"] = (None, "The journal isn't readable here")
            else:
                results["journal"] = (None, "No journal on this system")
            profile, available = hardware.power_profile()
            results["power"] = ((True, f"{profile.title()} · offers {', '.join(available)}") if profile
                                else (False, "Not running: sudo ./setup.sh --hardware installs tuned-ppd"))
            gpus = sorted({g["vendor"] for g in hardware.gpus()})
            nv = hardware.nvidia_gpu()
            text = ", ".join(g.upper() if len(g) <= 3 else g.title() for g in gpus) or "None found"
            if nv is not None:
                text += f" · NVIDIA {'awake' if nv['awake'] else 'asleep (saving power)'}"
            results["gpu"] = (True if gpus else None, text)
            problems = config.validate(config.load())
            results["config"] = (not problems, "Valid" + (" (defaults only)" if not config.USER_FILE.exists() else "")
                                 if not problems else "; ".join(problems)[:120])
            GLib.idle_add(lambda: ([self._set(k, *v) for k, v in results.items()], False)[1])
        for key in self.rows:
            self._set(key, None, "Checking…")
        threading.Thread(target=work, daemon=True).start()

    def _confirm_reset(self, *_):
        heading, body = "Reset MK to defaults?", ("Your choices in config.json are moved to config.json.bak (nothing "
                                                  "is deleted). The preset, modules and power at login go back to MK's defaults.")
        if hasattr(Adw, "AlertDialog"):
            d = Adw.AlertDialog(heading=heading, body=body)
        else:
            d = Adw.MessageDialog(transient_for=self.window, heading=heading, body=body)
        d.add_response("cancel", "Cancel")
        d.add_response("reset", "Reset")
        d.set_response_appearance("reset", Adw.ResponseAppearance.DESTRUCTIVE)
        d.set_default_response("cancel")
        d.connect("response", lambda _d, r: r == "reset" and self._reset())
        if hasattr(Adw, "AlertDialog"):
            d.present(self.window)
        else:
            d.present()

    def _reset(self):
        config.reset()
        push_engine(self.window)
        self.window.say("MK's defaults are back (your old file: config.json.bak)")
        self.window.refresh_preset()
        self.run()


def now_text():
    return time.strftime("%H:%M")
