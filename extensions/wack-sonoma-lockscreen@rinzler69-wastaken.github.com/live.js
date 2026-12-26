import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as LoginManager from 'resource:///org/gnome/shell/misc/loginManager.js';
import { Keys, ActionOnBlank } from './enums.js';

import { resolveMediaPaths } from './utils/media_files.js';
import { logWarn, logError } from './utils/logging.js';
import { destroySleeps } from './utils/base.js';
import { isMpvAvailable } from './utils/check_dependencies.js';
import { sendErrorNotification } from './utils/notifications.js';

import { DialogInjector } from './core/dialog_injector.js';
import { VideoRenderer } from './core/video_renderer.js';
import { MpvPlayerProcess } from './core/mpv_player_process.js';
import { Playlist } from './core/playlist.js';

import { MprisServer } from './helpers/mpris_server.js';
import { SleepWatcher } from './helpers/sleep_watcher.js';
import { BatteryWatcher } from './helpers/battery_watcher.js';
import { ScreenBlankWatcher } from './helpers/screen_blank_watcher.js';

const WINDOW_TIMEOUT = 10000;
// MK: how long after the screen is back (from blank, from sleep) the video is started again:
// the display, the graphics driver and the password field first
const RESUME_BLANK = 400;
const RESUME_SLEEP = 1200;

export default class LockscreenExtension extends Extension {
    enable() {
        this._promptShown = false;
        this._sleeping = false;
        // Last applied result of _isActive(), see _updateActive()
        this._active = true;
        // Paused through media controls, nothing else resumes playback until played again
        this._userPaused = false;
        this._position = 0;                              // where the video was when it was last closed
        this._settings = this.getSettings();

        // MK: every enable gets its own generation, and so does every start of the player (_run):
        // each waits (for the lock screen dialog, for mpv, for its window), and an unlock, a blank
        // screen or a suspend meanwhile must stop it where it is and end the mpv it started.
        // Never carry on after unlock: an mpv window left on the unlocked desktop sits invisible
        // on top of every window and takes their clicks.
        const gen = this._gen = (this._gen ?? 0) + 1;
        this._setup(gen).catch((e) => {
            if (gen !== this._gen)
                return;                                  // (a stale setup: already cleaned up)
            logError(`Unable to setup extension: ${e}`);
            this.disable();
        });
    }

    // MK: still the current run (not disabled, not re-enabled since)?
    _current(gen) {
        return gen === this._gen && this._settings !== null;
    }

    async _setup(gen) {
        if (!this._checkMpv())
            return;

        const videoPaths = this._getVideoPaths();
        if (!videoPaths)
            return;

        this._readPlaybackSettings();
        this._playlist = this._createPlaylist(videoPaths);
        this._setupWatchers();
        await this._setupInjector();
        if (!this._current(gen))
            return;
        this._injected = true;
        if (this._isActive())
            this._start();
        else
            this._active = false;                        // (locked with the screen already off)
    }

    // MK: open the player and show it. Until its first frame, and should any of this fail, the
    // still picture is what you see.
    _start() {
        this._cancelResume();
        if (this._player || !this._injected)
            return;
        const run = this._run = (this._run ?? 0) + 1;
        const player = this._player = this._setupPlayer(this._playlist);
        if (this._settings.get_boolean(Keys.MPRIS_ENABLED) && !this._mpris)
            this._setupMpris();
        this._inhibitSleep();
        const open = async () => {
            const current = () => run === this._run && this._settings !== null;
            await player.run();
            if (!current())
                return player.destroy();                 // (ends its mpv: force_exit)
            const window = await player.waitForWindow(WINDOW_TIMEOUT);
            if (!current())
                return player.destroy();
            this._setupRenderer(window);
        };
        open().catch(e => {
            player.destroy();
            if (run !== this._run)
                return;
            logError(`The video didn't start, the still picture stays: ${e}`);
            this._release();
        });
    }

