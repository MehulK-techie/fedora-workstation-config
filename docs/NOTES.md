# MK Notes

Local-first notes: plain Markdown files in a folder, in a calm three-pane app.
Open it with **Super+N**, from the app grid, or with `mk notes`.

- **Three panes:** libraries (All Notes, Pinned, Daily, your folders, your
  tags, Trash), the note list with search (`tag:x`, `path:y`), and the editor.
  On a narrow window the panes fold into one another.
- **Writing:** headings, bold, code and checklists are styled as you type, but
  the file stays plain Markdown. Type **/** for the slash menu (headings,
  checklist, lists, quote, callout, code block, table, divider, date, link).
  Lists continue on Enter (Enter on an empty item ends the list), Tab indents
  an item, **Ctrl+Enter** ticks a checklist item, Ctrl+B and Ctrl+I wrap the
  selection, and **Ctrl+Shift+C** copies the code block under the cursor. The
  footer shows the word count and reading time.
- **Ctrl+K** jumps to any note or runs a command (new note, today's note, quick
  capture, export, show the vault in Files, Notes Studio).
- **Autosave** 600 ms after you stop typing, and whenever you switch notes or
  leave the window. Notes changed elsewhere (Obsidian, the phone) are picked
  up when you come back to the window.
- **Quick capture:** Super+Ctrl+N (`mk-notes --quick`, `mk notes quick`)
  opens a small window; Ctrl+Enter puts the text at the top of `Inbox.md`.
- **Export:** Markdown, HTML, or PDF (PDF needs `python3-weasyprint`).
- **Trash:** deleting moves a note to `.trash/` with an Undo; the Trash view
  restores it or deletes it forever.

**Notes Studio** (its own purple icon in the app grid, `mk-notes-studio`, `mk notes studio`, or the menu in MK
Notes) is the earlier MK Notes. It keeps the free-form features: A4 pages,
ink and shapes, sticky notes, real tables, pictures you can move around,
the mind map, locks and Word export. Both apps open the same vault, so you
can switch between them at any time (each has "Open in ..." for the other in
its menu). The rest of this page describes
features from Notes Studio unless it says otherwise.

## Your notes are files

Everything lives in one folder, the vault. It's chosen in this order:
`"notes": {"vault": "..."}` in `~/.config/mk-workstation/config.json`, then
`NOTES_DIR=` in `~/.config/mk-workstation/notes.conf`, then `~/Notes` if you
already have it, otherwise `~/Documents/MK-Notes`. The table below says
`~/Notes`; read it as your vault. Obsidian can open the same folder, so you
can use both apps on the same notes.

| Path | What it holds |
| :--- | :--- |
| `~/Notes/**/*.md` | Notes: one Markdown file each, in any folder |
| `~/Notes/attachments/` | Pasted screenshots, photos, drawings (`.svg`) and files |
| `~/Notes/Daily/` | Daily notes (`2026-10-24.md`) |
| `~/Notes/Templates/` | Templates; `{{title}}`, `{{date}}` and `{{time}}` are filled in |
| `~/Notes/.trash/` | Deleted notes, as Obsidian does it |
| `~/Notes/.mknotes/` | Pins, colours, version history and sync records |

To use a different folder, set `NOTES_DIR=` in `~/.config/mk-workstation/notes.conf`.
The defaults are in [`config/notes.conf`](../config/notes.conf).

## Make it yours

The default theme is Deep Obsidian (OLED): a #121417 page and #1c1f24 sidebars; five more in the palette menu.

Menu › **Preferences** (Ctrl+,):

- style: light, dark, or follow the system
- font: sans, serif or monospace, and its size
- line length (narrow, medium, wide, full) and line spacing
- the formatting bar on or off
- which view notes open in, and how the list is sorted
- the notes folder: any folder of Markdown files, an existing Obsidian vault included

## Three ways to look at a note

- **Edit** (Ctrl+E switches with Read): the Markdown, with formatting buttons.
- **Edit with preview** (Ctrl+\\): writing on the left, the finished note on the right, updating as you type.
- **Read**: the finished note; tick checkboxes and follow links.
- **Focus canvas** (⤢ in the header, Ctrl+Shift+F): the notebooks and the note list slide away together for a wide page; again brings them back. F11: full screen.

## Quick capture

**Super+Ctrl+N** from anywhere opens a small window. Type, press
**Ctrl+Enter**, and it goes to the top of `Inbox.md` with the time. Esc
closes it without saving.

## Writing

| What | How |
| :--- | :--- |
| New note | Ctrl+N, or **+** in the list. The title is the file name |
| Bold, italic, highlight, strikethrough | Ctrl+B, Ctrl+I, or the buttons |
| Heading | Ctrl+H cycles through `#`, `##` and `###` |
| Checklist | Ctrl+L. Enter continues the list, and Enter on an empty item ends it |
| Link to another note | Ctrl+K, or type `[[`: matching note names pop up as you type; Enter or Tab takes one. A link to a note that doesn't exist yet creates it when you click the link |
| Open a link while editing | Ctrl+click a web address or `[[link]]`. Web links open in your default browser (as `xdg-open` does) |
| Embed | `![[image.png]]` for a picture, `![[Other note]]` for another note's text |
| Tags | `#project`. Nested tags work too: `#project/apollo` |
| Callouts | `> [!note] Title`. Other kinds: `tip`, `warning`, `danger`, `question`. `> [!tip]- Title` folds closed, `> [!tip]+ Title` folds open |
| Code | Fenced code blocks (```` ```python ````) are coloured when Pygments is installed (`setup.sh` installs it) |
| PDFs | Drop a PDF in, or write `![[file.pdf]]`: the note shows its first page, and a click opens it. The preview is made in a sandbox (bubblewrap), since a PDF can come from anywhere |
| Tables, code, dividers | Use the buttons |
| Edit or read | Ctrl+E. In the reading view you can tick checkboxes and click links and tags |

## The toolbar

One rounded toolbar above the page (no mode bar above it). It shows the
writing tools, then **Insert Table**, then two buttons that swap the
writing tools for others (click again to come back):

- **📝 Writing tools** (always there to start with): paragraph style, bold,
  italic, underline, strikethrough, text highlight, text colour, clear
  formatting, bullets, numbers, checklist, divider.
- **Insert Table**: a 3 x 3 table at the cursor, at once.
- **✍️ Pen button** (Ink): Pen (▾ colours and thickness), Highlighter
  (▾ below), Eraser, Lasso, Undo / Redo stroke, Clear page, Shapes, Laser
  pointer. It turns drawing on; clicking it again turns drawing off (your
  strokes stay). While inking, one key picks a tool: **P** pen,
  **H** highlighter, **E** eraser, **L** lasso, **T** a new text box.
- **➕ Plus button** (Insert): Text Box, Sticky, text box colour, picture or
  PDF, screenshot, comment, link, mind map, grid paper, 🧮 scratchpad.

Zoom (− 100 % +) and *Page X of Y* share a small pill at the bottom right.
Select text in the page and a card appears right above the words (below
them when they're at the very top): paragraph style ▾, B, I, U, S, `</>`
inline code, 🖍 highlight (one click uses the last colour; ▾ for pastel
yellow, mint, coral or sky blue), text colour ▾, list ▾, 🔗 link (the words
become `[words](address)`), then copy, cut and delete. It hides while you
scroll and comes back when you stop; it goes when the selection does.
The notebook and note-list panels slide in and out.

**Highlighter** (Ink › 🖍, ▾ for options): Solar yellow, Mint green, Coral
pink or Sky blue; a 12, 24 or 36 px tip. Its strokes go *under* the text,
so the letters stay sharp on top of the colour; over a picture or PDF
printout (which sits above the text layer) they're drawn on top,
translucent. **Snap to the line of text** turns a rough swipe into a
straight bar behind the line.

## Screenshots, pictures and drawings

- **Shapes** (Ink › Shapes): lines (line, arrow, double arrow, elbow
  connector), basic shapes (rectangle, rounded rectangle, oval, triangle,
  diamond) and graphs (X–Y axes with ticks, a 4-quadrant grid, 3D axes),
  picked from one menu, drawn by dragging.
- **Tables** (Insert Table): one click drops a 3 x 3 table where the
  cursor is; + Row and + Column on the table (shown while the pointer is
  over it) make it bigger.

- **Paste:** Ctrl+V pastes an image from the clipboard (screenshots, "Copy
  image" in a browser), read fresh with `wl-paste`, or files copied in Files. A copied file path or
  `file://` address is attached as the file itself, not pasted as text. The
  note gets `![[name.png]]`, which shows the picture in Read and in Edit with
  preview.
- **See them while you write:** every `![[picture]]` line shows the picture
  right under it in the editor. Drag its right edge to resize it there; the
  width is kept in the line (`![[picture.png|300]]`) and used when reading too.
- **Zoom:** Ctrl+scroll, pinch on the touchpad, or Ctrl+plus / minus; Ctrl+0
  goes back to 100%. Text, line length and pictures scale together.
- **Edit a picture:** click it (or Ctrl+Shift+I on its line). Rotate (Ctrl+[
  and Ctrl+]), flip, crop (C, then drag), resize, and looks: Thermal, Pop Art,
  Distort and a vintage Polaroid with a paper frame. Save copy keeps the
  original and points the note at the new picture.
- **Capture:** the camera button (Ctrl+Shift+S) hides the window while you pick
  an area, then puts the picture in your note.
- **Drop:** drag files onto the editor.
- **Draw or handwrite:** the pen button (Ctrl+Shift+P).
  - Tools: pen, highlighter and eraser. The eraser removes whole strokes.
  - Pressure works with a stylus. You can also draw with a finger or the mouse.
  - 7 inks, any thickness.
  - Paper: light or dark; plain, lined, grid or dots.
  - To edit a drawing later, put the cursor on its line and press the pen button.
  - Drawings are SVG files, and the strokes are saved inside them, so they
    stay editable.

## Finding things

- **Ctrl+O** jumps to a note. It matches loosely, and creates the note if
  nothing matches.
- **Ctrl+P** lists every command.
- **Ctrl+F** searches. `tag:project` and `path:Work` narrow the search.
- **Sidebar:** All notes, Pinned, Daily notes, your folders, and your tags
  with how many notes use each.
- **Info pane** (the right-sidebar button) shows the note's outline, its
  backlinks (other notes that link here), its links and its tags.
- Tasks are kept in the Companion (Super+Shift+N); checkboxes in notes stay
  ordinary checklists.
- **Calendar** (the calendar button) marks the days that have a daily note.
  Pick any day to open or start its note.
- **Graph view** (Ctrl+G) shows every note and link. You can drag it, zoom
  it, and click a note to open it. Preferences › Writing › Graph view turns
  it off.

## Organising

- **Pin:** the pin button, or right-click a note. Pinned notes stay at the top.
- **Colour:** the dots in the toolbar, or right-click a note.
- **Move to a folder:** right-click a note.
- **Rename:** edit the title (F2). Every `[[link]]` to the note is updated.
- **Delete:** the note moves to `.trash/`, and **Undo** brings it back.

## Tables, comments, stickies and pages

- **Tables** (Insert Table: 3 x 3 at the cursor; + Row and + Column on
  the table while the pointer is over it): sized to the page and selected.
  Drag ⠿ Move table anywhere on the page (smoothly); a selected table has
  8 blue handles: corners resize both ways, edges one; drag the line between two columns (⟷) to trade width between
  them. One click in a cell types there; cells wrap and a row grows to its
  tallest cell. ▼ adds or deletes rows and columns, or the table; Tab walks
  the cells (Shift+Tab back) and adds a row from the last one. ⠿ and ▼ show
  while the pointer is over the table. Esc in a cell selects the whole table
  (a 2 px blue ring): **Delete** or **Backspace** then removes it, and
  Ctrl+Z brings it back with everything typed in it; Esc again (or a click
  outside it) lets go of the table and puts the cursor on the line below. Tables are kept with the note,
  plus a Markdown copy at the end of the file for other apps. Tables from
  older MK Notes move onto the page where their line was.
- **Comments** open as a slim card in the right margin; click highlighted
  text to find its comment. On a small window the side panels step aside
  while the margin is open (⤢ brings them back).
- **Text boxes** (Insert › Text Box): type anywhere on the page,
  over a printout or a picture. A new one is wide and one line high
  ("Type note here…") and grows downwards as you type; one you leave
  empty is removed when you click elsewhere. The pointer shows a resize
  arrow at the corners and a move cross on the border. No paper or header: while you type in one
  it has a thin blue border and four corner handles (drag a corner to
  resize, the border to move it) and a format bar above it: **B**, *I*,
  U (also Ctrl+B, Ctrl+I, Ctrl+U), text colour and A− / A+ for size. Bold,
  italic, underline and colour apply to the selected words, or with
  nothing selected to what you type next (colour: the whole box). Click
  elsewhere and the border, handles and bar fade out, so the words sit
  straight on the page. Colours: white, slate gray, crimson, amber,
  emerald, sky blue, purple, dark charcoal (also on the **A** next to Text
  Box, and right-click the border). Esc then Delete or Backspace removes a
  box; the right-click menu has layer order and Delete too. They print as callouts
  at the end of a PDF. (Sticky notes from older notes open as text boxes,
  words intact.)
- **Ctrl+A** in the page selects all the text and outlines every table,
  picture and text box, with the ink in one dashed box; Delete then
  removes everything.
- **Scratchpad** (Insert › 🧮): one sum per line (`2*(3+4)`,
  `r = 2` then `pi*r^2`, `sqrt`, `sin`, `log`, `ln`, `^`); answers on the
  right; kept with the note. Next to it: grid paper on/off. Clear page
  (Ink) removes all ink; Redo stroke brings it back, stroke by stroke.
- **Lasso** (Ink › Lasso, or L while inking): draw a loop round ink strokes, pictures, text
  boxes or tables (a stroke counts when most of it is inside, an item when
  its centre is). Drag inside the dashed box to move them, a corner to
  scale them, Delete or Backspace to remove them, Esc to let go.
- **Sticky notes** (Insert › Sticky): pastel paper with a 📌 header
  (drag it to move, click the title to rename), paper colour, layer order,
  × and a resize corner. In a PDF export they're left out unless Export
  options (⚙ next to Export) › Include sticky notes is on; then they come
  as one footnote box at the end. The option is greyed out when the note
  has no sticky notes.
- **Layers**: pictures and sticky notes have an order; a new one goes on top. A picture's bar and a sticky's layers button (▤) have Bring Forward, Send Backward, Bring to Front and Send to Back. Drawings stay on their own layer above the page.
- **Pages**: the note is an A4 sheet (800 px wide at 100 %, narrower in a narrow window) centred on a darker workspace with a soft shadow; a new page appears as soon as text, a table, a picture or a sticky passes the bottom of the last one, with a page gap between sheets; a *Page X of Y* badge sits by the scrollbar. Nothing sits on a page gap: a paragraph that would cross the bottom of a sheet (or its 32 px margin) moves whole to the top of the next one, and a heading never stays alone at the bottom: it moves with the line after it, as in Word. (A paragraph taller than a whole page still runs across.) A picture, text box or table you drop across a gap moves to the top of the next sheet. The PDF export lays out its own A4 pages.
- **Locks**: right-click a locked note for Lock Now or Remove Lock
  Permanently; a note you unlocked locks again after a minute without input.
- **PDFs**: insert one as a 📎 chip (click to open) or as printout pages to
  draw on: one PDF page per A4 sheet, centred 24 px inside it, starting on
  the first sheet below what's already there (a 3-page PDF adds 3 pages to
  *Page X of Y*). The sheets follow the window's width when you insert;
  resizing the window later can shift them against the page gaps.
