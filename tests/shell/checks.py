#!/usr/bin/env python3
"""MK's extensions in a real, private GNOME Shell: scripts/verify.sh --shell (or: checks.py [NAME ...]).
Each check gets a shell of its own; NAMEs are the functions below without "check_"."""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import traceback
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

sys.path.insert(0, str(Path(__file__).parent))
from session import BINARY, UUIDS, WALLPAPER, Shell  # noqa: E402

HERE = Path(__file__).parent
ENGINE, INDICATOR = UUIDS
SUITE = "wack-sonoma-lockscreen@rinzler69-wastaken.github.com"
CLIP = f"Main.extensionManager.lookup('{INDICATOR}').stateObj._clipboardHistory"
ISLAND = "Main.panel._mkIsland"
QS = "Main.panel.statusArea.quickSettings"
DOCK = f"Main.extensionManager.lookup('{ENGINE}').stateObj._dock"


def ok(condition, what):
    if not condition:
        raise AssertionError(what)


def quiet(shell):
    errors = shell.errors()
    ok(not errors, f"{len(errors)} errors in the shell's log, the first:\n{errors[0] if errors else ''}")


def wait(condition, what, seconds=12):
    """CONDITION() true within SECONDS (a loaded machine is slow: wait for the state, not a time)."""
    end = time.monotonic() + seconds
    while not condition():
        ok(time.monotonic() < end, what)
        time.sleep(0.1)


def leaks(uuid):
    """On and off three times: no timer, signal, actor or effect of ours is left in the shell."""
    def flat(groups):
        return Counter(f"{name}/{child}" for name, children in groups for child in children)
    with Shell(extensions=(*UUIDS, uuid) if uuid not in UUIDS else UUIDS) as s:
        wait(lambda: s.state(uuid) == 1, "the extension isn't active")
        for u in {*UUIDS, uuid}:
            s.disable(u)
        time.sleep(0.8)
        s.run((HERE / "leaks.js").read_text())
        s.window("Alpha")
        actors, effects = flat(s.js("__leaks.actors()")), Counter(s.js("__leaks.effects()"))
        for _ in range(3):
            s.enable(uuid)
            time.sleep(1.2)
            s.disable(uuid)
            time.sleep(0.8)
        for _ in range(2):
            s.js("__leaks.gc()")
            time.sleep(0.2)
        ok(not s.js("__leaks.sources()"), f"timers left: {s.js('__leaks.sources()')}")
        ok(not s.js("__leaks.signals()"), f"signals left: {s.js('__leaks.signals()')}")
        ok(not flat(s.js("__leaks.actors()")) - actors, f"actors left: {flat(s.js('__leaks.actors()')) - actors}")
        ok(not Counter(s.js("__leaks.effects()")) - effects, "effects left on GNOME's actors")
        quiet(s)


def check_leaks_engine():
    leaks(ENGINE)


def check_leaks_indicator():
    leaks(INDICATOR)


def check_leaks_suite():
    leaks(SUITE)


def check_brightness():
    """The log-out bug: GNOME 49+ passes show(icon, label, levels); a level reaches the island, never the levels object."""
    with Shell() as s:
        value = s.run((HERE / "backlight.js").read_text())
        ok(abs(value - 128 / 255) < 0.01, f"no brightness scale: {value}")
        s.run("Main.brightnessManager.globalScale.value = 0.8; await sleep(500);")
        ok(s.js("__backlight.brightness") == 204, "the slider doesn't reach the backlight")
        ok(s.js(f"{ISLAND}.actor.visible && {ISLAND}._track.visible"), "the island doesn't show the level")
        ok(abs(s.js(f"{ISLAND}._fill.width / {ISLAND}._track.width") - 0.8) < 0.03, "the level bar isn't at 80 %")
        s.run("for (let i = 0; i < 60; i++) { Main.brightnessManager.globalScale.value = (i % 20) / 20; await sleep(8); }")
        s.run("__backlight.brightness = 51; await sleep(200);")        # (changed outside the shell)
        ok(abs(s.js("Main.brightnessManager.globalScale.value") - 0.2) < 0.01, "the slider doesn't follow the hardware")
        ok(s.js("__backlight.brightness") == 51, "following the hardware wrote back to it")
        s.run("Main.osdWindowManager.showAll(Gio.Icon.new_for_string('audio-volume-high-symbolic'), null, 0.5, 1); await sleep(500);")
        ok(abs(s.js(f"{ISLAND}._level") - 0.5) < 0.01, "volume doesn't reach the island")
        s.run("Main.osdWindowManager.show(0, Gio.Icon.new_for_string('x-symbolic'), 'old', 0.25, 1); await sleep(200);")
        ok(abs(s.js(f"{ISLAND}._level") - 0.25) < 0.01, "GNOME 48's call isn't understood")
        s.run(f"{ISLAND}.show({{text: {{0: {{level: 1}}}}, level: 0.5}}); await sleep(100);")     # (anything but a string)
        quiet(s)


def check_no_backlight():
    with Shell() as s:
        ok(s.js("Main.brightnessManager.globalScale") is None, "this session has a backlight")
        s.run(f"{QS}.menu.open(); await sleep(400);")
        ok(not s.js(f"{QS}._brightness.quickSettingsItems[0].visible"), "a dead brightness slider is shown")
        quiet(s)


def check_battery():
    with Shell() as s:
        s.wait(f"!!{QS}._system?.style_class?.includes('mk-batt-')")
        for percent, state, tier in ((80, 2, "high"), (35, 2, "mid"), (12, 2, "low"), (40, 1, "charging")):
            s.system(f"battery {percent} {state}")
            ok(f"mk-batt-{tier}" in s.js(f"{QS}._system.style_class"), f"{percent} % (state {state}) isn't shown as {tier}")
        quiet(s)


def check_bar():
    """The left of the bar never moves as the app changes; a maximized window gets the solid strip."""
    left = ("Main.panel._leftBox.get_children().filter(c => c.visible && c.width > 0)"
            ".map(c => Math.round(c.get_transformed_position()[0]))")
    with Shell() as s:
        s.window("Alpha")
        first = s.js(left)
        s.window("Beta", "A very long document title that goes on and on - Editor")
        ok(s.js(left) == first, f"the bar shifted: {first} -> {s.js(left)}")
        ok(s.js("Main.panel.statusArea['mk-active-app'].get_theme_node().get_length('-natural-hpadding')") > 4,
           "the app capsule has no side padding")
        solid = "Main.panel.has_style_class_name('mk-backdrop-solid')"
        ok(not s.js(solid), "a strip without a maximized window")
        s.run("global.display.focus_window.maximize();")
        s.wait(solid, 5)          # (never true: no solid strip over a maximized window)
        s.run("global.display.focus_window.unmaximize();")
        s.wait(f"!{solid}", 5)    # (never true: the strip stayed)
        quiet(s)


def check_dock():
    """In place from its first frame; away in full screen and the Overview; back after."""
    with Shell() as s:
        x, y = s.js(f"[{DOCK}._chrome.x, {DOCK}._chrome.y]")
        ok(x > 300 and y > 900, f"the dock is at {x}, {y}")
        shown = f"{DOCK}._actor.mapped && {DOCK}._actor.opacity > 200 && {DOCK}._actor.get_paint_opacity() > 200"
        ok(s.js(shown), "no dock on an empty desktop")
        s.run("await sleep(1000);")          # (startupDesktop.js closes an Overview that opens by itself at login)
        s.run("Main.overview.show();")
        s.wait(f"!({shown})", 4)
        s.run("await sleep(600);")
        ok(not s.js(shown), "the dock is over the Overview")
        s.run("Main.overview.hide();")
        s.wait(shown, 4)
        s.window("Alpha")
        s.run("global.display.focus_window.make_fullscreen(); await sleep(900);")
        ok(not s.js(shown), "the dock is over a full-screen window")
        s.run("global.display.focus_window.unmake_fullscreen(); await sleep(900);")
        quiet(s)


def check_windows():
    """Open, minimize, restore and close, interrupted too: every effect ends and hands the window back."""
    with Shell() as s:
        s.window("Alpha")
        win = "global.get_window_actors()[0]"
        for wait in (400, 60, 20, 400):
            s.run(f"const w = {win}.meta_window; w.minimize(); await sleep({wait}); w.unminimize(); await sleep({wait});")
        s.run("await sleep(600);")
        state = s.js(f"[{win}.visible, {win}.opacity, {win}.scale_x, {win}.scale_y, {win}.translation_y]")
        ok(state == [True, 255, 1, 1, 0], f"the window wasn't put back whole: {state}")
        ok(s.js("Main.wm._minimizing.size + Main.wm._unminimizing.size + Main.wm._mapping.size") == 0, "an effect never ended")
        s.run(f"{win}.meta_window.delete(global.get_current_time()); await sleep(900);")
        ok(s.js("global.get_window_actors().length") == 0, "the closed window's actor is still there")
        quiet(s)


def check_super_tab():
    with Shell() as s:
        for app in ("Alpha", "Beta", "Gamma"):
            s.window(app)
        s.hold("Super_L")
        s.key("tab")
        s.run("await sleep(300);")
        ok(s.js("Main.modalCount") == 1, "Super+Tab opened nothing")
        s.hold("Super_L", False)
        s.run("await sleep(400);")
        ok(s.js("Main.modalCount") == 0, "the switcher kept its grab")
        ok("Beta" in s.js("global.display.focus_window.title"), "the last app wasn't picked")
        quiet(s)


def check_alt_tab_click():
    with Shell() as s:
        for app in ("Alpha", "Beta", "Gamma"):
            s.window(app)
        s.hold("Alt_L")
        s.key("tab")
        s.wait("Main.modalCount === 1", 3)
        grid = "global.stage.get_first_child().get_children().map(c => c._mkGrid).find(Boolean)"
        s.point(*middle(s, f"{grid}._cards[2]"), click=1)
        s.wait("Main.modalCount === 0 && global.display.focus_window.title === 'org.mktest.Alpha'", 3)
        s.hold("Alt_L", False)
        quiet(s)


def check_super_tab_windows():
    """An app with several windows: Down opens them, the arrows pick one, letting go goes to it; Up and Esc close the row."""
    grid = "global.stage.get_first_child().get_children().map(c => c._mkAppGrid).find(Boolean)"
    opened = f"!!{grid}?.expanded"
    with Shell() as s:
        for app, title in (("Alpha", "One"), ("Alpha", "Two"), ("Alpha", "Three"), ("Beta", "Alone")):
            s.window(app, title)
        s.hold("Super_L")
        s.key("tab")                                      # (Beta is in front: Alpha is the next app)
        s.wait("Main.modalCount === 1", 3)
        ok(s.js(f"{grid}._cards.map(c => c._more.visible)") == [False, True], "the chevron isn't on the app with three windows only")
        s.key("down")
        s.run("await sleep(300);")
        ok(s.js(opened) and s.js(f"{grid}._thumbs.length") == 3, "Down didn't open the windows")
        s.key("up")
        s.run("await sleep(300);")
        ok(not s.js(opened) and s.js("Main.modalCount") == 1, "Up didn't close the row only")
        s.key("down")
        s.run("await sleep(120);")
        s.key("esc")
        s.run("await sleep(300);")
        ok(not s.js(opened) and s.js("Main.modalCount") == 1, "Esc didn't close the row only")
        s.key("down")
        s.run("await sleep(120);")
        for _ in range(2):                                # (Three, Two, One: the latest used first)
            s.key("right")
            s.run("await sleep(120);")
        s.hold("Super_L", False)
        s.wait("Main.modalCount === 0 && global.display.focus_window.title === 'One'", 3)
        # the chevron and a window, with the pointer; and a window that closes while the row is open
        s.hold("Super_L")
        s.key("tab")
        s.wait("Main.modalCount === 1", 3)
        alpha = f"{grid}._cards.find(c => c._item.cachedWindows.length === 3)"
        s.point(*middle(s, f"{alpha}._more"), click=1)
        s.run("await sleep(300);")
        ok(s.js(opened), "a click on the chevron didn't open the windows")
        s.run("global.get_window_actors().map(a => a.meta_window).find(w => w.title === 'Three').delete(global.get_current_time());")
        s.wait(f"{grid}._thumbs.length === 2", 3)
        s.point(*middle(s, f"{grid}._thumbs[1]"), click=1)
        s.wait("Main.modalCount === 0 && global.display.focus_window.title === 'Two'", 3)
        s.hold("Super_L", False)
        # Tab held: one highlight, on the picked app when it settles
        s.hold("Super_L")
        for _ in range(9):
            s.key("tab")
        s.run("await sleep(300);")
        ok(s.js(f"(g => g._ring.x === g._cards[g._popup._selectedIndex].x)({grid})"), "the highlight isn't on the picked app")
        s.hold("Super_L", False)
        s.wait("Main.modalCount === 0", 3)
        # Alt+Tab: the same card and highlight
        look = "(n => [n.get_border_radius(St.Corner.TOPLEFT), n.get_background_color().alpha])({}.get_theme_node())"
        s.hold("Alt_L")
        s.key("tab")
        s.wait("Main.modalCount === 1", 3)
        s.run("await sleep(300);")
        panel = "Main.uiGroup.get_children().find(c => c.style_class === 'mk-switch-panel')"
        ok(s.js(look.format(panel)) in ([20, 224], [20, 225]), f"Alt+Tab's card: {s.js(look.format(panel))}")
        ok(s.js(look.format(f"{panel}.get_children().find(c => c.style_class === 'mk-switch-ring')")) in ([16, 30], [16, 31]), "Alt+Tab's highlight")
        s.hold("Alt_L", False)
        s.wait("Main.modalCount === 0", 3)
        quiet(s)


