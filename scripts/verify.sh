#!/usr/bin/env bash
# scripts/verify.sh: the whole check, in five levels. Nothing here needs root or changes the system.
#
#   scripts/verify.sh                 static: lint (bash -n, shellcheck, Python, JS), .desktop files,
#                                     JSON, GSettings schemas, extension metadata, unit tests
#   scripts/verify.sh --screenshots   + every GTK app in verification mode, one PNG per screen in
#                                     /tmp/mk-verify/ (headless under xvfb-run when there's no display)
#   scripts/verify.sh --gui           + tests/gui/*.py: the apps in real windows (headless), driven through
#                                     their own handlers: paste, drag, resize, rotate, save, delete
#   scripts/verify.sh --shell         + tests/shell/checks.py: both MK extensions in a private, headless GNOME
#                                     Shell (your own session isn't touched): on / off without leaks, brightness,
#                                     battery, lock and sleep, dock, top bar, clipboard, every overlay;
#                                     and sync.sh, twice, in a throwaway home (your extensions and keys stay)
#   scripts/verify.sh --runtime       + the live GNOME session: both MK extensions ACTIVE, the engine's
#                                     start-up line, and ZERO errors from MK code in this boot's journal
#   scripts/verify.sh --all           all five
#   --only                            skip the static level (with one of the others)
#   --sync                            run ./sync.sh first (with --runtime: the check the overhaul asks for)
#
# Environment: MK_PYTHON (the Python with GTK 4 bindings; default python3), MK_VERIFY_DIR (default
# /tmp/mk-verify), MK_VERIFY_APPS (space-separated subset of app names to screenshot).
# Exit status: 0 only when every level asked for passed.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
REPO=$(pwd)

STATIC=1 GUI=0 SHELL_TESTS=0 SHOTS=0 RUNTIME=0 SYNC=0
for arg in "$@"; do
    case "$arg" in
        --screenshots) SHOTS=1 ;;
        --gui) GUI=1 ;;
        --shell) SHELL_TESTS=1 ;;
        --runtime) RUNTIME=1 ;;
        --all) GUI=1 SHELL_TESTS=1 SHOTS=1 RUNTIME=1 ;;
        --sync) SYNC=1 ;;
        --static) ;;
        --only) STATIC=0 ;;
        -h|--help) sed -n '2,/^[^#]/{/^#/s/^# \{0,1\}//p}' "$0"; exit 0 ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

PY=${MK_PYTHON:-python3}
OUT=${MK_VERIFY_DIR:-/tmp/mk-verify}
FAILED=()
pass() { printf '  \e[32m✔\e[0m %s\n' "$*"; }
fail() { printf '  \e[31m✘\e[0m %s\n' "$*"; FAILED+=("$*"); }
skip() { printf '  \e[33m–\e[0m %s\n' "$*"; }
section() { printf '\n\e[1m%s\e[0m\n' "$*"; }
# result BAD "failure" "success"
result() { if (( $1 )); then fail "$2"; else pass "$3"; fi; }

