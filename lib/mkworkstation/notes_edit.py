"""MK Notes editing logic, free of GTK so it can be unit-tested (tests/test_notes_edit.py).

Everything works on plain Markdown text: the note on disk is exactly what you typed.
"""
import re
from datetime import datetime

# ---------------------------------------------------------------- slash menu
# (id, label, hint, what to insert). "|" marks where the cursor goes; {date}/{time} fill in.
SLASH = [
    ("h1", "Heading 1", "Big section title", "# |"),
    ("h2", "Heading 2", "Medium section title", "## |"),
    ("h3", "Heading 3", "Small section title", "### |"),
    ("todo", "Checklist", "A box to tick", "- [ ] |"),
    ("bullet", "Bulleted list", "A simple list", "- |"),
    ("number", "Numbered list", "1, 2, 3", "1. |"),
    ("quote", "Quote", "Set text apart", "> |"),
    ("callout", "Callout", "A highlighted note box", "> [!note] |\n> "),
    ("code", "Code block", "Monospaced, with a copy action", "```\n|\n```"),
    ("table", "Table", "Two columns to start", "| | |\n| --- | --- |\n| | |"),
    ("divider", "Divider", "A horizontal rule", "---\n|"),
    ("date", "Today's date", "Inserts the date", "{date}|"),
    ("time", "Current time", "Inserts the time", "{time}|"),
    ("link", "Link to note", "[[Another note]]", "[[|]]"),
]


def slash_matches(query):
    """Slash commands whose label or id starts with (then contains) QUERY."""
    q = query.lower().strip()
    if not q:
        return list(SLASH)
    starts = [c for c in SLASH if c[0].startswith(q) or c[1].lower().startswith(q)]
    contains = [c for c in SLASH if c not in starts and (q in c[0] or q in c[1].lower())]
    return starts + contains


def slash_text(command_id, now=None):
    """(text, cursor offset inside it) for a slash command."""
    now = now or datetime.now()
    template = next(c[3] for c in SLASH if c[0] == command_id)
    template = template.replace("{date}", now.strftime("%A, %d %B %Y")).replace("{time}", now.strftime("%H:%M"))
    at = template.index("|")
    return template.replace("|", "", 1), at


SLASH_TRIGGER = re.compile(r"(?:^|\s)/([\w-]{0,20})$")


def slash_query(line_before_cursor):
    """The text after a "/" typed at the start of a line or after a space, else None."""
    m = SLASH_TRIGGER.search(line_before_cursor)
    return m.group(1) if m else None


# ---------------------------------------------------------------- lists
LIST_ITEM = re.compile(r"^(\s*)(?:([-*+]) \[([ xX])\] |([-*+]) |(\d+)([.)]) |(> ))")


def continue_list(line):
    """What Enter should start the next line with, or None for a plain newline.
    Returns "" (meaning: end the list, clear this line) when the item is empty."""
    m = LIST_ITEM.match(line)
    if not m:
        return None
    if not line[m.end():].strip():
        return ""
    indent = m.group(1)
    if m.group(2):
        return f"{indent}{m.group(2)} [ ] "
    if m.group(4):
        return f"{indent}{m.group(4)} "
    if m.group(5):
        return f"{indent}{int(m.group(5)) + 1}{m.group(6)} "
    return f"{indent}> "


def toggle_task(line):
    """Tick/untick a "- [ ]" line; make a plain line into a checklist item."""
    m = re.match(r"^(\s*[-*+] )\[([ xX])\]", line)
    if m:
        mark = " " if m.group(2).lower() == "x" else "x"
        return f"{m.group(1)}[{mark}]{line[m.end():]}"
    m = re.match(r"^(\s*)(?:[-*+] )?(.*)$", line)
    return f"{m.group(1)}- [ ] {m.group(2)}"


# ---------------------------------------------------------------- reading
def word_count(text):
    body = re.sub(r"```.*?```", " ", text, flags=re.S)
    return len(re.findall(r"[\w'’-]+", body))


def reading_minutes(words):
    return max(1, round(words / 220)) if words else 0


def stats_line(text):
    words = word_count(text)
    if not words:
        return "Empty"
    return f"{words:,} word{'s' if words != 1 else ''} · {reading_minutes(words)} min read"


def preview(text, limit=110):
    """The first line of real text, for the note list."""
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", "---", "```")):
            continue
        line = re.sub(r"^([-*+] \[[ xX]\] |[-*+] |\d+[.)] |> (\[![^\]]+\] )?)", "", line)
        line = re.sub(r"[*_`~]|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", lambda m: m.group(2) or m.group(1) or "", line)
        if line:
            return line[:limit]
    return ""


def code_block_at(text, offset):
    """The body of the ``` block that contains OFFSET, or None."""
    for m in re.finditer(r"^```[^\n]*\n(.*?)^```", text, flags=re.S | re.M):
        if m.start() <= offset <= m.end():
            return m.group(1).rstrip("\n")
    return None


