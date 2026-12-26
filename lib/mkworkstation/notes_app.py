"""MK Notes: local-first Markdown notes (GTK 4 + libadwaita).

Three panes in nested Adw.NavigationSplitViews: libraries (All, Pinned, Daily, folders,
tags, Trash) | the note list | the editor. Notes are plain .md files in the vault
(notes.default_root(): config.json "notes.vault", else ~/Notes if you have it, else
~/Documents/MK-Notes), so Obsidian and any editor open the same folder.

Editor: live Markdown styling, a "/" slash menu, lists that continue on Enter,
Ctrl+Enter ticks a checklist item, Ctrl+K jumps anywhere, autosave 600 ms after you
stop typing, export to Markdown, HTML or PDF. The ink canvas, stickies, tables and mind
map live on in Notes Studio (mk-notes-studio), on the same vault.
"""
import os
import re
import shutil
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk, Pango  # noqa: E402

from mkworkstation import notes as nv  # noqa: E402
from mkworkstation import notes_edit as ed  # noqa: E402

try:
    from mkcommon import theme, verify
except ImportError:                      # an older install without apps/common
    theme = verify = None

APP_ID = "io.github.mehulk.MkNotes"
SAVE_DELAY_MS = 600
STYLE_DELAY_MS = 120

CSS = """
.mk-note-title { font-size: 26px; font-weight: 800; background: none; border: none;
                 box-shadow: none; outline: none; padding: 0; min-height: 0; }
.mk-note-title:focus-within { box-shadow: none; outline: none; }
textview.mk-note-body, textview.mk-note-body > text { background: none; }
textview.mk-note-body { font-size: 16px; }
.mk-note-row { padding: 10px 8px; }
.mk-note-row .title { font-weight: 700; }
.mk-note-row .snippet { opacity: .68; font-size: 13px; }
.mk-note-row .when { opacity: .55; font-size: 12px; font-feature-settings: "tnum"; }
.mk-note-footer { padding: 6px 14px; }
.mk-note-footer label { opacity: .6; font-size: 12px; }
.mk-slash row { padding: 6px 10px; }
.mk-slash .hint { opacity: .6; font-size: 12px; }
.mk-palette row { padding: 8px 12px; }
.mk-quick textview { font-size: 15px; }
.mk-note-picture { border-radius: 10px; }
"""


def L(text="", classes=(), **kw):
    kw.setdefault("xalign", 0)
    return Gtk.Label(label=text, css_classes=list(classes), **kw)


# ======================================================================= styling
class Styler:
    """Live Markdown look for a Gtk.TextBuffer: the text stays plain Markdown."""

    def __init__(self, buffer):
        self.buffer = buffer
        t = buffer.create_tag
        muted = Gdk.RGBA()
        muted.parse("rgba(127,127,127,0.85)")
        accent = Gdk.RGBA()
        accent.parse("#3584e4")
        code_bg = Gdk.RGBA()
        code_bg.parse("rgba(127,127,127,0.14)")
        self.tags = {
            "h1": t("h1", weight=800, scale=1.7, pixels_above_lines=14, pixels_below_lines=4),
            "h2": t("h2", weight=800, scale=1.4, pixels_above_lines=12, pixels_below_lines=3),
            "h3": t("h3", weight=700, scale=1.18, pixels_above_lines=8),
            "bold": t("bold", weight=700),
            "italic": t("italic", style=Pango.Style.ITALIC),
            "strike": t("strike", strikethrough=True),
            "code": t("code", family="monospace", background_rgba=code_bg),
            "block": t("block", family="monospace", paragraph_background_rgba=code_bg,
                       left_margin=12, right_margin=12),
            "quote": t("quote", style=Pango.Style.ITALIC, left_margin=18, foreground_rgba=muted),
            "done": t("done", strikethrough=True, foreground_rgba=muted),
            "mark": t("mark", foreground_rgba=muted),
            "link": t("link", foreground_rgba=accent, underline=Pango.Underline.SINGLE),
            "tag": t("tag", foreground_rgba=accent, weight=600),
        }

    def apply(self):
        b = self.buffer
        start, end = b.get_bounds()
        for tag in self.tags.values():
            b.remove_tag(tag, start, end)
        text = b.get_text(start, end, True)
        if len(text) > 400_000:                  # a huge file: plain text, still fast
            return
        tag = self._tag
        in_block = False
        offset = 0
        for line in text.split("\n"):
            n = len(line)
            stripped = line.lstrip()
            if stripped.startswith("```"):
                tag("block", offset, offset + n)
                in_block = not in_block
            elif in_block:
                tag("block", offset, offset + n)
            else:
                m = re.match(r"(#{1,3}) ", line)
                if m:
                    tag(f"h{len(m.group(1))}", offset, offset + n)
                    tag("mark", offset, offset + len(m.group(0)))
                elif re.match(r"\s*[-*+] \[[xX]\]", line):
                    tag("done", offset, offset + n)
                elif stripped.startswith(">"):
                    tag("quote", offset, offset + n)
                if re.match(r"\s*([-*+]( \[[ xX]\])?|\d+[.)]) ", line):
                    lm = re.match(r"\s*([-*+]( \[[ xX]\])?|\d+[.)]) ", line)
                    tag("mark", offset, offset + lm.end())
                for pat, name, inner in ((r"\*\*([^*\n]+)\*\*", "bold", True),
                                         (r"(?<![*\w])\*([^*\n]+)\*(?!\*)", "italic", True),
                                         (r"~~([^~\n]+)~~", "strike", True),
                                         (r"`([^`\n]+)`", "code", False),
                                         (r"\[\[[^\]\n]+\]\]", "link", False),
                                         (r"(?<![\w/&#])#[A-Za-z][\w/-]*", "tag", False)):
                    for mm in re.finditer(pat, line):
                        tag(name, offset + mm.start(), offset + mm.end())
                        if inner:
                            tag("mark", offset + mm.start(), offset + mm.start(1))
                            tag("mark", offset + mm.end(1), offset + mm.end())
            offset += n + 1

    def _tag(self, name, a, z):
        b = self.buffer
        b.apply_tag(self.tags[name], b.get_iter_at_offset(a), b.get_iter_at_offset(z))


# ======================================================================= pictures
PICTURE_LOADER = ThreadPoolExecutor(max_workers=1, thread_name_prefix="mk-picture")


def shown_texture(path, max_w, max_h):
    """(texture, (width, height) of the file): the picture at PATH, decoded no larger than it's ever shown.
    A 4K screenshot is 37 MB at full size and under 3 MB on the page."""
    try:
        _format, w, h = GdkPixbuf.Pixbuf.get_file_info(str(path))
        if not w or not h:
            return None, None
        k = min(1.0, max_w / w, max_h / h)
        if k == 1.0:
            return Gdk.Texture.new_from_filename(str(path)), (w, h)
        pix = GdkPixbuf.Pixbuf.new_from_file_at_scale(str(path), max(1, round(w * k)), max(1, round(h * k)), False)
        layout = Gdk.MemoryFormat.R8G8B8A8 if pix.get_has_alpha() else Gdk.MemoryFormat.R8G8B8
        return Gdk.MemoryTexture.new(pix.get_width(), pix.get_height(), layout, pix.read_pixel_bytes(),
                                     pix.get_rowstride()), (w, h)
    except GLib.Error:
        return None, None


