// MK Shell Engine: what 3 and 4 fingers on the touchpad do, as plain data and sums (no GNOME imports, so
// tests/js/gestures.test.js runs it under plain gjs). gestures.js acts on it; MK Settings shows the same
// lists (lib/mkworkstation/gestures.py), and tests/test_gestures.py keeps the two alike.

// [direction, name]: four swipes, and two fingers' worth of pinching with 3 or 4
export const DIRECTIONS = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['in', 'Pinch'], ['out', 'Spread']];
export const FINGERS = [3, 4];
export const OPPOSITE = {up: 'down', down: 'up', left: 'right', right: 'left', in: 'out', out: 'in'};
export const key = (fingers, direction) => `gesture-${fingers}-${direction}`;

// [id, name, how]: once (as the swipe is long enough), step (again and again as the fingers go on),
// switch (the window switcher follows the fingers)
export const ACTIONS = [
    ['nothing', 'Nothing', 'none'],
    ['overview', 'Overview', 'once'],
    ['appGrid', 'App grid', 'once'],
    ['showDesktop', 'Show desktop', 'once'],
    ['workspaceLeft', 'Desktop on the left', 'once'],
    ['workspaceRight', 'Desktop on the right', 'once'],
    ['windowSwitch', 'Switch windows (Alt+Tab)', 'switch'],
    ['island', 'Dynamic Island', 'once'],
    ['maximize', 'Maximize or restore', 'once'],
    ['minimize', 'Minimize', 'once'],
    ['close', 'Close window', 'once'],
    ['back', 'Back (browser, files)', 'once'],
    ['forward', 'Forward (browser, files)', 'once'],
    ['playPause', 'Play or pause', 'once'],
    ['volumeUp', 'Volume up', 'step'],
    ['volumeDown', 'Volume down', 'step'],
    ['brightnessUp', 'Brightness up', 'step'],
    ['brightnessDown', 'Brightness down', 'step'],
    ['clipboard', 'Clipboard (Super+V)', 'once'],
];
const KNOWN = new Map(ACTIONS.map(a => [a[0], a]));

// Your own: 'keys:<Control><Alt>t', or 'command:<name>|<command line>' as in the island
export const KEYS = 'keys:', COMMAND = 'command:';

export function kind(action) {
    if (action.startsWith(KEYS) || action.startsWith(COMMAND))
        return 'once';
    return KNOWN.get(action)?.[2] ?? 'none';
}

export function describe(action) {
    if (action.startsWith(KEYS))
        return action.slice(KEYS.length).replace(/<(\w+)>/g, (_m, k) => `${{Control: 'Ctrl', Primary: 'Ctrl'}[k] ?? k}+`);
    if (action.startsWith(COMMAND))
        return action.slice(COMMAND.length).split('|')[0].trim() || 'Your command';
    return KNOWN.get(action)?.[1] ?? 'Nothing';
}

const preset = (three, four) => Object.fromEntries([[3, three], [4, four]].flatMap(([n, list]) =>
    DIRECTIONS.map(([d], i) => [key(n, d), list[i]])));

//                                   up          down           left             right             pinch         spread
export const PRESETS = {
    mk: preset(['overview', 'showDesktop', 'windowSwitch', 'windowSwitch', 'volumeDown', 'volumeUp'],
        ['maximize', 'minimize', 'workspaceRight', 'workspaceLeft', 'showDesktop', 'showDesktop']),
    windows: preset(['overview', 'showDesktop', 'windowSwitch', 'windowSwitch', 'nothing', 'nothing'],
        ['overview', 'showDesktop', 'workspaceRight', 'workspaceLeft', 'nothing', 'nothing']),
    mac: preset(['overview', 'showDesktop', 'workspaceRight', 'workspaceLeft', 'nothing', 'nothing'],
        ['overview', 'showDesktop', 'workspaceRight', 'workspaceLeft', 'appGrid', 'showDesktop']),
};

// The direction whose action a swipe takes: the fingers' own, or the other one with "natural" off for it
export function wanted(direction, natural) {
    const on = direction === 'up' || direction === 'down' ? natural.vertical
        : direction === 'left' || direction === 'right' ? natural.horizontal : true;
    return on ? direction : OPPOSITE[direction];
}

