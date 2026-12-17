---
name: linux-system-safety
description: Use before modifying system files (/etc/pam.d, /etc/modprobe.d, /etc/dnf/dnf.conf), audio routing, display managers, or running sudo scripts on Fedora.
---

- Always create `.bak` backups and use `grep` idempotency guards before modifying `/etc/pam.d/*`, `/etc/modprobe.d/*`, or `/etc/dnf/dnf.conf`.
- Run `gsettings`/`dconf` targeting the real desktop user's bus (`DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$REAL_UID/bus"`).
- Restart `pipewire`, `wireplumber`, and `pipewire-pulse` in lockstep; keep apps following the default speaker sink (never let Easy Effects hijack them).
- Keep Wi-Fi, Airplane Mode, and Bluetooth toggles strictly isolated over DBus.
- Avoid overwriting GDM/NVIDIA configs blindly; keep root actions in idempotent helper scripts under `scripts/`.
