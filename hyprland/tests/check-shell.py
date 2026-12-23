#!/usr/bin/env python3
"""Check hyprland/shell without starting it: every panel, icon, helper and program the QML names
exists, and nothing builds a shell command from data. Usage: check-shell.py HYPRLAND_DIR"""
import json
import re
import sys
from pathlib import Path

SRC = Path(sys.argv[1]).resolve()
SHELL = SRC / "shell"
REPO = SRC.parent
errors = []
qml = {p.relative_to(SHELL): p.read_text() for p in sorted(SHELL.rglob("*.qml"))}

# Programs the shell may start itself. Each comes with Fedora, with a package setup-hyprland.sh
# installs, or is optional and checked for at the call.
PROGRAMS = {"bash", "blueman-manager", "brightnessctl", "env", "hyprctl", "loginctl", "nmcli", "notify-send",
            "pavucontrol", "rfkill", "sh", "systemctl", "systemd-inhibit", "top", "wl-copy"}

icons = set(re.findall(r'^\s+"([a-z0-9-]+)":', (SHELL / "lib/icons.js").read_text(), re.M))
panels = set(re.findall(r'"([a-z]+)"', re.search(r"panels: \[(.*?)\]", qml[Path("services/Ui.qml")]).group(1)))
helpers = {p.name for p in (SRC / "bin").iterdir()} | {p.name for p in (REPO / "bin").iterdir()}

for name in panels:
    if not (SHELL / "panels" / f"{name.capitalize()}Panel.qml").exists():
        errors.append(f"panel {name} has no file")
for path, text in qml.items():
    for line in re.findall(r"^\s*(?:readonly property string )?icon: (.*)$", text, re.M):
        # the names in the two branches of a condition, not the strings it compares with
        for icon in re.findall(r'(?:^|[?:]\s*)"([a-z0-9-]+)"', line):
            if icon not in icons:
                errors.append(f"{path}: no icon called {icon}")
    for name in re.findall(r'Ui\.(?:show|toggle)\("([a-z]+)"', text):
        if name not in panels:
            errors.append(f"{path}: opens {name}, which isn't a panel")
    for name in re.findall(r'Sh\.mk\("([^"]+)"', text):
        if name not in helpers:
            errors.append(f"{path}: starts {name}, which isn't in bin/ or hyprland/bin/")
    for name in re.findall(r'(?:Sh\.run\(|command: |exec\()\["([^"]+)"', text):
        if name not in PROGRAMS:
            errors.append(f"{path}: starts {name}, which isn't in this check's list of programs")
    if re.search(r'"-l?c",[^\]\n]*\+', text):
        errors.append(f"{path}: builds a shell command by joining strings")

emoji = json.loads((SHELL / "lib/emoji.json").read_text())
if not emoji:
    errors.append("lib/emoji.json is empty")
for e in errors:
    print("  ✗", e, file=sys.stderr)
if errors:
    sys.exit(1)
print(f"  ✓ shell: {len(qml)} QML files, {len(panels)} panels, {len(icons)} icons, every helper exists")
