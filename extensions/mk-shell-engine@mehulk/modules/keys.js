// Keybindings that clean up after themselves. addKey is Main.wm.addKeybinding, but it remembers
// which names actually took (a key another binding already holds comes back as NONE), and
// removeKey removes only those: no "Trying to remove non-existent keybinding" in the journal,
// and a name left registered by an earlier run that didn't stop cleanly is replaced, not doubled.
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const bound = new Set();

// is NAME a key that does something now? (false: its module is off, or another action holds the key)
export const isBound = name => bound.has(name);

export function addKey(name, settings, flags, modes, handler) {
    if (bound.has(name))
        removeKey(name);
    let action = Meta.KeyBindingAction.NONE;
    try {
        action = Main.wm.addKeybinding(name, settings, flags, modes, handler);
    } catch (e) {
        console.warn(`${name}: keybinding not registered: ${e.message}`);
    }
    if (action !== Meta.KeyBindingAction.NONE)
        bound.add(name);
    else
        console.warn(`${name}: keybinding not registered (its key may be taken by another binding)`);
    return action;
}

export function removeKey(name) {
    if (!bound.delete(name))
        return;
    try {
        Main.wm.removeKeybinding(name);
    } catch (e) {
        console.warn(`${name}: ${e.message}`);
    }
}