class Pictures:
    """Shows the picture under each line that is only an embed (![[name.png]] or ![](attachments/...)).
    The text stays plain Markdown: the room is a tag on that line, the picture an overlay in it."""

    LINE = re.compile(r"^\s*!(?:\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\[[^\]]*\]\(<?([^)>]+)>?\))\s*$")
    MAX_W, MAX_H, PAD = 1100, 420, 10
    CACHE_BYTES = 48 * 2**20                 # decoded pixels kept for the open note

    def __init__(self, editor):
        self.ed = editor
        self.shown = []                      # (mark, widget, height, (name, width, height))
        self.cache = {}                      # path -> (mtime, texture, (width, height) of the file)
        self.loading = set()
        self._place_id = 0
        self._width = 0
        editor.view.add_tick_callback(self._watch_width)
        # A long note is laid out a piece at a time after it opens, and until that's done its lines are at guessed
        # places: pictures put there then stayed on top of each other. The page's height changes as they settle.
        editor.view.connect("notify::vadjustment", self._follow_layout)
        self._follow_layout(editor.view)

    def _follow_layout(self, view, *_):
        if view.get_vadjustment():
            view.get_vadjustment().connect("changed", lambda *_: self.place())

    def _watch_width(self, view, _clock):
        """The column got wider or narrower: the pictures follow it (a cheap comparison per frame drawn)."""
        if view.get_width() != self._width and view.get_width() > 0:
            self._width = view.get_width()
            self.apply()
        return GLib.SOURCE_CONTINUE

    def clear(self):
        for mark, widget, _h, _key in self.shown:
            self.ed.view.remove(widget)
            if not mark.get_deleted():
                self.ed.buffer.delete_mark(mark)
        self.shown = []

    def _texture(self, name):
        """The picture NAME, or None while it's being read (then apply() runs again)."""
        vault = self.ed.win.vault
        rel = vault.resolve(name)
        if not rel or Path(rel).suffix.lower() not in nv.IMAGE_EXT:
            return None
        path = vault.path(rel)
        try:
            stamp = path.stat().st_mtime
        except OSError:
            return None
        if self.cache.get(path, (None, None))[0] == stamp:
            return self.cache[path][1:]
        if path not in self.loading:
            self.loading.add(path)

            scale = max(1, self.ed.view.get_scale_factor())

            def work():                      # (decoding a big screenshot takes a moment: not on the window's thread)
                GLib.idle_add(done, *shown_texture(path, self.MAX_W * scale, self.MAX_H * scale))

            def done(texture, size):
                self.loading.discard(path)
                self.cache.pop(path, None)
                self.cache[path] = (stamp, texture, size)
                self._trim(path)
                self.apply()
                return GLib.SOURCE_REMOVE
            PICTURE_LOADER.submit(work)
        return None

    def _trim(self, newest):
        """The least recently read pictures go once the cache is over its size. The ones on the page stay
        on screen: their widgets hold them."""
        def size(entry):
            return entry[1].get_width() * entry[1].get_height() * 4 if entry[1] else 0
        while len(self.cache) > 1 and sum(map(size, self.cache.values())) > self.CACHE_BYTES:
            oldest = next(iter(self.cache))
            if oldest == newest:
                break
            self.cache.pop(oldest)

    def forget(self):
        """Another note opens: nothing of this one stays in memory."""
        self.clear()
        self.cache.clear()

    def apply(self):
        b, view = self.ed.buffer, self.ed.view
        want = []
        for n, line in enumerate(self.ed.text().split("\n")):
            m = self.LINE.match(line) if "!" in line else None
            texture, size = (self._texture((m.group(1) or m.group(2)).strip()) if m else None) or (None, None)
            if texture:
                w, h = size
                k = min(1.0, max(80, view.get_width() - 8) / w, self.MAX_H / h)
                want.append((n, m.group(0), texture, max(1, round(w * k)), max(1, round(h * k))))
        same = [(name, w, h) for _n, name, _t, w, h in want] == [key for _m, _w, _h, key in self.shown]
        if not same:                         # (typing elsewhere keeps the pictures: no flicker)
            self.clear()
        table = b.get_tag_table()
        start, end = b.get_bounds()
        old = []
        table.foreach(lambda t: old.append(t) if (t.props.name or "").startswith("picture-") else None)
        for tag in old:
            table.remove(tag)
        for i, (n, name, texture, w, h) in enumerate(want):
            _ok, a = b.get_iter_at_line(n)
            z = a.copy()
            if not z.forward_line():
                z = b.get_end_iter()
            tag = f"picture-{h}"
            if not table.lookup(tag):
                b.create_tag(tag, pixels_below_lines=h + 2 * self.PAD)
            b.apply_tag_by_name(tag, a, z)
            if same:
                b.move_mark(self.shown[i][0], a)
                continue
            pic = Gtk.Picture(paintable=texture, can_shrink=True, css_classes=["mk-note-picture"],
                              overflow=Gtk.Overflow.HIDDEN, can_target=False)
            pic.set_size_request(w, h)
            view.add_overlay(pic, 0, -4000)
            self.shown.append((b.create_mark(None, a, False), pic, h, (name, w, h)))
        self.place()

    def place(self):
        """Each picture into the room under its line, now and whenever the text's layout moves."""
        if self.shown and not self._place_id:
            self._place_id = GLib.timeout_add(30, self._place)

    def _place(self):
        self._place_id = 0
        for mark, widget, h, _key in self.shown:
            it = self.ed.buffer.get_iter_at_mark(mark)
            it.set_line_offset(0)
            y, line_h = self.ed.view.get_line_yrange(it)
            self.ed.view.move_overlay(widget, 0, y + line_h - h - self.PAD)
        return GLib.SOURCE_REMOVE


