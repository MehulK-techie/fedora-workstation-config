// MK Shell Engine: changing the wallpaper, with a cross-fade.
//
// Super+W (`wallpaper-shuffle`) opens the grid to pick one (wallpaperGrid.js), Super+Shift+W
// (`wallpaper-random`) takes another one at once; every N minutes (`wallpaper-shuffle-minutes`, 0 = never)
// shows the next picture from ~/Pictures/Wallpapers and MK's own. bin/mk-wallpaper says which, in a
// process of its own. GNOME itself then loads the picture and cross-fades to it, behind every window; its
// fade takes a second, here it's 240 ms (the running fade is told so: nothing of GNOME's is replaced).
// The Overview's blurred copy (overviewBlur.js) is made after it, when nothing moves any more.
//
// A press while a change is under way counts: it comes right after. A picture that can't be read changes
// nothing. With animations off it just switches. While a live video wallpaper plays (it covers the still
// one) the shuffle says so and leaves it be.
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { WallpaperGrid } from './wallpaperGrid.js';
import { addKey, removeKey } from './keys.js';
import { moving } from './motion.js';

const HELPER = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'mk-wallpaper']);
const FADE = 240;
const PATIENCE = 4000;                             // ms: GNOME says nothing when a picture won't load
const LIVE_CLONE = 'mk-live-wallpaper';           // WACK's desktop.js names its live wallpaper this

// the top bar's wallpaper button: opens the grid once its click is over (as the eyedropper)
const WallpaperButton = GObject.registerClass(class MkWallpaperButton extends PanelMenu.Button {
    constructor(onClick) {
        super(0.5, 'Wallpapers', true);
        this.add_child(new St.Icon({icon_name: 'preferences-desktop-wallpaper-symbolic', style_class: 'system-status-icon'}));
        this.connect('button-press-event', () => Clutter.EVENT_STOP);
        this.connect('button-release-event', () => {
            if (!this._clickId) {
                this._clickId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    this._clickId = 0;
                    onClick();
                    return GLib.SOURCE_REMOVE;
                });
            }
            return Clutter.EVENT_STOP;
        });
        // (a click still pending when the button goes, as the screen locks, is dropped: it would
        // otherwise start the overlay on a module that has already stopped)
        this.connect('destroy', () => {
            if (this._clickId)
                GLib.source_remove(this._clickId);
            this._clickId = 0;
        });
    }
});

export class WallpaperEngine {
    constructor(settings) {
        this._settings = settings;
        this._timers = new Set();
        this._background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._backgroundId = this._background.connect('changed::picture-uri', () => (this._up = null));   // (changed by you, or by us)
        // Super+W: the grid, to pick one (the timer and Shuffle take one without asking)
        this._carousel = new WallpaperGrid(settings, path => this.show(path), () => this.random());
        // (registered once; only a binding that took is removed again: removing one that never took
        // logged "Trying to remove non-existent keybinding")
        this._hasWallpaperBinding = false;
        try {
            const action = addKey('wallpaper-shuffle', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP, () => this._openCarousel());
            this._hasWallpaperBinding = action !== Meta.KeyBindingAction.NONE;
            if (!this._hasWallpaperBinding)
                console.warn('mk-shell-engine: Super+W (wallpaper-shuffle) could not be registered: the top-bar button still opens the grid');
        } catch (e) {
            console.warn(`mk-shell-engine: wallpaper key: ${e.message}`);
        }
        // Super+Shift+W: another one at once
        addKey('wallpaper-random', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => this.random());
        // the same grid, one click away: a button in the top bar beside the eyedropper
        try {
            if (!(settings.settings_schema.has_key('top-bar-tools') && settings.get_boolean('top-bar-tools')))
                throw new Error('off (top-bar-tools)');
            this._button = new WallpaperButton(() => this._openCarousel());
            Main.panel.statusArea['mk-wallpaper-grid']?.destroy();   // (one left by a run that didn't stop)
            Main.panel.addToStatusArea('mk-wallpaper-grid', this._button, 0, 'right');
        } catch (e) {
            if (this._button)
                console.warn(`mk-shell-engine: wallpaper button: ${e.message}`);
        }
        settings.connectObject('changed::wallpaper-shuffle-minutes', () => this._schedule(), this);
        this._schedule();
    }

