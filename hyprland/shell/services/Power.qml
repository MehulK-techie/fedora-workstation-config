pragma Singleton
// Battery (UPower) and power mode (power-profiles-daemon / tuned-ppd over D-Bus).
import QtQuick
import Quickshell
import Quickshell.Services.UPower

Singleton {
    id: root
    readonly property var battery: UPower.displayDevice
    readonly property bool hasBattery: !!(battery && battery.ready && battery.isLaptopBattery)
    readonly property int percent: hasBattery ? Math.round(battery.percentage * 100) : 0
    readonly property bool charging: hasBattery && battery.state === UPowerDeviceState.Charging
    readonly property bool plugged: !UPower.onBattery
    readonly property real watts: hasBattery ? Math.abs(battery.changeRate) : 0
    // charging, >50, 20-50, <20: the colours asked for
    readonly property color colour: charging || (plugged && hasBattery) ? Theme.good : percent > 50 ? Theme.text : percent >= 20 ? Theme.warn : Theme.bad

    readonly property var modes: PowerProfiles.hasPerformanceProfile ? ["power-saver", "balanced", "performance"] : ["power-saver", "balanced"]
    readonly property string mode: PowerProfiles.profile === PowerProfile.PowerSaver ? "power-saver" : PowerProfiles.profile === PowerProfile.Performance ? "performance" : "balanced"
    readonly property string modeLabel: ({ "power-saver": "Quiet", "balanced": "Balanced", "performance": "Performance" })[mode]
    readonly property string modeIcon: ({ "power-saver": "leaf", "balanced": "scale-balance", "performance": "rocket-launch" })[mode]

    function setMode(m) {
        if (modes.indexOf(m) < 0)
            return;
        PowerProfiles.profile = m === "power-saver" ? PowerProfile.PowerSaver : m === "performance" ? PowerProfile.Performance : PowerProfile.Balanced;
    }
    function cycleMode() {
        setMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
    }
    function duration(s) {
        if (!s || s <= 0)
            return "";
        const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60);
        return h ? h + " h " + m + " min" : m + " min";
    }
    readonly property string status: {
        if (!hasBattery)
            return "On AC power";
        if (battery.state === UPowerDeviceState.FullyCharged)
            return "Fully charged";
        if (charging)
            return duration(battery.timeToFull) ? duration(battery.timeToFull) + " until full" : "Charging";
        if (plugged)
            return "Plugged in, not charging";
        return duration(battery.timeToEmpty) ? duration(battery.timeToEmpty) + " left" : "On battery";
    }

    property bool armed: false
    Timer {
        running: root.hasBattery
        interval: 2500
        onTriggered: root.armed = true
    }
    onPluggedChanged: if (armed && plugged) Ui.flash("charging")
}
