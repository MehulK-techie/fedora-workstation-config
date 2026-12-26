"""MK Settings' Wallpaper and Top Bar & Dock pages (bin/mk-center studio | topbar), and the rows the Lock
Screen page (lockscreen_page.py) shares with them.

Every control writes the same settings as the extensions' own gear
(MehulK Workstation & Sonoma Suite: org.gnome.shell.extensions.wack-sonoma-lockscreen;
MK Shell Engine: org.gnome.shell.extensions.mk-shell-engine), and the shell
follows at once, so this window, Extension Manager and `mk-live-wallpaper`
always agree. There's one wallpaper player: the suite's.
"""
import json
import os
import re
import subprocess
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk  # noqa: E402

EXT_DIR = Path(GLib.get_user_data_dir()) / "gnome-shell/extensions"
SUITE = "wack-sonoma-lockscreen@rinzler69-wastaken.github.com"
SUITE_SCHEMA = "org.gnome.shell.extensions.wack-sonoma-lockscreen"
ENGINE = "mk-shell-engine@mehulk"
ENGINE_SCHEMA = "org.gnome.shell.extensions.mk-shell-engine"
MEDIA_TYPES = ["video/mp4", "video/webm", "video/x-matroska", "video/quicktime", "image/gif", "image/png",
               "image/jpeg", "image/webp"]
IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]
VIDEO = re.compile(r"\.(mp4|webm|mkv|mov|m4v|avi)$", re.I)
COLOUR = re.compile(r"^[#a-zA-Z0-9(),.\s%]*$")


def settings_for(uuid, schema_id):
    """The extension's settings (from its own compiled schema), or None when it isn't installed."""
    folder = EXT_DIR / uuid / "schemas"
    if not (folder / "gschemas.compiled").exists():
        return None
    source = Gio.SettingsSchemaSource.new_from_directory(str(folder), Gio.SettingsSchemaSource.get_default(), False)
    schema = source.lookup(schema_id, False)
    return Gio.Settings(settings_schema=schema) if schema else None


def _exists(path):
    return bool(path) and Path(path).expanduser().is_file()


# ----------------------------------------------------------------- the preview
def scaled(path, size):
    """A picture scaled to fit SIZE x SIZE: its natural size is then SIZE, never the file's
    (a full-size logo used to fill the whole preview)."""
    try:
        return Gdk.Texture.new_for_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_scale(str(path), size, size, True))
    except GLib.Error:
        return None


def avatar_path():
    for p in (Path.home() / ".face", Path("/var/lib/AccountsService/icons") / GLib.get_user_name()):
        try:
            if p.is_file():
                return p
        except OSError:
            pass
    return None


def desktop_picture():
    """The desktop's own wallpaper (light or dark, as it is now), or None."""
    try:
        bg = Gio.Settings(schema_id="org.gnome.desktop.background")
        dark = Gio.Settings(schema_id="org.gnome.desktop.interface").get_string("color-scheme") == "prefer-dark"
        uri = bg.get_string("picture-uri-dark" if dark else "picture-uri") or bg.get_string("picture-uri")
        return Gio.File.new_for_uri(uri).get_path() if uri else None
    except GLib.Error:
        return None


