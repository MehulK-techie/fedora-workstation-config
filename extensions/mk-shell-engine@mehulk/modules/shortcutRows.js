// MK Shell Engine: the text side of the shortcuts list (shortcutsHud.js): pure, tested by
// tests/js/shortcuts.test.js.

// The list's tabs, [id, name], and what each is made of
export const TABS = [['essentials', 'Essentials'], ['island', 'Island & Media'], ['windows', 'Windows & Workspaces'],
    ['shots', 'Screenshots & Clipboard'], ['apps', 'Apps'], ['all', 'All']];
export const SECTIONS = {
    island: ['Island and media', 'On the capsule', 'In the open island'],
    windows: ['Windows', 'Workspaces', 'Touchpad'],
    shots: ['Screenshots and clipboard', 'In the open clipboard'],
    apps: ['Apps', 'System', 'Wallpaper'],
    gnome: ['More from GNOME'],          // (what MK has no name for: under All, and when you search)
};

// What most days need, and all that Super+/ shows at first: [id, a short name, icon]. The Shortcuts window has
// the same list (lib/mkworkstation/__init__.py ESSENTIALS; tests/test_shortcuts.py compares them).
export const ESSENTIALS = [
    ['org.gnome.shell.extensions.mk-shell-engine command-palette', 'Command palette', 'system-run-symbolic'],
    ['org.gnome.shell.keybindings toggle-overview', 'Overview and search', 'system-search-symbolic'],
    ['org.gnome.shell.extensions.mk-shell-engine control-card', 'Dynamic Island', 'audio-volume-high-symbolic'],
    ['org.gnome.shell.extensions.mk-indicator clipboard-history', 'Clipboard', 'edit-paste-symbolic'],
    ['org.gnome.shell.keybindings show-screenshot-ui', 'Picture of an area', 'applets-screenshooter-symbolic'],
    ['org.gnome.desktop.wm.keybindings switch-windows', 'Switch windows', 'focus-windows-symbolic'],
    ['org.gnome.desktop.wm.keybindings close', 'Close window', 'window-close-symbolic'],
    ['org.gnome.shell.extensions.mk-shell-engine snap-layouts', 'Snap layouts', 'view-grid-symbolic'],
    ['org.gnome.desktop.wm.keybindings show-desktop', 'Show desktop', 'user-desktop-symbolic'],
    ['org.gnome.desktop.wm.keybindings switch-to-workspace-1', 'Go to a workspace', 'view-paged-symbolic'],
    ['org.gnome.settings-daemon.plugins.media-keys home', 'Files', 'folder-symbolic'],
    ['custom:browser', 'Web browser', 'web-browser-symbolic'],
    ['custom:terminal', 'Terminal', 'utilities-terminal-symbolic'],
    ['custom:mknotes', 'MK Notes', 'document-edit-symbolic'],
    ['org.gnome.settings-daemon.plugins.media-keys screensaver', 'Lock the screen', 'system-lock-screen-symbolic'],
];

const NAMES = {slash: '/', question: '?', period: '.', comma: ',', grave: '`', above_tab: '`', backspace: 'Backspace',
    return: 'Enter', escape: 'Esc', page_up: 'PgUp', page_down: 'PgDn', space: 'Space', left: '←', right: '→', up: '↑', down: '↓',
    minus: '-', equal: '=', plus: '+', print: 'Print', delete: 'Delete', tab: 'Tab'};
const MODS = {control: 'Ctrl', primary: 'Ctrl', ctrl: 'Ctrl', ctl: 'Ctrl', mod4: 'Super', super: 'Super', mod1: 'Alt',
    alt: 'Alt', shift: 'Shift', shft: 'Shift'};
const ORDER = ['Super', 'Ctrl', 'Alt', 'Shift'];

function parts(accel) {
    const mods = new Set((accel.match(/<(\w+)>/g) ?? []).map(m => MODS[m.slice(1, -1).toLowerCase()] ?? m.slice(1, -1)));
    return [ORDER.filter(m => mods.has(m)), accel.replace(/<\w+>/g, '')];
}

// '<Super><Shift>w' -> 'Super Shift W'
export function shown(accel) {
    const [mods, key] = parts(accel);
    const name = NAMES[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key.replace(/^KP_/, 'Keypad '));
    return [...mods, name].join(' ');
}

// the same for every spelling of one key press; '' for no key
export function same(accel) {
    if (!accel || accel === 'disabled')
        return '';
    const [mods, key] = parts(accel);
    const low = key.toLowerCase();
    return key ? [...mods, low === 'above_tab' ? 'grave' : low].join('+') : '';
}

// config/shortcuts.conf (and your own file over it): 'schema key' or 'custom:id' -> {group, label, order}
export function catalogue(...texts) {
    const found = new Map();
    for (const line of texts.join('\n').split('\n')) {
        if (!line.trim() || line.trim().startsWith('#'))
            continue;
        const cells = line.split('|').map(c => c.trim());
        if (cells.length < 4)
            continue;
        const [group, label] = cells, target = cells.slice(2, -1).join('|').split(/\s+/);
        const ids = target[0].startsWith('custom:') ? [target[0]]
            : target.at(-1).split('|').map(key => `${target.at(-2)} ${key}`);
        for (const id of ids) {
            const old = found.get(id);
            found.set(id, {group: group || old?.group || '', label: label || old?.label || '', order: old?.order ?? found.size});
        }
    }
    return found;
}

