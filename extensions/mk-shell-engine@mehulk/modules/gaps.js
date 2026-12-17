// MK Shell Engine: window gaps, Hyprland-style. OUTER is the margin between a tile and the edge of the
// work area, INNER the space between two neighbouring tiles. Pure arithmetic (no GNOME imports), so
// tests/js/gaps.test.js runs it under plain gjs. Gaps are for tiled windows only: a maximized or
// full-screen window never goes through here and always fills its monitor.
export const DEFAULT_GAPS = {inner: 8, outer: 10};

let gaps = {...DEFAULT_GAPS};

export function setGaps(inner, outer) {
    const n = (v, d) => Number.isFinite(v) ? Math.max(0, Math.min(64, Math.round(v))) : d;
    gaps = {inner: n(inner, DEFAULT_GAPS.inner), outer: n(outer, DEFAULT_GAPS.outer)};
}

export function getGaps() {
    return {...gaps};
}

// Where part [px, py, pw, ph] (fractions of the work area, 0 to 1) of AREA is, in pixels.
// A side that touches the work area's edge gets OUTER, a side shared with a neighbour INNER / 2,
// so two neighbours are exactly INNER apart and no pixel is lost to rounding.
export function partRect(area, [px, py, pw, ph], g = gaps) {
    const eps = 1e-6;
    const edge = (lo, hi, start, size) => {
        const a = start + lo * size, b = start + hi * size;
        const left = lo <= eps ? g.outer : g.inner / 2;
        const right = hi >= 1 - eps ? g.outer : g.inner / 2;
        return [Math.round(a + left), Math.round(b - right)];
    };
    const [x0, x1] = edge(px, px + pw, area.x, area.width);
    const [y0, y1] = edge(py, py + ph, area.y, area.height);
    return {x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0)};
}
