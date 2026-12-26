// MK Shell Engine: MK Workstation's own shell pieces, replacing third-party
// extensions one at a time. Each module starts on its own, so one that fails
// leaves the others (and GNOME Shell) running.
//   modules/tiling.js  snap layouts (Super+Z), Snap Assist, Super+Left / Right, the coder desktop (Super+Shift+Z)
//   modules/screenshotActions.js  Annotate, OCR Text, Open Folder on the screenshot notification
//   modules/liveWallpaper.js  a video as the desktop background (bin/mk-live-wallpaper), while
//                             WACK Sonoma Live Lockscreen (which has its own) is off
//   modules/dock.js    the glass dock (while Dash to Dock is off)
//   modules/blur.js    native blur (GNOME's GPU blur) for the dock, islands and switcher (while Blur my Shell is off)
//   modules/panel.js   the top bar as three glass islands, the active app, the clock
//   modules/controlCenter.js  Quick Settings as a bento grid
//   modules/magicLamp.js   minimize / restore as a glide into / out of the dock icon (while Magic Lamp is off)
//   modules/appSwitcher.js the Super+Tab app switcher
//   modules/snip.js        area screenshots start fresh and are taken on release
//   modules/mediaKeys.js   Previous / Next track: one press, one skip
//   modules/windowAnimations.js  windows open and close with a little spring (while Burn My Windows is off)
//   modules/calendarDeck.js      the calendar as glass, and a reminder for any day ahead
//   modules/wallpaperEngine.js   Super+W: the next wallpaper, with the contour-trace transition
//   modules/commandPalette.js    Super+Space: windows, the shell's actions, math, ? S.P.I.D.E.Y
//   modules/glassControls.js     the shell's glass: Frost and Glass Tint (set in MK Control Center), Night Light warmth (Quick Settings)
//   modules/colorPicker.js       the eyedropper in the top bar: a pixel's #hex to the clipboard
//   modules/gestures.js          3 and 4 fingers on the touchpad (while Touchpad Gesture Customization is off)
//   modules/showDesktop.js       Super+D, per workspace: the same windows back, the top one focused
//   modules/focusRing.js         a 1.5 px accent outline around the focused window (focus-ring)
//   modules/bridge.js            org.mk.ShellEngine on the session bus: Deep Focus, wallpaper hold,
//                                island notices for your own tools (Spidey)
//   modules/island.js            the Dynamic Island: the clock's capsule widens for volume, brightness,
//                                power profile, a new track, a timer ending (GNOME's OSD pop-up replaced)
//   modules/nowPlaying.js        what's playing, inside the centre capsule (its state from mk-indicator)
//   modules/controlCard.js       the opened island's first tab (Super+I): a dial, the record that plays, quick actions
//   modules/islandDeck.js        the opened island: Controls, Calendar and Notifications as tabs of one card
//   modules/shortcutsHud.js      every key that works now (Super+/), read from GNOME's settings as it opens
//   modules/brightnessSync.js    Quick Settings' brightness slider follows changes made outside the shell
//   modules/deepFocus.js         Deep Focus (Super+Alt+F): Do Not Disturb, the wallpaper paused, the dock
//                                tucked away, a Companion session; again: all back as it was
//   modules/workspaceFlow.js     workspace switches glide (260 ms, EASE_OUT_EXPO) with a little depth
//   modules/presetMenu.js        the top-bar preset pill: MacGlass, HyprMinimal, FedoraClean in one click
//   modules/radialWheel.js       Super+O: a ring of eight quick actions around the pointer (needle, arrows, scroll)
//   modules/overviewBlur.js      the Overview over the blurred wallpaper
//   modules/gaps.js              inner / outer window gaps for tiled windows (window-gap-inner / -outer)
//   modules/base.js              the Module base class new and reworked modules build on (AGENTS.md)
// Each module has an id (config.json "modules.<id>"); ids listed in the disabled-modules key don't
// start, and changing that key restarts the modules. shell-preset puts .mk-preset-<name> on the
// stage, which stylesheet.css styles.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { HalfSwap, SnapLayouts, bindSnapLayouts, unbindSnapLayouts } from './modules/tiling.js';
import { Dock } from './modules/dock.js';
import { MagicLamp } from './modules/magicLamp.js';
import { AppSwitcher } from './modules/appSwitcher.js';
import { Snip } from './modules/snip.js';
import { MediaKeys } from './modules/mediaKeys.js';
import { WindowAnimations } from './modules/windowAnimations.js';
import { CalendarDeck } from './modules/calendarDeck.js';
import { WorkspaceFlow } from './modules/workspaceFlow.js';
import { Island } from './modules/island.js';
import { BrightnessSync } from './modules/brightnessSync.js';
import { DeepFocus } from './modules/deepFocus.js';
import { Bridge } from './modules/bridge.js';
import { FocusRing } from './modules/focusRing.js';
import { Gestures } from './modules/gestures.js';
import { ShowDesktop } from './modules/showDesktop.js';
import { ColorPicker } from './modules/colorPicker.js';
import { GlassControls } from './modules/glassControls.js';
import { CommandPalette } from './modules/commandPalette.js';
import { WallpaperEngine } from './modules/wallpaperEngine.js';
import { NotifyCenter } from './modules/notifyCenter.js';
import { ScreenshotActions } from './modules/screenshotActions.js';
import { LiveWallpaper } from './modules/liveWallpaper.js';
import { Panel } from './modules/panel.js';
import { ControlCenter } from './modules/controlCenter.js';
import { UNIFIED, isActive, watch } from './modules/conflicts.js';
import { PresetMenu } from './modules/presetMenu.js';
import { RadialWheel } from './modules/radialWheel.js';
import { ControlCard } from './modules/controlCard.js';
import { ShortcutsHud } from './modules/shortcutsHud.js';
import { NowPlaying } from './modules/nowPlaying.js';
import { OverviewBlur } from './modules/overviewBlur.js';
import { OverviewStrip } from './modules/overviewStrip.js';
import { StartupDesktop } from './modules/startupDesktop.js';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

