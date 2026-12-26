# Regression checklist

Every bug that has come back or cost real time, and how to see that it's still gone. Run it before a
release and after a big change. **Automatic** checks run on every push (CI, in a Fedora 45 container with
GNOME 51); **by hand** needs the laptop, because it involves the real screen, camera, login or root.

```bash
scripts/verify.sh --gui --shell      # everything marked automatic, about two minutes
scripts/verify.sh --runtime --sync   # inside your GNOME session, after logging out and in
```

## GNOME Shell

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| Changing the brightness ended the session | `shell/checks.py brightness` | Hold the brightness keys for 5 s, then drag the slider. You stay signed in |
| Dead brightness slider on a screen without backlight | `no_backlight` | |
| Leaks when an extension is switched off and on, or the screen locks | `leaks_*`, `lock`, `lock_suite` | Suspend and wake twice, then `journalctl --user -b -g 'already disposed'` is empty |
| The Overview opened at every login | | Log out and in: you land on the desktop |
| Top bar jumped sideways as the app changed | `bar` | |
| No solid strip over a maximized window | `bar` | |
| Dock over the Overview or a full-screen video | `dock` | Play a video full screen |
| Windows stuck half minimized | `windows` | Minimize and restore the same window quickly, five times |
| Super+Tab raced ahead while held, or drew two outlines | `super_tab` | Hold it for two seconds |
| Quick Settings stuck between open and closed; duplicate battery or Do Not Disturb | `quick_settings` | |
| An overlay froze the desktop (eyedropper, wallpaper grid, snap layouts) | `overlays` (all but the eyedropper) | Pick a colour with the eyedropper, then again and press Esc |
| Overview clicks swallowed; journal full of `get_transformed_extents` | `js/geometry.test.js` | |
| Media keys skipped several tracks while held | `js/mediaFilter.test.js` | Hold the next-track key: one skip |
| The lock screen's video held the graphics card with the screen off | `lock_screen` | Lock, let the screen go off, wait 15 min, wake it: the picture is there at once, then the video. `pgrep -af mk-live-wallpaper-lock` over ssh is empty while it's off |
| Media tile stayed after its player quit, or showed on the lock screen | `media` | Play in Spotify, quit it: the tile goes within a second |
| `Super+W` did nothing while the Sonoma suite was on | `overlays` | |
| Clicks on the wallpaper grid or Alt+Tab did nothing | `wallpaper_clicks`, `alt_tab_click` | |
| Super+Tab's window previews | `super_tab_windows` | Three windows of one app: Super+Tab, Down, Right, let go |
| A black or sharp Overview background | `overview_blur` | Suspend, wake, press Super; change the wallpaper, press Super |
| The song shown twice, or left over after a pause | `now_playing`, `media` | Play and pause in Spotify and in Zen |
| A blue line under the top-left pill (Spotify) | `focus_ring` | Open Spotify, not maximized but as big as the screen |
| The card, the calendar and Quick Settings over each other; a record that turns while paused | `control_card` | Super+I with Spotify playing; pause; click the date |
| The Overview kept the old wallpaper after a shuffle | `wallpaper_shuffle` | `Super+Shift+W`, then Super |
| `Super+Z` needed two tries on a maximized window | `snap` | |

## Keys

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| One key bound to two actions; `Super+L` tiled instead of locking | `test_shortcuts.py`, `shell/sync.sh` | `Super+L` locks |
| Wallpaper keys leaked, or a shuffle showed the same picture | `wallpaper_keys`, `wallpaper_shuffle` | Super+W: arrows, Enter; Super+Shift+W three times |
| Calendar and notifications ran into each other | `island_tabs` | Click the date, then each tab |
| The island needed a mouse; pressing its key twice fast left it half open | `island_keys` | Super+I, then only Tab, arrows and Enter; tap Super+I quickly ten times, then click the desktop |
| 3 and 4 fingers did only what GNOME or an extension allowed; a gesture left half done kept the window switcher open | `gestures` (what a touchpad would say, not a real one) | Each swipe in MK Settings › Touchpad Gestures; the Overview and desktops must follow your fingers |
| Super+Shift+Right kept the window here | `move_to_workspace` | On the last workspace, twice |
| The Overview's search bar and folders were flat grey | `overview_glass` | Super, type "set", open a folder |
| The shortcuts list was a wall of 60 rows, and showed keys that weren't set | `shortcuts_list`, `js/shortcuts.test.js` | Super+/, click a row, press new keys, then `mk sync` and look again |
| `Ctrl+Alt+←/→` taken from Zen | `test_shortcuts.py` | Switch Zen's workspaces with it |
| A sync switched off your own extensions or erased your shortcuts | `shell/sync.sh` | |
| `Super+Shift+S` kept the last area | | Take two in a row: the second starts empty |

