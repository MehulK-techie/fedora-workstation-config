import QtQuick
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    function opened() {
        search.reset();
    }
    Pane {
        width: Math.min(680, root.width - 40)
        height: Math.min(560, root.height - 140)
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.max(56, (root.height - height) * 0.38)
        radius: 20
        AppSearch {
            id: search
            focus: true
            anchors.fill: parent
            anchors.margins: 16
        }
    }
}
