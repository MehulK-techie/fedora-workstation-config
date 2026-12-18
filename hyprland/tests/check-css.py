#!/usr/bin/env python3
"""Parse the Waybar stylesheet with GTK 3 and the swaync stylesheet with GTK 4, exactly as the
two programs will, with a sample mk-colors.css next to them. Any parsing error fails.
Usage: check-css.py gtk3|gtk4 FILE.css"""
import os
import shutil
import sys
import tempfile

version, path = sys.argv[1], sys.argv[2]
import gi  # noqa: E402

gi.require_version("Gtk", "3.0" if version == "gtk3" else "4.0")
from gi.repository import Gtk  # noqa: E402

tmp = tempfile.mkdtemp()
try:
    target = os.path.join(tmp, os.path.basename(path))
    shutil.copy(path, target)
    if version == "gtk4" and (Gtk.get_major_version(), Gtk.get_minor_version()) < (4, 16):
        # :root and CSS custom properties arrived in GTK 4.16 (Fedora 45 has newer); an older
        # GTK here can only check the rest of the file.
        import re
        text = open(target).read()
        text = re.sub(r":root\s*\{[^}]*\}", "", text)
        open(target, "w").write(text)
        print(f"  (GTK {Gtk.get_major_version()}.{Gtk.get_minor_version()} here: skipping the :root block)")
    # every mk-colors.css the file imports, with a sample accent, at the same relative path
    import re
    sub = os.path.join(tmp, "a", "b")
    os.makedirs(sub)
    target = os.path.join(sub, os.path.basename(path))
    shutil.move(os.path.join(tmp, os.path.basename(path)), target)
    for rel in re.findall(r'@import\s+(?:url\()?"([^"]*mk-colors\.css)"', open(target).read()):
        dest = os.path.normpath(os.path.join(sub, rel))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w") as f:
            f.write("@define-color accent #3584e4;\n")
    errors = []
    provider = Gtk.CssProvider()
    provider.connect("parsing-error", lambda _p, section, error: errors.append(
        f"{path}:{section.get_start_location().lines + 1 if version == 'gtk4' else section.get_start_line() + 1}: {error.message}"))
    try:
        provider.load_from_path(target)
    except Exception as e:  # GTK 3 raises on the first error as well as emitting the signal
        if not errors:
            errors.append(f"{path}: {e}")
    for e in errors:
        print("  ✗", e, file=sys.stderr)
    if errors:
        sys.exit(1)
    print(f"  ✓ {os.path.basename(path)}: parses cleanly in {version.upper()}")
finally:
    shutil.rmtree(tmp)
