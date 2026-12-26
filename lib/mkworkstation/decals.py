"""Vector stamps for Photo Booth, drawn with cairo (no emoji, no image files, so they stay sharp at any size
and any rotation).

DECALS maps a key to (label, aspect, draw): `aspect` is width / height, and draw(cr, w, h) paints the stamp
into a w x h box with its top left at the origin. Shapes and the short words people shout at a photo; nothing
that belongs to anyone in particular.
"""
import math

import cairo
import gi

gi.require_version("Pango", "1.0")
gi.require_version("PangoCairo", "1.0")
from gi.repository import Pango, PangoCairo  # noqa: E402

INK = (0.07, 0.09, 0.13)


def _text(cr, text, cx, cy, size, rgb, weight="Bold", width=None, alpha=1.0, spacing=0):
    """TEXT centred on (cx, cy), SIZE px tall; shrunk to fit WIDTH if given."""
    layout = PangoCairo.create_layout(cr)
    layout.set_font_description(Pango.FontDescription.from_string(f"Sans {weight} {max(4, round(size))}px"))
    if spacing:
        attrs = Pango.AttrList()
        attrs.insert(Pango.attr_letter_spacing_new(round(spacing * Pango.SCALE)))
        layout.set_attributes(attrs)
    layout.set_text(text, -1)
    tw, th = layout.get_pixel_size()
    if width and tw > width:
        return _text(cr, text, cx, cy, size * width / tw, rgb, weight, None, alpha, spacing)
    cr.save()
    cr.move_to(cx - tw / 2, cy - th / 2)
    cr.set_source_rgba(*rgb, alpha)
    PangoCairo.show_layout(cr, layout)
    cr.restore()


def _round_rect(cr, x, y, w, h, r):
    cr.new_sub_path()
    cr.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    cr.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    cr.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    cr.close_path()


def cairo_linear(x0, y0, x1, y1, c0, c1):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    g.add_color_stop_rgb(0, *c0)
    g.add_color_stop_rgb(1, *c1)
    return g


def _sticker(cr, w, h, colours):
    """The path so far as a die-cut sticker: a white rim, COLOURS (top, bottom) inside."""
    path = cr.copy_path()
    cr.set_line_join(cairo.LINE_JOIN_ROUND)
    cr.set_source_rgb(1, 1, 1)
    cr.set_line_width(min(w, h) * 0.1)
    cr.stroke()
    cr.append_path(path)
    cr.set_source(cairo_linear(0, 0, 0, h, *colours))
    cr.fill()


def heart(cr, w, h):
    cr.new_path()
    cr.move_to(w * 0.5, h * 0.9)
    cr.curve_to(w * 0.1, h * 0.62, w * 0.08, h * 0.42, w * 0.08, h * 0.35)
    cr.curve_to(w * 0.08, h * 0.08, w * 0.42, h * 0.02, w * 0.5, h * 0.3)
    cr.curve_to(w * 0.58, h * 0.02, w * 0.92, h * 0.08, w * 0.92, h * 0.35)
    cr.curve_to(w * 0.92, h * 0.42, w * 0.9, h * 0.62, w * 0.5, h * 0.9)
    cr.close_path()
    _sticker(cr, w, h, ((1.0, 0.45, 0.55), (0.9, 0.16, 0.34)))


def star(cr, w, h):
    cr.new_path()
    for i in range(10):
        r = (0.44 if i % 2 == 0 else 0.2) * min(w, h)
        a = -math.pi / 2 + i * math.pi / 5
        (cr.line_to if i else cr.move_to)(w / 2 + r * math.cos(a), h * 0.52 + r * math.sin(a))
    cr.close_path()
    _sticker(cr, w, h, ((1.0, 0.86, 0.35), (0.98, 0.66, 0.1)))


def bubble(cr, w, h):
    """An empty speech bubble: put your own words in it."""
    m, r = h * 0.07, h * 0.26
    bottom = h * 0.74
    cr.new_path()
    _round_rect(cr, m, m, w - 2 * m, bottom - m, r)
    cr.new_sub_path()
    cr.move_to(w * 0.24, bottom - h * 0.02)
    cr.line_to(w * 0.2, h * 0.94)
    cr.line_to(w * 0.42, bottom - h * 0.02)
    cr.close_path()
    path = cr.copy_path()
    cr.set_source_rgb(*INK)
    cr.set_line_width(h * 0.07)
    cr.set_line_join(cairo.LINE_JOIN_ROUND)
    cr.stroke()
    cr.append_path(path)
    cr.set_source_rgb(1, 1, 1)
    cr.fill()