- **Mind map** (Ctrl+G): notebooks as hubs with their notes around them,
  curved links, no overlapping bubbles; it fits itself to the window until
  you zoom or pan.

## PDF, website and history

- **Export to PDF** (Ctrl+Shift+E): straight to a PDF file, no print dialog.
  It suggests `~/Documents/Notes/`; A4, light theme, with pictures, drawings,
  checkboxes and callouts.
  - It needs WeasyPrint, which `setup.sh` installs. If it's missing, MK
    Notes offers to install it (your password, once) and then exports: no
    print dialog. A notification says when the PDF is ready; click to open.
- **Export to Word** (menu, or right-click a note): a `.docx` written
  directly, no extra software: headings, lists, checklists, callouts, code,
  tables, links and pictures at their set width.
- **Graph view** (Ctrl+G) can be switched off in Preferences › Writing.
- **Publish vault as website:** writes a folder of HTML pages with a note
  list and working links. Upload it to GitHub Pages, Netlify or any web
  host. This is Obsidian Publish without the subscription.
- **Version history:** MK Notes keeps a copy of each note every few minutes
  while you edit it, up to 60 copies per note. Menu › Version history lets
  you look back and restore any copy. Restoring is itself kept in history.
  To turn this off, set `HISTORY=off`.

## On your phone

