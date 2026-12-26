# Reference

Every command, file and format. How the parts fit together is in
[ARCHITECTURE.md](ARCHITECTURE.md); task-oriented help is in
[GUIDE.md](GUIDE.md) and [CUSTOMIZING.md](CUSTOMIZING.md).

## `mk` commands

| Command | Does |
| :--- | :--- |
| `mk update [--check] [--no-upgrade]` | Pull the repo, install newly listed apps, re-apply settings and extensions, then system and Flatpak updates. `--check` only reports. |
| `mk save` | Add apps you installed yourself to `apps/*.txt`, save extensions and settings to `config/`, and commit |
| `mk sync` | Re-apply everything in `sync.sh` (no sudo) |
| `mk export` | Save current GNOME settings and extensions into `config/` (no commit) |
| `mk restore [FILE]` | Restore the settings snapshot taken before the last sync |
| `mk doctor` | Read-only health check: updates, codecs, GPU decoding, extensions, shortcut clashes, face unlock, Power & Wake Health. `mk doctor power` shows only that last part |
| `mk face [--models N] [--user NAME] [--tune-only]` | Face unlock wizard (sudo) |
| `mk shortcuts` | Shortcuts window (Super+/ lists them; a click on one opens it here) |
| `mk note "TEXT" [WHEN]` | Add a Companion note; the first line is its title |
| `mk task "TEXT" [WHEN]` | Add a Companion task |
| `mk remind "TEXT" WHEN` | Add a task with a reminder |
| `mk list` | Print notes, tasks and reminders |
| `mk welcome [on\|off\|test\|edit\|title T\|greeting "TEXT"\|voice on\|off\|install\|remove\|notify on\|off]` | Welcome light and spoken greeting after login |
| `mk notes [today \| serve \| NOTE]` | MK Notes; `serve` runs phone sync without the window ([NOTES.md](NOTES.md)) |
| `mk sound [on\|off\|status]` | Laptop speaker tuning with EasyEffects |
| `mk icon [list \| APP IMAGE \| APP reset]` | Your own icon for companion, notes, timer, shortcuts, camera or ocr |
| `mk device` | What this computer has and what MK tunes for it ([HARDWARE.md](HARDWARE.md)) |
| `mk fingerprint [enroll [FINGER]\|list\|delete\|settings\|check]` | Fingerprint enrollment for login and sudo; `check` reports why the lock screen may not use it |
| `mk focus [DURATION] ["LABEL"]` | Start the focus timer in the background (`25`, `1:30`, `90s`) |
| `mk power [status\|comfort\|quiet\|performance\|smart on\|off\|boot PROFILE]` | Power profiles on laptops (config.json `power`) |
| `mk screensaver [on \| off \| show [SCENE] \| scene NAME \| delay SECONDS \| list]` | Screensaver scenes when you step away |
| `mk welcome variety on\|off` · `birthday [YYYY-]MM-DD` · `lines` | A different greeting each time; a birthday greeting and countdown; edit your own lines |
| `mk wallpaper [next \| set FILE \| list]` | The still wallpaper: Pictures/Wallpapers, the pictures directly in Pictures, then MK's own six (`Super+W` opens the 3 x 3 grid to pick one; `random` takes any one, with a 240 ms fade; `wallpaper-shuffle-minutes` shuffles on a timer) |
| `mk accent [auto \| #rrggbb \| system on\|off \| status]` | Accent colour: from the wallpaper, or fixed; also sets GNOME's accent |
| `mk rename "NAME" [TAG]` | Rename MK's windows, notifications and top-bar tag |
| `mk lock app NAME` · `mk unlock app NAME` | The app's launcher asks for your fingerprint or password before it starts (polkit `auth_self`) · stop asking |
| `mk lock PATH` · `mk unlock PATH` · `mk lock close PATH` · `mk unlock --remove PATH` · `mk lock list` | Encrypt a folder (first time) or close it · open it after the check · close it · decrypt it for good · list |
| `mk users add NAME [--admin]` · `mk users remove NAME` · `mk users list` | Another account (sudo); the MK desktop applies itself at their first login |
| `mk guest on\|off` | A Guest login: no password, no admin rights, home emptied at every login (sudo) |
| `mk speedtest [--ping] [--gui] [--ookla]` | Ping, jitter, download and upload (speed.cloudflare.com, several streams); `--gui` a gauge window; `--ookla` uses speedtest-cli |
| `python3 -m mkworkstation set-shortcut ACTION KEYS` | New keys for one action, kept through syncs (Super+/ uses it) |
| `mk gestures [mk\|windows\|mac]` | What 3 and 4 fingers on the touchpad do; with a name, a preset |
| `mk center [actions\|lockscreen\|lock\|security]` | MK Control Center |
| `mk tasks badge on\|off` | The top-bar to-do pill ("📋 N Left"; hidden when nothing's left) |
| `mk nap` | Apps App Nap has paused |
| `mk keyring [open]` | Why apps ask for the keyring after fingerprint or face login, and the two fixes |
| `mk tour` | The walkthrough (also in the Control Center) |
| `mk security [fix NAME]` | Security check (pkexec runs `/usr/local/libexec/mk-security-scan`); fixes: selinux, firewall, updates, autoupdates, ssh, permissions (root) and sharing, lock (your account) |
| `mk vault` | Open or close `~/.vault`, an encrypted hidden folder made the first time |
| `mk lock password set\|remove app NAME \| folder PATH` | An item's own password (10+ characters), typed instead of the fingerprint |
| `mk power comfort\|quiet\|performance` | Power profile through the PowerProfiles D-Bus API (balanced, power-saver, performance) |
| `mk optimize ram\|cpu` | Drop file caches and compact memory (no password at the computer: mk-drop-caches polkit action; also the top bar's "Free cached memory") · Performance mode and the busiest processes |
| `mk watchdog [status\|on\|off\|kill PID]` | Every 2 min (mk-watchdog.timer): stops VS Code helpers left running after the editor closed; warns once about Node/Python using a full core for ~4 min or over a quarter of RAM (never kills those) |
| `mk hub` | MK Control Center › Actions: every command as a card, searchable, with pins (colour by category) |
| `mk check` | Notify if a new version of the repo is available (run daily by a timer) |
| `mk uninstall` | Remove MK's tools, shortcuts, timers and top-bar extension from your account |

`WHEN` accepts `30m`, `2h`, `1h30m`, `90s`, `18:00`, `6pm`, `tomorrow`,
`tomorrow 9:00`. A clock time that has already passed today means tomorrow.

Every `mk` command has a `just` twin for the common ones (`just --list`).

## Tools in `~/.local/bin`

| Tool | Key | Does |
| :--- | :--- | :--- |
| `show-shortcuts` | Super+/ › More… | Shortcuts window |
| `mk-companion [tasks \| note ID]` | Super+Shift+N | Notes, tasks, reminders, timer and MK Notes buttons |
| `mk-notes [NOTE \| --daily \| --quick \| --serve \| --studio]` | Super+N · Super+Alt+N · Super+Ctrl+N | MK Notes; today's note; quick capture into Inbox; phone sync only; Notes Studio |
| `mk-notes-studio [NOTE]` | | Notes Studio (the earlier MK Notes): pages, ink, stickies, tables, mind map |
| `mk-screensaver [show [SCENE] \| list]` | login | Watches for idle time and plays a scene; `show` plays one now |
| `mk-timer [DURATION [LABEL]]` | via Companion | Focus timer; `mk-timer 25`, `mk-timer 1:30 "Reading"` start it in the background |
| `mk-reminders [snooze ID SECONDS]` | timer | Fires due reminders and the morning brief |
| `mk-power [status]` | service | The login power profile, conservation, optional plug/unplug switching (laptops) |
| `mk-voice [say\|render\|install\|remove\|status]` | login | Spoken greeting (cached WAV) |
| `mk-sound [on\|off\|status]` | login | Speaker tuning profile |
| `ocr-snip` | Super+Shift+C | Copy text from a screen area |
| `camera-controls` | Super+C | Photo Booth: one photo or a 4-photo strip, looks, frames, captions, webcam controls |
| `mk-lock` | | `mk lock` (apps, folders, `run -- COMMAND`, `close-all`, `reapply`, `watch`: auto-lock on sleep, screen lock and idle, from `config.json` `vault.autoLock`; the `mk-lock-watch` user service) |
| `mk-users` | | `mk users`, `mk guest` |
| `mk-speedtest` | | `mk speedtest` |
| `mk-center` | | `mk center`: Control Center |
| `mk-tour [--first-run]` | (Control Center, app grid) | The walkthrough; `--first-run` shows it only once |
| `mk-doctor` | | Same as `mk doctor` |
| `mk-apps missing \| capture` | | Used by `mk update` / `mk save` |
| `mk-scratchpad` | | Old name; opens the Companion |

## Files in the repo

| Path | Format | Read by |
| :--- | :--- | :--- |
| `config/shortcuts.conf` | `group \| label \| target \| keys` (see below) | `sync.sh`, Shortcuts window |
| `config/brand.conf` | `NAME=`, `SHORT=` | every MK window, top-bar tag, `mk` |
| `config/gtk/files.css` | GTK 4 CSS scoped to `.nautilus-window` | `sync.sh` (marked block in `~/.config/gtk-4.0/gtk.css`) |
| `assets/icons/*.svg`, `assets/applications/*.desktop` | App icons and launchers (`@BIN@` becomes `~/.local/bin`) | `sync.sh` |
| `assets/sound/MK Laptop Speakers.json` | EasyEffects output preset | `mk sound` |
| `config/welcome.conf` | `WELCOME`, `GREETING` (`{title}`, `{name}`), `TITLE` (sir/maam/name/none), `SUBTITLE`, `VOICE`, `EDGE_NOTIFY`, `COLOR_A/B` (`auto` or `#rrggbb`), `TASKS` (pinned tasks and next reminder under the greeting), `VARIETY`, `BIRTHDAY` (`MM-DD` or `YYYY-MM-DD`), `BIRTHDAY_COUNTDOWN` (on/off) | mk-indicator, mk-voice |
| `config/theme.conf` | `ACCENT=` (`auto` or `#rrggbb`), `SYSTEM_ACCENT=` (on/off), `CURSOR=` (cursor theme) | mk-indicator (`accent.js`), `mk accent`, `sync.sh` |
| `config/notes.conf` | `NOTES_DIR=`, `SYNC=`, `SYNC_PORT=`, `HISTORY=`; look: `THEME=`, `FONT=`, `FONT_SIZE=`, `WIDTH=`, `SPACING=`, `FORMAT_BAR=`, `OPEN_IN=`, `SORT=` | `mk-notes` (Preferences writes them) |
| `config/monitor.conf` | `PANEL=` (cpu, mem, temp, net, disk, power), `COMPACT=` (yes: two dots, numbers on hover), `INTERVAL=` (s) | mk-indicator system monitor |
| `config/appnap.conf` | `APP_NAP=` (on/off), `MEM_THRESHOLD=` (%), `PSI_THRESHOLD=` (% memory stall, /proc/pressure/memory), `CPU_THRESHOLD=` (%), `IDLE_MINUTES=`, `NEVER=` (comma-separated app ids or parts) | mk-indicator App Nap |
| `assets/polkit/io.github.mehulk.mk-lock.policy` | polkit action (`auth_self`) | `setup.sh` installs it; `mk-lock` asks it |
| `config/screensaver.conf` | `SCREENSAVER=` (on/off), `DELAY=` (s, 30+), `LOCKSCREEN=` (on/off: the scene behind the lock screen's clock), `SCENE=` (random, aurora, web, knight, matrix) | `mk-screensaver`, `mk screensaver` |
| `config/media.conf` | `MEDIA=` (on/off), `TICKER=` (on/off: the song title beside the record), `PLAYERS=` (all/spotify) | mk-indicator media tile |
| `config/greetings.conf` | `[section]` then one greeting per line; sections morning, afternoon, evening, night, monday, friday, weekend, return, long, birthday, newyear, any | mk-indicator, `mk-voice prepare` (yours: `~/.config/mk-workstation/greetings.conf`) |
| `config/browser/zen-userChrome.css` | CSS with `@ACCENT@` | `sync.sh` (marked block in each Zen profile's `chrome/userChrome.css`) |
| `browser/zen/` | Zen Browser: `user.js`, `chrome/`, Zen Mods, `containers.json`, `policies.json` (uBlock Origin); `sync-zen.sh apply [--dry-run] \| export` | `sync.sh` (as you), `setup.sh` (system policy as root); see [ARCHITECTURE.md](ARCHITECTURE.md#zen-browser-browserzen) |
| `config/browser/user.js` | Firefox prefs (`user_pref(...)`) | `sync.sh` (marked block in each Firefox / Zen profile's `user.js`) |
| `assets/notes-web/` | The phone app (HTML, JS, manifest) | `mk-notes` sync server, `scripts/build-apk.sh` |
| `android/` | Android WebView wrapper for the phone app | `scripts/build-apk.sh` |
| `config/dock.conf` | `MAGNIFY=`, `MAGNIFY_SPREAD=`, `MAGNIFY_MS=` | mk-indicator (dock magnification) |
| `~/.config/mk-workstation/timer.conf` | `SILENCE=`, `AMBIENT=`, `AMBIENT_IDLE=` (s), `SOUND=` (none, chime, bell, soft, alarm); the scene comes from `screensaver.conf` | `mk-timer` (written by its window) |
| `config/mk-config.defaults.json` | every user choice; schema in `config/schema/` | everything (see ARCHITECTURE.md) |
| `config/enabled-extensions.txt` | one UUID per line | `sync.sh` |
| `config/extension-settings/<uuid>.dconf` | `# dconf path: …` header, then `dconf dump` output | `sync.sh` |
| `config/burn-my-windows-profile.conf` | Burn My Windows profile keyfile | `sync.sh` |
| `config/*-full.dconf`, `keybindings.dconf` | reference dumps from `mk export`; not applied | you |
| `apps/dnf-packages.txt`, `apps/flatpaks.txt` | one name per line | `setup.sh`, `mk update`, `mk save` |

### `shortcuts.conf` targets

| Target | Example | Sets |
| :--- | :--- | :--- |
| `<schema> <key>` | `org.gnome.desktop.wm.keybindings close` | a GNOME keybinding (string list) |
| `<schema> <key1>\|<key2>` | `… media-keys shutdown\|power-off` | the first key that exists on this GNOME version |
| `ext:<uuid> <schema> <key>` | `ext:clipboard-indicator@tudmotu.com org.gnome.shell.extensions.clipboard-indicator toggle-menu` | an extension's keybinding (schema read from the extension's folder) |
| `custom:<id> <command>` | `custom:terminal @terminal` | a GNOME custom shortcut in slot `mk-<id>` |

In commands, `~/` is your home folder, `@terminal` is Ptyxis, Console or GNOME
Terminal (first found) and `@browser` is your default browser. Keys are GTK
accelerators (`<Super><Shift>s`, `Print`, `<Control><Alt>t`), comma-separated;
empty means none. Group `-` applies but hides the line.

## Files on your computer

| Path | What | Safe to delete? |
| :--- | :--- | :--- |
| `~/.config/mk-workstation/repo-path` | Where your clone is | Yes; `mk sync` rewrites it |
| `~/.config/mk-workstation/shortcuts.conf` | Your shortcut changes | Yes: back to MK's keys after `mk sync` |
| `~/.config/mk-workstation/brand.conf` | Your name for it | Yes: back to the default name |
| `~/.config/mk-workstation/effects` | `full`, `lite` or `auto` | Yes: auto |
| `~/.config/mk-workstation/timer.conf` | Focus timer preferences | Yes |
| `~/.config/mk-workstation/icons/APP.svg\|png` | Your own app icons | Yes: back to MK's icons |
| `~/.config/gtk-4.0/gtk.css` | The block between `>>> MK Workstation` and `<<< MK Workstation` is MK's | Only that block (`mk uninstall` removes it) |
| `~/.config/autostart/mk-sound.desktop` | Starts speaker tuning at login | Yes: `mk sound off` |
| `~/.config/mk-workstation/welcome.conf` | Your greeting and voice choices | Yes |
| `~/.local/share/mk-workstation/voice/` | Natural voice (Piper + British "Alan" model, ~260 MB) | Yes: `mk welcome voice remove` |
| `~/.cache/mk-workstation/timer.json` · `welcome.wav` | Timer state for the top bar · rendered greeting | Yes |
| `~/.config/mk-workstation/dock.conf` | Your dock magnification values | Yes |
| `~/.config/mk-workstation/config.json` | Your choices (preset, modules, apps, power, hardware...) | Yes |
| `~/.config/mk-workstation/power.conf` | Old-style power choices (`ON_AC=` ...): still honoured, turns plug/unplug switching on | Yes |
| `~/.config/mk-workstation/backups/` | Settings snapshots; `original-dconf.ini` is your pre-MK desktop | Keep `original-dconf.ini` |
| `~/.local/share/mk-workstation/companion.json` | Your notes and tasks | **No**: it's your data |
| `~/.local/share/mk-workstation/reminders-state.json` | Which reminders already fired | Yes (due ones may fire again) |
| `~/.local/share/mk-workstation/{lib,config}` | Installed copy of the library and defaults | Yes; `mk sync` reinstalls |
| `~/.config/systemd/user/mk-update-check.*`, `mk-reminders.*` | Timers | `mk uninstall` removes them |
| `/var/log/mk-workstation-setup.log` | Log of every `setup.sh` run | Yes |

## Timers

```bash
systemctl --user list-timers 'mk-*'
journalctl --user -u mk-reminders.service -n 20
```

| Unit | Runs | When |
| :--- | :--- | :--- |
| `mk-update-check.timer` | `mk check` | daily, 15 min after boot |
| `mk-reminders.timer` | `mk-reminders` | every minute (`Persistent`, catches up after sleep); morning brief once a day after 07:00 |
| `mk-power.service` | `mk-power` | laptops only; sleeps until plugged in, unplugged or battery low |

## Environment

The Python tools honour `XDG_CONFIG_HOME` and `XDG_DATA_HOME`, which is handy
for testing without touching your real data:

```bash
XDG_DATA_HOME=/tmp/mk-test PYTHONPATH=lib python3 -m mkworkstation task "try me" 10m
```
