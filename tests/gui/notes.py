"""MK Notes in a real window: pasting a picture, the picture under its line, the journal, focus mode."""
import tempfile
from pathlib import Path

from harness import check, picture, run, spin

from gi.repository import Gdk, GObject, Gtk

from mkworkstation import notes_app

TMP = Path(tempfile.mkdtemp())


def test(app):
    w = notes_app.NotesWindow(app)
    w.present()
    spin(600)
    rel = w.vault.create("", "Trip", "# Trip\n\nBefore the picture\nAfter it\n")
    w.refresh(keep=rel)
    w.open(rel)
    e = w.editor
    texture = picture(TMP / "big.png")
    w.get_clipboard().set_content(Gdk.ContentProvider.new_for_value(GObject.Value(Gdk.Texture, texture)))
    it = e.buffer.get_iter_at_line(2)[1]
    it.forward_to_line_end()
    e.buffer.place_cursor(it)
    e.view.emit("paste-clipboard")
    held = spin(6000, lambda: e.pictures.shown)
    spin(200)
    lines = e.text().split("\n")
    check("a pasted picture is a line of its own", lines[3].startswith("![[Pasted image") and lines[5] == "After it", lines)
    check("and shows under it", len(e.pictures.shown) == 1)
    check("pasting never freezes the window (under 250 ms)", held < 250, f"{held:.0f} ms")
    check("the file on disk has it", "![[Pasted image" in w.vault.read(rel))
    shown = e.pictures.shown[0][1]
    e.buffer.insert(e.buffer.get_start_iter(), "typing above\n")
    spin(400)
    check("typing elsewhere doesn't redraw it", e.pictures.shown[0][1] is shown)
    w.toggle_focus()
    check("F9 folds both panes", w.outer.get_collapsed() and w.inner.get_collapsed())
    w.toggle_focus()
    check("and brings them back", not w.outer.get_collapsed() and not w.inner.get_collapsed())
    # ----- a long note with many pictures, opened again
    lines = []
    for i in range(7):
        picture(w.vault.attachments / f"shot{i}.png", 1600 - 150 * i, 500 + 170 * i)
        lines += [f"## Part {i}", "words that wrap over a few rows of the page " * 14, f"![[shot{i}.png]]"]
    long = w.vault.create("", "Long", "\n".join(lines))
    w.open(long)
    spin(5000, lambda: len(e.pictures.shown) == 7)
    for _ in range(2):
        w.open(rel)
        spin(100)
        w.open(long)
        spin(5000, lambda: len(e.pictures.shown) == 7)
        spin(600)
        boxes = []
        for mark, pic, h, _k in e.pictures.shown:
            it = e.buffer.get_iter_at_mark(mark)
            it.forward_to_line_end()
            line = e.view.get_iter_location(it)
            _ok, p = pic.compute_bounds(e.view)
            boxes.append((line.y + line.height, e.view.window_to_buffer_coords(Gtk.TextWindowType.WIDGET, 0, round(p.get_y()))[1], h))
        check("opened again: every picture is right under its own line, clear of the next",
              all(0 <= top - under <= 40 for under, top, _h in boxes) and
              all(a[1] + a[2] < b[0] for a, b in zip(boxes, boxes[1:])), boxes)
    w.open_daily()
    spin(200)
    check("today's page has a mood, tasks and a prompt", all(t in e.text() for t in ("**Mood:**", "## Tasks", "## Prompt")))


run(notes_app.NotesApp(), test)
