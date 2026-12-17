// MK Shell Engine: which players the centre capsule's now-playing pill may show. Pure functions (no
// GNOME imports), so tests/js/mediaFilter.test.js runs under plain gjs.
//
// A browser plays muted previews, reels, ads and autoplay clips as you scroll, each one an MPRIS
// player. They must never widen the capsule. A browser's player counts only when it
//   - isn't muted (MPRIS Volume 0),
//   - is not a short clip (a known length under 25 s),
//   - and has been playing the same thing for 4 s.
// A native player (Spotify, a music app) always counts.
export const MIN_LENGTH_US = 25 * 1e6;
export const STEADY_MS = 4000;
const BROWSERS = /firefox|chrom|brave|zen|edge|vivaldi|opera|librewolf|epiphany|webkit/i;

export const isBrowser = busName => BROWSERS.test(busName ?? '');

// info: {busName, lengthUs (0 or undefined: unknown / live), volume (undefined: unknown), steadyMs}
export function isRealMedia({busName, lengthUs, volume, steadyMs}) {
    if (!isBrowser(busName))
        return true;
    if (volume === 0)
        return false;
    if (lengthUs > 0 && lengthUs < MIN_LENGTH_US)
        return false;
    return (steadyMs ?? 0) >= STEADY_MS;
}
