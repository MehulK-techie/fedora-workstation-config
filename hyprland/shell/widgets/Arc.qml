import QtQuick
import QtQuick.Shapes
import qs.services

// One round-ended arc.
Shape {
    id: root
    property real radius: 40
    property real line: 6
    property real from: 0
    property real sweep: 90
    property color color: Theme.accent
    preferredRendererType: Shape.CurveRenderer
    ShapePath {
        strokeWidth: root.line
        strokeColor: root.color
        fillColor: "transparent"
        capStyle: ShapePath.RoundCap
        PathAngleArc {
            centerX: root.width / 2
            centerY: root.height / 2
            radiusX: root.radius
            radiusY: root.radius
            startAngle: root.from
            sweepAngle: root.sweep
        }
    }
}