    // MK: the screen is off, or the computer is about to sleep: the player's process ends, there
    // and then (paused, it would keep its decoder and its GPU context, which keeps a graphics
    // card from powering down and is what some of them can't come back from). Its window's copies
    // go first and the still picture shows in their place, so there's something to wake up to.
    _release() {
        this._cancelResume();
        this._run = (this._run ?? 0) + 1;                // (a start still under way stops)
        this._onCovered?.(false);
        this._renderer?.destroy();
        this._renderer = null;
        const player = this._player;
        this._player = null;
        if (!player) {
            this._allowSleep();
            return;
        }
        this._position = player.position;
        player.destroy();
        // the suspend waits (logind's own limit: 5 s) until the process is really gone
        player.exited.then(() => {
            if (!this._player)
                this._allowSleep();
        });
    }

    // MK: how extension.js hears that the video covers the still picture (true), or doesn't
    onCovered(callback) {
        this._onCovered = callback;
    }

    // MK: a delay lock on sleep, held while there's a player to close first
    _inhibitSleep() {
        if (this._inhibitor || this._inhibiting)
            return;
        const cancel = this._inhibiting = new Gio.Cancellable();
        LoginManager.getLoginManager().inhibit('The lock screen closes its video first', cancel).then(lock => {
            if (cancel.is_cancelled()) {
                lock?.close(null);
                return;
            }
            this._inhibiting = null;
            this._inhibitor = lock;
        }).catch(() => {
            if (this._inhibiting === cancel)
                this._inhibiting = null;                 // (no logind: the player is closed all the same)
        });
    }

    _allowSleep() {
        this._inhibiting?.cancel();
        this._inhibiting = null;
        try {
            this._inhibitor?.close(null);
        } catch {}
        this._inhibitor = null;
    }

    _cancelResume() {
        if (this._resumeId)
            GLib.source_remove(this._resumeId);
        this._resumeId = 0;
    }

    // MK: zero-lag mode keeps the video in step with the screen (its refresh rate, from
    // the stage's view), frames resampled to the display rather than to an audio clock
    _frameArgs() {
        if (!this._settings.get_boolean('zero-lag-lock'))
            return [];
        const rate = global.stage.peek_stage_views?.()[0]?.get_refresh_rate?.() ?? 0;
        return rate > 1 ? ['--video-sync=display-resample', `--display-fps-override=${rate.toFixed(3)}`] : [];
    }

    // MK: the volume slider, live
    setVolume(volume) {
        this._player?._queueCommand?.('set_property', 'volume', Math.round(volume * 100));
    }

    _checkMpv() {
        if (isMpvAvailable())
            return true;

        sendErrorNotification(
            'Live Lock Screen needs MPV to play media. ' +
            'Install it with your package manager ' +
            '(see the README for details).'
        );
        logError('MPV not found in PATH');
        return false;
    }

    _getVideoPaths() {
        // MK: the desktop's media on the lock screen too, in sync mode
        const videoPath = this._settings.get_boolean('wallpaper-sync-mode')
            ? this._settings.get_string('desktop-wallpaper-path') || this._settings.get_string(Keys.VIDEO_PATH)
            : this._settings.get_string(Keys.VIDEO_PATH);
        if (!videoPath) {
            logWarn('Video not set, falling back');
            return null;
        }

        // The saved path can point to a single file or to a folder of media
        const includeImages = this._settings.get_boolean(Keys.STATIC_IMAGE_ENABLED);
        const videoPaths = resolveMediaPaths(videoPath, includeImages);
        if (videoPaths.length === 0) {
            sendErrorNotification(
                `No supported media found at "${videoPath}". ` +
                `Falling back to the default lock screen.`
            );
            logError(`Nothing to play at "${videoPath}"`);
            return null;
        }

        return videoPaths;
    }

    /**
     * Settings used by the watchers and callbacks during the whole lock,
     * so they have to be read before anything else is set up
     */
    _readPlaybackSettings() {
        this._actionOnBlank = this._settings.get_int(Keys.ACTION_ON_BLANK);
        this._disableOnBattery = this._settings.get_boolean(Keys.PAUSE_ON_BATTERY);
        this._promptPause = this._settings.get_boolean(Keys.PROMPT_PAUSE);
    }

    async _setupInjector() {
        this._injector = new DialogInjector({
            onCreateBackgrounds: this._onCreateBackgrounds.bind(this),
            onPromptShow: this._onPromptShown.bind(this),
            onClockShow: this._onClockShown.bind(this),
        });
        await this._injector.inject();
    }

