pragma Singleton
// Your choices: ~/.config/mk-hyprland/shell.json. Created once, never overwritten by a sync;
// the shell itself writes it when you pin an app or switch Night Light and the like.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property alias opts: adapter
    property bool loaded: false

    function save() {
        file.writeAdapter();
    }

    FileView {
        id: file
        path: Theme.configDir + "/shell.json"
        watchChanges: true
        printErrors: false
        blockLoading: true
        onFileChanged: reload()
        onLoaded: root.loaded = true
        onLoadFailed: error => {
            root.loaded = true;
            if (error === FileViewError.FileNotFound)
                writeAdapter();
        }

        JsonAdapter {
            id: adapter
            property list<string> pinned: ["kitty", "app.zen_browser.zen", "code", "org.gnome.Nautilus", "io.github.mehulk.MkNotes", "com.spotify.Client", "org.gnome.Settings"]
            property string terminal: "kitty"
            // smart: hides under windows; always: only on the bottom edge; never: always there
            property string dockHide: "smart"
            property int dockIcon: 46
            property bool trayOpen: false
            property bool dnd: false
            property bool nightLight: false
            property int nightTemperature: 4300
            property string dialMode: "volume"
            property var launches: ({})
            property list<string> recentEmoji: []
        }
    }
}
