// MK Shell Engine: the wallpaper picker (Super+W): a 3 x 3 grid of your pictures in a frosted card.
//
//   arrows move (off the end of a row to the next; Up, Down stay in their column), Enter or a click sets it,
//   R takes any other one, Esc, Super+W or a click outside closes; more than nine scroll
//   the header: Search (/ or a click; type to filter by name), Shuffle, Auto-rotate (Off, 15m, 30m, 1h:
//   `wallpaper-shuffle-minutes`) and Open Folder (Pictures/Wallpapers in Files: drop pictures in)
// The keyboard belongs to the grid itself, not to the search box (which took the arrows for its own
// cursor), and it's all there from the first frame: the card opens at once, with the pictures it knows,
// and `mk-wallpaper` fills in the rest from processes of its own. A picture without a thumbnail shows its
// place until its thumbnail is made. Pictures/Wallpapers is watched: whatever you drop in shows up at once.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { accentRGB } from './colour.js';
import { openModal } from './modal.js';
import { moving } from './motion.js';

const HELPER = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'mk-wallpaper']);
const FOLDER = GLib.build_filenamev([GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ??
    GLib.build_filenamev([GLib.get_home_dir(), 'Pictures']), 'Wallpapers']);
const WIDTH = 780, COLS = 3, GAP = 14, PAD = 18;
const TILE_W = Math.floor((WIDTH - 2 * PAD - (COLS - 1) * GAP) / COLS), TILE_H = Math.round(TILE_W * 9 / 16);
const IDLE = 60;                                  // s without any input: closed again (modal.js)
const ROTATE = [['Off', 0], ['15m', 15], ['30m', 30], ['1h', 60]];

export class WallpaperGrid {
    constructor(settings, onPick, onShuffle) {
        this._settings = settings;
        this._onPick = onPick;
        this._onShuffle = onShuffle;
        // the drop-in folder, watched (a new picture shows up in an open grid at once)
        try {
            GLib.mkdir_with_parents(FOLDER, 0o755);
            this._monitor = Gio.File.new_for_path(FOLDER).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._monitor.connect('changed', () => this._folderChanged());
        } catch (e) {
            console.warn(`mk-shell-engine: wallpaper folder: ${e.message}`);
        }
    }

    get shown() {
        return Boolean(this._actor);
    }

