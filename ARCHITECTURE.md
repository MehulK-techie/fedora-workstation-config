# Architecture

The map of the repository: what lives where, which part may call which, and
how a setting travels from `config.json` to the screen. Rules for changing
it are in [AGENTS.md](AGENTS.md); the step-by-step internals of `sync.sh`, the
shared library and each app are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Directory tree

```text
setup.sh                 root installer (dnf, RPM Fusion, Flatpaks, helpers); runs sync.sh as you
sync.sh                  the desktop, as you: tools, apps, extensions, GNOME settings, shortcuts
register-face.sh         Howdy face unlock (root)
core/
  pam.sh                 every PAM edit: backed up, checked, swapped in whole
  lib.sh                 the shared shell library: run/put/backup_once (dry-run aware),
                         ensure_pkgs, mk_config_get, profile resolution
profiles/hardware/
  detect.sh              prints legion | generic (DMI product_family/version)
  generic.sh             any Fedora: codecs + VA-API for the GPUs present, Vulkan, switcheroo,
                         GameMode, zram, SysRq, tuned-ppd booting Balanced, P-State check
  lenovo-legion-amd-nvidia.sh   generic + scripts/setup-legion.sh (brightness, conservation,
                         Fn Lock, NVIDIA driver/CUDA) + RTX runtime-PM check
presets/                 mac-glass.json, hypr-minimal.json, fedora-clean.json (engine settings)
theme/
  mk-design-system.css   the GTK4 stylesheet every MK app loads (tokens + surface classes)
  tokens.json            the same numbers, for the shell stylesheet and docs
config/
  mk-config.defaults.json, schema/mk-config.schema.json   the config.json contract
  shortcuts.conf, *.conf, extension-settings/, pipewire/, wireplumber/ ...
apps/
  common/mkcommon/       config, theme, hardware (read-only sysfs/D-Bus), apply, verify, paths
  */install.sh           standalone per-app installers (no root)
  dnf-packages.txt, flatpaks.txt, dev-packages.txt
browser/zen/             Zen Browser from sanitized files: user.js, chrome/ (userChrome + Zen Mods),
                         containers.json, policies.json (uBlock Origin); sync-zen.sh apply|export
bin/                     every command and app (installed to ~/.local/bin by sync.sh)
lib/mkworkstation/       the older shared Python library (shortcuts, notes vault, scenes, studio ...)
extensions/
  mk-shell-engine@mehulk/   MK's shell: modules/*.js on a common Module base
  mk-indicator@mehulk/      greeting, system monitor, media tile, clipboard, timer pill ...
  wack-sonoma-lockscreen@…  vendored lock screen (third party, patched)
assets/                  launchers, icons, polkit policies and rules, root helpers (libexec), systemd units
scripts/                 verify.sh, lint.sh, setup-*.sh (setup-hyprland.sh: the optional Hyprland session), repair-*.sh ...
hyprland/                the optional Hyprland 0.57 session (docs/HYPRLAND.md), installed by scripts/sync-hyprland.sh
  hypr/                  hyprland.lua, hyprlock, hypridle, hyprpaper
  noctalia/              Noctalia (the shell) as MK Edition: mk.toml.in, palettes/, plugin/ (one file a panel)
  bin/mk-hypr-*          helpers (shell, session, clip, shot, window, doctor ...)
  waybar/ swaync/ dock/  the simple desktop, used when the shell can't run
  tests/                 validate.sh (offline), noctalia-load.sh (every panel, headless), fedora.sh (CI)
tests/                   unit tests (stdlib unittest); gui/ (the apps in headless windows), shell/ (both
                         extensions in a private GNOME Shell, sync.sh in a throwaway home), js/
docs/                    user guides, internals, REGRESSION-CHECKLIST.md; archive/ (old, not maintained)
```

## Module boundaries

```text
             ┌──────────── config.json (yours) over mk-config.defaults.json ────────────┐
             │                                                                            │
 setup.sh ── core/lib.sh ── profiles/hardware/*.sh            sync.sh ── mkcommon.apply ──┤
  (root)        │                (root, dry-run aware)          (you)        │             │
             as_user ─────────────────────────────────────────►  │           ▼             │
                                                                  │   mk-shell-engine GSettings
                                                                  │   (preset keys, disabled-modules)
                                                                  ▼
                                              ~/.local/bin, ~/.local/share/mk-workstation/{lib,theme,presets,config}

 GTK apps (bin/*) ── mkcommon.{theme,config,hardware,verify}  ── D-Bus (PowerProfiles, UPower)
                                                               └─ pkexec mk-legion-helper (polkit)
 Shell engine ── reads its GSettings only; never runs dnf, sudo or the helpers
```

- **Setup layer** (`setup.sh`, `core/`, `profiles/`): may install packages and write
  `/etc`; never touches GNOME settings directly.
- **Desktop layer** (`sync.sh`, `mkcommon.apply`): writes only the user's home and
  GSettings; turns `config.json` into extension settings and launchers.
