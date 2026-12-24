// MK Shell Engine: the record. A round cover (or plain vinyl without one) that turns only while a song
// plays AND someone can see it: turn(true) / turn(false) is all there is to it.
//   smooth: true   every frame, by Clutter itself (no JavaScript per frame): the big one in the card,
//                  which exists only while the card is open
//   smooth: false  twelve small steps a second: the tiny one in the top bar, where nobody can tell and
//                  a 165 Hz panel would otherwise be redrawn 165 times a second for 18 pixels
import Clutter from 'gi://Clutter';
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import St from 'gi://St';
import { moving } from './motion.js';

const TURN_MS = 6000, STEP_MS = 80, SWAP_MS = 180;

export class Disc {
    // MODULE: its timers and the actor are registered there (base.js)
    constructor(module, size, {smooth = false} = {}) {
        this._module = module;
        this._size = size;
        this._smooth = smooth;
        this.turning = false;
        this.actor = new St.Widget({style_class: 'mk-disc', width: size, height: size, layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        const fill = {x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER};
        this._face = new St.Widget({width: size, height: size, ...fill});
        this._face.set_pivot_point(0.5, 0.5);
        // the cover before this one, fading out behind it while a new one comes in
        this._old = new St.Widget({width: size, height: size, opacity: 0, visible: false, ...fill});
        this.actor.add_child(this._old);
        this.actor.add_child(this._face);
        // the hole in the middle stays still: a dot has no direction anyway, and it keeps its crisp edge
        const spindle = Math.max(4, Math.round(size * 0.13));
        this.actor.add_child(new St.Widget({style_class: 'mk-disc-spindle', width: spindle, height: spindle,
            style: `border-radius: ${spindle}px; border-width: ${size > 40 ? 3 : 1}px;`, ...fill}));
        this._grooves = new St.DrawingArea({width: size, height: size, ...fill});
        this._grooves.connect('repaint', area => this._paintGrooves(area));
        this._face.set_layout_manager(new Clutter.BinLayout());
        this._face.add_child(this._grooves);
        this.setArt('');
        // (Clutter animates only what is on screen: switched on while its card is still opening, it starts here)
        this._face.connect('notify::mapped', () => this._face.mapped && this.turning && this._smooth && this._run());
        this.actor.connect('destroy', () => {
            this._gone = true;
            this._stepId = this._module.clearSource(this._stepId);
        });
    }

    // STYLE: the cover as CSS (background-image: ...), or '' for plain vinyl
    setArt(style) {
        if (this._gone || style === this._art)
            return;
        const first = this._art === undefined;
        this._art = style;
        const before = this._face.style;
        this._face.style = `border-radius: ${this._size}px; background-position: center; ${style || 'background-color: #1a1c22;'}`;
        this._grooves.queue_repaint();
        if (!first)
            this._swap(before);
    }

    // Another cover: it comes in over the last one, settling to size (the turning goes on by itself)
    _swap(before) {
        const face = this._face, old = this._old, mode = Clutter.AnimationMode.EASE_OUT_CUBIC;
        for (const a of [face, old])
            ['opacity', 'scale-x', 'scale-y'].forEach(p => a.remove_transition(p));
        face.set({opacity: 255, scale_x: 1, scale_y: 1});
        old.visible = false;
        if (!moving() || !face.mapped)
            return;
        old.set({style: before, rotation_angle_z: face.rotation_angle_z, opacity: 255, visible: true});
        old.set_pivot_point(0.5, 0.5);
        old.ease({opacity: 0, duration: SWAP_MS, mode, onStopped: done => done && !this._gone && old.hide()});
        face.set({opacity: 0, scale_x: 0.92, scale_y: 0.92});
        face.ease({opacity: 255, scale_x: 1, scale_y: 1, duration: SWAP_MS, mode});
    }

    // Vinyl: fine rings and one lighter wedge, so you can see it turn. A cover shows by itself.
    _paintGrooves(area) {
        const cr = area.get_context(), r = this._size / 2;
        if (!this._art) {
            cr.setLineWidth(1);
            for (let ring = r * 0.36; ring < r - 1; ring += Math.max(2, r * 0.11)) {
                cr.setSourceRGBA(1, 1, 1, 0.09);
                cr.arc(r, r, ring, 0, 2 * Math.PI);
                cr.stroke();
            }
            cr.setLineCap(Cairo.LineCap.ROUND);
            cr.setLineWidth(Math.max(1.5, r * 0.09));
            cr.setSourceRGBA(1, 1, 1, 0.34);
            cr.arc(r, r, r * 0.68, -0.9, -0.35);
            cr.stroke();
        }
        cr.$dispose();
    }

    turn(on) {
        on = Boolean(on) && moving();
        if (this._gone || on === this.turning)
            return;
        this.turning = on;
        const face = this._face;
        if (!on) {
            this._stepId = this._module.clearSource(this._stepId);
            const at = face.rotation_angle_z % 360;
            face.remove_transition('rotation-angle-z');
            face.rotation_angle_z = at;              // (it stops where it is)
        } else if (this._smooth) {
            if (face.mapped)
                this._run();
        } else {
            this._stepId = this._module.timeout(STEP_MS, () => {
                face.rotation_angle_z = (face.rotation_angle_z + 360 * STEP_MS / TURN_MS) % 360;
                return true;
            }, GLib.PRIORITY_LOW);
        }
    }

    _run() {
        const face = this._face, from = face.rotation_angle_z % 360;
        face.remove_transition('rotation-angle-z');
        face.rotation_angle_z = from;
        face.ease({rotation_angle_z: from + 360, duration: TURN_MS, mode: Clutter.AnimationMode.LINEAR, repeatCount: -1});
    }
}
