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

    // The overlay covers the bar while a panel is open and passes presses on it down here, so one
    // click goes from one panel to the next.
    function hit(item, x, y) {
        for (let i = item.children.length - 1; i >= 0; i--) {
            const c = item.children[i];
            if (!c.visible || !c.enabled)
                continue;
            const p = item.mapToItem(c, x, y);
            if (p.x < 0 || p.y < 0 || p.x >= c.width || p.y >= c.height)
                continue;
            return typeof c.rightClicked === "function" ? c : hit(c, p.x, p.y);
        }
        return null;
    }
    Connections {
        target: Ui
        function onBarPressed(where, x, y) {
            if (where !== root.screen)
                return;
            const was = Ui.serial, c = root.hit(root.contentItem, x, y);
            if (c)
                c.clicked(null);
            if (Ui.serial === was)
                Ui.close();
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
