// Unit test for extensions/mk-shell-engine@mehulk/modules/base.js under plain gjs (no GNOME Shell):
//   gjs -m tests/js/base.test.js        (scripts/verify.sh runs it when gjs is installed)
import GLib from 'gi://GLib';
import System from 'system';
import GObject from 'gi://GObject';
import { Module, usable, track } from '../../extensions/mk-shell-engine@mehulk/modules/base.js';

const Actor = GObject.registerClass({Signals: {'destroy': {}, 'ping': {}}}, class Actor extends GObject.Object {
    destroy() {
        this.emit('destroy');
        this.destroyed = true;
    }
});

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}

// 1. signals are released on destroy, and callbacks stop the moment the module is gone
{
    const m = new Module('test');
    const a = new Actor();
    let calls = 0;
    m.connect(a, 'ping', () => calls++);
    a.emit('ping');
    m.destroy();
    a.emit('ping');
    check('signal handler ran once, then was disconnected', calls === 1);
}

// 2. an object destroyed by someone else is never disconnected from (no "already disposed")
{
    const m = new Module('test');
    const a = new Actor();
    m.connect(a, 'ping', () => {});
    a.destroy();
    check('usable() is false after destroy', !usable(a));
    let threw = false;
    try {
        m.destroy();
    } catch {
        threw = true;
    }
    check('module destroy skips the destroyed object', !threw);
}

// 3. a throwing callback is contained
{
    const m = new Module('test');
    const a = new Actor();
    m.connect(a, 'ping', () => {
        throw new Error('boom (expected in this test)');
    });
    let threw = false;
    try {
        a.emit('ping');
    } catch {
        threw = true;
    }
    check('a throw inside a callback never escapes', !threw);
    m.destroy();
}

// 4. owned actors are destroyed once; timers stop
{
    const m = new Module('test');
    const a = m.own(new Actor());
    let ticks = 0;
    m.timeout(5, () => {
        ticks++;
        return true;
    });
    const loop = new GLib.MainLoop(null, false);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
        m.destroy();
        const after = ticks;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            check('timer stops after destroy', ticks === after && after > 0);
            check('owned actor destroyed', a.destroyed === true);
            loop.quit();
            return GLib.SOURCE_REMOVE;
        });
        return GLib.SOURCE_REMOVE;
    });
    loop.run();
}

// 5. track() is idempotent; destroy twice is harmless
{
    const a = new Actor();
    track(a);
    track(a);
    const m = new Module('test');
    m.destroy();
    m.destroy();
    check('double destroy is harmless', !m.alive);
}

if (failures)
    System.exit(1);
