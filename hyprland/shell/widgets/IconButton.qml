import QtQuick
import qs.services

Hover {
    id: root
    property string icon
    property real iconSize: 18
    property color iconColor: lit ? Theme.onAccent : Theme.text
    implicitWidth: 34
    implicitHeight: 34
    radius: height / 2
    Icon {
        anchors.centerIn: parent
        name: root.icon
        size: root.iconSize
        color: root.iconColor
        opacity: root.enabled ? 1 : 0.35
    }
}
