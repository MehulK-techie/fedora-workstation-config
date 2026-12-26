"""MK Settings › Island: the quick actions in the opened Dynamic Island, one set for each kind of work.

It writes the shell engine's own keys (island-profiles, island-profile) at once, and the island follows
live. The actions and their names are the same as in the extension (modules/islandActions.js);
tests/test_island_actions.py fails when the two differ."""
import shlex

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk  # noqa: E402

from mkcommon import widgets as W  # noqa: E402

SLOTS = 6
COMMAND = "command:"
ACTIONS = [
    ("snip", "Snip", "applets-screenshooter-symbolic", "Pick an area of the screen"),
    ("ocr", "Copy Text", "insert-text-symbolic", "Copy the words out of anything on the screen (OCR)"),
    ("windowShot", "Window", "focus-windows-symbolic", "A picture of the window you were in"),
    ("clipboard", "Clipboard", "edit-paste-symbolic", "Everything you copied (Super+V)"),
    ("note", "Quick Note", "document-edit-symbolic", "A line for MK Notes, without opening it"),
    ("shuffle", "Shuffle", "media-playlist-shuffle-symbolic", "Another wallpaper"),
    ("deepFocus", "Focus", "weather-clear-night-symbolic", "Deep Focus: quiet, dock away, a 50-minute session"),
    ("exam", "Exam", "dialog-password-symbolic", "Exam mode: no notifications, media paused, quiet power"),
    ("quiet", "Quiet", "notifications-disabled-symbolic", "Do Not Disturb"),
    ("caffeine", "Caffeine", "my-caffeine-on-symbolic", "Keep the screen awake"),
    ("nightLight", "Night Light", "night-light-symbolic", "Warmer colours"),
    ("mic", "Mute Mic", "microphone-sensitivity-muted-symbolic", "Switch the microphone off"),
    ("lock", "Lock", "system-lock-screen-symbolic", "Lock the screen"),
    ("monitor", "Monitor", "power-profile-performance-symbolic", "What the computer is busy with"),
    ("shortcuts", "Shortcuts", "input-keyboard-symbolic", "Every key that works now (Super+/)"),
]
KNOWN = {a[0]: a for a in ACTIONS}
# (Caffeine's own icon comes with its extension)
ICONS = {"caffeine": "display-brightness-symbolic"}


def command_parts(ident):
    """'command:Build|make all' -> ('Build', 'make all'); None when ident isn't one."""
    if not ident.startswith(COMMAND) or "|" not in ident:
        return None
    name, line = ident[len(COMMAND):].split("|", 1)
    return (name.strip() or line.split()[0], line.strip()) if line.strip() else None


def describe(ident):
    """(name, icon, what it does), also for an action this version doesn't know."""
    if ident in KNOWN:
        _id, name, icon, what = KNOWN[ident]
        return name, ICONS.get(ident, icon), what
    own = command_parts(ident)
    if own:
        return own[0], "utilities-terminal-symbolic", own[1]
    return ident, "dialog-question-symbolic", "Not in this version"


def command_dialog(window, done, name="", line="", title="Your own command"):
    """Asks for a name and a command line; DONE(name, line)."""
    dialog = Adw.AlertDialog(heading=title, body="A program and its options, as you'd type them in a terminal. ~ is your home folder.")
    group = Adw.PreferencesGroup()
    name_row, line_row = Adw.EntryRow(title="Name"), Adw.EntryRow(title="Command")
    name_row.set_text(name)
    line_row.set_text(line)
    group.add(name_row)
    group.add(line_row)
    dialog.set_extra_child(group)
    dialog.add_response("cancel", "Cancel")
    dialog.add_response("ok", "Save")
    dialog.set_response_appearance("ok", Adw.ResponseAppearance.SUGGESTED)
    dialog.set_default_response("ok")
    dialog.set_close_response("cancel")

    def usable(*_a):
        try:
            dialog.set_response_enabled("ok", bool(shlex.split(line_row.get_text())))
        except ValueError:                           # (a quote that isn't closed)
            dialog.set_response_enabled("ok", False)
    line_row.connect("changed", usable)
    usable()
    dialog.connect("response", lambda _d, r: r == "ok" and done(name_row.get_text().replace("|", " ").strip(), line_row.get_text().strip()))
    dialog.present(window)
    return dialog