    _folderChanged() {
        if (!this._actor || this._reloadId)
            return;
        this._reloadId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {   // (a copy settles first)
            this._reloadId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _helper(args) {
        try {
            return Gio.Subprocess.new([HELPER, ...args], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch {
            Main.panel._mkIsland?.show({icon: 'preferences-desktop-wallpaper-symbolic', text: 'mk-wallpaper is missing: run mk sync'});
            return null;
        }
    }

    // what's in the folders now, then the thumbnails that are missing, each shown as it's made
    _refresh() {
        this._cancel?.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        this._helper(['list', '--json', '--quick'])?.communicate_utf8_async(null, cancel, (p, res) => {
            let items = null;
            try {
                items = JSON.parse(p.communicate_utf8_finish(res)[1]);
            } catch {}
            if (cancel.is_cancelled() || !this._actor || !items)
                return;
            if (JSON.stringify(items) !== JSON.stringify(this._items))
                this._fill(items);
            if (items.some(i => !i.thumb))
                this._makeThumbs(cancel);
        });
    }

    _makeThumbs(cancel) {
        const proc = this._helper(['thumbs']);
        if (!proc)
            return;
        const lines = new Gio.DataInputStream({base_stream: proc.get_stdout_pipe()});
        const next = () => lines.read_line_async(GLib.PRIORITY_DEFAULT, cancel, (_s, res) => {
            let made;
            try {
                const [line] = lines.read_line_finish_utf8(res);
                made = line === null ? null : JSON.parse(line);
            } catch {
                return;                              // (closed meanwhile; the thumbnails are finished anyway)
            }
            if (!made)
                return;
            const item = this._items?.find(i => i.path === made.path);
            if (item) {
                Object.assign(item, made);
                const k = this._shown.findIndex(([i]) => i === item);
                if (k >= 0)
                    this._dress(this._tiles[k], item);
            }
            next();
        });
        next();
    }

    open() {
        if (this._actor)
            return;
        try {
            this._build(this._known ?? []);
            this._refresh();
        } catch (e) {
            console.warn(`mk-shell-engine: wallpaper grid: ${e.message}`);
            this.close();
        }
    }

    _build(items) {
        const m = Main.layoutManager.primaryMonitor;
        const [r, g, b] = accentRGB() ?? [120, 170, 255];
        this._accent = `${r},${g},${b}`;
        this._actor = new St.Widget({reactive: true, x: m.x, y: m.y, width: m.width, height: m.height, opacity: 0,
            style: 'background-color: rgba(0,0,0,0.30);'});
        this._actor.connect('button-press-event', (_a, event) => {
            // (St.Button clicks are gestures now: a press stopped here, on its way up from a
            // button, cancels the click. Only a press on the backdrop itself is ours to stop.)
            if (global.stage.get_event_actor(event) !== this._actor)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        const card = this._card = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-wall-grid',
            reactive: true, can_focus: true, accessible_name: 'Wallpapers', width: WIDTH});
        // the header
        const head = new St.BoxLayout({style_class: 'mk-wall-head'});
        this._search = new St.Entry({hint_text: 'Search  ( / )', can_focus: true, x_expand: true,
            style_class: 'mk-wall-search'});
        this._search.clutter_text.connect('text-changed', () => this._filter());
        head.add_child(this._search);
        const button = (label, icon, fn) => {
            const inner = new St.BoxLayout({style: 'spacing: 6px;'});
            inner.add_child(new St.Icon({icon_name: icon, icon_size: 14, y_align: Clutter.ActorAlign.CENTER}));
            inner.add_child(new St.Label({text: label, y_align: Clutter.ActorAlign.CENTER}));
            const b = new St.Button({child: inner, style_class: 'mk-wall-btn', can_focus: true});
            b.connect('clicked', fn);
            head.add_child(b);
            return b;
        };
        button('Shuffle', 'media-playlist-shuffle-symbolic', () => this._shuffle());
        const rotate = new St.BoxLayout({style_class: 'mk-wall-rotate'});
        rotate.add_child(new St.Icon({icon_name: 'view-refresh-symbolic', icon_size: 13, y_align: Clutter.ActorAlign.CENTER,
            style: 'margin: 0 4px 0 6px;'}));
        const now = this._settings.get_int('wallpaper-shuffle-minutes');
        this._rotateButtons = ROTATE.map(([label, minutes]) => {
            const b = new St.Button({label, style_class: 'mk-wall-rotate-btn', toggle_mode: true, can_focus: true,
                checked: minutes === now || (minutes === 0 && !ROTATE.some(([, v]) => v === now))});
            b.connect('clicked', () => {
                this._settings.set_int('wallpaper-shuffle-minutes', minutes);
                this._rotateButtons.forEach(([v, o]) => (o.checked = v === minutes));
            });
            rotate.add_child(b);
            return [minutes, b];
        });
        head.add_child(rotate);
        button('Open Folder', 'folder-pictures-symbolic', () => {
            this.close();
            try {
                Gio.AppInfo.launch_default_for_uri(Gio.File.new_for_path(FOLDER).get_uri(), global.create_app_launch_context(0, -1));
            } catch (e) {
                console.warn(`mk-shell-engine: open wallpaper folder: ${e.message}`);
            }
        });
        card.add_child(head);
        // the grid: 3 x 3 in view, more scroll. (Rows of boxes: a ScrollView takes only a scrollable
        // child, which a box is and a plain widget with a grid layout isn't: that refused to build)
        this._grid = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-wall-tiles',
            style: `spacing: ${GAP}px;`});
        this._scroll = new St.ScrollView({child: this._grid, hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, style_class: 'mk-wall-scroll',
            height: TILE_H * 3 + GAP * 2 + 8, x_expand: true});
        card.add_child(this._scroll);
        this._empty = new St.Label({style_class: 'mk-wall-empty', visible: false, x_align: Clutter.ActorAlign.CENTER,
            text: 'No pictures yet: Open Folder and drop some in'});
        card.add_child(this._empty);
        this._actor.add_child(card);
        card.set_position(Math.round((m.width - WIDTH) / 2), Math.max(40, Math.round((m.height - TILE_H * 3 - 150) / 2.4)));
        Main.layoutManager.addTopChrome(this._actor);
        this._modal = openModal(this._actor, () => this.close(), IDLE);
        if (!this._modal) {
            this.close();
            return;
        }
        // (on the way down, before whatever has the focus: no box or button can keep an arrow for itself)
        this._actor.connect('captured-event', (_a, e) =>
            (e.type() === Clutter.EventType.KEY_PRESS ? this._key(e) : Clutter.EVENT_PROPAGATE));
        global.focus_manager.add_group(this._actor);             // (Tab goes round the header)
        this._fill(items);
        card.grab_key_focus();
        if (!moving()) {
            this._actor.opacity = 255;
            return;
        }
        this._actor.ease({opacity: 255, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        card.set_pivot_point(0.5, 0.2);
        card.set_scale(0.97, 0.97);
        card.ease({scale_x: 1, scale_y: 1, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
    }

    _fill(items) {
        // (filled again while open, the picked one stays picked)
        const picked = this._items && this._shown?.[this._index]?.[0].path;
        this._items = this._known = items;
        const at = [items.findIndex(i => i.path === picked), items.findIndex(i => i.current), 0].find(i => i >= 0);
        this._filter(at);
    }

    _filter(prefer = null) {
        const query = this._search?.get_text().trim().toLowerCase() ?? '';
        this._shown = this._items.map((item, i) => [item, i]).filter(([item]) => !query || item.name.toLowerCase().includes(query));
        this._grid.destroy_all_children();
        let row = null;
        this._tiles = this._shown.map(([item], k) => {
            const tile = new St.Button({style_class: 'mk-wall-tile', can_focus: false, width: TILE_W, height: TILE_H,
                x_expand: false, y_expand: false, accessible_name: item.name});
            this._dress(tile, item);
            tile.connect('clicked', () => {
                this._select(k);
                this._pick();
            });
            tile.connect('notify::hover', () => tile.hover && this._select(k, false));
            if (k % COLS === 0) {
                row = new St.BoxLayout({style: `spacing: ${GAP}px;`});
                this._grid.add_child(row);
            }
            row.add_child(tile);
            return tile;
        });
        this._empty.visible = this._tiles.length === 0;
        const start = prefer !== null ? this._shown.findIndex(([, i]) => i === prefer) : 0;
        if (this._tiles.length)
            this._select(Math.max(0, start));
    }

    // a tile's picture and its colours; without a thumbnail yet, its name
    _dress(tile, item) {
        tile._mkPicture = item.thumb ? `background-image: url("${Gio.File.new_for_path(item.thumb).get_uri()}"); background-size: cover;` : '';
        tile.style = tile._mkPicture + (tile._mkRing ?? '');
        const layer = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        if (item.thumb) {
            const dots = new St.BoxLayout({style_class: 'mk-wall-swatches', x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.END, x_expand: true, y_expand: true});
            for (const colour of (item.palette ?? []).slice(0, 8))
                dots.add_child(new St.Widget({style_class: 'mk-wall-swatch', style: `background-color: ${colour};`}));
            layer.add_child(dots);
        } else {
            layer.add_child(new St.Label({text: item.name, style_class: 'mk-wall-waiting', x_expand: true, y_expand: true,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER}));
        }
        tile.set_child(layer);
    }

    _select(k, scroll = true) {
        if (!this._tiles?.length)
            return;
        this._index = Math.max(0, Math.min(this._tiles.length - 1, k));
        this._tiles.forEach((tile, j) => {
            const ring = j === this._index ? `border: 3px solid rgba(${this._accent},1);` : '';
            if (ring === (tile._mkRing ?? ''))
                return;
            tile._mkRing = ring;
            tile.style = tile._mkPicture + ring;
        });
        if (scroll) {
            const row = Math.floor(this._index / COLS);
            const adj = this._scroll.vadjustment;
            const top = row * (TILE_H + GAP), view = adj.page_size || TILE_H * 3;
            if (top < adj.value)
                adj.ease(top, {duration: 160, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
            else if (top + TILE_H > adj.value + view)
                adj.ease(top + TILE_H - view, {duration: 160, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
    }

    _key(event) {
        const key = event.get_key_symbol(), focus = global.stage.get_key_focus();
        const typing = focus === this._search?.clutter_text, held = event.get_state() &
            (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK);
        const last = (this._tiles?.length ?? 0) - 1, i = this._index;
        const go = to => {
            if (last >= 0)
                this._select(to);
            if (!typing)
                this._card.grab_key_focus();         // (from a header button, back to the pictures)
        };
        switch (key) {
        case Clutter.KEY_Escape:
            this.close();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up:
            go(i - COLS >= 0 ? i - COLS : i);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Down:                       // (from a row above a short last one: to its end)
            go(i + COLS <= last ? i + COLS : Math.floor(i / COLS) < Math.floor(last / COLS) ? last : i);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Left:
        case Clutter.KEY_Right:
            // (in a search with something in it, they move the cursor)
            if (typing && this._search.get_text())
                return Clutter.EVENT_PROPAGATE;
            go((i + (key === Clutter.KEY_Right ? 1 : last)) % (last + 1));
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Home:
        case Clutter.KEY_End:
            if (typing)
                return Clutter.EVENT_PROPAGATE;
            go(key === Clutter.KEY_Home ? 0 : last);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
            if (focus instanceof St.Button)
                return Clutter.EVENT_PROPAGATE;      // (a header button reached with Tab)
            this._pick();
            return Clutter.EVENT_STOP;
        }
        if (typing || held)
            return Clutter.EVENT_PROPAGATE;
        if (key === Clutter.KEY_r || key === Clutter.KEY_R) {
            this._shuffle();
            return Clutter.EVENT_STOP;
        }
        if (key === Clutter.KEY_slash) {
            this._search.grab_key_focus();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _shuffle() {
        this.close();
        this._onShuffle();
    }

    _pick() {
        const item = this._shown?.[this._index]?.[0];
        this.close();
        if (item)
            this._onPick(item.path);
    }

    close() {
        this._cancel?.cancel();
        this._cancel = null;
        if (this._reloadId)
            GLib.source_remove(this._reloadId);
        this._reloadId = 0;
        if (!this._actor)
            return;
        this._modal?.close();
        this._modal = null;
        const actor = this._actor;
        this._actor = this._grid = this._tiles = this._items = this._shown = this._search = this._scroll = this._card = null;
        actor.reactive = false;
        global.focus_manager.remove_group(actor);
        actor.ease({opacity: 0, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: () => {
                Main.layoutManager.removeChrome(actor);
                actor.destroy();
            }});
    }

    destroy() {
        const actor = this._actor;
        this.close();
        if (actor) {
            actor.remove_all_transitions();
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        }
        this._monitor?.cancel();
        this._monitor = null;
    }
}
