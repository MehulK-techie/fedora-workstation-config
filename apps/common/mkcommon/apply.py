"""Turn config.json into live settings: the shell preset, the engine's modules, hidden apps.

  python3 -m mkcommon.apply plan          KEY<TAB>GVARIANT lines for mk-shell-engine (sync.sh)
  python3 -m mkcommon.apply engine        write them now with Gio.Settings (Control Center)
  python3 -m mkcommon.apply hidden-apps   desktop ids whose launcher gets NoDisplay=true
  python3 -m mkcommon.apply preset NAME   set "preset" in config.json, then apply (one click)

The preset (presets/<name>.json) sets the look; config.json's "shell" overrides individual
values on top; "modules" turns engine modules off (the engine's disabled-modules key).
"""
import json
import sys

from . import config
from .paths import DATA_HOME, shared

ENGINE_UUID = "mk-shell-engine@mehulk"
ENGINE_SCHEMA = "org.gnome.shell.extensions.mk-shell-engine"
PRESETS = ("mac-glass", "hypr-minimal", "fedora-clean")
# config.json "shell" keys -> engine keys
SHELL_KEYS = {"blur": "blur", "dockIconSize": "dock-icon-size", "dockHoverScale": "dock-hover-scale"}
# config.json "apps" keys -> launchers
APP_IDS = {"notes": "io.github.mehulk.MkNotes", "controlCenter": "io.github.mehulk.MkCenter",
           "photoBooth": "io.github.mehulk.MkCamera", "focusTimer": "io.github.mehulk.MkTimer",
           "vault": "io.github.mehulk.MkVault", "speedtest": "io.github.mehulk.MkSpeedtest",
           "screensaver": "io.github.mehulk.MkScreensaver", "shortcuts": "io.github.mehulk.MkShortcuts",
           "companion": "io.github.mehulk.MkCompanion", "ocr": "io.github.mehulk.MkOcr",
           "tour": "io.github.mehulk.MkTour"}


def preset(name):
    try:
        with open(shared(f"presets/{name}.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"engine": {}}


def engine_values(cfg=None):
    cfg = cfg or config.load()
    name = cfg.get("preset") if cfg.get("preset") in PRESETS else "mac-glass"
    values = dict(preset(name).get("engine", {}))
    values["shell-preset"] = name
    for key, engine_key in SHELL_KEYS.items():
        if key in cfg.get("shell", {}):
            values[engine_key] = cfg["shell"][key]
    values["disabled-modules"] = sorted(k for k, on in cfg.get("modules", {}).items() if on is False)
    return values


def gvariant(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return repr(value)
    if isinstance(value, list):
        return "@as []" if not value else "[" + ", ".join(gvariant(v) for v in value) + "]"
    return "'" + str(value).replace("\\", "\\\\").replace("'", "\\'") + "'"


def hidden_apps(cfg=None):
    cfg = cfg or config.load()
    ids = [APP_IDS[k] for k, on in cfg.get("apps", {}).items() if on is False and k in APP_IDS]
    # Notes Studio is MK Notes' second window: one switch for both
    return ids + [f"{APP_IDS['notes']}Studio"] * (APP_IDS["notes"] in ids)


def _settings():
    from gi.repository import Gio
    source = Gio.SettingsSchemaSource.get_default()
    folder = DATA_HOME / "gnome-shell/extensions" / ENGINE_UUID / "schemas"
    if (folder / "gschemas.compiled").exists():
        source = Gio.SettingsSchemaSource.new_from_directory(str(folder), source, False)
    schema = source.lookup(ENGINE_SCHEMA, True) if source else None
    return Gio.Settings.new_full(schema, None, None) if schema else None


def apply_engine(values=None):
    """Write the values the installed engine knows; returns the keys it skipped."""
    from gi.repository import GLib
    settings = _settings()
    if settings is None:
        raise RuntimeError("mk-shell-engine isn't installed (run ./sync.sh)")
    known = set(settings.props.settings_schema.list_keys())
    skipped = []
    for key, value in (values or engine_values()).items():
        if key not in known:
            skipped.append(key)
            continue
        variant = GLib.Variant.parse(settings.props.settings_schema.get_key(key).get_value_type(),
                                     gvariant(value), None, None)
        if settings.get_value(key).equal(variant):
            continue
        settings.set_value(key, variant)
    settings.apply()
    return skipped


def _main(argv):
    verb = argv[0] if argv else ""
    if verb == "plan":
        for key, value in engine_values().items():
            print(f"{key}\t{gvariant(value)}")
        return 0
    if verb == "hidden-apps":
        print("\n".join(hidden_apps()))
        return 0
    if verb in ("engine", "preset"):
        if verb == "preset":
            if len(argv) < 2 or argv[1] not in PRESETS:
                print(f"preset: one of {', '.join(PRESETS)}", file=sys.stderr)
                return 2
            config.set("preset", argv[1])
        try:
            skipped = apply_engine()
        except RuntimeError as error:
            print(error, file=sys.stderr)
            return 1
        if skipped:
            print("Not in this engine version: " + ", ".join(skipped), file=sys.stderr)
        return 0
    print(__doc__.strip(), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(_main(sys.argv[1:]))
