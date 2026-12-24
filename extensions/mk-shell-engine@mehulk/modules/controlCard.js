// MK Shell Engine: the control card, under the centre capsule. Super+I, or a click on the capsule (a
// click on its date opens the calendar and notifications instead). Three parts in a row:
//   a dial      drag round it, turn the wheel over it, or Left / Right. The four buttons under it (or
//               Up / Down, or 1 to 4) choose what it turns: volume, brightness, the song, the power mode
//   the record  the song that plays (modules/disc.js), a seek bar, the buttons, and where it plays
//   switches    Wi-Fi, Bluetooth, Do Not Disturb, Caffeine, Night Light, Snip, Shuffle, Lock
// Everything shown is read back from the system. Closed, it does nothing: no timer, no frame.
//
// The same scroll wheel works on the closed capsule: volume, with Shift brightness.
//
// It is a GNOME popup menu in the top bar's own menu manager, so it never lies over the calendar or
// Quick Settings: opening one closes the other, and Esc or a click outside closes it.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';
import { Module } from './base.js';
import { Disc } from './disc.js';
import { SWEEP, START, clock, dragged, fractionAt, nearestStop, pointAt, stepped } from './dialMath.js';
import { extents } from './geometry.js';
import { addKey, removeKey } from './keys.js';
import { NOTCH, Notches, brightness, nudge, volume } from './levels.js';

const DIAL = 176, RING = 80, WIDTH = 10, DISC = 124;
const HUE = [124 / 255, 131 / 255, 196 / 255];       // the shell's slate-indigo (stylesheet.css)
const MODES = [
    ['volume', 'Volume', 'audio-volume-high-symbolic'],
    ['brightness', 'Brightness', 'display-brightness-symbolic'],
    ['media', 'Song', 'audio-x-generic-symbolic'],
    ['power', 'Power', 'power-profile-performance-symbolic'],
];
const POWER_NAMES = {'power-saver': 'Saver', balanced: 'Balanced', performance: 'Performance'};
const PPD = ['net.hadess.PowerProfiles', '/net/hadess/PowerProfiles'];

// what _key answers to, for the shortcuts list (Super+/)
export const KEYS = [['← →', 'turn the dial'], ['↑ ↓', 'what the dial turns'], ['1–4', 'volume, brightness, song, power'],
    ['Space', 'play or pause'], ['N', 'next song'], ['P', 'previous song'], ['M', 'mute']];

export class ControlCard extends Module {
    // ACTIONS: {shuffle, wallpapers, shortcuts}: what other modules do for its buttons
    constructor(settings, actions) {
        super('control card');
        this._actions = actions;
        this._mode = 0;
        this._media = null;
        this._power = {profiles: [], active: ''};
        this._build();
        this._watch();
        this._hookCapsule();
        addKey('control-card', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP, () => this.toggle());
        Main.panel._mkControlCard = this;
        this.onDestroy(() => {
            removeKey('control-card');
            if (Main.panel._mkControlCard === this)
                delete Main.panel._mkControlCard;
            this._menu.close({animate: false});
            this._cancel.cancel();
            this._menu.destroy();
            this._dot.destroy();
        });
    }

    toggle() {
        if (!this.alive || Main.sessionMode.isLocked)
            return;
        // (the menu manager switches menus as the pointer passes their buttons: the time is this one's, so
        // moving on from it keeps the card. The bar may have made a new clock since: looked up each time.)
        if (!this._menu.isOpen)
            this._menu.sourceActor = Main.panel._mkClockTime ?? this._dot;
        this._menu.toggle();
        if (this._menu.isOpen)                       // (under the middle of the capsule, not under the time)
            this._menu._boxPointer.setPosition(Main.panel._centerBox, 0.5);
    }

    get isOpen() {
        return this._menu.isOpen;
    }