- **Shell layer** (`extensions/`): reads GSettings and sysfs, listens to D-Bus; never
  spawns privileged commands; every module is isolated (one failing never stops another).
- **App layer** (`bin/`, `apps/common`): reads sysfs/D-Bus through `mkcommon.hardware`,
  changes hardware state only through D-Bus or the polkit helper, writes the user's
  `config.json` through `mkcommon.config.set` (validated, atomic).

## The user configuration

`~/.config/mk-workstation/config.json`: every key optional; missing keys come from
`config/mk-config.defaults.json`; the schema is `config/schema/mk-config.schema.json`
and `scripts/verify.sh` checks both. Top-level keys:

| Key | Controls | Applied by |
| :--- | :--- | :--- |
| `profile` | `auto` / `legion` / `generic` hardware profile | `setup.sh` |
| `preset` | `mac-glass` / `hypr-minimal` / `fedora-clean` | `sync.sh`, Control Center, top-bar pill (live) |
| `modules.<id>` | each shell-engine module on/off | engine `disabled-modules` key (live) |
| `apps.<id>` | each MK launcher shown/hidden | `sync.sh` (NoDisplay) |
| `power.*` | login profile (Balanced), optional plug/unplug switching | `mk-power` user service |
| `battery.conservation` | `keep` / `on` / `off` at login | `mk-power` via `mk-legion-helper` |
| `hardware.*` | codecs, NVIDIA driver/CUDA, GameMode, zram, SysRq, DNF downloads | `profiles/hardware/*.sh` |
| `audio.*` | DSP preset, auto-pause | `mk-sound`, Focus Timer |
| `shell.*` | overrides on top of the preset (blur, dock size/scale) | `mkcommon.apply` |
| `notes.vault` | MK Notes folder | MK Notes |
| `vault.autoLock` | `onSuspend`, `onScreenLock`, `idleMinutes` (0 = never): close the MK Lock vault and locked folders | `mk-lock watch` (`mk-lock-watch.service`) |

Command line: `python3 -m mkcommon.config get|set|validate|dump` and
`python3 -m mkcommon.apply plan|engine|preset NAME|hidden-apps` (the installed
copy is under `~/.local/share/mk-workstation/lib`).

## Hardware adaptation

`detect.sh` reads `/sys/class/dmi/id/{sys_vendor,product_family,product_version}`:
a Lenovo Legion gets `lenovo-legion-amd-nvidia.sh`, everything else `generic.sh`.
Inside either profile, GPU-specific steps run only for vendors `lspci` reports
(AMD → `mesa-va-drivers-freeworld`; Intel → `intel-media-driver`; NVIDIA →
`libva-nvidia-driver`, the RPM Fusion driver, CUDA). Laptop-only features check
sysfs at run time (`conservation_mode`, `platform_profile`, `power_supply`), so the
same code is correct on a desktop, a ThinkPad or a Legion.

## Power and battery data flow

```text
Fn+Q ─► firmware platform_profile ◄─► tuned-ppd ◄─► PowerProfiles D-Bus ◄─┬─ GNOME Quick Settings
                                                                          ├─ MK Control Center (LED dot)
                                                                          ├─ engine island / power pill
                                                                          └─ mk-power (login: bootProfile;
                                                                              plug/unplug only if smartSwitching)
ADP*/online + BAT*/status + ideapad conservation_mode ─► mkcommon.hardware.battery() ─► Control Center
                                                        └► engine panel.js (same rule) ─► top-bar battery pill
```

"Plugged In · Conservation" is shown whenever AC is online and conservation is on
and the battery isn't charging, whatever the firmware's status string says.

## Zen Browser

`browser/zen/sync-zen.sh apply` runs in every `sync.sh` (as you) and in `setup.sh` after the
Flatpaks (as root, where it only installs the system-wide uBlock Origin policy). As you it sets
the Flatpak's Wayland/DRI overrides, makes Zen the default browser when it isn't, installs the
policy into the per-user `app.zen_browser.zen.systemconfig` extension, and puts `user.js` and
`userChrome.css` into the active `*.Default (release)` profile as marked blocks (sync.sh's touchpad
and accent blocks go after them), plus the Zen Mods, `zen-themes.json` and `containers.json`.
No Zen or no profile yet: skipped. Nothing private (logins, cookies, history, databases) is ever
read into or written from the repo. `sync.sh` also frees Ctrl+Alt+Left/Right from GNOME's
bindings for Zen's workspaces. Full table: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#zen-browser-browserzen).

## Verification

`scripts/verify.sh` (static), `--gui` (the apps' windows, headless) and `--shell` (both extensions in a
private GNOME Shell, `sync.sh` twice in a throwaway home), all three in CI; `--screenshots` (every app headless, both colour
schemes, into `/tmp/mk-verify/`), `--runtime` (inside GNOME: extensions ACTIVE, the
engine's start-up line, zero MK errors in this boot's journal). See AGENTS.md.
