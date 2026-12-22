# Fedora 45 overhaul: inventory and audit plan

Phase 0 of the Fedora 45 / GNOME 51 overhaul. Audited `main` at `b0bbafa` on
2026-12-14 by reading every script, module and launcher in the repository. No
real hardware or live GNOME session was available, so anything marked
**needs the laptop** is inferred from the code and still has to be confirmed
with `scripts/verify.sh --runtime` on the machine.

Size: 367 files, about 46 000 lines of code (Python 20k, GNOME Shell JS 17k,
Bash 9k).

## 1. Inventory

### Apps (launchers in `assets/applications/`)

| Launcher | Program | Toolkit | Lines | Notes |
| :--- | :--- | :--- | ---: | :--- |
| MK Control Center | `bin/mk-center` (+ `lib/mkworkstation/studio.py`) | GTK4 + Adw, `Adw.ViewStack` tabs | 1485 + 759 | Home, Studio, Top Bar, Actions, MK Lock, Security, Hardware |
| MK Notes | `bin/mk-notes` (+ `notes.py`, `notes_sync.py`, `docx.py`) | GTK4 + Adw | 7875 + 1300 | Plain `.md` vault in `~/Notes` (Obsidian layout) plus ink, shapes, mind map, comments, sticky notes |
| Photo Booth | `bin/camera-controls` (+ `photo.py`, `booth_ar.py`, `decals.py`) | GTK4 + Adw + GStreamer | 1533 + 1670 | Effects, stamps, AR, v4l2 controls |
| Focus Timer | `bin/mk-timer` | GTK4 + Adw + cairo | 1033 | Pomodoro, DND via marker file |
| Vault | `bin/mk-lock vault` | CLI + polkit dialogs | 682 | gocryptfs (AES-256-GCM, scrypt), key held by root helper |
| Speedtest | `bin/mk-speedtest --gui` (+ `speedtest.py`) | GTK4 + Adw | 286 + 177 | |
| Screensaver | `bin/mk-screensaver settings` (+ `scenes.py`, `saver_gui.py`, `saver_conf.py`) | GTK4 + cairo | 145 + 1780 | Idle watch through Mutter, 30 fps scenes |
| Keyboard Shortcuts | `bin/show-shortcuts` | GTK4 + Adw | 648 | Live from GNOME's keybinding schemas |
| MK Workstation Tour | `bin/mk-tour` (+ `welcome.py`) | GTK4 + Adw | 542 + 253 | Six slides; `--reference` is a second cheat sheet |
| Companion | `bin/mk-companion` (+ `companion.py`) | GTK4 + Adw | 822 + 260 | Notes + tasks + reminders in `companion.json` |
| Copy Text from Screen | `bin/ocr-snip` | Bash + tesseract | 93 | |

### CLI tools and helpers (`bin/`, `assets/libexec/`)

`mk` (front end, 1078 lines), `mk-doctor`, `mk-legion`, `mk-power`
(smart power service), `mk-sound`, `mk-audio-init`, `mk-bo-tuning` (Audio
DSP), `mk-wallpaper`, `mk-live-wallpaper`, `mk-screenshot`, `mk-scratchpad`,
`mk-security`, `mk-storage-sense`, `mk-watchdog`, `mk-reminders`, `mk-voice`,
`mk-users`, `mk-hibernate`, `mk-face-add`, `mk-face-auth`, `mk-apps`.
Aliases: `mk-control-center` → `mk-center`, `mk-photo-booth` →
`camera-controls`. Root helpers: `mk-legion-helper`, `mk-lock-key`,
`mk-drop-caches`, `mk-face`, `mk-face-auth`, `mk-security-scan`, each with a
polkit policy in `assets/polkit/`.

### GNOME Shell extensions

