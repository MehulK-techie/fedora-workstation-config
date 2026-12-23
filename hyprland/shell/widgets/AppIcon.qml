import QtQuick
import Quickshell.Widgets
import qs.services

IconImage {
    id: root
    property var entry: null
    property string cls: ""
    source: Apps.icon(entry, cls)
    asynchronous: true
    mipmap: true

    // no icon anywhere in the theme
    Icon {
        anchors.centerIn: parent
        visible: root.source.toString() === ""
        name: "dock-window"
        size: root.width * 0.7
        color: Theme.dim
    }
}
