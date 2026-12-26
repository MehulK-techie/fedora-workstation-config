// MK Shell Engine: the shortcuts list (Super+/, `shortcuts-hud`). It opens on the fifteen keys most days need; a row
// of tabs has the rest, and typing searches all of them. Nothing here is written down twice:
//   - the keys come from GNOME's settings each time it opens (its own lists, command shortcuts, MK's
//     extensions, Tiling Assistant), so a key you changed is the key you see
//   - their names come from config/shortcuts.conf, as sync.sh installed it, with your own file over it;
//     a key that file doesn't know shows with GNOME's description of it
//   - the keys inside the island and the clipboard come from those modules (controlCard.js KEYS,
//     clipboardHistory.js HINTS); the touchpad's from the settings of whoever answers it
// A key that does nothing isn't there: an extension or a module that's off, a program that isn't installed.
// Two actions on one key are marked. A click on a row (or Enter) asks for its new keys, right there; `python3 -m
// mkworkstation set-shortcut` keeps them with your others. More… opens the MK Shortcuts window.
//
// Tab, Shift+Tab: the next tab, the one before. Arrows: the rows. Esc: back out.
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
import { exists, readText } from './files.js';
import { addKey, isBound, removeKey } from './keys.js';
import { launchCommand } from './launch.js';
import { openModal } from './modal.js';
import { key as swipe, summary } from './gestureRules.js';
import { ESSENTIALS, SECTIONS, TABS, brief, caps, catalogue, clashes, fold, iconOf, placeOf, same, shown } from './shortcutRows.js';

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
const LIST_H = 412;           // px, the same for every tab: the card never jumps
const LIB = GLib.build_filenamev([GLib.get_user_data_dir(), 'mk-workstation', 'lib']);
const ENGINE = 'org.gnome.shell.extensions.mk-shell-engine';
const MODIFIER = /^(Shift|Control|Alt|Super|Meta|Hyper|ISO_Level|Caps_Lock|Num_Lock)/;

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
        if (schema.get_id() === ENGINE && !isBound(key))
            continue;                                // (its module is off)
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
                found.push({id, label: named?.label || own.get_string('name') || slot, group: named?.group, order: named?.order, keys: [key],
                    command: own.get_string('command')});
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

// Everything there is: [{tab, section, label, name, icon, keys, clash, id}]. id: what MK Shortcuts calls it (none: a
// key that isn't in the settings, so it can't be changed); name: a short one, for the Essentials
export function rows(engineSettings) {
    const all = bindings(engineSettings), twice = clashes(all);
    const lists = new Map(), seen = new Set();
    const add = (tab, section, label, keys, more = {}) => {
        const at = `${tab}/${section}`;
        lists.set(at, [...lists.get(at) ?? [], {tab, section, label, keys, clash: null, id: null, icon: iconOf(more.id, section), ...more}]);
    };
    for (const b of all) {
        const clash = b.keys.map(k => twice.get(same(k))).find(Boolean)?.filter(l => l !== b.label).map(brief).join(', ') || null;
        const keys = [...new Set(b.keys.filter((k, i) => !/XF86|Keyboard$/.test(k) && !(i && />KP_/.test(k))).map(shown))];
        const row = `${b.label}/${keys[0]}`;
        // ("-" in shortcuts.conf: a second half of a pair; hidden, unless it clashes)
        if (!keys.length || seen.has(row) || (b.group === '-' && !clash) || /-static$|switch-to-session/.test(b.id))
            continue;
        seen.add(row);
        add(...placeOf(b.id, b.group), brief(b.label), keys, {clash, id: b.id, command: b.command});
    }
    if (Main.panel._mkControlCard) {
        for (const [label, key] of [['Open the island', 'Click'], ['Calendar and tasks', 'Click the date'], ['Volume', 'Wheel'], ['Brightness', 'Shift Wheel']])
            add('island', 'On the capsule', label, [key]);
        for (const [key, what] of CARD_KEYS)
            add('island', 'In the open island', sentence(what), [key]);
    }
    for (const [key, what] of running(INDICATOR)?._clipboardHistory?.hints ?? [])
        add('shots', 'In the open clipboard', sentence(what), [key]);
    const pad = running(TOUCHPAD), swipes = [];
    if (pad) {
        try {
            const settings = pad.getSettings();
            for (const [fingers, key] of SWIPES) {
                const what = settings.settings_schema.has_key(key) ? settings.get_value(key).deepUnpack() : 'NONE';
                if (typeof what === 'string' && what !== 'NONE')
                    swipes.push([sentence(what.toLowerCase().replaceAll('_', ' ')), fingers]);
            }
        } catch {}
    } else if (Main.panel._mkGestures) {
        swipes.push(...summary((n, d) => engineSettings.get_string(swipe(n, d))));
    } else {                                         // (GNOME's own, which can't be changed)
        swipes.push(['Next or previous workspace', '3 fingers ← →'], ['Overview, then the app grid', '3 fingers ↑']);
    }
    for (const [what, fingers] of swipes)
        add('windows', 'Touchpad', what, [fingers]);
    return Object.entries(SECTIONS).flatMap(([tab, sections]) => sections.flatMap(section => fold(lists.get(`${tab}/${section}`) ?? [])));
}

