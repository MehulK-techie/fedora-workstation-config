#!/usr/bin/env bash
# browser/zen/sync-zen.sh: Zen Browser's setup, kept in this repo (sanitized files only).
#
#   sync-zen.sh apply [--dry-run]   repo -> this machine (sync.sh and setup.sh run it)
#   sync-zen.sh export              your live Zen profile -> repo (run it yourself, then commit)
#
# apply, as you:
#   * Flatpak overrides for app.zen_browser.zen: --socket=wayland --device=dri MOZ_ENABLE_WAYLAND=1
#   * Zen as the default browser (xdg-settings), when it isn't already
#   * policies.json (uBlock Origin, installed on first start) into the per-user Flatpak
#     extension app.zen_browser.zen.systemconfig, which Zen's Flatpak mounts at /app/etc/zen
#   * the active "*.Default (release)" profile: user.js and chrome/userChrome.css as marked
#     blocks (your own lines and sync.sh's touchpad/accent blocks stay), chrome/zen-themes.css
#     and chrome/zen-themes/ (Zen Mods), zen-themes.json, containers.json copied over
# apply, as root (setup.sh): only the system-wide policies.json, in
#   /var/lib/flatpak/extension/app.zen_browser.zen.systemconfig/<arch>/stable/policies/
#
# Never read or written: logins, cookies, history, sessions, keys, certificates, *.sqlite,
# extensions' storage. No Zen, or no profile yet: those parts are skipped and it exits 0.
# Idempotent: a second apply changes nothing.
set -euo pipefail

REPO_ZEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ZEN_ID="app.zen_browser.zen"
ARCH="$(uname -m)"
EXT_SUBPATH="extension/$ZEN_ID.systemconfig/$ARCH/stable/policies/policies.json"
BEGIN_JS="// >>> MK Zen (managed by browser/zen/sync-zen.sh; edit browser/zen/user.js)"
END_JS="// <<< MK Zen"
BEGIN_CSS="/* >>> MK Zen (managed by browser/zen/sync-zen.sh; edit browser/zen/chrome/userChrome.css) */"
END_CSS="/* <<< MK Zen */"

MODE="${1:-apply}"
DRY_RUN=0
for arg in "${@:2}"; do
    case "$arg" in
        --dry-run) DRY_RUN=1 ;;
        *) echo "sync-zen.sh: unknown option $arg" >&2; exit 2 ;;
    esac
done
case "$MODE" in
    apply | export) ;;
    -h | --help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "usage: sync-zen.sh apply [--dry-run] | export" >&2; exit 2 ;;
esac

say() { echo "    $*"; }
plan() { say "[dry-run] $*"; }

# install_file SRC DEST: copy only when different (so a second run changes nothing)
install_file() {
    if [[ -f "$2" ]] && cmp -s "$1" "$2"; then
        return 0
    fi
    mkdir -p "$(dirname "$2")"
    cp -f "$1" "$2.mk-tmp"
    mv -f "$2.mk-tmp" "$2"
}

zen_flatpak() { command -v flatpak &> /dev/null && flatpak info "$ZEN_ID" &> /dev/null; }

# ---------------------------------------------------------------- root: system policy only
if [[ $EUID -eq 0 ]]; then
    [[ "$MODE" == apply ]] || { echo "sync-zen.sh export: run it as yourself, not root" >&2; exit 1; }
    if command -v flatpak &> /dev/null && flatpak info --system "$ZEN_ID" &> /dev/null; then
        dest="/var/lib/flatpak/$EXT_SUBPATH"
        if (( DRY_RUN )); then
            plan "Zen: uBlock Origin policy -> $dest"
        else
            install_file "$REPO_ZEN/policies.json" "$dest"
            chmod 0644 "$dest"
            say "[+] Zen: system policy (uBlock Origin) in $dest"
        fi
    else
        say "[*] Zen: Flatpak not installed system-wide; no system policy"
    fi
    exit 0
fi

