#!/usr/bin/env bash
# scripts/setup-hyprland.sh: an optional MK Hyprland session beside GNOME. Pick "Hyprland" or
# "GNOME" from the gear on the GDM login screen; GNOME stays the default and is never changed.
#
#   sudo ./scripts/setup-hyprland.sh               install: the ashbuk/Hyprland-Fedora COPR and
#                                                  the packages (root)
#   ./scripts/setup-hyprland.sh --configure        as you, no sudo: MK's dotfiles from hyprland/
#                                                  into ~/.config, the helpers into ~/.local/bin
#   ./scripts/setup-hyprland.sh --check            validate hyprland/ offline (changes nothing)
#   ./scripts/setup-hyprland.sh --dry-run [...]    print what install or --configure would do
#   sudo ./scripts/setup-hyprland.sh --remove      remove the Hyprland packages and the COPR
#
# Why this COPR: Fedora 44/45 don't ship Hyprland. ashbuk/Hyprland-Fedora builds the current
# release (0.57.x) with its hypr* libraries vendored under /usr/libexec/hyprland/vendor, so a
# Fedora update can never leave hyprutils/hyprlang at a mismatched ABI. hyprlock, hypridle,
# hyprlauncher, hyprshutdown and hyprpaper are subpackages of the same build. The desktop shell is
# Noctalia, from Fedora itself; hyprland/noctalia holds MK's palette, config and plugin for it.
#
# What it never does:
#   - write /etc/environment, ~/.profile, ~/.bash_profile or anything else GNOME reads: every
#     Hyprland-only variable lives in ~/.config/hypr/hyprland.lua
#   - change the default session, GDM, the bootloader, PAM or the kernel command line
#   - start gnome-keyring-daemon (Fedora 45's Secret Service is oo7; two providers fight)
#   - overwrite a file you wrote: a config that isn't MK's is saved once as FILE.bak first, and
#     ~/.config/hypr/user.lua and kitty's user.conf are yours and never touched
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../core/lib.sh
. "$SCRIPT_DIR/core/lib.sh"

SRC="$SCRIPT_DIR/hyprland"
COPR="ashbuk/Hyprland-Fedora"
COPR_REPO="/etc/yum.repos.d/_copr:copr.fedorainfracloud.org:ashbuk:Hyprland-Fedora.repo"
MARKER="MK Workstation"   # first line of every generated file

# The compositor and its own tools (all from the COPR, one build, versions locked together)
HYPR_PACKAGES=(hyprland hyprlock hypridle hyprlauncher hyprshutdown hyprpaper hyprland-guiutils
    xdg-desktop-portal-hyprland)
# The rest of the session, all from Fedora itself
SESSION_PACKAGES=(noctalia xdg-desktop-portal-gtk waybar SwayNotificationCenter kitty fuzzel
    grim slurp wl-clipboard cliphist tesseract tesseract-langpack-eng
    pavucontrol playerctl brightnessctl network-manager-applet blueman mate-polkit git
    python3-opencv gtk4-layer-shell python3-gobject gtk4 libnotify libcanberra-gtk3 sound-theme-freedesktop
    google-noto-sans-symbols-2-fonts google-noto-color-emoji-fonts adwaita-sans-fonts xdg-user-dirs)
# Nice to have, and not in every Fedora or COPR: with one of these the screen stands still while you
# pick an area for a screenshot
OPTIONAL_PACKAGES=(hyprpicker wayfreeze)
# The simple desktop's dock (Noctalia has its own): nwg-dock-hyprland 0.4.10+ speaks Hyprland 0.57's
# Lua dispatch (older ones' clicks do nothing). Fedora 44/45 don't package it, so it is built from its release tag when missing.
DOCK_TAG="v0.4.11"
DOCK_MIN="0.4.10"
DOCK_BUILD_DEPS=(golang gcc git gtk3-devel gtk-layer-shell-devel gobject-introspection-devel
    cairo-gobject-devel gdk-pixbuf2-devel)
# What --remove takes away again (shared tools such as kitty or grim stay)
REMOVE_PACKAGES=("${HYPR_PACKAGES[@]}" noctalia waybar SwayNotificationCenter cliphist fuzzel)

