pragma Singleton
// The notification service (org.freedesktop.Notifications). Only one program can own that name,
// so mk-hypr-shell keeps swaync, dunst and mako off it while this shell runs.
import QtQuick
import Quickshell
import Quickshell.Services.Notifications

Singleton {
    id: root
    readonly property alias dnd: root.dndOn
    property bool dndOn: Config.opts.dnd
    // live Notification objects, newest first
    readonly property var list: server.trackedNotifications.values.slice().reverse()
    readonly property int count: server.trackedNotifications.values.length
    // ids shown as a toast right now, newest first
    property var toasts: []
    property var times: ({})

    function setDnd(on) {
        Config.opts.dnd = on;
        Config.save();
        if (on)
            toasts = [];
    }
    function clearAll() {
        for (const n of server.trackedNotifications.values.slice())
            n.dismiss();
        toasts = [];
    }
    function hideToast(id) {
        toasts = toasts.filter(t => t !== id);
    }
    function byId(id) {
        return server.trackedNotifications.values.find(n => n.id === id) || null;
    }
    function plain(s) {
        // bodies may carry simple markup; show the text of it
        return String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
    }
    function ago(id) {
        const m = Math.floor((Date.now() - (times[id] || Date.now())) / 60000);
        return m < 1 ? "now" : m < 60 ? m + " min" : m < 1440 ? Math.floor(m / 60) + " h" : Math.floor(m / 1440) + " d";
    }
    function activate(n) {
        const d = n.actions.find(a => a.identifier === "default");
        if (d) {
            d.invoke();
        } else {
            const w = Apps.windowFor(n.desktopEntry || n.appName);
            if (w)
                Ui.close(() => Hypr.focusWindow(w.address));
        }
        n.dismiss();
    }

    NotificationServer {
        id: server
        keepOnReload: true
        bodySupported: true
        bodyMarkupSupported: false
        actionsSupported: true
        imageSupported: true
        persistenceSupported: true
        onNotification: n => {
            // The same message again (Wi-Fi going up and down, say) replaces the last one
            // instead of piling up.
            for (const o of server.trackedNotifications.values.slice())
                if (o !== n && o.id !== n.id && o.appName === n.appName && o.summary === n.summary)
                    o.dismiss();
            n.tracked = true;
            const t = Object.assign({}, root.times);
            t[n.id] = Date.now();
            root.times = t;
            const id = n.id;
            n.closed.connect(() => root.hideToast(id));
            if (n.lastGeneration)
                return;
            if (!root.dndOn || n.urgency === NotificationUrgency.Critical)
                root.toasts = [id].concat(root.toasts.filter(x => x !== id)).slice(0, 4);
            // keep the list to a sensible length
            const all = server.trackedNotifications.values;
            if (all.length > 60)
                all[0].dismiss();
        }
    }
}
