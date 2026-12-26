"""What 3 and 4 fingers on the touchpad can do: the same lists as the shell's (modules/gestureRules.js;
tests/test_gestures.py fails when the two differ), and the presets put into MK Shell Engine's settings.
`mk gestures windows|mac|mk` and `sync.sh --gestures NAME` use it, and MK Settings › Touchpad Gestures shows it."""
import sys

DIRECTIONS = [("up", "Up"), ("down", "Down"), ("left", "Left"), ("right", "Right"), ("in", "Pinch"), ("out", "Spread")]
FINGERS = (3, 4)
ACTIONS = [
    ("nothing", "Nothing"),
    ("overview", "Overview"),
    ("appGrid", "App grid"),
    ("showDesktop", "Show desktop"),
    ("workspaceLeft", "Desktop on the left"),
    ("workspaceRight", "Desktop on the right"),
    ("windowSwitch", "Switch windows (Alt+Tab)"),
    ("island", "Dynamic Island"),
    ("maximize", "Maximize or restore"),
    ("minimize", "Minimize"),
    ("close", "Close window"),
    ("back", "Back (browser, files)"),
    ("forward", "Forward (browser, files)"),
    ("playPause", "Play or pause"),
    ("volumeUp", "Volume up"),
    ("volumeDown", "Volume down"),
    ("brightnessUp", "Brightness up"),
    ("brightnessDown", "Brightness down"),
    ("clipboard", "Clipboard (Super+V)"),
]
NAMES = dict(ACTIONS)
KEYS, COMMAND = "keys:", "command:"
#                  up          down           left             right             pinch         spread
PRESETS = {
    "mk": {3: ("overview", "showDesktop", "windowSwitch", "windowSwitch", "volumeDown", "volumeUp"),
           4: ("maximize", "minimize", "workspaceRight", "workspaceLeft", "showDesktop", "showDesktop")},
    "windows": {3: ("overview", "showDesktop", "windowSwitch", "windowSwitch", "nothing", "nothing"),
                4: ("overview", "showDesktop", "workspaceRight", "workspaceLeft", "nothing", "nothing")},
    "mac": {3: ("overview", "showDesktop", "workspaceRight", "workspaceLeft", "nothing", "nothing"),
            4: ("overview", "showDesktop", "workspaceRight", "workspaceLeft", "appGrid", "showDesktop")},
}
PRESET_NAMES = [("mk", "MK Workstation"), ("windows", "Windows 11"), ("mac", "macOS")]
OTHER = "touchpad-gesture-customization@coooolapps.com"      # while it runs, MK's gestures stand aside


def key(fingers, direction):
    return f"gesture-{fingers}-{direction}"


def values(preset):
    """{settings key: action} of a preset."""
    return {key(n, d): a for n in FINGERS for (d, _name), a in zip(DIRECTIONS, PRESETS[preset][n], strict=True)}


def apply(settings, preset):
    for name, action in values(preset).items():
        settings.set_string(name, action)
    for name in ("gesture-natural-horizontal", "gesture-natural-vertical"):
        settings.set_boolean(name, True)


def current(settings):
    """The preset the settings are, or None for a mix of your own."""
    if not all(settings.get_boolean(f"gesture-natural-{axis}") for axis in ("horizontal", "vertical")):
        return None
    now = {key(n, d): settings.get_string(key(n, d)) for n in FINGERS for d, _name in DIRECTIONS}
    return next((name for name in PRESETS if values(name) == now), None)


def describe(action):
    if action.startswith(KEYS):
        return "Your shortcut"
    if action.startswith(COMMAND):
        return action[len(COMMAND):].split("|")[0].strip() or "Your command"
    return NAMES.get(action, "Nothing")


def summary(action):
    """For the lists of shortcuts: [(what, 'fingers and arrow')], as gestureRules.js has it. ACTION(fingers, direction)."""
    arrows = {"up": "↑", "down": "↓", "left": "←", "right": "→", "in": "pinch", "out": "spread"}
    out = []
    for n in FINGERS:
        for one, two in (("up", "down"), ("left", "right"), ("in", "out")):
            a, b = action(n, one), action(n, two)
            if a == b != "nothing":
                out.append((describe(a), f"{n} fingers {arrows[one]} {arrows[two]}"))
            elif {a, b} == {"workspaceLeft", "workspaceRight"}:
                out.append(("Next or previous desktop", f"{n} fingers {arrows[one]} {arrows[two]}"))
            else:
                out += [(describe(x), f"{n} fingers {arrows[d]}") for d, x in ((one, a), (two, b)) if x != "nothing"]
    return out


def main(argv):
    """mk gestures [NAME]: what's set now, or a preset put in. (sync.sh: --plan NAME prints it as KEY<TAB>VALUE)"""
    if argv[:1] == ["--plan"] and argv[1:] and argv[1] in PRESETS:
        print("\n".join(f"{k}\t{v}" for k, v in values(argv[1]).items()))
        return 0
    from mkcommon import apply as engine
    settings = engine._settings()
    if settings is None or key(3, "up") not in settings.props.settings_schema.list_keys():
        print("[-] MK Shell Engine isn't installed here (run ./sync.sh)", file=sys.stderr)
        return 1
    if argv and argv[0] not in PRESETS:
        print(f"Usage: mk gestures [{' | '.join(PRESETS)}]", file=sys.stderr)
        return 2
    if argv:
        from gi.repository import Gio
        apply(settings, argv[0])
        Gio.Settings.sync()
    print(f"Touchpad gestures: {dict(PRESET_NAMES).get(current(settings), 'your own mix')}")
    for what, fingers in summary(lambda n, d: settings.get_string(key(n, d))):
        print(f"  {fingers:<20} {what}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
