// MK Shell Engine: the Dynamic Island. The top bar's centre capsule (the clock) briefly widens into
// a pill that shows what just changed, then settles back. It takes over GNOME's own volume /
// brightness pop-up completely (Main.osdWindowManager), so that never appears; and anything else
// can show in it through Main.panel._mkIsland.show({icon, text, level}):
//   volume, microphone mute, brightness, keyboard backlight (GNOME's OSD calls)
//   power profile changes (power-profiles-daemon)
//   a new track (mk-indicator's media tile), a timer or focus session ending (the calendar)
//
// Motion: it opens from the clock's own size to its width (EASE_OUT_CUBIC, 200 ms),
// its contents fading in a beat later so nothing is clipped mid-morph; a level fills its bar
// smoothly; a long line widens it (to 680 px) and stays longer to be read; after 1.6 s without news it settles back (EASE_OUT_CUBIC, 200 ms) and fades away. A
// new event while it's open just retargets it: no flicker, no restart. Idle, it costs nothing:
// no timers, no actors drawn (it's hidden).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { rect } from './geometry.js';

const OPEN_MS = 200, CLOSE_MS = 200, HOLD_MS = 1600;     // (a morph: 180-220 ms, EASE_OUT_CUBIC)
const WIDTH = 300;                 // the island's width when open (px): at least this
const MAX_WIDTH = 680;             // a longer line (Spidey's greeting) widens it up to this
const READ_MS_PER_CHAR = 55;       // and holds it long enough to read (up to 6 s)
const PROFILES = {'power-saver': ['power-profile-power-saver-symbolic', 'Power Saver'],
    'balanced': ['power-profile-balanced-symbolic', 'Balanced'],
    'performance': ['power-profile-performance-symbolic', 'Performance']};