export default class MKShellEngine extends Extension {
    // The engine also runs on the lock screen (metadata: session-modes), but there only the
    // desktop's live wallpaper, paused (so it plays on the moment you unlock): everything
    // else stops as the screen locks and starts again after unlocking, as GNOME does with
    // other extensions. The lock screen itself is WACK Sonoma Live Lockscreen's.
    enable() {
        this._settings = this.getSettings();
        this._parts = [];
        // the desktop's live wallpaper: WACK Sonoma Live Lockscreen plays it while that's on
        // (decided once every extension has started: it's enabled after this one)
        this._wallpaperIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._wallpaperIdle = 0;
            this._syncWallpaper();
            return GLib.SOURCE_REMOVE;
        });
        this._unwatch = watch(() => this._syncWallpaper());
        this._presetId = this._settings.connect('changed::shell-preset', () => this._syncPreset());
        this._syncPreset();
        this._disabledId = this._settings.connect('changed::disabled-modules', () => this._restartParts());
        this._toolsId = this._settings.connect('changed::top-bar-tools', () => this._restartParts());
        this._sessionId = Main.sessionMode.connect('updated', () => this._syncSession());
        this._syncSession();
    }

    _syncWallpaper() {
        if (this._wallpaperIdle)
            return;                                  // (not yet: see enable)
        const yours = !isActive(UNIFIED) && !this._settings.get_strv('disabled-modules').includes('liveWallpaper');
        if (yours && !this._live) {
            try {
                this._live = new LiveWallpaper();
            } catch (e) {
                console.error(`mk-shell-engine: live wallpaper didn't start: ${e.message}\n${e.stack}`);
            }
        } else if (!yours && this._live) {
            this._stopWallpaper();
        }
    }

    _stopWallpaper() {
        try {
            this._live?.destroy();
        } catch (e) {
            console.error(`mk-shell-engine: ${e.message}`);
        }
        this._live = null;
    }

    // .mk-preset-<name> on the stage: stylesheet.css styles each preset under it
    _syncPreset() {
        const want = `mk-preset-${this._settings.get_string('shell-preset')}`;
        for (const c of (Main.uiGroup.get_style_class_name() ?? '').split(/\s+/))
            if (c.startsWith('mk-preset-') && c !== want)
                Main.uiGroup.remove_style_class_name(c);
        Main.uiGroup.add_style_class_name(want);
    }

    _clearPreset() {
        for (const c of (Main.uiGroup.get_style_class_name() ?? '').split(/\s+/))
            if (c.startsWith('mk-preset-'))
                Main.uiGroup.remove_style_class_name(c);
    }

    // disabled-modules changed: stop everything and start what's still on (one idle later, so a
    // burst of changes restarts once)
    _restartParts() {
        if (this._restartIdle || !this._running)
            return;
        this._restartIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._restartIdle = 0;
            if (this._running) {
                this._stopParts();
                this._startParts();
            }
            this._syncWallpaper();
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncSession() {
        const locked = Main.sessionMode.isLocked;
        if (locked && this._running)
            this._stopParts();
        else if (!locked && !this._running)
            this._startParts();
    }

    _startParts() {
        this._running = true;
        this._parts = [];
        this._started = [];
        this._failed = [];
        this._skipped = [];
        this._disabled = new Set(this._settings.get_strv('disabled-modules'));
        this._start('snapLayouts', 'snap layouts', () => {
            const snap = new SnapLayouts();
            bindSnapLayouts(this, snap);
            const swap = new HalfSwap();          // Super+Left / Right
            return {destroy: () => {
                swap.destroy();
                unbindSnapLayouts();
                snap.destroy();
            }};
        });
        this._start('dock', 'dock', () => (this._dock = new Dock(this._settings)));
        // the islands top bar blurs each island; the plain panel blur only without it
        this._start('topBar', 'top bar', () => new Panel(this._settings));
        this._start('quickSettings', 'quick settings', () => new ControlCenter(this._settings));
        this._start('genie', 'genie', () => new MagicLamp(() => this._dock));
        this._start('appSwitcher', 'app switcher', () => new AppSwitcher());
        this._start('snip', 'snip', () => new Snip(this._settings));
        this._start('mediaKeys', 'media keys', () => new MediaKeys(this._settings));
        this._start('windowAnimations', 'window animations', () => new WindowAnimations());
        this._start('workspaceFlow', 'workspace flow', () => new WorkspaceFlow());
        this._start('dynamicIsland', 'dynamic island', () => new Island());
        this._start('nowPlaying', 'now playing', () => new NowPlaying());
        this._start('controlCard', 'control card', () => (this._card = new ControlCard(this._settings, {
            shuffle: () => this._wallpaper?.random(),
            shortcuts: () => this._hud?.open(),
            deepFocus: () => this._deepFocus,
        })));
        this._start('shortcutsHud', 'shortcuts list', () => (this._hud = new ShortcutsHud(this._settings)));
        this._start('brightnessSync', 'brightness sync', () => new BrightnessSync());
        this._start('deepFocus', 'deep focus', () => (this._deepFocus = new DeepFocus(this._settings, () => this._dock)));
        this._start('dbusBridge', 'd-bus bridge', () => new Bridge(() => this._deepFocus, () => this._wallpaper,
            () => ({started: this._started ?? [], failed: this._failed ?? []})));
        this._start('focusRing', 'focus ring', () => new FocusRing(this._settings));
        this._start('showDesktop', 'show desktop', () => (this._showDesktop = new ShowDesktop()));
        this._start('touchpadGestures', 'touchpad gestures', () => (this._gestures = new Gestures(this._settings,
            {showDesktop: () => this._showDesktop?.toggle(), island: () => this._card?.toggle()})));
        this._start('colorPicker', 'color picker', () => (this._picker = new ColorPicker(this._settings)));
        this._start('glassControls', 'glass controls', () => new GlassControls(this._settings));
        this._start('commandPalette', 'command palette', () => new CommandPalette(this._settings,
            {shuffle: () => this._wallpaper?.random(), pickColor: () => this._picker?.pick()}));
        this._start('wallpaperShuffle', 'wallpaper shuffle', () => (this._wallpaper = new WallpaperEngine(this._settings)));
        this._start('calendar', 'calendar', () => new CalendarDeck(this._settings));
        this._start('notificationCentre', 'notification centre', () => new NotifyCenter());
        this._start('screenshotActions', 'screenshot actions', () => new ScreenshotActions());
        this._start('presetMenu', 'preset menu', () => new PresetMenu(this._settings));
        this._start('radialWheel', 'quick-action wheel', () => new RadialWheel(this._settings));
        this._start('overviewBlur', 'overview blur', () => new OverviewBlur());
        this._start('overviewStrip', 'overview strip', () => new OverviewStrip());
        this._start('startupDesktop', 'startup desktop', () => new StartupDesktop());
        // one line in the journal that says it all (journalctl --user -b | grep mk-shell-engine)
        if (this._failed.length)
            console.warn(`mk-shell-engine: ${this._started.length} modules started; failed: ${this._failed.join(', ')}`);
        else
            console.log(`mk-shell-engine: all ${this._started.length} modules initialized` +
                (this._skipped.length ? ` (off in config.json: ${this._skipped.join(', ')})` : ''));
        if (Main.layoutManager._startingUp && !this._bootFaded)
            this._bootFade();
    }

    // At login the top bar and the dock come in together: invisible at first, then (120 ms
    // later, once the session has drawn) a 260 ms fade with a 12 px glide into place
    _bootFade() {
        this._bootFaded = true;
        const parts = [[Main.layoutManager.panelBox, -12], [this._dock?._chrome, 12]].filter(([a]) => a);
        for (const [actor, from] of parts) {
            actor.opacity = 0;
            actor.translation_y = from;
        }
        const go = () => {
            this._bootId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                this._bootId = 0;
                for (const [actor] of parts) {
                    // (onStopped: cut short or not, it ends fully shown and in place)
                    actor.ease({opacity: 255, translation_y: 0, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                        onStopped: () => {
                            actor.opacity = 255;
                            actor.translation_y = 0;
                        }});
                }
                return GLib.SOURCE_REMOVE;
            });
        };
        // (GNOME slides the panel in itself while starting up: ours follows once that's done)
        const id = Main.layoutManager.connect('startup-complete', () => {
            Main.layoutManager.disconnect(id);
            this._bootWait = 0;
            for (const [actor, from] of parts) {
                actor.remove_all_transitions();
                actor.opacity = 0;
                actor.translation_y = from;
            }
            go();
        });
        this._bootWait = id;
        // (and never left invisible: should startup-complete not come, it all shows after 4 s)
        this._bootSafety = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            this._bootSafety = 0;
            if (this._bootWait) {
                Main.layoutManager.disconnect(this._bootWait);
                this._bootWait = 0;
                go();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _endBootFade() {
        if (this._bootWait)
            Main.layoutManager.disconnect(this._bootWait);
        for (const id of [this._bootId, this._bootSafety].filter(Boolean))
            GLib.source_remove(id);
        this._bootWait = this._bootId = this._bootSafety = 0;
        for (const actor of [Main.layoutManager.panelBox, this._dock?._chrome].filter(Boolean)) {
            actor.opacity = 255;
            actor.translation_y = 0;
        }
    }

    _stopParts() {
        this._running = false;
        if (this._bootWait || this._bootId || this._bootSafety)
            this._endBootFade();
        for (const part of this._parts.reverse()) {
            try {
                part.destroy();
            } catch (e) {
                console.error(`mk-shell-engine: ${e.message}`);
            }
        }
        this._parts = [];
        this._dock = null;
        this._deepFocus = this._wallpaper = this._picker = this._hud = this._card = this._showDesktop = this._gestures = null;
    }

    _start(id, name, make) {
        if (this._disabled.has(id)) {
            this._skipped.push(name);
            return;
        }
        try {
            this._parts.push(make());
            this._started.push(name);
        } catch (e) {
            this._failed.push(name);
            console.error(`mk-shell-engine: ${name} didn't start: ${e.message}\n${e.stack}`);
        }
    }

    disable() {
        if (this._sessionId)
            Main.sessionMode.disconnect(this._sessionId);
        this._sessionId = 0;
        for (const id of [this._presetId, this._disabledId, this._toolsId].filter(Boolean))
            this._settings.disconnect(id);
        this._presetId = this._disabledId = this._toolsId = 0;
        if (this._restartIdle)
            GLib.source_remove(this._restartIdle);
        this._restartIdle = 0;
        this._clearPreset();
        this._stopParts();
        if (this._wallpaperIdle)
            GLib.source_remove(this._wallpaperIdle);
        this._wallpaperIdle = 0;
        this._unwatch?.();
        this._unwatch = null;
        this._stopWallpaper();
        this._settings = null;
    }
}