| Extension | Modules |
| :--- | :--- |
| `mk-shell-engine@mehulk` (GNOME 48–51) | tiling, dock, blur, panel (islands, battery tint, quiet indicators), controlCenter (bento Quick Settings), magicLamp, appSwitcher, snip, mediaKeys, windowAnimations, calendarDeck, wallpaperEngine, wallpaperGrid, wallpaperWindow, liveWallpaper, commandPalette, calc, launch, glassControls, colorPicker, showDesktop, focusRing, bridge (D-Bus), island (Dynamic Island / OSD), deepFocus, workspaceFlow, notifyCenter, screenshotActions, appActions, keys, modal, colour, conflicts |
| `mk-indicator@mehulk` | welcome (greeting + WelcomeToggle), systemMonitor, mediaTile, clipboardHistory, emojiBoard, timerPill, taskBadge, accent, appNap, lockScene, liveWallpaper (scene), dockGlow + dockMagnify, switcher, osdStack, focus, radios, workspacePurge, windowGrid, caret, keys, colour, **network.js (dead: imported nowhere)** |
| `wack-sonoma-lockscreen@…` | Vendored third-party lock screen (AGPL/GPL), MK-patched |

### System pieces

- Audio DSP: `config/pipewire/99-bang-olufsen-dsp.conf`, `assets/sound/MK Laptop Speakers.json` (EasyEffects), `config/wireplumber/51-*.conf`, `52-*.conf`, `scripts/setup-audio.sh`, `scripts/repair-audio.sh`.
- systemd user units written inline by `sync.sh`: `mk-update-check`, `mk-reminders`, `mk-watchdog`, `mk-storage-sense` (timers), `mk-power.service`. System: `mk-face*.socket/service`.
- Setup: `setup.sh` (`--core/--apps/--shell/--legion/--dev`), `sync.sh`, `sync-shortcuts.sh`, `register-face.sh`, `scripts/setup-*.sh`, `scripts/lint.sh` (CI).
- Other: `android/` (MK Notes Android wrapper), `assets/notes-web/` (PWA), `docs/overview/` (deck builder), `prompt.md` (an old AI prompt), `docs/AI_PROMPT_TEMPLATE.md`.

## 2. Broken code (fix in the phase named)

| # | Where | Problem | Phase |
| :--- | :--- | :--- | :--- |
| C1 | `config/power.conf`, `bin/mk-power` defaults | `ON_AC=performance`: every login on the charger forces **Performance (red LED)**, and every replug fights the user's Fn+Q choice. This is the red LED on login. | 2 |
| C2 | `modules/colorPicker.js` `_end()` | `setCursor(overlay, false)` runs **after** `overlay.destroy()`, so it touches a disposed actor ("already disposed" on every pick and on disable). | 3 |
| C3 | `modules/controlCenter.js` `_restore()` / `destroy()` | Holds `WelcomeToggle` (owned by mk-indicator) and calls `disconnect()` / `visible =` on it after mk-indicator has destroyed it (screen lock, extension reload): disposed-object errors, and the throw aborts the rest of `destroy()` so the BoxPointer `open` patch and the style class are left behind. | 3 |
| C4 | `modules/panel.js` `BatteryTint` | Treats UPower *pending-charge* (conservation, "Not charging" at 75–80 %) as charging and gives no conservation state at all; nothing reads `conservation_mode`. | 2 |
| C5 | `modules/panel.js` `BatteryTint.destroy()` | Returns early when it never attached, skipping the pulse timer; uses `_system` after GNOME may have rebuilt Quick Settings. | 3 |
| C6 | `controlCenter.js` | Monkey-patches `BoxPointer.open` on GNOME's Quick Settings. Not on the forbidden list but the same class of risk: replace with a `open-state-changed` handler. | 3 |
| C7 | `mk-indicator/network.js` | Dead module. | 3 |

## 3. Redundancy to consolidate

| What | Decision |
| :--- | :--- |
| `mk-control-center` and `mk-center` | Keep both commands (scripts use them); one launcher (already so). |
| `mk-photo-booth` and `camera-controls` | Same: one launcher. |
| **Three live-wallpaper players** (mk-indicator scene, engine video, WACK Sonoma video) | One owner per surface, chosen in `config.json` (`modules.liveWallpaper`). |
| MK Workstation Tour `--reference` and Keyboard Shortcuts | Shortcuts becomes the one searchable cheat sheet; Tour becomes first-run onboarding + health only, and leaves the app grid after first run (still in Control Center). |
| Companion notes and MK Notes | Companion keeps tasks/reminders; its notes are a Quick Note view into the MK Notes vault (no second notes store for new notes). |
| `docs/ARCHITECTURE.md`, `prompt.md`, `docs/AI_PROMPT_TEMPLATE.md` | Replaced by root `AGENTS.md` + `ARCHITECTURE.md`; old files point to them. |
| Per-app `.conf` files (`power.conf`, `screensaver.conf`, `dock.conf` …) | Keep working; `~/.config/mk-workstation/config.json` becomes the single user-facing switchboard and wins where both set a value. |

