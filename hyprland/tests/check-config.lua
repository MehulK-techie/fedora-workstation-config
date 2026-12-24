-- check-config.lua: run hyprland.lua against a strict stand-in for Hyprland's `hl` API.
--
--   lua5.4 hyprland/tests/check-config.lua hyprland/hypr/hyprland.lua
--
-- Every hl.config option, hl.* function, hl.dsp dispatcher, rule field, animation leaf and
-- bind flag is checked against hyprland-api.lua (generated from Hyprland 0.57's source by
-- gen-api.py). It also runs the hyprland.start handler and every function bind, and enforces
-- MK's own rules (Ctrl+Alt+Arrow stays free for Zen Browser; track keys never repeat).
-- Exit code 0 means no problems.

local here = arg[0]:match("(.*/)") or "./"
local config_path = assert(arg[1], "usage: check-config.lua path/to/hyprland.lua")
local api = dofile(here .. "hyprland-api.lua")

local function set(list)
    local s = {}
    for _, v in ipairs(list) do s[v] = true end
    return s
end

local OPTIONS = set(api.options)
local WINDOW = set(api.window_effects)
local LAYER = set(api.layer_effects)
local MATCH = set(api.match)
local WSRULE = set(api.workspace_rule)
local MONITOR = set(api.monitor)
local LEAVES = set(api.leaves)
local FLAGS = set({ "repeating", "locked", "release", "non_consuming", "auto_consuming", "transparent",
    "ignore_mods", "dont_inhibit", "long_press", "submap_universal", "mouse", "description", "desc",
    "click", "drag", "device", "allow_input_capture" })

