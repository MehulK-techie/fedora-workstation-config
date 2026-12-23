import QtQuick
import QtQuick.Shapes
import "../lib/icons.js" as Icons

// A 24-unit outline icon, drawn as a vector path.
Item {
    id: root
    property string name
    property real size: 18
    property color color: "white"
    implicitWidth: size
    implicitHeight: size

    Shape {
        width: 24
        height: 24
        scale: root.size / 24
        transformOrigin: Item.TopLeft
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeWidth: -1
            strokeColor: "transparent"
            fillColor: root.color
            PathSvg {
                path: Icons.paths[root.name] || ""
            }
        }
    }
}
