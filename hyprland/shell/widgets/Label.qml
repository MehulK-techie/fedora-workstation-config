import QtQuick
import qs.services

Text {
    property bool bold: false
    color: Theme.text
    font.family: Theme.font
    font.pixelSize: 13
    font.weight: bold ? Font.Bold : Font.Medium
    font.features: ({ "tnum": 1 })
    verticalAlignment: Text.AlignVCenter
    elide: Text.ElideRight
    textFormat: Text.PlainText
}