# ======================================================================= editor
class Editor(Gtk.Box):
    """The note: a big title, the Markdown body, a footer with the word count."""

    def __init__(self, win):
        super().__init__(orientation=Gtk.Orientation.VERTICAL)
        self.win = win
        self.rel = None
        self.trashed = False
        self.saved_text = ""
        self._save_id = 0
        self._style_id = 0
        self._loading = False

        self.title = Gtk.Entry(css_classes=["mk-note-title"], placeholder_text="Title", hexpand=True)
        self.title.connect("activate", lambda *_: (self.rename(), self.view.grab_focus()))
        focus = Gtk.EventControllerFocus()
        focus.connect("leave", lambda *_: self.rename())
        self.title.add_controller(focus)

        self.buffer = Gtk.TextBuffer()
        self.styler = Styler(self.buffer)
        self.view = Gtk.TextView(buffer=self.buffer, wrap_mode=Gtk.WrapMode.WORD_CHAR,
                                 css_classes=["mk-note-body"], vexpand=True,
                                 top_margin=8, bottom_margin=160, pixels_below_lines=3,
                                 pixels_inside_wrap=2)
        self.buffer.connect("changed", self._changed)
        keys = Gtk.EventControllerKey()
        keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        keys.connect("key-pressed", self._key)
        self.view.add_controller(keys)
        self.pictures = Pictures(self)
        self.view.connect("paste-clipboard", self._paste)
        drop = Gtk.DropTarget(actions=Gdk.DragAction.COPY)
        drop.set_gtypes([Gdk.FileList, Gdk.Texture])
        drop.connect("drop", self._drop)
        self.view.add_controller(drop)

        page = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, margin_top=28,
                       margin_start=28, margin_end=28)
        page.append(self.title)
        page.append(self.view)
        clamp = Adw.Clamp(maximum_size=780, tightening_threshold=620, child=page)
        self.scroller = Gtk.ScrolledWindow(child=clamp, vexpand=True,
                                           hscrollbar_policy=Gtk.PolicyType.NEVER)

        self.banner = Adw.Banner(title="This note is in the Trash", button_label="Restore")
        self.banner.connect("button-clicked", lambda *_: self.win.restore_current())

        footer = Gtk.Box(spacing=12, css_classes=["mk-note-footer"])
        self.stats = L("")
        self.state = L("", xalign=1, hexpand=True)
        footer.append(self.stats)
        footer.append(self.state)

        self.append(self.banner)
        self.append(self.scroller)
        self.append(Gtk.Separator())
        self.append(footer)
        self.slash = SlashMenu(self)

    # ---- load / save
    def load(self, rel, trashed=False):
        self.flush()
        self.rel, self.trashed = rel, trashed
        vault = self.win.vault
        text = vault.read_trashed(rel) if trashed else vault.read(rel)
        self._loading = True
        self.buffer.set_text(text)
        self._loading = False
        self.saved_text = text
        self.title.set_text(Path(rel).stem)
        editable = not trashed
        self.title.set_editable(editable)
        self.view.set_editable(editable)
        self.view.set_cursor_visible(editable)
        self.banner.set_revealed(trashed)
        self.buffer.place_cursor(self.buffer.get_start_iter())
        self.styler.apply()
        self.pictures.forget()
        self.pictures.apply()
        self._footer("Saved" if not trashed else "Read-only")
        self.scroller.get_vadjustment().set_value(0)

    def clear(self):
        self.flush()
        self.rel = None
        self._loading = True
        self.buffer.set_text("")
        self._loading = False
        self.title.set_text("")
        self.banner.set_revealed(False)

    def text(self):
        s, e = self.buffer.get_bounds()
        return self.buffer.get_text(s, e, True)

    def flush(self):
        """Write now if anything changed (switching notes, closing, Ctrl+S)."""
        if self._save_id:
            GLib.source_remove(self._save_id)
            self._save_id = 0
        if not self.rel or self.trashed:
            return False
        text = self.text()
        if text == self.saved_text:
            return False
        try:
            self.win.vault.write(self.rel, text)
        except OSError as error:
            self.win.toast(f"Couldn't save: {error.strerror}")
            return False
        self.saved_text = text
        self._footer("Saved")
        self.win.note_saved(self.rel)
        return True

    def rename(self):
        if not self.rel or self.trashed:
            return
        title = self.title.get_text().strip() or "Untitled"
        if title == Path(self.rel).stem:
            return
        self.flush()
        try:
            new = self.win.vault.rename(self.rel, new_title=title)
        except OSError as error:
            self.win.toast(f"Couldn't rename: {error.strerror}")
            return
        self.rel = new
        self.title.set_text(Path(new).stem)
        self.win.refresh(keep=new)

    def _footer(self, state):
        self.stats.set_label(ed.stats_line(self.text()))
        self.state.set_label(state)

    def _changed(self, *_):
        if self._loading:
            return
        if not self._style_id:
            self._style_id = GLib.timeout_add(STYLE_DELAY_MS, self._restyle)
        if self.rel and not self.trashed:
            if self._save_id:
                GLib.source_remove(self._save_id)
            self._save_id = GLib.timeout_add(SAVE_DELAY_MS, self._autosave)
            self.state.set_label("Editing…")
        self.slash.update()

    def _restyle(self):
        self._style_id = 0
        self.styler.apply()
        self.pictures.apply()
        self.stats.set_label(ed.stats_line(self.text()))
        return GLib.SOURCE_REMOVE

    def _autosave(self):
        self._save_id = 0
        self.flush()
        return GLib.SOURCE_REMOVE

    # ---- pictures: Ctrl+V, drag and drop, Insert picture
    def _paste(self, view):
        if not view.get_editable() or not self.rel:
            return
        clipboard = self.get_clipboard()
        formats = clipboard.get_formats()
        kind = ed.paste_kind(formats.get_mime_types() or [],
                             formats.contain_gtype(Gdk.Texture), formats.contain_gtype(Gdk.FileList))
        if kind == "text":
            return
        view.stop_emission_by_name("paste-clipboard")
        rel = self.rel

        def got_text(c, res):
            try:
                text = c.read_text_finish(res)
            except GLib.Error:
                text = None
            if text and self.rel == rel:
                self.buffer.delete_selection(True, True)
                self.buffer.insert_at_cursor(text)

        def got_files(c, res):
            try:
                files = [Path(f.get_path()) for f in c.read_value_finish(res).get_files() if f.get_path()]
            except (GLib.Error, AttributeError):
                files = []
            if not self.add_files(files):
                clipboard.read_text_async(None, got_text)     # (not pictures: their names)

        def got_texture(c, res):
            try:
                texture = c.read_texture_finish(res)
            except GLib.Error as error:
                self.win.toast(f"Couldn't paste the picture: {error.message}")
                return
            self.add_picture(lambda: texture.save_to_png_bytes().get_data(), ".png", "Pasted image", rel)
        if kind == "files":
            clipboard.read_value_async(Gdk.FileList, GLib.PRIORITY_DEFAULT, None, got_files)
        else:
            clipboard.read_texture_async(None, got_texture)

    def _drop(self, _target, value, x, y):
        if not self.view.get_editable() or not self.rel:
            return False
        bx, by = self.view.window_to_buffer_coords(Gtk.TextWindowType.WIDGET, int(x), int(y))
        _ok, it = self.view.get_iter_at_location(bx, by)
        self.buffer.place_cursor(it)
        if isinstance(value, Gdk.FileList):
            return self.add_files([Path(f.get_path()) for f in value.get_files() if f.get_path()])
        self.add_picture(lambda: value.save_to_png_bytes().get_data(), ".png", "Dropped image", self.rel)
        return True

    def add_files(self, files):
        pictures = [p for p in files if p.suffix.lower() in nv.IMAGE_EXT and p.is_file()]
        for p in pictures:
            self.add_picture(p.read_bytes, p.suffix.lower(), p.stem, self.rel)
        return bool(pictures)

    def add_picture(self, read, ext, stem, rel):
        """Save the picture in the vault (on a worker thread) and embed it on a line of its own at the
        cursor. READ gives its bytes. If another note is open by then, it goes at the end of its own."""
        vault, stamp = self.win.vault, datetime.now()

        def work():
            try:
                att, error = vault.save_attachment(read(), ext, f"{stem} {stamp:%Y%m%d-%H%M%S}"), None
            except (OSError, GLib.Error) as e:
                att, error = None, str(e)
            GLib.idle_add(done, att, error)

        def done(att, error):
            if error:
                self.win.toast(f"Couldn't add the picture: {error}")
                return GLib.SOURCE_REMOVE
            embed = f"![[{Path(att).name}]]"
            if self.rel != rel:
                vault.write(rel, vault.read(rel).rstrip("\n") + f"\n\n{embed}\n")
                self.win.toast(f"Picture added to “{Path(rel).stem}”")
                return GLib.SOURCE_REMOVE
            b = self.buffer
            b.begin_user_action()
            b.delete_selection(True, True)
            before = "" if not self.line_before_cursor() else "\n"
            at = b.get_iter_at_mark(b.get_insert())
            b.insert_at_cursor(f"{before}{embed}" + ("\n" if at.ends_line() else "\n\n"))
            b.end_user_action()
            self.flush()
            return GLib.SOURCE_REMOVE
        threading.Thread(target=work, daemon=True).start()

    def insert_picture(self):
        kinds = Gtk.FileFilter()
        kinds.set_name("Pictures")
        for ext in sorted(nv.IMAGE_EXT):
            kinds.add_suffix(ext[1:])
        dialog = Gtk.FileDialog(title="Insert picture", default_filter=kinds)

        def chosen(d, res):
            try:
                self.add_files([Path(f.get_path()) for f in d.open_multiple_finish(res) if f.get_path()])
            except GLib.Error:
                pass
        dialog.open_multiple(self.win, None, chosen)

    # ---- line helpers
    def _line_bounds(self):
        it = self.buffer.get_iter_at_mark(self.buffer.get_insert())
        start = it.copy()
        start.set_line_offset(0)
        end = it.copy()
        if not end.ends_line():
            end.forward_to_line_end()
        return start, it, end

    def line_before_cursor(self):
        start, cursor, _ = self._line_bounds()
        return self.buffer.get_text(start, cursor, True)

    def insert_snippet(self, text, cursor_at):
        b = self.buffer
        mark = b.get_insert()
        b.insert_at_cursor(text)
        it = b.get_iter_at_mark(mark)
        it.backward_chars(len(text) - cursor_at)
        b.place_cursor(it)
        self.view.scroll_mark_onscreen(mark)

    def toggle_task(self):
        start, _, end = self._line_bounds()
        line = self.buffer.get_text(start, end, True)
        new = ed.toggle_task(line)
        b = self.buffer
        b.begin_user_action()
        b.delete(start, end)
        b.insert(start, new)
        b.end_user_action()

    def wrap(self, marker):
        b = self.buffer
        if b.get_has_selection():
            s, e = b.get_selection_bounds()
            text = b.get_text(s, e, True)
            b.begin_user_action()
            b.delete(s, e)
            b.insert(s, f"{marker}{text}{marker}")
            b.end_user_action()
        else:
            self.insert_snippet(marker * 2, len(marker))

    def copy_code(self):
        b = self.buffer
        offset = b.get_iter_at_mark(b.get_insert()).get_offset()
        code = ed.code_block_at(self.text(), offset)
        if code is None:
            self.win.toast("Put the cursor inside a ``` code block first")
            return
        self.get_clipboard().set(code)
        self.win.toast("Code copied")

    def _key(self, _ctl, keyval, _code, state):
        if self.slash.visible() and self.slash.key(keyval):
            return True
        ctrl = bool(state & Gdk.ModifierType.CONTROL_MASK)
        shift = bool(state & Gdk.ModifierType.SHIFT_MASK)
        if not self.view.get_editable():
            return False
        if keyval in (Gdk.KEY_Return, Gdk.KEY_KP_Enter):
            if ctrl:
                self.toggle_task()
                return True
            if shift:
                return False
            start, cursor, _ = self._line_bounds()
            line = self.buffer.get_text(start, cursor, True)
            cont = ed.continue_list(line)
            if cont is None:
                return False
            b = self.buffer
            b.begin_user_action()
            if cont == "":                      # an empty item ends the list
                b.delete(start, cursor)
            else:
                b.insert_at_cursor("\n" + cont)
            b.end_user_action()
            self.view.scroll_mark_onscreen(b.get_insert())
            return True
        if ctrl and keyval in (Gdk.KEY_b, Gdk.KEY_B) and not shift:
            self.wrap("**")
            return True
        if ctrl and keyval in (Gdk.KEY_i, Gdk.KEY_I) and not shift:
            self.wrap("*")
            return True
        if ctrl and shift and keyval in (Gdk.KEY_c, Gdk.KEY_C):
            self.copy_code()
            return True
        if keyval == Gdk.KEY_Tab and not ctrl:
            start, _, _ = self._line_bounds()
            line = self.line_before_cursor()
            if ed.LIST_ITEM.match(line):
                self.buffer.insert(start, "    ")
                return True
        return False


