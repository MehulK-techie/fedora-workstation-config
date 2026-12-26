// MK Shell Engine: which third-party extensions are on. The engine's dock and
// blur stand aside while Dash to Dock or Blur my Shell runs, and come up when
// they're switched off, without a restart.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const DASH_TO_DOCK = 'dash-to-dock@micxgx.gmail.com';
export const BLUR_MY_SHELL = 'blur-my-shell@aunetx';
export const MAGIC_LAMP = 'compiz-alike-magic-lamp-effect@hermes83.github.com';
export const BURN_MY_WINDOWS = 'burn-my-windows@schneegans.github.com';
// 3 and 4 fingers on the touchpad: gestures.js does it otherwise
export const TOUCHPAD_GESTURES = 'touchpad-gesture-customization@coooolapps.com';
// WACK Sonoma Live Lockscreen (MK's unified build): it brings its own desktop live
// wallpaper and, in the top bar, Finder, Places and the app indicator
export const UNIFIED = 'wack-sonoma-lockscreen@rinzler69-wastaken.github.com';

const ACTIVE = 1;     // ExtensionState.ACTIVE (named ENABLED before GNOME 48)

export function isActive(uuid) {
    return Main.extensionManager.lookup(uuid)?.state === ACTIVE;
}

// Call CALLBACK whenever any extension starts or stops; returns a disconnect function.
export function watch(callback) {
    const id = Main.extensionManager.connect('extension-state-changed', () => callback());
    return () => Main.extensionManager.disconnect(id);
}
