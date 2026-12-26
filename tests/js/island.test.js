// Unit test for modules/islandActions.js (pure): gjs -m tests/js/island.test.js
import System from 'system';
import { ACTIONS, SLOTS, command, current, describe, moved, profiles } from '../../extensions/mk-shell-engine@mehulk/modules/islandActions.js';

let failures = 0;
function check(what, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`);
    if (!ok)
        failures++;
}

check('every id once', new Set(ACTIONS.map(a => a[0])).size, ACTIONS.length);
check('a command of your own', command('command:Build|make -j "all it"'), {name: 'Build', line: 'make -j "all it"'});
check('without a name, its program', command('command:|htop -d 5').name, 'htop');
check('no command line, no action', [command('command:Build|'), command('command:Build'), describe('command:x| ')], [null, null, null]);
check('an unknown action', describe('later'), null);
const all = profiles([['Work', ['snip', 'later', 'ocr']], ['', ['snip']], ['Work', ['lock']], ['Many', ACTIONS.map(a => a[0])]]);
check('only what can be used', all.map(p => [p.name, p.ids.length]), [['Work', 2], ['Many', SLOTS]]);
check('never nothing', [profiles([]).length, profiles(null)[0].ids.length], [1, 6]);
check('the set in use', [current(all, 'Many'), current(all, 'gone')], [1, 0]);
const rows = [1, 3, 1];
check('right in a row', moved(rows, [1, 0], [1, 0]), [1, 1]);
check('over the side', moved(rows, [1, 2], [1, 0]), null);
check('down from one to the middle of three', moved(rows, [0, 0], [0, 1]), [1, 1]);
check('up from the last of three to the only one', moved(rows, [1, 2], [0, -1]), [0, 0]);
check('an empty row is passed over', moved([2, 0, 2], [0, 1], [0, 1]), [2, 1]);
check('over the end', moved([2, 2], [1, 1], [0, 1]), null);

System.exit(failures ? 1 : 0);
