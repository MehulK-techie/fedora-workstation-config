"""A private, headless GNOME Shell to test MK's extensions in: its own home, session bus, system bus
and settings, on a virtual monitor. It never touches the session you're logged into.

    from session import Shell
    with Shell() as shell:
        shell.js("Main.panel.height")        # runs in the shell, returns the value
        shell.errors()                        # JS errors logged so far

Needs gnome-shell (MK_GNOME_SHELL picks another binary), dbus-daemon and PyGObject.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from gi.repository import Gio, GLib

ROOT = Path(__file__).resolve().parents[2]
UUIDS = ("mk-shell-engine@mehulk", "mk-indicator@mehulk")
BINARY = os.environ.get("MK_GNOME_SHELL") or shutil.which("gnome-shell")
APPS = ("Alpha", "Beta", "Gamma")
WINDOW = Path(__file__).with_name("window.py")
WALLPAPER = ROOT / "assets/wallpapers/nordic-fjord-aurora.jpg"
IMPORTS = """
    const Main = await import('resource:///org/gnome/shell/ui/main.js');
    const [Clutter, GLib, Gio, Meta, Shell, St] = await Promise.all(
        ['Clutter', 'GLib', 'Gio', 'Meta', 'Shell', 'St'].map(async n => (await import(`gi://${n}`)).default));
    const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (r(), GLib.SOURCE_REMOVE)));
