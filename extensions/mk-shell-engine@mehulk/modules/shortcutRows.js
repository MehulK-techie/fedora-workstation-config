// MK Shell Engine: the text side of the shortcuts list (shortcutsHud.js): pure, tested by
// tests/js/shortcuts.test.js.
export const GROUPS = ['Essentials', 'Windows', 'Dial & Media', 'Clipboard & Snip', 'Wallpaper'];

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
export const brief = label => label.replace(/ \([^)]*\)$/, '');

export function groupOf(id, group = '') {
    if (/wallpaper/.test(id))
        return 'Wallpaper';
    if (/screenshot|clipboard|text-extractor|color-picker|custom:ocr/.test(id) || group === 'Screenshots')
        return 'Clipboard & Snip';
    if (/control-card|media-|volume|brightness|mic-|radial/.test(id.replace(/^.*media-keys /, '')) || group === 'Media')
        return 'Dial & Media';
    if (group === 'Windows' || group === 'Workspaces' || (!group && /wm\.keybindings|mutter/.test(id)))
        return 'Windows';
    return 'Essentials';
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
