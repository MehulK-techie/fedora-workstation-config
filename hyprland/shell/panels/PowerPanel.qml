import QtQuick
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    property int index: 0
    property int sure: -1
    readonly property var actions: [
        { name: "Lock", icon: "lock", run: ["loginctl", "lock-session"] },
        { name: "Sleep", icon: "sleep", run: ["systemctl", "suspend"] },
        { name: "Log out", icon: "logout", run: [Sh.bin + "mk-hypr-session", "logout"], ask: true },
        { name: "Restart", icon: "restart", run: ["systemctl", "reboot"], ask: true },
        { name: "Shut down", icon: "power", run: ["systemctl", "poweroff"], ask: true }
    ]
    function opened() {
        index = 0;
        sure = -1;
    }
    function use(i) {
        const a = actions[i];
        index = i;
        // these close your apps, so they ask once
        if (a.ask && sure !== i) {
            sure = i;
            return;
        }
        Ui.close(() => Sh.run(a.run));
    }
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab)
            index = (index + 1) % actions.length;
        else if (e.key === Qt.Key_Left || e.key === Qt.Key_Backtab)
            index = (index + actions.length - 1) % actions.length;
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)
            return void use(index);
        else
            return;
        sure = -1;
    }
    Pane {
        anchors.centerIn: parent
        width: 5 * 116 + 4 * 8 + 32
        height: 148
        radius: 24
        Row {
            x: 16
            y: 16
            spacing: 8
            Repeater {
                model: root.actions
                Tile {
                    required property var modelData
                    required property int index
                    width: 116
                    height: 116
                    icon: modelData.icon
                    title: root.sure === index ? "Click again" : modelData.name
                    on: root.sure === index
                    warnOn: true
                    border.width: root.index === index ? 2 : 0
                    border.color: Theme.accent
                    onClicked: root.use(index)
                }
            }
        }
    }
}
