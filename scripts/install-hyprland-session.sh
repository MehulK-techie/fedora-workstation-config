#!/usr/bin/env bash
# scripts/install-hyprland-session.sh: an OPTIONAL second session, Hyprland + Noctalia, beside
# GNOME. Nothing in MK runs this for you; GNOME stays the default and stays untouched.
#
#   sudo ./scripts/install-hyprland-session.sh             install the packages (root)
#   ./scripts/install-hyprland-session.sh --configure      as you: MK's block in your Hyprland config
#   ./scripts/install-hyprland-session.sh --dry-run        print what either step would do
#   sudo ./scripts/install-hyprland-session.sh --remove    remove the packages again (GNOME unaffected)
#
# Then pick "Hyprland" from the gear on GDM's login screen; GNOME is still there.
#
# What it never does:
#   - write /etc/environment, ~/.profile, ~/.bash_profile or any file GNOME reads: every Hyprland
#     environment variable lives inside Hyprland's own config, so GNOME sessions never see them
#   - change the default session, GDM's settings, the bootloader or kernel arguments
#   - replace an existing Hyprland config: MK's part is one marked block, added once, and
#     --configure again only refreshes that block
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../core/lib.sh
. "$SCRIPT_DIR/core/lib.sh"

MODE=install
for arg in "$@"; do
    case "$arg" in
        --configure) MODE=configure ;;
        --remove) MODE=remove ;;
        --dry-run) DRY_RUN=1 ;;
        -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

PACKAGES=(hyprland xdg-desktop-portal-hyprland noctalia hyprpolkitagent)

case "$MODE" in
install|remove)
    if (( !DRY_RUN )) && [[ $EUID -ne 0 ]]; then
        echo "Installing packages needs root: sudo $0 $*" >&2
        exit 1
    fi
    if [[ "$MODE" == remove ]]; then
        run dnf remove -y "${PACKAGES[@]}"
        echo "✔ Hyprland session removed. Your ~/.config/hypr is left as it is."
        exit 0
    fi
    echo "==> Hyprland + Noctalia (Fedora's own packages)"
    ensure_pkgs "${PACKAGES[@]}"
    if ! rpm -q noctalia &> /dev/null && (( !DRY_RUN )); then
        mk_warn "noctalia isn't in this Fedora's repositories (Fedora 44 and newer have it). Its docs list the COPR lionheartp/Hyprland (noctalia-git) as the alternative: enable it yourself if you want it"
    fi
    echo "✔ Done. Next, as yourself (no sudo): $0 --configure"
    echo "  Then choose Hyprland from the gear on the login screen. GNOME stays the default."
    ;;
configure)
    if [[ $EUID -eq 0 ]] && (( !DRY_RUN )); then
        echo "--configure writes your own Hyprland config: run it without sudo" >&2
        exit 1
    fi
    HYPR="${XDG_CONFIG_HOME:-$HOME/.config}/hypr"
    BEGIN="MK Workstation (scripts/install-hyprland-session.sh) >>>"
    END="<<< MK Workstation"
    if [[ -f "$HYPR/hyprland.lua" ]]; then
        CONF="$HYPR/hyprland.lua"
        BLOCK="-- $BEGIN
-- Noctalia as the shell; everything else is yours. Environment variables for this session
-- belong in this file only (never /etc/environment, which GNOME reads too).
hl.on(\"hyprland.start\", function()
    hl.exec_cmd(\"noctalia\")
    hl.exec_cmd(\"systemctl --user start hyprpolkitagent\")
end)
-- $END"
    else
        CONF="$HYPR/hyprland.conf"
        BLOCK="# $BEGIN
# Noctalia as the shell, the polkit agent, and the session's environment. These env lines
# apply to the Hyprland session only (GNOME never reads this file).
env = XDG_CURRENT_DESKTOP,Hyprland
env = XDG_SESSION_DESKTOP,Hyprland
env = ELECTRON_OZONE_PLATFORM_HINT,auto
env = QT_QPA_PLATFORM,wayland;xcb
exec-once = noctalia
exec-once = systemctl --user start hyprpolkitagent
# $END"
        if [[ ! -f "$CONF" ]] && [[ -f /usr/share/hypr/hyprland.conf ]]; then
            run install -D -m 644 /usr/share/hypr/hyprland.conf "$CONF"
            mk_log "Started from Hyprland's own example config"
        fi
    fi
    if (( DRY_RUN )); then
        echo "    [dry-run] MK block in $CONF:"
        printf '%s\n' "$BLOCK" | sed 's/^/        /'
        exit 0
    fi
    mkdir -p "$HYPR"
    touch "$CONF"
    [[ -s "$CONF" && ! -e "$CONF.bak" ]] && cp -a "$CONF" "$CONF.bak"
    # drop an earlier MK block, then add the current one once (idempotent)
    python3 - "$CONF" "$BEGIN" "$END" "$BLOCK" << 'PY'
import re, sys
path, begin, end, block = sys.argv[1:]
text = open(path).read()
text = re.sub(r"\n?[^\n]*" + re.escape(begin) + r".*?" + re.escape(end) + r"[^\n]*\n?", "\n", text, flags=re.S)
open(path, "w").write(text.rstrip("\n") + "\n\n" + block + "\n")
PY
    echo "✔ $CONF has MK's block (Noctalia at start). Log out and pick Hyprland on the login screen."
    ;;
esac
(( ${#MK_WARNINGS[@]} )) && printf '    ! %s\n' "${MK_WARNINGS[@]}"
exit 0
