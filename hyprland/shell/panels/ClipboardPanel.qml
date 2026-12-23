import QtQuick
import Quickshell
import qs.services
import qs.widgets

// Super+V: everything you copied. Enter or a click pastes it; Ctrl+Enter only copies.
FocusScope {
    id: root
    focus: true
    property string tab: "all"
    property int index: 0
    property var from: null
    readonly property var shown: {
        const q = field.text.trim().toLowerCase();
        return Clip.items.filter(i => (tab === "all" || tab === "pinned" && i.pinned || tab === i.kind) && (!q || i.text.toLowerCase().includes(q)));
    }
    function opened() {
        from = Hypr.windows.find(w => Hypr.active && w.address === Hypr.active.address) || null;
        field.text = "";
        index = 0;
        Clip.refresh();
        field.input.forceActiveFocus();
    }
    function use(item, paste) {
        if (!item)
            return;
        const win = from;
        // copy first; paste only after the copy has finished and the panel is gone
        Ui.close(() => Paste.copy([Sh.bin + "mk-hypr-clip", "copy", String(item.id)], paste ? win : null));
    }

    Pane {
        width: 560
        height: Math.min(560, root.height - 120)
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.max(56, (root.height - height) * 0.4)
        radius: 20

        Field {
            id: field
            focus: true
            x: 16
            y: 16
            width: parent.width - 32
            placeholder: "Search the clipboard"
            onTextChanged: root.index = 0
            onAccepted: root.use(root.shown[root.index], true)
            onNavigate: (dx, dy) => {
                if (dx) {
                    const t = ["all", "text", "image", "pinned"];
                    root.tab = t[(t.indexOf(root.tab) + dx + 4) % 4];
                    root.index = 0;
                } else if (root.shown.length) {
                    root.index = Math.max(0, Math.min(root.shown.length - 1, root.index + dy));
                }
            }
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: e => {
                const it = root.shown[root.index];
                if (!(e.modifiers & Qt.ControlModifier))
                    return;
                if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)
                    root.use(it, false);
                else if (e.key === Qt.Key_P && it)
                    Clip.act(it.pinned ? "unpin" : "pin", it.id);
                else if ((e.key === Qt.Key_D || e.key === Qt.Key_Delete) && it)
                    Clip.act("delete", it.id);
                else
                    return;
                e.accepted = true;
            }
        }
        Row {
            id: tabs
            x: 16
            y: 72
            spacing: 6
            Repeater {
                model: [["all", "All"], ["text", "Text"], ["image", "Images"], ["pinned", "Pinned"]]
                Hover {
                    required property var modelData
                    width: 78
                    height: 30
                    radius: 15
                    base: Theme.tile
                    lit: root.tab === modelData[0]
                    onClicked: {
                        root.tab = modelData[0];
                        root.index = 0;
                    }
                    Label {
                        anchors.centerIn: parent
                        text: parent.modelData[1]
                        font.pixelSize: 12
                        color: parent.lit ? Theme.onAccent : Theme.text
                    }
                }
            }
        }
        Hover {
            anchors.right: parent.right
            anchors.rightMargin: 16
            y: 72
            width: 92
            height: 30
            radius: 15
            property bool sure: false
            base: sure ? Qt.alpha(Theme.bad, 0.35) : Theme.tile
            onClicked: {
                if (sure)
                    Clip.act("wipe");
                sure = !sure;
            }
            Label {
                anchors.centerIn: parent
                text: parent.sure ? "Clear all?" : "Clear"
                font.pixelSize: 12
            }
        }
        ListView {
            id: list
            x: 16
            y: 114
            width: parent.width - 32
            height: parent.height - 150
            clip: true
            spacing: 4
            boundsBehavior: Flickable.StopAtBounds
            model: root.shown
            currentIndex: root.index
            highlightMoveDuration: Theme.fast
            delegate: Hover {
                id: line
                required property var modelData
                required property int index
                width: list.width
                height: modelData.kind === "image" ? 92 : 50
                base: root.index === index ? Theme.tileHover : Theme.tile
                onClicked: root.use(modelData, true)
                Image {
                    visible: line.modelData.kind === "image"
                    x: 8
                    y: 8
                    width: 130
                    height: 76
                    source: line.modelData.thumb ? "file://" + line.modelData.thumb : ""
                    sourceSize: Qt.size(260, 152)
                    fillMode: Image.PreserveAspectFit
                    asynchronous: true
                }
                Label {
                    x: line.modelData.kind === "image" ? 150 : 14
                    width: parent.width - x - 84
                    height: parent.height
                    text: line.modelData.text
                    wrapMode: Text.WrapAnywhere
                    maximumLineCount: 2
                    color: line.modelData.kind === "image" ? Theme.dim : Theme.text
                }
                Row {
                    anchors.right: parent.right
                    anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    IconButton {
                        icon: line.modelData.pinned ? "pin" : "pin-outline"
                        iconSize: 16
                        iconColor: line.modelData.pinned ? Theme.accent : Theme.dim
                        visible: line.modelData.pinned || line.containsMouse || root.index === line.index
                        onClicked: Clip.act(line.modelData.pinned ? "unpin" : "pin", line.modelData.id)
                    }
                    IconButton {
                        icon: "delete-outline"
                        iconSize: 16
                        iconColor: Theme.dim
                        visible: line.containsMouse || root.index === line.index
                        onClicked: Clip.act("delete", line.modelData.id)
                    }
                }
            }
        }
        Label {
            anchors.centerIn: list
            visible: root.shown.length === 0
            text: field.text ? "Nothing matches" : root.tab === "pinned" ? "Nothing pinned yet. Ctrl+P pins the selected entry." : "The clipboard history is empty"
            color: Theme.dim
        }
        Label {
            x: 18
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 11
            text: "Enter pastes    Ctrl+Enter copies    Ctrl+P pins    Ctrl+D deletes    Tab switches list"
            color: Theme.faint
            font.pixelSize: 11
        }
    }
}
