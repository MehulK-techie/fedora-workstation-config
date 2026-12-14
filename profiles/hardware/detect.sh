#!/usr/bin/env bash
# profiles/hardware/detect.sh: which hardware profile fits this computer.
#
#   detect.sh            prints legion or generic
#   detect.sh --explain  also prints what it saw
#
# legion: a Lenovo whose DMI product_family / product_version says Legion (the profile itself
# adapts to the GPUs it finds: AMD or Intel iGPU, NVIDIA or not). Everything else: generic.
# MK_SYSFS_ROOT points the DMI reads elsewhere (tests).
set -euo pipefail
ROOT=${MK_SYSFS_ROOT:-}
dmi() { cat "$ROOT/sys/class/dmi/id/$1" 2> /dev/null || true; }

vendor=$(dmi sys_vendor)
family="$(dmi product_family) $(dmi product_version)"
gpus=$(lspci 2> /dev/null | grep -iE 'vga|3d|display' || true)

profile=generic
if [[ "${vendor^^}" == LENOVO* && "${family,,}" == *legion* ]]; then
    profile=legion
fi

if [[ "${1:-}" == --explain ]]; then
    echo "vendor:  ${vendor:-?}"
    echo "family:  ${family# }"
    echo "gpus:    $(grep -oiE 'nvidia|amd|ati|intel' <<< "$gpus" | tr '[:upper:]' '[:lower:]' | sort -u | tr '\n' ' ')"
    echo "cpu:     $(grep -m1 'model name' /proc/cpuinfo 2> /dev/null | cut -d: -f2- | sed 's/^ //')"
    echo "profile: $profile"
else
    echo "$profile"
fi