class SlashMenu:
    """Type "/" at the start of a line (or after a space): headings, lists, code, tables..."""

    def __init__(self, editor):
        self.editor = editor
        self.query = None
        self.items = []
        self.list = Gtk.ListBox(selection_mode=Gtk.SelectionMode.SINGLE, css_classes=["mk-slash"])
        self.list.connect("row-activated", lambda _l, row: self.choose(row.get_index()))
        scroller = Gtk.ScrolledWindow(child=self.list, propagate_natural_height=True,
                                      max_content_height=320, min_content_width=260,
                                      hscrollbar_policy=Gtk.PolicyType.NEVER)
        self.popover = Gtk.Popover(child=scroller, autohide=False, has_arrow=False,
                                   position=Gtk.PositionType.BOTTOM, can_focus=False)
        self.popover.set_parent(editor.view)

    def visible(self):
        return self.popover.get_visible()

    def update(self):
        ed_ = self.editor
        if not ed_.view.get_editable():
            return
        query = ed.slash_query(ed_.line_before_cursor())
        items = ed.slash_matches(query) if query is not None else []
        if not items:
            self.hide()
            return
        self.query, self.items = query, items
        while (row := self.list.get_row_at_index(0)) is not None:
            self.list.remove(row)
        for _id, label, hint, _t in items:
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=1)
            box.append(L(label))
            box.append(L(hint, ["hint"]))
            self.list.append(Gtk.ListBoxRow(child=box))
        self.list.select_row(self.list.get_row_at_index(0))
        view = ed_.view
        rect = view.get_iter_location(ed_.buffer.get_iter_at_mark(ed_.buffer.get_insert()))
        x, y = view.buffer_to_window_coords(Gtk.TextWindowType.WIDGET, rect.x, rect.y)
        r = Gdk.Rectangle()
        r.x, r.y, r.width, r.height = x, y, 1, rect.height
        self.popover.set_pointing_to(r)
        self.popover.popup()

    def hide(self):
        self.query = None
        if self.popover.get_visible():
            self.popover.popdown()

    def key(self, keyval):
        row = self.list.get_selected_row()
        index = row.get_index() if row else 0
        if keyval == Gdk.KEY_Escape:
            self.hide()
            return True
        if keyval in (Gdk.KEY_Down, Gdk.KEY_Up):
            step = 1 if keyval == Gdk.KEY_Down else -1
            nxt = self.list.get_row_at_index(max(0, min(len(self.items) - 1, index + step)))
            self.list.select_row(nxt)
            return True
        if keyval in (Gdk.KEY_Return, Gdk.KEY_KP_Enter, Gdk.KEY_Tab):
            self.choose(index)
            return True
        return False

    def choose(self, index):
        if self.query is None or not (0 <= index < len(self.items)):
            return
        command = self.items[index][0]
        e = self.editor
        b = e.buffer
        cursor = b.get_iter_at_mark(b.get_insert())
        start = cursor.copy()
        start.backward_chars(len(self.query) + 1)        # the "/" and what followed it
        self.hide()
        b.begin_user_action()
        b.delete(start, cursor)
        text, at = ed.slash_text(command)
        e.insert_snippet(text, at)
        b.end_user_action()


