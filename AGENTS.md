# AGENTS.md: how to work on this repository

The contract for anyone changing this repository: a person, or any AI coding
agent (Claude, Codex, Gemini, Cursor, Copilot...). It's tool-neutral on purpose.
Tool-specific files (`CLAUDE.md`, `.cursorrules`, ...) may add to it but must
not contradict it. Read [ARCHITECTURE.md](ARCHITECTURE.md) next: it has the
directory tree, module boundaries and data flow.

## What this is

A zero-touch suite that turns stock Fedora Workstation (GNOME, Wayland) into
the MK Workstation: system setup, GNOME settings, two GNOME Shell extensions,
a suite of GTK4 + Libadwaita apps and the `mk` command. Target: Fedora 45 /
GNOME 51. It must keep working on any Fedora computer: hardware-specific
tuning lives only in `profiles/hardware/` and is detected, never assumed.

## Hard rules

1. **Never run** `sudo`, `setup.sh`, `register-face.sh`, or anything that writes
   `/etc`, `/usr` or the bootloader on the maintainer's behalf. Write the code;
   the owner runs it. `setup.sh --dry-run` and `sync.sh --dry-run` change nothing
   and are the way to preview.
2. **Never disable SELinux**, never write `/etc/environment`, never add kernel
   arguments for tuning (the machine dual-boots Windows). The only kernel argument
   the code may add is the documented backlight fix in `scripts/setup-legion.sh`.
3. **Back up system files before editing them**, once: `FILE.bak`, never
   overwriting an existing `.bak` (`backup_once` in `core/lib.sh`). Files MK owns
   outright (`/etc/sysctl.d/90-mk-*.conf`, `/etc/polkit-1/rules.d/50-mk-*.rules`)
   are rewritten with `put`, which only writes when the content differs.
4. **Idempotent:** every script is safe to run twice: no duplicate lines, no
   repeated prompts, the same end state.
5. **Root does system things, the user does desktop things.** `setup.sh` (root)
   never writes GNOME settings; it runs `sync.sh` as the desktop user through
   `as_user()` (which sets `DBUS_SESSION_BUS_ADDRESS` and `XDG_RUNTIME_DIR`).
   Every `gsettings`/`dconf` call from root goes through `as_user()`.
6. **No personal preferences hard-coded in scripts.** A choice a user might
   make differently is a key in `config/mk-config.defaults.json` (with its
   schema in `config/schema/mk-config.schema.json`), read through
   `mk_config_get` (shell) or `mkcommon.config.get` (Python). The user's
   `~/.config/mk-workstation/config.json` always wins and is never rewritten by
   a sync.
7. **Power:** nothing may force the Performance profile. The login default is
   `power.bootProfile` (Balanced); switching on plug/unplug happens only when
   `power.smartSwitching` is true. Never fight Fn+Q or GNOME's Power Mode.
8. **Never commit secrets:** browser `logins.json`, `key4.db`, `cert9.db`,
   cookies, `sessionstore-backups/`, tokens, keys.
9. **Docs tell the truth.** A README or doc claim must match what the code does.
   If you couldn't verify something on real hardware, say so.
10. **Git:** work on a branch, one commit per logical change, conventional
    subjects (`fix(engine): ...`, `feat(notes): ...`, `docs: ...`). Never
    `git reset`, `git checkout -- FILE` or `git restore` someone else's work.

## Shell extension rules (code that runs inside GNOME Shell)

A bug here takes down the whole desktop, so:

- Every engine module extends `Module` (`extensions/mk-shell-engine@mehulk/modules/base.js`)
  and registers signals, timeouts and actors through it (`this.connect`,
  `this.timeout`, `this.idle`, `this.own`), so `destroy()` releases all of them.
- Every callback starts with the guard `if (!this.alive) return;` and checks an
  actor before touching it (`Module.usable(actor)`).
- Never monkey-patch `AppDisplay`, `Shell.App.activate`, or any GNOME prototype;
  never leave a modal grab open (use `modules/modal.js`, which always releases).