class BarPreview(Gtk.Box):
    """The top bar's left end at its real size, over the wallpaper: the Finder logo and its label."""
    serial = 0

    def __init__(self, suite):
        super().__init__(halign=Gtk.Align.CENTER)
        BarPreview.serial += 1
        self.s = suite
        self.id = i = f"mkbar{BarPreview.serial}"
        overlay = Gtk.Overlay(width_request=360, height_request=120, css_classes=[i])
        overlay.set_overflow(Gtk.Overflow.HIDDEN)
        overlay.set_child(Gtk.Box(width_request=360, height_request=120))
        wall = desktop_picture()
        overlay.add_overlay(Gtk.Picture(paintable=scaled(wall, 720) if wall else None, content_fit=Gtk.ContentFit.COVER, can_shrink=True))
        bar = Gtk.Box(valign=Gtk.Align.START, spacing=8, height_request=36, css_classes=[f"{i}-bar"])
        self.logo = Gtk.Picture(margin_start=12, valign=Gtk.Align.CENTER, content_fit=Gtk.ContentFit.COVER, can_shrink=False)
        self.logo.set_overflow(Gtk.Overflow.HIDDEN)
        self.label = Gtk.Label(valign=Gtk.Align.CENTER, css_classes=[f"{i}-label"])
        bar.append(self.logo)
        bar.append(self.label)
        overlay.add_overlay(bar)
        self.append(overlay)
        css = Gtk.CssProvider()
        css.load_from_string(f".{i} {{ border-radius: 14px; }} .{i}-bar {{ background-color: rgba(14,16,22,0.6); }} "
                             f".{i}-label {{ color: white; font-weight: 700; }} picture.{i}-round {{ border-radius: 999px; }}")
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        suite.connect("changed", lambda _s, key: key.startswith("finder-") and self.sync())
        self.sync()

    def sync(self):
        s = self.s
        preset, px = s.get_string("finder-logo-preset"), s.get_int("finder-icon-size")
        custom = str(Path(s.get_string("finder-custom-logo")).expanduser()) if s.get_string("finder-custom-logo") else ""
        path = None
        if preset == "custom" and _exists(custom):
            path = custom
        elif preset in ("mk", "apple"):
            path = EXT_DIR / SUITE / "icons" / ("mk-emblem-symbolic.svg" if preset == "mk" else "mk-apple-symbolic.svg")
        tex = scaled(path, px) if path else None
        if not tex and preset != "none":
            theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default())
            tex = theme.lookup_icon("fedora-logo-icon", None, px, 1, Gtk.TextDirection.NONE, 0)
        self.logo.set_paintable(None if preset == "none" else tex)
        self.logo.set_visible(preset != "none" and tex is not None)
        self.logo.set_size_request(px, px)
        round_ = path == custom and s.get_boolean("finder-logo-circular") and not custom.lower().endswith(".svg")
        self.logo.set_css_classes([f"{self.id}-round"] if path and round_ else [])
        self.label.set_label(s.get_string("finder-label") if s.get_boolean("finder-show-label") else "")


# ----------------------------------------------------------------- rows
def choice_buttons(s, key, title, choices):
    """A row of linked buttons, one per choice; the one in the setting is pressed (live both ways)."""
    row = Adw.ActionRow(title=title)
    box = Gtk.Box(css_classes=["linked"], valign=Gtk.Align.CENTER)
    buttons, group = {}, None
    for value, label in choices:
        b = Gtk.ToggleButton(label=label, group=group)
        group = group or b
        b.connect("toggled", lambda btn, v=value: btn.get_active() and s.get_string(key) != v and s.set_string(key, v))
        buttons[value] = b
        box.append(b)

    def show(*_):
        b = buttons.get(s.get_string(key))
        if b and not b.get_active():
            b.set_active(True)
    show()
    s.connect(f"changed::{key}", show)
    row.add_suffix(box)
    return row


def switch_row(s, key, title, subtitle=""):
    row = Adw.SwitchRow(title=title, subtitle=subtitle)
    s.bind(key, row, "active", Gio.SettingsBindFlags.DEFAULT)
    return row


def combo_row(s, key, title, choices):
    row = Adw.ComboRow(title=title, model=Gtk.StringList.new([label for _, label in choices]))
    values = [v for v, _ in choices]

    def pull(*_):
        v = s.get_string(key)
        row.set_selected(values.index(v) if v in values else 0)
    pull()
    s.connect(f"changed::{key}", pull)
    row.connect("notify::selected", lambda r, _p: values[r.get_selected()] != s.get_string(key)
                and s.set_string(key, values[r.get_selected()]))
    return row


def scale_row(s, key, title, lo, hi, step, fmt, kind="i", subtitle=""):
    """A slider for an int (kind 'i'), a 0-1 double shown as % ('pct'), or a double ('d')."""
    row = Adw.ActionRow(title=title, subtitle=subtitle)
    scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, lo, hi, step)
    scale.set_hexpand(True)
    scale.set_size_request(220, -1)
    scale.set_valign(Gtk.Align.CENTER)
    scale.set_draw_value(True)
    scale.set_value_pos(Gtk.PositionType.RIGHT)
    scale.set_format_value_func(lambda _s, v: fmt(v))
    get = {"i": lambda: s.get_int(key), "pct": lambda: s.get_double(key) * 100, "d": lambda: s.get_double(key)}[kind]

    def put(_scale):
        v = scale.get_value()
        if kind == "i":
            if round(v) != s.get_int(key):
                s.set_int(key, int(round(v)))
        elif kind == "pct":
            if abs(v / 100 - s.get_double(key)) > 0.001:
                s.set_double(key, round(v) / 100)
        elif abs(v - s.get_double(key)) > 0.001:
            s.set_double(key, round(v, 2))
    scale.set_value(get())
    scale.connect("value-changed", put)
    s.connect(f"changed::{key}", lambda *_: abs(scale.get_value() - get()) > 0.01 and scale.set_value(get()))
    row.add_suffix(scale)
    return row


