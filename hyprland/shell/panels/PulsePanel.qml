import QtQuick
import qs.services
import qs.widgets

// MK Pulse: live CPU, memory, power draw and the busiest programs.
FocusScope {
    id: root
    focus: true
    Component.onCompleted: Stats.detailed = true
    Component.onDestruction: Stats.detailed = false

    component Gauge: Item {
        id: g
        property real value: 0
        property string name
        property string readout
        property color tint: Theme.accent
        width: 100
        height: 104
        Arc {
            width: 84
            height: 84
            anchors.horizontalCenter: parent.horizontalCenter
            radius: 35
            line: 7
            from: 135
            sweep: 270
            color: Theme.track
        }
        Arc {
            property real eased: Math.max(0, Math.min(1, g.value))
            Behavior on eased {
                NumberAnimation {
                    duration: 400
                    easing.type: Easing.OutCubic
                }
            }
            width: 84
            height: 84
            anchors.horizontalCenter: parent.horizontalCenter
            radius: 35
            line: 7
            from: 135
            sweep: Math.max(0.01, 270 * eased)
            color: g.tint
        }
        Label {
            anchors.horizontalCenter: parent.horizontalCenter
            y: 32
            text: g.readout
            bold: true
            font.pixelSize: 15
        }
        Label {
            anchors.horizontalCenter: parent.horizontalCenter
            y: 80
            text: g.name
            color: Theme.dim
            font.pixelSize: 11
        }
    }

    Pane {
        anchors.right: parent.right
        anchors.rightMargin: 10
        y: 46
        width: 344
        height: body.height + 30
        radius: 22
        Column {
            id: body
            x: 16
            y: 15
            width: parent.width - 32
            spacing: 10
            Row {
                spacing: 6
                Gauge {
                    name: "CPU"
                    value: Stats.cpu / 100
                    readout: Stats.cpu + "%"
                }
                Gauge {
                    name: Stats.memUsed.toFixed(1) + " of " + Stats.memTotal.toFixed(0) + " GB"
                    value: Stats.memUsed / Stats.memTotal
                    readout: Math.round(100 * Stats.memUsed / Stats.memTotal) + "%"
                }
                Gauge {
                    name: "Temperature"
                    value: Stats.temp / 100
                    readout: Stats.temp ? Stats.temp + "°" : "-"
                    tint: Stats.temp >= 92 ? Theme.bad : Stats.temp >= 80 ? Theme.warn : Theme.good
                }
            }
            // the last minute of CPU
            Row {
                height: 34
                spacing: 2
                Repeater {
                    model: 40
                    Rectangle {
                        required property int index
                        readonly property int at: index - (40 - Stats.history.length)
                        anchors.bottom: parent.bottom
                        width: (body.width - 78) / 40
                        height: Math.max(2, 34 * (at >= 0 ? Stats.history[at] : 0) / 100)
                        radius: 1.5
                        color: at >= 0 ? Theme.accent : Theme.track
                    }
                }
            }
            Label {
                width: parent.width
                text: (Power.hasBattery ? (Power.watts >= 0.1 ? Power.watts.toFixed(1) + " W " + (Power.charging ? "in" : "draw") + "   ·   " : "") : "") + Power.modeLabel + "   ·   load " + Stats.load
                color: Theme.dim
                font.pixelSize: 12
            }
            Column {
                width: parent.width
                Repeater {
                    model: Stats.processes
                    Item {
                        required property var modelData
                        width: body.width
                        height: 26
                        Label {
                            height: parent.height
                            width: parent.width - 130
                            text: parent.modelData.name
                        }
                        Label {
                            anchors.right: mem.left
                            width: 60
                            height: parent.height
                            horizontalAlignment: Text.AlignRight
                            text: parent.modelData.cpu.toFixed(0) + "%"
                            color: parent.modelData.cpu > 50 ? Theme.warn : Theme.dim
                        }
                        Label {
                            id: mem
                            anchors.right: parent.right
                            width: 66
                            height: parent.height
                            horizontalAlignment: Text.AlignRight
                            text: (parent.modelData.mem * Stats.memTotal / 100).toFixed(1) + " GB"
                            color: Theme.faint
                        }
                    }
                }
            }
            Hover {
                width: parent.width
                height: 34
                base: Theme.tile
                onClicked: Ui.close(() => Sh.mk("mk-hypr-pulse", "--open"))
                Label {
                    anchors.centerIn: parent
                    text: "Open System Monitor"
                }
            }
        }
    }
}
