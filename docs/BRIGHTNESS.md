# Brightness logged me out

**Fixed in December 2026.** The cause was MK's own code, not the NVIDIA driver, which an earlier version
of this page suspected.

**What happened.** MK's Dynamic Island replaces GNOME's brightness pop-up, so it wraps the function GNOME
calls to show one. GNOME 49 changed that function: the monitor's number moved, and a brightness change
passes different arguments. MK handed an object to a text label that expects a string, and GNOME Shell
aborted. On Wayland that ends the session, so you landed at the login screen.

**What changed.** The wrapper accepts both forms and passes on only text. If anything in it fails, GNOME's own
pop-up is used. `tests/shell/checks.py` changes the brightness, from the slider and from outside the shell, in a real
headless GNOME Shell. It crashed before the fix and passes after it.

**What was tested where.** GNOME Shell 51.1, headless, with a stand-in backlight. Your panel, the brightness
keys and a second backlight (`nvidia_0`) need the real laptop: see [the checklist](REGRESSION-CHECKLIST.md).

## If it ever happens again

```bash
journalctl -b -1 --user -g 'gnome-shell|mk-' | tail -80   # right after signing in again
touch ~/.config/mk-workstation/no-osd-hook                # MK leaves GNOME's pop-up alone (then log out and in)
```

If it still happens with `no-osd-hook` there, it isn't MK's pop-up. Remove the file again afterwards.

MK writes the brightness of the panel's own backlight only, never `nvidia_0` (that would wake the NVIDIA
card). It never edits GRUB for this.