def desktop_sound_status(s):
    """What the desktop wallpaper's sound is doing right now, asked of the sound server itself
    (the player's stream, "MK Live Wallpaper"), every 2 s while the window is open."""
    row = Adw.ActionRow(title="Status", subtitle="…")
    row.add_css_class("property")

    def state():
        if not s.get_boolean("desktop-audio-enabled"):
            return "Off: the desktop video plays without opening any sound stream"
        if not s.get_string("desktop-wallpaper-path"):
            return "No desktop video chosen (Media › Desktop)"
        try:
            info = json.loads((Path(GLib.get_user_runtime_dir()) / "mk-live-wallpaper.json").read_text())
            if info.get("path") == os.path.expanduser(s.get_string("desktop-wallpaper-path")) and info.get("audio") is False:
                return "This video has no sound track"
        except (OSError, ValueError):
            pass
        try:
            out = subprocess.run(["pactl", "-f", "json", "list", "sink-inputs"], capture_output=True, text=True,
                                 timeout=2).stdout
            streams = [x for x in json.loads(out or "[]")
                       if x.get("properties", {}).get("application.name") == "MK Live Wallpaper"]
        except (OSError, ValueError, subprocess.TimeoutExpired):
            return "On (the sound server didn't answer)"
        if not streams:
            return "On: starting…"
        x = streams[0]
        level = max((int(str(v.get("value_percent", "0")).rstrip("%") or 0) for v in x.get("volume", {}).values()),
                    default=0)
        if x.get("mute") or level == 0 or x.get("corked"):
            return "Quiet for now (an app covers the desktop, the screen's locked, or other media plays)"
        return f"Active (PipeWire sink · {level} %)"

    def update():
        if row.get_root() is None:
            return GLib.SOURCE_REMOVE              # (the window closed)
        row.set_subtitle(state())
        return GLib.SOURCE_CONTINUE
    s.connect("changed::desktop-audio-enabled", lambda *_: update())
    s.connect("changed::desktop-wallpaper-path", lambda *_: update())
    row.connect("map", lambda *_: update())
    GLib.timeout_add_seconds(2, lambda: update() if row.get_mapped() or row.get_root() else GLib.SOURCE_REMOVE)
    return row


def file_row(window, s, key, title, types, none, folder):
    row = Adw.ActionRow(title=title)

    def show(*_):
        path = s.get_string(key)
        row.set_subtitle(GLib.markup_escape_text(Path(path).name if path else none))
    show()
    s.connect(f"changed::{key}", show)
    choose = Gtk.Button(label="Choose…", valign=Gtk.Align.CENTER)

    def pick(_b):
        flt = Gtk.FileFilter(name=title)
        for t in types:
            flt.add_mime_type(t)
        filters = Gio.ListStore(item_type=Gtk.FileFilter)
        filters.append(flt)
        dialog = Gtk.FileDialog(title=title, filters=filters, default_filter=flt)
        start = GLib.get_user_special_dir(folder)
        if start:
            dialog.set_initial_folder(Gio.File.new_for_path(start))

        def done(d, res):
            try:
                f = d.open_finish(res)
            except GLib.Error:
                return                               # (cancelled)
            if f:
                s.set_string(key, f.get_path())
        dialog.open(window, None, done)
    choose.connect("clicked", pick)
    clear = Gtk.Button(icon_name="edit-clear-symbolic", valign=Gtk.Align.CENTER, css_classes=["flat"], tooltip_text="Clear")
    def do_clear(_b):
        if key == "desktop-wallpaper-path":         # (cleared on purpose: the shell mustn't put it back)
            note = Path(GLib.get_user_config_dir()) / "mk" / "wallpaper.json"
            try:
                data = json.loads(note.read_text())
                data["desktop"] = ""
                note.write_text(json.dumps(data, indent=2))
            except (OSError, ValueError):
                pass
        s.set_string(key, "")
    clear.connect("clicked", do_clear)
    row.add_suffix(choose)
    row.add_suffix(clear)
    return row


