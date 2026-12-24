"""The shell engine's stylesheet must keep to the design tokens in theme/tokens.json ("shell").

St has no CSS variables, so the surface colour, hairline border and radii are repeated in
stylesheet.css; this fails when a main surface drifts from them.
"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRID_CSS = (ROOT / "extensions/mk-indicator@mehulk/stylesheet.css").read_text()
CSS = (ROOT / "extensions/mk-shell-engine@mehulk/stylesheet.css").read_text()
SCHEMA = (ROOT / "extensions/mk-shell-engine@mehulk/schemas/org.gnome.shell.extensions.mk-shell-engine.gschema.xml").read_text()
TOKENS = json.loads((ROOT / "theme/tokens.json").read_text())["shell"]

# the surfaces that must all be the one obsidian glass
SURFACES = [".mk-dock {", ".popup-menu-content.mk-glass-menu {",
            ".mk-palette {", ".mk-snap-panel {", ".mk-cal {", ".mk-left-island {", ".mk-wheel {"]


def block(selector, css=CSS):
    i = css.index(selector)
    return css[i:css.index("}", i) + 1]


class ShellTokens(unittest.TestCase):
    def test_surfaces_use_the_token_colour_and_border(self):
        for sel in SURFACES:
            b = block(sel)
            self.assertIn(TOKENS["surface"], b, sel)
            self.assertIn(TOKENS["border"].replace("1px solid ", "border: 1px solid "), b, sel)

    def test_outer_radius(self):
        for sel in [".mk-dock {", ".mk-cal {", ".popup-menu-content.mk-glass-menu {"]:
            self.assertIn(f"border-radius: {TOKENS['radiusOuter']}px", block(sel), sel)

    def test_quick_settings_and_both_switchers(self):
        for look, b in ((TOKENS["quickSettings"], block(".quick-settings.mk-bento {")),
                        (TOKENS["switcher"], block(".mk-appsw-panel {")),
                        (TOKENS["switcher"], block(".mk-switch-panel {", GRID_CSS))):
            for part in (look["surface"], f"border: {look['border']}", f"border-radius: {look['radius']}px"):
                self.assertIn(part, b)

    def test_gap_and_dock_defaults(self):
        def default(key):
            m = re.search(rf'<key name="{key}"[^>]*>.*?<default>([^<]*)</default>', SCHEMA, re.S)
            return m.group(1)
        self.assertEqual(int(default("window-gap-inner")), TOKENS["gaps"]["inner"])
        self.assertEqual(int(default("window-gap-outer")), TOKENS["gaps"]["outer"])
        self.assertEqual(int(default("dock-corner-radius")), TOKENS["radiusOuter"])
        self.assertAlmostEqual(float(default("dock-opacity")), 0.80)
        self.assertEqual(int(default("focus-ring-width")), TOKENS["focusBorderPx"])

    def test_live_numbers_are_tabular(self):
        self.assertIn('.mk-clock { font-weight: 600; font-feature-settings: "tnum"; }', CSS)


if __name__ == "__main__":
    unittest.main()
