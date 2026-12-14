// MK Shell Engine: the Module base class. Everything a module hooks into GNOME Shell (signals,
// timeouts, idles, actors, undo steps) is registered here, so destroy() always releases all of
// it, in reverse order, even when one step throws. Rules (AGENTS.md):
//   - register through this.connect / this.timeout / this.idle / this.own / this.onDestroy
//   - every callback is skipped once the module is gone (this.alive), and a throw inside a
//     callback is logged, never propagated into GNOME Shell
//   - an object destroyed by someone else (another extension's toggle, a rebuilt Quick
//     Settings) is forgotten at once: nothing is ever disconnected from or touched after
//     dispose (no "already disposed" in the journal)
import GLib from 'gi://GLib';

const DESTROYED = Symbol('mk-destroyed');

// true while an object can still be used: not destroyed since track() (or Module.connect /
// Module.own, which track) started watching it
export function usable(object) {
    return !!object && !object[DESTROYED];
}

// Mark OBJECT when it's destroyed, so usable() answers false from then on. Idempotent.
export function track(object) {
    if (!object || object.__mkTracked || typeof object.connect !== 'function')
        return;
    try {
        object.connect('destroy', () => {
            object[DESTROYED] = true;
        });
        object.__mkTracked = true;
    } catch {
        // (no destroy signal: plain GObjects live as long as their owner; nothing to track)
    }
}

export class Module {
    constructor(name) {
        this.name = name;
        this.alive = true;
        this._signals = [];      // [object, id]
        this._sources = new Set();
        this._owned = [];
        this._cleanups = [];
    }

    log(message) {
        console.log(`mk-shell-engine: ${this.name}: ${message}`);
    }

    error(e, where = '') {
        console.error(`mk-shell-engine: ${this.name}${where ? ` (${where})` : ''}: ${e?.message ?? e}\n${e?.stack ?? ''}`);
    }

    // run FN, logging instead of throwing; returns its result or FALLBACK
    guard(fn, where, fallback = undefined) {
        try {
            return fn();
        } catch (e) {
            this.error(e, where);
            return fallback;
        }
    }

    connect(object, signal, callback) {
        if (!this.alive || !usable(object))
            return 0;
        track(object);
        const id = object.connect(signal, (...args) => {
            if (!this.alive)
                return undefined;
            try {
                return callback(...args);
            } catch (e) {
                this.error(e, signal);
                return undefined;
            }
        });
        this._signals.push([object, id]);
        return id;
    }

    disconnect(object, id) {
        const i = this._signals.findIndex(([o, x]) => o === object && x === id);
        if (i >= 0)
            this._signals.splice(i, 1);
        if (id && usable(object))
            this.guard(() => object.disconnect(id), 'disconnect');
    }

    // CALLBACK after MS, again every MS while it returns true; returns the source id
    timeout(ms, callback, priority = GLib.PRIORITY_DEFAULT) {
        return this._schedule(tick => GLib.timeout_add(priority, ms, tick), callback);
    }

    idle(callback, priority = GLib.PRIORITY_DEFAULT_IDLE) {
        return this._schedule(tick => GLib.idle_add(priority, tick), callback);
    }

    _schedule(add, callback) {
        if (!this.alive)
            return 0;
        let id = 0;
        id = add(() => {
            if (!this.alive) {
                this._sources.delete(id);
                return GLib.SOURCE_REMOVE;
            }
            let again = false;
            try {
                const r = callback();
                again = r === true || r === GLib.SOURCE_CONTINUE;
            } catch (e) {
                this.error(e, 'timer');
            }
            if (!again)
                this._sources.delete(id);
            return again ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
        });
        this._sources.add(id);
        return id;
    }

    clearSource(id) {
        if (id && this._sources.delete(id))
            GLib.source_remove(id);
        return 0;
    }

    // an actor this module made: destroyed with the module (unless someone destroyed it first)
    own(actor) {
        track(actor);
        this._owned.push(actor);
        return actor;
    }

    onDestroy(fn) {
        this._cleanups.push(fn);
    }

    destroy() {
        if (!this.alive)
            return;
        this.alive = false;
        for (const fn of this._cleanups.reverse())
            this.guard(fn, 'cleanup');
        this._cleanups = [];
        for (const [object, id] of this._signals.reverse()) {
            if (usable(object))
                this.guard(() => object.disconnect(id), 'disconnect');
        }
        this._signals = [];
        for (const id of this._sources)
            GLib.source_remove(id);
        this._sources.clear();
        for (const actor of this._owned.reverse()) {
            if (usable(actor))
                this.guard(() => actor.destroy(), 'destroy actor');
        }
        this._owned = [];
    }
}
