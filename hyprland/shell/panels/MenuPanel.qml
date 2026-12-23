import QtQuick
import Quickshell
import qs.services
import qs.widgets

// A context menu: the shell's own items (args.items) or a tray app's D-Bus menu (args.handle).
Item {
    id: root
    property int selected: -1
    property var stack: []
    readonly property var handle: stack.length ? stack[stack.length - 1] : (Ui.args.handle || null)
    focus: true
    function opened() {
        selected = -1;
        stack = [];
    }
    readonly property var entries: {
        if (Ui.args.items)
            return Ui.args.items;
        const out = stack.length ? [{ text: "Back", icon: "chevron-left", run: () => stack = stack.slice(0, -1) }, { separator: true }] : [];
        for (const e of opener.children.values) {
            if (e.isSeparator)
                out.push({ separator: true });
            else
                out.push({ text: e.text.replace(/_(?=\S)/, ""), disabled: !e.enabled, icon: e.checkState === Qt.Checked ? "check" : "", more: e.hasChildren, run: () => {
                    if (e.hasChildren) {
                        stack = stack.concat([e]);
                    } else {
                        e.triggered();
                        Ui.close();
                    }
                } });
        }
        return out;
    }
    QsMenuOpener {
        id: opener
        menu: root.handle
    }
    function move(d) {
        const n = entries.length;
        for (let i = 1; i <= n; i++) {
            const j = ((selected < 0 && d < 0 ? 0 : selected) + d * i + n * i) % n;
            if (!entries[j].separator && !entries[j].disabled) {
                selected = j;
                return;
            }
        }
    }
    Keys.onDownPressed: move(1)
    Keys.onUpPressed: move(-1)
    Keys.onReturnPressed: if (entries[selected]) entries[selected].run()

    Pane {
        id: pane
        width: 248
        height: Math.min(column.height + 12, root.height - 40)
        x: Math.max(10, Math.min(root.width - width - 10, (Ui.args.x || 0) - (Ui.args.centred ? width / 2 : 0)))
        y: Math.max(8, Math.min(root.height - height - 8, Ui.args.above ? (Ui.args.y || 0) - height : (Ui.args.y || 0)))
        Column {
            id: column
            x: 6
            y: 6
            width: parent.width - 12
            Label {
                visible: !!Ui.args.title
                width: parent.width
                height: 28
                leftPadding: 10
                text: Ui.args.title || ""
                color: Theme.dim
                font.pixelSize: 11
            }
            Repeater {
                model: root.entries
                Item {
                    id: line
                    required property var modelData
                    required property int index
                    width: column.width
                    height: modelData.separator ? 9 : 32
                    Rectangle {
                        visible: !!line.modelData.separator
                        anchors.verticalCenter: parent.verticalCenter
                        x: 8
                        width: parent.width - 16
                        height: 1
                        color: Theme.edge
                    }
                    Hover {
                        visible: !line.modelData.separator
                        anchors.fill: parent
                        radius: 8
                        enabled: !line.modelData.disabled
                        base: root.selected === line.index ? Theme.tileHover : "transparent"
                        onClicked: line.modelData.run()
                        Icon {
                            x: 10
                            anchors.verticalCenter: parent.verticalCenter
                            name: line.modelData.icon || ""
                            size: 15
                            color: line.modelData.danger ? Theme.bad : Theme.dim
                        }
                        Label {
                            x: 34
                            width: parent.width - 44
                            height: parent.height
                            text: line.modelData.text || ""
                            color: line.modelData.disabled ? Theme.faint : line.modelData.danger ? Theme.bad : Theme.text
                        }
                        Icon {
                            visible: !!line.modelData.more
                            anchors.right: parent.right
                            anchors.rightMargin: 8
                            anchors.verticalCenter: parent.verticalCenter
                            name: "chevron-right"
                            size: 14
                            color: Theme.dim
                        }
                    }
                }
            }
        }
    }
}
