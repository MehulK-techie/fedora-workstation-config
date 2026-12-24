// MK Shell Engine: what's playing, inside the centre capsule (the Dynamic Island), left of the time:
// a tiny record with the song's cover, turning while it plays (modules/disc.js), and the title. Pointing
// at it shows Previous, Play / Pause and Next; a click opens the control card (modules/controlCard.js)
// under it. Pause, stop or quit, and the capsule is the clean clock again.
//
// mk-indicator's media tile (mediaTile.js) decides which player counts, fetches covers and talks to the
// player; it hands its state over here (Main.panel._mkNowPlaying.update) and keeps its own pill off
// the right of the bar meanwhile. With this module off, that pill is back.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { Disc } from './disc.js';
import { isRealMedia, STEADY_MS } from './mediaFilter.js';
import { moving, slideIn } from './motion.js';

const FADE = 160, LINGER = 350;                   // ms: coming and going; how long after the pointer left
const EASE = Clutter.AnimationMode.EASE_OUT_CUBIC;

export class NowPlaying extends Module {
    constructor() {
        super('now playing');
        this._open = this._wide = false;
        this._build();
        Main.panel._mkNowPlaying = this;
        this.onDestroy(() => {
            if (Main.panel._mkNowPlaying === this)
                delete Main.panel._mkNowPlaying;
            Main.panel._mkMediaSource?.publish();     // (the pill on the right takes over)
        });
        Main.panel._mkMediaSource?.publish();
    }

    _build() {
        // (the outer actor fades with the clock when the island shows a notice; the inner one is this module's)
        this.actor = this.own(new St.Bin({style_class: 'mk-np', visible: false, y_align: Clutter.ActorAlign.CENTER}));
        this._pill = new St.BoxLayout({style_class: 'mk-np-pill', reactive: true, track_hover: true, clip_to_allocation: true,
            accessible_name: 'Now playing'});
        this.actor.set_child(this._pill);
        this._face = new St.Button({style_class: 'mk-np-face', can_focus: true, y_align: Clutter.ActorAlign.CENTER,
            accessible_name: 'Open the player'});
        const face = new St.BoxLayout({style_class: 'mk-np-row'});
        this._disc = new Disc(this, 18);
        this._title = new St.Label({style_class: 'mk-np-title', y_align: Clutter.ActorAlign.CENTER});
        this._title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        [this._disc.actor, this._title].forEach(a => face.add_child(a));
        this._face.set_child(face);
        this._pill.add_child(this._face);
        this._controls = new St.BoxLayout({style_class: 'mk-np-controls', visible: false, clip_to_allocation: true,
            y_align: Clutter.ActorAlign.CENTER});
        const control = (icon, name, method) => {
            const b = new St.Button({style_class: 'mk-np-control', can_focus: true, accessible_name: name,
                child: new St.Icon({icon_name: icon, icon_size: 14})});
            this.connect(b, 'clicked', () => Main.panel._mkMediaSource?.control(method));
            this._controls.add_child(b);
            return b;
        };
        control('media-skip-backward-symbolic', 'Previous', 'Previous');
        this._play = control('media-playback-pause-symbolic', 'Pause', 'PlayPause');
        control('media-skip-forward-symbolic', 'Next', 'Next');
        this._pill.add_child(this._controls);
        this._pill.add_child(new St.Widget({style_class: 'mk-island-divider mk-np-divider', y_align: Clutter.ActorAlign.CENTER}));
        this.connect(this._pill, 'notify::hover', () => this._hovered());
        this.connect(this._face, 'clicked', () => (Main.panel._mkControlCard
            ? Main.panel._mkControlCard.toggle() : Main.panel._mkMediaSource?.openPlayer(this._face)));
        // the record turns only where you can see it: not under a full-screen window, not in the Overview
        const seen = () => this._turn();
        this.connect(global.display, 'in-fullscreen-changed', seen);
        this.connect(Main.overview, 'showing', seen);
        this.connect(Main.overview, 'hidden', seen);
        Main.panel._centerBox.insert_child_at_index(this.actor, 0);
    }

    // STATE: {title, artist, art (CSS for the cover, or ''), playing, busName, lengthUs, volume}, or null
    // when nothing plays. (Steadiness is already judged; a muted or very short clip in a browser isn't music.)
    update(state) {
        if (!this.alive)
            return false;
        const show = Boolean(state?.title) && isRealMedia({...state, steadyMs: STEADY_MS});
        if (show) {
            const title = String(state.title);
            // (a fade, in place: the capsule takes its new width once, and never moves a frame at a time)
            if (title !== this._title.text)
                slideIn([this._title], 0, FADE, () => (this._title.text = title));
            this._face.accessible_name = `Now playing: ${state.title}${state.artist ? `, ${state.artist}` : ''}`;
            this._disc.setArt(state.art || '');
            this._play.child.icon_name = state.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            this._play.accessible_name = state.playing ? 'Pause' : 'Play';
        }
        this._playing = show && state.playing;
        this._turn();
        if (show !== this._open) {
            this._open = show;
            if (!show)
                this._widen(false, true);
            this._show(this.actor, show);
        }
        return show;
    }

    _turn() {
        const covered = Main.layoutManager.primaryMonitor?.inFullscreen || Main.overview.visible;
        this._disc.turn(this._playing && !covered);
    }

    _hovered() {
        this._lingerId = this.clearSource(this._lingerId);
        if (this._pill.hover) {
            this._widen(true);
        } else {
            this._lingerId = this.timeout(LINGER, () => {
                this._lingerId = 0;
                this._widen(false);
            });
        }
    }

    _widen(wide, instant = false) {
        if (wide === this._wide || (wide && !this._open))
            return;
        this._wide = wide;
        this._show(this._controls, wide, instant);
    }

    // ACTOR comes and goes with a fade. (The bar is laid out once, when it appears or goes: easing its
    // width laid the whole bar and the capsule's glass out again on every frame.)
    _show(actor, show, instant = false) {
        actor.remove_all_transitions();
        if (instant || !moving() || !actor.get_parent()?.mapped) {
            actor.visible = show;
            actor.opacity = 255;
            return;
        }
        if (show) {
            if (!actor.visible)
                actor.opacity = 0;
            actor.visible = true;
        }
        actor.ease({opacity: show ? 255 : 0, duration: show ? FADE : FADE / 2, mode: EASE, onStopped: () => {
            if (!this.alive)
                return;
            actor.visible = show;
            actor.opacity = 255;
        }});
    }
}
