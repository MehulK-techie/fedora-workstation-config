import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.widgets

// Super: every workspace along the top, the current one's windows live below, over the blurred
// wallpaper. Typing searches, as in GNOME. Drag a window onto a workspace to move it there.
FocusScope {
    id: root
    focus: true
    property int ws: Hypr.activeWs
    property int picked: -1
    readonly property var wins: Hypr.normalWindows.filter(w => w.ws === ws).sort((a, b) => a.x - b.x || a.y - b.y)
    function opened() {
        search.reset();
        ws = Hypr.activeWs;
        picked = -1;
        Hypr.refreshNow();
    }

    Rectangle {
        anchors.fill: parent
        color: "#0e0f14"
        // decoded tiny and stretched smoothly: a full blur for the price of one small texture
        Image {
            anchors.fill: parent
            source: Theme.wallpaper ? "file://" + Theme.wallpaper : ""
            sourceSize: Qt.size(40, 25)
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            smooth: true
            opacity: 0.55
        }
        MouseArea {
            anchors.fill: parent
            onClicked: Ui.close()
            onWheel: w => root.show(root.ws + (w.angleDelta.y > 0 ? -1 : 1))
        }
    }
    function show(id) {
        if (Hypr.workspaceIds.indexOf(id) < 0)
            return;
        ws = id;
        picked = -1;
    }
    function go(w) {
        Ui.close(() => Hypr.focusWindow(w.address));
    }

    AppSearch {
        id: search
        focus: true
        gridWhenEmpty: false
        width: Math.min(620, parent.width - 80)
        anchors.horizontalCenter: parent.horizontalCenter
        y: 26
        height: parent.height - 60
        z: query === "" ? 0 : 3
        Keys.priority: Keys.BeforeItem
        Keys.onPressed: e => {
            if (query !== "")
                return;
            const n = root.wins.length;
            if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab)
                root.picked = n ? (root.picked + 1) % n : -1;
            else if (e.key === Qt.Key_Left || e.key === Qt.Key_Backtab)
                root.picked = n ? (root.picked + n - (root.picked < 0 ? 0 : 1)) % n : -1;
            else if (e.key === Qt.Key_Down || e.key === Qt.Key_PageDown)
                root.show(root.ws + 1);
            else if (e.key === Qt.Key_Up || e.key === Qt.Key_PageUp)
                root.show(root.ws - 1);
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                if (root.picked >= 0)
                    root.go(root.wins[root.picked]);
                else
                    Ui.close(() => Hypr.goTo(root.ws));
            } else
                return;
            e.accepted = true;
        }
    }

    Item {
        anchors.fill: parent
        opacity: search.query === "" ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.fast
            }
        }

        // workspaces
        Row {
            id: strip
            anchors.horizontalCenter: parent.horizontalCenter
            y: 92
            spacing: 12
            Repeater {
                model: Hypr.workspaceIds
                Rectangle {
                    id: mini
                    required property int modelData
                    readonly property var mine: Hypr.normalWindows.filter(w => w.ws === modelData)
                    readonly property real k: width / root.width
                    width: Math.min(168, (root.width - 100) / Hypr.workspaceIds.length - 12)
                    height: width * root.height / root.width
                    radius: 10
                    color: drop.containsDrag ? Qt.alpha(Theme.accent, 0.35) : Qt.rgba(0, 0, 0, 0.35)
                    border.width: root.ws === modelData ? 2 : 1
                    border.color: root.ws === modelData ? Theme.accent : Theme.edge
                    clip: true
                    Label {
                        anchors.centerIn: parent
                        text: mini.modelData
                        color: Theme.faint
                        font.pixelSize: 20
                        visible: mini.mine.length === 0
                    }
                    Repeater {
                        model: mini.mine
                        Rectangle {
                            required property var modelData
                            readonly property var mon: Hypr.focusedMonitor && Hypr.focusedMonitor.lastIpcObject || ({})
                            x: (modelData.x - (mon.x || 0)) * mini.k
                            y: (modelData.y - (mon.y || 0)) * mini.k
                            width: Math.max(8, modelData.w * mini.k)
                            height: Math.max(8, modelData.h * mini.k)
                            radius: 4
                            color: Qt.rgba(1, 1, 1, 0.13)
                            border.width: 1
                            border.color: Theme.edge
                            AppIcon {
                                anchors.centerIn: parent
                                implicitSize: Math.min(26, parent.width - 4, parent.height - 4)
                                cls: parent.modelData.cls
                                entry: Apps.entryFor(parent.modelData.cls)
                            }
                        }
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.ws === mini.modelData ? Ui.close(() => Hypr.goTo(mini.modelData)) : root.show(mini.modelData)
                    }
                    DropArea {
                        id: drop
                        anchors.fill: parent
                        onDropped: d => Hypr.sendTo(d.source.win.address, mini.modelData, false)
                    }
                }
            }
        }

        // the chosen workspace's windows
        Item {
            id: stage
            anchors.top: strip.bottom
            anchors.topMargin: 34
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 70
            anchors.horizontalCenter: parent.horizontalCenter
            width: parent.width - 120
            readonly property int cols: Math.ceil(Math.sqrt(root.wins.length))
            readonly property int rows: Math.max(1, Math.ceil(root.wins.length / Math.max(1, cols)))
            readonly property real cw: width / Math.max(1, cols)
            readonly property real ch: height / rows
            Repeater {
                model: root.wins
                Item {
                    id: thumb
                    required property var modelData
                    required property int index
                    readonly property var win: modelData
                    readonly property real k: Math.min((stage.cw - 30) / Math.max(1, win.w), (stage.ch - 52) / Math.max(1, win.h), 0.9)
                    // the last row is centred
                    readonly property int inRow: Math.floor(index / stage.cols) === stage.rows - 1 ? root.wins.length - (stage.rows - 1) * stage.cols : stage.cols
                    readonly property real homeX: (stage.width - inRow * stage.cw) / 2 + (index % stage.cols) * stage.cw + (stage.cw - width) / 2
                    readonly property real homeY: Math.floor(index / stage.cols) * stage.ch + (stage.ch - 30 - height) / 2
                    x: homeX
                    y: homeY
                    width: win.w * k
                    height: win.h * k
                    z: grab.drag.active ? 5 : 0
                    scale: grab.drag.active ? 0.5 : over.containsMouse || root.picked === index ? 1.02 : 1
                    Behavior on scale {
                        NumberAnimation {
                            duration: Theme.fast
                            easing.type: Easing.OutCubic
                        }
                    }
                    Drag.active: grab.drag.active
                    Drag.source: thumb
                    Drag.hotSpot.x: width / 2
                    Drag.hotSpot.y: height / 2

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: -3
                        radius: 14
                        color: Theme.card
                        border.width: 2
                        border.color: root.picked === thumb.index || over.containsMouse ? Theme.accent : Theme.edge
                    }
                    ScreencopyView {
                        id: shot
                        anchors.fill: parent
                        captureSource: Ui.open === "overview" && thumb.win.toplevel ? thumb.win.toplevel.wayland : null
                        live: true
                    }
                    AppIcon {
                        visible: !shot.hasContent
                        anchors.centerIn: parent
                        implicitSize: 64
                        cls: thumb.win.cls
                        entry: Apps.entryFor(thumb.win.cls)
                    }
                    MouseArea {
                        id: over
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.NoButton
                    }
                    MouseArea {
                        id: grab
                        anchors.fill: parent
                        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
                        cursorShape: Qt.PointingHandCursor
                        drag.target: thumb
                        onClicked: m => m.button === Qt.MiddleButton ? Hypr.closeWindow(thumb.win.address) : root.go(thumb.win)
                        onReleased: {
                            if (drag.active)
                                thumb.Drag.drop();
                            thumb.x = Qt.binding(() => thumb.homeX);
                            thumb.y = Qt.binding(() => thumb.homeY);
                        }
                    }
                    IconButton {
                        anchors.right: parent.right
                        anchors.top: parent.top
                        anchors.margins: 6
                        visible: over.containsMouse || containsMouse
                        implicitWidth: 28
                        implicitHeight: 28
                        base: Theme.card
                        icon: "close"
                        iconSize: 15
                        onClicked: Hypr.closeWindow(thumb.win.address)
                    }
                    Row {
                        anchors.top: parent.bottom
                        anchors.topMargin: 10
                        anchors.horizontalCenter: parent.horizontalCenter
                        spacing: 7
                        AppIcon {
                            implicitSize: 18
                            cls: thumb.win.cls
                            entry: Apps.entryFor(thumb.win.cls)
                        }
                        Label {
                            height: 18
                            text: thumb.win.title
                            width: Math.min(implicitWidth, Math.max(60, thumb.width - 30))
                            font.pixelSize: 12
                        }
                    }
                }
            }
            Label {
                anchors.centerIn: parent
                visible: root.wins.length === 0
                text: "Nothing open on workspace " + root.ws + ". Start typing to open an app."
                color: Theme.dim
                font.pixelSize: 15
            }
        }
    }
}
