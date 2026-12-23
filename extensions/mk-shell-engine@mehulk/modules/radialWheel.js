// MK Shell Engine: the quick-action wheel (Super+O). A ring of eight round glass buttons opens around
// the pointer; a needle turns to the one you point at. Move the pointer, or use the arrows / Tab /
// the scroll wheel to turn it, then click or press Enter. Esc, a click outside, or 8 s without input
// closes it.
//
// Built to be hard to break:
//   - the keyboard and pointer are taken through modal.js (openModal), which releases them on every
//     path out: close(), Esc, an outside click, the failsafe, the module being destroyed
//   - key repeat and a spun scroll wheel are throttled (60 ms / 80 ms), so holding a key or
//     spamming the wheel turns the needle one clean step at a time, never queues animations
//   - the only animations are GPU transforms on two actors (needle rotation_angle_z, ring
//     scale/opacity): 140 ms open, 120 ms per step, EASE_OUT_CUBIC; close cuts them short cleanly
//   - an action runs after the wheel is gone, and a throwing action is logged, not propagated
// `radial-wheel-enabled`: modules.radialWheel in disabled-modules switches it off.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { openModal } from './modal.js';
import { addKey, removeKey } from './keys.js';
import { launchDesktopId } from './launch.js';
import { needleAngle, sectorAt, sectorCentre, stepSector, throttle } from './wheelMath.js';

const RADIUS = 104, BUTTON = 56, OPEN_MS = 140, STEP_MS = 120, KEY_GAP = 60, WHEEL_GAP = 80;

const toggle = (schema, key, on, off) => () => {
    const s = new Gio.Settings({schema_id: schema});
    const next = !s.get_boolean(key);
    s.set_boolean(key, next);
    Main.panel._mkIsland?.show({icon: next ? on[0] : off[0], text: next ? on[1] : off[1]});
};

const ACTIONS = [
    ['Lock', 'system-lock-screen-symbolic', () => Main.screenShield?.lock(true)],
    ['Area snip', 'applets-screenshooter-symbolic', () => Main.screenshotUI?.open()],
    ['Overview', 'view-grid-symbolic', () => Main.overview.toggle()],
    ['Terminal', 'utilities-terminal-symbolic', () => launchDesktopId('org.gnome.Ptyxis.desktop') ||
        launchDesktopId('org.gnome.Console.desktop') || launchDesktopId('org.gnome.Terminal.desktop')],
    ['Files', 'system-file-manager-symbolic', () => launchDesktopId('org.gnome.Nautilus.desktop')],
    ['Settings', 'preferences-system-symbolic', () => launchDesktopId('org.gnome.Settings.desktop')],
    ['Do Not Disturb', 'notifications-disabled-symbolic', () => {
        const s = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        const banners = !s.get_boolean('show-banners');
        s.set_boolean('show-banners', banners);
        Main.panel._mkIsland?.show({icon: banners ? 'preferences-system-notifications-symbolic' : 'notifications-disabled-symbolic',
            text: banners ? 'Notifications on' : 'Do Not Disturb on'});
    }],
    ['Night Light', 'night-light-symbolic', toggle('org.gnome.settings-daemon.plugins.color', 'night-light-enabled',
        ['night-light-symbolic', 'Night Light on'], ['night-light-disabled-symbolic', 'Night Light off'])],
];

export class RadialWheel extends Module {
    constructor(settings) {
        super('radialWheel');
        this._settings = settings;
        this._open = false;
        this._keyOk = throttle(KEY_GAP);
        this._wheelOk = throttle(WHEEL_GAP);
        const modes = Shell.ActionMode.NORMAL;
        addKey('radial-wheel', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, modes, () => {
            try {
                this.toggle();
            } catch (e) {
                this.error(e, 'toggle');
                this.close();                // never leave a grab or an overlay behind
            }
        });
        this.onDestroy(() => {
            removeKey('radial-wheel');
            this.close();
        });
    }

    toggle() {
        if (this._open)
            this.close();
        else
            this.show();
    }

