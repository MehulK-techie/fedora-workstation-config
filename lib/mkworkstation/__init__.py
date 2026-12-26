"""Shared helpers for MK Workstation's own tools.

- brand(): the name shown in MK windows (config/brand.conf, then your
  ~/.config/mk-workstation/brand.conf).
- Shortcuts: the catalogue in config/shortcuts.conf plus your changes in
  ~/.config/mk-workstation/shortcuts.conf, applied to GNOME with apply().

sync.sh installs this package and the config folder side by side in
~/.local/share/mk-workstation/, so the defaults are always the ones of the
installed version.
"""
import os
import re
import shlex
import shutil
import subprocess
import sys
from dataclasses import dataclass, replace
from pathlib import Path

from gi.repository import Gio, GLib

HOME = Path.home()
CONFIG_DIR = Path(GLib.get_user_config_dir()) / "mk-workstation"
DATA_DIR = Path(GLib.get_user_data_dir()) / "mk-workstation"
DEFAULTS_DIR = Path(__file__).resolve().parents[2] / "config"

BRAND_FILE = CONFIG_DIR / "brand.conf"
OVERRIDES_FILE = CONFIG_DIR / "shortcuts.conf"
DEFAULT_SHORTCUTS = DEFAULTS_DIR / "shortcuts.conf"

MEDIA_KEYS = "org.gnome.settings-daemon.plugins.media-keys"
CUSTOM_SCHEMA = MEDIA_KEYS + ".custom-keybinding"
CUSTOM_BASE = "/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/"
KEYBINDING_SCHEMAS = [
    "org.gnome.desktop.wm.keybindings",
    "org.gnome.shell.keybindings",
    "org.gnome.mutter.keybindings",
    "org.gnome.mutter.wayland.keybindings",
    MEDIA_KEYS,
]
# Command shortcuts for programs MK doesn't install itself. Without the program they are off, not broken:
# no key is set for them, and the next sync after installing it brings the key.
OPTIONAL = {"spidey", "taskmgr"}
LOCK = f"{MEDIA_KEYS} screensaver"
EXTENSION_DIRS = [Path(GLib.get_user_data_dir()) / "gnome-shell/extensions",
                  Path("/usr/share/gnome-shell/extensions")]


# ---------------------------------------------------------------- branding
def _read_kv(path):
    values = {}
    try:
        for line in Path(path).read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    except OSError:
        pass
    return values


def brand():
    """(name, short tag), e.g. ("MK Workstation", "MK")."""
    values = {"NAME": "MK Workstation", "SHORT": "MK"}
    values.update(_read_kv(DEFAULTS_DIR / "brand.conf"))
    values.update({k: v for k, v in _read_kv(BRAND_FILE).items() if v})
    return values["NAME"], values["SHORT"]


def set_brand(name, short):
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    BRAND_FILE.write_text(
        "# Your name for MK Workstation (mk rename, or the Companion's menu).\n"
        f"NAME={name.strip()}\nSHORT={short.strip()}\n")


# ---------------------------------------------------------------- catalogue
# What the Shortcuts window shows first, as Super+/ does (modules/shortcutRows.js ESSENTIALS)
ESSENTIALS = [
    "org.gnome.shell.extensions.mk-shell-engine command-palette", "org.gnome.shell.keybindings toggle-overview",
    "org.gnome.shell.extensions.mk-shell-engine control-card", "org.gnome.shell.extensions.mk-indicator clipboard-history",
    "org.gnome.shell.keybindings show-screenshot-ui", "org.gnome.desktop.wm.keybindings switch-windows",
    "org.gnome.desktop.wm.keybindings close", "org.gnome.shell.extensions.mk-shell-engine snap-layouts",
    "org.gnome.desktop.wm.keybindings show-desktop", "org.gnome.desktop.wm.keybindings switch-to-workspace-1",
    "org.gnome.settings-daemon.plugins.media-keys home", "custom:browser", "custom:terminal", "custom:mknotes",
    "org.gnome.settings-daemon.plugins.media-keys screensaver"]


