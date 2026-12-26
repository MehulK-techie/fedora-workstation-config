// MK Shell Engine: 3 and 4 fingers on the touchpad (MK Settings › Touchpad Gestures).
//
// Mutter hands every touchpad gesture to the stage, where GNOME's own two swipes (the Overview up and down,
// the desktops left and right) listen. This module looks at each gesture first, on its way in: one that's
// set to something GNOME does itself is passed on untouched and stays 1:1 under the fingers; any other is
// kept from GNOME and does what you chose. Nothing of GNOME's is changed: with the listener gone, as the
// module stops, its own gestures are simply back.
//
// It acts on the ordinary desktop only. In the Overview swipes stay GNOME's (desktops, app grid, back down),
// and while Touchpad Gesture Customization runs, this module leaves every gesture to it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import { WindowSwitcherPopup } from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { TOUCHPAD_GESTURES, isActive, watch } from './conflicts.js';
import { FINGERS, KEYS, Travel, isNative, key, kind, shortcut, wanted } from './gestureRules.js';
import { command } from './islandActions.js';
import { brightness, nudge, volume } from './levels.js';
import { clipboard, runLine } from './quickActions.js';
import { held, unmaximize } from './tiling.js';

const {BEGIN, UPDATE, END} = Clutter.TouchpadGesturePhase;
const AGAIN = 250;           // ms between two "once" actions: a bounce of the fingers isn't a second swipe
const LOST = 8000;           // ms without a movement before an open window switcher goes (its last event never came)
const STEPS = {volumeUp: [volume, 1], volumeDown: [volume, -1], brightnessUp: [brightness, 1], brightnessDown: [brightness, -1]};
const MODIFIERS = {Control: Clutter.KEY_Control_L, Alt: Clutter.KEY_Alt_L, Shift: Clutter.KEY_Shift_L,
    Super: Clutter.KEY_Super_L, Meta: Clutter.KEY_Meta_L};

export class Gestures extends Module {
    // PARTS: {showDesktop(), island()} of other modules, which may be off
    constructor(settings, parts) {
        super('touchpad gestures');
        this._settings = settings;
        this._parts = parts;
        this._touchpad = new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.touchpad'});
        this._now = null;            // the gesture under way
        this._last = 0;
        this.connect(global.stage, 'captured-event::touchpad', (_stage, event) => this._onEvent(event));
        const look = () => {
            this.standsAside = isActive(TOUCHPAD_GESTURES);
        };
        look();
        this.onDestroy(watch(look));
        this.onDestroy(() => this._drop());
        Main.panel._mkGestures = this;           // (the shortcuts list asks)
        this.onDestroy(() => {
            delete Main.panel._mkGestures;
        });
    }

    _onEvent(event) {
        const type = event.type();
        const pinch = type === Clutter.EventType.TOUCHPAD_PINCH;
        if (this.standsAside || (!pinch && type !== Clutter.EventType.TOUCHPAD_SWIPE))
            return Clutter.EVENT_PROPAGATE;
        const phase = event.get_gesture_phase();
        if (phase === BEGIN) {
            this._drop();
            const fingers = event.get_touchpad_gesture_finger_count();
            if (FINGERS.includes(fingers) && Main.actionMode === Shell.ActionMode.NORMAL)
                this._now = {fingers, pinch, travel: new Travel(this._settings.get_double('gesture-sensitivity'))};
            return Clutter.EVENT_PROPAGATE;      // (GNOME starts afresh on every one too)
        }
        const now = this._now;
        if (!now || now.pinch !== pinch)
            return Clutter.EVENT_PROPAGATE;
        if (phase === UPDATE) {
            const found = pinch ? now.travel.pinch(event.get_gesture_pinch_scale())
                : now.travel.swipe(...event.get_gesture_motion_delta_unaccelerated());
            if (found)
                this._decide(now, found);
            if (this._now === now && now.act)
                now.act.move();
        } else {
            this._now = null;
            now.act?.end(phase === END);
        }
        return now.act ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
    }

    // The direction is clear: is it GNOME's, or ours?
    _decide(now, direction) {
        const s = this._settings;
        const natural = {horizontal: s.get_boolean('gesture-natural-horizontal'), vertical: s.get_boolean('gesture-natural-vertical')};
        const action = d => s.get_string(key(now.fingers, wanted(d, natural)));
        const ltr = Clutter.get_default_text_direction() !== Clutter.TextDirection.RTL;
        const chosen = action(direction);
        if (!now.pinch && ltr && isNative(direction, action, this._touchpad.get_boolean('natural-scroll'))) {
            this._now = null;                    // GNOME's, from here to the end
            return;
        }
        now.act = {none: () => ({move() {}, end() {}}), once: () => this._once(chosen, now.travel),
            step: () => this._step(chosen, now.travel), switch: () => this._switch(now.travel, direction)}[kind(chosen)]();
    }