MODE=install
for arg in "$@"; do
    case "$arg" in
        --configure) MODE=configure ;;
        --check) MODE=check ;;
        --remove) MODE=remove ;;
        --dry-run) DRY_RUN=1 ;;
        -h | --help) sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "Unknown option: $arg (see --help)" >&2; exit 2 ;;
    esac
done

finish() {
    if (( ${#MK_WARNINGS[@]} )); then
        echo "  Warnings:"
        printf '    ! %s\n' "${MK_WARNINGS[@]}"
    fi
    exit 0
}

# ---------------------------------------------------------------- install / remove (root)
install_packages() {
    if [[ -r /etc/os-release ]]; then
        # shellcheck disable=SC1091
        . /etc/os-release
        if [[ "${ID:-}" != fedora ]]; then
            echo "This is for Fedora (found ${ID:-unknown})." >&2
            exit 1
        fi
        (( ${VERSION_ID:-0} >= 44 )) || mk_warn "Fedora ${VERSION_ID:-?}: the COPR is built for 44 and newer"
    fi

    # Another Hyprland COPR (solopasha, lionheartp, ...) would ship hyprutils/hyprlang as
    # separate packages, which is exactly the ABI mismatch this COPR avoids. Say so; don't
    # disable someone else's repo behind your back.
    local other
    for other in /etc/yum.repos.d/_copr:copr.fedorainfracloud.org:*.repo; do
        [[ -e "$other" && "$other" != "$COPR_REPO" ]] || continue
        if grep -qi 'hypr' "$other" && grep -q '^enabled=1' "$other"; then
            mk_warn "Another Hyprland COPR is enabled ($(basename "$other")). If dnf reports conflicts: sudo dnf copr disable <owner/project>"
        fi
    done

    echo "==> COPR $COPR (Hyprland 0.57+, vendored hypr* libraries)"
    if [[ -e "$COPR_REPO" ]] && grep -q '^enabled=1' "$COPR_REPO"; then
        mk_info "already enabled"
    else
        run dnf -y copr enable "$COPR"
    fi

    echo "==> Hyprland and its tools"
    ensure_pkgs "${HYPR_PACKAGES[@]}" || true
    echo "==> Noctalia, terminal, clipboard, screenshots, OCR, and the simple desktop"
    ensure_pkgs "${SESSION_PACKAGES[@]}" || true
    ensure_pkgs "${OPTIONAL_PACKAGES[@]}" || true

    install_dock

    if (( !DRY_RUN )); then
        local pkg
        for pkg in hyprland hyprlock hypridle noctalia waybar SwayNotificationCenter; do
            rpm -q "$pkg" &> /dev/null || mk_warn "$pkg did not install: the session will be incomplete"
        done
    fi
    echo "✔ Packages done. Next, as yourself (no sudo): $0 --configure"
}

dock_version_ok() {
    local v
    command -v nwg-dock-hyprland &> /dev/null || return 1
    v=$(nwg-dock-hyprland -v 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)
    [[ -n "$v" && "$(printf '%s\n%s\n' "$v" "$DOCK_MIN" | sort -V | head -n 1)" == "$DOCK_MIN" ]]
}

install_dock() {
    echo "==> Dock (nwg-dock-hyprland, auto-hidden)"
    if dock_version_ok; then
        mk_info "nwg-dock-hyprland $(nwg-dock-hyprland -v 2>&1 | grep -oE '[0-9.]+$') is new enough"
        return 0
    fi
    # Fedora's own package first, if this release has one that is new enough
    ensure_pkgs nwg-dock-hyprland || true
    dock_version_ok && return 0
    if (( DRY_RUN )); then
        printf '    [dry-run] build nwg-dock-hyprland %s from source into /usr/local\n' "$DOCK_TAG"
        return 0
    fi
    mk_info "building nwg-dock-hyprland $DOCK_TAG from source (a few minutes, once)"
    ensure_pkgs "${DOCK_BUILD_DEPS[@]}" || true
    local tmp
    tmp=$(mktemp -d)
    if git clone -q --depth 1 --branch "$DOCK_TAG" https://github.com/nwg-piotr/nwg-dock-hyprland.git "$tmp/src" \
        && (cd "$tmp/src" && GOTOOLCHAIN=auto GOFLAGS=-mod=mod GOPATH="$tmp/go" go build -o nwg-dock-hyprland .); then
        install -Dm755 "$tmp/src/nwg-dock-hyprland" /usr/local/bin/nwg-dock-hyprland
        install -d /usr/local/share/nwg-dock-hyprland
        cp -r "$tmp/src/images" /usr/local/share/nwg-dock-hyprland/
        install -m644 "$tmp/src/config/style.css" /usr/local/share/nwg-dock-hyprland/style.css
        mk_log "/usr/local/bin/nwg-dock-hyprland ($DOCK_TAG)"
    else
        mk_warn "Could not build nwg-dock-hyprland: the session runs without a dock (Super+Space still launches apps)"
    fi
    chmod -R u+w "$tmp" 2> /dev/null   # Go's module cache is read-only
    rm -rf "$tmp"
}

remove_packages() {
    echo "==> Removing the Hyprland session (GNOME is not touched; ~/.config is left as it is)"
    local installed=() pkg
    for pkg in "${REMOVE_PACKAGES[@]}"; do
        rpm -q "$pkg" &> /dev/null && installed+=("$pkg")
    done
    (( ${#installed[@]} )) && run dnf remove -y "${installed[@]}"
    if [[ -x /usr/local/bin/nwg-dock-hyprland ]]; then
        run rm -f /usr/local/bin/nwg-dock-hyprland
        run rm -rf /usr/local/share/nwg-dock-hyprland
    fi
    [[ -e "$COPR_REPO" ]] && run dnf -y copr disable "$COPR"
    echo "✔ Removed. Choose GNOME on the login screen (it is the default anyway)."
}

# ---------------------------------------------------------------- configure (as the user)
# GNOME accent names -> the hex GNOME 47+ uses for them
accent_hex() {
    local name
    name=$(gsettings get org.gnome.desktop.interface accent-color 2> /dev/null | tr -d "'") || true
    case "$name" in
        teal) echo 2190a4 ;;
        green) echo 3a944a ;;
        yellow) echo c88800 ;;
        orange) echo ed5b00 ;;
        red) echo e62d42 ;;
        pink) echo d56199 ;;
        purple) echo 9141ac ;;
        slate) echo 6f8396 ;;
        *) echo 3584e4 ;;
    esac
}

