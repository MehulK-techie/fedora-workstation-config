"""config/shortcuts.conf: no key does two things, and the keys people rely on stay theirs."""
import re
import subprocess
import sys
import unittest
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
# GNOME's own keys that MK leaves alone, and keys other programs need
RESERVED = {"<super>o": "the wheel", "<alt><super>f": "Deep Focus",
            "<shift><super>q": "close this workspace's windows", "<alt><control>left": "Zen's workspaces", "<alt><control>right": "Zen's workspaces"}


def bindings():
    found = defaultdict(list)
    for line in (REPO / "config/shortcuts.conf").read_text().splitlines():
        if line.startswith("#") or line.count("|") < 3:
            continue
        target, keys = (part.strip() for part in line.split("|", 2)[2].rsplit("|", 1))
        if target.startswith("ext:tiling-assistant"):     # only set where that extension is on, instead of GNOME's
            continue
        for key in filter(None, (k.strip().lower() for k in keys.split(","))):
            found["".join(sorted(re.findall(r"<\w+>", key))) + key.rsplit(">", 1)[-1]].append(target)
    return found


class Shortcuts(unittest.TestCase):
    def test_one_key_one_action(self):
        self.assertEqual({k: v for k, v in bindings().items() if len(v) > 1}, {})

    def test_reserved_keys_are_free(self):
        self.assertEqual({k: RESERVED[k] for k in bindings() if k in RESERVED}, {})

    def test_super_l_only_locks(self):
        self.assertEqual(bindings()["<super>l"], ["org.gnome.settings-daemon.plugins.media-keys screensaver"])

    def test_the_same_essentials(self):
        rows = (REPO / "extensions/mk-shell-engine@mehulk/modules/shortcutRows.js").read_text()
        block = rows[rows.index("export const ESSENTIALS = ["):]
        shell = re.findall(r"^    \['([^']+)', ", block[:block.index("\n];")], re.M)
        window = (REPO / "lib/mkworkstation/__init__.py").read_text()
        block = window[window.index("ESSENTIALS = ["):]
        self.assertEqual(shell, re.findall(r'"([^"]+)"', block[:block.index("]")]))

    def test_the_page_matches(self):
        done = subprocess.run([sys.executable, REPO / "scripts/make-keybindings.py", "--check"], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == "__main__":
    unittest.main()
