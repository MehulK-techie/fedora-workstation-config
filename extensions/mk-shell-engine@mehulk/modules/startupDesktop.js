// MK Shell Engine: log in to the desktop, not to the Activities Overview. GNOME opens the Overview
// right after the startup animation; this closes it once, at session start, so the wallpaper and your
// windows are what you see. Super, the hot corner and gestures work normally afterwards.
//
// Only acts if the shell is still starting when the engine starts (a login), and only once: enabling the
// engine later in a running session never touches the Overview.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';

export class StartupDesktop extends Module {
    constructor() {
        super('startup desktop');
        if (!Main.layoutManager._startingUp)
            return;
        const close = () => {
            if (!this.alive)
                return;
            // after the startup animation has finished and settled
            this.timeout(700, () => {
                if (!this.alive)
                    return GLib.SOURCE_REMOVE;
                try {
                    if (Main.overview.visible)
                        Main.overview.hide();
                } catch (e) {
                    console.warn(`mk-shell-engine: startup desktop: ${e.stack ?? e.message}`);
                }
                return GLib.SOURCE_REMOVE;
            });
        };
        this.connect(Main.layoutManager, 'startup-complete', close);
    }
}