"""
# what a throw or a use-after-free looks like in the shell's log
BAD = re.compile(r"JS ERROR|already disposed|been disposed|has been already deallocated|mk-(shell-engine|indicator)[^\n]*"
                 r"(didn't start|failed|Error)|Source ID \d+ was not found|clutter_actor_\w+: assertion|"
                 r"has no handler with id|Unhandled promise rejection")


class Shell:
    def __init__(self, extensions=UUIDS, size="1920x1080", settings=None, setup=None):
        self.extensions, self.size, self.settings, self.setup = extensions, size, settings or {}, setup
        self.home = Path(tempfile.mkdtemp(prefix="mk-shell-test-"))
        self.log_path = self.home / "shell.log"
        self.children = []
        self.mark = 0

    # ---- start and stop ----
    def __enter__(self):
        try:
            self._start()
        except BaseException:
            self.__exit__()
            raise
        return self

    def _bus(self, name):
        address = f"unix:path={self.home}/{name}.sock"
        self.children.append(subprocess.Popen(
            ["dbus-daemon", "--session", "--nofork", "--nopidfile", f"--address={address}"],
            env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        deadline = time.time() + 5
        while not (self.home / f"{name}.sock").exists():
            if time.time() > deadline:
                raise RuntimeError("dbus-daemon didn't start")
            time.sleep(0.02)
        return address

    def _start(self):
        env = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS")}
        for key, sub in (("XDG_CONFIG_HOME", ".config"), ("XDG_DATA_HOME", ".local/share"), ("XDG_CACHE_HOME", ".cache"),
                         ("XDG_STATE_HOME", ".local/state"), ("XDG_RUNTIME_DIR", "run")):
            env[key] = str(self.home / sub)
            (self.home / sub).mkdir(parents=True, exist_ok=True)
        (self.home / "run").chmod(0o700)
        env |= {"HOME": str(self.home), "GSETTINGS_BACKEND": "keyfile", "XDG_CURRENT_DESKTOP": "GNOME", "XDG_SESSION_ID": "1", "LC_ALL": "C.UTF-8",
                "PATH": f"{self.home}/.local/bin:{os.environ['PATH']}"}
        self.env = env
        target = self.home / ".local/share/gnome-shell/extensions"
        for uuid in self.extensions:
            shutil.copytree(ROOT / "extensions" / uuid, target / uuid)
            if (target / uuid / "schemas").is_dir():
                subprocess.run(["glib-compile-schemas", str(target / uuid / "schemas")], check=True)
        keys = {"org/gnome/shell": {"enabled-extensions": str(list(self.extensions)), "welcome-dialog-last-shown-version": "'999'",
                                    "favorite-apps": str([f"org.mktest.{a}.desktop" for a in APPS[:2]]),
                                    "disable-user-extensions": "false"},
                # (what sync.sh sets, so a combination reaches what it does on a real install)
                "org/gnome/shell/keybindings": {"toggle-message-tray": "['<Super>m']", "show-screenshot-ui": "['<Super><Shift>s', '<Shift>Print']"},
                "org/gnome/desktop/wm/keybindings": {"switch-windows": "['<Alt>Tab']", "switch-applications": "['<Super>Tab']",
                                                     "switch-input-source": "@as []", "switch-input-source-backward": "@as []",
                                                     "switch-applications-backward": "['<Shift><Super>Tab']"},
                # (the virtual pointer starts at 0, 0: its first move would open the Overview)
                "org/gnome/desktop/interface": {"enable-hot-corners": "false"},
                "org/gnome/desktop/background": {"picture-uri": f"'{WALLPAPER.as_uri()}'", "picture-uri-dark": f"'{WALLPAPER.as_uri()}'"}}
        for group, values in self.settings.items():
            keys.setdefault(group, {}).update(values)
        folder = self.home / ".config/glib-2.0/settings"
        folder.mkdir(parents=True)
        (folder / "keyfile").write_text("".join(
            f"[{g}]\n" + "".join(f"{k}={v}\n" for k, v in vs.items()) + "\n" for g, vs in keys.items()))
        apps = self.home / ".local/share/applications"
        apps.mkdir(parents=True)
        for app in APPS:
            (apps / f"org.mktest.{app}.desktop").write_text(
                f"[Desktop Entry]\nType=Application\nName={app}\nIcon=applications-utilities\n"
                f"Exec={sys.executable} {WINDOW} org.mktest.{app}\n")
        tools = self.home / ".local/bin"               # (Super+W's grid asks it for the pictures)
        tools.mkdir(parents=True)
        helper = tools / "mk-wallpaper"                # (run by the Python that runs the checks, with its own libraries: it has GObject)
        helper.write_text(f'#!/bin/sh\nunset GI_TYPELIB_PATH LD_LIBRARY_PATH\nexec "{sys.executable}" "{ROOT}/bin/mk-wallpaper" "$@"\n')
        helper.chmod(0o755)
        if self.setup:
            self.setup(self.home)
        env["DBUS_SYSTEM_BUS_ADDRESS"] = self._bus("system")
        env["DBUS_SESSION_BUS_ADDRESS"] = self._bus("session")
        self.mocks = subprocess.Popen([sys.executable, str(Path(__file__).with_name("mocks.py")), env["DBUS_SYSTEM_BUS_ADDRESS"]],
                                      env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.children.append(self.mocks)
        self.mocks.stdout.readline()
        self.log = open(self.log_path, "wb")
        self.shell = subprocess.Popen(
            [BINARY, "--headless", "--wayland", "--no-x11", "--unsafe-mode", "--virtual-monitor", self.size],
            env=env, stdout=self.log, stderr=subprocess.STDOUT)
        self.children.append(self.shell)
        self.bus = Gio.DBusConnection.new_for_address_sync(
            env["DBUS_SESSION_BUS_ADDRESS"],
            Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)
        self.wait("!Main.layoutManager._startingUp", 40)
        # (GNOME opens the Overview at login; the engine closes it a moment later)
        if "mk-shell-engine@mehulk" in self.extensions:
            self.wait("!Main.overview.visible && Main.modalCount === 0", 10)
        # (Mutter takes up the keys GNOME Shell and its extensions add a moment later still, seconds on a busy
        # machine: a key pressed before goes to the window. Super+S, Quick Settings, is one of GNOME's own.)
        self.wait("global.display.get_keybinding_action(39, Clutter.ModifierType.MOD4_MASK) > 0", 20)

    def __exit__(self, *_):
        for child in reversed(self.children):
            child.terminate()
            try:
                child.wait(5)
            except subprocess.TimeoutExpired:
                child.kill()
        if os.environ.get("MK_KEEP"):
            print(f"  kept {self.home}")
        else:
            shutil.rmtree(self.home, ignore_errors=True)

    # ---- talking to the shell ----
    def _eval(self, code):
        if self.shell.poll() is not None:
            raise RuntimeError(f"GNOME Shell exited with {self.shell.returncode}:\n{self.text()[-3000:]}")
        ok, value = self.bus.call_sync(
            "org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "Eval", GLib.Variant("(s)", (code,)),
            GLib.VariantType("(bs)"), Gio.DBusCallFlags.NO_AUTO_START, 15000, None).unpack()
        if not ok:
            raise RuntimeError(value)
        return json.loads(value) if value else None

    def run(self, body, timeout=20):
        """BODY (async JS with Main, St, Clutter, sleep, ... in scope); returns what it returns."""
        self._eval("globalThis.__mk = null; (async () => {" + IMPORTS + body + "})()"
                   ".then(v => { globalThis.__mk = {v: v ?? null}; }, e => { globalThis.__mk = {e: `${e}\\n${e?.stack}`}; }); 0")
        deadline = time.time() + timeout
        while time.time() < deadline:
            out = self._eval("globalThis.__mk")
            if out:
                if "e" in out:
                    raise RuntimeError(out["e"])
                return out["v"]
            time.sleep(0.03)
        raise TimeoutError(f"no answer from the shell after {timeout} s: {body[:200]}")

    def js(self, expression, timeout=20):
        return self.run(f"return ({expression});", timeout)

    def wait(self, expression, timeout=8):
        deadline = time.time() + timeout
        while True:
            try:
                if self.js(expression, 5):
                    return
            except (GLib.Error, TimeoutError):
                if self.shell.poll() is not None:
                    raise RuntimeError(f"GNOME Shell exited with {self.shell.returncode}:\n{self.text()[-3000:]}") from None
            if time.time() > deadline:
                raise TimeoutError(f"never true: {expression}")
            time.sleep(0.1)

    def enable(self, uuid):
        self.run(f"await Main.extensionManager._callExtensionEnable('{uuid}')")

    def disable(self, uuid):
        # (GNOME 51 renamed it)
        self.run("const m = Main.extensionManager;"
                 f"await (m._callExtensionDisableWithRebase ?? m._callExtensionDisable).call(m, '{uuid}')")

    def state(self, uuid):
        return self.js(f"Main.extensionManager.lookup('{uuid}').state")

    def window(self, app="Alpha", *args):
        """Open a small GTK window of one of the test apps, and wait until it's on screen."""
        before = self.js("global.get_window_actors().length")
        child = subprocess.Popen([sys.executable, str(WINDOW), f"org.mktest.{app}", *args],
                                 env=self.env | {"WAYLAND_DISPLAY": "wayland-0", "GDK_BACKEND": "wayland", "GSK_RENDERER": "cairo"},
                                 stdout=subprocess.DEVNULL, stderr=self.log)
        self.children.append(child)
        self.wait(f"global.get_window_actors().length > {before}", 15)
        time.sleep(0.4)
        return child

    def player(self, name="spotify", title="A Song", status="Playing"):
        """A pretend music player; write "Paused\\n" to its stdin to pause it, terminate() it to quit it."""
        child = subprocess.Popen([sys.executable, str(Path(__file__).with_name("player.py")), name, title, status],
                                 env=self.env, stdin=subprocess.PIPE, text=True, bufsize=1)
        self.children.append(child)
        return child

    def system(self, command):
        """What a system service does (mocks.py): "battery 15 2", "sleep", "wake", "reader on"."""
        self.mocks.stdin.write(command + "\n")
        self.mocks.stdin.flush()
        time.sleep(0.4)

    # ---- the keyboard and pointer (virtual devices, so the real path: grabs, bindings, focus) ----
    def key(self, combo, hold=0):
        """Press COMBO ("super+shift+s"); HOLD ms before the last key is released."""
        names = {"super": "Super_L", "ctrl": "Control_L", "alt": "Alt_L", "shift": "Shift_L", "esc": "Escape", "tab": "Tab",
                 "enter": "Return", "up": "Up", "down": "Down", "left": "Left", "right": "Right", "period": "period",
                 "slash": "slash", "space": "space", "delete": "Delete", "home": "Home"}
        keys = [names.get(k, k) for k in combo.split("+")]
        self.run(f"""
            const seat = global.stage.get_context().get_backend().get_default_seat();
            globalThis.__kbd ??= seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const vals = {json.dumps(keys)}.map(k => Clutter[`KEY_${{k}}`]);
            const now = () => GLib.get_monotonic_time();
            for (const v of vals) {{ __kbd.notify_keyval(now(), v, Clutter.KeyState.PRESSED); await sleep(15); }}
            await sleep({hold});
            for (const v of vals.reverse()) {{ __kbd.notify_keyval(now(), v, Clutter.KeyState.RELEASED); await sleep(10); }}""")

    def hold(self, key, down=True):
        self.run(f"""
            const seat = global.stage.get_context().get_backend().get_default_seat();
            globalThis.__kbd ??= seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            __kbd.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_{key}, Clutter.KeyState.{"PRESSED" if down else "RELEASED"});""")

    def point(self, x, y, click=0, scroll=0):
        """Move the pointer to X, Y; then click (1 left, 2 middle, 3 right) or scroll by notches."""
        self.run(f"""
            const seat = global.stage.get_context().get_backend().get_default_seat();
            globalThis.__ptr ??= seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            const now = () => GLib.get_monotonic_time();
            __ptr.notify_absolute_motion(now(), {x} - 1, {y}); await sleep(15);
            __ptr.notify_absolute_motion(now(), {x}, {y}); await sleep(30);
            if ({click}) {{
                __ptr.notify_button(now(), {click}, Clutter.ButtonState.PRESSED); await sleep(20);
                __ptr.notify_button(now(), {click}, Clutter.ButtonState.RELEASED); await sleep(20);
            }}
            for (let i = 0; i < Math.abs({scroll}); i++) {{
                __ptr.notify_discrete_scroll(now(), {scroll} > 0 ? Clutter.ScrollDirection.DOWN : Clutter.ScrollDirection.UP,
                    Clutter.ScrollSource.WHEEL); await sleep(20);
            }}""")

    def shot(self, path):
        """A screenshot of the whole stage, as a PNG."""
        self.run(f"""
            const s = new Shell.Screenshot();
            const file = Gio.File.new_for_path({json.dumps(str(path))});
            const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
            await new Promise((done, fail) => s.screenshot(false, stream, (o, r) => {{
                try {{ s.screenshot_finish(r); done(); }} catch (e) {{ fail(e); }} }}));
            stream.close(null);""")

    # ---- its log ----
    def text(self):
        return self.log_path.read_text(errors="replace")

    def errors(self):
        """Log lines that mean trouble, since the last call (each with a little context)."""
        lines = self.text().splitlines()
        new, start = lines[self.mark:], self.mark
        self.mark = len(lines)
        found = ["\n".join(lines[start + i:start + i + 9]) for i, line in enumerate(new) if BAD.search(line)]
        # (a dead object touched by the test itself, not by an extension)
        return [e for e in found if not ("shellDBus.js" in e and "/extensions/" not in e)]
