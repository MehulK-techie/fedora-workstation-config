// MK Shell Engine: the calendar menu's notification side, made more useful.
//   - the weather inline after the date in the header ("24°C Clear Sky", from
//     MehulK Workstation & Sonoma Suite's weather, cached so it shows at once)
//   - GNOME's media card dressed up: the track's cover as a dimmed, blurred
//     backdrop, and a progress bar with elapsed and total time (click to seek)
//   - a shelf of the 4 latest clipboard entries (text or pictures) under the
//     notifications; a click puts one on the clipboard and marks it Selected,
//     and nothing moves (the history keeps its order)
//   - Focus 25m beside Clear: Do Not Disturb (no banners) with a live countdown;
//     a second press stops it, the end puts banners back and says so
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { UNIFIED } from './conflicts.js';
import { launchCommand } from './launch.js';
import { exists, readJson, writeText } from './files.js';
import { gateEffect, rect } from './geometry.js';

const CLIP_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mk-workstation', 'clipboard']);
const CLIP_STORE = GLib.build_filenamev([CLIP_DIR, 'history.json']);
const CLIP_VIEW = GLib.build_filenamev([CLIP_DIR, 'view.json']);
const FOCUS_MIN = 25;
const mmss = sec => { const t = Math.max(0, Math.ceil(sec)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

// the suite's settings (its own compiled schema), or null when it isn't installed
export function suiteSettings() {
    const dir = Main.extensionManager.lookup(UNIFIED)?.dir?.get_child('schemas');
    if (!dir?.query_exists(null))
        return null;
    const source = Gio.SettingsSchemaSource.new_from_directory(dir.get_path(), Gio.SettingsSchemaSource.get_default(), false);
    const schema = source.lookup('org.gnome.shell.extensions.wack-sonoma-lockscreen', false);
    return schema?.has_key('weather-cache-text') ? new Gio.Settings({settings_schema: schema}) : null;
}

const clock = us => {
    const s = Math.max(0, Math.floor(us / 1e6));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export class NotifyCenter {
    constructor() {
        const dm = Main.panel.statusArea.dateMenu;
        this._dm = dm;
        this._list = dm?._messageList;
        if (!this._list)
            throw new Error('no notification list');
        this._menu = dm.menu;
        this._ids = [];
        this._hideDnd();
        this._weather();
        this._shelf();
        this._focus();
        this._ids.push([this._menu, this._menu.connect('open-state-changed', (_m, open) => this._opened(open))]);
    }

    // GNOME's own Do Not Disturb switch in the notification column duplicates Quick Settings' toggle
    // (and this centre's Focus pill): hidden while the engine runs, back when it stops. Held hidden
    // through GNOME's own show/hide, which would otherwise bring it back with the list.
    _hideDnd() {
        const list = this._list;
        this._dndHidden = [list._dndButton, list._dndSwitch?.get_parent?.() === list._dndButton ? null : list._dndSwitch]
            .filter(a => a && typeof a.hide === 'function')
            .map(actor => {
                const was = actor.visible;
                actor.hide();
                const id = actor.connect('notify::visible', () => actor.visible && actor.hide());
                return [actor, id, was];
            });
    }

    // ----- the weather after the date
    _weather() {
        const label = this._dm._date?._dateLabel;
        this._suite = suiteSettings();
        if (!label || !this._suite)
            return;
        // on the date's own line: the date label and the weather side by side in a row of their own
        this._weatherLabel = new St.Label({style_class: 'mk-cal-weather', y_align: Clutter.ActorAlign.END});
        const parent = label.get_parent();
        this._dateRow = new St.BoxLayout({x_align: Clutter.ActorAlign.START});
        parent.insert_child_above(this._dateRow, label);
        parent.remove_child(label);
        this._dateRow.add_child(label);
        this._dateRow.add_child(this._weatherLabel);
        this._dateLabel = label;
        this._dateParent = parent;
        const sync = () => {
            const text = this._suite.get_boolean('weather-enabled') ? this._suite.get_string('weather-cache-text') : '';
            this._weatherLabel.text = text ? `· ${text}` : '';
            this._weatherLabel.visible = text !== '';
        };
        for (const k of ['weather-cache-text', 'weather-enabled'])
            this._ids.push([this._suite, this._suite.connect(`changed::${k}`, sync)]);
        sync();
    }

    _opened(open) {
        if (this._tick)
            GLib.source_remove(this._tick);
        this._tick = 0;
        if (!open)
            return;
        this._fillShelf();
        if (this._deck) {
            this._hideMedia(true);
            return;
        }
        this._dressMedia();
        // the progress bars, once a second while the menu is open
        this._tick = GLib.timeout_add(GLib.PRIORITY_LOW, 1000, () => {
            this._dressMedia();
            return GLib.SOURCE_CONTINUE;
        });
    }

    // In the opened island the song has a tab of its own, with the record: here GNOME's media cards would
    // be the same song twice. (Without the island they stay, dressed up as below.)
    _hideMedia(hide) {
        const view = this._list._messageView;
        const media = [...view?._playerToMessage?.values() ?? []];
        for (const card of media.map(msg => msg.get_parent()).filter(Boolean)) {
            card.visible = !hide;
            card.height = hide ? 0 : -1;             // (GNOME's list keeps a hidden card's place)
        }
        if (view?.messages && this._list._placeholder)       // ("No Notifications", with only a song there)
            this._list._placeholder.visible = view.messages.length <= (hide ? media.length : 0);
    }

    // ----- the media card: a blurred cover behind it, a progress bar under it
    _dressMedia() {
        const view = this._list._messageView;
        const find = a => (a.has_style_class_name?.('media-message') ? [a] : a.get_children().flatMap(find));
        for (const msg of view ? find(view) : []) {
            const player = msg._player;
            if (!player)
                continue;
            if (/LiveLockScreen|mk.?live.?wallpaper/i.test(player._busName ?? '')) {
                msg.visible = false;                 // (the live wallpaper's own player: not media)
                continue;
            }
            if (!msg._mkDressed)
                this._dress(msg);
            const art = player.trackCoverUrl ?? '';
            if (art !== msg._mkArt) {
                msg._mkArt = art;
                const local = art.startsWith('file://') ? art : '';
                msg._mkBackdrop.style = local
                    ? `background-image: url("${local.replace(/["\\]/g, c => `\\${c}`)}"); background-size: cover; background-position: center;`
                    : null;
                msg._mkBackdrop.visible = local !== '';
            }
            this._position(msg, player);
        }
    }

    _dress(msg) {
        msg._mkDressed = true;
        msg.add_style_class_name('mk-media-card');
        const content = msg.get_child();
        const stack = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true});
        // (decoration: never takes the pointer; its blur runs only while it's mapped on the stage)
        const backdrop = new St.Widget({style_class: 'mk-media-backdrop', x_expand: true, y_expand: true, visible: false,
            reactive: false, can_focus: false});
        const blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: 24, brightness: 0.42, enabled: false});
        backdrop.add_effect(blur);
        const blurGate = gateEffect(backdrop, blur);
        msg.set_child(stack);
        stack.add_child(backdrop);
        stack.add_child(content);
        msg._mkBackdrop = backdrop;
        // the progress bar: elapsed · bar · total (click the bar to jump there)
        const bar = new St.BoxLayout({style_class: 'mk-media-progress', x_expand: true});
        const elapsed = new St.Label({style_class: 'mk-media-time', y_align: Clutter.ActorAlign.CENTER});
        const track = new St.Widget({style_class: 'mk-media-track', x_expand: true, y_align: Clutter.ActorAlign.CENTER,
            reactive: true});
        const fill = new St.Widget({style_class: 'mk-media-fill'});
        track.add_child(fill);
        const total = new St.Label({style_class: 'mk-media-time', y_align: Clutter.ActorAlign.CENTER});
        [elapsed, track, total].forEach(a => bar.add_child(a));
        const box = content.get_children?.().length ? content : null;
        (box ?? content).add_child?.(bar);
        msg._mkBar = {bar, elapsed, track, fill, total};
        track.connect('button-release-event', (_a, event) => {
            const [x] = event.get_coords();
            const r = rect(track);
            if (r)
                this._seek(msg, Math.max(0, Math.min(1, (x - r.x) / Math.max(1, r.width))));
            return Clutter.EVENT_STOP;
        });
        msg._mkUndress = () => {
            blurGate.release();
            try {
                stack.remove_child(content);
                msg.set_child(content);
                bar.destroy();
                stack.destroy();
                msg.remove_style_class_name('mk-media-card');
            } catch {}
            delete msg._mkDressed;
            delete msg._mkUndress;
        };
        (this._dressed ??= new Set()).add(msg);
    }

    _meta(player) {
        try {
            return player._playerProxy?.Metadata ?? {};
        } catch {
            return {};
        }
    }

    _unpack(v) {
        return v?.deepUnpack ? v.deepUnpack() : v;
    }

    _position(msg, player) {
        const meta = this._meta(player);
        const length = Number(this._unpack(meta['mpris:length']) ?? 0);
        const ui = msg._mkBar;
        ui.bar.visible = length > 0;
        if (!length)
            return;
        Gio.DBus.session.call(player._busName, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)', ['org.mpris.MediaPlayer2.Player', 'Position']), null, Gio.DBusCallFlags.NONE, 800, null,
            (bus, res) => {
                let pos = 0;
                try {
                    pos = Number(bus.call_finish(res).deepUnpack()[0].deepUnpack());
                } catch {
                    return;
                }
                if (!ui.track.get_stage())
                    return;
                ui.elapsed.text = clock(pos);
                ui.total.text = clock(length);
                ui.fill.set_size(Math.round(Math.max(0, Math.min(1, pos / length)) * (ui.track.width || 200)), 4);
            });
    }

    _seek(msg, fraction) {
        const player = msg._player, meta = this._meta(player);
        const length = Number(this._unpack(meta['mpris:length']) ?? 0);
        const id = this._unpack(meta['mpris:trackid']);
        if (!length || !id)
            return;
        Gio.DBus.session.call(player._busName, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'SetPosition',
            new GLib.Variant('(ox)', [id, Math.round(length * fraction)]), null, Gio.DBusCallFlags.NONE, 800, null,
            () => this._position(msg, player));
    }

    // ----- the clipboard shelf
    _shelf() {
        const controls = this._list._clearButton?.get_parent();
        const column = controls?.get_parent();
        if (!column)
            return;
        this._shelfBox = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-clip-shelf',
            y_expand: false});
        this._shelfBox.add_child(new St.Label({text: 'Recent copies · click to copy again', style_class: 'mk-clip-shelf-title'}));
        // equal tiles whatever is in them; fewer entries leave their places empty. In the opened island they
        // have a column of their own beside the notifications, two wide; otherwise one row over Clear
        this._deck = Main.panel._mkDeck ?? null;
        this._shelfShape = this._deck ? [2, 3] : [4, 1];
        this._shelfRow = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-clip-shelf-row', x_expand: true, y_expand: false});
        this._shelfBox.add_child(this._shelfRow);
        if (this._deck)
            this._deck.copies.add_child(this._shelfBox);
        else
            column.insert_child_below(this._shelfBox, controls);
    }

    async _fillShelf() {
        if (!this._shelfRow)
            return;
        const serial = this._shelfSerial = (this._shelfSerial ?? 0) + 1;
        const [items, view] = await Promise.all([readJson(CLIP_STORE, []), readJson(CLIP_VIEW, {})]);
        if (!this._shelfRow || serial !== this._shelfSerial)
            return;                                  // (switched off, or opened again meanwhile)
        const [across, down] = this._shelfShape;
        const latest = (Array.isArray(items) ? items : [])
            .filter(i => i?.id && (typeof i.image === 'string' || typeof i.text === 'string')).slice(0, across * down);
        const thumbs = new Set();
        await Promise.all(latest.filter(i => i.image).map(async i =>
            await exists(i.image.replace(/\.png$/, '-thumb.png')) && thumbs.add(i.id)));
        if (!this._shelfRow || serial !== this._shelfSerial)
            return;
        this._shelfRow.destroy_all_children();
        this._tiles = [];
        // (its own column stays, so the notifications keep their width)
        this._shelfBox.visible = Boolean(this._deck) || latest.length > 0;
        if (!latest.length && this._deck)
            this._shelfRow.add_child(new St.Label({text: 'What you copy turns up here', style_class: 'mk-clip-shelf-empty'}));
        const place = tile => {
            if (this._shelfRow.get_n_children() === 0 || this._shelfRow.get_last_child().get_n_children() === across) {
                const line = new St.BoxLayout({style_class: 'mk-clip-shelf-row', x_expand: true});
                line.layout_manager.homogeneous = true;
                this._shelfRow.add_child(line);
            }
            this._shelfRow.get_last_child().add_child(tile);
        };
        for (const item of latest) {
            const selected = item.id === view.selected;
            const b = new St.Button({style_class: `mk-clip-shelf-item${selected ? ' mk-clip-shelf-selected' : ''}`,
                can_focus: true, x_expand: true, y_expand: false, accessible_name: item.image ? 'Picture' : (item.text ?? '').slice(0, 40)});
            const holder = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
            if (item.image) {
                // (about the tile's own shape: it fills it; a tall or very wide one is shown whole)
                const shape = item.w > 0 && item.h > 0 ? item.w / item.h : 1.6;
                const fit = shape >= 1.2 && shape <= 2.2 ? 'mk-clip-shelf-fill' : 'mk-clip-shelf-whole';
                const uri = path => Gio.File.new_for_path(path).get_uri();
                // (MK's history keeps a small copy of most pictures)
                holder.add_child(new St.Widget({style_class: `mk-clip-shelf-pic ${fit}`, x_expand: true, y_expand: true,
                    style: `background-image: url("${uri(thumbs.has(item.id) ? item.image.replace(/\.png$/, '-thumb.png') : item.image)}");`}));
            } else {
                const l = new St.Label({text: (item.text ?? '').replace(/\s+/g, ' ').slice(0, 60), style_class: 'mk-clip-shelf-text'});
                l.clutter_text.line_wrap = true;
                l.clutter_text.line_wrap_mode = 2;       // WORD_CHAR: a long link wraps too
                holder.add_child(l);
            }
            // (selected: the tile's accent edge and tint, CSS; no label over a tile this small)
            b.set_child(holder);
            b.connect('clicked', () => this._pick(item, b));
            this._tiles.push(b);
            place(b);
        }
        for (let i = latest.length; i % across !== 0; i++)
            place(new St.Widget({x_expand: true}));
    }

    // on the clipboard, in place: the pick goes to view.json first (MK's history then
    // knows the copy that follows is this entry, and doesn't move it to the top)
    // The tile lights up, the island says it's copied, and the calendar closes, so Ctrl+V lands in
    // the window you came from.
    async _pick(item, tile) {
        const view = await readJson(CLIP_VIEW, {});
        await writeText(CLIP_VIEW, JSON.stringify({...view, selected: item.id, selected_at: Date.now()})).catch(() => {});
        if (!this._shelfRow)
            return;
        const clipboard = St.Clipboard.get_default();
        if (item.image) {
            // (read off the compositor's thread: a picture can be megabytes)
            Gio.File.new_for_path(item.image).load_bytes_async(null, (file, res) => {
                try {
                    const [bytes] = file.load_bytes_finish(res);
                    clipboard.set_content(St.ClipboardType.CLIPBOARD, 'image/png', bytes);
                } catch {}                           // (the file's gone: nothing to copy)
            });
        } else {
            clipboard.set_text(St.ClipboardType.CLIPBOARD, item.text ?? '');
        }
        for (const other of this._tiles)
            other.remove_style_class_name('mk-clip-shelf-selected');
        tile.add_style_class_name('mk-clip-shelf-selected');
        if (this._pickedId)
            GLib.source_remove(this._pickedId);
        this._pickedId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 180, () => {
            this._pickedId = 0;
            this._menu.close();
            Main.panel._mkIsland?.show({icon: 'edit-copy-symbolic', text: 'Copied: paste with Ctrl+V'});
            return GLib.SOURCE_REMOVE;
        });
    }

    // ----- Focus 25m
    // ----- the Focus pill: one pill for whichever focus timer runs. MK Companion's timer (mk-timer,
    // ~/.cache/mk-workstation/timer.json, watched and read off the compositor's thread) when it
    // runs; otherwise the calendar's own Focus 25m (Do Not Disturb with a countdown). A thin bar
    // under the time fills as the session goes. Idle, it ticks nothing.
    _focus() {
        const controls = this._list._clearButton?.get_parent();
        if (!controls)
            return;
        this._notif = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        const body = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-focus-body'});
        const row = new St.BoxLayout({style_class: 'mk-focus-row'});
        this._focusIcon = new St.Icon({icon_name: 'alarm-symbolic', icon_size: 12, style_class: 'mk-focus-icon',
            y_align: Clutter.ActorAlign.CENTER});
        this._focusLabel = new St.Label({text: `Focus ${FOCUS_MIN}m`, y_align: Clutter.ActorAlign.CENTER,
            style_class: 'mk-focus-label'});
        row.add_child(this._focusIcon);
        row.add_child(this._focusLabel);
        this._focusTrack = new St.Widget({style_class: 'mk-focus-track', layout_manager: new Clutter.BinLayout(),
            visible: false});
        this._focusFill = new St.Widget({style_class: 'mk-focus-fill', x_align: Clutter.ActorAlign.START, width: 0});
        this._focusTrack.add_child(this._focusFill);
        body.add_child(row);
        body.add_child(this._focusTrack);
        this._focusBtn = new St.Button({style_class: 'mk-focus-pill', can_focus: true, child: body,
            x_align: Clutter.ActorAlign.END, accessible_name: 'Focus'});
        this._focusBtn.connect('clicked', () => {
            if (this._companion?.running)
                this._openTimer();
            else if (this._focusEnd)
                this._stopFocus(false);
            else
                this._startFocus();
        });
        if (this._deck)
            this._deck.foot.insert_child_at_index(this._focusBtn, 0);
        else
            controls.add_child(this._focusBtn);
        // MK Companion's timer
        this._timerFile = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_cache_dir(), 'mk-workstation', 'timer.json']));
        try {
            this._timerMonitor = this._timerFile.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._timerMonitor.connect('changed', () => this._readCompanion());
        } catch {}
        this._readCompanion();
    }

    _readCompanion() {
        this._timerFile.load_contents_async(null, (file, res) => {
            let state = null;
            try {
                state = JSON.parse(new TextDecoder().decode(file.load_contents_finish(res)[1]));
            } catch {}
            const was = this._companion?.running;
            this._companion = state?.running ? state : null;
            if (was && !this._companion && state && !state.paused)
                Main.panel._mkIsland?.show({icon: 'alarm-symbolic', text: 'Timer done', level: 1});
            this._focusSync();
        });
    }

    _openTimer() {
        launchCommand([GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'mk-timer'])],
            {desktopId: 'io.github.mehulk.MkTimer.desktop', name: 'Timer'});
    }

    // what the pill shows now: [label, fraction done (or -1), active]
    _focusNow() {
        const now = GLib.get_real_time() / 1e6, mono = GLib.get_monotonic_time() / 1e6;
        const c = this._companion;
        if (c) {
            const left = c.paused ? Number(c.left ?? 0) : Math.max(0, Number(c.end ?? now) - now);
            const total = Number(c.total) || left || 1;
            const tag = c.label ? `${c.label} · ` : '';
            return [`${tag}${mmss(left)}${c.paused ? ' (paused)' : ''}`, 1 - left / total, true];
        }
        if (this._focusEnd) {
            const left = Math.max(0, this._focusEnd - mono);
            return [mmss(left), 1 - left / (FOCUS_MIN * 60), true];
        }
        return [`Focus ${FOCUS_MIN}m`, -1, false];
    }

    _focusSync() {
        if (!this._focusBtn)
            return;
        const [text, done, active] = this._focusNow();
        this._focusLabel.text = text;
        (active ? this._focusBtn.add_style_pseudo_class : this._focusBtn.remove_style_pseudo_class)
            .call(this._focusBtn, 'checked');
        this._focusTrack.visible = done >= 0;
        if (done >= 0) {
            const width = Math.round(Math.min(1, Math.max(0, done)) * (this._focusTrack.width || 96));
            this._focusFill.ease({width, duration: 900, mode: Clutter.AnimationMode.LINEAR});
        }
        // a tick only while something counts down
        const counting = active && !(this._companion?.paused);
        if (counting && !this._focusTimer) {
            this._focusTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                if (this._focusEnd && GLib.get_monotonic_time() / 1e6 >= this._focusEnd) {
                    this._focusTimer = 0;
                    this._stopFocus(true);
                    return GLib.SOURCE_REMOVE;
                }
                this._focusSync();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!counting && this._focusTimer) {
            GLib.source_remove(this._focusTimer);
            this._focusTimer = 0;
        }
    }

    _startFocus() {
        this._focusEnd = GLib.get_monotonic_time() / 1e6 + FOCUS_MIN * 60;
        this._bannersWere = this._notif.get_boolean('show-banners');
        this._notif.set_boolean('show-banners', false);              // Do Not Disturb
        this._focusSync();
    }

    _stopFocus(finished) {
        if (this._focusTimer)
            GLib.source_remove(this._focusTimer);
        this._focusTimer = 0;
        this._focusEnd = 0;
        if (this._bannersWere !== undefined)
            this._notif.set_boolean('show-banners', this._bannersWere);
        this._bannersWere = undefined;
        this._focusSync();
        if (finished) {
            Main.notify('Focus session done', `${FOCUS_MIN} minutes: time for a break. Notifications are back on.`);
            Main.panel._mkIsland?.show({icon: 'alarm-symbolic', text: 'Focus done', level: 1});
        }
    }

    destroy() {
        if (this._tick)
            GLib.source_remove(this._tick);
        if (this._pickedId)
            GLib.source_remove(this._pickedId);
        this._pickedId = 0;
        this._stopFocus(false);
        for (const [actor, id, was] of this._dndHidden ?? []) {
            try {
                actor.disconnect(id);
                actor.visible = was;
            } catch {}                       // (the menu went first)
        }
        this._dndHidden = [];
        for (const [obj, id] of this._ids)
            obj.disconnect(id);
        for (const msg of this._dressed ?? []) {
            try {
                msg._mkUndress?.();
            } catch {}
        }
        if (this._dateRow) {
            try {
                this._dateRow.remove_child(this._dateLabel);
                this._dateParent.insert_child_above(this._dateLabel, this._dateRow);
            } catch {}                       // (the menu went first)
            this._dateRow.destroy();
        }
        if (this._deck)
            this._hideMedia(false);
        this._shelfBox?.destroy();
        this._shelfRow = null;
        this._timerMonitor?.cancel();
        this._timerMonitor = null;
        this._focusBtn?.destroy();
        this._focusBtn = null;
    }
}
