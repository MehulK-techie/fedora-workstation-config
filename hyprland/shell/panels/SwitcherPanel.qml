import QtQuick
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    // Tab belongs to the compositor's bindings (hyprland.lua). It is still down when this window
    // gets the keyboard, so handling it here as well would step twice, or open the switcher again
    // just after it closed. Arrows (Alt held) and letting go do arrive here.
    Keys.onPressed: e => {
        if (!Switcher.active)
            return;
        switch (e.key) {
        case Qt.Key_Right:
            Switcher.step(1);
            break;
        case Qt.Key_Left:
            Switcher.step(-1);
            break;
        case Qt.Key_Down:
            Switcher.down();
            break;
        case Qt.Key_Up:
            Switcher.up();
            break;
        case Qt.Key_Return:
        case Qt.Key_Enter:
            Switcher.commit();
            break;
        default:
            return;
        }
        e.accepted = true;
    }
    Keys.onReleased: e => {
        if ([Qt.Key_Super_L, Qt.Key_Super_R, Qt.Key_Meta, Qt.Key_Alt].indexOf(e.key) >= 0)
            Switcher.commit();
    }

    readonly property var group: Switcher.groups[Switcher.index] || null
    readonly property real cell: 92
    readonly property int fit: Math.max(3, Math.floor((width - 120) / cell))

    Pane {
        id: pane
        anchors.horizontalCenter: parent.horizontalCenter
        y: (root.height - 150) / 2 - 20
        width: Math.min(root.fit, Math.max(3, Switcher.groups.length)) * root.cell + 24
        height: 140 + (Switcher.expanded ? windows.height + 14 : 0)
        radius: 22
        Behavior on height {
            NumberAnimation {
                duration: Theme.normal
                easing.type: Easing.OutCubic
            }
        }
        clip: true

        Item {
            id: rail
            x: 12
            y: 12
            width: pane.width - 24
            height: 92
            clip: true
            Item {
                height: parent.height
                x: Switcher.groups.length * root.cell < rail.width ? (rail.width - Switcher.groups.length * root.cell) / 2 : -Math.max(0, Math.min(Switcher.groups.length - root.fit, Switcher.index - root.fit + 2)) * root.cell
                Behavior on x {
                    NumberAnimation {
                        duration: Theme.fast
                        easing.type: Easing.OutCubic
                    }
                }
                // the highlight glides; the icons stay put
                Rectangle {
                    x: Switcher.index * root.cell + 3
                    width: root.cell - 6
                    height: 92
                    radius: 16
                    color: Theme.tileHover
                    border.width: 1
                    border.color: Qt.alpha(Theme.accent, Switcher.expanded ? 0.3 : 0.8)
                    Behavior on x {
                        NumberAnimation {
                            duration: 90
                            easing.type: Easing.OutCubic
                        }
                    }
                }
                Repeater {
                    model: Switcher.groups
                    Item {
                        id: app
                        required property var modelData
                        required property int index
                        x: index * root.cell
                        width: root.cell
                        height: 92
                        AppIcon {
                            anchors.centerIn: parent
                            anchors.verticalCenterOffset: -4
                            implicitSize: 56
                            cls: app.modelData.cls
                            entry: Apps.entryFor(app.modelData.cls)
                        }
                        Row {
                            anchors.horizontalCenter: parent.horizontalCenter
                            y: 80
                            spacing: 3
                            visible: app.modelData.windows.length > 1
                            Repeater {
                                model: Math.min(5, app.modelData.windows.length)
                                Rectangle {
                                    width: 4
                                    height: 4
                                    radius: 2
                                    color: Theme.dim
                                }
                            }
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                Switcher.expanded = false;
                                Switcher.index = app.index;
                                Switcher.commit();
                            }
                        }
                    }
                }
            }
        }
        Label {
            y: 108
            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(implicitWidth, pane.width - 30)
            text: root.group ? root.group.name + (root.group.windows.length > 1 && !Switcher.expanded ? "   ↓ " + root.group.windows.length + " windows" : "") : ""
            bold: true
        }
        Column {
            id: windows
            x: 12
            y: 138
            width: pane.width - 24
            visible: Switcher.expanded
            spacing: 2
            Repeater {
                model: Switcher.expanded && root.group ? root.group.windows.slice(0, 8) : []
                Hover {
                    id: row
                    required property var modelData
                    required property int index
                    width: windows.width
                    height: 34
                    base: Switcher.windowIndex === index ? Theme.tileHover : "transparent"
                    onClicked: {
                        Switcher.windowIndex = index;
                        Switcher.commit();
                    }
                    Label {
                        x: 12
                        height: parent.height
                        width: parent.width - 60
                        text: row.modelData.title
                    }
                    Label {
                        anchors.right: parent.right
                        anchors.rightMargin: 12
                        height: parent.height
                        text: row.modelData.ws > 0 ? row.modelData.ws : ""
                        color: Theme.faint
                    }
                }
            }
        }
    }
}
