"""Load the MK design system (theme/mk-design-system.css) into GTK.

  from mkcommon import theme
  theme.apply()            # once, after Adw.init() / in do_startup

Apps add their own small stylesheet after it with theme.apply_css(text); that
CSS may only use the tokens and classes the design system defines.
"""
from .paths import shared

_applied = set()


def _gtk():
    import gi
    gi.require_version("Gtk", "4.0")
    from gi.repository import Gdk, Gtk
    return Gdk, Gtk


def apply_css(css, key=None):
    Gdk, Gtk = _gtk()
    key = key or hash(css)
    display = Gdk.Display.get_default()
    if display is None or (display, key) in _applied:
        return False
    provider = Gtk.CssProvider()
    if hasattr(provider, "load_from_string"):          # GTK 4.12+
        provider.load_from_string(css)
    else:
        provider.load_from_data(css, -1)
    Gtk.StyleContext.add_provider_for_display(display, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
    _applied.add((display, key))
    return True


def apply():
    _verify_scheme()
    path = shared("theme/mk-design-system.css")
    try:
        css = path.read_text(encoding="utf-8")
    except OSError:
        return False
    return apply_css(css, key="mk-design-system")


def _verify_scheme():
    """scripts/verify.sh shoots every app in both schemes (MK_VERIFY_SCHEME=dark|light)."""
    import os
    scheme = os.environ.get("MK_VERIFY_SCHEME")
    if scheme not in ("dark", "light"):
        return
    import gi
    gi.require_version("Adw", "1")
    from gi.repository import Adw
    Adw.StyleManager.get_default().set_color_scheme(
        Adw.ColorScheme.FORCE_DARK if scheme == "dark" else Adw.ColorScheme.FORCE_LIGHT)
