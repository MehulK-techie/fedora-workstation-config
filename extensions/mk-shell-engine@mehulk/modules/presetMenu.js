// MK Shell Engine: the preset menu, a small pill in the top bar (right side) to switch the whole
// look in one click: MacGlass, HyprMinimal, FedoraClean (presets/*.json). Choosing one runs
// `python3 -m mkcommon.apply preset NAME` as you (no privileges): it records the choice in
// ~/.config/mk-workstation/config.json and writes the preset's settings, which every module
// follows live. MK Control Center's Shell page does the same. config.json "modules.presetMenu":
// false hides the pill.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Module, usable } from './base.js';

export const PRESETS = [
    ['mac-glass', 'MacGlass', 'Floating glass pills, springy dock'],
    ['hypr-minimal', 'HyprMinimal', 'Slim sharp bar, minimal telemetry'],
    ['fedora-clean', 'FedoraClean', 'Native GNOME look, MK polish'],
];

const PresetButton = GObject.registerClass(class MkPresetButton extends PanelMenu.Button {
    constructor() {
        super(0.5, 'Shell preset', false);
        this.add_style_class_name('mk-preset-pill');
        this.add_child(new St.Icon({icon_name: 'applications-graphics-symbolic', style_class: 'system-status-icon'}));
    }

    destroy() {
        // may be called by the module and again by the status area during shutdown
        if (this._gone)
            return;
        this._gone = true;
        try {
            super.destroy();
        } catch (e) {
            console.warn(`mk-shell-engine: preset button: ${e.message}`);
        }
    }
});

export class PresetMenu extends Module {
    constructor(settings) {
        super('preset menu');
        this._settings = settings;
        Main.panel.statusArea['mk-preset']?.destroy();
        this._button = this.own(new PresetButton());
        this._items = new Map();
        const title = new PopupMenu.PopupMenuItem('Shell preset', {reactive: false, style_class: 'mk-preset-title'});
        this._button.menu.addMenuItem(title);
        for (const [id, name, blurb] of PRESETS) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.label.clutter_text.use_markup = false;
            const hint = new St.Label({text: blurb, style_class: 'mk-preset-blurb', x_expand: true,
                x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
            item.add_child(hint);
            this.connect(item, 'activate', () => this._choose(id));
            this._button.menu.addMenuItem(item);
            this._items.set(id, item);
        }
        // (the pill is opt-in, top-bar-tools; presets are always in MK Control Center)
        if (settings.settings_schema.has_key('top-bar-tools') && settings.get_boolean('top-bar-tools'))
            Main.panel.addToStatusArea('mk-preset', this._button, 1, 'right');
        this.connect(settings, 'changed::shell-preset', () => this._sync());
        this._sync();
    }

    _sync() {
        const current = this._settings.get_string('shell-preset');
        for (const [id, item] of this._items) {
            if (usable(item))
                item.setOrnament(id === current ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
        }
    }

    _choose(id) {
        const lib = GLib.build_filenamev([GLib.get_user_data_dir(), 'mk-workstation', 'lib']);
        try {
            const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDERR_PIPE});
            launcher.setenv('PYTHONPATH', lib, true);
            const proc = launcher.spawnv(['python3', '-m', 'mkcommon.apply', 'preset', id]);
            proc.communicate_utf8_async(null, null, (p, res) => {
                if (!this.alive)
                    return;
                try {
                    const [, , stderr] = p.communicate_utf8_finish(res);
                    if (!p.get_successful())
                        throw new Error(stderr?.trim() || 'mkcommon.apply failed');
                    const name = PRESETS.find(([x]) => x === id)?.[1] ?? id;
                    Main.panel._mkIsland?.show({icon: 'applications-graphics-symbolic', text: name});
                } catch (e) {
                    // (no MK library installed yet: at least switch the stylesheet's preset)
                    this.error(e, 'apply');
                    this._settings.set_string('shell-preset', id);
                }
            });
        } catch (e) {
            this.error(e, 'spawn');
            this._settings.set_string('shell-preset', id);
        }
    }
}
