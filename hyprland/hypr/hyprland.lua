-- MK Workstation: Hyprland session (Hyprland 0.57+, Lua config)
--
-- Installed to ~/.config/hypr/hyprland.lua by `scripts/setup-hyprland.sh --configure`, which
-- overwrites this file on every run. Put your own changes in ~/.config/hypr/user.lua: it is
-- loaded last, it is never overwritten, and anything in it wins.
--
-- Hyprland 0.57 dropped the old hyprland.conf format, so this is Lua. hyprlock.conf,
-- hypridle.conf and hyprpaper.conf still use the hyprlang format.
--
-- What GNOME sees: nothing. Every environment variable below only applies inside this session.
-- GNOME stays the default at the GDM login screen.

-- Colours: the configure step writes mk-colors.lua from GNOME's accent colour. If it is missing,
-- the session still starts with MK blue.
local ok_colors, colors = pcall(require, "mk-colors")
if not ok_colors or type(colors) ~= "table" then
    colors = {
        accent = "rgb(3584e4)",
        accent_soft = "rgba(3584e466)",
        inactive = "rgba(ffffff1a)",
    }
end

local bin = "$HOME/.local/bin/"
local terminal = "kitty"
local fileManager = "nautilus --new-window"
local launcher = "hyprlauncher"

------------------
---- MONITORS ----
------------------

-- The laptop panel (Legion 5 15AHP11: 2560x1600) at 1.25: a 2048x1280 desktop, the size GNOME
-- shows at 125 %. "auto" picked 1.6 or 2 there, which made everything huge. Highest refresh rate
-- the panel offers (165 Hz). Any other screen: its preferred mode, Hyprland's own scale.
-- A monitor line in ~/.config/hypr/user.lua wins over both (user.lua is loaded last).
hl.monitor({
    output = "eDP-1",
    mode = "highrr",
    position = "0x0",
    scale = 1.25,
})
hl.monitor({
    output = "",
    mode = "preferred",
    position = "auto",
    scale = "auto",
})

-------------------------------
---- ENVIRONMENT VARIABLES ----
-------------------------------

-- Session-only. GNOME never reads this file.
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("QT_WAYLAND_DISABLE_WINDOWDECORATION", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "auto")
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("XCURSOR_THEME", "Bibata-Modern-Ice")
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_THEME", "Bibata-Modern-Ice")   -- (falls back to XCURSOR_THEME when a theme has no hyprcursor build)
hl.env("HYPRCURSOR_SIZE", "24")
-- kitty reads its Hyprland look from here, so GNOME's kitty (if you use one) is untouched.
hl.env("KITTY_CONFIG_DIRECTORY", "$HOME/.config/mk-hyprland/kitty")

-------------------
---- AUTOSTART ----
-------------------

hl.on("hyprland.start", function()
    -- Portals first: VS Code and browser sign-ins (Secret Service), dark GTK theme (Settings
    -- portal) and screen sharing all go through them.
    hl.exec_cmd(bin .. "mk-hypr-session start")
    -- MK's bar and dock from MK's own config directory, so another Waybar/dock setup in
    -- ~/.config (ML4W and friends) can neither replace nor double them.
    hl.exec_cmd(bin .. "mk-hypr-bar")
    hl.exec_cmd(bin .. "mk-hypr-dock")
    hl.exec_cmd("swaync")
    hl.exec_cmd("hyprpaper")
    hl.exec_cmd("hypridle")
    hl.exec_cmd(launcher .. " -d")
    hl.exec_cmd("nm-applet --indicator")
    hl.exec_cmd("blueman-applet")
    -- Clipboard history for Super+V: text and images.
    hl.exec_cmd("wl-paste --type text --watch cliphist store")
    hl.exec_cmd("wl-paste --type image --watch cliphist store")
end)

-----------------------
---- LOOK AND FEEL ----
-----------------------

hl.config({
    general = {
        gaps_in = 8,
        gaps_out = 10,
        border_size = 2,
        col = {
            active_border = colors.accent,
            inactive_border = colors.inactive,
        },
        resize_on_border = true,
        allow_tearing = false,
        layout = "dwindle",
    },

    decoration = {
        rounding = 14,
        rounding_power = 2,
        active_opacity = 1.0,
        inactive_opacity = 1.0,
        shadow = {
            enabled = true,
            range = 18,
            render_power = 3,
            color = 0x55000000,
        },
        -- Light blur: one pass. It is only drawn behind Waybar, notifications and menus.
        blur = {
            enabled = true,
            size = 6,
            passes = 1,
            vibrancy = 0.12,
            new_optimizations = true,
            xray = false,
        },
        -- 0.57 can wobble windows while you drag them. Off: the brief asks for crisp, not jelly.
        wobble = {
            enabled = false,
        },
    },

    animations = {
        enabled = true,
    },
})

