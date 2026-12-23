import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.services

// Notification pop-ups, top right. Never takes the keyboard; only the cards take clicks.
PanelWindow {
    WlrLayershell.namespace: "mk-toasts"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    screen: Quickshell.screens.find(s => Hyprland.focusedMonitor && s.name === Hyprland.focusedMonitor.name) || Quickshell.screens[0]
    anchors {
        top: true
        right: true
    }
    margins {
        top: 48
        right: 10
    }
    implicitWidth: 380
    implicitHeight: Math.max(1, column.height)
    color: "transparent"
    // the panel already lists them, so don't show them twice
    visible: Notifs.toasts.length > 0 && Ui.open !== "quick" && Ui.open !== "calendar"
    mask: Region {
        item: column
    }

    Column {
        id: column
        width: parent.width
        spacing: 8
        Repeater {
            model: ScriptModel {
                values: Notifs.toasts
            }
            NotificationCard {
                required property int modelData
                notification: Notifs.byId(modelData)
                width: column.width
                toast: true
            }
        }
    }
}