    // ----- the three ways an action follows the fingers
    _once(action, travel) {
        let done = false;
        const go = () => {
            done = true;
            const at = GLib.get_monotonic_time() / 1000;
            if (at - this._last < AGAIN)
                return;
            this._last = at;
            // (out of the event first: some of these open something that takes the input)
            this.idle(() => this.run(action), GLib.PRIORITY_DEFAULT);
        };
        return {
            move: () => !done && travel.far && go(),
            end: finished => finished && !done && travel.nearly && go(),
        };
    }

    _step(action, travel) {
        const [level, sign] = STEPS[action];
        let given = 0;
        return {
            move: () => {
                const steps = travel.steps;      // (back towards the start turns it back)
                if (steps !== given)
                    nudge(level, sign * (steps - given));
                given = steps;
            },
            end() {},
        };
    }

    // GNOME's own Alt+Tab card, the same distance per window however many there are
    _switch(travel, direction) {
        const popup = new WindowSwitcherPopup();
        const count = popup._items?.length ?? 0;
        const back = direction === 'left' || direction === 'up' || direction === 'in';
        // (without a key held GNOME's switcher goes by itself after a moment: here the fingers decide)
        popup._resetNoModsTimeout = () => {};
        if (!count || !popup.show(back, 'switch-windows', 0)) {
            popup.destroy();
            return {move() {}, end() {}};
        }
        const first = popup._selectedIndex;
        let given = 0, open = true, safety = 0;
        const wait = () => {
            this.clearSource(safety);
            safety = this.timeout(LOST, () => {
                safety = 0;
                open && popup.fadeAndDestroy();
            });
        };
        // (it holds the input now, so the rest of the gesture arrives there, not on the stage)
        popup.connect('captured-event::touchpad', (_popup, event) => this.guard(() => this._onEvent(event), 'switcher', Clutter.EVENT_STOP));
        popup.connect('destroy', () => {
            open = false;
            safety = this.clearSource(safety);
            this._popup = null;
        });
        this._popup = popup;
        wait();
        return {
            move: () => {
                if (!open || travel.windows === given)
                    return;
                given = travel.windows;
                const n = popup._items.length;
                popup._select((((first + (back ? -given : given)) % n) + n) % n);
                popup._showImmediately();
                wait();
            },
            end: finished => {
                if (!open)
                    return;
                if (finished && popup._items.length)
                    popup._finish(global.get_current_time());
                else
                    popup.fadeAndDestroy();
            },
        };
    }

    // a gesture that ended without telling us
    _drop() {
        const act = this._now?.act;
        this._now = null;
        act?.end(false);
        this._popup?.destroy();
    }

    // ----- what they do
    run(action) {
        const win = global.display.focus_window;
        const own = command(action);
        if (own)
            return runLine(own.line, own.name);
        if (action.startsWith(KEYS))
            return this._press(action.slice(KEYS.length));
        switch (action) {
        case 'overview': return Main.overview.toggle();
        case 'appGrid': return Main.overview.showApps();
        case 'showDesktop': return this._parts.showDesktop?.();
        case 'workspaceLeft': return this._goTo(Meta.MotionDirection.LEFT);
        case 'workspaceRight': return this._goTo(Meta.MotionDirection.RIGHT);
        case 'island': return this._parts.island?.();
        case 'maximize':
            if (win && held(win))
                return unmaximize(win);
            return win?.can_maximize() ? win.maximize() : undefined;
        case 'minimize': return win?.can_minimize() ? win.minimize() : undefined;
        case 'close': return win?.can_close() ? win.delete(global.get_current_time()) : undefined;
        case 'back': return this._press('<Alt>Left');
        case 'forward': return this._press('<Alt>Right');
        case 'playPause': return Main.panel._mkMediaSource?.control('PlayPause');
        case 'clipboard': return clipboard()?.open();
        default: return undefined;
        }
    }

    _goTo(direction) {
        const here = global.workspace_manager.get_active_workspace(), there = here.get_neighbor(direction);
        if (there && there !== here)
            Main.wm.actionMoveWorkspace(there);
    }

    // A shortcut, typed by the shell itself (a virtual keyboard of its own: no extra rights, no helper)
    _press(text) {
        const keys = shortcut(text), value = keys && (Clutter[`KEY_${keys.key}`] ?? Clutter[`KEY_${keys.key.toLowerCase()}`]);
        if (!value) {
            this.log(`not a shortcut: ${text}`);
            return;
        }
        const seat = (global.stage.get_context?.().get_backend() ?? Clutter.get_default_backend()).get_default_seat();   // (GNOME 51)
        this._keyboard ??= seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const all = [...keys.modifiers.map(m => MODIFIERS[m]), value];
        const at = GLib.get_monotonic_time();
        for (const k of all)
            this._keyboard.notify_keyval(at, k, Clutter.KeyState.PRESSED);
        for (const k of all.reverse())
            this._keyboard.notify_keyval(at, k, Clutter.KeyState.RELEASED);
    }

    destroy() {
        super.destroy();
        this._keyboard = null;
    }
}