    // ----- the capsule: a click, and the wheel
    _hookCapsule() {
        const date = Main.panel.statusArea.dateMenu;
        const wheel = new Notches();
        const turn = event => {
            const steps = wheel.take(event);
            const shift = (event.get_state() & Clutter.ModifierType.SHIFT_MASK) !== 0;
            nudge(shift ? brightness : volume, steps);
            return Clutter.EVENT_STOP;
        };
        this.connect(date, 'scroll-event', (_a, event) => turn(event));
        const song = Main.panel._mkNowPlaying?._pill;
        if (song)
            this.connect(song, 'scroll-event', (_a, event) => turn(event));
        // GNOME's button opens the calendar wherever you press it. Here that's the date's job (and Super+M's);
        // the rest of the capsule opens the card.
        const own = date?._clickGesture;
        if (!own)
            return;                                  // (an older GNOME: Super+I and the song still open it)
        const press = new Clutter.ClickGesture();
        press.set_recognize_on_press(true);
        this.connect(press, 'recognize', () => {
            const {x} = press.get_coords_abs();
            const time = Main.panel._mkClockTime, at = time && extents(time);
            if (at && x >= at.x - 6)
                this.toggle();
            else
                date.menu.toggle();
        });
        own.set_enabled(false);
        date.add_action(press);
        this.onDestroy(() => {
            date.remove_action(press);
            own.set_enabled(true);
        });
    }

    // ----- what it shows
    _build() {
        this._dot = new St.Widget({visible: false});
        Main.uiGroup.add_child(this._dot);
        this._menu = new PopupMenu.PopupMenu(this._dot, 0.5, St.Side.TOP);
        this._menu.actor.add_style_class_name('mk-card-pointer');
        this._menu.box.add_style_class_name('mk-card');
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        Main.panel.menuManager.addMenu(this._menu);
        const row = new St.BoxLayout({style_class: 'mk-card-row'});
        row.add_child(this._buildDial());
        row.add_child(this._line());
        row.add_child(this._buildPlayer());
        row.add_child(this._line());
        row.add_child(this._buildSwitches());
        const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        column.add_child(row);
        column.add_child(this._buildFooter());
        this._menu.box.add_child(column);
        this.connect(this._menu, 'open-state-changed', (_m, open) => (open ? this._opened() : this._closed()));
        this.connect(this._menu.actor, 'captured-event', (_a, event) =>
            event.type() === Clutter.EventType.KEY_PRESS ? this._key(event) : Clutter.EVENT_PROPAGATE);
    }

    _line() {
        return new St.Widget({style_class: 'mk-card-line', y_expand: true});
    }

