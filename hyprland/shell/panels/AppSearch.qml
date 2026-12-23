import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.widgets
import "../lib/apps.js" as Lib

// The launcher's search field and results, used by the launcher and the overview.
//   text        apps (icon grid while empty, best match first once you type), then open windows
//   > command   run a command (> alone lists nothing; Ctrl+Enter runs it in a terminal)
//   = 12*7      calculator; Enter copies the answer
FocusScope {
    id: root
    property alias query: field.text
    property alias fieldWidth: field.width
    property bool gridWhenEmpty: true
    readonly property string mode: query.startsWith(">") ? "command" : query.startsWith("=") ? "calc" : "apps"
    property int index: 0
    readonly property bool grid: mode === "apps" && query.trim() === "" && gridWhenEmpty
    readonly property int columns: Math.max(1, Math.floor(body.width / 104))

    readonly property var results: {
        if (mode === "command") {
            const line = query.slice(1).trim();
            return line ? [{ kind: "command", title: line, sub: "Run this command", icon: "console" }, { kind: "terminal", title: line, sub: "Run in " + Config.opts.terminal, icon: "console" }] : [];
        }
        if (mode === "calc") {
            const v = Lib.calc(query.slice(1));
            return v === null ? [] : [{ kind: "calc", title: v, sub: "Enter copies the answer", icon: "calculator" }];
        }
        if (query.trim() === "" && !gridWhenEmpty)
            return [];
        const out = Apps.search(query).map(e => ({ kind: "app", entry: e, title: e.name, sub: e.genericName || e.comment || "" }));
        const q = query.trim().toLowerCase();
        if (q.length > 1) {
            const wins = Hypr.normalWindows.filter(w => w.title.toLowerCase().includes(q)).slice(0, 4).map(w => ({ kind: "window", win: w, title: w.title, sub: Apps.nameFor(w.cls) + " · workspace " + w.ws }));
            // an app is what you usually mean; windows come after the best few
            out.splice(Math.min(out.length, 4), 0, ...wins);
            if (!out.length) {
                const v = /\d/.test(q) ? Lib.calc(q) : null;
                if (v !== null)
                    out.push({ kind: "calc", title: v, sub: "Enter copies the answer", icon: "calculator" });
            }
        }
        return grid ? out : out.slice(0, 40);
    }
    onQueryChanged: index = 0

    function reset() {
        field.text = "";
        index = 0;
        view.positionViewAtBeginning();
        field.input.forceActiveFocus();
    }
    function run(r) {
        if (!r)
            return;
        switch (r.kind) {
        case "app": {
            const e = r.entry;
            // launchers that open one of the shell's own panels replace this one
            if (Apps.replacements[e.id])
                return void Apps.start(e);
            Ui.close();
            Apps.start(e);
            break;
        }
        case "window":
            Ui.close(() => Hypr.focusWindow(r.win.address));
            break;
        case "command": {
            const argv = Lib.splitArgs(r.title);
            Ui.close();
            // pipes, variables and ~ need a shell; you typed it, so your shell runs it as typed
            Sh.run(/[|&;<>()$`~*?{}]/.test(r.title) || !argv.length ? ["bash", "-lc", r.title] : argv);
            break;
        }
        case "terminal":
            Ui.close();
            Sh.run([Config.opts.terminal, "--hold", "bash", "-lc", r.title]);
            break;
        case "calc":
            Quickshell.execDetached(["wl-copy", "--", r.title]);
            Ui.close();
            break;
        }
    }
    function move(dx, dy) {
        const n = results.length;
        if (!n)
            return;
        const d = grid ? dx + dy * columns : dx + dy;
        const next = index + d;
        if (next < 0 || next >= n) {
            if (Math.abs(d) === 1)
                index = (next + n) % n;
            else
                index = next < 0 ? 0 : n - 1;
        } else {
            index = next;
        }
    }

    Field {
        id: field
        focus: true
        anchors.horizontalCenter: parent.horizontalCenter
        width: parent.width
        icon: root.mode === "command" ? "console" : root.mode === "calc" ? "calculator" : "magnify"
        placeholder: "Search apps and windows,  > command,  = maths"
        onAccepted: root.run(root.results[root.index])
        onNavigate: (dx, dy) => root.move(dx, dy)
        Keys.onPressed: e => {
            // Left and Right walk the grid while there is no text to move through
            if (root.grid && (e.key === Qt.Key_Right || e.key === Qt.Key_Left)) {
                root.move(e.key === Qt.Key_Right ? 1 : -1, 0);
                e.accepted = true;
            }
        }
        Keys.priority: Keys.BeforeItem
    }

    Item {
        id: body
        anchors.top: field.bottom
        anchors.topMargin: 12
        anchors.bottom: parent.bottom
        width: parent.width

        GridView {
            id: view
            anchors.fill: parent
            visible: root.grid
            clip: true
            cellWidth: Math.floor(width / root.columns)
            cellHeight: 104
            model: root.grid ? root.results : []
            currentIndex: root.index
            highlightMoveDuration: Theme.fast
            boundsBehavior: Flickable.StopAtBounds
            reuseItems: true
            delegate: Hover {
                id: cell
                required property var modelData
                required property int index
                width: view.cellWidth - 6
                height: view.cellHeight - 6
                radius: 12
                base: root.index === index ? Theme.tileHover : "transparent"
                onClicked: root.run(modelData)
                Column {
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: 10
                    spacing: 6
                    AppIcon {
                        anchors.horizontalCenter: parent.horizontalCenter
                        implicitSize: 44
                        entry: cell.modelData.entry
                    }
                    Label {
                        width: cell.width - 8
                        horizontalAlignment: Text.AlignHCenter
                        text: cell.modelData.title
                        wrapMode: Text.Wrap
                        maximumLineCount: 2
                        font.pixelSize: 12
                    }
                }
            }
        }
        ListView {
            id: list
            anchors.fill: parent
            visible: !root.grid
            clip: true
            model: root.grid ? [] : root.results
            currentIndex: root.index
            highlightMoveDuration: Theme.fast
            boundsBehavior: Flickable.StopAtBounds
            spacing: 2
            delegate: Hover {
                id: line
                required property var modelData
                required property int index
                width: list.width
                height: 52
                base: root.index === index ? Theme.tileHover : "transparent"
                onClicked: root.run(modelData)
                AppIcon {
                    visible: !line.modelData.icon
                    x: 10
                    anchors.verticalCenter: parent.verticalCenter
                    implicitSize: 34
                    entry: line.modelData.entry || (line.modelData.win ? Apps.entryFor(line.modelData.win.cls) : null)
                    cls: line.modelData.win ? line.modelData.win.cls : ""
                }
                Icon {
                    visible: !!line.modelData.icon
                    x: 15
                    anchors.verticalCenter: parent.verticalCenter
                    name: line.modelData.icon || ""
                    size: 24
                    color: Theme.accent
                }
                Column {
                    x: 56
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 130
                    Label {
                        width: parent.width
                        text: line.modelData.title
                        font.pixelSize: line.modelData.kind === "calc" ? 20 : 14
                        bold: true
                    }
                    Label {
                        width: parent.width
                        visible: text !== ""
                        text: line.modelData.sub
                        color: Theme.dim
                        font.pixelSize: 11
                    }
                }
                Label {
                    anchors.right: parent.right
                    anchors.rightMargin: 14
                    height: parent.height
                    visible: root.index === line.index
                    text: ({ app: "Open", window: "Switch", command: "Run", terminal: "Run", calc: "Copy" })[line.modelData.kind]
                    color: Theme.faint
                    font.pixelSize: 11
                }
            }
        }
        Label {
            anchors.horizontalCenter: parent.horizontalCenter
            y: 40
            visible: root.query !== "" && root.results.length === 0
            text: root.mode === "command" ? "Type a command to run" : root.mode === "calc" ? "Type a sum, for example = 1299 * 0.18" : "No app or window matches"
            color: Theme.dim
        }
    }
}