@dataclass
class Shortcut:
    group: str
    label: str
    target: str
    keys: list
    overridden: bool = False
    user_added: bool = False

    @property
    def kind(self):
        if self.target.startswith("custom:"):
            return "custom"
        return "ext" if self.target.startswith("ext:") else "gsettings"

    @property
    def ident(self):
        """What two lines must share to describe the same shortcut."""
        if self.kind == "custom":
            return self.target.split()[0]
        parts = self.target.split()
        return " ".join(parts[-2:])

    @property
    def custom_id(self):
        return self.target.split()[0][len("custom:"):]

    @property
    def command(self):
        return self.target.split(None, 1)[1] if " " in self.target else ""

    @property
    def uuid(self):
        return self.target.split()[0][len("ext:"):] if self.kind == "ext" else ""

    @property
    def schema(self):
        return self.target.split()[-2] if self.kind != "custom" else CUSTOM_SCHEMA

    @property
    def keyname(self):
        return self.target.split()[-1] if self.kind != "custom" else "binding"

    @property
    def hidden(self):
        return self.group == "-"

    def line(self):
        return f"{self.group} | {self.label} | {self.target} | {', '.join(self.keys)}"


def parse(path):
    shortcuts = []
    try:
        lines = Path(path).read_text().splitlines()
    except OSError:
        return shortcuts
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 4:
            continue
        # Commands may contain "|": group and label come first, keys last.
        target = " | ".join(parts[2:-1]) if parts[2].startswith("custom:") else "|".join(parts[2:-1])
        keys = [k.strip() for k in parts[-1].split(",") if k.strip()]
        shortcuts.append(Shortcut(parts[0], parts[1], target, keys))
    return shortcuts


def load_shortcuts():
    """Defaults with your overrides applied; shortcuts you added come last."""
    merged = {s.ident: s for s in parse(DEFAULT_SHORTCUTS)}
    order = list(merged)
    for o in parse(OVERRIDES_FILE):
        if o.ident in merged:
            base = merged[o.ident]
            merged[o.ident] = replace(o, group=o.group or base.group,
                                      label=o.label or base.label, overridden=True)
        else:
            merged[o.ident] = replace(o, overridden=True, user_added=True)
            order.append(o.ident)
    return [merged[i] for i in order]


def default_for(ident):
    return next((s for s in parse(DEFAULT_SHORTCUTS) if s.ident == ident), None)


def _write_overrides(shortcuts):
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    header = ("# Your shortcut changes, applied on top of MK's defaults by `mk sync`\n"
              "# and the Shortcuts window (Super+/, More…). Same format as config/shortcuts.conf.\n")
    OVERRIDES_FILE.write_text(header + "".join(s.line() + "\n" for s in shortcuts))


def save_override(shortcut):
    items = [s for s in parse(OVERRIDES_FILE) if s.ident != shortcut.ident]
    items.append(shortcut)
    _write_overrides(items)


def remove_override(ident):
    _write_overrides([s for s in parse(OVERRIDES_FILE) if s.ident != ident])


def clear_overrides(keep_added=True):
    defaults = {s.ident for s in parse(DEFAULT_SHORTCUTS)}
    _write_overrides([s for s in parse(OVERRIDES_FILE)
                      if keep_added and s.ident not in defaults])


# ---------------------------------------------------------------- GNOME side
def resolve_command(command):
    """Expand ~ and the @terminal / @browser / @monitor placeholders. '' if unavailable."""
    words = command.split()
    if not words:
        return ""
    if words[0] == "@terminal":
        term = next((t for t in ("ptyxis", "kgx", "gnome-terminal") if shutil.which(t)), "")
        return " ".join([term] + words[1:]) if term else ""
    if words[0] == "@monitor":
        for app in ("gnome-system-monitor", "missioncenter", "resources"):
            if shutil.which(app):
                return app
        for app in ("io.missioncenter.MissionCenter", "net.nokyan.Resources"):
            if command_available(f"flatpak run {app}"):
                return f"flatpak run {app}"
        return ""
    if words[0] == "@browser":
        try:
            desktop = subprocess.run(["xdg-settings", "get", "default-web-browser"],
                                     capture_output=True, text=True, timeout=5).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            desktop = ""
        return f"gtk-launch {desktop.removesuffix('.desktop')}" if desktop else ""
    return " ".join(str(HOME) + w[1:] if w.startswith("~/") else w for w in words)


def command_available(command):
    resolved = resolve_command(command)
    if not resolved:
        return False
    try:
        words = shlex.split(resolved)
    except ValueError:
        return False
    if words[:2] == ["flatpak", "run"] and len(words) > 2:
        app = words[2]
        return any(Path(d, app).exists() for d in
                   (HOME / ".local/share/flatpak/app", "/var/lib/flatpak/app"))
    return bool(shutil.which(words[0]))


def _ext_source(uuid):
    default = Gio.SettingsSchemaSource.get_default()
    for base in EXTENSION_DIRS:
        schemas = base / uuid / "schemas"
        if (schemas / "gschemas.compiled").exists():
            return Gio.SettingsSchemaSource.new_from_directory(str(schemas), default, False)
    return default


