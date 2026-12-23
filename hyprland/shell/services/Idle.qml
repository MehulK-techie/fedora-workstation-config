pragma Singleton
// Caffeine (keep the screen awake) and Night Light. Each is a child process of the shell: when
// the shell goes, so do they, and neither can be left on by accident.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property bool caffeine: false
    readonly property bool night: Config.opts.nightLight
    property bool nightAvailable: true

    function setNight(on) {
        Config.opts.nightLight = on;
        Config.save();
    }

    Process {
        running: root.caffeine
        // hypridle honours systemd's idle inhibitors
        command: ["systemd-inhibit", "--what=idle", "--who=MK Workstation", "--why=Caffeine is on", "sleep", "infinity"]
        onExited: root.caffeine = false
    }
    Process {
        id: light
        running: root.night && root.nightAvailable
        command: [Sh.bin + "mk-hypr-session", "night-light", String(Config.opts.nightTemperature)]
        onExited: code => {
            // 3: no program that can do it is installed
            if (code === 3) {
                root.nightAvailable = false;
                root.setNight(false);
            }
        }
    }
}