# ---------------------------------------------------------------- the profile
# The active profile: profiles.ini's [Install...] Default=, else the newest
# "*.Default (release)" folder, in the Flatpak's ~/.var/app/... or a native ~/.zen.
active_profile() {
    local base ini rel dir newest
    for base in "$HOME/.var/app/$ZEN_ID/.zen" "$HOME/.zen"; do
        [[ -d "$base" ]] || continue
        ini="$base/profiles.ini"
        if [[ -f "$ini" ]]; then
            rel=$(awk -F= '/^\[Install/{s=1; next} /^\[/{s=0} s && $1=="Default"{print $2; exit}' "$ini")
            if [[ -n "$rel" && -d "$base/$rel" ]]; then
                printf '%s\n' "$base/$rel"
                return 0
            fi
        fi
        newest=""
        for dir in "$base"/*.Default\ \(release\)/; do
            [[ -d "$dir" ]] || continue
            if [[ -z "$newest" || "$dir" -nt "$newest" ]]; then
                newest="$dir"
            fi
        done
        if [[ -n "$newest" ]]; then
            printf '%s\n' "${newest%/}"
            return 0
        fi
    done
    return 0
}
PROFILE=$(active_profile)

# merge_block FILE SOURCE BEGIN END: our block first, then whatever else FILE holds
merge_block() {
    python3 - "$@" << 'PY'
import re, sys
path, source, begin, end = sys.argv[1:]
try:
    text = open(path, encoding="utf-8").read()
except FileNotFoundError:
    text = ""
text = re.sub(re.escape(begin) + r".*?" + re.escape(end) + r"\n?", "", text, flags=re.S).strip("\n")
body = open(source, encoding="utf-8-sig").read().strip("\n")
out = f"{begin}\n{body}\n{end}\n" + ("\n" + text + "\n" if text else "")
with open(path + ".mk-tmp", "w", encoding="utf-8") as f:
    f.write(out)
PY
    if [[ -f "$1" ]] && cmp -s "$1.mk-tmp" "$1"; then
        rm -f "$1.mk-tmp"
    else
        mv -f "$1.mk-tmp" "$1"
    fi
}

if [[ "$MODE" == export ]]; then
    [[ -n "$PROFILE" ]] || { echo "sync-zen.sh: no Zen profile found (start Zen once first)" >&2; exit 1; }
    echo "==> Zen: exporting from $(basename "$PROFILE")"
    if [[ -f "$PROFILE/chrome/userChrome.css" ]]; then
        # only what's inside the MK Zen block: sync.sh's accent block and your other lines stay out
        python3 - "$PROFILE/chrome/userChrome.css" "$REPO_ZEN/chrome/userChrome.css" "$BEGIN_CSS" "$END_CSS" << 'PY'
import re, sys
live, repo, begin, end = sys.argv[1:]
m = re.search(re.escape(begin) + r"\n(.*?)" + re.escape(end), open(live, encoding="utf-8").read(), flags=re.S)
if m:
    open(repo, "w", encoding="utf-8").write(m.group(1))
PY
    fi
    if [[ -d "$PROFILE/chrome/zen-themes" ]]; then
        rm -rf "$REPO_ZEN/chrome/zen-themes"
        cp -r "$PROFILE/chrome/zen-themes" "$REPO_ZEN/chrome/"
    fi
    for f in chrome/zen-themes.css zen-themes.json containers.json; do
        if [[ -f "$PROFILE/$f" ]]; then cp -f "$PROFILE/$f" "$REPO_ZEN/$f"; fi
    done
    echo "    Exported. Check 'git diff browser/zen' before committing."
    exit 0
fi

# ---------------------------------------------------------------- apply, as you
if zen_flatpak; then
    if (( DRY_RUN )); then
        plan "flatpak override --user $ZEN_ID --socket=wayland --device=dri --env=MOZ_ENABLE_WAYLAND=1"
    else
        flatpak override --user --socket=wayland --device=dri --env=MOZ_ENABLE_WAYLAND=1 "$ZEN_ID"
    fi
    dest="${XDG_DATA_HOME:-$HOME/.local/share}/flatpak/$EXT_SUBPATH"
    if (( DRY_RUN )); then
        plan "Zen: uBlock Origin policy -> $dest"
    else
        install_file "$REPO_ZEN/policies.json" "$dest"
    fi
    if command -v xdg-settings &> /dev/null; then
        current=$(xdg-settings get default-web-browser 2> /dev/null || true)
        if [[ "$current" != "$ZEN_ID.desktop" ]]; then
            if (( DRY_RUN )); then
                plan "default browser: ${current:-none} -> $ZEN_ID.desktop"
            else
                xdg-settings set default-web-browser "$ZEN_ID.desktop" ||
                    say "[!] Zen: couldn't make it the default browser (Settings > Apps > Default Apps)"
            fi
        fi
    fi
else
    say "[*] Zen: Flatpak $ZEN_ID not installed; overrides, policy and default browser skipped"
fi

if [[ -z "$PROFILE" ]]; then
    say "[*] Zen: no profile yet (start Zen Browser once, then run mk sync); profile skipped"
    exit 0
fi
if (( DRY_RUN )); then
    plan "Zen profile $(basename "$PROFILE"): user.js and userChrome.css blocks, Zen Mods, zen-themes.json, containers.json"
    exit 0
fi
if [[ -f "$REPO_ZEN/user.js" ]]; then
    merge_block "$PROFILE/user.js" "$REPO_ZEN/user.js" "$BEGIN_JS" "$END_JS"
fi
mkdir -p "$PROFILE/chrome"
if [[ -f "$REPO_ZEN/chrome/userChrome.css" ]]; then
    merge_block "$PROFILE/chrome/userChrome.css" "$REPO_ZEN/chrome/userChrome.css" "$BEGIN_CSS" "$END_CSS"
fi
if [[ -f "$REPO_ZEN/chrome/zen-themes.css" ]]; then
    install_file "$REPO_ZEN/chrome/zen-themes.css" "$PROFILE/chrome/zen-themes.css"
fi
if [[ -d "$REPO_ZEN/chrome/zen-themes" ]]; then
    while IFS= read -r -d '' f; do
        install_file "$f" "$PROFILE/chrome/${f#"$REPO_ZEN/chrome/"}"
    done < <(find "$REPO_ZEN/chrome/zen-themes" -type f -print0)
fi
for f in zen-themes.json containers.json; do
    if [[ -f "$REPO_ZEN/$f" ]]; then install_file "$REPO_ZEN/$f" "$PROFILE/$f"; fi
done
say "[+] Zen: applied to $(basename "$PROFILE") (restart Zen to see it)"
