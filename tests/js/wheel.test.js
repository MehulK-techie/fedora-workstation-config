// Unit test for modules/wheelMath.js (pure arithmetic): gjs -m tests/js/wheel.test.js
import System from 'system';
import { sectorAt, sectorCentre, needleAngle, stepSector, throttle } from '../../extensions/mk-shell-engine@mehulk/modules/wheelMath.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}

check('straight up is sector 0', sectorAt(0, -100, 8) === 0);
check('right is sector 2', sectorAt(100, 0, 8) === 2);
check('down is sector 4', sectorAt(0, 100, 8) === 4);
check('left is sector 6', sectorAt(-100, 0, 8) === 6);
check('just left of up wraps to sector 0', sectorAt(-10, -100, 8) === 0);
check('the dead zone picks nothing', sectorAt(5, 5, 8) === null);
const [x, y] = sectorCentre(2, 8, 100);
check('sector 2 sits on the right of the ring', x === 100 && y === 0);
check('every sector centre maps back to its sector',
    [0, 1, 2, 3, 4, 5, 6, 7].every(i => sectorAt(...sectorCentre(i, 8, 100), 8) === i));

check('needle turns the short way: 0 -> 7 is -45, not +315', needleAngle(0, 7, 8) === -45);
check('needle keeps accumulating past a turn', needleAngle(-45, 0, 8) === 0);
check('step wraps clockwise', stepSector(7, 1, 8) === 0);
check('step wraps anticlockwise', stepSector(0, -1, 8) === 7);
check('first step with nothing selected: clockwise starts at 0, anticlockwise at 7',
    stepSector(null, 1, 8) === 0 && stepSector(null, -1, 8) === 7);

let t = 0;
const ok = throttle(60, () => t);
check('throttle lets the first event through', ok());
t = 30;
check('and drops a repeat inside the gap', !ok());
t = 61;
check('and lets one after the gap', ok());

if (failures > 0)
    System.exit(1);
