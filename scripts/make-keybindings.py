#!/usr/bin/env python3
"""Write the keyboard tables in docs/KEYBINDINGS.md from config/shortcuts.conf, so they can't drift.

    scripts/make-keybindings.py           update the page
    scripts/make-keybindings.py --check   only say whether it's up to date (verify.sh runs this)
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONF = ROOT / "config/shortcuts.conf"
PAGE = ROOT / "docs/KEYBINDINGS.md"
START, END = "<!-- shortcuts: start (scripts/make-keybindings.py) -->", "<!-- shortcuts: end -->"
KEYS = {"slash": "/", "period": ".", "grave": "`", "Above_Tab": "`", "space": "Space", "Escape": "Esc", "Print": "PrtSc",
        "Page_Up": "PgUp", "Page_Down": "PgDn", "BackSpace": "Backspace", "Return": "Enter",
        "XF86AudioPrev": "Previous track key", "XF86AudioNext": "Next track key", "XF86Keyboard": "Keyboard key"}
MODIFIERS = {"Control": "Ctrl"}


def pretty(accel):
    names = [MODIFIERS.get(m, m) for m in re.findall(r"<(\w+)>", accel)]
    names.sort(key=["Super", "Ctrl", "Shift", "Alt"].index)
    key = accel.rsplit(">", 1)[-1]
    return "+".join([*names, KEYS.get(key, key.upper() if len(key) == 1 else key)])


def tables():
    groups = {}
    for line in CONF.read_text().splitlines():
        if line.startswith("#") or line.count("|") < 3:
            continue
        group, label, rest = (part.strip() for part in line.split("|", 2))
        target, keys = (part.strip() for part in rest.rsplit("|", 1))
        # MK doesn't install Tiling Assistant: its keys only matter to people who do
        if group == "-" or not keys or target.startswith("ext:tiling-assistant"):
            continue
        groups.setdefault(group, []).append(f"| {label} | {' · '.join(pretty(k.strip()) for k in keys.split(','))} |")
    return "\n\n".join(f"## {group}\n\n| Action | Keys |\n| :--- | :--- |\n" + "\n".join(rows) for group, rows in groups.items())


def main():
    page = PAGE.read_text()
    before, rest = page.split(START)
    new = f"{before}{START}\n\n{tables()}\n\n{END}{rest.split(END)[1]}"
    if "--check" in sys.argv[1:]:
        if new != page:
            sys.exit("docs/KEYBINDINGS.md is behind config/shortcuts.conf: run scripts/make-keybindings.py")
    elif new != page:
        PAGE.write_text(new)


if __name__ == "__main__":
    main()
