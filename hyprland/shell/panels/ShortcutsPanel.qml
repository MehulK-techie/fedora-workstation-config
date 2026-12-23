import QtQuick
import Quickshell.Io
import qs.services
import qs.widgets
import "../lib/apps.js" as Lib

// Super+/ : every shortcut, read from the running compositor (hyprctl binds), so a key that is
// listed is a key that works. Descriptions are "Group | What it does" in hyprland.lua.
FocusScope {
    id: root
    focus: true
    property var binds: []
    readonly property var groups: {
        const q = field.text.trim().toLowerCase(), by = {}, order = [];
        for (const b of binds) {
            if (q && !(b.what + " " + b.keys.map(k => k.join(" ")).join(" ")).toLowerCase().includes(q))
                continue;
            if (!by[b.group]) {
                by[b.group] = [];
                order.push(b.group);
            }
            by[b.group].push(b);
        }
        return order.map(g => ({ name: g, items: by[g] }));
    }
    function opened() {
        field.text = "";
        reader.running = true;
        field.input.forceActiveFocus();
    }
    Process {
        id: reader
        command: ["hyprctl", "-j", "binds"]
        stdout: StdioCollector {
            onStreamFinished: {
                const by = {}, out = [];
                try {
                    for (const b of JSON.parse(text)) {
                        if (!b.has_description || !b.description || b.submap)
                            continue;
                        const parts = b.description.split(" | ");
                        const what = parts.pop(), group = parts[0] || "Other";
                        const key = group + what;
                        if (!by[key]) {
                            by[key] = { group: group, what: what, keys: [] };
                            out.push(by[key]);
                        }
                        by[key].keys.push(Lib.keyLabel(b));
                    }
                } catch (e) {
                    console.warn("MK shell: hyprctl binds gave no JSON");
                }
                root.binds = out;
            }
        }
    }

    Pane {
        width: Math.min(980, root.width - 60)
        height: Math.min(660, root.height - 100)
        anchors.centerIn: parent
        radius: 22
        Label {
            x: 24
            y: 20
            height: 40
            text: "Keyboard shortcuts"
            bold: true
            font.pixelSize: 20
        }
        Field {
            id: field
            focus: true
            anchors.right: parent.right
            anchors.rightMargin: 20
            y: 20
            width: 300
            implicitHeight: 40
            placeholder: "Search shortcuts"
            onNavigate: (dx, dy) => flick.contentY = Math.max(0, Math.min(Math.max(0, flick.contentHeight - flick.height), flick.contentY + dy * 80))
        }
        Flickable {
            id: flick
            x: 24
            y: 76
            width: parent.width - 48
            height: parent.height - 92
            contentHeight: Math.max(one.height, two.height)
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Behavior on contentY {
                enabled: !flick.moving
                NumberAnimation {
                    duration: Theme.fast
                }
            }
            // two columns, filled by length so neither runs far past the other
            readonly property var halves: {
                const a = [], b = [];
                let x = 0, y = 0;
                for (const g of root.groups) {
                    const n = g.items.length + 1.4;
                    if (x <= y) {
                        a.push(g);
                        x += n;
                    } else {
                        b.push(g);
                        y += n;
                    }
                }
                return [a, b];
            }
            component Side: Column {
                id: side
                property var list: []
                width: flick.width / 2 - 14
                spacing: 16
                Repeater {
                    model: side.list
                    Column {
                        id: block
                        required property var modelData
                        width: side.width
                        Label {
                            height: 26
                            text: block.modelData.name
                            color: Theme.accent
                            bold: true
                        }
                        Repeater {
                            model: block.modelData.items
                            Item {
                                id: line
                                required property var modelData
                                width: side.width
                                height: 32
                                Label {
                                    height: parent.height
                                    width: parent.width - keys.width - 10
                                    text: line.modelData.what
                                }
                                Row {
                                    id: keys
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 10
                                    Repeater {
                                        model: line.modelData.keys.slice(0, 2)
                                        Row {
                                            id: combo
                                            required property var modelData
                                            spacing: 3
                                            Repeater {
                                                model: combo.modelData
                                                Rectangle {
                                                    required property string modelData
                                                    width: Math.max(24, cap.width + 14)
                                                    height: 23
                                                    radius: 6
                                                    color: Theme.tile
                                                    border.width: 1
                                                    border.color: Theme.edge
                                                    Label {
                                                        id: cap
                                                        anchors.centerIn: parent
                                                        text: parent.modelData
                                                        font.pixelSize: 11
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Side {
                id: one
                list: flick.halves[0]
            }
            Side {
                id: two
                x: flick.width / 2 + 14
                list: flick.halves[1]
            }
        }
    }
}
