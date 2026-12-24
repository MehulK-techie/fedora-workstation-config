// MK Shell Engine: the Super+Tab app switcher. One pane of frosted obsidian
// glass: your apps' 52 px icons with their names, the picked app's window and
// desktop in a pill below, and one soft highlight, with a thin line of the accent
// colour under it, that glides between them.
//
// An app with two or more windows has a small count and a chevron under its
// name. Down (or a click on the chevron) opens the pane downwards with a row
// of that app's windows, live; Left / Right picks one, Enter or letting go of
// Super goes to it, Up or Esc closes the row again.
//
// Holding Tab never stutters: a step only retargets one ease() on the
// highlight, from wherever it is now; nothing is built or destroyed.
//
// While Super is held: Tab / Shift+Tab or the arrows pick an app, ` (the key
// above Tab) goes through the picked app's windows, Q closes the picked window
// and M minimizes it, S (or Shift+Right) sends it to the next desktop (all
// without leaving the switcher), P pulls it onto this desktop and switches to
// it, Esc cancels. Hover picks, a click switches. GNOME's switcher still runs
// underneath, so screen readers and every other key work as before.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { AppSwitcherPopup } from 'resource:///org/gnome/shell/ui/altTab.js';
import { addWallpaperGlass, desktopCopy } from './blur.js';
import { rect } from './geometry.js';
import { accentRGB } from './colour.js';
import { throttle } from './wheelMath.js';
import { moving } from './motion.js';

const ICON = 52, TILE_W = 104, TILE_H = 120, GAP = 6, MARGIN = 18, RADIUS = 20;
const MORE_H = 24;                              // the count and chevron, at the bottom of a tile
const CAPTION_H = 32;
const THUMB_W = 208, THUMB_MIN = 104, THUMB_GAP = 10, THUMB_TITLE = 26;
const GLIDE = 110, OPEN = 180;                  // ms, ease-out cubic
const SWITCHER_GLASS = {sigma: 30, brightness: 0.6};

const proto = AppSwitcherPopup.prototype;

function workspaceTag(win) {
    if (!win)
        return '';
    if (win.is_on_all_workspaces())
        return 'All desktops';
    const ws = win.get_workspace();
    if (!ws)
        return '';
    const n = ws.index();
    let name = '';
    try {
        name = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'}).get_strv('workspace-names')[n] ?? '';
    } catch {}
    return name ? `WS ${n + 1}: ${name}` : `WS ${n + 1}`;
}

// a line of text centred in WIDTH px, cut short with "…"
function centred(text, style_class, props) {
    const label = new St.Label({text, style_class});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    const bin = new St.Bin({child: label, x_align: Clutter.ActorAlign.CENTER, ...props});
    return bin;
}

const ease = (actor, target, duration = GLIDE) =>
    actor.ease({...target, duration, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});

class AppGrid {
    constructor(popup) {
        this._popup = popup;
        this._eventId = 0;
        this._thumbs = [];
        this._closing = [];             // [window, id]: windows of the open row, watched for closing
        this.expanded = false;
        try {
            this._build(popup);
        } catch (e) {
            this.destroy();             // (nothing half-built left on the stage, no handler left behind)
            throw e;
        }
    }

    _build(popup) {
        this._monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        const fixed = props => new St.Widget({reactive: false, can_focus: false, layout_manager: new Clutter.FixedLayout(), ...props});
        this.actor = fixed({style_class: 'mk-appsw-panel'});
        // (what's on the card is cut at its edges while it opens and closes; the card's shadow isn't)
        this._inside = fixed({clip_to_allocation: true});
        this._inside.add_constraint(new Clutter.BindConstraint({source: this.actor, coordinate: Clutter.BindCoordinate.SIZE}));
        this.actor.add_child(this._inside);
        const [r, g, b] = accentRGB();
        const ring = () => {
            const pill = new St.Widget({reactive: false, can_focus: false, style_class: 'mk-appsw-ring',
                layout_manager: new Clutter.BinLayout()});
            pill.add_child(new St.Widget({style_class: 'mk-appsw-bar', style: `background-color: rgba(${r},${g},${b},0.95);`,
                x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.END}));
            return pill;
        };
        this._apps = fixed();
        this._ring = ring();
        this._apps.add_child(this._ring);
        this._inside.add_child(this._apps);
        this._caption = centred('', 'mk-appsw-caption', {});
        this._inside.add_child(this._caption);
        this._row = fixed({opacity: 0, visible: false});
        this._rowRing = ring();
        this._row.add_child(this._rowRing);
        this._inside.add_child(this._row);

        Main.uiGroup.add_child(this.actor);
        Main.uiGroup.set_child_above_sibling(this.actor, popup);
        // glass over whatever is behind the card: windows and wallpaper, blurred
        // (the blur's corners come out smaller than asked for: 7 px more keeps them inside the card's)
        this._unblur = addWallpaperGlass(this.actor, this.actor, SWITCHER_GLASS, RADIUS + 7, desktopCopy,
            {overOverview: true});
        this._cards = popup._items.map(item => {
            const card = this._card(item);
            this._apps.add_child(card);
            return card;
        });
        this._place();
        this._resize(true);

        // (on the popup, which holds the grab: the stage above it no longer sees its events)
        // (GNOME's own strip is still there, unseen, and so is its "a press outside ends it": both took the
        // clicks meant for this card. Clicks are answered here, inside and out.)
        popup._isActorOutside = () => false;
        for (const item of popup._switcherList._items ?? [])
            item.reactive = false;
        this._eventId = popup.connect('captured-event', (_s, event) => this._onEvent(event));
        popup.connect('destroy', () => this.destroy());
        this.select(popup._selectedIndex, popup._currentWindow, true);
    }