## 4. UX / UI flaws

- Every app hand-rolls its own CSS (cards, radii, accent colours); no shared tokens, so the suite does not look like one OS. → `theme/mk-design-system.css` loaded by `apps/common`.
- Control Center uses a top `ViewSwitcher` with 7 tabs (crowded on narrow windows, no sidebar). → `Adw.NavigationSplitView`.
- MK Notes is a 7.9k-line single file: feature-rich (ink, shapes, mind map, comments) but the core write/find loop is buried. → 3-pane `NavigationSplitView`, `Ctrl+K` fuzzy search, slash menu, quick capture; the heavy canvas tools keep working as an opt-in panel rather than being deleted.
- Photo Booth: functional, but the gallery and countdown are not Libadwaita-native.
- Two cheat sheets, two notes stores, and a Tour in the app grid forever: clutter.

## 5. Hardware assumptions to isolate

| Where | Assumption | Fix |
| :--- | :--- | :--- |
| `mk-power` | Every laptop wants Performance on AC | Default `balanced` everywhere; per-state profiles only from `config.json` |
| `systemMonitor.js` | `k10temp` / `amdgpu` sensor names first | Already falls back; move detection into `apps/common/hardware.py` for apps, keep JS fallback |
| `mk-bo-tuning`, `99-bang-olufsen-dsp.conf` | B&O-tuned DSP on every machine | Only on matching hardware or when chosen in `config.json` (`audio.dspPreset`) |
| `setup.sh` / `scripts/setup-legion.sh` | Legion detection inline | `profiles/hardware/detect.sh` picks `lenovo-legion-amd-nvidia.sh` or `generic.sh`; `--profile` overrides |
| `mk-center` Hardware page | ideapad paths inline | `apps/common/hardware.py` |

## 6. What already holds up

- Vault: gocryptfs is AES-256-GCM authenticated encryption with scrypt; per-item passwords seal the folder key with libsodium `argon2id` + XSalsa20-Poly1305 (SecretBox). No change of cipher is needed; the audit item is temp files (folder add/remove copy through a FUSE mount inside the parent folder, never `/tmp`) and auto-lock: nothing closes an open vault on suspend or idle today (`mk-lock` has no `PrepareForSleep` / idle hook).
- No module patches `AppDisplay` or `Shell.App.activate` (removed in PR 1).
- Polling: only the system monitor (2 s, needed for live CPU numbers; paused while the bar is hidden is a Phase 3 item), the notification tick (1 s while a focus session runs) and App Nap (`CHECK_S`). Battery and power already follow UPower over D-Bus.
- Mutter on GNOME 48+ ships dynamic triple buffering upstream, so no patched Mutter is needed for 120/165 Hz; the Legion profile only verifies VRR/refresh and never edits kernel arguments (Windows dual boot).

## 7. Delivery plan

Each phase is its own pull request, in this order:

1. **Phase 0–1**: this audit, `AGENTS.md`, `ARCHITECTURE.md`, `theme/`, the `config.json` schema and loader, `apps/common/`, `profiles/hardware/` detection, `presets/`, `core/` (shared shell library), `--dry-run` / `--profile` / `--skip-apps`, `scripts/verify.sh`.
2. **Phase 2**: power profile default (C1), conservation detection (C4) in the bar and Control Center, polkit rule, Legion profile (codecs, VA-API/NVDEC, CUDA, gamemode, `mk-gpu-run`, zram, SysRq).
3. **Phase 3**: engine `Module` base class, C2/C3/C5/C6/C7, preset switcher (Control Center + top-bar pill), opt-in Hyprland session script.
4. **Phase 4**: apps, flagship first: Control Center, MK Notes, Photo Booth, then Focus Timer, Vault, Speedtest, Screensaver, Shortcuts, Tour.
5. **Phase 5** runs inside each PR: `scripts/verify.sh` here (static + headless screenshots); `scripts/verify.sh --runtime` on the laptop for the GNOME journal check.
