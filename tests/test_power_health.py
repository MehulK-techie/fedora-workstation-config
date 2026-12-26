"""mk doctor's Power & Wake Health (lib/mkworkstation/power_health.py) on made-up computers, and
scripts/setup-hibernate.sh: nothing changes without --apply."""
import importlib.util
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts/setup-hibernate.sh"
spec = importlib.util.spec_from_file_location("power_health", REPO / "lib/mkworkstation/power_health.py")
ph = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ph)

ZRAM = "Filename Type Size Used Priority\n/dev/zram0 partition 8388604 0 100\n"
FILE = ZRAM + "/var/swap/swapfile file 33554428 0 0\n"
ON = "root=UUID=a ro resume=UUID=a resume_offset=533760 quiet"
CLEAN = "Dec 25 21:00:01 kernel: PM: suspend entry (deep)\nDec 25 22:00:01 kernel: PM: suspend exit\n"


class Computer(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        self.said = {"mokutil": "SecureBoot disabled\n", "stat": "system_u:object_r:swapfile_t:s0\n",
                     "btrfs": "533760\n", "journal-1": CLEAN, "journal0": CLEAN}
        self.units = {}
        self.asked = []
        self.put("sys/kernel/security/lockdown", "[none] integrity confidentiality")
        self.put("sys/power/mem_sleep", "s2idle [deep]\n")
        self.put("sys/fs/selinux/enforce", "1")
        self.put("proc/meminfo", "MemTotal:       32000000 kB\n")
        self.put("proc/swaps", ZRAM)
        self.put("proc/cmdline", "root=UUID=a ro quiet")

    def put(self, path, text):
        path = self.root / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def run_(self, *cmd):
        self.asked.append(cmd)
        if cmd[0] == "systemctl":
            return self.units.get(cmd[2].removesuffix(".service"), "")
        if cmd[0] == "journalctl":
            return self.said["journal" + cmd[2]]
        return self.said.get(cmd[0], "")

    def report(self):
        return ph.report(self.root, self.run_)

    def line(self, words):
        found = [entry for entry in self.report() if words in entry[1]]
        self.assertEqual(len(found), 1, f"{words!r} in {self.report()}")
        return found[0]

    def warnings(self):
        return [text for level, text, _fix in self.report() if level == "warn"]

    def nvidia(self, **params):
        self.put("proc/driver/nvidia/version", "NVRM version: NVIDIA UNIX Open Kernel Module for x86_64  595.84  Release Build\n")
        self.put("proc/driver/nvidia/params", "".join(f"{k}: {v}\n" for k, v in params.items()))


class Report(Computer):
    def test_plain_fedora_has_nothing_to_warn_about(self):
        self.assertEqual(self.warnings(), [])
        self.assertIn("deep (S3); also here: s2idle", self.line("Sleep mode")[1])
        self.assertEqual(self.line("Hibernation isn't set up")[0], "note")
        self.assertIn("in memory", self.line("Swap:")[1])
        self.assertFalse(any("NVIDIA" in text for _l, text, _f in self.report()))

    def test_secure_boot_blocks_hibernation_not_sleep(self):
        self.said["mokutil"] = "SecureBoot enabled\n"
        self.put("sys/kernel/security/lockdown", "none [integrity] confidentiality")
        level, text, fix = self.line("Secure Boot is on")
        self.assertEqual(level, "note")
        self.assertIn("refuses to hibernate", text)
        self.assertIn("BitLocker", fix)

    def test_secure_boot_without_mokutil(self):
        self.said["mokutil"] = ""
        self.line("couldn't tell")
        path = self.root / "sys/firmware/efi/efivars/SecureBoot-8be4df61"
        path.parent.mkdir(parents=True)
        path.write_bytes(b"\6\0\0\0\1")
        self.line("Secure Boot is on")

    def test_modern_standby_only(self):
        self.put("sys/power/mem_sleep", "[s2idle]\n")
        self.assertIn("modern standby), the only one here", self.line("Sleep mode")[1])

    def test_swap_file_that_is_right(self):
        self.put("proc/swaps", FILE)
        self.put("proc/cmdline", ON)
        self.assertEqual(self.warnings(), [])
        self.line("resume_offset=533760 matches")
        self.line("swapfile_t")

    def test_swap_file_mislabelled(self):
        self.put("proc/swaps", FILE)
        self.put("proc/cmdline", ON)
        self.said["stat"] = "unconfined_u:object_r:var_t:s0\n"
        self.assertIn("labelled var_t", self.warnings()[0])

    def test_swap_file_moved(self):
        self.put("proc/swaps", FILE)
        self.put("proc/cmdline", ON)
        self.said["btrfs"] = "999\n"
        self.assertIn("starts at 999", self.warnings()[0])

    def test_offset_only_root_can_read(self):
        self.put("proc/swaps", FILE)
        self.put("proc/cmdline", ON)
        self.said["btrfs"] = ""
        self.assertEqual(self.line("only root can check")[0], "note")

    def test_offset_on_ext4(self):
        self.said["btrfs"] = ""
        self.said["filefrag"] = " ext:  logical_offset: physical_offset: length:\n   0:        0..       0:      38912..     38912:      1:\n"
        self.assertEqual(ph.swapfile_offset("/x", self.run_), 38912)

    def test_kernel_not_told_where(self):
        self.put("proc/swaps", FILE)
        self.assertIn("no resume= and resume_offset=", self.warnings()[0])
        self.put("proc/cmdline", "resume=UUID=a")
        self.assertIn("no resume_offset=", self.warnings()[0])

    def test_nvidia_services_off_though_needed(self):
        self.nvidia(PreserveVideoMemoryAllocations=1, UseKernelSuspendNotifiers=0)
        self.units = dict.fromkeys(ph.NVIDIA_UNITS, "disabled\n") | {"nvidia-resume": "enabled\n"}
        _level, text, fix = self.line("can't sleep without them")
        self.assertIn("on: nvidia-resume", text)
        self.assertEqual(fix, "Run: sudo systemctl enable nvidia-suspend.service nvidia-hibernate.service")
        self.line("NVIDIA 595.84: NVreg_PreserveVideoMemoryAllocations=1")

    def test_nvidia_right(self):
        self.nvidia(PreserveVideoMemoryAllocations=1)
        self.units = dict.fromkeys(ph.NVIDIA_UNITS, "enabled\n")
        self.assertEqual(self.warnings(), [])

    def test_nvidia_with_the_kernels_own_notifiers(self):
        self.nvidia(PreserveVideoMemoryAllocations=1, UseKernelSuspendNotifiers=1)
        self.units = dict.fromkeys(ph.NVIDIA_UNITS, "disabled\n")
        self.assertEqual(self.warnings(), [])
        self.line("needs no services")

    def test_wake_errors(self):
        self.said["journal-1"] = CLEAN + "Dec 25 23:00:00 kernel: nvidia 0000:01:00.0: PM: failed to suspend async: error -5\n"
        level, text, fix = self.line("last time the computer was on")
        self.assertEqual(level, "warn")
        self.assertIn("error -5", text)
        self.assertIn("journalctl -b -1", fix)

    def test_nvidia_sleep_script_failed(self):
        self.said["journal-1"] = "Dec 25 systemd[1]: nvidia-suspend.service: Main process exited, code=exited, status=1/FAILURE\n"
        self.assertEqual(len(self.warnings()), 1)

    def test_never_woke(self):
        self.said["journal-1"] = CLEAN + "Dec 25 23:00:01 kernel: PM: suspend entry (s2idle)\n"
        self.assertIn("never came back", self.warnings()[0])

    def test_ordinary_lines_are_no_errors(self):
        self.said["journal-1"] = CLEAN + ("Dec 25 kernel: PM: Image not found (code -22)\nDec 25 kernel: PM: suspend devices took 0.4 seconds\n"
                                          "Dec 25 systemd[1]: Finished nvidia-resume.service - NVIDIA system resume actions.\n"
                                          "Dec 25 systemd[1]: nvidia-suspend.service: Deactivated successfully.\n")
        self.assertEqual(self.warnings(), [])

    def test_it_only_reads(self):
        self.put("proc/swaps", FILE)
        self.put("proc/cmdline", ON)
        self.nvidia(PreserveVideoMemoryAllocations=1)
        self.report()
        allowed = {("mokutil", "--sb-state"), ("systemctl", "is-enabled"), ("journalctl", "-b"), ("stat", "-c"), ("btrfs", "inspect-internal")}
        self.assertEqual({c[:2] for c in self.asked}, allowed)


class Setup(unittest.TestCase):
    def call(self, *args):
        return subprocess.run([str(SCRIPT), *args], capture_output=True, text=True, timeout=60)

    def test_no_arguments_only_checks(self):
        done = self.call()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("nothing is changed", done.stdout)
        self.assertNotIn("would run", done.stdout)

    def test_dry_run_reaches_the_end(self):
        done = self.call("--dry-run", "--size", "4")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("would write /etc/polkit-1", done.stdout)
        self.assertIn("Nothing was changed", done.stdout)

    def test_a_bad_size(self):
        self.assertEqual(self.call("--dry-run", "--size", "lots").returncode, 2)

    def test_sync_never_runs_it(self):
        for name in ("sync.sh", "setup.sh"):
            for line in (REPO / name).read_text().splitlines():
                self.assertFalse("setup-hibernate" in line and not line.lstrip().startswith(("#", "echo")), line)


if __name__ == "__main__":
    unittest.main()