    _card(item) {
        const card = new St.Widget({style_class: 'mk-appsw-card', width: TILE_W, height: TILE_H,
            layout_manager: new Clutter.FixedLayout()});
        card._item = item;
        const icon = item.app.create_icon_texture(ICON);
        icon.style = '-st-icon-style: requested;';        // the app's own colours
        icon.set_position((TILE_W - ICON) / 2, 12);
        card.add_child(icon);
        card.add_child(centred(item.app.get_name(), 'mk-appsw-title', {x: 6, y: 70, width: TILE_W - 12}));
        // two or more windows: how many, and that Down opens them
        card._more = new St.BoxLayout({style_class: 'mk-appsw-more', y: TILE_H - MORE_H - 2, width: 40, height: 18,
            x: (TILE_W - 40) / 2});
        card._count = new St.Label({style_class: 'mk-appsw-count', y_align: Clutter.ActorAlign.CENTER, x_expand: true,
            x_align: Clutter.ActorAlign.END});
        card._chevron = new St.Icon({icon_name: 'pan-down-symbolic', icon_size: 12, y_align: Clutter.ActorAlign.CENTER,
            x_expand: true, x_align: Clutter.ActorAlign.START});
        card._chevron.set_pivot_point(0.5, 0.5);
        card._more.add_child(card._count);
        card._more.add_child(card._chevron);
        card.add_child(card._more);
        this._countWindows(card);
        return card;
    }

    _countWindows(card) {
        const n = card._item.cachedWindows.length;
        card._count.text = `${n}`;
        card._more.visible = n > 1;
    }

    // the apps in one row, or as many rows as the screen needs
    _place() {
        const n = Math.max(1, this._cards.length);
        const fit = Math.floor((this._monitor.width * 0.9 - 2 * MARGIN + GAP) / (TILE_W + GAP));
        const cols = Math.max(1, Math.min(n, fit)), rows = Math.ceil(n / cols);
        this._cards.forEach((card, i) => {
            const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols;
            const shift = (cols - inRow) * (TILE_W + GAP) / 2;
            card.set_position(Math.round(shift + (i % cols) * (TILE_W + GAP)), row * (TILE_H + GAP));
        });
        this._appsW = cols * TILE_W + (cols - 1) * GAP;
        this._appsH = rows * TILE_H + (rows - 1) * GAP;
        this._apps.set_size(this._appsW, this._appsH);
        this._ring.set_size(TILE_W, TILE_H);
    }

    // The pane fits what it shows: the apps and the caption, or the apps and the open row. Its middle
    // and its top stay where they are, so the icons never move as it opens.
    _resize(instant = false) {
        const m = this._monitor;
        const inner = Math.max(this._appsW, this.expanded ? this._rowW : 0, 260);
        const w = inner + 2 * MARGIN;
        const h = MARGIN + this._appsH + (this.expanded ? 10 + this._rowH + MARGIN : CAPTION_H + 8);
        this._top ??= Math.round(m.y + (m.height - h) / 2);
        const pane = {x: m.x + Math.round((m.width - w) / 2), y: Math.max(m.y + 8, Math.min(this._top, m.y + m.height - h - 8)),
            width: w, height: h};
        const apps = {x: Math.round((w - this._appsW) / 2), y: MARGIN};
        const caption = {x: MARGIN, y: MARGIN + this._appsH + 6, width: inner, opacity: this.expanded ? 0 : 255};
        for (const a of [this.actor, this._apps, this._caption])
            a.remove_all_transitions();
        if (instant) {
            this.actor.set(pane);
            this._apps.set(apps);
            this._caption.set(caption);
        } else {
            ease(this.actor, pane, OPEN);
            ease(this._apps, apps, OPEN);
            ease(this._caption, caption, OPEN);
        }
        this._paneW = w;
    }

