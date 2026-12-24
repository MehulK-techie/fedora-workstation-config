// MK Shell Engine: a border around the window you're working in, following the window's corners, just
// above it in the stacking (so a window over it still covers it), on floating and tiled windows. Never on a
// maximized or full-screen window, in the overview, not while workspaces slide, not on dialogs or menus.
// Its look is yours, live (MK Settings > Shell & Presets > Window border), under
// org.gnome.shell.extensions.mk-shell-engine: focus-ring (on or off), focus-ring-style (hairline, accent,
// glow, off), focus-ring-color (auto: from the accent, which follows the wallpaper; white; or #rrggbb),
// focus-ring-width (1-3 px) and focus-ring-opacity (10-80 %).
//
// Cost: one non-reactive actor (the glow: a few more inside it), moved only when the focused window moves,
// resizes or changes.
import Meta from 'gi://Meta';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { accentRGB, onAccentChanged } from './colour.js';
import { isWallpaperWindow } from './wallpaperWindow.js';

const SLACK = 2;            // px: this close to the work area on every side counts as filling it
const RADIUS = 12;          // libadwaita's window corners
const KEYS = ['focus-ring', 'focus-ring-style', 'focus-ring-color', 'focus-ring-width', 'focus-ring-opacity'];
const GLOW = [0.42, 0.28, 0.17, 0.09, 0.04];        // the glow's rings from the window outwards, 2 px each
const TYPES = [Meta.WindowType.NORMAL];

export class FocusRing {
    constructor(settings) {
        this._settings = settings;
        this._ring = new St.Widget({name: 'mk-focus-ring', reactive: false, can_focus: false, opacity: 0, visible: false,
            layout_manager: new Clutter.FixedLayout()});
        this._glow = [];
        global.window_group.add_child(this._ring);
        this._paint();
        this._accentOff = onAccentChanged(() => this._paint());
        // (and on every restack: Mutter re-orders its window actors and would leave the outline on top)
        global.display.connectObject('notify::focus-window', () => this._follow(), 'restacked', () => this._sync(), this);
        global.window_manager.connectObject('switch-workspace', () => this._pauseForSlide(), this);
        Main.overview.connectObject('showing', () => this._hide(), 'hidden', () => this._sync(), this);
        settings.connectObject(...KEYS.flatMap(key => [`changed::${key}`, () => {
            this._paint();
            this._sync();
        }]), this);
        this._follow();
    }

    // [r, g, b] of the border: the hairline takes only a tint of the accent, the others all of it
    _colour(style) {
        const chosen = this._settings.get_string('focus-ring-color');
        const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(chosen);
        if (hex)
            return hex.slice(1).map(part => parseInt(part, 16));
        if (chosen === 'white')
            return [255, 255, 255];
        const accent = accentRGB() ?? [120, 170, 255];
        return style === 'hairline' ? accent.map(c => Math.round(c + (255 - c) * 0.6)) : accent;
    }

    _paint() {
        const s = this._settings;
        this._style = s.get_boolean('focus-ring') ? s.get_string('focus-ring-style') : 'off';
        this._width = s.get_int('focus-ring-width');
        const colour = this._colour(this._style).join(','), opacity = s.get_int('focus-ring-opacity') / 100;
        // (borders only: St draws a box-shadow as a blurred fill of the whole box, and on an empty box over
        // a window that tinted the entire window; so the glow is a few rings, each fainter than the last)
        const border = (width, alpha, radius) =>
            `border: ${width}px solid rgba(${colour},${alpha.toFixed(3)}); border-radius: ${radius}px;`;
        this._ring.style = border(this._width, opacity, RADIUS + this._width);
        for (const ring of this._glow)
            ring.destroy();
        this._glow = this._style !== 'glow' ? [] : GLOW.map((share, i) => {
            const ring = new St.Widget({reactive: false, can_focus: false,
                style: border(2, share * opacity, RADIUS + this._width + 2 * (i + 1))});
            this._ring.add_child(ring);
            return ring;
        });
    }

