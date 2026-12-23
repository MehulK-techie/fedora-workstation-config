// Unit test for modules/dialMath.js (pure arithmetic): gjs -m tests/js/dial.test.js
import System from 'system';
import { fractionAt, dragged, stepped, nearestStop, pointAt, clock } from '../../extensions/mk-shell-engine@mehulk/modules/dialMath.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}
const near = (a, b) => Math.abs(a - b) < 1e-6;

check('straight up is half', near(fractionAt(0, -10), 0.5));
check('lower left is 0', near(fractionAt(-10, 10), 0));
check('lower right is 1', near(fractionAt(10, 10), 1));
check('in the gap, left of the middle: 0', fractionAt(-1, 10) === 0);
check('in the gap, right of the middle: 1', fractionAt(1, 10) === 1);
check('a point on the ring maps back', [0.1, 0.33, 0.5, 0.9].every(f => near(fractionAt(...pointAt(f, 80)), f)));
check('dragged past 100 % it stays at 100 %', dragged(0.97, 0.02) === 1);
check('dragged below 0 it stays at 0', dragged(0.03, 0.98) === 0);
check('an ordinary drag is taken as it is', dragged(0.4, 0.45) === 0.45);
check('a notch up lands on a whole notch', near(stepped(0.43, 1, 0.05), 0.45));
check('a notch up from a whole one is one notch', near(stepped(0.45, 1, 0.05), 0.5));
check('a notch down lands on a whole notch', near(stepped(0.43, -1, 0.05), 0.4));
check('a notch down from a whole one is one notch', near(stepped(0.45, -1, 0.05), 0.4));
check('never past the ends', stepped(0.98, 1, 0.05) === 1 && stepped(0.02, -1, 0.05) === 0);
check('three stops', nearestStop(0.1, 3) === 0 && nearestStop(0.4, 3) === 1 && nearestStop(0.8, 3) === 2);
check('one stop', nearestStop(0.8, 1) === 0);
check('a time', clock(187_000_000) === '3:07' && clock(null) === '0:00');
if (failures)
    System.exit(1);
