#!/usr/bin/env bash
# profiles/hardware/lenovo-legion-amd-nvidia.sh: a Lenovo Legion (AMD Ryzen + NVIDIA RTX, or
# whatever GPUs it really has). setup.sh runs it as root when detect.sh says legion, or with
# --profile legion. DRY_RUN=1 prints what it would do and changes nothing.
#
#   1. everything in generic.sh: codecs (AMD VA-API for cool video playback, NVDEC), Vulkan,
#      switcheroo-control, GameMode, zram, SysRq, tuned-ppd booting into Balanced, P-State check
#   2. scripts/setup-legion.sh: brightness (and DDC/CI), tuned-ppd, mk-legion-helper, and with an
#      NVIDIA GPU the RPM Fusion driver, CUDA, nvidia-powerd and the suspend services
#      (config.json hardware.nvidiaDriver = skip leaves the driver out)
#      and the polkit rule: conservation / Fn Lock without a password for administrators
#      (wheel) at the computer only
#   3. a check that the RTX can sleep (runtime D3) when nothing uses it
#
# It never edits kernel arguments for performance and never touches the bootloader for
# Windows; the only kernel argument setup-legion.sh may add is the backlight fix, and only
# when the screen has no backlight at all (dGPU-only mode).
# shellcheck source=generic.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/generic.sh"

legion_driver() {
    local args=(--force) nvidia
    nvidia=$(mk_config_get hardware.nvidiaDriver auto)
    [[ "$nvidia" == skip ]] && args+=(--no-nvidia)
    if (( DRY_RUN )); then
        printf '    [dry-run] %s %s\n' "$MK_REPO/scripts/setup-legion.sh" "${args[*]}"
        sed -n '9,19p' "$MK_REPO/scripts/setup-legion.sh" | sed 's/^#/    [dry-run]  /'
        return 0
    fi
    "$MK_REPO/scripts/setup-legion.sh" "${args[@]}" || mk_warn "setup-legion.sh reported problems (see above)"
}

legion_cuda() {
    has_gpu nvidia || return 0
    local cuda
    cuda=$(mk_config_get hardware.cuda auto)
    [[ "$cuda" == skip ]] && return 0
    # (setup-legion.sh installs xorg-x11-drv-nvidia-cuda with the driver; this adds what CUDA,
    # NVENC and Vulkan apps look for at run time)
    rpm -q akmod-nvidia &> /dev/null || return 0
    ensure_pkgs xorg-x11-drv-nvidia-cuda xorg-x11-drv-nvidia-cuda-libs xorg-x11-drv-nvidia-libs.i686 \
        2> /dev/null || true
    mk_log "NVIDIA: CUDA, NVENC/NVDEC and Vulkan run-time libraries"
}

legion_nvidia_pm() {
    has_gpu nvidia || return 0
    # The driver's default (NVreg_DynamicPowerManagement=0x03) powers RTX 30 and newer laptop GPUs
    # off when idle; RPM Fusion ships the udev rule that allows it. Checked, not changed.
    local dev control status
    for dev in /sys/bus/pci/devices/*; do
        [[ "$(cat "$dev/vendor" 2> /dev/null)" == 0x10de && "$(cat "$dev/class" 2> /dev/null)" == 0x03* ]] || continue
        control=$(cat "$dev/power/control" 2> /dev/null || echo '?')
        status=$(cat "$dev/power/runtime_status" 2> /dev/null || echo '?')
        if [[ "$control" == auto ]]; then
            mk_info "NVIDIA $(basename "$dev"): runtime power management on (now $status)"
        else
            mk_warn "NVIDIA $(basename "$dev") never sleeps (power/control=$control): idle battery drain. After the driver is installed and you've rebooted, mk doctor checks again"
        fi
    done
}

legion_main() {
    echo "==> Hardware profile: Lenovo Legion ($(cat /sys/class/dmi/id/product_version 2> /dev/null || echo '?'))"
    generic_main
    echo "==> Legion"
    legion_driver
    legion_cuda
    legion_nvidia_pm
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    set -euo pipefail
    [[ "${1:-}" == --dry-run ]] && DRY_RUN=1
    if (( !DRY_RUN )) && [[ $EUID -ne 0 ]]; then
        echo "Run it as root (sudo ./setup.sh does), or with --dry-run" >&2
        exit 1
    fi
    legion_main
    (( ${#MK_WARNINGS[@]} )) && printf '    ! %s\n' "${MK_WARNINGS[@]}"
    exit 0
fi
