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

    def test_half_a_save_never_reaches_the_note(self):
        vault = self.nv.Vault(str(self.home / "v"))
        rel = vault.create("", "Plan", "every word")
        real = os.replace
        os.replace = lambda *_a: (_ for _ in ()).throw(OSError(28, "No space left on device"))
        try:
            with self.assertRaises(OSError):
                vault.write(rel, "half")
        finally:
            os.replace = real
        self.assertEqual(vault.read(rel), "every word")
        self.assertEqual([p.name for p in vault.root.glob(".*tmp")], [])

    def test_the_layout_follows_its_note(self):
        vault = self.nv.Vault(str(self.home / "v"))
        rel = vault.create("", "Trip", "x")
        vault.write_sidecar(rel, {"images": [1]})
        moved = vault.rename(rel, new_title="Journey")
        self.assertEqual(vault.read_sidecar(moved), {"images": [1]})
        vault.delete(moved)
        fresh = vault.create("", "Journey", "")
        self.assertEqual(fresh, moved)
        self.assertEqual(vault.read_sidecar(fresh), {})          # a new note is never the deleted one
        self.assertEqual([n["rel"] for n in vault.trashed()], ["Journey.md"])
        back = vault.restore("Journey.md")
        self.assertEqual(back, "Journey 2.md")
        self.assertEqual(vault.read_sidecar(back), {"images": [1]})

    def test_a_deleted_note_stays_deleted(self):
        vault = self.nv.Vault(str(self.home / "v"))
        rel = vault.create("", "Gone", "x")
        vault.delete(rel)
        vault.create("", "Another", "y")
        self.assertNotIn("Gone.md", [n["rel"] for n in self.nv.Vault(str(self.home / "v")).notes()])

    def test_titles_that_look_alike_keep_their_own_layout(self):
        vault = self.nv.Vault(str(self.home / "v"))
        self.assertNotEqual(vault.sidecar("a b.md"), vault.sidecar("a_b.md"))
        self.assertNotEqual(vault.sidecar("\u0928\u094b\u091f.md"), vault.sidecar("\u0918\u0930\u092e.md"))

    def test_an_older_layout_file_is_found(self):
        vault = self.nv.Vault(str(self.home / "v"))
        old = vault.root / ".mknotes_v3" / "Work_My_plan.md.json"
        old.parent.mkdir(exist_ok=True)
        old.write_text('{"tables": [2]}')
        self.assertEqual(vault.read_sidecar("Work/My plan.md"), {"tables": [2]})

    def test_a_damaged_layout_falls_back_to_the_one_before(self):
        vault = self.nv.Vault(str(self.home / "v"))
        vault.write_sidecar("A.md", {"n": 1})
        vault.write_sidecar("A.md", {"n": 2})
        vault.sidecar("A.md").write_text('{"n": ')
        self.assertEqual(vault.read_sidecar("A.md"), {"n": 1})
        vault.write_sidecar("A.md", {"n": 3})                    # (the damaged one didn't become the backup)
        vault.sidecar("A.md").write_text("")
        self.assertEqual(vault.read_sidecar("A.md"), {"n": 1})

    def test_pictures_never_overwrite_each_other(self):
        vault = self.nv.Vault(str(self.home / "v"))
        a, b = vault.save_attachment(b"1", ".png", "Shot"), vault.save_attachment(b"2", ".png", "Shot")
        self.assertNotEqual(a, b)
        self.assertEqual(vault.path(a).read_bytes(), b"1")

    def test_an_untouched_journal_page_is_recognised(self):
        day = datetime(2026, 12, 22)
        page = self.nv.journal_text(day)
        self.assertIn("Tuesday, 22 December 2026", page)
        self.assertTrue(self.nv.journal_untouched(page, "2026-12-22"))
        self.assertTrue(self.nv.journal_untouched(ed.plain_checklist(page), "2026-12-22"))
        self.assertTrue(self.nv.journal_untouched("# Tuesday, 22 December 2026\n\n## Tasks\n- [ ] \n\n## Notes\n",
                                                  "2026-12-22"))
        self.assertFalse(self.nv.journal_untouched(page + "slept well", "2026-12-22"))
        self.assertFalse(self.nv.journal_untouched(page.replace("- [ ] ", "- [ ] call Sam", 1), "2026-12-22"))


class Clipboard(unittest.TestCase):
    def test_what_a_paste_is(self):
        self.assertEqual(ed.paste_kind(["image/png"]), "image")                      # a screenshot
        self.assertEqual(ed.paste_kind(["text/html", "image/png"]), "image")         # a browser's picture
        self.assertEqual(ed.paste_kind(["text/plain;charset=utf-8", "text/html", "image/png"]), "text")  # cells
        self.assertEqual(ed.paste_kind(["text/uri-list", "text/plain", "image/png"]), "files")
        self.assertEqual(ed.paste_kind(["text/plain"]), "text")
        self.assertEqual(ed.paste_kind([], has_texture=True), "image")
        self.assertEqual(ed.paste_kind([]), "text")


class StudioMarkdown(unittest.TestCase):
    def test_lines(self):
        self.assertEqual(ed.line_markdown("h2", [("Plan", set())]), "## Plan")
        self.assertEqual(ed.line_markdown("body", [("a ", set()), ("bold ", {"bold"}), ("b", set())]), "a **bold** b")
        self.assertEqual(ed.line_markdown("body", [("\u2610 pack", set())]), "- [ ] pack")
        self.assertEqual(ed.line_markdown("body", [("  \u2022 x", {"italic"})]), "  - *x*")
        self.assertEqual(ed.line_markdown("h1", [("Big", {"bold"})]), "# Big")

    def test_marks_come_back(self):
        for styles in ({"bold"}, {"italic"}, {"strike"}, {"underline"}, {"bold", "italic"}):
            line = ed.line_markdown("body", [("one ", set()), ("two", styles), (" three", set())])
            text, spans = ed.inline_styles(line)
            self.assertEqual(text, "one two three", line)
            self.assertEqual({(n, a, z) for n, a, z in spans}, {(n, 4, 7) for n in styles}, line)

    def test_arithmetic_is_not_italic(self):
        self.assertEqual(ed.inline_styles("2 * 3 * 4"), ("2 * 3 * 4", []))


if __name__ == "__main__":
    unittest.main()
