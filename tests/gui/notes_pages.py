"""Notes Studio: many pictures and words over several A4 pages never sit on each other, not when pasted, not when
the note is opened again, not at another zoom or window size, and not in the PDF."""
import shutil
import subprocess
import sys
import tempfile
from itertools import combinations
from pathlib import Path

from harness import check, load, picture, run, spin

from gi.repository import Gdk, GObject

studio = load("mk-notes-studio")
cm = studio.canvas_math
TMP = Path(tempfile.mkdtemp())
SIZES = ((2560, 1600), (900, 1400), (1200, 300), (700, 700), (1920, 1080), (400, 1100))


def pictures(w):
    """Every picture as it's seen, turned corners and all, in pixels on the page: name -> (x0, y0, x1, y1)."""
    out = {}
    for p in w.canvas_images:
        bw, bh = cm.rotated_bounds(p.disp_w, p.disp_h, p.data.get("angle", 0))
        cx = p.disp_x + p.PAD_SIDE + p.disp_w / 2
        cy = p.data["y"] * w.zoom + p.PAD_TOP + p.disp_h / 2
        out[p.data["name"]] = (cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2)
    return out


def words(w):
    """Every line with words, the same way (all across: a picture stands between lines, not beside one)."""
    out = {}
    for n in range(w.buffer.get_line_count()):
        start = w.buffer.get_iter_at_line(n)[1]
        end = start.copy()
        if not end.ends_line():
            end.forward_to_line_end()
        text = w.buffer.get_text(start, end, False)
        if text.strip():
            a, b, top = w.view.get_iter_location(start), w.view.get_iter_location(end), w.view.get_top_margin()
            out[f"line {n} {text[:12]!r}"] = (0, a.y + top, 5000, b.y + b.height + top)
    return out


def clash(a, b):
    return min(a[2], b[2]) - max(a[0], b[0]) > 1.5 and min(a[3], b[3]) - max(a[1], b[1]) > 1.5


