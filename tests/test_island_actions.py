"""The island's quick actions are listed twice: in the shell (modules/islandActions.js) and in MK Settings
(lib/mkworkstation/island_page.py). The two must name the same ones, and the defaults must exist."""
import ast
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "extensions/mk-shell-engine@mehulk"
JS = (ENGINE / "modules/islandActions.js").read_text()
PAGE = (ROOT / "lib/mkworkstation/island_page.py").read_text()
SCHEMA = (ENGINE / "schemas/org.gnome.shell.extensions.mk-shell-engine.gschema.xml").read_text()


def from_js():
    block = JS[JS.index("export const ACTIONS = ["):JS.index("];")]
    return [tuple(m) for m in re.findall(r"\['(\w+)', '([^']+)', '([^']+)', '([^']+)'\]", block)]


def from_page():
    tree = ast.parse(PAGE)
    return next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign) and n.targets[0].id == "ACTIONS")


class IslandActions(unittest.TestCase):
    def test_the_same_list_in_both(self):
        self.assertGreaterEqual(len(from_js()), 12)
        self.assertEqual(from_js(), from_page())

    def test_each_action_does_something(self):
        does = (ENGINE / "modules/quickActions.js").read_text()
        for ident, *_rest in from_js():
            self.assertIn(f"case '{ident}':", does)

    def test_the_default_sets(self):
        text = re.search(r'name="island-profiles".*?<!\[CDATA\[(.*?)\]\]></default>', SCHEMA, re.S).group(1)
        sets = ast.literal_eval(text)
        self.assertEqual([name for name, _ids in sets], ["Work", "Study", "Chill", "Custom"])
        known = {a[0] for a in from_js()}
        for name, ids in sets:
            self.assertEqual(len(ids), 6, name)
            self.assertEqual(len(set(ids)), 6, name)
            self.assertLessEqual(set(ids), known, name)


if __name__ == "__main__":
    unittest.main()
