pragma Singleton
// Copy something, then press the paste keys in the window you came from.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    readonly property var terminals: /^(kitty|foot|alacritty|com\.mitchellh\.ghostty|org\.wezfurlong\.wezterm|org\.gnome\.(ptyxis|console|terminal)|mk-scratch)$/i
    property var target: null

    // argv puts something on the clipboard; win (or null) is where to paste it
    function copy(argv, win) {
        if (copier.running)
            return;
        target = win;
        copier.command = argv;
        copier.running = true;
    }
    Process {
        id: copier
        onExited: code => {
            if (code === 0 && root.target)
                settle.restart();
        }
    }
    // the compositor needs a moment to hand the new clipboard to the window
    Timer {
        id: settle
        interval: 80
        onTriggered: {
            const w = root.target;
            root.target = null;
            Hypr.dispatch('send_shortcut({ mods = "' + (terminals.test(w.cls) ? "CTRL SHIFT" : "CTRL") + '", key = "V", window = ' + Hypr.sel(w.address) + " })");
        }
    }
}
