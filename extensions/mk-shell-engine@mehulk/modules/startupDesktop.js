// MK Shell Engine: log in to the desktop, not to the Activities Overview. GNOME opens the Overview
// right after the startup animation; this closes it once, at session start, so the wallpaper and your
// windows are what you see. Super, the hot corner and gestures work normally afterwards.
//
// Only acts at a login, and only once: while the shell is starting, or in its first 20 s (extensions
// often finish loading just after GNOME has, and the Overview stayed open then). Enabling the engine
// later in a running session never touches the Overview, nor does anything after your first key or click.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';

const LOGIN_S = 20;
let done = false;                        // (once per login: the engine's parts restart, this doesn't)

// how long this GNOME Shell has been running
function shellAge() {
    try {
        const stat = new TextDecoder().decode(GLib.file_get_contents('/proc/self/stat')[1]);
        const started = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]) / 100;     // (clock ticks: 100 a second)
        const up = Number(new TextDecoder().decode(GLib.file_get_contents('/proc/uptime')[1]).split(' ')[0]);
        return up - started;
    } catch {
        return Infinity;
    }
}

export class StartupDesktop extends Module {
    constructor() {
        super('startup desktop');
        if (done)
            return;
        done = true;
        if (Main.layoutManager._startingUp)
            this.connect(Main.layoutManager, 'startup-complete', () => this._settle());
        else if (shellAge() < LOGIN_S && Main.overview.visible)
            this._settle();
    }

    // after the startup animation has finished; again if the Overview was still busy arriving
    _settle() {
        let used = false, tries = 6;
        const watch = this.connect(global.stage, 'captured-event', (_s, event) => {
            if ([Clutter.EventType.KEY_PRESS, Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN].includes(event.type()))
                used = true;             // (you're already using it: yours to close)
            return Clutter.EVENT_PROPAGATE;
        });
        this.timeout(700, () => {
            if (!used && Main.overview.visible && tries-- > 0) {
                Main.overview.hide();
                return true;
            }
            this.disconnect(global.stage, watch);
            return false;
        });
    }
}