# ======================================================================= Ctrl+K
class Palette:
    """Jump to any note, or run a command, by typing a few letters of it."""

    def __init__(self, win):
        self.win = win
        self.entry = Gtk.SearchEntry(placeholder_text="Jump to a note or run a command…", hexpand=True)
        self.list = Gtk.ListBox(css_classes=["mk-palette"], selection_mode=Gtk.SelectionMode.SINGLE)
        self.list.connect("row-activated", lambda _l, row: self.run(row))
        scroller = Gtk.ScrolledWindow(child=self.list, vexpand=True, min_content_height=320,
                                      hscrollbar_policy=Gtk.PolicyType.NEVER)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, margin_top=12,
                      margin_bottom=12, margin_start=12, margin_end=12)
        box.append(self.entry)
        box.append(scroller)
        self.entry.connect("search-changed", lambda *_: self.fill())
        self.entry.connect("activate", lambda *_: self.run(self.list.get_selected_row()))
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", self._key)
        self.entry.add_controller(keys)
        if hasattr(Adw, "Dialog"):
            self.dialog = Adw.Dialog(title="Go to", content_width=560, content_height=460, child=box)
        else:
            self.dialog = Gtk.Window(title="Go to", modal=True, default_width=560,
                                     default_height=460, child=box, transient_for=win)
        self.rows = []

    def commands(self):
        w = self.win
        return [("New note", "document-new-symbolic", w.new_note),
                ("Today's note", "x-office-calendar-symbolic", w.open_daily),
                ("Quick capture", "list-add-symbolic", w.app.quick_capture),
                ("Insert picture…", "insert-image-symbolic", w.editor.insert_picture),
                ("Focus: only the page", "view-fullscreen-symbolic", w.toggle_focus),
                ("Export as Markdown…", "document-save-symbolic", lambda: w.export("md")),
                ("Export as HTML…", "web-browser-symbolic", lambda: w.export("html")),
                ("Export as PDF…", "x-office-document-symbolic", lambda: w.export("pdf")),
                ("Show the vault in Files", "folder-open-symbolic", w.open_folder),
                ("Open in Notes Studio (ink, stickies, tables)", "applications-graphics-symbolic", w.open_studio)]

    def present(self):
        self.entry.set_text("")
        self.fill()
        if isinstance(self.dialog, Gtk.Window):
            self.dialog.present()
        else:
            self.dialog.present(self.win)
        self.entry.grab_focus()

    def fill(self):
        q = self.entry.get_text()
        notes = [("note", n["title"], n["folder"] or "Notes", n["rel"]) for n in self.win.vault.notes()]
        cmds = [("cmd", label, "Command", (icon, fn)) for label, icon, fn in self.commands()]
        if q.strip():
            items = ed.fuzzy_filter(q, notes + cmds, key=lambda i: i[1], limit=40)
        else:
            items = notes[:12] + cmds
        while (row := self.list.get_row_at_index(0)) is not None:
            self.list.remove(row)
        self.rows = items
        for kind, label, sub, data in items:
            box = Gtk.Box(spacing=12)
            icon = "text-x-generic-symbolic" if kind == "note" else data[0]
            box.append(Gtk.Image(icon_name=icon))
            box.append(L(label, hexpand=True, ellipsize=Pango.EllipsizeMode.END))
            box.append(L(sub, ["dim-label", "caption"]))
            self.list.append(Gtk.ListBoxRow(child=box))
        first = self.list.get_row_at_index(0)
        if first:
            self.list.select_row(first)

    def _key(self, _c, keyval, _code, _state):
        row = self.list.get_selected_row()
        i = row.get_index() if row else -1
        if keyval in (Gdk.KEY_Down, Gdk.KEY_Up):
            nxt = self.list.get_row_at_index(max(0, i + (1 if keyval == Gdk.KEY_Down else -1)))
            if nxt:
                self.list.select_row(nxt)
            return True
        if keyval == Gdk.KEY_Escape:
            self.close()
            return True
        return False

    def close(self):
        self.dialog.close()

    def run(self, row):
        if row is None:
            return
        kind, _label, _sub, data = self.rows[row.get_index()]
        self.close()
        if kind == "note":
            self.win.open(data)
        else:
            data[1]()


