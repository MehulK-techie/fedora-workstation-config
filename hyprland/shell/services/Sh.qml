pragma Singleton
// Run commands: always an argument list, never a shell string built from data.
import QtQuick
import Quickshell

Singleton {
    readonly property string bin: Quickshell.env("HOME") + "/.local/bin/"

    function run(argv) {
        Quickshell.execDetached(argv);
    }
    function mk(name, ...rest) {
        Quickshell.execDetached([bin + name, ...rest]);
    }
}
