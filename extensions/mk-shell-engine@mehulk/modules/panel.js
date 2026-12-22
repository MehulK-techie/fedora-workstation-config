// MK Shell Engine: the top bar as three floating glass islands. GNOME's bar
// keeps its three groups (left, centre, right) and everything in them; the
// engine only turns the bar itself clear and gives each group its own
// rounded, blurred island. Plus two things GNOME's bar doesn't have:
//   - the app you're using, in its own colours (never a grey symbolic icon),
//     with its name; a click opens New Window, Snap Left / Right, Keep on Top,
//     Quit. The pill fits the name; the name crossfades (120 ms), nothing tweens its width.
//   - the battery tinted by its state (charging, high, mid, low).
//   - the workspace dots in a fixed 58 px anchor, so they never push the bar about.
//   - a typographic clock in the centre: "Thu Nov 5 · 2:25 PM" (24-hour if
//     GNOME is set to it).
// top-bar-style: 'islands' or 'edge' (one seamless glass bar); show-active-app
// switches the app button off. The bar never hides: always shown, in place.
// Everything else stays GNOME's own.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GnomeDesktop from 'gi://GnomeDesktop';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { PANEL_GLASS, addWallpaperGlass, desktopCopy } from './blur.js';
import { accentRGB } from './colour.js';
import { extents } from './geometry.js';
import { partRect, place } from './tiling.js';
import { isRealMedia, STEADY_MS } from './mediaFilter.js';
import * as Actions from './appActions.js';
import { BLUR_MY_SHELL, UNIFIED, isActive, watch } from './conflicts.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import { launchCommand, launchDesktopId } from './launch.js';
import { Module, usable } from './base.js';

const ICONS = GLib.build_filenamev([GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])),
    'icons']);
const LOGO_KEYS = ['finder-logo-mode', 'finder-custom-logo-path', 'finder-icon-size', 'finder-show-label',
    'finder-label-text', 'finder-logo-circular'];

