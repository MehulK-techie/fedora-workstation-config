"""Notes Studio in a real window: pictures (paste, move, resize, turn, undo), text, saving, tables, journal."""
import gc
import math
import tempfile
import weakref
from pathlib import Path

from harness import Gesture, check, load, picture, run, spin

from gi.repository import Gdk, GObject, Gio, Gtk

studio = load("mk-notes-studio")
cm = studio.canvas_math
TMP = Path(tempfile.mkdtemp())
PAGE = "First line\n\n**Bold words** and *it* here #tag\n\n## Plan\n- [ ] pack\nLast line"


def drag(w, start, *offsets, modifiers=0):
    w._on_overlay_drag_begin(Gesture(), *start)
    for dx, dy in offsets:
        w._on_overlay_drag_update(Gesture(modifiers), dx, dy)
        yield dx, dy
    w._on_overlay_drag_end()
    spin(200)


def handle(w, pic, name):
    x, y = pic._handles()[name]
    return round(pic.data["x"] * w.zoom) - pic.ex + x, round(pic.data["y"] * w.zoom) - pic.ey + y


def line_top(w, n):
    return w.view.get_line_yrange(w.buffer.get_iter_at_line(n)[1])[0] + w.view.get_top_margin()


def contrast(a, b):
    """WCAG contrast of two #rrggbb colours."""
    def light(colour):
        parts = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        parts = [p / 12.92 if p <= 0.03928 else ((p + 0.055) / 1.055) ** 2.4 for p in parts]
        return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
    low, high = sorted((light(a), light(b)))
    return (high + 0.05) / (low + 0.05)


def held():
    """MB of this process's own memory."""
    return int(Path("/proc/self/smaps_rollup").read_text().split("Private_Dirty:")[1].split()[0]) / 1024


def memory(w, vault):
    """What made python3 grow to gigabytes: pictures of notes left behind, and undo steps."""
    for i in range(8):
        picture(vault.attachments / f"shot{i}.png", 3840, 2400)
    pics = vault.create("", "Screenshots", "".join(f"shot {i}\n![[shot{i}.png]]\n" for i in range(8)))
    plain = vault.create("", "Plain", "no pictures")
    w.open_note(pics)
    spin(3000, lambda: w.canvas_images and w.canvas_images[0]._surf is not None)
    spin(300)
    one = weakref.ref(w.canvas_images[0])
    pixels = [p._surf.get_width() * p._surf.get_height() * 4 for p in w.canvas_images if p._surf]
    check("a 4K picture is kept at the size it's shown, not at 37 MB", pixels and max(pixels) < 4 * 2**20, pixels)
    check("pictures far below the window hold no pixels", len(pixels) < len(w.canvas_images),
          (len(pixels), len(w.canvas_images)))
    adj = w.page_scroll.get_vadjustment()
    adj.set_value(w.canvas_images[-1].data["y"] * w.zoom)
    spin(3000, lambda: w.canvas_images[-1]._surf is not None)
    check("scrolled to, a picture is there; the first one gave its pixels back",
          w.canvas_images[-1]._surf is not None and w.canvas_images[0]._surf is None,
          (adj.get_value(), adj.get_upper(), adj.get_page_size(), [(p.data["y"], p._near, p._surf is not None) for p in w.canvas_images]))
    w.open_note(plain)
    spin(400)
    gc.collect()
    check("another note: the last one's pictures are gone from memory", one() is None)
    after = [held()]
    for _ in range(8):
        w.open_note(pics)
        spin(500)
        w.open_note(plain)
        spin(200)
        after.append(held())
    # (the buffer a picture is read into, about 50 MB, may be there or not at any one look: what counts is that the
    # lowest of the later rounds is no higher than the first ones were)
    check("switching notes back and forth doesn't grow", min(after[5:]) - max(after[:5]) < 10, [round(m) for m in after])
    ink = w.ink_canvas.strokes
    for i in range(120):
        ink.append({"tool": "pen", "color": "#ffffff", "width": 4.0, "points": [[i + n / 7, n / 3, 0.5] for n in range(200)]})
        w.save_note_meta()
    parts = {id(part): len(part) for step in w._journal for part in step[0]}
    check("120 strokes with undo cost what the ink costs, not 120 pages",
          sum(parts.values()) < 3 * sum(len(p) for p in w._obj_last), sum(parts.values()))
    w.undo_all()
    check("Ctrl+Z takes the last stroke back", len(w.ink_canvas.strokes) == 119)


