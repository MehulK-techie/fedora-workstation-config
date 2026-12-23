pragma Singleton
// One panel at a time. Every popover, card and launcher is a name in `open`, shown by the single
// overlay window (panels/Overlay.qml), so two of them can never overlap or fight for the keyboard.
import QtQuick
import Quickshell

Singleton {
    id: root
    property string open: ""
    property var args: ({})
    // What is being shown. Set before serial, so the overlay can load it and pick its screen
    // before `open` maps the window.
    property string next: ""
    property int serial: 0
    // where the bar's centre pill is, for the island's morph
    property real pillWidth: 200
    signal flash(string kind)
    signal barPressed(var screen, real x, real y)

    // A window to focus (or keys to send) once the overlay has let go of the keyboard
    property var after: null

    readonly property var panels: ["launcher", "overview", "island", "quick", "calendar", "pulse", "clipboard", "emoji", "snap", "shortcuts", "power", "switcher", "menu", "wifi", "bluetooth"]

    function show(name, a) {
        if (panels.indexOf(name) < 0) {
            console.warn("MK shell: no panel called " + name);
            return;
        }
        after = null;
        args = a || {};
        next = name;
        serial++;
        open = name;
    }
    function close(then) {
        after = then || null;
        open = "";
        if (after)
            afterTimer.restart();
    }
    function toggle(name, a) {
        if (open === name)
            close();
        else
            show(name, a);
    }

    Timer {
        id: afterTimer
        interval: 60
        onTriggered: {
            const f = root.after;
            root.after = null;
            if (f && root.open === "")
                f();
        }
    }
}
