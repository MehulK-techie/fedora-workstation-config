#!/usr/bin/env bash
# tests/shell/sync.sh: the whole of sync.sh, twice, in a throwaway home with its own session bus and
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
MINE=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/custom-mine/
has() { [[ "$(gsettings get "$1" "$2")" == *"'$3'"* ]]; }
hasnt() { ! has "$@"; }
no_duplicates() { [[ -z "$(gsettings get "$1" "$2" | grep -oE "'[^']+'" | sort | uniq -d)" ]]; }
# everything sync.sh writes, but its snapshots and logs
files() { find .local .config -type f ! -path '*/backups/*' ! -path '.config/dconf/*' ! -name '*.log' ! -name '*.pyc' -print0 | sort -z | xargs -0 sha256sum; }
sync() { repo/sync.sh > "$1" 2>&1 || { tail -n 15 "$1"; return 1; }; }

gsettings set $SHELL_SCHEMA enabled-extensions "['mine@example.org', 'blur-my-shell@aunetx']" || exit 1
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
quiet() { ! grep -hE 'line [0-9]+: |Traceback|unbound variable' first.log second.log; }
check "no errors in either run" quiet
(( BAD )) || echo "all passed"
exit "$BAD"
