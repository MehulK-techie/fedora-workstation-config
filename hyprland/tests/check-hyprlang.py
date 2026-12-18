#!/usr/bin/env python3
"""Check hyprlock.conf, hypridle.conf and hyprpaper.conf: balanced sections, `key = value`
lines only, and every key one the tool really has (hyprlang-keys.json, generated from their
sources). Usage: check-hyprlang.py TOOL FILE [TOOL FILE ...]"""
import json
import re
import sys
from pathlib import Path

KEYS = json.loads((Path(__file__).parent / "hyprlang-keys.json").read_text())
# keywords hyprlang handles itself, outside the registered values
KEYWORDS = {"source", "bezier", "animation"}

failed = False
args = sys.argv[1:]
for tool, path in zip(args[::2], args[1::2]):
    known = KEYS[tool]
    stack, errors = [], []
    for n, raw in enumerate(Path(path).read_text().splitlines(), 1):
        line = re.sub(r"(?<!#)#(?!#).*$", "", raw).strip()   # '##' is an escaped '#'
        if not line:
            continue
        if line.endswith("{"):
            name = line[:-1].strip()
            stack.append(name)
            section = ":".join(stack)
            if section not in known:
                errors.append(f"{path}:{n}: unknown section '{section}'")
            continue
        if line == "}":
            if not stack:
                errors.append(f"{path}:{n}: '}}' without a section")
            else:
                stack.pop()
            continue
        if "=" not in line:
            errors.append(f"{path}:{n}: not a 'key = value' line: {raw.strip()}")
            continue
        key = line.split("=", 1)[0].strip()
        if key.startswith("$"):
            continue  # a variable
        if key in KEYWORDS:
            continue
        section = ":".join(stack)
        if key not in known.get(section, []):
            errors.append(f"{path}:{n}: '{key}' is not a {tool} option in [{section or 'top level'}]")
    if stack:
        errors.append(f"{path}: section '{stack[-1]}' is never closed")
    for e in errors:
        print("  ✗", e, file=sys.stderr)
    if errors:
        failed = True
    else:
        print(f"  ✓ {Path(path).name}: valid {tool} config")
sys.exit(1 if failed else 0)
