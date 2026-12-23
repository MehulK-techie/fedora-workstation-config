import QtQuick
import Quickshell
import qs.services
import qs.widgets

FocusScope {
    id: root
    focus: true
    property date shown: new Date()
    readonly property date today: Clock.date
    // weeks start where your language says they do
    readonly property int firstDay: Qt.locale().firstDayOfWeek % 7
    function opened() {
        shown = new Date();
    }
    function turn(d) {
        shown = new Date(shown.getFullYear(), shown.getMonth() + d, 1);
    }
    Keys.onLeftPressed: turn(-1)
    Keys.onRightPressed: turn(1)
    Keys.onUpPressed: turn(-12)
    Keys.onDownPressed: turn(12)

    Pane {
        anchors.horizontalCenter: parent.horizontalCenter
        y: 46
        width: Math.min(root.width - 20, 330 + (Notifs.count > 0 ? 350 : 0))
        height: 392
        radius: 22

        ListView {
            visible: Notifs.count > 0
            x: 14
            y: 14
            width: 336
            height: parent.height - 28
            clip: true
            spacing: 8
            boundsBehavior: Flickable.StopAtBounds
            model: ScriptModel {
                values: Notifs.list
            }
            delegate: NotificationCard {
                required property var modelData
                notification: modelData
                width: ListView.view.width
            }
        }

        Column {
            anchors.right: parent.right
            anchors.rightMargin: 18
            y: 16
            width: 294
            spacing: 8
            Label {
                text: Qt.formatDate(root.today, "dddd")
                color: Theme.accent
                bold: true
            }
            Item {
                width: parent.width
                height: 34
                Label {
                    height: parent.height
                    text: Qt.formatDate(root.shown, "MMMM yyyy")
                    bold: true
                    font.pixelSize: 19
                }
                Row {
                    anchors.right: parent.right
                    IconButton {
                        icon: "chevron-left"
                        onClicked: root.turn(-1)
                    }
                    IconButton {
                        icon: "refresh"
                        iconSize: 15
                        onClicked: root.shown = new Date()
                    }
                    IconButton {
                        icon: "chevron-right"
                        onClicked: root.turn(1)
                    }
                }
            }
            Grid {
                columns: 7
                Repeater {
                    model: 7
                    Label {
                        required property int index
                        width: 42
                        height: 26
                        horizontalAlignment: Text.AlignHCenter
                        text: Qt.locale().dayName((root.firstDay + index) % 7, Locale.ShortFormat).slice(0, 3)
                        color: Theme.faint
                        font.pixelSize: 11
                    }
                }
                Repeater {
                    model: 42
                    Rectangle {
                        required property int index
                        readonly property date day: {
                            const first = new Date(root.shown.getFullYear(), root.shown.getMonth(), 1);
                            return new Date(first.getFullYear(), first.getMonth(), 1 - (first.getDay() - root.firstDay + 7) % 7 + index);
                        }
                        readonly property bool isToday: day.toDateString() === root.today.toDateString()
                        width: 42
                        height: 40
                        color: "transparent"
                        Rectangle {
                            anchors.centerIn: parent
                            width: 34
                            height: 34
                            radius: 17
                            color: parent.isToday ? Theme.accent : "transparent"
                        }
                        Label {
                            anchors.centerIn: parent
                            text: parent.day.getDate()
                            bold: parent.isToday
                            color: parent.isToday ? Theme.onAccent : parent.day.getMonth() === root.shown.getMonth() ? Theme.text : Theme.faint
                        }
                    }
                }
            }
        }
    }
}
