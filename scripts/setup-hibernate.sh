#!/usr/bin/env bash
# Set up hibernation on Fedora. You run it yourself, and only --apply changes anything.
#
#   scripts/setup-hibernate.sh [--check]            what's set up and what isn't (with sudo it can also check
#                                                   resume_offset= against the swap file)
#   scripts/setup-hibernate.sh --dry-run            every command --apply would run, running none
#   sudo scripts/setup-hibernate.sh --apply [--size GiB]
#
# What --apply sets up:
#   1. a swap file the size of your RAM (Fedora's own swap is zram, in memory,
#      which can't hold a hibernation image): /var/swap/swapfile, in its own
#      Btrfs subvolume (no copy-on-write) on Btrfs, a plain file otherwise
#   2. it in /etc/fstab (backed up first to /etc/fstab.bak, never overwritten)
#   3. the kernel's resume= and resume_offset= (grubby, every installed kernel)
#   4. dracut's resume module, and the initramfs rebuilt
#   5. the polkit rule /etc/polkit-1/rules.d/10-enable-hibernate.rules: you (an
#      active, local session) may hibernate without a password
#
# Step 3 changes the start-up entries (GRUB's), and nothing else here does; the end of the run prints the
# commands that undo each step. Safe to run again: each step checks what's there first. Afterwards restart,
# then: scripts/setup-hibernate.sh --check
# Secure Boot: Fedora's kernel locks itself down then and refuses to hibernate, so --apply stops there
# (--anyway: set everything up all the same).
set -euo pipefail

SWAPDIR=/var/swap
SWAPFILE=$SWAPDIR/swapfile
POLKIT=/etc/polkit-1/rules.d/10-enable-hibernate.rules
DRACUT=/etc/dracut.conf.d/90-mk-resume.conf
MODE=check
ANYWAY=0
SIZE=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --size) SIZE="${2:?--size needs a number of GiB}"; shift 2 ;;
        --check) MODE=check; shift ;;
        --dry-run) MODE=dry; shift ;;
        --apply) MODE=apply; shift ;;
        --anyway) ANYWAY=1; shift ;;
        -h|--help) sed -n '2,/^set -/{/^set -/!p}' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 2 ;;
    esac
done

[[ -z "$SIZE" || "$SIZE" =~ ^[1-9][0-9]*$ ]] || { echo "--size needs a whole number of GiB" >&2; exit 2; }

if [[ $MODE == check ]]; then
    # the same report as mk doctor power
    here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
    echo "Power & Wake Health (nothing is changed)"
    python3 -I "$here/lib/mkworkstation/power_health.py" | while IFS=$'\t' read -r level text fix; do
        case "$level" in ok) mark='✔' ;; note) mark='•' ;; *) mark='⚠' ;; esac
        printf '  %s %s\n' "$mark" "$text"
        [[ -z "$fix" ]] || printf '      → %s\n' "$fix"
    done
    [[ -f "$DRACUT" ]] && echo "  ✔ The initramfs is told to include the resume module ($DRACUT)"
    [[ -f "$POLKIT" ]] && echo "  ✔ You may hibernate without a password ($POLKIT)"
    printf '\nWhat setting it up would do:  %s --dry-run\nTo set it up:                sudo %s --apply\n' "$0" "$0"
    exit 0
fi

DRY=0
[[ $MODE == dry ]] && DRY=1
if [[ $EUID -ne 0 && $DRY -eq 0 ]]; then
    echo "Run it as root: sudo $0 --apply" >&2
    exit 1
fi

run() {
    if [[ $DRY -eq 1 ]]; then
        printf 'would run: %s\n' "$*"
    else
        "$@"
    fi
}

backup() {
    # a copy before the first change, never overwriting an older one
    if [[ -f "$1" && ! -e "$1.bak" ]]; then
        run cp -a "$1" "$1.bak"
    fi
}

ram_gib=$(awk '/MemTotal/ { printf "%d", ($2 / 1048576) + 1 }' /proc/meminfo)
SIZE=${SIZE:-$ram_gib}
echo "RAM: about ${ram_gib} GiB; swap file: ${SIZE} GiB at $SWAPFILE"

if [[ -r /sys/kernel/security/lockdown ]] && grep -qE '\[(integrity|confidentiality)\]' /sys/kernel/security/lockdown; then
    echo "Kernel lockdown is on (Secure Boot): the kernel will refuse to hibernate until Secure Boot is off in the firmware."
    if (( ! DRY && ! ANYWAY )); then
        echo "Nothing was changed. Turn Secure Boot off first, or add --anyway to set the rest up now." >&2
        exit 1
    fi
fi

# ----- 1. the swap file
fstype=$(findmnt -no FSTYPE -T /var)
if [[ -f "$SWAPFILE" ]]; then
    echo "Swap file: already there"
