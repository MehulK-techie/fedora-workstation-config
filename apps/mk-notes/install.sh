#!/bin/bash
# MK Notes: local-first Markdown notes (the vault: ~/Notes if you have it, else ~/Documents/MK-Notes).
# Standalone install of mk-notes (no root): see ../install-app.sh.
# shellcheck disable=SC2034  # the settings below are read by install-app.sh
APP_BIN=mk-notes
APP_ID=io.github.mehulk.MkNotes
APP_GI="Gtk:4.0 Adw:1"
APP_PY=""
APP_CMDS=""
APP_OPTIONAL="weasyprint:PDF_export"
APP_DIRS=""   # the vault folder is made on first start (notes.default_root)
APP_PKGS="python3-gobject gtk4 libadwaita python3-markdown"
# shellcheck source=../install-app.sh
source "$(dirname "${BASH_SOURCE[0]}")/../install-app.sh"