def colour_row(s, key, title, subtitle=""):
    row = Adw.ActionRow(title=title, subtitle=subtitle)
    button = Gtk.ColorDialogButton(dialog=Gtk.ColorDialog(title=title, with_alpha=False), valign=Gtk.Align.CENTER)
    rgba = Gdk.RGBA()
    if rgba.parse(s.get_string(key) or "white"):
        button.set_rgba(rgba)
    def chosen(b, _p):
        c = b.get_rgba()
        # the dock takes #rrggbb; the lock screen's colours any CSS colour
        s.set_string(key, f"#{round(c.red * 255):02x}{round(c.green * 255):02x}{round(c.blue * 255):02x}"
                     if key == "dock-glow-color" else c.to_string())
    button.connect("notify::rgba", chosen)
    reset = Gtk.Button(icon_name="edit-undo-symbolic", valign=Gtk.Align.CENTER, css_classes=["flat"],
                       tooltip_text="The theme's colour")
    reset.connect("clicked", lambda _b: s.set_string(key, ""))
    row.add_suffix(button)
    row.add_suffix(reset)
    return row


TINTS = [("auto", "Wallpaper Auto", None), ("#0f1117", "Obsidian", "#0f1117"), ("#22d3ee", "Arctic Cyan", "#22d3ee"),
         ("#a855f7", "Amethyst", "#a855f7"), ("#10b981", "Emerald", "#10b981"), ("#f59e0b", "Warm Amber", "#f59e0b")]


def tint_row(s, key="panel-tint-color"):
    """Glass Tint Colour: a swatch per preset (Wallpaper Auto first), and a colour of your own, all
    live both ways (as the dock's Glow Colour row)."""
    row = Adw.ActionRow(title="Glass Tint Colour", subtitle="The top bar's capsules, the dock and popovers only")
    box = Gtk.Box(css_classes=["linked"], valign=Gtk.Align.CENTER)
    buttons, group = {}, None
    css = Gtk.CssProvider()
    css.load_from_string("".join(f".mk-tint-{v[1:]} {{ background: {c}; min-width: 18px; min-height: 18px; }}"
                                 for v, _l, c in TINTS if c))
    Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
    for value, label, colour in TINTS:
        b = Gtk.ToggleButton(group=group, tooltip_text=label)
        if colour:
            b.set_child(Gtk.Box(css_classes=[f"mk-tint-{value[1:]}"]))
        else:
            b.set_label("Auto")
        group = group or b
        b.connect("toggled", lambda btn, v=value: btn.get_active() and s.get_string(key) != v and s.set_string(key, v))
        buttons[value] = b
        box.append(b)
    own = Gtk.ColorDialogButton(dialog=Gtk.ColorDialog(title="Glass Tint Colour", with_alpha=False),
                                valign=Gtk.Align.CENTER, tooltip_text="A colour of your own")

    def chosen(b, _p):
        c = b.get_rgba()
        hexed = f"#{round(c.red * 255):02x}{round(c.green * 255):02x}{round(c.blue * 255):02x}"
        if s.get_string(key) != hexed:
            s.set_string(key, hexed)
    own.connect("notify::rgba", chosen)

    def show(*_):
        value = s.get_string(key)
        b = buttons.get(value)
        if b and not b.get_active():
            b.set_active(True)
        elif not b:
            for other in buttons.values():
                other.set_active(False)
            rgba = Gdk.RGBA()
            if rgba.parse(value):
                own.set_rgba(rgba)
    show()
    s.connect(f"changed::{key}", show)
    row.add_suffix(box)
    row.add_suffix(own)
    return row


def open_wallpaper_grid(_button=None):
    """The shell's wallpaper grid (Super+W), through MK Shell Engine's D-Bus bridge."""
    try:
        Gio.DBus.session.call_sync("org.gnome.Shell", "/org/mk/ShellEngine", "org.mk.ShellEngine", "WallpaperGrid",
                                   None, None, Gio.DBusCallFlags.NONE, 2000, None)
    except GLib.Error as e:
        print(f"Wallpaper grid: {e.message}")


def missing(page, what):
    group = Adw.PreferencesGroup(title="Not installed yet",
                                 description=f"{what} isn't installed: run ./sync.sh (mk sync) once.")
    page.add(group)
    return page


