#!/usr/bin/env bash
# profiles/hardware/generic.sh: hardware tuning for any Fedora computer, adapted to what it finds.
# setup.sh runs it (as root) when the profile is generic; the Legion profile runs these same steps
# first. Every step reads ~/.config/mk-workstation/config.json ("hardware", "power") and is safe
# to run twice. DRY_RUN=1 prints what it would do and changes nothing.
#
#   1. codecs       RPM Fusion ffmpeg, GStreamer plugins, VA-API for the GPUs present
#   2. graphics     Vulkan; switcheroo-control on dual-GPU machines (GNOME's "Launch using
#                   Discrete GPU" and bin/mk-gpu-run)
#   3. gamemode     Feral GameMode (games and mk-gpu-run --game ask for it)
#   4. memory       zram size (only when Fedora's default file is absent; never edits yours)
#   5. sysrq        Magic SysRq safe subset: sync, remount read-only, kill, reboot (240)
#   6. power        a power-profiles service (tuned-ppd) that boots into Balanced
#   7. cpu          amd_pstate / intel_pstate check (reported, never changed: no kernel args)
# shellcheck source=../../core/lib.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/lib.sh"

gpu_vendors() {
    lspci 2> /dev/null | grep -iE 'vga|3d|display' | grep -oiE 'nvidia|amd|ati|intel' \
        | tr '[:upper:]' '[:lower:]' | sed 's/^ati$/amd/' | sort -u
}

has_gpu() { gpu_vendors | grep -qx "$1"; }

hw_codecs() {
    [[ "$(mk_config_get hardware.codecs true)" == true ]] || { mk_info "Codecs: off in config.json"; return 0; }
    echo "==> Multimedia codecs and hardware video decoding"
    if ! rpm -q rpmfusion-free-release &> /dev/null; then
        mk_warn "RPM Fusion isn't enabled: run sudo ./setup.sh --core first"
        return 0
    fi
    swap_pkg ffmpeg-free ffmpeg
    # RPM Fusion's own recipe: the multimedia group from their repos, minus PackageKit's plugin
    run dnf group upgrade -y multimedia --setopt=install_weak_deps=False \
        --exclude=PackageKit-gstreamer-plugin &> /dev/null || true
    ensure_pkgs gstreamer1-plugins-bad-freeworld gstreamer1-plugins-ugly gstreamer1-plugin-libav \
        gstreamer1-plugin-openh264 || true
    if has_gpu amd; then
        swap_pkg mesa-va-drivers mesa-va-drivers-freeworld
        # (VDPAU: only where Fedora still ships the stock driver to replace)
        rpm -q mesa-vdpau-drivers &> /dev/null && swap_pkg mesa-vdpau-drivers mesa-vdpau-drivers-freeworld
        mk_log "AMD: VA-API decoding on the integrated GPU (cool, quiet video playback)"
    fi
    if has_gpu intel; then
        ensure_pkgs intel-media-driver && mk_log "Intel: VA-API decoding"
    fi
    if has_gpu nvidia; then
        ensure_pkgs libva-nvidia-driver && mk_log "NVIDIA: NVDEC through VA-API (libva-nvidia-driver)"
    fi
}

hw_graphics() {
    echo "==> Graphics"
    ensure_pkgs vulkan-loader mesa-vulkan-drivers vulkan-tools || true
    if (( $(gpu_vendors | wc -l) > 1 )); then
        ensure_pkgs switcheroo-control || true
        run systemctl enable --now switcheroo-control.service &> /dev/null \
            || mk_warn "switcheroo-control didn't start (no 'Launch using Discrete GPU')"
        mk_log "Two GPUs: apps start on the integrated one; mk-gpu-run APP (or right-click > Launch using Discrete GPU) for the other"
    fi
}

hw_gamemode() {
    [[ "$(mk_config_get hardware.gamemode true)" == true ]] || return 0
    ensure_pkgs gamemode && mk_log "GameMode installed (gamemoderun, mk-gpu-run --game)"
}

