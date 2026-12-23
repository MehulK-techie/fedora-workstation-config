// MK Shell Engine: the Overview over your wallpaper, blurred and a little darker, instead of GNOME's
// flat grey. On each monitor a background of GNOME's own kind (the same picture the desktop shows,
// followed as it changes, crossfade and all) sits at the very bottom of the Overview, behind the
// workspaces, under GNOME's GPU blur. The blur is of a still picture, so it's drawn once and kept.
//
// It only exists on the screen while the Overview does: closed, nothing is mapped and the blur is off.
// Built again when the monitors change, and when the graphics card loses its memory (waking from sleep
// with an NVIDIA card), so it never comes back black. Stands aside while Blur my Shell is on.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { BLUR_MY_SHELL, isActive, watch } from './conflicts.js';
import { gateEffect } from './geometry.js';

const RADIUS = 32, BRIGHTNESS = 0.7;

export class OverviewBlur extends Module {
    constructor() {
        super('overview blur');
        this._panes = [];
        this.connect(Main.layoutManager, 'monitors-changed', () => this._rebuild());
        const themeContext = St.ThemeContext.get_for_stage(global.stage);
        this.connect(themeContext, 'notify::scale-factor', () => this._rebuild());
        if (GObject.signal_lookup('gl-video-memory-purged', global.display.constructor.$gtype))
            this.connect(global.display, 'gl-video-memory-purged', () => this._rebuild());
        this.onDestroy(watch(() => {
            if (this.alive && isActive(BLUR_MY_SHELL) === this._panes.length > 0)
                this._rebuild();
        }));
        this.onDestroy(() => this._clear());
        this._rebuild();
    }

    _clear() {
        for (const {pane, manager, gate} of this._panes) {
            this.guard(() => {
                gate.release();
                manager.destroy();
                pane.destroy();
            }, 'clear');
        }
        this._panes = [];
    }

    _rebuild() {
        this._clear();
        if (isActive(BLUR_MY_SHELL))
            return;
        const {scale_factor: scale} = St.ThemeContext.get_for_stage(global.stage);
        Main.layoutManager.monitors.forEach((monitor, monitorIndex) => this.guard(() => {
            const pane = new St.Widget({name: 'mk-overview-blur', reactive: false, can_focus: false, clip_to_allocation: true,
                layout_manager: new Clutter.FixedLayout(), x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
            const blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: RADIUS * scale, brightness: BRIGHTNESS, enabled: false});
            pane.add_effect_with_name('mk-overview-blur', blur);
            const manager = new Background.BackgroundManager({container: pane, monitorIndex, controlPosition: false});
            Main.layoutManager.overviewGroup.insert_child_at_index(pane, 0);
            this._panes.push({pane, manager, gate: gateEffect(pane, blur)});
        }, `monitor ${monitorIndex}`));
    }
}
