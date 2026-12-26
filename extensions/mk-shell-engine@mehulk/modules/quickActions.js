// MK Shell Engine: what the opened island's quick actions do (their names and icons: islandActions.js).
// Each is {once()}: the island closes and it runs, or {on(), toggle()}: a switch that shows the system's own
// state (null: this machine hasn't got it). Nothing here runs or watches anything until it's asked.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Screenshot from 'resource:///org/gnome/shell/ui/screenshot.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';
import { command } from './islandActions.js';
import { exists } from './files.js';
import { launchCommand, launchDesktopId } from './launch.js';

const INDICATOR = 'mk-indicator@mehulk';
const TOOLS = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin']);
const EXAM = GLib.build_filenamev([GLib.get_user_cache_dir(), 'mk-workstation', 'exam-mode']);
const tool = (name, ...args) => [GLib.build_filenamev([TOOLS, name]), ...args];

export const clipboard = () => Main.extensionManager.lookup(INDICATOR)?.stateObj?._clipboardHistory ?? null;

export const microphone = {
    stream: () => getMixerControl().get_default_source() ?? null,
    muted() {
        return this.stream()?.is_muted ?? null;
    },
    toggle() {
        const s = this.stream();
        s?.change_is_muted(!s.is_muted);
    },
};

export function openMonitor() {
    return launchDesktopId('io.missioncenter.MissionCenter.desktop', 'net.nokyan.Resources.desktop',
        'org.gnome.SystemMonitor.desktop', 'gnome-system-monitor.desktop') || launchCommand(['gnome-system-monitor'], {name: 'System Monitor'});
}

export function runLine(line, name = null) {
    try {
        const argv = GLib.shell_parse_argv(line)[1].map(a => (a === '~' || a.startsWith('~/') ? GLib.get_home_dir() + a.slice(1) : a));
        return launchCommand(argv, {name: name ?? argv[0]});
    } catch (e) {
        Main.panel._mkIsland?.show({icon: 'dialog-warning-symbolic', text: `${name ?? line}: ${e.message}`});
        return false;
    }
}

async function shootWindow() {
    const actor = global.display.focus_window?.get_compositor_private();
    if (!actor || !Screenshot.captureScreenshot) {
        Main.panel._mkIsland?.show({icon: 'dialog-warning-symbolic', text: 'No window to take a picture of'});
        return;
    }
    await Screenshot.captureScreenshot(actor.paint_to_content(null).get_texture(), null, 1, null);
}

export class QuickActions {
    // OWNER: the module they belong to; ACTIONS: {shuffle, shortcuts, deepFocus} from other modules;
    // CHANGED(): something a switch shows has changed
    constructor(owner, actions, changed) {
        this._owner = owner;
        this._actions = actions;
        this._changed = changed;
        this._exam = false;
        this._banners = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        owner.connect(this._banners, 'changed::show-banners', () => changed());
        const colour = Gio.SettingsSchemaSource.get_default().lookup('org.gnome.settings-daemon.plugins.color', true);
        this._colour = colour ? new Gio.Settings({settings_schema: colour}) : null;
        if (this._colour)
            owner.connect(this._colour, 'changed::night-light-enabled', () => changed());
    }

    // Quick Settings' own tile: it shows the state and is pressed, so there's one truth
    tile(name) {
        const grid = Main.panel.statusArea.quickSettings?.menu?._grid;
        return grid?.get_children().find(c => c.constructor.name === name) ?? null;
    }

    // what isn't told by a signal: asked when the island opens, and once a second while it's open
    refresh() {
        exists(EXAM).then(on => {
            if (!this._owner.alive || on === this._exam)
                return;
            this._exam = on;
            this._changed();
        });
    }

    get(id) {
        const own = command(id);
        if (own)
            return {once: () => runLine(own.line, own.name)};
        const colour = this._colour, banners = this._banners;
        switch (id) {
        case 'snip': return {once: () => Main.screenshotUI?.open()};
        case 'ocr': return {once: () => launchCommand(tool('ocr-snip'), {name: 'Copy Text'})};
        case 'windowShot': return {once: () => shootWindow().catch(e => console.warn(`mk-shell-engine: window picture: ${e.message}`))};
        case 'clipboard': return {once: () => clipboard()?.open()};
        case 'note': return {once: () => launchCommand(tool('mk-notes', '--quick'), {name: 'MK Notes'})};
        case 'shuffle': return {stay: true, once: () => this._actions.shuffle?.()};
        case 'lock': return {once: () => Main.screenShield?.lock(true)};
        case 'monitor': return {once: openMonitor};
        case 'shortcuts': return {once: () => this._actions.shortcuts?.()};
        case 'deepFocus': return {on: () => this._actions.deepFocus?.()?.active ?? null, toggle: () => this._actions.deepFocus?.()?.toggle()};
        case 'exam': return {on: () => this._exam, toggle: () => {
            this._exam = !this._exam;                // (its own file says so a moment later)
            launchCommand(tool('mk', 'exam', this._exam ? 'on' : 'off'), {name: 'Exam mode'});
        }};
        case 'quiet': return {on: () => !banners.get_boolean('show-banners'),
            toggle: () => banners.set_boolean('show-banners', !banners.get_boolean('show-banners'))};
        case 'caffeine': return {tile: 'CaffeineToggle', on: () => this.tile('CaffeineToggle')?.checked ?? null,
            toggle: () => this.tile('CaffeineToggle')?.emit('clicked', 1)};
        case 'nightLight': return {on: () => colour?.get_boolean('night-light-enabled') ?? null,
            toggle: () => colour?.set_boolean('night-light-enabled', !colour.get_boolean('night-light-enabled'))};
        case 'mic': return {on: () => microphone.muted(), toggle: () => microphone.toggle()};
        default: return null;
        }
    }
}
