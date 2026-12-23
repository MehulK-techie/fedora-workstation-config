import QtQuick
import Quickshell
import qs.services
import qs.widgets

// Quick Settings, with the notifications under them.
FocusScope {
    id: root
    focus: true
    function opened() {
        Net.refresh();
    }

    Pane {
        anchors.right: parent.right
        anchors.rightMargin: 10
        y: 46
        width: 384
        height: Math.min(root.height - 60, body.y * 2 + body.height)
        radius: 22
        clip: true

        Column {
            id: body
            x: 14
            y: 14
            width: parent.width - 28
            spacing: 10

            Grid {
                id: grid
                width: parent.width
                columns: 2
                spacing: 8
                readonly property real w: (width - 8) / 2
                Tile {
                    wide: true
                    more: true
                    width: grid.w
                    height: 58
                    icon: Net.wifiOn ? "wifi" : "wifi-off"
                    title: "Wi-Fi"
                    sub: !Net.wifiPresent ? "No adapter" : !Net.wifiOn ? "Off" : Net.ssid || "Not connected"
                    on: Net.wifiOn
                    enabled: Net.wifiPresent
                    onClicked: Net.radio("wifi", !Net.wifiOn)
                    onOpened: Ui.show("wifi")
                }
                Tile {
                    wide: true
                    more: true
                    width: grid.w
                    height: 58
                    icon: Net.btOn ? "bluetooth" : "bluetooth-off"
                    title: "Bluetooth"
                    sub: !Net.btPresent ? "No adapter" : Net.btOn ? "On" : "Off"
                    on: Net.btOn
                    enabled: Net.btPresent
                    onClicked: Net.radio("bluetooth", !Net.btOn)
                    onOpened: Ui.show("bluetooth")
                }
                Tile {
                    wide: true
                    width: grid.w
                    height: 58
                    icon: Power.modeIcon
                    title: "Power mode"
                    sub: Power.modeLabel
                    on: Power.mode !== "balanced"
                    onClicked: Power.cycleMode()
                }
                Tile {
                    wide: true
                    width: grid.w
                    height: 58
                    icon: Notifs.dnd ? "bell-off" : "bell-outline"
                    title: "Do Not Disturb"
                    sub: Notifs.dnd ? "On" : "Off"
                    on: Notifs.dnd
                    onClicked: Notifs.setDnd(!Notifs.dnd)
                }
            }
            Row {
                id: small
                width: parent.width
                spacing: 8
                readonly property real w: (width - 32) / 5
                Tile {
                    width: small.w
                    height: 62
                    icon: "weather-night"
                    title: "Night"
                    on: Idle.night
                    enabled: Idle.nightAvailable
                    onClicked: Idle.setNight(!Idle.night)
                }
                Tile {
                    width: small.w
                    height: 62
                    icon: "coffee-outline"
                    title: "Caffeine"
                    on: Idle.caffeine
                    onClicked: Idle.caffeine = !Idle.caffeine
                }
                Tile {
                    width: small.w
                    height: 62
                    icon: Audio.micMuted ? "microphone-off" : "microphone"
                    title: Audio.micMuted ? "Mic off" : "Mic"
                    on: Audio.micMuted
                    onClicked: Audio.toggleMic()
                }
                AirplaneTile {
                    width: small.w
                    height: 62
                }
                Tile {
                    width: small.w
                    height: 62
                    icon: "monitor-screenshot"
                    title: "Snip"
                    onClicked: Ui.close(() => Sh.mk("mk-hypr-shot", "area"))
                }
            }
            Slider {
                width: parent.width
                icon: Audio.icon
                value: Math.min(1, Audio.volume)
                off: Audio.muted
                onMoved: v => Audio.set(v)
                onIconClicked: Audio.toggleMute()
            }
            Slider {
                width: parent.width
                visible: Bright.available
                icon: "brightness-6"
                value: Bright.level
                onMoved: v => Bright.set(v)
            }

            Rectangle {
                width: parent.width
                height: 62
                visible: Media.active
                radius: 14
                color: Theme.tile
                Rectangle {
                    x: 9
                    y: 9
                    width: 44
                    height: 44
                    radius: 9
                    color: Theme.tile
                    clip: true
                    Icon {
                        anchors.centerIn: parent
                        name: "music-note"
                        color: Theme.dim
                    }
                    Image {
                        anchors.fill: parent
                        source: Media.art
                        sourceSize: Qt.size(96, 96)
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                    }
                }
                Column {
                    x: 64
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 180
                    Label {
                        width: parent.width
                        text: Media.title
                        bold: true
                    }
                    Label {
                        width: parent.width
                        text: Media.artist
                        color: Theme.dim
                        font.pixelSize: 11
                    }
                }
                Row {
                    anchors.right: parent.right
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    IconButton {
                        icon: "skip-previous"
                        onClicked: Media.previous()
                    }
                    IconButton {
                        icon: Media.playing ? "pause" : "play"
                        iconSize: 22
                        onClicked: Media.toggle()
                    }
                    IconButton {
                        icon: "skip-next"
                        onClicked: Media.next()
                    }
                }
            }

            Item {
                width: parent.width
                height: 34
                Label {
                    height: parent.height
                    text: Power.hasBattery ? Power.percent + "%  ·  " + Power.status : Power.status
                    color: Theme.dim
                    font.pixelSize: 12
                    width: parent.width - 150
                }
                Row {
                    anchors.right: parent.right
                    spacing: 4
                    IconButton {
                        icon: "volume-high"
                        base: Theme.tile
                        onClicked: Ui.close(() => Sh.run(["pavucontrol"]))
                    }
                    IconButton {
                        icon: "cog"
                        base: Theme.tile
                        onClicked: Ui.close(() => Sh.run(["env", "XDG_CURRENT_DESKTOP=GNOME", "gnome-control-center"]))
                    }
                    IconButton {
                        icon: "lock"
                        base: Theme.tile
                        onClicked: Ui.close(() => Sh.run(["loginctl", "lock-session"]))
                    }
                    IconButton {
                        icon: "power"
                        base: Theme.tile
                        onClicked: Ui.show("power")
                    }
                }
            }

            Item {
                width: parent.width
                height: 26
                Label {
                    height: parent.height
                    text: Notifs.count ? "Notifications" : "No notifications"
                    bold: Notifs.count > 0
                    color: Notifs.count ? Theme.text : Theme.dim
                }
                Hover {
                    anchors.right: parent.right
                    visible: Notifs.count > 0
                    width: 58
                    height: 26
                    base: Theme.tile
                    onClicked: Notifs.clearAll()
                    Label {
                        anchors.centerIn: parent
                        text: "Clear"
                        font.pixelSize: 12
                    }
                }
            }
            ListView {
                width: parent.width
                height: Math.min(contentHeight, Math.max(120, root.height - 60 - y - 14))
                visible: Notifs.count > 0
                clip: true
                spacing: 8
                boundsBehavior: Flickable.StopAtBounds
                model: ScriptModel {
                    values: Notifs.list
                }
                delegate: NotificationCard {
                    required property var modelData
                    notification: modelData
                    width: ListView.view.width
                }
            }
        }
    }
}
