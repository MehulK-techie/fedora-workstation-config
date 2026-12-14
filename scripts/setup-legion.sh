#!/usr/bin/env bash
# Lenovo Legion: brightness, power modes, battery conservation, Fn Lock and the NVIDIA driver.
#
#   sudo ./scripts/setup-legion.sh               on a Legion (checked by DMI), else it stops
#   sudo ./scripts/setup-legion.sh --force       on another Lenovo with the ideapad driver too
#   sudo ./scripts/setup-legion.sh --no-nvidia   everything but the NVIDIA driver
# (setup.sh runs it by itself on a Legion, and with --legion.)
#
# What it does, each step only if it isn't done already (safe to run again):
#   1. brightnessctl and ddcutil; i2c-dev at boot, so external monitors' brightness works (DDC/CI)
#   2. a udev rule so the video group may set the screen's brightness, and you in that group
#   3. the kernel's backlight choice: only when the screen has NO backlight interface at all and
#      the firmware has NVIDIA's WMI backlight (Legion in dGPU-only / MUX mode), acpi_backlight=
#      nvidia_wmi_ec is added with grubby (undo: sudo grubby --update-kernel=ALL --remove-args=acpi_backlight)
#   4. a power-profiles service (tuned-ppd, Fedora's own), which Fn+Q and GNOME's Power Mode use
#   5. mk-legion-helper and its polkit rule: battery conservation and Fn Lock without a password
#      for administrators at the computer (assets/polkit/50-mk-legion.rules)
#   6. with an NVIDIA GPU: RPM Fusion's akmod-nvidia, CUDA, nvidia-powerd and VA-API decoding,
#      the suspend/resume services, and what to do once if Secure Boot is on
# It never installs out-of-tree kernel modules (LenovoLegionLinux): if you have legion_laptop
# loaded, mk-legion status says so and its own tools keep the fan curves.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

FORCE=0 NVIDIA=1
for arg in "$@"; do
    case "$arg" in
        --force) FORCE=1 ;;
        --no-nvidia) NVIDIA=0 ;;
        -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "[-] Unknown option: $arg" >&2; exit 2 ;;
    esac
done
if [[ $EUID -ne 0 ]]; then
    echo "Run it with sudo: sudo $0" >&2
    exit 1
fi
REAL_USER=${SUDO_USER:-}
[[ "$REAL_USER" == root ]] && REAL_USER=""
WARN=()

is_legion() {
    local vendor family
    vendor=$(cat /sys/class/dmi/id/sys_vendor 2> /dev/null || true)
    family="$(cat /sys/class/dmi/id/product_version /sys/class/dmi/id/product_family 2> /dev/null || true)"
    [[ "$vendor" == LENOVO && "$family" == *Legion* ]]
}
if ! is_legion && (( !FORCE )); then
    echo "    Not a Lenovo Legion ($(cat /sys/class/dmi/id/sys_vendor 2> /dev/null || echo "?") $(cat /sys/class/dmi/id/product_version 2> /dev/null || echo "?")): nothing to do (--force to run anyway)."
    exit 0
fi
echo "==> Lenovo $(cat /sys/class/dmi/id/product_version 2> /dev/null || echo Legion)"

