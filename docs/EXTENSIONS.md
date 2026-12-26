# Extensions Guide

MK Workstation turns on five GNOME extensions, its own three and two others, **with their saved settings**, beside the ones you already use. It turns five off because they fight MK's own dock, blur and gestures: Dash to Dock, Blur my Shell, Gesturify, Magic Lamp and Burn My Windows. This guide shows what each does and how to change it, whether you prefer clicking or the terminal.

- **Everyone:** [Change an extension in 30 seconds](#change-an-extension-in-30-seconds) · [The extensions](#the-extensions) · [Keep it smooth](#keep-it-smooth)
- **Tech-savvy:** [How syncing works](#how-syncing-works) · [Command-line tweaking](#command-line-tweaking) · [Add or remove an extension](#add-or-remove-an-extension)

---

## Change an extension in 30 seconds

1. Open **Extension Manager** (press Super, type *Extension Manager*).
2. On the **Installed** tab, find the extension and click its **⚙ gear** to open its settings.
3. Change what you like. It applies immediately.
4. Want to keep the change on other computers or after a reinstall? Run `mk export` in a terminal (see [How syncing works](#how-syncing-works)).

To switch an extension off, use the toggle next to it in Extension Manager. `mk doctor` lists any extension that is broken on your GNOME version.

---

## The extensions

| Extension | What it does | MK settings | Where to change it |
| :--- | :--- | :--- | :--- |
| **Text Extractor** | Select any area of the screen and copy its text (OCR inside GNOME) | **Super+Alt+T**; no top-bar icon | Extension Manager ⚙ |
| **Caffeine** | A coffee-cup toggle in Quick Settings that keeps the screen awake (like PowerToys Awake or Amphetamine) | GNOME default | Click the toggle in Quick Settings |
| **MK Workstation Indicator** (`mk-indicator`, made for MK) | The **MK** mark in the top bar, and: the accent colour taken from your wallpaper; the window switcher (a compact card of live windows); the system monitor with an internet speed test; the media tile for Spotify and other players; the welcome light with a different greeting each time and your pinned tasks; dock glow in each app's colour and magnification; the focus-timer countdown; workspace dots that don't collide with the volume pop-up | `config/theme.conf`, `welcome.conf`, `greetings.conf`, `dock.conf`, `monitor.conf`, `media.conf` (`mk accent`, `mk welcome`) | Switch off in Extension Manager to remove it |
| **MehulK Workstation & Sonoma Suite** (`wack-sonoma-lockscreen`, by MehulK: MK's merge of WACK Sonoma Lockscreen and Live Lock Screen plus its own modules, AGPL-3.0; formerly WACK Sonoma Live Lockscreen) | The lock screen: Sonoma clock and date (style, font, colours, offset), user pill and frosted password field, a video / GIF / picture behind them (mpv, hardware decoding, in step with the screen's refresh rate; silent unless its sound is on; paused when the screen is off or the computer sleeps, playing again 250 ms after waking), five clock layouts (Sonoma: centred, 88 pt, bold and tight, the date above and the tagline and pill under it; Sequoia: the date and time 80 px from the left, weather, battery and media as frosted cards in a column 80 px from the right; Cyberpunk: hours over minutes in a mono face glowing in the dock's glow colour, with a `[ 13:45:07 ] BAT 97% · 22°C` HUD line; Corner HUD: small, 48 px from the bottom-left corner, the rest of the screen clear; Glass Card: the whole clock stack in one frosted pane, 28 × 56 px padding), switched live from the Command Centre, clock typography (SF Pro Rounded Heavy, JetBrains Mono Tech, Editorial Serif, Futura Geometric, or any font), a glow / shadow slider, a glass card with its own opacity, date formats, a tagline under the clock (always: yours, else the Cupertino message, else "MK Workstation"), a greeting above the password field, the top bar hidden while locked (no second battery), the unlock hint as a frosted badge that shows only after the mouse moves (180 ms in, out after 2.5 s still, and at once on Esc), your picture at 56 px, the video hidden as the computer sleeps and faded back 600 ms after waking, a light scrim (0-85 %) instead of GNOME's heavy blur (one blur pass only while the password field shows), the password field at once on waking, battery and weather in one pill under the time (nowhere else), **the media hub** (frosted glass under the clock: a 52 px rounded cover, title and artist, a green Spotify or red YouTube badge, round Previous / Play-Pause / Next, a thin progress bar you can click or drag with 01:24 / 03:45; hidden while nothing plays, fading in over 250 ms the moment Spotify, a browser or any MPRIS player starts, and kept, paused, for a player that played while locked), compact notification pills (three, a count of the rest, Clear), a 44 px frosted power button (one 18 px icon) 24 px from the bottom-right corner with a 170 px card above it (Sleep, Hibernate, Restart, Shut Down, straight to systemd-logind, so they work while locked); the tagline, the battery and weather row and Now Playing always right under the time, inside WACK's own clock (never left at the screen's top-left corner), with the glass card (rgba(16,20,32,0.58), a 24 % white edge, 28 px corners) sized around the whole block; live weather from Open-Meteo (located by IP over HTTPS, Jaipur if offline, the last reading cached for boot; weather-enabled turns it off); lock and unlock animations (Sonoma Slow-Stop & Dissolve, Cupertino Scale Zoom: the lock screen lifting to 1.02x as the desktop settles from 1.02x, Smooth Crossfade, None; the crossfade takes 450 ms, and with every animation but None the lock video's sound ramps down over the same 450 ms). In the user session: **the desktop's live wallpaper** (optional sound, decoded on the graphics card (VA-API, the frames staying in GPU memory) at most 30 frames a second (half the repaints for GNOME Shell, so the dock and top bar keep their frame rate), drawn edge to edge as the one live wallpaper actor (a clone the size of the whole monitor, first in the background layer, GNOME's still wallpaper turned transparent under it so nothing of it ever shows, under the dock or anywhere; a faint ambient dim over it (10 %, as on the lock screen) and its bottom 52 px blending softly into black behind the dock; GNOME's own background colour behind it all is solid black; black letterbox bands encoded in a video are measured by the player and zoomed past, so no black bar shows; it's the window's visible frame that's fitted to the monitor, never its invisible margins, so no strip of black or of the still wallpaper shows at an edge; the chosen video is also noted in ~/.config/mk/wallpaper.json, and if the setting is ever emptied by anything but MK's Clear buttons or `mk-live-wallpaper off` it's put back, with a warning in the journal) in the background layer, under the top bar and the dock; by default heard only on the bare desktop: with **Wallpaper Bg Play** off (Quick Settings, `wallpaper-background-play`, the default), video and sound only on the clean desktop: an app window covering it fades the sound (Desktop Video Sound, Desktop Volume) out over 350 ms and then pauses the decoding altogether (no CPU or GPU used, the last frame held), and back on the desktop it plays and fades in over 300 ms; with Bg Play on it plays on under your apps, sound and all, and fades out and pauses only while another app plays media (a media player saying it plays AND its own sound stream open: never the wallpaper's own stream or a sound filter such as the B&O speaker tuning); Mute While Other Media Plays silences it on the desktop too; the sound goes straight to PipeWire (the default output); a software decoder runs on 2 threads and the read-ahead stays under 25 MiB; the video itself streams on behind your windows and menus, pausing only while the screen is locked or a window is full screen (and then holding its frame as a picture of its own, so it never blanks to GNOME's still wallpaper); it's never hidden or dimmed, and never takes a click; muted while other media plays; **Wallpaper Bg Play** (Quick Settings, `wallpaper-background-play`) keeps it playing, sound and all, under your apps and fades it out only while other media plays (any MPRIS player, or another app's open sound stream; event sounds don't count), back in 600 ms after that stops; top-bar menus never pause it; switching workspaces (keys, swipes, the grid) slides the windows over the video, which stays pinned to the monitor and keeps playing from the same GPU texture, instead of GNOME's still wallpaper made afresh for each switch (MK Shell Engine glides every switch, keyboard, dots or a swipe once let go, over 360 ms, EASE_OUT_CUBIC, as a depth parallax: the workspace you leave easing back to 0.90x and softening to 160, the one you arrive at gliding in from 0.92x, the wallpaper drifting the same way within a 6 % overscan and settling, and the top bar's workspace dots pulsing once as you land); kept out of the media pill, the calendar's media card and the lock screen's Now Playing), and in the top bar **Finder** (Fedora's logo in its blue by default, or Fedora Monochrome, MK Emblem, Apple Fruit, a custom image (a round avatar by default), none; 14-30 px; a plain list: About This Workstation, MK Command Centre…, System Settings…, App Store…, System Monitor (extension settings live in MK Command Centre), then Sleep, Hibernate, Restart…, Shut Down…, Log Out…, each with its keyboard shortcut on the right, read from GNOME's settings and updated when you change one), an icon-only **Places** (Home, Desktop, Documents, Downloads, Music, Pictures, Videos, Trash full or empty, Network, Recent Files) and the **app indicator**, a capsule of its own (New Window, Hide, Maximize, Close, Quit; it always fades and shrinks away, 180 ms, on an empty desktop); **Hibernate** in Quick Settings' power menu too. MK Shell Engine's own Finder, app pill and desktop wallpaper stand aside while it runs, and GNOME's Places button hides while its own shows | The gear in Extension Manager (five pages: Wallpapers & Audio, Finder & Top Bar, Sonoma Lock Screen, Performance & Refresh Rate, Power & Hibernate, with a live preview of the screen); the Command Centre's Studio (`mk-control-center studio`); `mk-live-wallpaper set-desktop / set-lockscreen FILE`, `audio desktop|lockscreen on|off|0-100`, `automute on|off`, `sync on|off`, `loop on|off`, `hwaccel`, `list`; `mk-hibernate [--check]` (real hibernation when set up, otherwise sleep with everything kept in memory); once, as root: `scripts/setup-hibernate.sh` (swap file, resume=, polkit rule), `scripts/setup-system-optimizations.sh` (your display settings for GDM) | Off until you switch it on in Extension Manager |
| **MK Shell Engine** (`mk-shell-engine`, made for MK) | MK's own replacements for third-party extensions, one module at a time: **snap layouts** (Super+Z, Super+Shift+Z coder desktop); a **glass dock** (favourites, running apps, Show Apps; 40 px full-colour icons; only the one under the pointer grows (1.32x, a 12 px lift, a 120 ms spring), so the dock never shifts; the app you're working in sits raised (1.15x, 9 px up, 180 ms) on a tile in the glow colour (22 % fill, 70 % edge, a 16 px glow); four looks (`dock-style`: obsidian-glass, cupertino-frost, spider-glow, minimal-flat); a small dot under each running app (two for several windows; your accent colour for the app you're in); click focuses or minimizes, middle-click a new window, scroll cycles windows, right-click New Window / Keep in Dock / Quit / Force Quit…; intellihide, in one of four animations (`dock-animation-style`, Command Centre › Dock: Soft Fade, Elastic Slide, Magnetic Wave with the icons near the pointer swelling as a wave, Instant Glass), the pointer read on a fixed layer that never moves or scales, so hovering never flickers: fully shown on a clean desktop, it goes away (taking no clicks) the moment any window on this workspace overlaps its spot (a maximized or tiled window, one dragged onto it) and comes back when nothing does; the pointer on the bottom 4 px brings it back over the window, and it fades away again once the pointer leaves it; the app you're working in sits 6 px up; fades away while the overview is open, where GNOME's own overview dash is folded away too; never comes up over a full-screen video or game); a **minimize glide** (the window slides and shrinks into its dock icon in 220 ms, dissolving at the end, and launches back out in 220 ms; **windows open and close** without a bounce: opening grows from 0.95x in 160 ms, closing shrinks to 0.95x and glides 8 px down as it dissolves in 130 ms; it always hands the window back to GNOME, even if something goes wrong, so a minimize can't hang); a **Super+Tab app switcher** (one obsidian card, the same as Alt+Tab's: 52 px icons, a soft pill with a thin accent line that glides in 110 ms, at most one step every 70 ms while Tab is held; Down or a click on an app's window count opens live previews of its windows, Up or Esc folds them; ` cycles the app's windows, Q closes the picked window, M minimizes it); **the Overview over your blurred, dimmed wallpaper** (`overviewBlur`), its search bar, folders, app tiles, results and page arrows drawn as translucent glass over it (no live blur); **the top bar as three glass islands** (left, centre, right: GNOME's own groups and everything in them, each on its own blurred rounded capsule, 28 px tall, 12 px in at the sides, a 1 px hairline edge on deep frosted glass; behind them a full-width backdrop (`panel-backdrop-mode`, Command Centre › Top Bar: Adaptive, frosted on a clean desktop and solid black while an app window is open, or Always Frosted Blur); or `top-bar-style` `edge` for one seamless glass bar), with the left as separate islands 6 px apart (the logo, a divider and Places; the workspace dots; **the app you're using** in its own colours (nothing on an empty desktop, and nothing at all while the Suite's own app indicator is switched off), its pill gliding to the name's width, then the workspace dots and Places; click: New Window, Split Left / Right, Center Stage, Pin on Top, Quit), a **tray chevron** that folds apps' tray icons away (`tray-collapsed`), and a **typographic clock** (Thu Nov 5 · 2:25 PM, 24-hour if GNOME is); **the island's Notifications tab** (your notifications with Clear, and a column of recent copies that marks the one on the clipboard "Selected" without reordering); **its Calendar tab** (the month, and the picked day's tasks: Add to Agenda with quick times, tick, ×, Focus 25m with a live countdown, Open Calendar); **screenshot notifications** with Open Viewer, Annotate Markup and Delete; **Quick Settings as a bento grid** (wider, so no toggle title is cut short; matte dark tiles; one that's on is solid slate-indigo with white text; Night Light's warmth is in its own menu; thicker sliders; a **live wallpaper volume** slider right under the speaker's, shown only while the live wallpaper is a video with a sound track and its sound is on (its icon mutes the wallpaper at once) and a **Wallpaper Bg Play** tile ("Auto-pauses on media"); the header: the battery on the left, Screenshot, Settings and Lock on the right (Shut Down, MK Command Centre and System Settings are in the Finder menu)); **the Dynamic Island** (the clock's capsule widens with a spring for volume, brightness, mic mute, power profile changes, a new track, a timer or focus session ending, then settles back: GNOME's own volume/brightness pop-up is replaced); **Deep Focus** (Super+Alt+F or its Quick Settings tile: Do Not Disturb, the live wallpaper dimmed and paused, the dock tucked away, a 50-minute MK Companion session; again, everything back as it was; carried across locking the screen); **a window border** (`focus-ring`, MK Settings › Shell & Presets › Window border: `focus-ring-style` hairline, the default, accent, glow or off; `focus-ring-color` auto, white or #rrggbb; `focus-ring-width` 1-3 px; `focus-ring-opacity` 10-80 %, all live; around the window you're working in, never when it's maximized or full screen, in the overview or while workspaces slide); **the shortcuts list** (Super+/, `shortcuts-hud`: every key that works now, read from the settings as it opens; a click on one opens it in MK Shortcuts, ready to change); **the wallpaper grid** (Super+Shift+W, `wallpaper-random`, shows another picture at once; Super+W, `wallpaper-shuffle`, or its button in the top bar beside the eyedropper: a 780 px frosted card with Search, Shuffle, Auto-rotate (Off, 15m, 30m, 1h: `wallpaper-shuffle-minutes`) and Open Folder; 3 x 3 rounded 16:9 tiles from Pictures/Wallpapers (watched: pictures dropped in appear at once; MK's six are copied there once), the pictures directly in Pictures and MK's own, each with eight colours from it along its bottom, the picked one ringed in the accent colour; arrows, Enter or a click set it, R shuffles, / searches, Esc closes; small copies are made in the background and kept in `~/.cache/mk-workstation/wall-thumbs`; the new picture fades in over 240 ms; with a live video wallpaper playing it says so instead); **the command palette** (Super+Space, `command-palette`: windows on every workspace with a workspace badge, the shell's actions (Shuffle Wallpaper, Pick Screen Color, Area Snip, OCR Text Snip, Free RAM Cache, Toggle Caffeine, Lock Screen), math as you type, and `? question` for S.P.I.D.E.Y; keyboard layouts switch with Super+Alt+Space instead); a tactile 0.96x spring on every top-bar button you press; **glass controls** (in MK Control Center, Top Bar, under Backdrop: Frosted Glass on or off, Frosted Blur Strength from 0, clear, to 64, heavy frost, Glass Tint Colour from swatches (Wallpaper Auto, Obsidian, Arctic Cyan, Amethyst, Emerald, Warm Amber) or a colour of your own, and Tint Opacity 0-45 %, all live, the tint on the top bar's capsules, the dock and MK's popovers only, never an app's window; `panel-blur-enabled`, `panel-blur-sigma`, `panel-tint-color`, `panel-tint-opacity`; the same page has Open Wallpaper Grid); **an eyedropper** in the top bar (a crosshair; the clicked pixel's #rrggbb is copied, and shows with a swatch in the clipboard history); **Super+D per workspace** (it minimizes this workspace's windows and remembers exactly those; again, the same ones come back and the top one is activated so it takes clicks and keys at once; GNOME's own handler returns when the engine stops); **the centre capsule as a small Dynamic Island** (the cover or equalizer bars and the title beside the time while something plays, Previous / Play / Next under the pointer; a click anywhere on it, or Super+I, opens the island, with three tabs: **Island** (`control-card`: a dial for volume, brightness, the song and the power mode, a turning record with seek bar and sound output, six quick actions in sets: `island-profiles`, `island-profile`, `island-profile-next` (Super+Alt+I), edited in MK Settings › Island), **Calendar** (a click on the date) and **Notifications** (Super+M)); **a D-Bus door for your own tools** (`org.mk.ShellEngine` at `/org/mk/ShellEngine` on GNOME Shell's session bus name: `DeepFocus on|off|toggle|status`, `Wallpaper pause|resume|status` (holds the live wallpaper paused, sound faded, until resumed), `Island ICON TEXT`, `Screenshot WINDOW` (the screen or the focused window into `$XDG_RUNTIME_DIR/spidey/screen.png`, every capture announced in the Dynamic Island; GNOME keeps its own screenshot D-Bus API for allow-listed apps); Spidey uses it, and as the screen unlocks the engine runs `~/.local/bin/spidey --greet --unlock` when Spidey is installed (its welcome briefing, once per part of the day)); **Snip & Sketch screenshots** (Super+Shift+S opens with no box from last time: drag any area and it's saved to Pictures/Screenshots and copied the moment you let go); **real glass** (each island, the dock and the Super+Tab card blur a copy of what's behind them on the GPU, as Blur my Shell does: the wallpaper, or for the switcher the desktop and its windows; cut to their rounded corners; gone while a window is full screen). The dock only starts while Dash to Dock is off, the blur while Blur my Shell is off, the genie while Magic Lamp is off, so there's never two of either | live wallpaper (while WACK Sonoma Live Lockscreen, which plays it otherwise, is off): `mk-live-wallpaper set-desktop FILE`, `off`, `hwaccel`, `list` (~/.config/mk/wallpaper.json); its Finder and app pill also stand aside while that extension shows its own; `gsettings` keys `finder-show-button`, `finder-logo-mode` (fedora, mk, apple, distro, custom, none), `finder-custom-logo-path`, `finder-icon-size` (14-30, default 22), `finder-logo-circular`, `finder-show-label`, `finder-label-text`, `dock`, `dock-style` (obsidian-glass, crystal-clear, tahoe-pill, cyber-neon, floating-icons, and three older), `dock-opacity` (0.10-0.95), `dock-corner-radius` (12-32), `dock-focused-raise`, `dock-icon-glass` (frosted glass behind each icon), `dock-indicator-style` (glowing-dot, wide-pill, underline), `dock-glow-color` (#rrggbb, default #ef4444: the dots, the focused app's glow and the glow themes' edge), `dock-icon-size` (36-68), `dock-hover-scale` (1.00-1.50), `blur`, `top-bar-style` (islands, edge), `show-active-app`, `tray-collapsed`, `qs-hidden`, `media-previous`, `media-next`, `fresh-snip`, `snip-auto-capture` under `org.gnome.shell.extensions.mk-shell-engine` | `mk sync` switches Dash to Dock off for the engine's dock (it stays installed); to go back, `gsettings set org.gnome.shell.extensions.mk-shell-engine dock false` and switch Dash to Dock on in Extension Manager |

The MK desktop also has its own OCR tool on **Super+Shift+C**, separate from Text Extractor. Use whichever you prefer.

`mk sync` also switches **Space Bar** (`space-bar@luchrioh`) and GNOME's **Window List** off every time it runs: their workspace labels ("W.S 1") and bottom bar clash with MK's top bar and dock. Switch them on again in Extension Manager if you want them; the next sync turns them off again.

---

## Keep it smooth

Extensions run inside GNOME Shell, so a heavy or broken one can make the whole desktop stutter.

| If you notice… | Try |
| :--- | :--- |
| Stutter when opening the overview or app grid | MK Command Centre › Top Bar: turn Frosted Glass off, or pick the `fedora-clean` preset |
| Top bar CPU use | MK's system monitor reads a handful of kernel files every 2 s; set `INTERVAL=5` in `~/.config/mk-workstation/monitor.conf` if you want it even lighter |
| Desktop feels slow after a GNOME upgrade | Run `mk doctor`; disable anything it reports as ERROR or OUTDATED |
| Not sure which extension is the cause | Turn them all off with the main switch in Extension Manager, then enable them one at a time |

### Smoother unlock

GNOME switches off every extension that isn't made for the lock screen when you lock, and builds them all again as you unlock; that rebuild is the hitch you see as the lock screen slides away, and why gestures don't answer for a moment after. `sync.sh` keeps six of them loaded while locked: Impatience, Burn My Windows, Wobbly Windows, Magic Lamp, Touchpad Gesture Customization and Transparent Top Bar. These only animate windows or the top bar. The gestures only act on the normal desktop and overview (`Shell.ActionMode.NORMAL`/`OVERVIEW`), never on the lock screen. That was checked in the extension's code, and an update could change it, so `mk sync` is where to look if a gesture ever does something on the lock screen. Text Extractor is not kept: it would work on the lock screen. MK's clipboard history (in mk-indicator) records nothing while locked and its Super+V only works on the desktop and overview. MK's own system monitor hides itself while locked.

---

## Touchpad gestures

3 and 4 fingers are MK Shell Engine's own (`touchpadGestures`): swipes in four directions, and pinching or spreading, each with an action you pick in MK Settings › Touchpad Gestures (`gesture-3-up`, `gesture-4-in` and so on in the engine's settings). Presets: MK Workstation (the default), Windows 11 and macOS, also as `mk gestures windows`. A shortcut or a command of your own works too.

- Up for the Overview, and left and right for desktops, are passed on to GNOME untouched, so they follow your fingers as before. Everything else is kept from GNOME while it happens. Nothing in GNOME is changed or patched: switch the module off and its own gestures are back.
- Inside the Overview every swipe is GNOME's.
- **Touchpad Gesture Customization**, which did this before, is switched off once by the first `mk sync` with this version. Switch it on again if you like it better: MK's gestures then leave every swipe to it.

---

## Split screen and snap layouts

| Do this | Result |
| :--- | :--- |
| `Super+←` or `Super+→` | Window takes the left or right half (GNOME's own tiling). |
| Drag a window to a screen edge or corner | Half or quarter, with a preview |
| `Super+Z` | MK snap layouts (mk-shell-engine): a card of five layouts chosen for the windows on this desktop, the likeliest already picked: one window: Center Stage (80 %), Left / Right Half; two: 50 / 50 Split, 70 / 30 Duo; three: 3-Column Studio (25 / 50 / 25), Main + 2 Stacked; four or more: 2 x 2 Grid. A maximized window snaps on the first press. Hover or arrow onto one to see its parts on the desktop; `1`-`5`, Enter or a click tiles the focused window into the main (lit) part and your other windows on this desktop, most recent first, into the rest. Esc closes |
| `Super+Shift+Z` | Coder desktop: VS Code (or Zed, Builder, a JetBrains IDE), a terminal and a browser window on localhost move to a fresh desktop as terminal / editor / browser. Two of the three are enough (70 / 30 then) |


---

## How syncing works

```text
config/enabled-extensions.txt      which extensions to install and enable
config/extension-settings/*.dconf  each extension's saved settings (one file per extension)
```

- **`mk sync`** (or `./sync.sh`) always refreshes MK's own three extensions and compiles every extension's settings schemas. On a fresh install (the first sync on an account, or `./sync.sh --reset-defaults`) it also installs the two third-party ones from extensions.gnome.org (the build for your GNOME version), adds MK's five to the extensions you have on, and loads the saved settings. After that, your switches and settings are never touched.
- **`mk export`** writes the five extensions' settings (those that are on and working) back into those files; anything else you have on stays on this machine only. Home-folder paths become `__USER_HOME__`.

---

## Command-line tweaking

Each settings file starts with the dconf folder it belongs to, for example:

```ini
# dconf path: /org/gnome/shell/extensions/dash-to-dock/
[/]
dash-max-icon-size=38
```

**Change a value now**, for example the dock icon size:

```bash
dconf write /org/gnome/shell/extensions/dash-to-dock/dash-max-icon-size 48
```

**Find which key a setting uses:** run `dconf watch /org/gnome/shell/extensions/` and change the setting in the extension's settings window. The key and its new value are printed.

**Read or reset an extension's settings:**

```bash
dconf dump  /org/gnome/shell/extensions/blur-my-shell/    # show all
dconf reset -f /org/gnome/shell/extensions/blur-my-shell/ # back to defaults
```

**Use `gsettings` with type checking.** User-installed extensions keep their schema in their own folder:

```bash
EXT=~/.local/share/gnome-shell/extensions/blur-my-shell@aunetx
gsettings --schemadir "$EXT/schemas" list-recursively org.gnome.shell.extensions.blur-my-shell
```

**Make a change permanent for the repo:** edit the matching file in `config/extension-settings/`, or change it live and run `mk export`. Then commit.

---

## Add or remove an extension

**Add:** install it with Extension Manager and enable it, tune its settings, then run `mk export`. It is added to `config/enabled-extensions.txt` together with its settings. Alternatively, add its UUID (shown in Extension Manager's details) as a new line in that file and run `mk sync`.

**Remove:** delete its line from `config/enabled-extensions.txt` and its file from `config/extension-settings/`, then switch it off in Extension Manager. `mk sync` never disables extensions, so turning one off is up to you.

**Useful commands:**

```bash
gnome-extensions list --enabled          # what's on
gnome-extensions info <uuid>             # version, state, location
gnome-extensions prefs <uuid>            # open its settings window
gnome-extensions disable <uuid>          # switch one off
```

---

## Other installed extensions

Not part of MK's seven: a fresh install switches every other extension off, and an update leaves whatever you turned on alone. `mk export` saves only the seven.

| Extension | What it does |
| :--- | :--- |
| Burn My Windows | Animated window open and close effects |
| Compiz Windows Effect | Wobbly windows |
| Just Perfection | Hide or resize parts of the GNOME interface |
| Quick Settings Tweaks | Extra quick-settings controls (GNOME 48 only; doesn't load on GNOME 50) |
| Screenshot OCR | Superseded by Text Extractor (doesn't load on GNOME 50) |
