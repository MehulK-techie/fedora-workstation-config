import QtQuick
import Quickshell
import Quickshell.Services.SystemTray
import qs.services
import qs.widgets

// Icon first. Every number sits in a slot as wide as the widest value it can show, so nothing
// clips and nothing shifts.
Glass {
    id: root
    required property var bar
    radius: height / 2
    width: row.width + 12

    component Slot: Hover {
        property bool on: false
        height: 26
        radius: 13
        base: on ? Theme.tileHover : "transparent"
    }
    TextMetrics {
        id: pct
        font.family: Theme.font
        font.pixelSize: 12
        font.weight: Font.Bold
        text: "100%"
    }

    Row {
        id: row
        x: 6
        height: parent.height
        spacing: 2

        // tray, folded behind the chevron
        Row {
            id: tray
            visible: SystemTray.items.values.length > 0
            anchors.verticalCenter: parent.verticalCenter
            spacing: 2
            IconButton {
                implicitWidth: 22
                implicitHeight: 26
                icon: Config.opts.trayOpen ? "chevron-right" : "chevron-left"
                iconSize: 16
                iconColor: Theme.dim
                onClicked: {
                    Config.opts.trayOpen = !Config.opts.trayOpen;
                    Config.save();
                }
            }
            Item {
                height: 26
                width: Config.opts.trayOpen ? items.width : 0
                clip: true
                Behavior on width {
                    NumberAnimation {
                        duration: Theme.normal
                        easing.type: Easing.OutCubic
                    }
                }
                Row {
                    id: items
                    height: parent.height
                    Repeater {
                        model: SystemTray.items
                        Slot {
                            id: slot
                            required property var modelData
                            width: 26
                            onClicked: modelData.onlyMenu ? rightClicked(null) : modelData.activate()
                            onRightClicked: {
                                if (!modelData.hasMenu)
                                    return;
                                const p = slot.mapToItem(null, 0, slot.height + 10);
                                Ui.toggle("menu", { x: p.x, y: p.y, title: modelData.tooltipTitle || modelData.title, handle: modelData.menu, screen: root.bar.screen });
                            }
                            onScrolled: d => modelData.scroll(d * 120, false)
                            Image {
                                anchors.centerIn: parent
                                width: 16
                                height: 16
                                sourceSize: Qt.size(32, 32)
                                source: slot.modelData.icon
                                smooth: true
                            }
                        }
                    }
                }
            }
        }

        // MK Pulse
        Slot {
            anchors.verticalCenter: parent.verticalCenter
            width: pulse.width + 16
            on: Ui.open === "pulse"
            onClicked: Ui.toggle("pulse")
            Row {
                id: pulse
                x: 8
                height: parent.height
                spacing: 4
                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "chip"
                    size: 15
                    color: Stats.colour
                }
                Label {
                    height: parent.height
                    width: Math.ceil(pct.advanceWidth) + 3
                    horizontalAlignment: Text.AlignRight
                    text: Stats.cpu + "%"
                    font.pixelSize: 12
                    color: Theme.dim
                }
                Label {
                    height: parent.height
                    visible: Stats.temp > 0
                    width: Math.ceil(pct.advanceWidth) - 6
                    horizontalAlignment: Text.AlignRight
                    text: Stats.temp + "°"
                    font.pixelSize: 12
                    color: Stats.colour
                }
            }
        }
        Slot {
            anchors.verticalCenter: parent.verticalCenter
            width: 30
            visible: Net.btOn
            onClicked: Ui.toggle("bluetooth")
            Icon {
                anchors.centerIn: parent
                name: "bluetooth"
                size: 15
            }
        }
        Slot {
            anchors.verticalCenter: parent.verticalCenter
            width: 30
            on: Ui.open === "wifi"
            onClicked: Ui.toggle("quick")
            onRightClicked: Ui.toggle("wifi")
            Icon {
                anchors.centerIn: parent
                name: Net.icon
                size: 16
                color: Net.airplane ? Theme.warn : Net.ssid || Net.ethernet ? Theme.text : Theme.faint
            }
        }
        Slot {
            anchors.verticalCenter: parent.verticalCenter
            width: 30
            onClicked: Ui.toggle("quick")
            onRightClicked: Audio.toggleMute()
            onScrolled: d => Audio.step(d * 0.05)
            Icon {
                anchors.centerIn: parent
                name: Audio.icon
                size: 16
                color: Audio.muted ? Theme.faint : Theme.text
            }
        }
        Slot {
            anchors.verticalCenter: parent.verticalCenter
            width: 30
            visible: Notifs.dnd || Notifs.count > 0
            onClicked: Ui.toggle("quick")
            onRightClicked: Notifs.setDnd(!Notifs.dnd)
            Icon {
                anchors.centerIn: parent
                name: Notifs.dnd ? "bell-off" : "bell"
                size: 15
                color: Notifs.dnd ? Theme.faint : Theme.text
            }
        }
        // battery capsule: the fill is the charge, the number is always whole
        Hover {
            id: battery
            visible: Power.hasBattery
            anchors.verticalCenter: parent.verticalCenter
            width: Math.ceil(pct.advanceWidth) + (Power.plugged ? 34 : 20)
            height: 22
            radius: 11
            base: Qt.alpha(Power.colour, 0.16)
            onClicked: Ui.toggle("quick")
            Rectangle {
                height: parent.height
                width: Math.max(height, parent.width * Power.percent / 100)
                radius: parent.radius
                color: Qt.alpha(Power.colour, 0.30)
            }
            Row {
                anchors.centerIn: parent
                height: parent.height
                spacing: 2
                Icon {
                    visible: Power.plugged
                    anchors.verticalCenter: parent.verticalCenter
                    name: Power.charging ? "flash" : "power-plug"
                    size: 12
                    color: Power.colour
                }
                Label {
                    height: parent.height
                    text: Power.percent + "%"
                    bold: true
                    font.pixelSize: 12
                    color: Power.colour
                }
            }
        }
        Slot {
            visible: !Power.hasBattery
            anchors.verticalCenter: parent.verticalCenter
            width: 30
            onClicked: Ui.toggle("quick")
            Icon {
                anchors.centerIn: parent
                name: "tune"
                size: 16
            }
        }
    }
}
