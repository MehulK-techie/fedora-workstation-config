// Unit test for extensions/mk-shell-engine@mehulk/modules/geometry.js (and mk-indicator's copy)
// under plain gjs (no GNOME Shell):
//   gjs -m tests/js/geometry.test.js        (scripts/verify.sh runs it when gjs is installed)
// It pins the fix for the Overview journal flood ("clutter_actor_get_transformed_extents: code
// should not be reached"): no transform is read from an actor that is unmapped, off the stage or
// never allocated, and a blur never runs on such an actor.
import GLib from 'gi://GLib';
import System from 'system';
import { allocated, extents, gateEffect, onStage, rect, shown } from
    '../../extensions/mk-shell-engine@mehulk/modules/geometry.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}

const STAGE = {name: 'stage'};
globalThis.global = {stage: STAGE};

const UNALLOCATED = {x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity};

// A stand-in for a ClutterActor: counts every transform read, so a test can prove none happened.
class FakeActor {
    constructor({mapped = true, stage = STAGE, box = {x1: 0, y1: 0, x2: 40, y2: 20}, at = [10, 5]} = {}) {
        this.mapped = mapped;
        this._stage = stage;
        this._box = box;
        this._at = at;
        this.reads = 0;
        this._handlers = new Map();
        this._next = 1;
    }

    get_stage() {
        return this._stage;
    }

    get_allocation_box() {
        return this._box;
    }

    get_transformed_extents() {
        this.reads++;
        return {origin: {x: this._at[0], y: this._at[1]},
            size: {width: this._box.x2 - this._box.x1, height: this._box.y2 - this._box.y1}};
    }

    get_transformed_position() {
        this.reads++;
        return this._at;
    }

    get_transformed_size() {
        this.reads++;
        return [this._box.x2 - this._box.x1, this._box.y2 - this._box.y1];
    }

    connect(signal, fn) {
        const id = this._next++;
        this._handlers.set(id, [signal, fn]);
        return id;
    }

    disconnect(id) {
        this._handlers.delete(id);
    }

    setMapped(on) {
        this.mapped = on;
        for (const [signal, fn] of [...this._handlers.values()]) {
            if (signal === 'notify::mapped')
                fn();
        }
    }
}

// 1. a mapped actor that has never been allocated: no transform is read (this is the flood)
{
    const a = new FakeActor({box: UNALLOCATED});
    check('unallocated: allocated() is false', !allocated(a));
    check('unallocated: extents() is null', extents(a) === null);
    check('unallocated: rect() is null', rect(a) === null);
    check('unallocated: get_transformed_* never called', a.reads === 0);
}

// 2. unmapped (hidden, or a parent hidden, as the Overview does)
{
    const a = new FakeActor({mapped: false});
    check('unmapped: extents() is null', extents(a) === null);
    check('unmapped: rect() is null', rect(a) === null);
    check('unmapped: get_transformed_* never called', a.reads === 0);
}

// 3. not on global.stage (no stage at all, or another one)
{
    const loose = new FakeActor({stage: null});
    const other = new FakeActor({stage: {name: 'other'}});
    check('no stage: not shown', !shown(loose) && extents(loose) === null && loose.reads === 0);
    check('another stage: not shown', !shown(other) && extents(other) === null && other.reads === 0);
}

// 4. a disposed actor (its methods throw) reads as not on the stage, never throws
{
    const gone = new FakeActor();
    gone.get_stage = () => {
        throw new Error('already disposed');
    };
    let threw = false;
    try {
        check('disposed: onStage() is false', !onStage(gone));
        check('disposed: extents() is null', extents(gone) === null);
    } catch {
        threw = true;
    }
    check('disposed: nothing throws', !threw);
    check('null actor: extents() is null', extents(null) === null && rect(undefined) === null);
}