else
    if [[ "$fstype" == "btrfs" ]]; then
        if ! btrfs subvolume show "$SWAPDIR" > /dev/null 2>&1; then
            [[ -e "$SWAPDIR" ]] && { echo "$SWAPDIR exists and isn't a Btrfs subvolume: move it aside first." >&2; exit 1; }
            run btrfs subvolume create "$SWAPDIR"
        fi
        run btrfs filesystem mkswapfile --size "${SIZE}g" --uuid clear "$SWAPFILE"
    else
        run mkdir -p "$SWAPDIR"
        run fallocate -l "${SIZE}G" "$SWAPFILE"
        run chmod 600 "$SWAPFILE"
        run mkswap "$SWAPFILE"
    fi
fi
# (its SELinux label, on an older swap file too: without swapfile_t, systemd may not use it)
if command -v semanage > /dev/null && [[ "$(stat -c %C "$SWAPFILE" 2>/dev/null)" != *:swapfile_t:* ]]; then
    semanage fcontext -l 2>/dev/null | grep -qF "$SWAPDIR(/.*)?" || run semanage fcontext -a -t swapfile_t "$SWAPDIR(/.*)?"
    run restorecon -RF "$SWAPDIR"
fi

# ----- 2. /etc/fstab (a low priority: zram stays the swap used day to day)
if grep -qE "^[[:space:]]*${SWAPFILE}[[:space:]]" /etc/fstab; then
    echo "fstab: already lists the swap file"
else
    backup /etc/fstab
    if [[ $DRY -eq 1 ]]; then
        echo "would add to /etc/fstab: $SWAPFILE none swap defaults,pri=0 0 0"
    else
        printf '%s none swap defaults,pri=0 0 0\n' "$SWAPFILE" >> /etc/fstab
    fi
fi
if [[ $DRY -eq 0 ]] && ! swapon --show=NAME --noheadings | grep -qx "$SWAPFILE"; then
    swapon --priority 0 "$SWAPFILE"
fi

# ----- 3. resume= and resume_offset=
uuid=$(findmnt -no UUID -T "$SWAPFILE" 2>/dev/null || true)
if [[ "$fstype" == "btrfs" ]]; then
    offset=$(btrfs inspect-internal map-swapfile -r "$SWAPFILE" 2>/dev/null || true)
else
    offset=$(filefrag -v "$SWAPFILE" 2>/dev/null | awk '$1 == "0:" { sub(/\.\./, "", $4); print $4; exit }' || true)
fi
if [[ -z "$uuid" || -z "$offset" ]]; then
    if [[ $DRY -eq 1 ]]; then
        echo "would set: resume=UUID=<the file system's> resume_offset=<the swap file's>"
    else
        echo "Couldn't read the swap file's UUID or offset; resume= not set." >&2
        exit 1
    fi
else
    args="resume=UUID=$uuid resume_offset=$offset"
    if grep -q -- "resume_offset=$offset" /proc/cmdline 2>/dev/null && grubby --info=DEFAULT | grep -q -- "$args"; then
        echo "Kernel: already resumes from the swap file"
    else
        run grubby --update-kernel=ALL --args="$args"
    fi
fi

# ----- 4. dracut's resume module
if [[ -f "$DRACUT" ]] && grep -q 'resume' "$DRACUT"; then
    echo "dracut: resume module already on"
else
    if [[ $DRY -eq 1 ]]; then
        echo "would write $DRACUT and rebuild the initramfs"
    else
        printf '# MK Workstation: hibernation (scripts/setup-hibernate.sh)\nadd_dracutmodules+=" resume "\n' > "$DRACUT"
        dracut -f
    fi
fi

# ----- 5. polkit: an active, local session may hibernate
rule='// MK Workstation (scripts/setup-hibernate.sh): an active, local session may hibernate.
polkit.addRule(function (action, subject) {
    if ((action.id == "org.freedesktop.login1.hibernate" ||
         action.id == "org.freedesktop.login1.hibernate-multiple-sessions" ||
         action.id == "org.freedesktop.login1.handle-hibernate-key") &&
        subject.active && subject.local) {
        return polkit.Result.YES;
    }
});'
if [[ -f "$POLKIT" ]] && [[ "$(cat "$POLKIT")" == "$rule" ]]; then
    echo "polkit: rule already in place"
else
    backup "$POLKIT"
    if [[ $DRY -eq 1 ]]; then
        echo "would write $POLKIT"
    else
        printf '%s\n' "$rule" > "$POLKIT"
        chmod 644 "$POLKIT"
    fi
fi

echo
if (( DRY )); then
    echo "Nothing was changed. To do it: sudo $0 --apply"
else
    cat << EOF
Done. Restart, then check: sudo $0 --check

To undo it all later:
  sudo grubby --update-kernel=ALL --remove-args="resume resume_offset"
  sudo swapoff $SWAPFILE; sudo sed -i '\\#^$SWAPFILE #d' /etc/fstab; sudo rm $SWAPFILE
  sudo rm -f $DRACUT $POLKIT; sudo dracut -f
EOF
fi
