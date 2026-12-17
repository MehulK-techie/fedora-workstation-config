// MK Shell Engine: the quick-action wheel's arithmetic, kept free of GNOME imports so
// tests/js/wheel.test.js runs it under plain gjs. Sector 0 is straight up, then clockwise.

// The sector (0 .. COUNT-1) the pointer at (x, y) is over, relative to the wheel's centre; null inside
// the dead zone (so a pointer resting in the middle picks nothing).
export function sectorAt(x, y, count, deadZone = 28) {
    if (Math.hypot(x, y) < deadZone)
        return null;
    const angle = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;      // 0 = up, clockwise
    const step = 360 / count;
    return Math.floor(((angle + step / 2) % 360) / step);
}

// Where sector INDEX's centre is on a ring of RADIUS, from the wheel's centre.
export function sectorCentre(index, count, radius) {
    const a = (index * 360 / count) * Math.PI / 180;
    return [Math.round(Math.sin(a) * radius), Math.round(-Math.cos(a) * radius)];
}

// The angle (degrees) to turn the needle to for sector INDEX, going the short way round from CURRENT
// (which may be any real number: rotation keeps accumulating, so it never spins the long way).
export function needleAngle(current, index, count) {
    const target = index * 360 / count;
    let delta = ((target - current) % 360 + 540) % 360 - 180;
    return current + delta;
}

// Sector after STEP (+1 clockwise, -1 anticlockwise) from INDEX, wrapping.
export function stepSector(index, step, count) {
    return ((index ?? (step > 0 ? -1 : 0)) + step + count) % count;
}

// Drops events that come closer together than MS (key repeat, a spammed wheel): the first gets
// through, the rest wait for the gap. `now` is injectable for tests.
export function throttle(ms, now = () => Date.now()) {
    let last = -Infinity;
    return () => {
        const t = now();
        if (t - last < ms)
            return false;
        last = t;
        return true;
    };
}
