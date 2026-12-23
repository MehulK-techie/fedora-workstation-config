import QtQuick
import qs.services

// The rotary knob. Drag round it, scroll on it, or use Left/Right. `steps` > 1 gives it notches
// (the power modes); 0 is a smooth dial.
Item {
    id: root
    property real value: 0
    property int steps: 0
    property real increment: 0.05
    property string readout
    property string caption
    property string icon
    property bool off: false
    property color tint: Theme.accent
    readonly property bool dragging: mouse.turning
    readonly property real start: 135
    readonly property real span: 270
    property real line: 10
    readonly property real ring: Math.min(width, height) / 2 - 20

    signal moved(real v)
    signal released(real v)
    signal pressedCentre

    implicitWidth: 208
    implicitHeight: 208

    // what the knob shows: follows the finger at once, eases to anything else
    property real shown: value
    Behavior on shown {
        enabled: !mouse.turning || root.steps > 1
        NumberAnimation {
            duration: 170
            easing.type: Easing.OutCubic
        }
    }

    function snap(v) {
        v = Math.max(0, Math.min(1, v));
        return steps > 1 ? Math.round(v * (steps - 1)) / (steps - 1) : v;
    }
    function nudge(d) {
        const v = snap(value + d * (steps > 1 ? 1 / (steps - 1) : increment));
        moved(v);
        released(v);
    }
    // Angle under the pointer -> 0..1 along the dial, NaN in the gap at the bottom
    function valueAt(x, y) {
        let a = Math.atan2(y - height / 2, x - width / 2) * 180 / Math.PI - start;
        while (a < 0)
            a += 360;
        return a <= span ? a / span : NaN;
    }

    // ticks
    Repeater {
        model: root.steps > 1 ? root.steps : 28
        Item {
            required property int index
            readonly property real at: index / ((root.steps > 1 ? root.steps : 28) - 1)
            anchors.fill: parent
            rotation: root.start + 90 + at * root.span
            Rectangle {
                anchors.horizontalCenter: parent.horizontalCenter
                y: parent.height / 2 - root.ring - 17
                width: root.steps > 1 ? 4 : 2
                height: root.steps > 1 ? 9 : 6
                radius: 1
                color: parent.at <= root.shown + 0.004 ? Qt.alpha(root.tint, 0.9) : Theme.track
            }
        }
    }
    Arc {
        anchors.fill: parent
        radius: root.ring
        line: root.line
        from: root.start
        sweep: root.span
        color: Theme.track
    }
    Arc {
        anchors.fill: parent
        radius: root.ring
        line: root.line
        from: root.start
        sweep: Math.max(0.01, root.span * root.shown)
        color: root.off ? Theme.faint : root.tint
    }
    // the grip
    Item {
        anchors.fill: parent
        rotation: root.start + 90 + root.shown * root.span
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height / 2 - root.ring - height / 2
            width: 20
            height: 20
            radius: 10
            color: "#ffffff"
            border.width: 4
            border.color: root.off ? "#8a8c94" : root.tint
            scale: mouse.turning ? 1.2 : 1
            Behavior on scale {
                NumberAnimation {
                    duration: Theme.fast
                    easing.type: Easing.OutCubic
                }
            }
        }
    }
    // the hub
    Rectangle {
        anchors.centerIn: parent
        width: root.ring * 2 - 42
        height: width
        radius: width / 2
        color: mouse.overHub ? Theme.tileHover : Theme.tile
        border.width: 1
        border.color: Theme.edge
        Column {
            anchors.centerIn: parent
            spacing: 1
            Icon {
                anchors.horizontalCenter: parent.horizontalCenter
                name: root.icon
                size: 20
                color: root.off ? Theme.dim : Theme.text
            }
            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: root.readout
                bold: true
                font.pixelSize: root.readout.length > 6 ? 15 : 25
            }
            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: root.caption
                color: Theme.dim
                font.pixelSize: 11
                width: Math.min(implicitWidth, root.ring * 2 - 62)
            }
        }
    }
    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        property bool turning: false
        property real rest: 0
        readonly property real far: Math.hypot(mouseX - width / 2, mouseY - height / 2)
        readonly property bool overHub: containsMouse && far < root.ring - 21
        cursorShape: overHub || turning || Math.abs(far - root.ring) < 22 ? Qt.PointingHandCursor : Qt.ArrowCursor
        property real last: 0
        function turn(x, y) {
            let v = root.valueAt(x, y);
            // through the gap at the bottom, stay at the end you came from: no jump from 100 to 0
            if (isNaN(v) || Math.abs(v - last) > 0.5)
                v = last > 0.5 ? 1 : 0;
            last = v;
            root.moved(root.snap(v));
        }
        onPressed: m => {
            if (overHub)
                return;
            const v = root.valueAt(m.x, m.y);
            turning = true;
            last = isNaN(v) ? root.value : v;
            turn(m.x, m.y);
        }
        onPositionChanged: m => {
            if (turning)
                turn(m.x, m.y);
        }
        onReleased: {
            if (turning) {
                turning = false;
                root.released(root.snap(last));
            }
        }
        onCanceled: turning = false
        onClicked: {
            if (overHub)
                root.pressedCentre();
        }
        onWheel: w => {
            rest += w.angleDelta.y || w.angleDelta.x;
            const need = root.steps > 1 ? 120 : 60;
            if (Math.abs(rest) >= need) {
                root.nudge(rest > 0 ? 1 : -1);
                rest = 0;
            }
        }
    }
}
