import QtQuick
import qs.services

// Airplane mode cuts every connection, so turning it on takes two clicks within three seconds.
// Turning it off takes one.
Tile {
    id: root
    property bool armed: false
    icon: "airplane"
    title: armed ? "Click again" : "Airplane"
    on: Net.airplane || armed
    warnOn: true
    onClicked: {
        if (Net.airplane) {
            Net.radio("airplane", false);
        } else if (armed) {
            armed = false;
            Net.radio("airplane", true);
        } else {
            armed = true;
            forget.restart();
        }
    }
    Timer {
        id: forget
        interval: 3000
        onTriggered: root.armed = false
    }
}
