#!/usr/bin/env bash
# hyprland/tests/shell-load.sh: start the real shell in a private, headless compositor (Sway, no GPU),
# open every panel, and fail on any QML error. Needs quickshell, sway and dbus-run-session.
# Your own session, settings and radios aren't touched: HOME and XDG_RUNTIME_DIR are temporary.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$(dirname "$HERE")"

if [[ "${1:-}" != --inside ]]; then
    for tool in qs sway dbus-run-session; do
        command -v "$tool" > /dev/null || { echo "  - skipped: no $tool"; exit 0; }
    done
    TMP=$(mktemp -d)
    trap 'rm -rf "$TMP"' EXIT
    mkdir -p "$TMP"/{home/.local/bin,home/.config/mk-hyprland,run}
    chmod 700 "$TMP/run"
    cp -rL "$SRC/shell" "$TMP/home/.config/mk-hyprland/shell"
    cp "$SRC"/bin/* "$TMP/home/.local/bin/"
    echo '{"accent":"#3584e4","wallpaper":""}' > "$TMP/home/.config/mk-hyprland/theme.json"
    : > "$TMP/sway.conf"
    env -u WAYLAND_DISPLAY -u DISPLAY -u HYPRLAND_INSTANCE_SIGNATURE -u XDG_CONFIG_HOME -u XDG_STATE_HOME \
        -u XDG_CACHE_HOME -u XDG_DATA_HOME HOME="$TMP/home" XDG_RUNTIME_DIR="$TMP/run" MK_RFKILL_DIR="$TMP/none" \
        WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 LIBGL_ALWAYS_SOFTWARE=1 \
        QT_QUICK_BACKEND=software dbus-run-session -- "$HERE/shell-load.sh" --inside "$TMP"
    exit $?
fi

TMP=$2
SHELL_DIR="$HOME/.config/mk-hyprland/shell"
sway -c "$TMP/sway.conf" > "$TMP/sway.log" 2>&1 &
SWAY=$!
QS=""
finish() {
    [[ -n "$QS" ]] && kill "$QS" 2> /dev/null
    kill "$SWAY" 2> /dev/null
    wait 2> /dev/null
}
trap finish EXIT
for _ in {1..50}; do
    for socket in "$XDG_RUNTIME_DIR"/wayland-?; do
        [[ -S "$socket" ]] && WAYLAND_DISPLAY=$(basename "$socket")
    done
    [[ -n "${WAYLAND_DISPLAY:-}" ]] && break
    sleep 0.2
done
[[ -n "${WAYLAND_DISPLAY:-}" ]] || { cat "$TMP/sway.log" >&2; echo "  ✗ sway didn't start" >&2; exit 1; }
export WAYLAND_DISPLAY
mkdir -p "$XDG_RUNTIME_DIR/mk-shell"
qs -p "$SHELL_DIR" > "$TMP/qs.log" 2>&1 &
QS=$!
for _ in {1..150}; do
    [[ -e "$XDG_RUNTIME_DIR/mk-shell/ready" ]] && break
    kill -0 "$QS" 2> /dev/null || break
    sleep 0.2
done
if [[ ! -e "$XDG_RUNTIME_DIR/mk-shell/ready" ]]; then
    cat "$TMP/qs.log" >&2
    echo "  ✗ the shell didn't load" >&2
    exit 1
fi

FAIL=0 OPENED=0
mapfile -t PANELS < <(sed -n 's/.*panels: \[\(.*\)\].*/\1/p' "$SRC/shell/services/Ui.qml" | tr -d '" ' | tr ',' '\n')
for panel in "${PANELS[@]}"; do
    # the switcher and the menu open from a key or a click, with something to show
    [[ "$panel" == switcher || "$panel" == menu ]] && continue
    timeout 10 qs -p "$SHELL_DIR" ipc --any-display call mk open "$panel" > /dev/null || { echo "  ✗ $panel doesn't open" >&2; FAIL=1; }
    sleep 0.6
    OPENED=$((OPENED + 1))
done
timeout 10 qs -p "$SHELL_DIR" ipc --any-display call mk close > /dev/null
sleep 0.5
kill -0 "$QS" 2> /dev/null || { echo "  ✗ the shell crashed" >&2; FAIL=1; }
if grep -aE '\.qml|\.js|ReferenceError|TypeError|Binding loop' "$TMP/qs.log" | grep -avE 'INFO|DEBUG' >&2; then
    echo "  ✗ QML errors above" >&2
    FAIL=1
fi
(( FAIL )) && exit 1
echo "  ✓ $(qs --version 2> /dev/null | head -n 1): the shell loads and $OPENED panels open without a QML error"
