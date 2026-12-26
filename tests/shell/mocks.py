"""Stand-ins for the system services GNOME Shell talks to (GDM, logind, UPower) on the test's private
system bus, so locking, sleep / wake and the battery can be driven: mocks.py ADDRESS, then one
command a line on stdin: "battery PERCENT STATE" (UPower's numbers: 1 charging, 2 discharging),
"sleep", "wake", "lock", "unlock", "reader on|off" (a fingerprint reader with a finger enrolled)."""
import sys

from gi.repository import Gio, GLib

LOGIND = """<node><interface name="org.freedesktop.login1.Manager">
  <method name="GetSession"><arg type="s" direction="in"/><arg type="o" direction="out"/></method>
  <method name="GetUser"><arg type="u" direction="in"/><arg type="o" direction="out"/></method>
  <method name="ListSessions"><arg type="a(susso)" direction="out"/></method>
  <method name="CanSuspend"><arg type="s" direction="out"/></method>
  <method name="CanRebootToBootLoaderMenu"><arg type="s" direction="out"/></method>
  <method name="Inhibit"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
    <arg type="s" direction="in"/><arg type="h" direction="out"/></method>
  <signal name="PrepareForSleep"><arg type="b"/></signal></interface>
  <interface name="org.freedesktop.login1.Session">
  <method name="SetLockedHint"><arg type="b" direction="in"/></method>
  <signal name="Lock"/><signal name="Unlock"/>
  <property name="Active" type="b" access="read"/><property name="Id" type="s" access="read"/>
  <property name="State" type="s" access="read"/></interface>
  <interface name="org.freedesktop.login1.User">
  <property name="Display" type="(so)" access="read"/><property name="Sessions" type="a(so)" access="read"/></interface></node>"""
GDM = """<node><interface name="org.gnome.DisplayManager.Manager">
  <method name="RegisterSession"><arg type="a{sv}" direction="in"/></method><method name="RegisterDisplay"><arg type="a{ss}" direction="in"/></method>
  <method name="OpenReauthenticationChannel"><arg type="s" direction="in"/><arg type="s" direction="out"/></method>
  <property name="Version" type="s" access="read"/></interface></node>"""
UPOWER = """<node><interface name="org.freedesktop.UPower"><property name="OnBattery" type="b" access="read"/></interface>
  <interface name="org.freedesktop.UPower.Device">
  <property name="Type" type="u" access="read"/><property name="State" type="u" access="read"/>
  <property name="Percentage" type="d" access="read"/><property name="TimeToEmpty" type="x" access="read"/>
  <property name="TimeToFull" type="x" access="read"/><property name="IsPresent" type="b" access="read"/>
  <property name="IconName" type="s" access="read"/><property name="PowerSupply" type="b" access="read"/>
  <property name="ChargeThresholdEnabled" type="b" access="read"/><property name="ChargeThresholdSupported" type="b" access="read"/>
  </interface></node>"""
FPRINT = """<node><interface name="net.reactivated.Fprint.Manager">
  <method name="GetDefaultDevice"><arg type="o" direction="out"/></method></interface>
  <interface name="net.reactivated.Fprint.Device">
  <method name="ListEnrolledFingers"><arg type="s" direction="in"/><arg type="as" direction="out"/></method></interface></node>"""
SESSION, DEVICE = "/org/freedesktop/login1/session/_31", "/org/freedesktop/UPower/devices/DisplayDevice"
reader = []
battery = {"Percentage": 72.0, "State": 2}

bus = Gio.DBusConnection.new_for_address_sync(
    sys.argv[1], Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)


