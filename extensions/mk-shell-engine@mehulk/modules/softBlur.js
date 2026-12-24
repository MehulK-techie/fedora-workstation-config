// MK Shell Engine: blurring a small picture once, on the processor, so nothing has to blur it on the
// graphics card again. Three box passes each way (close to a Gaussian), edges held. Pure arithmetic,
// no GNOME Shell imports: tests/js/softBlur.test.js runs it under plain gjs.

// SRC: a picture W x H of CHANNELS bytes a pixel, STRIDE bytes a row (as GdkPixbuf keeps it).
// Returns tightly packed RGB, blurred by RADIUS pixels and darkened to BRIGHTNESS (0..1).
export function softBlur(src, w, h, channels, stride, radius, brightness = 1) {
    let a = new Float32Array(w * h * 3), b = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const from = y * stride + x * channels, to = (y * w + x) * 3;
            a[to] = src[from];
            a[to + 1] = src[from + 1];
            a[to + 2] = src[from + 2];
        }
    }
    const r = Math.max(0, Math.round(radius));
    if (r > 0) {
        for (let pass = 0; pass < 3; pass++) {
            boxLines(a, b, w, h, 3, w * 3, r);          // along the rows
            boxLines(b, a, h, w, w * 3, 3, r);          // down the columns
        }
    }
    const out = new Uint8Array(w * h * 3);
    for (let i = 0; i < out.length; i++)
        out[i] = Math.min(255, Math.max(0, Math.round(a[i] * brightness)));
    return out;
}

// a running mean over 2r+1 pixels along LINES lines of LENGTH pixels: STEP to the next pixel, JUMP to the next line
function boxLines(from, to, length, lines, step, jump, r) {
    const size = 2 * r + 1, last = length - 1;
    for (let line = 0; line < lines; line++) {
        for (let c = 0; c < 3; c++) {
            const at = line * jump + c;
            let sum = 0;
            for (let i = -r; i <= r; i++)
                sum += from[at + Math.min(last, Math.max(0, i)) * step];
            for (let i = 0; i < length; i++) {
                to[at + i * step] = sum / size;
                sum += from[at + Math.min(last, i + r + 1) * step] - from[at + Math.max(0, i - r) * step];
            }
        }
    }
}

// The size and place that make a W x H picture cover a MW x MH area, centred: {x, y, width, height}
export function cover(w, h, mw, mh) {
    const scale = Math.max(mw / w, mh / h);
    const width = Math.ceil(w * scale), height = Math.ceil(h * scale);
    return {x: Math.floor((mw - width) / 2), y: Math.floor((mh - height) / 2), width, height};
}
