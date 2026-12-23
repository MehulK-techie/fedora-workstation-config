pragma Singleton
// The player to show: whatever is playing real audio. Clips under 25 s (reels, ads, previews)
// don't count, the same rule as the GNOME session.
import QtQuick
import Quickshell
import Quickshell.Services.Mpris

Singleton {
    id: root
    function real(p) {
        return p && p.trackTitle && !(p.lengthSupported && p.length > 0 && p.length < 25);
    }
    readonly property var candidates: Mpris.players.values.filter(p => real(p)).map(p => ({ player: p, playing: p.isPlaying }))
    property var player: null
    // Stay with the current player until another one plays while it doesn't
    onCandidatesChanged: {
        const now = candidates.find(c => c.player === player);
        const playing = candidates.find(c => c.playing);
        if (now && (now.playing || !playing))
            return;
        player = (playing || candidates[0] || { player: null }).player;
    }
    readonly property bool active: !!player
    readonly property bool playing: active && player.isPlaying
    readonly property string title: active ? player.trackTitle : ""
    readonly property string artist: active ? (player.trackArtist || player.identity || "") : ""
    readonly property string art: active ? (player.trackArtUrl || "") : ""
    readonly property real length: active && player.lengthSupported ? player.length : 0
    property real position: 0
    readonly property real progress: length > 0 ? Math.max(0, Math.min(1, position / length)) : 0
    // set by whatever shows progress, so nothing ticks while nobody is looking
    property int watchers: 0

    function sync() {
        position = active && player.positionSupported ? player.position : 0;
    }
    function toggle() {
        if (active && player.canTogglePlaying)
            player.togglePlaying();
    }
    function next() {
        if (active && player.canGoNext)
            player.next();
    }
    function previous() {
        if (active && player.canGoPrevious)
            player.previous();
    }
    function seekTo(fraction) {
        if (!active || !player.canSeek || length <= 0)
            return;
        position = Math.max(0, Math.min(1, fraction)) * length;
        player.position = position;
    }
    function time(s) {
        s = Math.max(0, Math.floor(s));
        const m = Math.floor(s / 60);
        return (m >= 60 ? Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0") : m) + ":" + String(s % 60).padStart(2, "0");
    }
    onTitleChanged: sync()
    onWatchersChanged: sync()
    Timer {
        interval: 500
        repeat: true
        running: root.playing && root.watchers > 0
        onTriggered: root.sync()
    }
}
