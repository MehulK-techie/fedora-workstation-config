"""A music player that plays nothing: an MPRIS name on the session bus. player.py NAME TITLE STATUS; then one
command a line on stdin: "Playing", "Paused" or "Stopped". It leaves the bus when it's ended, like a real one."""
import sys

from gi.repository import Gio, GLib

XML = """<node><interface name="org.mpris.MediaPlayer2"><property name="Identity" type="s" access="read"/>
  <property name="DesktopEntry" type="s" access="read"/><property name="CanRaise" type="b" access="read"/></interface>
  <interface name="org.mpris.MediaPlayer2.Player"><method name="Next"/><method name="Previous"/><method name="PlayPause"/>
  <method name="SetPosition"><arg type="o" direction="in"/><arg type="x" direction="in"/></method>
  <property name="PlaybackStatus" type="s" access="read"/><property name="Metadata" type="a{sv}" access="read"/>
  <property name="Position" type="x" access="read"/><property name="CanPlay" type="b" access="read"/>
  <property name="CanControl" type="b" access="read"/></interface></node>"""
PLAYER = "org.mpris.MediaPlayer2.Player"
name, title, status = sys.argv[1:4]
position = 30_000_000
bus = Gio.bus_get_sync(Gio.BusType.SESSION)


def get(_c, _s, _p, _i, prop):
    return {"PlaybackStatus": GLib.Variant("s", status), "Position": GLib.Variant("x", position),
            "Identity": GLib.Variant("s", name), "DesktopEntry": GLib.Variant("s", "org.mktest.Alpha"),
            "Metadata": GLib.Variant("a{sv}", {"xesam:title": GLib.Variant("s", title), "xesam:artist": GLib.Variant("as", ["Nobody"]),
                                               "mpris:length": GLib.Variant("x", 120_000_000),
                                               "mpris:trackid": GLib.Variant("o", "/track/1")})}.get(prop, GLib.Variant("b", True))


def command(channel, _condition):
    line = channel.readline()
    if line:
        become(line.strip())
    return bool(line)


def call(_c, _s, _p, _i, method, args, invocation):
    global title, position
    invocation.return_value(None)
    if method == "PlayPause":
        become("Paused" if status == "Playing" else "Playing")
    elif method == "SetPosition":
        position = args.unpack()[1]
    elif method == "Next":
        title += "+"
        become(status)


def become(new):
    global status
    status = new
    bus.emit_signal(None, "/org/mpris/MediaPlayer2", "org.freedesktop.DBus.Properties", "PropertiesChanged",
                    GLib.Variant("(sa{sv}as)", (PLAYER, {"PlaybackStatus": GLib.Variant("s", status)}, [])))


for iface in Gio.DBusNodeInfo.new_for_xml(XML).interfaces:
    bus.register_object("/org/mpris/MediaPlayer2", iface, call, get, None)
Gio.bus_own_name_on_connection(bus, f"org.mpris.MediaPlayer2.{name}", Gio.BusNameOwnerFlags.NONE, None, None)
GLib.io_add_watch(sys.stdin, GLib.PRIORITY_DEFAULT, GLib.IOCondition.IN | GLib.IOCondition.HUP, command)
GLib.MainLoop().run()
