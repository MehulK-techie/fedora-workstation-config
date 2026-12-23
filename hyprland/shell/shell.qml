//@ pragma UseQApplication
//@ pragma Env QS_NO_RELOAD_POPUP=1
// The MK desktop shell for the Hyprland session: bar, dock, launcher, island and the rest, in one
// Quickshell process. Started and watched by mk-hypr-shell, which falls back to Waybar + swaync if
// this can't run. Never used by the GNOME session.
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs.services
import qs.bar
import qs.panels

ShellRoot {
    id: root

    Component.onCompleted: {
        // sync-hyprland.sh restarts the shell when it is done, so a half-copied file never loads
        Quickshell.watchFiles = false;
        // singletons that must run from the start
        Notifs.count;
        Idle.caffeine;
        Net.wifiOn;
        // after the bars have drawn, so a key pressed this early still reaches something
        Qt.callLater(() => ready.setText("ok\n"));
    }
    // tells mk-hypr-shell and hyprland.lua that the shell is up
    FileView {
        id: ready
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/mk-shell/ready"
        preload: false
        printErrors: false
        atomicWrites: false
    }

    Variants {
        model: Quickshell.screens
        Bar {
            required property var modelData
            screen: modelData
        }
    }
    Variants {
        model: Quickshell.screens
        Dock {
            required property var modelData
            screen: modelData
        }
    }
    Overlay {}
    Toasts {}

    component Key: GlobalShortcut {
        appid: "mk"
    }
    // hyprland.lua sends these; the names here and there must match (tests/check-config.lua)
    Instantiator {
        model: ["launcher", "overview", "island", "quick", "calendar", "pulse", "clipboard", "emoji", "snap", "shortcuts", "power"]
        Key {
            required property string modelData
            name: modelData
            description: "MK shell: " + modelData
            onPressed: Ui.toggle(modelData)
        }
    }
    // Hyprland sends "released" to a shortcut that a release binding triggers, never "pressed"
    Key {
        name: "super-tap"
        // closes whatever is open, like Esc
        onReleased: Ui.open !== "" ? Ui.close() : Ui.show("overview")
    }
    Key {
        name: "switcher-next"
        onPressed: Switcher.step(1, "apps")
    }
    Key {
        name: "switcher-previous"
        onPressed: Switcher.step(-1, "apps")
    }
    Key {
        name: "switcher-commit"
        // released: the modifier was let go; pressed: Enter
        onPressed: Switcher.commit()
        onReleased: Switcher.commit()
    }
    Key {
        name: "switcher-cancel"
        onPressed: Switcher.cancel()
    }
    Key {
        name: "switcher-down"
        onPressed: Switcher.down()
    }
    Key {
        name: "switcher-up"
        onPressed: Switcher.up()
    }
    Key {
        name: "volume-up"
        onPressed: Audio.step(0.05)
    }
    Key {
        name: "volume-down"
        onPressed: Audio.step(-0.05)
    }

    IpcHandler {
        target: "mk"
        function ping(): string {
            return "ok";
        }
        function open(name: string): void {
            Ui.show(name);
        }
        function toggle(name: string): void {
            Ui.toggle(name);
        }
        function close(): void {
            Ui.close();
        }
        function state(): string {
            return JSON.stringify({
                open: Ui.open,
                windows: Hypr.windows.length,
                workspace: Hypr.activeWs,
                volume: Audio.percent,
                muted: Audio.muted,
                brightness: Bright.percent,
                wifi: Net.wifiOn,
                airplane: Net.airplane,
                bluetooth: Net.btOn,
                dnd: Notifs.dnd,
                caffeine: Idle.caffeine,
                night: Idle.night,
                mode: Power.mode,
                battery: Power.percent,
                notifications: Notifs.count,
                apps: Apps.all.length,
                clipboard: Clip.items.length,
                switcher: Switcher.index
            });
        }
        function search(query: string): string {
            return Apps.search(query).slice(0, 5).map(e => e.id).join("\n");
        }
        function launch(id: string): string {
            return Apps.start(Apps.all.find(e => e.id === id)) ? "ok" : "not found";
        }
        function dnd(on: bool): void {
            Notifs.setDnd(on);
        }
        function toggleDnd(): void {
            Notifs.setDnd(!Notifs.dnd);
        }
    }
}
