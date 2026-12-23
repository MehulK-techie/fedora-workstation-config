import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.services
import qs.widgets

// The dock. It slides away when a window needs its place and comes back when the pointer rests on
// the bottom edge for 150 ms. Only the visible part takes clicks.
PanelWindow {
    id: root
    readonly property var monitor: Hyprland.monitorFor(screen)
    readonly property int wsId: monitor && monitor.activeWorkspace ? monitor.activeWorkspace.id : 0
    readonly property bool fullscreen: !!(monitor && monitor.activeWorkspace && monitor.activeWorkspace.hasFullscreen)
    readonly property int icon: Math.max(28, Math.min(72, Config.opts.dockIcon))
    readonly property int slot: icon + 10

    // does a window on this workspace cover the dock's place?
    readonly property bool covered: {
        if (fullscreen)
            return true;
        const o = monitor ? monitor.lastIpcObject || {} : {};
        const mx = o.x || 0, my = o.y || 0;
        const left = mx + (screen.width - pane.width) / 2, top = my + screen.height - pane.height - 10;
        return Hypr.normalWindows.some(w => w.ws === wsId && w.x < left + pane.width && w.x + w.w > left && w.y + w.h > top);
    }
    property bool summoned: false
    readonly property bool shown: Config.opts.dockHide === "never" ? !fullscreen : summoned || (Config.opts.dockHide !== "always" && !covered)

    WlrLayershell.namespace: "mk-dock"
    WlrLayershell.layer: WlrLayer.Top
    exclusionMode: ExclusionMode.Ignore
    anchors {
        bottom: true
        left: true
        right: true
    }
    implicitHeight: slot + 46
    color: "transparent"
    mask: Region {
        item: root.shown ? pane : edge
    }

    Item {
        id: edge
        anchors.bottom: parent.bottom
        anchors.horizontalCenter: parent.horizontalCenter
        width: pane.width + 160
        height: 2
    }
    HoverHandler {
        id: hover
        onHoveredChanged: {
            if (hovered) {
                leave.stop();
                if (!root.shown)
                    enter.restart();
                else
                    root.summoned = true;
            } else {
                enter.stop();
                leave.restart();
            }
        }
    }
    Timer {
        id: enter
        interval: 150
        onTriggered: root.summoned = true
    }
    Timer {
        id: leave
        interval: 350
        onTriggered: root.summoned = Ui.open === "menu" && Ui.args.dock === true
    }
    Connections {
        target: Ui
        function onOpenChanged() {
            if (Ui.open === "" && !hover.hovered)
                leave.restart();
        }
    }

    // pinned apps, then running ones that aren't pinned
    readonly property var pinned: Array.from(Config.opts.pinned).map(id => Apps.pinnedEntry(id)).filter(e => e)
    readonly property var running: {
        const seen = {}, out = [];
        for (const w of Hypr.normalWindows.slice().sort((a, b) => a.pid - b.pid)) {
            const e = Apps.entryFor(w.cls);
            const id = e ? e.id : w.cls;
            if (!id || seen[id] || pinned.some(p => p.id === id))
                continue;
            seen[id] = true;
            out.push({ entry: e, cls: w.cls });
        }
        return out;
    }
    function windowsOf(entry, cls) {
        return Hypr.normalWindows.filter(w => {
            const e = Apps.entryFor(w.cls);
            return entry ? !!e && e.id === entry.id : w.cls === cls;
        });
    }
    function menuFor(item, entry, cls) {
        const wins = windowsOf(entry, cls);
        const p = item.mapToItem(null, item.width / 2, 0);
        const items = [];
        for (const w of wins.slice(0, 6))
            items.push({ text: w.title || Apps.nameFor(w.cls), icon: "dock-window", run: () => Ui.close(() => Hypr.focusWindow(w.address)) });
        if (wins.length)
            items.push({ separator: true });
        if (entry) {
            items.push({ text: wins.length ? "New window" : "Open", icon: "plus", run: () => Ui.close(() => Apps.start(entry)) });
            for (const a of (entry.actions || []).slice(0, 5))
                items.push({ text: a.name, icon: "arrow-right", run: () => Ui.close(() => Apps.start(entry, a)) });
            const on = Array.from(Config.opts.pinned).some(id => id === entry.id || (Apps.pinnedEntry(id) || {}).id === entry.id);
            items.push({ text: on ? "Unpin from dock" : "Pin to dock", icon: on ? "pin-off" : "pin", run: () => {
                const id = Array.from(Config.opts.pinned).find(i => (Apps.pinnedEntry(i) || {}).id === entry.id) || entry.id;
                Ui.close();
                Apps.togglePin(id);
            } });
        }
        if (wins.length) {
            items.push({ separator: true });
            items.push({ text: "Quit", icon: "close", run: () => Ui.close(() => wins.forEach(w => Hypr.closeWindow(w.address))) });
            items.push({ text: "Force quit", icon: "delete-outline", danger: true, run: () => Ui.close(() => wins.forEach(w => Hypr.killWindow(w.address))) });
        }
        // the overlay covers the whole screen; the dock's window only its bottom strip
        Ui.show("menu", { x: p.x, y: root.screen.height - root.height + p.y - 8, above: true, centred: true, dock: true, title: entry ? entry.name : Apps.nameFor(cls), items: items, screen: root.screen });
    }

    component DockItem: Item {
        id: it
        property var entry: null
        property string cls: ""
        readonly property var wins: root.windowsOf(entry, cls)
        readonly property bool isActive: wins.some(w => Hypr.active && w.address === Hypr.active.address)
        width: root.slot
        height: root.slot + 8

        AppIcon {
            id: pic
            anchors.horizontalCenter: parent.horizontalCenter
            y: 6
            implicitSize: root.icon
            entry: it.entry
            cls: it.cls
            // grows upward from a fixed place: the hit area never moves, so it can't jitter
            transformOrigin: Item.Bottom
            scale: over.pressed ? 1.12 : over.containsMouse && (Ui.open === "" || Ui.open === "menu") ? 1.24 : 1
            Behavior on scale {
                NumberAnimation {
                    duration: Theme.fast
                    easing.type: Easing.OutCubic
                }
            }
        }
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 1
            visible: it.wins.length > 0
            width: it.isActive ? 16 : 5
            height: 4
            radius: 2
            color: it.isActive ? Theme.accent : Theme.dim
            Behavior on width {
                NumberAnimation {
                    duration: Theme.normal
                    easing.type: Easing.OutCubic
                }
            }
        }
        MouseArea {
            id: over
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
            onClicked: m => {
                if (m.button === Qt.RightButton)
                    return root.menuFor(it, it.entry, it.cls);
                if (m.button === Qt.MiddleButton || !it.wins.length)
                    return void Apps.start(it.entry);
                // a click on the focused app goes to its next window
                const i = it.wins.findIndex(w => Hypr.active && w.address === Hypr.active.address);
                Hypr.focusWindow(it.wins[i < 0 ? 0 : it.wins.length - 1].address);
            }
        }
    }

    Glass {
        id: pane
        anchors.horizontalCenter: parent.horizontalCenter
        width: row.width + 16
        height: root.slot + 12
        radius: 20
        y: root.shown ? root.height - height - 8 : root.height + 4
        opacity: root.shown ? 1 : 0
        Behavior on y {
            NumberAnimation {
                duration: 220
                easing.type: Easing.OutCubic
            }
        }
        Behavior on opacity {
            NumberAnimation {
                duration: 180
            }
        }

        Row {
            id: row
            x: 8
            y: 2
            Repeater {
                model: root.pinned
                DockItem {
                    required property var modelData
                    entry: modelData
                    cls: modelData.startupClass || modelData.id
                }
            }
            Item {
                visible: root.running.length > 0
                width: 13
                height: root.slot + 8
                Rectangle {
                    anchors.centerIn: parent
                    width: 1
                    height: parent.height - 22
                    color: Qt.rgba(1, 1, 1, 0.18)
                }
            }
            Repeater {
                model: root.running
                DockItem {
                    required property var modelData
                    entry: modelData.entry
                    cls: modelData.cls
                }
            }
            Hover {
                y: 5
                width: root.icon
                height: root.icon
                radius: 12
                base: Theme.tile
                onClicked: Ui.toggle("launcher")
                Icon {
                    anchors.centerIn: parent
                    name: "apps"
                    size: root.icon * 0.55
                }
            }
        }
    }
    // name of the app under the pointer
    Glass {
        id: tip
        readonly property var it: {
            const c = hover.hovered && root.shown ? row.childAt(hover.point.position.x - pane.x - row.x, 10) : null;
            return c && c.entry !== undefined ? c : null;
        }
        visible: !!it && Ui.open === ""
        color: Theme.card
        radius: 9
        width: tipText.width + 20
        height: 24
        x: it ? pane.x + row.x + it.x + it.width / 2 - width / 2 : 0
        y: pane.y - 34 < 0 ? 0 : pane.y - 34
        Label {
            id: tipText
            anchors.centerIn: parent
            text: tip.it ? (tip.it.entry ? tip.it.entry.name : Apps.nameFor(tip.it.cls)) : ""
            font.pixelSize: 12
        }
    }
}
