// MK: what lies between the lock screen's background (still picture or video) and the clock: a
// light scrim, rgba(12, 14, 20), and a vignette, darker towards each screen's corners. Both are
// still: drawn once, never per frame (the vignette at a quarter of its size, scaled up).
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SMALL = 4;

function drawVignette(area) {
    const cr = area.get_context();
    const [w, h] = area.get_surface_size();
    // an ellipse as wide as the screen: nothing in the middle, the strength given at the corners
    cr.translate(w / 2, h / 2);
    cr.scale(w / 2, h / 2);
    const glow = new Cairo.RadialGradient(0, 0, 0.35, 0, 0, Math.SQRT2);
    for (const [at, alpha] of [[0, 0], [0.4, 0.22], [0.75, 0.68], [1, 1]])
        glow.addColorStopRGBA(at, 0, 0, 0, alpha);
    cr.setSource(glow);
    cr.rectangle(-1, -1, 2, 2);
    cr.fill();
    cr.$dispose();
}

export class Backdrop {
    constructor(dialog) {
        this.dialog = dialog;
        this._veil = new St.Widget({style: 'background-color: rgb(12, 14, 20);', reactive: false,
            constraints: new Clutter.BindConstraint({source: dialog, coordinate: Clutter.BindCoordinate.SIZE})});
        this._corners = new Clutter.Actor({reactive: false});
        // over the picture: GNOME's own group, and the still picture WACK puts right above it
        for (const actor of [this._corners, this._veil])
            dialog.insert_child_at_index(actor, 0);
        dialog.connectObject('child-added', () => this._restack(), 'destroy', () => (this.dialog = null), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._build(), this);
        this._build();
        this._restack();
    }

    _restack() {
        const group = this.dialog?._backgroundGroup;
        if (!group || group.get_parent() !== this.dialog)
            return;
        const still = group.get_next_sibling();
        const under = still && still.get_first_child()?.has_style_class_name?.('screen-shield-background') ? still : group;
        if (this._veil.get_previous_sibling() === under)
            return;
        this.dialog.set_child_above_sibling(this._veil, under);
        this.dialog.set_child_above_sibling(this._corners, this._veil);
    }

    _build() {
        this._corners.destroy_all_children();
        for (const m of Main.layoutManager.monitors) {
            const area = new St.DrawingArea({x: m.x, y: m.y, width: Math.ceil(m.width / SMALL),
                height: Math.ceil(m.height / SMALL), scale_x: SMALL, scale_y: SMALL});
            area.connect('repaint', drawVignette);
            this._corners.add_child(area);
        }
    }

    // both 0 to 1
    set(dim, vignette) {
        this._veil.opacity = Math.round(dim * 255);
        this._veil.visible = dim > 0;
        this._corners.opacity = Math.round(vignette * 255);
        this._corners.visible = vignette > 0;
    }

    destroy() {
        this.dialog?.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        if (this.dialog) {                               // (else both went with it)
            this._veil.destroy();
            this._corners.destroy();
        }
        this.dialog = null;
    }
}
