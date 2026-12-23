#!/usr/bin/env python3
"""mk-hypr-radio against fake radios: nmcli, rfkill and bluetoothctl are small scripts here that
keep their state in files, so nothing touches this computer's own radios."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RADIO = Path(__file__).resolve().parent.parent / "bin/mk-hypr-radio"
STUBS = {
    "nmcli": """#!/bin/bash
echo "$*" >> "$T/calls"
case "$*" in
    "-t radio wifi") cat "$T/wifi" ;;
    "radio wifi on") echo enabled > "$T/wifi" ;;
    "radio wifi off") echo disabled > "$T/wifi" ;;
    "radio wwan "*) ;;
    *"TYPE,STATE device") printf 'wifi:connected\\nloopback:unmanaged\\n' ;;
    *"device wifi list"*) printf ' :40:Other\\n*:71:Caf\\\\:e 5G\\n' ;;
    "--ask device wifi connect "*) read -r p; [ "$p" = right ] || { echo "Error: Secrets were required, but not provided."; exit 4; } ;;
    "device wifi connect "*) echo "Error: Secrets were required, but not provided." >&2; exit 4 ;;
esac""",
    "rfkill": """#!/bin/bash
echo "rfkill $*" >> "$T/calls"
v=0; [ "$1" = block ] && v=1
for d in "$T"/rf/rfkill*; do [ "$(cat "$d/type")" = "$2" ] && echo $v > "$d/soft"; done; exit 0""",
    "bluetoothctl": """#!/bin/bash
case "$*" in
    show) echo "Powered: $(cat "$T/bt")" ;;
    "power on") echo yes > "$T/bt" ;;
    "power off") echo no > "$T/bt" ;;
esac""",
}


class Radio(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.t = Path(tmp.name)
        (self.t / "bin").mkdir()
        for name, text in STUBS.items():
            (self.t / "bin" / name).write_text(text)
            (self.t / "bin" / name).chmod(0o755)
        for i, kind in enumerate(("wlan", "bluetooth")):
            d = self.t / f"rf/rfkill{i}"
            d.mkdir(parents=True)
            (d / "type").write_text(kind)
            (d / "soft").write_text("0")
            (d / "hard").write_text("0")
        self.set(wifi="enabled", bt="yes")

    def set(self, **files):
        for name, text in files.items():
            (self.t / name).write_text(text + "\n")

    def radio(self, *args, stdin=""):
        env = {**os.environ, "T": str(self.t), "PATH": f"{self.t}/bin:{os.environ['PATH']}",
               "XDG_STATE_HOME": str(self.t / "state"), "MK_RFKILL_DIR": str(self.t / "rf")}
        return subprocess.run([sys.executable, RADIO, *args], env=env, input=stdin, capture_output=True, text=True, timeout=30)

    def status(self):
        return json.loads(self.radio("status").stdout)

    def test_status(self):
        s = self.status()
        self.assertEqual((s["wifi"], s["ssid"], s["signal"], s["bluetooth"], s["airplane"]), (True, "Caf:e 5G", 71, True, False))

    def test_wifi_off_is_not_airplane(self):
        self.radio("wifi", "off")
        self.radio("bluetooth", "off")
        s = self.status()
        self.assertEqual((s["wifi"], s["bluetooth"], s["airplane"]), (False, False, False))

    def test_airplane_puts_each_radio_back(self):
        for wifi, bt in (("enabled", "yes"), ("enabled", "no"), ("disabled", "yes")):
            with self.subTest(wifi=wifi, bt=bt):
                self.set(wifi=wifi, bt=bt)
                self.radio("airplane", "on")
                s = self.status()
                self.assertEqual((s["wifi"], s["bluetooth"], s["airplane"]), (False, False, True))
                self.radio("airplane", "off")
                s = self.status()
                self.assertEqual((s["wifi"], s["bluetooth"], s["airplane"]), (wifi == "enabled", bt == "yes", False))

    def test_wifi_by_hand_ends_airplane(self):
        self.radio("airplane", "on")
        self.radio("wifi", "on")
        self.assertEqual(self.radio("is", "airplane").stdout.strip(), "false")
        self.assertEqual(self.radio("is", "wifi").stdout.strip(), "true")

    def test_password_never_in_the_arguments(self):
        self.assertEqual(self.radio("join", "Home", stdin="right\n").returncode, 0)
        self.assertNotIn("right", (self.t / "calls").read_text())
        wrong = self.radio("join", "Home", stdin="nope\n")
        self.assertEqual((wrong.returncode, wrong.stdout.strip()), (1, "That password didn't work"))
        self.assertIn("password", self.radio("join", "Home").stdout)


if __name__ == "__main__":
    unittest.main()
