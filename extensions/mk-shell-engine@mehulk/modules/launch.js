// MK Shell Engine: one way to start things, used by every part that launches an app or a tool.
//   launchApp(app)            a Shell.App: GNOME's own path (startup notification, its own systemd
//                             scope, PrefersNonDefaultGPU honoured, focus handed over)
//   launchDesktopId(id)       the same, by desktop id ('org.gnome.Settings.desktop'); false if absent
//   launchCommand(argv, opts) a command: through its .desktop file when opts.desktopId names one,
//                             else as an AppInfo with the shell's launch context (so it gets
//                             startup notification and the session's environment, not the shell's),
//                             and only as a last resort a plain subprocess
// Every failure is logged and, with opts.name, said in the Dynamic Island; nothing throws.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

function context() {
    try {
        return global.create_app_launch_context(0, -1);
    } catch {
        return null;
    }
}

function tell(name, why) {
    console.warn(`mk-shell-engine: launch: ${name}: ${why}`);
    Main.panel._mkIsland?.show({icon: 'dialog-warning-symbolic', text: `${name} didn't start`});
}

export function launchApp(app) {
    if (!app)
        return false;
    try {
        app.activate();
        return true;
    } catch (e) {
        tell(app.get_name() ?? app.get_id(), e.message);
        return false;
    }
}

export function lookupApp(...ids) {
    const system = Shell.AppSystem.get_default();
    return ids.map(id => system.lookup_app(id)).find(Boolean) ?? null;
}

export function launchDesktopId(...ids) {
    const app = lookupApp(...ids);
    return app ? launchApp(app) : false;
}

export function launchCommand(argv, {desktopId = null, name = null} = {}) {
    if (desktopId && launchDesktopId(desktopId))
        return true;
    const label = name ?? GLib.path_get_basename(argv[0]);
    try {
        const info = Gio.AppInfo.create_from_commandline(argv.map(a => GLib.shell_quote(a)).join(' '), label,
            Gio.AppInfoCreateFlags.SUPPORTS_STARTUP_NOTIFICATION);
        info.launch([], context());
        return true;
    } catch (e) {
        try {
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            return true;
        } catch (e2) {
            if (name)
                tell(name, `${e.message}; ${e2.message}`);
            else
                console.warn(`mk-shell-engine: launch: ${label}: ${e2.message}`);
            return false;
        }
    }
}

// Installed apps matching QUERY, best first, as GNOME's own app search ranks them (the overview's).
export function searchApps(query, limit = 6) {
    if (!query)
        return [];
    const system = Shell.AppSystem.get_default();
    const seen = new Set(), found = [];
    let groups = [];
    try {
        groups = Shell.AppSystem.search(query);
    } catch {
        return [];
    }
    for (const group of groups) {
        for (const id of group) {
            if (seen.has(id))
                continue;
            seen.add(id);
            const app = system.lookup_app(id);
            if (!app || !app.get_app_info()?.should_show())
                continue;
            found.push(app);
            if (found.length >= limit)
                return found;
        }
    }
    return found;
}
