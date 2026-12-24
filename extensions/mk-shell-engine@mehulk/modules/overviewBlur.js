// MK Shell Engine: the Overview over your wallpaper, blurred and a little darker, instead of GNOME's
// flat grey. The blur is a picture, not an effect: the wallpaper is read once at a small size (off the
// main thread), blurred once in memory (softBlur.js, a few milliseconds while the shell is idle) and
// kept. Opening the Overview only stretches that small picture over each monitor, so the graphics card
// has no blur to work out in any frame, however many windows are moving above it.
//
// It's made again only when the wallpaper changes (or light / dark picks the other one), placed again
// when the monitors change, and handed to the graphics card again when the card loses its memory (waking
// from sleep with an NVIDIA card), so it never comes back black.
//
// A wallpaper that can't be read as one picture (GNOME's timed slideshows are XML) falls back to GNOME's
// own background under its GPU blur. Stands aside while Blur my Shell is on.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { BLUR_MY_SHELL, isActive, watch } from './conflicts.js';
import { gateEffect } from './geometry.js';
import { cover, softBlur } from './softBlur.js';

const SMALL = 256;                                // px: the longer side the wallpaper is read at
const SOFT = 3, BRIGHTNESS = 0.7;                 // blur radius at that size (about 30 px on a 2560 px monitor)
const RADIUS = 32;                                // the fallback's

export class OverviewBlur extends Module {
    constructor() {
        super('overview blur');
        this._panes = [];
        this._picture = null;                     // {uri, bytes, w, h}: the wallpaper, blurred
        this._serial = 0;
        this._background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        for (const key of ['picture-uri', 'picture-uri-dark', 'picture-options'])
            this.connect(this._background, `changed::${key}`, () => this._soon());
        this.connect(this._interface, 'changed::color-scheme', () => this._soon());
        this.connect(Main.layoutManager, 'monitors-changed', () => this._place());
        this.connect(St.ThemeContext.get_for_stage(global.stage), 'notify::scale-factor', () => this._place());
        if (GObject.signal_lookup('gl-video-memory-purged', global.display.constructor.$gtype))
            this.connect(global.display, 'gl-video-memory-purged', () => this._place());
        this.onDestroy(watch(() => {
            if (this.alive && isActive(BLUR_MY_SHELL) === this._panes.length > 0)
                this._place();
        }));
        this.onDestroy(() => {
            this._cancel?.cancel();
            this._clear();
        });
        this._place();                            // (GNOME's own, until the picture is ready)
        this._read();
    }

    // light and dark are two keys, often set together: read the picture once they've settled
    // (after the change itself: loading it, and its cross-fade)
    _soon() {
        this._soonId = this.clearSource(this._soonId);
        this._soonId = this.timeout(700, () => {
            this._soonId = 0;
            this._read();
        });
    }

    _uri() {
        if (this._background.get_string('picture-options') === 'none')
            return '';
        const dark = this._interface.get_string('color-scheme') === 'prefer-dark';
        return this._background.get_string(dark ? 'picture-uri-dark' : 'picture-uri') || this._background.get_string('picture-uri');
    }

    _read() {
        const uri = this._uri();
        if (uri && uri === this._picture?.uri)
            return;
        this._cancel?.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        const serial = ++this._serial;
        const current = () => this.alive && serial === this._serial;
        const failed = e => {
            if (!current())
                return;
            if (e)
                this.log(`${uri}: ${e.message}: using GNOME's own blur`);
            this._picture = null;
            this._place();
        };
        if (!uri || uri.endsWith('.xml')) {
            failed();
            return;
        }
        Gio.File.new_for_uri(uri).read_async(GLib.PRIORITY_LOW, cancel, (file, opened) => {
            let stream;
            try {
                stream = file.read_finish(opened);
            } catch (e) {
                failed(e);
                return;
            }
            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, SMALL, SMALL, true, cancel, (_s, read) => {
                let pixbuf = null;
                try {
                    pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(read);
                } catch (e) {
                    failed(e);
                }
                stream.close_async(GLib.PRIORITY_LOW, null, null);
                if (!pixbuf || !current())
                    return;
                this.idle(() => {
                    if (!current())
                        return;
                    const [w, h] = [pixbuf.get_width(), pixbuf.get_height()];
                    const soft = softBlur(pixbuf.read_pixel_bytes().toArray(), w, h, pixbuf.get_n_channels(),
                        pixbuf.get_rowstride(), SOFT, BRIGHTNESS);
                    this._picture = {uri, bytes: new GLib.Bytes(soft), w, h};
                    this._place();
                }, GLib.PRIORITY_LOW);
            });
        });
    }

    _clear() {
        for (const {pane, manager, gate} of this._panes) {
            this.guard(() => {
                gate?.release();
                manager?.destroy();
                pane.destroy();
            }, 'clear');
        }
        this._panes = [];
    }

    _place() {
        this._clear();
        if (isActive(BLUR_MY_SHELL))
            return;
        const content = this._picture && this.guard(() => this._upload(), 'picture', null);
        Main.layoutManager.monitors.forEach((monitor, monitorIndex) => this.guard(() => {
            const pane = new St.Widget({name: 'mk-overview-blur', reactive: false, can_focus: false, clip_to_allocation: true,
                layout_manager: new Clutter.FixedLayout(), x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
            const made = content ? this._still(pane, monitor, content) : this._live(pane, monitorIndex);
            Main.layoutManager.overviewGroup.insert_child_at_index(pane, 0);
            this._panes.push({pane, ...made});
        }, `monitor ${monitorIndex}`));
    }

    _upload() {
        const {bytes, w, h} = this._picture;
        const content = St.ImageContent.new_with_preferred_size(w, h);
        content.set_bytes(global.stage.context.get_backend().get_cogl_context(), bytes, Cogl.PixelFormat.RGB_888, w, h, w * 3);
        return content;
    }

    _still(pane, monitor, content) {
        const {w, h} = this._picture;
        pane.add_child(new Clutter.Actor({name: 'mk-overview-still', content, ...cover(w, h, monitor.width, monitor.height)}));
        return {};
    }

    _live(pane, monitorIndex) {
        const {scale_factor: scale} = St.ThemeContext.get_for_stage(global.stage);
        const blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, radius: RADIUS * scale, brightness: BRIGHTNESS, enabled: false});
        pane.add_effect_with_name('mk-overview-blur', blur);
        const manager = new Background.BackgroundManager({container: pane, monitorIndex, controlPosition: false});
        return {manager, gate: gateEffect(pane, blur)};
    }
}
