#!/usr/bin/env python3
"""Regenerate hyprlang-keys.json (the keys hyprlock, hypridle and hyprpaper accept).

    python3 hyprland/tests/gen-hyprlang-keys.py /tmp/hyprlock /tmp/hypridle /tmp/hyprpaper \
        > hyprland/tests/hyprlang-keys.json
"""
import json
import re
import sys
from pathlib import Path

out = {}
for tool, src in zip(("hyprlock", "hypridle", "hyprpaper"), sys.argv[1:4]):
    text = (Path(src) / "src/config/ConfigManager.cpp").read_text()
    keys = {}
    for k in re.findall(r'addConfigValue\("([a-z_:\-]+)"', text):
        sec, _, name = k.rpartition(":")
        keys.setdefault(sec, set()).add(name)
    for sec, name in re.findall(r'addSpecialConfigValue\("([a-z\-]+)", *"([a-z_:\-]+)"', text):
        keys.setdefault(sec, set()).add(name)
    out[tool] = {sec: sorted(v) for sec, v in sorted(keys.items())}
print(json.dumps(out, indent=1, sort_keys=True))
