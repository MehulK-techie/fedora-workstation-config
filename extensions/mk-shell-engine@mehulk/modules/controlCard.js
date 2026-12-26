// MK Shell Engine: the first tab of the opened Dynamic Island (islandDeck.js). Super+I, or a click on
// the capsule: its song and its time open this tab, its date the calendar; there is no part of it that
// does nothing. Three parts in a row:
//   a dial      drag round it, turn the wheel over it, or Left / Right (with Shift, a hair at a time). The
//               four buttons under it (or Up / Down, or 1 to 4) choose what it turns: volume, brightness,
//               the song, the power mode
//   the record  the song that plays (modules/disc.js), a seek bar, the buttons, and where it plays
//   actions     six of your own choice (quickActions.js), a set for each kind of work: the pill in the
//               header, or T, goes to the next set. MK Settings > Island changes them. (Wi-Fi, Bluetooth
//               and the rest of the hardware are in Quick Settings, and only there.)
// The keyboard reaches all of it: Tab goes from the dial to the player, the actions and the header, the
// arrows move inside each, Enter or Space presses.
// Everything shown is read back from the system. Closed, it does nothing: no timer, no frame.
//
// The scroll wheel works on the closed capsule too: volume, with Shift brightness.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';
import { Module } from './base.js';
import { Disc } from './disc.js';
import { SLOTS, COLUMNS, current, describe, moved, profiles } from './islandActions.js';
import { SWEEP, START, clock, dragged, fractionAt, nearestStop, pointAt, stepped } from './dialMath.js';
import { extents } from './geometry.js';
import { IslandDeck } from './islandDeck.js';
import { addKey, removeKey } from './keys.js';
import { NOTCH, Notches, brightness, nudge, volume } from './levels.js';
import { moving, slideIn } from './motion.js';
import { QuickActions } from './quickActions.js';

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
export const KEYS = [['← →', 'turn the dial'], ['Shift ← →', 'turn it a little'], ['↑ ↓', 'what the dial turns'],
    ['1–4', 'volume, brightness, song, power'], ['Tab', 'dial, player, actions, header'], ['Enter', 'press what is lit'],
    ['T', 'next set of actions'], ['Space', 'play or pause'], ['N', 'next song'], ['P', 'previous song'], ['M', 'mute'],
    ['[ ]', 'the tab before, the tab after']];
const FINE = 0.01, GLIDE_MS = 120;

export class ControlCard extends Module {
    // ACTIONS: {shuffle, shortcuts, deepFocus}: what other modules do for its buttons
    constructor(settings, actions) {
        super('control card');
        this._settings = settings;
        this._mode = 0;
        this._media = null;
        this._power = {profiles: [], active: ''};
        this._quick = new QuickActions(this, actions, () => this._syncSwitches());
        this._build();
        this._watch();
        this._hookCapsule();
        addKey('control-card', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP, () => this.toggle());
        addKey('island-profile-next', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP, () => this.nextProfile());
        Main.panel._mkControlCard = this;
        this.onDestroy(() => {
            removeKey('control-card');
            removeKey('island-profile-next');
            if (Main.panel._mkControlCard === this)
                delete Main.panel._mkControlCard;
            this._cancel.cancel();
            this._deck.destroy();
        });
    }

    toggle() {
        this._deck.toggle('controls');
    }

