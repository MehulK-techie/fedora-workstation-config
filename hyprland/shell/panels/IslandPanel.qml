import QtQuick
import qs.services
import qs.widgets

// The Dynamic Island, open: the dial on the left with its modes under it, the toggles on the
// right. It grows out of the pill in the bar and shrinks back into it.
FocusScope {
    id: root
    focus: true
    property bool grown: false
    property string mode: Config.opts.dialMode
    readonly property var modes: [
        { id: "volume", icon: "volume-high", name: "Volume" },
        { id: "brightness", icon: "brightness-6", name: "Brightness" },
        { id: "media", icon: "music-note", name: "Media" },
        { id: "power", icon: "speedometer", name: "Power" }
    ].filter(m => m.id !== "brightness" || Bright.available)

    function opened() {
        // music playing: start on the media dial, else where you left it
        if (!modes.some(m => m.id === mode))
            mode = "volume";
        grow.restart();
        Net.refresh();
    }
    function setMode(m) {
        mode = m;
        Config.opts.dialMode = m;
        Config.save();
    }
    function cycle(d) {
        const i = modes.findIndex(m => m.id === mode);
        setMode(modes[(i + d + modes.length) % modes.length].id);
    }
    // one frame at the pill's size, so the growth has somewhere to start
    Timer {
        id: grow
        interval: 1
        onTriggered: root.grown = true
    }
    Connections {
        target: Ui
        function onOpenChanged() {
            if (Ui.open !== "island")
                root.grown = false;
        }
    }
    Component.onCompleted: Media.watchers++
    Component.onDestruction: Media.watchers--

    Keys.onPressed: e => {
        switch (e.key) {
        case Qt.Key_Right:
        case Qt.Key_Up:
            dial.nudge(1);
            break;
        case Qt.Key_Left:
        case Qt.Key_Down:
            dial.nudge(-1);
            break;
        case Qt.Key_Tab:
            cycle(1);
            break;
        case Qt.Key_Backtab:
            cycle(-1);
            break;
        case Qt.Key_Space:
        case Qt.Key_Return:
        case Qt.Key_Enter:
            dial.pressedCentre();
            break;
        case Qt.Key_1:
        case Qt.Key_2:
        case Qt.Key_3:
        case Qt.Key_4:
            if (modes[e.key - Qt.Key_1])
                setMode(modes[e.key - Qt.Key_1].id);
            break;
        default:
            return;
        }
        e.accepted = true;
    }

    Pane {
        id: card
        anchors.horizontalCenter: parent.horizontalCenter
        y: 5
        width: root.grown ? Math.min(700, root.width - 40) : Ui.pillWidth
        height: root.grown ? 280 : 34
        radius: root.grown ? 28 : 17
        clip: true
        Behavior on width {
            NumberAnimation {
                duration: 260
                easing.type: Easing.OutBack
                easing.overshoot: 0.6
            }
        }
        Behavior on height {
            NumberAnimation {
                duration: 260
                easing.type: Easing.OutBack
                easing.overshoot: 0.6
            }
        }
        Behavior on radius {
            NumberAnimation {
                duration: 200
            }
        }

        // laid out at the full size and revealed, so nothing reflows while the card grows
        Item {
            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(700, root.width - 40)
            height: 280
            opacity: root.grown ? 1 : 0
            Behavior on opacity {
                NumberAnimation {
                    duration: root.grown ? 220 : 90
                }
            }

            Item {
                id: knob
                x: 22
                y: 14
                width: 272
                height: parent.height - 28

                IconButton {
                    visible: root.mode === "media"
                    x: 0
                    y: 84
                    icon: "skip-previous"
                    iconSize: 22
                    enabled: Media.active && Media.player.canGoPrevious
                    onClicked: Media.previous()
                }
                IconButton {
                    visible: root.mode === "media"
                    anchors.right: parent.right
                    y: 84
                    icon: "skip-next"
                    iconSize: 22
                    enabled: Media.active && Media.player.canGoNext
                    onClicked: Media.next()
                }
                Dial {
                    id: dial
                    anchors.horizontalCenter: parent.horizontalCenter
                    steps: root.mode === "power" ? Power.modes.length : 0
                    increment: root.mode === "media" ? 0.02 : 0.05
                    value: root.mode === "volume" ? Math.min(1, Audio.volume) : root.mode === "brightness" ? Bright.level : root.mode === "media" ? (seeking >= 0 ? seeking : Media.progress) : Power.modes.indexOf(Power.mode) / Math.max(1, Power.modes.length - 1)
                    // while you turn the media dial it shows where you'd land; letting go seeks
                    property real seeking: -1
                    icon: root.mode === "volume" ? Audio.icon : root.mode === "brightness" ? "brightness-6" : root.mode === "media" ? (Media.playing ? "pause" : "play") : Power.modeIcon
                    readout: root.mode === "volume" ? (Audio.muted ? "Muted" : Audio.percent + "%") : root.mode === "brightness" ? Bright.percent + "%" : root.mode === "media" ? (Media.active ? Media.time((seeking >= 0 ? seeking * Media.length : Media.position)) : "Silent") : Power.modeLabel
                    caption: root.mode === "volume" ? Audio.device : root.mode === "brightness" ? (Idle.night ? "Warm" : "Display") : root.mode === "media" ? (Media.length > 0 ? Media.time(Media.length) : "") : "Power mode"
                    off: root.mode === "volume" && Audio.muted || root.mode === "media" && !Media.active
                    tint: root.mode !== "power" ? Theme.accent : Power.mode === "performance" ? "#ff5c5c" : Power.mode === "power-saver" ? "#3584e4" : "#f6f5f4"
                    onMoved: v => {
                        switch (root.mode) {
                        case "volume":
                            Audio.set(v);
                            break;
                        case "brightness":
                            Bright.set(v);
                            break;
                        case "media":
                            seeking = v;
                            break;
                        case "power":
                            Power.setMode(Power.modes[Math.round(v * (Power.modes.length - 1))]);
                            break;
                        }
                    }
                    onReleased: v => {
                        if (root.mode === "media") {
                            Media.seekTo(v);
                            seeking = -1;
                        }
                    }
                    onPressedCentre: {
                        switch (root.mode) {
                        case "volume":
                            Audio.toggleMute();
                            break;
                        case "brightness":
                            Idle.setNight(!Idle.night);
                            break;
                        case "media":
                            Media.toggle();
                            break;
                        case "power":
                            Power.cycleMode();
                            break;
                        }
                    }
                }
                // what the dial controls
                Rectangle {
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    width: tabs.width + 8
                    height: 40
                    radius: 20
                    color: Theme.tile
                    Rectangle {
                        x: 4 + Math.max(0, root.modes.findIndex(m => m.id === root.mode)) * 54
                        y: 4
                        width: 54
                        height: 32
                        radius: 16
                        color: Theme.accent
                        Behavior on x {
                            NumberAnimation {
                                duration: Theme.normal
                                easing.type: Easing.OutCubic
                            }
                        }
                    }
                    Row {
                        id: tabs
                        x: 4
                        y: 4
                        Repeater {
                            model: root.modes
                            MouseArea {
                                required property var modelData
                                width: 54
                                height: 32
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.setMode(modelData.id)
                                Icon {
                                    anchors.centerIn: parent
                                    name: parent.modelData.icon
                                    size: 18
                                    color: root.mode === parent.modelData.id ? Theme.onAccent : Theme.dim
                                }
                            }
                        }
                    }
                }
            }

            Column {
                anchors.left: knob.right
                anchors.leftMargin: 22
                anchors.right: parent.right
                anchors.rightMargin: 22
                y: 18
                spacing: 12

                Item {
                    width: parent.width
                    height: 44
                    Column {
                        width: parent.width - 80
                        anchors.verticalCenter: parent.verticalCenter
                        Label {
                            width: parent.width
                            text: Media.active ? Media.title : Clock.day + "  ·  " + Clock.time
                            bold: true
                            font.pixelSize: 16
                        }
                        Label {
                            width: parent.width
                            text: Media.active ? Media.artist : Power.hasBattery ? Power.percent + "%  ·  " + Power.status : Power.status
                            color: Theme.dim
                            font.pixelSize: 12
                        }
                    }
                    Row {
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 4
                        IconButton {
                            icon: "calendar"
                            base: Theme.tile
                            onClicked: Ui.show("calendar")
                        }
                        IconButton {
                            icon: "tune"
                            base: Theme.tile
                            onClicked: Ui.show("quick")
                        }
                    }
                }
                Grid {
                    id: strip
                    width: parent.width
                    columns: 4
                    spacing: 8
                    readonly property real w: (width - 24) / 4
                    Tile {
                        width: strip.w
                        height: 88
                        icon: Net.wifiOn ? "wifi" : "wifi-off"
                        title: "Wi-Fi"
                        on: Net.wifiOn
                        enabled: Net.wifiPresent
                        onClicked: Net.radio("wifi", !Net.wifiOn)
                        onRightClicked: Ui.show("wifi")
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: Net.btOn ? "bluetooth" : "bluetooth-off"
                        title: "Bluetooth"
                        on: Net.btOn
                        enabled: Net.btPresent
                        onClicked: Net.radio("bluetooth", !Net.btOn)
                        onRightClicked: Ui.show("bluetooth")
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: Notifs.dnd ? "bell-off" : "bell-outline"
                        title: "Quiet"
                        on: Notifs.dnd
                        onClicked: Notifs.setDnd(!Notifs.dnd)
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: Idle.caffeine ? "coffee" : "coffee-outline"
                        title: "Caffeine"
                        on: Idle.caffeine
                        onClicked: Idle.caffeine = !Idle.caffeine
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: "weather-night"
                        title: "Night Light"
                        on: Idle.night
                        enabled: Idle.nightAvailable
                        onClicked: Idle.setNight(!Idle.night)
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: "monitor-screenshot"
                        title: "Screenshot"
                        onClicked: Ui.close(() => Sh.mk("mk-hypr-shot", "area"))
                    }
                    AirplaneTile {
                        width: strip.w
                        height: 88
                    }
                    Tile {
                        width: strip.w
                        height: 88
                        icon: "lock"
                        title: "Lock"
                        onClicked: Ui.close(() => Sh.run(["loginctl", "lock-session"]))
                    }
                }
            }
        }
    }
}
