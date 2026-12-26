// Unit test for modules/gestureRules.js (pure): gjs -m tests/js/gestures.test.js
import System from 'system';
import { ACTIONS, DIRECTIONS, FINGERS, PRESETS, Travel, describe, isNative, key, kind, shortcut, summary, wanted }
    from '../../extensions/mk-shell-engine@mehulk/modules/gestureRules.js';

let failures = 0;
function check(what, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`);
    if (!ok)
        failures++;
}

check('every id once', new Set(ACTIONS.map(a => a[0])).size, ACTIONS.length);
const ids = new Set(ACTIONS.map(a => a[0]));
for (const [name, set] of Object.entries(PRESETS)) {
    check(`${name} sets every gesture`, Object.keys(set).sort(), FINGERS.flatMap(n => DIRECTIONS.map(([d]) => key(n, d))).sort());
    check(`${name} uses actions there are`, Object.values(set).filter(a => !ids.has(a)), []);
}
check('kinds', ['keys:<Control>w', 'command:x|y', 'volumeUp', 'windowSwitch', 'later'].map(kind), ['once', 'once', 'step', 'switch', 'none']);
check('names', [describe('keys:<Control><Alt>t'), describe('command:Build|make'), describe('later')], ['Ctrl+Alt+t', 'Build', 'Nothing']);

const on = {horizontal: true, vertical: true}, off = {horizontal: false, vertical: false};
check('natural', ['up', 'left', 'in'].map(d => wanted(d, on)), ['up', 'left', 'in']);
check('turned round, but not a pinch', ['up', 'left', 'in'].map(d => wanted(d, off)), ['down', 'right', 'in']);

const win = d => PRESETS.windows[key(4, d)], mk = d => PRESETS.mk[key(3, d)];
check('up for the Overview is GNOME\'s own', [isNative('up', win, true), isNative('down', win, true)], [true, false]);
check('desktops left and right too', [isNative('left', win, true), isNative('right', win, true)], [true, true]);
check('windows aren\'t', isNative('left', mk, true), false);
check('without natural scrolling GNOME\'s go the other way', [isNative('up', win, false), isNative('left', win, false)], [false, false]);
check('so with the actions swapped they match again', isNative('left', d => win({left: 'right', right: 'left'}[d] ?? d), false), true);

const t = new Travel(1);
check('too short to tell', t.swipe(6, 2), null);
check('then clear', [t.swipe(12, 3), t.direction], ['right', 'right']);
check('told once', t.swipe(20, 0), null);
check('not far enough yet, but nearly', [t.far, t.nearly], [false, true]);
t.swipe(30, -40);
check('far enough, sideways drift aside', [t.far, t.distance], [true, 68]);
t.swipe(-100, 0);
check('back past the start', [t.distance, t.steps, t.far], [-32, -1, false]);
const quick = new Travel(2), slow = new Travel(0.5);
quick.swipe(0, -30);
slow.swipe(0, -100);
check('sensitivity', [quick.direction, quick.far, slow.far], ['up', true, false]);
const wide = new Travel(1);
check('spread', [wide.pinch(1.02), wide.pinch(1.3), wide.far, wide.steps], [null, 'out', true, 2]);
const tight = new Travel(1);
check('pinch', [tight.pinch(0.7), tight.far], ['in', true]);
check('shortcuts', [shortcut('<Control><Alt>t'), shortcut('F5'), shortcut('<Hyper>t'), shortcut('')],
    [{modifiers: ['Control', 'Alt'], key: 't'}, {modifiers: [], key: 'F5'}, null, null]);
check('the list', summary((n, d) => PRESETS.mk[key(n, d)]), [
    ['Overview', '3 fingers ↑'], ['Show desktop', '3 fingers ↓'], ['Switch windows (Alt+Tab)', '3 fingers ← →'],
    ['Volume down', '3 fingers pinch'], ['Volume up', '3 fingers spread'], ['Maximize or restore', '4 fingers ↑'], ['Minimize', '4 fingers ↓'],
    ['Next or previous desktop', '4 fingers ← →'], ['Show desktop', '4 fingers pinch spread']]);

System.exit(failures ? 1 : 0);