    _createPlaylist(videoPaths) {
        const playlist = new Playlist({
            videos: videoPaths,
            order: this._settings.get_int(Keys.PLAYLIST_ORDER),
            start: this._settings.get_int(Keys.PLAYLIST_START),
            //NOTE: Last played is the name of the file, because keeping 
            // index is unreliable
            lastPlayed: this._settings.get_string(Keys.PLAYLIST_LAST_PLAYED),
        });
        this._saveLastPlayed(playlist.current());
        return playlist;
    }

    _setupPlayer(playlist) {
        return new MpvPlayerProcess({
            // MK: where it was when it was last closed (the screen went off, or it slept)
            startAt: this._position,
            fadeMs: this._settings.get_int('animation-duration'),
            playlist,
            actionOnEnd: this._settings.get_int(Keys.ACTION_ON_END),
            imageDuration: this._settings.get_int(Keys.PHOTO_DURATION),
            // MK: silent (no audio stream) unless the lock screen's sound is on
            volume: this._settings.get_double('lockscreen-audio-volume'),
            audio: this._settings.get_boolean('lockscreen-audio-enabled'),
            extraArgs: this._frameArgs(),
            useVideorate: this._settings.get_boolean(Keys.USE_VIDEORATE),
            framerate: this._settings.get_int(Keys.FRAMERATE),
            configPath: this.dir.get_child('external').get_child('mpv.conf').get_path(),
            profile: this._settings.get_int(Keys.MPV_PROFILE),
            customArgs: this._settings.get_strv(Keys.MPV_CUSTOM_ARGS),
            onSizeChange: (w, h) => {
                if (!this._renderer) return;

                this._renderer.setSize(w, h);
                // If clones werent created till this point, create them now
                if (!this._renderer.clonesCreated())
                    this._injector.recreateBackgrounds();
            },
            onPauseChange: (paused) => {
                this._mpris?.setPlaying(!paused);
            },
            onFileChange: (path) => {
                this._mpris?.setTrack(path);
                this._saveLastPlayed(path);
            },
            onNext: () => this._switchVideo(() => this._player?.next()),
            // The new video is ready, end the blackout started by _switchVideo()
            onPlaybackRestart: () => this._renderer?.blackin(),
        });
    }

    /**
     * Fades to black and loads new video with load() callback
     * @param {() => void} load - Loads the other video, e.g. player.next()
     */
    _switchVideo(load) {
        if (this._renderer)
            this._renderer.blackout(load);
        else
            load();
    }

    _setupRenderer(window) {
        this._renderer = new VideoRenderer({
            window,
            w: this._player.w,
            h: this._player.h,
            scalingMode: this._settings.get_int(Keys.SCALING_MODE),
            fadeInDuration: this._settings.get_int(Keys.FADE_IN_DURATION),
            blurRadius: this._settings.get_int(Keys.BLUR_RADIUS),
            blurBrightness: this._settings.get_double(Keys.BLUR_BRIGHTNESS),
            promptGrayscale: this._settings.get_boolean(Keys.PROMPT_GRAYSCALE),
            promptChangeBlur: this._settings.get_boolean(Keys.PROMPT_CHANGE_BLUR),
            promptAnimDuration: this._settings.get_int(Keys.PROMPT_BLUR_ANIM_DURATION),
            promptBlurBrightness: this._settings.get_double(Keys.PROMPT_BLUR_BRIGHTNESS),
            // (never less blurred with the password field than without it)
            promptBlurRadius: Math.max(this._settings.get_int(Keys.PROMPT_BLUR_RADIUS), this._settings.get_int(Keys.BLUR_RADIUS)),
            blackoutDuration: this._settings.get_boolean(Keys.PLAYLIST_FADE_ENABLED)
                ? this._settings.get_int(Keys.PLAYLIST_FADE_DURATION)
                : 0,
            onReady: this._onReady.bind(this),
        });

        // Without a size yet, onSizeChange creates the backgrounds later
        if (this._player.w)
            this._injector.recreateBackgrounds();
    }

