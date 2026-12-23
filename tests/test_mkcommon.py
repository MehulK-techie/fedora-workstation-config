"""Unit tests for apps/common/mkcommon (run by scripts/verify.sh; plain unittest, no GTK).

  python3 -m unittest discover -s tests
"""
import importlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "apps/common"))


def write(root, path, text):
    target = Path(root) / path.lstrip("/")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)


class FakeLaptop:
    """A sysfs tree under a temp folder: one battery, one adapter, optionally ideapad."""

    def __init__(self, status, capacity, ac, conservation=None):
        self.dir = tempfile.TemporaryDirectory()
        r = self.dir.name
        write(r, "/sys/class/power_supply/BAT0/type", "Battery\n")
        write(r, "/sys/class/power_supply/BAT0/status", status + "\n")
        write(r, "/sys/class/power_supply/BAT0/capacity", f"{capacity}\n")
        write(r, "/sys/class/power_supply/ADP0/type", "Mains\n")
        write(r, "/sys/class/power_supply/ADP0/online", "1\n" if ac else "0\n")
        if conservation is not None:
            write(r, "/sys/bus/platform/drivers/ideapad_acpi/VPC2004:00/conservation_mode",
                  "1\n" if conservation else "0\n")

    def __enter__(self):
        os.environ["MK_SYSFS_ROOT"] = self.dir.name
        import mkcommon.hardware as hw
        return importlib.reload(hw)

    def __exit__(self, *exc):
        os.environ.pop("MK_SYSFS_ROOT", None)
        self.dir.cleanup()


class BatteryState(unittest.TestCase):
    def test_conservation_plugged_in_is_never_unplugged(self):
        with FakeLaptop("Not charging", 79, ac=True, conservation=True) as hw:
            b = hw.battery()
        self.assertEqual(b["state"], "conservation")
        self.assertEqual(b["label"], "Plugged In · Conservation")
        self.assertTrue(b["ac"])

    def test_conservation_reported_as_discharging_by_firmware(self):
        # some firmware says Discharging at the cap while on AC: still plugged in
        with FakeLaptop("Discharging", 80, ac=True, conservation=True) as hw:
            self.assertEqual(hw.battery()["state"], "conservation")

    def test_charging(self):
        with FakeLaptop("Charging", 40, ac=True, conservation=False) as hw:
            self.assertEqual(hw.battery()["label"], "Charging")

    def test_charging_below_cap_with_conservation_on(self):
        with FakeLaptop("Charging", 50, ac=True, conservation=True) as hw:
            self.assertEqual(hw.battery()["state"], "charging")

    def test_on_battery(self):
        with FakeLaptop("Discharging", 64, ac=False, conservation=True) as hw:
            b = hw.battery()
        self.assertEqual(b["state"], "discharging")
        self.assertEqual(b["percent"], 64)

    def test_plugged_not_charging_without_conservation(self):
        with FakeLaptop("Not charging", 95, ac=True, conservation=False) as hw:
            self.assertEqual(hw.battery()["label"], "Plugged In · Not Charging")

    def test_no_ideapad_switch(self):
        with FakeLaptop("Full", 100, ac=True) as hw:
            b = hw.battery()
        self.assertIsNone(b["conservation"])
        self.assertEqual(b["state"], "full")

    def test_led(self):
        import mkcommon.hardware as hw
        self.assertEqual(hw.led_for("power-saver"), "quiet")
        self.assertEqual(hw.led_for("balanced"), "balanced")
        self.assertEqual(hw.led_for("performance"), "performance")
        self.assertEqual(hw.led_for(None), "balanced")


class Config(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        os.environ["XDG_CONFIG_HOME"] = self.home.name
        import mkcommon.paths
        import mkcommon.config
        importlib.reload(mkcommon.paths)
        self.config = importlib.reload(mkcommon.config)

    def tearDown(self):
        os.environ.pop("XDG_CONFIG_HOME", None)
        self.home.cleanup()

    def test_defaults_are_valid(self):
        self.assertEqual(self.config.validate(self.config.load()), [])

    def test_boot_profile_defaults_to_balanced(self):
        self.assertEqual(self.config.get("power.bootProfile"), "balanced")
        self.assertFalse(self.config.get("power.smartSwitching"))

    def test_set_and_get(self):
        self.config.set("preset", "hypr-minimal")
        self.assertEqual(self.config.get("preset"), "hypr-minimal")
        data = json.loads((Path(self.home.name) / "mk-workstation/config.json").read_text())
        self.assertEqual(data, {"preset": "hypr-minimal"})     # only what you changed

    def test_rejects_bad_values(self):
        with self.assertRaises(ValueError):
            self.config.set("preset", "neon")
        with self.assertRaises(ValueError):
            self.config.set("power.lowPercent", 90)
        with self.assertRaises(ValueError):
            self.config.set("unknownKey", 1)

    def test_presets_cover_schema(self):
        enum = self.config.schema()["properties"]["preset"]["enum"]
        for name in enum:
            data = json.loads((REPO / f"presets/{name}.json").read_text())
            self.assertIn("engine", data)
            self.assertEqual(data["engine"]["shell-preset"], name)


class Apply(unittest.TestCase):
    def test_disabled_modules_and_overrides(self):
        from mkcommon import apply, config
        cfg = config.merge(config.defaults(), {"modules": {"dock": False}, "shell": {"dockIconSize": 60},
                                               "preset": "hypr-minimal"})
        values = apply.engine_values(cfg)
        self.assertEqual(values["disabled-modules"], ["dock", "liveWallpaper"])   # (the live wallpaper is off by default)
        self.assertEqual(values["dock-icon-size"], 60)
        self.assertEqual(values["top-bar-style"], "islands")
        self.assertEqual(apply.gvariant([]), "@as []")
        self.assertEqual(apply.gvariant("it's"), "'it\\'s'")

    def test_hidden_apps(self):
        from mkcommon import apply, config
        cfg = config.merge(config.defaults(), {"apps": {"tour": False}})
        self.assertEqual(apply.hidden_apps(cfg), ["io.github.mehulk.MkTour"])
        cfg = config.merge(config.defaults(), {"apps": {"notes": False}})
        self.assertEqual(apply.hidden_apps(cfg), ["io.github.mehulk.MkNotes", "io.github.mehulk.MkNotesStudio"])


if __name__ == "__main__":
    unittest.main()