def overlaps(w):
    """What sits on something else, or across the gap between two sheets."""
    pics, lines = pictures(w), words(w)
    bad = [(a, b) for a, b in combinations(pics, 2) if clash(pics[a], pics[b])]
    bad += [(p, line) for p in pics for line in lines if clash(pics[p], lines[line])]
    page = w.page_height()
    for p, (x0, y0, x1, y1) in pics.items():
        if x0 < -1 or x1 > w.page_width() + 1:
            bad.append((p, f"off the sheet: {x0:.0f} to {x1:.0f} of {w.page_width()}"))
        if int((y0 + 1) // page) != int((y1 - 1) // page):
            bad.append((p, f"across the end of page {int(y0 // page) + 1}: {y0:.0f} to {y1:.0f} of {page:.0f}"))
    return bad


def settled(w, seconds=6):
    """Wait until the page has stopped moving."""
    last, same = None, 0

    def still():
        nonlocal last, same
        now = (tuple(pictures(w).items()), tuple(words(w).items()), getattr(w, "pages", 0))
        same, last = (same + 1 if now == last else 0), now
        return same > 60
    spin(250)
    spin(seconds * 1000, still)


def paste(w, i, turn=0):
    path = TMP / f"p{i}.png"
    texture = picture(path, *SIZES[i % len(SIZES)])
    n = len(w.canvas_images)
    w.get_clipboard().set_content(Gdk.ContentProvider.new_for_value(GObject.Value(Gdk.Texture, texture)))
    w.view.emit("paste-clipboard")
    spin(8000, lambda: len(w.canvas_images) > n)
    if turn:
        w.canvas_images[-1].data["angle"] = turn
        w.canvas_images[-1].sync_zoom_geometry()
        w._drop_in_text(w.canvas_images[-1], moved=False)


def layout(w):
    return {p.data["name"]: tuple(p.data[k] for k in ("w", "h", "angle", "page")) for p in w.canvas_images}


def again(w, rel, other):
    w._save_now()
    w.open_note(other)
    spin(150)
    w.open_note(rel)
    settled(w)


def everywhere(w, what):
    """At every zoom and in a narrow window too."""
    for zoom in (0.6, 1.7, 1.0):
        w.set_zoom(zoom, quiet=True)
        settled(w)
        check(f"{what}: nothing overlaps at {zoom:.0%}", not overlaps(w), overlaps(w)[:4])


def scenario(w, name, build, other):
    rel = w.vault.create("", name)
    w.open_note(rel)
    spin(200)
    build(w)
    settled(w)
    check(f"{name}: pasted, nothing overlaps", not overlaps(w), overlaps(w)[:4])
    names, n = [p.data["name"] for p in w.canvas_images], len(w.canvas_images)
    check(f"{name}: every picture has a file of its own", len(set(names)) == n and all(p.path.is_file() for p in w.canvas_images))
    w.save_note_meta()
    before, text = layout(w), w._plain_text()
    again(w, rel, other)
    check(f"{name}: opened again, nothing overlaps", not overlaps(w), overlaps(w)[:4])
    check(f"{name}: opened again, the same pictures, sizes and pages", layout(w) == before, (before, layout(w)))
    check(f"{name}: opened again, the same words", w._plain_text() == text, (text, w._plain_text()))
    last = max(d["page"] for d in (p.data for p in w.canvas_images))
    check(f"{name}: page numbers are real pages", all(1 <= p.data["page"] <= w.pages for p in w.canvas_images) and last > 1,
          ([p.data["page"] for p in w.canvas_images], w.pages))
    return rel


def pdf(w, name, count):
    out = TMP / f"{name}.pdf"
    boxes = w._do_export(out, "pdf")
    bad = [(a[1], b[1]) for a, b in combinations(boxes, 2) if a[0] == b[0] and clash(a[2:], b[2:])]
    off = [b for b in boxes if b[2] < -1 or b[3] < 0 or b[4] > 596 or b[5] > 842]
    check(f"{name}: the PDF has every picture, none on another or on words, none off the sheet",
          sum(b[1].startswith("image") for b in boxes) == count and not bad and not off, (bad[:3], off[:3], len(boxes)))
    if shutil.which("pdfinfo"):
        info = subprocess.run(["pdfinfo", str(out)], capture_output=True, text=True).stdout
        pages = int(info.split("Pages:")[1].split()[0])
        check(f"{name}: the PDF opens and has several pages", pages == max(b[0] for b in boxes) and pages > 1, info)


def test(app):
    w = studio.NotesWindow(app)
    w.present()
    spin(600)
    other = w.vault.create("", "Other", "x")

    def in_a_row(w):                       # one after the other, the cursor left alone (screenshots for a PDF)
        for i in range(6):
            paste(w, i)
        w.buffer.insert(w.buffer.get_end_iter(), "Written after them")

    def same_line(w):                      # the cursor stays inside one line of words
        w.buffer.set_text("Before\nThe line with the pictures\nAfter it\nThe end")
        for i in range(5):
            w.buffer.place_cursor(w.buffer.get_iter_at_line_offset(1, 4)[1])
            paste(w, i, turn=30 if i == 2 else 0)

    def mixed(w):                          # words, pictures, words, over several pages, nothing typed at the end
        for i in range(6):
            w.buffer.insert(w.buffer.get_end_iter(), f"Heading {i}\n" + "Some words that go on for a while. " * 12 + "\n")
            w.buffer.place_cursor(w.buffer.get_end_iter())
            paste(w, i)

    rel = scenario(w, "In a row", in_a_row, other)
    everywhere(w, "In a row")
    pdf(w, "In a row", 6)
    rel = scenario(w, "One line", same_line, other)
    everywhere(w, "One line")
    pdf(w, "One line", 5)
    rel = scenario(w, "Mixed", mixed, other)
    everywhere(w, "Mixed")
    pdf(w, "Mixed", 6)
    w.set_default_size(820, 700)
    settled(w)
    check("a narrow window: nothing overlaps", not overlaps(w), overlaps(w)[:4])
    w.set_default_size(1280, 860)
    settled(w)

    # ----- Backspace joins the lines two pictures hung from: they stack, they don't meet
    marks = [w.buffer.get_iter_at_mark(p.flow_mark).get_line() for p in w.canvas_images]
    a, b = w.buffer.get_iter_at_line(marks[0])[1], w.buffer.get_iter_at_line(marks[1])[1]
    w.buffer.delete(a, b)
    settled(w)
    check("the words between two pictures deleted: they stack", not overlaps(w), overlaps(w)[:4])
    w._save_now()

    # ----- a note saved by an older version: no trailing lines, every picture on one spot
    meta = w.vault.read_sidecar(rel)
    meta["body"] = meta["body"].rstrip()
    for item in meta["images"]:
        item.update(x=0, y=0, anchor=len(meta["body"]) + 5)
        item.pop("page", None)
        item.pop("slot", None)
    w.open_note(other)
    w.vault.write_sidecar(rel, meta)
    w.open_note(rel)
    settled(w)
    check("a note whose pictures were saved on one spot opens with them apart", not overlaps(w), overlaps(w)[:4])
    # ... and loose ones (not in the text), all at the corner of page 1
    for item in meta["images"]:
        item.update(x=0, y=0, flow="fixed", wrap=False)
        item.pop("anchor", None)
    w.open_note(other)
    w.vault.write_sidecar(rel, meta)
    w.open_note(rel)
    settled(w)
    pics = pictures(w)
    bad = [(a, b) for a, b in combinations(pics, 2) if clash(pics[a], pics[b])]
    check("loose pictures piled on the corner of page 1 are laid out below each other", not bad, bad[:3])
    w._on_close()


if len(sys.argv) < 2:
    run(studio.NotesApp(), test)
