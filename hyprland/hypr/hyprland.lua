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

local home = os.getenv("HOME") or ""
local bin = home .. "/.local/bin/"
local terminal = "kitty"
local fileManager = "nautilus --new-window"

-- The MK shell (Quickshell) is up while this file exists; mk-hypr-shell creates and removes it.
-- Every key that opens a panel checks it, so the key still does its job on the simple desktop.
local ready_file = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/mk-shell/ready"
local function shell_ready()
    local f = io.open(ready_file)
    if f then
        f:close()
        return true
    end
    return false
end
local function shell(name)
    hl.dispatch(hl.dsp.global("mk:" .. name))
end
-- A key for one of the shell's panels
local function panel(name, shortcut)
    return function()
        if shell_ready() then
            shell(shortcut or name)
        else
            hl.dispatch(hl.dsp.exec_cmd(bin .. "mk-hypr-shell open " .. name))
        end
    end
end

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
-- GDM can start a session with a bare PATH and without Flatpak's launchers. Then apps in
-- ~/.local/bin (every MK app) fail to start and Flatpak apps are missing from the launcher.
local function with_dirs(value, dirs, first)
    for _, dir in ipairs(dirs) do
        if not (":" .. value .. ":"):find(":" .. dir .. ":", 1, true) then
            value = first and (dir .. ":" .. value) or (value .. ":" .. dir)
        end
    end
    return value
end
hl.env("PATH", with_dirs(os.getenv("PATH") or "/usr/local/bin:/usr/bin", { home .. "/.local/bin" }, true))
hl.env("XDG_DATA_DIRS", with_dirs(os.getenv("XDG_DATA_DIRS") or "/usr/local/share:/usr/share",
    { "/var/lib/flatpak/exports/share", home .. "/.local/share/flatpak/exports/share" }, true))
hl.env("XDG_CURRENT_DESKTOP", "Hyprland")
hl.env("XDG_SESSION_TYPE", "wayland")
hl.env("XDG_SESSION_DESKTOP", "Hyprland")
hl.env("QT_QPA_PLATFORM", "wayland;xcb")
hl.env("QT_WAYLAND_DISABLE_WINDOWDECORATION", "1")
hl.env("ELECTRON_OZONE_PLATFORM_HINT", "auto")
hl.env("GDK_BACKEND", "wayland,x11")             -- GTK apps use XWayland only when they must
hl.env("MOZ_ENABLE_WAYLAND", "1")
hl.env("XCURSOR_THEME", "Bibata-Modern-Ice")
hl.env("XCURSOR_SIZE", "24")
hl.env("HYPRCURSOR_THEME", "Bibata-Modern-Ice")   -- (falls back to XCURSOR_THEME when a theme has no hyprcursor build)
hl.env("HYPRCURSOR_SIZE", "24")
-- kitty reads its Hyprland look from here, so GNOME's kitty (if you use one) is untouched.
hl.env("KITTY_CONFIG_DIRECTORY", home .. "/.config/mk-hyprland/kitty")

-------------------
---- AUTOSTART ----
-------------------