# ── 1. static ────────────────────────────────────────────────────────────────
if (( STATIC )); then
    section "Static checks"
    if out=$(./scripts/lint.sh 2>&1); then
        last=${out##*$'\n'}; pass "${last#✔ }"
    else
        printf '%s\n' "$out" | tail -n 30
        fail "lint (scripts/lint.sh)"
    fi

    if command -v desktop-file-validate > /dev/null; then
        tmp=$(mktemp -d)
        bad=0
        for f in assets/applications/*.desktop; do
            sed "s|@BIN@|/usr/local/bin|" "$f" > "$tmp/$(basename "$f")"
            msg=$(desktop-file-validate "$tmp/$(basename "$f")" 2>&1 | grep -v ': hint: ') || true
            if [[ -n "$msg" ]]; then
                printf '%s\n' "$msg"
                bad=1
            fi
        done
        rm -rf "$tmp"
        result "$bad" ".desktop files" "$(find assets/applications -name "*.desktop" | wc -l) .desktop files valid"
    else
        skip "desktop-file-validate not installed (dnf install desktop-file-utils)"
    fi

    bad=0
    while IFS= read -r -d '' f; do
        python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$f" 2> /dev/null || { echo "    bad JSON: $f"; bad=1; }
    done < <(find config presets theme extensions -name '*.json' -print0)
    result "$bad" "JSON files" "JSON files parse"

    if PYTHONPATH=apps/common python3 -m mkcommon.config validate config/mk-config.defaults.json; then
        pass "config defaults match the schema"
    else
        fail "config defaults vs schema"
    fi
    if [[ -f "$HOME/.config/mk-workstation/config.json" ]]; then
        PYTHONPATH=apps/common python3 -m mkcommon.config validate; result $? \
            "your ~/.config/mk-workstation/config.json" "your config.json is valid"
    fi

    if command -v glib-compile-schemas > /dev/null; then
        bad=0
        for d in extensions/*/schemas; do
            glib-compile-schemas --strict --dry-run "$d" 2>&1 | sed 's/^/    /' | grep . && bad=1
        done
        result "$bad" "GSettings schemas" "GSettings schemas compile (--strict)"
    else
        skip "glib-compile-schemas not installed"
    fi

    bad=0
    for m in extensions/mk-*@mehulk/metadata.json; do
        python3 - "$m" << 'PY' || bad=1
import json, sys
d = json.load(open(sys.argv[1]))
if "51" not in d.get("shell-version", []):
    sys.exit(f"    {sys.argv[1]}: shell-version lacks 51")
PY
    done
    result "$bad" "extension metadata" "MK extensions declare GNOME 51"

    if command -v gjs > /dev/null; then
        bad=0
        for t in tests/js/*.test.js; do
            out=$(gjs -m "$t" 2> /dev/null) || bad=1
            grep -q '^FAIL' <<< "$out" && { printf '%s\n' "$out" | grep '^FAIL'; bad=1; }
        done
        result "$bad" "shell engine unit tests (gjs)" "shell engine unit tests (gjs): $(cat tests/js/*.test.js | grep -c "check('")"" checks"
    else
        skip "gjs not installed: shell engine unit tests skipped"
    fi
    if out=$("$PY" -m unittest discover -s tests 2>&1); then
        pass "unit tests: $(grep -oE 'Ran [0-9]+ tests' <<< "$out")"
    else
        printf '%s\n' "$out" | tail -n 30
        fail "unit tests"
    fi
fi

# ── 1b. window tests ────────────────────────────────────────────────────────
if (( GUI )); then
    section "Window tests"
    if ! "$PY" -c 'import gi; gi.require_version("Gtk", "4.0"); gi.require_version("Adw", "1")' 2> /dev/null; then
        fail "$PY has no GTK 4 / libadwaita bindings (set MK_PYTHON)"
    elif ! command -v xvfb-run > /dev/null || ! command -v dbus-run-session > /dev/null; then
        fail "needs xvfb-run and dbus-run-session (dnf install xorg-x11-server-Xvfb dbus-daemon)"
    else
        # each in its own private home and bus, all at once: they never see your notes or your session.
        # A display number of their own each: started together, two could pick the same one, and the
        # first to finish then took the other's screen away.
        logs=$(mktemp -d)
        display=100
        for t in tests/gui/*.py; do
            name=$(basename "$t" .py)
            [[ "$name" == harness ]] && continue
            home="$logs/$name"
            mkdir -p "$home"/{config,data,cache,Documents,Pictures}
            display=$((display + 20))
            HOME="$home" XDG_CONFIG_HOME="$home/config" XDG_DATA_HOME="$home/data" XDG_CACHE_HOME="$home/cache" \
                GSETTINGS_BACKEND=memory NO_AT_BRIDGE=1 GTK_A11Y=none GSK_RENDERER=cairo GDK_BACKEND=x11 MK_BOOTH_TEST=1 \
                timeout 120 dbus-run-session -- xvfb-run -a -n "$display" -s "-screen 0 1440x950x24" "$PY" -X faulthandler "$t" > "$logs/$name.log" 2>&1 &
        done
        wait
        for log in "$logs"/*.log; do
            name=$(basename "$log" .log)
            if grep -q '^all passed$' "$log"; then
                pass "$name: $(grep -c '^ok ' "$log") checks"
            else
                shown=$(grep -vE 'portal|dbus-daemon' "$log" | grep -E '^FAIL|^Traceback|^  File|Error')
                printf '%s\n' "${shown:-$(grep -v dbus-daemon "$log")}" | sed 's/^/      /' | tail -n 20
                fail "$name (window test)"
            fi
        done
        rm -rf "$logs"
    fi
fi

# ── 1c. the extensions in a private GNOME Shell ─────────────────────────────
if (( SHELL_TESTS )); then
    section "GNOME Shell tests"
    if [[ -z "${MK_GNOME_SHELL:-}" ]] && ! command -v gnome-shell > /dev/null; then
        fail "gnome-shell isn't installed (or set MK_GNOME_SHELL)"
    elif ! command -v dbus-daemon > /dev/null || ! command -v glib-compile-schemas > /dev/null; then
        fail "needs dbus-daemon and glib-compile-schemas (dnf install dbus-daemon glib2-devel)"
    elif "$PY" tests/shell/checks.py; then
        pass "both extensions in a real GNOME Shell"
    else
        fail "GNOME Shell tests (above)"
    fi
    if out=$(tests/shell/sync.sh 2>&1); then
        pass "sync.sh twice in a throwaway home: $(grep -c '^ok ' <<< "$out") checks"
    else
        grep -v '^ok \|dbus-daemon' <<< "$out" | tail -n 25 | sed 's/^/      /'
        fail "sync.sh in a throwaway home (tests/shell/sync.sh)"
    fi
fi

# ── 2. screenshots ──────────────────────────────────────────────────────────
# name | program and arguments | MK_VERIFY_PAGE (optional)
APPS=(
    "control-center-dashboard|bin/mk-center|dashboard"
    "control-center-shell|bin/mk-center|shell"
    "control-center-island|bin/mk-center|island"
    "control-center-gestures|bin/mk-center|gestures"
    "control-center-modules|bin/mk-center|modules"
    "control-center-audio|bin/mk-center|audio"
    "control-center-health|bin/mk-center|health"
    "control-center-wallpaper|bin/mk-center|studio"
    "control-center-lockscreen|bin/mk-center|lockscreen"
    "control-center-topbar|bin/mk-center|topbar"
    "control-center-security|bin/mk-center|security"
    "notes|bin/mk-notes|"
    "notes-quick-capture|bin/mk-notes --quick|"
    "photo-booth|bin/camera-controls|"
    "photo-booth-countdown|bin/camera-controls|countdown"
    "photo-booth-drawer|bin/camera-controls|drawer"
    "photo-booth-strip|bin/camera-controls|strip"
    "photo-booth-edit|bin/camera-controls|edit"
    "focus-timer|bin/mk-timer|"
    "control-center-lock|bin/mk-center|lock"
    "speedtest|bin/mk-speedtest --gui|"
    "shortcuts|bin/show-shortcuts|"
    "tour|bin/mk-tour|"
    "screensaver-settings|bin/mk-screensaver settings|"
)
if (( SHOTS )); then
    section "Screenshots → $OUT"
    mkdir -p "$OUT"
    if ! "$PY" -c 'import gi; gi.require_version("Gtk", "4.0"); gi.require_version("Adw", "1")' 2> /dev/null; then
        fail "$PY has no GTK 4 / libadwaita bindings (set MK_PYTHON)"
    else
        WRAP=()
        if [[ -z "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ]]; then
            command -v xvfb-run > /dev/null || { fail "no display and no xvfb-run"; WRAP=(false); }
            WRAP=(xvfb-run -a -s "-screen 0 1600x1000x24")
            export GDK_BACKEND=x11     # (mkcommon.verify grabs the window from the X server)
            command -v dbus-run-session > /dev/null && WRAP=(dbus-run-session -- "${WRAP[@]}")
        fi
        # a private home: screenshots never read or touch your notes, config or vault
        SANDBOX=$(mktemp -d)
        mkdir -p "$SANDBOX/config" "$SANDBOX/data" "$SANDBOX/cache" "$SANDBOX/home/Documents"
        # the repo's extension schemas, compiled into the sandbox (pages that edit them show real
        # controls), a fake Legion in conservation (tests/fixtures), and GSettings in memory only:
        # nothing reaches your dconf database
        for d in extensions/*/schemas; do
            uuid=$(basename "$(dirname "$d")")
            mkdir -p "$SANDBOX/data/gnome-shell/extensions/$uuid/schemas"
            cp "$d"/*.xml "$SANDBOX/data/gnome-shell/extensions/$uuid/schemas/"
            glib-compile-schemas "$SANDBOX/data/gnome-shell/extensions/$uuid/schemas" 2> /dev/null || true
        done
        python3 tests/fixtures/make_sysfs.py "$SANDBOX/sysfs"
        # a few sample photos for Photo Booth's gallery drawer (ImageMagick, when it's there)
        if command -v convert > /dev/null; then
            mkdir -p "$SANDBOX/home/Pictures/MK Booth"
            for g in "#ff6b6b-#feca57" "#48dbfb-#5f27cd" "#1dd1a1-#10ac84" "#f368e0-#ff9f43"; do
                convert -size 320x180 "gradient:$g" "$SANDBOX/home/Pictures/MK Booth/sample-${g//#/}.png" 2> /dev/null || true
            done
        fi
        # sample notes for MK Notes
        mkdir -p "$SANDBOX/home/Documents/MK-Notes"
        cp -r tests/fixtures/notes/. "$SANDBOX/home/Documents/MK-Notes/" 2> /dev/null || true
        for spec in "${APPS[@]}"; do
            IFS='|' read -r name cmd page <<< "$spec"
            if [[ -n "${MK_VERIFY_APPS:-}" ]] && [[ " $MK_VERIFY_APPS " != *" $name "* ]]; then
                continue
            fi
            read -ra argv <<< "$cmd"
            [[ -f "${argv[0]}" ]] || { skip "$name: ${argv[0]} not in this repo"; continue; }
            for scheme in dark light; do
                png="$OUT/$name-$scheme.png"
                rm -f "$png"
                log=$(HOME="$SANDBOX/home" XDG_CONFIG_HOME="$SANDBOX/config" XDG_DATA_HOME="$SANDBOX/data" \
                    XDG_CACHE_HOME="$SANDBOX/cache" GSK_RENDERER=${GSK_RENDERER:-cairo} \
                    GSETTINGS_BACKEND=memory MK_SYSFS_ROOT="$SANDBOX/sysfs" NO_AT_BRIDGE=1 \
                    MK_VERIFY_SCREENSHOT="$png" MK_VERIFY_PAGE="$page" MK_VERIFY_SCHEME="$scheme" \
                    MK_BOOTH_TEST=1 MK_VERIFY_REPO="$REPO" MK_VERIFY_DEBUG="${MK_VERIFY_DEBUG:-}" \
                    timeout 45 "${WRAP[@]}" "$PY" "${argv[@]}" 2>&1)
                [[ -n "${MK_VERIFY_DEBUG:-}" ]] && grep "mk-verify" <<< "$log"
                if [[ -s "$png" ]]; then
                    pass "$name ($scheme): $png"
                else
                    printf '%s\n' "$log" | grep -vE 'Gtk-WARNING.*(theme parsing|Theme parser)|dbind-WARNING|libEGL|MESA' | tail -n 12 | sed 's/^/      /'
                    fail "$name ($scheme): no screenshot"
                fi
                # any Python traceback is a failure even if a picture came out
                if grep -q 'Traceback (most recent call last)' <<< "$log"; then
                    printf '%s\n' "$log" | grep -A12 Traceback | sed 's/^/      /'
                    fail "$name ($scheme): traceback"
                fi
            done
        done
        rm -rf "$SANDBOX"
        echo "  Open them and look: alignment, contrast in both schemes, padding, clipped text."
    fi
fi

# ── 3. runtime (on the real machine, inside the GNOME session) ───────────────
if (( SYNC )); then
    section "Sync"
    ./sync.sh || fail "sync.sh"
fi
if (( RUNTIME )); then
    section "GNOME session"
    if [[ "${XDG_CURRENT_DESKTOP:-}" != *GNOME* ]] || ! command -v gnome-extensions > /dev/null; then
        fail "not inside a GNOME session: run this from a terminal on the desktop"
    else
        for uuid in mk-shell-engine@mehulk mk-indicator@mehulk; do
            state=$(gnome-extensions info "$uuid" 2> /dev/null | sed -n 's/^ *State: //p')
            if [[ "$state" == ACTIVE || "$state" == ENABLED ]]; then pass "$uuid: $state"; else fail "$uuid: ${state:-not installed}"; fi
        done
        line=$(journalctl -b -o cat --user --no-pager 2> /dev/null | grep -E 'mk-shell-engine: (all|[0-9]+) modules' | tail -n 1)
        [[ -z "$line" ]] && line=$(journalctl -b -o cat --no-pager /usr/bin/gnome-shell 2> /dev/null | grep -E 'mk-shell-engine: (all|[0-9]+) modules' | tail -n 1)
        if [[ "$line" == *"all "* ]]; then pass "${line}"; elif [[ -n "$line" ]]; then fail "$line"; else skip "no engine start-up line this boot (log out and in after a sync)"; fi
        # The overhaul's zero-error check: errors in this boot that come from MK's code
        errors=$( { journalctl -b -o cat --no-pager /usr/bin/gnome-shell 2> /dev/null; journalctl -b -o cat --user --no-pager 2> /dev/null; } \
            | grep -iE 'JS ERROR|TypeError|ReferenceError|already disposed|mk-shell-engine|mk-indicator' \
            | grep -iE 'mk-shell-engine|mk-indicator|mehulk|wack-sonoma|already disposed' \
            | grep -vE 'mk-shell-engine: all [0-9]+ modules initialized|mk-indicator: (started|ready)' \
            | sort | uniq -c | sort -rn | head -n 30)
        if [[ -z "$errors" ]]; then
            pass "journal: zero errors from MK's shell code this boot"
        else
            printf '%s\n' "$errors" | sed 's/^/      /'
            fail "journal: errors from MK's shell code (above)"
        fi
    fi
    section "Hardware (read-only)"
    PYTHONPATH=apps/common:lib "$PY" -m mkcommon.hardware 2> /dev/null | sed 's/^/    /' || skip "hardware snapshot unavailable"
fi

section "Result"
if (( ${#FAILED[@]} )); then
    printf '  \e[31m%d check(s) failed:\e[0m\n' "${#FAILED[@]}"
    printf '    - %s\n' "${FAILED[@]}"
    exit 1
fi
echo "  All requested checks passed."
