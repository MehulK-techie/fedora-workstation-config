import QtQuick
import qs.services

// A search or text field.
Rectangle {
    id: root
    property alias text: input.text
    property alias input: input
    property string placeholder
    property string icon: "magnify"
    property alias echoMode: input.echoMode
    signal accepted
    signal navigate(int dx, int dy)
    implicitHeight: 46
    radius: Theme.radiusInner
    color: Theme.tile
    border.width: 1
    border.color: input.activeFocus ? Qt.alpha(Theme.accent, 0.7) : "transparent"

    Icon {
        id: glyph
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        name: root.icon
        size: 18
        color: Theme.dim
    }
    Label {
        anchors.fill: input
        text: root.placeholder
        color: Theme.faint
        font.pixelSize: input.font.pixelSize
        visible: input.text === ""
    }
    TextInput {
        id: input
        anchors.left: glyph.right
        anchors.leftMargin: 10
        anchors.right: parent.right
        anchors.rightMargin: 14
        height: parent.height
        verticalAlignment: TextInput.AlignVCenter
        color: Theme.text
        selectionColor: Theme.accent
        selectedTextColor: Theme.onAccent
        font.family: Theme.font
        font.pixelSize: 15
        clip: true
        focus: true
        Keys.onPressed: e => {
            switch (e.key) {
            case Qt.Key_Return:
            case Qt.Key_Enter:
                root.accepted();
                break;
            case Qt.Key_Down:
                root.navigate(0, 1);
                break;
            case Qt.Key_Up:
                root.navigate(0, -1);
                break;
            case Qt.Key_Tab:
                root.navigate(1, 0);
                break;
            case Qt.Key_Backtab:
                root.navigate(-1, 0);
                break;
            case Qt.Key_PageDown:
                root.navigate(0, 5);
                break;
            case Qt.Key_PageUp:
                root.navigate(0, -5);
                break;
            default:
                return;
            }
            e.accepted = true;
        }
    }
}
