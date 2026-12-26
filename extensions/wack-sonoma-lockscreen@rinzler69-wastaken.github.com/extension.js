// WACK Sonoma Live Lockscreen: one extension made of two, plus MK's own touches.
//
//   sonoma.js + src/   WACK Sonoma Lockscreen 2.2.0 (rinzler69-wastaken, GPL-3.0):
//                      the Sonoma clock and date, the user pill and password field,
//                      frosted notification cards
//   live.js + core/ helpers/ utils/ external/   Live Lock Screen (nick-redwill,
//                      AGPL-3.0): a video, GIF or picture behind the lock screen,
//                      played by mpv (hardware decoding), shown as a live copy of
//                      its window; paused while the screen is off or the computer
//                      sleeps. MK forces it silent (no audio stream, ever).
//   this file          starts both when the screen locks and stops them once the
//                      unlock animation is over; the lock and unlock animations;
//                      the scrim, clock style / font / colours / offset, the avatar
//                      and notification switches, no fingerprint hint line; zero-lag
//                      mode (no blur pass unless the password field shows), the
//                      password field on waking, the lock screen video's volume.
//   lockWidgets.js     (MK) battery and weather under the date, Now Playing, the
//                      power button, compact notification pills
//   topbar.js          (MK) Finder, Places and the app indicator in the top bar (user
//                      session only), Hibernate in Quick Settings
//   desktop.js         (MK) the desktop's live wallpaper, with optional sound
//   media.js, power.js (MK) media players (MPRIS); Sleep and Hibernate
//
// The combined work is under AGPL-3.0 (GPL-3.0 section 13 allows combining with
// it): LICENSE.AGPL-3.0, with WACK's own notice in LICENSE.GPL-3.0.
//
// Session modes user + unlock-dialog: in the user session the top bar pieces and
// the desktop wallpaper; while locked the top bar pieces go (the desktop video
// pauses) and the lock screen parts run, as each upstream extension did alone.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import SonomaPart from './sonoma.js';
import LivePart from './live.js';
import * as LoginManager from 'resource:///org/gnome/shell/misc/loginManager.js';
import { LockWidgets } from './lockWidgets.js';
import { underClock } from './clockStack.js';
import { Backdrop } from './backdrop.js';
import { BiometricLine } from './biometrics.js';
import { TopBar, QuickSettingsHibernate } from './topbar.js';
import { DesktopWallpaper } from './desktop.js';
import { MediaWatcher } from './media.js';
import { WeatherService } from './weather.js';

const STYLE_KEYS = ['dim-opacity', 'lock-vignette', 'clock-style', 'clock-font', 'clock-color', 'date-color',
    'clock-offset', 'lock-clock-size', 'lock-clock-placement', 'lock-clock-glow', 'lock-date-format', 'lock-tagline',
    'cupertino-lockscreen-message-text', 'lock-greeting', 'show-notifications', 'show-avatar', 'lock-biometric-line',
    'zero-lag-lock'];
// a change to any of these restarts the lock screen's video (when it's showing)
const LIVE_KEYS = ['live-enabled', 'background-video-path', 'background-video-blur-radius', 'lockscreen-audio-enabled',
    'wallpaper-sync-mode', 'zero-lag-lock'];
// the clock's typeface (its weight is clock-weight, its size lock-clock-size); lib/mkworkstation/studio.py
// draws its preview with the same
const CLOCK_FONTS = {
    'rounded': 'font-family: "SF Pro Rounded", "Inter Display", Inter, Cantarell, sans-serif;',
    'display': 'font-family: "SF Pro Display", "Inter Display", Inter, Cantarell, sans-serif;',
    'serif': 'font-family: "New York", "Noto Serif Display", "Noto Serif", "DejaVu Serif", serif;',
};
// the date's own formats (full and short are WACK's own)
const DATE_FORMATS = {numeric: '%x', iso: '%Y-%m-%d'};