- Never call `get_transformed_extents()` / `get_transformed_position()` /
  `get_transformed_size()` directly: use `extents()` / `rect()` from
  `modules/geometry.js` (mk-indicator has a copy), which answer `null` for an
  actor that is unmapped, off `global.stage` or not yet allocated. Every
  `Shell.BlurEffect` goes through `gateEffect()` so it only runs on a mapped,
  on-stage actor. `tests/js/geometry.test.js` fails on a direct call.
- Decorative chrome (glass panes, backdrops, rings, pills) is `reactive: false`
  and `can_focus: false`, and anything in the chrome above the Overview (dock,
  top-bar glass) stops taking input and steps aside while `Main.overview.visible`.
- No tight polling: follow D-Bus (UPower, PowerProfiles), `Gio.FileMonitor` or
  GSettings signals. A timer that must poll (live CPU numbers) stops while
  nothing shows its result.
- `enable()`/`disable()` must be symmetric; a module that fails to start is
  logged once and skipped, never allowed to stop the others.

## App rules (GTK4 + Libadwaita, `bin/` + `apps/common/`)

- `Adw.Application`, single instance; `Adw.ApplicationWindow` +
  `Adw.ToolbarView`; `Adw.NavigationSplitView` for anything with sections.
- Load the design system first: `mkcommon.theme.apply()`. Use its classes
  (`.mk-card`, `.mk-pill`, `.mk-led`, `.mk-title-1` ...) and Libadwaita's own;
  never hard-code a colour, radius or font size in an app.
- Hardware reads go through `mkcommon.hardware` (read-only, never wakes a
  sleeping NVIDIA GPU); changes go through D-Bus or a polkit helper.
- Support verification mode: call `mkcommon.verify.attach(window)` after
  presenting the main window, honour `MK_VERIFY_PAGE`, and never touch real user
  data while `MK_VERIFY_SCREENSHOT` is set.
- Must run on Libadwaita 1.5 (CI) through 1.8+ (Fedora 45): guard newer APIs
  with `hasattr`.

## Verify before you say "done"

```bash
scripts/verify.sh                  # static: lint, .desktop, JSON/schema, gschemas, unit tests (CI runs this)
scripts/verify.sh --screenshots    # + every app headless, PNGs in /tmp/mk-verify/: open and look at them
scripts/verify.sh --runtime --sync # on the laptop, inside GNOME: sync, extensions ACTIVE, zero MK errors in the journal
```

After editing a `.sh` file: `bash -n FILE && shellcheck -x -P SCRIPTDIR FILE`.
After editing an app: re-run its screenshots in both schemes and inspect them
(alignment, contrast, padding, clipped text). After editing shell code: on the
machine, log out and in, then `scripts/verify.sh --runtime`.

When you report, separate what you **ran** from what **still needs the real
machine** (GNOME session, journal, sysfs on the Legion). Don't claim checks you
didn't run.

## Where things go

| You're adding | Put it in |
| :--- | :--- |
| A user-facing choice | `config/mk-config.defaults.json` + `config/schema/mk-config.schema.json` + a control in MK Control Center |
| Hardware tuning | `profiles/hardware/generic.sh` (any machine, detected) or `lenovo-legion-amd-nvidia.sh` |
| A shell look | `presets/<name>.json` (engine keys) + `stylesheet.css` rules under `.mk-preset-<name>` |
| A shell feature | a `Module` in `extensions/mk-shell-engine@mehulk/modules/`, registered in `extension.js` with a `modules.<id>` switch |
| A GTK app | `bin/<app>` + `assets/applications/*.desktop` + icon; shared code in `apps/common/mkcommon` |
| A shortcut | one line in `config/shortcuts.conf` |
| A system package | `apps/dnf-packages.txt` (or `apps/flatpaks.txt`) |
| A test | `tests/test_*.py` (stdlib `unittest`, no GTK, fake sysfs via `MK_SYSFS_ROOT`) |

Record user-visible changes in `CHANGELOG.md`.