    // Move the highlight to app INDEX and window WINDOW (-1: the app itself): one retargeted ease each.
    select(index, window = -1, instant = false) {
        this._sync();
        const card = this._cards?.[index];
        if (!card)
            return;
        const moved = card !== this._current;
        if (moved && this.expanded)
            this.collapse();
        this._current = card;
        this._glide(this._ring, card, instant);
        this._describe(card, window);
        if (this.expanded)
            this._pickThumb(Math.max(0, window));
    }

    _glide(ring, to, instant) {
        ring.remove_all_transitions();            // (it carries on from where it is)
        if (instant || !moving())
            ring.set_position(to.x, to.y);
        else
            ease(ring, {x: to.x, y: to.y});
    }

    // "Budget.ods  ·  WS 2" under the apps
    _describe(card, window) {
        const win = card._item.cachedWindows[Math.max(0, window)] ?? null;
        this._caption.child.text = [win?.get_title() || card._item.app.get_name(), win?.minimized ? 'Minimized' : workspaceTag(win)]
            .filter(Boolean).join('  ·  ');
    }

    // ----- the open row: the picked app's windows
    // Open it; false when the app has fewer than two windows.
    expand(window = 0) {
        const card = this._current, windows = card?._item.cachedWindows ?? [];
        if (windows.length < 2)
            return false;
        this._fillRow(card, windows);
        const first = !this.expanded;
        this.expanded = true;
        card._chevron.ease({rotation_angle_z: 180, duration: OPEN, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._ring.opacity = 110;                 // (the bright highlight is the window's now)
        this._row.visible = true;
        this._row.remove_all_transitions();
        this._resize();
        // under its app, as far as the pane's edges allow
        const middle = (this._paneW - this._appsW) / 2 + card.x + TILE_W / 2;
        const x = Math.round(Math.max(MARGIN, Math.min(this._paneW - MARGIN - this._rowW, middle - this._rowW / 2)));
        const y = MARGIN + this._appsH + 10;
        if (first) {
            this._row.set({x, y: y - 14, opacity: 0});
            ease(this._row, {y, opacity: 255}, OPEN);
        } else {
            this._row.set({x, y, opacity: 255});
        }
        this._pickThumb(Math.min(windows.length - 1, Math.max(0, window)), true);
        return true;
    }

    collapse() {
        if (!this.expanded)
            return;
        this.expanded = false;
        this._current?._chevron.ease({rotation_angle_z: 0, duration: OPEN, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._ring.opacity = 255;
        this._resize();
        this._row.remove_all_transitions();
        this._row.ease({opacity: 0, duration: GLIDE, mode: Clutter.AnimationMode.EASE_OUT_CUBIC, onStopped: () => {
            if (this.actor && !this.expanded)
                this._emptyRow();
        }});
    }

    _emptyRow() {
        for (const [win, id] of this._closing)
            win.disconnect(id);
        this._closing = [];
        for (const thumb of this._thumbs)
            thumb.destroy();
        this._thumbs = [];
        this._row.visible = false;
    }

    _fillRow(card, windows) {
        this._emptyRow();
        const m = this._monitor, room = m.width * 0.9 - 2 * MARGIN, n = windows.length;
        const tw = Math.round(Math.max(THUMB_MIN, Math.min(THUMB_W, (room + THUMB_GAP) / n - THUMB_GAP)));
        const th = Math.round(tw * m.height / m.width);
        const cols = Math.min(n, Math.max(1, Math.floor((room + THUMB_GAP) / (tw + THUMB_GAP))));
        const cellH = th + THUMB_TITLE + 12, cellW = tw + 12;
        this._thumbs = windows.map((win, i) => {
            const thumb = this._thumb(card._item.app, win, tw, th);
            thumb.set_position((i % cols) * (tw + THUMB_GAP), Math.floor(i / cols) * (cellH + THUMB_GAP));
            thumb.set_size(cellW, cellH);
            this._row.add_child(thumb);
            this._closing.push([win, win.connect('unmanaged', () => this.actor && forget(this._popup, win))]);
            return thumb;
        });
        const rows = Math.ceil(n / cols);
        this._rowW = cols * (tw + THUMB_GAP) - THUMB_GAP + 12;
        this._rowH = rows * (cellH + THUMB_GAP) - THUMB_GAP;
        this._row.set_size(this._rowW, this._rowH);
        this._rowRing.set_size(cellW, cellH);
    }

    // a window: its live picture (its frame, without the shadow around it), its title below
    _thumb(app, win, tw, th) {
        const cell = new St.Widget({layout_manager: new Clutter.FixedLayout()});
        const view = new St.Widget({style_class: 'mk-appsw-thumb', layout_manager: new Clutter.FixedLayout(),
            clip_to_allocation: true, x: 6, y: 6, width: tw, height: th});
        const actor = win.get_compositor_private();
        const frame = win.get_frame_rect(), buffer = win.get_buffer_rect();
        if (actor && !win.minimized && frame.width > 0 && frame.height > 0) {
            const k = Math.min(tw / frame.width, th / frame.height, 1);
            const w = frame.width * k, h = frame.height * k;
            const crop = new St.Widget({layout_manager: new Clutter.FixedLayout(), clip_to_allocation: true,
                x: Math.round((tw - w) / 2), y: Math.round((th - h) / 2), width: Math.round(w), height: Math.round(h)});
            crop.add_child(new Clutter.Clone({source: actor, width: actor.width * k, height: actor.height * k,
                x: (buffer.x - frame.x) * k, y: (buffer.y - frame.y) * k}));
            view.add_child(crop);
        } else {
            const icon = app.create_icon_texture(48);
            icon.set({x: (tw - 48) / 2, y: (th - 48) / 2, opacity: 170});
            view.add_child(icon);
        }
        cell.add_child(view);
        cell.add_child(centred(win.get_title() || app.get_name(), 'mk-appsw-window', {x: 8, y: th + 11, width: tw - 4}));
        return cell;
    }

    _pickThumb(index, instant = false) {
        const thumb = this._thumbs[index];
        if (thumb)
            this._glide(this._rowRing, thumb, instant);
    }

    // ----- keeping up with windows and apps that close while it's open
    refresh(index) {
        const card = this._cards?.[index];
        if (!card)
            return;
        this._countWindows(card);
        if (card !== this._current)
            return;
        const at = this._popup._currentWindow;
        this._describe(card, at);
        if (this.expanded && !this.expand(at))
            this.collapse();
    }

    // (GNOME drops an app from its list once its last window has gone)
    _sync() {
        const items = this._popup._items;
        if (!this._cards || !items || this._cards.every((card, i) => card._item === items[i]))
            return;
        for (const card of this._cards.filter(c => !items.includes(c._item))) {
            if (card === this._current) {
                this.collapse();
                this._current = null;
            }
            card.destroy();
        }
        this._cards = this._cards.filter(c => items.includes(c._item));
        this._place();
        this._resize();
    }

    // ----- the pointer
    _at(actors, x, y) {
        return (actors ?? []).findIndex(actor => {
            const r = rect(actor);           // (null until it's mapped and laid out on the stage)
            return !!r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
        });
    }

    _onMotion(x, y) {
        // (a pointer that happens to rest where the pane opens picks nothing until it really moves)
        this._rest ??= [x, y];
        if (!this._awake && Math.hypot(x - this._rest[0], y - this._rest[1]) < 4)
            return;
        this._awake = true;
        const popup = this._popup;
        if (this.expanded) {                 // (the apps wait for a click: the way to a window may cross them)
            const window = this._at(this._thumbs, x, y);
            if (window >= 0 && window !== popup._currentWindow)
                popup._select(popup._selectedIndex, window);
            return;
        }
        const index = this._at(this._cards, x, y);
        if (index >= 0 && index !== popup._selectedIndex)
            popup._select(index);
    }

    _onClick(x, y, time) {
        const popup = this._popup;
        const window = this.expanded ? this._at(this._thumbs, x, y) : -1;
        if (window >= 0) {
            popup._select(popup._selectedIndex, window);
            popup._finish(time);
            return;
        }
        const index = this._at(this._cards, x, y);
        if (index < 0) {
            if (this._at([this.actor], x, y) < 0)
                popup.fadeAndDestroy();
            return;
        }
        const card = this._cards[index], was = this.expanded && card === this._current;
        const more = rect(card._more);
        if (card._more.visible && more && y >= more.y - 2) {
            popup._select(index);
            if (was)
                this.collapse();
            else
                popup._select(index, this.expand() ? 0 : -1);
            return;
        }
        popup._select(index);
        popup._finish(time);
    }

    _onEvent(event) {
        const type = event.type();
        // Safety: this handler sees every event while the popup is up. If the switcher is no longer on screen
        // (its popup went without telling us, the Overview came up), it lets every event through
        // and takes itself down, so it can never swallow clicks meant for anything else.
        if (this._cards && (!this.actor?.mapped || Main.overview.visible)) {
            try {
                this._popup._switcherList.opacity = 255;     // (GNOME's own strip, if the popup is still up)
            } catch {}
            this.destroy();
            return Clutter.EVENT_PROPAGATE;
        }
        if (!this._cards || (type !== Clutter.EventType.MOTION && type !== Clutter.EventType.BUTTON_RELEASE &&
            type !== Clutter.EventType.BUTTON_PRESS))
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = event.get_coords();
        if (type === Clutter.EventType.MOTION) {
            this._onMotion(x, y);
            return Clutter.EVENT_PROPAGATE;
        }
        if (type === Clutter.EventType.BUTTON_RELEASE)
            this._onClick(x, y, event.get_time());
        return Clutter.EVENT_STOP;
    }

    destroy() {
        if (!this.actor)
            return;
        if (this._eventId)
            this._popup.disconnect(this._eventId);
        this._eventId = 0;
        for (const [win, id] of this._closing)
            win.disconnect(id);
        this._closing = [];
        this._unblur?.();
        this._unblur = null;
        const actor = this.actor;
        this.actor = this._cards = this._current = null;
        this._thumbs = [];
        actor.destroy();
    }
}

// The picked window of the picked app (the one cycled to, or its first).
function pickedWindow(popup) {
    const item = popup._items[popup._selectedIndex];
    return item?.cachedWindows[Math.max(0, popup._currentWindow)] ?? null;
}

// A window that closes leaves the switcher's lists, so nothing activates a window that's gone.
function forget(popup, win) {
    popup._items.forEach((item, i) => {
        const at = item.cachedWindows.indexOf(win);
        if (at < 0)
            return;
        item.cachedWindows.splice(at, 1);
        if (i === popup._selectedIndex)
            popup._currentWindow = Math.min(popup._currentWindow, item.cachedWindows.length - 1);
        popup._mkAppGrid?.refresh(i);
    });
}

export class AppSwitcher {
    constructor() {
        this._saved = {};
        for (const name of ['show', '_select', '_keyPressHandler', '_timeoutPopupThumbnails'])
            this._saved[name] = Object.prototype.hasOwnProperty.call(proto, name) ? proto[name] : undefined;
        const base = {
            show: proto.show, select: proto._select, keys: proto._keyPressHandler, thumbs: proto._timeoutPopupThumbnails,
        };

        proto.show = function (...args) {
            this._mkEngineOwned = true;             // (mk-indicator's switcher styling leaves this one to us)
            const shown = base.show.apply(this, args);
            if (!shown || !this._items?.length)
                return shown;
            try {
                this._switcherList.opacity = 0;
                this._switcherList._mkGrid = {select() {}};
                this._mkAppGrid = new AppGrid(this);
                this._showImmediately?.();          // up at once, no 150 ms wait
            } catch (e) {
                console.error(`mk-shell-engine: app switcher: ${e.message}`);
                this._switcherList.opacity = 255;       // GNOME's own strip, then
                this._mkEngineOwned = false;
            }
            return shown;
        };

        // No thumbnail strip: Down opens a row of its own.
        proto._timeoutPopupThumbnails = function () {
            if (!this._mkEngineOwned)
                return base.thumbs.call(this);
            this._thumbnailTimeoutId = 0;
            return undefined;
        };

        proto._select = function (app, window, forceAppFocus) {
            if (!this._mkEngineOwned)
                return base.select.call(this, app, window, forceAppFocus);
            this._selectedIndex = app;
            this._currentWindow = window ?? -1;
            this._switcherList.highlight(app, false);       // (keeps screen readers and scrolling in step)
            this._mkAppGrid?.select(app, this._currentWindow);
            return undefined;
        };

        // key repeat (Tab or an arrow held) steps at most once per 70 ms: the highlight glides one
        // card at a time instead of racing through four apps faster than it can draw
        const stepOk = throttle(70);
        const STEPS = [Clutter.KEY_Tab, Clutter.KEY_ISO_Left_Tab, Clutter.KEY_Left, Clutter.KEY_Right];
        proto._keyPressHandler = function (keysym, action) {
            if (!this._mkEngineOwned || !this._mkAppGrid)
                return base.keys.call(this, keysym, action);
            if ((STEPS.includes(keysym) || action === Meta.KeyBindingAction.SWITCH_APPLICATIONS ||
                action === Meta.KeyBindingAction.SWITCH_APPLICATIONS_BACKWARD) && !stepOk())
                return Clutter.EVENT_STOP;
            const item = this._items[this._selectedIndex], grid = this._mkAppGrid;
            // Down opens the picked app's windows; there Left / Right picks one, Up or Esc closes them
            if (keysym === Clutter.KEY_Down) {
                if (!grid.expanded && grid.expand(this._currentWindow))
                    this._select(this._selectedIndex, Math.max(0, this._currentWindow));
                return Clutter.EVENT_STOP;
            }
            if (keysym === Clutter.KEY_Up || (keysym === Clutter.KEY_Escape && grid.expanded)) {
                grid.collapse();
                return Clutter.EVENT_STOP;
            }
            const shift = (Clutter.get_current_event()?.get_state() ?? 0) & Clutter.ModifierType.SHIFT_MASK;
            if (grid.expanded && !shift && (keysym === Clutter.KEY_Left || keysym === Clutter.KEY_Right)) {
                const n = item.cachedWindows.length;
                this._select(this._selectedIndex, (Math.max(0, this._currentWindow) + (keysym === Clutter.KEY_Right ? 1 : n - 1)) % n);
                return Clutter.EVENT_STOP;
            }
            if (action === Meta.KeyBindingAction.SWITCH_GROUP || action === Meta.KeyBindingAction.SWITCH_GROUP_BACKWARD ||
                keysym === Clutter.KEY_grave || keysym === Clutter.KEY_asciitilde) {
                const n = item?.cachedWindows.length ?? 0;
                if (n) {
                    const back = action === Meta.KeyBindingAction.SWITCH_GROUP_BACKWARD;
                    const now = Math.max(0, this._currentWindow);
                    if (!grid.expanded)
                        grid.expand(now);
                    this._select(this._selectedIndex, (now + (back ? n - 1 : 1)) % n);
                }
                return Clutter.EVENT_STOP;
            }
            if (keysym === Clutter.KEY_q || keysym === Clutter.KEY_Q) {
                const win = pickedWindow(this);
                if (win) {
                    win.connect('unmanaged', () => this._items && forget(this, win));
                    win.delete(global.get_current_time());
                }
                return Clutter.EVENT_STOP;
            }
            // P: pull the picked window onto this desktop and switch to it
            if (keysym === Clutter.KEY_p || keysym === Clutter.KEY_P) {
                const win = pickedWindow(this);
                if (win) {
                    const here = global.workspace_manager.get_active_workspace_index();
                    if (!win.is_on_all_workspaces() && win.get_workspace()?.index() !== here)
                        win.change_workspace_by_index(here, false);
                    this._currentWindow = Math.max(0, item.cachedWindows.indexOf(win));
                    this._finish(global.get_current_time());
                }
                return Clutter.EVENT_STOP;
            }
            // S (or Shift+Right): send the picked window to the next desktop, the switcher stays
            if (keysym === Clutter.KEY_s || keysym === Clutter.KEY_S || (shift && keysym === Clutter.KEY_Right)) {
                const win = pickedWindow(this);
                if (win && !win.is_on_all_workspaces()) {
                    const manager = global.workspace_manager, next = (win.get_workspace()?.index() ?? 0) + 1;
                    while (manager.n_workspaces <= next)
                        manager.append_new_workspace(false, global.get_current_time());
                    win.change_workspace_by_index(next, false);
                    this._mkAppGrid.refresh(this._selectedIndex);
                }
                return Clutter.EVENT_STOP;
            }
            if (keysym === Clutter.KEY_m || keysym === Clutter.KEY_M) {
                const win = pickedWindow(this);
                if (win?.can_minimize()) {
                    win.minimize();
                    this._mkAppGrid.refresh(this._selectedIndex);
                }
                return Clutter.EVENT_STOP;
            }
            return base.keys.call(this, keysym, action);
        };
    }

    destroy() {
        for (const [name, value] of Object.entries(this._saved)) {
            if (value === undefined)
                delete proto[name];          // it was inherited: inherit again
            else
                proto[name] = value;
        }
    }
}
