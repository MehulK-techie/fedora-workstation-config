// Unit test for modules/gaps.js (pure arithmetic): gjs -m tests/js/gaps.test.js
import System from 'system';
import { partRect, setGaps, getGaps } from '../../extensions/mk-shell-engine@mehulk/modules/gaps.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}

const area = {x: 100, y: 50, width: 1000, height: 600};
setGaps(8, 10);
check('defaults are 8 inner / 10 outer', getGaps().inner === 8 && getGaps().outer === 10);

const whole = partRect(area, [0, 0, 1, 1]);
check('one tile keeps the outer gap on every side',
    whole.x === 110 && whole.y === 60 && whole.width === 980 && whole.height === 580);

const left = partRect(area, [0, 0, 0.5, 1]), right = partRect(area, [0.5, 0, 0.5, 1]);
check('two halves are exactly inner apart', right.x - (left.x + left.width) === 8);
check('left starts at the outer gap, right ends at it', left.x === 110 && right.x + right.width === 1090);

const q = [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]].map(([x, y]) => partRect(area, [x, y, 0.5, 0.5]));
check('a 2x2 grid: gaps between rows equal inner', q[2].y - (q[0].y + q[0].height) === 8);

setGaps(0, 0);
const flat = partRect(area, [0, 0, 1, 1]);
check('zero gaps fill the work area', flat.x === 100 && flat.width === 1000 && flat.height === 600);

setGaps(NaN, 500);
check('bad values fall back or clamp', getGaps().inner === 8 && getGaps().outer === 64);

if (failures > 0)
    System.exit(1);
