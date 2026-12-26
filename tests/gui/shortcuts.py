"""MK Shortcuts (bin/show-shortcuts): keys that can't do anything here aren't listed, a change made by MK isn't
"outside", and --edit goes straight to one action, in the window that's open already."""
from harness import check, load, run, spin

from gi.repository import Adw, Gio, Gtk

app = load("show-shortcuts")
mk = app.mk


def below(widget, kind):
    found, child = [widget] if isinstance(widget, kind) else [], widget.get_first_child()
    while child:
        found += below(child, kind)
        child = child.get_next_sibling()
    return found


def rows(window):
    return {r.get_title(): r for r in below(window.list_box, Adw.ActionRow)}


def test(application):
    source = Gio.SettingsSchemaSource.get_default()
    if not source.lookup("org.gnome.desktop.wm.keybindings", True) or not source.lookup("org.gnome.shell", True):
        print("skip GNOME's schemas aren't here")
        return
    mk.apply_all()
    asked = []
    keep = app.KeyCaptureDialog

    class Dialog(keep):
        def __init__(self, title, *args):
            asked.append(title)
            super().__init__(title, *args)
    app.KeyCaptureDialog = Dialog

    window = app.ShortcutsWindow(application)
    application.window = window
    window.present()
    spin(400)
    few = rows(window)
    check("a calm start: the essentials", 8 <= len(few) <= 15 and "Close window" in few, list(few))
    window.search.set_text("workspace")
    spin(300)
    check("a search looks through every tab", any("Move window to workspace" in t for t in rows(window)), list(rows(window)))
    window.search.set_text("")
    window._show_tab("Windows & Workspaces")
    check("one tab", "Minimize" in rows(window) and not any("Files" == t for t in rows(window)))
    window._show_tab("All")
    spin(100)
    seen = rows(window)
    check("Close window is there", "Close window" in seen, list(seen)[:5])
    check("nothing of an extension that's off", not any("Snap left half" in t or "Center window" in t for t in seen))
    notes = [f"{t}: {r.get_subtitle()}" for t, r in seen.items() if "Changed in" in (r.get_subtitle() or "") or "Same keys" in (r.get_subtitle() or "")]
    check("a clean install: nothing changed elsewhere, no clash", not notes, notes)
    chips = [c.get_label() for c in below(window.summary, Gtk.Label)]
    check("no clash and nothing off in the summary", not any("clash" in c or "without" in c for c in chips), chips)

    wm = Gio.Settings.new("org.gnome.desktop.wm.keybindings")
    wm.set_strv("close", ["<Alt>F4", "<super>Q"])
    spin(400)
    check("other spelling, other order: still MK's keys", "Changed" not in (rows(window)["Close window"].get_subtitle() or ""))
    wm.set_strv("close", ["<Super><Shift>q"])
    spin(400)
    check("a key set elsewhere says so", "Changed in" in (rows(window)["Close window"].get_subtitle() or ""))
    window._reset(next(s for s in mk.load_shortcuts() if s.ident.endswith("keybindings close")))
    spin(400)
    check("Reset puts it back", "Changed" not in (rows(window)["Close window"].get_subtitle() or ""))

    window.edit("org.gnome.desktop.wm.keybindings close")
    spin(300)
    check("--edit asks for that action's keys", asked == ["Close window"], asked)
    window.get_visible_dialog()._finish("remove")
    spin(300)
    check("and sets them", mk.live_keys(next(s for s in mk.load_shortcuts() if s.ident.endswith("keybindings close"))) == [])
    window.edit("org.gnome.desktop.wm.keybindings begin-resize")
    spin(300)
    check("one that MK doesn't list can be changed too", len(asked) == 2, asked)
    window.get_visible_dialog().close()
    spin(200)
    window.edit("nothing like-this")
    check("one that isn't there is harmless", len(asked) == 2)


run(app.ShortcutsApp(), test)
