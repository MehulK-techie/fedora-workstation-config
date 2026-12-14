"""Small GTK4 + Libadwaita widgets every MK app shares, styled by theme/mk-design-system.css.

  stat_tile(label, icon)          -> (widget, set(value, detail)) a dashboard number
  led(profile)                    -> the power LED dot (quiet blue / balanced white / performance red)
  pill(text, kind)                -> a status chip (.mk-pill .success|warning|danger|accent)
  page_header(title, subtitle)    -> a big title block for the top of a page
  sidebar(rows, on_select)        -> a navigation-sidebar ListBox with section headers
  clamp(child)                    -> Adw.Clamp at the suite's reading width
"""
import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gtk, Pango  # noqa: E402

from . import hardware  # noqa: E402

READING_WIDTH = 920


def label(text="", classes=(), xalign=0.0, **kw):
    w = Gtk.Label(label=text, xalign=xalign, css_classes=list(classes), **kw)
    return w


def clamp(child, width=READING_WIDTH):
    return Adw.Clamp(maximum_size=width, tightening_threshold=width - 120, child=child)


def scrolled(child):
    return Gtk.ScrolledWindow(child=child, hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)


def page_header(title, subtitle=None):
    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, margin_bottom=8)
    box.append(label(title, ["mk-title-1"]))
    if subtitle:
        box.append(label(subtitle, ["mk-muted"], wrap=True))
    return box


def section(title):
    return label(title.upper(), ["mk-eyebrow"], margin_top=12)


def pill(text, kind=None):
    w = label(text, ["mk-pill"] + ([kind] if kind else []), xalign=0.5, valign=Gtk.Align.CENTER,
              halign=Gtk.Align.START)
    return w


def set_pill(w, text, kind=None):
    w.set_label(text)
    for k in ("success", "warning", "danger", "accent"):
        w.remove_css_class(k)
    if kind:
        w.add_css_class(kind)


def led(profile=None):
    dot = Gtk.Box(css_classes=["mk-led", hardware.led_for(profile)], valign=Gtk.Align.CENTER,
                  halign=Gtk.Align.CENTER, width_request=10, height_request=10)
    return dot


def set_led(dot, profile):
    for k in ("quiet", "balanced", "performance"):
        dot.remove_css_class(k)
    dot.add_css_class(hardware.led_for(profile))


def card(child=None, classes=()):
    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, css_classes=["mk-card", *classes])
    if child is not None:
        box.append(child)
    return box


def stat_tile(title, icon):
    """A card with an icon, a big number and a detail line; returns (widget, setter)."""
    box = card()
    box.set_hexpand(True)
    top = Gtk.Box(spacing=8)
    top.append(Gtk.Image(icon_name=icon, css_classes=["mk-muted"]))
    top.append(label(title, ["mk-stat-label"], hexpand=True))
    box.append(top)
    value = label("–", ["mk-stat-value"], ellipsize=Pango.EllipsizeMode.END, max_width_chars=10)
    detail = label("", ["mk-caption"], ellipsize=Pango.EllipsizeMode.END, max_width_chars=16)
    box.append(value)
    box.append(detail)

    def update(v, d=""):
        value.set_label(v)
        detail.set_label(d)
    return box, update


class Sidebar(Gtk.ListBox):
    """Rows: ("section", "Title") or (id, "Title", "icon-name"). on_select(id)."""

    def __init__(self, rows, on_select):
        super().__init__(css_classes=["navigation-sidebar", "mk-sidebar"],
                         selection_mode=Gtk.SelectionMode.SINGLE)
        self._ids = {}
        self._headers = {}
        pending = None
        for row in rows:
            if row[0] == "section":
                pending = row[1]
                continue
            pid, title, icon = row
            box = Gtk.Box(spacing=12, margin_top=8, margin_bottom=8, margin_start=6, margin_end=6)
            box.append(Gtk.Image(icon_name=icon))
            box.append(label(title, hexpand=True))
            r = Gtk.ListBoxRow(child=box)
            r.mk_id = pid
            if pending:
                self._headers[r] = pending
                pending = None
            self._ids[pid] = r
            self.append(r)
        self.set_header_func(self._header)
        self.connect("row-selected", lambda _l, r: r and on_select(r.mk_id))

    def _header(self, row, _before):
        title = self._headers.get(row)
        if title and row.get_header() is None:
            row.set_header(label(title.upper(), ["mk-eyebrow"], margin_start=14, margin_top=14, margin_bottom=4))

    def select(self, pid):
        row = self._ids.get(pid)
        if row is not None and self.get_selected_row() is not row:
            self.select_row(row)
