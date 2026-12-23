pragma Singleton
// Every installed app, from every place .desktop files live (system, ~/.local, Flatpak: the
// session puts them all on XDG_DATA_DIRS).
import QtQuick
import Quickshell
import "../lib/apps.js" as Lib

Singleton {
    id: root

    // Some launchers were written for GNOME; here they open the Hyprland version.
    readonly property var replacements: ({
        "io.github.mehulk.MkShortcuts": () => Ui.show("shortcuts"),
        "io.github.mehulk.MkOcr": () => Ui.close(() => Sh.mk("mk-hypr-shot", "ocr"))
    })

    readonly property var all: DesktopEntries.applications.values.filter(e => !e.noDisplay && e.name).slice().sort((a, b) => a.name.localeCompare(b.name))

    function search(query) {
        const used = Config.opts.launches || {};
        const q = query.trim();
        if (!q)
            return all.slice().sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0) || a.name.localeCompare(b.name));
        const hits = [];
        for (const e of all) {
            let s = Lib.score(q, e.name, [e.genericName, e.comment].concat(e.keywords || []));
            if (s > 0)
                hits.push([s + Math.min(60, (used[e.id] || 0) * 3), e]);
        }
        return hits.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).map(h => h[1]);
    }

    function start(entry, action) {
        if (!entry)
            return false;
        if (!action && replacements[entry.id]) {
            replacements[entry.id]();
            return true;
        }
        const argv = Lib.launchCommand(action ? { command: action.command, runInTerminal: entry.runInTerminal } : entry, Config.opts.terminal);
        if (!argv) {
            Sh.run(["notify-send", "-a", "MK", "Can't open " + entry.name, "Its launcher has no command."]);
            return false;
        }
        // execDetached: the app gets its own session, so nothing the shell does can close it
        Quickshell.execDetached({ command: argv, workingDirectory: entry.workingDirectory || Quickshell.env("HOME") });
        const used = Object.assign({}, Config.opts.launches);
        used[entry.id] = (used[entry.id] || 0) + 1;
        Config.opts.launches = used;
        Config.save();
        return true;
    }

    // Window class -> desktop entry
    property var cache: ({})
    function entryFor(cls) {
        if (!cls)
            return null;
        if (cls in cache)
            return cache[cls];
        const c = cls.toLowerCase();
        const e = all.find(a => a.id.toLowerCase() === c) || all.find(a => (a.startupClass || "").toLowerCase() === c) || all.find(a => a.id.toLowerCase().split(".").pop() === c) || all.find(a => a.name.toLowerCase() === c) || DesktopEntries.heuristicLookup(cls);
        cache[cls] = e || null;
        return cache[cls];
    }
    onAllChanged: {
        cache = {};
        icons = {};
    }

    function pinnedEntry(id) {
        const exact = all.find(a => a.id === id);
        if (exact)
            return exact;
        // the same app under another id: zen-browser, code vs com.visualstudio.code, spotify
        const alt = { "app.zen_browser.zen": ["zen", "zen-browser"], "code": ["com.visualstudio.code", "code-url-handler", "codium"], "com.spotify.Client": ["spotify"], "kitty": ["com.mitchellh.ghostty", "org.gnome.Ptyxis", "org.gnome.Console"], "org.gnome.Settings": ["gnome-control-center"] }[id] || [];
        for (const a of alt) {
            const e = all.find(x => x.id === a);
            if (e)
                return e;
        }
        return null;
    }
    // A lookup walks every size of every icon theme, so each name is looked up once
    property var icons: ({})
    function icon(entry, cls) {
        const name = entry && entry.icon ? entry.icon : cls || "";
        if (name.startsWith("/"))
            return "file://" + name;
        if (!(name in icons))
            icons[name] = Quickshell.iconPath(name, true) || Quickshell.iconPath(name.toLowerCase(), true) || Quickshell.iconPath("application-x-executable", "application-default-icon");
        return icons[name];
    }
    function nameFor(cls) {
        const e = entryFor(cls);
        return e ? e.name : cls.split(".").pop().replace(/^./, c => c.toUpperCase());
    }
    function windowFor(name) {
        const n = String(name || "").toLowerCase();
        if (!n)
            return null;
        return Hypr.normalWindows.find(w => w.cls.toLowerCase() === n || w.cls.toLowerCase().split(".").pop() === n || nameFor(w.cls).toLowerCase() === n) || null;
    }
    function togglePin(id) {
        const list = Array.from(Config.opts.pinned);
        const i = list.indexOf(id);
        if (i >= 0)
            list.splice(i, 1);
        else
            list.push(id);
        Config.opts.pinned = list;
        Config.save();
    }
}
