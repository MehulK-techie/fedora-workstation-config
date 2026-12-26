"""Asking for a key combination: the dialog MK Shortcuts and MK Settings › Touchpad Gestures share, with the
keys' look (CSS) and names (key_label)."""
import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gtk  # noqa: E402

MODIFIER_KEYS = {getattr(Gdk, f"KEY_{n}") for n in (
    "Shift_L", "Shift_R", "Control_L", "Control_R", "Alt_L", "Alt_R", "Super_L",
    "Super_R", "Meta_L", "Meta_R", "Hyper_L", "Hyper_R", "ISO_Level3_Shift", "Caps_Lock")}
CSS = b"""
.mk-key { background: alpha(@accent_bg_color, 0.16); color: @window_fg_color;
          border: 1px solid alpha(@accent_bg_color, 0.45); border-radius: 7px;
          padding: 2px 8px; font-weight: 700; font-size: 0.9em; }
.mk-key-big { font-size: 1.6em; padding: 8px 18px; border-radius: 12px; }
.mk-warn { color: #f6d32d; }
"""


def key_label(accel):
    accel = accel.replace("Above_Tab", "grave")        # (GNOME's own name for that key, which GTK doesn't know)
    ok, key, mods = Gtk.accelerator_parse(accel)
    if not ok or not key:
        return accel
    return Gtk.accelerator_get_label(key, mods)


class KeyCaptureDialog(Adw.Dialog):
    """Press a key combination. Esc cancels, Backspace alone removes the key."""

    def __init__(self, title, can_add, who_uses, on_done):
        super().__init__(title=title, content_width=420)
        self.on_done = on_done
        self.who_uses = who_uses
        self.accel = None

        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16,
                      margin_top=12, margin_bottom=20, margin_start=20, margin_end=20)
        hint = Gtk.Label(label="Press the new key combination", wrap=True)
        hint.add_css_class("title-4")
        box.append(hint)
        self.preview = Gtk.Label(label="…")
        self.preview.add_css_class("mk-key")
        self.preview.add_css_class("mk-key-big")
        self.preview.set_halign(Gtk.Align.CENTER)
        box.append(self.preview)
        self.warning = Gtk.Label(wrap=True, justify=Gtk.Justification.CENTER)
        self.warning.add_css_class("mk-warn")
        box.append(self.warning)
        small = Gtk.Label(label="Esc cancels · Backspace removes the key")
        small.add_css_class("dim-label")
        small.add_css_class("caption")
        box.append(small)

        buttons = Gtk.Box(spacing=8, halign=Gtk.Align.CENTER)
        self.set_btn = Gtk.Button(label="Set", sensitive=False)
        self.set_btn.add_css_class("suggested-action")
        self.set_btn.add_css_class("pill")
        self.set_btn.connect("clicked", lambda *_: self._finish("replace"))
        buttons.append(self.set_btn)
        self.add_btn = Gtk.Button(label="Add as extra key", sensitive=False, visible=can_add)
        self.add_btn.add_css_class("pill")
        self.add_btn.connect("clicked", lambda *_: self._finish("add"))
        buttons.append(self.add_btn)
        remove = Gtk.Button(label="No key")
        remove.add_css_class("pill")
        remove.connect("clicked", lambda *_: self._finish("remove"))
        buttons.append(remove)
        box.append(buttons)

        view = Adw.ToolbarView()
        view.add_top_bar(Adw.HeaderBar())
        view.set_content(box)
        self.set_child(view)

        keys = Gtk.EventControllerKey()
        keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        keys.connect("key-pressed", self._on_key)
        self.add_controller(keys)
        self.connect("map", self._inhibit)
        self.connect("closed", self._restore)

    # While capturing, GNOME must not act on the keys (Super+S, Print, ...).
    def _toplevel(self):
        root = self.get_root()
        surface = root.get_surface() if root else None
        return surface if isinstance(surface, Gdk.Toplevel) else None

    def _inhibit(self, *_):
        top = self._toplevel()
        if top:
            top.inhibit_system_shortcuts(None)

    def _restore(self, *_):
        top = self._toplevel()
        if top:
            top.restore_system_shortcuts()

    def _on_key(self, ctrl, keyval, keycode, state):
        if keyval in MODIFIER_KEYS:
            return True
        mods = state & Gtk.accelerator_get_default_mod_mask()
        if not mods and keyval == Gdk.KEY_Escape:
            self.close()
            return True
        if not mods and keyval == Gdk.KEY_BackSpace:
            self._finish("remove")
            return True
        # Use the unshifted key: Super+Shift+4, not Super+Shift+dollar.
        ok, base, *_ = self.get_display().translate_key(keycode, 0, 0)
        keyval = Gdk.keyval_to_lower(base if ok and base else keyval)
        self.accel = Gtk.accelerator_name(keyval, mods)
        self.preview.set_label(key_label(self.accel))
        users = self.who_uses(self.accel)
        self.warning.set_label(f"Also used by: {', '.join(users)}" if users else "")
        self.set_btn.set_sensitive(True)
        self.add_btn.set_sensitive(True)
        return True

    def _finish(self, mode):
        self.on_done(mode, self.accel)
        self.close()
