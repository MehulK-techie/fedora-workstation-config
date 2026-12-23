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
#   python    the quick-action wheel and mk-hypr-radio compile; mk-hypr-radio against fake radios
#   shell-ui  hyprland/shell: panels, icons, helpers exist, QML syntax (qmlformat), launcher functions (node)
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
mapfile -t SHELL_FILES < <(cd "$REPO" && { echo scripts/setup-hyprland.sh; echo scripts/sync-hyprland.sh; echo hyprland/tests/validate.sh; echo hyprland/tests/shell-load.sh; echo hyprland/tests/fedora.sh;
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
if [[ -n "$PYGI" ]]; then
    "$PYGI" - "$SRC/bin/mk-hypr-wheel" << 'PY' || fail "mk-hypr-wheel"
import sys
compile(open(sys.argv[1]).read(), sys.argv[1], "exec")
print("  ✓ mk-hypr-wheel compiles")
PY
else
    if python3 -c "import sys; compile(open(sys.argv[1]).read(), sys.argv[1], 'exec')" "$SRC/bin/mk-hypr-wheel"; then
        echo "  ✓ mk-hypr-wheel compiles"
    else
        fail "mk-hypr-wheel"
    fi
fi

if python3 -c "import sys; compile(open(sys.argv[1]).read(), sys.argv[1], 'exec')" "$SRC/bin/mk-hypr-radio" &&
    out=$(python3 "$HERE/test_radio.py" 2>&1); then
    echo "  ✓ mk-hypr-radio: Wi-Fi, Bluetooth, Airplane mode and passwords, with fake radios"
else
    echo "${out:-}" >&2
    fail "mk-hypr-radio"
fi

echo "==> shell-ui"
python3 "$HERE/check-shell.py" "$SRC" || fail "hyprland/shell"
QMLFORMAT=""
for q in qmlformat /usr/lib64/qt6/bin/qmlformat /usr/lib/qt6/bin/qmlformat; do
    command -v "$q" > /dev/null && { QMLFORMAT=$q; break; }
done
if [[ -n "$QMLFORMAT" ]]; then
    bad=0
    while IFS= read -r -d '' f; do
        "$QMLFORMAT" "$f" > /dev/null || { fail "QML syntax: ${f#"$SRC"/}"; bad=1; }
    done < <(find "$SRC/shell" -name '*.qml' -print0)
    (( bad )) || echo "  ✓ every QML file parses"
else
    skip "no qmlformat (dnf install qt6-qtdeclarative-devel)"
fi
if command -v node > /dev/null; then
    node "$HERE/shell-lib.test.js" || fail "shell/lib/apps.js"
else
    skip "node not installed"
fi

if (( FAIL )); then
    echo "✗ Hyprland session: problems above" >&2
    exit 1
fi
echo "✔ Hyprland session: all checks passed"
