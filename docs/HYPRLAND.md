# The MK Hyprland session

A second desktop beside GNOME: the same top bar, dock, launcher, switcher, Overview, Dynamic Island
and Quick Settings, on Hyprland. You choose one at the login screen. GNOME stays installed, stays the
default, and nothing here changes its settings or its extensions.

- [Install](#install) · [Log in](#log-in) · [Keys](#keys) · [The island's dial](#the-islands-dial)
- [Everyday use](#everyday-use) · [Change things](#change-things) · [If something is wrong](#if-something-is-wrong)
- [Undo it](#undo-it) · [Packages](#packages) · [How it fits together](#how-it-fits-together)

## Install

```bash
cd ~/Desktop/Fedora_workspace_MK          # wherever your copy of the repo is
git pull
sudo ./scripts/setup-hyprland.sh          # once: packages (Fedora, plus one COPR for Hyprland itself)
./scripts/sync-hyprland.sh                # as you, no sudo: config, shell, helpers. Also after every git pull
```

With `just`: `just hypr-sync` and `just hypr-doctor`. `./scripts/sync-hyprland.sh --dry-run` shows what
would change. Running it twice changes nothing the second time. A file you wrote yourself that MK
replaces is kept once as `FILE.bak`. `sync.sh` is still the GNOME one; neither calls the other.

## Log in

Log out. On the login screen click your name, then the gear at the bottom right:

| Pick | You get |
| :--- | :--- |
| **Hyprland** | This session |
| **GNOME** | Your GNOME desktop, as it was |
| *Hyprland (uwsm-managed)* | Not this one: the session starts its own services |

The login screen remembers the last choice.

## Keys

`Super+/` lists every shortcut that works right now, read from Hyprland itself.

| Keys | What it does |
| :--- | :--- |
| **Super** (tap) or Super+S | Overview: search, workspaces, live window previews |
| Super+Space, Super+A, Super+R | Apps |
| Super+Enter, Super+T | Terminal |
| Super+E · Super+B · Super+N | Files · web browser · MK Notes |
| Super+Shift+N · Super+C | Companion · Photo Booth |
| Super+\` | Scratchpad terminal |
| Ctrl+Shift+Esc | System monitor |
| Super+I, Super+Backspace | Dynamic Island and its dial |
| Super+V · Super+. | Clipboard history · emoji |
| Super+Shift+A · Super+Shift+D | Quick Settings and notifications · calendar |
| Super+O | Quick-action wheel |
| Super+Tab, Alt+Tab (Shift goes back) | Switch apps; hold, then arrows; **↓** opens the app's windows; let go to choose |
| Super+Q, Alt+F4 | Close |
| Super+F | Fullscreen |
| Super+M, Super+Shift+F | Maximize or restore |
| Super+Z, then 1 to 9 | Snap: halves, thirds, card, back to tiling |
| Super+Shift+Space | Float or tile |
| Super+J · Super+P | Change the split's direction · keep the window's own size |
| Super+arrows | Focus; **+Shift** moves the window, **+Alt** resizes it |
| Super+drag · Super+right-drag | Move · resize |
| Super+1 … 9, 0 | Workspace 1 to 10; **+Shift** sends the window there |
| Super+Ctrl+←/→, Super+Page Up/Down, Super+scroll | Previous / next workspace |
| Super+L, Super+Esc | Lock |
| Super+Shift+Esc, Super+Shift+X | Log out, sleep, restart, shut down |
| Print · Alt+Print · Super+Shift+S | Screenshot: screen · window · area |
| Super+Shift+T | Copy the text in an area (OCR) |
| Volume, brightness, mic and media keys | As printed; the island shows the level |

**Ctrl+Alt+Arrow is free for Zen Browser**, and plain F9 and F11 are left to apps; a check in
`hyprland/tests` keeps the first one that way.

## The island's dial

The pill in the middle of the bar shows the time, the song, or the level you're changing. Click it or
press Super+I and it opens into a card with a dial.

| On the dial | |
| :--- | :--- |
| Drag round it, scroll on it, ← / → | Turn it |
| Click the middle, Space, Enter | The mode's own action: mute, play or pause … |
| Tab, or 1 to 4 | Volume, Brightness, Media, Power |
| Esc, or a click outside | Close |

Without opening it: **scroll on the pill** for volume, **Shift+scroll** for brightness.

## Everyday use

- **Launcher.** Type to search apps from Fedora, Flatpak and `~/.local/share/applications`, MK's own
  included. `>` runs a command, `=` calculates (`=200*15%`), arrows and Enter choose, Esc closes.
- **Dock.** Hides under windows and slides out at the bottom edge. Right-click an icon for its windows,
  its own actions, Pin and Quit. The grid icon opens the launcher.
- **Clipboard.** Text, images and pinned items. Enter pastes, Ctrl+Enter only copies, Ctrl+P pins,
  Ctrl+D deletes. Pins stay when the history is cleared.
- **Wi-Fi, Bluetooth, Airplane.** Each switch changes its own radio and shows what the system reports.
  Airplane asks "Sure?" and needs a second click to go on; turning it off puts each radio back as it
  was. "Wi-Fi off" is never shown as Airplane mode.
- **Settings** opens GNOME Settings. Things that belong to GNOME Shell (its extensions, its keyboard
  shortcuts) have no effect here.
- **Lock.** hyprlock, with your password. If a fingerprint is enrolled when you sync, the reader works
  too and the screen says so; otherwise it isn't mentioned. The locker is its own program: restarting
  the shell can't unlock the screen.
- **Idle.** Dims at 4.5 minutes, locks at 5, screen off at 5.5, sleeps at 20. Fullscreen video, games
  and the Caffeine switch hold that off.

## Change things

These files are yours. A sync never overwrites them:

| File | For |
| :--- | :--- |
| `~/.config/hypr/user.lua` | Your own keys, monitors, rules, autostart. It loads last, so it wins |
| `~/.config/mk-hyprland/shell.json` | Pinned apps, dock behaviour, terminal (the shell writes it too) |
| `~/.config/mk-hyprland/kitty/user.conf` | kitty, in this session only |

The accent colour and the wallpaper come from GNOME, and are read at each sync.

## If something is wrong

```bash
mk-hypr-doctor          # what is installed, what is running, and the command that fixes each problem
mk-hypr-shell log       # what the shell said, and why it last stopped
mk-hypr-shell restart   # start the shell again; your windows stay
hyprctl configerrors    # empty when the config is fine
```

- **The shell stops.** It is started again at once. After three stops within seconds of each other you
  get the *simple desktop* (Waybar, swaync and nwg-dock) and a message, so you always have a bar,
  notifications and an app launcher. `mk-hypr-shell simple` switches to it by hand.
- **No bar at all.** Super+Enter still opens a terminal: Hyprland's keys don't depend on the shell.
- **Black or broken login.** Ctrl+Alt+F3, log in, `mv ~/.config/hypr/user.lua ~/user.lua.off`, go back
  with Ctrl+Alt+F1 and try again, or pick GNOME.

## Undo it

```bash
sudo ./scripts/setup-hyprland.sh --remove   # the packages and the COPR
```

Your files stay. To clear them too: `rm -r ~/.config/mk-hyprland ~/.local/bin/mk-hypr-*`, and in
`~/.config/hypr` rename any `FILE.bak` back. To go back to GNOME for a day, just pick it at login.

## Packages

| From | What |
| :--- | :--- |
| COPR `ashbuk/Hyprland-Fedora` (Fedora has no Hyprland) | hyprland 0.57, hyprlock, hypridle, hyprpaper, hyprlauncher, hyprshutdown, hyprland-guiutils, xdg-desktop-portal-hyprland |
| Fedora | quickshell (the shell), kitty, cliphist, wl-clipboard, grim, slurp, tesseract, playerctl, brightnessctl, gammastep (Night Light), mate-polkit (password prompts), pavucontrol, blueman, xdg-desktop-portal-gtk, fonts |
| Fedora, for the simple desktop | waybar, SwayNotificationCenter, fuzzel, network-manager-applet |
| Built into `/usr/local` | nwg-dock-hyprland 0.4.11, because Fedora has none; only the simple desktop uses it |

SELinux stays Enforcing. Nothing here edits GRUB, PAM or `/etc/environment`.

## How it fits together

| Part | Where |
| :--- | :--- |
| Keys, window rules, look | `hyprland/hypr/hyprland.lua` |
| The shell (Quickshell, QML): `bar/`, `panels/`, `widgets/`, `services/`, `lib/` | `hyprland/shell/` |
| Helpers, one job each | `hyprland/bin/mk-hypr-*` |
| Checks, all offline | `hyprland/tests/validate.sh`, `shell-load.sh` |

At login `mk-hypr-session start` gives the session's environment to systemd and D-Bus, then starts the
portals, the polkit agent, the clipboard watcher, hypridle, the wallpaper and the shell, each only if it
isn't already running. One process draws the bar, the dock, the panels and the notifications, and only one
panel can be open at a time. Keys reach it as Hyprland global shortcuts, so they work without
starting a program. More detail and the Fedora 45 notes: [hyprland/README.md](../hyprland/README.md).
