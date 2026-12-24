#!/usr/bin/env python3
"""Check MK's Noctalia plugin without starting it: every key a panel shows is captured and handled,
every panel and helper that is named exists. Usage: check-plugin.py HYPRLAND_DIR"""
import re
import sys
import tomllib
from pathlib import Path

SRC = Path(sys.argv[1]).resolve()
PLUGIN = SRC / "noctalia/plugin"
errors = []

manifest = tomllib.loads((PLUGIN / "plugin.toml").read_text())
panels = {p["id"]: p for p in manifest["panel"]}
code = {p.name: p.read_text() for p in PLUGIN.rglob("*.luau")}
helpers = {p.name for p in (SRC / "bin").iterdir()} | {p.name for p in (SRC.parent / "bin").iterdir()}

for kind in ("panel", "widget", "service"):
    for e in manifest.get(kind, []):
        if not (PLUGIN / e["entry"]).exists():
            errors.append(f"plugin.toml: {e['id']}: there is no {e['entry']}")

# What a cap in lib/keymap.luau stands for, as Noctalia's chord names
CHORDS = {"←": ["Left"], "→": ["Right"], "↑": ["Up"], "↓": ["Down"], "Enter": ["Return"], "Space": ["space"], "Tab": ["Tab"],
          "Delete": ["Delete"], "Arrows": ["Left", "Right", "Up", "Down"], "Type": [], "Wheel": []}
for panel, body in re.findall(r"^  (\w+) = \{\n(.*?)^  \},$", code["keymap.luau"], re.M | re.S):
    if panel not in panels:
        errors.append(f"keymap.luau: there is no panel called {panel}")
        continue
    captured = {k.lower() for k in panels[panel].get("capture_keys", [])}
    source = code[panels[panel]["entry"]].lower()
    for caps, _what in re.findall(r'\{ "([^"]+)", "([^"]+)" \}', body):
        for cap in caps.split():
            digits = re.fullmatch(r"(\d)-(\d)", cap)
            if digits:
                chords = [str(n) for n in range(int(digits[1]), int(digits[2]) + 1)]
            else:
                chords = CHORDS.get(cap, [cap.lower()])
            for chord in chords:
                if chord.lower() not in captured:
                    errors.append(f"{panel}: shows {cap}, but plugin.toml doesn't capture {chord}")
                handled = "tonumber(chord)" in source if chord.isdigit() else f'chord == "{chord.lower()}"' in source
                if not handled:
                    errors.append(f"{panel}: shows {cap}, but onKey does nothing with {chord}")

names = {f"mk/edition:{i}" for i in panels} | {f"mk/edition:{w['id']}" for w in manifest["widget"]}
sources = {**code, "mk.toml.in": (SRC / "noctalia/mk.toml.in").read_text(), "mk-hypr-shell": (SRC / "bin/mk-hypr-shell").read_text()}
for where, text in sources.items():
    for name in re.findall(r"mk/edition:[a-z]+", text):
        if name not in names:
            errors.append(f"{where}: opens {name}, which isn't in plugin.toml")
    for name in re.findall(r"\b(mk-(?:hypr-)?[a-z]+)\b", text):
        if name.startswith("mk-hypr-") or f'bin("{name}")' in text:
            if name not in helpers:
                errors.append(f"{where}: runs {name}, which isn't in bin/ or hyprland/bin/")

# Data (a window title, a file name) never becomes part of a shell command: argument lists only.
# The one string is overview.luau's runStream, which has no other form and only holds a quoted path.
for where, text in code.items():
    for call in re.findall(r"run(?:Async|InTerminal)\(([^{\s][^,)]*)", text):
        if call not in ("argv", "again"):
            errors.append(f"{where}: runs a shell string: {call}")

if errors:
    print("\n".join(f"  ✗ {e}" for e in errors), file=sys.stderr)
    sys.exit(1)
print(f"  ✓ Noctalia plugin: {len(panels)} panels, every key they show is captured and handled, every helper exists")
