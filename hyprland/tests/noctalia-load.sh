#!/usr/bin/env bash
# hyprland/tests/noctalia-load.sh: start the real Noctalia with MK's config and plugin in a private,
# headless compositor (Sway, no GPU), open every panel, and use the clipboard, the wallpaper strip,
# the dial and the overview with real key presses, clicks and wheel turns.
# Your own session and settings aren't touched: HOME and XDG_RUNTIME_DIR are temporary, and hyprctl,
# wpctl, gsettings and the rest are little scripts that write down what they were asked.
#
#   noctalia-load.sh [--keep DIR]     DIR gets a screenshot of every panel
# shellcheck disable=SC2016  # single quotes on purpose: the text is for another shell
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$(dirname "$HERE")"
REPO="$(dirname "$SRC")"

if [[ "${1:-}" != --inside ]]; then
    for tool in noctalia sway grim wtype wl-paste cliphist dbus-run-session; do
        command -v "$tool" > /dev/null || { echo "  - skipped: no $tool"; exit 0; }
    done
    SHOTS=""
    [[ "${1:-}" == --keep ]] && { mkdir -p "$2"; SHOTS=$(readlink -f "$2"); }
    TMP=$(mktemp -d)
    trap 'rm -rf "$TMP"' EXIT
    env -u WAYLAND_DISPLAY -u DISPLAY -u HYPRLAND_INSTANCE_SIGNATURE -u XDG_CONFIG_HOME -u XDG_STATE_HOME \
        -u XDG_CACHE_HOME -u XDG_DATA_HOME HOME="$TMP/home" XDG_RUNTIME_DIR="$TMP/run" SHOTS="$SHOTS" \
        WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 LIBGL_ALWAYS_SOFTWARE=1 \
        bash -c 'mkdir -p "$HOME/.local/bin" "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
                 exec dbus-run-session -- "$1" --inside "$2" 2> >(grep -v "^dbus-daemon" >&2)' _ "$HERE/noctalia-load.sh" "$TMP"
    exit $?
fi

TMP=$2
FAILED=0
export LOG="$TMP/calls" FIX="$TMP/fix"
pass() { echo "  ✓ $*"; }
fail() { echo "  ✗ $*" >&2; FAILED=1; }

# ----- a pretend machine
mkdir -p "$TMP/stubs" "$FIX" "$HOME/.config/noctalia/palettes" "$HOME/.local/share/noctalia/plugins" "$HOME/Pictures/Wallpapers"
: > "$LOG"
stub() { printf '#!/usr/bin/env bash\necho "%s $*" >> "$LOG"\n%s\n' "$1" "$2" > "$TMP/stubs/$1"; chmod +x "$TMP/stubs/$1"; }
stub hyprctl '[[ "$1" == -j ]] && cat "$FIX/$2.json"; exit 0'
stub wpctl '[[ "$1" == get-volume ]] && echo "Volume: 0.40"; exit 0'
stub brightnessctl 'echo "panel,backlight,50,50%,100"'
stub gsettings '[[ "$1" == get ]] && echo "'\'\''"; exit 0'
stub busctl 'case "$*" in *ActiveProfile) echo "s \"balanced\"" ;; *Profiles) echo "aa \"power-saver\" \"balanced\" \"performance\"" ;; *WirelessEnabled) echo "b true" ;; *) exit 1 ;; esac'
stub gtk-launch ''
stub notify-send ''
window() { printf '{"address":"0x%s","mapped":true,"hidden":false,"workspace":{"id":%s,"name":"%s"},"class":"%s","initialClass":"%s","title":"%s","stableId":"1800000%s","focusHistoryID":%s}' "$1" "$2" "$2" "$3" "$3" "$4" "$1" "$1"; }
echo "[$(window 0 1 org.gnome.Nautilus Downloads),$(window 1 1 zen "Release notes"),$(window 2 3 spotify "Midnight City")]" > "$FIX/clients.json"
echo '[{"id":0,"name":"HEADLESS-1","focused":true,"activeWorkspace":{"id":1,"name":"1"}}]' > "$FIX/monitors.json"
bind() { printf '{"modmask":%s,"key":"%s","submap":"","has_description":true,"description":"%s"}' "$1" "$2" "$3"; }
echo "[$(bind 64 V "Clipboard & Snip | Clipboard history"),$(bind 64 Q "Windows | Close")]" > "$FIX/binds.json"

