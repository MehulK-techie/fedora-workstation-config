// MK Shell Engine: Quick Settings' brightness slider follows the panel's real brightness. GNOME's
// brightness manager (49 and later) notices a change made outside the shell (`mk legion brightness`,
// brightnessctl, the firmware) but moves only that monitor's own scale: the slider you see stays
// where it was, and the next key press jumps from there. This moves it along. It never writes to
// the backlight, polls nothing, and does nothing where there's no backlight.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';

export class BrightnessSync extends Module {
    constructor() {
        super('brightness');
        this._manager = Main.brightnessManager;
        if (!this._manager?.scales)
            return;                                  // (GNOME 48: its slider reads gsd-power, which follows)
        this._watched = new Set();
        this.connect(this._manager, 'changed', () => this._watch());      // (monitors came or went)
        this._watch();
    }

    _watch() {
        for (const scale of this._manager.scales) {
            if (this._watched.has(scale))
                continue;
            this._watched.add(scale);
            this.connect(scale, 'destroy', () => this._watched.delete(scale));
            this.connect(scale, 'backlights-changed', () => this._follow());
        }
    }

    _follow() {
        const manager = this._manager, scales = [...manager.scales], main = manager.globalScale;
        // (dimmed for idle, or driven by the light sensor: the panel isn't at the slider's value on purpose)
        if (!main || !scales.length || manager._dimmingEnabled || manager._abTarget >= 0)
            return;
        const value = Math.max(...scales.map(s => s.value));
        if (!Number.isFinite(value) || Math.abs(value - main.value) < 0.004)
            return;
        // (inhibited: only the slider moves; the backlight isn't written back)
        const was = manager._inhibitUpdates;
        manager._inhibitUpdates = true;
        try {
            main.value = value;
        } finally {
            manager._inhibitUpdates = was;
        }
    }
}
