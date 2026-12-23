import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.services
import qs.widgets

// The one window every popover, card and launcher lives in. A click outside or Esc closes it, and
// while nothing is open it is unmapped, so it can never hold the keyboard or eat a click.
PanelWindow {
    id: root
    readonly property bool active: Ui.open !== ""
    property string current: ""
    property var target: null

    WlrLayershell.namespace: "mk-overlay"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: active ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    screen: target
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    visible: active || fade.running || loader.opacity > 0.01
    mask: Region {
        item: active ? everything : null
    }

    function pickScreen() {
        if (Ui.args.screen)
            return Ui.args.screen;
        const m = Hyprland.focusedMonitor;
        return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0];
    }

    Connections {
        target: Ui
        function onSerialChanged() {
            if (!root.visible)
                root.target = root.pickScreen();
            root.current = Ui.next;
            loader.restart();
        }
    }

    Item {
        id: everything
        anchors.fill: parent
    }
    // Below the blur threshold (0.2), so it dims without blurring the whole screen
    Rectangle {
        anchors.fill: parent
        color: "black"
        opacity: root.active && ["menu", "switcher", "overview"].indexOf(root.current) < 0 ? 0.14 : 0
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.fast
            }
        }
    }
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: m => m.button === Qt.LeftButton && m.y < 40 && root.current !== "overview" ? Ui.barPressed(root.screen, m.x, m.y) : Ui.close()
        onWheel: w => w.accepted = true
    }

    FocusScope {
        id: scope
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: Ui.close()

        Loader {
            id: loader
            anchors.fill: parent
            focus: true
            active: root.current !== "" && (root.active || opacity > 0.01)
            source: root.current ? root.current.charAt(0).toUpperCase() + root.current.slice(1) + "Panel.qml" : ""
            opacity: root.active ? 1 : 0
            transform: Translate {
                y: root.active ? 0 : ({ menu: 0, switcher: 0, overview: 0, island: 0, launcher: 8 })[root.current] ?? -8
                Behavior on y {
                    NumberAnimation {
                        duration: Theme.normal
                        easing.type: Easing.OutCubic
                    }
                }
            }
            Behavior on opacity {
                NumberAnimation {
                    id: fade
                    duration: Theme.fast
                    easing.type: Easing.OutQuad
                }
            }
            function restart() {
                if (item && item.opened)
                    item.opened();
                forceActiveFocus();
            }
            onLoaded: {
                if (item.opened)
                    item.opened();
                item.forceActiveFocus();
            }
            onStatusChanged: {
                // a panel that can't load must not leave an empty window holding the keyboard
                if (status === Loader.Error) {
                    console.error("MK shell: panel " + root.current + " failed to load");
                    Ui.close();
                }
            }
        }
    }
}