## Clipboard

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| `Super+V` was slow the first time, or its grab froze the desktop | `clipboard` | Press it right after login, and with a text field focused |
| Clicks on a card, or on the calendar's tiles, did nothing | `clipboard_clicks` | Click each, then paste |
| Editing an entry's text did nothing and hid the list; a preview was small | `clipboard_keys`, `clipboard_screenshots` | E on a text, change it, Ctrl+Enter; Space on a screenshot |
| Pasting ten screenshots took ten openings | `clipboard_screenshots` | In your PDF tool: Super+V, Tab, Shift+Enter several times, then Ctrl+Shift+D |
| A key it showed did nothing; the wheel didn't scroll it | `clipboard_keys` | Scroll it with two fingers; try every key in its bottom line |
| A huge copy was stored twice | | Copy a very long text twice: it's there once |
| Passwords from a password manager kept | | Copy one from yours: it isn't in the list |

## Notes

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| Pasting a screenshot froze the window | `gui/notes_studio.py` | Paste a real screenshot |
| A picture jumped or was cut off while moved, resized or turned | `gui/notes_studio.py`, `test_canvas_math.py` | Turn one 45° and drag a corner |
| Pictures in notes ate over 1 GB of memory | `gui/notes_studio.py` | Open five notes with screenshots in Notes Studio; System Monitor stays under about 300 MB |
| Both notes apps were called MK Notes | `shell/sync.sh` | Two icons in the app grid, two names in the dock |
| A crash during saving could lose a note | `test_notes.py` | |
| Deleting, renaming or restoring a note lost its page layout | `test_notes.py` | |
| The window froze for 3 s on a folder's password | `gui/unlock.py` | |

## Photo Booth

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| Crashed on a camera node without a picture, or without a brightness control | `gui/photo_booth.py` | Open it with the real webcam; try each slider |
| Copy copied nothing; the preview froze after Retake | `gui/photo_booth.py` | Copy, then paste in another app |
| Frames cropped people out of the picture | `test_photo.py` | Wide frame, Full image on: the whole group is there |
| The camera's light stayed on while editing | `gui/photo_booth.py` | The light goes out on the edit page and when you close the window |

## Signing in and security

Keep a second terminal open with `sudo -i` for this part.

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| A PAM edit repeated its line, or could lock you out | `test_system_files.py` (on copies) | Run `sudo ./scripts/setup-face-auth.sh` twice; `diff /etc/pam.d/sudo.bak /etc/pam.d/sudo` shows one added line |
| Old `pam_python.so` lines logged an error at every sign-in | `test_system_files.py` | `mk doctor`, under Sign-in and security |
| `dnf.conf` keys repeated | `test_system_files.py` (on copies) | |
| An unfinished virus scan was called clean | `test_system_files.py` | `mk security virus`, then cancel one: it says so |
| Fingerprint asked for without a reader | | Lock the screen |
| Password as the fallback | | Cover the camera: your password unlocks |

## Setup

| Once broken | Automatic | By hand |
| :--- | :--- | :--- |
| A second sync changed settings or files | `shell/sync.sh` | |
| One missing setting stopped the whole sync | `shell/sync.sh` | |
| Installed tools older than the repo | `shell/sync.sh` | `mk doctor`, under MK Workstation |
| Preview before changing anything | | `sudo ./setup.sh --check` |
| Setting up hibernation changed the system unasked | `test_power_health.py` | `mk doctor power`, then `scripts/setup-hibernate.sh --dry-run` |
