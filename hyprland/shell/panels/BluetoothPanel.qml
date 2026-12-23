import QtQuick
import Quickshell.Bluetooth
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    readonly property var devices: Bluetooth.devices.values.filter(d => d.paired || d.bonded).sort((a, b) => b.connected - a.connected || a.name.localeCompare(b.name))
    Pane {
        anchors.right: parent.right
        anchors.rightMargin: 10
        y: 46
        width: 384
        height: 380
        radius: 22
        Item {
            x: 14
            y: 12
            width: parent.width - 28
            height: 38
            IconButton {
                icon: "chevron-left"
                onClicked: Ui.show("quick")
            }
            Label {
                x: 42
                height: 34
                text: "Bluetooth"
                bold: true
                font.pixelSize: 16
            }
            Hover {
                anchors.right: parent.right
                width: 54
                height: 34
                radius: 17
                base: Theme.tile
                lit: Net.btOn
                onClicked: Net.radio("bluetooth", !Net.btOn)
                Label {
                    anchors.centerIn: parent
                    text: Net.btOn ? "On" : "Off"
                    color: parent.lit ? Theme.onAccent : Theme.text
                }
            }
        }
        Label {
            anchors.centerIn: list
            visible: !Net.btOn || root.devices.length === 0
            text: Net.btOn ? "No paired devices" : "Bluetooth is off"
            color: Theme.dim
        }
        ListView {
            id: list
            x: 14
            y: 58
            width: parent.width - 28
            height: parent.height - 116
            clip: true
            spacing: 2
            visible: Net.btOn
            boundsBehavior: Flickable.StopAtBounds
            model: root.devices
            delegate: Hover {
                id: line
                required property var modelData
                width: list.width
                height: 46
                base: modelData.connected ? Theme.tile : "transparent"
                onClicked: modelData.connected ? modelData.disconnect() : modelData.connect()
                Icon {
                    x: 10
                    anchors.verticalCenter: parent.verticalCenter
                    name: line.modelData.connected ? "bluetooth-connect" : "bluetooth"
                }
                Label {
                    x: 40
                    height: parent.height
                    width: parent.width - 160
                    text: line.modelData.name
                    bold: line.modelData.connected
                }
                Label {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    height: parent.height
                    color: Theme.dim
                    font.pixelSize: 11
                    text: line.modelData.state === BluetoothDeviceState.Connecting ? "Connecting" : line.modelData.connected ? (line.modelData.batteryAvailable ? Math.round(line.modelData.battery * 100) + "%" : "Connected") : "Connect"
                }
            }
        }
        Hover {
            x: 14
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 14
            width: parent.width - 28
            height: 36
            base: Theme.tile
            onClicked: Ui.close(() => Sh.run(["blueman-manager"]))
            Label {
                anchors.centerIn: parent
                text: "Pair a new device"
            }
        }
    }
}