# ======================================================================= the window
class NotesWindow(Adw.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="MK Notes", default_width=1240, default_height=780)
        self.app = app
        self.vault = nv.Vault()
        self.scope = ("all", None)
        self.notes = []
        self.server = None
        self.set_size_request(360, 420)

        self.toasts = Adw.ToastOverlay()
        self.editor = Editor(self)

        # ---- pane 1: libraries
        self.libraries = Gtk.ListBox(css_classes=["navigation-sidebar"])
        self.libraries.connect("row-selected", self._library_selected)
        lib_header = Adw.HeaderBar()
        new_folder = Gtk.Button(icon_name="folder-new-symbolic", tooltip_text="New folder")
        new_folder.connect("clicked", lambda *_: self.new_folder())
        lib_header.pack_start(new_folder)
        lib_header.pack_end(self._main_menu())
        lib_view = Adw.ToolbarView(content=Gtk.ScrolledWindow(child=self.libraries,
                                                              hscrollbar_policy=Gtk.PolicyType.NEVER))
        lib_view.add_top_bar(lib_header)
        lib_page = Adw.NavigationPage(title="MK Notes", child=lib_view)

        # ---- pane 2: the list
        self.list = Gtk.ListBox(css_classes=["navigation-sidebar"])
        self.list.connect("row-activated", lambda _l, row: self._row_open(row))
        self.list.set_placeholder(Adw.StatusPage(icon_name="document-edit-symbolic", title="No notes here",
                                                 description="Ctrl+N starts one"))
        self.search = Gtk.SearchEntry(placeholder_text="Search notes (tag:x path:y)", hexpand=True)
        self.search.connect("search-changed", lambda *_: self.fill_list())
        search_box = Gtk.Box(margin_start=10, margin_end=10, margin_bottom=6)
        search_box.append(self.search)
        list_header = Adw.HeaderBar()
        self.list_title = Adw.WindowTitle(title="All Notes")
        list_header.set_title_widget(self.list_title)
        new = Gtk.Button(icon_name="document-new-symbolic", tooltip_text="New note (Ctrl+N)")
        new.connect("clicked", lambda *_: self.new_note())
        list_header.pack_end(new)
        list_view = Adw.ToolbarView(content=Gtk.ScrolledWindow(child=self.list,
                                                               hscrollbar_policy=Gtk.PolicyType.NEVER))
        list_view.add_top_bar(list_header)
        list_view.add_top_bar(search_box)
        self.list_page = Adw.NavigationPage(title="Notes", child=list_view)

        # ---- pane 3: the editor
        ed_header = Adw.HeaderBar(show_title=False)
        self.pin = Gtk.ToggleButton(icon_name="view-pin-symbolic", tooltip_text="Pin")
        self.pin.connect("toggled", self._pin_toggled)
        ed_header.pack_end(self._note_menu())
        ed_header.pack_end(self.pin)
        palette_btn = Gtk.Button(icon_name="system-search-symbolic", tooltip_text="Go to… (Ctrl+K)")
        palette_btn.connect("clicked", lambda *_: self.palette.present())
        ed_header.pack_start(palette_btn)
        self.empty = Adw.StatusPage(icon_name="accessories-text-editor-symbolic", title="No note open",
                                    description="Pick one on the left, or press Ctrl+N")
        self.editor_stack = Gtk.Stack()
        self.editor_stack.add_named(self.empty, "empty")
        self.editor_stack.add_named(self.editor, "note")
        ed_view = Adw.ToolbarView(content=self.editor_stack)
        ed_view.add_top_bar(ed_header)
        self.editor_page = Adw.NavigationPage(title="Note", child=ed_view)

        # ---- nesting: libraries | (list | editor)
        self.inner = Adw.NavigationSplitView(sidebar=self.list_page, content=self.editor_page,
                                             min_sidebar_width=260, max_sidebar_width=380,
                                             sidebar_width_fraction=0.34)
        self.outer = Adw.NavigationSplitView(sidebar=lib_page, min_sidebar_width=200,
                                             max_sidebar_width=260, sidebar_width_fraction=0.2,
                                             content=Adw.NavigationPage(title="Notes", child=self.inner))
        self.toasts.set_child(self.outer)
        self.set_content(self.toasts)
        if hasattr(Adw, "Breakpoint"):
            narrow = Adw.Breakpoint.new(Adw.BreakpointCondition.parse("max-width: 900sp"))
            narrow.add_setter(self.outer, "collapsed", True)
            self.add_breakpoint(narrow)
            phone = Adw.Breakpoint.new(Adw.BreakpointCondition.parse("max-width: 560sp"))
            phone.add_setter(self.outer, "collapsed", True)
            phone.add_setter(self.inner, "collapsed", True)
            self.add_breakpoint(phone)

        self.palette = Palette(self)
        self._actions()
        self.connect("close-request", self._closing)
        self.connect("notify::is-active", self._activated)
        self.fill_libraries()
        self.fill_list()
        self._start_sync()

    # ---- menus and actions
    def _main_menu(self):
        menu = Gio.Menu()
        menu.append("Today's Note", "win.daily")
        menu.append("Quick Capture", "app.quick")
        section = Gio.Menu()
        section.append("Show the Vault in Files", "win.folder")
        section.append("Empty Trash", "win.empty-trash")
        menu.append_section(None, section)
        studio = Gio.Menu()
        studio.append("Open in Notes Studio", "win.studio")
        menu.append_section("For ink, sticky notes and a mind map:", studio)
        about = Gio.Menu()
        about.append("Keyboard Shortcuts", "win.shortcuts")
        menu.append_section(None, about)
        return Gtk.MenuButton(icon_name="open-menu-symbolic", menu_model=menu, tooltip_text="Menu")

    def _note_menu(self):
        menu = Gio.Menu()
        export = Gio.Menu()
        export.append("Markdown…", "win.export::md")
        export.append("HTML…", "win.export::html")
        export.append("PDF…", "win.export::pdf")
        menu.append_submenu("Export", export)
        menu.append("Insert Picture…", "win.picture")
        menu.append("Focus: Only the Page", "win.focus")
        menu.append("Copy Code Block", "win.copy-code")
        menu.append("Toggle Checklist Item", "win.toggle-task")
        danger = Gio.Menu()
        danger.append("Move to Trash", "win.trash")
        danger.append("Delete Forever", "win.purge")
        menu.append_section(None, danger)
        return Gtk.MenuButton(icon_name="view-more-symbolic", menu_model=menu, tooltip_text="Note")

    def _actions(self):
        def add(name, fn, accels=(), param=None):
            action = Gio.SimpleAction.new(name, GLib.VariantType.new(param) if param else None)
            action.connect("activate", lambda _a, p: fn(p.get_string()) if param else fn())
            self.add_action(action)
            if accels:
                self.app.set_accels_for_action(f"win.{name}" + ("" if not param else ""), list(accels))
            return action
        add("new", self.new_note, ["<Control>n"])
        add("palette", lambda: self.palette.present(), ["<Control>k", "<Control>p"])
        add("find", lambda: self.search.grab_focus(), ["<Control>f"])
        add("save", lambda: self.editor.flush() and self.toast("Saved"), ["<Control>s"])
        add("daily", self.open_daily, ["<Control>d"])
        add("folder", self.open_folder)
        add("studio", self.open_studio)
        add("picture", self.editor.insert_picture, ["<Control><Shift>i"])
        add("focus", self.toggle_focus, ["F9", "<Control><Shift>f"])
        add("copy-code", self.editor.copy_code)
        add("toggle-task", self.editor.toggle_task)
        add("trash", self.trash_current, ["<Control>Delete"])
        add("purge", self.purge_current)
        add("empty-trash", self.empty_trash)
        add("shortcuts", self.show_shortcuts, ["<Control>question"])
        add("export", self.export, param="s")

    # ---- libraries
    def fill_libraries(self):
        lib = self.libraries
        while (row := lib.get_row_at_index(0)) is not None:
            lib.remove(row)
        self._lib_scopes = []
        notes = self.vault.notes()

        def item(label, icon, scope, count=None):
            box = Gtk.Box(spacing=10)
            box.append(Gtk.Image(icon_name=icon) if icon else Gtk.Image(pixel_size=16))
            box.append(L(label, hexpand=True, ellipsize=Pango.EllipsizeMode.END))
            if count is not None:
                box.append(L(str(count), ["dim-label", "caption"]))
            lib.append(Gtk.ListBoxRow(child=box))
            self._lib_scopes.append((scope, label))

        def header(text):
            row = Gtk.ListBoxRow(selectable=False, activatable=False,
                                 child=L(text.upper(), ["mk-eyebrow", "dim-label", "caption-heading"],
                                         margin_top=12, margin_start=6))
            lib.append(row)
            self._lib_scopes.append((None, None))

        item("All Notes", "view-list-symbolic", ("all", None), len(notes))
        item("Pinned", "view-pin-symbolic", ("pinned", None), len(self.vault.state["pinned"]))
        item("Daily", "x-office-calendar-symbolic", ("folder", "Daily"),
             sum(1 for n in notes if n["folder"] == "Daily"))
        folders = [f for f in self.vault.folders() if f not in ("Daily", "Templates")]
        if folders:
            header("Folders")
            for f in folders:
                item(f, "folder-symbolic", ("folder", f), sum(1 for n in notes if n["folder"] == f))
        icons = Gtk.IconTheme.get_for_display(self.get_display())

        def theme_has(name):
            return icons.has_icon(name)
        tags = self.vault.all_tags()[:12]
        if tags:
            header("Tags")
            for tag, count in tags:
                item(f"#{tag}", "tag-outline-symbolic" if theme_has("tag-outline-symbolic") else None,
                     ("tag", tag), count)
        header("")
        item("Trash", "user-trash-symbolic", ("trash", None), len(self.vault.trashed()))
        for i, (scope, _l) in enumerate(self._lib_scopes):
            if scope == self.scope:
                lib.select_row(lib.get_row_at_index(i))
                break

    def _library_selected(self, _lb, row):
        if row is None:
            return
        scope, label = self._lib_scopes[row.get_index()]
        if scope is None or scope == self.scope:
            return
        self.scope = scope
        self.list_title.set_title(label)
        self.search.set_text("")
        self.fill_list()
        self.outer.set_show_content(True)

    # ---- the list
    def scoped_notes(self):
        kind, value = self.scope
        q = self.search.get_text().strip()
        if kind == "trash":
            notes = self.vault.trashed()
            if q:
                notes = [n for n in notes if q.lower() in n["title"].lower()]
            return notes, True
        if q:
            notes = [n for n, _ in self.vault.search(q)]
        else:
            notes = self.vault.notes()
        if kind == "pinned":
            pins = self.vault.state["pinned"]
            notes = sorted((n for n in notes if n["rel"] in pins), key=lambda n: pins.index(n["rel"]))
        elif kind == "folder":
            notes = [n for n in notes if n["folder"] == value or n["folder"].startswith(value + "/")]
        elif kind == "tag":
            notes = [n for n in notes if any(t == value or t.startswith(value + "/")
                                             for t in self.vault.tags(self.vault.read(n["rel"])))]
        if not q and kind != "pinned":
            pins = set(self.vault.state["pinned"])
            notes.sort(key=lambda n: (n["rel"] not in pins, -n["mtime"]))
        return notes, False

    def fill_list(self, keep=None):
        self.notes, trashed = self.scoped_notes()
        self._trash_list = trashed
        lb = self.list
        while (row := lb.get_row_at_index(0)) is not None:
            lb.remove(row)
        pins = set(self.vault.state["pinned"])
        for n in self.notes:
            text = self.vault.read_trashed(n["rel"]) if trashed else self.vault.read(n["rel"])
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=3, css_classes=["mk-note-row"])
            top = Gtk.Box(spacing=6)
            top.append(L(n["title"], ["title"], hexpand=True, ellipsize=Pango.EllipsizeMode.END))
            if n["rel"] in pins and not trashed:
                top.append(Gtk.Image(icon_name="view-pin-symbolic", css_classes=["dim-label"]))
            top.append(L(ed.when(n["mtime"]), ["when"]))
            box.append(top)
            snippet = ed.preview(text) or "No additional text"
            box.append(L(snippet, ["snippet"], wrap=True, lines=2, ellipsize=Pango.EllipsizeMode.END,
                         max_width_chars=40))
            if n["folder"] and self.scope[0] in ("all", "pinned", "tag"):
                box.append(L(n["folder"], ["when"]))
            row = Gtk.ListBoxRow(child=box)
            row.rel = n["rel"]
            lb.append(row)
        target = keep or self.editor.rel
        for i, n in enumerate(self.notes):
            if n["rel"] == target:
                lb.select_row(lb.get_row_at_index(i))
                break

    def refresh(self, keep=None):
        self.fill_libraries()
        self.fill_list(keep=keep)

    def _row_open(self, row):
        self.open(row.rel, trashed=self._trash_list)

    # ---- opening and editing
    def open(self, rel, trashed=False):
        if not trashed:
            try:
                if not self.vault.path(rel).is_file():
                    self.toast("That note is gone")
                    self.refresh()
                    return
            except ValueError:
                return
        self.editor.load(rel, trashed=trashed)
        self.editor_stack.set_visible_child_name("note")
        self.editor_page.set_title(Path(rel).stem)
        self.pin.set_sensitive(not trashed)
        self.pin.handler_block_by_func(self._pin_toggled)
        self.pin.set_active(not trashed and self.vault.is_pinned(rel))
        self.pin.handler_unblock_by_func(self._pin_toggled)
        for i, n in enumerate(self.notes):
            if n["rel"] == rel:
                self.list.select_row(self.list.get_row_at_index(i))
                break
        self.inner.set_show_content(True)
        self.outer.set_show_content(True)
        if not trashed:
            self.editor.view.grab_focus()

    def new_note(self, title="Untitled", text=""):
        folder = self.scope[1] if self.scope[0] == "folder" else ""
        if self.scope[0] == "tag":
            text = text or f"#{self.scope[1]}\n\n"
        rel = self.vault.create(folder, title, text)
        if self.scope[0] == "trash":
            self.scope = ("all", None)
            self.list_title.set_title("All Notes")
        self.refresh(keep=rel)
        self.open(rel)
        self.editor.title.grab_focus()
        self.editor.title.select_region(0, -1)

    def open_daily(self):
        rel = self.vault.daily()
        self.refresh(keep=rel)
        self.open(rel)

    def note_saved(self, rel):
        # the list's order and snippet change; keep it calm: only redo the list
        self.fill_list(keep=rel)

    def _pin_toggled(self, button):
        if self.editor.rel and not self.editor.trashed:
            self.vault.set_pinned(self.editor.rel, button.get_active())
            self.refresh(keep=self.editor.rel)

    def trash_current(self):
        rel = self.editor.rel
        if not rel or self.editor.trashed:
            return
        self.editor.flush()
        self.vault.delete(rel)
        self.editor.clear()
        self.editor_stack.set_visible_child_name("empty")
        self.refresh()
        toast = Adw.Toast(title=f"“{Path(rel).stem}” moved to the Trash", button_label="Undo", timeout=6)
        trash_rel = rel

        def undo(*_):
            for n in self.vault.trashed():
                if n["rel"] == trash_rel:
                    back = self.vault.restore(n["rel"])
                    self.refresh(keep=back)
                    self.open(back)
                    return
        toast.connect("button-clicked", undo)
        self.toasts.add_toast(toast)

    def restore_current(self):
        if not (self.editor.rel and self.editor.trashed):
            return
        rel = self.vault.restore(self.editor.rel)
        self.scope = ("all", None)
        self.list_title.set_title("All Notes")
        self.refresh(keep=rel)
        self.open(rel)
        self.toast("Restored")

    def _confirm(self, heading, body, label, fn):
        if hasattr(Adw, "AlertDialog"):
            dlg = Adw.AlertDialog(heading=heading, body=body)
            dlg.add_response("cancel", "Cancel")
            dlg.add_response("go", label)
            dlg.set_response_appearance("go", Adw.ResponseAppearance.DESTRUCTIVE)
            dlg.set_default_response("cancel")
            dlg.connect("response", lambda _d, r: r == "go" and fn())
            dlg.present(self)
        else:
            dlg = Adw.MessageDialog(transient_for=self, heading=heading, body=body)
            dlg.add_response("cancel", "Cancel")
            dlg.add_response("go", label)
            dlg.set_response_appearance("go", Adw.ResponseAppearance.DESTRUCTIVE)
            dlg.connect("response", lambda _d, r: r == "go" and fn())
            dlg.present()

    def purge_current(self):
        rel, trashed = self.editor.rel, self.editor.trashed
        if not rel:
            return
        if not trashed:
            self.toast("Move it to the Trash first; Delete Forever works there")
            return

        def go():
            self.vault.purge(rel)
            self.editor.clear()
            self.editor_stack.set_visible_child_name("empty")
            self.refresh()
        self._confirm(f"Delete “{Path(rel).stem}” forever?", "It can't be brought back.", "Delete", go)

    def empty_trash(self):
        count = len(self.vault.trashed())
        if not count:
            self.toast("The Trash is already empty")
            return

        def go():
            if self.editor.trashed:
                self.editor.clear()
                self.editor_stack.set_visible_child_name("empty")
            self.vault.purge()
            self.refresh()
        self._confirm(f"Empty the Trash ({count} note{'s' if count != 1 else ''})?",
                      "They can't be brought back.", "Empty Trash", go)

    def new_folder(self):
        entry = Gtk.Entry(placeholder_text="Folder name", activates_default=True)

        def go():
            name = entry.get_text().strip()
            if name:
                rel = self.vault.create_folder(name)
                self.scope = ("folder", rel)
                self.list_title.set_title(rel)
                self.refresh()
        if hasattr(Adw, "AlertDialog"):
            dlg = Adw.AlertDialog(heading="New Folder", extra_child=entry)
            dlg.add_response("cancel", "Cancel")
            dlg.add_response("go", "Create")
            dlg.set_response_appearance("go", Adw.ResponseAppearance.SUGGESTED)
            dlg.set_default_response("go")
            dlg.connect("response", lambda _d, r: r == "go" and go())
            dlg.present(self)
        else:
            dlg = Adw.MessageDialog(transient_for=self, heading="New Folder", extra_child=entry)
            dlg.add_response("cancel", "Cancel")
            dlg.add_response("go", "Create")
            dlg.connect("response", lambda _d, r: r == "go" and go())
            dlg.present()

    # ---- export
    def export(self, kind):
        rel = self.editor.rel
        if not rel:
            self.toast("Open a note first")
            return
        self.editor.flush()
        stem = Path(rel).stem
        dialog = Gtk.FileDialog(initial_name=f"{stem}.{kind}", title=f"Export “{stem}”")
        docs = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS)
        if docs and Path(docs).is_dir():
            dialog.set_initial_folder(Gio.File.new_for_path(docs))

        def done(dlg, result):
            try:
                gfile = dlg.save_finish(result)
            except GLib.Error:
                return
            self._write_export(rel, kind, Path(gfile.get_path()))
        dialog.save(self, None, done)

    def _write_export(self, rel, kind, out):
        text = self.editor.text() if not self.editor.trashed else self.vault.read_trashed(rel)
        try:
            if kind == "md":
                out.write_text(text, encoding="utf-8")
            elif kind == "html":
                out.write_text(self.vault.page(rel, text, dark=False, printing=True), encoding="utf-8")
            else:
                try:
                    self.vault.pdf(rel, str(out))
                except ImportError:
                    self.toast("PDF export needs WeasyPrint: sudo dnf install python3-weasyprint")
                    return
        except ImportError:
            self.toast("HTML export needs python3-markdown: sudo dnf install python3-markdown")
            return
        except OSError as error:
            self.toast(f"Couldn't export: {error.strerror}")
            return
        toast = Adw.Toast(title=f"Exported {out.name}", button_label="Open", timeout=5)
        toast.connect("button-clicked", lambda *_: Gio.AppInfo.launch_default_for_uri(out.as_uri(), None))
        self.toasts.add_toast(toast)

    # ---- elsewhere
    def open_folder(self):
        Gio.AppInfo.launch_default_for_uri(self.vault.root.as_uri(), None)

    def toggle_focus(self):
        """F9: only the page, both side panes folded away; again: back."""
        on = not (self.outer.get_collapsed() and self.inner.get_collapsed())
        narrow = self.get_width() < 900
        self.outer.set_collapsed(on or narrow)
        self.inner.set_collapsed(on or self.get_width() < 560)
        if on:
            self.outer.set_show_content(True)
            self.inner.set_show_content(True)

    def open_studio(self):
        studio = shutil.which("mk-notes-studio") or str(Path(__file__).resolve().parents[2] / "bin/mk-notes-studio")
        args = [studio]
        if self.editor.rel and not self.editor.trashed:
            self.editor.flush()
            args.append(self.editor.rel)          # (the path: two folders may have a note of that name)
        try:
            subprocess.Popen(args, start_new_session=True)
        except OSError:
            self.toast("Notes Studio isn't installed (mk sync installs it)")

    def show_shortcuts(self):
        rows = [("Ctrl+K", "Go to a note or run a command"), ("Ctrl+N", "New note"),
                ("Ctrl+D", "Today's note"), ("Ctrl+F", "Search"), ("Ctrl+S", "Save now (it autosaves)"),
                ("/", "Slash menu: headings, lists, code, tables…"), ("Ctrl+Enter", "Tick a checklist item"),
                ("Ctrl+B / Ctrl+I", "Bold / italic"),
                ("Ctrl+V", "Paste text or a picture (you can drop pictures in too)"),
                ("Ctrl+Shift+I", "Insert a picture"), ("F9", "Focus: only the page, and back"), ("Tab", "Indent a list item"),
                ("Ctrl+Shift+C", "Copy the code block under the cursor"), ("Ctrl+Delete", "Move to Trash")]
        box = Gtk.ListBox(css_classes=["boxed-list"], selection_mode=Gtk.SelectionMode.NONE)
        for key, what in rows:
            box.append(Adw.ActionRow(title=what, subtitle=key))
        content = Gtk.ScrolledWindow(child=Adw.Clamp(child=box, margin_top=12, margin_bottom=12,
                                                     margin_start=12, margin_end=12),
                                     min_content_height=420)
        if hasattr(Adw, "Dialog"):
            tv = Adw.ToolbarView(content=content)
            tv.add_top_bar(Adw.HeaderBar())
            Adw.Dialog(title="Keyboard Shortcuts", content_width=460, child=tv).present(self)
        else:
            Gtk.Window(title="Keyboard Shortcuts", transient_for=self, modal=True, child=content,
                       default_width=460).present()

    def toast(self, text):
        self.toasts.add_toast(Adw.Toast(title=text, timeout=3))

    # ---- life cycle
    def _activated(self, *_):
        if not self.is_active():
            self.editor.flush()
            return
        # back from elsewhere: pick up notes changed by Obsidian, the phone or another editor
        rel = self.editor.rel
        if rel and not self.editor.trashed and not self.editor._save_id:
            try:
                disk = self.vault.read(rel)
            except ValueError:
                disk = None
            if disk is not None and disk != self.editor.saved_text and self.editor.text() == self.editor.saved_text:
                self.editor.load(rel)
        self.fill_list(keep=rel)

    def _closing(self, *_):
        self.editor.flush()
        if self.server:
            self.server.stop()
        return False

    def _start_sync(self):
        if verify and verify.requested():
            return
        if nv.load_conf().get("SYNC", "off") != "on":
            return
        try:
            from mkworkstation import notes_sync
            port = nv.load_conf().get("SYNC_PORT", "8765")
            self.server = notes_sync.Server(self.vault, port,
                                            on_change=lambda _r: GLib.idle_add(lambda: (self.refresh(), False)[1]))
            threading.Thread(target=self._serve, daemon=True).start()
        except Exception as error:          # sync is a bonus; the notes always open
            print(f"mk-notes: phone sync off: {error}", file=sys.stderr)
            self.server = None

    def _serve(self):
        try:
            self.server.start()
        except OSError as error:
            print(f"mk-notes: phone sync off: {error}", file=sys.stderr)
            self.server = None


