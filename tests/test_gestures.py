"""What 3 and 4 fingers do is listed twice: in the shell (modules/gestureRules.js) and in MK Settings
(lib/mkworkstation/gestures.py). The two must agree, and the engine's defaults are the MK preset."""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "lib"))
from mkworkstation import gestures as G  # noqa: E402

ENGINE = ROOT / "extensions/mk-shell-engine@mehulk"
JS = (ENGINE / "modules/gestureRules.js").read_text()
SCHEMA = (ENGINE / "schemas/org.gnome.shell.extensions.mk-shell-engine.gschema.xml").read_text()


class Fake(dict):
    set_string = set_boolean = dict.__setitem__
    get_string = get_boolean = dict.__getitem__


class Gestures(unittest.TestCase):
    def test_the_same_actions(self):
        block = JS[JS.index("export const ACTIONS = ["):JS.index("];", JS.index("export const ACTIONS = ["))]
        self.assertEqual(re.findall(r"\['(\w+)', '([^']+)', '\w+'\]", block), G.ACTIONS)

    def test_the_same_presets(self):
        for name in G.PRESETS:
            block = re.search(rf"    {name}: preset\(\[(.*?)\],\s*\[(.*?)\]\)", JS, re.S)
            for n, text in zip(G.FINGERS, block.groups(), strict=True):
                self.assertEqual(tuple(re.findall(r"'(\w+)'", text)), G.PRESETS[name][n], (name, n))

    def test_each_action_does_something(self):
        does = (ENGINE / "modules/gestures.js").read_text()
        for ident, _name in G.ACTIONS:
            if ident not in ("nothing", "windowSwitch"):
                self.assertTrue(f"case '{ident}':" in does or f"{ident}: [" in does, ident)

    def test_defaults_are_the_mk_preset(self):
        for key, action in G.values("mk").items():
            self.assertIn(f"<key name=\"{key}\" type=\"s\">\n      <default>'{action}'</default>", SCHEMA)

    def test_a_preset_goes_in_and_is_recognised(self):
        s = Fake()
        for name in G.PRESETS:
            G.apply(s, name)
            self.assertEqual(G.current(s), name)
        s["gesture-3-up"] = "island"
        self.assertIsNone(G.current(s))

    def test_the_list(self):
        values = G.values("windows")
        self.assertEqual(G.summary(lambda n, d: values[G.key(n, d)])[:3],
                         [("Overview", "3 fingers ↑"), ("Show desktop", "3 fingers ↓"), ("Switch windows (Alt+Tab)", "3 fingers ← →")])


if __name__ == "__main__":
    unittest.main()
