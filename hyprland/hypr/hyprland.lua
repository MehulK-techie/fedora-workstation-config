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

-- A key for one of the shell's panels (mk-hypr-shell knows which program draws it, Noctalia or,
-- after a crash, the simple desktop)
local function panel(name)
    return hl.dsp.exec_cmd(bin .. "mk-hypr-shell open " .. name)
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
    -- Environment for D-Bus and systemd, portals (screen sharing, file pickers, dark theme),
    -- clipboard history and idle/lock
    hl.exec_cmd(bin .. "mk-hypr-session start")
    -- Noctalia: bar, dock, launcher, notifications, wallpaper. Falls back to Waybar + swaync if it can't run.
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
        gaps_in = 3,
        gaps_out = 6,
        border_size = 1,
        col = {
            active_border = colors.accent,
            inactive_border = colors.inactive,
        },
        resize_on_border = true,
        allow_tearing = false,
        -- Every window opens as wide as the screen, on a strip you glide along. Nothing is ever
        -- split until you ask for it (Super+Z).
        layout = "scrolling",
    },

    decoration = {
        rounding = 8,
        rounding_power = 2,
        active_opacity = 1.0,
        inactive_opacity = 1.0,
        shadow = {
            enabled = true,
            range = 12,
            render_power = 3,
            color = 0x55000000,
        },
        -- Panels are matte, not glass: no blur pass anywhere, on battery or off it.
        blur = {
            enabled = false,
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
    scrolling = {
        column_width = 1.0,
        fullscreen_on_one_column = true,
        -- glide just far enough to show the whole window, and follow whatever gets the focus
        focus_fit_method = 1,
        follow_focus = true,
        -- the first and the last window are ends, not a loop
        wrap_focus = false,
        wrap_swapcol = false,
        explicit_column_widths = "0.333, 0.5, 0.667, 1.0",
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

-- Touchpad. Super+/ lists these too: `hyprctl binds` doesn't know gestures, so they are noted in a
-- small file for it.
local gestures = {}
local function gesture(spec, keys, text)
    hl.gesture(spec)
    gestures[#gestures + 1] = keys .. "\t" .. text
end
gesture({ fingers = 3, direction = "horizontal", action = "scroll_move" }, "3-finger swipe", "Windows | Glide along the windows")
gesture({ fingers = 4, direction = "horizontal", action = "workspace" }, "4-finger swipe", "Windows | Next or previous workspace")
gesture({ fingers = 3, direction = "up", action = function() hl.dispatch(panel("overview")) end }, "3-finger swipe up",
    "Essentials | Overview: windows and search")
gesture({ fingers = 4, direction = "up", action = function() hl.dispatch(panel("overview")) end }, "4-finger swipe up",
    "Essentials | Overview: windows and search")
local notes = io.open((os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/mk-gestures", "w")
if notes then
    notes:write(table.concat(gestures, "\n"), "\n")
    notes:close()
end

---------------------------
---- GLIDING, SPLITTING ----
---------------------------
-- What the arrow keys, the wheel over the bar and Super+Z do. Global on purpose: the bar and the
-- panels call these with `hyprctl eval 'mk.glide("right")'` (mk-hypr-window).
mk = {}

local function msg(text)
    hl.dispatch(hl.dsp.layout(text))
end

-- The column of a window on the strip, or nil for a floating or fullscreen one: layout messages
-- only make sense for the first kind, and are errors for the rest.
local function column(window)
    local layout = window and not window.floating and window.layout
    return layout and layout.name == "scrolling" and layout.column or nil
end

local function last_column(window)
    local last = 0
    for _, other in ipairs(hl.get_workspace_windows(window.workspace) or {}) do
        local c = column(other)
        last = c and math.max(last, c.index) or last
    end
    return last
end

-- To the window on the left or right. Past the end of the strip: the next monitor, if there is one.
function mk.glide(direction)
    local window = hl.get_active_window()
    local c = column(window)
    if c and (direction == "left" and c.index > 0 or direction == "right" and c.index < last_column(window)) then
        msg("focus " .. direction:sub(1, 1))
    elseif window and window.floating or #hl.get_monitors() > 1 then
        hl.dispatch(hl.dsp.focus({ direction = direction }))
    end
end

-- The window itself moves: along the strip, or by 40 px when it floats
function mk.carry(direction)
    local window = hl.get_active_window()
    if column(window) and (direction == "left" or direction == "right") then
        msg("swapcol " .. direction:sub(1, 1))
    elseif window then
        hl.dispatch(hl.dsp.window.move({ direction = direction }))
    end
end

-- Narrower or wider: a column in steps of a tenth of the screen, a floating window by 40 px
local grow = { left = { -40, 0 }, right = { 40, 0 }, up = { 0, -40 }, down = { 0, 40 } }
function mk.resize(direction)
    local window = hl.get_active_window()
    if column(window) and (direction == "left" or direction == "right") then
        msg("colresize " .. (direction == "left" and "-0.1" or "+0.1"))
    elseif window then
        hl.dispatch(hl.dsp.window.resize({ x = grow[direction][1], y = grow[direction][2], relative = true }))
    end
end

-- Super+Z. NAME is one of the choices of the split panel; this window and the ones after it on the
-- strip (or before it, at the end) take part.
local splits = { halves = { 0.5, 0.5 }, wide = { 0.667, 0.333 }, narrow = { 0.333, 0.667 }, thirds = { 0.333, 0.333, 0.333 } }
function mk.place(name)
    local window = hl.get_active_window()
    if not window then
        return
    end
    if name == "card" then
        hl.dispatch(hl.dsp.window.float({ action = "enable" }))
        local monitor = window.monitor
        hl.dispatch(hl.dsp.window.resize({ x = math.floor(monitor.width / monitor.scale * 0.6),
            y = math.floor(monitor.height / monitor.scale * 0.72), relative = false }))
        hl.dispatch(hl.dsp.window.center())
        return
    end
    if window.floating then
        hl.dispatch(hl.dsp.window.float({ action = "disable" }))
        window = hl.get_active_window()
    end
    if window.fullscreen and window.fullscreen ~= 0 then
        hl.dispatch(hl.dsp.window.fullscreen({ mode = "maximized", action = "unset" }))
    end
    local c = column(window)
    if not c then
        return
    end
    if name == "full" then
        msg("colresize 1.0")
    elseif name == "stack" then
        -- under the window before it, or back out again
        if #c.windows > 1 or c.index > 0 then
            msg("consume_or_expel prev")
        end
    elseif name == "reset" then
        for _ = 1, 20 do
            local stacked = nil
            for _, other in ipairs(hl.get_workspace_windows(window.workspace) or {}) do
                local oc = column(other)
                stacked = oc and #oc.windows > 1 and other or stacked
            end
            if not stacked then
                break
            end
            hl.dispatch(hl.dsp.focus({ window = "address:" .. stacked.address }))
            msg("expel")
        end
        msg("colresize all 1.0")
        hl.dispatch(hl.dsp.focus({ window = "address:" .. window.address }))
    elseif splits[name] then
        local widths, last = splits[name], last_column(window)
        -- far enough from the end for every part
        local first = math.max(0, math.min(c.index, last - #widths + 1))
        for _ = first, c.index - 1 do
            msg("focus l")
        end
        for i, width in ipairs(widths) do
            msg("colresize " .. width)
            if i < #widths and first + i <= last then
                msg("focus r")
            elseif i < #widths then
                break
            end
        end
        hl.dispatch(hl.dsp.focus({ window = "address:" .. window.address }))
    end
end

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

-- Alt+Tab / Super+Tab: Noctalia's switcher, with live previews, the last used window first. It
-- follows the held key by itself: a quick tap goes straight to the previous window.
for _, held in ipairs({ "ALT", mod }) do
    key(held .. " + Tab", panel("switcher"), "Windows | Switch windows (hold it)")
    key(held .. " + SHIFT + Tab", panel("switcher-back"), "Windows | Switch back")
end

-- Essentials. A tap on Super alone opens the overview, with its search ready for typing.
key("SUPER + Super_L", panel("overview"), "Essentials | Overview: windows and search", { release = true })
key(mod .. " + S", panel("overview"), "Essentials | Overview: windows and search")
key(mod .. " + Space", panel("launcher"), "Essentials | Apps")
key(mod .. " + A", panel("launcher"), "Essentials | Apps")
key(mod .. " + R", panel("launcher"), "Essentials | Apps")
key(mod .. " + Return", run(terminal), "Essentials | Terminal")
key(mod .. " + T", run(terminal), "Essentials | Terminal")
key(mod .. " + E", run(fileManager), "Essentials | Files")
key(mod .. " + B", run("gtk-launch \"$(xdg-settings get default-web-browser)\""), "Essentials | Web browser")
key(mod .. " + N", run(bin .. "mk-notes"), "Essentials | MK Notes")
key(mod .. " + SHIFT + N", run(bin .. "mk-companion"), "Essentials | Companion: reminders and tasks")
key(mod .. " + C", run(bin .. "camera-controls"), "Essentials | Photo Booth")
key(mod .. " + grave", run(bin .. "mk-hypr-scratch"), "Essentials | Scratchpad terminal")
key("CTRL + SHIFT + Escape", run(bin .. "mk-hypr-pulse --open"), "Essentials | System Monitor")
key(mod .. " + SHIFT + A", panel("quick"), "Essentials | Quick Settings")
key(mod .. " + SHIFT + D", panel("calendar"), "Essentials | Calendar")
key(mod .. " + period", panel("emoji"), "Essentials | Emoji")
key(mod .. " + O", run(bin .. "mk-hypr-wheel"), "Essentials | Quick-action wheel")
key(mod .. " + slash", panel("shortcuts"), "Essentials | This list")
key(mod .. " + L", run("loginctl lock-session"), "Essentials | Lock")
key(mod .. " + Escape", run("loginctl lock-session"), "Essentials | Lock")
key(mod .. " + SHIFT + Escape", panel("power"), "Essentials | Log out, sleep, restart, shut down")
key(mod .. " + SHIFT + X", panel("power"), "Essentials | Log out, sleep, restart, shut down")

-- Clipboard and screenshots. The picture is on the clipboard first; saving it to
-- ~/Pictures/Screenshots and the notification come after.
key(mod .. " + V", panel("clipboard"), "Clipboard & Snip | Clipboard history")
key("Print", run(bin .. "mk-hypr-shot screen"), "Clipboard & Snip | Screenshot: whole screen")
key("ALT + Print", run(bin .. "mk-hypr-shot window"), "Clipboard & Snip | Screenshot: this window")
key(mod .. " + SHIFT + S", run(bin .. "mk-hypr-shot area"), "Clipboard & Snip | Screenshot: pick an area")
key(mod .. " + SHIFT + T", run(bin .. "mk-hypr-shot ocr"), "Clipboard & Snip | Copy the text in an area")

-- Wallpaper
key(mod .. " + SHIFT + W", run(bin .. "mk-hypr-wallpaper random"), "Wallpaper | Shuffle: another picture")
key(mod .. " + W", panel("wallpapers"), "Wallpaper | Pick from the strip")

-- Windows
key(mod .. " + Q", hl.dsp.window.close(), "Windows | Close")
key("ALT + F4", hl.dsp.window.close(), "Windows | Close")
key(mod .. " + F", hl.dsp.window.fullscreen({ mode = "fullscreen" }), "Windows | Fullscreen")
key(mod .. " + M", hl.dsp.window.fullscreen({ mode = "maximized" }), "Windows | Maximize or restore")
key(mod .. " + SHIFT + F", hl.dsp.window.fullscreen({ mode = "maximized" }), "Windows | Maximize or restore")
key(mod .. " + Z", panel("split"), "Windows | Split the screen")
key(mod .. " + J", function() mk.place("stack") end, "Windows | Stack or unstack")
key(mod .. " + SHIFT + Space", hl.dsp.window.float({ action = "toggle" }), "Windows | Float or put back")

-- Super + arrows glide, + Shift moves the window that way, + Alt resizes it.
for _, arrow in ipairs({ "Left", "Right", "Up", "Down" }) do
    local dir = arrow:lower()
    local sideways = dir == "left" or dir == "right"
    key(mod .. " + " .. arrow, sideways and function() mk.glide(dir) end or hl.dsp.focus({ direction = dir }),
        sideways and "Windows | Glide to the window on the " .. dir or "Windows | Focus the one " .. (dir == "up" and "above" or "below"))
    key(mod .. " + SHIFT + " .. arrow, function() mk.carry(dir) end, "Windows | Move the window " .. dir)
    key(mod .. " + ALT + " .. arrow, function() mk.resize(dir) end, "Windows | Resize " .. dir, { repeating = true })
end

-- Workspaces: Super+1..9 (0 is 10) goes there, with Shift the window goes there.
for i = 1, 10 do
    local n = i % 10
    key(mod .. " + " .. n, hl.dsp.focus({ workspace = i }), "Windows | Workspace " .. i)
    key(mod .. " + SHIFT + " .. n, hl.dsp.window.move({ workspace = i }), "Windows | Send the window to workspace " .. i)
end
-- 1-5 always exist, so these step through them cleanly.
key(mod .. " + CTRL + Right", hl.dsp.focus({ workspace = "e+1" }), "Windows | Next workspace")
key(mod .. " + CTRL + Left", hl.dsp.focus({ workspace = "e-1" }), "Windows | Previous workspace")
key(mod .. " + Page_Down", hl.dsp.focus({ workspace = "e+1" }), "Windows | Next workspace")
key(mod .. " + Page_Up", hl.dsp.focus({ workspace = "e-1" }), "Windows | Previous workspace")
key(mod .. " + mouse_down", function() mk.glide("right") end, "Windows | Glide along the windows")
key(mod .. " + mouse_up", function() mk.glide("left") end, "Windows | Glide along the windows")

-- Mouse: Super + drag moves, Super + right-drag resizes.
hl.bind(mod .. " + mouse:272", hl.dsp.window.drag(), { mouse = true, description = "Windows | Move with the mouse" })
hl.bind(mod .. " + mouse:273", hl.dsp.window.resize(), { mouse = true, description = "Windows | Resize with the mouse" })

-- The card under the pill, and the pill itself. A bar can't see Shift, so Shift + wheel is caught here:
-- over the pill it is brightness, anywhere else the app gets it as always (sideways scrolling).
key(mod .. " + I", panel("card"), "Dial & Media | The card: dial, player, switches")
key(mod .. " + BackSpace", panel("card"), "Dial & Media | The card: dial, player, switches")
local function over_pill()
    local at, monitor = hl.get_cursor_pos(), hl.get_monitor_at_cursor()
    if not at or not monitor then
        return false
    end
    local width = monitor.width / monitor.scale
    return at.y - monitor.y < 34 and math.abs(at.x - monitor.x - width / 2) < 220
end
for wheel, step in pairs({ mouse_up = "5%+", mouse_down = "5%-" }) do
    key("SHIFT + " .. wheel, function()
        if not over_pill() then
            return { pass_event = true }
        end
        hl.dispatch(run("brightnessctl -e4 -n2 set " .. step))
    end, "Dial & Media | Brightness, on the pill")
end

-- Volume and brightness repeat when held; they also work on the lock screen.
-- Noctalia shows the new level by itself: it follows PipeWire and the backlight, not the keys.
local held = { locked = true, repeating = true }
local once = { locked = true }
local function media(keys, cmd, text, flags)
    key(keys, run(cmd), "Dial & Media | " .. text, { locked = flags.locked, repeating = flags.repeating })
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
    match = { class = "^(pavucontrol|org.pulseaudio.pavucontrol|blueman-manager|nm-connection-editor|org.gnome.Calculator|qalculate-gtk|zenity|hyprland-run|org.gnome.clocks|org.gnome.Characters|org.gnome.font-viewer|nm-applet|xdg-desktop-portal-gtk|file-roller|org.gnome.FileRoller)$" },
    float = true,
    center = true,
})
-- Settings windows float too, at a size that fits their two columns.
hl.window_rule({
    name = "mk-float-settings",
    match = { class = "^(org.gnome.Settings|dev.noctalia.Noctalia|org.gnome.tweaks|com.mattjakeman.ExtensionManager)$" },
    float = true,
    center = true,
    size = "monitor_w*0.62 monitor_h*0.74",
})
-- Dialogs that don't say they are one
hl.window_rule({
    name = "mk-float-file-dialogs",
    match = { title = "^(Open File|Open Folder|Save File|Save As|Select a File|Choose Files|File Upload|Enter name of file to save to…?)( .*)?$" },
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

-- Noctalia animates its own bar and panels: Hyprland doesn't animate them a second time.
hl.layer_rule({
    match = { namespace = "^noctalia-(bar-.+|notification|dock|panel|attached-panel|osd|window-switcher)$" },
    no_anim = true,
})

-------------------
---- YOUR BITS ----
-------------------

-- ~/.config/hypr/user.lua is yours: loaded last, never overwritten by MK.
local ok_user, err = pcall(require, "user")
if not ok_user and not tostring(err):find("module 'user' not found", 1, true) then
    hl.notification.create({ text = "MK: ~/.config/hypr/user.lua failed: " .. tostring(err), duration = 10000 })
end
