pragma Singleton
// Super+Tab / Alt+Tab: the apps you used, most recent first. Hold the modifier and keep pressing
// Tab (or the arrows); Down opens the chosen app's windows; letting go focuses the choice.
import QtQuick
import Quickshell

Singleton {
    id: root
    // [{cls, name, windows: [...]}]; frozen while open, so nothing moves under your finger
    property var groups: []
    property int index: 0
    property bool expanded: false
    property int windowIndex: 0
    readonly property bool active: Ui.open === "switcher"
    property double lastStep: 0

    function begin() {
        const by = {}, list = [];
        for (const w of Hypr.windows) {
            if (w.ws === 0 || (w.ws < 0 && w.cls === "mk-scratch"))
                continue;
            const key = w.cls || w.title;
            if (!by[key]) {
                by[key] = { cls: w.cls, name: Apps.nameFor(w.cls || w.title), windows: [] };
                list.push(by[key]);
            }
            by[key].windows.push(w);
        }
        groups = list;
        expanded = false;
        windowIndex = 0;
        index = 0;
    }
    function step(d) {
        // a held Tab repeats faster than the eye: one move per 70 ms, extra ones dropped
        const now = Date.now();
        if (active && now - lastStep < 70)
            return;
        lastStep = now;
        if (!active) {
            begin();
            if (!groups.length)
                return;
            index = groups.length > 1 ? (d > 0 ? 1 : groups.length - 1) : 0;
            Ui.show("switcher");
            return;
        }
        if (expanded) {
            const n = groups[index].windows.length;
            windowIndex = (windowIndex + d + n) % n;
        } else {
            index = (index + d + groups.length) % groups.length;
        }
    }
    function down() {
        if (active && groups[index]) {
            windowIndex = 0;
            expanded = true;
        }
    }
    function up() {
        expanded = false;
    }
    function commit() {
        if (!active)
            return;
        const g = groups[index];
        const w = g ? g.windows[expanded ? windowIndex : 0] : null;
        if (w)
            Ui.close(() => Hypr.focusWindow(w.address));
        else
            Ui.close();
    }
    function cancel() {
        if (active)
            Ui.close();
    }
}