    _follow() {
        this._win?.disconnectObject(this);
        this._win = global.display.focus_window;
        this._win?.connectObject('position-changed', () => this._sync(), 'size-changed', () => this._sync(),
            'notify::maximized-horizontally', () => this._sync(), 'notify::maximized-vertically', () => this._sync(),
            'notify::fullscreen', () => this._sync(), 'notify::minimized', () => this._sync(),
            'unmanaged', () => this._follow(), this);
        this._sync();
    }

    _wanted(win) {
        if (!win || this._style === 'off' || Main.overview.visible || this._sliding)
            return false;
        if (!TYPES.includes(win.window_type) || win.minimized || win.fullscreen || isWallpaperWindow(win))
            return false;
        if (win.maximized_horizontally && win.maximized_vertically)
            return false;                            // (maximized: every pixel is the window's)
        // Spotify (and others that draw their own title bar) come back as big as the screen without saying
        // they're maximized: only the outline's top edge was left to see, a stray blue line under the bar
        const r = win.get_frame_rect(), area = win.get_work_area_current_monitor();
        if (r.x <= area.x + SLACK && r.y <= area.y + SLACK && r.x + r.width >= area.x + area.width - SLACK &&
            r.y + r.height >= area.y + area.height - SLACK)
            return false;
        return win.get_workspace() === global.workspace_manager.get_active_workspace() || win.is_on_all_workspaces();
    }

    // RECT and MARGIN px around it, but never past the work area: where a tiled window touches the bar or
    // the screen's edge, the border runs just inside it
    _around(rect, area, margin) {
        const inside = rect.y >= area.y && rect.x >= area.x;
        const x1 = Math.max(rect.x - margin, inside ? area.x : -Infinity), y1 = Math.max(rect.y - margin, inside ? area.y : -Infinity);
        const x2 = Math.min(rect.x + rect.width + margin, Math.max(rect.x + rect.width, area.x + area.width));
        const y2 = Math.min(rect.y + rect.height + margin, Math.max(rect.y + rect.height, area.y + area.height));
        return [x1, y1, x2 - x1, y2 - y1];
    }

    _sync() {
        try {
            const win = this._win;
            if (!this._wanted(win)) {
                this._hide();
                return;
            }
            const actor = win.get_compositor_private();
            if (!actor) {
                this._hide();
                return;
            }
            const rect = win.get_frame_rect(), area = win.get_work_area_current_monitor();
            const [x, y, w, h] = this._around(rect, area, this._width);
            this._ring.set_position(x, y);
            this._ring.set_size(w, h);
            this._glow.forEach((ring, i) => {
                const [gx, gy, gw, gh] = this._around(rect, area, this._width + 2 * (i + 1));
                // (St places children inside the border)
                ring.set_position(gx - x - this._width, gy - y - this._width);
                ring.set_size(gw, gh);
            });
            // just above its window: windows stacked over it still cover the outline
            if (actor.get_parent() === global.window_group)
                global.window_group.set_child_above_sibling(this._ring, actor);
            else
                global.window_group.set_child_above_sibling(this._ring, null);
            if (!this._ring.visible || this._ring.opacity < 255) {
                this._ring.show();
                this._ring.ease({opacity: 255, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }
        } catch {
            this._hide();                            // (a window going away as it's read)
        }
    }

    _hide() {
        this._ring.remove_all_transitions();
        this._ring.opacity = 0;
        this._ring.hide();
    }

    // workspaces sliding: the windows move inside the slide, the outline would stay behind
    _pauseForSlide() {
        this._sliding = true;
        this._hide();
        if (this._slideId)
            GLib.source_remove(this._slideId);
        this._slideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 480, () => {
            this._slideId = 0;
            this._sliding = false;
            this._follow();
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._slideId)
            GLib.source_remove(this._slideId);
        this._slideId = 0;
        this._accentOff?.();
        this._win?.disconnectObject(this);
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._ring.destroy();
    }
}