cp "$SRC"/bin/mk-* "$REPO/bin/mk-wallpaper" "$HOME/.local/bin/"
cp -r "$SRC/noctalia/plugin" "$HOME/.local/share/noctalia/plugins/mk-edition"
cp "$REPO"/assets/wallpapers/*.jpg "$HOME/Pictures/Wallpapers/"
sed "s/@ACCENT@/3584e4/g" "$SRC/noctalia/palettes/MK-Obsidian.json.in" > "$HOME/.config/noctalia/palettes/MK-Obsidian.json"
FIRST=$(find "$HOME/Pictures/Wallpapers" -name '*.jpg' | sort | head -n 1)
sed "s|@BIN@|$HOME/.local/bin|g; s|@PINNED@|\"kitty\"|; s|@WALLPAPER@|$FIRST|" "$SRC/noctalia/mk.toml.in" > "$HOME/.config/noctalia/mk.toml"
export PATH="$TMP/stubs:$HOME/.local/bin:$PATH"

if out=$(noctalia config validate 2>&1); then pass "Noctalia accepts mk.toml"; else fail "mk.toml: $out"; fi
if out=$(noctalia plugins lint "$HOME/.local/share/noctalia/plugins/mk-edition" 2>&1) && grep -q '^0 errors, 0 warnings' <<< "$out"; then pass "the plugin passes Noctalia's lint"; else fail "plugin lint: $out"; fi

printf 'output HEADLESS-1 mode 1600x1000\ndefault_border none\n' > "$TMP/sway.conf"
sway -c "$TMP/sway.conf" > "$TMP/sway.log" 2>&1 &
SWAY=$!
SHELL_PID=""
finish() {
    [[ -n "$SHELL_PID" ]] && kill "$SHELL_PID" 2> /dev/null
    kill "$SWAY" 2> /dev/null
    wait 2> /dev/null
}
trap finish EXIT

# until COMMAND...: up to ten seconds; the machine may be busy
until_ok() { local _; for _ in {1..100}; do "$@" > /dev/null 2>&1 && return 0; sleep 0.1; done; return 1; }
display() { WAYLAND_DISPLAY=$(find "$XDG_RUNTIME_DIR" -name 'wayland-?' -printf '%f\n' | head -n 1); [[ -n "$WAYLAND_DISPLAY" ]]; }
until_ok display || { cat "$TMP/sway.log" >&2; echo "  ✗ sway didn't start" >&2; exit 1; }
export WAYLAND_DISPLAY
noctalia > "$TMP/noctalia.log" 2>&1 &
SHELL_PID=$!
until_ok noctalia msg notification-dnd-status || { cat "$TMP/noctalia.log" >&2; echo "  ✗ Noctalia didn't come up" >&2; exit 1; }
sleep 1

picture() { grim -l 1 "$TMP/$1.png"; if [[ -n "$SHOTS" ]]; then cp "$TMP/$1.png" "$SHOTS/"; fi; }
panel() { noctalia msg panel-close > /dev/null 2>&1; sleep 0.3; noctalia msg panel-open "mk/edition:$1" > /dev/null; sleep "${2:-1.2}"; }
keys() { local k; for k in "$@"; do if [[ "$k" == -* ]]; then wtype "${k#-}"; else wtype -k "$k"; fi; sleep 0.25; done; }
mouse() { printf '%s\n' "$@" | python3 "$HERE/pointer.py" 1600 1000; }
asked() { grep -qE -- "$1" "$LOG"; }
clipboard() { [[ "$(timeout 2 wl-paste -n 2> /dev/null)" == "$1" ]]; }

# ----- every panel opens and draws something
picture desktop
for p in card overview clips walls split keys; do
    panel "$p"
    picture "$p"
    cmp -s "$TMP/desktop.png" "$TMP/$p.png" && fail "panel $p: nothing appeared"
    kill -0 "$SHELL_PID" 2> /dev/null || { tail -n 30 "$TMP/noctalia.log" >&2; echo "  ✗ Noctalia crashed on $p" >&2; exit 1; }
done
pass "every panel opens: card, overview, clips, walls, split, keys"

# ----- the clipboard: every key in its footer, the wheel and a click
for i in {1..14}; do printf 'entry %s' "$i" | cliphist store; sleep 0.02; done
printf 'pizza' | cliphist store
panel clips; keys Down Down Return
if until_ok clipboard "entry 13"; then pass "clipboard: Down, Enter"; else fail "clipboard: Down Down Enter copied '$(wl-paste -n)'"; fi
panel clips; keys -4
if until_ok clipboard "entry 12"; then pass "clipboard: a digit"; else fail "clipboard: 4 copied '$(wl-paste -n)'"; fi
panel clips; keys -piz Return
if until_ok clipboard "pizza"; then pass "clipboard: typing searches, also a word with p first"; else fail "clipboard: typing 'piz' copied '$(wl-paste -n)'"; fi
pins() { find "$HOME/.local/share/mk-hyprland/pins" -name '*.txt' 2> /dev/null | grep -c .; }
one_pin() { [[ "$(pins)" == 1 ]]; }
no_pin() { [[ "$(pins)" == 0 ]]; }
panel clips; keys Down -p
if until_ok one_pin; then sleep 0.5; keys Home -p; fi
if until_ok no_pin && [[ -d "$HOME/.local/share/mk-hyprland/pins" ]]; then pass "clipboard: P pins and unpins"; else fail "clipboard: P: $(pins) pins"; fi
before=$(cliphist list | wc -l)
fewer() { (( $(cliphist list | wc -l) == before - 2 )); }
panel clips; keys Delete; sleep 0.5; keys BackSpace
if until_ok fewer; then pass "clipboard: Delete and Backspace remove"; else fail "clipboard: Delete: $before entries, then $(cliphist list | wc -l)"; fi
panel clips; mouse "to 750 500" "wait 0.3" "wheel 8" "wait 0.6" "to 751 712" "wait 0.3" click
sleep 0.5
if [[ "$(wl-paste -n)" =~ ^entry\ [123]$ ]]; then pass "clipboard: the wheel scrolls, a click copies"; else fail "clipboard: wheel and click copied '$(wl-paste -n)'"; fi

# ----- the wallpaper strip
wallpaper_is() { [[ "$(noctalia msg wallpaper-get)" == *"$1"* ]]; }
panel walls 3; keys Home Right Right Return
if until_ok wallpaper_is gargantua && asked 'gsettings set .*picture-uri-dark .*gargantua'; then pass "wallpapers: arrows and Enter, remembered for GNOME too"; else fail "wallpapers: Enter set '$(noctalia msg wallpaper-get)'"; fi
mouse "to 900 850" "wait 0.3" "wheel 1" "wait 0.8" click
if until_ok wallpaper_is kyoto; then pass "wallpapers: the wheel and a click"; else fail "wallpapers: a click changed nothing"; fi
now=$(noctalia msg wallpaper-get)
other() { [[ "$(noctalia msg wallpaper-get)" != "$now" ]]; }
keys -r
if until_ok other; then pass "wallpapers: R shuffles"; else fail "wallpapers: R changed nothing"; fi

# ----- the dial
panel card 1.8; : > "$LOG"
keys Right
if until_ok asked 'wpctl set-volume .* 45%'; then pass "dial: Right"; else fail "dial: Right: $(grep set- "$LOG")"; fi
sleep 1.2; : > "$LOG"
mouse "to 415 130" "wait 0.3" "wheel -1" "wait 0.5"
if until_ok asked 'wpctl set-volume'; then pass "dial: the wheel"; else fail "dial: the wheel did nothing"; fi
: > "$LOG"
mouse "to 496 140" "wait 0.3" down "wait 0.1" "to 494 160" "wait 0.1" "to 488 180" "wait 0.1" up
if until_ok asked 'wpctl set-volume'; then pass "dial: dragging"; else fail "dial: dragging did nothing"; fi
: > "$LOG"; keys -4 Right
if until_ok asked 'ActiveProfile s performance'; then pass "dial: power mode"; else fail "dial: power mode: $(tail -n 3 "$LOG")"; fi

# ----- the overview
panel overview 1.8; : > "$LOG"
keys -notes Return
if until_ok asked 'eval .*focus.*0x1'; then pass "overview: typing finds a window, Enter goes there"; else fail "overview: $(grep eval "$LOG")"; fi
panel overview 1.8; : > "$LOG"
keys Right Delete
if until_ok asked 'eval .*window.close.*0x1'; then pass "overview: arrows, Delete closes"; else fail "overview: Delete: $(grep eval "$LOG")"; fi

panel split; : > "$LOG"
keys -4
if until_ok asked 'eval mk.place\("thirds"\)'; then pass "split panel: a digit"; else fail "split panel: $(grep eval "$LOG")"; fi

if trouble=$(tr -d '\0' < "$TMP/noctalia.log" | grep -aE 'mk/edition' | grep -aE 'WRN|ERR'); then
    fail "Noctalia complained about the plugin:"
    echo "$trouble" | sort | uniq -c | head -n 20 >&2
fi
if (( FAILED )); then exit 1; fi
