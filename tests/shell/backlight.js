// (runs inside the shell) gives the virtual monitor a backlight, so GNOME's own brightness manager,
// slider and pop-up run for real. __backlight.brightness = n is a change made by the hardware keys.
const GObject = (await import('gi://GObject')).default;
const Backlight = GObject.registerClass({
    Properties: {brightness: GObject.ParamSpec.int('brightness', null, null, GObject.ParamFlags.READWRITE, 0, 65535, 100)},
}, class MkTestBacklight extends GObject.Object {
    get brightnessMin() { return 0; }
    get brightnessMax() { return 255; }
});
globalThis.__backlight = new Backlight({brightness: 128});
const [monitor] = global.backend.get_monitor_manager().get_logical_monitors()[0].get_monitors();
Object.getPrototypeOf(monitor).get_backlight = () => globalThis.__backlight;
Main.brightnessManager._monitorsChanged();
return Main.brightnessManager.globalScale?.value ?? null;
