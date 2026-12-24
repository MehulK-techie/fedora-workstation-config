// Unit test for extensions/mk-shell-engine@mehulk/modules/softBlur.js under plain gjs:
//   gjs -m tests/js/softBlur.test.js        (scripts/verify.sh runs it when gjs is installed)
import System from 'system';
import { cover, softBlur } from '../../extensions/mk-shell-engine@mehulk/modules/softBlur.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}

// RGBA rows with 5 bytes of padding, one flat colour
const W = 24, H = 16, STRIDE = W * 4 + 5;
const flat = new Uint8Array(STRIDE * H).fill(255);
for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++)
        flat.set([200, 100, 40, 255], y * STRIDE + x * 4);
}
const same = softBlur(flat, W, H, 4, STRIDE, 3, 1);
check('tightly packed RGB comes back', same.length === W * H * 3);
check('a flat colour stays itself, edges too', same.every((v, i) => v === [200, 100, 40][i % 3]));
check('brightness darkens it', softBlur(flat, W, H, 4, STRIDE, 3, 0.5).every((v, i) => v === [100, 50, 20][i % 3]));

const dot = new Uint8Array(33 * 33 * 3);
dot.fill(255, (16 * 33 + 16) * 3, (16 * 33 + 17) * 3);
const spread = softBlur(dot, 33, 33, 3, 99, 2);
const at = (x, y) => spread[(y * 33 + x) * 3];
check('a dot spreads', at(16, 16) > 0 && at(16, 16) < 60 && at(18, 16) > 0);
check('evenly on every side', at(13, 16) === at(19, 16) && at(16, 13) === at(13, 16) && at(16, 19) === at(16, 13));
check('and no further than three passes reach', at(16 + 7, 16) === 0);
check('radius 0 changes nothing', softBlur(dot, 33, 33, 3, 99, 0).every((v, i) => v === dot[i]));

const wide = cover(256, 144, 1000, 1000);
check('cover fills a square from a wide picture', wide.height >= 1000 && wide.width > 1700 && wide.x < 0 && wide.y <= 0);
check('cover fills it exactly at the same shape', JSON.stringify(cover(256, 160, 2560, 1600)) === JSON.stringify({x: 0, y: 0, width: 2560, height: 1600}));

if (failures)
    System.exit(1);