export class Island {
    constructor() {
        this.actor = new St.BoxLayout({style_class: 'mk-island-pill', reactive: false, can_focus: false, visible: false, opacity: 0,
            y_align: Clutter.ActorAlign.CENTER});
        this.actor.set_pivot_point(0.5, 0.5);
        this._content = new St.BoxLayout({style_class: 'mk-island-content', x_expand: true, opacity: 0});
        this._icon = new St.Icon({style_class: 'mk-island-icon', icon_size: 16, y_align: Clutter.ActorAlign.CENTER});
        this._label = new St.Label({style_class: 'mk-island-label', y_align: Clutter.ActorAlign.CENTER});
        this._label.clutter_text.ellipsize = 3;              // END
        this._track = new St.Widget({style_class: 'mk-island-track', x_expand: true, y_align: Clutter.ActorAlign.CENTER,
            layout_manager: new Clutter.BinLayout()});
        this._fill = new St.Widget({style_class: 'mk-island-fill', x_align: Clutter.ActorAlign.START, width: 0});
        this._track.add_child(this._fill);
        // the level is a share of the track, and the track grows as the island opens: follow it
        this._level = 0;
        this._track.connect('notify::width', () => this._paintLevel(false));
        this._content.add_child(this._icon);
        this._content.add_child(this._label);
        this._content.add_child(this._track);
        this.actor.add_child(this._content);
        // (GNOME 51 no longer takes affectsInputRegion: then the plain form; the island sits over
        // the top bar's clock, so the input it covers while shown is the bar's anyway)
        try {
            Main.layoutManager.addTopChrome(this.actor, {affectsInputRegion: false, trackFullscreen: true});
        } catch {
            this.actor.get_parent()?.remove_child(this.actor);
            Main.layoutManager.addTopChrome(this.actor, {trackFullscreen: true});
        }

        // GNOME's OSD: every call goes here instead (restored on destroy)
        // Failsafe: `touch ~/.config/mk-workstation/no-osd-hook` and the next login leaves GNOME's own
        // volume / brightness pop-up alone (to tell whether a crash comes from this hook).
        const osd = Main.osdWindowManager;
        this._osd = osd;
        const hookOff = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_config_dir(), 'mk-workstation', 'no-osd-hook'])).query_exists(null);
        if (hookOff)
            console.warn('mk-shell-engine: island: OSD hook disabled by ~/.config/mk-workstation/no-osd-hook');
        else
            this._hookOsd(osd);
        this._watchPowerProfile();
        this._watchCharging();
        Main.panel._mkIsland = this;
    }

    // GNOME calls these on every brightness / volume step. GNOME 49+ passes show(icon, label,
    // {monitor: {level, maxLevel}}) and showAll(icon, label, level, maxLevel); before that it was
    // show(monitor, icon, label, level, maxLevel). Reading the new call the old way put the levels
    // object in the label, and St aborts the whole shell on that: every brightness step was a log-out.
    _hookOsd(osd) {
        const take = (gicon, label, level, maxLevel) => {
            // (never throws into the caller; a level that isn't a finite number shows no bar)
            try {
                const max = Number.isFinite(maxLevel) && maxLevel > 0 ? maxLevel : 1;
                const fraction = Number.isFinite(level) && level >= 0 ? level / max : -1;
                this._queueOsd({gicon: gicon instanceof GObject.Object ? gicon : null, text: label, level: fraction,
                    over: max > 1 && level > 1});
            } catch (e) {
                console.warn(`mk-shell-engine: island: ${e.message}`);
            }
        };
        this._hooks = {
            show: (first, ...rest) => {
                if (typeof first === 'number') {
                    take(...rest);                   // (GNOME 48)
                    return;
                }
                const [label, levels] = rest;
                const {level, maxLevel} = (levels && Object.values(levels).find(Boolean)) ?? {};
                take(first, label, level, maxLevel);
            },
            showAll: (icon, label, level, maxLevel) => take(icon, label, level, maxLevel),
        };
        for (const [name, hook] of Object.entries(this._hooks)) {
            if (typeof osd[name] === 'function')
                osd[name] = hook;                    // (an own property over the class's method: _unhookOsd deletes it)
        }
    }

    _unhookOsd() {
        for (const [name, hook] of Object.entries(this._hooks ?? {})) {
            if (Object.hasOwn(this._osd, name) && this._osd[name] === hook)
                delete this._osd[name];
        }
        this._hooks = null;
    }

    // Coalesced: a held brightness key or a dragged slider calls this dozens of times a second.
    // At most one repaint per 40 ms; the last value always lands.
    _queueOsd(args) {
        this._osdArgs = args;
        if (this._osdTimer)
            return;
        this._osdTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            this._osdTimer = 0;
            try {
                if (this.actor && this._osdArgs)
                    this.show(this._osdArgs);
            } catch (e) {
                console.warn(`mk-shell-engine: island: ${e.stack ?? e.message}`);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    // where the clock's capsule is: the island grows out of it
    _anchor() {
        const box = Main.panel._centerBox;
        const r = rect(box);
        if (!r) {                     // (the bar isn't laid out on the stage: the top middle of the screen)
            const m = Main.layoutManager.primaryMonitor;
            return {x: Math.round(m.x + m.width / 2), y: m.y, w: 80, h: Math.max(24, Main.panel.height)};
        }
        const {x, y, width: w, height: h} = r;
        return {x: Math.round(x + w / 2), y: Math.round(y), w: Math.max(80, Math.round(w)), h: Math.max(24, Math.round(h))};
    }

    show({icon = null, gicon = null, text = '', level = -1, over = false} = {}) {
        if (Main.sessionMode.isLocked || !this.actor)
            return;
        // (only ever a string: anything else as a label's text aborts GNOME Shell, not just this call)
        text = typeof text === 'string' ? text : '';
        // (no icon this time: none shown, rather than the last event's left behind)
        if (gicon)
            this._icon.gicon = gicon;
        else if (icon)
            this._icon.icon_name = icon;
        this._icon.visible = Boolean(gicon || icon);
        this._label.text = text;
        this._label.visible = text !== '';
        this._track.visible = level >= 0;
        (over ? this.actor.add_style_class_name : this.actor.remove_style_class_name).call(this.actor, 'mk-island-over');

        const a = this._anchor();
        // (as wide as the line needs, within the screen)
        const [, natural] = this._label.get_preferred_width(-1);
        const monitor = Main.layoutManager.primaryMonitor;
        const room = monitor ? monitor.width - 80 : MAX_WIDTH;
        const width = Math.round(Math.min(Math.max(a.w, WIDTH, natural + (level >= 0 ? 150 : 64)), MAX_WIDTH, room));
        const hold = Math.max(HOLD_MS, Math.min(6000, 1000 + text.length * READ_MS_PER_CHAR));
        const opening = !this._open;
        this._open = true;
        if (opening) {
            this._dimClock(true);
            // from the clock's own size, exactly where it is
            this.actor.remove_all_transitions();
            this._content.remove_all_transitions();
            this.actor.set({x: a.x - a.w / 2, y: a.y, width: a.w, height: a.h, opacity: 0, visible: true});
            this._content.opacity = 0;
        }
        this.actor.ease({x: a.x - width / 2, width, opacity: 255, duration: opening ? OPEN_MS : 160,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._content.ease({opacity: 255, delay: opening ? 90 : 0, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        if (level >= 0) {
            this._level = Math.min(1, level);
            this._paintLevel(!opening);
        }
        if (this._holdId)
            GLib.source_remove(this._holdId);
        this._holdId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, hold, () => {
            this._holdId = 0;
            this._close();
            return GLib.SOURCE_REMOVE;
        });
    }

    _paintLevel(glide) {
        if (!this.actor)
            return;
        const width = Math.round(this._level * Math.max(0, this._track.width));
        this._fill.remove_transition('width');
        if (glide)
            this._fill.ease({width, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        else
            this._fill.width = width;
    }

    // the idle clock (and what's playing beside it) steps aside while the island is out, so no text shows through
    _dimClock(away) {
        try {
            for (const part of [Main.panel.statusArea.dateMenu?.container, Main.panel._mkNowPlaying?.actor]) {
                if (!part?.get_stage())
                    continue;
                part.remove_transition('opacity');
                part.ease({opacity: away ? 0 : 255, duration: away ? 80 : 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }
        } catch (e) {
            console.warn(`mk-shell-engine: island: clock: ${e.message}`);
        }
    }

    _close() {
        if (!this._open)
            return;
        this._open = false;
        this._dimClock(false);
        const a = this._anchor();
        this._content.ease({opacity: 0, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this.actor.ease({x: a.x - a.w / 2, width: a.w, opacity: 0, duration: CLOSE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onStopped: done => {
                if (done && !this._open && this.actor) {
                    this.actor.hide();
                }
            }});
    }

    // power-profiles-daemon: the island says when the profile changes (from anywhere)
    _watchPowerProfile() {
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null, 'net.hadess.PowerProfiles',
            '/net/hadess/PowerProfiles', 'net.hadess.PowerProfiles', null, (_o, res) => {
                try {
                    this._ppd = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;                          // (no power profiles on this machine)
                }
                if (!this.actor) {
                    this._ppd = null;
                    return;
                }
                this._profile = this._ppd.get_cached_property('ActiveProfile')?.unpack();
                this._ppdId = this._ppd.connect('g-properties-changed', () => {
                    const now = this._ppd.get_cached_property('ActiveProfile')?.unpack();
                    if (!now || now === this._profile)
                        return;
                    this._profile = now;
                    const [icon, text] = PROFILES[now] ?? ['power-profile-balanced-symbolic', now];
                    this.show({icon, text});
                });
            });
    }

    // UPower: plugging in / unplugging says so (a notice, not a poll)
    _watchCharging() {
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null, 'org.freedesktop.UPower',
            '/org/freedesktop/UPower/devices/DisplayDevice', 'org.freedesktop.UPower.Device', null, (_o, res) => {
                let proxy;
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;                          // (no UPower)
                }
                if (!this.actor) {
                    return;                          // (stopped while connecting)
                }
                this._upower = proxy;
                const charging = state => state === 1 || state === 5;     // charging, pending charge
                const state = () => this._upower.get_cached_property('State')?.unpack();
                this._charging = charging(state());
                this._upowerId = proxy.connect('g-properties-changed', () => {
                    if (!this.actor)
                        return;
                    const now = charging(state());
                    if (now === this._charging)
                        return;
                    this._charging = now;
                    const pct = Math.round(this._upower.get_cached_property('Percentage')?.unpack() ?? 0);
                    this.show({icon: now ? 'battery-full-charging-symbolic' : 'battery-good-symbolic',
                        text: now ? `Charging · ${pct}%` : `On battery · ${pct}%`});
                });
            });
    }

    destroy() {
        try {
            for (const part of [Main.panel.statusArea.dateMenu?.container, Main.panel._mkNowPlaying?.actor]) {
                part?.remove_transition('opacity');
                part?.set_opacity(255);
            }
        } catch (_e) { /* the bar is already gone */ }
        if (this._osdTimer)
            GLib.source_remove(this._osdTimer);
        this._osdTimer = 0;
        this._osdArgs = null;
        if (this._holdId)
            GLib.source_remove(this._holdId);
        this._holdId = 0;
        this._unhookOsd();
        if (this._ppdId)
            this._ppd.disconnect(this._ppdId);
        this._ppd = null;
        if (this._upowerId)
            this._upower.disconnect(this._upowerId);
        this._upower = null;
        if (Main.panel._mkIsland === this)
            delete Main.panel._mkIsland;
        Main.layoutManager.removeChrome(this.actor);
        this.actor.destroy();
        this.actor = null;
    }
}
