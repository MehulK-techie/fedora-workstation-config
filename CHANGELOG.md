# Changelog

## Unreleased (branch `feat/shell-engine` to `main`)

### The island, by keyboard, with your own actions
- **Super+I opens the island with the keyboard in it, and closes it.** Tab goes from the dial to the player, the actions and the header; arrows move, or turn the dial (with Shift, 1 % at a time); Enter presses; 1 to 4 choose what the dial turns; [ and ] change the tab; Esc gives the keyboard back to your window.
- **Six quick actions of your choice, in sets.** Work, Study, Chill and Custom to start with; the pill in the header, T, or Super+Alt+I goes to the next. MK Settings › Island adds, swaps, orders and removes them: fifteen to pick from, or a command of your own.
- **It opens and closes in one smooth movement** (180 and 130 ms, only the graphics card's work) and turns round halfway if you press the key again.

### Clipboard, for a pile of screenshots
- **Shift+Enter pastes and keeps Super+V open**, on the next entry: press it ten times and ten screenshots go into your document. What you pasted is marked.
- **Screenshots have a grid**, three to a row, sharper than before; arrows move in it, Space shows one as large as the screen allows, arrows go on to the next.
- **Clearing up is instant:** Delete goes on to the next entry, with Undo (Ctrl+Z) for 5 seconds; Ctrl+Shift+D removes every pasted screenshot you haven't pinned; Alt+A removes each one as you paste it (off by default).
- **Editing a text works again.** On GNOME 51 the pencil hid the list and showed nothing. E opens it, Ctrl+Enter saves.

### Super+/, calmer
- **It opens on fifteen keys**, not on every one there is. Tabs have the rest (Island & Media, Windows & Workspaces, Screenshots & Clipboard, Apps, All), Tab goes through them, and typing searches all of them at once.
- **Change a key in its row:** click it (or Enter), press the new keys. It says when another action has them, and keeps your change through every sync. "More…" opens the Shortcuts window, which has the same tabs.
- **Nothing dead is listed:** keys of modules and extensions that are off, and of programs that aren't installed, are left out.

### Touchpad gestures of your own
- **3 and 4 fingers do what you choose.** Four swipes and a pinch each way, for either number of fingers, with nineteen actions, a shortcut or a command of your own: MK Settings › Touchpad Gestures. Presets for MK, Windows 11 and macOS; sensitivity and direction too.
- **The Overview and desktops still follow your fingers**, because those swipes stay GNOME's own.
- **One extension less.** Touchpad Gesture Customization is switched off once, by the next sync. The default gestures are the ones MK had set up in it, except: 3 fingers down shows the desktop, 4 fingers down minimizes.

### One lock screen, Sonoma's
- **The other layouts are gone** (Sequoia, Cyberpunk, Corner HUD, Glass Card and two more, and their typefaces). An older choice becomes Sonoma's by itself.
- **MK Settings › Lock Screen** has everything about it beside a live preview: a live video or a still picture, or the same as the desktop; blur, dimming, vignette; the clock's typeface, weight, size, place, hours and date; your picture; the unlock and its length, which the preview plays.
- **The video no longer runs behind a dark screen.** Its player is closed as the screen goes off and before the computer sleeps (sleep waits for it), and starts again where it was once the screen is back. Before, it was only paused and kept its hold on the graphics card. "Pause on Sleep" is gone, since it always does.
- **The password field is a clear glass pill**, and the line about a fingerprint or face shows only on a computer that has one set up.

### Why it didn't wake up, in `mk doctor`
- **Power & Wake Health** (alone: `mk doctor power`): Secure Boot and whether the kernel lets you hibernate, the sleep mode, swap, the swap file's SELinux label and `resume_offset=`, NVIDIA's sleep services and video memory setting, and what went wrong with sleep the last time the computer was on. It only reads.
- `scripts/setup-hibernate.sh` with no arguments now only checks. `--dry-run` lists every step, `sudo … --apply` does them and prints how to undo them. It stops before changing anything while Secure Boot keeps the kernel from hibernating. `sync.sh` never runs it.

### Photo Booth and MK Notes
- **Photo Booth is simpler and faster.** One photo or a 4-photo strip, Auto (2 or 3 s apart) or Pose (each shot when you press), with a countdown ring, Retake Last and Retake All. Five frames, twelve looks, caption and date only if you ask. The face effects, the badges and the footer on saved pictures are gone. The preview works from a small copy on its own threads; only the shot itself is full size.
- **Pictures in a note never land on each other.** Trailing empty lines were cut off when a note was saved, and every picture anchored to them fell onto the last line. Each picture now keeps its own place and page, is drawn smaller rather than cut off in a narrow window, and exports to the same PDF page. Notes saved before are repaired as they open. A selected picture moves with the arrow keys and goes with Delete.

### GNOME, polished for every day
- **One island.** Click anywhere on the centre capsule and it opens with three tabs: Island (dial, player, six buttons), Calendar (month and that day's tasks) and Notifications (with recent copies). Nothing overlaps, and what Quick Settings already has isn't repeated. Covers and titles slide and fade as the song changes.
- **Quick Settings reads at a glance:** matte dark tiles when off, solid with white text when on. Night Light's warmth moved into its own menu; the loose slider is gone.
- **The wallpaper grid keeps its keys** (arrows, Enter, R, /, Esc), makes its small pictures in the background and no longer needs OpenCV. A shuffle never lands on the picture you have, and fades in over 240 ms.
- **A click on a key in Super+/ changes that key.** Rows of extensions that are off and programs that aren't installed are gone.
- **The window border is yours:** Off, Subtle hairline (the new default, 1 px), Soft accent or Glow, with colour, width and opacity, live, in MK Settings › Shell & Presets.
- **Super+Tab and Alt+Tab are one card:** dark, round, with a soft gliding pill.
- **The Overview is frosted glass:** search bar, folders, tiles, results, page arrows. It's a tint over the wallpaper that's blurred already, so it costs no blur.
- **Fewer hitches:** copied pictures, the clipboard list, cover art, thumbnails and the battery's state are read and written off the main thread. Windows open in 160 ms and close in 130.

### Faster, lighter, both desktops
- **MK Notes and Notes Studio no longer eat memory.** Notes Studio kept every pasted picture at full size, never let go of a note you had left, and wrote whole pictures and ink into each undo step (12 large pictures, five visits: over 1 GB). Pictures are now drawn from copies the size you see, off-screen ones and closed notes are released, and undo shares what didn't change and has a limit.
- **The Overview has no blur to work out.** The wallpaper is blurred once into a small picture when it changes (`overviewBlur.js`, `softBlur.js`), and the Overview only stretches it. The system monitor, the music bars and the battery pulse wait while the Overview is up.
- **The dock no longer stutters as the pointer sweeps over it.** A mouse can move a thousand times a second and each movement restarted every icon's spring; now it's once a frame, without the overshoot.

### The control card, on both desktops
- **Super+I, or a click on the time or the song, opens a card** under the centre capsule: a dial you drag, scroll or turn with the arrows (volume, brightness, the song, the power mode), a round player with its progress as a ring, a seek bar and the sound output, and eight switches that show what the system reports. The record turns only while a song plays and you can see it. A click on the date opens the calendar and notifications; one always closes the other.
- **Without opening it:** the wheel over the capsule is volume, with Shift brightness.
- **Settings moved from Super+I to Super+,** (a sync moves it for you, unless your own `shortcuts.conf` names it).
- **Super+Shift+W shuffles the wallpaper** and the Overview's blurred copy follows; Super+W still picks one.
- **Super+/ lists every key that works now**, in five groups, with the mouse, the touchpad and the keys inside the card and the clipboard. It's read from the settings as it opens, and marks a key that does two things. "Change…" opens the Shortcuts window.

### Clipboard, on both desktops
- **Every key it shows works, and only those are shown:** arrows, Enter, 1 to 9, P to pin, Delete or Backspace, Tab for the next tab, Esc, and typing searches. On GNOME Enter and the digits paste into the window you came from; on Hyprland they copy.
- **The wheel and two fingers scroll it**, also from the search box. Cards are one line tall, so a dozen fit. A picture's preview is loaded at the size you see, not at 4K.

### Fixed
- **The thin blue line under the top-left pill** (seen on Spotify) was the outline of the focused window, drawn around one that fills the screen without being maximized.

### Hyprland, as an everyday desktop
- **Noctalia is the shell** ([docs/HYPRLAND.md](docs/HYPRLAND.md)), from Fedora's own packages, with a thin MK layer: a matte palette, one settings file and one plugin. It replaces the Quickshell desktop MK drew itself; bar, tray, network, Bluetooth, notifications and password prompts are now upstream's. Waybar and swaync stay only as the fallback after three quick crashes.
- **Every app opens as wide as the screen**, on a strip you glide along (Super+← / →, three fingers, Super+wheel). Super+Z splits the screen when you ask.
- **Screenshots can be pasted at once.** The picture is on the clipboard before it's compressed: about 70 ms instead of 775 at 2560x1600 on a test machine.
- **Super+W is a strip of wallpapers**, Super a live Overview with search, Super+Tab shows previews.
- **It keeps going.** Only one shell runs; a crashed one starts again. The lock screen (hyprlock) is a separate program that a shell restart can't open.
- **Keys:** Super+L locks, so there are no H/J/K/L focus keys (arrows do that); Ctrl+Alt+arrows stay free for Zen Browser.
- `scripts/sync-hyprland.sh` (`just hypr-sync`) installs it without touching GNOME and removes the old shell's files; `mk-hypr-doctor` (`just hypr-doctor`) says what is wrong and how to fix it. CI checks the packages, the config with the real Hyprland, and every panel on Fedora 45.

### Clipboard, Super+Tab, Overview, island, notes, keys
- **The Clipboard Deck and the calendar's Recent Clipboard take clicks.** The deck stopped the press on its way to its own cards, so only the keyboard worked; one damaged history entry also kept it from opening at all. `Super+V` now closes the deck too, and works while a top-bar menu is open. A pick copies, highlights, closes, gives the window its focus back and says "Copied". The calendar's shelf has four equal tiles with whole pictures. The wallpaper grid and Alt+Tab had the same dead clicks.
- **A folded stack of notifications** in the calendar no longer shows the text of the ones behind through the front one.
- **Super+Tab is one pane of glass** with 56 px icons and a single outline that glides. An app with several windows shows how many; Down (or a click on the number) opens live previews of them, Left and Right pick one, Enter or letting go of Super opens it, Up or Esc folds them away.
- **The Overview shows your wallpaper, blurred and dimmed** (`overviewBlur.js`), on every screen; it follows the wallpaper and the monitors, and is rebuilt after the graphics memory is lost in sleep.
- **The song is in the centre capsule** (`nowPlaying.js`): cover and title beside the time, Previous / Play / Next under the pointer, the full player on a click. It's no longer repeated on the right, and it goes at once when the player pauses or quits.
- **Notes Studio has its own launcher, icon and window name.** It called itself "MK Notes" and had no icon. Each app's menu says what the other is for, and `Super+N` always opens MK Notes.
- **One key, one action, checked on every sync:** "Tile right" held `Super+L` beside the lock, and "Tile left" shared `Super+H` with GNOME's Minimize (now `Super+Shift+H`). `mk doctor` and the Shortcuts window use the same check. A shortcut for a program MK doesn't install is off, not broken, and System Monitor opens whichever one you have.

### Stability and hardening pass
- **Changing the brightness no longer ends your session.** GNOME 49 changed the call that shows the brightness pop-up; MK's island handed the wrong thing to a label and GNOME Shell aborted. [docs/BRIGHTNESS.md](docs/BRIGHTNESS.md)
- **No emoji in labels:** the greeting, battery pill, `mk companion` list and exported attachment links use words (emoji stay where you pick them: the emoji board and Photo Booth).
- **Super+W opens the wallpaper grid again.** With the Sonoma suite on (the default), the engine mistook the grid for its live wallpaper and shut it down right after login.
- **Super+L locks the screen again.** "Tile right" had been put on the same key; it keeps Super+Right.
- **`sync.sh` adds to your extensions.** A fresh install (or `--reset-defaults`) used to switch off every extension that wasn't MK's. Now only the five that fight MK's own dock, blur and gestures go off. A setting your GNOME doesn't have is named and skipped, it no longer stops the sync; open MK windows that still run old code are named at the end.
- **Shell:** no Overview at login, also when the engine loads late; the dock is in place from its first frame; the top bar's left side never shifts; signals, timers and actors are all released when an extension goes off or the screen locks; a brightness slider without a backlight behind it is hidden.
- **Clipboard:** the first Super+V is as quick as the rest, no button text is cut off, and one huge copy is kept once.
- **MK Notes and Notes Studio:** pasting, moving, resizing and turning pictures no longer freezes, jumps or clips; saves are whole or not at all; a note's page layout follows it when it's renamed, trashed or restored. The accent colour of the Sepia and Daylight themes is darker, so links and labels are readable.
- **`mk doctor`** also checks sign-in files, SELinux, the firewall, the camera, the clipboard folder, tools older than the repo, and that MK's extensions list your GNOME version. `just doctor`, `just test`, `just security`.
- **Tests:** `verify.sh --gui` (the apps in real windows), `--shell` (both extensions in a private GNOME Shell, and `sync.sh` twice in a throwaway home); CI runs them in a Fedora 45 container.
- **Files moved:** `sync-shortcuts.sh` to `scripts/`; `docs/AI_PROMPT_TEMPLATE.md` and `docs/AUDIT-F45.md` to `docs/archive/`; the workflow `shellcheck.yml` is now `ci.yml`. New: `docs/SECURITY.md`, `DUAL-BOOT.md`, `TROUBLESHOOTING.md`, `REGRESSION-CHECKLIST.md`.
- **Photo Booth:** **Copy works** (it called a function GTK doesn't offer to Python, so it never copied anything). **Auto** keeps the 4-Cut Strip and upright photos whole instead of cropping them to a square. Leaving for the photo page from the grid no longer leaves the grid frozen after Retake. A camera without 1280 x 720 Motion-JPEG is tried in its other formats, never stretched. The countdown stops with Escape, a closed window or a lost camera. Saving is off the window's thread, whole or not at all, never over another photo, and a failed save keeps the photo on screen; Escape offers a way back to it. Save, Copy and Retake stay in view; Space takes the photo from the moment it opens.
- **`mk security` never calls an unfinished virus scan clean.** Missing signatures, a scanner that didn't start or a time limit used to read as "no threats"; now it says how many files ClamAV really looked at. Cancelling ends ClamAV itself, not just its parent. A virus scan alone gives no score. The LLMNR and open-ports findings show with their fixes in the terminal and in MK Control Center.
- **`mk security fix selinux`** on a computer where SELinux was off relabels at the next start before enforcing (enforcing at once can stop it from starting); `/etc/selinux/config` is backed up; `fix autoupdates` says how to undo it; `fix permissions` changes your files as you, not as root.
- **PAM edits go through one file, `core/pam.sh`:** backed up, built beside the original, checked, swapped in whole; Howdy 2's `pam_python.so` lines are cleaned up too. The last auth line is never removed.
- **The unlock window doesn't freeze** while it checks a folder's or app's own password (about 3 s, on purpose).
- **`setup.sh`:** `--check` (same as `--dry-run`) and `--snapshot` (a Snapper snapshot of `/` first; nothing changes if it fails). `dnf.conf` is written whole or not at all.

### Round 5
- **Greeting cache bug:** a greeting Piper failed on was spoken by espeak-ng but cached under *Piper's* key, so every later login replayed the robotic clip. Cache keys now hold the renderer, model and a code version (`v3-jsonfix1`); an espeak fallback is stored under its own key; install clears the cache; `mk-voice clear-cache`. Each greeting logs `renderer=… model=… wav=…` (journal) and `~/.cache/mk-workstation/voice/last-render.json`. Playback waits for a PipeWire sink and retries once.
- **Task pill** (`1 Left`): natural width, no ellipsis, no clipping margin.
- **Island:** the clock and dot fade out (80 ms) while it is out; the expanded pill is opaque 0.94.
- **Login:** the Overview is closed once at session start (`startupDesktop.js`); dock names never show over the Overview.
- **Snap layouts:** tiles and the preview are computed inside the work area and below the top bar; an app that won't shrink is moved wholly on-screen.
- **Super+D** is set on every sync and freed from any other action; `mk doctor` checks it. Super+Z card gets a thin accent border.
- Not done: Super+Up/Down height-split toggling in stacked layouts (Up/Down stay GNOME's maximize/restore).

### Stabilization pass (round 4)
- **Screenshots:** one notification at most, transient, closed after 3 s; the island flash is the confirmation. Delete confirms via the island, not a stacked notification.
- **Island:** a status dot beside the time (dim; amber with Do Not Disturb). OSD updates (brightness, volume) are coalesced to one repaint per 40 ms with a trailing final value; `no-osd-hook` still switches the hook off.
- **Overview:** `overviewStrip.js` keeps the workspace thumbnail strip visible with one or two desktops (an override on the one thumbnails-box instance, restored on destroy); drag-and-drop is GNOME's own.
- **Tint and frost live:** the capsules' inline style outranked the tint stylesheet, so tint never showed. The bar now builds its glass from `panel-tint-*` itself and rebuilds on `panel-tint-*` / `panel-blur-enabled`; Frosted Glass turns the native blur on or off whatever the preset's `blur` says.
- **Gestures:** `./sync.sh --gestures windows`; Gesturify is kept off (it fights Touchpad Gesture Customization).
- `grep -rn GrabState extensions/` is empty.

### Live-desktop fixes (round 3)
- **Super+V:** `Clutter.GrabState` does not exist on GNOME 51.2 (`GrabState is undefined` in `_showUnsafe`): the grab check uses the numeric seat-state bits, in the Clipboard Deck and in `modal.js`.
- **Shutdown errors:** the microphone toggle, preset button and dock tooltip are destroyed idempotently and never queried off the stage.
- **Updates now show:** `sync.sh` prints a LOG OUT AND BACK IN notice when the installed extension code is newer than the running shell (Wayland cannot reload it); `mk doctor` checks the same. New `--apply-preset NAME` and `--reset-panel`. Alt+Tab all-workspaces, the notification-tray key and missing command shortcuts are re-asserted on every sync (before, an update never repaired them).
- **Keys:** Super+Left/Right tile (the schema was `org.gnome.mutter.keybindings`, so they were skipped); Super+1-5 go to a desktop, Super+Shift+1-5 move the window there, Super+Return opens a terminal (Super+Grave keeps the scratchpad). Dock apps 1-5 moved to Super+Ctrl+1-5; Super+Shift+3/4 no longer take screenshots.
- **Look:** capsules 0.88, one slate-indigo accent for Quick Settings, bar buttons, calendar chips and the Overview search and workspace strip; no Wallpaper Bg Play toggle while the live wallpaper is off.
- **Voice (fix):** the alan-medium JSON has five multi-codepoint diphthong keys that make the standalone Piper abort (exit -6, "Phonemes must be one codepoint"); install and every synthesis now drop them (original kept as `.orig`).
- **Voice:** Piper's real stderr is shown, the voice must be a British en_GB model, `mk-voice install` fails loudly, `mk-voice check|test`, and `mk doctor` runs a real synthesis.
- **Brightness:** `~/.config/mk-workstation/no-osd-hook` failsafe; see docs/BRIGHTNESS.md.

### GNOME 51 overhaul (shell engine)
- **Alt+Tab look:** obsidian glass card with 14/10 px radii, larger thumbnails (280 px), a soft accent ring (1 px, 55 %) that glides to the selection in 140 ms instead of jumping. Super+Tab already uses the same tokens.
- **`mk ram`:** memory snapshot, a reversible trim (masks per-user indexer/Evolution/gvfs-monitor services; `mk ram restore` undoes it) and `mk ram llm` prep notes. No root, no power or kernel changes.
- **One design system:** every floating surface shares `rgba(14, 15, 20, 0.80)` obsidian glass, a 1 px 10 % border and 14 / 10 px radii. The values live in `theme/tokens.json` ("shell"); `tests/test_shell_tokens.py` fails when `stylesheet.css` drifts. Dock defaults are now 14 px corners, 0.80 glass and 1.15x magnification (a dock style you saved keeps your values).
- **Top bar:** `top-bar-style` gains `minimal` (Ultra-Minimal: a slim, borderless bar) next to `islands` (Floating Islands) and `edge` (Streamlined Bar).
- **Gaps and keys:** tiled windows get `window-gap-inner` (8 px) and `window-gap-outer` (10 px); maximized windows never do. Super+H/J/K/L tile and maximize like the arrows; Super+Grave drops the scratchpad. **Moved:** Super+Grave no longer cycles windows of one app (Alt+Grave still does) and Spidey's key is Super+Shift+J, because J tiles now.
- **Super+O quick-action wheel** (`modules/radialWheel.js`): eight actions around the pointer, a needle that turns 120 ms (EASE_OUT_CUBIC), arrows / Tab / scroll / pointer, 60 ms key and 80 ms wheel throttles, a modal grab that is always released. There is no earlier radial widget in this repository's history (it was in Spidey's own repo), so the concept is new here.
- **Area snip** opens on the current monitor's own corner instead of the stage's 0, 0 (the `y = 0` jump).
- **sync.sh keeps Dash to Dock, Blur my Shell, Magic Lamp and Burn My Windows off on every run;** Blur my Shell leaves the curated set and its saved settings are gone (the engine's own blur does the glass).

- **Live-desktop follow-ups:** the eyedropper, wallpaper-grid and preset buttons leave the top bar (`top-bar-tools`, default off; the actions stay in the command palette, Super+W and MK Control Center). Alt+Tab (window grid) and Super+Tab (app switcher, 140 ms glide) are set apart on every sync. The full-width strip behind the capsules is gone by default (`panel-backdrop-mode` `none`; once per install the floating islands are restored). Print, Alt+Print and Super+Shift+S are set on every sync.

### Fixed
- **CI:** ShellCheck is clean again (SC2043 single-item loops in `setup.sh` and `sync.sh`; SC2015 `A && B || C` in `sync.sh`, `bin/mk`, `scripts/setup-system-optimizations.sh`).
- **Face unlock can't lock you out:** `setup-face-auth.sh` swaps a PAM file only once the new stack checks out (the old one plus exactly the face line); Howdy's line is `-auth sufficient pam_howdy.so`, so uninstalling Howdy leaves no faulty module behind.
- **Setup keeps going:** a Howdy COPR with no build for this Fedora is disabled again, and a dnf conflict in the package list is a warning, not an abort.
- **Super+Space finds apps:** the command palette lists installed apps (ranked like the overview's search) and starts them through GNOME's own launcher; it only knew open windows and actions before. Every launch in MK Shell Engine goes through one helper (`modules/launch.js`) with the shell's launch context.
- **Nothing runs after an extension stops:** pending clicks on the eyedropper and wallpaper buttons, the island's level fill, clipboard history's and the emoji board's paste timers are removed on disable (they could start the picker overlay or type Ctrl+V after locking). Keybindings are removed only if they were registered: no more "Trying to remove non-existent keybinding".
- **Dynamic Island:** an event without an icon no longer shows the previous one's.
- **MK Tour's cheat sheet** opened to a crash (`COMMANDS` was lost in the carousel rewrite).
- **MK Control Center** opens even when the system bus can't be reached; a missing `nmcli` no longer breaks the network row.
- **Photo Booth's standalone install** lists numpy.

### Added
- **Vault auto-lock:** `mk-lock watch` (the `mk-lock-watch` user service) closes the vault and every open locked folder before sleep (it holds a logind delay inhibitor until they're closed), when the screen locks, and after 15 idle minutes. It uses D-Bus signals only, with no polling. Set it under `vault.autoLock` in `config.json`. A folder whose files are still open stays open, and you get a notification.
- **MK Notes, rebuilt:** a three-pane GTK 4 / libadwaita app on plain Markdown files (libraries, list, editor). It has live Markdown styling, a "/" slash menu, Ctrl+K to jump to any note or command, lists that continue on Enter, Ctrl+Enter for checklists, code-block copy, word count, quick capture into `Inbox.md` (`--quick`), a 600 ms debounced autosave, a Trash with undo and restore, and export to Markdown, HTML or PDF. The vault is `config.json`'s `notes.vault`, else `~/Notes` if you have it, else `~/Documents/MK-Notes`. The earlier app is now **Notes Studio** (`mk-notes-studio`, `mk notes studio`) for ink, stickies, tables and the mind map, on the same files.
- **MK Control Center, reworked:** a split view with Dashboard (live CPU/GPU/memory, power mode with its LED colour, "Plugged In · Conservation"), Shell & Presets, Modules, Audio & DSP and System Health.
- **Zen Browser:** `browser/zen/sync-zen.sh` (Wayland overrides, default browser, uBlock Origin policy, profile prefs and Zen Mods) runs from `sync.sh` and `setup.sh`; Ctrl+Alt+Left/Right are left to Zen.
- **Lenovo Legion:** `scripts/setup-legion.sh` (`setup.sh --legion`, automatic on a Legion) and `mk legion`: brightness without sudo, external monitors over DDC/CI, power modes, battery conservation and charge limit, Fn Lock, the NVIDIA driver with VA-API and nvidia-powerd, `acpi_backlight` only when there's no backlight at all. MK Control Center has a **Hardware** page for the same.
- **`setup.sh --core --apps --shell --legion --dev --all`.**
- **`mk doctor`** checks the engine's modules and the Dynamic Island (new D-Bus `Status`), brightness, the NVIDIA driver, the Lenovo switches, app launchers, packages and Flatpaks; `--strict` for scripts.
- **CI** also runs ruff's error rules on the Python and a syntax check on every extension's JavaScript.

## 2.0.0 (unreleased, branch `fix/dbus-pam-dnf`)

### Added
- **Sound for Spotify and browsers:** they were silent while system sounds played. WirePlumber had pinned Spotify, Firefox, ZapZap, mpv and pw-play to Easy Effects' virtual sink, and Easy Effects (in its background mode) passed nothing on to the speakers. Now every app follows the current default output (`config/wireplumber/51-mk-follow-default.conf`, `node.stream.restore-target = false`). `mk-audio-init` (now in the repo, run at every login) restarts PipeWire, pipewire-pulse and WirePlumber only together, never WirePlumber alone; keeps a real output as the default (the built-in speakers if needed, never a dummy, HDMI port or Easy Effects); moves anything playing onto it; leaves your volume alone. `./scripts/setup-audio.sh` applies it once (it forgets the pinned outputs). The live wallpaper player never opens an audio stream at all.
- **WACK Sonoma Live Lockscreen:** one extension (`wack-sonoma-lockscreen@rinzler69-wastaken.github.com`) made from WACK Sonoma Lockscreen and Live Lock Screen: the Sonoma clock and date, the user pill and frosted password field, frosted notification cards, and a video, GIF or picture behind it all (mpv, hardware decoding, silent; paused while the screen is off or the computer sleeps). Its gear in Extension Manager opens four pages: Live Wallpaper & Media (the file, loop, dimming, blur when locked and while typing), Sonoma Clock & Typography (style, font, colours, offset), Animations & Unlock Behavior (Sonoma Slow-Stop & Dissolve, Cupertino Scale Zoom, Smooth Crossfade or None; duration; the lock animation, 1.04x to its size; blur on typing; pause on sleep), Notifications & User Pill (notifications, avatar, the fingerprint hint line, a greeting). It owns the lock screen; MK Shell Engine only pauses the desktop's video while locked. Under AGPL-3.0, with both upstream licences (see its NOTICE).
- **Live wallpaper on the lock screen:** `mk-live-wallpaper set-lockscreen FILE` (a video or a picture) plays behind the lock screen's clock, a little dimmed, above GNOME's blurred wallpaper; `set-desktop FILE` for the desktop (separately), `loop on|off` (the lock screen's video loops, or plays once and holds), `hwaccel vaapi|none`, `list`, `off [desktop|lockscreen|all]`; settings in `~/.config/mk/wallpaper.json`, followed as they change. When you unlock (fingerprint, face or password) its video slows to a stop and dissolves as the lock screen slides away; the desktop's video plays on. The player is now GStreamer straight onto a GL surface (VA-API decoding, gapless loops, still pictures too), controlled over its stdin. MK Shell Engine stays loaded on the lock screen for this alone: everything else of it stops as you lock and starts again as you unlock. (The `live-wallpaper` setting from v10 is replaced by the file.)
- **Floating glass menus:** the top bar's menus (Finder, Places, the app's, other extensions') float 8 px below the bar and at least 6 px from the screen's edge, Finder's and Places' centred under their button, frosted over what's behind, with rounded items and a faint hover.
- **Media:** after Next / Previous in a browser (Zen, Firefox, Chrome) the new song shows at once (it waited out the 4 s guard against hover previews); signal bursts are coalesced (40 ms). The song-changed pill never shows over a full-screen video. The record turns once every 3.2 s; on pause it coasts 45 degrees and stops, on play it spins back up in 0.45 s, and it turns upright when the player goes.
- **"All Done" doesn't linger:** tick off the last task and the pill reads All Done in green for 4.5 s, then fades out (400 ms) and leaves the bar; a new task brings it straight back at full strength. (It stayed for half an hour.)
- **Workspace dots that fit:** up to 4 desktops, 6 px dots 5 px apart and an 18 px pill for the current one; from 5 on, 5 px / 4 px / 16 px. All dots full size (the others faint), the pill gliding between them as you swipe. The slot fits the dots and eases (120 ms) only when desktops come or go, so switching never moves the bar.
- **Live wallpaper (desktop):** `mk-live-wallpaper set ~/Videos/clip.mp4` plays a video as the desktop background, looping and muted (`off` for the still wallpaper again). It's GNOME's own way (mpvpaper needs wlroots' layer-shell, which GNOME doesn't have): a small GTK player whose window MK Shell Engine turns into the desktop: below every window, on every workspace, never in Alt+Tab, the overview or the dock, clicks passing through to the desktop. Workspaces slide over it, so it never moves or turns blocky as you switch. Decoding uses the graphics card (VA-API) through GStreamer. It pauses under a full-screen window and on the lock screen, and the player is restarted if it stops (its log: ~/.cache/mk-live-wallpaper.log). For now: the primary monitor; the overview shows the still wallpaper; playing on the lock screen comes next.
- **Logo button, top left:** Fedora's emblem in monochrome with "Finder" beside it, flush to the corner, then Places, a divider, the workspace dots and the app. Its menu: About This System, System Settings, App Store, **Extensions**, Sleep, Restart, Shut Down, Lock Screen, Log Out. The logo can be Fedora's, the MK emblem, an apple, your distribution's own (os-release), your own image (`~` allowed), or none, at 12-22 px, and the label anything (MK, Workspace, your name) or nothing: `finder-logo-mode`, `finder-custom-logo-path`, `finder-icon-size`, `finder-show-label`, `finder-label-text`, `finder-show-button`, applied as you change them. Flush to the screen's corner, a faint glass hover. It steps aside while WACK Shell shows its own logo.
- **Workspace dots:** a fixed 64 px slot (nothing moves while you swipe between desktops); 6 px faint dots, the current desktop a pill in your accent colour that grows and shrinks as you switch.
- **Task pill opens again:** on GNOME 51 a click on it did nothing (it listened for a mouse event GNOME no longer sends its buttons). It's a proper panel button now: click for today's tasks in time order ("in 25m", "at 23:00"), then later ones and the rest; tick one and it's struck through, fades and the count drops. Right-click or "Hide this pill" hides it.
- **Calendar, the day's tasks:** under the time chips, the chosen day's tasks as cards (time, title, countdown, Done), "No tasks scheduled for this day" when there are none. Click a card for its notes, the day and when it was added, and Edit Time (type "in 30m", "18:00", "7pm"), Delete, Complete.
- **No GLib warnings at login:** mk-indicator removed three already-finished timers 30 s after every login.
- **Area screenshots at 125 % scaling:** the box you drew landed at the screen's top or left edge on a laptop with fractional scaling. MK's "fresh box" trick parked the old selection off-screen, which broke GNOME's area selector at fractional scales; the blank box now stays on screen (1 x 1 in the corner, handles hidden until you drag). Checked with a real pointer drag at 1.25x and 1x.
- **WACK Shell on GNOME 51:** no more "Unsupported" in Extension Manager (sync adds the running GNOME version to WACK Shell's and its lock-screen clock's metadata, and compiles their schemas); both run on GNOME 51. WACK's logo is the MK emblem with its MK label (only while you haven't picked another). The left island keeps its order whatever turns on later: emblem, Places, divider, workspace dots (WACK's own button when it's on), the app.
- **Face ID in Control Center without Howdy:** Add Face ID, Full face setup, Test Face ID, List and Delete use MK's own engine on Fedora 45 (set up once with `mk face`, which runs scripts/setup-face-auth.sh); no more "Face unlock needs Howdy".
- **Area screenshots work again (Super+Shift+S, Shift+Print):** on GNOME 51 the screenshot tool drags its box with a pan gesture, and the snip module was looking for a field that no longer exists. No drag ever counted, so nothing was taken when you let go, and the Capture button stayed blocked: area shots failed altogether. Fixed; let go and it's saved and copied. Print / Super+Print still take the whole screen at once.
- **Quick Settings:** a **Microphone** toggle (mutes the default input; the icon and "Muted" follow Settings), and the grid in pairs: Wi-Fi, Bluetooth / Power Mode, Night Light / Do Not Disturb, Airplane Mode / Microphone, Caffeine. Volume and brightness are matching 16 px pills filled in frosted white (no red, even above 100 %). The gear opens Settings' overview (the battery pill beside it opens Power, as GNOME has it). The calendar's own Do Not Disturb switch is gone again.
- **Dock:** a continuous bell under the pointer: 1.32x and a 12 px lift right under it, easing off to nothing 120 px away; Show Apps never grows. Obsidian glass (0.58) with a bright top edge.
- **Top bar:** Places is back (its extension was switched off); the left island is tighter.
- **Reminders ring:** the alarm-clock chime plays as the reminder appears (Done / Snooze / Open as before), and they're checked every 30 seconds.
- **Photo Booth:** real warps (fish-eye bulge, pinch, twirl, stretch & squeeze, kaleidoscope); looks as a strip of live thumbnails in Distort / Fun, Vintage Film and Artistic; **Open Photo** decorates any picture from disk, with a Look menu on the decorate page; an **Emoji** tab (Faces, Gestures, Reactions, Symbols); a turned emoji keeps its corners (it used to be clipped); text, stamps and emoji can sit on the frame's border and chin; frames Polaroid Classic 600, Polaroid Wide / Instax Wide and Studio matte join the 35mm strip; light leaks are layered film light (warm amber streak, 35mm red edge burn, prism flare, anamorphic streak) with fine grain; a **Workstation plate** reads "MK WORKSTATION" (your computer's name) in an off-register red and cyan.
- **Face unlock on Fedora 45:** `scripts/setup-face-auth.sh` (sudo) sets up MK's own face check (OpenCV YuNet + SFace, models SHA-256 pinned) for MK's apps, and, if you say yes, for `sudo` and the lock screen; `mk-face-auth --enroll / --verify / --status`. See docs/FACE-UNLOCK.md for what a webcam can and can't tell.
- **Calendar, cleaner:** the month is plain numbers (no discs on the days), a soft round hover, today and the day you pick filled in your accent. World Clocks and Weather only show once you've set a place up. **Do Not Disturb** is back under the notifications, beside Clear. Notification cards (and GNOME's media player card at the top of the list: art, title, artist, previous / play / next, only while something plays) match the calendar's.
- **Calendar, agenda:** under the time chips, your next three reminders, each with a countdown ("in 14m", "at 18:30") and **Done**. Enter reads a time out of what you typed: "Review code in 25m", "Call Sam in 2h", "Standup @ 11:30", "Dinner at 7pm". **Super+Alt+A** opens the calendar with the box ready (Super+A stays the app grid).
- **Screenshot notification:** Annotate (Swappy or Satty when installed; otherwise Open), **OCR Text** (Tesseract reads the screenshot and the text goes to the clipboard: "Text copied to clipboard"), Open Folder.
- **Top bar:** the app pill fits its name again (up to 240 px, then "…"; 3 / 12 px padding); only the name crossfades, nothing animates its size.
- **Dock:** Show Apps never grows or lifts under the pointer; the app icons still do.
- **Audio:** `scripts/repair-audio.sh` (no sudo) restarts PipeWire, pipewire-pulse and WirePlumber and unmutes the output (`--check` reports, `--force` restarts even when running). `sync.sh` runs it only when one of them is down, so a sync never cuts sound or unmutes what you muted.
- **Terminal:** `alert-when-done CMD` runs CMD and, when it took 15 s or more, a notification says it finished (with its exit code). Installed by `sync.sh` (`config/bashrc_mk.sh`, one source line in `~/.bashrc`).
- **Snap Assist (Super+Z):** after you pick a layout, your other windows go straight into its other parts when they fit (two windows and a 50 / 50 split). With more windows than empty parts, each empty part shows a frosted picker over it: live thumbnails of the windows left, with their app icons and numbers; 1-9 or a click puts one there, Esc stops (what's placed stays).
- **Super+Left / Right swap:** with two windows side by side, Super+Right on the left one (or Super+Left on the right one) swaps them in a 120 ms glide. Otherwise the keys snap a window to that half, with the same gaps as Super+Z, and again puts it back where it was.
- **Top bar, steady:** the left island reads MK emblem, Places, divider, the workspace dots, the app. The dots sit in a fixed 58 px anchor, so swiping between workspaces never moves the bar; the app pill has a fixed width again (150 px, longer names cut short) and only its name crossfades (120 ms), since a width animation under the blurred island re-rendered the glass every frame.
- **Island glass, exact:** the glass behind an island could stay a few pixels wider than the island (a lighter sliver at its end) after the bar re-laid itself out; it now follows the island's actual size.
- **Battery in four tiers:** charging green, above 50 % soft white, 20-50 % amber, under 20 % red with a slowly pulsing border.
- **Quick Settings:** opening it again while it's still closing no longer leaves a blank, see-through panel. **Super+Tab:** the highlight glides between cards in 90 ms (ease-out cubic) with Tab or the arrows.
- **MK Notes:** Insert Table makes a 2 x 2 (Column 1, Column 2); **+ Row** and **+ Column** on the table's bar. Sticky Note is in the Insert toolbar too, and a sticky note resizes from either bottom corner.
- **Windows, snappier:** closing no longer lifts first: a window shrinks to 0.94x, glides 12 px down and dissolves in 130 ms; opening grows from 0.94x around its centre in 170 ms (fading in over the first 100 ms), with no rubber band. Minimize and restore glide to and from the dock icon in 210 ms.
- **Dock styles:** `dock-style` picks the look: obsidian-glass (the default, dark smoke), cupertino-frost (bright diffused glass), spider-glow (a dark core with a red laser edge) or minimal-flat (a solid dark shelf, no border or blur).
- **Quick Settings tiles:** at rest faint glass (12 px corners); on, translucent glass in your accent colour with a fine accent border and a glow inside the tile's own edge (an outer glow spilled into the panel before).
- **Top bar:** the app pill glides in 140 ms and stops at 170 px.
- **Calendar:** the chips are 15m, 1h, Tonight 8 PM and Tomorrow 9 AM, on two rows.
- **MK Notes, sticky notes:** a tool of their own (Sticky Note, next to Ink / Type / Insert). They live on the desk around the page, so you can drag one out into the dark margin beside it (a narrower window keeps it in reach); drag by the ⠿ header (a click still edits the title), resize by the corner grip, and the note grows as you write. Papers: Canary Yellow, Mint Green, Sky Blue, Rose Pink, Lavender. New ones are called Quick Note.
- **MK Notes, no more jumping:** clicking out of a table (or into a sticky note) scrolled the page: GTK scrolled to whatever took the focus. The page now moves only with the caret while you type, or when you scroll. The cell you're typing in has an accent ring.
- **Dock, Mac-style:** a lighter frosted shelf lit along its top edge, with a deeper soft shadow and rounder corners (22 px); a small dot under each running app (two for several windows; your accent colour for the app you're using) that pops in, in place of the bars; a tooltip pill that fades in.
- **Top bar:** the square file-manager icon between the MK emblem and the app is gone; the left island reads MK emblem, divider, the app (or "WS 2" with a desktop glyph), the workspace dots, Places, 4 px from the screen's edges. The app pill sizes itself to the name (56 to 190 px, longer names cut short by "…") and glides to the new width in 160 ms as the name crossfades in (140 ms).
- **Battery capsule:** green while charging, red under 20 % on battery, plain otherwise (read from GNOME's own battery reading, no polling).
- **Task pill:** each row of the preview has a round checkmark: tap it and the task is struck through, fades away and is done. Ticking off the last one turns the pill into a green **All Done** for half an hour; then it leaves the bar.
- **Calendar:** 1 px light border, 18 px corners and a deep shadow on the glass (blur 48 / 0.58); the selected day gets a ring in your accent colour; the card reads **Add to Agenda** with chips **+30m**, **Tonight 8 PM**, **Tomorrow 9 AM** (they were missing until you picked a day); notification cards are faint glass with a border, and **Clear** is a pill that turns red under the pointer.
- **Quick Settings, redesigned:** quiet frosted glass where every colour stays inside its tile. The outer accent glow is gone (it bled past the tiles into the panel); a toggle that's on gets a soft accent tint, a hairline accent border, its icon lit in the accent and a thin accent line along the bottom, and a toggle with a menu is one tile with its arrow, not two blocks. Slim sliders filled in the accent, quiet round buttons along the top.
- **Battery back in the top bar:** hiding the battery reading in Quick Settings also hid the top bar's battery icon (GNOME 51 shows it only while that tile is there); the battery stays in both now.
- **Task pill preview:** every open task, not only those with a reminder: scheduled ones first (soonest on top, with a countdown), then the rest, pinned first. Each opens to its date (or "No date" and when it was added), Mark Done, Snooze when it has a time, and Open in Companion.
- **Top bar:** the app pill has a fixed size (a 160 px name, cut short with "…", and an 18 px icon slot), so going from "WS 2" to "Visual Studio Code" no longer makes the left island grow and shrink and push its neighbours about; the new name crossfades in place (140 ms).
- **Agenda:** each reminder opens in place: when exactly (and whether it repeats), **Mark Done**, **Snooze 15 min**, Open in Companion.
- **MK Notes, tables in the text again (Google Docs style):** a table is part of the text, on its own line, so typing above it pushes it down and nothing you type can run under it (since tables were made free-floating, text passed beneath them). ⠿ Move table moves it by line: let go on the line it should come before. A table's place is saved as its position in the text; notes with floating tables from before move each onto the line it was over, once, when opened. Deleting a table takes its line with it; Esc puts the cursor on the line below it.
- **Lock screen and screensaver, Night Watch:** the searchlight's beam ran off the top of the screen, and the signal it projects with it, so the sky had a beam and no signal. The beam now ends at the clouds, and there the **MK bat-signal** shows: a bright amber oval with a soft haze, the bat cut out of the light in it and a small MK under the bat, readable through the rain.
- **MK Notes:** a **rotation knob** above the selection's top edge (a round handle on a short stalk, with a turning arrow): drag it to turn the selected ink and shapes freely around their centre, Shift for 15 degree steps. Tools have icons of their own (`assets/icons/symbolic`): an eraser for the Stroke Eraser (it had a "clear" broom), and distinct glyphs for Shapes, Insert Table (a 3 x 3 grid) and the Laser Pointer (a wand with a spark). Zoom is in one place: the floating pill at the page's bottom right (- 100% + | Page 1 of 1); the second set in the status bar is gone.
- **Top bar, left:** flush to the corner (2 px): WACK Shell's menu or Finder, Places, the workspace dots, a divider, then the app; the MK emblem stays where mk-indicator puts it. The right island's icons get even spacing.
- **Quick Settings:** the 2 x 3 is Wi-Fi, Bluetooth, Power Mode, Night Light, Do Not Disturb, Airplane Mode (Screenshot and Screen Record are back on their keys only). Toggles are glass now: dim at rest, and when on a translucent accent glow with a soft gradient and a fine border instead of a solid block.
- **Super+Tab:** **P** pulls the picked window onto this desktop and switches to it; **S** (or Shift+Right) sends it to the next desktop without leaving the switcher. **Super+Shift+Left / Right** move the focused window to the next desktop and follow it (moving to the other screen is Super+Shift+Ctrl+Left / Right now).
- **Calendar:** pick any day (today or later) and a card under the month schedules a reminder: type it, then a time chip (today: 15m, 1h, Tonight 8 PM, Tomorrow 9 AM; a later day: 9 AM, Noon, 6 PM) or Enter. It goes straight into the Companion's tasks, so the agenda and the reminder pick it up.
- **Reminders:** the notification has **Done** (ticks the task), **Snooze 15 min** and Open, and stays until you answer it (`mk-reminders done ID`).
- **Window spring:** opening from 0.92x to about 1.03x over 200 ms, closing in 160 ms.
- **Calendar and reminders:** the clock's menu is glass now (frosted over whatever is behind, translucent cards, today in your accent), and choosing a day ahead shows **Remind me on Mon 9 Nov**, which opens the Companion ready to take a reminder for that day (9:00; `mk-companion remind YYYY-MM-DD`). The task pill drops its emoji for a checklist icon and a calendar glyph ("3 Left", "2"); a click opens the **agenda**: every reminder ahead in time order with a countdown ("Overdue", "in 25 mins", "in 2 hours", "Tomorrow 9:00 AM"), and Open Tasks. Reminder notifications say "Reminder:" instead of an alarm-clock emoji.
- **Companion, setting a reminder:** one-tap pills (+15m, +30m, +1h, Tonight 8 PM, Tomorrow 9 AM) and one box for any time ("5:30", "6pm", "45m", "2h", "tomorrow 10am", with a hint when it can't read it), in place of the hour and minute counters.
- **Your extension switches stay yours:** `sync.sh` used to re-enable everything on its list and switch Dash to Dock, Blur my Shell and Magic Lamp off on every run. Now it enables an extension only the first time it sets it up, and switches a replaced one off once; what you change in Extension Manager afterwards is kept (`~/.config/mk-workstation/extensions-applied` lists what it has done; an existing install takes today's switches as yours).
- **WACK lock-screen clock on GNOME 51:** it failed with "No property vertical" (GNOME 51 removed St.BoxLayout's `vertical`); `sync.sh` now switches its four boxes to `orientation` in the installed copy, again after any update brings the old code back.
- **Top bar:** glass stays glass with a maximized window (no black strip; 0.58 tint, blur 38 / 0.65). Left island: MK emblem, divider, WACK Shell's menu (when on), the app (or "WS 1" with a dot on an empty desktop), the workspace dots, Finder, Places. The app menu: About (its page in Software), New Window, Preferences (Ctrl+, to the app), a Window submenu (Split Left / Right, Center Stage, Pin on Top), Hide, Quit, and **Force Quit…** in red, which asks first, then ends the app's processes at once (never GNOME Shell).
- **Dock:** focused magnification instead of the wave: the icon under the pointer 1.32x with a 12 px lift, its neighbours 1.08x, the rest unchanged, each gliding in 120 ms; frosted obsidian glass with a soft shadow. The right-click menu actually opens now (GNOME won't open an empty menu, and it was filled only once open): New Window, Keep in / Remove from Dock, Quit, Force Quit….
- **Quick Settings:** Screenshot and Screen Record tiles (GNOME's screenshot tool, set to a picture or to recording), making the grid 2 x 4.
- **Windows open and close with a little spring** (`modules/windowAnimations.js`): opening rises from 0.90x past its size to about 1.03x and settles (210 ms); closing lifts a touch and sinks toward the dock as it fades (170 ms). Handed back to GNOME exactly once, GNOME's own animation for what it doesn't fit; stands aside while Burn My Windows is on.
- **`mk security`, stronger:** two new checks with fixes. *firewall-ports*: Fedora Workstation's firewall zone lets in every port above 1024 from the network; `mk security fix firewall-ports` closes that range and keeps only mDNS (printers, devices), DHCPv6 and MK Notes' phone sync (8765/tcp), printing how to undo. *llmnr*: systemd-resolved answers LLMNR lookups, which anyone on shared Wi-Fi can spoof; `mk security fix llmnr` turns it off (mDNS still finds devices at home). `sync.sh` also keeps extension managers out of the dock.
- **Welcome voice on Fedora 45:** the greeting played without sound. Its natural voice (Piper) lives in a Python environment built for Python 3.14; Fedora 45 moved to 3.15 and the environment no longer finds its own packages. A stale environment now counts as not installed (the espeak-ng voice speaks instead), a failing render falls back to espeak-ng rather than silence, and `mk welcome voice install` rebuilds the environment in place; when pip can't install Piper for the running Python (Fedora 45's 3.15 has no onnxruntime yet), it fetches Piper's standalone Linux release (about 26 MB, no Python) instead.
- **`scripts/repair-biometrics.sh`** (sudo): checks fingerprint sign-in after an upgrade (authselect with-fingerprint, GDM's fingerprint service, fprintd not masked, your enrolled finger) and takes Howdy's PAM lines out of sudo / polkit when Howdy itself is gone (backups first, never over an existing one). GDM's own files are left alone.
- **Your accent, everywhere:** MK now follows the accent you pick in Settings > Appearance (`ACCENT=settings`, the new default; `mk accent settings`), changing the moment you do, and never overwrites it (`auto` still follows the wallpaper). The engine's dock, top bar and Quick Settings use GNOME's live accent instead of a fixed indigo, so nothing stays blue when you choose red.
- **Super+Tab:** compact cards without window pictures: the 56 px icon, the name in bold and a workspace pill ("WS 2 · 1 of 3"). The highlight glides 70 ms for one step; steps closer than 110 ms (Tab held, or tapped fast) snap straight to the card, so running through four apps never lags or queues animations.
- **Previous / Next track keys:** one press, one skip. GNOME's media keys repeated while held; the engine takes those two keys (`media-previous`, `media-next`), ignores key repeat and counts presses within 350 ms once, and sends the skip to the player over MPRIS (playerctl's daemon if it runs, else the one playing).
- **Minimize:** a glide instead of the mesh genie: the window slides and shrinks along an eased curve into its dock icon (240 ms), dissolving over the last 60 ms; restoring launches it back out (220 ms) with a 2 % overshoot. Only position, scale and opacity change (no polygon bending); the window is still handed back to GNOME exactly once whatever happens.
- **Top bar:** a maximized window turns the islands into one solid strip (no light through the gaps), glass again when it's not; the workspace dots sit at the very corner; Finder is an icon; the app pill is gone on an empty desktop; Night Light and Power Mode icons stay out of the bar (their toggles show them).
- **Quick Settings:** a 2 x 3 of what you use (Dark Style, Airplane Mode, the Welcome light and the header's battery reading are left out: `qs-hidden`); toggles that are on fill with your accent and glow; frosted glass over what's behind while it's open. It also prunes toggles that GNOME and other extensions add after startup (they used to slip back in).
- **Dock, livelier:** an app hops while it starts (until its window opens), and one that asks for your attention hops twice.
- **Face unlock on Fedora 45:** the upgrade removed Howdy (package, PAM module and face models) and moved GDM's login stack to `/usr/lib/pam.d`. `register-face.sh` now copies `gdm-password` into `/etc/pam.d` when it's only there (it used to skip it, so the login screen never got face unlock). docs/FACE-UNLOCK.md says what the upgrade changed and how to get it back once Howdy has a Fedora 45 build (none yet; `python3-dlib` is missing too).
- **Top bar, left island:** flush to the corner, in reach without aiming: the MK emblem, **Finder** (Home, Desktop, Downloads, Documents, Pictures, Projects, Recent, Trash), Places, the workspace dots, a divider, then the app you're in. With nothing focused the pill reads "Desktop · WS 2" instead of vanishing; switching crossfades (150 ms). Its menu: New Window, Split Left / Right, Center Stage, Pin on Top, Quit (splits let go of maximize first, as Super+Z does). It now also shows again after the overview closes (it waited for the wrong signal).
- **Top bar, right island:** a chevron folds apps' tray icons away, Bartender style (`tray-collapsed`, folded by default; it only appears when there are tray icons). **MK Pulse** replaces the dot: a small pill, "12% · 46°C", tinted green, amber or crimson (`COMPACT=pulse` in monitor.conf; `yes` for the dot alone). Its menu gained a bar for every core, the power mode (Saver / Balanced / Performance, over D-Bus) and a stop button on the busiest apps, which asks the app to quit (SIGTERM) and is only offered for your own programs, never the kernel's or the desktop's own (gnome-shell, PipeWire and the like).
- **Dock magnification, Mac style:** a smooth 130 px bell around the pointer instead of three fixed steps; the icon under it grows to 1.32x (`dock-hover-scale`, 1.00-1.50) and lifts 10 px, its neighbours less, and the row slides apart to make room (dividers too), so icons never overlap; it follows every pointer move and eases back in 150 ms. Fade timings are settings now (`dock-hide-ms` 480, `dock-reveal-ms` 360; 140 / 130 for a snappy dock); the bottom edge answers after 70 ms.
- **Super+Z, first time:** a maximized (or edge-snapped, or full-screen) window is let go and moved 45 ms later, then checked once more; on Wayland the app's "not maximized" answer arrived after the move and put its old size back, so a layout only took on the second press. The card now offers layouts for the windows on this desktop, likeliest first and already picked (Enter takes it): one window: Center Stage (80 %), Left / Right Half; two: 50 / 50, 70 / 30; three: 3-Column Studio, Main + 2 Stacked; four or more: 2 x 2.
- **Real glass at last.** The top-bar islands, the dock and the Super+Tab card were only ever tinted: Shell's BACKGROUND blur, which reads the screen behind an actor, left the wallpaper sharp under them (measured over a checkerboard wallpaper: as sharp inside an island as beside it). They now blur a copy of what's behind them, the way Blur my Shell does: the islands and dock a blurred copy of the wallpaper (all that's ever behind them), the Super+Tab card a live copy of the desktop and its windows. Each pane follows its island or the dock (position, slide, fade, overview, full screen) and is cut to its rounded corners. Islands: 0.34 tint, 0.16 / 0.28 borders, blur 36 / 0.68; the bar itself paints nothing; no drop shadow on the islands (it made GNOME paint them larger, and the corners no longer lined up: dark "ears" at the bottom corners).
- **GNOME 51 (Fedora 45):** both MK extensions load again. GNOME 51 removed `St.BoxLayout`'s `vertical` property (mk-indicator stopped at the system monitor; the clipboard deck, emoji board, Alt+Tab grid and media tile used it too) and `Shell.GLSLEffect` (the engine's rounded blur, which took the whole engine down when it loaded). Boxes use `orientation` now; the rounded blur is a `Clutter.ShaderEffect` with a Cogl snippet (GNOME 51) or `Shell.GLSLEffect` (48-50), made on first use so a future change can only square the corners; `St.ButtonMask.PRIMARY`. Both extensions declare GNOME 48-51.
- **Top bar autohide** (`autohide-top-bar`, off by default): while a window has focus the bar glides up and out (220 ms); the top edge, an empty desktop, the overview or an open menu bring it back (180 ms). While it's on, windows get the bar's strip (GNOME otherwise keeps it empty for the bar).
- **sync:** runs to the end on GNOME 51 (it stopped at `org.gnome.mutter experimental-features`, a key GNOME 51 removed now that fractional scaling is built in; it's only set where it exists). Blur my Shell and Magic Lamp are switched off like Dash to Dock (the engine's blur and genie replace them; Blur my Shell is left alone with the engine's `blur` key off).
- **Overview:** pressing Super no longer shows a dock along the bottom. It was GNOME's own overview dash (Dash to Dock used to replace it); with the engine's dock it's folded away (no height, so the desktops get the room) and comes back if the engine stops. The engine's dock fades out in the overview (260 ms) and back after (360 ms).
- **Dock:** autohide is a slow, soft fade: out over 480 ms (ease-in-out) while sinking 14 px, back over 360 ms; dividers are 1 x 24 px glass lines. **Genie:** 32 x 32 mesh, 280 ms, the window's top holds its width while the base sweeps into the icon. **Top bar:** clearer glass islands (0.42 tint, blur 32 / 0.62), a soft shadow, hover and active states.
- **Media tile:** a player left paused fades off the top bar after 20 s (it used to stay until the player quit, so a paused browser tab looked like something playing). **Open player** focuses the player's own window, found by its process, preferring the window titled with what's playing (the browser tab), instead of asking the player to raise itself (which Spotify and browsers often can't on Wayland). With no album art, a YouTube video's thumbnail is fetched from its page address, else the player's own icon stands in (no more empty disc, or the previous song's art).
- **System monitor:** one health dot, green under 40 % CPU and 55 °C, amber to 75, crimson above (the worse of the two), with a soft glow; hovering opens it into "40°C · 5%" (140 ms).
- **Clipboard history:** starred entries float to the top of All, Text and Images (unstarred, they drop back to their place in time); the switches are "Hide" (starred out of those tabs) and "Compact", so they're never cut short. Starred entries hidden by the old default show again once.
- **MK Notes:** the page follows the caret like Google Docs: while you type, the caret stays 160 px above the bottom edge (80 px below the top), gliding there in 120 ms; arrow keys and clicks scroll only when it leaves the view. Emoji are gone from the interface (Ink / Type / Insert have symbolic icons; the marker is highlighted letters; lock, notebook and status texts are plain); note text markers (checkboxes, the file chip) are unchanged, so existing notes read the same.
- **Dock:** `mk sync` no longer switches Dash to Dock back on: MK Shell Engine's dock replaces it, so sync switches it off (it stays installed; with the engine's `dock` key off, Dash to Dock is left alone).
- **MK Shell Engine, stage 3.** **Top bar** (`modules/panel.js`): three floating glass islands (GNOME's left, centre and right groups, each blurred and rounded; `top-bar-style` `edge` for one seamless bar), the focused app in its own colours with its name and a window menu (New Window, Snap Left / Right, Keep on Top, Quit), and a "Thu Nov 5 · 2:25 PM" clock. **Quick Settings** (`modules/controlCenter.js`): a bento grid, wider (no "Welcome l..."), dark rounded cards, indigo / cyan when on, thicker sliders; restyled only, GNOME's toggles stay. **Snip** (`modules/snip.js`): the area screenshot opens with no box from last time (GNOME only kept it in memory), Capture waits for a drag, and letting go of a new area saves and copies it at once (`snip-auto-capture`). **Dock:** 4 px above the edge, 4 x 8 px padding; it slides down and out (160 ms) for the overview and back (200 ms); the bottom edge never brings it up over a full-screen window, and going full screen hides it at once. **System monitor** (mk-indicator): two dots, load and heat, in place of "5% 40°C"; the numbers show on hover (`COMPACT=no` for the old look).
- **MK Shell Engine, stage 2.** The **dock** fades away when you press Super for the overview and comes back after (GNOME re-shows chrome it tracks, which had undone the dock's own hide; it now tracks a holder and the dock inside it is the engine's). Medium size by default: 40 px icons, 1.18x / 1.08x growth (`dock-hover-scale`), 5 x 8 px padding, 6 px above the edge; it steps down in 260 ms and back in 220 ms (ease-out cubic), and the bottom edge waits 150 ms before bringing it back. **Genie minimize** (`modules/magicLamp.js`): a 24 x 24 mesh pours the window into its dock icon (270 ms) and back (260 ms); GNOME's own minimize handlers are blocked while it runs and it completes every window exactly once, on errors, a window closing mid-way and GNOME's kill-window-effects too. **Super+Tab** (`modules/appSwitcher.js`): a frosted card of apps (56 px icons, desktop tag, live window picture); the highlight is one retargeted ease, and GNOME's thumbnail strip is never built, so holding Tab glides instead of stuttering; ` cycles the picked app's windows, Q closes and M minimizes the picked window without leaving.
- **MK Shell Engine** (`extensions/mk-shell-engine@mehulk`), a second MK extension that replaces third-party ones in stages. Now: the snap layouts (moved from mk-indicator, same keys), a glass dock (`modules/dock.js`: magnification, morphing window bars, scroll to cycle, intellihide, right-click menu) and native blur (`modules/blur.js`: GNOME's own GPU blur behind the top bar and the dock, rounded corners with a small shader, paused for full-screen windows). The dock and blur only start while Dash to Dock and Blur my Shell are off, so the two never double up; switching those off in Extension Manager hands over live. Still to come: genie minimize, the 3-capsule top bar, the bento Control Centre.
- **Shortcuts:** the tour has no hotkey any more (it was Super+Shift+/, the same key as the Shortcuts window's Super+/, one Shift apart); it's in the Control Center and the app grid, and still opens once after setup.
- **Snap layouts (Super+Z)** are MK's own now (mk-indicator `snapLayouts.js`), replacing Tiling Assistant's picker: a frosted card that's up in 90 ms with five layouts (50 / 50 Split, 3-Column Studio, Center Stage, 2 x 2 Grid, 70 / 30 Duo). Hovering or arrowing onto one outlines its parts on the desktop; 1-5, Enter or a click tiles the focused window into the main part and your other windows into the rest, each gliding there in 140 ms. **Super+Shift+Z** gathers an editor, a terminal and a localhost browser onto a fresh desktop, side by side. Both keys are in the Shortcuts window.
- **Media tile:** no more ghost song after Spotify quits. playerctl's daemon (playerctld) re-publishes the last active player under its own MPRIS name, and the tile counted it as a second player; answers from an earlier look could also arrive after a newer one and put a closed player's song back. playerctld is ignored now, late answers are dropped, and the tile looks again 0.6 s after any player quits.
- **Task badge:** "📋 3 Left · ⏰ 2" when some tasks are for today (the dot is gone). **Clipboard:** the history switch is now an explicit 👁 Hide pinned, on by default (`hide_pinned_in_stream` in view.json; the earlier setting carries over); pictures in Pinned are always 40 px rows.
- **Fingerprint:** `mk fingerprint` enrolls with a progress bar, `[██████░░░░] 60% (touch 6/10)`, using the touch count the reader reports to fprintd; a chime per good touch, a different one at the end, and plain advice when a touch doesn't count (off-centre, lift and press again). It checks for a reader first, and still falls back to sudo when the password prompt is refused. PAM stays with `scripts/fingerprint-pam.sh` (authselect).
- **Face unlock:** the three enrollment models are now eye level, screen glow (the room dark, the screen lighting your face) and a slight turn left and right, instead of normal, dim and bright light. Matching stays stricter than Howdy's default (certainty 2.6, dark_threshold 50).
- **Clipboard history:** All, Text and Images are the plain history, newest first: pinned entries no longer sit on top of it (★ Show pinned mixes them back in, in their place in time). Pinned is their one home, filtered All pinned / Code & text / Screenshots. Compact pictures (was Hide screenshots) makes slim 36 px rows. Tabs and switches use Adwaita symbolic icons; the deck opens with a quick spring from 0.97 (150 ms).
- **Task badge:** with nothing left to do it's gone from the top bar (no "✓ All Done" pill); the today dot breathes a few times when it appears, then stays lit.
- **MK Notes:** tables let go: a click anywhere outside a selected table (blank paper and the space around the page included, which take no focus) unselects it, and Esc unselects it and puts the cursor on the line below, without scrolling the page. The ⠿ Move table and ▼ pills appear only while the pointer is over the table (or its menu is open), fading in and out without moving the text. The page card has 12 px corners (the paper is clipped to them) and a softer, deeper shadow.
- **MK Notes:** the page is centred in its column, with equal margins, with the side panels open or folded. Two causes: a folded panel still took a share of the window's spare width (a revealer inherits its content's wish to expand; the hidden notes list kept ~380 px and pushed the page right), and the page took its width from the text on it, which reports the last width it was given, so a page once laid out wide stayed wider than its column, drawn off to one side. Folding both panels at once also left one divider line behind.
- **Files:** right-click a folder, or a folder's empty background, for **Open in VS Code** (`config/nautilus/open-in-code.py`, shown only when `code` is installed). **VS Code:** sync.sh folds the menu bar into the title bar (`window.titleBarStyle: custom`, `window.menuBarVisibility: compact`), editing settings.json as text so your comments and trailing commas stay, checking the result first, with a one-time `settings.json.bak`.
- **MK Notes:** the title and its date line sit over the page, lined up with the text on it, instead of hugging the column's left edge beside a centred sheet (on a wide window they drifted ~250 px off the page). They follow the sheet's width and zoom, and the comments panel.
- **Clipboard history:** Pinned has its own switch, 📝 Pinned text / 🖼️ Pinned images (text first), and a 👁️ Hide screenshots toggle folds pictures into 32 px rows (a small swatch and the size) outside the Images tab, so pinned snippets and links aren't buried under 1920×1080 previews. Both are remembered (`~/.cache/mk-workstation/clipboard/view.json`); switching is instant (both kinds of card stay cached).
- **Task badge:** the top-bar pill shows the whole to-do list: "📋 3 Left" (unfinished tasks), a cyan dot when any are for today, and "✓ All Done" at zero (it used to count only today's tasks, and vanish when there were none). Still live from `companion.json`, click for the Companion's Tasks.
- **Dock:** after login the dock hides as soon as a window covers its spot, without a hover first: mk-indicator now has Dash to Dock recompute its overlap (`forceUpdate`) at 1.5, 4 and 8 s and on every focus change for the first 30 s (the old one-shot re-check reused a stale "nothing overlaps"). Intellihide follows the focused app's windows; no edge pressure to show it; 200 ms animation; a click minimizes or shows previews, scrolling cycles windows; dots for each open window, notification counters and emblems on icons; Trash and mounted drives at the end of the dock.
- **MK Notes:** side panels slide at a steady 60 fps: nothing is re-laid out while they move (the page is refitted once, after), and the dotted paper is one tiled fill instead of ~70 000 dots drawn one by one.
- **MK Notes:** the selection card now points at the selected words (it had been pinned to the page's corner: Python's Gdk.Rectangle ignores its arguments; the text box's right-click menu had the same bug); it gained strikethrough, inline code, four highlight presets, a link tool and copy/cut/delete, and hides while scrolling. The side panels slide in and out (220 ms).
- **MK Notes:** the ribbon became a tool island with three modes (Ink, Type, Insert), so it fits a 1366 px screen; a student highlighter (four pastels, 12/24/36 px, drawn under the text, optional snap to the line); a format card over selected text; P H E L T to pick tools while inking; zoom and page count in one bottom-right pill.
- **Control Center:** Wi-Fi off no longer shows GNOME's Airplane icon (a Bluetooth that was rfkill-blocked becomes powered off in BlueZ first); Bluetooth and Airplane mode switches; Airplane mode puts each radio back as it was.
- **MK Notes:** text boxes start wide and one line high and grow as you type; the format bar keeps 12 px clear (below the box near the top of the page); a box left empty goes away when you click elsewhere; "Type note here…" while empty; resize and move cursors. Quick Highlight (swipe along a line: a clean bar behind the text), Lasso in the ribbon, grid paper, Clear page, a 🧮 scratchpad for sums, and Ctrl+scroll zoom that glides.
- **MK Notes:** Lasso (Draw › Lasso): draw round ink, pictures, text boxes or tables to select them; drag to move, a corner to scale, Delete to remove. Ctrl+A puts the ink in the selection too. Sticky notes are back as their own tool (Sticky in the ribbon); Export options › Include sticky notes adds them to a PDF as a footnote box (greyed out when the note has none).
- **Workspace purge:** Super+Shift+Q closes the ordinary windows on this workspace after 5 seconds, with Undo; pinned, always-on-top and dialog windows are left alone.
- **Storage Sense:** `mk-storage-sense` (weekly timer, `mk storage`, Control Center card): old cache files, thumbnails of deleted files, your journal, unused Flatpak runtimes; `--deep` adds the system journal, system Flatpaks and dnf's packages.
- **Control Center:** Quick settings: Wi-Fi, sound output, Night Light and its warmth, power mode, keep awake, camera and microphone blocks.
- **Photo Booth:** dual-border, 35mm film strip and postcard stamp frames; drag the photo inside its frame.
- **Standalone apps:** `apps/<app>/install.sh` for MK Notes, Photo Booth, Control Center and MK Lock.
- **Fixed:** the battery reading in the system monitor is energy_now / energy_full, smoothed, and a firmware "Full" below 99 % shows as Not charging; Bluetooth stays off after Airplane mode if it was off before.
- **MK Notes:** Word-style page breaks: paragraphs and headings never sit on a page gap; pictures, text boxes and tables dropped on one move to the next sheet.
- **Control Center:** the biometrics tab became Actions › Biometrics & Security (add, enroll, list faces, list fingers, test, delete); actions that open a terminal open one window, not two.
- **MK Notes:** a format bar on text boxes (bold, italic, underline, 8 colours, A−/A+), kept per word and in PDF exports; the border, handles and bar fade in and out.
- **Web Hang:** three windows of dark glass round Stan Lee.
- **MK Notes:** PDF printouts lay one page per A4 sheet, centred with a 24 px margin; text boxes lose the sticky look (thin border and corner handles only while selected) and gain a text colour.
- **MK Lock:** unlocking an app asks who you are too, not only locking it.
- **Biometrics:** `mk biometrics list-faces` and `list-fingers`.
- **Web Hang:** Stan Lee kept clean: dark lenses and neck, a clear margin round him, a warm glow behind.
- **MK Notes:** an Insert Table button (3 x 3 in the middle of the view; its arrow picks the size).
- **Web Hang:** Stan Lee's whole photo, head to shoulders, one window per pixel, shading from white to amber to unlit glass.
- **MK Notes:** tables move without shaking and have 8 resize handles; Ctrl+A selects the whole page and Delete clears it.
- **Web Hang:** a sharper Stan Lee (64 x 64 windows, near-solid panes).
- **Clipboard:** the deck is built after login; warm opens ~4 ms.
- **Fixed:** Control Center hang when switching an app lock; Super+V freezing on big screenshots; Notes' unclickable buttons on the page; the tour's Choose a scene opening behind the tour.
- **Clipboard:** thumbnails, ↑/↓ between cards, Enter pastes, Page Up/Down.
- **MK Notes:** a trash button; tables you drag anywhere and scale (⇲); text boxes replace sticky notes.
- **MK Workstation Tour:** eight slides, each with a working button.
- **MK Lock:** no more Not Responding when changing a lock (the fingerprint check no longer blocks the window).
- **MK Notes:** one-click table cells, Text boxes, five highlighter colours, the padlock shows 🔓 while a locked note is open, pinch-to-zoom over the whole page.
- **Face:** one sudo per enrollment, a face models list with delete, certainty 2.6 and dark_threshold 50.
- **Web Hang:** a still skyline with twinkling offices.
- **MK Workstation Tour:** colourful slides; Quick reference opens the cheat sheet.
- **Lock screen:** no notifications or media player; no screenshots while locked.
- **Tour:** a GNOME Tour-style six-slide carousel (Super+Shift+/); the cheat sheet is `mk-tour --reference`.
- **Clipboard:** one persistent deck, cached cards, 120 ms in / 90 ms out, Super+V toggles.
- **MK Notes:** deleted notes stay deleted; one draft comment and one sticky per click.
- **Biometrics and MK Lock:** confirm before changing app locks; delete enrolled fingers; face certainty 2.8; a friendly word without a reader.
- **Web Hang:** Stan Lee from his photo in lit windows, without boxes; Night Watch's clock top right.
- `prompt.md`: vision, standards, phases, shortcuts and build steps.
- **MK Notes tables** are real widgets in the text (resizable columns, ▼ row/column menu, ⠿ Move, Tab adds rows), saved with the note plus a Markdown copy.
- **MK Notes pages:** a centred A4 sheet that grows a page at a time, page gaps, Page X of Y.
- **Fingerprint enrollment** follows the reader's real number of touches (11 on Synaptics 06cb:00e7) over async D-Bus, and always releases the reader.
- **Clipboard** opens in ~38 ms (first cards first, the rest while idle).
- **Window glide** stays on in lite effects mode (only blur, wobbly windows and genie go).
- **Add a face** runs Howdy directly (`mk-face-add`, `sudo howdy add`) in its own terminal window; replaces a same-named model only if you say so.
- **Web Hang:** Stan Lee drawn in lit windows (silver hair, aviator glasses, moustache, smile).
- **MK Notes:** layer order (Bring Forward / Send Backward / to Front / to Back) for pictures and stickies.
- **System monitor:** a compact 480 px menu with a fixed footer; the in-menu speed test is gone (no network use of its own).
- **Security:** live ClamAV file counts (clamdscan when clamd runs), deep-scan steps, Cancel, `~/.local/share/mk-security/latest-scan.log`; scans stop with their caller, so none is left holding the lock.
- **Biometrics:** You / Guest faces with replace-instead-of-duplicate and a scanning ring; a fingerprint ring that fills per touch; the face wizard frees the camera before measuring light.
- **Web Hang:** an Art Deco tribute tower with a dithered window portrait and a lit frieze; the frame costs half as much.
- **Clipboard:** a deck over a blurred backdrop with tabs, tags and full-size previews; the emoji board has no backdrop.
- **Shortcuts:** Super+1–9 open dock apps again; workspaces on Super+Alt+1–4.
- **Live wallpaper:** any screensaver scene behind your windows (Control Center › Home), paused under maximized windows.
- **Control Center:** Home actions (Vault, Speed test, Live wallpaper, Scratchpad, Distraction-free, System health); MK Lock › Face & Fingerprint: add a face for you or a guest/judge (named, never duplicated, then try it), enroll a chosen finger (never twice), all in windows.
- **Web Hang:** Stan Lee's portrait and quote lit in a tower's windows; no lightning; clock top right.
- **MK Notes:** margin comments, tables shown as tables with Tab, sticky colours/titles and PDF callouts, Lock Now and 60 s auto-lock, A4 page guides, PDF attach or printout, a clean mind map, fits 1366 px screens.
- **Photo Booth:** six new looks in three kinds, grid rows per kind at 30 fps, more card finishes, event-badge stamps, Times and script lettering.
- **Shortcuts:** Super+1–4 workspaces, Super+Shift+1–4 move the window; Super+Tab switches apps again.
- **Lock screen:** no screenshots while locked. Status notifications expire on their own.
- **Clipboard history (Super+V)** of MK's own: beside the text cursor, click copies (no auto-paste), image previews with size, edit, pin, search, Clear; replaces Clipboard Indicator.
- **Dock** hides over windows right after login (intellihide on, re-checked after startup).
- **Stan Lee tribute** uses a real photo (Gage Skidmore, CC BY-SA 3.0), halftoned.
- **Web Hang:** `SIGN_TEXT` (up to four letters) lit in the tower's own windows; a Stan Lee tribute billboard (halftone of `TRIBUTE_IMAGE`, or a silhouette) with the quote beneath.
- **One unlock window everywhere:** locked apps, locked folders and the vault use MK's unlock dialog (Face ID and fingerprint for app gates; folders open with their own password or polkit's prompt).
- **Photo Booth studio:** 3:4 instant-film card (white, cream, noir) with a recessed photo, Polaroid chemistry, light leaks, lettering styles with size and shadow, any year on the date stamp, a developing print; 24 fps 3 x 3 grid.
- **MK Notes:** shapes menu (lines, basic shapes, graphs), an 8 x 8 table picker, Ctrl+Shift+F focus canvas, Deep Obsidian (OLED) theme.
- **Emoji board** opens beside the text cursor and has a Kaomoji tab; Clipboard history copies on click (no auto-paste), with edit and Clear History.
- **Super+Tab** opens the overview.
- **MK Control Center** (`mk center`): quick actions, Actions (every command as a card), App Nap, MK Lock (apps, folders, vault, notebooks) and security in one window.
- **Speed test window** (`mk speedtest --gui`): a gauge, ping, jitter, multi-stream download/upload; `--ookla` uses speedtest-cli.
- **Files:** right-click Lock / Unlock, with a badge on locked folders (nautilus-python).
- **Photo Booth:** a live 3 x 3 grid (G), Flash / Instant 600 / Film looks, stickers with resize, rotate and layer handles, date stamps.
- **MK Notes:** Word export, `[[` link suggestions, a switch for the graph view; tasks moved to the Companion.
- **Top bar:** an "N Tasks" pill and a spoken briefing of today's tasks.
- **Touchpad:** calmer desktop swipes (speed 0.85), one desktop per swipe.
- **Photo Booth (Super+C):** live webcam looks (Polaroid, Thermal, Pop Art, Noir, Retro, Comic, Neon, Mirror, Dreamy, Vignette, Hue Shift, Distort), countdown, text and colour-emoji stickers, Polaroid captions, hardware sliders with reset.
- **`mk security`:** a scored security check with one-line fixes (root half via pkexec).
- **Lock screen:** the screensaver scene behind the clock; Space slides it up to the prompt.
- **Emoji board (Super+.)** that types the emoji where your cursor is.
- **`mk vault`**, item passwords for locks, `mk power comfort|quiet|performance`, `mk optimize ram|cpu`, `mk --legends`.
- **MK Notes:** zoom, resize pictures in place, fresh clipboard paste, PDF export without a print dialog.
- **`mk lock`:** apps that ask for your fingerprint first; gocryptfs-encrypted folders that open after the same check (also Files › Scripts) and close on screen lock.
- **App Nap:** frees the CPU and lets memory swap out from idle, minimized apps under pressure; focusing wakes them (`config/appnap.conf`, `mk nap`).
- **MK Notes:** pictures inline in the editor; an image editor (rotate, flip, crop, resize, Thermal, Pop Art, Distort, Polaroid); PDFs suggested in `~/Documents/Notes`.
- **`mk tour`**, **`mk speedtest`**, **`mk keyring`**, **`mk users add`**, **`mk guest on`**, and a few commands that aren't in the help.
- **macOS feel:** trackpad gestures (4 fingers ←/→ workspaces, 3 fingers ←/→ windows, 3 fingers ↑ overview), 25% faster animations (Impatience), genie minimize (Magic Lamp), a subtle glide when windows open and close (Burn My Windows), Super+Ctrl+F full screen, Finder-style Files, sharp X11 apps at fractional scaling.
- **Windows feel:** taskbar-style dock (click focuses or minimizes, thumbnails for apps with several windows, middle-click for a new window), Super+Ctrl+D new desktop (Shift takes the window along).
- **Shortcuts window (Super+/, GTK4):** every shortcut and touchpad gesture read live from GNOME, each marked working, clashing (with what), unset or broken; click to change keys, + to add command shortcuts, per-shortcut and full reset. All defaults now live in `config/shortcuts.conf`; your changes in `~/.config/mk-workstation/shortcuts.conf` survive `mk sync`.
- **Companion (Super+Shift+N, GTK4):** multiple notes you can pin (always open, on top), reorder and fold away; a task list with checkboxes, pins, a progress bar, a Done section and undo; buttons for the focus timer and Obsidian. Imports the old `~/.mk_scratchpad.md` once.
- **Focus timer (`mk-timer`):** minutes and seconds, presets, a glowing ring that turns amber then red, pause / +1 min. It hides while counting (not in Alt+Tab), then the pixel-robot celebration fills the screen instead of an alarm sound.
- **Reminders** on notes and tasks (in N minutes, at a time, daily or weekly) that fire even with the Companion closed (`mk-reminders.timer`), with Open and Snooze; `mk note`, `mk task`, `mk remind`, `mk list` from a terminal, merged live into an open Companion.
- **Focus mode:** the timer can silence notifications while it counts, and always restores them.
- **Dock glow in each app's colour** (Spotify green, Obsidian purple…), worked out from the app icon; running-app dots match.
- **`mk effects full | lite | auto`:** heavy effects off on weak machines (auto: under 4 GiB RAM, ≤2 cores or software graphics); list in `config/effects.conf`.
- **Smart power profiles (laptops, `mk-power`):** performance on AC, balanced on battery, power-saver when low; only switches on changes, so manual choices stick; `config/power.conf`, `mk power`.
- **Morning brief**, **`mk focus`**, automatic Trash/temp cleanup after 30 days, and slow search providers (Boxes, Contacts, Passwords) skipped.
- Dock glow is now a subtle circular tint.
- **Dock magnification** (macOS-style wave, `config/dock.conf`), tested in a headless GNOME Shell.
- **Fingerprint login:** setup turns it on when a reader exists (authselect with PAM backup); `mk fingerprint` enrolls; `mk doctor` reports it.
- **Hardware detection** (`mk device`, docs/HARDWARE.md): CPU driver, GPU decoding, touch, 2-in-1 sensors, readers, cameras; 2-in-1s get iio-sensor-proxy.
- **Smoother login and unlock:** the login screen uses your monitor layout; mk-indicator stays loaded across the lock screen and no longer re-applies the top-bar blur after each unlock.
- **docs/MK-Workstation-Overview.pdf** (12 slides) with its builder and screenshot script in docs/overview/; README gallery; screenshots now use Fedora's wallpaper.
- **Welcome light:** neon edge line and greeting after login, once all extensions have loaded; titles (sir, ma'am, name, none), editable text, optional JARVIS-style spoken greeting (espeak-ng or Piper "Alan", `mk welcome voice install`); Quick Settings menu toggle; Companion editor.
- **Focus timer on the desktop:** top-bar countdown, screensaver-style focus view when idle, fireworks.
- **Wobbly windows**, Alt+Tab pop-in animation, Alt+` for windows of one app; dock icons follow the dock while it slides.
- **docs/FEATURES.md:** everything MK built vs what it configures or installs.
- **Speaker tuning** (`mk sound`): EasyEffects profile replacing the Windows-only vendor DSP (B&O on HP).
- **App icons and launchers** for MK's apps, with `mk icon` for your own images.
- **Calendar and Files styling** matching the workstation; workspace dots no longer overlap the volume pop-up.
- Fixed: `sync.sh` aborting when `bin/` contained a `__pycache__` folder (found by a fresh-account test).
- **Alt+Tab redesign:** frosted card, bright cyan ring on the selection, others shrink and dim, selection glides; smooth with 3-finger swipes too (switcher appears after 60 ms instead of 150 ms).
- **Window switcher, rebuilt:** Alt+Tab and the 3-finger swipe open a frosted grid of live windows with icons, titles and desktop numbers; hover, click, 1–9 to send a window to another desktop.
- **Screensaver** (`mk-screensaver`, `mk screensaver`): full-screen scenes after a few idle minutes: Web Hang, Night Watch, Neon Cascade, Aurora. The focus timer uses them too; the over-the-desktop Bubbles/Mystify/Starfield are gone.
- **Speed test** in the system monitor (ping, download, upload on a gauge), with the active connection and a live traffic graph.
- **Media tile** for Spotify and any MPRIS player: spinning album art, scrolling title, seek, controls, speaker choice (`config/media.conf`).
- **A different greeting each time** (`config/greetings.conf`, `mk welcome variety|birthday|lines`); the voice says the line picked, rendered once and cached.
- **MK Notes:** quick capture (Super+Ctrl+N into Inbox), foldable callouts, PDF previews (sandboxed), coloured code, **encrypted phone sync** (PyNaCl / TweetNaCl).
- **Zen Browser** takes the desktop accent; redrawn app icons in GNOME's flat style; `docs/KEYBINDINGS.md`.
- **Heavy loads:** zram-friendly swap and small write-back batches (`/etc/sysctl.d/99-mk-desktop.conf`, by setup.sh).
- Fixed: a 292 ms freeze leaving the overview (the dock was re-laid out mid-animation); the Companion's MK Notes button did nothing. `mk fingerprint check` explains a lock screen that ignores the reader.
- **System monitor in the top bar** (mk-indicator), replacing Astra Monitor: CPU sparkline, memory, temperatures, network, battery draw, busiest apps; reads the kernel's counters every 2 s.
- **Welcome:** comet light that meets at the top, timed for when the desktop is ready; pinned tasks, next reminder and low battery under the greeting; pinned-task notification.
- **Alt+Tab** as fast as GNOME's own (measured), and 3-finger swipes take the same finger travel per window however many are open.
- **MK Notes replaces Obsidian:** not installed on new setups; the Companion opens MK Notes. New in MK Notes: edit with live preview, preferences (theme, font, size, line length, spacing, sort, folder), focus mode, Tasks view, daily-notes calendar, reading time.
- **MK Notes** (`mk-notes`, Super+N, [docs/NOTES.md](docs/NOTES.md)):
  - An Obsidian-compatible Markdown vault, with folders, pins, colours, links, backlinks, an outline, a graph and #tags.
  - Checklists, callouts and tables, a quick switcher, a command palette, daily notes and templates.
  - Paste or capture screenshots; draw with a pressure-sensitive pen.
  - PDF export (WeasyPrint), publish the vault as a website, and version history.
  - A phone app (browser or Android, `scripts/build-apk.sh`) that syncs over Wi-Fi with signed requests. Conflicts keep both copies.
- **Focus screensavers over your work:** Bubbles, Mystify and Starfield, drawn by mk-indicator at 60 fps. Pick one, or let the timer surprise you.
- **Alt+Tab glide:** one accent ring follows the selection on a spring, so fast 3-finger swipes are fluid. Lighter shadows.
- **Speaker tuning** retuned toward B&O: more bass the speaker can play, clearer voices, smoother treble.
- **Touchpad-friendly browsing** (Firefox, Zen): swipe back/forward, momentum scrolling, pinch zoom. Palm rejection now lets go 300 ms after typing.
- **Bibata Modern Classic cursor**, from a pinned, checksummed release.
- **Shut down and restart shortcuts:** Ctrl+Alt+End and Ctrl+Alt+Home (both ask first).
- **Smoother unlock:** six animation and gesture extensions stay loaded while locked instead of being rebuilt as you unlock.
- **Wallpaper accent** (`mk accent`, `config/theme.conf`): the most vivid wallpaper colour tints Alt+Tab, the calendar, hover glows, workspace thumbnails, the welcome line, the timer ring and GNOME's accent; updates when the wallpaper changes. Files and the Companion follow GNOME's accent.
- **Faster touchpad Alt+Tab:** no delay before the switcher takes the swipe (was 60 ms, inputs were dropped), 90 ms glide.
- **Smoother welcome line:** drawn as four thin edge strips instead of a full-screen canvas.
- Fixed: EasyEffects' window opening at login with `mk sound on`; it now starts hidden as a background service.
- **docs/ARCHITECTURE.md** (how it works, how to extend it) and **docs/REFERENCE.md** (every command, file, format, timer).
- **Rename it:** `mk rename "Name" TAG` or Companion › Rename; the top-bar tag follows live. Forks set the default in `config/brand.conf`.
- **docs/CUSTOMIZING.md:** how to make it yours or fork it without editing scripts.
- **Livelier desktop:** soft cyan hover glow on top-bar buttons, dock icons and overview windows; touchpad gestures in the Super+/ cheat sheet.
- **`mk uninstall`**, a permanent pre-MK settings snapshot, SECURITY.md, CODE_OF_CONDUCT.md, THIRD_PARTY.md, issue and PR templates, .editorconfig.
- **Themed Alt+Tab:** GNOME's flat switcher with live thumbnails of every window on every workspace, styled by mk-indicator's stylesheet (frosted navy panel, cyan selection).
- **Windows-style multitasking** (Tiling Assistant): snap halves and quarters, Snap Assist, six snap layouts on Super+Z, tile groups, always on top (Super+Ctrl+T), Super+Ctrl+←/→ desktops.
- **Super+N** Obsidian and **Super+B** default browser; duplicate user shortcuts are folded into the mk-* versions.
- **`mk update`** updates everything (repo, newly listed apps, settings, extensions, system) with `--check` preview; **`mk save`** captures apps, extensions and settings you added and commits them.
- Blur my Shell's top-bar blur is rebuilt by mk-indicator once GNOME has finished starting, so it shows right after login.
- **Windows & macOS conveniences** with one conflict-free keymap (Super+E/I/D/R/S, Ctrl+Shift+Esc, Super+1–9, Super+Shift+3/4, Ctrl+Alt+T, Quick Look), AppIndicator tray icons and Caffeine.
- **Settings snapshot before every sync** and `mk restore`.
- **Shortcut conflict check** in `mk doctor`; live, grouped cheat sheet on Super+/.
- README hero screenshot.
- **Face unlock wizard:** up to 5 face models recorded in different lighting, a light check before each one, camera-type tuning, camera auto-exposure, `--user` for other people, `--tune-only`, and `mk face`.
- **Extensions with settings:** `mk export` saves enabled extensions and their settings to `config/`; `sync.sh` installs them from extensions.gnome.org for your GNOME version and restores the settings.
- **`mk doctor`** health check, and a daily update notification (systemd user timer).
- Full ffmpeg and GStreamer codecs, GPU-aware VA-API drivers, firmware update check, VS Code repo, run log in `/var/log/mk-workstation-setup.log`.
- Full workstation app set: Zen, Obsidian, Lutris, Extension Manager, Joplin, ONLYOFFICE, Spotify, ZapZap and more (all names verified).
- `justfile`, `scripts/lint.sh`, GitHub Actions ShellCheck.
- Docs: `docs/GUIDE.md`, `docs/FACE-UNLOCK.md`, `docs/EXTENSIONS.md`, `docs/BUGS.md` (full audit), `CONTRIBUTING.md`.

### Changed
- **Screensavers:** Night Watch is a brick-built caped knight rim-lit by the searchlight; Web Hang hangs beside a skyscraper (no moon); Terminal Stream (was Neon Cascade) is hex rain in cyan and amber.
- **Dock:** autohide only: hidden after unlock and wake until you push the bottom edge.
- **Top-left menu:** shortcut hints beside Shut Down, Restart and Sleep (new Sleep shortcut, Ctrl+Alt+Page Down), read live from your keybindings.
- **`./setup.sh`** asks for sudo itself; 5 failed passwords lock the account for 5 minutes.
- **System monitor:** disk activity, temperatures in °C.
- **Alt+Tab** is a compact card in the middle of the screen that appears at once (no full-screen grid, no fade, no 150 ms wait).
- **Media tile:** the song title only, cut short with "…" (no scrolling); artist in the menu; More (album, player, outputs); fades out when playback stops.
- **Welcome:** first start of a new day gets an energetic greeting, later starts that day a welcome back; birthday as `YYYY-MM-DD` too, with a once-a-day countdown (`BIRTHDAY_COUNTDOWN`).
- **Focus timer:** type a time and press Enter; sound when done (Chime, Bell, Soft, Alarm clock, Silent); Surprise me never repeats the last scene.
- **Notification clicks** bring that app's window forward instead of "is ready".
- **Files:** Loupe and File Roller replace gThumb; touchpad two-finger right-click and scrolling; `systemd-rfkill` unmasked so Bluetooth state survives reboots.
- Third-party extensions are no longer bundled (licensing); `extensions/` keeps only mk-indicator and WACK Shell.
- Removed: the broken RPM spec, `close-workspace-apps`, `fix-alt-tab`.
- `sync.sh` is the single source of desktop settings; `setup.sh` runs it as the desktop user.
- Custom shortcuts use named `mk-*` slots; your own shortcuts and extensions are kept.
- `setup.sh` refuses non-Fedora and Fedora Atomic systems, takes `--no-face`, and skips Howdy when there's no camera.
- Busy apps get 20 s before GNOME shows "not responding".
- Docs moved to `docs/`.

### Fixed
- **Welcome:** greets at every login (also when the extension loads a moment late); the voice starts in step with the light; the natural voice no longer sounds processed.
- **Dock:** no stale magnified icons across desktop switches; the app-coloured glow is back.
- **Memory:** the screensaver watcher is GTK-free (64 to 33 MB); GNOME Software and IBus Typing Booster no longer sit in memory; App Nap also reads memory stalls.
- **Fingerprint on the lock screen:** `scripts/fingerprint-pam.sh` (run by setup) keeps `gdm-password` off the reader so it no longer competes with `gdm-fingerprint`; a login notice when the reader has forgotten your finger (on-chip readers reset by Windows Hello or firmware).
- **Dock magnification** shows one layer: no unscaled halo under the magnified icon. The MacOS Dock extension is removed.
- **MK Notes:** pasted or dropped images and files are attached (`![[name]]`), never pasted as `/home/…` paths; links open in the browser.
- **Welcome menu** no longer grows off the screen: title choices fold into one row.
- **Media tile:** Play/Pause and Open player work with players that refuse PlayPause or can't raise themselves on Wayland.
- Stutter when minimizing or restoring with the 4-finger pinch: Magic Lamp played its genie after the gesture's own animation. `sync.sh` patches it to honour GNOME's skip-effect request.
- WACK Shell logging an error and stack trace on every dock movement on GNOME 50.
- Window titles in the overview hidden behind the dock: the dock still auto-hides on the desktop and now also fades out in the overview.
- Blur my Shell missing after login (only appeared after lock/unlock); old autostart hacks retired.
- Extensions on GNOME's disabled list never loading even when enabled.
- 500 WACK Shell JS errors per session on GNOME 50.
- GNOME settings not reaching the session under sudo (DBus scope).
- Setup aborting on GNOME 50 (`blur-my-shell.modal-dialogs`, `power-off` keys don't exist).
- OCR shortcut never working on GNOME (grim unsupported; now uses the screenshot portal).
- Text Extractor grabbing Shift+T globally.
- `camera-controls` writing wrong values on open; a Reset button that did nothing.
- `mk export` deleting the project's own extension; personal history in committed dumps.
- End-of-life Zen Browser Flatpak ID.

See [docs/BUGS.md](docs/BUGS.md) for every finding and its commit.

## 1.0.0
- Initial release: `setup.sh`, `sync.sh`, Howdy enrollment, MK shortcuts and tools.