// Is this swipe one GNOME already does itself, with the desktop following the fingers? Then it's left to
// GNOME: nothing we could do is smoother. ACTION(direction): what's set for it; NATURAL_SCROLL: the
// touchpad's setting, which GNOME's own swipes follow.
export function isNative(direction, action, naturalScroll) {
    const forth = naturalScroll ? ['up', 'left'] : ['down', 'right'];
    if (direction === 'up' || direction === 'down')
        return direction === forth[0] && action(direction) === 'overview';
    if (direction === 'left' || direction === 'right')
        return action(forth[1]) === 'workspaceRight' && action(OPPOSITE[forth[1]]) === 'workspaceLeft';
    return false;
}

export const START = 16;             // px before a direction is read: GNOME's own number, so a swipe left to it starts on time
const ONCE = 60, STEP = 26, WINDOW = 70;       // px of travel at sensitivity 1
const PINCH = 200;                   // px a doubled spread counts as

// One gesture, from the first movement to the fingers' lift. Sums only: move() and end() say what happened.
export class Travel {
    constructor(sensitivity = 1) {
        this._scale = Math.min(2, Math.max(0.5, sensitivity || 1));
        this._x = this._y = 0;
        this.direction = null;
    }

    // the direction, the moment it's clear (once)
    swipe(dx, dy) {
        this._x += dx;
        this._y += dy;
        if (this.direction)
            return null;
        if (Math.hypot(this._x, this._y) < START)
            return null;
        this.direction = Math.abs(this._x) > Math.abs(this._y) ? (this._x > 0 ? 'right' : 'left') : (this._y > 0 ? 'down' : 'up');
        return this.direction;
    }

    // SCALE: how far apart the fingers are, against where they began (1)
    pinch(scale) {
        this._y = 0;
        this._x = Math.log2(Math.max(0.05, scale)) * PINCH;
        if (this.direction || Math.abs(this._x) < START)
            return null;
        this.direction = this._x > 0 ? 'out' : 'in';
        return this.direction;
    }

    // px gone in the gesture's own direction (negative: back past the start)
    get distance() {
        switch (this.direction) {
        case 'up': return -this._y;
        case 'down': return this._y;
        case 'left': case 'in': return -this._x;
        case 'right': case 'out': return this._x;
        default: return 0;
        }
    }

    get far() {
        return this.distance * this._scale >= ONCE;
    }

    // (lifted a little early, but clearly meant)
    get nearly() {
        return this.distance * this._scale >= ONCE / 2;
    }

    // notches of volume or brightness, and windows gone past, since the gesture began
    get steps() {
        return Math.trunc(this.distance * this._scale / STEP);
    }

    get windows() {
        return Math.trunc(this.distance * this._scale / WINDOW);
    }
}

// '<Control><Alt>t' -> {modifiers: ['Control', 'Alt'], key: 't'}; null when it's not a shortcut
export function shortcut(text) {
    const m = /^((?:<\w+>)*)([\w]+)$/.exec(text.trim());
    if (!m)
        return null;
    const names = {control: 'Control', ctrl: 'Control', primary: 'Control', alt: 'Alt', shift: 'Shift', super: 'Super', meta: 'Meta'};
    const modifiers = [...m[1].matchAll(/<(\w+)>/g)].map(x => names[x[1].toLowerCase()]);
    return modifiers.includes(undefined) ? null : {modifiers, key: m[2]};
}

// For the shortcuts list: [what, 'fingers and arrow'], a direction and its opposite on one line when they belong together
export function summary(action) {
    const arrows = {up: '↑', down: '↓', left: '←', right: '→', in: 'pinch', out: 'spread'};
    const out = [];
    for (const n of FINGERS) {
        for (const [one, two] of [['up', 'down'], ['left', 'right'], ['in', 'out']]) {
            const [a, b] = [action(n, one), action(n, two)];
            const say = (what, ...d) => out.push([what, `${n} fingers ${d.map(x => arrows[x]).join(' ')}`]);
            if (a === b && a !== 'nothing')
                say(describe(a), one, two);
            else if (new Set([a, b, 'workspaceLeft', 'workspaceRight']).size === 2)
                say('Next or previous desktop', one, two);
            else
                for (const [d, x] of [[one, a], [two, b]])
                    if (x !== 'nothing')
                        say(describe(x), d);
        }
    }
    return out;
}
