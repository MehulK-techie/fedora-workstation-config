import QtQuick
import qs.services
import qs.widgets

// The Dynamic Island at rest: the clock, the song, a countdown, what is recording. For a moment
// after a change it shows the level instead. Click to open the card; scroll for volume, Shift +
// scroll for brightness.
Glass {
    id: root
    required property var bar
    property real maxWidth: 400
    property string flash: ""
    readonly property bool expanded: Ui.open === "island" && bar.focused
    readonly property string mode: flash ? flash : "rest"
    signal clicked(var mouse)
    signal rightClicked(var mouse)
    onClicked: Ui.toggle("island")
    onRightClicked: Ui.toggle("calendar")

    radius: height / 2
    clip: true
    width: Math.min(maxWidth, Math.max(150, (flash ? level.width : rest.width) + 32))
    Behavior on width {
        NumberAnimation {
            duration: Theme.normal
            easing.type: Easing.OutCubic
        }
    }
    onWidthChanged: if (bar.focused) Ui.pillWidth = width
    // the card grows out of this pill, so the pill steps aside while it is open
    opacity: expanded ? 0 : 1
    Behavior on opacity {
        NumberAnimation {
            duration: root.expanded ? 60 : 160
        }
    }

    Connections {
        target: Ui
        function onFlash(kind) {
            if (Ui.open === "island" || Ui.open === "quick")
                return;
            root.flash = kind;
            hold.restart();
        }
    }
    Timer {
        id: hold
        interval: root.flash === "charging" ? 2600 : 1400
        onTriggered: root.flash = ""
    }
    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
        property real wheel: 0
        onClicked: m => {
            if (m.button === Qt.RightButton)
                root.rightClicked(m);
            else if (m.button === Qt.MiddleButton)
                Media.toggle();
            else
                root.clicked(m);
        }
        onWheel: w => {
            // with Shift held, Qt reports a vertical wheel as a horizontal one
            wheel += w.angleDelta.y || w.angleDelta.x;
            if (Math.abs(wheel) < 60)
                return;
            const d = wheel > 0 ? 0.05 : -0.05;
            wheel = 0;
            if (w.modifiers & Qt.ShiftModifier)
                Bright.step(d);
            else
                Audio.step(d);
        }
    }

    Row {
        id: rest
        anchors.centerIn: parent
        height: parent.height
        spacing: 9
        opacity: root.mode === "rest" ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.fast
            }
        }

        // screen shared (red), camera (green), microphone (amber)
        Row {
            anchors.verticalCenter: parent.verticalCenter
            spacing: 4
            visible: Audio.screenShared || Clock.camera || Audio.micInUse
            Repeater {
                model: [[Audio.screenShared, "#ff5c5c"], [Clock.camera, "#2ec27e"], [Audio.micInUse, "#e5a50a"]]
                Rectangle {
                    required property var modelData
                    visible: modelData[0]
                    width: 7
                    height: 7
                    radius: 3.5
                    color: modelData[1]
                }
            }
        }
        Rectangle {
            visible: Media.playing
            anchors.verticalCenter: parent.verticalCenter
            width: 20
            height: 20
            radius: 6
            color: Theme.tile
            clip: true
            Icon {
                anchors.centerIn: parent
                name: "music-note"
                size: 13
                color: Theme.accent
                visible: cover.status !== Image.Ready
            }
            Image {
                id: cover
                anchors.fill: parent
                source: Media.art
                sourceSize: Qt.size(48, 48)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
            }
        }
        Label {
            visible: Media.playing
            height: parent.height
            text: Media.title
            width: Math.min(implicitWidth, Math.max(60, root.maxWidth - 190), 190)
            font.pixelSize: 12
        }
        Rectangle {
            visible: Media.playing
            anchors.verticalCenter: parent.verticalCenter
            width: 1
            height: 12
            color: Theme.edge
        }
        Label {
            visible: Clock.timing
            height: parent.height
            text: Clock.mmss(Clock.left)
            color: Theme.accent
            bold: true
        }
        Label {
            height: parent.height
            text: Media.playing || Clock.timing ? Clock.time : Clock.day + "  ·  " + Clock.time
            bold: true
        }
    }

    Row {
        id: level
        anchors.centerIn: parent
        height: parent.height
        spacing: 10
        opacity: root.mode === "rest" ? 0 : 1
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.fast
            }
        }
        readonly property bool bright: root.flash === "brightness"
        readonly property bool charge: root.flash === "charging"
        readonly property real value: charge ? Power.percent / 100 : bright ? Bright.level : Audio.volume
        Item {
            anchors.verticalCenter: parent.verticalCenter
            width: 26
            height: 26
            Arc {
                anchors.fill: parent
                radius: 11
                line: 3
                from: 135
                sweep: 270
                color: Theme.track
            }
            Arc {
                anchors.fill: parent
                radius: 11
                line: 3
                from: 135
                sweep: Math.max(0.01, 270 * Math.min(1, level.value))
                color: level.charge ? Theme.good : Audio.muted && !level.bright ? Theme.faint : Theme.accent
            }
            Icon {
                anchors.centerIn: parent
                size: 12
                name: level.charge ? "flash" : level.bright ? "brightness-6" : Audio.icon
            }
        }
        Label {
            height: parent.height
            text: level.charge ? "Charging" : level.bright ? "Brightness" : Audio.muted ? "Muted" : "Volume"
        }
        Label {
            height: parent.height
            width: 38
            horizontalAlignment: Text.AlignRight
            text: Math.round(level.value * 100) + "%"
            bold: true
        }
    }
}