class IslandPage:
    def __init__(self, window, settings):
        self.window = window
        self.settings = settings
        use = Adw.PreferencesGroup(title="Sets of actions", description="The pill in the island's header goes from one to the next; "
                                   "so do T in the open island and Super+Alt+I anywhere")
        self.group = Adw.PreferencesGroup()
        keys = Adw.PreferencesGroup(title="Keys", description="Super+I opens and closes the island, with the keyboard in it")
        for combo, what in (("Tab, Shift+Tab", "Dial, player, actions, header"), ("Arrows", "Move, or turn what's lit; with Shift, a little"),
                            ("1 to 4", "Volume, brightness, song, power mode"), ("[ and ]", "Island, Calendar, Notifications"),
                            ("Enter or Space", "Press; on the dial, play or pause"), ("Esc", "Back to your window")):
            row = Adw.ActionRow(title=what)
            row.add_suffix(Gtk.Label(label=combo, css_classes=["dim-label"]))
            keys.add(row)
        change = Adw.ButtonRow(title="Change the shortcuts…") if hasattr(Adw, "ButtonRow") else Adw.ActionRow(title="Change the shortcuts…", activatable=True)
        change.connect("activated", lambda *_: window.run_tool("show-shortcuts"))
        keys.add(change)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16, margin_top=24, margin_bottom=32, margin_start=24, margin_end=24)
        box.append(W.page_header("Island", "The six buttons beside the player, for what you're doing. Changes show at once."))
        for part in (use, self.group, keys):
            box.append(part)
        self.widget = W.scrolled(W.clamp(box, W.READING_WIDTH))
        self.rows = []
        if settings is None or "island-profiles" not in settings.props.settings_schema.list_keys():
            for part in (use, self.group):
                part.set_sensitive(False)
            use.set_description("MK Shell Engine isn't installed here: run ./sync.sh, then log in again")
            return
        # the set you edit is the one the island shows
        line = Gtk.Box(spacing=8)
        self.tabs = Gtk.Box(css_classes=["linked"], hexpand=True)
        line.append(self.tabs)
        for icon, tip, act in (("list-add-symbolic", "New set", self.add_set), ("document-edit-symbolic", "Rename", self.rename_set),
                               ("user-trash-symbolic", "Delete this set", self.delete_set)):
            b = Gtk.Button(icon_name=icon, tooltip_text=tip, css_classes=["flat"], valign=Gtk.Align.CENTER)
            b.connect("clicked", lambda _b, a=act: a())
            line.append(b)
        self.trash = b
        use.add(line)
        self.add_button = Gtk.MenuButton(icon_name="list-add-symbolic", tooltip_text="Add an action", css_classes=["flat"], valign=Gtk.Align.CENTER)
        self.group.set_header_suffix(self.add_button)
        for key in ("island-profiles", "island-profile"):
            settings.connect(f"changed::{key}", lambda *_: self.show())
        self.show()

    # ---- the settings
    def sets(self):
        return [(name, list(ids)) for name, ids in self.settings.get_value("island-profiles").unpack()]

    def index(self):
        names = [name for name, _ids in self.sets()]
        now = self.settings.get_string("island-profile")
        return names.index(now) if now in names else 0

    def save(self, sets, name=None):
        self.settings.set_value("island-profiles", GLib.Variant("a(sas)", sets))
        if name is not None:
            self.settings.set_string("island-profile", name)

    def change(self, edit):
        """EDIT(ids) changes the shown set's actions in place."""
        sets, i = self.sets(), self.index()
        edit(sets[i][1])
        self.save(sets)

    # ---- what's shown
    def show(self):
        sets = self.sets()
        if not sets:
            return
        i = self.index()
        while child := self.tabs.get_first_child():
            self.tabs.remove(child)
        first = None
        for n, (name, _ids) in enumerate(sets):
            b = Gtk.ToggleButton(label=name, active=n == i, group=first)
            first = first or b
            b.connect("toggled", lambda btn, name=name: btn.get_active() and self.settings.set_string("island-profile", name))
            self.tabs.append(b)
        self.trash.set_sensitive(len(sets) > 1)
        name, ids = sets[i]
        for row in self.rows:
            self.group.remove(row)
        self.group.set_title(GLib.markup_escape_text(name))
        self.group.set_description(f"{len(ids)} of {SLOTS}, in the order you see them: left to right, then down")
        self.rows = [self._row(n, ident, len(ids)) for n, ident in enumerate(ids[:SLOTS])]
        for row in self.rows:
            self.group.add(row)
        self.add_button.set_sensitive(len(ids) < SLOTS)
        self.add_button.set_popover(self._picker(lambda ident: self.change(lambda x: x.append(ident)), ids))

    def _row(self, n, ident, count):
        name, icon, what = describe(ident)
        row = Adw.ActionRow(title=GLib.markup_escape_text(name), subtitle=GLib.markup_escape_text(what))
        row.add_prefix(Gtk.Image(icon_name=icon))

        def button(icon_name, tip, act, on=True):
            b = Gtk.Button(icon_name=icon_name, tooltip_text=tip, css_classes=["flat"], valign=Gtk.Align.CENTER, sensitive=on)
            b.connect("clicked", lambda *_: act())
            row.add_suffix(b)
        button("go-up-symbolic", "Earlier", lambda: self.move(n, -1), n > 0)
        button("go-down-symbolic", "Later", lambda: self.move(n, 1), n < count - 1)
        swap = Gtk.MenuButton(icon_name="view-refresh-symbolic", tooltip_text="Another action here", css_classes=["flat"], valign=Gtk.Align.CENTER)
        swap.set_create_popup_func(lambda m: m.set_popover(self._picker(lambda new: self.change(lambda x: x.__setitem__(n, new)), self.sets()[self.index()][1])))
        row.add_suffix(swap)
        button("list-remove-symbolic", "Take it out", lambda: self.change(lambda x: x.pop(n)))
        return row

    def move(self, n, by):
        self.change(lambda x: x.insert(n + by, x.pop(n)))

    def _picker(self, pick, taken):
        """A popover with every action that isn't in the set yet, and a command of your own."""
        pop = Gtk.Popover(css_classes=["menu"])
        column = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)

        def item(icon, name, tip, act):
            line = Gtk.Box(spacing=10)
            line.append(Gtk.Image(icon_name=icon))
            line.append(Gtk.Label(label=name, xalign=0, hexpand=True))
            b = Gtk.Button(child=line, css_classes=["flat"], tooltip_text=tip)
            b.connect("clicked", lambda *_: (pop.popdown(), act()))
            column.append(b)
        for ident, _name, _icon, _what in ACTIONS:
            if ident not in taken:
                name, icon, what = describe(ident)
                item(icon, name, what, lambda ident=ident: pick(ident))
        column.append(Gtk.Separator(margin_top=4, margin_bottom=4))
        item("utilities-terminal-symbolic", "Your own command…", "Any program, with a name of your choice",
             lambda: command_dialog(self.window, lambda name, line: pick(f"{COMMAND}{name or line.split()[0]}|{line}")))
        pop.set_child(Gtk.ScrolledWindow(child=column, propagate_natural_height=True, propagate_natural_width=True, max_content_height=420,
                                         hscrollbar_policy=Gtk.PolicyType.NEVER))
        return pop

    # ---- the sets
    def _ask_name(self, title, text, done):
        dialog = Adw.AlertDialog(heading=title)
        entry = Gtk.Entry(text=text, activates_default=True, max_length=24, placeholder_text="Name")
        dialog.set_extra_child(entry)
        dialog.add_response("cancel", "Cancel")
        dialog.add_response("ok", "Save")
        dialog.set_response_appearance("ok", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response("ok")

        def answered(_d, response):
            name = entry.get_text().strip()
            if response == "ok" and name:
                done(name)
        dialog.connect("response", answered)
        dialog.present(self.window)
        return dialog

    def add_set(self):
        self._ask_name("New set of actions", "", self.new_set)

    def new_set(self, name):
        sets = self.sets()
        if name in [n for n, _ids in sets]:
            self.window.say(f"There's a set called {name} already")
            return
        self.save([*sets, (name, ["snip", "clipboard", "note"])], name)

    def rename_set(self):
        self._ask_name("Rename this set", self.sets()[self.index()][0], self.rename_to)

    def rename_to(self, name):
        sets, i = self.sets(), self.index()
        if name in [n for k, (n, _ids) in enumerate(sets) if k != i]:
            self.window.say(f"There's a set called {name} already")
            return
        sets[i] = (name, sets[i][1])
        self.save(sets, name)

    def delete_set(self):
        sets, i = self.sets(), self.index()
        if len(sets) < 2:
            return
        gone = sets.pop(i)
        self.save(sets, sets[max(0, i - 1)][0])
        toast = Adw.Toast(title=f"{GLib.markup_escape_text(gone[0])} deleted", button_label="Undo")
        toast.connect("button-clicked", lambda *_: self.save([*self.sets()[:i], gone, *self.sets()[i:]], gone[0]))
        self.window.toast.add_toast(toast)