# ======================================================================= quick capture
class QuickCapture(Adw.ApplicationWindow):
    """Super+Ctrl+N: a small window; Ctrl+Enter adds the text to the top of Inbox.md."""

    def __init__(self, app):
        super().__init__(application=app, title="Quick Note", default_width=560, default_height=300)
        self.add_css_class("mk-quick")           # (added: css_classes= would drop "background")
        self.app = app
        header = Adw.HeaderBar()
        add = Gtk.Button(label="Add to Inbox", css_classes=["suggested-action"], tooltip_text="Ctrl+Enter")
        add.connect("clicked", lambda *_: self.save())
        header.pack_end(add)
        self.buffer = Gtk.TextBuffer()
        view = Gtk.TextView(buffer=self.buffer, wrap_mode=Gtk.WrapMode.WORD_CHAR, top_margin=12,
                            bottom_margin=12, left_margin=16, right_margin=16, vexpand=True)
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", self._key)
        view.add_controller(keys)
        hint = L("Lands at the top of Inbox.md · Esc closes", ["dim-label", "caption"],
                 margin_start=16, margin_bottom=10, margin_top=6)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(Gtk.ScrolledWindow(child=view, vexpand=True))
        box.append(hint)
        tv = Adw.ToolbarView(content=box)
        tv.add_top_bar(header)
        self.set_content(tv)
        self.view = view
        GLib.idle_add(lambda: (view.grab_focus(), False)[1])

    def _key(self, _c, keyval, _code, state):
        if keyval == Gdk.KEY_Escape:
            self.close()
            return True
        if keyval in (Gdk.KEY_Return, Gdk.KEY_KP_Enter) and state & Gdk.ModifierType.CONTROL_MASK:
            self.save()
            return True
        return False

    def save(self):
        s, e = self.buffer.get_bounds()
        text = self.buffer.get_text(s, e, True)
        if not text.strip():
            self.close()
            return
        vault = self.app.window.vault if self.app.window else nv.Vault()
        vault.quick_add(text)
        if self.app.window:
            self.app.window.refresh()
        self.close()


