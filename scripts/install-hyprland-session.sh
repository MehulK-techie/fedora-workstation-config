#!/usr/bin/env bash
# scripts/install-hyprland-session.sh: the old name of scripts/setup-hyprland.sh, kept so the
# command you may remember still works. The Noctalia setup that used to live here wrote a
# hyprland.conf block, and Hyprland 0.57 no longer reads hyprland.conf at all; the MK session in
# hyprland/ (Lua config, Waybar, swaync) replaces it. Same flags as before.
set -euo pipefail
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/setup-hyprland.sh" "$@"