def contrast(a, b):
    """The WCAG contrast of two opaque colours."""
    def light(c):
        return sum(k * (v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4) for k, v in zip((0.2126, 0.7152, 0.0722), (n / 255 for n in c)))
    high, low = sorted((light(a), light(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def check_quick_settings():
    """Opened and closed faster than it animates, it ends as the last call says, fully drawn."""
    with Shell() as s:
        out = s.run(f"""const m = {QS}.menu;
            for (let i = 0; i < 14; i++) {{ m.open(); await sleep(i % 3 ? 15 : 60); m.close(); await sleep(i % 2 ? 10 : 50); }}
            m.open(); await sleep(500);
            const box = m._boxPointer;
            return [box.opacity, box.visible, m.isOpen, box.scale_x, box.scale_y];""", 30)
        ok(out == [255, True, True, 1, 1], f"half-open: {out}")
        names = s.js(f"{QS}.menu._grid.get_children().filter(c => c.visible).map(c => c.constructor.name)")
        gone = {"DoNotDisturbToggle", "CaffeineToggle", "MkDeepFocusToggle", "NightLightToggle", "DeepToggle"} & set(names)
        ok(not gone, f"in Quick Settings and in the island too: {gone}")
        # Night Light: the tile switches it, its menu (and nothing else) holds the warmth
        color = "new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'})"
        s.run(f"globalThis.__night = {QS}.menu._grid.get_children().find(c => c.constructor.$gtype.name === 'MkNightLightToggle');"
              "__night.visible = true; await sleep(300);")
        off = s.js("(c => [c.red, c.green, c.blue, c.alpha])(__night._box.get_first_child().get_theme_node().get_background_color())")
        ok(off[:3] == [255] * 3 and off[3] < 20, f"off isn't a dark tile: {off}")
        s.point(*middle(s, "__night._box.get_first_child()"), click=1)
        s.wait(f"{color}.get_boolean('night-light-enabled') && __night.checked", 3)
        s.run("await sleep(300);")
        on = s.js("(c => [c.red, c.green, c.blue, c.alpha])(__night._box.get_first_child().get_theme_node().get_background_color())")
        text = s.js("(c => [c.red, c.green, c.blue, c.alpha])(__night._box.get_first_child().get_theme_node().get_foreground_color())")
        ok(on[3] == 255 and contrast(on, text) > 4.5, f"on isn't solid with readable text: {on} {text}")
        s.point(*middle(s, "__night._menuButton"), click=1)
        s.wait("__night.menu.isOpen", 3)
        s.run("await sleep(400);")
        x, y, w = s.js("(a => [...a.get_transformed_position(), a.width])(__night._warmth)")
        s.point(x + w * 0.9, y + 8, click=1)
        s.wait(f"{color}.get_uint('night-light-temperature') < 2400", 3)
        ok(s.js(f"{QS}.menu._grid.get_children().every(c => c.accessible_name !== 'Night Light warmth')"), "a loose warmth slider")
        heights = s.js(f"{QS}.menu._grid.get_children().filter(c => c.visible && c.slider).map(c => c.slider.height)")
        ok(len(set(heights)) <= 1, f"sliders of different heights: {heights}")
        s.key("esc")
        ok(s.js("Main.panel._rightBox.get_children().filter(c => c.visible).length") > 0, "an empty right side")
        s.key("esc")
        s.run("await sleep(400);")
        ok(s.js("Main.modalCount") == 0, "the menu kept its grab")
        quiet(s)


TILE = f"(b => b.visible && b.width > 0 && b.opacity > 0)(Main.extensionManager.lookup('{INDICATOR}').stateObj._media._button.container)"


def check_media():
    """Without the engine a player's tile comes and goes with it: stopped, quit or killed, nothing of it stays."""
    with Shell(extensions=(INDICATOR,)) as s:
        ok(not s.js(TILE), "a media tile without a player")
        first = s.player()
        s.wait(TILE)
        first.stdin.write("Stopped\n")
        s.wait(f"!{TILE}", 3)
        first.stdin.write("Playing\n")
        s.wait(TILE, 3)
        first.kill()                                    # (it can't say goodbye: only its name leaves the bus)
        s.wait(f"!{TILE}", 3)
        s.player("vlc", "Another song")
        s.wait(TILE)
        quiet(s)


def check_now_playing():
    """With the engine the song is in the centre capsule, never on the right too: it opens under the pointer, its buttons
    work, and paused, stopped, quit or killed the capsule is the clock again. None on the lock screen."""
    np = "Main.panel._mkNowPlaying"
    capsule = "Main.panel._centerBox.width"
    shown = f"({np}.actor.visible && {np}._pill.width > 40 && {np}.actor.get_parent() === Main.panel._centerBox)"
    with Shell() as s:
        s.run("await sleep(500);")
        clock = s.js(capsule)
        clean = f"(!{np}.actor.visible && {capsule} === {clock} && !{TILE})"
        ok(s.js(clean), "something plays without a player")
        first = s.player(title="After Dark")
        s.wait(shown)
        s.run("await sleep(400);")
        ok(s.js(f"{np}._title.text") == "After Dark" and not s.js(TILE), "not the title in the capsule alone")
        middle_of = "(([x, w]) => Math.abs(x + w / 2 - 960))([Main.panel._centerBox.get_transformed_position()[0], Main.panel._centerBox.width])"
        ok(s.js(middle_of) < 4, "the capsule isn't in the middle")
        s.point(*middle(s, f"{np}._pill"))
        s.run("await sleep(400);")
        ok(s.js(f"{np}._controls.visible && {np}._controls.width > 40"), "no buttons under the pointer")
        s.point(*middle(s, f"{np}._controls.get_children()[2]"), click=1)
        s.wait(f"{np}._title.text === 'After Dark+' && {shown}", 3)
        s.point(*middle(s, f"{np}._face"), click=1)     # (the full player hangs from the capsule)
        s.wait("Main.modalCount === 1", 3)
        s.key("esc")
        s.wait("Main.modalCount === 0", 3)
        s.run("await sleep(1200);")
        s.point(*middle(s, f"{np}._pill"))
        s.point(*middle(s, f"{np}._play"), click=1)
        s.wait(clean, 3)                                # (paused)
        s.point(300, 600)
        first.stdin.write("Playing\n")
        s.wait(shown, 3)
        s.run(f"{ISLAND}.show({{text: 'Volume', level: 0.5}}); await sleep(2600);")
        ok(s.js(f"{np}.actor.opacity") == 255 and s.js(shown), "a notice in the island took the song away")
        first.kill()
        s.wait(clean, 3)
        s.player("vlc", "Another song")
        s.wait(shown)
        s.disable(ENGINE)                               # (its capsule goes: the tile takes over, and back)
        s.wait(TILE, 4)
        s.enable(ENGINE)
        s.wait(f"{shown} && !{TILE}", 6)
        if os.path.isdir("/run/systemd/seats"):
            s.run("Main.screenShield.lock(false); await sleep(900);", 30)
            ok(not s.js(f"{TILE} && Main.panel.visible && Main.panel.mapped && Main.panel.get_paint_opacity() > 0"),
               "the media tile is on the lock screen")
            ok(s.js("Main.panel._centerBox.get_children().every(c => !c.has_style_class_name?.('mk-np'))"), "the song is on the lock screen")
            s.run("Main.screenShield.deactivate(false); await sleep(1200);", 30)
            s.wait(shown, 3)
        quiet(s)


def check_control_card():
    """Super+I, or a click on the capsule's time or song: the dial turns by key, wheel and drag, the switches show and change
    the real thing, the record turns only while it plays and is seen. The date opens the calendar tab of the same card."""
    card, date = "Main.panel._mkControlCard", "Main.panel.statusArea.dateMenu"
    level = "Main.brightnessManager.globalScale.value"
    opened, closed = f"{card}.isOpen && Main.modalCount === 1", f"!{card}.isOpen && Main.modalCount === 0"
    deck = "Main.panel._mkDeck"
    dial = f"(([x, y]) => [x + 88, y + 88])({card}._dial.get_transformed_position())"
    with Shell() as s:
        s.run((HERE / "backlight.js").read_text())
        s.run(f"{level} = 0.5; await sleep(300);")
        s.wait(f"!!{card} && Main.modalCount === 0", 10)
        s.key("super+i")
        s.wait(opened)
        s.run("await sleep(300);")
        s.key("2")
        ok(s.js(f"{card}._caption.text") == "Brightness", "2 isn't brightness")
        s.key("right")
        ok(abs(s.js(level) - 0.55) < 0.011, f"Right: {s.js(level)}")
        s.key("left")
        s.key("left")
        ok(abs(s.js(level) - 0.45) < 0.011, f"Left twice: {s.js(level)}")
        x, y = s.js(dial)
        s.point(x, y - 80, scroll=-2)
        ok(abs(s.js(level) - 0.55) < 0.011, f"the wheel over the dial: {s.js(level)}")
        s.point(x, y - 80, click=1)
        ok(abs(s.js(level) - 0.5) < 0.02, f"a click at the top of the ring: {s.js(level)}")
        s.run(f"""const now = () => GLib.get_monotonic_time(), to = async (dx, dy) => {{
                __ptr.notify_absolute_motion(now(), {x} + dx, {y} + dy); await sleep(40); }};
            await to(0, -80); __ptr.notify_button(now(), 1, Clutter.ButtonState.PRESSED); await sleep(40);
            await to(40, -69); await to(80, 0); await to(57, 57); await to(10, 90); await to(-57, 57);
            __ptr.notify_button(now(), 1, Clutter.ButtonState.RELEASED); await sleep(100);""")
        ok(s.js(level) > 0.98 and s.js(f"{card}._drag === null"), f"dragged past the end it isn't at 100 %: {s.js(level)}")
        # the switches
        dnd = "new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'})"
        s.run(f"{card}._settings.set_string('island-profile', 'Chill'); await sleep(300);")
        quiet_button = f"{card}._switches.find(x => x.id === 'quiet').button"
        ok(not s.js(f"{quiet_button}.has_style_pseudo_class('checked')"), "Quiet is lit while notifications are on")
        s.point(*middle(s, quiet_button), click=1)
        s.wait(f"!{dnd}.get_boolean('show-banners') && {quiet_button}.has_style_pseudo_class('checked')", 3)
        s.run(f"{dnd}.set_boolean('show-banners', true);")           # (changed elsewhere: it follows)
        s.wait(f"!{quiet_button}.has_style_pseudo_class('checked')", 3)
        # the pointer over the time (it's part of the calendar's button) keeps the card; over the date, the calendar
        s.point(*middle(s, "Main.panel._mkClockTime"))
        s.run("await sleep(300);")
        ok(s.js(opened), "moving over the time closed the card")
        s.key("esc")
        s.wait(closed)
        s.point(*middle(s, "Main.panel._mkClockTime"), click=1)
        s.wait(opened, 3)
        s.key("esc")
        s.wait(closed)
        s.point(*middle(s, "Main.panel._mkClockDate"), click=1)
        s.wait(f"{date}.menu.isOpen && {deck}.tab === 'calendar' && !{card}.isOpen && Main.modalCount === 1", 3)
        s.key("super+i")
        s.wait(opened, 3)
        s.point(60, 900, click=1)
        s.wait(closed, 3)
        # the wheel over the closed capsule: with Shift, brightness
        s.run(f"{level} = 0.5; await sleep(200);")
        s.hold("Shift_L")
        s.point(*middle(s, "Main.panel._mkClockTime"), scroll=1)
        s.hold("Shift_L", False)
        ok(abs(s.js(level) - 0.45) < 0.011, f"Shift and the wheel over the capsule: {s.js(level)}")
        # the record (GNOME switches animations off without a GPU, and then it stays still: on again here)
        s.run("St.Settings.get().uninhibit_animations(); await sleep(100);")
        big, tiny = f"{card}._disc.turning", "Main.panel._mkNowPlaying._disc.turning"
        player = s.player(title="After Dark")
        s.wait(tiny)
        ok(not s.js(big), "the big record turns behind a closed card")
        s.key("super+i")
        s.wait(f"{big} && {card}._title.text === 'After Dark' && {card}._position === 30000000", 4)
        turned = s.js(f"{card}._disc._face.rotation_angle_z")
        s.run("await sleep(400);")
        ok(s.js(f"{card}._disc._face.rotation_angle_z") != turned, "it says it turns, but it doesn't")
        s.key("space")
        s.wait(f"!{big} && !{tiny}", 3)
        s.run("await sleep(9000);")                    # (a paused player stays in the open card)
        ok(s.js(f"{card}._title.text") == "After Dark", "the paused song left the open card")
        s.key("space")
        s.wait(big, 3)
        s.key("esc")
        s.wait(f"!{big} && {tiny}", 3)
        player.kill()
        s.wait(f"!{tiny}", 4)
        quiet(s)


def check_island_keys():
    """The island by keyboard only: Super+I opens and closes it with the keyboard inside, Tab goes round its zones, arrows
    move and turn, Enter presses, T and the pill change the set of actions, Esc gives the keyboard back to the window.
    It opens and closes smoothly, turns round halfway, and never leaves anything over the desktop."""
    card, deck, level = "Main.panel._mkControlCard", "Main.panel._mkDeck", "Main.brightnessManager.globalScale.value"
    opened, closed = f"{card}.isOpen && Main.modalCount === 1", f"!{card}.isOpen && Main.modalCount === 0"
    box = f"{deck}.menu.actor"
    focus = f"(f => f === {card}._dial ? 'dial' : f === {card}._seek ? 'seek' : f?.accessible_name ?? '')(global.stage.get_key_focus())"

    def tools(home):
        for name in ("mk-notes", "mine"):
            path = home / f".local/bin/{name}"
            path.write_text(f'#!/bin/sh\necho "$@" > "{home}/{name}.ran"\n')
            path.chmod(0o755)

    with Shell(setup=tools) as s:
        s.run((HERE / "backlight.js").read_text())
        s.run(f"St.Settings.get().uninhibit_animations(); {level} = 0.5; await sleep(200);")
        s.window("Alpha")
        window = s.js("global.display.focus_window.get_title()")
        s.player(title="After Dark")
        s.wait("Main.panel._mkNowPlaying.actor.visible")
        # open: it comes in from just above, a little smaller, and lands whole (slowed down: a loaded machine may draw no
        # frame at all within the real 180 ms)
        s.run(f"""St.Settings.get().slow_down_factor = 4; globalThis.__seen = []; const a = {box}, note = () => __seen.push([a.scale_x, a.translation_y, a.opacity]);
            globalThis.__seenId = a.connect('notify::opacity', note);""")
        s.key("super+i")
        s.wait(opened)
        s.wait(f"{box}.scale_x === 1 && {box}.opacity === 255 && {box}.translation_y === 0", 3)
        seen = s.js("__seen")
        ok(any(0.95 < x < 0.999 and -8.1 < y < 0 and 0 < o < 255 for x, y, o in seen), f"it doesn't glide open: {seen[:8]}")
        s.run(f"St.Settings.get().slow_down_factor = 1; {box}.disconnect(__seenId); await sleep(150);")
        ok(s.js(focus) == "dial", f"the keyboard isn't on the dial: {s.js(focus)}")
        # the dial
        s.key("2")
        s.key("right")
        ok(abs(s.js(level) - 0.55) < 0.011, f"Right: {s.js(level)}")
        s.key("shift+right")
        ok(abs(s.js(level) - 0.56) < 0.006, f"Shift+Right: {s.js(level)}")
        s.key("down")
        ok(s.js(f"{card}._caption.text") == "Song", "Down isn't the next thing the dial turns")
        # the player
        s.key("tab")
        ok(s.js(focus) == "Pause", f"Tab from the dial: {s.js(focus)}")
        s.key("up")
        ok(s.js(focus) == "seek", f"Up from the buttons: {s.js(focus)}")
        s.wait(f"{card}._position === 30000000", 4)
        # (with an answer still on its way: where the song was before the seek must not pull the bar back)
        s.run(f"""const src = Main.panel._mkMediaSource;
            src.position = cb => {{ globalThis.__late = cb; }}; {card}._askPosition(); delete src.position;""")
        s.key("right")
        s.run("__late(30000000);")
        ok(s.js(f"{card}._position") == 35000000, f"a late answer undid the seek: {s.js(f'{card}._position')}")
        s.run(f"{card}._askPosition(); await sleep(200);")
        ok(s.js(f"{card}._position") == 35000000, "the player didn't seek")
        s.key("down")
        s.key("left")
        ok(s.js(focus) == "Previous", f"Down and Left from the seek bar: {s.js(focus)}")
        s.key("right")
        s.key("enter")
        s.wait(f"{card}._play.accessible_name === 'Play'", 3)
        # the actions: arrows between them, Enter presses
        s.key("tab")
        ok(s.js(focus) == "Snip", f"Tab from the player: {s.js(focus)}")
        s.key("right")
        s.key("down")
        ok(s.js(focus) == "Quick Note", f"Right and Down: {s.js(focus)}")
        # the header: the tabs and the pill
        s.key("tab")
        ok(s.js(focus) == "Island", f"Tab from the actions: {s.js(focus)}")
        for _ in range(3):
            s.key("right")
        s.key("enter")
        s.wait(f"{card}._pill._mkLabel.text === 'Study' && {card}._switches[3].id === 'exam'", 2)
        s.key("tab")
        ok(s.js(focus) == "dial", f"Tab from the header: {s.js(focus)}")
        s.key("t")
        s.wait(f"{card}._pill._mkLabel.text === 'Chill'", 2)
        s.run("await sleep(250);")
        dnd = "new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'}).get_boolean('show-banners')"
        s.key("shift+tab")
        s.key("shift+tab")
        ok(s.js(focus) == "Shuffle", f"Shift+Tab twice: {s.js(focus)}")
        s.key("right")
        s.key("space")
        s.wait(f"!{dnd} && {card}._switches[1].button.has_style_pseudo_class('checked')", 2)
        s.key("space")
        s.wait(dnd, 2)
        # the other tabs and back
        s.key("bracketright")
        s.wait(f"{deck}.tab === 'calendar'", 2)
        s.key("bracketleft")
        s.wait(f"{deck}.tab === 'controls' && {focus} === 'dial'", 2)
        if os.environ.get("MK_SHOTS"):
            s.run("await sleep(300);")
            s.shot(f"{os.environ['MK_SHOTS']}/island.png")
        # an action of your own closes the island and runs
        mine = "[['Mine', ['command:Mine|~/.local/bin/mine \"one two\"', 'gone', 'note']]]"
        s.run(f"{card}._settings.set_value('island-profiles', new GLib.Variant('a(sas)', {mine})); await sleep(250);")
        ok(s.js(f"{card}._switches.map(x => x.name)") == ["Mine", "Quick Note", "", "", "", ""], "your own set isn't shown")
        s.key("tab")
        s.key("tab")
        s.key("enter")
        s.wait(closed, 3)
        wait(lambda: (s.home / "mine.ran").exists(), "your own command didn't run")
        ok((s.home / "mine.ran").read_text().strip() == "one two", "its words were split")
        # Esc: the window has the keyboard again
        s.key("super+i")
        s.wait(opened)
        s.key("esc")
        s.wait(closed)
        s.wait(f"global.display.focus_window?.get_title() === '{window}' && global.stage.get_key_focus() === null", 3)
        # fast on and off, then nothing is left that takes a click
        for _ in range(9):
            s.key("super+i")
        s.run("await sleep(500);")
        if s.js(f"{card}.isOpen"):
            s.key("super+i")
        s.wait(f"{closed} && !{box}.visible", 3)
        s.key("super+i")
        s.wait(opened)
        s.key("super+i")
        s.wait(closed)
        s.wait(f"!{box}.visible", 2)
        ok(not s.js(f"{box}.contains(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, 960, 200))"), "something is still over the desktop")
        quiet(s)


def check_island_tabs():
    """The opened island: all of the capsule opens it; its three tabs are one size, on the screen and with nothing over
    anything else; a task is added, ticked and deleted in the calendar, any day of the month; a new song slides in."""
    deck, cal = "Main.panel._mkDeck", "Main.panel.statusArea.dateMenu._calendar"
    box = "(a => { const [x, y] = a.get_transformed_position(); return [x, y, x + a.width, y + a.height].map(Math.round); })"
    store = "JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${GLib.get_user_data_dir()}/mk-workstation/companion.json`)[1])).tasks"
    task = "(w => [...function* f(a) { if (a.has_style_class_name?.(w)) yield a; for (const c of a.get_children()) yield* f(c); }(Main.panel._mkDeck.agenda)])"
    for size in ("1366x768", "1536x864"):               # (1080p at 125 % is 1536 x 864)
        width, height = (int(n) for n in size.split("x"))
        with Shell(size=size) as s:
            s.run("St.Settings.get().uninhibit_animations(); await sleep(100);")
            s.player(title="After Dark")
            s.wait("Main.panel._mkNowPlaying.actor.visible")
            s.run("await sleep(400);")
            # the capsule's far left, its middle and its far right
            left, top, right, bottom = s.js(f"{box}(Main.panel._centerBox)")
            for x in (left + 4, (left + right) // 2, right - 4):
                s.point(x, (top + bottom) // 2, click=1)
                s.wait(f"{deck}.isOpen", 3)
                s.key("esc")
                s.wait("Main.modalCount === 0", 3)
            widths = set()
            for tab in ("controls", "calendar", "notifications"):
                s.run(f"{deck}.open('{tab}'); await sleep(450);")
                ok(s.js(f"{deck}.tab") == tab and s.js(f"{deck}._pages.opacity") == 255, f"{tab} isn't shown")
                x1, y1, x2, y2 = s.js(f"{box}({deck}.menu.box)")
                ok(x1 >= 0 and x2 <= width and y2 <= height, f"{tab} leaves a {size} screen: {x1, y1, x2, y2}")
                ok(abs((x1 + x2) / 2 - width / 2) < 4, f"{tab} isn't under the capsule")
                widths.add(x2 - x1)
                parts = s.js(f"{deck}._parts.{tab}.map({box})")
                ok(all(p[0] >= x1 and p[2] <= x2 and p[1] >= y1 and p[3] <= y2 for p in parts), f"{tab} spills over its card")
                ok(all(a[2] <= b[0] for a, b in zip(parts, parts[1:])), f"{tab}: its columns overlap: {parts}")
                spill = s.js(f"""{deck}._parts.{tab}.flatMap(p => {{ const o = {box}(p); return p.get_children().filter(c => c.visible && c.width).map({box})
                    .filter(c => c[0] < o[0] - 1 || c[2] > o[2] + 1 || c[3] > o[3] + 1); }})""")
                ok(not spill, f"{tab}: something is bigger than its column: {spill}")
            ok(len(widths) == 1, f"the tabs differ in width: {widths}")
            s.key("ctrl+tab")
            s.wait(f"{deck}.tab === 'controls'", 3)
            # a task: typed, saved with a chip, ticked, deleted
            s.key("esc")
            s.wait("Main.modalCount === 0", 3)
            s.key("super+alt+a")
            s.wait(f"{deck}.isOpen && {deck}.tab === 'calendar'", 3)
            s.run("global.stage.get_key_focus().set_text('Water the plants'); await sleep(300);")
            s.point(*middle(s, f"{task}('mk-cal-chip')[0]"), click=1)
            s.wait(f"{task}('mk-cal-queue-card').length === 1", 3)
            s.point(*middle(s, f"{task}('mk-cal-check')[0]"), click=1)
            s.wait(f"{store}[0].done && {task}('mk-cal-checked').length === 1", 3)
            s.point(*middle(s, f"{task}('mk-cal-remove')[0]"), click=1)
            s.wait(f"{store}.length === 0 && {task}('mk-cal-queue-empty')[0]?.text === 'No tasks scheduled for this day'", 3)
            # the day after, by the arrow; then a day of the month
            day = s.js(f"{cal}._selectedDate.getTime()")
            s.point(*middle(s, f"{task}('mk-cal-step')[1]"), click=1)
            s.wait(f"Math.round(({cal}._selectedDate.getTime() - {day}) / 864e5) === 1", 3)
            s.point(*middle(s, f"{cal}._buttons[10]"), click=1)
            s.wait(f"{cal}._selectedDate.toDateString() === {cal}._buttons[10]._date.toDateString()", 3)
            # another song: the title slides in, on time, and lands where it belongs
            s.run(f"{deck}.open('controls'); await sleep(300);")
            title = "Main.panel._mkControlCard._title"
            s.key("n")
            s.wait(f"{title}.text === 'After Dark+'", 3)
            s.wait(f"{title}.opacity === 255 && {title}.translation_x === 0", 2)
            quiet(s)


def check_shortcuts_list():
    """Super+/ opens on a few essentials, has the rest in tabs, finds any by typing, changes a key in its row, and lets go of everything."""
    hud = f"Main.extensionManager.lookup('{ENGINE}').stateObj._hud"
    seen = f"{hud}._lines.map(l => l.label + ' = ' + l.keys[0])"
    wm = "new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'})"
    opened, closed = f"{hud}.isOpen && Main.modalCount === 1", f"!{hud}.isOpen && Main.modalCount === 0"
    tab = f"{hud}._tab"

    def names(home):
        folder = home / ".local/share/mk-workstation/config"
        folder.mkdir(parents=True)
        (folder / "shortcuts.conf").write_text((HERE.parent.parent / "config/shortcuts.conf").read_text())
        shutil.copytree(HERE.parent.parent / "lib", home / ".local/share/mk-workstation/lib", ignore=shutil.ignore_patterns("__pycache__"))
        bin_dir = home / ".local/bin"
        bin_dir.mkdir(parents=True, exist_ok=True)
        (bin_dir / "show-shortcuts").write_text(f'#!/bin/sh\necho "$@" > "{home}/asked"\n')
        (bin_dir / "python3").write_text(f'#!/bin/sh\nunset GI_TYPELIB_PATH\nexec {sys.executable} "$@"\n')      # (a shell from nix leaks its own)
        for tool in ("show-shortcuts", "python3"):
            (bin_dir / tool).chmod(0o755)

    def shot(s, name):
        if os.environ.get("MK_SHOTS"):
            s.run("await sleep(300);")
            s.shot(f"{os.environ['MK_SHOTS']}/{name}.png")

    media = "org/gnome/settings-daemon/plugins/media-keys"
    custom = {i: f"/{media}/custom-keybindings/mk-{i}/" for i in ("terminal", "gone")}
    settings = {media: {"custom-keybindings": str(list(custom.values()))},
                custom["terminal"][1:-1]: {"name": "'Terminal'", "command": "'/bin/sh'", "binding": "'<Control><Alt>t'"},
                custom["gone"][1:-1]: {"name": "'Gone'", "command": "'~/.local/bin/not-here --now'", "binding": "'<Super>F7'"}}
    with Shell(setup=names, settings=settings) as s:
        s.window("Alpha")
        s.key("super+slash")
        s.wait(opened, 3)
        lines = s.js(seen)
        ok(10 <= len(lines) <= 15, f"{len(lines)} rows at first: {lines}")
        ok(lines[0] == "Command palette = Super Space" and "Terminal = Ctrl Alt T" in lines, lines)
        ok(s.js(f"{hud}._scroll.vadjustment.upper <= {hud}._scroll.vadjustment.page_size"), "the essentials need scrolling")
        ok(s.js(f"{hud}._lines.every(l => l.actor.width > 380 && l.actor.width < 480)"), "the columns aren't even")
        shot(s, "keys")
        height = s.js(f"{hud}._panel.height")
        # Tab, arrows in the empty search, and a click: the tabs
        s.key("tab")
        ok(s.js(tab) == "island" and "Dynamic Island = Super I" in s.js(seen) and "Mute = M" in s.js(seen), s.js(seen))
        s.key("right")
        ok(s.js(tab) == "windows" and "Go to workspace 1 = Super Home" in s.js(seen) and "Overview = 3 fingers ↑" in s.js(seen), s.js(seen))
        shot(s, "keys-windows")
        s.key("shift+tab")
        s.key("left")
        ok(s.js(tab) == "essentials", "no way back")
        s.point(*middle(s, f"{hud}._pills.get('shots')"), click=1)
        ok(s.js(tab) == "shots" and "Pin = P" in s.js(seen), s.js(seen))
        s.point(*middle(s, f"{hud}._pills.get('all')"), click=1)
        every = s.js(seen)
        ok(len(every) > 50 and s.js(f"{hud}._panel.height") == height, f"{len(every)} rows, {height} px tall, then {s.js(f'{hud}._panel.height')}")
        wait(lambda: not any("Gone" in line for line in s.js(seen)), "a program that isn't there is listed")
        ok(not any(line.startswith(("Snap left half", "Center window")) for line in every), "keys of an extension that's off are listed")
        shot(s, "keys-all")
        # typing searches everything; Esc empties it, then closes
        s.point(*middle(s, f"{hud}._pills.get('essentials')"), click=1)
        for key in "shuffle":
            s.key(key)
        ok(s.js(seen) == ["Shuffle the wallpaper = Super Shift W"], f"typing shuffle: {s.js(seen)}")
        s.key("esc")
        ok(s.js(opened) and s.js(f"{hud}._lines.length") == len(lines), "Esc didn't empty the search first")
        # the arrows go round the rows, Enter asks for a key right there
        s.key("down")
        s.key("right")
        s.key("down")
        ok(s.js(f"{hud}._lines.findIndex(l => l.actor.has_key_focus())") == 3, "the arrows don't follow the columns")
        s.key("up")
        s.key("up")
        ok(s.js(f"{hud}._entry.clutter_text.has_key_focus()"), "no way back up to the search")
        s.point(*middle(s, f"{hud}._lines.find(l => l.label === 'Close window').actor"), click=1)
        s.wait(f"!!{hud}._ask && Main.modalCount === 2", 3)
        shot(s, "keys-ask")
        s.key("super+i")                              # (taken: it says so, and opens no island)
        ok(s.js("Main.modalCount") == 2 and "Dynamic Island" in s.js(f"{hud}._foot.text"), s.js(f"{hud}._foot.text"))
        s.key("k")
        ok(s.js(f"!!{hud}._ask"), "a letter alone was taken")
        s.key("super+shift+F9")
        s.wait(f"!{hud}._ask && {wm}.get_strv('close')[0] === '<Super><Shift>F9'", 10)
        s.wait(f"{hud}._lines.some(l => l.label === 'Close window' && l.keys[0] === 'Super Shift F9')", 5)
        ok("close" in (s.home / ".config/mk-workstation/shortcuts.conf").read_text(), "a sync would undo it")
        s.key("slash")
        s.key("BackSpace")
        s.key("super+slash")                          # (the key closes it too)
        s.wait(closed, 3)
        ok(not (s.home / "asked").exists(), "it opened a window for that")
        # a key changed in Settings is the key it shows; two actions on it are marked
        s.run(f"{wm}.set_strv('close', ['<Super><Shift>w']);")
        s.key("super+slash")
        s.wait(opened, 3)
        ok(s.js(f"{hud}._all.filter(l => l.clash && l.keys.includes('Super Shift W')).length") == 2, "a clash isn't marked")
        s.key("esc")
        s.wait(closed, 3)
        # a module that's off has no keys to list; asking and then closing leaves nothing held
        s.run(f"{hud}._settings.set_strv('disabled-modules', ['radialWheel']); await sleep(1500);")
        s.key("super+slash")
        s.wait(opened, 3)
        ok(not s.js(f"{hud}._all.some(l => l.id?.endsWith('radial-wheel'))"), "a key of a module that's off is listed")
        s.key("down")
        s.key("enter")
        s.wait(f"!!{hud}._ask", 3)
        s.run(f"{hud}.close();")
        s.wait(closed, 3)
        s.key("super+slash")
        s.wait(opened, 3)
        s.point(20, 700, click=1)
        s.wait(closed, 3)
        s.wait("global.display.focus_window?.title === 'org.mktest.Alpha'", 3)
        quiet(s)


def check_move_to_workspace():
    """Super+Shift+Right and Left take the window to the next desktop and back, with you; a new one is made at the end, and
    Super+Right still tiles."""
    focus = "global.display.focus_window"
    at = "global.workspace_manager.get_active_workspace_index()"
    many = "global.workspace_manager.n_workspaces"
    keys = {}
    for line in (HERE.parents[1] / "config/shortcuts.conf").read_text().splitlines():
        if "wm.keybindings" in line and not line.startswith("#"):
            _group, _label, target, accels = (part.strip() for part in line.split("|"))
            keys[target.split()[1]] = str([k.strip() for k in accels.split(",") if k.strip()] or "@as []")
    with Shell(settings={"org/gnome/mutter": {"dynamic-workspaces": "true"}, "org/gnome/desktop/wm/keybindings": keys}) as s:
        for name in ("Alpha", "Beta"):
            s.window(name)
        s.wait(f"{focus}?.title === 'org.mktest.Beta'", 5)
        s.run("await sleep(600);")
        ok(s.js(many) == 2, f"{s.js(many)} desktops")
        for step, (index, count) in (("right", (1, 3)), ("left", (0, 2)), ("right", (1, 3))):
            s.key(f"super+shift+{step}")
            s.wait(f"{at} === {index} && {many} === {count} && {focus}?.title === 'org.mktest.Beta' && {focus}.get_workspace().index() === {index}", 4)
            s.run("await sleep(500);")
        ok(s.js("Main.wm._workspaceAnimation?._switchData == null"), "the slide never ended")
        s.key("super+right")
        s.run("await sleep(500);")
        ok(s.js(f"{at} === 1 && {focus}.get_frame_rect().x > 900"), "Super+Right doesn't tile any more")
        quiet(s)


def check_focus_ring():
    """An outline round a floating window, inside the work area; none on a window as big as the screen that doesn't call itself
    maximized (Spotify): only its top edge showed, a blue line under the bar."""
    ring = "global.window_group.get_children().find(c => c.name === 'mk-focus-ring')"
    with Shell() as s:
        s.window("Alpha")
        s.wait(f"{ring}.visible")
        place = "const w = global.display.focus_window, a = w.get_work_area_current_monitor(); w.move_resize_frame(true, a.x, a.y, {}, a.height); await sleep(500);"
        s.run(place.format("a.width"))
        ok(not s.js("global.display.focus_window.maximized_horizontally") and not s.js(f"{ring}.visible"), "a blue line under the bar")
        s.run(place.format("a.width / 2"))
        ok(s.js(f"{ring}.visible && {ring}.y >= global.display.focus_window.get_work_area_current_monitor().y"),
           "the outline of a tiled window reaches into the bar")
        # its look, live, from the settings
        key = lambda name, value: s.run(f"Main.extensionManager.lookup('{ENGINE}').stateObj._settings.set_value('{name}', new GLib.Variant({value})); await sleep(300);")
        border = f"(n => [n.get_border_width(St.Side.LEFT), n.get_border_color(St.Side.LEFT)])({ring}.get_theme_node()).map(v => v.alpha === undefined ? v : [v.red, v.green, v.blue, v.alpha])"
        width, colour = s.js(border)
        ok(width == 1 and 60 <= colour[3] <= 90, f"the default isn't a subtle hairline: {width} px, {colour}")
        key("focus-ring-style", "'s', 'accent'")
        key("focus-ring-color", "'s', '#5ac8fa'")
        key("focus-ring-width", "'i', 3")
        key("focus-ring-opacity", "'i', 80")
        ok(s.js(border) == [3, [90, 200, 250, 204]], f"the accent border: {s.js(border)}")
        key("focus-ring-style", "'s', 'glow'")
        ok(s.js(f"{ring}.get_n_children()") == 5, "no glow")
        key("focus-ring-style", "'s', 'off'")
        ok(not s.js(f"{ring}.visible"), "off, and still there")
        key("focus-ring-style", "'s', 'hairline'")
        ok(s.js(f"{ring}.visible && {ring}.get_n_children() === 0"), "the hairline didn't come back")
        s.run("global.display.focus_window.maximize(); await sleep(600);")
        ok(not s.js(f"{ring}.visible"), "a border on a maximized window")
        quiet(s)


def check_snap():
    """Super+Z, 1 on a maximized window: let go first, then exactly its half, inside the work area, the first time."""
    with Shell() as s:
        s.window("Alpha")
        s.window("Beta")
        s.run("global.display.focus_window.maximize();")
        s.wait("global.display.focus_window.is_maximized() && global.display.focus_window.get_frame_rect().width > 1800", 5)
        s.key("super+z")
        s.wait("Main.modalCount === 1", 5)       # (a 1 pressed before the card is up goes to the window)
        s.key("1")
        s.run("await sleep(1500);")
        frame, area = s.js("""(w => { const f = w.get_frame_rect(), a = w.get_work_area_current_monitor();
            return [[f.x, f.y, f.width, f.height], [a.x, a.y, a.width, a.height]]; })(global.display.focus_window)""")
        state = s.js("(w => ({window: w.get_title(), maximized: w.is_maximized(), grabs: Main.modalCount}))(global.display.focus_window)")
        ok(abs(frame[2] - area[2] / 2) < 30 and abs(frame[3] - area[3]) < 40, f"not a half: {frame} of {area}, {state}")
        ok(frame[1] >= area[1] and frame[1] + frame[3] <= area[1] + area[3], f"outside the work area: {frame} of {area}")
        ok(s.js("Main.modalCount") == 0, "the layouts kept their grab")
        quiet(s)


def check_clipboard():
    with Shell() as s:
        s.window("Alpha")
        s.run("""const c = St.Clipboard.get_default(), set = t => c.set_text(St.ClipboardType.CLIPBOARD, t);
            for (let i = 0; i < 40; i++) { set(`Entry ${i}, some words`); await sleep(15); }
            await sleep(700);""", 30)
        ok(s.js(f"{CLIP}._items.length") == 40, "copies were missed")
        s.wait(f"{CLIP}._cards.size === 40 && !{CLIP}._warmId", 10)       # (built 5 s after login, while idle)
        ok(not s.js(f"{CLIP}._root.visible"), "the deck shows by itself")
        s.key("super+v")
        s.run("await sleep(300);")
        ok(s.js(f"{CLIP}._shown") and s.js("Main.modalCount") == 1, "Super+V didn't open it")
        cut = s.js(f"[...{CLIP}._tabButtons.map(([, b]) => b), {CLIP}._streamButton, {CLIP}._foldButton]"
                   ".filter(b => b.width < b.get_preferred_width(-1)[1]).length")
        ok(cut == 0, f"{cut} buttons cut short")
        for key in ("down", "down", "delete"):
            s.key(key)
        ok(s.js(f"{CLIP}._items.length") == 39, "Delete didn't delete the chosen entry")
        s.key("esc")
        s.run("await sleep(300);")
        ok(s.js("Main.modalCount") == 0 and not s.js(f"{CLIP}._root.visible"), "Esc didn't let go")
        ms = s.run(f"""const c = {CLIP}, out = [];
            for (let i = 0; i < 8; i++) {{ const t = GLib.get_monotonic_time(); c.open(); out.push((GLib.get_monotonic_time() - t) / 1000);
                await sleep(i % 2 ? 200 : 30); c.open(); await sleep(i % 2 ? 150 : 20); }}
            return out.sort((a, b) => a - b)[4];""", 20)
        ok(ms < 120, f"opening takes {ms:.0f} ms")             # (software rendering; a graphics card is far quicker)
        ok(s.js("Main.modalCount") == 0, "a quick open and close kept the grab")
        # a click on a picture only copies it
        s.run(f"const c = {CLIP}; const before = global.display.focus_window; c.open(); await sleep(200);"
              "c._list.get_first_child()._mkMain.emit('clicked', 1); await sleep(300);")
        ok(s.js("Main.modalCount") == 0, "picking an entry kept the grab")
        quiet(s)


def middle(s, actor):
    """The middle of ACTOR on screen, once it has stopped moving."""
    s.run("await sleep(250);")
    return s.js(f"(a => {{ const [x, y] = a.get_transformed_position(), [w, h] = a.get_transformed_size(); return [x + w / 2, y + h / 2]; }})({actor})")


COPIED = "return await new Promise(r => St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_c, t) => r(t)));"


def a_history(home):
    """Two texts and a picture, and an entry with nothing in it (one of those once kept the deck from opening)."""
    folder = home / ".cache/mk-workstation/clipboard"
    folder.mkdir(parents=True)
    picture = folder / "p.png"
    picture.write_bytes(base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="))
    (folder / "history.json").write_text(json.dumps([
        {"id": "a", "text": "first words", "time": 1}, {"id": "nothing", "time": 1},
        {"id": "p", "image": str(picture), "sum": hashlib.sha256(picture.read_bytes()).hexdigest(), "w": 1, "h": 1, "time": 1},
        {"id": "b", "text": "second words", "time": 1}]))


def check_clipboard_clicks():
    """A real pointer: a click on a card or on the calendar's shelf copies, closes and gives the window its focus back."""
    with Shell(setup=a_history) as s:
        s.window("Alpha")
        s.run("await sleep(500);")
        for item, text in ((2, "second words"), (0, "first words")):
            s.key("super+v")
            s.point(*middle(s, f"{CLIP}._list.get_children()[{item}]._mkMain"), click=1)
            s.wait(f"!{CLIP}._shown && Main.modalCount === 0", 3)
            ok(s.run(COPIED) == text, "a click on a card didn't copy it")
        ok(s.js(f"{CLIP}._items.map(i => i.id).join()") == "a,p,b", "picking an entry moved it, or a broken entry stayed")
        s.key("super+v")
        s.point(*middle(s, f"{CLIP}._tabButtons[1][1]"), click=1)
        ok(s.js(f"{CLIP}._tab") == "images", "a click on a tab did nothing")
        s.key("super+v")
        s.wait(f"!{CLIP}._shown && Main.modalCount === 0", 3)       # (the key closes it too)
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.point(300, 900, click=1)
        s.wait(f"!{CLIP}._shown && Main.modalCount === 0", 3)       # (and a click outside)
        date = "Main.panel.statusArea.dateMenu"
        shelf = ("(f => f(f, Main.panel.statusArea.dateMenu.menu.actor))((f, a) => a.has_style_class_name?.('mk-clip-shelf-item') ? [a]"
                 " : a.get_children().flatMap(c => f(f, c)))")
        for item, kind in ((2, "text/plain"), (1, "image/png"), (0, "text/plain")):
            s.run(f"{date}.menu.open(); await sleep(300);")
            s.point(*middle(s, f"{shelf}[{item}]"), click=1)
            s.wait(f"!{date}.menu.isOpen && Main.modalCount === 0", 3)
            s.wait("St.Clipboard.get_default().get_mimetypes(St.ClipboardType.CLIPBOARD).some(t => "
                   f"t.startsWith('{kind}'))", 3)
        ok(s.run(COPIED) == "first words", "a click on the shelf didn't copy it")
        s.run(f"{date}.menu.open(); await sleep(400);")
        s.key("super+v")                                            # (over the open calendar: that closes, the deck opens)
        s.wait(f"{CLIP}._shown && !{date}.menu.isOpen", 3)
        s.key("esc")
        s.wait("Main.modalCount === 0 && global.display.focus_window?.title === 'org.mktest.Alpha'", 3)
        quiet(s)


def check_clipboard_keys():
    """Every key the deck's bottom line names does what it says, and the wheel and two fingers scroll it, wherever they are."""
    ids = f"{CLIP}._shownItems.map(i => i.id).join()"
    current, typed = f"{CLIP}._current()?.id", f"{CLIP}._entry.get_text()"
    closed = f"!{CLIP}._shown && Main.modalCount === 0"

    def history(home):
        a_history(home)
        file = home / ".cache/mk-workstation/clipboard/history.json"
        items = [i for i in json.loads(file.read_text()) if i["id"] != "nothing"]
        file.write_text(json.dumps(items + [{"id": f"t{i}", "text": f"entry number {i}", "time": 1} for i in range(30)]))

    with Shell(setup=history) as s:
        s.window("Alpha")
        s.run("await sleep(500);")
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.wait(f"{CLIP}._cards.size === 33 && !{CLIP}._fillId", 10)
        ok(s.js(current) == "a", "the first card isn't the current one")
        # scrolling: a wheel over the list and over the search box, two fingers on a touchpad
        at = f"{CLIP}._scroll.vadjustment.value"
        s.point(*middle(s, f"{CLIP}._scroll"), scroll=3)
        s.run("await sleep(300);")
        first = s.js(at)
        ok(first > 60, f"the wheel over the list doesn't scroll: {first}")
        s.point(*middle(s, f"{CLIP}._entry"), scroll=2)
        s.run("await sleep(300);")
        second = s.js(at)
        ok(second > first, "the wheel over the search box doesn't scroll")
        s.point(*middle(s, f"{CLIP}._scroll"))
        s.run("""const now = () => GLib.get_monotonic_time();
            for (let i = 0; i < 10; i++) { __ptr.notify_scroll_continuous(now(), 0, 5, Clutter.ScrollSource.FINGER, 0); await sleep(20); }""")
        ok(s.js(at) > second, "two fingers don't scroll")
        # moving, deleting, pinning
        for key in ("down", "down", "up"):
            s.key(key)
        ok(s.js(current) == "p", f"down, down, up: {s.js(current)}")
        s.key("Page_Down")
        ok(s.js(current) == "t4", f"Page Down: {s.js(current)}")
        ok(s.js(f"(([a, b]) => a[1] >= b[1] - 1)([{CLIP}._cards.get('t4'), {CLIP}._scroll].map(a => a.get_transformed_position()))"),
           "the current card is out of view")
        s.key("delete")
        ok("t4" not in s.js(ids).split(",") and s.js(current) == "t5", "Delete")
        s.key("BackSpace")
        ok("t5" not in s.js(ids).split(",") and s.js(current) == "t6", "Backspace")
        s.key("p")
        s.wait(f"{CLIP}._items.find(i => i.id === 't6').pinned", 2)
        ok(s.js(typed) == "" and s.js(current) == "t6", "P typed, or lost the card")
        s.key("p")
        s.wait(f"!{CLIP}._items.find(i => i.id === 't6').pinned", 2)
        s.key("p")
        s.wait(f"{CLIP}._items.find(i => i.id === 't6').pinned", 2)
        # tabs
        for tab in ("images", "text", "pinned", "all"):
            s.key("tab")
            ok(s.js(f"{CLIP}._tab") == tab, f"Tab: {s.js(f'{CLIP}._tab')}, not {tab}")
        s.key("shift+tab")
        ok(s.js(f"{CLIP}._tab") == "pinned", "Shift+Tab")
        # typing searches, also a word with a p first, and then letters, digits and Backspace are the search's
        s.key("tab")
        for key in "pic":
            s.key(key)
        ok(s.js(typed) == "pic" and s.js(ids) == "p", f"typing pic: {s.js(typed)!r}, {s.js(ids)}")
        for _ in "pic":
            s.key("BackSpace")
        ok(s.js(typed) == "", "Backspace doesn't correct the search")
        for key in ("n", "u", "m", "space", "2"):
            s.key(key)
        s.key("BackSpace")
        s.key("1")
        ok(s.js(typed) == "num 1", f"digits in a search: {s.js(typed)!r}")
        for _ in range(5):
            s.key("BackSpace")
        s.run("await sleep(500);")
        ok(s.js(f"{CLIP}._items.length") == 31, "a key of the search pinned or deleted something")
        # E edits a text, Ctrl+Enter keeps it; Delete belongs to a search, Ctrl+Delete never does
        s.run(f"{CLIP}._at = {CLIP}._shownItems.findIndex(i => i.id === 'b'); {CLIP}._mark(true);")
        s.key("e")
        s.wait(f"!!{CLIP}._editor", 2)
        if os.environ.get("MK_SHOTS"):
            s.run("await sleep(200);")
            s.shot(f"{os.environ['MK_SHOTS']}/clip-edit.png")
        s.key("esc")
        ok(s.js(f"{CLIP}._shown && !{CLIP}._editor"), "Esc in the editor isn't back to the list")
        for key in ("n", "u", "m", "home", "delete"):
            s.key(key)
        ok(s.js(typed) == "um" and s.js(f"{CLIP}._items.length") == 31, "Delete in a search deleted an entry")
        s.key("BackSpace")
        s.key("ctrl+a")
        s.key("BackSpace")
        s.key("esc")
        s.wait(closed, 3)
        # Enter and the digits copy, close, and go back to the window
        third = s.js(f"{CLIP}._shownItems[2].text")
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.key("3")
        s.wait(closed, 3)
        ok(s.run(COPIED) == third, "3 isn't the third entry")
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.key("down")
        second_text = s.js(f"{CLIP}._current().text")
        s.key("enter")
        s.wait(closed, 3)
        s.run("await sleep(400);")
        ok(s.run(COPIED) == second_text, "Enter isn't the current entry")
        quiet(s)


def check_clipboard_screenshots():
    """A pile of screenshots into a document: the grid by keyboard, a large look, Shift+Enter pastes and stays, what's
    pasted is marked, Delete is instant with an Undo, and pasted ones go together or by themselves; pinned ones stay."""
    current, closed = f"{CLIP}._current()?.id", f"!{CLIP}._shown && Main.modalCount === 0"
    names = [f"{n:08x}-0000-4000-8000-000000000000" for n in range(9)]
    short = f"{CLIP}._shownItems.map(i => parseInt(i.id.slice(0, 8), 16)).join()"

    def pile(home):
        from PIL import Image
        folder = home / ".cache/mk-workstation/clipboard"
        folder.mkdir(parents=True)
        items = []
        for n, name in enumerate(names):
            size = (640 + n, 400) if n % 2 else (400, 640 + n)
            Image.new("RGB", size, (20 * n, 90, 200 - 20 * n)).save(folder / f"{name}.png")
            items.append({"id": name, "image": str(folder / f"{name}.png"), "sum": hashlib.sha256((folder / f"{name}.png").read_bytes()).hexdigest(), "w": size[0], "h": size[1], "time": 1})
        items[4]["pinned"] = True
        items.append({"id": "words", "text": "some words", "time": 1})
        (folder / "history.json").write_text(json.dumps(items))
        stray = folder / "ffffffff-0000-4000-8000-000000000000.png"
        stray.write_bytes(b"x")
        os.utime(stray, (1, 1))

    with Shell(setup=pile) as s:
        folder, log = s.home / ".cache/mk-workstation/clipboard", s.home / "keys"
        log.write_text("")
        s.window("Alpha", "Document", str(log))
        got = lambda: log.read_text().split("\n")[:-1]                       # noqa: E731
        s.run("await sleep(500);")
        ok(not (folder / "ffffffff-0000-4000-8000-000000000000.png").exists(), "a picture nobody has an entry for stayed")
        s.wait(f"{CLIP}._thumbQueue.length === 0 && !{CLIP}._thumbBusy", 10)
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.key("tab")
        s.wait(f"{CLIP}._tab === 'images'", 2)
        ok(s.js(short) == "4,0,1,2,3,5,6,7,8", f"the grid: {s.js(short)}")
        s.run("await sleep(300);")
        rows = s.js(f"{CLIP}._rows.map(r => r.get_n_children())")
        ok(rows == [3, 3, 3], f"not three to a row: {rows}")
        panel = s.js(f"(p => [p.width, ...{CLIP}._rows.map(r => r.width)])({CLIP}._panel)")
        ok(max(panel[1:]) <= panel[0] - 24, f"the grid is wider than the panel: {panel}")
        if os.environ.get("MK_SHOTS"):
            s.shot(f"{os.environ['MK_SHOTS']}/clip-grid.png")
        for key, there in (("right", 0), ("down", 3), ("left", 2), ("down", 6), ("down", 6), ("up", 2)):
            s.key(key)
            ok(s.js(current) == names[there], f"{key} in the grid: {s.js(current)}, not {there}")
        # a large look: sharp, the next one with the arrows, Space back
        s.key("space")
        s.wait(f"{CLIP}._look.isOpen && {CLIP}._look.sharp", 4)
        big = s.js(f"[{CLIP}._look._picture.width, {CLIP}._look._picture.height]")
        ok(big == [400, 642], f"the large look is {big}")
        if os.environ.get("MK_SHOTS"):
            s.run("await sleep(200);")
            s.shot(f"{os.environ['MK_SHOTS']}/clip-look.png")
        s.key("right")
        s.wait(f"{CLIP}._look.isOpen && {CLIP}._look.item.id === '{names[3]}'", 2)
        s.key("space")
        ok(s.js(f"{CLIP}._shown && !{CLIP}._look.isOpen"), "Space isn't back to the list")
        # Shift+Enter three times: three pastes, in order, and the panel still has the keyboard
        for _ in range(3):
            s.key("shift+enter")
        wait(lambda: len(got()) >= 3, f"three pastes: {got()}", 6)
        s.wait(f"{CLIP}._shown && Main.modalCount === 1 && !{CLIP}._pasting", 4)
        ok(got() == ["v picture 643x400", "v picture 645x400", "v picture 400x646"], f"pasted {got()}")
        ok(s.js(current) == names[7], f"it isn't on the next one: {s.js(current)}")
        s.wait(f"{CLIP}._pastedPictures().length === 3 && {CLIP}._pastedButton.visible", 2)
        # Delete: at once, on to the next, and back with Ctrl+Z; the file goes only after that
        s.key("delete")
        ok(s.js(short) == "4,0,1,2,3,5,6,8" and s.js(current) == names[8], f"Delete: {s.js(short)}, {s.js(current)}")
        ok((folder / f"{names[7]}.png").exists() and s.js(f"{CLIP}._undoButton.visible"), "no way back")
        s.key("ctrl+z")
        ok(s.js(short) == "4,0,1,2,3,5,6,7,8" and s.js(current) == names[7], f"Ctrl+Z: {s.js(short)}")
        # a pinned one that was pasted stays; every other pasted one goes
        s.run(f"{CLIP}._items.find(i => i.id === '{names[4]}').pasted = 1;")
        s.key("ctrl+shift+d")
        ok(s.js(short) == "4,0,1,2,7,8", f"Ctrl+Shift+D: {s.js(short)}")
        s.wait(f"{CLIP}._undo.length === 0 && !{CLIP}._undoButton.visible", 7)
        wait(lambda: not (folder / f"{names[5]}.png").exists() and not (folder / f"{names[5]}-thumb.png").exists(), "its files stayed", 3)
        ok((folder / f"{names[4]}.png").exists(), "the pinned one's file went")
        # Alt+A: from now on a pasted one goes by itself; Enter pastes and closes
        s.key("alt+a")
        s.wait(f"{CLIP}._autoButton.has_style_pseudo_class('checked')", 2)
        s.run(f"{CLIP}._at = 1; {CLIP}._mark(true);")
        s.key("enter")
        s.wait(closed, 3)
        wait(lambda: len(got()) == 4, f"Enter didn't paste: {got()}", 4)
        s.wait(f"!{CLIP}._items.some(i => i.id === '{names[0]}')", 3)
        ok(json.loads((folder / "view.json").read_text())["autoRemove"] is True, "Alt+A isn't remembered")
        ok(got()[-1] == "v picture 400x640", got())
        # text stays, with a dot
        s.key("super+v")
        s.wait(f"{CLIP}._shown", 3)
        s.key("tab")
        s.wait(f"{CLIP}._tab === 'text'", 2)
        s.key("shift+enter")
        wait(lambda: got()[-1] == "v text some words", f"text: {got()}", 4)
        s.wait(f"{CLIP}._items.find(i => i.id === 'words').pasted && Main.modalCount === 1", 3)
        s.key("esc")
        s.wait(closed, 3)
        ok(len(got()) == 5, f"a key of the panel reached the window: {got()}")
        quiet(s)


def check_wallpaper_clicks():
    """Super+W's buttons take a click."""
    with Shell() as s:
        s.key("super+w")
        s.wait("Main.modalCount === 1", 5)
        find = "(f => f(f, Main.uiGroup))((f, a) => a.has_style_class_name?.('mk-wall-rotate-btn') ? [a] : a.get_children().flatMap(c => f(f, c)))"
        s.point(*middle(s, f"{find}[1]"), click=1)
        s.run("await sleep(200);")
        ok(s.js(f"{find}[1].checked"), "a click on a button did nothing")
        s.key("esc")
        s.wait("Main.modalCount === 0", 3)
        quiet(s)


def check_overview_blur():
    """The wallpaper, blurred once into a picture, behind the Overview on every monitor: no live blur runs;
    it follows the wallpaper and the monitors, falls back when it can't be read, and is gone when off."""
    panes = "Main.layoutManager.overviewGroup.get_children().filter(c => c.name === 'mk-overview-blur')"
    still = f"{panes}.every(p => p.get_first_child()?.name === 'mk-overview-still' && !p.get_effect('mk-overview-blur'))"
    pictures = sorted((HERE.parents[1] / "assets/wallpapers").glob("*.jpg"))
    use = "const s = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}); s.set_string('picture-uri', '%s'); s.set_string('picture-uri-dark', '%s');"
    with Shell() as s:
        s.window("Alpha")
        time.sleep(1)
        ok(s.js(f"{panes}.length === Main.layoutManager.monitors.length && Main.layoutManager.overviewGroup.get_first_child() === {panes}[0]"),
           "not one pane a monitor, at the bottom of the Overview")
        s.run(use % ((pictures[0].as_uri(),) * 2))
        wait(lambda: s.js(still), "the wallpaper was not made into a still picture")
        for _ in range(2):
            s.run("Main.overview.show(); await sleep(700);")
            ok(s.js(f"{still} && {panes}.every(p => p.mapped)"), "no blurred wallpaper behind the Overview")
            s.key("super+right")
            s.run("Main.overview.hide(); await sleep(700);")
        s.run(f"globalThis.mkStill = {panes}[0].get_first_child().content;")
        s.run(use % ((pictures[1].as_uri(),) * 2))
        wait(lambda: s.js(f"{still} && {panes}[0].get_first_child().content !== globalThis.mkStill"), "the old wallpaper stayed")
        ok(s.js(f"{panes}[0].get_n_children()") == 1, "two pictures in one pane")
        s.run("for (let i = 0; i < 3; i++) Main.layoutManager.emit('monitors-changed'); await sleep(500);")
        ok(s.js(f"{still} && {panes}.length === Main.layoutManager.monitors.length"), "panes piled up as the monitors changed")
        s.run(use % (("file:///nowhere/slides.xml",) * 2))
        wait(lambda: s.js(f"{panes}.every(p => p.get_effect('mk-overview-blur') && !p.get_effect('mk-overview-blur').enabled)"),
             "no fallback for a wallpaper that isn't one picture, or its blur runs with the Overview closed")
        s.disable(ENGINE)
        s.run("await sleep(400);")
        ok(s.js(f"{panes}.length") == 0, "a pane was left behind")
        quiet(s)


SEARCH = """globalThis.mkProvider = {id: 'mk-test', isRemoteProvider: false, canLaunchSearch: false,
    appInfo: Shell.AppSystem.get_default().lookup_app('org.mktest.Beta.desktop').get_app_info(),
    getInitialResultSet: () => Promise.resolve(['one', 'two', 'three']), getSubsearchResultSet: () => Promise.resolve(['one', 'two', 'three']),
    getResultMetas: ids => Promise.resolve(ids.map(id => ({id, name: `Result ${id}`, description: 'What it is, in a line',
        createIcon: size => new St.Icon({icon_name: 'preferences-system-symbolic', icon_size: size})}))),
    filterResults: ids => ids, activateResult() {}, launchSearch() {}};
    Main.overview.searchController.addProvider(globalThis.mkProvider);"""
FOLDERS = """const f = new Gio.Settings({schema_id: 'org.gnome.desktop.app-folders'});
    const one = Gio.Settings.new_with_path('org.gnome.desktop.app-folders.folder', '/org/gnome/desktop/app-folders/folders/Utilities/');
    one.set_string('name', 'Utilities'); one.set_strv('apps', ['org.mktest.Gamma.desktop', 'vim.desktop', 'debian-xterm.desktop', 'libreoffice-calc.desktop']);
    f.set_strv('folder-children', ['Utilities']);"""


def check_overview_glass():
    """The Overview's parts are translucent glass with light, readable text, as GNOME 51 names them; no blur runs for them."""
    inside = """const all = a => [a, ...a.get_children().flatMap(all)];
        const named = name => all(Main.layoutManager.overviewGroup).filter(a => a.has_style_class_name?.(name) && a.mapped);
        const look = a => (n => ({back: n.get_background_color().alpha, dark: n.get_background_color().red < 60, round: n.get_border_radius(St.Corner.TOPLEFT),
            line: n.get_border_width(St.Side.LEFT), text: n.get_foreground_color().red, shade: !!n.get_text_shadow()}))(a.get_theme_node());
        return """
    with Shell() as s:
        s.window("Alpha")            # (an Overview opened in the first second is closed again: startupDesktop.js)
        s.run(FOLDERS + SEARCH)
        s.run("Main.overview.showApps(); await sleep(1500);")
        entry = s.run(inside + "look(named('search-entry')[0]);")
        ok(entry["back"] == 112 and entry["dark"] and entry["round"] == 999 and entry["line"] == 1 and entry["text"] > 230, f"search bar: {entry}")
        folder = s.run(inside + "look(named('app-folder')[0]);")
        ok(folder["back"] == 107 and folder["dark"] and folder["line"] == 1 and folder["shade"], f"folder: {folder}")
        s.point(*middle(s, "(function find(a) { return a.has_style_class_name?.('app-folder') && a.mapped ? a : a.get_children().reduce((f, c) => f ?? find(c), null); })(Main.layoutManager.overviewGroup)"), click=1)
        s.run("await sleep(900);")
        dialog = s.run(inside + "look(named('app-folder-dialog')[0]);")
        ok(dialog["back"] == 199 and dialog["dark"] and dialog["line"] == 1, f"open folder: {dialog}")
        s.key("esc")
        s.run("await sleep(600);")
        for key in "alp":
            s.key(key)
        s.run("await sleep(1200);")
        section = s.run(inside + "look(named('search-section-content')[0]);")
        ok(section["back"] == 122 and section["dark"] and section["round"] == 20, f"results: {section}")
        row = s.run(inside + "look(named('list-search-result')[0]);")
        ok(row["text"] > 230 and row["shade"], f"a result's text: {row}")
        ok(s.run(inside + "all(Main.layoutManager.overviewGroup).flatMap(a => a.get_effects()).filter(e => e instanceof Shell.BlurEffect && e.enabled).length;") == 0,
           "a live blur in the Overview")
        s.key("esc")
        s.run("Main.overview.hide(); await sleep(700);")
        quiet(s)


def some_pictures(home):
    folder = home / "Pictures/Wallpapers"
    folder.mkdir(parents=True)
    for picture in sorted((HERE.parents[1] / "assets/wallpapers").glob("*.jpg"))[:5]:
        (folder / picture.name).write_bytes(picture.read_bytes())
    (folder / "zz-broken.jpg").write_bytes(b"not a picture")


BACKGROUND = "new Gio.Settings({schema_id: 'org.gnome.desktop.background'})"


def check_wallpaper_keys():
    """Super+W from the keyboard alone: the arrows, Enter, R, Esc and the search, with no key left for the window below;
    the thumbnails are made in the background, the first time."""
    grid = "Main.extensionManager.lookup('%s').stateObj._wallpaper._carousel" % ENGINE
    up = f"{BACKGROUND}.get_string('picture-uri')"
    with Shell(setup=some_pictures) as s:
        s.run("St.Settings.get().uninhibit_animations(); await sleep(100);")
        s.window("Alpha")
        s.run("await sleep(500);")

        def opened():
            s.key("super+w")
            s.wait(f"{grid}.shown && Main.modalCount === 1 && {grid}._items?.length === 6", 5)

        opened()
        s.wait(f"{grid}._items.filter(i => i.thumb?.includes('/wall-thumbs/')).length === 5", 10)
        ok(s.js(f"{grid}._tiles[0].style.includes('wall-thumbs')"), "a finished thumbnail isn't shown")
        index = f"{grid}._index"
        s.run(f"{grid}._select(0);")
        for key, want in (("right", 1), ("down", 4), ("down", 4), ("left", 3), ("up", 0), ("left", 5), ("right", 0), ("right", 1)):
            s.key(key)
            ok(s.js(index) == want, f"{key}: {s.js(index)}, not {want}")
        ok(s.js(f"{grid}._tiles.filter(t => t.style.includes('border:')).length === 1 && {grid}._tiles[1].style.includes('border: 3px')"),
           "the picked one isn't ringed")
        path = s.js(f"{grid}._shown[1][0].path")
        s.key("enter")
        s.wait(f"!{grid}.shown && Main.modalCount === 0", 3)
        wait(lambda: s.js(up).endswith(path), "Enter didn't set the picked one")
        ok(s.js(f"{BACKGROUND}.get_string('picture-uri-dark') === {up}"), "light and dark differ")
        # Esc, a click outside, Super+W again
        for leave in (lambda: s.key("esc"), lambda: s.point(20, 500, click=1), lambda: s.key("super+w")):
            opened()
            leave()
            s.wait(f"!{grid}.shown && Main.modalCount === 0", 3)
        ok(s.js(up).endswith(path), "closing it changed the wallpaper")
        helper = s.home / ".local/bin/mk-wallpaper"
        picks = {json.loads(subprocess.run([helper, "random", "--json"], env=s.env, capture_output=True, text=True).stdout)["name"] for _ in range(12)}
        ok("zz broken" not in picks and len(picks) > 1, f"a shuffle picks what can't be shown: {picks}")
        # R: any other one; the search takes letters, r too, and Enter sets what it found
        opened()
        s.key("r")
        wait(lambda: not s.js(up).endswith(path), "R changed nothing")
        opened()
        s.key("slash")
        for key in "kyo":
            s.key(key)
        s.wait(f"{grid}._tiles.length === 1", 3)
        s.key("enter")
        wait(lambda: "kyoto" in s.js(up), "Enter in the search didn't set what it found")
        # a picture that can't be read changes nothing
        s.run("await sleep(400);")
        opened()
        s.run(f"{grid}._select(5);")
        s.key("enter")
        s.run("await sleep(900);")
        ok("kyoto" in s.js(up), "a broken picture became the wallpaper")
        s.wait("global.display.focus_window?.title === 'org.mktest.Alpha' && Main.modalCount === 0", 3)
        quiet(s)


def check_wallpaper_shuffle():
    """Super+Shift+W shows another picture at once, however fast it's pressed, with a cross-fade of its own that leaves
    nothing behind, and the Overview's cached blur follows it."""
    uri = f"{BACKGROUND}.get_string('picture-uri')"
    still = ("Main.layoutManager.overviewGroup.get_children().filter(c => c.name === 'mk-overview-blur' "
             "&& c.get_first_child()?.name === 'mk-overview-still')[0]?.get_first_child().content")
    pictures = "Main.layoutManager._backgroundGroup.get_children().filter(c => c.content?.background)"

    with Shell(setup=some_pictures) as s:
        (s.home / "Pictures/Wallpapers/zz-broken.jpg").unlink()
        s.run("St.Settings.get().uninhibit_animations(); await sleep(100);")
        s.window("Alpha")
        for _ in range(2):
            before = s.js(uri)
            s.run(f"await sleep(600); globalThis.mkStill = {still};")
            s.key("super+shift+w")
            wait(lambda: s.js(uri) != before, "the wallpaper is the same")
            wait(lambda: s.js(f"{still} && {still} !== globalThis.mkStill"), "the Overview kept the old picture's blur")
        # three presses in a row: every change is to another picture, and the last press isn't lost
        s.run(f"globalThis.mkSeen = [{uri}]; globalThis.mkWatch = {BACKGROUND}; mkWatch.connect('changed::picture-uri', () => mkSeen.push(mkWatch.get_string('picture-uri')));")
        for _ in range(3):
            s.key("super+shift+w")
        s.wait("mkSeen.length >= 3", 6)
        ok(s.js("mkSeen.every((u, i) => i === 0 || u !== mkSeen[i - 1])"), "a shuffle showed the same picture again")
        s.wait(f"{pictures}.length === Main.layoutManager.monitors.length", 5)
        s.key("super+shift+w")
        s.wait(f"{pictures}.some(p => p.get_transition('opacity')?.duration === 240)", 3)
        s.wait(f"{pictures}.length === Main.layoutManager.monitors.length", 3)
        quiet(s)


def check_overlays():
    """Every overlay opens from its key, and Esc lets the desktop go again. (With the Sonoma suite on, as on a
    real setup: it once took the wallpaper grid down with it.)"""
    with Shell(extensions=(*UUIDS, SUITE)) as s:
        s.window("Alpha")
        time.sleep(1)
        for keys in ("super+space", "super+o", "super+z", "super+period", "super+v", "super+w"):
            s.key(keys)
            s.run("await sleep(450);")
            ok(s.js("Main.modalCount") == 1, f"{keys} opened nothing")
            s.key("esc")
            s.run("await sleep(450);")
            ok(s.js("Main.modalCount") == 0, f"Esc after {keys} kept the grab")
        quiet(s)


def check_lock(extensions=UUIDS):
    """Locked, asleep, awake, unlocked, twice: nothing shows of the session, and it all comes back once."""
    if not os.path.isdir("/run/systemd/seats"):
        return "skipped: no logind here"
    panel = "Main.panel._rightBox.get_children().map(c => c.constructor.name + c.visible).sort()"
    with Shell(extensions=extensions) as s:
        s.window("Alpha")
        time.sleep(1)
        ok(s.js("!!Main.screenShield"), "no screen shield")
        before = s.js(panel)
        for _ in range(2):
            s.run("Main.screenShield.lock(false); await sleep(900);", 30)
            ok(s.js("Main.sessionMode.isLocked"), "it didn't lock")
            ok(not s.js("Main.screenShield._dialog?._notificationsBox?.visible ?? false"), "notifications on the lock screen")
            s.key("super+v")
            ok(not s.js(f"{CLIP}._shown ?? false"), "the clipboard opens on the lock screen")
            s.system("sleep")
            s.system("wake")
            s.run("Main.screenShield.deactivate(false);", 30)
            s.wait("Main.sessionMode.currentMode === 'user'")
            s.run("await sleep(1000);")
        ok(s.js(panel) == before, f"the bar changed: {before} -> {s.js(panel)}")
        ok(s.js("Main.modalCount") == 0, "a grab was left after unlocking")
        quiet(s)
    return None


def check_gestures():
    """3 and 4 fingers: what's set happens, GNOME's own swipes stay GNOME's, and nothing is left behind."""
    pad = "Main.extensionManager.lookup('" + ENGINE + "').stateObj._gestures"
    with Shell() as s:
        # (no touchpad here, and no made-up touchpad event in Clutter: these say what one would, to both listeners in turn)
        s.run("""
            const P = Clutter.TouchpadGesturePhase;
            const gnome = [Main.overview._swipeTracker, Main.wm._workspaceAnimation._swipeTracker].map(t => t._touchpadGesture);
            globalThis.__taken = 0;
            globalThis.__send = (phase, n, dx, dy, scale = 0) => {
                const event = {type: () => scale ? Clutter.EventType.TOUCHPAD_PINCH : Clutter.EventType.TOUCHPAD_SWIPE,
                    get_gesture_phase: () => phase, get_touchpad_gesture_finger_count: () => n, get_time: () => Math.floor(GLib.get_monotonic_time() / 1000),
                    get_coords: () => [900, 500], get_gesture_motion_delta_unaccelerated: () => [dx, dy], get_gesture_pinch_scale: () => scale};
                if (%s && %s._onEvent(event) === Clutter.EVENT_STOP) {
                    globalThis.__taken++;
                    return;
                }
                gnome.forEach(g => g._handleEvent(global.stage, event));
            };
            globalThis.__swipe = async (n, dx, dy, end = P.END) => {
                globalThis.__taken = 0;
                __send(P.BEGIN, n, 0, 0);
                for (let i = 0; i < 12; i++) {
                    __send(P.UPDATE, n, dx / 12, dy / 12);
                    await sleep(12);
                }
                if (end !== null)
                    __send(end, n, 0, 0);
                await sleep(500);
            };
            globalThis.__pinch = async (n, to) => {
                __send(P.BEGIN, n, 0, 0, 1);
                for (let i = 1; i <= 12; i++) {
                    __send(P.UPDATE, n, 0, 0, 1 + (to - 1) * i / 12);
                    await sleep(12);
                }
                __send(P.END, n, 0, 0, to);
                await sleep(500);
            };
            globalThis.__pad = %s._settings;
        """ % (pad, pad, pad))
        swipe = lambda *a: s.run(f"await __swipe({', '.join(map(str, a))});")
        focus = "global.display.focus_window?.title"
        workspace = "global.workspace_manager.get_active_workspace_index()"
        for name in ("Alpha", "Beta", "Gamma"):
            s.window(name, name)
        s.wait(f"{focus} === 'Gamma'")
        # GNOME's own, under the fingers
        swipe(3, 0, -300)
        ok(s.js("Main.overview.visible") and s.js("__taken") == 0, "3 fingers up isn't GNOME's Overview any more")
        swipe(3, 0, 300)
        s.wait("!Main.overview.visible")
        ok(s.js("__taken") == 0, "in the Overview a swipe isn't GNOME's")
        s.run("global.workspace_manager.append_new_workspace(false, global.get_current_time()); await sleep(100);")
        swipe(4, -400, 0)
        ok(s.js(workspace) == 1 and s.js("__taken") == 0, f"4 fingers left: desktop {s.js(workspace)}")
        swipe(4, 400, 0)
        ok(s.js(workspace) == 0, "4 fingers right doesn't come back")
        # the window switcher, and back off again
        s.wait(f"{focus} === 'Gamma'")
        swipe(3, 90, 0)
        s.wait(f"{focus} === 'Alpha'")
        ok(s.js("__taken") > 0 and s.js("Main.modalCount") == 0, "the switcher left its grab")
        swipe(3, 60, 0, "Clutter.TouchpadGesturePhase.CANCEL")
        ok(s.js(focus) == "Alpha" and s.js("Main.modalCount") == 0, "a cancelled swipe switched")
        swipe(3, 40, 0, "null")
        ok(s.js(f"!!{pad}._popup") and s.js("Main.modalCount") == 1, "no switcher under the fingers")
        # a press of the keys of windows: up, down, and up again
        swipe(4, 0, -90)
        ok(s.js("Main.modalCount") == 0, "a gesture that never ended kept the switcher open")
        ok(s.js("global.display.focus_window.is_maximized()"), "4 fingers up doesn't maximize")
        swipe(4, 0, -90)
        ok(not s.js("global.display.focus_window.is_maximized()"), "4 fingers up again doesn't restore")
        swipe(4, 0, 90)
        s.wait("global.get_window_actors().filter(a => a.meta_window.minimized).length === 1")
        swipe(3, 0, 90)
        s.wait("global.get_window_actors().every(a => a.meta_window.minimized)")
        swipe(3, 0, 90)
        s.wait("global.get_window_actors().filter(a => a.meta_window.minimized).length === 1")
        # too short, or with two fingers, or five: nothing
        swipe(3, 0, 20)
        swipe(2, 0, 90)
        swipe(5, 0, 90)
        ok(s.js("global.get_window_actors().filter(a => a.meta_window.minimized).length") == 1, "a twitch showed the desktop")
        # changed in the settings, at once
        s.run("__pad.set_string('gesture-3-down', 'island'); __pad.set_string('gesture-3-up', 'nothing');")
        swipe(3, 0, -300)
        ok(not s.js("Main.overview.visible"), "'Nothing' opens the Overview")
        swipe(3, 0, 90)
        s.wait("Main.modalCount === 1")
        s.key("esc")
        s.wait("Main.modalCount === 0")
        s.run("__pad.set_boolean('gesture-natural-vertical', false);")
        swipe(3, 0, -90)
        s.wait("Main.modalCount === 1")
        s.key("esc")
        s.wait("Main.modalCount === 0")
        s.run("__pad.reset('gesture-natural-vertical'); __pad.set_string('gesture-3-down', 'clipboard');")
        swipe(3, 0, 90)
        s.wait("Main.modalCount === 1")
        s.key("esc")
        s.wait("Main.modalCount === 0")
        # a shortcut and a command of your own
        s.run("__pad.set_string('gesture-3-down', 'keys:<Super>i');")
        swipe(3, 0, 90)
        s.wait("Main.modalCount === 1")
        s.key("esc")
        s.wait("Main.modalCount === 0")
        s.run(f"__pad.set_string('gesture-3-down', 'command:Mark|touch {s.home}/swiped');")
        swipe(3, 0, 90)
        wait(lambda: (s.home / "swiped").exists(), "the command didn't run")
        # volume or brightness, notch by notch, and back
        s.run((HERE / "backlight.js").read_text())
        s.run("Main.brightnessManager.globalScale.value = 0.5; __pad.set_string('gesture-3-out', 'brightnessUp'); __pad.set_string('gesture-3-in', 'brightnessDown');")
        s.run("await __pinch(3, 1.5);")
        up = s.js("Main.brightnessManager.globalScale.value")
        s.run("await __pinch(3, 0.6);")
        ok(up > 0.6 and s.js("Main.brightnessManager.globalScale.value") < up - 0.1, f"a spread took brightness from 0.5 to {up}")
        # off, and all of GNOME's gestures are GNOME's
        s.disable(ENGINE)
        swipe(4, 0, -300)
        ok(s.js("Main.overview.visible"), "GNOME's own gestures don't come back")
        s.run("Main.overview.hide(); await sleep(500);")
        s.enable(ENGINE)
        ok(s.js(f"{pad}._settings.get_string('gesture-3-up')") == "nothing", "the settings are forgotten")
        quiet(s)


def check_lock_suite():
    """The same with the lock screen MK ships (the Sonoma suite)."""
    return check_lock((*UUIDS, SUITE))


def check_lock_screen():
    """The Sonoma lock screen: its options show at once, the line for a finger only with a reader, and
    the video's player is gone with the screen off and in sleep, back after, never left on the desktop."""
    if not os.path.isdir("/run/systemd/seats"):
        return "skipped: no logind here"
    path = "org/gnome/shell/extensions/wack-sonoma-lockscreen"
    clip = str(Path(__file__).with_name("clip.webm"))
    settings = {path: {"lock-clock-layout": "'vertical-stacked'", "clock-style": "'digital'", "lockscreen-wallpaper-path": f"'{WALLPAPER}'",
                       "live-enabled": "false", "background-video-path": f"'{clip}'", "mpv-custom-args": "['--vo=wlshm', '--hwdec=no']",
                       "unlock-animation": "'crossfade'"}}
    ext = f"Main.extensionManager.lookup('{SUITE}').stateObj"
    player = f"{ext}._live?._player"
    with Shell(extensions=(*UUIDS, SUITE), settings=settings) as s:
        def alive():
            return subprocess.run(["pgrep", "-f", f"mpv .*{s.home}"], capture_output=True, text=True).stdout.split()

        def lock():
            s.run("Main.screenShield.lock(false); await sleep(900);", 30)
            s.point(700, 500)                            # (GNOME fades to black as it locks: someone's there again)
            s.wait("!Main.screenShield._shortLightbox.visible && !Main.screenShield._longLightbox.visible")
            s.wait(f"Boolean({ext}._timeStyle && {ext}._dim)")

        def shot(name):
            if os.environ.get("MK_SHOTS"):
                s.shot(f"{os.environ['MK_SHOTS']}/{name}.png")

        def put(line):
            s.run(f"{ext}._settings.{line}; await sleep(350);")

        # ---- the look: Sonoma, whatever an older setting says
        lock()
        ok(s.js(f"{ext}._settings.get_string('clock-style')") == "rounded", "a retired typeface is still used")
        time_ = f"{ext}._sonoma._clock._time"
        ok("117px" in s.js(f"{time_}.style") and "font-weight: 700" in s.js(f"{time_}.style"), s.js(f"{time_}.style"))
        put("set_int('lock-clock-size', 160)")
        put("set_string('clock-weight', 'thin')")
        style = s.js(f"{time_}.style")
        ok("160px" in style and "font-weight: 200" in style, f"size and weight don't show: {style}")
        shot("lock-top")
        top = s.js(f"{time_}.get_transformed_position()[1]")
        put("set_string('lock-clock-placement', 'center')")
        mid = s.js(f"{time_}.get_transformed_position()[1] + {time_}.height / 2")
        ok(mid > top + 100 and abs(mid / s.js("global.stage.height") - 0.42) < 0.02, f"not in the middle: {top} -> {mid}")
        put("set_string('clock-format', '12h')")
        ok(not s.js(f"{time_}.text").startswith("0"), "12-hour time")
        put("set_string('lock-date-format', 'iso')")
        ok(re.fullmatch(r"\d{4}-\d\d-\d\d", s.js(f"{ext}._sonoma._clock._dateOutput.text")), "the date's format")
        put("set_int('lock-vignette', 60)")
        put("set_int('dim-opacity', 20)")
        ok(s.js(f"[{ext}._dim._corners.opacity, {ext}._dim._veil.opacity]") == [153, 51], "the vignette and the scrim")
        blur = "Main.screenShield._dialog._backgroundGroup.get_first_child().get_effect('blur')"
        ok(not s.js(f"{blur}.enabled"), "a blur pass runs with nothing to blur")
        put("set_int('background-video-blur-radius', 24)")
        ok(s.js(f"{blur}.radius") == 24 and s.js(f"{blur}.enabled"), "the background's blur")
        still = f"{ext}._sonoma._wallpaperManager.customWallpaperOverlay"
        ok(s.js(f"{still}.visible && {still}.get_first_child().get_effect('blur').radius") == 24, "the still picture, blurred too")
        shot("lock-center")
        ok(not alive(), "a player runs for a still picture")
        # ---- the password field: no reader, no line; a reader, one line; your picture on and off
        prompt = "Main.screenShield._dialog._authPrompt"
        line = f"{ext}._biometrics.actor"
        s.run("Main.screenShield._dialog._showPrompt(); await sleep(700);")
        ok(s.js(f"Boolean({prompt}) && !{line}"), "it asks for a finger with no reader here")
        ok(s.js(f"{prompt}._userWell.visible"), "no picture over the password field")
        shot("lock-password")
        put("set_boolean('show-avatar', false)")
        ok(not s.js(f"{prompt}._userWell.visible"), "your picture stays when it's off")
        s.run("Main.screenShield.deactivate(false);", 30)
        s.wait("Main.sessionMode.currentMode === 'user'")
        s.run("await sleep(1200);")
        s.system("reader on")
        lock()
        s.run("Main.screenShield._dialog._showPrompt(); await sleep(700);")
        ok("finger" in s.js(f"{line}.get_last_child().text"), "no line for the reader")
        ok(not s.js(f"{prompt}._userWell.visible"), "a new password field forgets that your picture is off")
        shot("lock-finger")
        put("set_boolean('lock-biometric-line', false)")
        ok(not s.js(f"Boolean({line})"), "the line stays when it's off")
        # ---- the video: closed with the screen off and in sleep, not just paused
        if shutil.which("mpv"):
            def power(mode):
                s.bus.call_sync("org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig", "org.freedesktop.DBus.Properties", "Set",
                                GLib.Variant("(ssv)", ("org.gnome.Mutter.DisplayConfig", "PowerSaveMode", GLib.Variant("i", mode))),
                                None, Gio.DBusCallFlags.NONE, 5000, None)
            playing = f"Boolean({ext}._live?._renderer?.clonesCreated() && !{player}.isPaused())"
            put("set_boolean('live-enabled', true)")
            s.wait(playing, 15)
            s.wait(f"!{still}.visible")                  # (the still picture has dissolved into it)
            shot("lock-video")
            ok(s.js(f"Boolean({ext}._live._inhibitor)"), "sleep wouldn't wait for the player to close")
            s.wait(f"{player}.position > 0.5", 10)
            for off, on in ((lambda: power(3), lambda: power(0)),
                            (lambda: s.system("sleep"), lambda: s.system("wake"))):
                off()
                wait(lambda: not alive(), "the player outlives the screen", 3)
                ok(s.js(f"{still}.visible && {still}.opacity === 255 && !{ext}._live._renderer"), "no still picture to wake up to")
                s.wait(f"!{ext}._live._inhibitor")
                on()
                ok(not alive(), "it starts again before the screen is back")
                s.wait(playing, 15)
                s.wait(f"{player}.position > 0.5", 10)
            # asleep again while it's still starting: that one ends too
            s.system("sleep")
            s.system("wake")
            s.run("await sleep(1300);")
            s.system("sleep")
            time.sleep(1)
            wait(lambda: not alive(), "a player that was starting carried on into sleep", 3)
            s.system("wake")
            s.wait(playing, 15)
        s.run("Main.screenShield.deactivate(true);", 30)
        s.wait("Main.sessionMode.currentMode === 'user'")
        s.wait(f"!{ext}._running", 5)
        wait(lambda: not alive(), "the player is left on the desktop", 3)
        ok(s.js("Main.modalCount") == 0, "a grab was left after unlocking")
        quiet(s)
    return None if shutil.which("mpv") else "ok, without the video (no mpv here)"


def main():
    if not BINARY:
        print("gnome-shell isn't installed: skipped")
        return 0
    checks = {name[6:]: fn for name, fn in globals().items() if name.startswith("check_")}
    picked = sys.argv[1:] or list(checks)

    def run(name):
        started = time.time()
        try:
            note = checks[name]() or "ok"
        except Exception as e:
            detail = str(e) if isinstance(e, AssertionError) else traceback.format_exc(limit=3)
            return name, False, f"FAILED: {detail}", time.time() - started
        return name, True, note, time.time() - started

    failed = 0
    with ThreadPoolExecutor(max_workers=max(1, min(4, (os.cpu_count() or 2)))) as pool:
        for name, good, note, seconds in pool.map(run, picked):
            print(f"  {'✓' if good else '✗'} {name} ({seconds:.0f} s): {note}", flush=True)
            failed += not good
    print(f"{len(picked) - failed} of {len(picked)} checks passed in GNOME Shell")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