    get isOpen() {
        return this._deck.isOpen && this._deck.tab === 'controls';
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
        // the gaps in the capsule (its rounded ends, the divider) belong to it too
        const box = Main.panel._centerBox, was = box.reactive;
        box.reactive = true;
        this.connect(box, 'button-press-event', (_a, event) => {
            const at = global.stage.get_event_actor(event);
            if (at !== box && at !== Main.panel._mkNowPlaying?._pill)
                return Clutter.EVENT_PROPAGATE;
            this.toggle();
            return Clutter.EVENT_STOP;
        });
        this.connect(box, 'scroll-event', (_a, event) => turn(event));
        this.onDestroy(() => (box.reactive = was));
        // GNOME's button opens the calendar wherever you press it. Here its date does; the time, and all
        // that's left of the button, opens the controls.
        const own = date?._clickGesture;
        if (!own)
            return;                                  // (an older GNOME: Super+I and the song still open it)
        const press = new Clutter.ClickGesture();
        press.set_recognize_on_press(true);
        this.connect(press, 'recognize', () => {
            const {x} = press.get_coords_abs();
            const day = Main.panel._mkClockDate, at = day && extents(day);
            this._deck.toggle(at && x < at.x + at.width + 4 ? 'calendar' : 'controls');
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
        const row = new St.BoxLayout({style_class: 'mk-card-row', visible: false});
        row.add_child(this._buildDial());
        row.add_child(this._line());
        row.add_child(this._buildPlayer());
        row.add_child(this._line());
        row.add_child(this._buildActions());
        this._open = false;
        this._deck = new IslandDeck(row, tab => {
            const open = tab === 'controls';
            if (open === this._open)
                return;
            this._open = open;
            if (open)
                this._opened();
            else
                this._closed();
        });
        this._menu = this._deck.menu;
        this._pill = this._button('view-list-symbolic', 'Next set of actions', () => this.nextProfile(), 'mk-card-profile', '');
        this._deck.header(this._pill, 'controls');
        for (const key of ['island-profiles', 'island-profile'])
            this.connect(this._settings, `changed::${key}`, () => this._syncProfile());
        this._syncProfile(false);
        this.connect(this._menu.actor, 'captured-event', (_a, event) =>
            this.isOpen && event.type() === Clutter.EventType.KEY_PRESS ? this._key(event) : Clutter.EVENT_PROPAGATE);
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
            x_align: Clutter.ActorAlign.CENTER, accessible_name: 'Dial', can_focus: true, style_class: 'mk-card-ring'});
        const all = {x_expand: true, y_expand: true};
        this._arc = new St.DrawingArea({width: DIAL, height: DIAL, ...all});
        this.connect(this._arc, 'repaint', area => this._paintDial(area));
        this._dial.add_child(this._arc);
        // what the arc shows glides to what the system says (the figure says it at once)
        this._glide = new St.Adjustment({actor: this._arc, lower: 0, upper: 1, value: 0});
        this._glide.connect('notify::value', () => this._arc.queue_repaint());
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
        const value = this._value() === null ? null : this._glide.value;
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
        if (!this.isOpen)
            return;
        const value = this._drag?.at ?? this._value(), words = this._words(value);
        this._figure.text = words;
        (words.length > 5 ? this._figure.add_style_class_name : this._figure.remove_style_class_name).call(this._figure, 'mk-card-figure-word');
        this._caption.text = MODES[this._mode][1];
        this._dial.accessible_name = `${MODES[this._mode][1]}: ${words}`;
        this._glide.remove_transition('value');
        if (value !== null && !this._drag && moving() && this._arc.mapped)
            this._glide.ease(value, {duration: GLIDE_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        else
            this._glide.value = value ?? 0;
        this._arc.queue_repaint();
        this._modeButtons.forEach((b, i) => (i === this._mode ? b.add_style_pseudo_class('checked') : b.remove_style_pseudo_class('checked')));
    }

    _set(value, final = true) {
        switch (MODES[this._mode][0]) {
        case 'volume': volume.set(value); break;
        case 'brightness': brightness.set(value); break;
        case 'media':
            if (final) {
                this._seekPlayer(value);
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

    _step(steps, fine = false) {
        const now = this._value();
        if (!steps || now === null)
            return;
        const kind = MODES[this._mode][0];
        const size = kind === 'power' ? 1 / Math.max(1, this._power.profiles.length - 1) :
            kind === 'media' ? Math.min(0.2, (fine ? 1e6 : 5e6) / this._media.lengthUs) : fine ? FINE : NOTCH;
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
            this._seekTo(this._seek.value);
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
        this._back = this._button('media-skip-backward-symbolic', 'Previous', control('Previous'), 'mk-card-small');
        buttons.add_child(this._back);
        this._play = this._button('media-playback-start-symbolic', 'Play', control('PlayPause'), 'mk-card-play');
        buttons.add_child(this._play);
        this._forward = this._button('media-skip-forward-symbolic', 'Next', control('Next'), 'mk-card-small');
        buttons.add_child(this._forward);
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
        const other = state?.title !== this._media?.title || state?.artist !== this._media?.artist;
        if (other)
            this._position = 0;
        this._media = state;
        if (this.isOpen) {
            if (other)
                slideIn([this._title, this._artist], Main.panel._mkMediaSource?.direction ?? 1, 160, () => this._syncSong());
            else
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
        this._seek.reactive = this._seek.can_focus = Boolean(m?.lengthUs);
        this._play._mkIcon.icon_name = m?.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._play.accessible_name = m?.playing ? 'Pause' : 'Play';
        this._disc.setArt(m?.art ?? '');
        this._disc.turn(m?.playing && this.isOpen);
        this._progress.queue_repaint();
    }

    _seekTo(share) {
        this._seekPlayer(share);
        this._syncSong();
        this._syncDial();
    }

    _seekPlayer(share) {
        this._seeks = (this._seeks ?? 0) + 1;
        this._position = Math.round(share * this._media.lengthUs);
        Main.panel._mkMediaSource?.seekTo?.(share);
    }

    _askPosition() {
        if (!this._media)
            return;
        const seeks = this._seeks;
        Main.panel._mkMediaSource?.position?.(us => {
            // (asked before a seek: that's where the song was, not where it is)
            if (seeks !== this._seeks || !this.alive || !this.isOpen || us === null || this._drag || this._seek.dragging)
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
        this._output.reactive = this._output.can_focus = this._outputs().length > 1;
    }

    // --- the quick actions: SLOTS buttons that stay; a profile only changes what they are
    _buildActions() {
        const grid = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'mk-card-switches', y_align: Clutter.ActorAlign.START});
        this._switches = Array.from({length: SLOTS}, (_x, i) => {
            if (i % COLUMNS === 0)
                grid.add_child(new St.BoxLayout({style_class: 'mk-card-switch-row'}));
            const slot = {button: this._button('', '', () => this._press(slot), 'mk-card-switch', ''), id: null, name: '', what: null};
            slot.button._mkLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            grid.get_last_child().add_child(slot.button);
            return slot;
        });
        this._grid = grid;
        return grid;
    }

    _press({what}) {
        if (what?.toggle) {
            what.toggle();
            this._syncSwitches();
        } else if (what?.stay) {
            what.once();
        } else if (what) {
            this._menu.close({animate: false});
            this.idle(() => what.once());
        }
    }

    _profiles() {
        const all = profiles(this._settings.get_value('island-profiles').deepUnpack());
        return [all, current(all, this._settings.get_string('island-profile'))];
    }

    // the next set of actions (or the one before): the pill, T, or island-profile-next anywhere
    nextProfile(by = 1) {
        const [all, at] = this._profiles(), next = all[(at + by + all.length) % all.length];
        this._turn = by;
        this._settings.set_string('island-profile', next.name);
        if (!this.isOpen)
            Main.panel._mkIsland?.show({icon: 'view-list-symbolic', text: `Island: ${next.name}`});
    }

    _syncProfile(glide = true) {
        const [all, at] = this._profiles(), {name, ids} = all[at];
        this._pill._mkLabel.text = name;
        this._pill.accessible_name = `Actions for ${name}. Press for the next set`;
        this._pill.reactive = this._pill.can_focus = all.length > 1;
        const fill = () => {
            const focus = this._switches.find(s => s.button.has_key_focus());
            this._switches.forEach((slot, i) => {
                const one = describe(ids[i] ?? '');
                slot.id = one?.id ?? null;
                slot.name = one?.name ?? '';
                slot.what = one ? this._quick.get(one.id) : null;
                slot.button._mkIcon.icon_name = one?.icon ?? '';
                slot.button._mkLabel.text = slot.name;
                slot.button.accessible_name = slot.name;
                slot.button.opacity = one ? 255 : 0;
                slot.button.reactive = slot.button.can_focus = one !== null;
                slot.button.remove_style_pseudo_class('checked');
            });
            this._syncSwitches();
            if (focus && !focus.id)
                this._focus(this._switches[0].id ? this._switches[0].button : this._dial);
        };
        if (glide && this.isOpen)
            slideIn([this._grid], this._turn ?? 1, 140, fill, 12);
        else
            fill();
    }

    _syncSwitches() {
        if (!this.isOpen)
            return;
        for (const {button, name, what} of this._switches) {
            if (!what?.on)
                continue;
            const on = what.on();
            if (what.tile) {
                const there = this._quick.tile(what.tile);
                const icon = there?.gicon ?? null;
                if (icon)
                    button._mkIcon.gicon = icon;
                else
                    button._mkIcon.icon_name = there?.icon_name || 'preferences-desktop-display-symbolic';
            }
            button.reactive = button.can_focus = on !== null;
            button.opacity = on === null ? 100 : 255;
            (on ? button.add_style_pseudo_class : button.remove_style_pseudo_class).call(button, 'checked');
            button.accessible_name = `${name}: ${on === null ? 'not available' : on ? 'on' : 'off'}`;
        }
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
            if (this.isOpen) {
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
        this._quick.refresh();
        this._tiles = ['CaffeineToggle'].map(name => this._quick.tile(name)).filter(Boolean)
            .map(t => [t, this.connect(t, 'notify::checked', () => this._syncSwitches())]);
        this._askPosition();
        this._tickId = this.timeout(1000, () => {
            if (this._media?.playing)
                this._askPosition();
            this._quick.refresh();
            this._syncSwitches();
            return true;
        });
        // the keyboard starts on the dial (opened by a key, GNOME lights the first tab up a moment later)
        global.stage.set_key_focus(this._menu.actor);      // (the dial isn't on the screen yet)
        this.idle(() => this.isOpen && this._menu.actor.contains(global.stage.get_key_focus()) && this._focus(this._dial),
            GLib.PRIORITY_DEFAULT);
    }

    _closed() {
        this._endDrag();
        this._tickId = this.clearSource(this._tickId);
        for (const [t, id] of this._tiles ?? [])
            this.disconnect(t, id);
        this._tiles = [];
        this._disc.turn(false);
        Main.panel._mkMediaSource?.attend?.(false);
    }

    // ----- the keyboard: zones, and rows of controls in each
    _focus(actor) {
        if (actor?.mapped)
            global.stage.set_key_focus(actor);
    }

    _zones() {
        const usable = row => row.filter(a => a.visible && a.reactive && a.can_focus);
        const rows = Array.from({length: SLOTS / COLUMNS}, (_x, i) => this._switches.slice(i * COLUMNS, (i + 1) * COLUMNS).map(s => s.button));
        return [
            {name: 'dial', rows: [[this._dial]], start: this._dial},
            {name: 'player', rows: [[this._seek], [this._back, this._play, this._forward], [this._output]].map(usable), start: this._play},
            {name: 'actions', rows: rows.map(usable)},
            {name: 'header', rows: [usable([...this._deck.tabs(), this._pill])], start: this._deck.tabs(true)},
        ];
    }

    // [the zone the keyboard is in, its place there]: the dial when it's nowhere in particular
    _where(zones) {
        const focus = global.stage.get_key_focus();
        for (const zone of zones) {
            const row = zone.rows.findIndex(r => r.includes(focus));
            if (row >= 0)
                return [zone, [row, zone.rows[row].indexOf(focus)]];
        }
        return [zones[0], [0, 0]];
    }

    _enter(zone) {
        this._focus(zone.start ?? zone.rows.flat()[0]);
    }

    _tab(by) {
        const zones = this._zones().filter(z => z.rows.some(r => r.length)), [zone] = this._where(zones);
        this._enter(zones[(zones.indexOf(zone) + by + zones.length) % zones.length]);
    }

    _arrow(dx, dy, fine) {
        const zones = this._zones(), [zone, at] = this._where(zones), here = zone.rows[at[0]][at[1]];
        if (here === this._dial) {
            if (dx)
                this._step(dx, fine);
            else
                this._setMode(this._mode + dy);
            return;
        }
        if (here === this._seek && dx) {
            const {lengthUs} = this._media;
            this._seekTo(Math.min(1, Math.max(0, (this._position + dx * (fine ? 1e6 : 5e6)) / lengthUs)));
            return;
        }
        const to = moved(zone.rows.map(r => r.length), at, [dx, dy]);
        if (to)
            this._focus(zone.rows[to[0]][to[1]]);
        else if (dx && zone.name !== 'header')       // over the side: the player's and the actions' neighbour
            this._over(zones[zone.name === 'player' ? 2 : 1], zone.name === 'player' ? dx > 0 : dx < 0, dx);
        else if (dy > 0 && zone.name === 'header')
            this._focus(this._dial);
        else if (dy < 0)
            this._enter(zones[3]);
    }

    _over(zone, there, dx) {
        const row = zone.rows.find(r => r.length > 1) ?? zone.rows.find(r => r.length);
        if (there && row)
            this._focus(dx > 0 ? row[0] : row.at(-1));
    }

    _key(event) {
        const sym = event.get_key_symbol(), state = event.get_state();
        if (state & (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK))
            return Clutter.EVENT_PROPAGATE;
        const shift = (state & Clutter.ModifierType.SHIFT_MASK) !== 0, media = Main.panel._mkMediaSource;
        // (a button the keyboard is on is pressed by Enter and Space itself; on the dial they play and pause)
        const focus = global.stage.get_key_focus();
        const press = focus instanceof St.Button ? null : () => media?.control('PlayPause');
        const act = {
            [Clutter.KEY_Left]: () => this._arrow(-1, 0, shift),
            [Clutter.KEY_Right]: () => this._arrow(1, 0, shift),
            [Clutter.KEY_Up]: () => this._arrow(0, -1),
            [Clutter.KEY_Down]: () => this._arrow(0, 1),
            [Clutter.KEY_Tab]: () => this._tab(shift ? -1 : 1),
            [Clutter.KEY_ISO_Left_Tab]: () => this._tab(-1),
            [Clutter.KEY_n]: () => media?.control('Next'),
            [Clutter.KEY_p]: () => media?.control('Previous'),
            [Clutter.KEY_m]: () => volume.toggleMute(),
            [Clutter.KEY_t]: () => this.nextProfile(),
            [Clutter.KEY_T]: () => this.nextProfile(-1),
            [Clutter.KEY_space]: press,
            [Clutter.KEY_Return]: press,
            [Clutter.KEY_KP_Enter]: press,
        }[sym] ?? (sym >= Clutter.KEY_1 && sym <= Clutter.KEY_4 ? () => {
            this._setMode(sym - Clutter.KEY_1);
            this._focus(this._dial);
        } : null);
        if (!act)
            return Clutter.EVENT_PROPAGATE;
        act();
        return Clutter.EVENT_STOP;
    }
}
