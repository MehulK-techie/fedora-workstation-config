// MK Shell Engine: what's playing, inside the centre capsule (the Dynamic Island), left of the time:
// the cover (or three dancing bars without one) and the title. Pointing at it opens it up with
// Previous, Play / Pause and Next; a click opens the full player (seek bar, speakers, open the app)
// under it. Pause, stop or quit, and the capsule is the clean clock again.
//
// mk-indicator's media tile (mediaTile.js) decides which player counts, fetches covers and talks to the
// player; it hands its state over here (Main.panel._mkNowPlaying.update) and keeps its own pill off
// the right of the bar meanwhile. With this module off, that pill is back.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Module } from './base.js';
import { isRealMedia, STEADY_MS } from './mediaFilter.js';

const MORPH = 220, LINGER = 350;                  // ms: opening and closing; how long after the pointer left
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
            this._bars = [];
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
        this._art = new St.Widget({style_class: 'mk-np-art', y_align: Clutter.ActorAlign.CENTER, visible: false});
        this._eq = new St.BoxLayout({style_class: 'mk-eq', y_align: Clutter.ActorAlign.CENTER});
        this._bars = [6, 10, 5].map(height => {
            const bar = new St.Widget({style_class: 'mk-eq-bar', y_align: Clutter.ActorAlign.END, height});
            this._eq.add_child(bar);
            return bar;
        });
        this._title = new St.Label({style_class: 'mk-np-title', y_align: Clutter.ActorAlign.CENTER});
        this._title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        [this._art, this._eq, this._title].forEach(a => face.add_child(a));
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
        this.connect(this._face, 'clicked', () => Main.panel._mkMediaSource?.openPlayer(this._face));
        Main.panel._centerBox.insert_child_at_index(this.actor, 0);
    }

    // STATE: {title, artist, art (CSS for the cover, or ''), playing, busName, lengthUs, volume}, or null
    // when nothing plays. (Steadiness is already judged; a muted or very short clip in a browser isn't music.)
    update(state) {
        if (!this.alive)
            return false;
        const show = Boolean(state?.title) && isRealMedia({...state, steadyMs: STEADY_MS});
        if (show) {
            this._title.text = String(state.title);
            this._face.accessible_name = `Now playing: ${state.title}${state.artist ? `, ${state.artist}` : ''}`;
            this._art.style = state.art || null;
            this._art.visible = Boolean(state.art);
            this._eq.visible = !state.art;
            this._play.child.icon_name = state.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            this._play.accessible_name = state.playing ? 'Pause' : 'Play';
        }
        this._dance(show && state.playing && !state.art);
        if (show !== this._open) {
            this._open = show;
            if (!show)
                this._widen(false, true);
            this._morph(this.actor, this._pill, show);
        }
        return show;
    }

    // the bars move only while there's no cover to show and something plays
    _dance(on) {
        if (!on) {
            this._danceId = this.clearSource(this._danceId);
        } else if (!this._danceId) {
            this._danceId = this.timeout(180, () => {
                if (Main.overview.visible)
                    return true;                     // (still while the Overview is up)
                for (const bar of this._bars)
                    bar.ease({height: 3 + Math.round(Math.random() * 9), duration: 170, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
                return true;
            }, GLib.PRIORITY_LOW);
        }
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
        this._morph(this._controls, this._controls, wide, instant);
    }

    // HOLDER opens from nothing to BODY's own width, or closes: the width is eased, then let go, so a
    // longer title is never cut to the old one's width
    _morph(holder, body, open, instant = false) {
        body.remove_all_transitions();
        const done = () => {
            if (!this.alive)
                return;
            holder.visible = open;
            body.set_width(-1);
            body.opacity = 255;
        };
        const from = holder.visible ? body.width : 0;
        if (instant || !St.Settings.get().enable_animations || !holder.get_parent()?.mapped) {
            done();
            return;
        }
        body.set_width(-1);
        holder.visible = true;
        const [, natural] = body.get_preferred_width(-1);
        if (from === 0)
            body.opacity = 0;
        body.set_width(from);
        body.ease({width: open ? natural : 0, opacity: open ? 255 : 0, duration: MORPH, mode: EASE,
            onStopped: finished => finished && done()});
    }
}