# ======================================================================= the app
class NotesApp(Adw.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.HANDLES_COMMAND_LINE)
        self.window = None
        quick = Gio.SimpleAction.new("quick", None)
        quick.connect("activate", lambda *_: self.quick_capture())
        self.add_action(quick)

    def do_startup(self):
        Adw.Application.do_startup(self)
        if theme:
            theme.apply()
            theme.apply_css(CSS, key="mk-notes")
        else:
            provider = Gtk.CssProvider()
            provider.load_from_string(CSS)
            Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), provider,
                                                      Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        self.set_accels_for_action("app.quick", ["<Control><Shift>n"])

    def main_window(self):
        if self.window is None:
            self.window = NotesWindow(self)
            self.window.connect("destroy", lambda *_: setattr(self, "window", None))
        return self.window

    def quick_capture(self):
        win = QuickCapture(self)
        win.present()
        return win

    def do_command_line(self, cmd):
        args = cmd.get_arguments()[1:]
        if args and args[0] == "--quick":
            win = self.quick_capture()
            if verify:
                verify.attach(win, self, before=lambda: win.buffer.set_text(
                    "Call the dentist about Thursday\nand book the car service"))
            return 0
        win = self.main_window()
        if args and args[0] == "--daily":
            win.open_daily()
        elif args and not args[0].startswith("--"):
            name = " ".join(args)
            rel = win.vault.resolve(name) or win.vault.create("", name)
            win.refresh(keep=rel)
            win.open(rel)
        win.present()
        if verify and verify.requested():
            verify.attach(win, self, before=lambda: self._verify_setup(win))
        return 0

    def _verify_setup(self, win):
        """scripts/verify.sh: open a rich sample note (or MK_VERIFY_PAGE's) to show every pane."""
        page = verify.page()
        notes = win.vault.notes()
        rel = (win.vault.resolve(page) if page else None) or next(
            (n["rel"] for n in notes if win.vault.is_pinned(n["rel"])), notes[0]["rel"] if notes else None)
        if rel:
            win.open(rel)


def main(argv=None):
    argv = list(sys.argv if argv is None else argv)
    if "--serve" in argv[1:]:
        from mkworkstation import notes_sync
        notes_sync.serve_forever()
        return 0
    if "--studio" in argv[1:]:
        studio = shutil.which("mk-notes-studio") or str(Path(__file__).resolve().parents[2] / "bin/mk-notes-studio")
        os.execv(studio, [studio] + [a for a in argv[1:] if a != "--studio"])
    return NotesApp().run(argv)
