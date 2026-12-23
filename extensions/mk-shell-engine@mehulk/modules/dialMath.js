// MK Shell Engine: the control card's dial, as plain arithmetic (no GNOME imports, so
// tests/js/dial.test.js runs it under plain gjs). The dial is an arc of 270 degrees that starts at
// the lower left (0), goes over the top (0.5) and ends at the lower right (1), like the one on Hyprland.
export const SWEEP = 270, START = 135;           // degrees, clockwise from three o'clock (cairo's way)

const clamp = v => Math.min(1, Math.max(0, v));

// Where the pointer at (X, Y) from the dial's centre points: 0..1. In the gap at the bottom, the nearer end.
export function fractionAt(x, y) {
    const angle = (Math.atan2(y, x) * 180 / Math.PI - START + 720) % 360;
    if (angle <= SWEEP)
        return angle / SWEEP;
    return angle - SWEEP < (360 - SWEEP) / 2 ? 1 : 0;
}

// While dragging: NEXT, unless it jumps over the gap (pushed on past 100 % it stays at 100 %, it doesn't
// fall to 0, and the other way round).
export function dragged(current, next) {
    if (Math.abs(next - current) > 0.6)
        return current > 0.5 ? 1 : 0;
    return next;
}

// CURRENT moved by STEPS notches of SIZE, on whole notches (43 % and one up at 5 % is 45 %)
export function stepped(current, steps, size) {
    const at = current / size;
    const from = steps > 0 ? Math.floor(at + 1e-6) : Math.ceil(at - 1e-6);
    return clamp((from + steps) * size);
}

// the stop nearest to FRACTION when the dial has only COUNT positions (the power modes)
export function nearestStop(fraction, count) {
    return count > 1 ? Math.round(clamp(fraction) * (count - 1)) : 0;
}

// the point at FRACTION on a ring of RADIUS, from the centre
export function pointAt(fraction, radius) {
    const a = (START + clamp(fraction) * SWEEP) * Math.PI / 180;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
}

// seconds as 3:07 (a song's position)
export function clock(us) {
    const s = Math.max(0, Math.floor((us || 0) / 1e6));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