// 'Pick an area (taken as you let go)' -> 'Pick an area'
// 'Dynamic Island: dial, player, quick actions' -> 'Dynamic Island'
export const brief = label => label.replace(/ \([^)]*\)$/, '').replace(/^([^:]+): [^,]*,.*$/, '$1');

// [tab, section] of an action
export function placeOf(id, group = '') {
    if (!group && /^org\.gnome\.(desktop|mutter|settings-daemon|shell\.keybindings)/.test(id))
        return ['gnome', 'More from GNOME'];
    if (/wallpaper/.test(id))
        return ['apps', 'Wallpaper'];
    if (/screenshot|clipboard|text-extractor|color-picker|custom:ocr/.test(id) || group === 'Screenshots')
        return ['shots', 'Screenshots and clipboard'];
    if (/control-card|island-|media-|volume|brightness|mic-|radial|message-tray|quick-settings/.test(id.replace(/^.*media-keys /, '')) || group === 'Media')
        return ['island', 'Island and media'];
    if (group === 'Workspaces' || /workspace/.test(id))
        return ['windows', 'Workspaces'];
    if (group === 'Windows')
        return ['windows', 'Windows'];
    return ['apps', group === 'System' || !group ? 'System' : 'Apps'];
}

const ICONS = [[/lock|screensaver/i, 'system-lock-screen'], [/clipboard/i, 'edit-paste'], [/ocr|extract/i, 'insert-text'], [/screenshot/i, 'applets-screenshooter'],
    [/wallpaper/i, 'preferences-desktop-wallpaper'], [/terminal/i, 'utilities-terminal'], [/browser/i, 'web-browser'], [/notes|scratch/i, 'document-edit'],
    [/camera/i, 'camera-photo'], [/emoji/i, 'face-smile'], [/ home$/, 'folder'], [/shut|power|reboot|sleep/i, 'system-shutdown'],
    [/control-center/, 'preferences-system'], [/input-source|shortcuts|:hud/i, 'input-keyboard'], [/tray|notification/i, 'preferences-system-notifications'],
    [/timer|exam|focus$/i, 'alarm'], [/palette|run-dialog/i, 'system-run'], [/media|player/i, 'media-playback-start']];
const PLACES = {'Island and media': 'audio-volume-high', 'On the capsule': 'audio-volume-high', 'In the open island': 'audio-volume-high', 'Windows': 'focus-windows',
    'Workspaces': 'view-paged', 'Touchpad': 'input-touchpad', 'Screenshots and clipboard': 'edit-paste', 'In the open clipboard': 'edit-paste',
    'Apps': 'view-app-grid', 'System': 'emblem-system', 'Wallpaper': 'preferences-desktop-wallpaper'};

export function iconOf(id, section) {
    return `${ICONS.find(([test]) => id && test.test(id))?.[1] ?? PLACES[section] ?? 'input-keyboard'}-symbolic`;
}

// 'Super Shift W' -> its keys one by one; anything else ('3 fingers ← →') stays whole
export function caps(key) {
    const words = key.split(' ');
    return words.length > 1 && words.slice(0, -1).every(w => ORDER.includes(w)) ? words : [key];
}

// Keys held by two different actions. Tiling Assistant takes GNOME's own tiling keys while it runs (by design),
// and *-static keys repeat the hardware ones. bindings: [{id, label, keys}] -> Map(same(key) -> [labels])
export function clashes(bindings) {
    const held = new Map();
    for (const b of bindings) {
        if (/-static$/.test(b.id))
            continue;
        for (const key of new Set(b.keys.map(same).filter(Boolean)))
            held.set(key, [...held.get(key) ?? [], b]);
    }
    return new Map([...held].filter(([, owners]) => owners.length > 1 && !owners.some(b => b.id.includes('tiling-assistant')))
        .map(([key, owners]) => [key, owners.map(b => b.label)]));
}

// 'Go to workspace 1' Super 1 ... 'Go to workspace 5' Super 5 -> 'Go to workspace 1–5' Super 1–5
export function fold(rows) {
    const out = [];
    for (const row of rows) {
        const m = row.label.match(/^(.*) (\d)$/), last = out.at(-1);
        const stem = m && row.keys[0]?.endsWith(m[2]) ? row.keys[0].slice(0, -1) : null;
        if (stem !== null && last?.stem === stem && last.name === m[1] && last.to === Number(m[2]) - 1 && !row.clash && !last.clash) {
            last.to++;
            last.label = `${m[1]} ${last.from}–${last.to}`;
            last.keys = [`${stem}${last.from}–${last.to}`];
        } else {
            out.push(stem === null ? {...row} : {...row, stem, name: m[1], from: Number(m[2]), to: Number(m[2])});
        }
    }
    return out;
}
