# Brightness logs me out to GDM

What the repo can and cannot do about it.

**Known from the logs (previous boot):** the NVIDIA driver (620.85.02) was loaded, which registers a second
backlight, `nvidia_0`, next to the panel's `amdgpu_bl1`. No `amdgpu` error and no `gnome-shell` segfault was
logged. GNOME's own brightness slider and the F-keys go through gsd-power and logind, not through MK code.
MK itself writes brightness only in `mk legion brightness` (first non-`nvidia_*` backlight, never `nvidia_0`).

**Isolate it (no root):**
1. `touch ~/.config/mk-workstation/no-osd-hook`, log out and in. MK's island no longer touches GNOME's brightness
   pop-up. If brightness still logs you out, it is not MK's pop-up.
2. `journalctl -b -1 -g "gnome-shell|gsd-power|nvidia|amdgpu" | tail -80` right after the logout.
3. `cat /proc/cmdline`: note whether `acpi_backlight=` is there.

**If it is the second backlight (nothing is changed for you).** Pick one, in order of how little it touches:
- `sudo grubby --update-kernel=ALL --args="acpi_backlight=native"` (the panel's own backlight only; undo with
  `--remove-args`). This is the one kernel line recommended; it is not applied by any MK script.
- Stop the NVIDIA driver from registering `nvidia_0`: a file `/etc/modprobe.d/mk-nvidia-backlight.conf` with
  `options nvidia NVreg_EnableBacklightHandler=0` (verify the option exists: `modinfo nvidia | grep -i backlight`).
  Delete the file to undo.

Remove `no-osd-hook` again once isolated.