def settings_for(shortcut):
    """(Gio.Settings, key) for a shortcut, or (None, None) if not installed."""
    if shortcut.kind == "custom":
        path = f"{CUSTOM_BASE}mk-{shortcut.custom_id}/"
        return Gio.Settings.new_with_path(CUSTOM_SCHEMA, path), "binding"
    source = _ext_source(shortcut.uuid) if shortcut.kind == "ext" else \
        Gio.SettingsSchemaSource.get_default()
    schema = source.lookup(shortcut.schema, True) if source else None
    if schema is None:
        return None, None
    for key in shortcut.keyname.split("|"):
        if schema.has_key(key):
            return Gio.Settings.new_full(schema, None, None), key
    return None, None


def extension_enabled(uuid):
    shell = Gio.Settings.new("org.gnome.shell")
    return uuid in shell.get_strv("enabled-extensions") and \
        uuid not in shell.get_strv("disabled-extensions")


def live_keys(shortcut):
    settings, key = settings_for(shortcut)
    if settings is None:
        return []
    if shortcut.kind == "custom":
        value = settings.get_string("binding")
        return [value] if value else []
    return [k for k in settings.get_strv(key) if k]


def _register_custom_path(path):
    media = Gio.Settings.new(MEDIA_KEYS)
    paths = media.get_strv("custom-keybindings")
    if path not in paths:
        media.set_strv("custom-keybindings", paths + [path])


def apply(shortcut):
    """Write one shortcut to GNOME. False if its app or extension is missing."""
    settings, key = settings_for(shortcut)
    if settings is None:
        return False
    keys = list(shortcut.keys)
    if shortcut.kind == "custom":
        command = resolve_command(shortcut.command)
        if shortcut.custom_id in OPTIONAL and not command_available(shortcut.command):
            if settings.props.path in Gio.Settings.new(MEDIA_KEYS).get_strv("custom-keybindings"):
                remove_custom(shortcut.custom_id)
            return False
        if not command:
            return False
        settings.set_string("name", shortcut.label)
        settings.set_string("command", command)
        settings.set_string("binding", keys[0] if keys else "")
        _register_custom_path(settings.props.path)
        return True
    if key == "power-off" and "XF86PowerOff" not in keys:
        keys.append("XF86PowerOff")
    settings.set_strv(key, keys)
    return True


def find(ident):
    """The shortcut the list calls IDENT ("schema key" or "custom:id"), also one of GNOME's that MK says nothing about."""
    found = next((s for s in load_shortcuts() if s.ident == ident or (s.kind != "custom" and ident.split()[:-1] == s.ident.split()[:-1]
                                                                     and ident.split()[-1] in s.keyname.split("|"))), None)
    if found is None and len(ident.split()) == 2:
        schema = Gio.SettingsSchemaSource.get_default().lookup(ident.split()[0], True)
        if schema and schema.has_key(ident.split()[1]):
            found = Shortcut("Your shortcuts", schema.get_key(ident.split()[1]).get_summary() or ident.split()[1], ident, [])
    return found


def change_keys(ident, keys):
    """New keys for one action, kept with your own changes. False when it can't be done here."""
    if ident.startswith("/"):                        # (a command shortcut made elsewhere: it lives in GNOME only)
        Gio.Settings.new_with_path(CUSTOM_SCHEMA, ident).set_string("binding", keys[0] if keys else "")
        return True
    found = find(ident)
    if found is None:
        return False
    new = Shortcut(found.group, found.label, found.target, list(keys))
    save_override(new)
    return apply(new)


def remove_custom(custom_id):
    path = f"{CUSTOM_BASE}mk-{custom_id}/"
    settings = Gio.Settings.new_with_path(CUSTOM_SCHEMA, path)
    for key in ("name", "command", "binding"):
        settings.reset(key)
    media = Gio.Settings.new(MEDIA_KEYS)
    media.set_strv("custom-keybindings",
                   [p for p in media.get_strv("custom-keybindings") if p != path])