hw_memory() {
    [[ "$(mk_config_get hardware.zram auto)" == auto ]] || return 0
    local conf=/etc/systemd/zram-generator.conf
    if [[ -f "$conf" ]]; then
        mk_info "zram: $conf is yours, left as it is"
        return 0
    fi
    # Fedora's default is min(RAM, 8 GB). Half the RAM, up to 16 GB, with zstd suits 16-64 GB laptops.
    if put "$conf" "# MK Workstation (profiles/hardware/generic.sh). Delete this file for Fedora's default.
[zram0]
zram-size = min(ram / 2, 16384)
compression-algorithm = zstd"; then
        mk_log "zram: half the RAM (up to 16 GB), zstd; takes effect after a reboot"
    fi
}

hw_sysrq() {
    [[ "$(mk_config_get hardware.sysrq true)" == true ]] || return 0
    # 16 sync + 32 remount read-only + 64 signal/kill (Alt+SysRq+F: OOM kill) + 128 reboot.
    # No raw keyboard, no memory dumps, no debugging keys.
    if put /etc/sysctl.d/90-mk-sysrq.conf "# MK Workstation: Magic SysRq safety net (Alt+SysRq+F kills the biggest program;
# R E I S U B reboots safely). Delete this file for Fedora's default (16, sync only).
kernel.sysrq = 240"; then
        run sysctl -q -p /etc/sysctl.d/90-mk-sysrq.conf || true
        mk_log "Magic SysRq: sync, remount, kill, reboot (Alt+SysRq+F for a frozen desktop)"
    fi
}

hw_power() {
    echo "==> Power modes"
    if ! rpm -q tuned-ppd &> /dev/null && ! rpm -q power-profiles-daemon &> /dev/null; then
        ensure_pkgs tuned-ppd || true
    fi
    if rpm -q tuned-ppd &> /dev/null; then
        run systemctl enable --now tuned tuned-ppd &> /dev/null || mk_warn "tuned-ppd didn't start"
        local ppd=/etc/tuned/ppd.conf boot
        boot=$(mk_config_get power.bootProfile balanced)
        [[ "$boot" == keep ]] && boot=balanced
        if [[ -f "$ppd" ]] && ! grep -qx "default=$boot" "$ppd"; then
            backup_once "$ppd"
            run sed -i -E "s/^default=.*/default=$boot/" "$ppd"
            run systemctl try-restart tuned-ppd &> /dev/null || true
            mk_log "tuned-ppd starts in ${boot^} (was: $(grep -m1 '^default=' "$ppd.bak" 2> /dev/null || echo '?'))"
        else
            mk_info "tuned-ppd default: $boot"
        fi
    elif rpm -q power-profiles-daemon &> /dev/null; then
        run systemctl enable --now power-profiles-daemon &> /dev/null || mk_warn "power-profiles-daemon didn't start"
    fi
}

hw_cpu() {
    local status
    if status=$(cat /sys/devices/system/cpu/amd_pstate/status 2> /dev/null); then
        if [[ "$status" == active ]]; then
            mk_info "AMD P-State: active (EPP follows the power mode)"
        else
            mk_warn "AMD P-State is '$status', not active. Fedora uses active by default on Zen 2 and newer; if you added amd_pstate=$status yourself, remove it with: sudo grubby --update-kernel=ALL --remove-args=amd_pstate (Windows is unaffected)"
        fi
    elif [[ -d /sys/devices/system/cpu/intel_pstate ]]; then
        mk_info "Intel P-State: $(cat /sys/devices/system/cpu/intel_pstate/status 2> /dev/null || echo '?')"
    fi
}

generic_main() {
    hw_codecs
    hw_graphics
    hw_gamemode
    hw_memory
    hw_sysrq
    hw_power
    hw_cpu
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    set -euo pipefail
    [[ "${1:-}" == --dry-run ]] && DRY_RUN=1
    if (( !DRY_RUN )) && [[ $EUID -ne 0 ]]; then
        echo "Run it as root (sudo ./setup.sh does), or with --dry-run" >&2
        exit 1
    fi
    echo "==> Hardware profile: generic"
    generic_main
    (( ${#MK_WARNINGS[@]} )) && printf '    ! %s\n' "${MK_WARNINGS[@]}"
    exit 0
fi
