pragma Singleton
// Wi-Fi, Ethernet, Bluetooth power and Airplane mode. State always comes from the system
// (mk-hypr-radio reads nmcli and rfkill), never from what a button was last set to.
//
// Airplane mode is a thing you turn on: it's never inferred from "Wi-Fi is off", which is what
// made the old bar say "Airplane" whenever Wi-Fi was switched off.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property bool wifiOn: false
    property bool wifiPresent: false
    property string ssid: ""
    property int signal: 0
    property bool ethernet: false
    property bool btOn: false
    property bool btPresent: false
    property bool airplane: false
    property bool busy: action.running
    property var networks: []
    property string wifiError: ""
    property string joining: ""

    readonly property string icon: airplane ? "airplane" : ethernet && !ssid ? "ethernet" : !wifiOn ? "wifi-off" : !ssid ? "wifi-strength-off-outline" : signal > 75 ? "wifi-strength-4" : signal > 50 ? "wifi-strength-3" : signal > 25 ? "wifi-strength-2" : "wifi-strength-1"
    readonly property string label: airplane ? "Airplane mode" : ssid ? ssid : ethernet ? "Wired" : wifiOn ? "Not connected" : "Wi-Fi off"

    function refresh() {
        // an update that arrives while one is being read starts another read afterwards
        if (status.running)
            again = true;
        else
            status.running = true;
    }
    property bool again: false

    function radio(which, on) {
        if (action.running)
            return;
        action.command = [Sh.bin + "mk-hypr-radio", which, on ? "on" : "off"];
        action.running = true;
    }
    function scan(rescan) {
        if (lister.running)
            return;
        lister.command = ["nmcli", "-t", "-f", "IN-USE,SIGNAL,SECURITY,SSID", "device", "wifi", "list", "--rescan", rescan ? "yes" : "no"];
        lister.running = true;
    }
    function join(name, password) {
        if (joiner.running)
            return;
        wifiError = "";
        joining = name;
        // the password goes through stdin, so it never shows up in the process list
        joiner.secret = password || "";
        joiner.command = [Sh.bin + "mk-hypr-radio", "join", name];
        joiner.running = true;
    }

    Process {
        id: status
        command: [Sh.bin + "mk-hypr-radio", "status"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const s = JSON.parse(text);
                    root.wifiPresent = s.wifiPresent;
                    root.wifiOn = s.wifi;
                    root.ssid = s.ssid;
                    root.signal = s.signal;
                    root.ethernet = s.ethernet;
                    root.btPresent = s.btPresent;
                    root.btOn = s.bluetooth;
                    root.airplane = s.airplane;
                } catch (e) {
                    console.warn("MK shell: no radio status");
                }
            }
        }
        onExited: {
            if (root.again) {
                root.again = false;
                debounce.restart();
            }
        }
    }
    Process {
        id: action
        onExited: root.refresh()
    }
    Process {
        id: lister
        stdout: StdioCollector {
            onStreamFinished: {
                const seen = {};
                const list = [];
                for (const line of text.split("\n")) {
                    // nmcli -t escapes ':' and '\' inside fields
                    const f = line.replace(/\\\\/g, "\u0001").replace(/\\:/g, "\u0002").split(":").map(x => x.replace(/\u0002/g, ":").replace(/\u0001/g, "\\"));
                    if (f.length < 4 || !f[3] || seen[f[3]] && f[0] !== "*")
                        continue;
                    if (seen[f[3]])
                        list.splice(list.findIndex(n => n.ssid === f[3]), 1);
                    seen[f[3]] = true;
                    list.push({ active: f[0] === "*", signal: parseInt(f[1]) || 0, secure: f[2] !== "" && f[2] !== "--", ssid: f[3] });
                }
                list.sort((a, b) => b.active - a.active || b.signal - a.signal);
                root.networks = list;
            }
        }
    }
    Process {
        id: joiner
        property string secret: ""
        stdinEnabled: true
        onStarted: {
            write(secret + "\n");
            secret = "";
        }
        stdout: StdioCollector {
            id: joinOut
        }
        onExited: code => {
            root.wifiError = code === 0 ? "" : (joinOut.text.trim().split("\n").pop() || "Could not connect");
            root.joining = "";
            root.refresh();
            root.scan(false);
        }
    }

    // NetworkManager and rfkill both announce changes: follow them instead of polling.
    Process {
        id: nmWatch
        running: true
        command: ["nmcli", "monitor"]
        stdout: SplitParser {
            onRead: debounce.restart()
        }
        onExited: retry.restart()
    }
    Process {
        id: rfWatch
        running: true
        command: ["rfkill", "event"]
        stdout: SplitParser {
            onRead: debounce.restart()
        }
    }
    Timer {
        id: retry
        interval: 10000
        onTriggered: nmWatch.running = true
    }
    Timer {
        id: debounce
        interval: 150
        onTriggered: root.refresh()
    }
    // Signal strength drifts without an event
    Timer {
        interval: 30000
        running: root.ssid !== ""
        repeat: true
        onTriggered: root.refresh()
    }
    Component.onCompleted: refresh()
}
