import QtQuick
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    property string asking: ""
    function opened() {
        asking = "";
        Net.wifiError = "";
        Net.scan(false);
        again.restart();
    }
    // show what is known at once, then look again
    Timer {
        id: again
        interval: 400
        onTriggered: Net.scan(true)
    }
    function pick(n) {
        if (n.active)
            return;
        // a saved network connects by itself; a new secured one needs its password
        asking = "";
        Net.join(n.ssid, "");
    }
    Connections {
        target: Net
        function onWifiErrorChanged() {
            if (/password|secrets/i.test(Net.wifiError))
                root.asking = root.last;
        }
        function onJoiningChanged() {
            if (Net.joining)
                root.last = Net.joining;
        }
    }
    property string last: ""

    Pane {
        anchors.right: parent.right
        anchors.rightMargin: 10
        y: 46
        width: 384
        height: Math.min(root.height - 60, 470)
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
                text: "Wi-Fi"
                bold: true
                font.pixelSize: 16
            }
            Row {
                anchors.right: parent.right
                spacing: 4
                IconButton {
                    icon: "refresh"
                    onClicked: Net.scan(true)
                }
                Hover {
                    width: 54
                    height: 34
                    radius: 17
                    base: Theme.tile
                    lit: Net.wifiOn
                    onClicked: Net.radio("wifi", !Net.wifiOn)
                    Label {
                        anchors.centerIn: parent
                        text: Net.wifiOn ? "On" : "Off"
                        color: parent.lit ? Theme.onAccent : Theme.text
                    }
                }
            }
        }
        Label {
            anchors.centerIn: list
            visible: !Net.wifiOn || Net.networks.length === 0
            text: Net.wifiOn ? "Looking for networks" : "Wi-Fi is off"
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
            visible: Net.wifiOn
            boundsBehavior: Flickable.StopAtBounds
            model: Net.networks
            delegate: Column {
                id: item
                required property var modelData
                readonly property bool ask: root.asking === modelData.ssid
                width: list.width
                spacing: 6
                Hover {
                    width: parent.width
                    height: 42
                    base: item.modelData.active ? Theme.tile : "transparent"
                    onClicked: root.pick(item.modelData)
                    Icon {
                        x: 10
                        anchors.verticalCenter: parent.verticalCenter
                        name: item.modelData.signal > 75 ? "wifi-strength-4" : item.modelData.signal > 50 ? "wifi-strength-3" : item.modelData.signal > 25 ? "wifi-strength-2" : "wifi-strength-1"
                    }
                    Label {
                        x: 40
                        height: parent.height
                        width: parent.width - 150
                        text: item.modelData.ssid
                        bold: item.modelData.active
                    }
                    Label {
                        anchors.right: parent.right
                        anchors.rightMargin: 12
                        height: parent.height
                        color: Theme.dim
                        font.pixelSize: 11
                        text: Net.joining === item.modelData.ssid ? "Connecting" : item.modelData.active ? "Connected" : item.modelData.secure ? "Secured" : "Open"
                    }
                }
                Field {
                    visible: item.ask
                    width: parent.width
                    implicitHeight: 40
                    icon: "lock-outline"
                    echoMode: TextInput.Password
                    placeholder: "Password, then Enter"
                    onVisibleChanged: if (visible) input.forceActiveFocus()
                    onAccepted: if (text.length >= 8) {
                        Net.join(item.modelData.ssid, text);
                        text = "";
                    }
                }
                Label {
                    visible: item.ask && Net.wifiError !== "" && Net.joining === ""
                    width: parent.width
                    text: Net.wifiError
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    color: Theme.warn
                    font.pixelSize: 11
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
            onClicked: Ui.close(() => Sh.run(["env", "XDG_CURRENT_DESKTOP=GNOME", "gnome-control-center", "wifi"]))
            Label {
                anchors.centerIn: parent
                text: "Network settings"
            }
        }
    }
}