-- Motion. Hyprland's speed is in tenths of a second: 1.8 = 180 ms.
-- mkSettle is a very small overshoot (EASE_OUT_BACK, kept subtle), mkOut is a plain ease-out.
hl.curve("mkSettle", { type = "bezier", points = { { 0.25, 1.12 }, { 0.45, 1 } } })
hl.curve("mkOut", { type = "bezier", points = { { 0.22, 1 }, { 0.36, 1 } } })
hl.curve("mkIn", { type = "bezier", points = { { 0.55, 0 }, { 1, 0.45 } } })
hl.curve("linear", { type = "bezier", points = { { 0, 0 }, { 1, 1 } } })

hl.animation({ leaf = "global", enabled = true, speed = 2, bezier = "mkOut" })
hl.animation({ leaf = "windowsIn", enabled = true, speed = 1.8, bezier = "mkSettle", style = "popin 92%" })
hl.animation({ leaf = "windowsMove", enabled = true, speed = 1.8, bezier = "mkSettle" })
hl.animation({ leaf = "windowsOut", enabled = true, speed = 1.3, bezier = "mkIn", style = "popin 92%" })
hl.animation({ leaf = "border", enabled = true, speed = 2, bezier = "mkOut" })
hl.animation({ leaf = "fade", enabled = true, speed = 1.6, bezier = "mkOut" })
hl.animation({ leaf = "fadeOut", enabled = true, speed = 1.3, bezier = "mkIn" })
hl.animation({ leaf = "layersIn", enabled = true, speed = 1.6, bezier = "mkOut", style = "fade" })
hl.animation({ leaf = "layersOut", enabled = true, speed = 1.3, bezier = "mkIn", style = "fade" })
hl.animation({ leaf = "workspaces", enabled = true, speed = 1.9, bezier = "mkOut", style = "slide" })
hl.animation({ leaf = "specialWorkspace", enabled = true, speed = 1.8, bezier = "mkSettle", style = "slidevert" })

-- Workspaces 1-5 always exist (the bar shows five dots; Ctrl+Super+Left/Right cycles them).
for i = 1, 5 do
    hl.workspace_rule({ workspace = tostring(i), persistent = true })
end

-- No gaps, border or rounding when a window is maximized (Super+Up) or fullscreen.
hl.workspace_rule({ workspace = "f[1]", gaps_out = 0, gaps_in = 0 })
hl.window_rule({
    name = "mk-maximized-flat",
    match = { float = false, workspace = "f[1]" },
    border_size = 0,
    rounding = 0,
})
hl.window_rule({
    name = "mk-fullscreen-flat",
    match = { fullscreen = true },
    border_size = 0,
    rounding = 0,
})

hl.config({
    dwindle = {
        preserve_split = true,
    },
})

----------------
----  MISC  ----
----------------

hl.config({
    misc = {
        force_default_wallpaper = 0,
        disable_hyprland_logo = true,
        disable_splash_rendering = true,
        focus_on_activate = true,
        -- After waking from sleep the screen comes back with the lock screen already drawn.
        allow_session_lock_restore = true,
    },
    ecosystem = {
        no_update_news = true,
        no_donation_nag = true,
    },
    layers = {
        allow_new_top_layers_over_existing_fullscreen = false,
    },
})

---------------
---- INPUT ----
---------------

hl.config({
    input = {
        kb_layout = "us",
        follow_mouse = 1,
        sensitivity = 0,
        touchpad = {
            natural_scroll = true,
            tap_to_click = true,
            disable_while_typing = true,
        },
    },
})

hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })

---------------------
---- KEYBINDINGS ----
---------------------
-- Ctrl+Alt+Arrow is deliberately left unbound: Zen Browser uses it for its workspaces.
-- Super+L moves focus (H/J/K/L tiling); lock is Super+Escape.

local mod = "SUPER"

-- Apps
hl.bind(mod .. " + Return", hl.dsp.exec_cmd(terminal), { description = "Terminal" })
hl.bind(mod .. " + T", hl.dsp.exec_cmd(terminal), { description = "Terminal" })
hl.bind(mod .. " + E", hl.dsp.exec_cmd(fileManager), { description = "Files" })
hl.bind(mod .. " + Space", hl.dsp.exec_cmd(launcher), { description = "App launcher" })
hl.bind(mod .. " + R", hl.dsp.exec_cmd(launcher), { description = "App launcher" })
hl.bind(mod .. " + V", hl.dsp.exec_cmd(bin .. "mk-hypr-clip"), { description = "Clipboard history" })
hl.bind(mod .. " + O", hl.dsp.exec_cmd(bin .. "mk-hypr-wheel"), { description = "Quick-action wheel (as in GNOME)" })
hl.bind(mod .. " + N", hl.dsp.exec_cmd("swaync-client -t -sw"), { description = "Quick settings and notifications" })
hl.bind(mod .. " + grave", hl.dsp.exec_cmd(bin .. "mk-hypr-scratch"), { description = "Scratchpad terminal" })
hl.bind(mod .. " + Escape", hl.dsp.exec_cmd("loginctl lock-session"), { description = "Lock" })
hl.bind(mod .. " + SHIFT + Escape", hl.dsp.exec_cmd("hyprshutdown"), { description = "Log out / power" })

