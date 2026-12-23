// MK Shell Engine: volume and brightness as plain 0..1 levels, for the control card's dial and for the
// scroll wheel over the centre capsule. Both are read back from the system each time, never remembered.
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';
import { stepped } from './dialMath.js';

export const NOTCH = 0.05;

export const volume = {
    stream: () => getMixerControl().get_default_sink() ?? null,
    get() {
        const s = this.stream();
        return s ? Math.min(1, s.volume / getMixerControl().get_vol_max_norm()) : null;
    },
    get muted() {
        return this.stream()?.is_muted ?? false;
    },
    set(level) {
        const s = this.stream();
        if (!s)
            return;
        s.volume = Math.round(level * getMixerControl().get_vol_max_norm());
        if (s.is_muted !== (level <= 0))
            s.change_is_muted(level <= 0);
        s.push_volume();
    },
    toggleMute() {
        const s = this.stream();
        s?.change_is_muted(!s.is_muted);
    },
    icon() {
        const v = this.get();
        return `audio-volume-${this.muted || !v ? 'muted' : v < 0.34 ? 'low' : v < 0.67 ? 'medium' : 'high'}-symbolic`;
    },
};

export const brightness = {
    scale: () => Main.brightnessManager?.globalScale ?? null,
    get() {
        return this.scale()?.value ?? null;
    },
    set(level) {
        const s = this.scale();
        if (s)
            s.value = Math.max(0.01, level);         // (never a black screen)
    },
    icon: () => 'display-brightness-symbolic',
};

// One notch up or down, and the Dynamic Island says where it is now.
export function nudge(level, steps) {
    const now = level.get();
    if (now === null || !steps)
        return;
    const next = stepped(now, steps, NOTCH);
    level.set(next);
    Main.panel._mkIsland?.show({icon: level.icon(), text: '', level: next});
}

// Whole notches out of scroll events: a mouse wheel's clicks as they come, a touchpad's small deltas
// added up. Up (and right) is positive.
export class Notches {
    constructor() {
        this._rest = 0;
    }

    take(event) {
        // (Mutter sends each movement twice, as a delta and as a click: the copy it made up is marked)
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return 0;
        const dir = event.get_scroll_direction();
        if (dir === Clutter.ScrollDirection.SMOOTH) {
            const [dx, dy] = event.get_scroll_delta();
            const delta = (Math.abs(dx) > Math.abs(dy) ? dx : -dy);
            if (delta * this._rest < 0)
                this._rest = 0;                      // (turned round: answer at once)
            this._rest += delta;
            const whole = Math.trunc(this._rest);
            this._rest -= whole;
            return whole;
        }
        return dir === Clutter.ScrollDirection.UP || dir === Clutter.ScrollDirection.RIGHT ? 1 : -1;
    }
}
