pragma Singleton
// Clipboard history: cliphist keeps it, mk-hypr-clip lists it (with thumbnails and pins).
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property var items: []
    property bool loading: lister.running

    function refresh() {
        if (!lister.running)
            lister.running = true;
    }
    function act(verb, id) {
        if (worker.running)
            return;
        worker.command = [Sh.bin + "mk-hypr-clip", verb].concat(id === undefined ? [] : [String(id)]);
        worker.running = true;
    }

    Process {
        id: lister
        command: [Sh.bin + "mk-hypr-clip", "json"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    root.items = JSON.parse(text);
                } catch (e) {
                    root.items = [];
                }
            }
        }
    }
    Process {
        id: worker
        onExited: root.refresh()
    }
}
