import QtQuick
import qs.services
import qs.widgets

// Super+Z: put the focused window somewhere. 1-9 or a click.
FocusScope {
    id: root
    focus: true
    property var win: null
    property var monitor: null
    property int index: 0
    readonly property var presets: [
        { name: "Left half", r: [0, 0, 0.5, 1] },
        { name: "Right half", r: [0.5, 0, 0.5, 1] },
        { name: "Maximize", r: [0, 0, 1, 1], max: true },
        { name: "Left third", r: [0, 0, 1 / 3, 1] },
        { name: "Centre third", r: [1 / 3, 0, 1 / 3, 1] },
        { name: "Right third", r: [2 / 3, 0, 1 / 3, 1] },
        { name: "Floating card", r: [0.2, 0.12, 0.6, 0.76] },
        { name: "Left two thirds", r: [0, 0, 2 / 3, 1] },
        { name: "Back to tiling", r: null }
    ]
    function opened() {
        win = Hypr.windows.find(w => Hypr.active && w.address === Hypr.active.address) || null;
        monitor = Hypr.focusedMonitor;
        // the space the bar takes, and the scale, can have changed since the last look
        Hypr.refreshMonitors();
        index = 0;
    }
    function use(i) {
        const p = presets[i], w = win, m = monitor;
        if (!p || !w)
            return Ui.close();
        Ui.close(() => {
            if (p.max)
                Hypr.dispatch('window.fullscreen({ mode = "maximized", action = "set", window = ' + Hypr.sel(w.address) + " })");
            else if (p.r)
                Hypr.place(w.address, m, ...p.r);
            else {
                Hypr.dispatch('window.fullscreen({ mode = "maximized", action = "unset", window = ' + Hypr.sel(w.address) + " })");
                Hypr.dispatch('window.float({ action = "disable", window = ' + Hypr.sel(w.address) + " })");
            }
        });
    }
    Keys.onPressed: e => {
        if (e.key >= Qt.Key_1 && e.key <= Qt.Key_9)
            use(e.key - Qt.Key_1);
        else if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab)
            index = (index + 1) % 9;
        else if (e.key === Qt.Key_Left)
            index = (index + 8) % 9;
        else if (e.key === Qt.Key_Down)
            index = (index + 3) % 9;
        else if (e.key === Qt.Key_Up)
            index = (index + 6) % 9;
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)
            use(index);
        else
            return;
        e.accepted = true;
    }

    Pane {
        anchors.centerIn: parent
        width: 460
        height: 372
        radius: 22
        Label {
            x: 20
            y: 12
            height: 26
            width: parent.width - 40
            text: root.win ? "Place " + Apps.nameFor(root.win.cls) : "No window to place"
            bold: true
        }
        Grid {
            x: 16
            y: 46
            columns: 3
            spacing: 8
            Repeater {
                model: root.presets
                Hover {
                    id: cell
                    required property var modelData
                    required property int index
                    width: 137
                    height: 98
                    radius: 14
                    base: root.index === index ? Theme.tileHover : Theme.tile
                    enabled: !!root.win
                    onClicked: root.use(index)
                    Rectangle {
                        x: 22
                        y: 12
                        width: parent.width - 44
                        height: 54
                        radius: 7
                        color: Qt.rgba(0, 0, 0, 0.3)
                        border.width: 1
                        border.color: Theme.edge
                        Rectangle {
                            readonly property var r: cell.modelData.r || [0, 0, 0.5, 1]
                            x: 3 + (parent.width - 6) * r[0]
                            y: 3 + (parent.height - 6) * r[1]
                            width: (parent.width - 6) * r[2] - 1
                            height: (parent.height - 6) * r[3]
                            radius: 4
                            color: cell.modelData.r ? Theme.accent : Theme.dim
                        }
                        Rectangle {
                            visible: !cell.modelData.r
                            x: parent.width / 2 + 1
                            y: 3
                            width: parent.width / 2 - 4
                            height: parent.height - 6
                            radius: 4
                            color: Theme.faint
                        }
                    }
                    Label {
                        anchors.horizontalCenter: parent.horizontalCenter
                        y: 73
                        text: (cell.index + 1) + "  " + cell.modelData.name
                        font.pixelSize: 11
                        color: Theme.dim
                    }
                }
            }
        }
    }
}
