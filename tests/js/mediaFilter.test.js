// Unit test for modules/mediaFilter.js: gjs -m tests/js/mediaFilter.test.js
import System from 'system';
import { isRealMedia } from '../../extensions/mk-shell-engine@mehulk/modules/mediaFilter.js';

let failures = 0;
function check(what, ok) {
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok)
        failures++;
}
const ff = {busName: 'org.mpris.MediaPlayer2.firefox.instance1', lengthUs: 240e6, volume: 1, steadyMs: 6000};
check('a real browser video counts', isRealMedia(ff));
check('a 12 s reel does not', !isRealMedia({...ff, lengthUs: 12e6}));
check('a muted preview does not', !isRealMedia({...ff, volume: 0}));
check('a clip that just started does not (yet)', !isRealMedia({...ff, steadyMs: 500}));
check('a live stream (unknown length) counts once steady', isRealMedia({...ff, lengthUs: 0}));
check('Spotify always counts', isRealMedia({busName: 'org.mpris.MediaPlayer2.spotify', lengthUs: 10e6, volume: 0, steadyMs: 0}));
check('Chromium and Zen are browsers too', !isRealMedia({...ff, busName: 'org.mpris.MediaPlayer2.chromium.instance3', lengthUs: 5e6}) &&
    !isRealMedia({...ff, busName: 'org.mpris.MediaPlayer2.zen.instance9', volume: 0}));
if (failures > 0)
    System.exit(1);
