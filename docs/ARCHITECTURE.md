# How it works

> The module map, boundaries and the `config.json` contract are in the root
> [ARCHITECTURE.md](../ARCHITECTURE.md); the rules for changing code are in
> [AGENTS.md](../AGENTS.md). This page walks through the internals.

For people who want to read, change or extend the code. User-level
customization (no code) is in [CUSTOMIZING.md](CUSTOMIZING.md); every command,
file and format is listed in [REFERENCE.md](REFERENCE.md).

## The big picture

```mermaid
flowchart TD
    setup["setup.sh (root)<br>packages, drivers, helpers"] -->|runs as you| sync["sync.sh (you)<br>every GNOME setting"]
    face["register-face.sh (root)"] --> pam["core/pam.sh<br>backed up, checked, swapped in"]
    conf["config/ and your ~/.config/mk-workstation"] --> sync
    sync --> tools["~/.local/bin and shared libraries"]
    sync --> ext["MK's three extensions"]
    sync --> keys["GNOME settings and shortcuts"]
    tools --> apps["Apps: Notes, Photo Booth, Control Center"]
    ext --> shell["GNOME Shell"]
    apps -->|"pkexec, one named action"| helpers["root helpers in /usr/local/libexec"]
    mk["mk"] --> sync
    mk --> apps
```

Two rules shape the code:

1. **Root does system things, you do desktop things.** `setup.sh` never writes
   GNOME settings itself; it runs `sync.sh` as the desktop user through
   `as_user()`, which supplies the session's DBus address. GNOME settings
   written as root land in root's database and silently do nothing.
2. **Idempotent.** Every script can run again and again: lines are only
   appended when missing, system files are backed up once (an existing `.bak`
   is never overwritten), and GNOME lists are merged rather than replaced.

## sync.sh, step by step

| Step | What | Source of truth |
| :--- | :--- | :--- |
| 0 | Snapshot all GNOME settings (`mk restore` undoes the sync); the first one is kept forever as `original-dconf.ini` | `~/.config/mk-workstation/backups/` |
| 1 | Copy `bin/*` to `~/.local/bin`; copy `lib/` and `config/` to `~/.local/share/mk-workstation/`; install the update-check and reminder timers; retire old login hacks | `bin/`, `lib/`, `config/` |
| 2 | Refresh MK's three extensions and compile every extension's schemas; on a fresh install (no `~/.config/mk-workstation/.initialized`, or `--reset-defaults`) also install the three third-party ones from extensions.gnome.org and add MK's six to the extensions you have on; steps 3 to 7 (desktop settings) run on a fresh install only, and step 9 adds only new shortcuts on an update | `config/enabled-extensions.txt` |
| 3–7 | Window, workspace, Files, touchpad and animation settings | inline in `sync.sh` |
| 7b | Load each extension's saved settings | `config/extension-settings/*.dconf` |
| 8 | Dialog styling | inline CSS |
| 9 | Apply every keyboard shortcut, then your own changes; free Super+W, Super+Space and Ctrl+Alt+Left/Right from GNOME's own bindings | `config/shortcuts.conf` + `~/.config/mk-workstation/shortcuts.conf` |

Shortcuts are applied last on purpose: extension settings loaded in step 7b
would otherwise overwrite shortcut changes you made for extension keys.

## The shared library: `lib/mkworkstation`

Pure Python (GLib/Gio only, no GTK), used by `sync.sh`, the `mk` command and
the GTK apps.

| Module | Does |
| :--- | :--- |
| `__init__.py` | Branding (`brand()`, `set_brand()`); the shortcut catalogue: parse `shortcuts.conf`, merge your overrides, apply to GNOME (`apply`, `apply_all`), read live keys, check commands and extensions |
| `companion.py` | Notes and tasks storage, time parsing (`30m`, `18:00`, `tomorrow 9:00`), reminder checks and notifications |
| `device.py` | Hardware detection for `mk device` |
| `__main__.py` | `python3 -m mkworkstation apply-shortcuts / brand / note / task / list` |

Apps find the library next to themselves when run from the repo
(`bin/../lib`) and in `~/.local/share/mk-workstation/lib` once installed, so
you can run `./bin/show-shortcuts` straight from a clone while hacking.

## The apps

