"""The scripts that change the system, run on copies in a temporary folder: never /etc, never root's own.

PAM edits (core/pam.sh), dnf.conf (core/lib.sh), what `mk security` makes of ClamAV's output
(assets/libexec/mk-security-scan), and patterns that must never come back."""
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCAN = (REPO / "assets/libexec/mk-security-scan").read_text()
FACE = "auth       sufficient   pam_exec.so quiet /usr/local/libexec/mk-face --pam"
SUDO = """#%PAM-1.0
auth       include      system-auth
account    include      system-auth
password   include      system-auth
session    optional     pam_keyinit.so revoke
session    include      system-auth
"""


def bash(script, *args, **env):
    path = env.pop("PATH", None) or "/usr/bin:/bin:/usr/sbin:/sbin"
    return subprocess.run(["bash", "-c", script, "test", *map(str, args)], capture_output=True, text=True, timeout=30,
                          env={"PATH": path, "LC_ALL": "C", **env})


DOCTOR = re.search(r"(?s)pam_dir=.*?# \(end of the PAM checks\)", (REPO / "bin/mk-doctor").read_text()).group()


class Temp(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)

    def file(self, name, text):
        path = self.dir / name
        path.write_text(text)
        return path


class Pam(Temp):
    def pam(self, call, *args, **env):
        return bash(f'. "{REPO}/core/pam.sh"; {call}', *args, **env)

    def add(self, path):
        return self.pam('pam_add_first "$1" "$2" "mk-face --pam"', path, FACE)

    def leftovers(self):
        return sorted(p.name for p in self.dir.iterdir() if ".mk-tmp." in p.name)

    def test_add_is_idempotent(self):
        f = self.file("sudo", SUDO)
        self.assertEqual(self.add(f).returncode, 0)
        once = f.read_text()
        self.assertEqual(once.splitlines()[1], FACE)
        self.assertEqual([x for x in once.splitlines() if x != FACE], SUDO.splitlines())
        self.assertEqual(self.add(f).returncode, 2)
        self.assertEqual(f.read_text(), once)
        self.assertEqual((self.dir / "sudo.bak").read_text(), SUDO)
        self.assertEqual(len(list(self.dir.iterdir())), 2)

    def test_a_backup_is_never_overwritten(self):
        f = self.file("sudo", SUDO)
        self.file("sudo.bak", "the original\n")
        self.add(f)
        self.assertEqual((self.dir / "sudo.bak").read_text(), "the original\n")
        self.assertEqual(len(list(self.dir.glob("sudo.bak-*"))), 1)

    def test_a_file_without_auth_is_left_alone(self):
        f = self.file("odd", "session required pam_unix.so\n")
        self.assertEqual(self.add(f).returncode, 1)
        self.assertEqual(f.read_text(), "session required pam_unix.so\n")
        self.assertEqual([p.name for p in self.dir.iterdir()], ["odd"])

    def test_add_then_drop_gives_the_original_back(self):
        f = self.file("sudo", SUDO)
        f.chmod(0o640)
        self.add(f)
        self.assertEqual(self.pam('pam_drop "$1" "mk-face --pam"', f).returncode, 0)
        self.assertEqual(f.read_text(), SUDO)
        self.assertEqual(f.stat().st_mode & 0o777, 0o640)
        self.assertFalse(self.leftovers())

    def test_the_last_auth_line_is_never_taken_out(self):
        text = FACE + "\naccount required pam_unix.so\n"
        f = self.file("only", text)
        self.assertEqual(self.pam('pam_drop "$1" "mk-face --pam"', f).returncode, 1)
        self.assertEqual(f.read_text(), text)

    def test_howdy_leftovers(self):
        old = "auth sufficient pam_python.so /lib64/security/howdy/pam.py\n"
        new = "-auth  sufficient pam_howdy.so\n"
        other = "auth required pam_python.so /opt/theirs.py\n"
        f = self.file("sudo", old + new + other + SUDO)
        modules = self.dir / "modules"
        modules.mkdir()
        (modules / "pam_howdy.so").touch()
        self.pam('pam_howdy_leftovers "$1"', f, MK_PAM_MODULES=str(modules))
        self.assertEqual(f.read_text(), new + other + SUDO)       # Howdy 3 is installed: its line stays
        (modules / "pam_howdy.so").unlink()
        self.pam('pam_howdy_leftovers "$1"', f, MK_PAM_MODULES=str(modules))
        self.assertEqual(f.read_text(), other + SUDO)
        self.pam('pam_howdy_leftovers "$1"', f, MK_PAM_MODULES=str(modules))
        self.assertEqual(f.read_text(), other + SUDO)


