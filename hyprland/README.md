# MK Hyprland session

An optional second session next to GNOME. At the GDM login screen, click the gear and pick
**Hyprland** or **GNOME**. GNOME stays the default, and nothing here changes it.

## Install

```bash
cd ~/fedora-workstation-config            # wherever the repo is
git switch feat/hyprland
./scripts/setup-hyprland.sh --check       # offline checks; changes nothing
sudo ./scripts/setup-hyprland.sh          # COPR + packages (root)
./scripts/setup-hyprland.sh --configure   # dotfiles + helpers (as you, no sudo)
```

Then log out, click the gear, and choose **Hyprland**, not *Hyprland (uwsm-managed)*.
To undo it, run `sudo ./scripts/setup-hyprland.sh --remove`. Your `~/.config` is left alone.

`--configure` is safe to run again at any time. It reads GNOME's accent colour and wallpaper
again, rewrites only MK's files, and backs up a file you wrote yourself as `FILE.bak` (once)
before replacing it. `~/.config/hypr/user.lua` and `~/.config/mk-hyprland/kitty/user.conf` are
yours: they're created empty and never overwritten.

## What you get

| Key | Action |
| --- | --- |
| Super+Space / Super+R | App launcher (hyprlauncher) |
| Super+Return / Super+T | Terminal (kitty) |
| Super+E | Files |
| Super+V | Clipboard history: text and image thumbnails, type to search |
| Super+O | Quick-action wheel: the same eight actions as GNOME's Super+O wheel (Apps stands in for Overview, Clipboard for Night Light) |
| Super+N | Quick settings and notifications (swaync) |
| Super+\` | Scratchpad terminal that drops down over any workspace |
| Super+Tab, Alt+Tab (with Shift to go back) | Next / previous window |
| Super+H/J/K/L, Super+Left/Right/Down | Move focus; add Shift to move the window |
| Super+Ctrl+H/J/K/L | Resize |
| Super+Up | Maximize / restore (no gaps or border while maximized) |
| Super+F | Fullscreen |
| Super+Shift+Space | Float / tile |
| Super+Q | Close |
| Super+1..0, Super+Shift+1..0 | Go to a workspace / send the window there (1 to 5 always exist) |
| Ctrl+Super+Left/Right | Previous / next workspace (Ctrl+Alt+Left/Right stays Zen's) |
| Print, Alt+Print, Super+Shift+S | Screenshot: screen, window, area. Saved to ~/Pictures/Screenshots, copied, shutter sound, notification |
| Super+Shift+T | Copy the text in an area (OCR) |
| Super+Escape | Lock |
| Super+Shift+Escape | Log out / power (hyprshutdown) |

Ctrl+Alt+Arrow is left free for Zen Browser's workspaces. The track keys (F9/F11 on the Legion)
never repeat, so one press is one skip. `tests/check-config.lua` enforces both.

- **Waybar**: a slim 28 px floating bar in obsidian glass (`rgba(14,15,20,0.85)`, 1 px
  white/10% edge). Left: five workspace dots (the active one is a short accent pill). Centre:
  the clock. Right: one media indicator (only for real listening; it ignores clips under 25 s
  and muted players), the CPU/temperature stats (tabular numbers), Wi-Fi, volume and battery.
  Its files live in `~/.config/mk-hyprland/waybar` and `mk-hypr-bar` starts it with them, so
  another Waybar setup in `~/.config/waybar` (ML4W etc.) is never used or doubled here.
- **Dock**: nwg-dock-hyprland at the bottom, auto-hidden. It slides up when the pointer touches
  the bottom edge and hides again when you leave it or open an app. It needs 0.4.10 or newer,
  since older versions use the pre-0.57 dispatch syntax, so the installer builds v0.4.11 into
  `/usr/local` when Fedora has none. Its style is `~/.config/nwg-dock-hyprland/mk-dock.css`;
  another setup's `style.css` there isn't touched.
- **Scale**: the laptop panel (`eDP-1`, 2560x1600) runs at 1.25 and its highest refresh rate.
  Other screens use their own preferred mode. A `hl.monitor` line in `user.lua` overrides both.
- **Quick settings** (swaync): Wi-Fi, Bluetooth and Airplane toggles. Each one only touches its
  own radio. Also a power-mode button, Screenshot, Sound, Lock, and Settings, which opens GNOME
  Settings. There are accent-filled volume and brightness sliders, media controls, one Do Not
  Disturb switch, and notifications.
- **Look**: obsidian glass `rgba(14,15,20,0.80)`, a 1 px white/10% edge, 14 px outer and 10 px
  inner radius, a single-pass blur, 8 px inner and 10 px outer gaps, a 2 px accent border on the
  focused window, and 130 to 200 ms motion with a very small settle. These are the same tokens
  as the GNOME shell engine.
- **Idle**: dim at 4.5 min, lock at 5, screen off at 5.5, suspend at 20. The screen also locks
  before sleep, so waking up shows the lock screen straight away. Fullscreen video and games
  keep the screen awake.

## Fedora 45 notes

- **Hyprland 0.57 only reads `hyprland.lua`.** The old `hyprland.conf` format was removed in
  0.57, so MK's config is Lua. hyprlock, hypridle and hyprpaper still use `.conf` files.
- **COPR `ashbuk/Hyprland-Fedora`**: Fedora 44/45 don't package Hyprland. This COPR builds the
  current release with its hypr* libraries vendored, so no `hyprutils` ABI mismatch is possible.
  hyprlock, hypridle, hyprlauncher, hyprshutdown and hyprpaper come from the same build. If
  another Hyprland COPR is enabled, the installer warns you but doesn't disable it.
- **Secrets**: Fedora 45 replaced gnome-keyring with oo7. `--configure` enables
  `oo7-daemon.service` for your user if it exists, and the session never starts
  `gnome-keyring-daemon`, because two Secret Service providers would fight over the bus name.
- **Portals**: at login, `mk-hypr-session start` hands the session's environment to systemd and
  D-Bus and restarts the portals in order (hyprland backend, gtk, then the front end). That makes
  VS Code and browser sign-ins, the dark GTK theme, and screen sharing work on the first login.
- **Isolation**: every Hyprland-only environment variable lives in `hyprland.lua`. Kitty's
  Hyprland look is in `~/.config/mk-hyprland/kitty` and is picked up through
  `KITTY_CONFIG_DIRECTORY`, so GNOME's kitty doesn't change.

### Substitutions (asked for, but don't exist or don't fit)

- `hyprland.conf` became `hyprland.lua`, because 0.57 dropped the old format.
- `swww` became `hyprpaper`. swww was renamed upstream (awww) and isn't in Fedora, while
  hyprpaper comes from the same COPR build as Hyprland itself.
- The cliphist menu uses fuzzel. hyprlauncher has no dmenu mode.
- There's no pinning in the clipboard menu: cliphist doesn't support pins. `mk-hypr-clip
  --delete` removes an entry and `--wipe` clears everything.
- The polkit agent is mate-polkit, because hyprpolkitagent isn't in this COPR or Fedora. It
  still gets used if you install it later.
- The empty-desktop label on the bar reads "Desktop". Waybar's window module can't show the
  workspace number.

## Checks

`./scripts/setup-hyprland.sh --check` runs `tests/validate.sh` with no compositor:

- `bash -n` and shellcheck on every script.
- `hyprland.lua` against a strict stand-in for Hyprland's Lua API. `tests/hyprland-api.lua` is
  generated from Hyprland 0.57's source by `tests/gen-api.py`, and lists every option,
  function, dispatcher, rule field and animation leaf, so a typo fails the check instead of the
  login.
- hyprlock, hypridle and hyprpaper keys, generated from their sources by
  `tests/gen-hyprlang-keys.py`.
- Waybar and swaync JSON, Waybar CSS parsed by GTK 3, swaync CSS parsed by GTK 4, fuzzel.ini,
  and the wheel's Python.

On a new Hyprland release, regenerate the snapshot and run the check again:

```bash
git clone --depth 1 --branch v0.58.0 https://github.com/hyprwm/Hyprland /tmp/Hyprland
python3 hyprland/tests/gen-api.py /tmp/Hyprland > hyprland/tests/hyprland-api.lua
./scripts/setup-hyprland.sh --check
```
