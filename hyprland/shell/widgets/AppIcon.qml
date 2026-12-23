import QtQuick
import Quickshell.Widgets
import qs.services

IconImage {
    property var entry: null
    property string cls: ""
    source: Apps.icon(entry, cls)
    asynchronous: true
    mipmap: true
}