def apply_all(verbose=False, only_new=None):
    """Every shortcut, or with only_new (a ledger file's path) only the ones never applied on this
    account before: an update brings MK's new shortcuts and leaves every key you changed alone.
    Each one applied is noted in the ledger."""
    skipped = []
    shortcuts = load_shortcuts()
    done = set()
    if only_new:
        try:
            done = set(Path(only_new).read_text().splitlines())
        except OSError:
            pass
    applied = []
    registered = set(Gio.Settings.new(MEDIA_KEYS).get_strv("custom-keybindings"))
    for shortcut in shortcuts:
        if only_new and shortcut.ident in done:
            # self-heal: a command shortcut whose slot vanished from GNOME's list (a restore, a reset)
            # is put back, though the ledger says it was applied once
            if shortcut.kind != "custom" or f"{CUSTOM_BASE}mk-{shortcut.custom_id}/" in registered:
                continue
        if not apply(shortcut):
            skipped.append(shortcut.label)
        else:
            applied.append(shortcut.ident)
    if only_new:
        ledger = Path(only_new)
        ledger.parent.mkdir(parents=True, exist_ok=True)
        ledger.write_text("\n".join(sorted(done | set(applied))) + "\n")
        if verbose and applied:
            print(f"    [+] New shortcuts: {len(applied)}")
    # Command shortcuts MK used to set and no longer lists (e.g. Obsidian, now
    # MK Notes): remove their slots so the keys don't keep an old action.
    wanted = {s.custom_id for s in shortcuts if s.kind == "custom"}
    media = Gio.Settings.new(MEDIA_KEYS)
    for path in media.get_strv("custom-keybindings"):
        if path.startswith(f"{CUSTOM_BASE}mk-") and path[len(CUSTOM_BASE) + 3:].rstrip("/") not in wanted:
            remove_custom(path[len(CUSTOM_BASE) + 3:].rstrip("/"))
    Gio.Settings.sync()
    if verbose and skipped:
        print("    [*] Skipped (app or extension not installed): " + ", ".join(skipped))
    return skipped


# ---------------------------------------------------------------- one key, one action
MODIFIERS = {"control": "ctrl", "primary": "ctrl", "ctl": "ctrl", "mod4": "super", "mod1": "alt", "shft": "shift"}


def normalize(accel):
    """The same value for every spelling of one key press ('<Control><Super>D', '<super><Primary>d'),
    None for no key. Above_Tab is GNOME's name for the key over Tab: the grave accent's on most layouts."""
    if not accel or accel == "disabled":
        return None
    mods = frozenset(MODIFIERS.get(m, m) for m in re.findall(r"<(\w+)>", accel.lower()))
    key = accel.rsplit(">", 1)[-1].lower()
    return (mods, "grave" if key == "above_tab" else key) if key else None


class Action:
    """One thing a key press can do: a GNOME or extension key, or a command."""

    def __init__(self, ident, settings, key, label, path=""):
        self.ident, self.settings, self.key, self.label, self.path = ident, settings, key, label, path

    @property
    def owner(self):
        """What the Shortcuts window calls this action internally."""
        return self.path or self.ident

    @property
    def keys(self):
        value = [self.settings.get_string(self.key)] if self.path else self.settings.get_strv(self.key)
        return [k for k in value if k]

    @keys.setter
    def keys(self, value):
        if self.path:
            self.settings.set_string(self.key, value[0] if value else "")
        else:
            self.settings.set_strv(self.key, value)


def actions():
    """Every action that can hold a key: GNOME's lists, all command shortcuts, and the extension
    shortcuts of the catalogue whose extension is on. GNOME's *-static keys repeat hardware keys by
    design and are left out."""
    found = []
    source = Gio.SettingsSchemaSource.get_default()
    for schema_id in KEYBINDING_SCHEMAS:
        schema = source.lookup(schema_id, True)
        if schema is None:
            continue
        settings = Gio.Settings.new(schema_id)
        for key in schema.list_keys():
            if not key.endswith("-static") and key != "custom-keybindings" and \
                    schema.get_key(key).get_value_type().dup_string() == "as":
                found.append(Action(f"{schema_id} {key}", settings, key, key))
    if source.lookup(MEDIA_KEYS, True):
        for path in Gio.Settings.new(MEDIA_KEYS).get_strv("custom-keybindings"):
            settings = Gio.Settings.new_with_path(CUSTOM_SCHEMA, path)
            slot = path.rstrip("/").rsplit("/", 1)[-1]
            ident = f"custom:{slot[3:]}" if slot.startswith("mk-") else path
            found.append(Action(ident, settings, "binding", settings.get_string("name") or slot, path))
    for shortcut in load_shortcuts():
        if shortcut.kind == "ext" and extension_enabled(shortcut.uuid):
            settings, key = settings_for(shortcut)
            if settings is not None:
                found.append(Action(shortcut.ident, settings, key, shortcut.label))
    return found


def clashes(found=None):
    """{key press: [the actions that hold it]} for every key held by more than one."""
    held = {}
    for action in actions() if found is None else found:
        for accel in {normalize(k): k for k in action.keys if normalize(k)}:
            held.setdefault(accel, []).append(action)
    return {accel: owners for accel, owners in held.items() if len(owners) > 1}


