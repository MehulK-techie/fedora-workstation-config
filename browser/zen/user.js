// === 1. Wayland & High-Refresh WebRender Smoothness ===
user_pref("gfx.webrender.all", true);
user_pref("gfx.webrender.compositor", true);
user_pref("widget.wayland.fractional-scale.enabled", true);
user_pref("general.smoothScroll", true);
user_pref("general.smoothScroll.msdPhysics.enabled", true);

// === 2. Hardware Video Decoding (VA-API on Linux) ===
user_pref("media.ffmpeg.vaapi.enabled", true);
user_pref("media.hardware-video-decoding.enabled", true);
user_pref("media.av1.enabled", true);

// === 3. Keep RAM Usage Lean Across Workspaces ===
user_pref("browser.tabs.unloadOnLowMemory", true);
user_pref("zen.tabs.unloader.enabled", true);
user_pref("zen.tabs.unloader.timeout-minutes", 20);
user_pref("browser.sessionstore.interval", 30000);

// === 4. Snappy Ergonomics & Custom CSS Support ===
user_pref("browser.ctrlTab.sortByRecentlyUsed", true);
user_pref("zen.keyboard.shortcuts.enabled", true);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("browser.aboutConfig.showWarning", false);

// === 5. Clean Startup & Telemetry Reduction ===
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("dom.security.https_only_mode", true);
