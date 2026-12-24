# MK Hyprland session

An optional second session next to GNOME. At the GDM login screen, click the gear and pick
**Hyprland** or **GNOME**. GNOME stays the default, and nothing here changes it.

**Installing it, every key, the dial, fallback and undo: [docs/HYPRLAND.md](../docs/HYPRLAND.md).**
This page is about how it is built.

```bash
sudo ./scripts/setup-hyprland.sh          # COPR + packages (root), once
./scripts/sync-hyprland.sh                # config, shell, helpers (as you); after every git pull
./scripts/setup-hyprland.sh --check       # offline checks; changes nothing
```

## What is where

| Path | What |
| --- | --- |
| `hypr/hyprland.lua` | Keys, rules, look, environment, autostart |
| `hypr/hyprlock.conf`, `hypridle.conf`, `hyprpaper.conf.in` | Lock screen, idle, wallpaper |
| `noctalia/mk.toml.in`, `noctalia/palettes/` | [Noctalia](https://noctalia.dev)'s settings and the matte obsidian colours |
| `noctalia/plugin/` | MK Edition, Noctalia's one plugin: `pill`, `card`, `overview`, `clips`, `walls`, `split`, `keys` (one file each); `lib/keymap.luau` lists the keys inside the panels, for their footers and Super+/ |
| `bin/mk-hypr-shell` | Starts Noctalia, one at a time, starts it again after a crash, and falls back after three in a row |
| `bin/mk-hypr-session` | Login and logout: environment, portals, clipboard watcher, hypridle, the shell |
| `bin/mk-hypr-clip`, `-shot`, `-window`, `-wallpaper`, `-pulse`, `-wheel`, `-scratch` | Clipboard, screenshots, splits and gliding, wallpaper, system monitor, Super+O, Super+\` |
| `bin/mk-hypr-doctor` | Read-only health report |
| `waybar/`, `swaync/`, `dock/`, `fuzzel/` | The simple desktop, used only when the shell can't run |
| `tests/` | Offline checks |

## Rules it keeps

- **One of each.** One bar, one dock, one notification service. While the shell runs, swaync, dunst
  and mako are masked for this login only (`systemctl --user mask --runtime`), and unmasked at logout.
- **One panel at a time.** Noctalia opens one panel and closes the one before it, so two never overlap.
- **Commands are argument lists.** No shell string is ever built from data.
- **State comes from the system** (PipeWire, NetworkManager, BlueZ, the backlight), not from what was
  last clicked.
- **The lock is separate.** hyprlock holds the compositor's session lock; nothing the shell does can
  release it.
- **Keys** open panels with `mk-hypr-shell open NAME`. When the shell isn't running,
  the same keys start the simple desktop's version.
- **Look**: the same obsidian glass, accent, radii and 130 to 200 ms motion as the GNOME shell engine.
- **Scale**: the laptop panel (`eDP-1`, 2560x1600) runs at 1.25 and its highest refresh rate. Other
  screens use their preferred mode. A `hl.monitor` line in `user.lua` overrides both.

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
- `swww` isn't needed: Noctalia draws the wallpaper. The simple desktop uses hyprpaper, from the
  same COPR build as Hyprland itself.
- cliphist can't pin, so `mk-hypr-clip` keeps pinned items itself, in
  `~/.local/share/mk-hyprland/pins`. The simple desktop's clipboard menu is fuzzel, without pins.
- Noctalia asks for passwords itself. The simple desktop uses mate-polkit, because hyprpolkitagent
  isn't in this COPR or Fedora; it still gets used there if you install it later.

## Checks

`./scripts/setup-hyprland.sh --check` runs `tests/validate.sh` with no compositor:

- `bash -n` and shellcheck on every script.
- `hyprland.lua` against a strict stand-in for Hyprland's Lua API. `tests/hyprland-api.lua` is
  generated from Hyprland 0.57's source by `tests/gen-api.py`, and lists every option,
  function, dispatcher, rule field and animation leaf, so a typo fails the check instead of the
  login.
- hyprlock, hypridle and hyprpaper keys, generated from their sources by
  `tests/gen-hyprlang-keys.py`.
- Waybar and swaync JSON, Waybar CSS parsed by GTK 3, swaync CSS parsed by GTK 4, fuzzel.ini.
- The shell: Noctalia's own `config validate` and plugin lint where it is installed, and always
  `tests/check-plugin.py`: every panel, helper and file named exists, and every key a panel shows is one
  it handles.

`tests/noctalia-load.sh` starts the real Noctalia in a private headless compositor, opens every panel and uses it
with a keyboard, a pointer and a wheel; any plugin error fails it. CI runs all of this in a Fedora 45 container
(`tests/fedora.sh`) with the real packages, asks the real Hyprland to verify the config, and syncs twice to prove
nothing changes.

On a new Hyprland release, regenerate the snapshot and run the check again:

```bash
git clone --depth 1 --branch v0.58.0 https://github.com/hyprwm/Hyprland /tmp/Hyprland
python3 hyprland/tests/gen-api.py /tmp/Hyprland > hyprland/tests/hyprland-api.lua
./scripts/setup-hyprland.sh --check
```
