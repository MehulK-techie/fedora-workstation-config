pragma Singleton
// Windows and workspaces from Hyprland's IPC. Dispatches use the 0.57 Lua syntax; the older
// "workspace 3" strings that ready-made widgets send do nothing there.
import QtQuick
import Quickshell
import Quickshell.Hyprland

Singleton {
    id: root

    property int rev: 0
    readonly property var active: Hyprland.activeToplevel
    readonly property int activeWs: Hyprland.focusedWorkspace ? Hyprland.focusedWorkspace.id : 1
    readonly property var focusedMonitor: Hyprland.focusedMonitor

    function lua(s) {
        return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ") + '"';
    }
    function dispatch(d) {
        Hyprland.dispatch("hl.dsp." + d);
    }
    function sel(address) {
        return lua("address:0x" + String(address).replace(/^0x/, ""));
    }
    function goTo(ws) {
        dispatch("focus({ workspace = " + lua(ws) + " })");
    }
    function focusWindow(address) {
        dispatch("focus({ window = " + sel(address) + " })");
        dispatch("window.alter_zorder({ mode = \"top\", window = " + sel(address) + " })");
    }
    function closeWindow(address) {
        dispatch("window.close({ window = " + sel(address) + " })");
    }
    function killWindow(address) {
        dispatch("window.kill({ window = " + sel(address) + " })");
    }
    function toggleFloat(address) {
        dispatch("window.float({ action = \"toggle\", window = " + sel(address) + " })");
    }
    function togglePin(address) {
        dispatch("window.pin({ action = \"toggle\", window = " + sel(address) + " })");
    }
    function sendTo(address, ws, follow) {
        dispatch("window.move({ workspace = " + lua(ws) + ", follow = " + (follow ? "true" : "false") + ", window = " + sel(address) + " })");
    }

    // [{address, class, title, ws, x, y, w, h, floating, fullscreen, recent, toplevel}], most recent first
    readonly property var windows: {
        rev;
        const out = [];
        for (const t of Hyprland.toplevels.values) {
            const o = t.lastIpcObject || {};
            const ws = o.workspace ? o.workspace.id : (t.workspace ? t.workspace.id : 0);
            if (!o.class && !t.title)
                continue;
            out.push({
                address: t.address,
                cls: o.class || o.initialClass || "",
                title: t.title || o.title || "",
                ws: ws,
                wsName: o.workspace ? o.workspace.name : "",
                x: o.at ? o.at[0] : 0,
                y: o.at ? o.at[1] : 0,
                w: o.size ? o.size[0] : 0,
                h: o.size ? o.size[1] : 0,
                floating: !!o.floating,
                pinned: !!o.pinned,
                fullscreen: Number(o.fullscreen || 0),
                pid: o.pid || 0,
                recent: o.focusHistoryID === undefined ? 999 : o.focusHistoryID,
                monitor: o.monitor,
                toplevel: t
            });
        }
        out.sort((a, b) => a.recent - b.recent);
        return out;
    }
    readonly property var normalWindows: windows.filter(w => w.ws > 0)

    // Ids to show in the bar: 1-5 always, then any others that exist
    readonly property var workspaceIds: {
        const ids = [1, 2, 3, 4, 5];
        for (const w of Hyprland.workspaces.values)
            if (w.id > 5 && ids.indexOf(w.id) < 0)
                ids.push(w.id);
        return ids.sort((a, b) => a - b);
    }

    function occupied(id) {
        return normalWindows.some(w => w.ws === id);
    }

    // Put the focused window somewhere: fractions of the monitor's free area.
    function place(address, monitor, fx, fy, fw, fh) {
        if (!address || !monitor)
            return;
        const o = monitor.lastIpcObject || {};
        const s = o.scale || 1;
        const rot = (o.transform || 0) % 2 === 1;
        const mw = (rot ? o.height : o.width) / s, mh = (rot ? o.width : o.height) / s;
        const res = o.reserved || [0, 0, 0, 0];
        const gap = 10, half = 4;
        const ax = o.x + res[0] + gap, ay = o.y + res[1] + gap;
        const aw = mw - res[0] - res[2] - 2 * gap, ah = mh - res[1] - res[3] - 2 * gap;
        const left = fx > 0.001 ? half : 0, top = fy > 0.001 ? half : 0;
        const right = fx + fw < 0.999 ? half : 0, bottom = fy + fh < 0.999 ? half : 0;
        const x = Math.round(ax + aw * fx + left), y = Math.round(ay + ah * fy + top);
        const w = Math.round(aw * fw - left - right), h = Math.round(ah * fh - top - bottom);
        const win = ", window = " + sel(address) + " })";
        dispatch("window.fullscreen({ mode = \"maximized\", action = \"unset\"" + win);
        dispatch("window.float({ action = \"enable\"" + win);
        dispatch("window.resize({ x = " + w + ", y = " + h + ", relative = false" + win);
        dispatch("window.move({ x = " + x + ", y = " + y + ", relative = false" + win);
    }

    Timer {
        id: refresh
        interval: 40
        onTriggered: {
            Hyprland.refreshToplevels();
            Hyprland.refreshWorkspaces();
            bump.restart();
        }
    }
    // lastIpcObject arrives a moment after the refresh
    Timer {
        id: bump
        interval: 40
        onTriggered: root.rev++
    }
    function refreshMonitors() {
        Hyprland.refreshMonitors();
    }
    function refreshNow() {
        refresh.restart();
    }

    Connections {
        target: Hyprland
        function onRawEvent(event) {
            switch (event.name) {
            case "openwindow":
            case "closewindow":
            case "movewindowv2":
            case "changefloatingmode":
            case "fullscreen":
            case "activewindowv2":
            case "workspacev2":
            case "focusedmonv2":
            case "pin":
                refresh.restart();
                break;
            case "monitoraddedv2":
            case "monitorremovedv2":
            case "configreloaded":
                Hyprland.refreshMonitors();
                refresh.restart();
                break;
            }
        }
    }
    Component.onCompleted: {
        Hyprland.refreshMonitors();
        refresh.restart();
    }
}
