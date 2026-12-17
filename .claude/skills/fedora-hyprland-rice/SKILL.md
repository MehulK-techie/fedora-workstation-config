---
name: fedora-hyprland-rice
description: Use when configuring, theming, or troubleshooting the Fedora 45 Hyprland setup, Waybar, hyprlock, hypridle, or radial switcher on the feat/hyprland branch.
---

- Target Fedora 45 using `dnf` and the `ashbuk/Hyprland-Fedora` COPR (never give Arch `pacman`/`yay` commands).
- Enable `oo7-daemon.service` for keyring storage on Fedora 45 and do not autostart legacy `gnome-keyring-daemon`.
- Use snappy bezier curves, `8px` inner / `10px` outer gaps, `2px` active accent border, and a `Super + Grave` scratchpad.
- Keep `Ctrl + Alt + Arrow` unbound for Zen Browser.
- Validate Waybar JSON/CSS, `hyprland.conf` syntax, and `bash -n` on scripts before committing.
