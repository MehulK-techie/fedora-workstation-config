"""MK Settings › Touchpad Gestures: what each swipe and pinch with 3 or 4 fingers does. It writes MK Shell Engine's
own keys (gesture-*), and the shell follows at once. The lists are in mkworkstation/gestures.py."""
import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

from mkcommon import widgets as W  # noqa: E402

from . import gestures as G  # noqa: E402
from .island_page import command_dialog, command_parts  # noqa: E402
from .keycapture import CSS, KeyCaptureDialog, key_label  # noqa: E402

ICONS = {"up": "go-up-symbolic", "down": "go-down-symbolic", "left": "go-previous-symbolic", "right": "go-next-symbolic",
         "in": "view-restore-symbolic", "out": "view-fullscreen-symbolic"}
OWN_KEYS, OWN_COMMAND = "A shortcut…", "A command…"


class GesturesPage:
    def __init__(self, window, settings):
        self.window = window
        self.settings = settings
        self.filling = False
        self.rows = {}
        provider = Gtk.CssProvider()
        provider.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16, margin_top=24, margin_bottom=32, margin_start=24, margin_end=24)
        box.append(W.page_header("Touchpad Gestures", "What 3 and 4 fingers do. Changes work at once."))
        self.widget = W.scrolled(W.clamp(box, W.READING_WIDTH))
        if settings is None or G.key(3, "up") not in settings.props.settings_schema.list_keys():
            box.append(Adw.StatusPage(icon_name="input-touchpad-symbolic", title="MK Shell Engine isn't installed here",
                                      description="Run ./sync.sh, then log in again"))
            return
        self.shell = Gio.Settings(schema_id="org.gnome.shell") if Gio.SettingsSchemaSource.get_default().lookup("org.gnome.shell", True) else None
        self.banner = Adw.Banner(title="Touchpad Gesture Customization is on, so its gestures are used, not these", button_label="Use These")
        self.banner.connect("button-clicked", lambda *_: self.take_over())
        box.append(self.banner)
        if self.shell:
            for name in ("enabled-extensions", "disabled-extensions"):
                self.shell.connect(f"changed::{name}", lambda *_: self.show_other())
        self.show_other()

        first = Adw.PreferencesGroup(title="Start from", description="A preset sets all of them; then change any one")
        self.presets = Gtk.Box(css_classes=["linked"], homogeneous=True)
        self.buttons = {}
        lead = None
        for ident, name in G.PRESET_NAMES:
            b = Gtk.ToggleButton(label=name, group=lead)
            lead = lead or b
            b.connect("toggled", lambda btn, ident=ident: btn.get_active() and not self.filling and G.apply(settings, ident))
            self.buttons[ident] = b
            self.presets.append(b)
        self.own = Gtk.ToggleButton(group=lead)                  # (lit when the settings are a mix of your own: never shown)
        first.add(self.presets)
        box.append(first)

        for n in G.FINGERS:
            group = Adw.PreferencesGroup(title=f"{n} fingers")
            for direction, name in G.DIRECTIONS:
                group.add(self._row(n, direction, name))
            box.append(group)

        feel = Adw.PreferencesGroup(title="Feel")
        slider = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.5, 2.0, 0.1)
        slider.set_size_request(220, -1)
        slider.set_valign(Gtk.Align.CENTER)
        slider.add_mark(1.0, Gtk.PositionType.BOTTOM, None)
        settings.bind("gesture-sensitivity", slider.get_adjustment(), "value", Gio.SettingsBindFlags.DEFAULT)
        row = Adw.ActionRow(title="Sensitivity", subtitle="To the right, a shorter swipe is enough")
        row.add_suffix(slider)
        feel.add(row)
        for axis, title, off in (("horizontal", "Natural direction, left and right", "Off: a swipe left does what Right says, and the other way round"),
                                 ("vertical", "Natural direction, up and down", "Off: a swipe up does what Down says, and the other way round")):
            row = Adw.SwitchRow(title=title, subtitle=off)
            settings.bind(f"gesture-natural-{axis}", row, "active", Gio.SettingsBindFlags.DEFAULT)
            feel.add(row)
        box.append(feel)
        box.append(Gtk.Label(label="Up for the Overview and left and right for desktops follow your fingers all the way, as in GNOME; those two keep "
                             "GNOME's own speed. Inside the Overview, swipes always go through desktops and the app grid.",
                             wrap=True, xalign=0, css_classes=["dim-label", "caption"]))
        self._changed = settings.connect("changed", lambda _s, name: name.startswith("gesture-") and self.show())
        self.show()

    def _row(self, n, direction, name):
        row = Adw.ComboRow(title=name)
        row.add_prefix(Gtk.Image(icon_name=ICONS[direction]))
        row.set_model(Gtk.StringList())
        row.connect("notify::selected", lambda *_: self.filling or self.picked(n, direction))
        self.rows[(n, direction)] = row
        return row

    # ---- what's shown
    def show(self):
        self.filling = True
        try:
            self.buttons.get(G.current(self.settings), self.own).set_active(True)
            for (n, direction), row in self.rows.items():
                now = self.settings.get_string(G.key(n, direction))
                own = None
                if now.startswith(G.KEYS):
                    own = key_label(now[len(G.KEYS):])
                elif command_parts(now):
                    own = command_parts(now)[0]
                names = [name for _id, name in G.ACTIONS] + [OWN_KEYS, OWN_COMMAND] + ([own] if own else [])
                model = row.get_model()
                if [model.get_string(i) for i in range(model.get_n_items())] != names:
                    row.set_model(Gtk.StringList.new(names))
                ids = [ident for ident, _name in G.ACTIONS]
                row.set_selected(len(names) - 1 if own else ids.index(now) if now in ids else 0)
                row.set_subtitle(GLib.markup_escape_text(command_parts(now)[1]) if command_parts(now) else "")
        finally:
            self.filling = False

    # ---- what's picked
    def picked(self, n, direction):
        at = self.rows[(n, direction)].get_selected()
        if at < len(G.ACTIONS):
            self.set(n, direction, G.ACTIONS[at][0])
            return
        if at > len(G.ACTIONS) + 1:
            return                                               # (the one that's already set)
        self.show()                                              # (as it was, until there's an answer)
        if at == len(G.ACTIONS):
            self.ask = KeyCaptureDialog("A shortcut", False, lambda _a: [],
                                        lambda mode, accel: self.set(n, direction, G.KEYS + accel if mode == "replace" and accel else "nothing"))
            self.ask.present(self.window)
        else:
            old = command_parts(self.settings.get_string(G.key(n, direction))) or ("", "")
            self.ask = command_dialog(self.window, lambda name, line: self.set(n, direction, f"{G.COMMAND}{name or line.split()[0]}|{line}"), *old)

    def set(self, n, direction, action):
        self.settings.set_string(G.key(n, direction), action)

    # ---- the other extension
    def show_other(self):
        self.banner.set_revealed(bool(self.shell) and G.OTHER in self.shell.get_strv("enabled-extensions")
                                 and G.OTHER not in self.shell.get_strv("disabled-extensions"))

    def take_over(self):
        self.shell.set_strv("enabled-extensions", [u for u in self.shell.get_strv("enabled-extensions") if u != G.OTHER])
        self.window.say("Touchpad Gesture Customization is off. To go back, switch it on in Extensions")
