"""Write a fake sysfs tree for screenshots and tests: a Lenovo Legion (Ryzen + RTX) plugged
in with conservation holding the charge at 79 %, its RTX asleep.

  python3 tests/fixtures/make_sysfs.py DIR      then MK_SYSFS_ROOT=DIR
"""
import sys
from pathlib import Path

FILES = {
    "sys/class/dmi/id/sys_vendor": "LENOVO",
    "sys/class/dmi/id/product_family": "Legion 5 15ARH7H",
    "sys/class/dmi/id/product_version": "Legion 5 15ARH7H",
    "sys/class/dmi/id/product_name": "82RD",
    "sys/class/power_supply/BAT0/type": "Battery",
    "sys/class/power_supply/BAT0/status": "Not charging",
    "sys/class/power_supply/BAT0/capacity": "79",
    "sys/class/power_supply/ADP0/type": "Mains",
    "sys/class/power_supply/ADP0/online": "1",
    "sys/bus/platform/drivers/ideapad_acpi/VPC2004:00/conservation_mode": "1",
    "sys/firmware/acpi/platform_profile": "balanced",
    "sys/firmware/acpi/platform_profile_choices": "quiet balanced performance",
    "sys/class/hwmon/hwmon0/name": "k10temp",
    "sys/class/hwmon/hwmon0/temp1_label": "Tctl",
    "sys/class/hwmon/hwmon0/temp1_input": "51250",
    "sys/class/hwmon/hwmon1/name": "amdgpu",
    "sys/class/hwmon/hwmon1/temp1_label": "edge",
    "sys/class/hwmon/hwmon1/temp1_input": "44000",
    "sys/class/drm/card1/device/gpu_busy_percent": "6",
    "sys/bus/pci/devices/0000:01:00.0/class": "0x030000",
    "sys/bus/pci/devices/0000:01:00.0/vendor": "0x10de",
    "sys/bus/pci/devices/0000:01:00.0/power/runtime_status": "suspended",
    "sys/bus/pci/devices/0000:05:00.0/class": "0x030000",
    "sys/bus/pci/devices/0000:05:00.0/vendor": "0x1002",
}


def main(root):
    for rel, text in FILES.items():
        path = Path(root) / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
