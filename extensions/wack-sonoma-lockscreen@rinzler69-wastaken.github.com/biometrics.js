// MK: one quiet line under the password field, only for what this computer can really do:
// a fingerprint reader with one of your fingers enrolled (fprintd says so), or face unlock set
// up (scripts/setup-face-auth.sh installs its engine's socket). Without either there's no line,
// so a laptop with no reader never asks for a finger. It only informs: signing in is GDM's.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const FPRINT = 'net.reactivated.Fprint';
const FACE_SOCKET = '/run/mk-face.sock';
const TEXT = {
    'finger': ['auth-fingerprint-symbolic', 'Touch the fingerprint reader'],
    'face': ['camera-web-symbolic', 'Look at the camera'],
    'face+finger': ['auth-fingerprint-symbolic', 'Look at the camera or touch the reader'],
};

function call(path, iface, method, args, type, cancel) {
    return new Promise((resolve, reject) => {
        Gio.DBus.system.call(FPRINT, path, iface, method, args, new GLib.VariantType(type),
            Gio.DBusCallFlags.NONE, 5000, cancel, (bus, res) => {
                try {
                    resolve(bus.call_finish(res).deepUnpack()[0]);
                } catch (e) {
                    reject(e);
                }
            });
    });
}

// a reader, a finger of yours in it, and GDM allowed to use it
async function finger(cancel) {
    try {
        const schema = Gio.SettingsSchemaSource.get_default().lookup('org.gnome.login-screen', true);
        if (schema && !new Gio.Settings({settings_schema: schema}).get_boolean('enable-fingerprint-authentication'))
            return false;
        const device = await call(`/${FPRINT.replaceAll('.', '/')}/Manager`, `${FPRINT}.Manager`, 'GetDefaultDevice',
            null, '(o)', cancel);
        const fingers = await call(device, `${FPRINT}.Device`, 'ListEnrolledFingers',
            new GLib.Variant('(s)', [GLib.get_user_name()]), '(as)', cancel);
        return fingers.length > 0;
    } catch {
        return false;                                    // (no reader, no fprintd, nothing enrolled)
    }
}

export class BiometricLine {
    constructor() {
        this._cancel = new Gio.Cancellable();
        this._kind = '';
        this.ready = this._detect();
    }

    async _detect() {
        const face = GLib.file_test(FACE_SOCKET, GLib.FileTest.EXISTS);
        const reader = await finger(this._cancel);
        if (this._cancel.is_cancelled())
            return;
        this._kind = [face && 'face', reader && 'finger'].filter(Boolean).join('+');
        this._show();
    }

    // under PROMPT's password field (GNOME makes a new prompt each time it's needed)
    attach(prompt) {
        this._prompt = prompt ?? null;
        this._show();
    }

    _show() {
        const prompt = this._prompt;
        if (this.actor && (!this._kind || this.actor.get_parent() !== prompt))
            this.actor.destroy();
        if (this.actor || !prompt || !this._kind)
            return;
        const [icon, text] = TEXT[this._kind];
        this.actor = new St.BoxLayout({style_class: 'wack-biometric-line', x_align: Clutter.ActorAlign.CENTER,
            reactive: false});
        this.actor.add_child(new St.Icon({icon_name: icon, icon_size: 14, y_align: Clutter.ActorAlign.CENTER}));
        this.actor.add_child(new St.Label({text, y_align: Clutter.ActorAlign.CENTER}));
        this.actor.connect('destroy', () => (this.actor = null));
        prompt.add_child(this.actor);
    }

    destroy() {
        this._cancel.cancel();
        this._prompt = null;
        this.actor?.destroy();
    }
}
