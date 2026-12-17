---
name: mk-workstation-qa
description: Use when verifying changes, compiling schemas, running sync.sh, or preparing commits in Fedora_workspace_MK.
---

- Run `bash -n` on every modified shell script.
- Compile GSettings schemas (`glib-compile-schemas`) after schema edits.
- Confirm `./sync.sh` completes cleanly and never disables unrelated user extensions accidentally.
- Run headless GNOME Shell 51 checks (`0 JS errors`) for extension changes before committing.
- Summarize what was fixed, what was verified, and any one-time `sudo` commands needed.