# The wallpaper GNOME shows in dark mode, as a plain picture file hyprpaper can read
wallpaper_path() {
    local uri path
    for key in picture-uri-dark picture-uri; do
        uri=$(gsettings get org.gnome.desktop.background "$key" 2> /dev/null | tr -d "'") || continue
        path=$(python3 -c 'import sys, urllib.parse; u = sys.argv[1]; print(urllib.parse.unquote(u[7:]) if u.startswith("file://") else u)' "$uri")
        if [[ -f "$path" && "$path" =~ \.(png|jpe?g|webp|jxl)$ ]]; then
            echo "$path"
            return
        fi
    done
    for path in "$HOME"/Pictures/Wallpapers/* "$HOME"/.local/share/mk-workstation/assets/wallpapers/* /usr/share/backgrounds/fedora-workstation/* /usr/share/backgrounds/*; do
        if [[ -f "$path" && "$path" =~ \.(png|jpe?g|webp|jxl)$ ]]; then
            echo "$path"
            return
        fi
    done
}

backlight_device() {
    local dev first=""
    for dev in /sys/class/backlight/*; do
        [[ -e "$dev" ]] || continue
        [[ -z "$first" ]] && first=$(basename "$dev")
        # a vendor/GPU device beats the generic ACPI one
        [[ "$(basename "$dev")" != acpi_video* ]] && { basename "$dev"; return; }
    done
    echo "${first:-intel_backlight}"
}

# install_file DEST CONTENT: write MK's version of DEST. MK remembers every file it wrote in
# ~/.config/mk-hyprland/managed; a file there that MK didn't write (yours, from before) is kept
# once as DEST.bak before MK's version replaces it.
MANAGED="${XDG_CONFIG_HOME:-$HOME/.config}/mk-hyprland/managed"
install_file() {
    local dest=$1 content=$2
    if [[ -f "$dest" ]] && ! grep -qxF -- "$dest" "$MANAGED" 2> /dev/null; then
        backup_once "$dest"
        [[ -e "$dest.bak" ]] && mk_info "kept your ${dest/#$HOME/\~} as ${dest/#$HOME/\~}.bak"
    fi
    if put "$dest" "$content"; then
        mk_log "${dest/#$HOME/\~}"
    fi
    if (( !DRY_RUN )) && ! grep -qxF -- "$dest" "$MANAGED" 2> /dev/null; then
        mkdir -p "$(dirname "$MANAGED")"
        printf '%s\n' "$dest" >> "$MANAGED"
    fi
}

# Earlier versions wrote MK's Waybar files into ~/.config/waybar. Give that directory back:
# put your own file back from FILE.bak where MK saved one, otherwise remove MK's copy.
release_old_waybar_dir() {
    local cfg=$1 f
    [[ -f "$MANAGED" ]] || return 0
    for f in "$cfg/waybar/config.jsonc" "$cfg/waybar/style.css" "$cfg/waybar/mk-colors.css"; do
        grep -qxF -- "$f" "$MANAGED" || continue
        if [[ -f "$f.bak" ]]; then
            run mv -f "$f.bak" "$f" && mk_log "restored your ${f/#$HOME/\~} from .bak"
        else
            run rm -f "$f" && mk_log "removed MK's old ${f/#$HOME/\~}"
        fi
        if (( !DRY_RUN )); then
            grep -vxF -- "$f" "$MANAGED" > "$MANAGED.tmp" || true
            mv -f "$MANAGED.tmp" "$MANAGED"
        fi
    done
}

# The dock's apps: the ones pinned in GNOME, so both desktops have the same (as TOML strings)
pinned_apps() {
    gsettings get org.gnome.shell favorite-apps 2> /dev/null | python3 -c '
import ast, json, sys
try:
    apps = ast.literal_eval(sys.stdin.read().strip().removeprefix("@as "))
except (SyntaxError, ValueError):
    apps = []
apps = apps or ["org.gnome.Nautilus.desktop", "kitty.desktop"]
print(", ".join(json.dumps(a.removesuffix(".desktop")) for a in apps))'
}

# MK's Noctalia plugin is a directory of its own: copied beside the old one, then swapped in, so a
# shell that reads it meanwhile never sees half a copy.
SHELL_CHANGED=0
install_plugin() {
    local dest=$1
    if diff -rq -x __pycache__ "$SRC/noctalia/plugin" "$dest" &> /dev/null; then return 0; fi
    SHELL_CHANGED=1
    if (( DRY_RUN )); then
        printf '    [dry-run] copy hyprland/noctalia/plugin to %s\n' "$dest"
        return 0
    fi
    rm -rf "$dest.new"
    mkdir -p "$(dirname "$dest")"
    cp -rL "$SRC/noctalia/plugin" "$dest.new"
    rm -rf "$dest.new/__pycache__"
    rm -rf "$dest"
    mv "$dest.new" "$dest"
    mk_log "${dest/#$HOME/\~} (MK's Noctalia plugin)"
}

# The Quickshell desktop before Noctalia: MK's own files, nothing of yours
remove_old_shell() {
    local cfg=$1
    [[ -f "$cfg/mk-hyprland/shell/shell.qml" ]] && run rm -rf "$cfg/mk-hyprland/shell" && mk_log "removed the old MK shell (Noctalia replaces it)"
    [[ -f "$cfg/mk-hyprland/theme.json" ]] && run rm -f "$cfg/mk-hyprland/theme.json"
    [[ -f "$HOME/.local/bin/mk-hypr-radio" ]] && run rm -f "$HOME/.local/bin/mk-hypr-radio"
    return 0
}

# hyprlock offers the fingerprint only when there is a reader and you enrolled a finger
fingerprint_ready() {
    command -v fprintd-list > /dev/null || return 1
    LC_ALL=C timeout 5 fprintd-list "$(id -un)" 2> /dev/null | grep -qE '^ *- #[0-9]+:'
}

configure_user() {
    if [[ $EUID -eq 0 ]] && (( !DRY_RUN )); then
        echo "--configure writes your own config: run it without sudo" >&2
        exit 1
    fi
    local cfg="${XDG_CONFIG_HOME:-$HOME/.config}" accent wall backlight bin="$HOME/.local/bin"
    # MK's own pictures (sync.sh installs the same ones): the wallpaper strip's, and the fallback
    local walls="$HOME/.local/share/mk-workstation/assets/wallpapers"
    if [[ ! -d "$walls" ]]; then
        run mkdir -p "$walls"
        run cp "$SCRIPT_DIR"/assets/wallpapers/*.jpg "$walls/"
    fi
    accent=$(accent_hex)
    wall=$(wallpaper_path)
    backlight=$(backlight_device)
    echo "==> Dotfiles (accent #$accent, wallpaper ${wall:-none found}, backlight $backlight)"

    # Colours, one source for every surface
    install_file "$cfg/hypr/mk-colors.lua" "-- $MARKER: written by setup-hyprland.sh --configure from GNOME's accent colour
return {
    accent = \"rgb($accent)\",
    accent_soft = \"rgba(${accent}66)\",
    inactive = \"rgba(ffffff1a)\",
}"
    install_file "$cfg/hypr/mk-colors.conf" "# $MARKER: written by setup-hyprland.sh --configure from GNOME's accent colour
\$accent = rgb($accent)"
    local fingerprint=false
    if fingerprint_ready; then fingerprint=true; fi
    install_file "$cfg/hypr/mk-lock.conf" "# $MARKER: written by setup-hyprland.sh --configure
auth {
    fingerprint {
        enabled = $fingerprint
    }
}"
    local css="/* $MARKER: written by setup-hyprland.sh --configure from GNOME's accent colour */
@define-color accent #$accent;"
    install_file "$cfg/mk-hyprland/waybar/mk-colors.css" "$css"
    install_file "$cfg/swaync/mk-colors.css" "$css"
    install_file "$cfg/mk-hyprland/kitty/mk-colors.conf" "# $MARKER: accent from GNOME
active_border_color #$accent
url_color #$accent"

    # The configs themselves
    install_file "$cfg/hypr/hyprland.lua" "$(cat "$SRC/hypr/hyprland.lua")"
    install_file "$cfg/hypr/hyprlock.conf" "$(cat "$SRC/hypr/hyprlock.conf")"
    install_file "$cfg/hypr/hypridle.conf" "$(cat "$SRC/hypr/hypridle.conf")"
    if [[ -n "$wall" ]]; then
        install_file "$cfg/hypr/hyprpaper.conf" "$(sed "s|@WALLPAPER@|$wall|" "$SRC/hypr/hyprpaper.conf.in")"
    else
        mk_warn "No wallpaper picture found: hyprpaper will show a plain background"
    fi
    # Noctalia. Yours: any other .toml file in the same directory, or its Settings window.
    local toml="$cfg/noctalia/mk.toml" was
    was=$(cat "$toml" 2> /dev/null || true)
    install_file "$toml" "$(BIN=$bin WALL=$wall PINS=$(pinned_apps) python3 -c '
import json, os, sys
text = sys.stdin.read().replace("@BIN@", os.environ["BIN"]).replace("@PINNED@", os.environ["PINS"])
print(text.replace("\"@WALLPAPER@\"", json.dumps(os.environ["WALL"], ensure_ascii=False)))' < "$SRC/noctalia/mk.toml.in")"
    [[ "$was" == "$(cat "$toml" 2> /dev/null || true)" ]] || SHELL_CHANGED=1
    install_file "$cfg/noctalia/palettes/MK-Obsidian.json" "$(sed "s|@ACCENT@|$accent|g" "$SRC/noctalia/palettes/MK-Obsidian.json.in")"
    install_plugin "${XDG_DATA_HOME:-$HOME/.local/share}/noctalia/plugins/mk-edition"
    remove_old_shell "$cfg"
    if (( !DRY_RUN )) && command -v noctalia > /dev/null; then
        noctalia config validate > /dev/null 2>&1 || mk_warn "Noctalia doesn't accept its config: noctalia config validate"
    fi
    # The simple desktop, used when Noctalia can't run. Waybar lives in MK's own directory
    # (mk-hypr-bar starts it with -c/-s), so ~/.config/waybar stays whatever your other setups put there.
    install_file "$cfg/mk-hyprland/waybar/config.jsonc" "$(cat "$SRC/waybar/config.jsonc")"
    install_file "$cfg/mk-hyprland/waybar/style.css" "$(cat "$SRC/waybar/style.css")"
    release_old_waybar_dir "$cfg"
    install_file "$cfg/nwg-dock-hyprland/mk-dock.css" "$(cat "$SRC/dock/mk-dock.css")"
    install_file "$cfg/swaync/config.json" "$(sed -e "s|@BIN@|$bin|g" -e "s|@BACKLIGHT@|$backlight|g" "$SRC/swaync/config.json.in")"
    install_file "$cfg/swaync/style.css" "$(cat "$SRC/swaync/style.css")"
    install_file "$cfg/fuzzel/fuzzel.ini" "$(sed "s|@ACCENT@|$accent|g" "$SRC/fuzzel/fuzzel.ini.in")"
    install_file "$cfg/mk-hyprland/kitty/kitty.conf" "$(cat "$SRC/kitty/kitty.conf")"

    # Yours: created empty once, never overwritten
    if [[ ! -e "$cfg/hypr/user.lua" ]]; then
        put "$cfg/hypr/user.lua" "-- Your own Hyprland settings. Loaded after MK's hyprland.lua; MK never overwrites this file.
-- Examples:
-- hl.monitor({ output = \"eDP-1\", mode = \"2560x1600@165\", position = \"0x0\", scale = 1.6 })
-- hl.bind(\"SUPER + B\", hl.dsp.exec_cmd(\"zen-browser\"))" && mk_log "$cfg/hypr/user.lua (yours)"
    fi
    if [[ ! -e "$cfg/mk-hyprland/kitty/user.conf" ]]; then
        put "$cfg/mk-hyprland/kitty/user.conf" "# Your kitty settings for the Hyprland session (never overwritten)" || true
    fi

    # Helpers
    local f
    for f in "$SRC"/bin/mk-hypr-*; do
        if put "$bin/$(basename "$f")" "$(cat "$f")"; then
            run chmod +x "$bin/$(basename "$f")"
            mk_log "$bin/$(basename "$f")"
        fi
    done

    # The wallpaper strip's chooser (sync.sh installs the same one)
    if put "$bin/mk-wallpaper" "$(cat "$SCRIPT_DIR/bin/mk-wallpaper")"; then
        run chmod +x "$bin/mk-wallpaper"
        mk_log "$bin/mk-wallpaper"
    fi
    run mkdir -p "$HOME/Pictures/Screenshots"

    # Fedora 45's Secret Service. Enabled for your user so it is there in every session.
    if systemctl --user cat oo7-daemon.service &> /dev/null; then
        if ! systemctl --user is-enabled oo7-daemon.service &> /dev/null; then
            run systemctl --user enable oo7-daemon.service || mk_warn "Could not enable oo7-daemon.service"
        fi
    else
        mk_info "oo7-daemon.service not found: secrets use whatever this Fedora provides"
    fi

    # Running in Hyprland right now? Reload what can reload.
    if [[ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ]] && (( !DRY_RUN )); then
        hyprctl reload > /dev/null 2>&1 || true
        case "$("$bin/mk-hypr-shell" status)" in
            simple | stopped) "$bin/mk-hypr-shell" restart || true ;;
            ready) if (( SHELL_CHANGED )); then "$bin/mk-hypr-shell" restart || true; fi ;;
        esac
    fi
    echo "✔ Configured. Log out, click the gear on the login screen and pick Hyprland."
    echo "  (Pick \"Hyprland\", not \"Hyprland (uwsm-managed)\".) GNOME is still there and still the default."
}

# ---------------------------------------------------------------- check (offline, CI-safe)
check_repo() {
    "$SRC/tests/validate.sh"
}

case "$MODE" in
    install | remove)
        if (( !DRY_RUN )) && [[ $EUID -ne 0 ]]; then
            echo "This step installs packages: sudo $0 $*" >&2
            exit 1
        fi
        if [[ "$MODE" == remove ]]; then remove_packages; else install_packages; fi
        ;;
    configure) configure_user ;;
    check) check_repo ;;
esac
finish
