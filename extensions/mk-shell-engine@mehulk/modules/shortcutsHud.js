// MK Shell Engine: the shortcuts list (Super+/, `shortcuts-hud`): every key that works right now, in five
// groups, with the mouse and touchpad ones. Nothing here is written down twice:
//   - the keys come from GNOME's settings each time it opens (its own lists, command shortcuts, MK's
//     extensions, Tiling Assistant), so a key you changed is the key you see
//   - their names come from config/shortcuts.conf, as sync.sh installed it, with your own file over it;
//     a key that file doesn't know shows with GNOME's description of it
//   - the keys inside the island and the clipboard come from those modules (controlCard.js KEYS,
//     clipboardHistory.js HINTS); the touchpad's from the gesture extension's settings
// Two actions on one key are marked. Type to search, Esc closes. A click on a key (or Tab to it, then Enter)
// asks for its new one, in the MK Shortcuts window; Change… opens that window on its own.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { KEYS as CARD_KEYS } from './controlCard.js';
import { readText } from './files.js';
import { addKey, removeKey } from './keys.js';
import { launchCommand } from './launch.js';
import { openModal } from './modal.js';
import { key as swipe, summary } from './gestureRules.js';
import { GROUPS, brief, catalogue, clashes, fold, groupOf, same, shown } from './shortcutRows.js';

const MEDIA = 'org.gnome.settings-daemon.plugins.media-keys';
const SCHEMAS = ['org.gnome.desktop.wm.keybindings', 'org.gnome.shell.keybindings', 'org.gnome.mutter.keybindings',
    'org.gnome.mutter.wayland.keybindings', MEDIA];
const INDICATOR = 'mk-indicator@mehulk';
const OTHERS = [INDICATOR, 'tiling-assistant@leleat-on-github', 'text-extractor@imshaaz21.github.com'];
const TOUCHPAD = 'touchpad-gesture-customization@coooolapps.com';
const SWIPES = [['3 fingers ← →', 'horizontal-swipe-3-fingers-gesture'], ['4 fingers ← →', 'horizontal-swipe-4-fingers-gesture'],
    ['3 fingers ↑ ↓', 'vertical-swipe-3-fingers-gesture'], ['4 fingers ↑ ↓', 'vertical-swipe-4-fingers-gesture'],
    ['3-finger pinch', 'pinch-3-finger-gesture'], ['4-finger pinch', 'pinch-4-finger-gesture']];
const EDITOR = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'show-shortcuts']);
const IDLE = 120;            // s: it's for reading, so it waits longer than other overlays
// which column each group goes in (Essentials and Windows are the long ones)
const COLUMNS = [[0], [1], [2, 3, 4]];

// the names of the keys (MK's own file, then your changes): read off the main thread when the shell starts and
// again when one changes, so opening the list reads nothing
const NAMES = [[GLib.get_user_data_dir(), 'mk-workstation', 'config', 'shortcuts.conf'],
    [GLib.get_user_config_dir(), 'mk-workstation', 'shortcuts.conf']].map(path => GLib.build_filenamev(path));
const texts = NAMES.map(() => '');

function running(uuid) {
    const ext = Main.extensionManager.lookup(uuid);
    return ext?.stateObj && ext.state === 1 ? ext.stateObj : null;       // (1: active)
}

// The bindings in SETTINGS that hold a key: [{id, label, keys, group}]
function held(settings, names) {
    const schema = settings.settings_schema, found = [];
    for (const key of schema.list_keys()) {
        const info = schema.get_key(key);
        if (info.get_value_type().dup_string() !== 'as' || key === 'custom-keybindings')
            continue;
        const keys = settings.get_strv(key).filter(k => same(k));
        const id = `${schema.get_id()} ${key}`, named = names.get(id);
        // (an extension's lists of words aren't keys: only what shortcuts.conf names, or looks like one)
        if (keys.length && (named || keys.every(k => /^(<\w+>)*\w+$/.test(k))))
            found.push({id, label: named?.label || info.get_summary() || key.replaceAll('-', ' '), group: named?.group, order: named?.order, keys});
    }
    return found;
}