# ----------------------------------------------------------------- the split view
def side_by_side(widgets, page, width):
    """Two columns: on the left WIDGETS, always in view; on the right PAGE, the settings, scrolling."""
    outer = Gtk.Box(spacing=0, hexpand=True, vexpand=True)
    left = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, margin_top=18, margin_bottom=18,
                   margin_start=18, margin_end=12, width_request=width + 24, css_classes=["mk-studio-sticky"])
    for w in widgets:
        left.append(w)
    outer.append(left)
    sep = Gtk.Separator(orientation=Gtk.Orientation.VERTICAL)
    outer.append(sep)
    page.set_hexpand(True)
    page.set_vexpand(True)
    outer.append(page)                       # (an Adw.PreferencesPage scrolls by itself)
    if not hasattr(Adw, "BreakpointBin"):    # libadwaita < 1.4: the side-by-side layout only
        return outer
    # Once the settings would have less than ~460 px beside it, the preview goes on top of them
    # instead of squeezing them off the right edge.
    bin_ = Adw.BreakpointBin(child=outer, width_request=360, height_request=320)
    bp = Adw.Breakpoint.new(Adw.BreakpointCondition.parse(f"max-width: {width + 480}px"))
    bp.add_setter(outer, "orientation", Gtk.Orientation.VERTICAL)
    bp.add_setter(sep, "orientation", Gtk.Orientation.HORIZONTAL)
    bp.add_setter(left, "margin-end", 18)
    bp.add_setter(left, "halign", Gtk.Align.CENTER)
    bin_.add_breakpoint(bp)
    return bin_


# ----------------------------------------------------------------- the pages
def wallpaper_studio(window):
    page = Adw.PreferencesPage()
    s = settings_for(SUITE, SUITE_SCHEMA)
    if not s:
        return missing(page, "MehulK Workstation &amp; Sonoma Suite")
    walls = Adw.PreferencesGroup(title="Pictures")
    walls.add(grid_row())
    page.add(walls)

    live = Adw.PreferencesGroup(title="Live wallpaper", description="A video behind your windows. None is the steadier choice")
    live.add(file_row(window, s, "desktop-wallpaper-path", "Video", MEDIA_TYPES, "None: GNOME's own wallpaper",
                      GLib.UserDirectory.DIRECTORY_VIDEOS))
    live.add(switch_row(s, "desktop-audio-enabled", "Its sound"))
    live.add(desktop_sound_status(s))
    vol = scale_row(s, "desktop-audio-volume", "Volume", 0, 100, 1, lambda v: f"{round(v)} %", "pct")
    s.bind("desktop-audio-enabled", vol, "sensitive", Gio.SettingsBindFlags.GET)
    live.add(vol)
    live.add(switch_row(s, "audio-auto-mute-on-other-media", "Quiet while other media plays"))
    page.add(live)

    more = Adw.PreferencesGroup()
    lock = Adw.ActionRow(title="Lock screen", subtitle="Its own video or picture, the clock and the unlock", activatable=True)
    lock.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
    lock.connect("activated", lambda _r: window.stack.set_visible_child_name("lockscreen"))
    more.add(lock)
    suite = Adw.ActionRow(title="Performance and hibernate", subtitle="The suite's own window", activatable=True)
    suite.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
    suite.connect("activated", lambda _r: subprocess.Popen(["gnome-extensions", "prefs", SUITE]))
    more.add(suite)
    page.add(more)
    return page


def grid_row():
    row = Adw.ActionRow(title="Wallpaper Grid", subtitle="Pictures/Wallpapers and MK's own: search, shuffle, auto-rotate (Super+W)")
    button = Gtk.Button(label="Open", valign=Gtk.Align.CENTER, css_classes=["suggested-action"])
    button.connect("clicked", open_wallpaper_grid)
    row.add_suffix(button)
    return row