const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);

export class ShortcutsHud extends Module {
    constructor(settings) {
        super('shortcuts list');
        this._settings = settings;
        this._lines = [];
        this._all = [];
        this._ask = null;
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
        // (on its way in: the search box would keep Left and Right to itself)
        root.connect('captured-event', (_a, event) => (event.type() === Clutter.EventType.KEY_PRESS
            ? this.guard(() => this._key(event), 'key', Clutter.EVENT_PROPAGATE) : Clutter.EVENT_PROPAGATE));
        global.stage.set_key_focus(this._entry.clutter_text);
        root.ease({opacity: 255, duration: 130, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    close(now = false) {
        const root = this._root;
        this._endAsk();
        this._modal?.close();
        this._modal = this._root = this._panel = this._entry = this._scroll = this._list = null;
        this._lines = [];
        this._all = [];
        if (!root)
            return;
        root.reactive = false;
        root.remove_all_transitions();
        if (now || !root.mapped)
            root.destroy();
        else
            root.ease({opacity: 0, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => root.destroy()});
    }

    _key(event) {
        if (this._ask)
            return this._asked(event);
        const sym = event.get_key_symbol(), shift = event.get_state() & Clutter.ModifierType.SHIFT_MASK;
        const at = this._lines.findIndex(l => l.actor === global.stage.get_key_focus()), typed = this._entry.get_text();
        const steps = {[Clutter.KEY_Down]: 2, [Clutter.KEY_Up]: -2, [Clutter.KEY_Right]: 1, [Clutter.KEY_Left]: -1};
        if (sym === Clutter.KEY_Escape) {
            if (typed)
                this._entry.set_text('');            // (first the search, then the list)
            else
                this.close();
        } else if (sym === Clutter.KEY_Tab || sym === Clutter.KEY_ISO_Left_Tab) {
            this._go(shift || sym === Clutter.KEY_ISO_Left_Tab ? -1 : 1);
        } else if (sym === Clutter.KEY_Page_Down || sym === Clutter.KEY_Page_Up) {
            this._scrollTo(this._scroll.vadjustment.value + (sym === Clutter.KEY_Page_Down ? 1 : -1) * (LIST_H - 60));
        } else if (at < 0 && sym === Clutter.KEY_Down) {
            this._focus(this._lines[0]);
        } else if (at < 0 && !typed && (sym === Clutter.KEY_Left || sym === Clutter.KEY_Right)) {
            this._go(sym === Clutter.KEY_Left ? -1 : 1);
        } else if (at >= 0 && steps[sym]) {
            this._move(this._lines[at], steps[sym]);
        } else if (at >= 0 && (sym === Clutter.KEY_BackSpace || event.get_key_unicode() > ' ') && !(event.get_state() & Clutter.ModifierType.CONTROL_MASK)) {
            global.stage.set_key_focus(this._entry.clutter_text);      // (typing always searches)
            if (sym === Clutter.KEY_BackSpace)
                this._entry.set_text(typed.slice(0, -1));
            else
                this._entry.clutter_text.insert_unichar(event.get_key_unicode());
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    // up, down (a row's two halves are side by side) or across, from LINE; past the top: the search
    _move(line, by) {
        const at = this._lines.indexOf(line);
        if (Math.abs(by) === 1) {
            const beside = this._lines[at + by];
            if (beside?.grid === line.grid && beside.row === line.row)
                this._focus(beside);
            return;
        }
        const rest = by > 0 ? this._lines.slice(at + 1) : this._lines.slice(0, at).reverse();
        const next = rest.find(l => (l.grid !== line.grid || l.row !== line.row) && l.column === line.column) ??
            rest.find(l => l.grid !== line.grid || l.row !== line.row);
        if (next)
            this._focus(next);
        else if (by < 0)
            global.stage.set_key_focus(this._entry.clutter_text);
    }

    _focus(line) {
        if (!line)
            return;
        line.actor.grab_key_focus();
        const box = line.actor.get_allocation_box(), top = line.grid.get_allocation_box().y1 + box.y1, value = this._scroll.vadjustment.value;
        if (top < value + 34)
            this._scrollTo(top - 34);
        else if (top + box.get_height() > value + LIST_H)
            this._scrollTo(top + box.get_height() - LIST_H + 8);
    }

    _scrollTo(value) {
        this._scroll.vadjustment.ease(value, {duration: 120, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
    }

    _go(by) {
        const at = TABS.findIndex(([id]) => id === this._tab);
        this._show(TABS[(at + by + TABS.length) % TABS.length][0]);
    }

    _build(monitor) {
        const vertical = Clutter.Orientation.VERTICAL, middle = Clutter.ActorAlign.CENTER;
        const panel = new St.BoxLayout({orientation: vertical, style_class: 'mk-keys', reactive: true, x_expand: true, y_expand: true,
            x_align: middle, y_align: middle, width: Math.min(980, monitor.width - 48)});
        const head = new St.BoxLayout({style_class: 'mk-keys-head'});
        this._entry = new St.Entry({hint_text: 'Type to search every shortcut', can_focus: true, x_expand: true, style_class: 'mk-keys-search',
            primary_icon: new St.Icon({icon_name: 'system-search-symbolic', icon_size: 16, style_class: 'mk-keys-icon'})});
        head.add_child(this._entry);
        const more = new St.Button({label: 'More…', style_class: 'mk-keys-change', y_align: middle, accessible_name: 'Open MK Shortcuts'});
        more.connect('clicked', () => {
            this.close();
            launchCommand([EDITOR], {name: 'MK Shortcuts'});
        });
        head.add_child(more);
        panel.add_child(head);

        const tabs = new St.BoxLayout({style_class: 'mk-keys-tabs'});
        this._pills = new Map(TABS.map(([id, name]) => {
            const pill = new St.Button({label: name, style_class: 'mk-keys-tab'});
            pill.connect('clicked', () => this._show(id));
            tabs.add_child(pill);
            return [id, pill];
        }));
        panel.add_child(tabs);

        this._list = new St.BoxLayout({orientation: vertical, style_class: 'mk-keys-list', x_expand: true});
        this._scroll = new St.ScrollView({child: this._list, x_expand: true, height: Math.min(LIST_H, monitor.height - 260),
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        panel.add_child(this._scroll);
        this._foot = new St.Label({style_class: 'mk-keys-foot', x_align: middle});
        panel.add_child(this._foot);
        this._read();
        this._tab = 'essentials';
        this._fill();
        this._entry.clutter_text.connect('text-changed', () => this._fill());
        return panel;
    }

    // The keys as they are now; programs that turn out not to be there go a moment later
    _read() {
        const all = this._all = rows(this._settings);
        for (const row of all) {
            const path = row.command?.split(' ')[0].replace(/^~(?=\/)/, GLib.get_home_dir());
            if (!path?.startsWith('/'))
                continue;
            exists(path).then(there => {
                if (there || all !== this._all)
                    return;
                all.splice(all.indexOf(row), 1);
                if (!this._ask && this._lines.some(l => l.info === row))
                    this._refill();
            });
        }
    }

    _show(tab) {
        this._tab = tab;
        if (this._entry.get_text())
            this._entry.set_text('');                // (it fills the list too)
        else
            this._fill();
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    // The same view again, with what changed: at the same place, the row ID (or the one that had it) with the focus
    _refill(id = this._lines.find(l => l.actor.has_key_focus())?.id) {
        const value = this._scroll.vadjustment.value, foot = [this._foot.text, this._foot.style_class];
        this._fill();
        [this._foot.text, this._foot.style_class] = foot;
        this._scroll.vadjustment.value = value;
        const line = id && this._lines.find(l => l.id === id);
        if (line)
            this._focus(line);
        else
            global.stage.set_key_focus(this._entry.clutter_text);
    }

    // [[title or null, rows]] of the tab, or of what's typed
    _wanted() {
        const words = this._entry.get_text().toLowerCase().replaceAll('+', ' ').split(/\s+/).filter(Boolean);
        if (!words.length && this._tab === 'essentials') {
            const short = ([id, name, icon]) => {
                const row = this._all.find(r => r.id === id);
                return row && {...row, label: name, icon};
            };
            return [[null, ESSENTIALS.map(short).filter(Boolean)]];
        }
        const tabs = words.length || this._tab === 'all' ? Object.keys(SECTIONS) : [this._tab];
        return tabs.flatMap(tab => SECTIONS[tab].map(section => {
            const found = this._all.filter(r => r.tab === tab && r.section === section &&
                words.every(w => `${section} ${r.label} ${r.keys.join(' ')}`.toLowerCase().includes(w)));
            return [`${section}`, found];
        })).filter(([, found]) => found.length);
    }

    _fill() {
        this._endAsk();
        const typed = !!this._entry.get_text();
        this._pills.forEach((pill, id) => (id === (typed ? 'all' : this._tab) ? pill.add_style_pseudo_class('checked') : pill.remove_style_pseudo_class('checked')));
        this._list.destroy_all_children();
        this._lines = [];
        for (const [title, found] of this._wanted()) {
            if (title)
                this._list.add_child(new St.Label({text: title, style_class: 'mk-keys-group'}));
            const layout = new Clutter.GridLayout({column_homogeneous: true, column_spacing: 20, row_spacing: 2});
            const grid = new St.Widget({layout_manager: layout, x_expand: true});
            found.forEach((row, i) => {
                const line = {...row, info: row, grid, row: Math.floor(i / 2), column: i % 2};
                line.actor = this._line(line);
                layout.attach(line.actor, line.column, line.row, 1, 1);
                this._lines.push(line);
            });
            if (found.length === 1)                  // (one alone keeps its half)
                layout.attach(new St.Widget({x_expand: true}), 1, 0, 1, 1);
            this._list.add_child(grid);
        }
        if (!this._lines.length)
            this._list.add_child(new St.Label({text: 'No shortcut like that', style_class: 'mk-keys-none', x_expand: true, x_align: Clutter.ActorAlign.CENTER}));
        this._scroll.vadjustment.remove_transition('value');
        this._scroll.vadjustment.value = 0;
        const wrong = this._all.filter(r => r.clash).length;
        this._say(wrong && !typed ? `${wrong === 1 ? 'One key does' : `${wrong} keys do`} two things: they're marked under All`
            : 'Click a shortcut to change it  ·  Tab for the next group  ·  Esc to close', !!wrong && !typed);
    }

    _say(text, warn = false) {
        this._foot.text = text;
        this._foot.style_class = warn ? 'mk-keys-foot mk-keys-clash' : 'mk-keys-foot';
    }

    _line(line) {
        const {label, keys, clash, id, icon} = line, middle = Clutter.ActorAlign.CENTER;
        const row = new St.BoxLayout({style_class: 'mk-keys-row', x_expand: true});
        row.add_child(new St.Icon({icon_name: icon, icon_size: 16, style_class: 'mk-keys-icon', y_align: middle}));
        const name = new St.Label({text: clash ? `${label} (also ${clash})` : label, x_expand: true, y_align: middle,
            style_class: clash ? 'mk-keys-name mk-keys-clash' : 'mk-keys-name'});
        name.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        row.add_child(name);
        line.caps = new St.BoxLayout({style_class: 'mk-keys-caps', y_align: middle});
        row.add_child(line.caps);
        this._caps(line, caps(keys[0]));
        const button = new St.Button({child: row, style_class: id ? 'mk-keys-edit' : 'mk-keys-edit mk-keys-fixed', can_focus: true, x_expand: true,
            accessible_name: `${label}: ${keys.join(', ')}${id ? ': change' : ''}`});
        if (id)
            button.connect('clicked', () => this._startAsk(line));
        return button;
    }

    _caps(line, words, style = 'mk-keys-cap') {
        line.caps.destroy_all_children();
        for (const word of words) {
            const cap = new St.Label({text: word, style_class: style, y_align: Clutter.ActorAlign.CENTER});
            cap.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            line.caps.add_child(cap);
        }
    }

    // ----- new keys for a row, asked for in the row
    _startAsk(line) {
        this._endAsk();
        if (/^\D*[1-9]$/.test(line.id) && /–/.test(line.keys[0])) {          // (five in one row: the window has them one by one)
            this.close();
            launchCommand([EDITOR, '--edit', line.id], {name: 'MK Shortcuts'});
            return;
        }
        // While it asks, no shortcut may act: a second grab, in the mode where GNOME lets none through
        const grab = this.guard(() => Main.pushModal(this._root, {actionMode: Shell.ActionMode.NONE}), 'ask');
        if (!grab)
            return;
        this._ask = {line, grab, key: null};
        line.actor.grab_key_focus();
        line.actor.add_style_pseudo_class('checked');
        this._caps(line, ['Press the new keys'], 'mk-keys-cap mk-keys-wait');
        this._say(`${line.label}: the new keys  ·  Backspace for none  ·  Esc to leave it as it is`);
    }

    _endAsk() {
        const ask = this._ask;
        this._ask = null;
        if (!ask)
            return;
        this.guard(() => Main.popModal(ask.grab), 'ask');
        ask.line.actor.remove_style_pseudo_class('checked');
        this._caps(ask.line, caps(ask.line.keys[0]));
    }

    _asked(event) {
        const {line} = this._ask, STOP = Clutter.EVENT_STOP;
        const sym = event.get_key_symbol(), name = Clutter.keyval_name(sym) ?? '';
        const M = Clutter.ModifierType, state = event.get_state();
        const mods = [[M.SUPER_MASK | M.MOD4_MASK, '<Super>'], [M.CONTROL_MASK, '<Control>'], [M.MOD1_MASK, '<Alt>'], [M.SHIFT_MASK, '<Shift>']]
            .filter(([mask]) => state & mask).map(([, text]) => text).join('');
        if (MODIFIER.test(name))
            return STOP;                             // (not yet a whole one)
        if (!mods && sym === Clutter.KEY_Escape) {
            this._endAsk();
            this._fill();
            return STOP;
        }
        if (!mods && sym === Clutter.KEY_BackSpace) {
            this._set(line, '');
            return STOP;
        }
        // the key without Shift: Super+Shift+4, not Super+Shift+dollar (keycodes 10 to 19 are the digits)
        const code = event.get_key_code(), digit = code >= 10 && code <= 19 && !/^\w$/.test(name) ? `${(code - 9) % 10}` : null;
        const key = `${mods}${digit ?? (name === 'ISO_Left_Tab' ? 'Tab' : name.length === 1 ? name.toLowerCase() : name)}`;
        if (!mods && !/^F\d+$|^Print$|^XF86/.test(name)) {
            this._say('A shortcut needs Super, Ctrl or Alt with it', true);
            return STOP;
        }
        this._caps(line, caps(shown(key)));
        const taken = this._all.find(r => r.id && r.id !== line.id && r.keys.includes(shown(key)));
        if (taken && this._ask.key !== key) {
            this._ask.key = key;
            this._say(`${shown(key)} is ${taken.label}. Press it again to use it here too, or another`, true);
            return STOP;
        }
        this._set(line, key);
        return STOP;
    }

    // Kept with your other changes (~/.config/mk-workstation/shortcuts.conf), so a sync leaves it alone
    _set(line, key) {
        this._endAsk();
        this._caps(line, key ? caps(shown(key)) : ['none']);
        try {
            const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE});
            launcher.setenv('PYTHONPATH', LIB, true);
            const child = launcher.spawnv(['python3', '-m', 'mkworkstation', 'set-shortcut', line.id, key]);
            child.communicate_utf8_async(null, null, (_c, res) => {
                const [, , why] = this.guard(() => child.communicate_utf8_finish(res), 'set', [false, '', 'no answer']);
                if (!this.isOpen || !this.alive)
                    return;
                this._read();
                this._refill(line.id);
                if (child.get_successful())
                    this._say(key ? `${line.label}: ${shown(key)}` : `${line.label} has no key now. More… gives it one again`);
                else
                    this._say(`That didn't work: ${why?.trim().split('\n').at(-1) || 'mkworkstation is missing (run ./sync.sh)'}`, true);
            });
        } catch (e) {
            this.error(e, 'set');
            this._say(`That didn't work: ${e.message}`, true);
        }
    }
}
