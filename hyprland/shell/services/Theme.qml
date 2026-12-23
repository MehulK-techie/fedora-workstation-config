pragma Singleton
// Design tokens: the same numbers as theme/tokens.json ("shell"), plus GNOME's accent colour,
// which `sync-hyprland.sh` writes to ~/.config/mk-hyprland/theme.json.
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root

    readonly property string configDir: (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/mk-hyprland"

    property color accent: "#3584e4"
    property string wallpaper: ""

    readonly property color surface: Qt.rgba(14 / 255, 15 / 255, 20 / 255, 0.80)
    readonly property color card: Qt.rgba(14 / 255, 15 / 255, 20 / 255, 0.90)
    readonly property color solid: "#0e0f14"
    readonly property color edge: Qt.rgba(1, 1, 1, 0.10)
    readonly property color tile: Qt.rgba(1, 1, 1, 0.07)
    readonly property color tileHover: Qt.rgba(1, 1, 1, 0.13)
    readonly property color track: Qt.rgba(1, 1, 1, 0.12)
    readonly property color text: Qt.rgba(1, 1, 1, 0.94)
    readonly property color dim: Qt.rgba(1, 1, 1, 0.62)
    readonly property color faint: Qt.rgba(1, 1, 1, 0.38)
    readonly property color good: "#2ec27e"
    readonly property color warn: "#e5a50a"
    readonly property color bad: "#ff6b6b"
    // Text on an accent fill: white on dark accents, near-black on light ones.
    readonly property color onAccent: (0.299 * accent.r + 0.587 * accent.g + 0.114 * accent.b) > 0.62 ? "#0e0f14" : "#ffffff"

    readonly property int radius: 14
    readonly property int radiusInner: 10
    readonly property int fast: 130
    readonly property int normal: 200

    readonly property string font: "Adwaita Sans"

    FileView {
        path: root.configDir + "/theme.json"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: {
            try {
                const t = JSON.parse(text());
                if (/^#[0-9a-f]{6}$/i.test(t.accent || ""))
                    root.accent = t.accent;
                root.wallpaper = t.wallpaper || "";
            } catch (e) {
                console.warn("MK shell: theme.json is not valid JSON, keeping the default colours");
            }
        }
    }
}
