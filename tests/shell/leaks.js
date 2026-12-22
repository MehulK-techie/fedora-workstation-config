// (runs inside the shell) counts what an extension leaves behind: every timer, idle and signal it
// makes is recorded with where it was made; left(uuid) lists those still alive.
const GObject = (await import('gi://GObject')).default;
const System = (await import('system')).default;
const sources = new Map(), signals = new Map();
// the extension's line that made the call; null when GNOME's own code did (a stock slider's inner signals)
const where = () => {
    const line = new Error().stack.split('\n').slice(2).find(l => !/gjs\/modules|environment\.js|signalTracker\.js/.test(l));
    return line?.includes('/gnome-shell/extensions/') ? line.replace(/^.*\/extensions\//, '') : null;
};
for (const name of ['timeout_add', 'timeout_add_seconds', 'idle_add', 'timeout_add_once', 'idle_add_once', 'timeout_add_seconds_once']) {
    const orig = GLib[name];
    if (!orig)
        continue;
    GLib[name] = function (...args) {
        const from = where();
        if (!from)
            return orig.apply(this, args);
        const i = args.findIndex(a => typeof a === 'function');
        const fn = args[i];
        let id = 0;
        args[i] = (...a) => {
            const again = fn(...a);
            if (!again || name.endsWith('_once'))
                sources.delete(id);
            return again;
        };
        id = orig.apply(this, args);
        sources.set(id, `${name} ${from}`);
        return id;
    };
}
const remove = GLib.source_remove;
GLib.source_remove = function (id) {
    sources.delete(id);
    return remove.call(this, id);
};
const proto = GObject.Object.prototype;
for (const name of ['connect', 'connect_after']) {
    const orig = proto[name];
    proto[name] = function (signal, fn) {
        const id = orig.call(this, signal, fn);
        const from = where();
        if (from && signal !== 'destroy') {
            const key = `${from} ${signal}`;
            signals.set(key, [...(signals.get(key) ?? []), [new WeakRef(this), id]]);
        }
        return id;
    };
}
globalThis.__leaks = {
    sources: () => [...sources.values()],
    // still connected, on an object that's still alive and isn't the extension's own
    signals: () => {
        const out = [];
        for (const [key, list] of signals) {
            const n = list.filter(([ref, id]) => {
                const o = ref.deref();
                try {
                    // (gestures and accessibility helpers belong to a widget and go with it)
                    return o && !/disposed|finalized/.test(String(o)) && !(o instanceof Clutter.Action) &&
                        !(o instanceof Gio.FileMonitor && o.is_cancelled()) && GObject.signal_handler_is_connected(o, id) &&
                        (!(o instanceof Clutter.Actor) || o.get_stage());
                } catch {
                    return false;
                }
            }).length;
            if (n)
                out.push(`${n}x ${key}`);
        }
        return out;
    },
    gc: () => (System.gc(), System.gc(), 0),
    actors: () => [['uiGroup', Main.uiGroup], ['left', Main.panel._leftBox], ['center', Main.panel._centerBox],
        ['right', Main.panel._rightBox], ['stage', global.stage], ['qs', Main.panel.statusArea.quickSettings?.menu._grid],
        ['windows', global.window_group], ['bg', Main.layoutManager._backgroundGroup], ['panel', Main.panel],
        ['panelBox', Main.layoutManager.panelBox], ['date', Main.panel.statusArea.dateMenu?.menu.box]].filter(([, a]) => a).map(([n, a]) =>
        [n, a.get_children().map(c => c.name || c.style_class || c.constructor.name).sort()]),
    effects: () => {
        const out = [];
        const walk = a => {
            for (const e of a.get_effects())
                out.push(`${a.name || a.style_class || a.constructor.name}:${e.name || e.constructor.name}`);
            a.get_children().forEach(walk);
        };
        walk(global.stage);
        return out.sort();
    },
};
return null;