    show() {
        if (!this.alive || this._open || Main.sessionMode.isLocked)
            return;
        const monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        const [px, py] = global.get_pointer();
        const half = RADIUS + BUTTON / 2 + 12;
        // the centre stays on screen: the wheel is nudged in from an edge, never cut off
        const cx = Math.max(monitor.x + half, Math.min(monitor.x + monitor.width - half, px));
        const cy = Math.max(monitor.y + half, Math.min(monitor.y + monitor.height - half, py));
        this._centre = [cx, cy];

        this._root = new St.Widget({reactive: true, x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
            opacity: 0});
        this._ring = new St.Widget({style_class: 'mk-wheel', x: cx - monitor.x - half, y: cy - monitor.y - half,
            width: half * 2, height: half * 2, reactive: false, layout_manager: new Clutter.FixedLayout()});
        this._ring.set_pivot_point(0.5, 0.5);
        this._needle = new St.Widget({style_class: 'mk-wheel-needle', reactive: false, width: 6, height: RADIUS - 20});
        // the needle turns about the ring's centre: its own pivot is its bottom end
        this._needle.set_pivot_point(0.5, 1);
        this._needle.set_position(half - 3, half - (RADIUS - 20));
        this._needle.opacity = 0;
        this._ring.add_child(this._needle);
        this._label = new St.Label({style_class: 'mk-wheel-label', text: '', x_align: Clutter.ActorAlign.CENTER});
        this._buttons = ACTIONS.map(([name, icon], i) => {
            const [dx, dy] = sectorCentre(i, ACTIONS.length, RADIUS);
            const button = new St.Button({style_class: 'mk-wheel-button', reactive: true, can_focus: false,
                x: half + dx - BUTTON / 2, y: half + dy - BUTTON / 2, width: BUTTON, height: BUTTON,
                child: new St.Icon({icon_name: icon, icon_size: 24})});
            button.connect('clicked', () => this._pick(i));
            button.connect('enter-event', () => {
                this._select(i);
                return Clutter.EVENT_PROPAGATE;
            });
            this._ring.add_child(button);
            button._name = name;
            return button;
        });
        this._label.set_position(half - 70, half - 12);
        this._label.set_width(140);
        this._ring.add_child(this._label);
        this._root.add_child(this._ring);
        Main.uiGroup.add_child(this._root);

        this._root.connect('button-press-event', (_a, e) => {
            // (St.Button clicks are gestures now: a press stopped here, on its way up from a
            // button, cancels the click. Only a press on the backdrop itself is ours to stop.)
            if (global.stage.get_event_actor(e) !== this._root)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        this._root.connect('key-press-event', (_a, e) => this._key(e));
        this._root.connect('scroll-event', (_a, e) => this._scroll(e));
        this._root.connect('motion-event', (_a, e) => this._motion(e));

        this._grab = openModal(this._root, () => this.close());
        if (!this._grab) {                           // the keyboard wasn't granted: no wheel, nothing left behind
            this._root.destroy();
            this._root = this._ring = this._needle = this._label = null;
            this._buttons = null;
            return;
        }
        this._open = true;
        this._index = null;
        this._angle = 0;
        this._ring.scale_x = this._ring.scale_y = 0.9;
        this._ring.rotation_angle_z = -18;
        this._root.ease({opacity: 255, duration: OPEN_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        this._ring.ease({scale_x: 1, scale_y: 1, rotation_angle_z: 0, duration: OPEN_MS,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
    }

    _select(index) {
        if (!this._open || index === null || index === this._index)
            return;
        this._index = index;
        for (const [i, b] of this._buttons.entries()) {
            if (i === index)
                b.add_style_pseudo_class('active');
            else
                b.remove_style_pseudo_class('active');
        }
        this._label.text = this._buttons[index]._name;
        this._angle = needleAngle(this._angle, index, ACTIONS.length);
        this._needle.opacity = 255;
        this._needle.ease({rotation_angle_z: this._angle, duration: STEP_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
    }

    _motion(event) {
        if (!this._open)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = event.get_coords();
        const s = sectorAt(x - this._centre[0], y - this._centre[1], ACTIONS.length);
        if (s !== null)
            this._select(s);
        return Clutter.EVENT_PROPAGATE;
    }

    _scroll(event) {
        const dir = event.get_scroll_direction();
        const step = dir === Clutter.ScrollDirection.UP || dir === Clutter.ScrollDirection.LEFT ? -1 :
            dir === Clutter.ScrollDirection.DOWN || dir === Clutter.ScrollDirection.RIGHT ? 1 : 0;
        if (step && this._wheelOk())
            this._select(stepSector(this._index, step, ACTIONS.length));
        return Clutter.EVENT_STOP;
    }

    _key(event) {
        const sym = event.get_key_symbol();
        if (sym === Clutter.KEY_Escape) {
            this.close();
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter || sym === Clutter.KEY_space) {
            if (this._index !== null)
                this._pick(this._index);
            return Clutter.EVENT_STOP;
        }
        const step = [Clutter.KEY_Right, Clutter.KEY_Down, Clutter.KEY_Tab].includes(sym) ? 1 :
            [Clutter.KEY_Left, Clutter.KEY_Up, Clutter.KEY_ISO_Left_Tab].includes(sym) ? -1 : 0;
        if (step && this._keyOk())              // (a held key: one step per KEY_GAP, the rest dropped)
            this._select(stepSector(this._index, step, ACTIONS.length));
        return Clutter.EVENT_STOP;
    }

    _pick(index) {
        const action = ACTIONS[index]?.[2];
        this.close();
        // after the wheel (and its grab) are gone, so the action starts from a clean desktop
        this.idle(() => this.guard(action, ACTIONS[index]?.[0]));
    }

    close() {
        if (!this._open && !this._root)
            return;
        this._open = false;
        const grab = this._grab, root = this._root;
        this._grab = this._root = this._ring = this._needle = this._label = this._buttons = null;
        try {
            grab?.close();
        } finally {
            try {
                if (root) {
                    root.remove_all_transitions();
                    root.destroy();
                }
            } catch (e) {
                this.error(e, 'close');
            }
        }
    }
}
