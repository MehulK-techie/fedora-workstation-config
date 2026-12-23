#!/usr/bin/env bash
# hyprland/tests/validate.sh: check the MK Hyprland session offline, without a compositor.
# Run by `scripts/setup-hyprland.sh --check`. A check whose tool is missing here is skipped
# (and says so); everything else must pass.
#
#   shell     bash -n and shellcheck on scripts/setup-hyprland.sh and every bin/ helper
#   lua       hyprland.lua against Hyprland 0.57's real Lua API (check-config.lua)
#   hyprlang  hyprlock.conf, hypridle.conf, hyprpaper.conf keys (check-hyprlang.py)
#   json      Waybar and swaync configs parse; swaync placeholders all filled by --configure
#   css       Waybar and dock CSS in GTK 3, swaync CSS in GTK 4 (check-css.py)
#   fuzzel    fuzzel.ini parses (if fuzzel is installed)
#   python    every Python helper compiles
#   noctalia  mk.toml and the palette parse; every key a panel shows works (check-plugin.py); with
#             Noctalia installed, its own config check and plugin lint too
set -uo pipefail
# UTF-8 output (the check marks) even where the locale is plain C
export LC_ALL=${LC_ALL:-C.UTF-8}
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$(dirname "$HERE")"
REPO="$(dirname "$SRC")"
FAIL=0
fail() { echo "  ✗ $*" >&2; FAIL=1; }
skip() { echo "  - skipped: $*"; }

# A Python that has PyGObject and GTK (Fedora's python3 does; some distros only have it for one version)
PYGI=""
for py in python3 python3.14 python3.13 python3.12; do
    if command -v "$py" > /dev/null && "$py" -c 'import gi; gi.require_version("Gtk", "4.0")' 2> /dev/null; then PYGI=$py; break; fi
done

