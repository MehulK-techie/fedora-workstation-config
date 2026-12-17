---
name: fedora-gnome51-gjs
description: Use whenever editing, fixing, or auditing GNOME Shell extensions, mk-shell-engine, wack-sonoma-lockscreen, or Wayland scripts in Fedora_workspace_MK on Fedora 45.
---

- Target Fedora 45 / GNOME Shell 51 (ESM GJS + Clutter). Never use deprecated `Clutter.Container` or `Clutter.DeformEffect`.
- Always wrap `Main.wm._shellwm.completed_*` and `Main.pushModal`/`popModal` in `try/finally` guards and clean up actors/signals in `disable()`.
- Keep `<Control><Alt>Left/Right` unbound in GNOME (reserved for Zen Browser).
- Keep screenshot coordinates computed strictly against the active monitor geometry (`global.display.get_current_monitor()` minus `monitor.x` / `monitor.y`).
- Verify `mk-shell-engine` and `wack-sonoma-lockscreen` load `ACTIVE` with `0 JS errors` before committing.
