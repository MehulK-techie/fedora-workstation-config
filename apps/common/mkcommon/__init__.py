"""mkcommon: what every MK app shares (apps/common/mkcommon).

  config    ~/.config/mk-workstation/config.json over config/mk-config.defaults.json
  theme     loads theme/mk-design-system.css into a GTK display
  hardware  read-only sysfs / D-Bus helpers (battery, AC, conservation, power profile, sensors)
  verify    headless screenshot mode for scripts/verify.sh

Pure Python plus GLib/Gio; only theme and verify import GTK, and only when called.
Installed by sync.sh to ~/.local/share/mk-workstation/lib/mkcommon; apps find it
next to themselves when run from a clone (see paths.add_lib_paths).
"""
