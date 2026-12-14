#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-apply}"
REPO_ZEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ZEN_ID="app.zen_browser.zen"
LIVE_ZEN=$(find "$HOME/.var/app/$ZEN_ID/.zen" -maxdepth 1 -type d -name "*.Default (release)" 2>/dev/null | head -n 1)

if [ -z "$LIVE_ZEN" ]; then
  echo "Launch Zen Browser once first so it creates a profile folder."
  exit 1
fi

if [ "$MODE" = "export" ]; then
  mkdir -p "$REPO_ZEN/chrome"
  [ -d "$LIVE_ZEN/chrome" ] && cp -rf "$LIVE_ZEN/chrome/." "$REPO_ZEN/chrome/"
  [ -f "$LIVE_ZEN/zen-themes.json" ] && cp -f "$LIVE_ZEN/zen-themes.json" "$REPO_ZEN/"
  [ -f "$LIVE_ZEN/containers.json" ] && cp -f "$LIVE_ZEN/containers.json" "$REPO_ZEN/"
  echo "Exported Zen customizations to $REPO_ZEN"
else
  flatpak override --user --socket=wayland --device=dri --env=MOZ_ENABLE_WAYLAND=1 "$ZEN_ID"
  [ -f "$REPO_ZEN/user.js" ] && cp -f "$REPO_ZEN/user.js" "$LIVE_ZEN/user.js"
  if [ -d "$REPO_ZEN/chrome" ]; then
    mkdir -p "$LIVE_ZEN/chrome"
    cp -rf "$REPO_ZEN/chrome/." "$LIVE_ZEN/chrome/"
  fi
  [ -f "$REPO_ZEN/zen-themes.json" ] && cp -f "$REPO_ZEN/zen-themes.json" "$LIVE_ZEN/"
  [ -f "$REPO_ZEN/containers.json" ] && cp -f "$REPO_ZEN/containers.json" "$LIVE_ZEN/"
  echo "Applied Zen configuration to $LIVE_ZEN"
fi
