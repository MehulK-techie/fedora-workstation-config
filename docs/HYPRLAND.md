# The MK Hyprland session

A second desktop beside GNOME, on Hyprland: a slim bar, a dock, one window filling the screen at a time,
and MK's card, clipboard, Overview and wallpapers. The shell is [Noctalia](https://noctalia.dev), packaged by
Fedora; MK adds a colour palette, one settings file and one plugin. You choose the desktop at the login
screen. GNOME stays installed, stays the default, and nothing here changes its settings or its extensions
(the wallpaper is shared).

- [Install](#install) · [Log in](#log-in) · [Windows](#windows) · [Keys](#keys) · [The card](#the-card)
- [Everyday use](#everyday-use) · [Change things](#change-things) · [If something is wrong](#if-something-is-wrong)
- [Undo it](#undo-it) · [Packages](#packages) · [How it fits together](#how-it-fits-together) · [Why Noctalia](#why-noctalia)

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

## Windows

Every app opens as wide as the screen, on a strip. Nothing is split until you ask.

- **Glide** along the strip: Super+← / →, three fingers sideways, or Super+wheel (also the wheel over the bar).
- **Put windows side by side**: Super+Z, then a number: halves, wide and narrow, thirds, a stack, a floating
  card, full width again, or everything back to full width.
- Dialogs, calculators and settings windows float.

## Keys

`Super+/` lists every shortcut that works right now, read from Hyprland itself, with the mouse, the touchpad and
the keys inside each panel.

| Keys | What it does |
| :--- | :--- |
| **Super** (tap) or Super+S | Overview: every window, live, and search |
| Super+Space, Super+A, Super+R | Apps |
| Super+Enter, Super+T | Terminal |
| Super+E · Super+B · Super+N | Files · web browser · MK Notes |
| Super+Shift+N · Super+C | Companion · Photo Booth |
| Super+\` | Scratchpad terminal |
| Ctrl+Shift+Esc | System monitor |
| Super+I, Super+Backspace | The card: dial, player, switches |
| Super+V · Super+. | Clipboard history · emoji |
| Super+W · Super+Shift+W | Pick a wallpaper from the strip · shuffle |
| Super+Shift+A · Super+Shift+D | Quick Settings · calendar and notifications |
| Super+O | Quick-action wheel |
| Super+Tab, Alt+Tab (Shift goes back) | Switch windows; hold it, let go to choose |
| Super+←/→ | Glide to the next window on the strip |
| Super+↑/↓ | Focus in a stack |
| Super+Shift+arrows · Super+Alt+arrows | Move the window · resize it |
| Super+Z, then 1 to 8 | Split the screen |
| Super+J | Stack the window under its neighbour, or take it out |
| Super+M, Super+Shift+F · Super+F | Maximize or restore · fullscreen |
| Super+Shift+Space | Float, or put back |
| Super+Q, Alt+F4 | Close |
| Super+drag · Super+right-drag | Move · resize |
| Super+1 … 9, 0 | Workspace 1 to 10; **+Shift** sends the window there |
| Super+Ctrl+←/→, Super+Page Up/Down, four fingers | Previous / next workspace |
| Super+L, Super+Esc | Lock |
| Super+Shift+Esc, Super+Shift+X | Log out, sleep, restart, shut down |
| Print · Alt+Print · Super+Shift+S | Screenshot: screen · window · area |
| Super+Shift+T | Copy the text in an area (OCR) |
| Volume, brightness, mic and media keys | As printed |

**Ctrl+Alt+Arrow is free for Zen Browser**, and plain F9 and F11 are left to apps; a check in
`hyprland/tests` keeps the first one that way.

## The card

The pill in the middle of the bar shows the song and the time. Click it, or press Super+I. A click on its
date opens the calendar and notifications instead; only one panel is ever open.

| In the card | |
| :--- | :--- |
| Drag round the dial, turn the wheel over it, ← / → | Turn it |
| ↑ / ↓, or 1 to 4 | What it turns: volume, brightness, the song, the power mode |
| Space · N · P · M | Play or pause · next · previous · mute |
| Esc, or a click outside | Close |

The record turns only while a song plays and you can see it. The eight switches show what the system
reports: Wi-Fi, Bluetooth, Do Not Disturb, Caffeine, Night Light, screenshot, wallpaper shuffle, lock.

Without opening it: **wheel on the pill** for volume, **Shift+wheel** for brightness.

## Everyday use

- **Screenshots** are on the clipboard before they're compressed or saved, so you can paste at once. The file, the
  clipboard history, the sound and the message follow in the background.
- **Wallpapers.** Super+W is a strip of `~/Pictures/Wallpapers`; ← / → and Enter choose, R shuffles. The picture is
  the same on both desktops.
- **Clipboard.** Text, pictures and pinned items. Enter copies, 1 to 9 copy that one, P pins, Delete removes, Tab
  filters, any letter searches. Pins stay when the history is cleared.
- **Dock.** Hidden until the pointer rests on the bottom edge. Pinned apps come from GNOME's favourites.
- **Settings** opens GNOME Settings. Things that belong to GNOME Shell (its extensions, its keyboard
  shortcuts) have no effect here.
- **Lock.** hyprlock, with your password. If a fingerprint is enrolled when you sync, the reader works
  too and the screen says so; otherwise it isn't mentioned. The locker is its own program: restarting
  the shell can't unlock the screen.
- **Idle.** Dims at 4.5 minutes, locks at 5, screen off at 5.5, sleeps at 20. Fullscreen video, games
  and the Caffeine switch hold that off.
- **Alt+Tab** shows a live picture of the windows Hyprland can capture; one far along the strip may show
  its icon instead.

## Change things

These files are yours. A sync never overwrites them:

| File | For |
| :--- | :--- |
| `~/.config/hypr/user.lua` | Your own keys, monitors, rules, autostart. It loads last, so it wins |
| `~/.config/noctalia/yours.toml` | Your own shell settings, over MK's `mk.toml` beside it |
| Noctalia's Settings window | The same, by clicking; it wins over both files |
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

Your files stay. To clear them too: `rm -r ~/.config/mk-hyprland ~/.config/noctalia ~/.local/share/noctalia/plugins/mk-edition ~/.local/bin/mk-hypr-*`, and in
`~/.config/hypr` rename any `FILE.bak` back. To go back to GNOME for a day, just pick it at login.

## Packages

| From | What |
| :--- | :--- |
| COPR `ashbuk/Hyprland-Fedora` (Fedora has no Hyprland) | hyprland 0.57, hyprlock, hypridle, hyprpaper, hyprlauncher, hyprshutdown, hyprland-guiutils, xdg-desktop-portal-hyprland |
| Fedora | noctalia (the shell), kitty, cliphist, wl-clipboard, grim, slurp, tesseract, playerctl, brightnessctl, pavucontrol, blueman, xdg-desktop-portal-gtk, fonts |
| Fedora, for the simple desktop | waybar, SwayNotificationCenter, fuzzel, network-manager-applet, mate-polkit |
| Built into `/usr/local` | nwg-dock-hyprland 0.4.11, because Fedora has none; only the simple desktop uses it |

SELinux stays Enforcing. Nothing here edits GRUB, PAM or `/etc/environment`.

## How it fits together

| Part | Where |
| :--- | :--- |
| Keys, window rules, look | `hyprland/hypr/hyprland.lua` |
| The shell's settings and colours | `hyprland/noctalia/mk.toml.in`, `palettes/` |
| MK's plugin: pill, card, Overview, clipboard, wallpapers, split, shortcuts | `hyprland/noctalia/plugin/` |
| Helpers, one job each | `hyprland/bin/mk-hypr-*` |
| Checks, all offline | `hyprland/tests/validate.sh`, `noctalia-load.sh` |

At login `mk-hypr-session start` gives the session's environment to systemd and D-Bus, then starts the
portals, the clipboard watcher, hypridle and the shell, each only if it isn't already running. Noctalia draws the
bar, the dock, the panels, the notifications and the wallpaper, and asks for passwords; only one panel can be open
at a time. More detail and the Fedora 45 notes: [hyprland/README.md](../hyprland/README.md).

## Why Noctalia

MK used to draw this whole desktop itself. Keeping a bar, a tray, Wi-Fi, Bluetooth, notifications and
password prompts working is a project of its own, and Noctalia is one: maintained, in Fedora's own
repositories, one native program, MIT licensed, with a plugin system. MK keeps only what is its own: the matte
look, the card with the dial and the record, the clipboard keys, the Overview, the wallpaper strip and the
split chooser. The strip of windows is Hyprland's own scrolling layout, with no plugin.
