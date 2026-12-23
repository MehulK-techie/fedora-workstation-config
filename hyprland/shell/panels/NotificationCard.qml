import QtQuick
import Quickshell
import Quickshell.Services.Notifications
import qs.services
import qs.widgets

Glass {
    id: root
    property var notification: null
    property bool toast: false
    readonly property var n: notification
    visible: !!n
    height: content.height + 22
    color: toast ? Theme.card : Theme.tile
    border.color: n && n.urgency === NotificationUrgency.Critical ? Theme.bad : Theme.edge

    opacity: 0
    Component.onCompleted: opacity = 1
    Behavior on opacity {
        NumberAnimation {
            duration: Theme.normal
        }
    }
    Timer {
        // critical ones stay until you deal with them; the pointer over a card holds it
        running: root.toast && !!root.n && root.n.urgency !== NotificationUrgency.Critical && !area.containsMouse
        interval: root.n && root.n.expireTimeout > 0 ? Math.max(1500, Math.min(15000, root.n.expireTimeout * (root.n.expireTimeout < 100 ? 1000 : 1))) : 5500
        onTriggered: {
            const t = root.n.transient;
            Notifs.hideToast(root.n.id);
            if (t)
                root.n.expire();
        }
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: m => {
            if (!root.n)
                return;
            if (m.button === Qt.RightButton)
                root.n.dismiss();
            else
                Notifs.activate(root.n);
        }
    }

    Row {
        id: content
        x: 12
        y: 11
        width: parent.width - 24
        spacing: 11
        Item {
            width: 38
            height: 38
            visible: picture.source != ""
            Image {
                id: picture
                anchors.fill: parent
                sourceSize: Qt.size(96, 96)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                source: {
                    if (!root.n)
                        return "";
                    if (root.n.image)
                        return root.n.image;
                    const i = root.n.appIcon;
                    if (i)
                        return i.startsWith("/") ? "file://" + i : i.startsWith("file:") ? i : Quickshell.iconPath(i, true);
                    const e = Apps.entryFor(root.n.desktopEntry || root.n.appName);
                    return e ? Apps.icon(e, "") : "";
                }
            }
        }
        Column {
            width: parent.width - (picture.source != "" ? 49 : 0)
            spacing: 3
            Item {
                width: parent.width
                height: 16
                Label {
                    width: parent.width - 80
                    text: root.n ? root.n.appName || "Notification" : ""
                    color: Theme.dim
                    font.pixelSize: 11
                }
                Label {
                    anchors.right: x.left
                    anchors.rightMargin: 8
                    text: root.n ? Notifs.ago(root.n.id) : ""
                    color: Theme.faint
                    font.pixelSize: 11
                }
                IconButton {
                    id: x
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    implicitWidth: 22
                    implicitHeight: 22
                    icon: "close"
                    iconSize: 13
                    iconColor: Theme.dim
                    onClicked: root.n.dismiss()
                }
            }
            Label {
                width: parent.width
                text: root.n ? Notifs.plain(root.n.summary) : ""
                bold: true
                wrapMode: Text.Wrap
                maximumLineCount: 2
            }
            Label {
                width: parent.width
                visible: text !== ""
                text: root.n ? Notifs.plain(root.n.body) : ""
                color: Theme.dim
                wrapMode: Text.Wrap
                maximumLineCount: root.toast ? 3 : 5
                font.pixelSize: 12
            }
            Flow {
                width: parent.width
                spacing: 6
                topPadding: 4
                visible: buttons.count > 0
                Repeater {
                    id: buttons
                    model: root.n ? root.n.actions.filter(a => a.identifier !== "default" && a.text) : []
                    Hover {
                        required property var modelData
                        width: t.width + 24
                        height: 28
                        radius: 9
                        base: Theme.tile
                        onClicked: {
                            modelData.invoke();
                            if (root.n && !root.n.resident)
                                root.n.dismiss();
                        }
                        Label {
                            id: t
                            anchors.centerIn: parent
                            text: parent.modelData.text
                            font.pixelSize: 12
                        }
                    }
                }
            }
        }
    }
}
