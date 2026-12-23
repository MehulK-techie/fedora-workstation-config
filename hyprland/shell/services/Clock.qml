pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    readonly property alias date: clock.date
    readonly property string time: Qt.formatDateTime(clock.date, "HH:mm")
    readonly property string day: Qt.formatDateTime(clock.date, "ddd d MMM")

    // the focus timer (mk-timer) writes its state here
    property var timer: null
    property real left: 0
    function mmss(s) {
        s = Math.max(0, Math.ceil(s));
        const h = Math.floor(s / 3600), p = n => String(n).padStart(2, "0");
        return (h ? h + ":" : "") + p(Math.floor(s % 3600 / 60)) + ":" + p(s % 60);
    }
    function tick() {
        left = !timer || !timer.running ? 0 : timer.paused ? (timer.left || 0) : Math.max(0, timer.end - Date.now() / 1000);
    }
    readonly property bool timing: !!timer && !!timer.running && left > 0

    SystemClock {
        id: clock
        precision: SystemClock.Minutes
    }
    FileView {
        path: (Quickshell.env("XDG_CACHE_HOME") || Quickshell.env("HOME") + "/.cache") + "/mk-workstation/timer.json"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: {
            try {
                root.timer = JSON.parse(text());
            } catch (e) {
                root.timer = null;
            }
            root.tick();
        }
        onLoadFailed: root.timer = null
    }
    Timer {
        interval: 1000
        repeat: true
        running: !!root.timer && !!root.timer.running
        onTriggered: root.tick()
    }
    // Camera in use: the webcam driver's use count goes up while something holds it open
    property bool camera: false
    FileView {
        id: uvc
        path: "/sys/module/uvcvideo/refcnt"
        printErrors: false
        onLoaded: root.camera = Number(text()) > 0
    }
    Timer {
        interval: 4000
        repeat: true
        running: true
        onTriggered: uvc.reload()
    }
}
