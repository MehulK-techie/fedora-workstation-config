import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { DockGlow } from './dockGlow.js';
import { Welcome } from './welcome.js';
import { TimerPill } from './timerPill.js';
import { TaskBadge } from './taskBadge.js';
import { SwitcherAnimation } from './switcher.js';
import { OsdStack } from './osdStack.js';
import { Accent } from './accent.js';
import { SystemMonitor } from './systemMonitor.js';
import { MediaTile } from './mediaTile.js';
import { FocusHelper } from './focus.js';
import { AppNap } from './appNap.js';
import { LockScene } from './lockScene.js';
import { EmojiBoard, bindEmojiBoard, unbindEmojiBoard } from './emojiBoard.js';
import { WorkspacePurge, bindWorkspacePurge, unbindWorkspacePurge } from './workspacePurge.js';
import { RadioMemory } from './radios.js';
import { ClipboardHistory, bindClipboardHistory, unbindClipboardHistory } from './clipboardHistory.js';
import { LiveWallpaper } from './liveWallpaper.js';

const SCREENSHOT_KEYS = ['show-screenshot-ui', 'screenshot'];

const USER_BRAND = GLib.build_filenamev([GLib.get_user_config_dir(), 'mk-workstation', 'brand.conf']);
const DEFAULT_BRAND = GLib.build_filenamev([GLib.get_user_data_dir(), 'mk-workstation', 'config', 'brand.conf']);

// The short tag from brand.conf (yours first, then the installed default).
function brandShort() {
    for (const path of [USER_BRAND, DEFAULT_BRAND]) {
        try {
            const [ok, bytes] = GLib.file_get_contents(path);
            const match = ok && new TextDecoder().decode(bytes).match(/^SHORT=(.*)$/m);
            if (match && match[1].trim())
                return match[1].trim();
        } catch (e) {
            // missing file: try the next one
        }
    }
    return 'MK';
}

// Module state survives disable/enable (screen lock, extension reloads) but
// not a new login, which starts a new gnome-shell process.
let greetedThisLogin = false;

// How long this gnome-shell process has run (from /proc), in seconds.
function shellAgeSeconds() {
    try {
        const [, stat] = GLib.file_get_contents('/proc/self/stat');
        const fields = new TextDecoder().decode(stat).split(') ')[1].split(' ');
        const startTicks = Number(fields[19]);  // field 22: starttime, in clock ticks
        const [, up] = GLib.file_get_contents('/proc/uptime');
        return Number(new TextDecoder().decode(up).split(' ')[0]) - startTicks / 100;
    } catch (e) {
        return Infinity;
    }
}

export default class MKIndicatorExtension extends Extension {
    // One part failing to start never stops the others (and never leaves the desktop half-built):
    // it is logged once and skipped.
    _safe(name, fn) {
        try {
            fn();
        } catch (e) {
            console.error(`mk-indicator: ${name} didn't start: ${e.message}\n${e.stack}`);
            this._failed = [...(this._failed ?? []), name];
        }
    }