| App | Toolkit | Data |
| :--- | :--- | :--- |
| `show-shortcuts` (Super+/ › Change…) | GTK4 + libadwaita | Reads GNOME live and rebuilds whenever any keybinding schema, custom shortcut, extension list or the overrides file changes |
| `mk-companion` (Super+Shift+N) | GTK4 + libadwaita | `~/.local/share/mk-workstation/companion.json`; merges items added by `mk note/task` while open |
| `mk-screensaver` | GTK4 + cairo (`lib/mkworkstation/scenes.py`) | Mutter IdleMonitor `AddIdleWatch`; skips when an idle inhibitor (video, call) or the focus timer is active; full-screen window, 30 fps |
| `mk-timer` | GTK4 + libadwaita + cairo | `~/.config/mk-workstation/timer.conf`; a marker file guarantees notifications are restored after focus mode |
| `mk-reminders` | none | Run each minute by `mk-reminders.timer`; writes only `reminders-state.json` |
| `camera-controls` | GTK 4, GStreamer, Pillow, Pango/cairo | Photo Booth: live webcam with looks and frames (`photo.py`), stamps (`decals.py`) and captions; preview and full-size shots on their own threads; v4l2 controls (`v4l2-ctl`) |

Each GTK app above is a single-instance `Adw.Application`: launching it again
brings the existing window forward.

### Reminders

```text
companion.json  (notes/tasks with remind_at, repeat)   ◄── window, mk note/task
        │ read
mk-reminders.timer ─► mk-reminders ─► notify-send (Open · Snooze)
        │ write
reminders-state.json  (what already fired, snoozes)
```

The checker never writes `companion.json`, so it can't overwrite text you are
typing. A reminder is due when its latest occurrence (for daily or weekly
ones) is newer than the one recorded as fired. Reminders missed by more than
12 hours (computer off) are dropped quietly instead of all firing at once.

## The GNOME Shell extension: `mk-indicator@mehulk`

One of MK's two extensions of its own; the other, `mk-shell-engine@mehulk` (dock, top bar, island,
snap layouts), is mapped in [the root page](../ARCHITECTURE.md). It runs inside GNOME Shell, so a bug can affect
the whole desktop: keep it small, disconnect everything in `disable()`, and
test with `journalctl --user -f -o cat /usr/bin/gnome-shell`.

| File | Does |
| :--- | :--- |
| `extension.js` | Top-bar tag (follows `brand.conf` live); starts and stops the parts below |
| `dockGlow.js` | Per-app hover colour for dock icons: saturation-weighted hue histogram of the app icon, cached per app |
| `welcome.js` | Edge light and greeting after login (waits for extensions to settle), Quick Settings menu toggle, optional notification edge light |
| `timerPill.js` | Focus timer countdown in the top bar, from `~/.cache/mk-workstation/timer.json` |
| `switcher.js` | Pop-in animation for the Alt+Tab switchers |
| `osdStack.js` | Keeps the workspace dots above the volume/brightness pop-up |
| `accent.js` | Accent colour from the wallpaper: writes `~/.cache/mk-workstation/accent.css`, loads it over `stylesheet.css`, sets GNOME's accent |
| `systemMonitor.js` | Top-bar system monitor: samples `/proc` and `/sys` (CPU, memory, hwmon temperatures, network, battery, `gpu_busy_percent`), sparkline and menu |
| `windowGrid.js` | The window switcher grid over GNOME's own switcher: live clones, ring, pointer read from the stage (the switcher holds the grab), 1–9 to move windows |
| `mediaTile.js` | MPRIS media tile: art (5 MB cap, image check), seek, controls, output sinks via `getMixerControl()` |
| `colour.js` | RGB/HSV helpers and the dominant-hue histogram (dock glow, accent) |
| `dockMagnify.js` | macOS-style magnification: magnified icons are clones on the UI layer (Dash to Dock clips its own icons), cosine falloff across neighbours |
| `stylesheet.css` | Alt+Tab, hover transitions, overview captions, workspace thumbnails |

Changes to extension code load only after logging out and back in (Wayland).
It declares `session-modes: user, unlock-dialog`, so it stays loaded on the
lock screen and pauses its dock work while locked instead of being rebuilt on
every unlock.

To test shell code without logging out: `scripts/verify.sh --only --shell`. It starts GNOME Shell
headless with its own home, buses and settings, and runs `tests/shell/checks.py` in it (one check:
`python3 tests/shell/checks.py dock`). To try something yourself, use the `Shell` class in
`tests/shell/session.py`: `shell.js("Main.panel.height")` runs in the shell and returns the value.

