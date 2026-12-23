import QtQuick
import qs.services

// A filled bar with an icon in it: drag, click or scroll.
Item {
    id: root
    property real value: 0
    property string icon
    property real step: 0.05
    property bool off: false
    signal moved(real v)
    signal iconClicked
    implicitHeight: 40

    Rectangle {
        id: track
        anchors.fill: parent
        radius: height / 2
        color: Theme.track
        clip: true
        Rectangle {
            height: parent.height
            width: height + (parent.width - height) * Math.max(0, Math.min(1, root.value))
            radius: height / 2
            color: root.off ? Qt.rgba(1, 1, 1, 0.22) : Theme.accent
            Behavior on width {
                enabled: !drag.pressed
                NumberAnimation {
                    duration: Theme.fast
                    easing.type: Easing.OutCubic
                }
            }
        }
    }
    MouseArea {
        id: drag
        anchors.fill: parent
        function at(x) {
            root.moved(Math.max(0, Math.min(1, (x - height / 2) / (width - height))));
        }
        onPressed: m => {
            if (m.x > height)
                at(m.x);
        }
        onPositionChanged: m => at(m.x)
        onClicked: m => {
            if (m.x <= height)
                root.iconClicked();
        }
        onWheel: w => root.moved(Math.max(0, Math.min(1, root.value + (w.angleDelta.y > 0 ? root.step : -root.step))))
    }
    Icon {
        x: 11
        anchors.verticalCenter: parent.verticalCenter
        name: root.icon
        size: 18
        color: root.off ? Theme.text : Theme.onAccent
    }
    Label {
        anchors.right: parent.right
        anchors.rightMargin: 14
        anchors.verticalCenter: parent.verticalCenter
        text: Math.round(root.value * 100) + "%"
        color: root.value > 0.9 && !root.off ? Theme.onAccent : Theme.text
        font.pixelSize: 12
    }
}