def belongs(shortcut):
    """Is SHORTCUT one that can do something on this computer? Not: one of an extension that is off or not
    installed (Tiling Assistant's, while the engine tiles), a GNOME key this version hasn't got, a program
    that isn't MK's and isn't here; nor GNOME's own tiling keys while Tiling Assistant has taken them."""
    if shortcut.user_added:
        return True
    if shortcut.kind == "ext" and not extension_enabled(shortcut.uuid):
        return False
    if shortcut.kind == "custom":
        return shortcut.custom_id not in OPTIONAL or command_available(shortcut.command)
    if settings_for(shortcut)[0] is None:
        return False
    return not (shortcut.keys and not shortcut.overridden and not live_keys(shortcut) and shortcut.kind == "gsettings"
                and extension_enabled("tiling-assistant@leleat-on-github") and re.search(r"tiled|maximize$", shortcut.keyname))


def changed_elsewhere(shortcut, live=None):
    """Were SHORTCUT's keys changed without MK (GNOME Settings, gsettings)? Spelling and order don't count,
    nor what MK itself adds (the power button) or settled (a key another action holds now)."""
    if shortcut.overridden or shortcut.user_added or \
            (shortcut.kind == "custom" and not command_available(shortcut.command)):       # (never set)
        return False
    default = default_for(shortcut.ident)
    if default is None:
        return False
    now = {normalize(k) for k in (live_keys(shortcut) if live is None else live)} - {None, normalize("XF86PowerOff")}
    wanted = {normalize(k) for k in (default.keys[:1] if shortcut.kind == "custom" else default.keys)} - {None}
    return now != wanted


def describe_key(accel):
    mods, key = accel
    return "+".join([m.capitalize() for m in ("super", "ctrl", "shift", "alt") if m in mods]
                    + [key.upper() if len(key) == 1 else key.capitalize()])


def resolve_clashes():
    """Leave every key with one action, and say what changed. Who keeps a key: the one you gave it to
    (your shortcuts.conf), then Super+L's lock, then the one config/shortcuts.conf gives it to. A
    command shortcut of your own is only touched when its program is gone; two actions MK says nothing
    about are left as they are. An action that would end up with no key gets its keys from the
    catalogue back, if they're free. Returns (what was done, the clashes that stay)."""
    catalogue = {s.ident: s for s in load_shortcuts()}
    done = []

    def rank(action, accel):
        entry = catalogue.get(action.ident)
        listed = entry is not None and accel in map(normalize, entry.keys)
        if listed and entry.overridden:
            return 3
        if action.ident == LOCK and accel == normalize("<Super>l"):
            return 2
        return 1 if listed else 0

    found = actions()
    for accel, owners in clashes(found).items():
        if any("tiling-assistant" in a.ident for a in owners):
            continue                      # (it takes GNOME's tiling keys while it runs, and gives them back)
        ranks = [rank(a, accel) for a in owners]
        best = max(ranks)
        if best == 0 or ranks.count(best) > 1:
            continue
        winner = owners[ranks.index(best)]
        for action in owners:
            if action is winner:
                continue
            if action.path and not action.ident.startswith("custom:"):
                command = action.settings.get_string("command")
                # (CopyQ was MK's clipboard history before the Clipboard Deck)
                if command_available(command) and not (command.startswith("copyq") and "clipboard-history" in winner.ident):
                    continue
            action.keys = [k for k in action.keys if normalize(k) != accel]
            done.append(f"{describe_key(accel)}: {winner.label} keeps it, taken off {action.label}")
            entry = catalogue.get(action.ident)
            if entry is not None and not action.keys:
                taken = {normalize(k) for a in found if a is not action for k in a.keys}
                action.keys = [k for k in entry.keys if normalize(k) not in taken][:1 if action.path else None]
    Gio.Settings.sync()
    return done, clashes(found)


def verify_hook(app, before=None):
    """scripts/verify.sh --screenshots: let mkcommon.verify shoot APP's first window.
    A no-op unless MK_VERIFY_SCREENSHOT is set (and harmless if mkcommon isn't installed)."""
    if not os.environ.get("MK_VERIFY_SCREENSHOT"):
        return
    common = Path(__file__).resolve().parent.parent.parent / "apps/common"
    if (common / "mkcommon").is_dir() and str(common) not in sys.path:
        sys.path.insert(0, str(common))
    try:
        from mkcommon import verify
    except ImportError:
        return
    verify.auto(app, before=before)
