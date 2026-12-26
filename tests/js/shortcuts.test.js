// Unit test for modules/shortcutRows.js (pure): gjs -m tests/js/shortcuts.test.js
import GLib from 'gi://GLib';
import System from 'system';
import { ESSENTIALS, SECTIONS, TABS, brief, caps, shown, same, catalogue, placeOf, clashes, fold } from '../../extensions/mk-shell-engine@mehulk/modules/shortcutRows.js';

let failures = 0;
function check(what, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    print(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`);
    if (!ok)
        failures++;
}

check('a key as people say it', shown('<Shift><Super>w'), 'Super Shift W');
check('names, not X11 names', ['<Super>slash', '<Super><Control>Left'].map(shown), ['Super /', 'Super Ctrl ←']);
check('one key, many spellings', [same('<Control><Super>D'), same('<super><Primary>d')], ['Super+Ctrl+d', 'Super+Ctrl+d']);
check('no key', [same(''), same('disabled')], ['', '']);

const real = new TextDecoder().decode(GLib.file_get_contents('config/shortcuts.conf')[1]);
const names = catalogue(real, '| My lock | org.gnome.settings-daemon.plugins.media-keys screensaver | <Super>l');
check('a label from shortcuts.conf', names.get('org.gnome.shell.keybindings toggle-overview')?.label, 'Search / overview');
check('your own label wins, the group stays', names.get('org.gnome.settings-daemon.plugins.media-keys screensaver'),
    {group: 'System', label: 'My lock', order: names.get('org.gnome.settings-daemon.plugins.media-keys screensaver').order});
check('either of two keys', names.has('org.gnome.settings-daemon.plugins.media-keys power-off'), true);
check('every line lands in a section of a tab', [...names].every(([id, {group}]) => {
    const [tab, section] = placeOf(id, group);
    return SECTIONS[tab]?.includes(section);
}), true);
check('every tab but two has sections', TABS.map(t => t[0]).filter(t => !SECTIONS[t]), ['essentials', 'all']);
check('twelve to fifteen essentials, all in shortcuts.conf', [ESSENTIALS.length >= 12 && ESSENTIALS.length <= 15,
    ESSENTIALS.filter(([id]) => !names.has(id))], [true, []]);
check('places', ['org.gnome.shell.extensions.mk-shell-engine wallpaper-random', 'org.gnome.shell.extensions.mk-indicator clipboard-history',
    'org.gnome.shell.extensions.mk-shell-engine control-card', 'org.gnome.desktop.wm.keybindings close', 'org.gnome.desktop.wm.keybindings switch-to-workspace-1',
    'org.gnome.settings-daemon.plugins.media-keys screensaver', 'custom:browser'].map(id => placeOf(id, names.get(id)?.group).join(': ')),
['apps: Wallpaper', 'shots: Screenshots and clipboard', 'island: Island and media', 'windows: Windows', 'windows: Workspaces', 'apps: System', 'apps: Apps']);
check('keycaps', [caps('Super Shift W'), caps('Print'), caps('3 fingers ← →'), caps('Click the date')],
    [['Super', 'Shift', 'W'], ['Print'], ['3 fingers ← →'], ['Click the date']]);
check('short names', ['Dynamic Island: dial, player, quick actions', 'Pick an area (taken as you let go)', 'MK Notes: quick note'].map(brief),
    ['Dynamic Island', 'Pick an area', 'MK Notes: quick note']);

check('a clash is found', [...clashes([{id: 'a x', label: 'A', keys: ['<Super>i']}, {id: 'b y', label: 'B', keys: ['<super>I', 'F1']}])],
    [['Super+i', ['A', 'B']]]);
check('Tiling Assistant over GNOME\'s tiling is none', clashes([{id: 'org.gnome.shell.extensions.tiling-assistant a', label: 'A', keys: ['<Super>Up']},
    {id: 'org.gnome.desktop.wm.keybindings maximize', label: 'B', keys: ['<Super>Up']}]).size, 0);
check('numbers in one row', fold([1, 2, 3].map(n => ({label: `Go to workspace ${n}`, keys: [`Super ${n}`]}))).map(r => [r.label, r.keys]),
    [['Go to workspace 1–3', ['Super 1–3']]]);
check('others stay', fold([{label: 'Close', keys: ['Super Q']}, {label: 'Files', keys: ['Super E']}]).length, 2);

System.exit(failures ? 1 : 0);