export function bindings(engineSettings) {
    const names = catalogue(...texts);
    const source = Gio.SettingsSchemaSource.get_default(), found = [];
    for (const id of SCHEMAS) {
        if (source.lookup(id, true))
            found.push(...held(new Gio.Settings({schema_id: id}), names));
    }
    if (source.lookup(MEDIA, true)) {
        for (const path of new Gio.Settings({schema_id: MEDIA}).get_strv('custom-keybindings')) {
            const own = new Gio.Settings({schema_id: `${MEDIA}.custom-keybinding`, path});
            const key = own.get_string('binding'), slot = path.split('/').at(-2);
            const id = slot.startsWith('mk-') ? `custom:${slot.slice(3)}` : path, named = names.get(id);
            if (same(key))
                found.push({id, label: named?.label || own.get_string('name') || slot, group: named?.group, order: named?.order, keys: [key]});
        }
    }
    found.push(...held(engineSettings, names));
    for (const uuid of OTHERS) {
        try {
            const settings = running(uuid)?.getSettings();
            if (settings)
                found.push(...held(settings, names));
        } catch {}                                   // (it has no settings)
    }
    // in the order of shortcuts.conf, which puts what you need first; then what it doesn't name
    return found.sort((a, b) => (a.order ?? 1e4) - (b.order ?? 1e4) || a.label.localeCompare(b.label, undefined, {numeric: true}));
}

// What fits in the list: [[group, [{label, keys, clash}]]]
export function rows(engineSettings) {
    const all = bindings(engineSettings), twice = clashes(all);
    const lists = new Map(GROUPS.map(g => [g, []])), seen = new Set();
    // (id: what the MK Shortcuts window calls it; none: a key that isn't in the settings, so it can't be changed)
    const add = (group, label, keys, clash = null, id = null) => lists.get(group).push({label, keys, clash, id});
    for (const b of all) {
        const clash = b.keys.map(k => twice.get(same(k))).find(Boolean)?.filter(l => l !== b.label).map(brief).join(', ') || null;
        const keys = [...new Set(b.keys.filter((k, i) => !/XF86|Keyboard$/.test(k) && !(i && />KP_/.test(k))).map(shown))];
        const row = `${b.label}/${keys[0]}`;
        // ("-" in shortcuts.conf: a second half of a pair; hidden, unless it clashes)
        if (!keys.length || seen.has(row) || (b.group === '-' && !clash) || /-static$/.test(b.id))
            continue;
        seen.add(row);
        const label = brief(b.label), room = label.length + keys.slice(0, 2).join('').length < 42;
        add(groupOf(b.id, b.group), label, keys.slice(0, room ? 2 : 1), clash, b.id);
    }
    const extra = [];
    if (Main.panel._mkControlCard) {
        extra.push(['Dial & Media', 'Open the island', ['Click the capsule']],
            ['Essentials', 'Calendar and tasks', ['Click the date']],
            ['Dial & Media', 'Volume', ['Wheel on the capsule']],
            ['Dial & Media', 'Brightness', ['Shift Wheel on the capsule']],
            ...CARD_KEYS.map(([key, what]) => ['Dial & Media', `In the island: ${what}`, [key]]));
    }
    const hints = running(INDICATOR)?._clipboardHistory?.hints ?? [];
    extra.push(...hints.map(([key, what]) => ['Clipboard & Snip', `In the clipboard: ${what.toLowerCase()}`, [key]]));
    const pad = running(TOUCHPAD);
    if (pad) {
        try {
            const settings = pad.getSettings();
            for (const [fingers, key] of SWIPES) {
                const what = settings.settings_schema.has_key(key) ? settings.get_value(key).deepUnpack() : 'NONE';
                if (typeof what === 'string' && what !== 'NONE')
                    extra.push([/VOLUME|BRIGHTNESS|MEDIA/.test(what) ? 'Dial & Media' : 'Windows',
                        what.charAt(0) + what.slice(1).toLowerCase().replaceAll('_', ' '), [fingers]]);
            }
        } catch {}
    } else if (Main.panel._mkGestures) {
        for (const [what, fingers] of summary((n, d) => engineSettings.get_string(swipe(n, d))))
            extra.push([/^(Volume|Brightness|Play)/.test(what) ? 'Dial & Media' : 'Windows', what, [fingers]]);
    } else {                                         // (GNOME's own, which can't be changed)
        extra.push(['Windows', 'Next or previous workspace', ['3 fingers ← →']], ['Windows', 'Overview, then the app grid', ['3 fingers ↑']]);
    }
    for (const [group, label, keys] of extra)
        add(group, label, keys);
    return [...lists].map(([group, list]) => [group, fold(list)]);
}