def call(_c, _s, _p, _i, method, _args, invocation):
    if method == "Inhibit":
        fds = Gio.UnixFDList.new()
        with open("/dev/null") as null:
            fds.append(null.fileno())
        invocation.return_value_with_unix_fd_list(GLib.Variant("(h)", (0,)), fds)
        return
    if method == "OpenReauthenticationChannel":
        invocation.return_dbus_error("org.gnome.DisplayManager.Error", "no reauthentication in tests")
        return
    if method == "GetDefaultDevice" and not reader:
        invocation.return_dbus_error("net.reactivated.Fprint.Error.NoSuchDevice", "No devices available")
        return
    reply = {"GetDefaultDevice": GLib.Variant("(o)", ("/net/reactivated/Fprint/Device/0",)),
             "ListEnrolledFingers": GLib.Variant("(as)", (reader,)), "GetSession": GLib.Variant("(o)", (SESSION,)), "GetUser": GLib.Variant("(o)", ("/org/freedesktop/login1/user/_0",)),
             "ListSessions": GLib.Variant("(a(susso))", ([("1", 0, "test", "seat0", SESSION)],)),
             "CanSuspend": GLib.Variant("(s)", ("yes",)), "CanRebootToBootLoaderMenu": GLib.Variant("(s)", ("no",))}
    invocation.return_value(reply.get(method))


def get(_c, _s, _p, _i, name):
    values = {"Version": "s51.1", "Active": True, "Id": "s1", "State": "sactive", "OnBattery": True, "Type": 2,
              "TimeToEmpty": 7200, "TimeToFull": 0, "IsPresent": True, "IconName": "sbattery-good-symbolic", "PowerSupply": True,
              "Display": ("1", SESSION), "Sessions": [("1", SESSION)], "ChargeThresholdEnabled": False, "ChargeThresholdSupported": False}
    if name == "State" and _i.endswith("Device"):
        return GLib.Variant("u", battery["State"])
    if name == "Percentage":
        return GLib.Variant("d", battery["Percentage"])
    kinds = {"Type": "u", "TimeToEmpty": "x", "TimeToFull": "x", "Display": "(so)", "Sessions": "a(so)"}
    value = values[name]
    if isinstance(value, str):
        return GLib.Variant("s", value[1:])
    return GLib.Variant(kinds.get(name, "b"), value)


for path, xml in (("/org/freedesktop/login1", LOGIND), (SESSION, LOGIND), ("/org/freedesktop/login1/user/_0", LOGIND),
                  ("/org/gnome/DisplayManager/Manager", GDM), ("/org/freedesktop/UPower", UPOWER), (DEVICE, UPOWER),
                  ("/net/reactivated/Fprint/Manager", FPRINT), ("/net/reactivated/Fprint/Device/0", FPRINT)):
    kind = {SESSION: "Session", "/org/freedesktop/login1": "login1.Manager", "/org/freedesktop/UPower": "UPower",
            DEVICE: "Device", "/net/reactivated/Fprint/Device/0": "Device", "/org/freedesktop/login1/user/_0": "User"}.get(path, "Manager")
    for iface in Gio.DBusNodeInfo.new_for_xml(xml).interfaces:
        if iface.name.endswith(kind):
            bus.register_object(path, iface, call, get, None)
for name in ("org.freedesktop.login1", "org.gnome.DisplayManager", "org.freedesktop.UPower", "net.reactivated.Fprint"):
    Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.NONE, None, None)
print("ready", flush=True)


def command(channel, _condition):
    line = channel.readline()
    if not line:
        loop.quit()
        return False
    word, *args = line.split()
    if word == "battery":
        battery.update(Percentage=float(args[0]), State=int(args[1]))
        bus.emit_signal(None, DEVICE, "org.freedesktop.DBus.Properties", "PropertiesChanged", GLib.Variant(
            "(sa{sv}as)", ("org.freedesktop.UPower.Device", {"Percentage": GLib.Variant("d", battery["Percentage"]),
                                                             "State": GLib.Variant("u", battery["State"])}, [])))
    elif word in ("sleep", "wake"):
        bus.emit_signal(None, "/org/freedesktop/login1", "org.freedesktop.login1.Manager", "PrepareForSleep",
                        GLib.Variant("(b)", (word == "sleep",)))
    elif word == "reader":
        reader[:] = ["right-index-finger"] if args == ["on"] else []
    elif word in ("lock", "unlock"):
        bus.emit_signal(None, SESSION, "org.freedesktop.login1.Session", word.capitalize(), None)
    return True


loop = GLib.MainLoop()
GLib.io_add_watch(sys.stdin, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP, command)
loop.run()
