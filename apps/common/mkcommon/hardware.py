"""Read-only hardware helpers for MK apps: battery and AC, Lenovo conservation
mode, the power profile, CPU/GPU load and temperatures, and the machine's
identity. Nothing here writes to sysfs or needs root; changes go through
mk-legion-helper (polkit) and the PowerProfiles D-Bus service.

Every path is read under SYSFS (MK_SYSFS_ROOT overrides it, for tests and
scripts/verify.sh fixtures). Nothing here wakes a sleeping NVIDIA GPU: its
stats are read only while the GPU is already awake (runtime_status active).
"""
import glob
import os
import shutil
import subprocess
import time

SYSFS = os.environ.get("MK_SYSFS_ROOT", "")
PROC = os.environ.get("MK_PROC_ROOT", "/proc")

PCI_VENDORS = {"0x10de": "nvidia", "0x1002": "amd", "0x8086": "intel"}
LED = {"power-saver": "quiet", "quiet": "quiet", "low-power": "quiet", "cool": "quiet",
       "balanced": "balanced", "balanced-performance": "balanced",
       "performance": "performance"}
PROFILE_LABEL = {"power-saver": "Quiet", "balanced": "Balanced", "performance": "Performance"}


def _p(path):
    return SYSFS + path


def read(path, default=None):
    try:
        with open(_p(path), encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return default


def _glob(pattern):
    return sorted(glob.glob(_p(pattern)))


def _strip(path):
    return path[len(SYSFS):] if SYSFS and path.startswith(SYSFS) else path


# ── identity ────────────────────────────────────────────────────────────────
def dmi():
    base = "/sys/class/dmi/id/"
    return {k: read(base + k, "") for k in ("sys_vendor", "product_family", "product_name", "product_version")}


def model_name():
    d = dmi()
    # Lenovo puts the marketing name ("Legion 5 15ARH05") in product_version
    if d["sys_vendor"].upper().startswith("LENOVO") and d["product_version"]:
        return d["product_version"]
    return " ".join(x for x in (d["sys_vendor"], d["product_name"]) if x) or "This computer"


def is_legion():
    d = dmi()
    return "legion" in (d["product_family"] + " " + d["product_version"]).lower()


def gpus():
    """[{vendor, slot, path}] for every display controller on PCI."""
    found = []
    for dev in _glob("/sys/bus/pci/devices/*"):
        cls = read(_strip(dev) + "/class", "")
        if cls.startswith("0x03"):
            vendor = PCI_VENDORS.get(read(_strip(dev) + "/vendor", ""), "other")
            found.append({"vendor": vendor, "slot": os.path.basename(dev), "path": _strip(dev)})
    return found


def hardware_profile():
    """legion, or generic (the same rule as profiles/hardware/detect.sh)."""
    vendors = {g["vendor"] for g in gpus()}
    return "legion" if is_legion() and "nvidia" in vendors else "generic"


# ── battery, AC and conservation ────────────────────────────────────────────
def _supplies(kind):
    return [s for s in _glob("/sys/class/power_supply/*")
            if read(_strip(s) + "/type", "") == kind]


def ac_online():
    """True/False, or None on a desktop with no mains supply listed."""
    mains = _supplies("Mains")
    if not mains:
        return None
    return any(read(_strip(s) + "/online") == "1" for s in mains)


def conservation_path():
    for path in _glob("/sys/bus/platform/drivers/ideapad_acpi/VPC2004:*/conservation_mode"):
        return _strip(path)
    return None


def conservation():
    """True/False, or None when this laptop has no conservation switch."""
    path = conservation_path()
    if path:
        value = read(path)
        return None if value is None else value == "1"
    # newer kernels: the generic power_supply charge type (Long_Life = conservation)
    for bat in _supplies("Battery"):
        types = read(_strip(bat) + "/charge_types")
        if types:
            active = [t.strip("[]") for t in types.split() if t.startswith("[")]
            return bool(active) and active[0] == "Long_Life"
    return None


def battery():
    """The battery as the bar and Control Center show it, or None (no battery).

    state: charging | discharging | full | conservation | plugged
    label: what to show; while on AC it never says discharging/unplugged.
    """
    bats = _supplies("Battery")
    if not bats:
        return None
    b = _strip(bats[0])
    status = read(b + "/status", "Unknown")
    try:
        percent = int(read(b + "/capacity", "0"))
    except ValueError:
        percent = 0
    ac = ac_online()
    cons = conservation()
    if ac is None:
        ac = status in ("Charging", "Full", "Not charging")
    if ac and cons and status != "Charging":
        state, label = "conservation", "Plugged In · Conservation"
    elif ac and status == "Charging":
        state, label = "charging", "Charging"
    elif ac and status == "Full":
        state, label = "full", "Plugged In · Full"
    elif ac:
        state, label = "plugged", "Plugged In · Not Charging"
    else:
        state, label = "discharging", "On Battery"
    return {"percent": percent, "status": status, "ac": bool(ac), "conservation": cons,
            "state": state, "label": label, "name": os.path.basename(b)}


# ── power profile ───────────────────────────────────────────────────────────
def platform_profile():
    return read("/sys/firmware/acpi/platform_profile")


def platform_profile_choices():
    return (read("/sys/firmware/acpi/platform_profile_choices", "") or "").split()


def _ppd_proxy():
    from gi.repository import Gio
    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
    for name, path in (("org.freedesktop.UPower.PowerProfiles", "/org/freedesktop/UPower/PowerProfiles"),
                       ("net.hadess.PowerProfiles", "/net/hadess/PowerProfiles")):
        proxy = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, None, name, path, name, None)
        if proxy.get_name_owner():
            return proxy
    return None


