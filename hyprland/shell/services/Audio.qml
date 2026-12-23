pragma Singleton
// Volume and microphone, live from PipeWire: no polling, and always what the mixer shows.
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire

Singleton {
    id: root
    readonly property var sink: Pipewire.defaultAudioSink
    readonly property var source: Pipewire.defaultAudioSource
    readonly property bool ready: !!(sink && sink.ready && sink.audio)
    readonly property real volume: ready ? sink.audio.volume : 0
    readonly property bool muted: ready ? sink.audio.muted : false
    readonly property int percent: Math.round(volume * 100)
    readonly property bool micMuted: source && source.ready && source.audio ? source.audio.muted : false
    readonly property string device: sink ? (sink.description || sink.nickname || sink.name) : "No output"
    readonly property var sinks: Pipewire.nodes.values.filter(n => n.audio && n.isSink && !n.isStream)

    // Something is recording from the microphone / the screen is being shared
    readonly property bool micInUse: Pipewire.nodes.values.some(n => n.isStream && n.type === PwNodeType.AudioInStream && !/pavucontrol|peak|quickshell|cava/i.test(n.name || ""))
    readonly property bool screenShared: Pipewire.nodes.values.some(n => /^(xdph|xdg-desktop-portal)/.test(n.name || ""))

    readonly property string icon: !ready || muted || percent === 0 ? "volume-off" : percent < 34 ? "volume-low" : percent < 67 ? "volume-medium" : "volume-high"

    function set(v) {
        if (!ready)
            return;
        const x = Math.max(0, Math.min(1, v));
        sink.audio.volume = x;
        if (muted && x > 0)
            sink.audio.muted = false;
    }
    function step(d) {
        set(Math.round((volume + d) * 100) / 100);
    }
    function toggleMute() {
        if (ready)
            sink.audio.muted = !sink.audio.muted;
    }
    function toggleMic() {
        if (source && source.audio)
            source.audio.muted = !source.audio.muted;
    }
    function use(node) {
        Pipewire.preferredDefaultAudioSink = node;
    }

    PwObjectTracker {
        objects: [root.sink, root.source]
    }

    // Flash the level in the island when it changes, but not while the shell starts
    property bool armed: false
    Timer {
        running: root.ready
        interval: 1500
        onTriggered: root.armed = true
    }
    onPercentChanged: if (armed) Ui.flash("volume")
    onMutedChanged: if (armed) Ui.flash("volume")
    onSinkChanged: {
        armed = false;
        rearm.restart();
    }
    Timer {
        id: rearm
        interval: 1000
        onTriggered: root.armed = true
    }
}