    _button(icon, name, act, style, label = null) {
        const content = new St.BoxLayout({orientation: style.includes('switch') ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, style_class: 'mk-card-inner'});
        const image = new St.Icon({icon_name: icon, icon_size: 16, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        content.add_child(image);
        const text = label === null ? null : new St.Label({text: label, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        if (text) {
            text.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            content.add_child(text);
        }
        const button = new St.Button({style_class: `mk-card-button ${style}`, can_focus: true, accessible_name: name, child: content});
        button._mkIcon = image;
        button._mkLabel = text;
        this.connect(button, 'clicked', () => act());
        return button;
    }

    // --- the dial
    _buildDial() {
        const column = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-card-dial', y_align: Clutter.ActorAlign.CENTER});
        this._dial = new St.Widget({width: DIAL, height: DIAL, reactive: true, layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER, accessible_name: 'Dial'});
        const all = {x_expand: true, y_expand: true};
        this._arc = new St.DrawingArea({width: DIAL, height: DIAL, ...all});
        this.connect(this._arc, 'repaint', area => this._paintDial(area));
        this._dial.add_child(this._arc);
        const middle = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, ...all, x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER});
        this._figure = new St.Label({style_class: 'mk-card-figure', x_align: Clutter.ActorAlign.CENTER});
        this._caption = new St.Label({style_class: 'mk-card-caption', x_align: Clutter.ActorAlign.CENTER});
        middle.add_child(this._figure);
        middle.add_child(this._caption);
        this._dial.add_child(middle);
        const notches = new Notches();
        this.connect(this._dial, 'scroll-event', (_a, event) => {
            this._step(notches.take(event));
            return Clutter.EVENT_STOP;
        });
        this.connect(this._dial, 'button-press-event', (_a, event) => {
            this._drag = {at: this._value() ?? 0};
            this._drag.grab = global.stage.grab(this._dial);
            this._turnTo(event, true);
            return Clutter.EVENT_STOP;
        });
        this.connect(this._dial, 'motion-event', (_a, event) => {
            if (this._drag)
                this._turnTo(event);
            return Clutter.EVENT_PROPAGATE;
        });
        this.connect(this._dial, 'button-release-event', () => {
            this._endDrag();
            return Clutter.EVENT_STOP;
        });
        column.add_child(this._dial);
        const modes = new St.BoxLayout({style_class: 'mk-card-modes', x_align: Clutter.ActorAlign.CENTER});
        this._modeButtons = MODES.map(([, name, icon], i) => {
            const b = this._button(icon, name, () => this._setMode(i), 'mk-card-mode');
            modes.add_child(b);
            return b;
        });
        column.add_child(modes);
        return column;
    }

    _paintDial(area) {
        const cr = area.get_context(), c = DIAL / 2, rad = d => d * Math.PI / 180;
        const value = this._drag?.at ?? this._value();
        cr.translate(c, c);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setLineWidth(WIDTH);
        cr.setSourceRGBA(1, 1, 1, 0.09);
        cr.arc(0, 0, RING, rad(START), rad(START + SWEEP));
        cr.stroke();
        // the stops: three for the power modes, tenths otherwise
        const stops = MODES[this._mode][0] === 'power' ? Math.max(2, this._power.profiles.length) : 11;
        cr.setSourceRGBA(1, 1, 1, 0.28);
        for (let i = 0; i < stops; i++) {
            const [x, y] = pointAt(i / (stops - 1), RING - 14);
            cr.arc(x, y, 1, 0, 2 * Math.PI);
            cr.fill();
        }
        if (value !== null) {
            if (value > 0.002) {
                cr.setSourceRGBA(...HUE, 1);
                cr.arc(0, 0, RING, rad(START), rad(START + SWEEP * value));
                cr.stroke();
            }
            const [x, y] = pointAt(value, RING);
            cr.setSourceRGBA(0.95, 0.96, 1, 1);
            cr.arc(x, y, WIDTH * 0.72, 0, 2 * Math.PI);
            cr.fill();
        }
        cr.$dispose();
    }

    // what the system says, 0..1, or null when this machine hasn't got it
    _value() {
        switch (MODES[this._mode][0]) {
        case 'volume': return volume.get();
        case 'brightness': return brightness.get();
        case 'media': return this._media?.lengthUs > 0 ? Math.min(1, (this._position ?? 0) / this._media.lengthUs) : null;
        default: {
            const {profiles, active} = this._power, i = profiles.indexOf(active);
            return i < 0 ? null : profiles.length > 1 ? i / (profiles.length - 1) : 1;
        }
        }
    }

    _words(value) {
        if (value === null)
            return MODES[this._mode][0] === 'media' ? 'Nothing' : 'None';
        switch (MODES[this._mode][0]) {
        case 'media': return clock(value * this._media.lengthUs);
        case 'power': return POWER_NAMES[this._power.profiles[nearestStop(value, this._power.profiles.length)]] ?? this._power.active;
        case 'volume': return volume.muted && !this._drag ? 'Muted' : `${Math.round(value * 100)}%`;
        default: return `${Math.round(value * 100)}%`;
        }
    }

    _syncDial() {
        if (!this._menu.isOpen)
            return;
        const value = this._drag?.at ?? this._value(), words = this._words(value);
        this._figure.text = words;
        (words.length > 5 ? this._figure.add_style_class_name : this._figure.remove_style_class_name).call(this._figure, 'mk-card-figure-word');
        this._caption.text = MODES[this._mode][1];
        this._arc.queue_repaint();
        this._modeButtons.forEach((b, i) => (i === this._mode ? b.add_style_pseudo_class('checked') : b.remove_style_pseudo_class('checked')));
    }

    _set(value, final = true) {
        switch (MODES[this._mode][0]) {
        case 'volume': volume.set(value); break;
        case 'brightness': brightness.set(value); break;
        case 'media':
            if (final) {
                this._position = Math.round(value * this._media.lengthUs);
                Main.panel._mkMediaSource?.seekTo?.(value);
                this._syncSong();
            }
            break;
        default: {
            const next = this._power.profiles[nearestStop(value, this._power.profiles.length)];
            if (next && next !== this._power.active) {
                this._power.active = next;           // (the daemon's own answer follows)
                this._ppd?.call('org.freedesktop.DBus.Properties.Set', new GLib.Variant('(ssv)',
                    [PPD[0], 'ActiveProfile', new GLib.Variant('s', next)]), Gio.DBusCallFlags.NONE, 3000, this._cancel, (p, r) => {
                    try {
                        p.call_finish(r);
                    } catch (e) {
                        this._readPower();
                        this.log(`power mode: ${e.message}`);
                    }
                });
            }
        }
        }
        this._syncDial();
    }

    _step(steps) {
        const now = this._value();
        if (!steps || now === null)
            return;
        const kind = MODES[this._mode][0];
        const size = kind === 'power' ? 1 / Math.max(1, this._power.profiles.length - 1) :
            kind === 'media' ? Math.min(0.2, 5e6 / this._media.lengthUs) : NOTCH;
        this._set(stepped(now, steps, size));
    }

    // (the pointer is on the ring or beyond it; near the middle a direction means nothing)
    _turnTo(event, first = false) {
        const [ex, ey] = event.get_coords();
        const [ok, x, y] = this._dial.transform_stage_point(ex, ey);
        if (!ok || this._value() === null || Math.hypot(x - DIAL / 2, y - DIAL / 2) < 18)
            return;
        const to = fractionAt(x - DIAL / 2, y - DIAL / 2);
        this._drag.at = first ? to : dragged(this._drag.at, to);
        this._drag.moved = true;
        this._set(this._drag.at, false);
    }

    _endDrag() {
        const drag = this._drag;
        if (!drag)
            return;
        this._drag = null;
        drag.grab?.dismiss();
        if (drag.moved && MODES[this._mode][0] === 'media')
            this._set(drag.at);
        this._syncDial();
    }

    _setMode(i) {
        this._mode = (i + MODES.length) % MODES.length;
        this._syncDial();
    }

    // --- the player
    _buildPlayer() {
        const row = new St.BoxLayout({style_class: 'mk-card-player', y_align: Clutter.ActorAlign.CENTER});
        const stack = new St.Widget({width: DISC + 16, height: DISC + 16, layout_manager: new Clutter.BinLayout(),
            y_align: Clutter.ActorAlign.CENTER});
        this._progress = new St.DrawingArea({width: DISC + 16, height: DISC + 16, x_expand: true, y_expand: true});
        this.connect(this._progress, 'repaint', area => {
            const cr = area.get_context(), c = DISC / 2 + 8, r = c - 2;
            const done = this._media?.lengthUs > 0 ? Math.min(1, (this._position ?? 0) / this._media.lengthUs) : 0;
            cr.setLineWidth(3);
            cr.setSourceRGBA(1, 1, 1, 0.09);
            cr.arc(c, c, r, 0, 2 * Math.PI);
            cr.stroke();
            if (done > 0) {
                cr.setLineCap(Cairo.LineCap.ROUND);
                cr.setSourceRGBA(...HUE, 1);
                cr.arc(c, c, r, -Math.PI / 2, -Math.PI / 2 + done * 2 * Math.PI);
                cr.stroke();
            }
            cr.$dispose();
        });
        stack.add_child(this._progress);
        this._disc = new Disc(this, DISC, {smooth: true});
        this._disc.actor.set({x_expand: true, y_expand: true});
        stack.add_child(this._disc.actor);
        row.add_child(stack);

        const side = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-card-song', y_align: Clutter.ActorAlign.CENTER});
        this._title = new St.Label({style_class: 'mk-card-title'});
        this._artist = new St.Label({style_class: 'mk-card-artist'});
        for (const l of [this._title, this._artist]) {
            l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            side.add_child(l);
        }
        this._seek = new Slider(0);
        this._seek.accessible_name = 'Position';
        this._seek.add_style_class_name('mk-card-seek');
        this.connect(this._seek, 'drag-end', () => {
            if (!this._media?.lengthUs)
                return;
            this._position = Math.round(this._seek.value * this._media.lengthUs);
            Main.panel._mkMediaSource?.seekTo?.(this._seek.value);
            this._syncSong();
        });
        side.add_child(this._seek);
        const times = new St.BoxLayout();
        this._elapsed = new St.Label({style_class: 'mk-card-time', x_expand: true});
        this._length = new St.Label({style_class: 'mk-card-time'});
        times.add_child(this._elapsed);
        times.add_child(this._length);
        side.add_child(times);
        const buttons = new St.BoxLayout({style_class: 'mk-card-transport', x_align: Clutter.ActorAlign.CENTER});
        const control = method => () => Main.panel._mkMediaSource?.control(method);
        buttons.add_child(this._button('media-skip-backward-symbolic', 'Previous', control('Previous'), 'mk-card-small'));
        this._play = this._button('media-playback-start-symbolic', 'Play', control('PlayPause'), 'mk-card-play');
        buttons.add_child(this._play);
        buttons.add_child(this._button('media-skip-forward-symbolic', 'Next', control('Next'), 'mk-card-small'));
        side.add_child(buttons);
        // where it plays: a click takes the next output there is
        this._output = this._button('audio-speakers-symbolic', 'Play on', () => this._nextOutput(), 'mk-card-output', '');
        this._output._mkLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._output.x_align = Clutter.ActorAlign.CENTER;
        side.add_child(this._output);
        row.add_child(side);
        return row;
    }

    // mk-indicator's media tile: {title, artist, art, playing, lengthUs}, or null without a player
    media(state) {
        if (!this.alive)
            return;
        if (state?.title !== this._media?.title)
            this._position = 0;
        this._media = state;
        if (this._menu.isOpen) {
            this._syncSong();
            this._syncDial();
            this._askPosition();
        }
    }

    _syncSong() {
        const m = this._media;
        this._title.text = m ? String(m.title) : 'Nothing playing';
        this._artist.text = m ? String(m.artist || '') : 'Start something and it turns up here';
        this._length.text = m?.lengthUs ? clock(m.lengthUs) : '0:00';
        this._elapsed.text = clock(this._position ?? 0);
        this._seek.value = m?.lengthUs > 0 ? Math.min(1, (this._position ?? 0) / m.lengthUs) : 0;
        this._seek.reactive = Boolean(m?.lengthUs);
        this._play._mkIcon.icon_name = m?.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._play.accessible_name = m?.playing ? 'Pause' : 'Play';
        this._disc.setArt(m?.art ?? '');
        this._disc.turn(m?.playing && this._menu.isOpen);
        this._progress.queue_repaint();
    }

    _askPosition() {
        if (!this._media)
            return;
        Main.panel._mkMediaSource?.position?.(us => {
            if (!this.alive || !this._menu.isOpen || us === null || this._drag || this._seek.dragging)
                return;
            this._position = us;
            this._syncSong();
            if (MODES[this._mode][0] === 'media')
                this._syncDial();
        });
    }

    _outputs() {
        return getMixerControl().get_sinks();
    }

    _nextOutput() {
        const all = this._outputs(), now = volume.stream();
        if (all.length < 2)
            return;
        const i = all.findIndex(s => s.id === now?.id);
        getMixerControl().set_default_sink(all[(i + 1) % all.length]);
    }

    _syncOutput() {
        const now = volume.stream();
        this._output._mkLabel.text = now ? now.get_description() || now.get_name() || 'Speakers' : 'No sound output';
        this._output.reactive = this._outputs().length > 1;
    }

    // --- the switches
    _buildSwitches() {
        const grid = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-card-switches', y_align: Clutter.ActorAlign.CENTER});
        const setting = (schema, key, inverted = false) => {
            const s = new Gio.Settings({schema_id: schema});
            this.connect(s, `changed::${key}`, () => this._syncSwitches());
            return {on: () => s.get_boolean(key) !== inverted, toggle: () => s.set_boolean(key, !s.get_boolean(key))};
        };
        // Wi-Fi, Bluetooth and Caffeine are GNOME's (and Caffeine's) own switches in Quick Settings: this
        // shows their state and presses them, so there's one truth
        const tile = name => ({tile: name, on: () => this._tile(name)?.checked ?? null, toggle: () => this._tile(name)?.emit('clicked', 1)});
        const after = act => ({once: () => {
            this._menu.close({animate: false});
            this.idle(act);
        }});
        this._switches = [
            ['network-wireless-symbolic', 'Wi-Fi', tile('NMWirelessToggle')],
            ['bluetooth-active-symbolic', 'Bluetooth', tile('BluetoothToggle')],
            ['notifications-disabled-symbolic', 'Quiet', setting('org.gnome.desktop.notifications', 'show-banners', true)],
            ['my-caffeine-on-symbolic', 'Caffeine', tile('CaffeineToggle')],
            ['night-light-symbolic', 'Night', setting('org.gnome.settings-daemon.plugins.color', 'night-light-enabled')],
            ['applets-screenshooter-symbolic', 'Snip', after(() => Main.screenshotUI?.open())],
            ['media-playlist-shuffle-symbolic', 'Shuffle', {once: () => this._actions.shuffle?.()}],
            ['system-lock-screen-symbolic', 'Lock', after(() => Main.screenShield?.lock(true))],
        ].map(([icon, name, what], i) => {
            if (i % 4 === 0)
                grid.add_child(new St.BoxLayout({style_class: 'mk-card-switch-row'}));
            const button = this._button(icon, name, () => {
                if (what.once) {
                    what.once();
                } else {
                    what.toggle();
                    this._syncSwitches();
                }
            }, 'mk-card-switch', name);
            grid.get_last_child().add_child(button);
            return {button, name, icon, ...what};
        });
        return grid;
    }

    _tile(name) {
        const grid = Main.panel.statusArea.quickSettings?.menu?._grid;
        return grid?.get_children().find(c => c.constructor.name === name) ?? null;
    }

    _syncSwitches() {
        if (!this._menu.isOpen)
            return;
        for (const s of this._switches) {
            if (s.once)
                continue;
            const on = s.on();
            if (s.tile) {
                const there = this._tile(s.tile);
                const icon = there?.gicon ?? null;
                if (icon)
                    s.button._mkIcon.gicon = icon;
                else
                    s.button._mkIcon.icon_name = there?.icon_name || (s.tile === 'CaffeineToggle' ? 'weather-clear-night-symbolic' : s.icon);
            }
            s.button.reactive = s.button.can_focus = on !== null;
            s.button.opacity = on === null ? 100 : 255;
            (on ? s.button.add_style_pseudo_class : s.button.remove_style_pseudo_class).call(s.button, 'checked');
            s.button.accessible_name = `${s.name}: ${on === null ? 'not available' : on ? 'on' : 'off'}`;
        }
    }

    // --- the way to the other panels
    _buildFooter() {
        const row = new St.BoxLayout({style_class: 'mk-card-footer', x_align: Clutter.ActorAlign.CENTER});
        const go = act => () => {
            this._menu.close({animate: false});
            this.idle(act);
        };
        const calendar = () => Main.panel.statusArea.dateMenu?.menu.open();
        for (const [icon, name, act] of [
            ['x-office-calendar-symbolic', 'Calendar & notifications', calendar],
            ['preferences-desktop-wallpaper-symbolic', 'Wallpapers', () => this._actions.wallpapers?.()],
            ['preferences-desktop-keyboard-symbolic', 'Shortcuts', () => this._actions.shortcuts?.()],
        ])
            row.add_child(this._button(icon, name, go(act), 'mk-card-link', name));
        return row;
    }

    // ----- open, closed, keys
    _watch() {
        this._cancel = new Gio.Cancellable();
        const mixer = getMixerControl();
        const sound = () => {
            if (this._volumeId)
                this._sink.disconnect(this._volumeId);
            if (this._muteId)
                this._sink.disconnect(this._muteId);
            this._sink = volume.stream();
            this._volumeId = this._sink?.connect('notify::volume', () => this._syncDial()) ?? 0;
            this._muteId = this._sink?.connect('notify::is-muted', () => this._syncDial()) ?? 0;
            if (this._menu.isOpen) {
                this._syncOutput();
                this._syncDial();
            }
        };
        this.connect(mixer, 'default-sink-changed', sound);
        this.connect(mixer, 'state-changed', sound);
        sound();
        this.onDestroy(() => {
            for (const id of [this._volumeId, this._muteId].filter(Boolean))
                this._sink.disconnect(id);
            this._volumeId = this._muteId = 0;
        });
        const light = () => {
            if (this._scaleId)
                this._scale.disconnect(this._scaleId);
            this._scale = brightness.scale();
            this._scaleId = this._scale?.connect('notify::value', () => this._syncDial()) ?? 0;
        };
        if (Main.brightnessManager)
            this.connect(Main.brightnessManager, 'changed', light);
        light();
        this.onDestroy(() => this._scaleId && this._scale.disconnect(this._scaleId));
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null, PPD[0], PPD[1], PPD[0], this._cancel, (_o, res) => {
            let proxy;
            try {
                proxy = Gio.DBusProxy.new_for_bus_finish(res);
            } catch {
                return;                              // (no power profiles here, or stopped meanwhile)
            }
            if (!this.alive)
                return;
            this._ppd = proxy;
            this.connect(proxy, 'g-properties-changed', () => this._readPower());
            this._readPower();
        });
    }

    _readPower() {
        const get = name => this._ppd?.get_cached_property(name)?.recursiveUnpack();
        this._power = {profiles: (get('Profiles') ?? []).map(p => p.Profile), active: get('ActiveProfile') ?? ''};
        this._syncDial();
    }

    _opened() {
        Main.panel._mkMediaSource?.attend?.(true);
        this._syncSong();
        this._syncOutput();
        this._syncSwitches();
        this._syncDial();
        // the tiles pressed here (or anywhere else) say so at once
        this._tiles = this._switches.filter(s => s.tile).map(s => this._tile(s.tile)).filter(Boolean)
            .map(t => [t, this.connect(t, 'notify::checked', () => this._syncSwitches())]);
        this._askPosition();
        this._tickId = this.timeout(1000, () => {
            if (this._media?.playing)
                this._askPosition();
            return true;
        });
        global.stage.set_key_focus(this._menu.actor);
    }

    _closed() {
        this._endDrag();
        this._tickId = this.clearSource(this._tickId);
        this._menu.sourceActor = this._dot;
        for (const [t, id] of this._tiles ?? [])
            this.disconnect(t, id);
        this._tiles = [];
        this._disc.turn(false);
        Main.panel._mkMediaSource?.attend?.(false);
    }

    _key(event) {
        const sym = event.get_key_symbol();
        if (event.get_state() & (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK))
            return Clutter.EVENT_PROPAGATE;
        const focus = global.stage.get_key_focus();
        // (a button reached with Tab: Space presses it; on the dial's own icons it's still play and pause)
        const button = focus instanceof St.Button && !focus.has_style_class_name('mk-card-mode');
        const act = {
            [Clutter.KEY_Left]: () => this._step(-1),
            [Clutter.KEY_Right]: () => this._step(1),
            [Clutter.KEY_Up]: () => this._setMode(this._mode - 1),
            [Clutter.KEY_Down]: () => this._setMode(this._mode + 1),
            [Clutter.KEY_n]: () => Main.panel._mkMediaSource?.control('Next'),
            [Clutter.KEY_p]: () => Main.panel._mkMediaSource?.control('Previous'),
            [Clutter.KEY_m]: () => volume.toggleMute(),
            [Clutter.KEY_space]: button ? null : () => Main.panel._mkMediaSource?.control('PlayPause'),
        }[sym] ?? (sym >= Clutter.KEY_1 && sym <= Clutter.KEY_4 ? () => this._setMode(sym - Clutter.KEY_1) : null);
        if (!act)
            return Clutter.EVENT_PROPAGATE;
        act();
        return Clutter.EVENT_STOP;
    }
}
