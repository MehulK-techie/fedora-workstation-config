// Clipboard history (Super+V): a panel under the top bar, over the window you came from (Esc or a click
// outside closes it). A click copies an entry back to the clipboard (nothing is typed for you: paste with
// Ctrl+V). Tabs: All, Screenshots (a grid of pictures) and Text: the history, newest first, with starred
// entries floating on top (unstarred, an entry drops back to its place in time; "Hide" keeps starred ones
// out of these tabs); and Pinned, the one home for starred entries, filtered All pinned / Code & text /
// Screenshots. "Compact" turns pictures outside the Screenshots tab into slim rows. Both switches are
// remembered. Text can be edited before you paste it; the tag button tags an entry (#code, #receipt) and
// the search box finds tags with #. Clear keeps the pinned ones.
//
// The keyboard always writes in the search box, and one card is the current one (outlined): HINTS lists
// what the keys do to it. While you search, letters, digits, Delete and Backspace belong to the search.
//
// Made for a pile of screenshots that go into a document: Shift+Enter pastes the current entry into your
// window and keeps the panel, on the next one; what you pasted has a dot; Delete is instant, with 5 seconds
// to undo; Ctrl+Shift+D deletes every pasted screenshot that isn't pinned; Alt+A does that by itself, from
// then on, after each paste.
//
// Kept in ~/.cache/mk-workstation/clipboard (a folder only you can open): the
// last 60 entries plus pinned ones. Copies from password managers (and any
// app that marks a copy as a password) never enter it, nor does anything
// copied while the screen is locked.
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { listFiles, removeLater, writeBytes } from './files.js';
import { Look } from './clipboardLook.js';
import { addKey, removeKey } from './keys.js';
import { rect } from './geometry.js';
// a label shown whole, never cut to "Hid..." (the window is wide enough for every tab)
function fullLabel(text) {
    const label = new St.Label({text, y_align: Clutter.ActorAlign.CENTER});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    return label;
}

// "now", "5m", "3h", "2d": the age of an entry, short enough for a badge
function ago(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60)
        return 'now';
    if (s < 3600)
        return `${Math.floor(s / 60)}m`;
    return s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

// a copied colour (#rgb, #rrggbb, #rrggbbaa, rgb() / rgba()), checked strictly before it's used in a style
function colourOf(text) {
    const t = (text ?? '').trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t))
        return t;
    const m = t.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1|0?\.\d+)\s*)?\)$/i);
    if (m && [m[1], m[2], m[3]].every(v => Number(v) <= 255))
        return m[4] !== undefined ? `rgba(${m[1]},${m[2]},${m[3]},${m[4]})` : `rgb(${m[1]},${m[2]},${m[3]})`;
    return null;
}

const TABS = [['all', 'All', 'view-paged-symbolic'], ['images', 'Screenshots', 'image-x-generic-symbolic'],
    ['text', 'Text', 'text-x-generic-symbolic'], ['pinned', 'Pinned', 'starred-symbolic']];
const PIN_KINDS = [['all', 'All pinned'], ['text', 'Code & text'], ['images', 'Screenshots']];

// [key, what it does (the shortcuts list, Super+/), its word in the panel's bottom line]
const HINTS = [['↵', 'Paste', 'Paste'], ['Shift ↵', 'Paste and stay, on the next', 'Paste, stay'], ['↑ ↓', 'Move'], ['1–9', 'Paste that one'],
    ['Space', 'Look at a picture, large', 'Look'], ['P', 'Pin', 'Pin'], ['E', 'Edit text', 'Edit'], ['Delete', 'Delete', 'Delete'],
    ['Ctrl Z', 'Undo a delete'], ['Ctrl Shift D', 'Delete pasted screenshots'], ['Alt A', 'Remove screenshots once pasted'],
    ['Tab', 'Next tab', 'Tabs'], ['Esc', 'Close']];
const COLUMNS = 3;             // in the Screenshots tab
const LETTER_WAIT_MS = 320;    // P pins and E edits, unless another letter follows this soon: then it's a word to search
const UNDO_MS = 5000;
const PILE_MS = 180;
const NEXT_PASTE_MS = 320;     // between two pastes: the app has to fetch the first before the clipboard changes

const DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mk-workstation', 'clipboard']);
const STORE = GLib.build_filenamev([DIR, 'history.json']);
const VIEW = GLib.build_filenamev([DIR, 'view.json']);   // the switches: {pinned, foldImages, hide_pinned_in_stream}
// Picking an entry (here, or on the calendar's clipboard shelf) never reorders the history:
// every entry keeps its place, and the one on the clipboard now carries a "Selected" badge.
// The pick is written to view.json (selected, selected_at) before the clipboard changes, so
// the copy it causes isn't taken for a new one.
const PICK_GRACE_MS = 3000;
const KEEP = 60;
const MAX_TEXT = 100000;  // characters; longer copies are kept cut short
const SECRET_HINT = 'x-kde-passwordManagerHint';
const PASSWORD_APPS = /keepassxc|bitwarden|1password|proton.?pass|org\.gnome\.seahorse|secrets/i;
const IMAGE_TYPES = ['image/png'];
const THUMB_W = 520;  // cards show this (sharp on a high-density screen too); the full picture only when you look
const TERMINALS = /terminal|ptyxis|kgx|console|kitty|alacritty|wezterm|ghostty|foot|tilix|konsole/i;

function pngSize(bytes) {
    // width and height sit in the IHDR chunk, big-endian, at bytes 16..23
    const d = bytes.get_data();
    if (!d || d.length < 24)
        return [0, 0];
    const at = i => ((d[i] << 24) >>> 0) + (d[i + 1] << 16) + (d[i + 2] << 8) + d[i + 3];
    return [at(16), at(20)];
}

