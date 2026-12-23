import QtQuick
import qs.services
import qs.widgets

// A panel's glass, swallowing clicks so only the space around it closes the overlay.
Glass {
    color: Theme.card
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onWheel: w => w.accepted = true
    }
}