local errors = {}
local function err(fmt, ...)
    -- report the line in the config being checked, not in this file
    local where = "?"
    for level = 2, 12 do
        local info = debug.getinfo(level, "Sl")
        if not info then break end
        if info.short_src ~= arg[0] and info.short_src:find("%.lua$") and not info.short_src:find("check%-config") then
            where = info.short_src .. ":" .. (info.currentline or "?")
            break
        end
    end
    errors[#errors + 1] = where .. ": " .. string.format(fmt, ...)
end

local curves = { default = true }
local binds = {}
local start_handlers = {}
local DSP = {} -- marker metatable for dispatcher values

-- A table is a leaf value (not a section) when it is an array or a gradient { colors = ... }.
local function is_leaf(t)
    return t[1] ~= nil or t.colors ~= nil
end

local function check_options(prefix, t)
    for k, v in pairs(t) do
        local key = prefix == "" and k or (prefix .. "." .. k)
        if type(v) == "table" and not is_leaf(v) then
            check_options(key, v)
        elseif not OPTIONS[key] then
            err("hl.config: unknown option '%s'", key)
        end
    end
end

local function check_fields(fn, t, allowed)
    for k, v in pairs(t) do
        if k == "match" then
            if type(v) ~= "table" then
                err("%s: match must be a table", fn)
            else
                for mk in pairs(v) do
                    if not MATCH[mk] then err("%s: unknown match property '%s'", fn, mk) end
                end
            end
        elseif not allowed[k] then
            err("%s: unknown field '%s'", fn, tostring(k))
        end
    end
end

-- Dispatchers: hl.dsp.<name>(...) and hl.dsp.<ns>.<name>(...) return a marked table.
local function make_dsp(list, path)
    local ns = {}
    for _, name in ipairs(list) do
        ns[name] = function(...)
            return setmetatable({ dsp = path .. name, args = { ... } }, DSP)
        end
    end
    return setmetatable(ns, {
        __index = function(_, k) err("unknown dispatcher hl.dsp.%s%s", path, tostring(k)); return function() return setmetatable({}, DSP) end end,
    })
end

local dsp = make_dsp(api.dispatchers.dsp or {}, "")
for ns, list in pairs(api.dispatchers) do
    if ns ~= "" and ns ~= "dsp" then
        rawset(dsp, ns, make_dsp(list, ns .. "."))
    end
end

local exec_log = {}
local strip, focused, cursor = {}, 2, { x = 1024, y = 10 }
for i = 1, 3 do
    strip[i] = { address = "0x" .. i, floating = false, fullscreen = 0, workspace = {},
        layout = { name = "scrolling", column = { index = i - 1, width = 1, windows = { {} } } } }
end
local dispatched = {}

hl = setmetatable({
    dsp = dsp,
    config = function(t) check_options("", t) end,
    env = function(k, v)
        if type(k) ~= "string" or type(v) ~= "string" then err("hl.env: expects two strings") end
    end,
    monitor = function(t) check_fields("hl.monitor", t, MONITOR) end,
    curve = function(name, t)
        if type(t) ~= "table" or (t.type ~= "bezier" and t.type ~= "spring") then
            err("hl.curve %s: type must be bezier or spring", tostring(name))
        end
        if t.type == "bezier" and (type(t.points) ~= "table" or #t.points ~= 2) then
            err("hl.curve %s: bezier needs two points", name)
        end
        curves[name] = true
    end,
    animation = function(t)
        if not LEAVES[t.leaf] then err("hl.animation: unknown leaf '%s'", tostring(t.leaf)) end
        if t.bezier and not curves[t.bezier] then err("hl.animation %s: curve '%s' not defined yet", t.leaf, t.bezier) end
        if t.spring and not curves[t.spring] then err("hl.animation %s: spring '%s' not defined yet", t.leaf, t.spring) end
        if t.speed and (t.speed <= 0 or t.speed > 100) then err("hl.animation %s: bad speed", t.leaf) end
    end,
    window_rule = function(t) check_fields("hl.window_rule", t, WINDOW); return { set_enabled = function() end } end,
    layer_rule = function(t) check_fields("hl.layer_rule", t, LAYER); return { set_enabled = function() end } end,
    workspace_rule = function(t)
        if type(t.workspace) ~= "string" then err("hl.workspace_rule: 'workspace' must be a string") end
        check_fields("hl.workspace_rule", t, WSRULE)
    end,
    gesture = function(t) if type(t.fingers) ~= "number" then err("hl.gesture: fingers required") end end,
    device = function(t) if type(t.name) ~= "string" then err("hl.device: name required") end end,
    on = function(event, fn)
        if type(fn) ~= "function" then err("hl.on: handler must be a function") end
        if event == "hyprland.start" then start_handlers[#start_handlers + 1] = fn end
    end,
    bind = function(keys, action, flags)
        if type(keys) ~= "string" then err("hl.bind: keys must be a string") end
        local okType = type(action) == "function" or getmetatable(action) == DSP
        if not okType then err("hl.bind %s: second argument must be hl.dsp.* or a function", tostring(keys)) end
        for k in pairs(flags or {}) do
            if not FLAGS[k] then err("hl.bind %s: unknown flag '%s'", keys, k) end
        end
        local norm = keys:upper():gsub("%s+", "")
        if binds[norm] then err("hl.bind: '%s' is bound twice", keys) end
        binds[norm] = { action = action, flags = flags or {}, keys = keys }
        return { set_enabled = function() end }
    end,
    exec_cmd = function(cmd) exec_log[#exec_log + 1] = cmd end,
    dispatch = function(d)
        if getmetatable(d) ~= DSP then err("hl.dispatch: argument is not a dispatcher (did you call hl.dsp.*?)") end
        dispatched[#dispatched + 1] = d
    end,
    -- a pretend desktop: three windows side by side on the strip, the middle one focused
    get_active_window = function() return strip[focused] end,
    get_workspace_windows = function() return strip end,
    get_monitors = function() return { {} } end,
    get_monitor_at_cursor = function() return { x = 0, y = 0, width = 2560, height = 1600, scale = 1.25 } end,
    get_cursor_pos = function() return cursor end,
    notification = { create = function(t) if not t.text or not t.duration then err("hl.notification.create: text and duration required") end end },
}, {
    __index = function(_, k) err("unknown function hl.%s", tostring(k)); return function() end end,
})

-- mk-colors is generated at install time; use the shipped fallback path for the check.
package.path = (config_path:match("(.*/)") or "./") .. "?.lua;" .. package.path

local ok, e = pcall(dofile, config_path)
if not ok then
    errors[#errors + 1] = "load error: " .. tostring(e)
end

for _, fn in ipairs(start_handlers) do
    local ok2, e2 = pcall(fn)
    if not ok2 then errors[#errors + 1] = "hyprland.start handler: " .. tostring(e2) end
end
-- Function binds: each one must do something, or hand the event on to the app
local real_open = io.open
local function press(norm)
    local b = binds[norm]
    if not b then errors[#errors + 1] = "missing bind " .. norm return "", 0 end
    local before = #dispatched
    local ok3, result = pcall(b.action)
    if not ok3 then errors[#errors + 1] = "bind " .. b.keys .. ": " .. tostring(result) end
    local did = {}
    for i = before + 1, #dispatched do did[#did + 1] = dispatched[i].dsp .. " " .. tostring((dispatched[i].args or {})[1]) end
    return type(result) == "table" and result.pass_event and "passed on" or table.concat(did, ", ")
end
for norm, b in pairs(binds) do
    if type(b.action) == "function" and press(norm) == "" then
        errors[#errors + 1] = "bind " .. b.keys .. ": function dispatches nothing"
    end
end

-- Gliding stops at both ends of the strip, and a layout message is never sent for a floating window
-- (Hyprland answers those with an error on the screen).
local function expect(norm, want, what)
    local got = press(norm)
    if not got:find(want) or (want == "^$" and got ~= "") then errors[#errors + 1] = what .. ": expected " .. want .. ", got '" .. got .. "'" end
end
expect("SUPER+LEFT", "^layout focus l$", "Super+Left in the middle")
expect("SUPER+SHIFT+RIGHT", "^layout swapcol r$", "Super+Shift+Right")
focused = 3
expect("SUPER+RIGHT", "^$", "Super+Right on the last window")
focused = 1
expect("SUPER+LEFT", "^$", "Super+Left on the first window")
strip[1].floating = true
expect("SUPER+LEFT", "^focus ", "Super+Left on a floating window")
expect("SUPER+ALT+LEFT", "^window.resize ", "Super+Alt+Left on a floating window")
strip[1].floating = false
expect("SHIFT+MOUSE_UP", "^exec_cmd brightnessctl", "Shift+wheel over the pill")
cursor.y = 500
expect("SHIFT+MOUSE_UP", "^passed on$", "Shift+wheel over an app")

-- Every MK program a key or the autostart runs must be in hyprland/bin or bin/, and everything
-- else must be a program mk-hypr-doctor or setup-hyprland.sh knows.
local known = set({ "gtk-launch", "loginctl", "kitty", "nautilus", "wpctl", "brightnessctl", "playerctl", "hyprshutdown", "hyprctl" })
local function check_cmd(cmd, where)
    local program = tostring(cmd):match("^%s*(%S+)") or ""
    local own = program:match("/%.local/bin/([%w%-]+)$")
    if own then
        local f = real_open(here .. "../bin/" .. own) or real_open(here .. "../../bin/" .. own)
        if f then f:close() else errors[#errors + 1] = where .. ": there is no " .. own .. " in bin/ or hyprland/bin/" end
    elseif not known[program] then
        errors[#errors + 1] = where .. ": runs " .. program .. ", which this check doesn't know"
    end
    for name in tostring(cmd):gmatch("mk%-hypr%-[%w%-]+") do
        local f = real_open(here .. "../bin/" .. name)
        if f then f:close() else errors[#errors + 1] = where .. ": there is no hyprland/bin/" .. name end
    end
end
local GROUPS = set({ "Essentials", "Windows", "Dial & Media", "Clipboard & Snip", "Wallpaper" })
for _, b in pairs(binds) do
    if type(b.action) == "table" and b.action.dsp == "exec_cmd" then check_cmd(b.action.args[1], b.keys) end
    if not GROUPS[(b.flags.description or ""):match("^(.-) | %S") or ""] then
        errors[#errors + 1] = b.keys .. ": needs a 'Group | What it does' description with one of Super+/'s groups"
    end
end
for _, cmd in ipairs(exec_log) do check_cmd(cmd, "autostart") end
for _, d in ipairs(dispatched) do
    if d.dsp == "exec_cmd" then check_cmd(d.args[1], "a key") end
end

-- MK's own rules
for norm, b in pairs(binds) do
    for _, arrow in ipairs({ "LEFT", "RIGHT", "UP", "DOWN" }) do
        if norm == "CTRL+ALT+" .. arrow or norm == "ALT+CTRL+" .. arrow then
            errors[#errors + 1] = "Ctrl+Alt+" .. arrow .. " must stay free for Zen Browser"
        end
    end
    if (norm == "XF86AUDIONEXT" or norm == "XF86AUDIOPREV") and b.flags.repeating then
        errors[#errors + 1] = b.keys .. " must not repeat (one press = one track)"
    end
end
for _, need in ipairs({ "PRINT", "ALT+PRINT", "SUPER+SHIFT+S", "SUPER+SHIFT+T", "SUPER+GRAVE", "SUPER+V", "SUPER+TAB",
    "ALT+TAB", "SUPER+SPACE", "SUPER+A", "SUPER+L", "SUPER+I", "SUPER+BACKSPACE", "SUPER+W", "SUPER+SHIFT+W", "SUPER+PERIOD", "SUPER+Z", "SUPER+SLASH",
    "SUPER+RETURN", "SUPER+T", "SUPER+E", "SUPER+Q", "ALT+F4", "SUPER+F", "SUPER+M", "SUPER+SHIFT+F", "SUPER+SUPER_L" }) do
    if not binds[need] then errors[#errors + 1] = "missing bind " .. need end
end

local nbinds = 0
for _ in pairs(binds) do nbinds = nbinds + 1 end
if #errors > 0 then
    for _, m in ipairs(errors) do io.stderr:write("  ✗ " .. m .. "\n") end
    os.exit(1)
end
print(string.format("  ✓ hyprland.lua: %d binds, %d autostart commands, API matches Hyprland 0.57", nbinds, #exec_log))