export class ClipboardHistory {
    constructor() {
        this._items = this._load();
        this._cards = new Map();     // entry id (or "id:folded") -> its card, kept between openings
        this._version = 0;           // bumped on every change to the entries
        this._filled = null;         // what the list shows now: [version, tab, query]
        this._orphans = new Set();   // cards to throw away at the next fill
        this._clipboard = St.Clipboard.get_default();
        this._view = this._loadView();
        this._undo = [];             // what was deleted a moment ago: [[item, its place], ...] for each delete
        this._pastes = [];           // Shift+Enter: what's still to go into the window
        this._sweep();
        this._thumbQueue = this._items.filter(i => i.image && !GLib.file_test(this._thumbPath(i), GLib.FileTest.EXISTS));
        this._nextThumb();
        // Build the deck (and the first cards) a few seconds after login, so
        // even the first Super+V only shows it.
        this._prebuildId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 5, () => {
            this._prebuildId = 0;
            if (!this._root && !Main.sessionMode.isLocked) {
                this._build();
                this._warm();
            }
            return GLib.SOURCE_REMOVE;
        });
        // a lock while the deck is open: its grab goes with the session mode
        this.hints = HINTS;                          // (the engine's shortcuts list shows them too)
        this._sessionId = Main.sessionMode.connect('updated', () => Main.sessionMode.isLocked && this._hide());
        this._selection = global.display.get_selection();
        this._ownerId = this._selection.connect('owner-changed', (_s, type) => {
            if (type === Meta.SelectionType.SELECTION_CLIPBOARD)
                this._onCopied();
        });
    }

    // a one-shot timer that's removed if this is destroyed first (so nothing types or builds
    // after the extension is off)
    _later(ms, fn, priority = GLib.PRIORITY_DEFAULT) {
        this._timers ??= new Set();
        const id = ms < 0
            ? GLib.idle_add(priority, () => (this._timers.delete(id), fn(), GLib.SOURCE_REMOVE))
            : GLib.timeout_add(priority, ms, () => (this._timers.delete(id), fn(), GLib.SOURCE_REMOVE));
        this._timers.add(id);
        return id;
    }

    _clearTimers() {
        for (const id of this._timers ?? [])
            GLib.source_remove(id);
        this._timers?.clear();
    }

    destroy() {
        this._clearTimers();
        this._gone = true;
        if (this._saving) {                          // (what's still being written, now: nothing copied is lost)
            try {
                GLib.file_set_contents(STORE, JSON.stringify(this._items));
            } catch {}
        }
        if (this._ownerId)
            this._selection.disconnect(this._ownerId);
        this._ownerId = 0;
        if (this._sessionId)
            Main.sessionMode.disconnect(this._sessionId);
        this._sessionId = 0;
        if (this._fillId)
            GLib.source_remove(this._fillId);
        this._fillId = 0;
        if (this._warmId)
            GLib.source_remove(this._warmId);
        this._warmId = 0;
        if (this._prebuildId)
            GLib.source_remove(this._prebuildId);
        this._prebuildId = 0;
        this._thumbCancel?.cancel();
        this._thumbQueue = [];
        this._commit();
        this._abort();
        this._panel?.remove_all_transitions();
        this._scroll?.vadjustment.remove_transition('value');
        this._look?.hide();
        this._root?.destroy();
        this._root = this._panel = this._look = null;
        this._cards.clear();
        this._keyboard?.run_dispose();
        this._keyboard = null;
    }

    // ---------------------------------------------------------------- storage
    _load() {
        try {
            const [ok, bytes] = GLib.file_get_contents(STORE);
            const items = ok ? JSON.parse(new TextDecoder().decode(bytes)) : [];
            // (an entry that isn't whole is dropped: one of them kept the whole deck from opening)
            const seen = new Set();
            return (Array.isArray(items) ? items : []).filter(i => i && typeof i.id === 'string' && !seen.has(i.id) &&
                (typeof i.image === 'string' || (typeof i.text === 'string' && i.text !== '')) && seen.add(i.id));
        } catch (e) {
            return [];
        }
    }

    _loadView() {
        const view = {pinned: 'all', foldImages: false, hide_pinned_in_stream: false, pinned_on_top: true, autoRemove: false};
        try {
            const [ok, bytes] = GLib.file_get_contents(VIEW);
            const saved = ok ? JSON.parse(new TextDecoder().decode(bytes)) : {};
            if (PIN_KINDS.some(([k]) => k === saved.pinned))
                view.pinned = saved.pinned;
            view.foldImages = saved.foldImages === true;
            view.autoRemove = saved.autoRemove === true;
            view.selected = saved.selected ?? null;
            view.selected_at = saved.selected_at ?? 0;
            // Starred entries now sit on top of the history; a view.json from before
            // that (no pinned_on_top) had them hidden there, so they show again once.
            if (saved.pinned_on_top)
                view.hide_pinned_in_stream = saved.hide_pinned_in_stream === true;
        } catch (e) {
            // first time: text first, pictures shown
        }
        return view;
    }

    _saveView() {
        try {
            GLib.mkdir_with_parents(DIR, 0o700);
            GLib.file_set_contents(VIEW, JSON.stringify(this._view));
        } catch (e) {
            console.warn(`mk-indicator: clipboard history: ${e.message}`);
        }
    }

    // what decides the list beyond the entries and the search: the tab, and the two switches
    _viewKey() {
        return `${this._tab}/${this._view.pinned}/${this._view.foldImages}/${this._view.hide_pinned_in_stream}`;
    }

    // a picture as a slim row instead of a preview: always in Pinned (so pinned text stays in sight), and
    // outside the Images tab when Compact pictures is on
    _folded(item) {
        return !!item.image && (this._tab === 'pinned' || (this._view.foldImages && this._tab !== 'images'));
    }

    _save() {
        try {
            GLib.mkdir_with_parents(DIR, 0o700);
            Gio.File.new_for_path(DIR).set_attribute_uint32('unix::mode', 0o700, Gio.FileQueryInfoFlags.NONE, null);
            const unpinned = this._items.filter(i => !i.pinned);
            const drop = new Set(unpinned.slice(KEEP).map(i => i.id));
            for (const item of this._items.filter(i => drop.has(i.id) && i.image)) {
                removeLater(item.image);
                removeLater(this._thumbPath(item));
            }
            this._items = this._items.filter(i => !drop.has(i.id));
            this._version++;
            this._write();
        } catch (e) {
            console.warn(`mk-indicator: clipboard history: ${e.message}`);
        }
    }

    // the list to disk, off the main thread: one write at a time, and once more when it changed meanwhile
    async _write() {
        if (this._saving) {
            this._again = true;
            return;
        }
        this._saving = true;
        do {
            this._again = false;
            try {
                await writeBytes(STORE, new TextEncoder().encode(JSON.stringify(this._items)));
            } catch (e) {
                console.warn(`mk-indicator: clipboard history: ${e.message}`);
            }
        } while (this._again && !this._gone);
        this._saving = false;
    }

    // the entry picked from the history (here or on the calendar's shelf) a moment ago?
    _picked(match) {
        try {
            const [ok, bytes] = GLib.file_get_contents(VIEW);
            const view = ok ? JSON.parse(new TextDecoder().decode(bytes)) : {};
            const item = this._items.find(match);
            if (item && view.selected === item.id && Date.now() - (view.selected_at ?? 0) < PICK_GRACE_MS) {
                this._markSelected(item);
                return true;
            }
        } catch {}
        return false;
    }

    // ITEM is the one on the clipboard: its card gets the badge and the last one's loses it
    _markSelected(item) {
        const was = this._selected ?? this._view.selected;
        this._selected = this._view.selected = item.id;
        for (const i of this._items.filter(x => x.id === item.id || x.id === was))
            this._forget(i);
        this._warm();
    }

    _toTop(match, make) {
        if (this._picked(match))
            return;                          // (picked from the list: it keeps its place)
        const old = this._items.find(match);
        this._items = this._items.filter(i => i !== old);
        const item = old ?? make();
        item.time = Date.now();
        delete item.pasted;                  // (copied afresh)
        this._items.unshift(item);
        this._save();
        this._warm();
    }

    // Closed, the list is brought up to date while the shell is idle (one new card at a time), so
    // Super+V only ever shows it.
    _warm() {
        if (this._warmId || !this._root)
            return;
        this._warmId = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            if (this._root && !this._shown && !this._closing && !Main.sessionMode.isLocked) {
                const item = this._items.find(i => !this._cards.has(this._cardId(i)));
                if (item) {
                    this._makeCard(item);
                    return GLib.SOURCE_CONTINUE;
                }
                this._entry.set_text('');
                this._fill();
                // (styled and measured now too, the biggest part of a first opening: mapped and unmapped
                // again within this tick, so no frame ever shows it and it never takes input)
                this._root.reactive = false;
                this._root.visible = true;
                const [, width] = this._panel.get_preferred_width(-1);
                this._panel.get_preferred_height(width);
                this._root.visible = false;
            }
            this._warmId = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    // (a folded picture, and one in the grid, are cards of their own: all kinds stay cached, so a switch is instant)
    _cardId(item) {
        return this._tiled(item) ? `${item.id}:tile` : this._folded(item) ? `${item.id}:folded` : item.id;
    }

    _tiled(item) {
        return this._tab === 'images' && !!item.image;
    }

    // Pictures nobody has an entry for (the shell stopped between a delete and its files): away with them
    _sweep() {
        listFiles(DIR).then(files => {
            if (this._gone)
                return;
            const kept = new Set(this._items.concat(this._undo.flat().map(([item]) => item)).filter(i => i.image)
                .map(i => GLib.path_get_basename(i.image).replace(/\.png$/, '')));
            for (const {name, time} of files) {
                const m = name.match(/^([0-9a-f-]{36})(-thumb|-view)?\.png$/);
                if (m && !kept.has(m[1]) && time < Date.now() / 1000 - 60)
                    removeLater(GLib.build_filenamev([DIR, name]));
            }
        });
    }

    _makeCard(item) {
        const id = this._cardId(item);
        let card = this._cards.get(id);
        if (!card) {
            card = this._tiled(item) ? this._tile(item) : this._card(item, this._folded(item));
            card._mkId = item.id;
            this._cards.set(id, card);
        }
        return card;
    }

    // ---------------------------------------------------------------- watching
    _onCopied() {
        if (Main.sessionMode.isLocked)
            return;
        const app = global.display.focus_window?.get_wm_class() ?? '';
        if (PASSWORD_APPS.test(app))
            return;
        const types = this._clipboard.get_mimetypes(St.ClipboardType.CLIPBOARD);
        if (types.includes(SECRET_HINT))
            return;
        const image = IMAGE_TYPES.find(t => types.includes(t));
        if (image && !types.some(t => t.startsWith('text/plain'))) {
            this._clipboard.get_content(St.ClipboardType.CLIPBOARD, image, (_c, bytes) => this._addImage(bytes));
            return;
        }
        this._clipboard.get_text(St.ClipboardType.CLIPBOARD, (_c, text) => {
            if (text && text.trim()) {
                const kept = text.slice(0, MAX_TEXT);      // (compared as kept: a huge copy made twice is one entry)
                this._toTop(i => i.text === kept, () => ({id: GLib.uuid_string_random(), text: kept}));
            }
        });
    }

    _thumbPath(item) {
        return item.image ? item.image.replace(/\.png$/, '-thumb.png') : null;
    }

    // Shrink pictures to card size off the main thread (GdkPixbuf decodes in
    // a worker), one at a time: a 4K screenshot decoded while drawing the
    // deck is what made Super+V take seconds.
    _nextThumb() {
        if (this._thumbBusy || !this._thumbQueue?.length)
            return;
        const item = this._thumbQueue.shift();
        if (!this._items.includes(item) || !GLib.file_test(item.image, GLib.FileTest.EXISTS)) {
            this._nextThumb();
            return;
        }
        this._thumbBusy = true;
        this._thumbCancel ??= new Gio.Cancellable();
        Gio.File.new_for_path(item.image).read_async(GLib.PRIORITY_LOW, this._thumbCancel, (file, res) => {
            try {
                this._shrink(item, file.read_finish(res));
            } catch (e) {
                this._thumbDone();
            }
        });
    }

    _thumbDone() {
        this._thumbBusy = false;
        if (!this._thumbCancel?.is_cancelled())
            this._nextThumb();
    }

    _shrink(item, stream) {
        GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, THUMB_W, THUMB_W, true, this._thumbCancel, (_s, res) => {
            stream.close_async(GLib.PRIORITY_LOW, null, null);
            let pix;
            try {
                pix = GdkPixbuf.Pixbuf.new_from_stream_finish(res);
            } catch (e) {
                this._thumbDone();       // (a picture GdkPixbuf can't read keeps the plain card)
                return;
            }
            // Deleted (or cleared) while it was decoding: write nothing.
            if (!this._items.includes(item)) {
                this._thumbDone();
                return;
            }
            const [, png] = pix.save_to_bufferv('png', ['compression'], ['1']);     // (card size: a millisecond or two)
            writeBytes(this._thumbPath(item), png).then(() => {
                if (this._gone)
                    return;
                if (this._items.includes(item))
                    this._forget(item);  // its card is rebuilt with the thumbnail
                else
                    removeLater(this._thumbPath(item));
            }).catch(() => {}).then(() => this._gone || this._thumbDone());
        });
    }

    _addImage(bytes) {
        if (!bytes || !bytes.get_size())
            return;
        const sum = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
        this._toTop(i => i.sum === sum, () => {
            GLib.mkdir_with_parents(DIR, 0o700);
            const id = GLib.uuid_string_random();
            const path = GLib.build_filenamev([DIR, `${id}.png`]);
            const [w, h] = pngSize(bytes);
            const item = {id, image: path, sum, w, h};
            // (a 4K screenshot is several MB: written on a worker thread, then shrunk for its card)
            writeBytes(path, bytes).then(() => {
                if (this._gone)
                    return;
                if (!this._items.includes(item)) {   // (deleted while it was being written)
                    removeLater(path);
                    return;
                }
                this._thumbQueue.push(item);
                this._later(-1, () => this._nextThumb(), GLib.PRIORITY_LOW);
            }).catch(e => console.warn(`mk-indicator: clipboard history: ${e.message}`));
            return item;
        });
    }

    // ---------------------------------------------------------------- the window
    // Super+V: open, or close when it's open. The deck is a light floating panel (no dimmed screen,
    // no Close bar): built once and kept, so opening again only shows it (and builds cards for new
    // entries). It sits just under the top bar, centred on the window you came from. Esc, a click
    // outside, or picking an entry closes it, and the keyboard grab is released on every path.
    // The key works with the deck up (it closes it) and with a top-bar menu open (the menu closes
    // first); over any other overlay it does nothing.
    toggle() {
        if (!this._shown) {
            this._closeMenus();
            if (Main.modalCount > 0)
                return;
        }
        this.open();
    }

    open() {
        if (this._root && this._shown) {
            this._hide();
            return;
        }
        if (!this._root)
            this._build();
        this._show();
    }

    _place() {
        const win = global.display.focus_window;
        const index = win ? win.get_monitor() : global.display.get_current_monitor();
        const monitor = Main.layoutManager.monitors[index] ?? Main.layoutManager.primaryMonitor;
        const area = Main.layoutManager.getWorkAreaForMonitor(index);
        const [, width] = this._panel.get_preferred_width(-1);
        const wr = win ? win.get_frame_rect() : null;
        const mid = wr ? wr.x + wr.width / 2 : monitor.x + monitor.width / 2;
        const x = Math.round(Math.max(monitor.x + 12, Math.min(monitor.x + monitor.width - width - 12, mid - width / 2)));
        const [, height] = this._panel.get_preferred_height(width);
        const y = Math.round(Math.max(area.y + 8, Math.min(area.y + 40, area.y + area.height - height - 8)));
        this._panel.set_position(x - monitor.x, y - monitor.y);
        this._root.set_position(monitor.x, monitor.y);
        this._root.set_size(monitor.width, monitor.height);
    }

    // Opening is all-or-nothing: whatever throws, the grab is let go and the overlay hidden again, so a
    // failure can never leave the desktop with input taken (the old failure: renders, takes no click).
    _show() {
        if (Main.sessionMode.isLocked || this._shown)
            return;
        try {
            this._showUnsafe();
        } catch (e) {
            console.error(`mk-indicator: clipboard deck failed to open: ${e.message}\n${e.stack}`);
            this._abort();
        }
    }

    _showUnsafe() {
        console.log('mk-indicator: clipboard: opening');
        this._target = global.display.focus_window;  // where Enter pastes
        this._closeMenus();
        this._dropLetter();
        this._pastes = [];
        this._entry.set_text('');
        this._at = 0;
        // Nothing changed since last time: the list is already right.
        const f = this._filled;
        if (!f || f[0] !== this._version || f[1] !== this._viewKey() || f[2] !== '')
            this._fill();
        this._mark();
        this._syncTidy();
        this._scroll.vadjustment.value = 0;
        this._root.reactive = false;                // (takes no input until the grab is really ours)
        this._root.visible = true;
        this._place();
        if (!this._take()) {
            this._root.visible = false;
            return;
        }
        this._shown = true;
        this._armWatchdog();
        // a fade and an 8 px slide down into place (120 ms, ease-out cubic), picked up from wherever a
        // closing one was, so pressing again never jumps
        const card = this._panel;
        card.remove_all_transitions();
        if (!this._closing) {
            card.opacity = 0;
            card.translation_y = -8;
        }
        this._closing = false;
        card.ease({opacity: 255, translation_y: 0, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        console.log('mk-indicator: clipboard: open');
    }

    // Take the keyboard and pointer, with the keyboard in the search box; false when they weren't granted
    _take() {
        // the keyboard and pointer: checked the way GNOME checks its own, let go at once if not granted
        let grab = null;
        try {
            grab = Main.pushModal(this._root, {actionMode: Shell.ActionMode.POPUP});
        } catch (e) {
            console.warn(`mk-indicator: clipboard grab: ${e.message}`);
        }
        // the seat-state enum is not exposed on GNOME 51.2: keyboard is bit 2 of the number.
        if (!grab || ((grab.get_seat_state?.() ?? 3) & 2) === 0) {
            if (grab)
                Main.popModal(grab);
            console.warn('mk-indicator: clipboard: the keyboard was not granted: not opened');
            return false;
        }
        this._grab = grab;
        this._root.reactive = true;
        global.stage.set_key_focus(this._entry.clutter_text);
        return true;
    }

    // Anything went wrong: the grab goes, the overlay hides, nothing stays on the stage taking clicks.
    _abort() {
        this._dropLetter();
        this._pastes = [];
        this._shown = false;
        this._closing = false;
        if (this._watchdog) {
            GLib.source_remove(this._watchdog);
            this._watchdog = 0;
        }
        this._releaseGrab();
        try {
            if (this._root) {
                this._root.reactive = false;
                this._root.visible = false;
            }
            this._panel?.remove_all_transitions();
        } catch (e) {
            console.warn(`mk-indicator: clipboard abort: ${e.message}`);
        }
    }

    // 30 s with no key, click, scroll or movement: the deck closes itself (a stuck grab is never forever)
    _armWatchdog() {
        if (this._watchdog)
            GLib.source_remove(this._watchdog);
        this._watchdog = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
            this._watchdog = 0;
            if (this._shown) {
                console.warn('mk-indicator: clipboard: no input for 30 s: closed');
                this._hide();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    // an open top-bar menu holds its own grab: closed first, so ours is granted
    _closeMenus() {
        try {
            Main.panel.menuManager?.activeMenu?.close(0);
        } catch {}
    }

    _releaseGrab() {
        const grab = this._grab;
        this._grab = null;
        if (grab) {
            try {
                Main.popModal(grab);
            } catch (e) {
                console.warn(`mk-indicator: clipboard grab release: ${e.message}`);
            }
        }
    }

    _hide() {
        if (!this._root || !this._shown)
            return;
        this._dropLetter();
        this._pastes = [];
        this._pasting = false;
        if (this._editor || this._aside)
            this._filled = null;
        this._closeEditor();                         // (opened again, it's the list)
        this._aside = null;
        this._look.hide();
        this._shown = false;
        this._closing = true;
        if (this._watchdog) {
            GLib.source_remove(this._watchdog);
            this._watchdog = 0;
        }
        this._releaseGrab();                         // first, so a paste that follows reaches its window
        const card = this._panel, root = this._root;
        root.reactive = false;                       // (fading out: it takes no more clicks)
        card.remove_all_transitions();
        card.ease({opacity: 0, translation_y: -6, duration: 90, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onStopped: () => {
                if (!this._shown && root === this._root) {  // not reopened meanwhile
                    this._closing = false;
                    root.visible = false;
                    card.opacity = 255;
                    card.translation_y = 0;
                }
            }});
    }

    _build() {
        // transparent catcher over the monitor (no dimming): a click outside the card closes the deck
        this._root = new St.Widget({reactive: true, visible: false, layout_manager: new Clutter.FixedLayout()});
        this._panel = new St.BoxLayout({style_class: 'mk-clip-panel', orientation: Clutter.Orientation.VERTICAL,
            reactive: true});
        this._root.add_child(this._panel);
        Main.uiGroup.add_child(this._root);
        this._root.connect('button-press-event', (_a, event) => {
            // (St.Button clicks are gestures now: a press stopped here, on its way up from a
            // button, cancels the click. Only a press on the backdrop itself is ours to stop.)
            if (global.stage.get_event_actor(event) !== this._root)
                return Clutter.EVENT_PROPAGATE;
            this._hide();
            return Clutter.EVENT_STOP;
        });
        this._root.connect('captured-event', (_a, event) => {
            if (!this._shown)
                return Clutter.EVENT_PROPAGATE;
            this._armWatchdog();
            // (Shift+Enter waits for Shift to come up: held, the paste would be a Ctrl+Shift+V)
            if (event.type() === Clutter.EventType.KEY_RELEASE && this._pastes.length)
                this._pumpSoon();
            return event.type() === Clutter.EventType.KEY_PRESS ? this._key(event) : Clutter.EVENT_PROPAGATE;
        });
        // the wheel works over the whole deck, not only over the list
        this._panel.connect('scroll-event', (_a, event) => {
            const actor = global.stage.get_event_actor(event);
            if (!this._scroll.visible || this._scroll.contains(actor))
                return Clutter.EVENT_PROPAGATE;
            this._scroll.emit('scroll-event', event);
            return Clutter.EVENT_STOP;
        });
        this._look = new Look(this._root, () => this._look.hide());
        this._tab = 'all';
        const box = this._panel;
        const head = new St.BoxLayout({style_class: 'mk-clip-head'});
        this._entry = new St.Entry({hint_text: 'Search the clipboard', can_focus: true, x_expand: true,
            style_class: 'mk-clip-search'});
        head.add_child(this._entry);
        const clear = new St.Button({style_class: 'mk-clip-clear', can_focus: true, y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_name: 'edit-clear-all-symbolic', icon_size: 16}),
            accessible_name: 'Clear Unpinned (pinned entries stay)'});
        clear.connect('clicked', () => this._clear());
        head.add_child(clear);
        box.add_child(head);
        const tabs = new St.BoxLayout({style_class: 'mk-clip-tabs'});
        this._tabButtons = TABS.map(([key, label, icon]) => {
            const inner = new St.BoxLayout({style: 'spacing: 6px;'});
            inner.add_child(new St.Icon({icon_name: icon, icon_size: 14, y_align: Clutter.ActorAlign.CENTER}));
            inner.add_child(fullLabel(label));
            const b = new St.Button({child: inner, style_class: 'mk-clip-tab', can_focus: true, toggle_mode: true,
                checked: key === 'all', accessible_name: label});
            b.connect('clicked', () => this._setTab(key));
            tabs.add_child(b);
            return [key, b];
        });
        tabs.add_child(new St.Widget({x_expand: true}));
        const toggle = (icon, label, key, tip) => {
            const inner = new St.BoxLayout({style: 'spacing: 6px;'});
            inner.add_child(new St.Icon({icon_name: icon, icon_size: 14, y_align: Clutter.ActorAlign.CENTER}));
            inner.add_child(fullLabel(label));
            const b = new St.Button({child: inner, style_class: 'mk-clip-tab mk-clip-fold', can_focus: true,
                toggle_mode: true, checked: this._view[key], accessible_name: tip});
            b.connect('clicked', () => {
                this._view[key] = b.checked;
                this._saveView();
                this._fill();
            });
            tabs.add_child(b);
            return b;
        };
        // pinned entries live in Pinned; switched off, this mixes them back into the history in their place in time
        // (short labels, so they're never cut to "Hide ..." or "Comp...")
        this._streamButton = toggle('view-conceal-symbolic', 'Hide', 'hide_pinned_in_stream',
            'Hide pinned entries from All, Screenshots and Text (they are always in Pinned)');
        this._foldButton = toggle('view-list-symbolic', 'Compact', 'foldImages',
            'Pictures as slim rows (the Screenshots tab still shows them full)');
        box.add_child(tabs);
        // Pinned: everything starred, or only its text, or only its pictures
        this._pinBar = new St.BoxLayout({style_class: 'mk-clip-segment', visible: false,
            x_align: Clutter.ActorAlign.START});
        this._pinButtons = PIN_KINDS.map(([kind, label]) => {
            const b = new St.Button({label, style_class: 'mk-clip-seg', can_focus: true, toggle_mode: true,
                checked: this._view.pinned === kind});
            b.connect('clicked', () => {
                this._view.pinned = kind;
                for (const [k, other] of this._pinButtons)
                    other.checked = k === kind;
                this._saveView();
                this._fill();
            });
            this._pinBar.add_child(b);
            return [kind, b];
        });
        box.add_child(this._pinBar);
        this._list = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-clip-list'});
        this._scroll = new St.ScrollView({style_class: 'mk-clip-scroll', child: this._list,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        box.add_child(this._scroll);
        this._buildTidy(box);
        const foot = new St.BoxLayout({style_class: 'mk-clip-foot', x_align: Clutter.ActorAlign.CENTER});
        for (const [key, , what] of HINTS.filter(h => h[2])) {
            foot.add_child(new St.Label({text: key, style_class: 'mk-clip-hint-key', y_align: Clutter.ActorAlign.CENTER}));
            const label = fullLabel(what);
            label.add_style_class_name('mk-clip-hint');
            foot.add_child(label);
        }
        this._foot = foot;
        box.add_child(foot);
        this._entry.clutter_text.connect('text-changed', () => {
            if (!this._shown)
                return;
            this._at = 0;
            this._fill();
            this._scroll.vadjustment.value = 0;
        });
    }

    // Under the list: "Auto-remove after paste", "Clear pasted (3)", and for 5 s after a delete, Undo
    _buildTidy(box) {
        this._tidy = new St.BoxLayout({style_class: 'mk-clip-tidy'});
        const button = (icon, label, tip, act, style = '') => {
            const inner = new St.BoxLayout({style: 'spacing: 6px;'});
            if (icon)
                inner.add_child(new St.Icon({icon_name: icon, icon_size: 14, y_align: Clutter.ActorAlign.CENTER}));
            const words = fullLabel(label);
            inner.add_child(words);
            const b = new St.Button({child: inner, style_class: `mk-clip-tab ${style}`, can_focus: true, accessible_name: tip});
            b._mkWords = words;
            b.connect('clicked', act);
            this._tidy.add_child(b);
            return b;
        };
        this._autoButton = button('edit-clear-symbolic', 'Remove once pasted', 'Remove a screenshot from here once it is pasted (Alt+A)',
            () => this._toggleAuto(), 'mk-clip-fold');
        this._tidy.add_child(new St.Widget({x_expand: true}));
        this._undoButton = button('edit-undo-symbolic', 'Undo', 'Undo the delete (Ctrl+Z)', () => this._undelete(), 'mk-clip-undo');
        this._pastedButton = button('edit-delete-symbolic', 'Clear pasted', 'Delete every pasted screenshot that is not pinned (Ctrl+Shift+D)',
            () => this._clearPasted());
        box.add_child(this._tidy);
    }

    _pastedPictures() {
        return this._items.filter(i => i.image && i.pasted && !i.pinned);
    }

    _syncTidy() {
        if (!this._tidy)
            return;
        const pasted = this._pastedPictures().length, gone = this._undo.length;
        this._tidy.visible = this._tab === 'images' || this._tab === 'all' || gone > 0;
        this._autoButton.visible = this._tab !== 'text';
        (this._view.autoRemove ? this._autoButton.add_style_pseudo_class : this._autoButton.remove_style_pseudo_class).call(this._autoButton, 'checked');
        this._pastedButton.visible = pasted > 0;
        this._pastedButton._mkWords.text = `Clear pasted (${pasted})`;
        this._undoButton.visible = gone > 0;
        this._undoButton._mkWords.text = `Undo${gone > 1 || this._undo[0]?.length > 1 ? ` (${this._undo.flat().length} deleted)` : ''}`;
    }

    _toggleAuto() {
        this._view.autoRemove = !this._view.autoRemove;
        this._saveView();
        this._syncTidy();
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    _setTab(key) {
        this._tab = key;
        for (const [k, other] of this._tabButtons)
            other.checked = k === key;
        this._pinBar.visible = key === 'pinned';
        this._streamButton.visible = key !== 'pinned';
        this._at = 0;
        this._fill();
        this._scroll.vadjustment.value = 0;
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    // Every key the deck knows, seen before the search box gets it.
    _key(event) {
        const sym = event.get_key_symbol();
        if (sym === Clutter.KEY_Escape) {            // (out of the editor, tags or a picture first)
            if (this._look.isOpen) {
                this._look.hide();
            } else if (this._editor || this._aside) {
                this._closeEditor();
                this._fill();
                global.stage.set_key_focus(this._entry.clutter_text);
            } else {
                this._hide();
            }
            return Clutter.EVENT_STOP;
        }
        if (this._editor && (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter) && event.get_state() & Clutter.ModifierType.CONTROL_MASK) {
            this._editor.save();
            return Clutter.EVENT_STOP;
        }
        if (this._editor || this._aside)             // (typing there)
            return Clutter.EVENT_PROPAGATE;
        const text = this._entry.clutter_text;
        if (global.stage.get_key_focus() !== text)
            global.stage.set_key_focus(text);
        const mods = event.get_state();
        const ctrl = (mods & Clutter.ModifierType.CONTROL_MASK) !== 0, shift = (mods & Clutter.ModifierType.SHIFT_MASK) !== 0;
        const alt = (mods & Clutter.ModifierType.MOD1_MASK) !== 0;
        const plain = !ctrl && !alt && !(mods & Clutter.ModifierType.SUPER_MASK);
        const unicode = event.get_key_unicode();
        const letter = sym >= Clutter.KEY_A && sym <= Clutter.KEY_Z ? sym + 32 : sym;     // (Shift or Caps Lock)
        if (this._letter) {
            const {id, char, act} = this._letter;
            const word = plain && unicode && unicode.trim() && !/[\u0000-\u001f\u007f]/.test(unicode);
            GLib.source_remove(id);
            this._letter = null;
            if (word)
                text.insert_text(char, -1);          // (a word that starts with it)
            else
                act();
            if (this._editor)
                return Clutter.EVENT_STOP;
        }
        const empty = !this._entry.get_text();
        const item = this._current();
        const stop = act => {
            act();
            return Clutter.EVENT_STOP;
        };
        if (!plain) {
            if (ctrl && shift && !alt && letter === Clutter.KEY_d)
                return stop(() => this._clearPasted());
            if (ctrl && !shift && !alt) {
                if ((sym === Clutter.KEY_Delete || sym === Clutter.KEY_KP_Delete) && item)
                    return stop(() => this._deleteItem(item));
                if (letter === Clutter.KEY_z && this._undo.length)
                    return stop(() => this._undelete());
                if (letter === Clutter.KEY_e)
                    return stop(() => this._editCurrent());
            }
            if (alt && !ctrl && letter === Clutter.KEY_a)
                return stop(() => this._toggleAuto());
            return Clutter.EVENT_PROPAGATE;
        }
        const grid = this._tab === 'images', across = grid ? COLUMNS : 1;
        switch (sym) {
        case Clutter.KEY_Down:
        case Clutter.KEY_Up:
            this._move(sym === Clutter.KEY_Down ? across : -across);
            break;
        case Clutter.KEY_Left:
        case Clutter.KEY_Right:
            if (!empty || !(grid || this._look.isOpen))
                return Clutter.EVENT_PROPAGATE;
            this._move(sym === Clutter.KEY_Right ? 1 : -1);
            break;
        case Clutter.KEY_Page_Down:
        case Clutter.KEY_Page_Up:
            this._move(sym === Clutter.KEY_Page_Down ? 6 : -6);
            break;
        case Clutter.KEY_Tab:
        case Clutter.KEY_ISO_Left_Tab: {
            const back = sym === Clutter.KEY_ISO_Left_Tab || shift;
            const i = TABS.findIndex(([key]) => key === this._tab);
            this._look.hide();
            this._setTab(TABS[(i + (back ? TABS.length - 1 : 1)) % TABS.length][0]);
            break;
        }
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
            if (item && shift)
                this._pasteStay(item);
            else if (item)
                this._copy(item, true);
            break;
        case Clutter.KEY_Delete:
        case Clutter.KEY_KP_Delete:
        case Clutter.KEY_BackSpace:
            if (!empty)
                return Clutter.EVENT_PROPAGATE;
            if (item)
                this._deleteItem(item);
            break;
        case Clutter.KEY_space:
            if (!empty)
                return Clutter.EVENT_PROPAGATE;
            if (this._look.isOpen)
                this._look.hide();
            else if (item?.image)
                this._preview(item);
            break;
        default:
            if (empty && !shift && (letter === Clutter.KEY_p || letter === Clutter.KEY_e)) {
                const act = letter === Clutter.KEY_p ? () => this._pin(this._current()) : () => this._editCurrent();
                const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LETTER_WAIT_MS, () => {
                    this._letter = null;
                    if (this._shown)
                        act();
                    return GLib.SOURCE_REMOVE;
                });
                this._letter = {id, char: unicode, act};
                break;
            }
            if (empty && /^[1-9]$/.test(unicode ?? '')) {
                const pick = this._shownItems[Number(unicode) - 1];
                if (pick)
                    this._copy(pick, true);
                break;
            }
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    _dropLetter() {
        if (this._letter)
            GLib.source_remove(this._letter.id);
        this._letter = null;
    }

    _editCurrent() {
        const item = this._current();
        if (item?.text) {
            this._look.hide();
            this._edit(this._cards.get(this._cardId(item)), item);
        }
    }

    _pin(item) {
        if (!item)
            return;
        item.pinned = !item.pinned;
        this._forget(item);
        this._save();
        this._fill();
        const at = this._shownItems.indexOf(item);   // (it moved: stay with it, so P again undoes it)
        if (at >= 0)
            this._at = at;
        this._mark(true);
    }

    _current() {
        return this._shownItems?.[this._at] ?? null;
    }

    _move(by) {
        if (!this._shownItems.length)
            return;
        // (up or down in the grid keeps its column: over the end, it stays)
        const to = this._at + by, last = this._shownItems.length - 1;
        if (this._tab === 'images' && Math.abs(by) === COLUMNS && (to < 0 || (to > last && Math.floor(this._at / COLUMNS) === Math.floor(last / COLUMNS))))
            return;
        this._at = Math.max(0, Math.min(last, to));
        this._mark(true);
        if (this._look.isOpen) {                     // (looking at a picture: the next picture, large)
            const item = this._current();
            if (item.image)
                this._preview(item);
            else
                this._look.hide();
        }
    }

    // Outline the current card (and bring it into view), and number the first nine.
    _mark(reveal = false) {
        const items = this._shownItems ?? [];
        this._at = Math.max(0, Math.min(items.length - 1, this._at ?? 0));
        items.forEach((item, i) => {
            const card = this._cards.get(this._cardId(item));
            if (!card)
                return;
            card._mkCurrent = i === this._at;
            card[card._mkCurrent ? 'add_style_class_name' : 'remove_style_class_name']('mk-clip-current');
            card._mkNumber.text = i < 9 ? `${i + 1}` : '';
            card._mkReveal();
        });
        const card = items.length && this._cards.get(this._cardId(items[this._at]));
        if (reveal && card) {
            if (!card.get_parent())
                this._fillRest();
            this._reveal(card);
        }
    }

    // Bring a card into view: a short glide, on from where a glide before it was going.
    _reveal(actor) {
        const adj = this._scroll.vadjustment;
        const a = rect(actor), s = rect(this._scroll);
        if (!a || !s)
            return;                  // (not laid out on the stage yet)
        const y = a.y - s.y + adj.value;             // its place in the list
        const from = this._heading ?? adj.value;
        const to = y < from ? y - 8 : y + actor.height > from + this._scroll.height ? y + actor.height - this._scroll.height + 8 : from;
        adj.remove_transition('value');
        if (Math.abs(to - adj.value) < 1)
            return;
        this._heading = to;
        adj.ease(to, {duration: 110, mode: Clutter.AnimationMode.EASE_OUT_CUBIC, onStopped: () => (this._heading = null)});
    }

    // A card changed (pin, edit, tags, delete): build it again next time.
    _forget(item) {
        for (const key of [item.id, `${item.id}:folded`, `${item.id}:tile`]) {
            const card = this._cards.get(key);
            if (card) {
                this._cards.delete(key);
                this._orphans.add(card);
            }
        }
        this._version++;
    }

    _fill() {
        this._aside = null;
        for (const row of this._rows ?? [])
            row.remove_all_children();
        this._list.remove_all_children();  // the cards stay alive, cached
        this._rows?.forEach(row => row.destroy());
        this._rows = [];
        this._syncTidy();
        for (const card of this._orphans)
            card.destroy();
        this._orphans.clear();
        this._empty?.destroy();
        this._empty = null;
        const ids = new Set(this._items.map(i => i.id));
        for (const [key, card] of this._cards) {  // entries that are gone
            if (!ids.has(card._mkId)) {
                card.destroy();
                this._cards.delete(key);
            }
        }
        const q = this._entry.get_text().toLowerCase().trim();
        const pinKind = i => this._view.pinned === 'all' || (this._view.pinned === 'images' ? !!i.image : !!i.text);
        const stream = i => !i.pinned || !this._view.hide_pinned_in_stream;
        const inTab = i => this._tab === 'pinned' ? i.pinned && pinKind(i) :
            stream(i) && (this._tab === 'all' || (this._tab === 'images' && i.image) || (this._tab === 'text' && i.text));
        const matches = i => {
            if (!q)
                return true;
            const tags = (i.tags ?? []).map(t => `#${t}`);
            if (q.startsWith('#'))
                return tags.some(t => t.startsWith(q));
            return tags.some(t => t.includes(q)) ||
                (i.text ? i.text.toLowerCase().includes(q) : 'image picture screenshot'.includes(q));
        };
        // newest first, as copied; starred entries float to the top (newest starred first) and drop
        // back to their place in time when unstarred
        const shown = this._items.filter(i => inTab(i) && matches(i));
        if (this._tab !== 'pinned')
            shown.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));   // (a stable sort keeps the order within each)
        this._filled = [this._version, this._viewKey(), q];
        this._shownItems = shown;
        if (this._fillId)
            GLib.source_remove(this._fillId);
        this._fillId = 0;
        if (!shown.length) {
            const none = this._tab === 'pinned' ? 'Nothing pinned here yet: P, or the star on an entry, pins it.' :
                this._tab === 'images' ? 'Take a screenshot (Super+Shift+S) and it shows up here.' : 'Copy something and it shows up here.';
            this._empty = new St.Label({text: q ? 'Nothing matches.' : none,
                style_class: 'mk-clip-empty'});
            this._list.add_child(this._empty);
            return;
        }
        // Cached cards go straight back in; new entries get theirs built, the
        // first few at once and the rest while idle, so no opening waits.
        const key = item => this._cardId(item), card = item => this._makeCard(item);
        const FIRST = 12, BATCH = 16;
        const ready = shown.findIndex((item, i) => i >= FIRST && !this._cards.has(key(item)));
        const now = ready === -1 ? shown.length : ready;
        shown.slice(0, now).forEach(item => this._add(card(item)));
        let next = now;
        this._fillRest = () => {
            if (this._fillId)
                GLib.source_remove(this._fillId);
            this._fillId = 0;
            shown.slice(next).forEach(item => this._add(card(item)));
            next = shown.length;
            this._mark();
        };
        this._mark();
        if (next < shown.length) {
            this._fillId = GLib.idle_add(GLib.PRIORITY_LOW, () => {
                if (!this._shown) {  // closed before the last cards went in
                    this._fillId = 0;
                    this._filled = null;
                    return GLib.SOURCE_REMOVE;
                }
                shown.slice(next, next + BATCH).forEach(item => this._add(card(item)));
                next += BATCH;
                this._mark();
                if (next < shown.length)
                    return GLib.SOURCE_CONTINUE;
                this._fillId = 0;
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    // a card at the end of the list; in the Screenshots tab, COLUMNS to a row
    _add(card) {
        if (this._tab !== 'images') {
            this._list.add_child(card);
            return;
        }
        let row = this._rows.at(-1);
        if (!row || row.get_n_children() >= COLUMNS) {
            row = new St.BoxLayout({style_class: 'mk-clip-row'});
            this._rows.push(row);
            this._list.add_child(row);
        }
        row.add_child(card);
    }

    // A picture in the grid: the picture, and one line: its number, size, age, pasted or pinned
    _tile(item) {
        const selected = item.id === (this._selected ?? this._view.selected);
        const thumb = this._thumbPath(item);
        const card = new St.Button({style_class: `mk-clip-card mk-clip-tile${item.pinned ? ' pinned' : ''}${selected ? ' mk-clip-selected' : ''}`,
            can_focus: true, accessible_name: `Screenshot ${item.w} × ${item.h}, ${ago(item.time ?? Date.now())}${item.pasted ? ', pasted' : ''}`});
        const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style: 'spacing: 4px;', x_expand: true});
        column.add_child(new St.Widget({style_class: 'mk-clip-shot',
            style: GLib.file_test(thumb, GLib.FileTest.EXISTS) ? `background-image: url("file://${thumb}");` : ''}));
        const line = new St.BoxLayout({style: 'spacing: 5px;'});
        card._mkNumber = new St.Label({style_class: 'mk-clip-number mk-clip-tile-number'});
        line.add_child(card._mkNumber);
        line.add_child(new St.Label({text: item.w ? `${item.w} × ${item.h}` : '', style_class: 'mk-clip-meta', x_expand: true}));
        if (item.pasted)
            line.add_child(new St.Label({text: 'Pasted', style_class: 'mk-clip-pasted'}));
        if (item.pinned)
            line.add_child(new St.Icon({icon_name: 'starred-symbolic', icon_size: 12, style_class: 'mk-clip-star'}));
        column.add_child(line);
        card.set_child(column);
        card._mkMain = card;
        card._mkReveal = () => {};
        card.connect('clicked', () => this._copy(item));
        return card;
    }

    _card(item, folded = false) {
        const selected = item.id === (this._selected ?? this._view.selected);
        const card = new St.BoxLayout({style_class: `mk-clip-card${item.pinned ? ' pinned' : ''}${folded ? ' folded' : ''}` +
            `${selected ? ' mk-clip-selected' : ''}`});
        // its key (1-9), while it's one of the first nine
        card._mkNumber = new St.Label({style_class: 'mk-clip-number', y_align: Clutter.ActorAlign.CENTER});
        card.add_child(card._mkNumber);
        if (item.pasted && !(item.image && !folded))
            card.add_child(new St.Widget({style_class: 'mk-clip-dot', y_align: Clutter.ActorAlign.CENTER, accessible_name: 'Pasted'}));
        const main = new St.Button({style_class: 'mk-clip-main', can_focus: true, x_expand: true,
            x_align: Clutter.ActorAlign.FILL});
        if (item.image && folded) {                    // one line: a small swatch, what it is and its size
            const thumb = this._thumbPath(item);
            const row = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true});
            row.add_child(new St.Widget({style_class: 'mk-clip-swatch', y_align: Clutter.ActorAlign.CENTER,
                style: GLib.file_test(thumb, GLib.FileTest.EXISTS) ? `background-image: url("file://${thumb}");` : ''}));
            row.add_child(new St.Label({text: `Picture${item.w ? `  ·  ${item.w} × ${item.h}` : ''}`,
                style_class: 'mk-clip-text', y_align: Clutter.ActorAlign.CENTER}));
            main.set_child(row);
        } else if (item.image) {
            const thumb = this._thumbPath(item);
            const ready = GLib.file_test(thumb, GLib.FileTest.EXISTS);
            // (as wide as the picture is at this height: no bars beside a tall one, none above a wide one)
            const wide = item.w && item.h ? Math.max(72, Math.min(340, Math.round(150 * item.w / item.h))) : 240;
            const high = item.w && item.h ? Math.max(40, Math.min(150, Math.round(wide * item.h / item.w))) : 150;
            const pic = new St.Widget({style_class: 'mk-clip-image', x_align: Clutter.ActorAlign.START,
                style: `width: ${wide}px; height: ${high}px;${ready ? ` background-image: url("file://${thumb}");` : ''}`});
            const holder = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 4px;'});
            holder.add_child(pic);
            holder.add_child(new St.Label({text: `${item.w ? `${item.w} × ${item.h}  ·  ` : ''}${ago(item.time ?? Date.now())}${item.pasted ? '  ·  Pasted' : ''}`,
                style_class: `mk-clip-meta${item.pasted ? ' mk-clip-pasted' : ''}`}));
            main.set_child(holder);
        } else {
            const label = new St.Label({text: item.text.split('\n').slice(0, 2).join('\n').slice(0, 140),
                style_class: 'mk-clip-text mk-clip-text-2', x_expand: true});
            label.clutter_text.line_wrap = true;
            const colour = colourOf(item.text);
            if (colour) {                            // a colour: its swatch beside it
                const row = new St.BoxLayout({style: 'spacing: 10px;', x_expand: true});
                row.add_child(new St.Widget({style_class: 'mk-clip-swatch', style: `background-color: ${colour};`,
                    y_align: Clutter.ActorAlign.CENTER}));
                row.add_child(label);
                main.set_child(row);
            } else {
                main.set_child(label);
            }
        }
        if (item.tags?.length) {
            const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 4px;'});
            const content = main.get_child();
            main.set_child(column);
            column.add_child(content);
            column.add_child(new St.Label({text: item.tags.map(t => `#${t}`).join('  '), style_class: 'mk-clip-tags'}));
        }
        // on the clipboard now: a small pill in a row of its own above the content (never laid over
        // the words: a long link stays readable), and the card's glowing accent edge (CSS)
        if (selected) {
            const content = main.get_child();
            const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true,
                style_class: 'mk-clip-selected-column'});
            main.set_child(column);
            column.add_child(new St.Label({text: '✓ Selected', style_class: 'mk-clip-selected-badge',
                x_align: Clutter.ActorAlign.START}));
            column.add_child(content);
        }
        main.connect('clicked', () => this._copy(item));
        card._mkMain = main;
        card.add_child(main);
        const tools = new St.BoxLayout({style_class: 'mk-clip-tools', y_align: Clutter.ActorAlign.CENTER});
        const tool = (icon, tip, fn) => {
            const b = new St.Button({style_class: 'mk-clip-tool', can_focus: true, accessible_name: tip,
                child: new St.Icon({icon_name: icon, icon_size: 14})});
            b.connect('clicked', fn);
            tools.add_child(b);
        };
        tool(item.pinned ? 'starred-symbolic' : 'non-starred-symbolic', item.pinned ? 'Unpin' : 'Pin', () => this._pin(item));
        if (item.image)
            tool('view-reveal-symbolic', 'Preview', () => this._preview(item));
        if (item.text)
            tool('document-edit-symbolic', 'Edit', () => this._edit(card, item));
        if (item.text && /^https?:\/\/\S+$/i.test(item.text.trim())) {
            tool('web-browser-symbolic', 'Open link', () => {
                this._hide();
                try {
                    Gio.AppInfo.launch_default_for_uri(item.text.trim(), global.create_app_launch_context(0, -1));
                } catch (e) {
                    console.warn(`mk-indicator: open link: ${e.message}`);
                }
            });
        }
        if (item.text)                               // (the text alone, into the window you came from)
            tool('edit-paste-symbolic', 'Paste as plain text', () => this._copy(item, true));
        tool('bookmark-new-symbolic', 'Tags', () => this._tagEdit(card, item));
        tool('edit-delete-symbolic', 'Delete', () => this._deleteItem(item));
        // Pin, Delete and the rest show on hover and on the current card: a quiet card at rest
        tools.opacity = 0;
        card._mkReveal = () => {
            const to = card.hover || card._mkCurrent ? 255 : 0;
            if (tools.mapped)
                tools.ease({opacity: to, duration: 130, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
            else
                tools.opacity = to;
        };
        card.connect('notify::hover', card._mkReveal);
        card.add_child(tools);
        return card;
    }

    // The picture, large, over the panel. Arrows go to the next one, Space or Esc back to the list.
    _preview(item) {
        const at = this._shownItems.indexOf(item);
        if (at >= 0 && at !== this._at) {
            this._at = at;
            this._mark(true);
        }
        this._look.show(item, this._thumbPath(item),
            `${item.w} × ${item.h}  ·  ${ago(item.time ?? Date.now())}${item.pasted ? '  ·  Pasted' : ''}  ·  Space or Esc to go back`);
    }

    // Tags: words to find an entry by (#code, #receipt), space-separated.
    _tagEdit(card, item) {
        this._forget(item);
        this._aside = 'tags';
        card.remove_style_class_name('mk-clip-current');
        card.destroy_all_children();
        const entry = new St.Entry({text: (item.tags ?? []).join(' '), hint_text: 'Tags, e.g. code receipt',
            can_focus: true, x_expand: true, style_class: 'mk-clip-search'});
        const save = () => {
            item.tags = [...new Set(entry.get_text().toLowerCase().split(/[\s,#]+/).filter(Boolean))].slice(0, 8);
            this._save();
            this._fill();
            global.stage.set_key_focus(this._entry.clutter_text);
        };
        entry.clutter_text.connect('activate', save);
        const ok = new St.Button({label: 'Save', style_class: 'button default', can_focus: true});
        ok.connect('clicked', save);
        card.add_child(entry);
        card.add_child(ok);
        global.stage.set_key_focus(entry.clutter_text);
    }

    // Edit an entry, isolated: the list (and the search and filters) step aside while you edit, so a
    // long, many-line text can never spill over the rows below. The text sits in its own bounded,
    // scrolling viewport (160-260 px, wrapped, on an opaque ground) with its length and lines below,
    // Cancel and Save and copy. Save keeps it in the history (and copies it).
    _edit(card, item) {
        this._forget(item);
        this._closeEditor();
        const box = this._scroll.get_parent();
        const aside = [this._scroll, this._pinBar, this._entry, this._tidy, this._foot].filter(a => a.visible);
        aside.forEach(a => a.hide());
        const editor = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-clip-editor',
            x_expand: true});
        const entry = new St.Entry({text: item.text, can_focus: true, x_expand: true, style_class: 'mk-clip-edit'});
        entry.clutter_text.single_line_mode = false;
        entry.clutter_text.line_wrap = true;
        entry.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        entry.clutter_text.activatable = false;
        const page = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});      // (an entry can't scroll by itself)
        page.add_child(entry);
        const view = new St.ScrollView({style_class: 'mk-clip-edit-scroll', child: page, clip_to_allocation: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        editor.add_child(view);
        const bar = new St.BoxLayout({style_class: 'mk-clip-edit-bar', x_expand: true});
        const count = new St.Label({style_class: 'mk-clip-edit-count', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const recount = () => {
            const text = entry.get_text();
            count.text = `${text.length} characters · ${text.split('\n').length} lines · Ctrl+Enter saves`;
        };
        entry.clutter_text.connect('text-changed', recount);
        recount();
        const cancel = new St.Button({label: 'Cancel', style_class: 'button', can_focus: true});
        cancel.connect('clicked', () => {
            this._closeEditor();
            this._fill();
        });
        const save = new St.Button({label: 'Save and copy', style_class: 'button default', can_focus: true});
        const keep = () => {
            const text = entry.get_text();
            if (text.trim())
                item.text = text;
            this._closeEditor();
            this._copy(item);
        };
        save.connect('clicked', keep);
        bar.add_child(count);
        bar.add_child(cancel);
        bar.add_child(save);
        editor.add_child(bar);
        box.add_child(editor);
        this._editor = {editor, aside, save: keep};
        global.stage.set_key_focus(entry.clutter_text);
    }

    _closeEditor() {
        if (!this._editor)
            return;
        const {editor, aside} = this._editor;
        this._editor = null;
        editor.destroy();
        aside.forEach(a => a.show());
    }

    // ITEM to the clipboard; DONE() once it's there
    _put(item, done = () => {}) {
        // the pick first, so the copy it causes keeps the entry where it is
        this._markSelected(item);            // (no reordering: the badge moves instead)
        this._view.selected_at = Date.now();
        this._saveView();
        if (!item.image) {
            this._clipboard.set_text(St.ClipboardType.CLIPBOARD, item.text);
            done();
            return;
        }
        // (read off the compositor's thread: a picture can be megabytes)
        Gio.File.new_for_path(item.image).load_bytes_async(null, (file, res) => {
            let bytes;
            try {
                [bytes] = file.load_bytes_finish(res);
            } catch {
                return;                              // (the file's gone: nothing to copy)
            }
            if (this._gone)
                return;
            this._clipboard.set_content(St.ClipboardType.CLIPBOARD, 'image/png', bytes);
            done();
        });
    }

    _copy(item, paste = false) {
        const target = this._target;
        this._put(item, () => paste && this._later(160, () => this._pasteInto(target, () => this._wasPasted(item))));
        this._hide();
        Main.osdWindowManager.showAll(Gio.ThemedIcon.new('edit-copy-symbolic'), 'Copied: paste with Ctrl+V', null, null);
    }

    // Shift+Enter: into the window, and the panel stays, on the next entry. Several in a row wait for each
    // other, and for Shift to come up.
    _pasteStay(item) {
        if (!this._target) {
            this._put(item);                         // (no window to paste into: on the clipboard)
            return;
        }
        this._pastes.push(item);
        this._pumpSoon();
        this._look.hide();
        if (this._at < this._shownItems.length - 1)
            this._move(1);
    }

    // (not at once: another Shift+Enter right after belongs to the same pile, and never to the window)
    _pumpSoon() {
        if (this._pumpId && this._timers.delete(this._pumpId))
            GLib.source_remove(this._pumpId);
        this._pumpId = this._later(PILE_MS, () => {
            this._pumpId = 0;
            this._pump();
        });
    }

    _pump() {
        const shift = global.get_pointer()[2] & Clutter.ModifierType.SHIFT_MASK;
        if (this._pasting || !this._shown || !this._pastes.length || shift)
            return;
        const item = this._pastes.shift(), target = this._target;
        this._pasting = true;
        // The keyboard goes back to the window for a moment, and the panel takes it again. Whatever happens
        // between (the screen locks, the panel is closed), _pasting ends and no grab is left behind.
        const back = () => {
            this._pasting = false;
            if (!this._shown || this._gone)
                return;
            if (this._pastes.length && !(global.get_pointer()[2] & Clutter.ModifierType.SHIFT_MASK)) {
                this._pump();
                return;
            }
            if (!this._grab && !this._take())
                this._hide();
        };
        this._put(item, () => {
            if (!this._shown) {
                this._pasting = false;
                return;
            }
            this._root.reactive = false;
            this._releaseGrab();
            this._later(40, () => this._pasteInto(target, () => {
                this._wasPasted(item);
                this._later(this._pastes.length ? NEXT_PASTE_MS : 90, back);
            }));
        });
        this._later(3000, () => this._pasting && this._shown && !this._grab && back());     // (nothing came of it)
    }

    // ITEM went into a window: a dot on its card, or with "Remove once pasted" a screenshot goes
    _wasPasted(item) {
        if (!this._items.includes(item))
            return;
        item.pasted = Date.now();
        if (this._view.autoRemove && item.image && !item.pinned) {
            this._remove([item]);
            return;
        }
        this._forget(item);
        this._save();
        if (this._shown)
            this._refill();
        else
            this._warm();
    }

    // Back to the window you came from, then Ctrl+V there (Ctrl+Shift+V in a terminal); DONE() after
    _pasteInto(target, done = () => {}) {
        if (target && !target.has_focus())
            Main.activateWindow(target);
        this._later(60, () => {
            const seat = (global.stage.get_context?.().get_backend() ?? Clutter.get_default_backend()).get_default_seat();   // (GNOME 51: no get_default_backend)
            this._keyboard ??= seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const keys = TERMINALS.test(target?.get_wm_class() ?? '')
                ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v] : [Clutter.KEY_Control_L, Clutter.KEY_v];
            const t = GLib.get_monotonic_time();
            keys.forEach(k => this._keyboard.notify_keyval(t, k, Clutter.KeyState.PRESSED));
            [...keys].reverse().forEach(k => this._keyboard.notify_keyval(t, k, Clutter.KeyState.RELEASED));
            done();
        });
    }

    // the list again, on the entry it was on (or the one that took its place)
    _refill() {
        const at = this._at, item = this._current();
        this._fill();
        const now = this._shownItems.indexOf(item);
        this._at = now >= 0 ? now : at;
        this._mark(true);
    }

    _deleteItem(item) {
        const looking = this._look.isOpen;
        this._remove([item]);
        const next = this._current();                // (looking at pictures: the next one, large)
        if (looking && next?.image)
            this._preview(next);
        else
            this._look.hide();
    }

    // ITEMS go at once; for 5 s after the last delete they can come back (Ctrl+Z), then their files go too
    _remove(items) {
        if (!items.length)
            return;
        this._undo.push(items.map(item => [item, this._items.indexOf(item)]));
        items.forEach(item => this._forget(item));
        const gone = new Set(items);
        this._items = this._items.filter(i => !gone.has(i));
        this._save();
        if (this._undoId)
            GLib.source_remove(this._undoId);
        this._undoId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, UNDO_MS, () => {
            this._undoId = 0;
            this._commit();
            return GLib.SOURCE_REMOVE;
        });
        if (this._shown)
            this._refill();
    }

    _undelete() {
        const items = this._undo.pop();
        if (!items)
            return;
        for (const [item, at] of items)
            this._items.splice(at, 0, item);
        this._save();
        this._fill();
        this._at = Math.max(0, this._shownItems.indexOf(items[0][0]));
        this._mark(true);
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    _commit() {
        if (this._undoId)
            GLib.source_remove(this._undoId);
        this._undoId = 0;
        const kept = new Set(this._items.map(i => i.image));
        for (const [item] of this._undo.flat()) {
            if (item.image && !kept.has(item.image)) {
                removeLater(item.image);
                removeLater(this._thumbPath(item));
            }
        }
        this._undo = [];
        if (this._root && !this._gone)
            this._syncTidy();
    }

    // Ctrl+Shift+D: every screenshot you've pasted, except pinned ones
    _clearPasted() {
        this._look.hide();
        this._remove(this._pastedPictures());
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    _clear() {
        this._remove(this._items.filter(i => !i.pinned));
        global.stage.set_key_focus(this._entry.clutter_text);
    }
}

export function bindClipboardHistory(extension, history) {
    addKey('clipboard-history', extension.getSettings(), Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
        Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP, () => {
            // the key can never take the desktop down: any failure lets go of the grab at once
            try {
                history.toggle();
            } catch (e) {
                console.error(`mk-indicator: clipboard key: ${e.message}\n${e.stack}`);
                history._abort();
            }
        });
}

export function unbindClipboardHistory() {
    removeKey('clipboard-history');
}