The phone keeps its own copy of your notes, so you can write offline. It syncs
with the laptop whenever both are on the same Wi-Fi and MK Notes is open on the
laptop. If you'd rather not keep the window open, run `mk notes serve` instead.

1. On the laptop, open MK Notes › menu › **Phone**, and switch **Phone sync** on.
2. Choose one of these:
   - **Browser (any phone):** scan the left QR code with the camera. The
     notes open in the browser. In Chrome, use ⋮ › **Add to Home screen**
     to get an app icon.
   - **Android app:** build it once on the laptop with
     `scripts/build-apk.sh --install` (phone on USB, USB debugging on), or
     copy `dist/MK-Notes.apk` to the phone. Open the app, then scan the
     **right** QR code with the camera.
3. That's all. The phone syncs when you open the app, every 30 seconds while
   it's open, and when you tap the sync button.

On the phone you can:

- write and read notes
- use checklists
- add photos (they're shrunk to 2000 px) and pasted screenshots
- draw with a finger or stylus (pressure works); drawings use the same
  format as on the laptop
- pin notes, colour them, move them to folders and search them

**If a note was changed on both the phone and the laptop**, you keep both
versions. The phone's version is saved as "Note (phone conflict <time>)",
the same way Obsidian Sync handles it.

**Security:**

- Only paired devices can sync. Each request is signed with the pairing
  key, the key itself is never sent, and a recorded request can't be
  replayed.
- **Encrypted** when the laptop has PyNaCl (`python3-pynacl`, installed by
  `setup.sh`): everything that crosses the Wi-Fi, the list of notes included,
  is sealed with a key derived from the pairing key. The phone's status line
  says "encrypted". Once a phone has seen encryption it refuses unencrypted
  replies, so nobody can quietly switch it off.
- Without PyNaCl, notes travel **unencrypted** (still signed). Then use phone
  sync on your home network only.
- **New pairing key** in the Phone dialog unpairs every phone.

### Building the Android app

`scripts/build-apk.sh` builds the app without Android Studio. It needs:

- **A Java compiler:** `sudo dnf install java-25-openjdk-devel`.
- **Google's Android SDK tools** (about 250 MB). The script downloads them the
  first time. Google's licence is shown, and you accept it yourself.

The app is signed with a key made just for you,
`~/.local/share/mk-workstation/android-key.jks`, with its password in
`android-key.pass` next to it. Back both up: updates to the app need the
same key.

## Shortcuts

| Keys | Action |
| :--- | :--- |
| Ctrl+N · Ctrl+Shift+N | New note · new notebook |
| Ctrl+B · Ctrl+I · Ctrl+U · Ctrl+L · Ctrl+K | Bold · italic · underline · checklist · link to a note |
| Ctrl+Shift+P · Ctrl+Alt+M | Draw · comment on the selection |
| Ctrl+Shift+E · Ctrl+G · Ctrl+T | Export to PDF · graph · insert template |
| F8 · F9 · Ctrl+Shift+F · F11 | Notes list · notebooks · both away (focus canvas) · full screen |
| Ctrl+plus · Ctrl+minus · Ctrl+0 | Zoom in · out · 100 % |
| Alt+Left · Ctrl+? | Back · this list |

## What it doesn't do (yet)

- iPhone app. The browser version works on an iPhone, but there's no App
  Store build.
- Sync over the internet. Sync works on the same Wi-Fi only.
- Password-locked notes.
- Plugins and Canvas (a whiteboard of cards).

## v20: Google Docs-style pictures, one undo, exact PDFs

- **Pictures move with the text.** A new picture is pinned to the line it sits on: type
  above it and it moves down, delete lines and it comes back up. The wrap button on its
  toolbar switches it to "fixed on the page" (and back).
- **One Ctrl+Z for everything.** Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z undo and redo text and
  formatting, and pictures (added, moved, resized, turned, deleted), text boxes, sticky
  notes and ink, in the order you did them.
- **Align** in the floating selection toolbar: left, centre, right, justify (saved with the note).
- **PDF export is what you see:** every line, picture (size and turn) and table where it sits
  on its sheet, sheet for sheet; no title or "Last edited / Exported" line on the page.
