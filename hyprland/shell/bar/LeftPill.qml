import QtQuick
import qs.services
import qs.widgets

Glass {
    id: root
    required property var bar
    readonly property int current: bar.monitor && bar.monitor.activeWorkspace ? bar.monitor.activeWorkspace.id : Hypr.activeWs
    readonly property var win: Hypr.normalWindows.find(w => w.ws === current && w.recent === Math.min(...Hypr.normalWindows.filter(x => x.ws === current).map(x => x.recent))) || null
    radius: height / 2
    width: row.width + 12

    Row {
        id: row
        x: 6
        height: parent.height
        spacing: 6

        Hover {
            anchors.verticalCenter: parent.verticalCenter
            width: 38
            height: 24
            radius: 12
            lit: Ui.open === "launcher"
            onClicked: Ui.toggle("launcher")
            onRightClicked: Sh.mk("mk-center")
            Label {
                anchors.centerIn: parent
                text: "MK"
                bold: true
                font.pixelSize: 12
                font.letterSpacing: 0.5
                color: parent.lit ? Theme.onAccent : Theme.text
            }
        }

        // Every workspace has a slot of the same width; only the accent pill moves between them.
        Item {
            id: dots
            readonly property real slot: 20
            readonly property int at: Hypr.workspaceIds.indexOf(root.current)
            width: Hypr.workspaceIds.length * slot
            height: parent.height
            Repeater {
                model: Hypr.workspaceIds
                Item {
                    id: dot
                    required property int modelData
                    required property int index
                    x: index * dots.slot
                    width: dots.slot
                    height: dots.height
                    Rectangle {
                        anchors.centerIn: parent
                        width: 6
                        height: 6
                        radius: 3
                        color: over.containsMouse ? Theme.text : Hypr.occupied(dot.modelData) ? Theme.dim : Qt.rgba(1, 1, 1, 0.22)
                    }
                    MouseArea {
                        id: over
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: Hypr.goTo(dot.modelData)
                        onWheel: w => Hypr.goTo(w.angleDelta.y > 0 ? "e-1" : "e+1")
                    }
                }
            }
            Rectangle {
                visible: dots.at >= 0
                y: (parent.height - height) / 2
                x: dots.at * dots.slot + (dots.slot - width) / 2
                width: 16
                height: 6
                radius: 3
                color: Theme.accent
                Behavior on x {
                    NumberAnimation {
                        duration: Theme.normal
                        easing.type: Easing.OutCubic
                    }
                }
            }
        }

        Rectangle {
            visible: app.visible
            anchors.verticalCenter: parent.verticalCenter
            width: 1
            height: 14
            color: Theme.edge
        }
        Hover {
            id: app
            visible: !!root.win
            anchors.verticalCenter: parent.verticalCenter
            width: appRow.width + 16
            height: 24
            radius: 12
            onClicked: menu()
            onRightClicked: menu()
            function menu() {
                const w = root.win;
                if (!w)
                    return;
                const e = Apps.entryFor(w.cls);
                const p = app.mapToItem(null, 0, app.height + 10);
                const items = [];
                if (e)
                    items.push({ text: "New window", icon: "plus", run: () => Ui.close(() => Apps.start(e)) });
                items.push({ text: w.floating ? "Tile" : "Float", icon: "dock-window", run: () => Ui.close(() => Hypr.toggleFloat(w.address)) });
                if (w.floating)
                    items.push({ text: w.pinned ? "Unpin from all workspaces" : "Pin to all workspaces", icon: w.pinned ? "pin-off" : "pin", run: () => Ui.close(() => Hypr.togglePin(w.address)) });
                items.push({ separator: true });
                for (const id of [1, 2, 3, 4, 5])
                    if (id !== w.ws)
                        items.push({ text: "Move to workspace " + id, icon: "arrow-right", run: () => Ui.close(() => Hypr.sendTo(w.address, id, false)) });
                items.push({ separator: true });
                items.push({ text: "Close", icon: "close", run: () => Ui.close(() => Hypr.closeWindow(w.address)) });
                Ui.toggle("menu", { x: p.x, y: p.y, title: Apps.nameFor(w.cls), items: items, screen: root.bar.screen });
            }
            Row {
                id: appRow
                x: 8
                height: parent.height
                spacing: 6
                AppIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    implicitSize: 16
                    cls: root.win ? root.win.cls : ""
                    entry: root.win ? Apps.entryFor(root.win.cls) : null
                }
                Label {
                    height: parent.height
                    text: root.win ? Apps.nameFor(root.win.cls) : ""
                    font.pixelSize: 12
                    width: Math.min(implicitWidth, 130)
                }
            }
        }
    }
}