def power_profile():
    """(profile, available) from power-profiles-daemon / tuned-ppd, or (None, [])."""
    try:
        proxy = _ppd_proxy()
        if proxy is None:
            return None, []
        active = proxy.get_cached_property("ActiveProfile")
        profiles = proxy.get_cached_property("Profiles")
        names = [p["Profile"] for p in profiles.unpack()] if profiles else []
        return (active.unpack() if active else None), names
    except Exception:
        return None, []


def set_power_profile(profile):
    """Through D-Bus, as GNOME's own menu and Fn+Q do (no root, no polkit prompt)."""
    from gi.repository import Gio, GLib
    proxy = _ppd_proxy()
    if proxy is None:
        raise RuntimeError("No power-profiles service (install tuned-ppd)")
    proxy.call_sync("org.freedesktop.DBus.Properties.Set",
                    GLib.Variant("(ssv)", (proxy.get_interface_name(), "ActiveProfile",
                                           GLib.Variant("s", profile))),
                    Gio.DBusCallFlags.NONE, -1, None)


def led_for(profile):
    """quiet / balanced / performance: the colour of a Legion's power LED for a profile."""
    return LED.get(profile or "", "balanced")


# ── load and temperatures ───────────────────────────────────────────────────
_last_cpu = None


def cpu_percent():
    """CPU use since the previous call (0-100), from /proc/stat."""
    global _last_cpu
    try:
        with open(os.path.join(PROC, "stat"), encoding="utf-8") as f:
            fields = [int(x) for x in f.readline().split()[1:]]
    except (OSError, ValueError):
        return None
    idle, total = fields[3] + fields[4], sum(fields)
    prev, _last_cpu = _last_cpu, (idle, total)
    if not prev or total == prev[1]:
        return None
    return round(100 * (1 - (idle - prev[0]) / (total - prev[1])), 1)


def _hwmon(*names):
    for mon in _glob("/sys/class/hwmon/hwmon*"):
        if read(_strip(mon) + "/name") in names:
            return _strip(mon)
    return None


def _temp(mon, labels=None):
    if not mon:
        return None
    inputs = _glob(mon + "/temp*_input")
    if labels:
        for path in inputs:
            if read(_strip(path).replace("_input", "_label"), "") in labels:
                inputs = [path]
                break
    for path in inputs:
        try:
            return round(int(read(_strip(path))) / 1000, 1)
        except (TypeError, ValueError):
            continue
    return None


def cpu_temp():
    return _temp(_hwmon("k10temp", "zenpower", "coretemp", "cpu_thermal", "acpitz"), ("Tctl", "Tdie", "Package id 0"))


def amd_gpu():
    mon = _hwmon("amdgpu")
    if not mon:
        return None
    busy = None
    for dev in _glob("/sys/class/drm/card*/device/gpu_busy_percent"):
        try:
            busy = int(read(_strip(dev)))
            break
        except (TypeError, ValueError):
            pass
    return {"temp": _temp(mon, ("edge",)), "busy": busy}


def nvidia_gpu():
    """{awake, temp, busy, power} without waking the GPU, or None when there is none."""
    cards = [g for g in gpus() if g["vendor"] == "nvidia"]
    if not cards:
        return None
    status = read(cards[0]["path"] + "/power/runtime_status", "active")
    info = {"awake": status == "active", "temp": None, "busy": None, "power": None, "status": status}
    if info["awake"] and shutil.which("nvidia-smi"):
        try:
            out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu,utilization.gpu,power.draw",
                                  "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=2)
            temp, busy, power = [x.strip() for x in out.stdout.splitlines()[0].split(",")]
            info.update(temp=float(temp), busy=float(busy), power=float(power) if power[:1].isdigit() else None)
        except (OSError, ValueError, IndexError, subprocess.SubprocessError):
            pass
    return info


def memory():
    try:
        with open(os.path.join(PROC, "meminfo"), encoding="utf-8") as f:
            info = {line.split(":")[0]: int(line.split()[1]) for line in f}
        total, avail = info["MemTotal"], info["MemAvailable"]
        return {"total_gb": round(total / 1048576, 1), "used_percent": round(100 * (1 - avail / total), 1)}
    except (OSError, KeyError, ValueError, ZeroDivisionError):
        return None


def snapshot():
    """Everything the dashboard shows, in one dict (cheap: sysfs reads only)."""
    profile, available = power_profile()
    return {"time": time.time(), "model": model_name(), "battery": battery(),
            "profile": profile, "profiles": available, "led": led_for(profile or platform_profile()),
            "platform_profile": platform_profile(), "cpu": cpu_percent(), "cpu_temp": cpu_temp(),
            "amd_gpu": amd_gpu(), "nvidia_gpu": nvidia_gpu(), "memory": memory()}


if __name__ == "__main__":
    import json
    import sys
    json.dump(snapshot(), sys.stdout, indent=2)
    print()
