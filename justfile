# MK Workstation tasks. Run `just` to list them.

default:
    @just --list

# Install everything: repos, codecs, apps and desktop settings (--check previews, --snapshot takes a Btrfs snapshot first)
setup *ARGS:
    sudo ./setup.sh {{ARGS}}

# Re-apply desktop settings only (no sudo)
sync:
    ./sync.sh

# Hyprland session: copy its config, shell and helpers into your home and reload (no sudo, GNOME untouched)
hypr-sync *ARGS:
    ./scripts/sync-hyprland.sh {{ARGS}}

# Hyprland session: what is installed and running, and the fix for what isn't (changes nothing)
hypr-doctor:
    ./hyprland/bin/mk-hypr-doctor

# Health check: what works, what doesn't, and the fix for each (changes nothing)
doctor *ARGS:
    ./bin/mk-doctor {{ARGS}}

# Every check that needs no sudo: lint, unit tests (add --gui, --shell, --screenshots, --runtime or --all)
test *ARGS:
    ./scripts/verify.sh {{ARGS}}

# Security check of this computer (polkit asks for your password); `just security fix NAME` fixes one finding
security *ARGS:
    ./bin/mk security {{ARGS}}

# Face unlock: record your face (Howdy, or MK's own engine where Howdy has no build)
face:
    sudo ./register-face.sh

# Save this machine's GNOME settings and extensions into the repo
export:
    ./scripts/update-repo.sh

# Update everything: repo, new apps, settings, extensions, system (--check to preview)
update *ARGS:
    ./bin/mk update {{ARGS}}

# Capture apps, extensions and settings you added, and commit them
save:
    ./bin/mk save

# Syntax-check and lint every script
check:
    ./scripts/lint.sh

# Rebuild docs/MK-Workstation-Overview.pdf from docs/assets/screens
overview:
    python3 docs/overview/build.py

# Rebuild the PowerPoint deck (docs/MK-Workstation-Overview.pptx)
deck:
    docs/overview/build-deck.sh

# Retake the screenshots on this desktop (drives it for ~90 s; see the script's header)
screenshots:
    python3 docs/overview/capture.py