ensure_pkgs() {
    local missing=() pkg
    for pkg in "$@"; do
        rpm -q "$pkg" &> /dev/null || missing+=("$pkg")
    done
    (( ${#missing[@]} )) || return 0
    dnf install -y "${missing[@]}" || { WARN+=("Could not install: ${missing[*]}"); return 1; }
}

# writes CONTENT to FILE only when it differs (our own files: no backup needed, nothing doubled)
put() {
    local file=$1 content=$2
    if [[ -f "$file" ]] && [[ "$(cat "$file")" == "$content" ]]; then
        return 1
    fi
    install -d "$(dirname "$file")"
    printf '%s\n' "$content" > "$file"
    return 0
}

# 1. brightness tools, and DDC/CI for external monitors
echo "==> Brightness"
ensure_pkgs brightnessctl ddcutil || true
if put /etc/modules-load.d/mk-i2c-dev.conf "# MK Workstation (setup-legion.sh): external monitors' brightness over DDC/CI
i2c-dev"; then
    echo "    [+] i2c-dev loads at boot"
fi
modprobe i2c-dev 2> /dev/null || true

# 2. the backlight without sudo: brightnessctl's own udev rule, for the video group
if put /etc/udev/rules.d/90-mk-backlight.rules '# MK Workstation (setup-legion.sh): the video group may set screen and keyboard brightness
ACTION=="add", SUBSYSTEM=="backlight", RUN+="/bin/chgrp video /sys/class/backlight/%k/brightness", RUN+="/bin/chmod g+w /sys/class/backlight/%k/brightness"
ACTION=="add", SUBSYSTEM=="leds", RUN+="/bin/chgrp video /sys/class/leds/%k/brightness", RUN+="/bin/chmod g+w /sys/class/leds/%k/brightness"'; then
    udevadm control --reload 2> /dev/null || true
    udevadm trigger --action=add --subsystem-match=backlight --subsystem-match=leds 2> /dev/null || true
    echo "    [+] Brightness without sudo (udev rule for the video group)"
fi
if [[ -n "$REAL_USER" ]] && ! id -nG "$REAL_USER" | tr ' ' '\n' | grep -qx video; then
    if usermod -aG video "$REAL_USER"; then
        echo "    [+] $REAL_USER added to the video group (takes effect at next login)"
    fi
fi

# 3. the kernel's backlight interface: changed only when there is none
mapfile -t BACKLIGHTS < <(ls /sys/class/backlight 2> /dev/null || true)
if (( ${#BACKLIGHTS[@]} )); then
    echo "    [=] Backlight: ${BACKLIGHTS[*]}"
elif grep -q 'acpi_backlight=' /proc/cmdline; then
    WARN+=("No backlight interface although acpi_backlight is set ($(grep -o 'acpi_backlight=[^ ]*' /proc/cmdline)): check BIOS graphics mode")
elif compgen -G "/sys/bus/wmi/devices/603E9613-EF25-4338-A3D0-C46177516DB7*" > /dev/null; then
    if command -v grubby > /dev/null; then
        [[ -f /etc/default/grub && ! -e /etc/default/grub.bak ]] && cp -a /etc/default/grub /etc/default/grub.bak
        if grubby --update-kernel=ALL --args=acpi_backlight=nvidia_wmi_ec; then
            echo "    [+] acpi_backlight=nvidia_wmi_ec added (dGPU mode); brightness works after a reboot"
        else
            WARN+=("grubby could not add acpi_backlight=nvidia_wmi_ec")
        fi
    fi
else
    WARN+=("No backlight interface and no NVIDIA WMI backlight: brightness keys won't work until the GPU driver loads (see mk-legion status)")
fi

# 4. power modes (Quiet / Balanced / Performance): Fedora's tuned-ppd, or power-profiles-daemon if that's what's installed
echo "==> Power modes"
if rpm -q tuned-ppd &> /dev/null; then
    systemctl enable --now tuned tuned-ppd &> /dev/null || WARN+=("tuned-ppd didn't start")
elif rpm -q power-profiles-daemon &> /dev/null; then
    systemctl enable --now power-profiles-daemon &> /dev/null || WARN+=("power-profiles-daemon didn't start")
else
    if ensure_pkgs tuned-ppd; then
        systemctl enable --now tuned tuned-ppd &> /dev/null || WARN+=("tuned-ppd didn't start")
    fi
fi
if [[ -r /sys/firmware/acpi/platform_profile ]]; then
    echo "    [=] Firmware profiles: $(cat /sys/firmware/acpi/platform_profile_choices 2> /dev/null) (now $(cat /sys/firmware/acpi/platform_profile))"
else
    WARN+=("The firmware exposes no platform profile: power modes only change CPU settings")
fi

# 5. the helper for battery conservation, the charge limit and Fn Lock
echo "==> Battery conservation and Fn Lock"
install -D -m 755 "$SCRIPT_DIR/assets/libexec/mk-legion-helper" /usr/local/libexec/mk-legion-helper
install -m 644 "$SCRIPT_DIR/assets/polkit/io.github.mehulk.mk-legion.policy" /usr/share/polkit-1/actions/
# no password for an administrator (wheel) at the computer; everyone else is asked for one
install -D -m 644 "$SCRIPT_DIR/assets/polkit/50-mk-legion.rules" /etc/polkit-1/rules.d/50-mk-legion.rules
if compgen -G "/sys/bus/platform/drivers/ideapad_acpi/VPC2004:*/conservation_mode" > /dev/null; then
    echo "    [+] Conservation mode: mk-legion conservation on (charging stops at ~80 %)"
else
    WARN+=("ideapad_acpi has no conservation_mode here: mk-legion conservation won't work on this model/kernel")
fi

# 6. NVIDIA
if (( NVIDIA )) && lspci 2> /dev/null | grep -iE 'vga|3d|display' | grep -qi nvidia; then
    echo "==> NVIDIA driver (RPM Fusion)"
    if ! rpm -q rpmfusion-nonfree-release &> /dev/null; then
        FEDORA_VER=$(rpm -E %fedora)
        dnf install -y "https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-${FEDORA_VER}.noarch.rpm" \
            "https://mirrors.rpmfusion.org/nonfree/fedora/rpmfusion-nonfree-release-${FEDORA_VER}.noarch.rpm" \
            || WARN+=("RPM Fusion could not be added")
    fi
    if rpm -q rpmfusion-nonfree-release &> /dev/null; then
        # Secure Boot: akmods signs the module with its own key, which the firmware must trust once
        if mokutil --sb-state 2> /dev/null | grep -qi enabled; then
            ensure_pkgs akmods mokutil || true
            [[ -f /etc/pki/akmods/certs/public_key.der ]] || kmodgenca -a &> /dev/null || true
            if [[ -f /etc/pki/akmods/certs/public_key.der ]] && ! mokutil --test-key /etc/pki/akmods/certs/public_key.der 2> /dev/null | grep -qi "already enrolled"; then
                WARN+=("Secure Boot is on: enroll the driver's key once: sudo mokutil --import /etc/pki/akmods/certs/public_key.der (pick a one-time password), reboot, choose Enroll MOK, type it")
            fi
        fi
        ensure_pkgs akmod-nvidia xorg-x11-drv-nvidia-cuda xorg-x11-drv-nvidia-power libva-nvidia-driver || true
        for svc in nvidia-powerd nvidia-suspend nvidia-resume nvidia-hibernate; do
            if systemctl list-unit-files "$svc.service" &> /dev/null; then
                systemctl enable "$svc.service" &> /dev/null || WARN+=("$svc didn't enable")
            fi
        done
        if ! modinfo -F version nvidia &> /dev/null; then
            WARN+=("The NVIDIA module is still building (akmods): wait ~5 minutes, then reboot; check with: modinfo -F version nvidia")
        fi
    fi
fi

lsmod 2> /dev/null | grep -q '^legion_laptop' && echo "    [=] LenovoLegionLinux (legion_laptop) is loaded: fan curves stay with its own tools"

if (( ${#WARN[@]} )); then
    printf '    ! %s\n' "${WARN[@]}"
fi
echo "    Done: mk-legion status shows it all."
