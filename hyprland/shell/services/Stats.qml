pragma Singleton
// CPU, temperature and memory for the bar's MK Pulse badge; top processes only while its
// popover is open. Reads /proc and hwmon directly; never touches the NVIDIA GPU, so it stays
// asleep.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property int cpu: 0
    property int temp: 0
    property real memUsed: 0
    property real memTotal: 1
    property string load: ""
    property var history: []
    property var processes: []
    property bool detailed: false
    property string tempPath: ""
    property var last: null

    readonly property color colour: temp >= 92 ? Theme.bad : temp >= 80 ? Theme.warn : Theme.dim

    function sample() {
        stat.reload();
        mem.reload();
        if (tempPath)
            tempFile.reload();
        if (detailed)
            loadFile.reload();
    }

    Timer {
        interval: root.detailed ? 1500 : 3000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: root.sample()
    }
    FileView {
        id: stat
        path: "/proc/stat"
        onLoaded: {
            const f = text().split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
            const total = f.reduce((a, b) => a + b, 0), idle = f[3] + f[4];
            if (root.last && total > root.last.total)
                root.cpu = Math.round(100 * (1 - (idle - root.last.idle) / (total - root.last.total)));
            root.last = { total: total, idle: idle };
            root.history = root.history.concat([root.cpu]).slice(-40);
        }
    }
    FileView {
        id: mem
        path: "/proc/meminfo"
        onLoaded: {
            const t = text();
            const total = Number((/MemTotal:\s+(\d+)/.exec(t) || [0, 1])[1]), free = Number((/MemAvailable:\s+(\d+)/.exec(t) || [0, 0])[1]);
            root.memTotal = total / 1048576;
            root.memUsed = (total - free) / 1048576;
        }
    }
    FileView {
        id: loadFile
        path: "/proc/loadavg"
        onLoaded: root.load = text().split(" ").slice(0, 3).join("  ")
    }
    FileView {
        id: tempFile
        path: root.tempPath
        printErrors: false
        onLoaded: root.temp = Math.round(Number(text()) / 1000)
    }
    // k10temp (AMD) or coretemp (Intel), else the first thermal zone
    Process {
        running: true
        command: ["sh", "-c", "for n in k10temp zenpower coretemp; do for h in /sys/class/hwmon/hwmon*; do [ \"$(cat \"$h/name\" 2>/dev/null)\" = \"$n\" ] && [ -r \"$h/temp1_input\" ] && echo \"$h/temp1_input\" && exit; done; done; for z in /sys/class/thermal/thermal_zone*/temp; do [ -r \"$z\" ] && echo \"$z\" && exit; done"]
        stdout: StdioCollector {
            onStreamFinished: root.tempPath = text.trim()
        }
    }
    Process {
        id: top
        command: ["top", "-b", "-n", "2", "-d", "0.8", "-w", "200"]
        environment: ({ LC_ALL: "C" })
        stdout: StdioCollector {
            onStreamFinished: {
                // the second report is the one with real CPU figures
                const part = text.split(/^top - /m).pop().split("\n");
                const at = part.findIndex(l => /^\s*PID\s/.test(l));
                if (at < 0)
                    return;
                const head = part[at].trim().split(/\s+/);
                const c = head.indexOf("%CPU"), m = head.indexOf("%MEM"), n = head.indexOf("COMMAND");
                root.processes = part.slice(at + 1).map(l => l.trim().split(/\s+/)).filter(f => f.length > n && f[n] !== "top").slice(0, 6).map(f => ({ pid: f[0], cpu: Number(f[c]), mem: Number(f[m]), name: f.slice(n).join(" ") }));
            }
        }
    }
    Timer {
        interval: 2500
        running: root.detailed
        repeat: true
        triggeredOnStart: true
        onTriggered: if (!top.running) top.running = true
    }
}
