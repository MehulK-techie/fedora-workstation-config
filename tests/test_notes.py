"""Unit tests for MK Notes' GTK-free parts: lib/mkworkstation/notes_edit.py and the vault's
location rule and Trash (lib/mkworkstation/notes.py). Plain unittest, run by scripts/verify.sh."""
import importlib
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def load(name):
    """Load lib/mkworkstation/NAME.py alone: the package's __init__ needs GTK, these don't."""
    spec = importlib.util.spec_from_file_location(f"mk_{name}", REPO / f"lib/mkworkstation/{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


ed = load("notes_edit")


class Editing(unittest.TestCase):
    def test_lists_continue(self):
        self.assertEqual(ed.continue_list("- milk"), "- ")
        self.assertEqual(ed.continue_list("  * eggs"), "  * ")
        self.assertEqual(ed.continue_list("- [x] done"), "- [ ] ")
        self.assertEqual(ed.continue_list("9. nine"), "10. ")
        self.assertEqual(ed.continue_list("> quoted"), "> ")
        self.assertEqual(ed.continue_list("- "), "")          # an empty item ends the list
        self.assertIsNone(ed.continue_list("plain text"))

    def test_toggle_task(self):
        self.assertEqual(ed.toggle_task("- [ ] a"), "- [x] a")
        self.assertEqual(ed.toggle_task("  - [X] a"), "  - [ ] a")
        self.assertEqual(ed.toggle_task("- bullet"), "- [ ] bullet")
        self.assertEqual(ed.toggle_task("plain"), "- [ ] plain")

    def test_slash(self):
        self.assertEqual(ed.slash_query("/"), "")
        self.assertEqual(ed.slash_query("text /he"), "he")
        self.assertIsNone(ed.slash_query("a/b"))              # paths and fractions don't trigger
        self.assertEqual(ed.slash_matches("che")[0][0], "todo")
        self.assertEqual(ed.slash_matches("h2")[0][0], "h2")
        text, at = ed.slash_text("code")
        self.assertEqual(text, "```\n\n```")
        self.assertEqual(at, 4)
        text, _ = ed.slash_text("date", now=datetime(2026, 12, 14))
        self.assertEqual(text, "Monday, 14 December 2026")

    def test_counts_and_preview(self):
        self.assertEqual(ed.word_count("one two\n```\nnot counted\n```\nthree"), 3)
        self.assertEqual(ed.stats_line(""), "Empty")
        self.assertEqual(ed.stats_line("a b"), "2 words · 1 min read")
        self.assertEqual(ed.preview("# Title\n\n- [ ] **Call** [[Priya|her]]"), "Call her")

    def test_code_block_at(self):
        text = "intro\n```py\nprint(1)\n```\nafter"
        self.assertEqual(ed.code_block_at(text, text.index("print")), "print(1)")
        self.assertIsNone(ed.code_block_at(text, 1))

    def test_fuzzy(self):
        items = ["Atlas launch plan", "Reading list", "Weekend ideas"]
        self.assertEqual(ed.fuzzy_filter("alp", items)[0], "Atlas launch plan")
        self.assertEqual(ed.fuzzy_filter("read", items), ["Reading list"])
        self.assertEqual(ed.fuzzy_filter("zzz", items), [])


class VaultLocation(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)
        self.env = {k: os.environ.get(k) for k in ("HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME")}
        os.environ["HOME"] = str(self.home)
        os.environ["XDG_CONFIG_HOME"] = str(self.home / ".config")
        os.environ["XDG_DATA_HOME"] = str(self.home / ".local/share")
        self.nv = load("notes")              # re-read with this HOME

    def tearDown(self):
        for k, v in self.env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self.tmp.cleanup()

    def test_default_is_documents(self):
        self.assertEqual(self.nv.default_root(), self.home / "Documents/MK-Notes")

    def test_existing_notes_folder_stays(self):
        (self.home / "Notes").mkdir()
        self.assertEqual(self.nv.default_root(), self.home / "Notes")

    def test_config_json_wins(self):
        (self.home / "Notes").mkdir()
        cfg = self.home / ".config/mk-workstation"
        cfg.mkdir(parents=True)
        (cfg / "config.json").write_text(json.dumps({"notes": {"vault": "~/Elsewhere"}}))
        self.assertEqual(self.nv.default_root(), self.home / "Elsewhere")

    def test_trash_restore_purge(self):
        vault = self.nv.Vault(str(self.home / "v"))
        rel = vault.create("Work", "Plan", "hello")
        vault.delete(rel)
        trashed = vault.trashed()
        self.assertEqual([n["rel"] for n in trashed], ["Work/Plan.md"])
        self.assertEqual(vault.read_trashed("Work/Plan.md"), "hello")
        back = vault.restore("Work/Plan.md")
        self.assertEqual(back, "Work/Plan.md")
        self.assertEqual(vault.read(back), "hello")
        vault.delete(back)
        vault.purge("Work/Plan.md")
        self.assertEqual(vault.trashed(), [])
        with self.assertRaises(ValueError):
            vault.restore("../../etc/passwd")


if __name__ == "__main__":
    unittest.main()
