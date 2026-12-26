# Keyboard shortcuts and gestures

Everything you can press or swipe, in one place. The keyboard tables are generated from
[`config/shortcuts.conf`](../config/shortcuts.conf), the file `sync.sh` applies; **Super+/** shows
them live and lets you change any of them. Your changes go to
`~/.config/mk-workstation/shortcuts.conf` and survive updates.

<!-- shortcuts: start (scripts/make-keybindings.py) -->

## Windows

| Action | Keys |
| :--- | :--- |
| Switch windows (all workspaces) | Alt+Tab |
| Switch apps | Super+Tab |
| Switch windows of this app | Alt+` |
| Close window | Super+Q · Alt+F4 |
| Tile left (Hyprland keys too) | Super+Left · Super+H |
| Tile right | Super+Right |
| Maximize | Super+Up · Super+K |
| Restore | Super+Down · Super+J |
| Minimize | Super+Shift+H |
| Snap layouts (1-5 tiles) | Super+Z |
| Coder desktop (editor, terminal, localhost) | Super+Shift+Z |
| Always on top | Super+Ctrl+T |
| Full screen | Super+Ctrl+F |
| Show desktop | Super+D |
| Move window to the other screen | Super+Ctrl+Shift+Left |

## Workspaces

| Action | Keys |
| :--- | :--- |
| Previous workspace | Super+PgUp · Super+Alt+Left · Super+Ctrl+Left |
| Next workspace | Super+PgDn · Super+Alt+Right · Super+Ctrl+Right |
| New desktop | Super+End · Super+Ctrl+D |
| Move window to the left desktop (and follow it) | Super+Shift+Left · Super+Shift+PgUp · Super+Shift+Alt+Left |
| Move window to the right desktop (and follow it) | Super+Shift+Right · Super+Shift+PgDn · Super+Shift+Alt+Right |
| Move window to a new desktop | Super+Shift+End · Super+Ctrl+Shift+D |
| Go to workspace 1 | Super+1 · Super+Alt+1 |
| Go to workspace 2 | Super+2 · Super+Alt+2 |
| Go to workspace 3 | Super+3 · Super+Alt+3 |
| Go to workspace 4 | Super+4 · Super+Alt+4 |
| Go to workspace 5 | Super+5 · Super+Alt+5 |
| Move window to workspace 1 | Super+Shift+1 · Super+Shift+Alt+1 |
| Move window to workspace 2 | Super+Shift+2 · Super+Shift+Alt+2 |
| Move window to workspace 3 | Super+Shift+3 · Super+Shift+Alt+3 |
| Move window to workspace 4 | Super+Shift+4 · Super+Shift+Alt+4 |
| Move window to workspace 5 | Super+Shift+5 · Super+Shift+Alt+5 |

## Media

| Action | Keys |
| :--- | :--- |
| Dynamic Island: dial, player, quick actions | Super+I |
| Next set of quick actions (in the island) | Super+Alt+I |
| Previous track (one press, one skip) | Previous track key |
| Next track (one press, one skip) | Next track key |

## Screenshots

| Action | Keys |
| :--- | :--- |
| Full screen, instantly (saved, copied) | PrtSc · Super+PrtSc |
| Current window | Alt+PrtSc |
| Pick an area (taken as you let go) | Super+Shift+S · Shift+PrtSc |
| Copy text from screen (OCR) | Super+Shift+C |
| Copy text (Text Extractor) | Super+Alt+T |

## System

| Action | Keys |
| :--- | :--- |
| Lock the screen | Super+L |
| Search / overview | Super+S |
| App grid | Super+A |
| Quick settings | Super+Shift+A |
| Notifications | Super+M |
| Clipboard history (opens at the text cursor) | Super+V |
| Run a command | Alt+F2 · Super+R |
| Files | Super+E |
| Settings | Super+comma |
| Shut down / restart | Super+Backspace · Super+Shift+X |
| Shut down (asks first) | Ctrl+Alt+End |
| Restart (asks first) | Ctrl+Alt+Home |
| Sleep | Ctrl+Alt+PgDn |
| System Monitor | Ctrl+Shift+Esc |
| Shortcuts: every key that works now | Super+/ |
| Exam mode: no notifications, media paused, quiet power (toggle) | Super+F10 |
| Switch keyboard layout (Super+Space is the command palette) | Super+Alt+Space · Keyboard key |

## Apps

| Action | Keys |
| :--- | :--- |
| Companion: reminders, tasks, timer | Super+Shift+N |
| Scratchpad (the Companion, drop-down) | Super+` |
| Terminal | Ctrl+Alt+T |
| Terminal (Hyprland key) | Super+Enter |
| Web browser | Super+B |
| MK Notes (your notes) | Super+N |
| MK Notes: today's note | Super+Alt+N |
| MK Notes: quick note | Super+Ctrl+N |
| Spidey AI co-worker (its own repo: ./install.sh there first) | Super+Shift+J |
| Emoji board (types the emoji for you) | Super+. |
| Shuffle the wallpaper | Super+Shift+W |
| Wallpaper grid | Super+W |
| Command palette (windows, actions, math, ? S.P.I.D.E.Y) | Super+Space |
| Photo Booth (webcam, looks, stickers) | Super+C |

<!-- shortcuts: end -->

## Set elsewhere

| Action | Keys | From |
| :--- | :--- | :--- |
| Lock the screen | Super+L | GNOME |
| Quick-action wheel | Super+O | MK Shell Engine |
| Deep Focus: notifications off, dock away, a 50-minute timer | Super+Alt+F | MK Shell Engine |
| Close this workspace's windows (5 s to undo) | Super+Shift+Q | MK Workstation Indicator |

## Touchpad gestures

As MK sets them; each can be changed in MK Settings › Touchpad Gestures.

| Gesture | Does |
| :--- | :--- |
| 3 fingers ↑ | Overview |
| 3 fingers ↓ | Show the desktop, and again: the windows back |
| 3 fingers ←/→ | Window switcher: the same finger travel for every window |
| 4 fingers ←/→ | Switch desktop |
| 4 fingers ↑ | Maximize or restore |
| 4 fingers ↓ | Minimize |
| 3 fingers, pinch or spread | Volume down or up |
| 4 fingers, pinch or spread | Show the desktop |
| 2 fingers ←/→ in Firefox or Zen | Back / forward |
| Pinch in Firefox or Zen | Zoom the page |

## In the window switcher (Alt+Tab or 3 fingers)

A compact card in the middle of the screen; it appears at once.

| Keys | Does |
| :--- | :--- |
| Tab · Shift+Tab · arrows | Next · previous window |
| 1–9 | Send the selected window to that desktop |
| W · F4 | Close the selected window |
| Q | Quit the selected app |
| Enter or let go | Open it |
| Esc · click outside | Cancel |
| Point · click | Select · open |

## MK Notes

| Keys | Does |
| :--- | :--- |
| Ctrl+N · Ctrl+Shift+N | New note · new folder |
| Ctrl+O · Ctrl+P | Jump to a note · every command |
| Ctrl+E · Ctrl+\\ · F11 | Edit / read · edit with live preview · focus mode |
| Ctrl+F | Search |
| Ctrl+Shift+D | Today's note |
| Ctrl+B · Ctrl+I · Ctrl+H · Ctrl+L · Ctrl+K | Bold · italic · heading · checklist · link |
| Ctrl+Shift+S · Ctrl+Shift+P · Ctrl+Shift+I | Insert a screenshot · draw · edit the picture on this line |
| Ctrl+Shift+E · Ctrl+G · Ctrl+T | PDF · graph · template |
| Ctrl+, · F2 · F9 | Preferences · rename · sidebar |
| Quick note window: Ctrl+Enter · Esc | Save to Inbox · close |
| Ctrl+V · drag a file in | Paste or drop an image or file: it's attached and shown, not pasted as a path |
| Ctrl+click | Open a web address or `[[link]]` while editing |

## Screensaver and focus timer

| Keys | Does |
| :--- | :--- |
| Any key, click or pointer move | End the screensaver |
| Type a time, Enter (timer window) | Start: `25`, `25m`, `1:30` or `90s` |
| Space (timer window) | Pause / resume |

## Files (Nautilus)

GNOME Files' own keys; MK adds Space previews (sushi), Loupe for images
and File Roller for archives.

| Keys | Does |
| :--- | :--- |
| Ctrl+L · `/` · `~` | Type a location · start at / · start at your home folder |
| Ctrl+X · Ctrl+C · Ctrl+V | Cut · copy · paste (cut and paste moves the files) |
| Ctrl+. | Open the folder in a terminal (also right-click › Open in Console) |
| F2 | Rename; with several files selected, rename them all at once (patterns, numbering, find and replace) |
| Space | Quick preview |
| Ctrl+T · Ctrl+Page Up/Down | New tab · switch tabs |
| Ctrl+H | Show or hide hidden files |

Files has no split (dual-pane) view. For two folders side by side, open a
second window (Ctrl+N) and tile them with Super+Left and Super+Right, or
drag files between tabs.
