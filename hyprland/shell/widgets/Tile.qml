import QtQuick
import qs.services

// A toggle: filled with the accent when on, muted slate when off. `wide` shows a second line and,
// when `more` is set, an arrow that opens its page.
Hover {
    id: root
    property string icon
    property string title
    property string sub
    property bool on: false
    property bool wide: false
    property bool more: false
    property bool warnOn: false
    signal opened
    radius: 14
    color: on ? (warnOn ? Theme.warn : Theme.accent) : containsMouse ? Theme.tileHover : Theme.tile
    readonly property color ink: on ? (warnOn ? "#0e0f14" : Theme.onAccent) : Theme.text
    opacity: enabled ? 1 : 0.4

    Row {
        visible: root.wide
        x: 14
        height: parent.height
        spacing: 11
        Icon {
            anchors.verticalCenter: parent.verticalCenter
            name: root.icon
            size: 20
            color: root.ink
        }
        Column {
            anchors.verticalCenter: parent.verticalCenter
            width: root.width - 58 - (root.more ? 30 : 0)
            Label {
                width: parent.width
                text: root.title
                bold: true
                color: root.ink
            }
            Label {
                width: parent.width
                visible: text !== ""
                text: root.sub
                font.pixelSize: 11
                color: root.on ? Qt.alpha(root.ink, 0.8) : Theme.dim
            }
        }
    }
    Column {
        visible: !root.wide
        anchors.centerIn: parent
        spacing: 5
        Icon {
            anchors.horizontalCenter: parent.horizontalCenter
            name: root.icon
            size: 20
            color: root.ink
        }
        Label {
            width: root.width - 8
            horizontalAlignment: Text.AlignHCenter
            text: root.title
            font.pixelSize: 11
            color: root.ink
        }
    }
    IconButton {
        visible: root.wide && root.more
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.verticalCenter: parent.verticalCenter
        icon: "chevron-right"
        iconColor: root.ink
        onClicked: root.opened()
    }
}
