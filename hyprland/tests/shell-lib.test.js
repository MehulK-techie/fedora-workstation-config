// node hyprland/tests/shell-lib.test.js: the launcher's own functions (shell/lib/apps.js)
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "../shell/lib/apps.js"), "utf8").replace(/^\.pragma library$/m, "");
const mod = { exports: {} };
new Function("module", src)(mod);
const { score, cleanCommand, launchCommand, calc, splitArgs, keyLabel } = mod.exports;

// field codes never reach the program; %% is a real percent sign
assert.deepEqual(cleanCommand(["app", "%U", "--x=%f", "100%%", "@@u", "%u", "@@"]), ["app", "--x=", "100%"]);
assert.deepEqual(launchCommand({ command: ["/usr/bin/flatpak", "run", "org.x.Y", "@@u", "%U", "@@"] }), ["/usr/bin/flatpak", "run", "org.x.Y"]);
assert.deepEqual(launchCommand({ command: ["htop"], runInTerminal: true }, "kitty"), ["kitty", "-e", "htop"]);
assert.deepEqual(launchCommand({ command: ["gnome-control-center"] }), ["env", "XDG_CURRENT_DESKTOP=GNOME", "gnome-control-center"]);
assert.equal(launchCommand({ command: [] }), null);
// a space or a semicolon in an argument stays one argument
assert.deepEqual(launchCommand({ command: ["app", "a b; rm -rf x"] }), ["app", "a b; rm -rf x"]);

const best = (q, names) => names.slice().sort((a, b) => score(q, b) - score(q, a))[0];
assert.equal(best("fire", ["Campfire", "Firefox", "Files"]), "Firefox");
assert.equal(best("vsc", ["Vim", "Visual Studio Code", "Videos"]), "Visual Studio Code");
assert.equal(best("note", ["Keynote", "MK Notes"]), "MK Notes");
assert.equal(score("zzz", "Files", ["folder"]), 0);
assert.ok(score("browser", "Zen", ["Web Browser"]) > 0);

for (const [sum, want] of [["2+2*3", "8"], ["(1+2)^2", "9"], ["-2^2", "-4"], ["0.1+0.2", "0.3"], ["200*15%", "30"], ["10%3", "1"],
    ["sqrt(16)+pi*0", "4"], ["1,000/4", "250"], ["1/0", null], ["2+", null], ["process.exit()", null], ["constructor", null], ["(".repeat(5000), null]])
    assert.equal(calc(sum), want, sum.slice(0, 20));

assert.deepEqual(splitArgs(`a "b c" d\\ e 'f"g' ""`), ["a", "b c", "d e", 'f"g', ""]);
assert.deepEqual(keyLabel({ modmask: 65, key: "S" }), ["Super", "Shift", "S"]);
assert.deepEqual(keyLabel({ modmask: 64, key: "Super_L" }), ["Super"]);
console.log("  ✓ shell/lib/apps.js: search, Exec lines, calculator, command line, key names");