// A picture as a round avatar (St crops a background image to its rounded corners),
// filling the circle; the escaped path keeps quotes in a file name from breaking the CSS
export function roundPicture(path, size) {
    const uri = Gio.File.new_for_path(path).get_uri().replace(/["\\]/g, c => `\\${c}`);
    return new St.Bin({style_class: 'mk-logo-round', width: size, height: size, y_align: Clutter.ActorAlign.CENTER,
        style: `background-image: url("${uri}"); background-size: cover; background-position: center; ` +
            `border-radius: ${size / 2}px;`});
}

const ISLAND_RADIUS = 12;
const GLASS_BASE = [14, 15, 20];
// the islands' glass, from the Command Center's tint (colour + strength): set directly on the boxes
// because an inline style outranks every stylesheet, so the tint has to be in it to show at all
function capsuleStyle(settings) {
    let tint = null;
    try {
        const value = settings.get_string('panel-tint-color');
        const k = settings.get_int('panel-tint-opacity') / 100;
        if (k > 0) {
            const rgb = /^#[0-9a-f]{6}$/i.test(value)
                ? [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)) : (accentRGB() ?? [120, 170, 255]);
            tint = GLASS_BASE.map((v, i) => Math.round(v * (1 - k) + rgb[i] * k * 0.55));
        }
    } catch (e) {
        console.warn(`mk-shell-engine: capsule tint: ${e.message}`);
    }
    const [r, g, b] = tint ?? GLASS_BASE;
    return `background-color: rgba(${r}, ${g}, ${b}, 0.88); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 13px; margin: 3px 8px; padding: 0 10px;`;
}            // (the islands' CSS corners; the glass is cut to match)

// The focused app: icon (its own colours), name, and a menu of what you can do
// with its window. Switching crossfades (120 ms); with nothing focused it reads
// "Desktop · WS n" (same capsule, so nothing resizes jarringly).
class ActiveApp {
    constructor() {
        this.button = new PanelMenu.Button(0.0, 'Active app', false);
        this.button.add_style_class_name('mk-active-app');
        this._box = new St.BoxLayout({style_class: 'mk-active-app-box', y_align: Clutter.ActorAlign.CENTER});
        this._iconBin = new St.Bin({y_align: Clutter.ActorAlign.CENTER, width: 18});   // (the same for an app icon and the dot)
        // its natural width (up to 240 px, then cut short by "…"): the pill fits the name,
        // and the glass behind the island follows the island's size (no width animation)
        this._label = new St.Label({style_class: 'mk-active-app-name', y_align: Clutter.ActorAlign.CENTER,
            x_align: Clutter.ActorAlign.CENTER});
        this._label.clutter_text.ellipsize = 3;     // Pango.EllipsizeMode.END
        this._box.add_child(this._iconBin);
        this._box.add_child(this._label);
        this.button.add_child(this._box);
        this._tracker = Shell.WindowTracker.get_default();
        this._ids = [
            [this._tracker, this._tracker.connect('notify::focus-app', () => this._sync(true))],
            [global.workspace_manager, global.workspace_manager.connect('active-workspace-changed', () => this._sync(true))],
            [Main.overview, Main.overview.connect('showing', () => this._sync(false))],
            [Main.overview, Main.overview.connect('hidden', () => this._sync(false))],
        ];
        this.button.menu.connect('open-state-changed', (_m, open) => open && this._fillMenu());
        this._key = null;
        this.button.connect('destroy', () => (this._gone = true));    // (GNOME tears the bar down first at shutdown)
        this._sync(false);
    }

    _sync(animate) {
        if (this._gone)
            return;
        const app = this._tracker.focus_app;
        // no app focused: the capsule stays and says where you are, "Desktop · WS 2"
        this.button.visible = !Main.overview.visible;
        this.onVisible?.(this.button.visible);
        const ws = global.workspace_manager.get_active_workspace_index() + 1;
        const key = app ? `app:${app.get_id()}` : `desk:${ws}`;
        if (key === this._key)
            return;
        this._key = key;
        this._app = app;
        let icon;
        if (app) {
            icon = app.create_icon_texture(18);
            icon.style = '-st-icon-style: requested;';           // the app's real colours
        } else {
            icon = new St.Icon({icon_name: 'user-desktop-symbolic', icon_size: 14});   // a desktop glyph
        }
        this._iconBin.set_child(icon);
        this._label.text = app ? app.get_name() : `Desktop · WS ${ws}`;
        if (animate && St.Settings.get().enable_animations) {
            // only the name and icon crossfade: the capsule (glass behind it) never changes size
            this._box.remove_transition('opacity');
            this._box.opacity = 0;
            this._box.ease({opacity: 255, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
    }

    _window() {
        const win = global.display.focus_window;
        return win && this._app?.get_windows().includes(win) ? win : this._app?.get_windows()[0] ?? null;
    }

    _fillMenu() {
        const menu = this.button.menu, app = this._app;
        menu.removeAll();
        if (!app) {
            menu.addAction('Open Files', () => Gio.AppInfo.launch_default_for_uri(`file://${GLib.get_home_dir()}`, global.create_app_launch_context(0, -1)));
            menu.addAction('Show Apps', () => Main.overview.showApps());
            return;
        }
        const win = this._window();
        // the app's menu, as on a Mac: About, New Window, Preferences, Hide, Force Quit
        menu.addAction(`About ${app.get_name()}`, () => Actions.about(app));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('New Window', () => app.open_new_window(-1));
        menu.addAction('Preferences', () => Actions.preferences(app));
        if (win) {
            // its window: halves, centre, on top
            const windowMenu = new PopupMenu.PopupSubMenuMenuItem('Window');
            const to = part => place(win, partRect(win.get_work_area_current_monitor(), part));
            windowMenu.menu.addAction('Split Left', () => to([0, 0, 0.5, 1]));
            windowMenu.menu.addAction('Split Right', () => to([0.5, 0, 0.5, 1]));
            windowMenu.menu.addAction('Center Stage', () => to([0.1, 0.05, 0.8, 0.9]));
            const onTop = new PopupMenu.PopupSwitchMenuItem('Pin on Top', win.is_above());
            onTop.connect('toggled', (_i, state) => state ? win.make_above() : win.unmake_above());
            windowMenu.menu.addMenuItem(onTop);
            menu.addMenuItem(windowMenu);
        }
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction(`Hide ${app.get_name()}`, () => Actions.hide(app));
        menu.addAction(`Quit ${app.get_name()}`, () => app.request_quit());
        if (Actions.canForceQuit(app)) {
            const force = menu.addAction('Force Quit…', () => Actions.forceQuit(app));
            force.add_style_class_name('mk-danger');
        }
    }

    destroy() {
        for (const [object, id] of this._ids)
            object.disconnect(id);
        this.button.destroy();
    }
}

// The Finder button at the far left: the system menu, as on a Mac. Fedora's own
// emblem by default (its fedora-logo-icon, shown in monochrome), or the MK
// emblem, an apple, the distribution's os-release logo, an image of your own,
// or none; its size; then a label (Finder by default). The finder-* settings
// apply as you change them.
class LogoButton {
    constructor(settings) {
        this._settings = settings;
        this.button = new PanelMenu.Button(0.5, 'System menu', false);   // (centred under it, 6 px from the edge)
        this.button.add_style_class_name('mk-logo-button');
        const box = new St.BoxLayout({style_class: 'mk-logo-box', y_align: Clutter.ActorAlign.CENTER});
        // (the files are symbolic, drawn in the bar's text colour)
        this._iconBin = new St.Bin({y_align: Clutter.ActorAlign.CENTER});
        this._label = new St.Label({style_class: 'mk-logo-label', y_align: Clutter.ActorAlign.CENTER});
        box.add_child(this._iconBin);
        box.add_child(this._label);
        this.button.add_child(box);
        this._ids = LOGO_KEYS.map(k => settings.connect(`changed::${k}`, () => this._sync()));
        this._fillMenu();
        this._sync();
    }

    _logo() {
        const kind = this._settings.get_string('finder-logo-mode');
        const size = this._settings.get_int('finder-icon-size');
        const themed = name => new St.Icon({icon_name: name, icon_size: size, style_class: 'mk-logo-icon'});
        const file = path => new St.Icon({gicon: Gio.FileIcon.new(Gio.File.new_for_path(path)), icon_size: size,
            style_class: 'mk-logo-icon'});
        const mono = icon => {
            // a colour logo as a white glyph: no colour, then lifted toward the bar's text
            icon.add_effect(new Clutter.DesaturateEffect({factor: 1.0}));
            const lift = new Clutter.BrightnessContrastEffect();
            lift.set_brightness(0.45);
            icon.add_effect(lift);
            return icon;
        };
        if (kind === 'none')
            return null;
        if (kind === 'apple')
            return file(GLib.build_filenamev([ICONS, 'mk-apple-symbolic.svg']));
        if (kind === 'mk')
            return file(GLib.build_filenamev([ICONS, 'mk-emblem-symbolic.svg']));
        if (kind === 'custom') {
            const path = this._settings.get_string('finder-custom-logo-path').replace(/^~(?=\/)/, GLib.get_home_dir());
            if (!path || !GLib.file_test(path, GLib.FileTest.EXISTS))
                return themed('image-missing-symbolic');
            // a photo or picture: round by default (an SVG glyph stays as drawn)
            return this._settings.get_boolean('finder-logo-circular') && !/\.svg$/i.test(path)
                ? roundPicture(path, size) : file(path);
        }
        if (kind === 'distro')
            return mono(themed(GLib.get_os_info('LOGO') || 'start-here-symbolic'));
        return mono(themed('fedora-logo-icon'));
    }

    _sync() {
        this._iconBin.set_child(this._logo());
        const text = this._settings.get_string('finder-label-text');
        this._label.text = text;
        this._label.visible = this._settings.get_boolean('finder-show-label') && text !== '';
        this.button.accessible_name = text || 'System menu';
    }

    _fillMenu() {
        const menu = this.button.menu;
        const actions = SystemActions.getDefault();
        // (looked up when chosen, not now: an app installed after login is found too)
        const app = (...ids) => () => launchDesktopId(...ids) ||
            Main.panel._mkIsland?.show({icon: 'dialog-information-symbolic', text: 'That app isn\'t installed'});
        const run = argv => () => launchCommand(argv, {name: argv[0]});
        menu.addAction('About This System', run(['gnome-control-center', 'system']));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('System Settings…', app('org.gnome.Settings.desktop'));
        menu.addAction('App Store…', app('org.gnome.Software.desktop'));
        menu.addAction('Extensions…', app('com.mattjakeman.ExtensionManager.desktop', 'org.gnome.Extensions.desktop'));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('Sleep', () => actions.activateSuspend());
        menu.addAction('Restart…', () => actions.activateRestart());
        menu.addAction('Shut Down…', () => actions.activatePowerOff());
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('Lock Screen', () => actions.activateLockScreen());
        menu.addAction('Log Out…', () => actions.activateLogout());
    }

    destroy() {
        this._ids.forEach(id => this._settings.disconnect(id));
        this.button.destroy();
    }
}

// The left of the bar: one frosted glass pill holding the Finder logo, a divider, Places
// and the workspace dots, and 8 px on, the app you're in (the suite's app pill is a capsule
// of its own that fades away on an empty desktop; the engine's app button gets a pill here).
// Each is a frosted backdrop behind the left box, as wide as its buttons, following them
// as they move, come and go (the left box itself paints nothing).
const ISLAND_GROUPS = [
    ['wack-finder', 'mk-logo', 'wack-logo-menu', '@divider', 'wack-places', 'places-menu', 'wack-workspace-button',
        'activities'],
    ['mk-active-app'],
];
const BLOCK_RADIUS = 13;          // (a pill: half the block's 26 px height)

class LeftIslands {
    constructor(settings, divider) {
        this._divider = divider;
        this._backdrops = ISLAND_GROUPS.map(() => {
            // (decoration only: never takes the pointer or the keyboard)
            const b = new St.Widget({style_class: 'mk-left-island', reactive: false, can_focus: false, track_hover: false,
                visible: false});
            Main.layoutManager.uiGroup.insert_child_below(b, Main.layoutManager.panelBox);
            return b;
        });
        this._unglass = (settings.get_boolean('panel-blur-enabled') && !isActive(BLUR_MY_SHELL))
            ? this._backdrops.map(b => addWallpaperGlass(b, b, PANEL_GLASS, BLOCK_RADIUS)) : [];
        const box = Main.layoutManager.panelBox;
        this._ids = [
            [Main.panel._leftBox, Main.panel._leftBox.connect('notify::allocation', () => this.queue())],
            [Main.panel, Main.panel.connect('notify::visible', () => this.queue())],
            [box, box.connect('notify::translation-y', () => this.queue())],
            [box, box.connect('notify::opacity', () => this.queue())],
            [box, box.connect('notify::visible', () => this.queue())],
            // the Overview: the pills step aside at once (they sit above its layer) and come back after
            [Main.overview, Main.overview.connect('showing', () => this._backdrops.forEach(b => b.hide()))],
            [Main.overview, Main.overview.connect('hidden', () => this.queue())],
        ];
        this._watched = new Map();      // each button followed: actor -> its signal ids
        this.queue();
    }

    // a button's own moves move its island too; a button that goes is simply forgotten
    _watch(actor) {
        if (this._watched.has(actor))
            return;
        this._watched.set(actor, [actor.connect('notify::allocation', () => this.queue()),
            actor.connect('destroy', () => this._watched.delete(actor))]);
    }

    queue() {
        if (this._later)
            return;
        this._later = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._later = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _actors(group) {
        const area = Main.panel.statusArea, left = Main.panel._leftBox;
        return group.map(name => (name === '@divider' ? this._divider : area[name]?.container))
            .filter(a => a && a.get_parent() === left && a.visible);
    }

    _sync() {
        const shown = Main.panel.visible && Main.layoutManager.panelBox.visible && !Main.overview.visible;
        ISLAND_GROUPS.forEach((group, i) => {
            const b = this._backdrops[i];
            const actors = this._actors(group).filter(a => a !== this._divider);
            for (const a of this._actors(group))
                this._watch(a);
            if (!shown || !actors.length) {
                b.hide();
                return;
            }
            let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
            for (const a of this._actors(group)) {
                // (null until it's mapped on the stage and allocated: a button just added, or one
                // whose parent is being re-laid out, is skipped instead of warning in the journal)
                const e = extents(a);
                if (!e || e.width <= 0)
                    continue;
                x1 = Math.min(x1, e.x);
                x2 = Math.max(x2, e.x + e.width);
                y1 = Math.min(y1, e.y);
                y2 = Math.max(y2, e.y + e.height);
            }
            if (!Number.isFinite(x1)) {
                b.hide();
                return;
            }
            b.set_position(Math.round(x1), Math.round(y1) + 3);
            b.set_size(Math.round(x2 - x1), Math.max(1, Math.round(y2 - y1) - 6));
            b.opacity = Main.layoutManager.panelBox.get_paint_opacity();
            b.show();
        });
    }

    destroy() {
        if (this._later)
            global.compositor.get_laters().remove(this._later);
        for (const [a, id] of this._ids)
            a.disconnect(id);
        for (const [a, ids] of this._watched)
            ids.forEach(id => a.disconnect(id));
        this._watched.clear();
        this._unglass.forEach(off => off());
        this._backdrops.forEach(b => b.destroy());
    }
}

// The top bar's menus as floating glass (Finder, Places, the app's menu, and what
// other extensions add): 8 px below the bar, at least 6 px from the screen's edge,
// centred under their button where there's room, frosted over what's behind while
// open, rounded items with a faint hover (stylesheet: .mk-glass-menu). Quick
// Settings, the calendar and the media tile have glass of their own.
const MENU_GLASS = {sigma: 48, brightness: 0.6};
const OWN_GLASS = new Set(['quickSettings', 'dateMenu', 'mk-media']);

class GlassMenus {
    constructor() {
        this._done = new Map();          // menu -> its open-state id
        this._ids = [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox].map(box =>
            [box, box.connect('child-added', () => this._queue())]);
        this._apply();
    }

    _queue() {
        if (this._idle)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._apply();
            return GLib.SOURCE_REMOVE;
        });
    }

    _apply() {
        for (const [name, item] of Object.entries(Main.panel.statusArea)) {
            const menu = item?.menu;
            if (OWN_GLASS.has(name) || !menu?.box || !menu.actor || this._done.has(menu))
                continue;
            menu.box.add_style_class_name('mk-glass-menu');
            menu.actor.add_style_class_name('mk-glass-pointer');
            if (['places-menu', 'mk-logo', 'wack-finder', 'wack-places'].includes(name))
                menu._arrowAlignment = 0.5;
            const id = menu.connect('open-state-changed', (_m, open) => {
                menu._mkUnglass?.();
                menu._mkUnglass = open ? addWallpaperGlass(menu.box, menu.actor, MENU_GLASS, 16, desktopCopy,
                    {overOverview: true}) : null;
            });
            // a button that goes first (its extension switched off, or GNOME locking the screen)
            // takes its menu along: forgotten here, never touched again
            menu.connect('destroy', () => {
                menu._mkUnglass?.();
                this._done.delete(menu);
            });
            this._done.set(menu, id);
        }
    }

    destroy() {
        if (this._idle)
            GLib.source_remove(this._idle);
        for (const [box, id] of this._ids)
            box.disconnect(id);
        for (const [menu, id] of this._done) {
            try {
                menu.disconnect(id);
                menu._mkUnglass?.();
                delete menu._mkUnglass;
                menu.box.remove_style_class_name('mk-glass-menu');
                menu.actor.remove_style_class_name('mk-glass-pointer');
            } catch {}                   // (its button is already gone)
        }
        this._done.clear();
    }
}

// The right island's chevron: tray icons that apps leave there (the
// AppIndicator ones) fold away behind it, like Bartender; a click shows them.
class TrayFold {
    constructor(settings) {
        this._settings = settings;
        this._icon = new St.Icon({icon_name: 'pan-start-symbolic', icon_size: 14});
        this.button = new St.Button({style_class: 'panel-button mk-tray-fold', can_focus: true, accessible_name: 'Tray icons'});
        this.button.set_child(this._icon);
        this.button.connect('destroy', () => (this._gone = true));     // (GNOME Shell quitting takes the bar down first)
        this.button.connect('clicked', () => {
            this._settings.set_boolean('tray-collapsed', !this._settings.get_boolean('tray-collapsed'));
        });
        Main.panel._rightBox.insert_child_at_index(this.button, 0);
        this._ids = [
            [settings, settings.connect('changed::tray-collapsed', () => this._sync())],
            [Main.panel._rightBox, Main.panel._rightBox.connect('child-added', () => this._queue())],
            [Main.panel._rightBox, Main.panel._rightBox.connect('child-removed', () => this._queue())],
        ];
        this._sync();
    }

    _tray() {
        return Object.entries(Main.panel.statusArea)
            .filter(([role, item]) => item && /^appindicator-|ayatana|statusnotifier|tray/i.test(role))
            .map(([, item]) => item.container ?? item);
    }

    _queue() {
        if (this._idle)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync() {
        if (this._gone)
            return;
        const tray = this._tray(), folded = this._settings.get_boolean('tray-collapsed');
        this.button.visible = tray.length > 0;
        this._icon.icon_name = folded ? 'pan-start-symbolic' : 'pan-end-symbolic';
        for (const actor of tray)
            actor.visible = !folded;
    }

    destroy() {
        this._gone = true;
        if (this._idle)
            GLib.source_remove(this._idle);
        for (const [object, id] of this._ids)
            object.disconnect(id);
        for (const actor of this._tray())
            actor.visible = true;
        this.button.destroy();
    }
}

// "Thu Nov 5 · 2:25 PM", in place of GNOME's clock text (GNOME's menu, calendar and all stay).
// The centre capsule as a small Dynamic Island:
//   while something plays: three little equalizer bars and the track's title beside the time
//   the calendar deck (calendar, agenda and tasks, Focus timer, media card) morphs out of the
//   capsule when opened: it grows down from the pill with a spring (280 ms, EASE_OUT_BACK)
class Clock {
    constructor() {
        this._display = Main.panel.statusArea.dateMenu?._clockDisplay;
        if (!this._display)
            throw new Error('no clock in the top bar');
        this._label = new St.Label({style_class: 'mk-clock', y_align: Clutter.ActorAlign.CENTER});
        this._display.get_parent().insert_child_above(this._label, this._display);
        this._display.hide();
        // the island's idle status dot: dim when all is quiet, amber while Do Not Disturb is on
        this._dot = new St.Widget({style_class: 'mk-clock-dot', y_align: Clutter.ActorAlign.CENTER, reactive: false});
        this._display.get_parent().insert_child_above(this._dot, this._label);
        this._notif = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        this._notifId = this._notif.connect('changed::show-banners', () => this._dotSync());
        this._dotSync();
        // (no now-playing here: the round album-art pill on the right is the one media control)
        this._morph();
        this._iface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._wall = new GnomeDesktop.WallClock();
        this._ids = [this._wall.connect('notify::clock', () => this._sync()),
            this._iface.connect('changed::clock-format', () => this._sync())];
        this._sync();
    }

    _dotSync() {
        if (!this._dot)
            return;
        const dnd = !this._notif.get_boolean('show-banners');
        (dnd ? this._dot.add_style_class_name : this._dot.remove_style_class_name).call(this._dot, 'mk-clock-dot-dnd');
    }

    _sync() {
        const h24 = this._iface.get_string('clock-format') === '24h';
        this._label.text = GLib.DateTime.new_now_local().format(h24 ? '%a %b %-e  ·  %H:%M' : '%a %b %-e  ·  %-l:%M %p');
    }

    // ----- now playing, in the capsule
    _buildMedia() {
        this._media = new St.BoxLayout({style_class: 'mk-clock-media', visible: false, y_align: Clutter.ActorAlign.CENTER});
        this._eq = new St.BoxLayout({style_class: 'mk-eq', y_align: Clutter.ActorAlign.CENTER});
        this._bars = [0, 1, 2].map(() => {
            const bar = new St.Widget({style_class: 'mk-eq-bar', y_align: Clutter.ActorAlign.END, height: 4});
            this._eq.add_child(bar);
            return bar;
        });
        this._track = new St.Label({style_class: 'mk-clock-track', y_align: Clutter.ActorAlign.CENTER});
        // the Dynamic Island's playing state: cover art, the title, and three small controls
        this._art = new St.Widget({style_class: 'mk-clock-art', y_align: Clutter.ActorAlign.CENTER, visible: false});
        this._controls = new St.BoxLayout({style_class: 'mk-clock-controls', y_align: Clutter.ActorAlign.CENTER});
        for (const [icon, name, method] of [['media-skip-backward-symbolic', 'Previous', 'previous'],
            ['media-playback-pause-symbolic', 'Pause', 'playPause'], ['media-skip-forward-symbolic', 'Next', 'next']]) {
            const b = new St.Button({style_class: 'mk-clock-control', can_focus: false, accessible_name: name,
                child: new St.Icon({icon_name: icon, icon_size: 12})});
            b.connect('clicked', () => {
                try {
                    this._playing?.[method]?.();
                } catch (e) {
                    console.warn(`mk-shell-engine: capsule media ${name}: ${e.message}`);
                }
                return Clutter.EVENT_STOP;
            });
            this._controls.add_child(b);
        }
        this._media.clip_to_allocation = true;
        this._media.add_child(this._art);
        this._media.add_child(this._eq);
        this._media.add_child(this._track);
        this._media.add_child(this._controls);
        this._label.get_parent().insert_child_below(this._media, this._label);
        this._players = new Map();
        this._seen = new Map();
        // (GNOME's own MPRIS source; if a GNOME version has it differently, the capsule just shows the time)
        import('resource:///org/gnome/shell/ui/mpris.js').then(Mpris => {
            if (!this._media)
                return;
            this._source = new Mpris.MprisSource();
            this._source.connectObject('player-added', (_s, p) => this._watchPlayer(p),
                'player-removed', (_s, p) => this._unwatchPlayer(p), this);
            for (const p of this._source.players ?? [])
                this._watchPlayer(p);
        }).catch(e => console.warn(`mk-shell-engine: capsule media: ${e.message}`));
    }

    _watchPlayer(player) {
        if (this._players.has(player) || /LiveLockScreen|mk.?live.?wallpaper/i.test(player._busName ?? ''))
            return;
        this._players.set(player, player.connect('changed', () => this._syncMedia()));
        this._syncMedia();
    }

    _unwatchPlayer(player) {
        const id = this._players.get(player);
        if (id)
            player.disconnect(id);
        this._players.delete(player);
        this._seen?.delete(player);
        this._syncMedia();
    }

    // what a player has been doing, and for how long: a browser's preview, reel or ad (muted, short or
    // just started) never shows (modules/mediaFilter.js)
    _eligible(player) {
        const proxy = player._playerProxy;
        let lengthUs = 0, volume;
        try {
            lengthUs = Number(proxy?.Metadata?.['mpris:length']?.deepUnpack?.() ?? proxy?.Metadata?.['mpris:length'] ?? 0);
            volume = typeof proxy?.Volume === 'number' ? proxy.Volume : undefined;
        } catch {}
        const now = GLib.get_monotonic_time() / 1000;
        const key = `${player.status}\n${player.trackTitle}\n${lengthUs}`;
        let seen = this._seen.get(player);
        if (seen?.key !== key) {
            seen = {key, since: now};
            this._seen.set(player, seen);
        }
        const steadyMs = now - seen.since;
        const ok = isRealMedia({busName: player._busName, lengthUs, volume, steadyMs});
        if (!ok && steadyMs < STEADY_MS && !this._recheckId) {
            this._recheckId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(STEADY_MS - steadyMs) + 80, () => {
                this._recheckId = 0;
                if (this._media)
                    this._syncMedia();
                return GLib.SOURCE_REMOVE;
            });
        }
        return ok;
    }

    _syncMedia() {
        const playing = [...this._players.keys()].find(p => p.status === 'Playing' && p.trackTitle && this._eligible(p));
        const show = Boolean(playing?.trackTitle);
        if (show) {
            const title = playing.trackTitle;
            this._track.text = title.length > 28 ? `${title.slice(0, 27).trimEnd()}…` : title;
        }
        this._playing = show ? playing : null;
        if (show) {
            // the cover (a local file only: nothing fetched here), else the dancing bars
            const url = playing.trackCoverUrl ?? '';
            const art = /^file:\/\/[^"')]+$/.test(url);
            this._art.visible = art;
            this._eq.visible = !art;
            if (art)
                this._art.style = `background-image: url("${url}");`;
        }
        if (show === this._mediaOpen)
            return;
        this._mediaOpen = show;
        this._morphMedia(show);
        if (show && !this._eqId && !this._art.visible) {
            // the bars dance (a new height every 160 ms, eased): only while something plays
            this._eqId = GLib.timeout_add(GLib.PRIORITY_LOW, 160, () => {
                for (const bar of this._bars)
                    bar.ease({height: 3 + Math.round(Math.random() * 9), duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!show && this._eqId) {
            GLib.source_remove(this._eqId);
            this._eqId = 0;
        }
    }

    // The capsule widens to take the player in, and narrows back to the time alone (200 ms,
    // EASE_OUT_CUBIC): the width is eased, then released to natural so a longer title never clips.
    _morphMedia(open) {
        const media = this._media;
        if (!media)
            return;
        media.remove_all_transitions();
        if (!St.Settings.get().enable_animations) {
            media.set_width(-1);
            media.visible = open;
            media.opacity = 255;
            return;
        }
        if (open) {
            media.set_width(-1);
            const [, natural] = media.get_preferred_width(-1);
            media.set({visible: true, opacity: 0});
            media.set_width(media.width > 0 && media.mapped ? media.width : 0);
            media.ease({width: natural, opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onStopped: () => {
                    if (this._media === media && this._mediaOpen) {
                        media.set_width(-1);
                        media.opacity = 255;
                    }
                }});
        } else {
            media.ease({width: 0, opacity: 0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onStopped: () => {
                    if (this._media === media && !this._mediaOpen) {
                        media.visible = false;
                        media.set_width(-1);
                        media.opacity = 255;
                    }
                }});
        }
    }

    // ----- the deck grows out of the capsule
    _morph() {
        const menu = Main.panel.statusArea.dateMenu?.menu;
        if (!menu?.actor)
            return;
        this._menu = menu;
        this._morphId = menu.connect('open-state-changed', (_m, open) => {
            const actor = menu.actor;
            try {
                if (open && St.Settings.get().enable_animations) {
                    actor.set_pivot_point(0.5, 0);
                    actor.set_scale(0.82, 0.55);
                    actor.ease({scale_x: 1, scale_y: 1, duration: 280, mode: Clutter.AnimationMode.EASE_OUT_BACK,
                        onStopped: () => actor.set_scale(1, 1)});
                } else if (!open) {
                    actor.set_scale(1, 1);
                }
            } catch {}
        });
    }

    destroy() {
        if (this._notifId)
            this._notif.disconnect(this._notifId);
        this._notifId = 0;
        this._dot?.destroy();
        this._dot = null;
        this._wall.disconnect(this._ids[0]);
        this._iface.disconnect(this._ids[1]);
        this._wall.run_dispose?.();
        if (this._eqId)
            GLib.source_remove(this._eqId);
        this._eqId = 0;
        if (this._recheckId)
            GLib.source_remove(this._recheckId);
        this._recheckId = 0;
        for (const [player, id] of this._players ?? [])
            player.disconnect(id);
        this._players?.clear();
        this._source?.disconnectObject(this);
        this._source = null;
        if (this._morphId)
            this._menu.disconnect(this._morphId);
        this._menu?.actor?.set_scale(1, 1);
        this._media?.destroy();
        this._media = null;
        this._label.destroy();
        this._display.show();
    }
}

const TIERS = ['charging', 'conservation', 'high', 'mid', 'low'];

// sysfs, read once per UPower change (no polling): is AC online, is Lenovo conservation on
function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? new TextDecoder().decode(bytes).trim() : null;
    } catch {
        return null;
    }
}

function listDir(path) {
    try {
        const dir = Gio.File.new_for_path(path).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        const names = [];
        let info;
        while ((info = dir.next_file(null)))
            names.push(info.get_name());
        dir.close(null);
        return names;
    } catch {
        return [];
    }
}

// The same rule as apps/common/mkcommon/hardware.py battery(): on AC with conservation on and
// not charging is "Plugged In · Conservation", whatever status string the firmware reports.
export function batteryState() {
    const supplies = '/sys/class/power_supply';
    let ac = null, status = null;
    for (const name of listDir(supplies)) {
        const type = readText(`${supplies}/${name}/type`);
        if (type === 'Mains')
            ac = ac || readText(`${supplies}/${name}/online`) === '1';
        else if (type === 'Battery' && status === null)
            status = readText(`${supplies}/${name}/status`);
    }
    let conservation = null;
    for (const dev of listDir('/sys/bus/platform/drivers/ideapad_acpi')) {
        if (!dev.startsWith('VPC2004'))
            continue;
        const v = readText(`/sys/bus/platform/drivers/ideapad_acpi/${dev}/conservation_mode`);
        if (v !== null)
            conservation = v === '1';
    }
    return {ac, status, conservation, held: !!ac && !!conservation && status !== 'Charging'};
}

// The battery in the bar, tinted by its state: green while charging, a plug-and-shield badge
// while plugged in and held by conservation (never shown as on battery), soft white above
// 50 %, amber from 20 to 50 %, red under 20 % with a pulsing border. GNOME's own indicator,
// read from its own UPower proxy (no polling). GNOME builds that indicator a moment after
// startup, so this waits for it (up to 15 s; a desktop has none).
class BatteryTint extends Module {
    constructor(iconDir) {
        super('battery');
        this._iconDir = iconDir;
        let tries = 30;
        this.timeout(500, () => !this._attach() && --tries > 0);
    }

    _attach() {
        const system = Main.panel.statusArea.quickSettings?._system;
        const proxy = system?._systemItem?._powerToggle?._proxy;
        if (!system || !proxy?.IsPresent)
            return false;
        this._system = system;
        this._proxy = proxy;
        this._toggle = system._systemItem._powerToggle;
        // the badge: a plug inside a shield, beside GNOME's battery icon while conservation holds the charge
        const icon = this._iconDir ? Gio.FileIcon.new(Gio.File.new_for_path(`${this._iconDir}/mk-plug-shield-symbolic.svg`)) : null;
        this._badge = this.own(new St.Icon({style_class: 'system-status-icon mk-batt-badge', visible: false,
            ...(icon ? {gicon: icon} : {icon_name: 'ac-adapter-symbolic'})}));
        this.guard(() => system.add_child(this._badge), 'badge');
        this.connect(proxy, 'g-properties-changed', () => this._sync());
        // (toggling conservation from Control Center changes no UPower property until the charge
        // moves: look again whenever Quick Settings opens)
        const menu = Main.panel.statusArea.quickSettings?.menu;
        if (menu)
            this.connect(menu, 'open-state-changed', (_m, open) => open && this._sync());
        this.onDestroy(() => {
            for (const name of [...TIERS, 'dim'])
                if (usable(this._system))
                    this._system.remove_style_class_name(`mk-batt-${name}`);
            if (this._subtitleSet && usable(this._toggle))
                this._toggle.subtitle = null;
        });
        this._sync();
        return true;
    }

    _sync() {
        if (!usable(this._system))
            return;
        const state = this._proxy.State, pct = this._proxy.Percentage ?? 100;
        const sys = batteryState();
        // UPower: 1 charging, 4 fully charged, 5 pending-charge (plugged in, waiting)
        const tier = sys.held ? 'conservation'
            : state === 1 || state === 5 || (sys.ac && state !== 2) ? 'charging'
                : pct > 50 ? 'high' : pct >= 20 ? 'mid' : 'low';
        for (const name of TIERS)
            this._system.remove_style_class_name(`mk-batt-${name}`);
        this._system.add_style_class_name(`mk-batt-${tier}`);
        this._badge.visible = tier === 'conservation';
        this._system.accessible_name = tier === 'conservation'
            ? `Battery ${Math.round(pct)} %, Plugged In · Conservation` : null;
        // Quick Settings' battery item says it in words too
        if (usable(this._toggle) && 'subtitle' in this._toggle) {
            const text = tier === 'conservation' ? 'Plugged In · Conservation' : null;
            if (text || this._subtitleSet) {
                this._toggle.subtitle = text;
                this._subtitleSet = !!text;
            }
        }
        if (tier === 'conservation' && this._lastTier && this._lastTier !== 'conservation')
            Main.panel._mkIsland?.show({icon: 'battery-level-80-charged-symbolic', text: 'Plugged In · Conservation'});
        this._lastTier = tier;
        this._pulse(tier === 'low');
    }

    // under 20 %: the border breathes (CSS transition between two classes, 900 ms each way)
    _pulse(on) {
        if (on === !!this._pulseId)
            return;
        if (!on) {
            this._pulseId = this.clearSource(this._pulseId);
            this._system.remove_style_class_name('mk-batt-dim');
            return;
        }
        this._pulseId = this.timeout(900, () => {
            if (!usable(this._system))
                return false;
            if (this._system.has_style_class_name('mk-batt-dim'))
                this._system.remove_style_class_name('mk-batt-dim');
            else
                this._system.add_style_class_name('mk-batt-dim');
            return true;
        }, GLib.PRIORITY_LOW);
    }
}

// Status icons that only say a setting is on (Night Light, the power mode)
// stay out of the bar; the toggles in Quick Settings show them. Wi-Fi, Do
// Not Disturb, volume and battery stay.
class QuietIndicators {
    constructor() {
        this._qs = Main.panel.statusArea.quickSettings;
        this._held = [];
        // (GNOME makes some of its indicators a moment after startup: look again as they arrive)
        this._addedId = this._qs?._indicators?.connect('child-added', () => this._hold()) ?? 0;
        this._hold();
    }

    _hold() {
        for (const ind of [this._qs?._nightLight, this._qs?._powerProfiles]) {
            if (!ind || this._held.some(([held]) => held === ind))
                continue;
            ind.visible = false;
            this._held.push([ind, ind.connect('notify::visible', () => ind.visible && (ind.visible = false))]);
        }
    }

    destroy() {
        if (this._addedId)
            this._qs._indicators.disconnect(this._addedId);
        for (const [ind, id] of this._held) {
            ind.disconnect(id);
            ind._syncIndicatorsVisible?.();     // (GNOME's own rule for when it shows)
        }
    }
}

// panel-backdrop-mode: the full-width strip behind the three capsules.
//   none            no strip: the three capsules float over the wallpaper (the default)
//   adaptive-solid  frosted over the live wallpaper on a clean desktop; solid black (200 ms) while an
//                   app window is open on this workspace, the capsules staying crisp on top
//   always-blurred  frosted everywhere, desktop and apps alike
class Backdrop {
    constructor(settings) {
        this._settings = settings;
        this._ids = [
            [settings, settings.connect('changed::panel-backdrop-mode', () => this._sync())],
            [global.display, global.display.connect('notify::focus-window', () => this._queue())],
            [global.workspace_manager, global.workspace_manager.connect('active-workspace-changed', () => this._queue())],
            [Main.overview, Main.overview.connect('showing', () => this._queue())],
            [Main.overview, Main.overview.connect('hidden', () => this._queue())],
        ];
        for (const signal of ['map', 'minimize', 'unminimize', 'destroy', 'size-change'])
            this._ids.push([global.window_manager, global.window_manager.connect(signal, () => this._queue())]);
        this._sync();
    }

    _queue() {
        if (this._idle)
            return;
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    // an app window showing on this workspace, on the primary monitor (the overview doesn't count)
    _covered() {
        if (Main.overview.visible)
            return false;
        const ws = global.workspace_manager.get_active_workspace(), primary = Main.layoutManager.primaryIndex;
        return ws.list_windows().some(w => !w.minimized && w.showing_on_its_workspace() && w.get_monitor() === primary &&
            (w.get_window_type() === Meta.WindowType.NORMAL || w.get_window_type() === Meta.WindowType.DIALOG));
    }

    _maximized() {
        if (Main.overview.visible)
            return false;
        const ws = global.workspace_manager.get_active_workspace(), primary = Main.layoutManager.primaryIndex;
        return ws.list_windows().some(w => !w.minimized && w.get_monitor() === primary && w.showing_on_its_workspace() &&
            (w.is_maximized?.() ?? w.get_maximized() === Meta.MaximizeFlags.BOTH));
    }

    _sync() {
        const mode = this._settings.get_string('panel-backdrop-mode');
        // 'none': no strip at all, the capsules float over the wallpaper
        (mode === 'none' ? Main.panel.remove_style_class_name : Main.panel.add_style_class_name).call(Main.panel, 'mk-backdrop-frost');
        // a maximized window: a solid strip whatever the mode, so the bar reads as one with it instead of
        // capsules over whatever's behind; the capsules float again once nothing is maximized
        const solid = (mode === 'adaptive-solid' && this._covered()) || this._maximized();
        (solid ? Main.panel.add_style_class_name : Main.panel.remove_style_class_name).call(Main.panel, 'mk-backdrop-solid');
    }

    destroy() {
        if (this._idle)
            GLib.source_remove(this._idle);
        this._ids.forEach(([object, id]) => object.disconnect(id));
        Main.panel.remove_style_class_name('mk-backdrop-frost');
        Main.panel.remove_style_class_name('mk-backdrop-solid');
    }
}

export class Panel {
    constructor(settings) {
        this._settings = settings;
        this._parts = [];
        // a tactile press on every top-bar button: it dips to 0.96x and springs back (one capture
        // on the bar, so buttons added later get it too; the click itself is untouched)
        this._pressId = Main.panel.connect('captured-event', (_p, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS || !St.Settings.get().enable_animations)
                return Clutter.EVENT_PROPAGATE;
            let a = event.get_source();
            while (a && a !== Main.panel && !a.has_style_class_name?.('panel-button'))
                a = a.get_parent();
            if (a && a !== Main.panel) {
                a.set_pivot_point(0.5, 0.5);
                a.remove_transition('scale-x');
                a.remove_transition('scale-y');
                a.set_scale(0.96, 0.96);
                a.ease({scale_x: 1, scale_y: 1, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_BACK,
                    onStopped: () => a.set_scale(1, 1)});
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._ids = ['changed::top-bar-style', 'changed::show-active-app', 'changed::blur',
            'changed::panel-blur-enabled', 'changed::panel-tint-color', 'changed::panel-tint-opacity',
            'changed::finder-show-button'].map(
            signal => settings.connect(signal, () => this._rebuild()));
        this._unwatch = watch(() => this._rebuild());        // Blur my Shell on or off
        this._build();
    }

    _build() {
        const panel = Main.panel;
        const style = this._settings.get_string('top-bar-style');
        panel.add_style_class_name(style === 'islands' ? 'mk-islands' : 'mk-edge');
        if (style === 'minimal')
            panel.add_style_class_name('mk-minimal');
        // the capsules' glass is also set directly on the boxes: it shows whatever else the stylesheet does
        if (style === 'islands') {
            for (const box of [panel._centerBox, panel._rightBox])
                box?.set_style(capsuleStyle(this._settings));
        }
        if (!isActive(BLUR_MY_SHELL))
            panel.add_style_class_name('mk-clear');     // (Blur my Shell's panel blur shows through otherwise)
        this._backdrop = new Backdrop(this._settings);
        if (this._settings.get_boolean('panel-blur-enabled') && !isActive(BLUR_MY_SHELL)) {   // (the Command Center's Frosted Glass switch)
            const glass = style !== 'islands' ? [panel] : [panel._centerBox, panel._rightBox];  // (the left: LeftIslands)
            this._unblur = glass.map(actor => addWallpaperGlass(actor, Main.layoutManager.panelBox, PANEL_GLASS,
                style !== 'islands' ? 0 : ISLAND_RADIUS));
        }
        if (this._settings.get_boolean('finder-show-button')) {
            try {
                this._logo = new LogoButton(this._settings);
                panel.addToStatusArea('mk-logo', this._logo.button, 0, 'left');
            } catch (e) {
                console.error(`mk-shell-engine: logo button: ${e.message}`);
            }
        }
        if (this._settings.get_boolean('show-active-app')) {
            try {
                this._app = new ActiveApp();
                panel.addToStatusArea('mk-active-app', this._app.button, -1, 'left');
            } catch (e) {
                console.error(`mk-shell-engine: active app: ${e.message}`);
            }
        }
        try {
            this._tray = new TrayFold(this._settings);
        } catch (e) {
            console.error(`mk-shell-engine: tray fold: ${e.message}`);
        }
        this._orderLeft();
        if (style !== 'edge') {
            try {
                this._islands = new LeftIslands(this._settings, this._divider);
            } catch (e) {
                console.error(`mk-shell-engine: left islands: ${e.message}`);
            }
        }
        // something added to the left later (WACK Shell's logo button after a settings change,
        // Places switched on): put the island back in order
        this._leftId = Main.panel._leftBox.connect('child-added', () => this._queueOrder());
        this._leftGoneId = Main.panel._leftBox.connect('child-removed', () => this._queueOrder());
        // (GNOME destroys the whole bar as it shuts down, then runs what's still queued)
        this._leftDeadId = Main.panel._leftBox.connect('destroy', () => {
            this._barGone = true;
            this._dots = this._dotsBox = this._divider = null;
        });
        this._quiet = new QuietIndicators();
        this._glassMenus = new GlassMenus();
        this._battery = new BatteryTint(ICONS);
        try {
            this._clock = new Clock();
        } catch (e) {
            console.error(`mk-shell-engine: clock: ${e.message}`);
        }
    }

    // The left island, near the corner (Fitts's law: the pointer stops at the
    // screen's edge by itself): the emblem (WACK Shell's menu, when on), a divider,
    // the app you're in (nothing on an empty desktop), the workspace dots, Places.
    // GNOME's own dots (WorkspaceIndicators of WorkspaceDots), dressed after each of
    // GNOME's own updates: up to 4 desktops 6 px dots 5 px apart and an 18 px pill for the
    // current one, from 5 on 5 px / 4 px / 16 px; the others at full size, faint (45 %);
    // the current one in the accent (stylesheet: .mk-ws-active). The pill glides between
    // dots as GNOME's own expansion follows your swipe. The slot fits the dots, eased
    // (120 ms) only when desktops come or go: switching never moves the bar.
    _tintDots(dots) {
        const find = actor => actor.constructor.name === 'WorkspaceIndicators' ? actor
            : actor.get_children().map(find).find(Boolean);
        const box = find(dots);
        if (!box)
            return;                          // (WACK's workspace button draws its own)
        const self = this;
        const update = box._updateExpansion;
        box._updateExpansion = function (...args) {
            const result = update.apply(this, args);
            self._dressDots(box, dots);
            return result;
        };
        this._dotsBox = box;
        this._dressN = -1;
        this._dressDots(box, dots);
    }

    _dressDots(box, slot) {
        const live = box.get_children().filter(d => !d.destroying);
        const n = live.length, few = n <= 4;
        const size = few ? 6 : 5, gap = few ? 5 : 4, pill = few ? 18 : 16;
        for (const dot of box.get_children()) {
            if (!dot._dot)
                continue;
            if (!dot._mkVisuals) {
                // full-size dots, faint when not current (GNOME shrinks them to 0.75 and 50 %)
                dot._mkVisuals = true;
                dot._updateVisuals = function () {
                    this._dot.set({opacity: Math.round((0.45 + 0.55 * this.expansion) * 255), scale_x: 1, scale_y: 1});
                };
                dot._updateVisuals();
            }
            if (dot.width_multiplier !== pill / size)
                dot.width_multiplier = pill / size;
            if (dot.expansion > 0.5)
                dot._dot.add_style_class_name('mk-ws-active');
            else
                dot._dot.remove_style_class_name('mk-ws-active');
        }
        if (n === this._dressN)
            return;                          // (sizes only change with the number of desktops)
        this._dressN = n;
        box.style = `spacing: ${gap}px;`;
        for (const dot of box.get_children())
            dot._dot?.set_style(`min-width: ${size}px; min-height: ${size}px; width: ${size}px; height: ${size}px; ` +
                `border-radius: ${size / 2}px;`);           // (GNOME's theme sets a min-width of 0.5455 em)
        const width = Math.max(1, n - 1) * size + pill + Math.max(0, n - 1) * gap + 16;
        if (this._dotsWidth === undefined || !St.Settings.get().enable_animations) {
            slot.set_width(width);
        } else {
            slot.remove_transition('width');
            slot.ease({width, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
        this._dotsWidth = width;
    }

    _untintDots() {
        const box = this._dotsBox;
        if (!box)
            return;
        this._dotsBox = null;
        this._dotsWidth = undefined;
        try {
            delete box._updateExpansion;     // (the class's own again)
            box.style = null;
            for (const dot of box.get_children()) {
                if (dot._mkVisuals) {
                    delete dot._updateVisuals;
                    delete dot._mkVisuals;
                    dot._updateVisuals();
                }
                dot._dot?.set_style(null);
                dot._dot?.remove_style_class_name('mk-ws-active');
            }
            box._updateExpansion();
        } catch {}                           // (already gone with the bar)
    }

    _unanchor(dots) {
        this._untintDots();
        try {
            dots.remove_style_class_name('mk-ws-anchor');
            dots.clip_to_allocation = false;
            dots.set_width(-1);
        } catch {}                 // (already gone with its extension)
    }

    _queueOrder() {
        if (this._orderIdle || this._barGone)
            return;
        this._orderIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._orderIdle = 0;
            this._orderLeft();
            return GLib.SOURCE_REMOVE;
        });
    }

    _orderLeft() {
        if (this._barGone)
            return;
        const left = Main.panel._leftBox, area = Main.panel.statusArea;
        this._divider ??= new St.Widget({style_class: 'mk-island-divider', y_align: Clutter.ActorAlign.CENTER});
        if (!this._divider.get_parent())
            left.add_child(this._divider);
        // the emblem (WACK Shell's menu), Places, a divider, the workspace dots, then the app (none on an empty desktop)
        // (the dots: WACK Shell's workspace button when it's on, GNOME's own otherwise)
        const dotsItem = area['wack-workspace-button'] ?? area.activities;
        // the logo: WACK Shell's when it shows one, MK's otherwise (never both)
        // (and never two Finders, Places or app pills: WACK Sonoma Live Lockscreen's own top bar
        // pieces, when it shows them, win over the engine's; it hides GNOME's Places itself)
        const shown = name => area[name] && area[name].container.get_parent() === left;
        const wack = area['wack-logo-menu'];
        if (area['mk-logo'])
            area['mk-logo'].container.visible = !shown('wack-finder') &&
                !(wack && wack.container.get_parent() === left && wack.visible);
        // (the suite owns the app indicator: with its own switched off, there's none at all)
        if (area['mk-active-app'])
            area['mk-active-app'].container.visible = !shown('wack-app-indicator') && !isActive(UNIFIED);
        const order = [area['wack-finder']?.container, area['mk-logo']?.container, area['wack-logo-menu']?.container,
            this._divider, area['wack-places']?.container, area['places-menu']?.container,
            area['wack-workspace-button']?.container, area.activities?.container,
            area['wack-app-indicator']?.container, area['mk-active-app']?.container]
            .filter(a => a && a.get_parent() === left);
        order.forEach((actor, i) => left.set_child_at_index(actor, i));
        // the divider sits inside the brand island, between the logo and Places (when both show)
        const placesShown = ['wack-places', 'places-menu'].some(n => shown(n) && area[n].container.visible);
        const logoShown = ['wack-finder', 'mk-logo', 'wack-logo-menu'].some(n => shown(n) && area[n].container.visible);
        this._divider.visible = placesShown && logoShown;
        this._islands?.queue();
        // the dots sit in a slot of their own size (64 px for WACK's button): the active dot morphs inside it, the
        // capsule never moves (it shifted while swiping between workspaces)
        const dots = dotsItem;
        if (this._dots && this._dots !== dots)
            this._unanchor(this._dots);
        this._dots = dots;
        if (dots && !dots.has_style_class_name('mk-ws-anchor')) {
            dots.add_style_class_name('mk-ws-anchor');
            dots.clip_to_allocation = true;
            dots.set_width(64);                 // (a panel button sizes itself; GNOME's dots resize it to fit)
            this._tintDots(dots);
        }
    }

    _teardown() {
        if (!this._barGone) {
            for (const id of [this._leftId, this._leftGoneId, this._leftDeadId].filter(Boolean))
                Main.panel._leftBox.disconnect(id);
        }
        this._leftId = this._leftGoneId = this._leftDeadId = 0;
        if (this._orderIdle)
            GLib.source_remove(this._orderIdle);
        this._orderIdle = 0;
        this._islands?.destroy();
        this._islands = null;
        this._divider?.destroy();
        this._divider = null;
        if (this._dots)
            this._unanchor(this._dots);
        this._dots = null;
        this._tray?.destroy();
        this._quiet?.destroy();
        this._battery?.destroy();
        this._glassMenus?.destroy();
        this._glassMenus = null;
        this._logo?.destroy();
        this._tray = this._quiet = this._battery = this._logo = null;
        this._backdrop?.destroy();
        this._backdrop = null;
        Main.panel.remove_style_class_name('mk-islands');
        Main.panel.remove_style_class_name('mk-clear');
        Main.panel.remove_style_class_name('mk-edge');
        Main.panel.remove_style_class_name('mk-minimal');
        for (const box of [Main.panel._centerBox, Main.panel._rightBox])
            box?.set_style(null);
        for (const off of this._unblur ?? [])
            off();
        this._unblur = null;
        this._app?.destroy();
        this._clock?.destroy();
        this._app = this._clock = null;
    }

    _rebuild() {
        this._teardown();
        this._build();
    }

    destroy() {
        if (this._pressId)
            Main.panel.disconnect(this._pressId);
        this._pressId = 0;
        this._unwatch();
        for (const id of this._ids)
            this._settings.disconnect(id);
        this._teardown();
    }
}
