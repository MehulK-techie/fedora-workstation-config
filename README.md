<div align="center">

# MehulK Workstation v20.0

**A GNOME desktop for Fedora that feels familiar if you come from Windows or macOS, set up by one command and kept that way by another.**

![Fedora](https://img.shields.io/badge/Fedora-45-blue?logo=fedora)
![GNOME](https://img.shields.io/badge/GNOME-51_(Wayland)-blue?logo=gnome)
[![CI](https://github.com/MehulK-techie/fedora-workstation-config/actions/workflows/ci.yml/badge.svg)](https://github.com/MehulK-techie/fedora-workstation-config/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/License-MIT-green)

[Install](#install) · [What you get](#what-you-get) · [Keys](#the-keys-worth-learning) · [Everyday commands](#everyday-commands) · [If something breaks](#if-something-breaks) · [Docs](#documentation)

<img src="docs/assets/screens/desktop.jpg" alt="The desktop: a glass top bar, the dock and the default wallpaper" width="900">

</div>

I made this when I moved to Fedora and kept hitting the same things: a webcam that wouldn't work for face unlock,
notes apps with a paywall, and Windows and macOS habits that did nothing. Instead of leaving the fixes in my
shell history, I put the whole desktop in this repository. Setting up a computer is one command, and so is
getting it back to how I like it.

It's my daily setup on a Lenovo Legion 5, and it works on other Fedora Workstation computers too: the
parts that depend on hardware check what's there first.

## Install

On Fedora Workstation, open **Terminal** inside your GNOME session and paste:

```bash
sudo dnf install -y git && { git clone https://github.com/MehulK-techie/fedora-workstation-config.git ~/fedora-workstation-config || git -C ~/fedora-workstation-config pull --ff-only; } && cd ~/fedora-workstation-config && sudo ./setup.sh
```

Log out and back in when it finishes. Then run `mk doctor`: it checks each part and names a fix for anything that isn't right.

- **Look before you leap:** `sudo ./setup.sh --check` prints what it would do and changes nothing.
- **Want a way back?** `--snapshot` takes a Snapper snapshot of the system first (Fedora's default Btrfs, with Snapper set up).
- **Only some of it?** `--core`, `--apps`, `--shell`, `--legion` or `--dev`; `--no-face` leaves face unlock out.
- **Keeping Windows?** Read [docs/DUAL-BOOT.md](docs/DUAL-BOOT.md) first.

Fedora Workstation with GNOME only. On anything else, `setup.sh` stops before it changes a thing.

### Updating

```bash
mk update        # pull this repo, install what's new, apply it, then system and Flatpak updates
```

Or by hand: `cd ~/fedora-workstation-config && git pull && ./sync.sh`. GNOME reads extensions only at login, so
log out and in when it tells you to.

## What it does to your computer

`setup.sh` runs as root and handles packages, drivers and sign-in. `sync.sh` runs as you and handles the desktop.

- **It adds, it doesn't replace.** Your extensions and custom shortcuts stay. Five extensions are switched off,
  because they fight with MK's own dock, blur and gestures ([which ones](docs/EXTENSIONS.md)).
- **The first run applies MK's defaults** (settings, theme, keys). Later runs update MK's code and leave your choices alone.
- **You can go back.** `mk restore` undoes the last sync, and your desktop from before MK is kept for good. System files get a
  `.bak` before the first edit. `mk uninstall` removes MK from your account.
- **Running it twice changes nothing**, and that's tested: CI runs the whole of `sync.sh` twice and compares every file and setting.

## What you get

| | |
| :---: | :---: |
| <img src="docs/assets/screens/finder-menu.jpg" width="420"><br><sub>The Finder menu, with each key on the right</sub> | <img src="docs/assets/screens/calendar.jpg" width="420"><br><sub>The clock: calendar, weather, a small checklist</sub> |
| <img src="docs/assets/screens/alttab.jpg" width="420"><br><sub>Alt+Tab: every window, live</sub> | <img src="docs/assets/screens/tiled.jpg" width="420"><br><sub>Halves and quarters</sub> |
| <img src="docs/assets/screens/notes-editor.jpg" width="420"><br><sub>Notes Studio</sub> | <img src="docs/assets/screens/command-centre.jpg" width="420"><br><sub>MK Command Centre, with a live preview</sub> |

**The desktop.** A dock that steps aside for your windows, a glass top bar with your workspaces and a small system
monitor, and snap layouts on `Super+Z`. Volume, brightness and the current song show in the clock's capsule; click it (or `Super+I`) and it opens: a dial, a player and six buttons, your calendar and tasks, your notifications. In `Super+Tab`, Down shows an app's windows. Screenshots are taken the
moment you let go, saved and copied.

**Clipboard.** `Super+V` opens your last copies at the text cursor. Copies from password managers are never kept.

**Notes.** *MK Notes* (`Super+N`) is for writing: plain Markdown files in a folder you own. *Notes Studio* is for drawing on them: the same
files as pages with ink, sticky notes, pictures and tables. A phone can sync over your own Wi-Fi, encrypted. [More](docs/NOTES.md)

**Photo Booth.** `Super+C`: one photo or a four-photo strip (timed, or posed one by one), a dozen looks, five frames, optional captions, saved at the camera's full size.

**Small tools.** A focus timer, reminders, text from the screen, folders locked behind your fingerprint, a
screensaver and a speed test. They're all in **MK Command Centre** (`mk center`).

**Video and drivers.** Full codecs, video decoding on the graphics card (AMD, Intel or NVIDIA), and on a Legion: power modes, battery
conservation and Fn Lock.

Every feature is listed in [docs/FEATURES.md](docs/FEATURES.md).

## The keys worth learning

| Press | For |
| :--- | :--- |
| `Super+/` | Every shortcut, live, and a way to change it. Start here |
| `Super+Space` | Command palette: apps, windows, actions, maths |
| `Super+1` … `Super+5` · with `Shift` | Go to a workspace · take the window along |
| `Super+←` `→` `↑` `↓` | Snap left, right, maximize, restore |
| `Super+Z`, then `1`-`5` | Snap layouts |
| `Alt+Tab` · `Super+Tab` | Windows · apps |
| `Super+V` · `Super+.` | Clipboard · emoji |
| `PrtSc` · `Super+Shift+S` | Whole screen · an area |
| `Super+I` | The island: dial, player, calendar, notifications |
| `Super+E` · `Super+,` · `Super+D` | Files · Settings · desktop |
| `Super+N` · `Super+C` | Notes · Photo Booth |
| `Super+W` · `Super+Shift+W` | Pick a wallpaper · shuffle |
| `Super+L` | Lock |

`Ctrl+Alt+←/→` is left free for Zen Browser. The rest, with touchpad gestures: [docs/KEYBINDINGS.md](docs/KEYBINDINGS.md).

## Everyday commands

| Command | Does |
| :--- | :--- |
| `mk doctor` | Checks the whole setup and names a fix for each problem |
| `mk update` · `mk sync` | Update everything · apply only the desktop part |
| `mk restore` | Undo the last sync |
| `mk security` | Firewall, updates, SELinux, encryption and more, with a score. It only reads; `mk security fix NAME` fixes one thing |
| `mk face` · `mk fingerprint` | Set up face or fingerprint unlock |
| `mk save` | Put apps and settings you added into your copy of the repo, and commit |
| `mk` | Lists all the others |

If you like `just`: `just setup`, `sync`, `doctor`, `test`, `security`, `face`, `update`.

## Face unlock and security, plainly

- **Your password always works.** Face and fingerprint only ever come before it, never instead of it.
- **A normal webcam can be fooled by a good photo.** Treat face unlock as a convenience. It's off for `sudo` unless you say yes.
- Howdy has no build for Fedora 45, so MK uses its own engine there, made with OpenCV's models.
- **Nothing here encrypts your disk.** That's a tick box in Fedora's installer, and worth ticking.
- SELinux stays on, and no script gives itself password-free root.

What runs as root, what was checked and how to undo each fix: [docs/SECURITY.md](docs/SECURITY.md).

## If something breaks

1. `mk doctor`
2. Log out and back in, if you just updated.
3. `mk restore`, if the last sync did it.
4. Desktop stuck? `Ctrl+Alt+F3`, sign in, then `gsettings set org.gnome.shell disable-user-extensions true`.

More in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## What's tested, and what isn't

Each push is checked in a Fedora 45 container: the scripts, the apps in real windows, and both extensions in a real
GNOME Shell without a screen. That covers brightness, locking, sleep, the dock, the clipboard and switching the extensions off and on without leaks.

A container has no camera, graphics card, fingerprint reader or login screen. Those need a
person at a laptop, with [this list](docs/REGRESSION-CHECKLIST.md).

## Make it yours

Change apps in [`apps/`](apps), keys in [`config/shortcuts.conf`](config/shortcuts.conf) and the name with `mk rename`. Fork it, keep
your own copy, and `mk save` writes your changes back. [docs/CUSTOMIZING.md](docs/CUSTOMIZING.md) shows how, without touching code.

```text
setup.sh · sync.sh · register-face.sh     the three scripts you run
apps/          what gets installed          extensions/    MK's GNOME Shell extensions
bin/           mk and the apps              config/        keys, defaults, saved settings
core/  lib/    shared code                  assets/        icons, helpers, wallpapers
scripts/       setup parts and checks       tests/         unit, window and shell tests
browser/zen/   Zen Browser's look           hyprland/      an optional Hyprland session
```

## Documentation

| | |
| :--- | :--- |
| Using it | [Guide](docs/GUIDE.md) · [Features](docs/FEATURES.md) · [Keys](docs/KEYBINDINGS.md) · [Notes](docs/NOTES.md) · [Extensions](docs/EXTENSIONS.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) |
| Your computer | [Hardware](docs/HARDWARE.md) · [Dual boot](docs/DUAL-BOOT.md) · [Face unlock](docs/FACE-UNLOCK.md) · [Brightness](docs/BRIGHTNESS.md) · [Security](docs/SECURITY.md) |
| Another desktop | [Hyprland session](docs/HYPRLAND.md): Noctalia on Hyprland, with the same card, clipboard and wallpapers; beside GNOME, optional |
| Changing it | [Customizing](docs/CUSTOMIZING.md) · [Architecture](docs/ARCHITECTURE.md) · [Reference](docs/REFERENCE.md) · [Contributing](CONTRIBUTING.md) · [Regression checklist](docs/REGRESSION-CHECKLIST.md) · [Releasing](docs/RELEASING.md) |
| Background | [Changelog](CHANGELOG.md) · [First audit](docs/BUGS.md) · [Windows port](docs/WINDOWS.md) · [Hyprland internals](hyprland/README.md) · [Overview (PDF)](docs/MK-Workstation-Overview.pdf) · [Slides](docs/MK-Workstation-Overview.pptx) |

Found a security problem? Please report it [privately](SECURITY.md).

## Credits

The Hyprland desktop is [Noctalia](https://noctalia.dev) with an MK layer. Every project MK builds on: [CREDITS.md](CREDITS.md).

Ideas came from [fedorable](https://github.com/chetripley/fedorable), [PYFO](https://github.com/d4rklynk/PYFO),
[Linutil](https://github.com/ChrisTitusTech/linutil), [Bluefin](https://projectbluefin.io/) and the
[RPM Fusion](https://rpmfusion.org/) howtos. Face unlock uses [Howdy](https://github.com/boltgolt/howdy) up to Fedora 44, and
[OpenCV Zoo](https://github.com/opencv/opencv_zoo)'s YuNet and SFace models from Fedora 45. The lock screen grew out of WACK Sonoma Lockscreen; bundled code and
licences are in [THIRD_PARTY.md](THIRD_PARTY.md). The Stan Lee photo in the Web Hang screensaver is by Gage Skidmore,
[CC BY-SA 3.0](assets/screensaver/CREDITS.md).

[MIT](LICENSE)
