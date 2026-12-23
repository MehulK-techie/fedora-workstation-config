#!/usr/bin/env bash
# scripts/sync-hyprland.sh: put MK's Hyprland session (hyprland/) into your home and reload it.
# Run it after every `git pull`. No sudo, safe to run twice, and it never touches GNOME: sync.sh
# is the GNOME one. A file of yours that MK replaces is kept once as FILE.bak.
#
#   ./scripts/sync-hyprland.sh             copy the config, the shell and the helpers, reload
#   ./scripts/sync-hyprland.sh --dry-run   show what would change
#   ./scripts/sync-hyprland.sh --doctor    check the installed session (changes nothing)
#
# The packages come from `sudo ./scripts/setup-hyprland.sh`, once.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ $EUID -eq 0 ]]; then
    echo "Run this as yourself, without sudo: it writes your own ~/.config." >&2
    exit 1
fi
case "${1:-}" in
    "") "$HERE/setup-hyprland.sh" --configure && exec "$HERE/../hyprland/bin/mk-hypr-doctor" --quiet ;;
    --dry-run) exec "$HERE/setup-hyprland.sh" --configure --dry-run ;;
    --doctor) exec "$HERE/../hyprland/bin/mk-hypr-doctor" ;;
    -h | --help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//' ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
esac