-- Screenshots: always saved to ~/Pictures/Screenshots and copied to the clipboard.
hl.bind("Print", hl.dsp.exec_cmd(bin .. "mk-hypr-shot screen"), { description = "Screenshot: screen" })
hl.bind("ALT + Print", hl.dsp.exec_cmd(bin .. "mk-hypr-shot window"), { description = "Screenshot: window" })
hl.bind(mod .. " + SHIFT + S", hl.dsp.exec_cmd(bin .. "mk-hypr-shot area"), { description = "Screenshot: area" })
hl.bind(mod .. " + SHIFT + T", hl.dsp.exec_cmd(bin .. "mk-hypr-shot ocr"), { description = "Copy text from an area (OCR)" })

-- Windows
hl.bind(mod .. " + Q", hl.dsp.window.close(), { description = "Close window" })
hl.bind(mod .. " + F", hl.dsp.window.fullscreen({ mode = "fullscreen" }), { description = "Fullscreen" })
hl.bind(mod .. " + Up", hl.dsp.window.fullscreen({ mode = "maximized" }), { description = "Maximize / restore" })
hl.bind(mod .. " + SHIFT + Space", hl.dsp.window.float({ action = "toggle" }), { description = "Float / tile" })
hl.bind(mod .. " + P", hl.dsp.window.pseudo(), { description = "Pseudo-tile" })
hl.bind(mod .. " + S", hl.dsp.layout("togglesplit"), { description = "Flip split" })

-- Keyboard-first tiling: Super + arrows / H J K L moves focus, add Shift to move the window.
-- (Super+Up is maximize, so focus-up is Super+K.)
local directions = {
    { key = "H", dir = "left" },
    { key = "J", dir = "down" },
    { key = "K", dir = "up" },
    { key = "L", dir = "right" },
    { key = "Left", dir = "left" },
    { key = "Right", dir = "right" },
    { key = "Down", dir = "down" },
}
for _, d in ipairs(directions) do
    hl.bind(mod .. " + " .. d.key, hl.dsp.focus({ direction = d.dir }))
    hl.bind(mod .. " + SHIFT + " .. d.key, hl.dsp.window.move({ direction = d.dir }))
end
hl.bind(mod .. " + SHIFT + Up", hl.dsp.window.move({ direction = "up" }))