export class ShortcutsHud extends Module {
    constructor(settings) {
        super('shortcuts list');
        this._settings = settings;
        NAMES.forEach((path, i) => {
            const read = () => readText(path).then(text => (texts[i] = text ?? ''));
            read();
            this.guard(() => {
                const monitor = Gio.File.new_for_path(path).monitor_file(Gio.FileMonitorFlags.NONE, null);
                const id = monitor.connect('changed', read);
                this.onDestroy(() => {
                    monitor.disconnect(id);
                    monitor.cancel();
                });
            }, 'names');
        });
        addKey('shortcuts-hud', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this.guard(() => this.toggle(), 'key'));
        this.onDestroy(() => {
            removeKey('shortcuts-hud');
            this.close(true);
        });
        // a screen plugged in or out, or the lock: it's gone, not stranded
        this.connect(Main.layoutManager, 'monitors-changed', () => this.close(true));
        this.connect(Main.sessionMode, 'updated', () => Main.sessionMode.isLocked && this.close(true));
    }

    get isOpen() {
        return !!this._root;
    }

    toggle() {
        if (this.isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        if (this.isOpen || !this.alive || Main.sessionMode.isLocked)
            return;
        Main.panel.menuManager?.activeMenu?.close(0);
        if (Main.modalCount > 0)                     // (another overlay has the keyboard)
            return;
        const monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        const root = this._root = new St.Widget({reactive: true, layout_manager: new Clutter.BinLayout(), opacity: 0,
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height, style_class: 'mk-keys-back'});
        try {
            this._panel = this._build(monitor);
            root.add_child(this._panel);
            Main.uiGroup.add_child(root);
            this._modal = openModal(root, () => this.close(true), IDLE);
        } catch (e) {
            this.error(e, 'open');
        }
        if (!this._modal) {
            this.close(true);
            return;
        }
        root.connect('button-press-event', (_a, event) => {
            if (global.stage.get_event_actor(event) !== root)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        root.connect('key-press-event', (_a, event) => this._key(event));
        global.focus_manager.add_group(root);        // (Tab goes from the search to the keys)
        global.stage.set_key_focus(this._entry.clutter_text);
        root.ease({opacity: 255, duration: 130, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    close(now = false) {
        const root = this._root;
        this._modal?.close();
        this._modal = this._root = this._panel = this._entry = this._scroll = null;
        this._lines = [];
        if (!root)
            return;
        root.reactive = false;
        global.focus_manager.remove_group(root);
        root.remove_all_transitions();
        if (now || !root.mapped)
            root.destroy();
        else
            root.ease({opacity: 0, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => root.destroy()});
    }

    _key(event) {
        const sym = event.get_key_symbol();
        const step = {[Clutter.KEY_Down]: 60, [Clutter.KEY_Up]: -60, [Clutter.KEY_Page_Down]: 400, [Clutter.KEY_Page_Up]: -400}[sym];
        if (sym === Clutter.KEY_Escape)
            this.close();
        else if (step)
            this._scroll.vadjustment.value += step;
        else
            return Clutter.EVENT_PROPAGATE;
        return Clutter.EVENT_STOP;
    }

    _build(monitor) {
        const vertical = Clutter.Orientation.VERTICAL, middle = Clutter.ActorAlign.CENTER;
        const panel = new St.BoxLayout({orientation: vertical, style_class: 'mk-keys', reactive: true, x_expand: true, y_expand: true,
            x_align: middle, y_align: middle, width: Math.min(1240, monitor.width - 48)});
        const head = new St.BoxLayout({style_class: 'mk-keys-head'});
        head.add_child(new St.Label({text: 'Shortcuts', style_class: 'mk-keys-title', y_align: middle}));
        this._entry = new St.Entry({hint_text: 'Type to search', can_focus: true, x_expand: true, style_class: 'mk-keys-search'});
        head.add_child(this._entry);
        const change = new St.Button({label: 'Change…', style_class: 'mk-keys-change', can_focus: true, y_align: middle});
        change.connect('clicked', () => this._edit());
        head.add_child(change);
        panel.add_child(head);

        const columns = new St.BoxLayout({style_class: 'mk-keys-columns'});
        const all = rows(this._settings);
        this._lines = [];
        for (const groups of COLUMNS) {
            const column = new St.BoxLayout({orientation: vertical, style_class: 'mk-keys-column', x_expand: true, y_align: Clutter.ActorAlign.START});
            for (const i of groups) {
                const [group, list] = all[i];
                const title = new St.Label({text: group, style_class: 'mk-keys-group'});
                column.add_child(title);
                for (const row of list)
                    this._lines.push({title, text: `${group} ${row.label} ${row.keys.join(' ')}`.toLowerCase(), actor: this._row(row), row});
                this._lines.filter(l => l.title === title).forEach(l => column.add_child(l.actor));
                title.visible = list.length > 0;
            }
            columns.add_child(column);
        }
        this._scroll = new St.ScrollView({style_class: 'mk-keys-scroll', child: columns, x_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
            style: `max-height: ${Math.round(monitor.height * 0.76 / St.ThemeContext.get_for_stage(global.stage).scale_factor)}px;`});
        panel.add_child(this._scroll);
        const wrong = this._lines.filter(l => l.row.clash).length;
        if (wrong)
            panel.add_child(new St.Label({text: `${wrong === 1 ? 'One key does' : `${wrong} keys do`} two things: click one to change it; mk sync settles MK's own.`,
                style_class: 'mk-keys-clash'}));
        this._entry.clutter_text.connect('text-changed', () => this._filter());
        return panel;
    }

    _edit(id = null) {
        this.close();
        launchCommand(id ? [EDITOR, '--edit', id] : [EDITOR], {name: 'MK Shortcuts'});
    }

    _row({label, keys, clash, id}) {
        const row = new St.BoxLayout({style_class: 'mk-keys-row'});
        const name = new St.Label({text: clash ? `${label} (also ${clash})` : label, x_expand: true, y_align: Clutter.ActorAlign.CENTER,
            style_class: clash ? 'mk-keys-name mk-keys-clash' : 'mk-keys-name'});
        name.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        name.clutter_text.line_wrap = true;
        row.add_child(name);
        for (const key of keys) {
            const cap = new St.Label({text: key, style_class: 'mk-keys-cap', y_align: Clutter.ActorAlign.CENTER});
            cap.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            row.add_child(cap);
        }
        if (!id)
            return row;
        const button = new St.Button({child: row, style_class: 'mk-keys-edit', can_focus: true, x_expand: true,
            accessible_name: `${label}: ${keys.join(', ')}: change`});
        button.connect('clicked', () => this._edit(id));
        return button;
    }

    _filter() {
        const words = this._entry.get_text().toLowerCase().replaceAll('+', ' ').split(/\s+/).filter(Boolean);
        const titles = new Map();
        for (const {title, text, actor} of this._lines) {
            actor.visible = words.every(w => text.includes(w));
            titles.set(title, titles.get(title) || actor.visible);
        }
        titles.forEach((any, title) => (title.visible = any));
        this._scroll.vadjustment.value = 0;
    }
}