def test(app):
    faint = [(name, ink, back) for name, theme in studio.THEMES.items() for ink in ("fg", "accent")
             for back in ("win_bg", "side_bg", "list_bg", "page_bg", "ribbon_bg") if contrast(theme[ink], theme[back]) < 4.5]
    check("text and accent are readable in every theme (4.5 to 1)", not faint, faint)
    w = studio.NotesWindow(app)
    w.present()
    spin(700)
    vault = w.vault
    rel = vault.create("", "Trip", PAGE)
    w.open_note(rel)
    spin(300)
    check("Markdown opens as formatted text", "Bold words and it here" in w._plain_text(), w._plain_text())

    # ----- paste
    texture = picture(TMP / "big.png")
    w.get_clipboard().set_content(Gdk.ContentProvider.new_for_value(GObject.Value(Gdk.Texture, texture)))
    w.buffer.place_cursor(w.buffer.get_iter_at_line(2)[1])
    w.view.emit("paste-clipboard")
    held = spin(6000, lambda: w.canvas_images)
    check("a pasted screenshot appears", len(w.canvas_images) == 1)
    check("pasting never freezes the window (under 250 ms)", held < 250, f"{held:.0f} ms")
    spin(300)
    pic = w.canvas_images[0]
    top, bottom = pic.data["y"] + pic.PAD_TOP, pic.data["y"] + pic.PAD_TOP + pic.data["h"]
    check("it has pixels and a sensible size", pic._surf is not None and pic.data["w"] <= 460, pic.data)
    check("it sits under the cursor's line, the text goes on below", line_top(w, 2) < top and bottom <= line_top(w, 3),
          (line_top(w, 2), top, bottom, line_top(w, 3)))

    # ----- select, turn
    def where():
        spin(120)
        _ok, p = pic.canvas.compute_point(w.page_overlay, studio.Graphene.Point().init(*pic._origin()))
        return round(p.x), round(p.y)
    selected = where()
    w.select_canvas_image(None)
    check("selecting doesn't move it", where() == selected)
    w.select_canvas_image(pic)
    grab = handle(w, pic, "rotate")
    cx = pic.data["x"] + pic.PAD_SIDE + pic.disp_w / 2
    cy = pic.data["y"] + pic.PAD_TOP + pic.disp_h / 2
    reach = pic.disp_h / 2 + 20
    turns = [(cx + reach * math.sin(math.radians(d)) - grab[0], cy - reach * math.cos(math.radians(d)) - grab[1])
             for d in (20, 45, 90)]
    clipped = []
    for _ in drag(w, grab, *turns):
        need = cm.rotated_bounds(pic.disp_w, pic.disp_h, pic.data["angle"])
        if pic.canvas.get_size_request()[0] < need[0] or pic.canvas.get_size_request()[1] < need[1]:
            clipped.append(pic.data["angle"])
    check("it turns, and is never clipped on the way", pic.data["angle"] == 90 and not clipped, clipped)
    w.undo_all()
    spin(150)
    check("Ctrl+Z turns it back", w.canvas_images[0].data["angle"] == 0)
    w.redo_all()
    spin(150)
    check("Ctrl+Y turns it again", w.canvas_images[0].data["angle"] == 90)
    w.undo_all()
    spin(250)
    pic = w.canvas_images[0]

    # ----- move, resize
    x0, y0 = pic.data["x"], pic.data["y"]
    seen = [pic.data["x"] - x0 for _ in drag(w, (x0 + 80, y0 + 90), *[(dx, 0) for dx in range(0, 60, 5)])]
    check("dragging follows the pointer exactly", [round(v) for v in seen] == list(range(0, 60, 5)), seen)
    w.select_canvas_image(pic)
    shape = pic.data["w"] / pic.data["h"]
    list(drag(w, handle(w, pic, "se"), (-50, -30), (-100, -60)))
    check("a corner keeps the shape", pic.data["w"] < 400 and abs(pic.data["w"] / pic.data["h"] - shape) < 0.01)
    list(drag(w, (pic.data["x"] + 60, pic.data["y"] + 80), (0, 430)))
    spin(200)
    check("dropped further down, it hangs from that line",
          w.buffer.get_iter_at_mark(pic.flow_mark).get_line() > 3)

    # ----- keys and scrolling
    w.select_canvas_image(pic)
    w.title_entry.grab_focus()
    w._on_window_key_pressed(None, Gdk.KEY_BackSpace, 0, 0)
    check("Backspace in the title doesn't delete the picture", len(w.canvas_images) == 1)
    adj = w.page_scroll.get_vadjustment()
    adj.set_value(120)
    w._on_editor_click(None, 1, 10, 10)
    w.view.grab_focus()
    spin(200)
    check("deselecting never scrolls the page", abs(adj.get_value() - 120) < 1, adj.get_value())

    # ----- saving
    w.buffer.insert(w.buffer.get_end_iter(), "\n#kept as typed")
    w._save_now()
    body, saved = w._plain_text(), vault.read(rel)
    check("the file is readable Markdown",
          all(t in saved for t in ("**Bold words** and *it*", "## Plan", "- [ ] pack", "![[Pasted")), saved)
    other = vault.create("", "Other", "x")
    w.open_note(other)
    w.open_note(rel)
    spin(300)
    check("opened again: the same words", w._plain_text().rstrip() == body.rstrip(), w._plain_text())
    check("opened again: the same formatting and picture",
          "bold" in [t.props.name for t in w.buffer.get_iter_at_line(2)[1].get_tags()] and len(w.canvas_images) == 1)
    w.open_note(other)
    (vault.attachments / "extra.png").write_bytes((TMP / "big.png").read_bytes())
    vault.write(rel, vault.read(rel).replace("First line", "New first line\n![[extra.png]]\n"))
    w.open_note(rel)
    spin(300)
    check("a picture added in another app shows up", len(w.canvas_images) == 2)
    w.dirty = True
    w._save_now()
    check("and stays in the file", "![[extra.png]]" in vault.read(rel), vault.read(rel))

    # ----- delete
    w._execute_delete(rel)
    again = vault.create("", "Trip")
    w.open_note(again)
    spin(200)
    w._save_now()
    check("a new note of a deleted one's name starts empty",
          again == rel and not w.canvas_images and not w._plain_text().strip())
    check("the deleted one is in the Trash, once", [n["rel"] for n in vault.trashed()] == ["Trip.md"])

    # ----- table, files, text, journal, PDF
    w.insert_table(2, 2)
    spin(200)
    table = w.table_items[-1]
    table.active = (1, 1)
    table._key(None, Gdk.KEY_Tab, 0, Gdk.ModifierType(0), 1, 1)
    check("Tab in the last cell adds a row", len(table.data["rows"]) == 3)
    w.buffer.place_cursor(w.buffer.get_end_iter())
    w.get_clipboard().set("plain words")
    w.view.emit("paste-clipboard")
    spin(300)
    check("text pastes as text", "plain words" in w._plain_text() and not w.canvas_images)
    files = GObject.Value(Gdk.FileList, Gdk.FileList.new_from_list([Gio.File.new_for_path(str(TMP / "big.png"))]))
    w.get_clipboard().set_content(Gdk.ContentProvider.new_for_value(files))
    w.view.emit("paste-clipboard")
    spin(6000, lambda: w.canvas_images)
    check("a copied picture file pastes as the picture", len(w.canvas_images) == 1)
    w.canvas_images[0].data["angle"] = 45
    w._do_export(TMP / "out.pdf", "pdf")
    check("PDF export", (TMP / "out.pdf").read_bytes()[:4] == b"%PDF")
    memory(w, vault)
    w.nb_toggle.set_active(True)
    w.list_toggle.set_active(True)
    spin(400)
    least = [w.measure(way, -1)[0] for way in (Gtk.Orientation.HORIZONTAL, Gtk.Orientation.VERTICAL)]
    check("fits a 1366 x 768 screen with both panels open", least[0] <= 1366 and least[1] <= 730, least)
    w.open_journal()
    spin(300)
    check("the journal opens on today's page, panels folded",
          "Mood:" in w._plain_text() and not w.nb_toggle.get_active() and not w.list_toggle.get_active())


run(studio.NotesApp(), test)
