import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.widgets

// Super+. : the same emoji list as the GNOME session. Enter types it where you were.
FocusScope {
    id: root
    focus: true
    property var all: []
    property int index: 0
    property string group: "recent"
    property var from: null
    readonly property var groups: [["recent", "clock-outline"], ["smileys", "emoticon-outline"], ["people", "account"], ["nature", "cat"], ["food", "food"], ["travel", "car"], ["activities", "fire"], ["objects", "lightbulb-outline"], ["symbols", "heart"]].filter(g => g[0] === "recent" || all.some(e => e[2] === g[0]))
    readonly property int cols: 9
    readonly property var shown: {
        const q = field.text.trim().toLowerCase();
        if (q)
            return all.filter(e => q.split(/\s+/).every(w => e[1].includes(w))).slice(0, 180);
        if (group === "recent") {
            const r = Array.from(Config.opts.recentEmoji).map(c => all.find(e => e[0] === c)).filter(e => e);
            return r.concat(all.filter(e => e[2] === "smileys" && r.indexOf(e) < 0)).slice(0, 180);
        }
        return all.filter(e => e[2] === group);
    }
    function opened() {
        from = Hypr.windows.find(w => Hypr.active && w.address === Hypr.active.address) || null;
        field.text = "";
        index = 0;
        group = "recent";
        field.input.forceActiveFocus();
    }
    function use(e) {
        if (!e)
            return;
        Config.opts.recentEmoji = [e[0]].concat(Array.from(Config.opts.recentEmoji).filter(c => c !== e[0])).slice(0, 36);
        Config.save();
        const win = from;
        Ui.close(() => Paste.copy(["wl-copy", "--", e[0]], win));
    }
    FileView {
        path: Quickshell.shellPath("lib/emoji.json")
        onLoaded: root.all = JSON.parse(text())
    }

    Pane {
        width: 470
        height: 440
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.max(56, (root.height - height) * 0.4)
        radius: 20
        Field {
            id: field
            focus: true
            x: 14
            y: 14
            width: parent.width - 28
            icon: "emoticon-outline"
            placeholder: "Search emoji"
            onTextChanged: root.index = 0
            onAccepted: root.use(root.shown[root.index])
            onNavigate: (dx, dy) => root.index = Math.max(0, Math.min(root.shown.length - 1, root.index + dx + dy * root.cols))
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: e => {
                if (e.key !== Qt.Key_Left && e.key !== Qt.Key_Right)
                    return;
                root.index = Math.max(0, Math.min(root.shown.length - 1, root.index + (e.key === Qt.Key_Right ? 1 : -1)));
                e.accepted = true;
            }
        }
        Row {
            x: 14
            y: 68
            spacing: 4
            Repeater {
                model: root.groups
                IconButton {
                    required property var modelData
                    implicitWidth: 40
                    implicitHeight: 30
                    icon: modelData[1]
                    iconSize: 17
                    lit: root.group === modelData[0] && field.text === ""
                    onClicked: {
                        field.text = "";
                        root.group = modelData[0];
                        root.index = 0;
                    }
                }
            }
        }
        GridView {
            id: view
            x: 14
            y: 106
            width: parent.width - 28
            height: parent.height - 140
            clip: true
            cellWidth: Math.floor(width / root.cols)
            cellHeight: 46
            boundsBehavior: Flickable.StopAtBounds
            reuseItems: true
            model: root.shown
            currentIndex: root.index
            highlightMoveDuration: Theme.fast
            delegate: Hover {
                required property var modelData
                required property int index
                width: view.cellWidth - 3
                height: 43
                base: root.index === index ? Theme.tileHover : "transparent"
                onClicked: root.use(modelData)
                onContainsMouseChanged: if (containsMouse) root.index = index
                Text {
                    anchors.centerIn: parent
                    text: parent.modelData[0]
                    font.family: "Noto Color Emoji"
                    font.pixelSize: 25
                }
            }
        }
        Label {
            x: 18
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 10
            width: parent.width - 36
            text: root.shown[root.index] ? root.shown[root.index][1] : "No emoji matches"
            color: Theme.dim
            font.pixelSize: 12
        }
    }
}
