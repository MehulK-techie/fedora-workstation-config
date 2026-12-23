import QtQuick
import qs.services

// A clickable rounded area with a hover state.
Rectangle {
    id: root
    property alias containsMouse: mouse.containsMouse
    property alias pressed: mouse.pressed
    property alias area: mouse
    property bool lit: false
    property color base: "transparent"
    signal clicked(var mouse)
    signal rightClicked(var mouse)
    signal scrolled(int direction, int modifiers)
    radius: Theme.radiusInner
    color: lit ? Theme.accent : mouse.pressed ? Qt.rgba(1, 1, 1, 0.18) : mouse.containsMouse ? Theme.tileHover : base
    Behavior on color {
        ColorAnimation {
            duration: Theme.fast
        }
    }
    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        property real wheelRest: 0
        onClicked: m => m.button === Qt.RightButton ? root.rightClicked(m) : root.clicked(m)
        onWheel: w => {
            // touchpads send many small steps: act once per notch
            wheelRest += w.angleDelta.y || w.angleDelta.x;
            while (Math.abs(wheelRest) >= 60) {
                root.scrolled(wheelRest > 0 ? 1 : -1, w.modifiers);
                wheelRest -= wheelRest > 0 ? 60 : -60;
                if (Math.abs(wheelRest) < 60 && Math.abs(w.angleDelta.y) >= 120)
                    wheelRest = 0;
            }
        }
    }
}