## Zen Browser: `browser/zen/`

A reproducible Zen Browser setup from sanitized files only. Nothing in this folder
comes from, or is ever copied back from, a profile's private data: no logins,
cookies, history, sessions, keys, certificates or SQLite databases (`.gitignore`
blocks them under `browser/`).

| File | What it is | Where `apply` puts it |
| :--- | :--- | :--- |
| `user.js` | Wayland WebRender, VA-API decode, tab unloader, Ctrl+Tab by recent use, telemetry off, `userChrome.css` on | a marked `// >>> MK Zen` block at the top of the profile's `user.js` |
| `chrome/userChrome.css` | Zoom-toast hiding plus calm hover motion, radii and spacing (transitions only; no colours, opacity or filters, so Zen Mods keep working) | a marked `/* >>> MK Zen */` block at the top of `chrome/userChrome.css` |
| `chrome/zen-themes.css`, `chrome/zen-themes/`, `zen-themes.json` | The installed Zen Mods | copied into the profile |
| `containers.json` | Container tabs (names, colours, icons) | copied into the profile |
| `policies.json` | Enterprise policy: uBlock Origin (`uBlock0@raymondhill.net`) installed on first start; app updates and the default-browser nag off (as Flathub's build has them) | the `app.zen_browser.zen.systemconfig` Flatpak extension (mounted at `/app/etc/zen`) |
| `sync-zen.sh` | `apply [--dry-run]` and `export` | |

`sync-zen.sh apply`, as you (`sync.sh` runs it in every sync): Flatpak overrides
(`--socket=wayland --device=dri --env=MOZ_ENABLE_WAYLAND=1`), Zen as the default
browser through `xdg-settings` when it isn't already, the policy in
`~/.local/share/flatpak/extension/app.zen_browser.zen.systemconfig/<arch>/stable/policies/`,
then the active profile (profiles.ini's `[Install…] Default=`, else the newest
`*.Default (release)` folder). As root (`setup.sh` runs it after the Flatpaks) it
writes only the system-wide policy under `/var/lib/flatpak/extension/…`. With no
Zen, or before Zen's first start, those parts are skipped and it exits 0. Files are
only rewritten when they differ, so a second run changes nothing.

Order matters: `sync.sh` runs `sync-zen.sh` before its own touchpad (`config/browser/user.js`)
and accent (`config/browser/zen-userChrome.css`) blocks, which then sit below the MK Zen
blocks and win where they overlap. Your own lines outside the marked blocks are kept.

`sync-zen.sh export` (run it yourself, then review `git diff browser/zen`) copies the
Zen Mods, `zen-themes.json`, `containers.json` and the inside of the MK Zen
`userChrome.css` block back into the repo. It never exports `user.js` or anything else.

Keys: `Ctrl+Alt+Left/Right` are Zen's (workspaces). `sync.sh` removes them from every
GNOME window-manager, shell and mutter binding on each run; Super+PgUp/PgDn and
Super+Alt/Ctrl+arrows still switch desktops.

## Third-party patches

`sync.sh` patches installed copies of extensions with known GNOME 50 bugs.
Each patch is a `sed` guarded by `grep`, so it applies once, survives re-runs
and becomes a no-op when upstream fixes the bug. See
[THIRD_PARTY.md](../THIRD_PARTY.md) and [BUGS.md](BUGS.md) (B32–B35).

## Adding things

- **A shortcut:** one line in `config/shortcuts.conf`. Nothing else.
- **An extension:** its UUID in `config/enabled-extensions.txt`, and optionally
  a `config/extension-settings/<uuid>.dconf` (`mk export` writes it for you).
- **An app:** its package name in `apps/dnf-packages.txt` or Flatpak ID in
  `apps/flatpaks.txt`.
- **An `mk` command:** a `case` branch in `bin/mk` plus a line in its help.
  Put any logic beyond a few lines in `lib/mkworkstation` so it's testable.
- **A tool:** a script in `bin/` (installed automatically) and, if it needs a
  key, a `custom:` line in `config/shortcuts.conf`.

Then run `just test` (the same static checks as CI) and, for windows or shell code, `just test --gui --shell`.