    enable() {
        this._indicator = new St.Button({
            style_class: 'panel-button',
            can_focus: false,
            reactive: true,
            track_hover: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: 'padding: 0 5px; margin: 0 2px; background: transparent; border: none; box-shadow: none;'
        });

        // Translucent aesthetic monogram
        this._label = new St.Label({
            text: brandShort(),
            y_align: Clutter.ActorAlign.CENTER,
            style: 'font-weight: 700; font-size: 10px; letter-spacing: 2px; color: rgba(255, 255, 255, 0.25);'
        });

        this._indicator.set_child(this._label);

        this._indicator.connect('notify::hover', () => {
            if (this._indicator.hover) {
                this._label.set_style('font-weight: 700; font-size: 10px; letter-spacing: 2px; color: rgba(255, 255, 255, 0.85); transition-duration: 200ms;');
            } else {
                this._label.set_style('font-weight: 700; font-size: 10px; letter-spacing: 2px; color: rgba(255, 255, 255, 0.25); transition-duration: 250ms;');
            }
        });

        Main.panel._rightBox.insert_child_at_index(this._indicator, 0);

        // `mk rename` and the Companion's menu rewrite this file: follow it live.
        this._brandMonitor = Gio.File.new_for_path(USER_BRAND)
            .monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._brandMonitor.connect('changed', () => this._label?.set_text(brandShort()));

        // The dock auto-hides on the desktop, but Dash to Dock always shows it
        // in the overview, on top of window titles. Fade it out there too.
        // Only its opacity changes while the overview animates: hiding or
        // showing the dock re-lays it out, and doing that mid-animation froze
        // a frame for ~300 ms. That happens once the animation is over.
        this._overviewIds = [
            Main.overview.connect('showing', () => {
                this._dockGlow?.resetMagnify();
                this._fadeDocks(0);
            }),
            Main.overview.connect('shown', () => this._docks().forEach(dock => dock.hide())),
            Main.overview.connect('hidden', () => {
                this._docks().forEach(dock => {
                    dock.opacity = 0;
                    dock.show();
                });
                this._fadeDocks(255);
            }),
        ];

        // Dock icons glow in their app's own colour and magnify on hover.
        // This extension stays loaded on the lock screen (metadata session-modes),
        // so unlocking doesn't rebuild everything: pause the dock parts while
        // locked and pick them up again after.
        // Accent first: the other parts read its colour.
        this._safe('accent', () => {
            this._accent = new Accent();
            this._accent.enable(() => this._timerPill?.repaint());
        });
        this._safe('welcome', () => {
            this._welcome = new Welcome();
            this._welcome.enable();
        });
        this._safe('timerPill', () => {
            this._timerPill = new TimerPill();
            this._timerPill.enable();
        });
        this._safe('taskBadge', () => {
            this._taskBadge = new TaskBadge();
            this._taskBadge.enable();
        });
        this._safe('switcher', () => {
            this._switcher = new SwitcherAnimation();
            this._switcher.enable();
        });
        this._safe('osdStack', () => {
            this._osdStack = new OsdStack();
            this._osdStack.enable();
        });
        this._safe('sysMonitor', () => {
            this._sysMonitor = new SystemMonitor();
            this._sysMonitor.enable();
        });
        this._safe('media', () => {
            this._media = new MediaTile();
            this._media.enable();
        });
        this._safe('focus', () => {
            this._focus = new FocusHelper();
            this._focus.enable();
        });
        this._safe('appNap', () => {
            this._appNap = new AppNap();
            this._appNap.enable();
        });
        this._emoji = new EmojiBoard(this.path);
        try {
            bindEmojiBoard(this, this._emoji);
        } catch (e) {
            console.warn(`mk-indicator: emoji board key: ${e.message}`);  // schema not compiled yet
        }
        this._safe('radios', () => {
            this._radios = new RadioMemory();
            this._radios.enable();
        });
        this._purge = new WorkspacePurge();
        try {
            bindWorkspacePurge(this, this._purge);
        } catch (e) {
            console.warn(`mk-indicator: workspace purge key: ${e.message}`);
        }
        // GNOME lets the screenshot keys work on the lock screen; keep them to
        // the unlocked desktop (the lock screen's own UI is all they'd show,
        // but nothing should be captured or opened until you're signed in).
        const unlocked = Shell.ActionMode.ALL &
            ~(Shell.ActionMode.LOGIN_SCREEN | Shell.ActionMode.LOCK_SCREEN | Shell.ActionMode.UNLOCK_SCREEN);
        for (const name of SCREENSHOT_KEYS)
            Main.wm.allowKeybinding(name, unlocked);
        this._safe('liveWallpaper', () => {
            this._liveWallpaper = new LiveWallpaper();
            this._liveWallpaper.enable();
        });
        this._safe('clipboard history', () => {
            this._clipboardHistory = new ClipboardHistory();
            bindClipboardHistory(this, this._clipboardHistory);
        });
        this._sessionId = Main.sessionMode.connect('updated', () => this._onSessionMode());
        this._onSessionMode();

        // Blur my Shell can blur the top bar before the wallpaper is loaded at
        // login and then shows no blur until the next unlock. Rebuild its panel
        // blur once, after the shell has finished starting up. Not on unlock:
        // a second rebuild there was a visible hitch.
        // Greet the moment extensions have stopped loading (usually right
        // away); fix the top-bar blur only after the animation, so nothing
        // redraws underneath it. Once per login: also when this extension
        // loads a moment after the shell finished starting (a slow login,
        // extensions enabled late), which used to skip the greeting.
        const greetOnce = () => {
            if (greetedThisLogin)
                return;
            greetedThisLogin = true;
            this._welcome?.whenSettled(() => {
                this._welcome?.greet(false);
                this._greetId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3600, () => {
                    this._greetId = 0;
                    this._refreshBlur();
                    return GLib.SOURCE_REMOVE;
                });
            });
        };
        if (Main.layoutManager._startingUp) {
            this._startupId = Main.layoutManager.connect('startup-complete', () => {
                Main.layoutManager.disconnect(this._startupId);
                this._startupId = 0;
                greetOnce();
                this._settleDocksAfterLogin();
            });
        } else if (shellAgeSeconds() < 90 && !Main.sessionMode.isLocked) {
            greetOnce();
            this._settleDocksAfterLogin();
        }
    }

    // The lock screen shows nothing of the session: no notifications and no
    // media player (GNOME shows players whatever the notification setting).
    // Its notification box is built a moment after locking: find it, hide
    // it, and keep it hidden for as long as it exists.
    _quietLockScreen() {
        if (this._quietId)
            GLib.source_remove(this._quietId);
        let tries = 0;
        this._quietId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            const box = Main.screenShield?._dialog?._notificationsBox;
            if (box) {
                box.hide();
                box.connectObject('notify::visible', () => box.visible && box.hide(), this);
            }
            if (box || ++tries > 50) {
                this._quietId = 0;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _onSessionMode() {
        const locked = Main.sessionMode.isLocked;
        this._indicator.visible = !locked;
        this._timerPill?.setLocked(locked);
        this._taskBadge?.setLocked(locked);
        this._sysMonitor?.setLocked(locked);
        this._media?.setLocked(locked);
        if (locked && this._dockGlow) {
            this._dockGlow.disable();
            this._dockGlow = null;
        } else if (!locked && !this._dockGlow) {
            this._dockGlow = new DockGlow();
            this._dockGlow.enable();
        }
        if (!locked && this._wasLocked)
            this._hideDocksSoon();
        if (locked && !this._wasLocked)
            this._quietLockScreen();
        // The screensaver scene behind the lock screen's clock.
        // (never in the way of the rest of locking or unlocking: a scene that fails is just dropped)
        try {
            if (locked && !this._wasLocked) {
                this._lockScene = new LockScene();
                this._lockScene.start();
            } else if (!locked && this._lockScene) {
                this._lockScene.stop();
            }
        } catch (e) {
            console.error(`mk-indicator: lock scene: ${e.message}`);
        }
        if (!locked)
            this._lockScene = null;
        // Folders opened with mk lock close when the screen locks.
        if (locked && !this._wasLocked) {
            try {
                Gio.Subprocess.new([`${GLib.get_home_dir()}/.local/bin/mk-lock`, 'close-all'],
                    Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            } catch (e) {
                // mk-lock not installed: nothing to close
            }
        }
        this._wasLocked = locked;
    }

    // At login and after unlocking (and waking from sleep, which unlocks),
    // Dash to Dock (re)builds its docks and can leave them shown until the
    // pointer visits. Once they exist, let the dock decide again from what's
    // on screen: hidden over a window (intellihide), hidden when autohide has
    // nothing under the pointer; the pointer at the screen edge brings it back.
    // Dash to Dock slides the dock in at login and leaves it up until the
    // pointer visits it: its intellihide only re-checks for overlapping
    // windows on some window events, and the windows that open as the session
    // starts can arrive before it's listening. So for the first 30 s, check
    // again when its slide-in is over (1.5 s), as the session settles (4 s,
    // 8 s), and whenever the focused window changes; then leave it be.
    _settleDocksAfterLogin() {
        this._stopDockSettle();
        // each timer leaves the list as it fires (removing a finished one logs a GLib warning)
        const once = (id, fn) => {
            this._dockSettleIds = this._dockSettleIds.filter(i => i !== id);
            fn();
            return GLib.SOURCE_REMOVE;
        };
        for (const ms of [1500, 4000, 8000]) {
            const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => once(id, () => this._recheckDocks()));
            this._dockSettleIds.push(id);
        }
        this._dockSettle = {};                     // (what the focus watch is tracked by)
        global.display.connectObject('notify::focus-window', () => this._hideDocksSoon(250), this._dockSettle);
        const last = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => once(last, () => this._stopDockSettle()));
        this._dockSettleIds.push(last);
    }

    _stopDockSettle() {
        for (const id of this._dockSettleIds || [])
            GLib.source_remove(id);
        this._dockSettleIds = [];
        if (this._dockSettle)
            global.display.disconnectObject(this._dockSettle);
        this._dockSettle = null;
    }

    _hideDocksSoon(delay = 700) {
        if (this._unlockDockId)
            GLib.source_remove(this._unlockDockId);
        this._unlockDockId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._unlockDockId = 0;
            this._recheckDocks();
            return GLib.SOURCE_REMOVE;
        });
    }

    // hide each dock now if a window covers its spot (and the pointer isn't on it)
    _recheckDocks() {
        if (Main.overview.visible)
            return;
        for (const dock of this._docks()) {
            dock._box?.sync_hover();
            if (dock._box?.hover)
                continue;
            if (dock.intellihideEnabled && dock.updateDashVisibility) {
                // (forceUpdate: drop its cached overlap answer and look at the windows again;
                // updateDashVisibility alone would reuse a stale "nothing overlaps")
                dock._intellihide?.forceUpdate?.();
                dock.updateDashVisibility();
            } else if (dock.autohideEnabled) {
                dock.hideDock?.();
            }
        }
    }

    _refreshBlur() {
        const blur = global.blur_my_shell;
        const panel = blur?._panel_blur;
        if (panel && blur._settings?.panel?.BLUR) {
            if (panel.enabled)
                panel.reset();
            else
                panel.enable();
        }
    }

    _docks() {
        return Main.uiGroup.get_children().filter(actor => actor.name === 'dashtodockContainer');
    }

    _fadeDocks(opacity) {
        for (const dock of this._docks()) {
            dock.remove_transition('opacity');
            dock.ease({opacity, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    disable() {
        if (this._dockSettleIds)
            this._stopDockSettle();
        if (this._sessionId) {
            Main.sessionMode.disconnect(this._sessionId);
            this._sessionId = 0;
        }
        this._dockGlow?.disable();
        this._dockGlow = null;
        this._welcome?.disable();
        this._welcome = null;
        this._timerPill?.disable();
        this._timerPill = null;
        this._taskBadge?.disable();
        this._taskBadge = null;
        this._switcher?.disable();
        this._switcher = null;
        this._osdStack?.disable();
        this._osdStack = null;
        this._sysMonitor?.disable();
        this._sysMonitor = null;
        this._media?.disable();
        this._media = null;
        this._focus?.disable();
        this._focus = null;
        this._appNap?.disable();
        this._appNap = null;
        this._lockScene?.stop();
        this._lockScene = null;
        if (this._quietId)
            GLib.source_remove(this._quietId);
        this._quietId = 0;
        for (const name of SCREENSHOT_KEYS)  // GNOME's own modes again
            Main.wm.allowKeybinding(name, Shell.ActionMode.ALL & ~Shell.ActionMode.LOGIN_SCREEN);
        this._liveWallpaper?.disable();
        this._liveWallpaper = null;
        if (this._clipboardHistory) {
            unbindClipboardHistory();
            this._clipboardHistory.destroy();
            this._clipboardHistory = null;
        }
        this._radios?.disable();
        this._radios = null;
        if (this._purge) {
            unbindWorkspacePurge();
            this._purge.destroy();
            this._purge = null;
        }
        if (this._emoji) {
            unbindEmojiBoard();
            this._emoji.destroy();
            this._emoji = null;
        }
        this._accent?.disable();
        this._accent = null;
        this._brandMonitor?.cancel();
        this._brandMonitor = null;
        if (this._startupId) {
            Main.layoutManager.disconnect(this._startupId);
            this._startupId = 0;
        }
        if (this._unlockDockId) {
            GLib.source_remove(this._unlockDockId);
            this._unlockDockId = 0;
        }
        if (this._greetId) {
            GLib.source_remove(this._greetId);
            this._greetId = 0;
        }
        this._overviewIds?.forEach(id => Main.overview.disconnect(id));
        this._overviewIds = null;
        for (const dock of Main.uiGroup.get_children()) {
            if (dock.name === 'dashtodockContainer') {
                dock.remove_transition('opacity');
                dock.opacity = 255;
                dock.show();
            }
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
            this._label = null;
        }
    }
}
