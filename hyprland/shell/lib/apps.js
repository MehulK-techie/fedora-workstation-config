.pragma library
// Pure functions behind the launcher: no Quickshell in here, so node can test them
// (hyprland/tests/shell-lib.test.js).

// How well a query matches: higher is better, 0 is no match.
function score(query, name, extra) {
    const q = query.toLowerCase().trim(), n = String(name || "").toLowerCase();
    if (!q)
        return 1;
    if (n === q)
        return 1000;
    if (n.startsWith(q))
        return 800 - n.length;
    const words = n.split(/[\s\-_.()]+/).filter(Boolean);
    if (words.some(w => w.startsWith(q)))
        return 600 - n.length;
    // initials: "vsc" finds Visual Studio Code
    if (q.length > 1 && words.map(w => w[0]).join("").startsWith(q))
        return 500 - n.length;
    // every typed word starts a word of the name
    const parts = q.split(/\s+/);
    if (parts.length > 1 && parts.every(p => words.some(w => w.startsWith(p))))
        return 450 - n.length;
    if (n.includes(q))
        return 400 - n.length;
    const more = (extra || []).map(x => String(x || "").toLowerCase());
    if (more.some(x => x.split(/[\s;,\-_.\/]+/).some(w => w.startsWith(q))))
        return 200;
    // letters in order, close together: "frfx" finds Firefox
    if (q.length > 2) {
        let at = -1, first = -1;
        for (const c of q) {
            at = n.indexOf(c, at + 1);
            if (at < 0)
                return 0;
            if (first < 0)
                first = at;
        }
        if (at - first < q.length * 2)
            return 80;
    }
    return 0;
}

// Exec= field codes. Quickshell already splits and unquotes the line; anything left that is only
// a field code goes, and %% becomes %.
function cleanCommand(argv) {
    const out = [];
    for (const a of argv) {
        if (/^%[a-zA-Z]$/.test(a) || a === "@@" || a === "@@u")
            continue;
        out.push(String(a).replace(/%%/g, "\u0001").replace(/%[a-zA-Z]/g, "").replace(/\u0001/g, "%"));
    }
    return out;
}

// The argument list to run for a desktop entry, or null if there is nothing to run.
function launchCommand(entry, terminal) {
    const argv = cleanCommand(entry.command || []);
    if (!argv.length || !argv[0])
        return null;
    // GNOME Settings and friends check the desktop's name and refuse to start elsewhere
    if (/(^|\/)(gnome-control-center|gnome-tweaks)$/.test(argv[0]))
        return ["env", "XDG_CURRENT_DESKTOP=GNOME"].concat(argv);
    if (entry.runInTerminal)
        return [terminal || "kitty", "-e"].concat(argv);
    return argv;
}

// A calculator that only ever sees numbers and operators: a small parser, never eval().
function calc(text) {
    const s = String(text).replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "").replace(/\*\*/g, "^");
    const fns = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, exp: Math.exp };
    const consts = { pi: Math.PI, e: Math.E };
    let i = 0, depth = 0;
    const ws = () => { while (s[i] === " ") i++; };
    const fail = () => { throw new Error("syntax"); };
    function expr() {
        if (++depth > 60) fail();
        let v = term();
        for (;;) {
            ws();
            if (s[i] === "+") { i++; v += term(); }
            else if (s[i] === "-") { i++; v -= term(); }
            else { depth--; return v; }
        }
    }
    function term() {
        let v = unary();
        for (;;) {
            ws();
            if (s[i] === "*") { i++; v *= unary(); }
            else if (s[i] === "/") { i++; v /= unary(); }
            else if (s[i] === "%" && /[\s\d(]/.test(s[i + 1] || "")) { i++; v %= unary(); }
            else return v;
        }
    }
    function unary() {
        ws();
        if (++depth > 60) fail();
        let v;
        if (s[i] === "-") { i++; v = -unary(); }
        else if (s[i] === "+") { i++; v = unary(); }
        else v = power();
        depth--;
        return v;
    }
    function power() {
        const b = postfix();
        ws();
        if (s[i] === "^") { i++; return Math.pow(b, unary()); }
        return b;
    }
    function postfix() {
        let v = atom();
        ws();
        // 20% on its own is 0.2
        if (s[i] === "%" && !/[\s\d(]/.test(s[i + 1] || "")) { i++; v /= 100; }
        return v;
    }
    function atom() {
        ws();
        if (s[i] === "(") {
            i++;
            const v = expr();
            ws();
            if (s[i] !== ")") fail();
            i++;
            return v;
        }
        let m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
        if (m) { i += m[0].length; return parseFloat(m[0]); }
        m = /^[a-z]+/i.exec(s.slice(i));
        if (m) {
            const w = m[0].toLowerCase();
            i += m[0].length;
            if (Object.prototype.hasOwnProperty.call(consts, w)) return consts[w];
            ws();
            if (Object.prototype.hasOwnProperty.call(fns, w) && s[i] === "(") return fns[w](atom());
        }
        fail();
    }
    try {
        const v = expr();
        ws();
        if (i < s.length || !isFinite(v)) return null;
        return String(parseFloat(v.toPrecision(12)));
    } catch (e) {
        return null;
    }
}

// Split a typed command line the way a shell would, quotes included, without running a shell.
function splitArgs(line) {
    const out = [];
    let cur = "", has = false, q = "";
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) {
            if (c === q) q = "";
            else if (c === "\\" && q === '"' && i + 1 < line.length) cur += line[++i];
            else cur += c;
        } else if (c === "'" || c === '"') { q = c; has = true; }
        else if (c === "\\" && i + 1 < line.length) { cur += line[++i]; has = true; }
        else if (/\s/.test(c)) { if (has || cur) out.push(cur); cur = ""; has = false; }
        else cur += c;
    }
    if (has || cur) out.push(cur);
    return out;
}

// Keys as the shortcuts window shows them, from `hyprctl binds -j`.
function keyLabel(bind) {
    const m = bind.modmask, out = [];
    if (m & 64) out.push("Super");
    if (m & 4) out.push("Ctrl");
    if (m & 8) out.push("Alt");
    if (m & 1) out.push("Shift");
    const names = { return: "Enter", grave: "`", slash: "/", period: ".", space: "Space", escape: "Esc", backspace: "Backspace", left: "←", right: "→", up: "↑", down: "↓", page_up: "Page Up", page_down: "Page Down", print: "Print", tab: "Tab", super_l: "Super", minus: "-", equal: "=",
        "mouse:272": "Left drag", "mouse:273": "Right drag", mouse_up: "Scroll up", mouse_down: "Scroll down",
        xf86audioraisevolume: "Volume up", xf86audiolowervolume: "Volume down", xf86audiomute: "Mute", xf86audiomicmute: "Mic mute", xf86monbrightnessup: "Brightness up", xf86monbrightnessdown: "Brightness down", xf86audionext: "Next track", xf86audioprev: "Previous track", xf86audioplay: "Play", xf86audiopause: "Pause" };
    const k = String(bind.key || "");
    const label = names[k.toLowerCase()] || (k.length === 1 ? k.toUpperCase() : k);
    if (label === "Super")
        return ["Super"];
    out.push(label);
    return out;
}

if (typeof module !== "undefined")
    module.exports = { score, cleanCommand, launchCommand, calc, splitArgs, keyLabel };
