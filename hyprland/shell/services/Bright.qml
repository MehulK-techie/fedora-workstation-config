pragma Singleton
// Screen brightness: read from sysfs (which notifies when anything writes it), set with
// brightnessctl, which asks logind, so it needs no root.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property string device: ""
    property int max: 0
    property int raw: 0
    readonly property bool available: max > 0
    // perceived level: brightnessctl -e4 works on the same curve
    readonly property real level: available ? Math.pow(raw / max, 1 / 4) : 0
    readonly property int percent: Math.round(level * 100)
    property real wanted: -1

    function set(v) {
        if (!available)
            return;
        wanted = Math.max(0.05, Math.min(1, v));
        if (!setter.running)
            apply();
    }
    function apply() {
        const v = wanted;
        wanted = -1;
        setter.command = ["brightnessctl", "-q", "-d", device, "set", String(Math.max(1, Math.round(Math.pow(v, 4) * max)))];
        setter.running = true;
    }
    function step(d) {
        set(level + d);
    }

    Process {
        id: setter
        // a fast drag only ever has one brightnessctl running, then the newest value
        onExited: {
            file.reload();
            if (root.wanted >= 0)
                root.apply();
        }
    }
    Process {
        running: true
        command: ["brightnessctl", "-m", "-c", "backlight"]
        stdout: StdioCollector {
            onStreamFinished: {
                // name,class,current,percent,max; a GPU's device beats the generic ACPI one
                const rows = text.trim().split("\n").map(l => l.split(",")).filter(r => r.length >= 5);
                const row = rows.find(r => !/^acpi_video/.test(r[0])) || rows[0];
                if (!row)
                    return;
                root.max = parseInt(row[4]) || 0;
                root.raw = parseInt(row[2]) || 0;
                root.device = row[0];
            }
        }
    }
    FileView {
        id: file
        path: root.device ? (Quickshell.env("MK_SYSFS_ROOT") || "/sys") + "/class/backlight/" + root.device + "/brightness" : ""
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: {
            const v = parseInt(text());
            if (isNaN(v) || v === root.raw)
                return;
            root.raw = v;
            if (root.armed)
                Ui.flash("brightness");
        }
    }
    property bool armed: false
    Timer {
        running: root.available
        interval: 1500
        onTriggered: root.armed = true
    }
}