# ---------------------------------------------------------------- Ctrl+K
def fuzzy_score(query, text):
    """Subsequence match: higher is better, None if QUERY's letters aren't all in TEXT in order.
    Consecutive letters, word starts and a prefix match all score extra."""
    q, t = query.lower().strip(), text.lower()
    if not q:
        return 0
    score, at, run = 0, 0, 0
    for ch in q:
        found = t.find(ch, at)
        if found < 0:
            return None
        run = run + 1 if found == at else 0
        score += 1 + run * 2 + (3 if found == 0 or not t[found - 1].isalnum() else 0)
        at = found + 1
    if t.startswith(q):
        score += 10
    return score - len(t) * 0.01


def fuzzy_filter(query, items, key=lambda x: x, limit=50):
    scored = [(fuzzy_score(query, key(item)), item) for item in items]
    scored = [(s, item) for s, item in scored if s is not None]
    scored.sort(key=lambda p: -p[0])
    return [item for _, item in scored[:limit]]


# ---------------------------------------------------------------- dates for the list
def when(ts, now=None):
    now = now or datetime.now()
    d = datetime.fromtimestamp(ts)
    if d.date() == now.date():
        return d.strftime("%H:%M")
    if (now.date() - d.date()).days == 1:
        return "Yesterday"
    if (now.date() - d.date()).days < 7:
        return d.strftime("%A")
    if d.year == now.year:
        return d.strftime("%d %b")
    return d.strftime("%d %b %Y")


# ---------- what Ctrl+V means
def paste_kind(mimes, has_texture=False, has_files=False):
    """"image", "files" or "text" for what's on the clipboard. Copied files come first (their icon is
    offered as a picture too); a picture that also carries plain text is a spreadsheet or document
    selection, where the text is what was meant. A browser's picture has HTML beside it, no plain text."""
    mimes = [m.lower() for m in mimes]
    if has_files or any(m in ("text/uri-list", "x-special/gnome-copied-files") for m in mimes):
        return "files"
    if any(m.startswith("text/plain") or m in ("utf8_string", "string") for m in mimes):
        return "text"
    if has_texture or any(m.startswith("image/") for m in mimes):
        return "image"
    return "text"


def plain_checklist(markdown):
    """A Markdown page as Notes Studio shows it: no # or **, checkboxes as boxes."""
    out = []
    for line in markdown.splitlines():
        line = re.sub(r"^#{1,3} ", "", line)
        line = re.sub(r"\*\*(.*?)\*\*", r"\1", line)
        line = re.sub(r"^(\s*)- \[ \] ?", "\\1\u2610 ", line)
        out.append(line)
    return "\n".join(out)


# ---------- Notes Studio's formatted page <-> Markdown
_MARKS = (("bold", "**", "**"), ("italic", "*", "*"), ("strike", "~~", "~~"), ("underline", "<u>", "</u>"))
_HEADS = {"title": "# ", "h1": "# ", "h2": "## ", "h3": "### "}
_BOXES = (("\u2610 ", "- [ ] "), ("\u2611 ", "- [x] "), ("\u2022 ", "- "))
_INLINE = re.compile(r"\*\*\*(?P<both>[^*\n]+?)\*\*\*|\*\*(?P<bold>[^*\n]+?)\*\*|(?<![*\w])\*(?P<italic>[^*\s][^*\n]*?)\*(?![*\w])"
                     r"|~~(?P<strike>[^~\n]+?)~~|<u>(?P<underline>.*?)</u>|==(?P<hl>[^=\n]+?)==")


def line_markdown(kind, parts):
    """One line of the page as Markdown. KIND: title, h1..h3 or body; PARTS: [(text, {style, ...})]."""
    lead = ""                                # a list's bullet or box comes before any marks
    whole = "".join(t for t, _s in parts)
    indent = whole[:len(whole) - len(whole.lstrip(" \t"))]
    for box, mark in _BOXES:
        if whole[len(indent):].startswith(box):
            lead, skip, kept = indent + mark, len(indent) + len(box), []
            for text, styles in parts:
                kept.append((text[skip:], styles))
                skip = max(0, skip - len(text))
            parts, kind = kept, "body"
            break
    out = []
    for text, styles in parts:
        core = text.strip()
        if core:
            before, tail = text[:len(text) - len(text.lstrip())], text[len(text.rstrip()):]
            for name, a, z in _MARKS:            # (the marks hug the words: "** x**" isn't bold)
                if name in styles and not (name == "bold" and kind != "body"):
                    core = f"{a}{core}{z}"
            text = before + core + tail
        out.append(text)
    line = "".join(out)
    if lead:
        return lead + line
    return (_HEADS.get(kind, "") + line) if line.strip() else line


def inline_styles(line):
    """A Markdown line without its inline marks: (text, [(style, start, end)])."""
    out, spans, at = "", [], 0
    for m in _INLINE.finditer(line):
        out += line[at:m.start()]
        style = m.lastgroup
        inner, nested = inline_styles(m.group(style))
        for name in {"hl": ("hl-yellow",), "both": ("bold", "italic")}.get(style, (style,)):
            spans.append((name, len(out), len(out) + len(inner)))
        spans += [(n, len(out) + a, len(out) + z) for n, a, z in nested]
        out += inner
        at = m.end()
    return out + line[at:], spans