class Dnf(Temp):
    def set(self, path):
        r = bash(f'. "{REPO}/core/lib.sh"; dnf_conf_set "$1" max_parallel_downloads=10 fastestmirror=True defaultyes=True', path)
        self.assertEqual(r.returncode, 0, r.stderr)
        return path.read_text()

    def test_each_key_once_however_often_it_runs(self):
        f = self.file("dnf.conf", "# mine\n[main]\ngpgcheck=True\nfastestmirror = 0\nmax_parallel_downloads=3\n"
                                  "max_parallel_downloads=20\n\n[other]\nx=1\n")
        once = self.set(f)
        self.assertEqual(self.set(f), once)
        for key in ("max_parallel_downloads", "fastestmirror", "defaultyes"):
            self.assertEqual(len(re.findall(rf"(?m)^{key}\s*=", once)), 1)
        main = once.split("[main]")[1].split("[other]")[0]
        self.assertIn("max_parallel_downloads=10\n", main)
        self.assertIn("gpgcheck=True", main)
        self.assertTrue(once.startswith("# mine\n") and once.endswith("[other]\nx=1\n"))

    def test_without_a_main_section_or_empty(self):
        for text in ("", "gpgcheck=True\n"):
            f = self.file("dnf.conf", text)
            once = self.set(f)
            self.assertEqual(once.count("[main]"), 1)
            self.assertTrue(once.startswith("[main]\nmax_parallel_downloads=10\n"), once)
            self.assertEqual(self.set(f), once)


def function(name):
    return re.search(rf"(?m)^{name}\(\) (\{{.*\}}|\{{\n(?:.*\n)*?\}})$", SCAN).group(0)


class ClamAV(Temp):
    """A scan that didn't run, or didn't finish, is never called clean."""

    def report(self, output, status=0, files=3):
        fake = self.dir / "bin"
        fake.mkdir(exist_ok=True)
        (self.dir / "out").write_text(output)
        for name, body in {"clamscan": f'cat "{self.dir}/out"; exit {status}', "chown": "exit 0",
                           "systemctl": "exit 1", "getent": "echo me:x:1000:1000::/home/me:/bin/bash",
                           "setpriv": 'while [[ "$1" != -- ]]; do shift; done; shift; exec "$@"'}.items():
            (fake / name).write_text("#!/bin/bash\n" + body + "\n")
            (fake / name).chmod(0o755)
        self.file("list", "".join(f"/x/{i}\n" for i in range(files)))
        code = "\n".join(map(function, ("clean", "finding", "pass", "slow", "clam", "clam_report")))
        r = bash(f'{code}\nuid=1000; exec 3>/dev/null; clam_report "$1" 5 "here" "details"', self.dir / "list",
                 PATH=f"{fake}:/usr/bin:/bin")
        return r.stdout.strip()

    def test_clean(self):
        self.assertEqual(self.report("/x/0: OK\n/x/1: Empty file\n/x/2: OK\n"),
                         "PASS|malware|ClamAV: no threats in 3 of 3 files (here)")

    def test_infected(self):
        out = self.report("/x/0: OK\n/x/1: Eicar-Test-Signature FOUND\n/x/2: OK\n", 1)
        self.assertTrue(out.startswith("FINDING|high|malware|ClamAV: 1 infected file(s) in here|"), out)

    def test_no_signatures(self):
        self.assertTrue(self.report("", 2).startswith("FINDING|medium|malware|ClamAV didn't scan anything|"))

    def test_out_of_time(self):
        self.assertIn("1 of 3 files scanned", self.report("/x/0: OK\n", 124))

    def test_nothing_to_scan(self):
        self.assertTrue(self.report("", 0, 0).startswith("PASS|malware|ClamAV: nothing new"))

    def test_cancelling_ends_the_scanner_itself(self):
        code = function("end_children")
        r = bash(f'''{code}
            x=$(bash -c 'bash -c "sleep 31.7 & wait" & wait') & sleep 0.4
            end_children $$; sleep 0.3; pgrep -f "^sleep 31.7$" && echo left''')
        self.assertNotIn("left", r.stdout)