echo "==> shell"
mapfile -t SHELL_FILES < <(cd "$REPO" && { echo scripts/setup-hyprland.sh; echo scripts/sync-hyprland.sh; echo hyprland/tests/validate.sh; echo hyprland/tests/noctalia-load.sh; echo hyprland/tests/fedora.sh;
    grep -l '^#!/usr/bin/env bash' hyprland/bin/*; })
for f in "${SHELL_FILES[@]}"; do
    bash -n "$REPO/$f" || fail "bash -n $f"
done
if command -v shellcheck > /dev/null; then
    if (cd "$REPO" && shellcheck -x -P SCRIPTDIR "${SHELL_FILES[@]}"); then
        echo "  ✓ shellcheck: ${#SHELL_FILES[@]} scripts"
    else
        fail "shellcheck"
    fi
else
    skip "shellcheck not installed"
fi

echo "==> lua"
LUAC=$(command -v luac5.4 || command -v luac5.5 || command -v luac || true)
if [[ -n "$LUAC" ]]; then
    for f in "$SRC"/hypr/*.lua; do
        if "$LUAC" -p "$f"; then echo "  ✓ luac -p $(basename "$f")"; else fail "luac -p $f"; fi
    done
else
    skip "no luac (dnf install lua)"
fi
LUA=$(command -v lua5.4 || command -v lua5.5 || command -v lua || true)
if [[ -n "$LUA" ]]; then
    (cd "$SRC" && "$LUA" tests/check-config.lua hypr/hyprland.lua) || fail "hyprland.lua"
else
    skip "no lua interpreter (dnf install lua)"
fi

echo "==> hyprlang"
python3 "$HERE/check-hyprlang.py" hyprlock "$SRC/hypr/hyprlock.conf" hypridle "$SRC/hypr/hypridle.conf" \
    hyprpaper "$SRC/hypr/hyprpaper.conf.in" || fail "hyprlang configs"

echo "==> json"
python3 - "$SRC" << 'PY' || fail "json"
import json, re, sys
src = sys.argv[1]
text = open(f"{src}/waybar/config.jsonc").read()
cfg = json.loads(re.sub(r"^\s*//.*$", "", text, flags=re.M))
for side in ("modules-left", "modules-center", "modules-right"):
    for mod in cfg[side]:
        assert mod in cfg, f"waybar: {mod} is used but not configured"
        for child in cfg[mod].get("modules", []):
            assert child in cfg, f"waybar: {child} (in {mod}) is used but not configured"
print("  ✓ waybar/config.jsonc: parses, every module configured")
text = open(f"{src}/swaync/config.json.in").read()
left = set(re.findall(r"@[A-Z]+@", text)) - {"@BIN@", "@BACKLIGHT@"}
assert not left, f"swaync: placeholders --configure doesn't fill: {left}"
cfg = json.loads(text.replace("@BIN@", "/x").replace("@BACKLIGHT@", "x"))
for w in cfg["widgets"]:
    assert w in cfg["widget-config"], f"swaync: widget {w} has no config"
print("  ✓ swaync/config.json.in: parses, placeholders known")
PY

echo "==> css"
if [[ -n "$PYGI" ]]; then
    "$PYGI" "$HERE/check-css.py" gtk3 "$SRC/waybar/style.css" || fail "waybar css"
    "$PYGI" "$HERE/check-css.py" gtk4 "$SRC/swaync/style.css" || fail "swaync css"
    "$PYGI" "$HERE/check-css.py" gtk3 "$SRC/dock/mk-dock.css" || fail "dock css"
else
    skip "no Python with PyGObject and GTK"
fi

echo "==> fuzzel"
if command -v fuzzel > /dev/null; then
    tmp=$(mktemp)
    sed 's/@ACCENT@/3584e4/g' "$SRC/fuzzel/fuzzel.ini.in" > "$tmp"
    # with no compositor fuzzel stops right after reading the config; a config error is "err: config.c"
    out=$(WAYLAND_DISPLAY=mk-no-such-display timeout 5 fuzzel --config "$tmp" --dmenu < /dev/null 2>&1)
    rm -f "$tmp"
    if grep -q 'err: config' <<< "$out"; then fail "fuzzel.ini: $(grep 'err: config' <<< "$out")"; else echo "  ✓ fuzzel.ini parses"; fi
else
    skip "fuzzel not installed"
fi

echo "==> python"
mapfile -t PY_FILES < <(grep -l '^#!/usr/bin/env python3\|^#!/usr/bin/python3' "$SRC"/bin/* "$HERE"/*.py "$REPO/bin/mk-wallpaper")
if python3 - "${PY_FILES[@]}" << 'PY'; then echo "  ✓ ${#PY_FILES[@]} Python files compile"; else fail "Python"; fi
import sys
for path in sys.argv[1:]:
    compile(open(path).read(), path, "exec")
PY

echo "==> noctalia"
python3 "$HERE/check-plugin.py" "$SRC" || fail "Noctalia plugin"
tmp=$(mktemp -d)
mkdir -p "$tmp/config/noctalia/palettes"
sed 's/@ACCENT@/3584e4/g' "$SRC/noctalia/palettes/MK-Obsidian.json.in" > "$tmp/config/noctalia/palettes/MK-Obsidian.json"
sed 's|@BIN@|/x|g; s|@PINNED@|"kitty"|; s|@WALLPAPER@|/x.jpg|' "$SRC/noctalia/mk.toml.in" > "$tmp/config/noctalia/mk.toml"
if python3 - "$tmp/config/noctalia" << 'PY'; then echo "  ✓ mk.toml and the palette parse, no placeholder left"; else fail "mk.toml or the palette"; fi
import json, pathlib, re, sys, tomllib
cfg = pathlib.Path(sys.argv[1])
toml, palette = (cfg / "mk.toml").read_text(), (cfg / "palettes/MK-Obsidian.json").read_text()
tomllib.loads(toml)
json.loads(palette)
left = re.findall(r"@[A-Z]+@", toml + palette)
assert not left, f"placeholders nobody fills: {left}"
PY
if command -v noctalia > /dev/null; then
    if out=$(HOME="$tmp" XDG_CONFIG_HOME="$tmp/config" XDG_STATE_HOME="$tmp/state" noctalia config validate 2>&1); then echo "  ✓ noctalia config validate"; else fail "noctalia config validate: $out"; fi
    out=$(HOME="$tmp" noctalia plugins lint "$SRC/noctalia/plugin" 2>&1)
    if grep -q '^0 errors, 0 warnings' <<< "$out"; then echo "  ✓ noctalia plugins lint"; else fail "noctalia plugins lint: $out"; fi
else
    skip "noctalia not installed"
fi
rm -rf "$tmp"

if (( FAIL )); then
    echo "✗ Hyprland session: problems above" >&2
    exit 1
fi
echo "✔ Hyprland session: all checks passed"