// 5. a laid-out actor on the stage reads normally
{
    const a = new FakeActor();
    const e = extents(a), r = rect(a);
    check('on stage: extents() is its box', e && e.x === 10 && e.y === 5 && e.width === 40 && e.height === 20);
    check('on stage: rect() is its box', r && r.x === 10 && r.y === 5 && r.width === 40 && r.height === 20);
}

// 6. a non-finite answer is reported as "can't be read"
{
    const a = new FakeActor({at: [NaN, 0]});
    check('NaN position: extents() is null', extents(a) === null);
    check('NaN position: rect() is null', rect(a) === null);
}

// 7. a blur is off while its actor is unmapped, on once mapped, off again when unmapped
{
    const a = new FakeActor({mapped: false});
    const effect = {enabled: true};
    let want = true;
    const g = gateEffect(a, effect, () => want);
    check('gate: off while unmapped', effect.enabled === false);
    a.setMapped(true);
    check('gate: on once mapped on the stage', effect.enabled === true);
    want = false;
    g.sync();
    check('gate: off while want() is false', effect.enabled === false);
    want = true;
    g.sync();
    a.setMapped(false);
    check('gate: off again when unmapped (the Overview hides it)', effect.enabled === false);
    g.release();
    check('gate: release() disconnects', a._handlers.size === 0);
    a.setMapped(true);
    check('gate: released gate no longer follows the actor', effect.enabled === false);
    g.release();
    check('gate: release() twice is harmless', true);
}

// 8. a blur on an actor mapped on another stage stays off
{
    const a = new FakeActor({stage: {name: 'other'}});
    const effect = {enabled: true};
    gateEffect(a, effect);
    check('gate: off on an actor off global.stage', effect.enabled === false);
}

// 9. the source rules: outside geometry.js, no extension reads a transform directly, and every
//    Shell.BlurEffect is gated; mk-indicator's copy of geometry.js matches the engine's
const root = GLib.build_filenamev([GLib.path_get_dirname(System.programPath ?? '.'), '..', '..']);
const repo = GLib.file_test(GLib.build_filenamev([root, 'extensions']), GLib.FileTest.IS_DIR)
    ? root : GLib.get_current_dir();
const read = path => new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([repo, path]))[1]);
const OURS = ['extensions/mk-shell-engine@mehulk', 'extensions/mk-indicator@mehulk'];
const files = [];
for (const dir of OURS) {
    for (const sub of ['', 'modules']) {
        const path = GLib.build_filenamev([repo, dir, sub]);
        if (!GLib.file_test(path, GLib.FileTest.IS_DIR))
            continue;
        const d = GLib.Dir.open(path, 0);
        let name;
        while ((name = d.read_name()) !== null) {
            if (name.endsWith('.js'))
                files.push(sub ? `${dir}/${sub}/${name}` : `${dir}/${name}`);
        }
        d.close();
    }
}
check(`found the extensions' sources (${files.length} files)`, files.length > 20);
const code = text => text.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
const direct = files.filter(f => !f.endsWith('/geometry.js') && /\.get_transformed_(extents|position|size)\(/.test(code(read(f))));
check(`no direct get_transformed_* outside geometry.js${direct.length ? `: ${direct.join(', ')}` : ''}`, direct.length === 0);
const ungated = files.filter(f => {
    const text = code(read(f));
    return /new Shell\.BlurEffect\(/.test(text) && !/gateEffect\(|\bgate\(/.test(text);
});
check(`every Shell.BlurEffect is gated${ungated.length ? `: ${ungated.join(', ')}` : ''}`, ungated.length === 0);
const body = path => read(path).slice(read(path).indexOf('// the stage everything must be on'));
check('mk-indicator geometry.js matches the engine\'s',
    body('extensions/mk-indicator@mehulk/geometry.js') === body('extensions/mk-shell-engine@mehulk/modules/geometry.js'));

print(failures ? `${failures} FAILED` : 'all passed');
System.exit(failures ? 1 : 0);