class Never(unittest.TestCase):
    """Patterns that were found once, or must never be."""

    def sources(self):
        for folder in ("bin", "lib", "apps", "scripts", "core", "profiles", "assets/libexec", "assets/systemd", "browser",
                       "hyprland"):
            for path in (REPO / folder).rglob("*"):
                if path.is_file() and "__pycache__" not in path.parts and path.suffix not in (".png", ".svg", ".jpg"):
                    try:
                        yield path, path.read_text()
                    except UnicodeDecodeError:
                        continue
        for name in ("setup.sh", "sync.sh", "register-face.sh"):
            yield REPO / name, (REPO / name).read_text()

    def test_patterns(self):
        banned = {r"shell\s*=\s*True": "a shell between MK and a program",
                  r"os\.system\(": "a shell between MK and a program",
                  r'MODE\s*:?=\s*"?0?666': "a device anyone may open (use TAG+=\"uaccess\" or a group)",
                  r"setenforce\s+0": "SELinux off", r"NOPASSWD": "root without a password",
                  r"chmod\s+(-R\s+)?0?777": "files anyone may change",
                  r"(curl|wget)[^\n|]*\|\s*(sudo\s+)?(ba)?sh\b": "running a download unseen",
                  r"gnome-extensions\s+reset": "resetting extensions"}
        found = [f"{path.relative_to(REPO)}: {why}: {m.group(0)}" for path, text in self.sources()
                 for pattern, why in banned.items() for m in [re.search(pattern, text)] if m]
        self.assertEqual(found, [])

    def test_world_open_sockets_check_who_is_calling(self):
        for unit in (REPO / "assets/systemd").glob("*.socket"):
            if "0666" in unit.read_text():
                program = {"mk-face.socket": "mk-face", "mk-face-auth.socket": "mk-face-auth"}[unit.name]
                self.assertIn("SO_PEERCRED", (REPO / "assets/libexec" / program).read_text())

    def test_no_secrets_tracked(self):
        out = subprocess.run(["git", "ls-files"], cwd=REPO, capture_output=True, text=True)
        if out.returncode:
            self.skipTest("not a git checkout")
        bad = [f for f in out.stdout.splitlines() if re.search(
            r"(^|/)(logins(-backup)?\.json|key4\.db|cert9\.db|cookies[^/]*|sessionstore[^/]*|\.env|id_[a-z0-9]+)$|"
            r"\.(sqlite|npy|pem|p12|keystore)$", f)]
        self.assertEqual(bad, [])


class DoctorPam(Temp):
    def check(self, sudo, modules=("pam_unix.so", "pam_exec.so")):
        self.file("sudo", sudo)
        lib = self.dir / "lib"
        lib.mkdir(exist_ok=True)
        for module in modules:
            (lib / module).touch()
        script = 'warn() { echo "$1 | $2"; }\n' + DOCTOR.replace("/usr/lib/pam.d/", "/nonexistent/")
        return bash(script, MK_PAM_DIR=str(self.dir), MK_PAM_MODULES=str(lib))

    def test_a_good_file_says_nothing(self):
        result = self.check(FACE + "\n" + SUDO.replace("session    optional     pam_keyinit.so revoke\n", ""))
        self.assertEqual((result.stdout, result.stderr), ("", ""))

    def test_a_missing_howdy_module_is_named_with_its_fix(self):
        out = self.check("auth sufficient pam_python.so /lib/security/howdy/pam.py\nauth [success=1 default=ignore] pam_unix.so\n").stdout
        self.assertIn("sudo asks for pam_python.so", out)
        self.assertIn("repair-biometrics", out)
        self.assertNotIn("pam_unix", out)

    def test_optional_and_commented_modules_are_fine(self):
        self.assertEqual(self.check("-auth optional pam_gone.so\n#auth required pam_old.so\nauth required pam_unix.so\n").stdout, "")

    def test_a_file_without_a_password_is_named(self):
        self.assertIn("no password line", self.check("auth sufficient pam_exec.so\n").stdout)


if __name__ == "__main__":
    unittest.main()
