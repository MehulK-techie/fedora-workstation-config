import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.services
import qs.widgets

// Three floating pills. The window spans the screen but only the pills take clicks.
PanelWindow {
    id: root
    readonly property var monitor: Hyprland.monitorFor(screen)
    readonly property bool focused: monitor === Hyprland.focusedMonitor
    // a maximized window touches the bar: fill the strip so no bright wallpaper shows round it
    readonly property bool filled: !!(monitor && monitor.activeWorkspace && monitor.activeWorkspace.hasFullscreen)

    WlrLayershell.namespace: "mk-bar"
    WlrLayershell.layer: WlrLayer.Top
    anchors {
        top: true
        left: true
        right: true
    }
    implicitHeight: 44
    exclusiveZone: 40
    color: "transparent"
    mask: Region {
        item: left
        Region {
            item: island
        }
        Region {
            item: right
        }
    }

    Rectangle {
        width: parent.width
        height: 40
        color: Theme.solid
        opacity: root.filled ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.normal
            }
        }
    }

    LeftPill {
        id: left
        bar: root
        x: 10
        y: 5
        height: 34
    }
    IslandPill {
        id: island
        bar: root
        anchors.horizontalCenter: parent.horizontalCenter
        y: 5
        height: 34
        maxWidth: Math.max(160, root.width - 2 * Math.max(left.width, right.width) - 60)
    }
    RightPill {
        id: right
        bar: root
        anchors.right: parent.right
        anchors.rightMargin: 10
        y: 5
        height: 34
    }
}