def crown_1st(cr, w, h):
    gold0, gold1, dark = (0.99, 0.9, 0.54), (0.85, 0.47, 0.04), (0.35, 0.2, 0.02)
    base_y, top_y = h * 0.62, h * 0.12
    cr.new_path()
    cr.move_to(w * 0.12, base_y)
    cr.line_to(w * 0.06, top_y + h * 0.08)
    cr.line_to(w * 0.3, h * 0.4)
    cr.line_to(w * 0.5, top_y)
    cr.line_to(w * 0.7, h * 0.4)
    cr.line_to(w * 0.94, top_y + h * 0.08)
    cr.line_to(w * 0.88, base_y)
    cr.close_path()
    cr.set_source(cairo_linear(0, top_y, 0, base_y, gold0, gold1))
    cr.fill_preserve()
    cr.set_source_rgb(*dark)
    cr.set_line_width(h * 0.025)
    cr.set_line_join(1)
    cr.stroke()
    for x, y in ((0.06, top_y + h * 0.08), (0.5, top_y), (0.94, top_y + h * 0.08)):   # the points' pearls
        cr.arc(w * x, y, h * 0.045, 0, 2 * math.pi)
        cr.set_source_rgb(0.99, 0.95, 0.8)
        cr.fill_preserve()
        cr.set_source_rgb(*dark)
        cr.set_line_width(h * 0.015)
        cr.stroke()
    cr.rectangle(w * 0.12, base_y, w * 0.76, h * 0.07)            # the band
    cr.set_source(cairo_linear(0, base_y, 0, base_y + h * 0.07, gold1, (0.6, 0.32, 0.02)))
    cr.fill()
    _round_rect(cr, w * 0.2, h * 0.74, w * 0.6, h * 0.22, h * 0.05)   # the ribbon
    cr.set_source_rgb(*INK)
    cr.fill_preserve()
    cr.set_source_rgb(*gold0)
    cr.set_line_width(h * 0.02)
    cr.stroke()
    _text(cr, "1ST", w / 2, h * 0.85, h * 0.15, gold0, "Heavy", w * 0.46, spacing=1)


def _word_stamp(word, rgb, ink=(1, 1, 1)):
    """A word on a solid, rounded label with a white rim."""
    def draw(cr, w, h):
        rim = h * 0.07
        _round_rect(cr, rim / 2, rim / 2, w - rim, h - rim, h * 0.3)
        cr.set_source_rgb(1, 1, 1)
        cr.fill()
        _round_rect(cr, rim * 1.4, rim * 1.4, w - 2.8 * rim, h - 2.8 * rim, h * 0.24)
        cr.set_source_rgb(*rgb)
        cr.fill()
        _text(cr, word, w / 2, h / 2, h * 0.5, ink, "Heavy", w * 0.8, spacing=1)
    return draw


DECALS = {
    "heart": ("Heart", 1.0, heart),
    "star": ("Star", 1.0, star),
    "crown": ("1st Place Crown", 1.0, crown_1st),
    "bubble": ("Speech bubble", 1.5, bubble),
    "love": ("LOVE", 2.3, _word_stamp("LOVE", (0.93, 0.27, 0.42))),
    "party": ("PARTY", 2.6, _word_stamp("PARTY", (0.49, 0.36, 0.93))),
    "squad": ("SQUAD", 2.7, _word_stamp("SQUAD", (0.1, 0.62, 0.55))),
    "cheers": ("CHEERS", 3.0, _word_stamp("CHEERS", (0.98, 0.75, 0.2), INK)),
    "bff": ("BFF", 1.8, _word_stamp("BFF", (0.2, 0.52, 0.94))),
    "wow": ("WOW!", 2.1, _word_stamp("WOW!", INK)),
}


def draw(cr, key, w, h):
    """Paint stamp KEY into the w x h box at the origin of CR."""
    DECALS[key][2](cr, w, h)
