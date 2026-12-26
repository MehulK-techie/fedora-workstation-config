// MK Shell Engine: the opened island's quick actions, as plain data (no GNOME imports, so
// tests/js/island.test.js runs it under plain gjs). What each one does is in quickActions.js; MK Settings
// (lib/mkworkstation/island_page.py) shows the same list, and tests/test_island_actions.py keeps the two alike.
export const SLOTS = 6, COLUMNS = 2;

// [id, name on the button, icon, what it does (MK Settings)]
export const ACTIONS = [
    ['snip', 'Snip', 'applets-screenshooter-symbolic', 'Pick an area of the screen'],
    ['ocr', 'Copy Text', 'insert-text-symbolic', 'Copy the words out of anything on the screen (OCR)'],
    ['windowShot', 'Window', 'focus-windows-symbolic', 'A picture of the window you were in'],
    ['clipboard', 'Clipboard', 'edit-paste-symbolic', 'Everything you copied (Super+V)'],
    ['note', 'Quick Note', 'document-edit-symbolic', 'A line for MK Notes, without opening it'],
    ['shuffle', 'Shuffle', 'media-playlist-shuffle-symbolic', 'Another wallpaper'],
    ['deepFocus', 'Focus', 'weather-clear-night-symbolic', 'Deep Focus: quiet, dock away, a 50-minute session'],
    ['exam', 'Exam', 'dialog-password-symbolic', 'Exam mode: no notifications, media paused, quiet power'],
    ['quiet', 'Quiet', 'notifications-disabled-symbolic', 'Do Not Disturb'],
    ['caffeine', 'Caffeine', 'my-caffeine-on-symbolic', 'Keep the screen awake'],
    ['nightLight', 'Night Light', 'night-light-symbolic', 'Warmer colours'],
    ['mic', 'Mute Mic', 'microphone-sensitivity-muted-symbolic', 'Switch the microphone off'],
    ['lock', 'Lock', 'system-lock-screen-symbolic', 'Lock the screen'],
    ['monitor', 'Monitor', 'power-profile-performance-symbolic', 'What the computer is busy with'],
    ['shortcuts', 'Shortcuts', 'input-keyboard-symbolic', 'Every key that works now (Super+/)'],
];
const KNOWN = new Map(ACTIONS.map(a => [a[0], a]));

// An action of your own: 'command:<name>|<command line>'
export const COMMAND = 'command:';

export function command(id) {
    if (!id.startsWith(COMMAND))
        return null;
    const at = id.indexOf('|'), line = at < 0 ? '' : id.slice(at + 1).trim();
    return line ? {name: id.slice(COMMAND.length, at).trim() || line.split(/\s+/)[0], line} : null;
}

export const known = id => KNOWN.has(id) || command(id) !== null;

// {id, name, icon} of an action, or null for one this version doesn't have
export function describe(id) {
    const own = command(id);
    if (own)
        return {id, name: own.name, icon: 'utilities-terminal-symbolic', line: own.line};
    const [, name, icon] = KNOWN.get(id) ?? [];
    return name ? {id, name, icon} : null;
}

// The settings' [[name, [ids]], ...] with everything unusable left out: no empty name, no name twice, at most
// SLOTS actions. Never empty.
export function profiles(raw) {
    const seen = new Set(), out = [];
    for (const [name, ids] of raw ?? []) {
        const title = String(name ?? '').trim();
        if (!title || seen.has(title))
            continue;
        seen.add(title);
        out.push({name: title, ids: (ids ?? []).filter(known).slice(0, SLOTS)});
    }
    return out.length ? out : [{name: 'Actions', ids: ['snip', 'shuffle', 'deepFocus', 'quiet', 'caffeine', 'shortcuts']}];
}

export function current(all, name) {
    return Math.max(0, all.findIndex(p => p.name === name));
}

// Where an arrow key goes. ROWS: how many things each row has; AT [row, column]; [dx, dy] the arrow.
// null: over the edge, where nothing is.
export function moved(rows, [row, column], [dx, dy]) {
    if (dx) {
        const next = column + dx;
        return next >= 0 && next < rows[row] ? [row, next] : null;
    }
    for (let r = row + dy; r >= 0 && r < rows.length; r += dy) {
        if (rows[r])
            // (from a wide row to a narrow one and back: about the same place, not the first)
            return [r, rows[row] > 1 ? Math.round(column * (rows[r] - 1) / (rows[row] - 1)) : Math.floor((rows[r] - 1) / 2)];
    }
    return null;
}