    _later(ms, fn) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timers.delete(id);
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
    }

    _schedule() {
        if (this._intervalId)
            GLib.source_remove(this._intervalId);
        this._intervalId = 0;
        const minutes = this._settings.get_int('wallpaper-shuffle-minutes');
        if (minutes > 0) {
            this._intervalId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, minutes * 60, () => {
                if (!Main.sessionMode.isLocked)
                    this.shuffle();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _notice(text, icon = 'preferences-desktop-wallpaper-symbolic') {
        Main.panel._mkIsland?.show({icon, text});
    }

    // (MK Control Center's button, through the D-Bus bridge)
    openGrid() {
        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._timers.delete(id);
            this._openCarousel();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
    }

    _openCarousel() {
        if (this._carousel.shown) {                  // (the key again: closed)
            this._carousel.close();
            return;
        }
        if (Main.layoutManager._backgroundGroup?.get_children().some(c => c.name === LIVE_CLONE)) {
            this._notice('A live wallpaper is playing: switch it off to change pictures');
            return;
        }
        this._carousel.open();
    }

    // Shuffle: any one of them
    random() {
        this._run(['random', '--json']);
    }

    // the timer's: the next picture, no questions
    shuffle() {
        this._run(['next', '--json']);
    }

    // the grid's pick
    show(path) {
        this._run(null, path);
    }

    // ARGS for mk-wallpaper, which answers with a picture; or PATH, a picture already chosen
    async _run(args, path = null) {
        if (Main.layoutManager._backgroundGroup?.get_children().some(c => c.name === LIVE_CLONE)) {
            this._notice('A live wallpaper is playing: switch it off to change pictures');
            return;
        }
        if (this._busy) {
            this._next = [args, path];               // (the last one asked for, right after this one)
            return;
        }
        this._busy = true;
        this._cancel = new Gio.Cancellable();
        const cancel = this._cancel;
        try {
            const pick = path ?? await this._ask(args, cancel);
            if (pick && !cancel.is_cancelled())
                await this._change(pick, cancel);
        } catch (e) {
            if (!cancel.is_cancelled())
                this._notice(e.message);
        }
        if (cancel.is_cancelled())
            return;                                  // (switched off meanwhile)
        this._busy = false;
        const next = this._next;
        this._next = null;
        if (next)
            this._run(...next);
    }

    _ask(args, cancel) {
        return new Promise((done, fail) => {
            let proc;
            // (the one we last put up: GNOME may not have written it down yet)
            const from = this._up ? ['--from', this._up] : [];
            try {
                proc = Gio.Subprocess.new([HELPER, ...args, ...from], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            } catch {
                fail(new Error('mk-wallpaper is missing: run mk sync'));
                return;
            }
            proc.communicate_utf8_async(null, cancel, (p, res) => {
                try {
                    const info = JSON.parse(p.communicate_utf8_finish(res)[1]);
                    if (info.path)
                        done(info.path);
                    else
                        fail(new Error('No pictures: add some to Pictures/Wallpapers'));
                } catch {
                    fail(new Error('The next wallpaper didn\'t load'));
                }
            });
        });
    }

    // is it a picture at all? (its header, read off the main thread)
    _isPicture(path, cancel) {
        return new Promise(done => GdkPixbuf.Pixbuf.get_file_info_async(path, cancel, (_o, res) => {
            try {
                done(Boolean(GdkPixbuf.Pixbuf.get_file_info_finish(res)[0]));
            } catch {
                done(false);
            }
        }));
    }

    async _change(path, cancel) {
        const uri = Gio.File.new_for_path(path).get_uri(), bg = this._background;
        if (['picture-uri', 'picture-uri-dark'].every(key => bg.get_string(key) === uri))
            return;
        if (!await this._isPicture(path, cancel))
            throw new Error('That picture can\'t be read');
        if (cancel.is_cancelled())
            return;
        const faded = this._fade(cancel);
        for (const key of ['picture-uri', 'picture-uri-dark'])
            bg.set_string(key, uri);
        bg.set_string('picture-options', 'zoom');
        this._up = path;
        this._notice(GLib.path_get_basename(path).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
        await faded;
    }

    // resolves once every monitor has faded to the new picture
    _fade(cancel) {
        const managers = Main.layoutManager._bgManagers ?? [];
        const swapped = managers.map(manager => new Promise(done => {
            const old = manager.backgroundActor;
            let id = manager.connect('changed', () => {
                manager.disconnect(id);
                id = 0;
                // (GNOME starts its fade right after this signal)
                Promise.resolve().then(() => {
                    const fade = cancel.is_cancelled() ? null : old.get_transition('opacity');
                    fade?.set_duration(FADE);
                    fade?.set_progress_mode(Clutter.AnimationMode.EASE_IN_OUT_QUAD);
                    done();
                });
            });
            this._later(PATIENCE, () => {
                if (id)
                    manager.disconnect(id);
                done();
            });
        }));
        return Promise.all(swapped).then(() => new Promise(done => {
            if (cancel.is_cancelled())
                done();
            else
                this._later(moving() ? FADE : 0, done);
        }));
    }

    destroy() {
        try {
            this._button?.destroy();
        } catch {}
        this._button = null;
        this._carousel?.destroy();
        this._cancel?.cancel();
        for (const id of this._timers)
            GLib.source_remove(id);
        this._timers.clear();
        if (this._intervalId)
            GLib.source_remove(this._intervalId);
        this._intervalId = 0;
        this._next = null;
        if (this._hasWallpaperBinding)
            removeKey('wallpaper-shuffle');
        this._hasWallpaperBinding = false;
        removeKey('wallpaper-random');
        this._background.disconnect(this._backgroundId);
        this._settings.disconnectObject(this);
    }
}