    _setupMpris() {
        const play = () => {
            this._userPaused = false;
            this.playVideo();
        };
        const pause = () => {
            this._userPaused = true;
            this._player?.pause();
        };

        this._mpris = new MprisServer({
            canGoNext: this._player.hasMultipleVideos,
            canGoPrevious: this._player.hasMultipleVideos,
            onPlay: play,
            onPause: pause,
            onStop: () => this._player?.stopImmediately(),
            onPlayPause: () => this._player?.isPaused() ? play() : pause(),
            onNext: () => this._switchVideo(() => this._player?.next()),
            onPrevious: () => this._switchVideo(() => this._player?.previous()),
        });
        this._mpris.setTrack(this._player.currentFile);
    }

    _setupWatchers() {
        if (this._disableOnBattery) {
            this._batteryWatcher = new BatteryWatcher({
                onUnplugged: () => this._player?.pause(),
                onPlugged: () => this.playVideo(),
            });
        }

        // Suspending also turns the screen off, so both watchers report the same
        // transition: _updateActive() takes the first and skips the second
        this._sleepWatcher = new SleepWatcher({
            onSleep: () => {
                this._sleeping = true;
                this._updateActive();
            },
            onResume: () => {
                this._sleeping = false;
                this._slept = true;
                this._updateActive();
            },
        });
        this._blankWatcher = new ScreenBlankWatcher({
            onScreenOn: () => this._updateActive(),
            onScreenOff: () => this._updateActive(),
        });
    }

    playVideo() {
        if (!this._player) return;

        //NOTE: Checking if something prevents playback
        const preventPlay = (
            this._userPaused ||
            (this._promptPause && this._promptShown) ||
            (this._disableOnBattery && this._batteryWatcher?.isOnBattery()) ||
            !this._active
        );

        if (!preventPlay)
            this._player.play();
    }

    /**
     * Whether there should be a player at all, as far as sleep and the screen are concerned
     */
    _isActive() {
        return !this._sleeping && (this._blankWatcher?.isOn ?? true);
    }

    _updateActive() {
        if (!this._injected) return;

        const active = this._isActive();
        // If the state hasnt changed, skip (avoiding duplicate calls)
        if (active === this._active) return;
        this._active = active;

        if (!active) {
            this._release();
            if (this._actionOnBlank === ActionOnBlank.RESTART) {
                this._position = 0;
            } else if (this._actionOnBlank === ActionOnBlank.NEXT) {
                this._position = 0;
                this._playlist.increment();
            }
            return;
        }
        // lazily: the display and the password field come back first
        this._cancelResume();
        const wait = this._slept ? RESUME_SLEEP : RESUME_BLANK;
        this._slept = false;
        this._resumeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
            this._resumeId = 0;
            this._start();
            return GLib.SOURCE_REMOVE;
        });
    }

    _saveLastPlayed(path) {
        if (this._settings?.get_string(Keys.PLAYLIST_LAST_PLAYED) !== path)
            this._settings?.set_string(Keys.PLAYLIST_LAST_PLAYED, path);
    }

    _onCreateBackgrounds(monitorIndex, group) {
        this._renderer?.updateBackground(monitorIndex, group);
    }

    _onReady() {
        if (this._promptShown)
            this._renderer?.onPromptShown();             // (back while the password field shows)
        this._renderer?.fadeIn();
        this._onCovered?.(true);
        this.playVideo();
    }

    _onPromptShown() {
        if (this._promptShown) return;
        this._promptShown = true;

        this._renderer?.onPromptShown();
        if (this._promptPause)
            this._player?.pause();
    }

    _onClockShown() {
        if (!this._promptShown) return;
        this._promptShown = false;

        this._renderer?.onClockShown();
        if (this._promptPause)
            this.playVideo();
    }

    /**
     * User unlocked the screen. 
     * Stopping the videoplayblack and cleaning everything up
    */
    disable() {
        this._gen = (this._gen ?? 0) + 1;                // (a setup still under way stops: _current)
        destroySleeps();
        this._release();
        this._injected = false;

        this._mpris?.destroy();
        this._batteryWatcher?.destroy();
        this._sleepWatcher?.destroy();
        this._blankWatcher?.destroy();

        this._injector?.destroy();

        this._settings = null;
        this._mpris = null;
        this._batteryWatcher = null;
        this._sleepWatcher = null;
        this._blankWatcher = null;
        this._injector = null;
        this._onCovered = null;
    }
}