export default class WackSonomaLiveLockscreen extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._hookShield();
        this._sessionId = Main.sessionMode.connect('updated', () => this._sync());
        // the lock screen's player never lives on the unlocked desktop: one that appears there
        // (a setup that finished after unlocking) is hidden and ended the moment it shows itself
        this._strayId = global.display.connect('window-created', (_d, win) => this._guardLockPlayer(win));
        this._styleIds = STYLE_KEYS.map(k => this._settings.connect(`changed::${k}`, () => this._applyStyle()));
        this._liveIds = LIVE_KEYS.map(k => this._settings.connect(`changed::${k}`, () => this._restartLive()));
        this._volumeIds = ['lockscreen-audio-volume', 'audio-auto-mute-on-other-media'].map(k =>
            this._settings.connect(`changed::${k}`, () => this._syncLockVolume()));
        // both sessions: the desktop video (paused while locked), Hibernate in Quick Settings
        this._desktop = this._make('desktop wallpaper', () => new DesktopWallpaper(this._settings));
        this._qsHibernate = this._make('hibernate', () => new QuickSettingsHibernate(this._settings));
        this._weather = this._make('weather', () => new WeatherService(this._settings));
        // waking: the password field at once, 250 ms on (once the screen is back)
        this._login = LoginManager.getLoginManager();
        this._login.connectObject('prepare-for-sleep', (_m, sleeping) => (sleeping ? this._sleeping() : this._woke()), this);
        this._sync();
    }

    _make(name, make) {
        try {
            return make();
        } catch (e) {
            console.error(`wack-sonoma-lockscreen: ${name}: ${e.message}\n${e.stack}`);
            return null;
        }
    }

    // going to sleep: no blur pass on the lock screen while the display goes down and comes back
    _sleeping() {
        if (this._wakeId)
            GLib.source_remove(this._wakeId);
        this._wakeId = 0;
        this._blurAsleep = true;
        for (const w of Main.screenShield?._dialog?._backgroundGroup?.get_children() ?? []) {
            const effect = w.get_effect('blur');
            if (effect)
                effect.enabled = false;
        }
    }

    // awake: 600 ms on (the display back, the password field drawn), the password field and the blur
    _woke() {
        if (this._wakeId)
            GLib.source_remove(this._wakeId);
        this._wakeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
            this._wakeId = 0;
            this._blurAsleep = false;
            for (const w of Main.screenShield?._dialog?._backgroundGroup?.get_children() ?? []) {
                const effect = w.get_effect('blur');
                if (effect)
                    effect.enabled = !this._settings?.get_boolean('zero-lag-lock') || effect.radius > 0;
            }
            if (Main.sessionMode.isLocked && this._settings?.get_boolean('wake-to-password'))
                Main.screenShield?._dialog?._showPrompt?.();
            return GLib.SOURCE_REMOVE;
        });
    }

    // the top bar pieces: the user session only
    _syncTopBar(locked) {
        if (locked && this._topBar) {
            this._topBar.destroy();
            this._topBar = null;
        } else if (!locked && !this._topBar) {
            this._topBar = this._make('top bar', () => new TopBar(this._settings, this));
        }
    }

    // ----- the two parts, while locked
    _sync() {
        const locked = Main.sessionMode.isLocked;
        try {
            this._syncTopBar(locked);
        } catch (e) {                                    // (never in the way of the lock parts below)
            console.error(`wack-sonoma-lockscreen: top bar: ${e.message}`);
        }
        if (locked) {
            if (this._stopId) {                          // locked again during the unlock animation
                GLib.source_remove(this._stopId);
                this._stopId = 0;
            }
            if (!this._running)
                this._startParts();
        } else if (this._running && !this._stopId) {
            // GNOME leaves the lock screen mode as the curtain starts to lift: the parts
            // stay until the unlock animation is over (the video slows and dissolves)
            // (the fallback: normally _hideLockScreenComplete, below, stops them first)
            const wait = this._settings.get_int('animation-duration') + 1500;
            this._stopId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
                this._stopId = 0;
                this._stopParts();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _part(Kind) {
        // each upstream extension, built with this extension's metadata: the merged
        // settings schema, this folder for its files
        const part = new Kind(this.metadata);
        try {
            part.enable();
        } catch (e) {
            console.error(`wack-sonoma-lockscreen: ${Kind.name}: ${e.message}`);
        }
        return part;
    }

    // The face engine, warmed as the screen locks (when face unlock is installed): loading OpenCV
    // and its models takes ~0.7 s, done now rather than when you're back and waiting. It leaves
    // again on its own after 2 minutes (assets/libexec/mk-face serve). Opens nothing by itself.
    _warmFace() {
        const path = '/run/mk-face.sock';
        if (!GLib.file_test(path, GLib.FileTest.EXISTS))
            return;
        try {
            new Gio.SocketClient().connect_async(new Gio.UnixSocketAddress({path}), null, (client, res) => {
                try {
                    const conn = client.connect_finish(res);
                    conn.get_output_stream().write_all_async(new TextEncoder().encode('WARM\n'), GLib.PRIORITY_DEFAULT, null,
                        (stream, r) => {
                            try {
                                stream.write_all_finish(r);
                            } catch {}
                            // (closed a moment later: the engine answers and waits for the next caller)
                            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                                conn.close_async(GLib.PRIORITY_DEFAULT, null, null);
                                return GLib.SOURCE_REMOVE;
                            });
                        });
                } catch {}                           // (not installed, or busy: the check still works cold)
            });
        } catch {}
    }

    _startParts() {
        if (this._sweepId) {
            GLib.source_remove(this._sweepId);
            this._sweepId = 0;
        }
        this._running = true;
        this._warmFace();
        // the desktop's top bar stays away while locked: no second battery or status icons
        // (the lock screen's own pill under the clock shows the battery and the weather)
        if (Main.panel.visible) {
            Main.panel.hide();
            this._hidPanel = true;
        }
        this._sonoma = this._part(SonomaPart);
        this._sonoma.onAuthPrompt = prompt => this._stylePrompt(prompt);
        if (this._settings.get_boolean('live-enabled'))
            this._startLive();
        this._biometrics = this._make('biometrics', () => new BiometricLine());
        this._widgets = this._make('lock widgets', () => new LockWidgets(this._settings));
        // the lock screen video's sound (when on): quiet while another player plays
        this._media = new MediaWatcher();
        this._media.connect('changed', () => this._syncLockVolume());
        this._styleTries = 0;
        this._applyStyle();
        this._syncLockVolume();
    }

    _syncLockVolume() {
        if (!this._live || !this._settings.get_boolean('lockscreen-audio-enabled'))
            return;
        const muted = this._settings.get_boolean('audio-auto-mute-on-other-media') && this._media?.anyPlaying;
        this._live.setVolume?.(muted ? 0 : this._settings.get_double('lockscreen-audio-volume'));
    }

    _restartLive() {
        if (!this._running)
            return;
        this._stopPart('_live');
        if (this._settings.get_boolean('live-enabled'))
            this._startLive();
        this._syncLockVolume();
    }

    // the video; the still picture under it goes while it plays, and is there whenever it isn't
    _startLive() {
        this._live = this._part(LivePart);
        this._live.onCovered(covered => this._sonoma?._wallpaperManager?.setCovered(covered));
    }

    _stopPart(name) {
        try {
            const part = this[name];
            if (part?.disable)
                part.disable();
            else
                part?.destroy();
        } catch (e) {
            console.error(`wack-sonoma-lockscreen: ${e.message}`);
        }
        this[name] = null;
    }

    _stopParts() {
        this._running = false;
        // each step on its own: one that throws never keeps the rest (the lock video's player
        // among them) running on the unlocked desktop
        const steps = [
            () => {
                if (this._styleRetry)
                    GLib.source_remove(this._styleRetry);
                this._styleRetry = 0;
            },
            () => {
                if (this._hidPanel)
                    Main.panel.show();
                this._hidPanel = false;
            },
            () => this._dim?.destroy(),
            () => this._greeting?.destroy(),
            () => this._tagline?.destroy(),
            () => this._unformatDate(),
            () => this._biometrics?.destroy(),
            () => this._unwatchBlur(),
            () => this._media?.destroy(),
            () => this._stopPart('_widgets'),
            () => this._stopPart('_live'),
            () => this._stopPart('_sonoma'),
        ];
        for (const step of steps) {
            try {
                step();
            } catch (e) {
                console.error(`wack-sonoma-lockscreen: stopping the lock screen: ${e.message}`);
            }
        }
        this._dim = this._greeting = this._tagline = this._media = this._biometrics = null;
        this._sweepLockPlayer();
    }

    _guardLockPlayer(win) {
        const check = () => {
            try {
                if (Main.sessionMode.isLocked)
                    return;
                const id = `${win.get_wm_class() ?? ''} ${win.get_title() ?? ''}`.toLowerCase();
                if (!id.includes('mk-live-wallpaper-lock'))
                    return;
                win.disconnectObject(this);
                win.get_compositor_private()?.hide();
                win.kill();
                console.warn('wack-sonoma-lockscreen: a lock screen player appeared on the unlocked desktop: ended');
            } catch {}
        };
        check();
        if (!win.get_wm_class())                        // (its id may come a moment later)
            win.connectObject('notify::wm-class', check, 'notify::title', check, this);
    }

    // Unlocked: the lock screen's mpv has normally quit with its part. Should one still be there
    // 2 s on (a player that hung), it's hidden and ended: it can never show over the desktop.
    _sweepLockPlayer() {
        if (this._sweepId)
            GLib.source_remove(this._sweepId);
        this._sweepId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._sweepId = 0;
            if (Main.sessionMode.isLocked)
                return GLib.SOURCE_REMOVE;
            for (const actor of global.get_window_actors()) {
                const win = actor.meta_window;
                if (!win)
                    continue;
                const id = `${win.get_wm_class() ?? ''} ${win.get_title() ?? ''}`.toLowerCase();
                if (id.includes('mk-live-wallpaper-lock')) {
                    actor.hide();
                    win.kill();
                }
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    // ----- the look: dimming, the clock, the avatar, notifications, the hint line
    _applyStyle() {
        const dialog = Main.screenShield?._dialog;
        if (!this._running)
            return;
        if (!dialog) {
            // (the parts start as GNOME enters the lock screen, a moment before its dialog exists)
            this._retryStyle();
            return;
        }
        // GNOME 51's unlock dialog asks its clock to show the hint for the way you'll sign in
        // (as the password field is made, on waking): WACK's clock has its own hint line
        if (dialog._clock && typeof dialog._clock.selectAuthHint !== 'function')
            dialog._clock.selectAuthHint = () => {};
        const s = this._settings;
        // a light scrim, rgba(12,14,20,a), and a vignette over the wallpaper or video, under the
        // clock and the prompt (backdrop.js)
        if (!this._dim || this._dim.dialog !== dialog) {
            this._dim?.destroy();
            this._dim = new Backdrop(dialog);
        }
        this._dim.set(s.get_int('dim-opacity') / 100, s.get_int('lock-vignette') / 100);

        // the clock: WACK's time and date, in the lock screen's group beside the dialog
        // (made as the lock screen appears: look again a few times)
        const group = Main.screenShield._lockDialogGroup ?? dialog;
        // WACK's clock box (date, time, and the pill and Now Playing MK adds) and its own labels
        const clockBox = dialog._clock?.has_style_class_name?.('unlock-dialog-clock') ? dialog._clock : null;
        const time = clockBox?._time ?? findByClass(group, 'wack-time');
        const date = clockBox?._dateOutput ?? findByClass(group, 'wack-date');
        if (time) {
            const style = s.get_string('clock-style');
            const font = style === 'custom' ? familyCss(s.get_string('clock-font')) : CLOCK_FONTS[style] ?? '';
            const colour = s.get_string('clock-color');
            const glow = s.get_int('lock-clock-glow');
            const shadow = glow ? ` text-shadow: 0 ${Math.round(glow / 25)}px ${Math.round(4 + glow * 0.3)}px ` +
                `rgba(0, 0, 0, ${(0.2 + glow / 160).toFixed(2)});` : '';
            // laid over WACK's own style (its weight, and the colour it takes from the wallpaper)
            this._timeStyle = `font-size: ${s.get_int('lock-clock-size')}px; letter-spacing: -2px; ` +
                `${font}${colour ? ` color: ${colour};` : ''}${shadow}`;
        }
        if (date) {
            const colour = s.get_string('date-color');
            this._dateStyle = colour ? `color: ${colour};` : '';
        }
        this._overWack(clockBox, time, date);
        this._sonoma?._clockLayoutManager?.setPlacement(s.get_string('lock-clock-placement') === 'center', s.get_int('clock-offset'));
        this._greet(dialog);
        this._tag(time ? underClock(time) : null);
        this._formatDate(date);
        this._avatar(dialog);
        if (!time)
            this._retryStyle();
        // notifications on the lock screen
        if (dialog._notificationsBox)
            dialog._notificationsBox.visible = s.get_boolean('show-notifications');
        // zero-lag: GNOME's blur pass only runs while it blurs (the password field showing)
        if (s.get_boolean('zero-lag-lock'))
            this._watchBlur(dialog);
        else
            this._unwatchBlur();
        // GNOME's fingerprint hint never shows; MK's own line does, and only for what's really here
        dialog.add_style_class_name('mk-hide-fp-hint');
        this._stylePrompt(dialog._authPrompt);
    }

    // the password field, which GNOME makes again each time it shows: the user pill (picture and
    // name) above it, the face and fingerprint line under it
    _stylePrompt(prompt) {
        const well = prompt?._userWell;
        if (well)
            well.visible = this._settings.get_boolean('show-avatar');
        this._biometrics?.attach(this._settings.get_boolean('lock-biometric-line') ? prompt : null);
    }

    _retryStyle() {
        if (this._styleRetry || this._styleTries++ >= 12)
            return;
        this._styleRetry = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._styleRetry = 0;
            this._applyStyle();
            return GLib.SOURCE_REMOVE;
        });
    }

    // WACK's clock writes its own style on the time and date (colour, weight) whenever it
    // samples the wallpaper: ours goes on top of it each time, later declarations winning
    _overWack(clockBox, time, date) {
        const apply = () => {
            if (time && this._timeStyle && !(time.style ?? '').includes(this._timeStyle))
                time.set_style(`${time.style ?? ''} ${this._timeStyle}`.trim());
            if (date && this._dateStyle && !(date.style ?? '').includes(this._dateStyle))
                date.set_style(`${date.style ?? ''} ${this._dateStyle}`.trim());
        };
        if (clockBox?._applyTextStyle && !clockBox._mkStyled) {
            const own = clockBox._applyTextStyle;
            clockBox._mkStyled = true;
            clockBox._applyTextStyle = function (...args) {
                const result = own.apply(this, args);
                apply();
                return result;
            };
        }
        if (clockBox?._applyTextStyle)
            clockBox._applyTextStyle();                // (WACK's own style afresh, then ours: never piled up)
        else
            apply();
    }

    // a tagline under the time, always: yours, else the Cupertino message, else the workstation's name
    _tag(clockBox) {
        const text = this._settings.get_string('lock-tagline').trim() ||
            this._settings.get_string('cupertino-lockscreen-message-text').trim() || 'MK Workstation';
        if (!clockBox?.add_child) {
            this._tagline?.destroy();
            this._tagline = null;
            return;
        }
        if (!this._tagline || this._tagline.get_parent() !== clockBox) {
            this._tagline?.destroy();
            this._tagline = new St.Label({style_class: 'wack-tagline', x_align: Clutter.ActorAlign.CENTER});
            this._tagline.connect('destroy', l => {
                if (this._tagline === l)
                    this._tagline = null;
            });
            // first under the time (in GNOME's own clock box: right after the time)
            const after = clockBox._time ? clockBox.get_children().indexOf(clockBox._time) + 1 : 0;
            clockBox.insert_child_at_index(this._tagline, after);
        }
        this._tagline.text = text;
    }

    // the date's format: full / short are WACK's own (date-style); numeric and ISO are written here
    _formatDate(date) {
        if (!date)
            return;
        const fmt = this._settings.get_string('lock-date-format');
        const wack = fmt === 'short' ? 'short' : 'full';
        if (this._settings.get_string('date-style') !== wack)
            this._settings.set_string('date-style', wack);
        if (this._dateLabel !== date) {
            this._unformatDate();
            this._dateLabel = date;
            this._dateId = date.clutter_text.connect('notify::text', () => this._writeDate());
        }
        this._writeDate();
    }

    _writeDate() {
        const pattern = DATE_FORMATS[this._settings?.get_string('lock-date-format')];
        if (!pattern || !this._dateLabel)
            return;
        const text = GLib.DateTime.new_now_local().format(pattern);
        if (this._dateLabel.text !== text)
            this._dateLabel.text = text;
    }

    _unformatDate() {
        try {
            if (this._dateId)
                this._dateLabel.clutter_text.disconnect(this._dateId);
        } catch {}
        this._dateId = 0;
        this._dateLabel = null;
    }

    // your picture at 56 px above the password field
    _avatar(dialog) {
        const icon = findByClass(dialog, 'user-icon');
        if (icon && icon._iconSize !== 56 && typeof icon.update === 'function') {
            icon._iconSize = 56;
            icon.update();
        }
    }

    // a line of your own above the password field
    _greet(dialog) {
        const text = this._settings.get_string('lock-greeting').trim();
        const box = dialog._promptBox ?? dialog._authPrompt?.get_parent();
        if (!text || !box) {
            this._greeting?.destroy();
            this._greeting = null;
            return;
        }
        if (!this._greeting || this._greeting.get_parent() !== box) {
            this._greeting?.destroy();
            this._greeting = new St.Label({style_class: 'wack-greeting', x_align: Clutter.ActorAlign.CENTER});
            this._greeting.connect('destroy', g => {
                if (this._greeting === g)
                    this._greeting = null;
            });
            box.insert_child_at_index(this._greeting, 0);
        }
        this._greeting.text = text;
    }

    // A Shell.BlurEffect at radius 0 still copies the whole screen through an offscreen
    // buffer every frame: switched off until something gives it a radius
    // (GNOME makes the backgrounds again when monitors change or the lock screen is set up:
    // each new one is watched as it comes)
    _watchBlur(dialog) {
        const group = dialog._backgroundGroup;
        if (!group || this._blurGroup === group)
            return;
        this._unwatchBlur();
        this._blurGroup = group;
        this._blurIds = [];
        this._blurAddId = group.connect('child-added', (_g, widget) => this._watchBlurOn(widget));
        group.get_children().forEach(w => this._watchBlurOn(w));
    }

    _watchBlurOn(widget) {
        const effect = widget.get_effect('blur');
        if (!(effect instanceof Shell.BlurEffect))
            return;
        const sync = () => (effect.enabled = !this._blurAsleep && effect.radius > 0);
        this._blurIds.push([effect, effect.connect('notify::radius', sync)]);
        sync();
    }

    _unwatchBlur() {
        for (const [effect, id] of this._blurIds ?? []) {
            try {
                effect.disconnect(id);
                effect.enabled = true;
            } catch {}                      // (gone with the dialog)
        }
        try {
            if (this._blurAddId)
                this._blurGroup.disconnect(this._blurAddId);
        } catch {}
        this._blurIds = this._blurGroup = null;
        this._blurAddId = 0;
    }

    // ----- the lock and unlock animations (GNOME's screen shield, wrapped)
    _hookShield() {
        const shield = Main.screenShield, self = this;
        if (!shield || shield._mkLockHooked)
            return;
        shield._mkLockHooked = true;
        this._shield = shield;
        this._saved = {show: shield._resetLockScreen, deactivate: shield.deactivate,
            cont: shield._continueDeactivate, complete: shield._completeDeactivate};

        // the lock screen is gone and GNOME is about to destroy its dialog: the parts stop
        // here, first (they get the whole unlock animation, and nothing after it)
        shield._completeDeactivate = function (...args) {
            if (self._running) {
                if (self._stopId) {
                    GLib.source_remove(self._stopId);
                    self._stopId = 0;
                }
                self._stopParts();
            }
            return self._saved.complete.apply(this, args);
        };

        // locking: fades in from 1.04x to its size (instead of the curtain dropping); GNOME's
        // own completion step (_lockScreenShown) runs when it's done, as with its curtain
        shield._resetLockScreen = function (params = {}) {
            const wasHidden = this._lockScreenState === MessageTray.State.HIDDEN;
            const result = self._saved.show.call(this, params);
            if (wasHidden && params.animateLockScreen && self._settings.get_boolean('lock-entry-animation') &&
                St.Settings.get().enable_animations) {
                const group = this._lockDialogGroup;
                group.remove_all_transitions();
                group.set_pivot_point(0.5, 0.5);
                group.set({translation_y: 0, opacity: 0, scale_x: 1.04, scale_y: 1.04});
                group.ease({opacity: 255, scale_x: 1, scale_y: 1, duration: 280,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onComplete: () => this._lockScreenShown({fadeToBlack: params.fadeToBlack, animateFade: true})});
            }
            return result;
        };

        // unlocking: the chosen preset. GNOME slides the lock screen up (twice over:
        // _hideLockScreen, then _continueDeactivate, which ends in _completeDeactivate);
        // slow-stop keeps that slide (the video slowing as it goes); the others replace it
        shield.deactivate = function (...args) {
            self._unlocking();
            return self._saved.deactivate.apply(this, args);
        };
        shield._continueDeactivate = function (animate, ...rest) {
            const result = self._saved.cont.call(this, animate, ...rest);
            const preset = self._settings.get_string('unlock-animation');
            if (preset === 'slow-stop' || this._isGreeter)
                return result;
            const group = this._lockDialogGroup;
            group.remove_all_transitions();              // (GNOME's slide, and its completion)
            group.translation_y = 0;
            group.set_pivot_point(0.5, 0.5);
            // the lock screen (the video in it) and its sound go together
            const duration = animate && preset !== 'none' && St.Settings.get().enable_animations
                ? self._settings.get_int('animation-duration') : 0;
            // zoom: one continuous motion: the lock screen lifts a touch (1.02x) as it fades, while
            // the desktop under it (wallpaper and windows) settles from 1.02x to its place
            if (preset === 'zoom' && duration > 0) {
                const desk = global.window_group;
                desk.remove_transition('scale-x');
                desk.remove_transition('scale-y');
                desk.set_pivot_point(0.5, 0.5);
                desk.set_scale(1.02, 1.02);
                desk.ease({scale_x: 1, scale_y: 1, duration, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onStopped: () => desk.set_scale(1, 1)});         // (cut short or not: back to 1)
            }
            group.ease({opacity: 0, ...(preset === 'zoom' ? {scale_x: 1.02, scale_y: 1.02} : {}),
                duration, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                onComplete: () => {
                    this._hideLockScreenComplete();      // (both of GNOME's completions, as its slide does)
                    this._completeDeactivate();
                    // back to normal for the next lock, now that it's all hidden (GNOME's own
                    // slide-in moves the group but never resets its opacity)
                    group.set({scale_x: 1, scale_y: 1, opacity: 255});
                }});
            return result;
        };
    }

    // the video: slow-stop slows it to a stop as the lock screen goes; the others just go
    _unlocking() {
        const player = this._live?._player;
        if (!player)
            return;
        // the sound ramps down as the picture fades (mpv's own fade, core/mpv_player_process.js)
        if (this._settings.get_string('unlock-animation') !== 'none')
            player.pause?.();
        if (this._settings.get_string('unlock-animation') !== 'slow-stop')
            return;
        const duration = this._settings.get_int('animation-duration');
        const steps = [0.6, 0.35, 0.15];
        steps.forEach((speed, i) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.round(duration * i / steps.length),
            () => {
                player._queueCommand?.('set_property', 'speed', speed);
                return GLib.SOURCE_REMOVE;
            }));
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, duration, () => {
            player.pauseImmediately?.();
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        for (const id of ['_stopId', '_wakeId']) {
            if (this[id])
                GLib.source_remove(this[id]);
            this[id] = 0;
        }
        this._stopParts();
        this._login?.disconnectObject(this);
        this._login = null;
        this._syncTopBar(true);
        for (const part of ['_qsHibernate', '_desktop', '_weather']) {
            try {
                this[part]?.destroy();
            } catch (e) {
                console.error(`wack-sonoma-lockscreen: ${e.message}`);
            }
            this[part] = null;
        }
        if (this._shield) {
            for (const [name, saved] of [['_resetLockScreen', this._saved.show], ['deactivate', this._saved.deactivate],
                ['_continueDeactivate', this._saved.cont], ['_completeDeactivate', this._saved.complete]]) {
                this._shield[name] = saved;
                if (Object.getPrototypeOf(this._shield)[name] === saved)
                    delete this._shield[name];
            }
            delete this._shield._mkLockHooked;
            this._shield = null;
        }
        Main.screenShield?._dialog?.remove_style_class_name('mk-hide-fp-hint');
        Main.sessionMode.disconnect(this._sessionId);
        if (this._strayId)
            global.display.disconnect(this._strayId);
        this._strayId = 0;
        for (const actor of global.get_window_actors())
            actor.meta_window?.disconnectObject?.(this);
        if (this._sweepId)                           // (_stopParts above scheduled one: not past disable)
            GLib.source_remove(this._sweepId);
        this._sweepId = 0;
        for (const id of this._styleIds)
            this._settings.disconnect(id);
        for (const id of [...this._liveIds, ...this._volumeIds])
            this._settings.disconnect(id);
        this._settings = null;
    }
}

function findByClass(actor, cls) {
    if (actor.has_style_class_name?.(cls))
        return actor;
    for (const child of actor.get_children()) {
        const found = findByClass(child, cls);
        if (found)
            return found;
    }
    return null;
}

// the family of "Inter Display Bold 96", as CSS for St
function familyCss(desc) {
    const family = desc ? Pango.FontDescription.from_string(desc).get_family() : '';
    return family ? `font-family: "${family.replace(/"/g, '')}";` : '';
}