-- hyprland.start fires once per login, never on a reload, and every helper checks that it isn't
-- running already, so nothing is ever started twice.
hl.on("hyprland.start", function()
    -- Environment for D-Bus and systemd, portals (screen sharing, file pickers, dark theme), the
    -- polkit agent, clipboard history, wallpaper and idle/lock
    hl.exec_cmd(bin .. "mk-hypr-session start")
    -- Bar, dock, launcher, notifications. Falls back to Waybar + swaync if it can't run.
    hl.exec_cmd(bin .. "mk-hypr-shell start")
end)
-- Leave nothing behind for the next login (GNOME, usually)
hl.on("hyprland.shutdown", function()
    hl.exec_cmd(bin .. "mk-hypr-session stop")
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
        -- Two small passes, drawn only behind the bar, the dock and open panels (never behind
        -- windows), so an idle desktop costs the GPU nothing.
        blur = {
            enabled = true,
            size = 5,
            passes = 2,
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

-- No gaps, border or rounding when a window is maximized (Super+M) or fullscreen.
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
        -- Any key or mouse movement wakes the screens, even if hypridle's own resume is late.
        key_press_enables_dpms = true,
        mouse_move_enables_dpms = true,
        -- After waking from sleep the screen comes back with the lock screen already drawn.
        allow_session_lock_restore = true,
    },
    ecosystem = {
        no_update_news = true,
        no_donation_nag = true,
    },
    -- Draw only when something changed (this is misc:vfr in guides for older versions)
    debug = {
        vfr = true,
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
-- Descriptions are "Group | What it does": Super+/ lists them from the running compositor.
-- Ctrl+Alt+Arrow is deliberately left unbound: Zen Browser uses it for its workspaces.

local mod = "SUPER"
local function key(keys, action, text, flags)
    flags = flags or {}
    flags.description = text
    hl.bind(keys, action, flags)
end
local function run(cmd)
    return hl.dsp.exec_cmd(cmd)
end

-- Super+Tab / Alt+Tab. `switching` is true from the first Tab until the modifier is let go:
-- meanwhile Super+arrows, Enter and Esc belong to the switcher.
local switching = false
local function switch(forward)
    return function()
        if shell_ready() then
            switching = true
            shell(forward and "switcher-next" or "switcher-previous")
        else
            hl.dispatch(hl.dsp.window.cycle_next({ next = forward }))
            hl.dispatch(hl.dsp.window.alter_zorder({ mode = "top" }))
        end
    end
end
-- NAME goes to the switcher while it is open, otherwise the key does its usual job
local function unless_switching(name, action)
    return function()
        if switching then
            shell(name)
        elseif type(action) == "function" then
            action()
        else
            hl.dispatch(action)
        end
    end
end
key(mod .. " + Tab", switch(true), "Windows | Switch apps (hold, then Tab or arrows, down for its windows)")
key(mod .. " + SHIFT + Tab", switch(false), "Windows | Switch apps backward")
key("ALT + Tab", switch(true), "Windows | Switch apps (hold, then Tab or arrows, down for its windows)")
key("ALT + SHIFT + Tab", switch(false), "Windows | Switch apps backward")
for _, k in ipairs({ "SUPER + Super_L", "SUPER + Super_R", "ALT + Alt_L" }) do
    -- transparent: runs even though Tab was pressed in between
    hl.bind(k, function()
        if switching then
            switching = false
            shell("switcher-commit")
        end
    end, { release = true, transparent = true })
end

-- Launcher and panels. A tap on Super alone opens the overview, with its search ready for typing.
key("SUPER + Super_L", panel("overview", "super-tap"), "Launch | Overview: search, workspaces and windows", { release = true })
key(mod .. " + S", panel("overview"), "Launch | Overview: search, workspaces and windows")
key(mod .. " + Space", panel("launcher"), "Launch | Apps (type >command to run, =sum to calculate)")
key(mod .. " + A", panel("launcher"), "Launch | Apps (type >command to run, =sum to calculate)")
key(mod .. " + R", panel("launcher"), "Launch | Apps (another key)")
key(mod .. " + Return", unless_switching("switcher-commit", run(terminal)), "Launch | Terminal")
key(mod .. " + T", run(terminal), "Launch | Terminal")
key(mod .. " + E", run(fileManager), "Launch | Files")
key(mod .. " + B", run("gtk-launch \"$(xdg-settings get default-web-browser)\""), "Launch | Web browser")
key(mod .. " + N", run(bin .. "mk-notes"), "Launch | MK Notes")
key(mod .. " + SHIFT + N", run(bin .. "mk-companion"), "Launch | Companion: reminders and tasks")
key(mod .. " + C", run(bin .. "camera-controls"), "Launch | Photo Booth")
key(mod .. " + grave", run(bin .. "mk-hypr-scratch"), "Launch | Scratchpad terminal")
key("CTRL + SHIFT + Escape", run(bin .. "mk-hypr-pulse --open"), "Launch | System Monitor")

key(mod .. " + I", panel("island"), "Panels | Dynamic Island and its dial")
key(mod .. " + BackSpace", panel("island"), "Panels | Dynamic Island and its dial")
key(mod .. " + V", panel("clipboard"), "Panels | Clipboard history")
key(mod .. " + period", panel("emoji"), "Panels | Emoji")
key(mod .. " + SHIFT + A", panel("quick"), "Panels | Quick Settings and notifications")
key(mod .. " + SHIFT + D", panel("calendar"), "Panels | Calendar")
key(mod .. " + slash", panel("shortcuts"), "Panels | This list")
key(mod .. " + O", run(bin .. "mk-hypr-wheel"), "Panels | Quick-action wheel")

-- Session
key(mod .. " + L", run("loginctl lock-session"), "Session | Lock")
key(mod .. " + Escape", unless_switching("switcher-cancel", run("loginctl lock-session")), "Session | Lock")
key(mod .. " + SHIFT + Escape", panel("power"), "Session | Log out, sleep, restart, shut down")
key(mod .. " + SHIFT + X", panel("power"), "Session | Log out, sleep, restart, shut down")

-- Screenshots: always saved to ~/Pictures/Screenshots and copied to the clipboard.
key("Print", run(bin .. "mk-hypr-shot screen"), "Screenshots | Whole screen")
key("ALT + Print", run(bin .. "mk-hypr-shot window"), "Screenshots | This window")
key(mod .. " + SHIFT + S", run(bin .. "mk-hypr-shot area"), "Screenshots | Pick an area")
key(mod .. " + SHIFT + T", run(bin .. "mk-hypr-shot ocr"), "Screenshots | Copy the text in an area")

-- Windows
key(mod .. " + Q", hl.dsp.window.close(), "Windows | Close")
key("ALT + F4", hl.dsp.window.close(), "Windows | Close")
key(mod .. " + F", hl.dsp.window.fullscreen({ mode = "fullscreen" }), "Windows | Fullscreen")
key(mod .. " + M", hl.dsp.window.fullscreen({ mode = "maximized" }), "Windows | Maximize or restore")
key(mod .. " + SHIFT + F", hl.dsp.window.fullscreen({ mode = "maximized" }), "Windows | Maximize or restore")
key(mod .. " + Z", panel("snap"), "Windows | Snap presets (halves, thirds, card)")
key(mod .. " + SHIFT + Space", hl.dsp.window.float({ action = "toggle" }), "Windows | Float or tile")
key(mod .. " + J", hl.dsp.layout("togglesplit"), "Windows | Split sideways or downward")
key(mod .. " + P", hl.dsp.window.pseudo(), "Windows | Keep its own size inside the tile")

-- Super + arrows focus, + Shift moves the window that way, + Alt resizes it.
local grow = { left = { -40, 0 }, right = { 40, 0 }, up = { 0, -40 }, down = { 0, 40 } }
local to_switcher = { left = "switcher-previous", right = "switcher-next", up = "switcher-up", down = "switcher-down" }
for _, arrow in ipairs({ "Left", "Right", "Up", "Down" }) do
    local dir = arrow:lower()
    key(mod .. " + " .. arrow, unless_switching(to_switcher[dir], hl.dsp.focus({ direction = dir })), "Windows | Focus " .. dir)
    key(mod .. " + SHIFT + " .. arrow, hl.dsp.window.move({ direction = dir }), "Windows | Move " .. dir)
    key(mod .. " + ALT + " .. arrow, hl.dsp.window.resize({ x = grow[dir][1], y = grow[dir][2], relative = true }),
        "Windows | Resize " .. dir, { repeating = true })
end

-- Workspaces: Super+1..9 (0 is 10) goes there, with Shift the window goes there.
for i = 1, 10 do
    local n = i % 10
    key(mod .. " + " .. n, hl.dsp.focus({ workspace = i }), "Workspaces | Go to " .. i)
    key(mod .. " + SHIFT + " .. n, hl.dsp.window.move({ workspace = i }), "Workspaces | Move the window to " .. i)
end
-- 1-5 always exist, so these step through them cleanly.
key(mod .. " + CTRL + Right", hl.dsp.focus({ workspace = "e+1" }), "Workspaces | Next")
key(mod .. " + CTRL + Left", hl.dsp.focus({ workspace = "e-1" }), "Workspaces | Previous")
key(mod .. " + Page_Down", hl.dsp.focus({ workspace = "e+1" }), "Workspaces | Next")
key(mod .. " + Page_Up", hl.dsp.focus({ workspace = "e-1" }), "Workspaces | Previous")
hl.bind(mod .. " + mouse_down", hl.dsp.focus({ workspace = "e+1" }))
hl.bind(mod .. " + mouse_up", hl.dsp.focus({ workspace = "e-1" }))

-- Mouse: Super + drag moves, Super + right-drag resizes.
hl.bind(mod .. " + mouse:272", hl.dsp.window.drag(), { mouse = true, description = "Windows | Move with the mouse" })
hl.bind(mod .. " + mouse:273", hl.dsp.window.resize(), { mouse = true, description = "Windows | Resize with the mouse" })

-- Volume and brightness repeat when held; they also work on the lock screen.
-- The island shows the new level by itself: it follows PipeWire and the backlight, not the keys.
local held = { locked = true, repeating = true }
local once = { locked = true }
local function media(keys, cmd, text, flags)
    key(keys, run(cmd), "Media | " .. text, { locked = flags.locked, repeating = flags.repeating })
end
media("XF86AudioRaiseVolume", "wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+", "Volume up", held)
media("XF86AudioLowerVolume", "wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-", "Volume down", held)
media("XF86AudioMute", "wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle", "Mute", once)
media("XF86AudioMicMute", "wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle", "Mute the microphone", once)
media("XF86MonBrightnessUp", "brightnessctl -e4 -n2 set 5%+", "Brightness up", held)
media("XF86MonBrightnessDown", "brightnessctl -e4 -n2 set 5%-", "Brightness down", held)
-- Track keys never repeat: one press is one skip, however long the key is held (F9/F11 on
-- the Legion send these).
media("XF86AudioNext", "playerctl next", "Next track", once)
media("XF86AudioPrev", "playerctl previous", "Previous track", once)
media("XF86AudioPlay", "playerctl play-pause", "Play or pause", once)
media("XF86AudioPause", "playerctl play-pause", "Play or pause", once)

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
-- The MK shell animates its own panels, so Hyprland doesn't animate them a second time. The bar
-- only ever has the wallpaper behind it: xray reuses the blurred wallpaper instead of redoing it.
hl.layer_rule({ match = { namespace = "mk-bar" }, blur = true, ignore_alpha = 0.2, no_anim = true, xray = true })
for _, ns in ipairs({ "mk-dock", "mk-overlay", "mk-toasts" }) do
    hl.layer_rule({ match = { namespace = ns }, blur = true, ignore_alpha = 0.2, no_anim = true })
end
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
