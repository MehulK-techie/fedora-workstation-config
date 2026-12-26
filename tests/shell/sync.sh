#!/usr/bin/env bash
# tests/shell/sync.sh: the whole of sync.sh, twice (and once more over old keys), in a throwaway home with its own session bus and
# settings database. Your desktop isn't touched: programs that reach outside the home (systemctl,
# flatpak, curl, gnome-extensions, xdg-settings) are replaced by stand-ins that fail, as they would with no network and no systemd session.
#
# Needs dbus-daemon, gsettings, dconf and GNOME's own schemas (any Fedora Workstation has them).
# MK_PYTHON: the Python with GObject bindings, when python3 isn't it.
# MK_SCHEMA_DATA_DIRS: more data dirs to look for schemas in (for a GNOME that isn't in /usr).
# shellcheck disable=SC2317,SC2329  # the checks below run through check()
set -uo pipefail
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)

if [[ -z "${MK_SYNC_TEST_HOME:-}" ]]; then
    for tool in dbus-run-session gsettings dconf glib-compile-schemas; do
        command -v "$tool" > /dev/null || { echo "FAIL needs $tool"; exit 1; }
    done
    home=$(mktemp -d /tmp/mk-sync-test.XXXXXX)
    trap 'rm -rf "$home"' EXIT
    mkdir -p "$home"/{stubs,run,repo}
    chmod 700 "$home/run"
    cp -r "$REPO"/. "$home/repo/"
    for tool in setsid systemctl flatpak curl gnome-extensions xdg-settings notify-send; do
        printf '#!/bin/sh\nexit 1\n' > "$home/stubs/$tool"
    done
    [[ -n "${MK_PYTHON:-}" ]] && printf '#!/bin/sh\nexec %s "$@"\n' "$MK_PYTHON" > "$home/stubs/python3"
    # the one that's asked for its version
    printf '#!/bin/sh\necho "GNOME Shell 51.2"\n' > "$home/stubs/gnome-shell"
    chmod +x "$home"/stubs/*
    as=()
    if (( EUID == 0 )); then     # (a container: sync.sh refuses to run as root, rightly)
        chown -R nobody "$home"
        as=(setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups)
    fi
    env -i PATH="$home/stubs:/usr/local/bin:/usr/bin:/bin" HOME="$home" MK_SYNC_TEST_HOME="$home" LANG=C.UTF-8 \
        XDG_RUNTIME_DIR="$home/run" XDG_CURRENT_DESKTOP=GNOME \
        XDG_DATA_DIRS="${MK_SCHEMA_DATA_DIRS:+$MK_SCHEMA_DATA_DIRS:}/usr/local/share:/usr/share" \
        "${as[@]}" dbus-run-session -- bash "$home/repo/tests/shell/sync.sh"
    exit
fi

# ── inside the throwaway home ────────────────────────────────────────────────
cd "$HOME" || exit 1
BAD=0
check() { local name=$1; shift; if "$@"; then echo "ok   $name"; else echo "FAIL $name"; BAD=1; fi; }
SHELL_SCHEMA=org.gnome.shell
KEYS=org.gnome.settings-daemon.plugins.media-keys
TGC=touchpad-gesture-customization@coooolapps.com
MINE=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/custom-mine/
has() { [[ "$(gsettings get "$1" "$2")" == *"'$3'"* ]]; }
hasnt() { ! has "$@"; }
no_duplicates() { [[ -z "$(gsettings get "$1" "$2" | grep -oE "'[^']+'" | sort | uniq -d)" ]]; }
# everything sync.sh writes, but its snapshots and logs
files() { find .local .config -type f ! -path '*/backups/*' ! -path '.config/dconf/*' ! -name '*.log' ! -name '*.pyc' -print0 | sort -z | xargs -0 sha256sum; }
sync() { repo/sync.sh > "$1" 2>&1 || { tail -n 15 "$1"; return 1; }; }

gsettings set $SHELL_SCHEMA enabled-extensions "['mine@example.org', 'blur-my-shell@aunetx', '$TGC']" || exit 1
gsettings set $KEYS custom-keybindings "['$MINE']"
gsettings set "$KEYS.custom-keybinding:$MINE" binding '<Super>F12'
gsettings set "$KEYS.custom-keybinding:$MINE" command 'true'

check "a fresh install finishes" sync first.log
check "your own extension stays on" has $SHELL_SCHEMA enabled-extensions mine@example.org
for uuid in mk-shell-engine@mehulk mk-indicator@mehulk; do
    check "$uuid is on" has $SHELL_SCHEMA enabled-extensions "$uuid"
    check "$uuid is installed, with its schemas" test -f ".local/share/gnome-shell/extensions/$uuid/schemas/gschemas.compiled"
done
check "Blur my Shell is off" hasnt $SHELL_SCHEMA enabled-extensions blur-my-shell@aunetx
check "the old gesture extension hands over" hasnt $SHELL_SCHEMA enabled-extensions "$TGC"
check "your own shortcut stays" has $KEYS custom-keybindings "$MINE"
installed() {
    local tool stale=()
    for tool in repo/bin/*; do
        [[ -f "$tool" ]] || continue
        if ! cmp -s "$tool" ".local/bin/${tool##*/}" || [[ ! -x ".local/bin/${tool##*/}" ]]; then stale+=("${tool##*/}"); fi
    done
    (( ${#stale[@]} == 0 )) || { echo "     differs: ${stale[*]}"; return 1; }
}
check "every tool in ~/.local/bin is the repo's" installed

gsettings set org.gnome.desktop.interface clock-show-seconds true
gsettings set $SHELL_SCHEMA favorite-apps "['mine.desktop']"
gsettings set $SHELL_SCHEMA enabled-extensions "$(gsettings get $SHELL_SCHEMA enabled-extensions | sed "s|]|, '$TGC']|")"      # (switched back on: yours to keep)
dconf dump / > before.ini
files > before.sum
check "a second sync finishes" sync second.log
dconf dump / > after.ini
files > after.sum
check "a second sync changes no setting" diff before.ini after.ini
check "a second sync changes no file" diff before.sum after.sum
for key in "$SHELL_SCHEMA enabled-extensions" "$KEYS custom-keybindings"; do
    # shellcheck disable=SC2086
    check "no duplicates in ${key#* }" no_duplicates $key
done
check "no stray staging folders" test -z "$(find .local/share/gnome-shell -maxdepth 1 -name '.mk-staging*')"

# One key, one action: an install from before, with the keys the way older versions and GNOME left them
export PYTHONPATH="$HOME/.local/share/mk-workstation/lib"
WM=org.gnome.desktop.wm.keybindings
no_clashes() { python3 -m mkworkstation check-shortcuts; }
no_missing_tools() {      # what the Shortcuts window counts as "broken", for the tools MK installs itself
    python3 - <<'PY'
import sys
import mkworkstation as mk
bad = [s.label for s in mk.load_shortcuts() if s.kind == "custom" and s.custom_id not in mk.OPTIONAL
       and s.command.startswith("~/.local/bin/") and not mk.command_available(s.command)]
print(*bad, sep="\n", end="")
sys.exit(bool(bad))
PY
}
nothing_changed() {       # what it calls "Changed in GNOME Settings", or can't find
    python3 - <<'PY'
import sys
import mkworkstation as mk
bad = [f"     {s.label}: {mk.live_keys(s)}, not {s.keys}" for s in mk.load_shortcuts()
       if not s.hidden and mk.belongs(s) and mk.changed_elsewhere(s)]
bad += [f"     {s.label} is listed, though Tiling Assistant is off" for s in mk.load_shortcuts() if "tiling-assistant" in s.target and mk.belongs(s)]
print(*bad, sep="\n")
sys.exit(bool(bad))
PY
}
check "a fresh install has no two actions on one key" no_clashes
check "its keys are the ones MK Shortcuts expects" nothing_changed
# shellcheck disable=SC2016     # (eval expands $WM)
check "Super+Shift+Left and Right move a window across desktops" eval 'has $WM move-to-workspace-left "<Super><Shift>Left" && has $WM move-to-workspace-right "<Super><Shift>Right"'
check "every MK tool with a key is there" no_missing_tools
check "no key is set for a program that isn't there" hasnt $KEYS custom-keybindings "${MINE/custom-mine/mk-spidey}"
gsettings set org.gnome.mutter.keybindings toggle-tiled-right "['<Super>Right', '<Super>l']"
gsettings reset $WM minimize
gsettings reset $WM switch-group
gsettings reset org.gnome.shell.keybindings toggle-message-tray
gsettings set $KEYS custom-keybindings "$(gsettings get $KEYS custom-keybindings | sed "s|]|, '${MINE/mine/copyq}']|")"
gsettings set "$KEYS.custom-keybinding:${MINE/mine/copyq}" binding '<Super>v'
gsettings set "$KEYS.custom-keybinding:${MINE/mine/copyq}" command 'copyq toggle'
gsettings set $KEYS control-center "['<Super>i']"         # (Settings' key, before the control card)
gsettings set "$KEYS.custom-keybinding:${MINE/custom-mine/mk-hud}" binding '<Super>slash'
sed -i '/screensaver$/d; / minimize$/d; / control-card$/d; / shortcuts-hud$/d; / wallpaper-random$/d' .config/mk-workstation/shortcuts-applied
check "the old keys do clash" eval '! no_clashes > /dev/null'
check "a sync after that finishes" sync third.log
check "no two actions on one key after it" no_clashes
check "Super+L locks" has $KEYS screensaver '<Super>l'
check "Super+Right still tiles" has org.gnome.mutter.keybindings toggle-tiled-right '<Super>Right'
check "Super+H tiles left" has org.gnome.mutter.keybindings toggle-tiled-left '<Super>h'
check "Minimize has its own key" has $WM minimize '<Super><Shift>h'
check "Alt+\` switches this app's windows" has $WM switch-group '<Alt>Above_Tab'
check "Settings moved to Super+, for the control card's Super+I" has $KEYS control-center '<Super>comma'
check "Super+/ is the shortcuts list's alone" test "$(gsettings get "$KEYS.custom-keybinding:${MINE/custom-mine/mk-hud}" binding)" = "''"
check "your own shortcut still stays" has "$KEYS.custom-keybinding:$MINE" binding '<Super>F12'

for id in MkNotes MkNotesStudio; do
    check "$id has its launcher and icon" test -f ".local/share/applications/io.github.mehulk.$id.desktop" -a -f ".local/share/icons/hicolor/scalable/apps/io.github.mehulk.$id.svg"
done
quiet() { ! grep -hE 'line [0-9]+: |Traceback|unbound variable' first.log second.log third.log; }
check "no errors in any run" quiet
(( BAD )) || echo "all passed"
exit "$BAD"