def topbar_studio(window):
    page = Adw.PreferencesPage()
    s = settings_for(SUITE, SUITE_SCHEMA)
    engine = settings_for(ENGINE, ENGINE_SCHEMA)
    if not s:
        return missing(page, "MehulK Workstation &amp; Sonoma Suite")
    logo = Adw.PreferencesGroup(title="Finder logo")
    logo.add(combo_row(s, "finder-logo-preset", "Logo", [("fedora-blue", "Fedora Blue"), ("fedora-mono", "Fedora Monochrome"),
                                                        ("mk", "MK Emblem"), ("apple", "Apple Fruit"),
                                                        ("custom", "Custom Image"), ("none", "None")]))
    logo.add(file_row(window, s, "finder-custom-logo", "Custom Logo Image", IMAGE_TYPES, "None chosen",
                      GLib.UserDirectory.DIRECTORY_PICTURES))
    logo.add(switch_row(s, "finder-logo-circular", "Circular Crop", "A picture becomes a round avatar"))
    logo.add(scale_row(s, "finder-icon-size", "Logo Size", 14, 30, 1, lambda v: f"{round(v)} px",
                       subtitle="The top bar follows as you drag"))
    logo.add(switch_row(s, "finder-show-label", "Show the Label"))
    label = Adw.EntryRow(title="Label Text", text=s.get_string("finder-label"), show_apply_button=True)
    label.connect("apply", lambda e: s.set_string("finder-label", e.get_text().strip()))
    logo.add(label)
    page.add(logo)

    app = Adw.PreferencesGroup(title="App indicator")
    app.add(switch_row(s, "show-app-indicator", "App Indicator"))
    page.add(app)

    if engine:
        bar = Adw.PreferencesGroup(title="Top Bar")
        bar.add(choice_buttons(engine, "panel-backdrop-mode", "Backdrop",
                               [("none", "None (floating islands)"), ("adaptive-solid", "Adaptive (Solid on Window)"), ("always-blurred", "Always Frosted Blur")]))
        # the shell's glass, live: its frost and its tint (glassControls.js in the engine applies them)
        bar.add(switch_row(engine, "panel-blur-enabled", "Frosted Glass", "The blur behind the capsules, the dock and popovers"))
        bar.add(scale_row(engine, "panel-blur-sigma", "Frosted Blur Strength", 0, 64, 1,
                          lambda v: "Clear" if v < 0.5 else f"{round(v)}", subtitle="0 clear glass, 64 heavy frost; MK's own is 38"))
        bar.add(tint_row(engine))
        bar.add(scale_row(engine, "panel-tint-opacity", "Tint Opacity", 0, 45, 1, lambda v: f"{round(v)} %",
                          subtitle="Never application windows"))
        page.add(bar)

    dock = Adw.PreferencesGroup(title="Dock")
    if engine:
        dock.add(combo_row(engine, "dock-style", "Theme", [("spider-glow", "Spider-Verse Crimson Glow"),
                                                          ("obsidian-glass", "Obsidian Frosted Glass"),
                                                          ("crystal-clear", "Crystal Clear Translucent"),
                                                          ("tahoe-pill", "macOS Tahoe Pill"),
                                                          ("cyber-neon", "Cyberpunk Neon Edge"),
                                                          ("floating-icons", "Minimal Floating Icons (No Backplate)"),
                                                          ("cupertino-frost", "Cupertino Frost"),
                                                          ("minimal-flat", "Minimal Flat")]))
        dock.add(colour_row(engine, "dock-glow-color", "Glow Colour",
                            "The running dots and the focused app's glow; the edge of the glow themes"))
        dock.add(scale_row(engine, "dock-icon-size", "Icon Size", 36, 68, 2, lambda v: f"{round(v)} px"))
        dock.add(scale_row(engine, "dock-hover-scale", "Magnification", 1.0, 1.5, 0.02,
                           lambda v: "Off" if v < 1.005 else f"{v:.2f}x", "d", subtitle="Only the icon under the pointer"))
        dock.add(switch_row(engine, "dock-focused-raise", "Raise the Focused App",
                            "The app you're in sits a little higher and larger, with a soft glow"))
        dock.add(choice_buttons(engine, "dock-animation-style", "Dock Animation",
                                [("fade-scale", "Soft Fade"), ("elastic-slide", "Elastic Slide"),
                                 ("magnetic-wave", "Magnetic Wave"), ("instant-glass", "Instant Glass")]))
        dock.add(switch_row(engine, "dock-icon-glass", "Frosted Glass Icons",
                            "Each icon on a small pane of frosted glass"))
        dock.add(scale_row(engine, "dock-opacity", "Glass Opacity", 10, 95, 1, lambda v: f"{round(v)} %", "pct"))
        dock.add(scale_row(engine, "dock-corner-radius", "Corner Radius", 12, 32, 1, lambda v: f"{round(v)} px"))
        dock.add(combo_row(engine, "dock-indicator-style", "Running Indicator", [("glowing-dot", "Glowing Dot"),
                                                                                ("wide-pill", "Wide Pill Dash"),
                                                                                ("underline", "Subtle Underline")]))
    else:
        dock.set_description("MK Shell Engine isn't installed: run ./sync.sh (mk sync) once.")
    page.add(dock)
    return side_by_side([BarPreview(s)], page, 360)