-- Resize the focused window with Super+Ctrl+H/J/K/L (held keys repeat).
hl.bind(mod .. " + CTRL + H", hl.dsp.window.resize({ x = -40, y = 0, relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + L", hl.dsp.window.resize({ x = 40, y = 0, relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + K", hl.dsp.window.resize({ x = 0, y = -40, relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + J", hl.dsp.window.resize({ x = 0, y = 40, relative = true }), { repeating = true })

-- Switcher: Super+Tab / Alt+Tab focus the next window and raise it, Shift goes back.
local function cycle(next)
    return function()
        hl.dispatch(hl.dsp.window.cycle_next({ next = next }))
        hl.dispatch(hl.dsp.window.alter_zorder({ mode = "top" }))
    end
end
hl.bind(mod .. " + Tab", cycle(true), { description = "Next window" })
hl.bind(mod .. " + SHIFT + Tab", cycle(false), { description = "Previous window" })
hl.bind("ALT + Tab", cycle(true), { description = "Next window" })
hl.bind("ALT + SHIFT + Tab", cycle(false), { description = "Previous window" })

-- Workspaces: Super+1..0 goes there, Super+Shift+1..0 sends the window there.
for i = 1, 10 do
    local key = i % 10
    hl.bind(mod .. " + " .. key, hl.dsp.focus({ workspace = i }))
    hl.bind(mod .. " + SHIFT + " .. key, hl.dsp.window.move({ workspace = i }))
end
-- Ctrl+Super+Left/Right steps through workspaces (1-5 always exist, so it cycles them cleanly).
-- Ctrl+Alt+Left/Right stays Zen Browser's.
hl.bind(mod .. " + CTRL + Right", hl.dsp.focus({ workspace = "e+1" }), { description = "Next workspace" })
hl.bind(mod .. " + CTRL + Left", hl.dsp.focus({ workspace = "e-1" }), { description = "Previous workspace" })
hl.bind(mod .. " + Page_Down", hl.dsp.focus({ workspace = "e+1" }))
hl.bind(mod .. " + Page_Up", hl.dsp.focus({ workspace = "e-1" }))
hl.bind(mod .. " + mouse_down", hl.dsp.focus({ workspace = "e+1" }))
hl.bind(mod .. " + mouse_up", hl.dsp.focus({ workspace = "e-1" }))

-- Mouse: Super + drag moves, Super + right-drag resizes.
hl.bind(mod .. " + mouse:272", hl.dsp.window.drag(), { mouse = true })
hl.bind(mod .. " + mouse:273", hl.dsp.window.resize(), { mouse = true })

-- Volume and brightness repeat when held; they also work on the lock screen.
hl.bind("XF86AudioRaiseVolume", hl.dsp.exec_cmd("wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+"), { locked = true, repeating = true })
hl.bind("XF86AudioLowerVolume", hl.dsp.exec_cmd("wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-"), { locked = true, repeating = true })
hl.bind("XF86AudioMute", hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle"), { locked = true })
hl.bind("XF86AudioMicMute", hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle"), { locked = true })
hl.bind("XF86MonBrightnessUp", hl.dsp.exec_cmd("brightnessctl -e4 -n2 set 5%+"), { locked = true, repeating = true })
hl.bind("XF86MonBrightnessDown", hl.dsp.exec_cmd("brightnessctl -e4 -n2 set 5%-"), { locked = true, repeating = true })
-- Track keys never repeat: one press is one skip, however long the key is held (F9/F11 on
-- the Legion send these).
hl.bind("XF86AudioNext", hl.dsp.exec_cmd("playerctl next"), { locked = true })
hl.bind("XF86AudioPrev", hl.dsp.exec_cmd("playerctl previous"), { locked = true })
hl.bind("XF86AudioPlay", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
hl.bind("XF86AudioPause", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })

--------------------------------
---- WINDOWS AND WORKSPACES ----
--------------------------------

-- Scratchpad: the terminal with class mk-scratch lives on special:scratch and drops down from
-- the top over whatever workspace you are on (Super+`).
hl.window_rule({
    name = "mk-scratchpad",
    match = { class = "^mk-scratch$" },
    workspace = "special:scratch silent",
    float = true,
    size = "monitor_w*0.62 monitor_h*0.48",
    move = "monitor_w*0.19 46",
})

-- Small utility windows float, centred.
hl.window_rule({
    name = "mk-float-utilities",
    match = { class = "^(pavucontrol|org.pulseaudio.pavucontrol|blueman-manager|nm-connection-editor|org.gnome.Calculator|zenity|hyprland-run)$" },
    float = true,
    center = true,
})
hl.window_rule({
    name = "mk-float-dialogs",
    match = { modal = true },
    float = true,
    center = true,
})

-- Picture-in-picture stays on top, pinned to every workspace.
hl.window_rule({
    name = "mk-pip",
    match = { title = "^(Picture-in-Picture|Picture in picture)$" },
    float = true,
    pin = true,
    keep_aspect_ratio = true,
})

-- Video and games: keep the screen awake while they are fullscreen.
hl.window_rule({
    name = "mk-idle-fullscreen",
    match = { class = ".*" },
    idle_inhibit = "fullscreen",
})

-- Apps don't get to maximize themselves into a different layout behind your back.
hl.window_rule({
    name = "mk-suppress-maximize",
    match = { class = ".*" },
    suppress_event = "maximize",
})

-- XWayland drag fix from Hyprland's own example config.
hl.window_rule({
    name = "mk-fix-xwayland-drags",
    match = { class = "^$", title = "^$", xwayland = true, float = true, fullscreen = false, pin = false },
    no_focus = true,
})

-- Glass: blur behind the bar, notifications, the launcher and the menus.
for _, ns in ipairs({ "waybar", "nwg-dock", "swaync-control-center", "swaync-notification-window", "launcher", "hyprlauncher", "mk-wheel" }) do
    hl.layer_rule({ match = { namespace = ns }, blur = true, ignore_alpha = 0.2 })
end

-------------------
---- YOUR BITS ----
-------------------

-- ~/.config/hypr/user.lua is yours: loaded last, never overwritten by MK.
local ok_user, err = pcall(require, "user")
if not ok_user and not tostring(err):find("module 'user' not found", 1, true) then
    hl.notification.create({ text = "MK: ~/.config/hypr/user.lua failed: " .. tostring(err), duration = 10000 })
end
