-- MK Edition: Super+/, every key, button and gesture that works right now. The keys are read from the
-- running Hyprland (hyprctl binds), so yours from user.lua are here too and none can be out of date;
-- the touchpad gestures from the note hyprland.lua leaves; the panels' own keys from lib/keymap.luau.
local look = require("./lib/look.luau")
local sys = require("./lib/sys.luau")
local keymap = require("./lib/keymap.luau")

local GROUPS = { "Essentials", "Windows", "Dial & Media", "Clipboard & Snip", "Wallpaper" }
local COLUMN = { ["Essentials"] = 1, ["Windows"] = 2, ["Dial & Media"] = 3, ["Clipboard & Snip"] = 3, ["Wallpaper"] = 3, ["Yours"] = 3 }
local NAMES = {
  Super_L = "Super", Super_R = "Super", Return = "Enter", Left = "←", Right = "→", Up = "↑", Down = "↓", slash = "/", period = ".", grave = "`",
  BackSpace = "Backspace", Escape = "Esc", Page_Up = "Page Up", Page_Down = "Page Down", Print = "Print", mouse_up = "wheel up", mouse_down = "wheel down",
  ["mouse:272"] = "drag", ["mouse:273"] = "right-drag", XF86AudioRaiseVolume = "Volume +", XF86AudioLowerVolume = "Volume −", XF86AudioMute = "Mute",
  XF86AudioMicMute = "Mic mute", XF86MonBrightnessUp = "Brightness +", XF86MonBrightnessDown = "Brightness −", XF86AudioNext = "Next", XF86AudioPrev = "Previous",
  XF86AudioPlay = "Play", XF86AudioPause = "Pause",
}
local MODS = { { 64, "Super" }, { 4, "Ctrl" }, { 8, "Alt" }, { 1, "Shift" } }
-- the bar and the pill: not Hyprland's keys, so nothing can list them for us
local POINTER = {
  { "Dial & Media", "Click the pill", "The card: dial, player, switches" },
  { "Dial & Media", "Wheel on the pill", "Volume" },
  { "Dial & Media", "Wheel on the dial", "Turn it (dragging works too)" },
  { "Essentials", "Click the date", "Calendar" },
  { "Windows", "Wheel on the bar", "Glide along the windows" },
  { "Essentials", "Bottom edge", "The dock (right-click: menu)" },
}

local open, serial, query = false, 0, ""
local rows = {} -- { group, keys = { "Super + V", ... }, text }
local render

local function chord(b)
  local parts = {}
  for _, m in ipairs(MODS) do
    if math.floor(b.modmask / m[1]) % 2 == 1 then
      table.insert(parts, m[2])
    end
  end
  local key = NAMES[b.key] or (#b.key == 1 and string.upper(b.key)) or b.key
  if key == "Super" then
    return "Super" -- (a tap)
  end
  table.insert(parts, key)
  return table.concat(parts, " ")
end

-- Several keys for one thing become one line; so do ten workspaces and four arrows
local function gather(list)
  local by, out = {}, {}
  local function add(group, keys, text)
    if table.find(GROUPS, group) == nil and group ~= "Yours" then
      group = "Yours"
    end
    local id = group .. "|" .. text
    if by[id] == nil then
      by[id] = { group = group, keys = {}, text = text }
      table.insert(out, by[id])
    end
    if table.find(by[id].keys, keys) == nil then
      table.insert(by[id].keys, keys)
    end
  end
  for _, b in ipairs(list) do
    if b.has_description and b.description ~= "" and (b.submap or "") == "" then
      local group, text = string.match(b.description, "^(.-) | (.+)$")
      local keys = chord(b)
      text = text or b.description
      if string.match(text, "^Workspace %d+$") then
        text, keys = "Go to that workspace", "Super 1-9, 0"
      elseif string.match(text, "^Send the window to workspace %d+$") then
        text, keys = "Send the window there", "Super Shift 1-9, 0"
      elseif string.match(text, "^Move the window %a+$") then
        text, keys = "Move the window", "Super Shift arrows"
      elseif string.match(text, "^Resize %a+$") then
        text, keys = "Resize the window", "Super Alt arrows"
      elseif string.match(text, "^Glide to the window on") then
        text, keys = "Glide to the next window", "Super ← →"
      elseif string.match(text, "^Focus the one") then
        text, keys = "Up or down in a stack", "Super ↑ ↓"
      end
      keys = string.gsub(keys, "wheel %a+$", "wheel")
      add(group or "Yours", keys, text)
    end
  end
  local notes = noctalia.readFile((noctalia.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/mk-gestures")
  for line in string.gmatch(notes or "", "[^\n]+") do
    local keys, group, text = string.match(line, "^(.-)\t(.-) | (.+)$")
    if keys ~= nil then
      add(group, keys, text)
    end
  end
  for _, p in ipairs(POINTER) do
    add(p[1], p[2], p[3])
  end
  return out
end

local function line(r)
  local caps = {}
  for i, k in ipairs(r.keys) do
    if i <= 2 then
      table.insert(caps, look.cap(k))
    end
  end
  return ui.row({ gap = 6, align = "center", minHeight = 25 }, {
    ui.label({ text = r.text, fontSize = 12, maxLines = 1, maxWidth = #caps > 1 and 190 or 250, flexGrow = 1 }),
    ui.row({ gap = 4 }, caps),
  })
end

function render()
  local wanted = string.lower(query)
  local columns = { {}, {}, {} }
  local groups = table.clone(GROUPS)
  table.insert(groups, "Yours")
  local any = false
  for _, group in ipairs(groups) do
    local lines = {}
    for _, r in ipairs(rows) do
      if r.group == group and (wanted == "" or string.find(string.lower(r.text .. " " .. table.concat(r.keys, " ")), wanted, 1, true)) then
        table.insert(lines, line(r))
      end
    end
    for _, id in ipairs({ "overview", "split", "card", "clips", "walls" }) do
      local k = keymap[id]
      if k.group == group then
        local inside = {}
        for _, pair in ipairs(k) do
          if wanted == "" or string.find(string.lower(pair[1] .. " " .. pair[2] .. " " .. k.name), wanted, 1, true) then
            table.insert(inside, line({ keys = { pair[1] }, text = pair[2] }))
          end
        end
        if #inside > 0 then
          table.insert(lines, ui.column({ paddingV = 3 }, { look.heading(k.name) }))
          for _, l in ipairs(inside) do
            table.insert(lines, l)
          end
        end
      end
    end
    if #lines > 0 then
      any = true
      table.insert(lines, 1, ui.label({ text = group, fontSize = 13, fontWeight = "semibold", color = "primary" }))
      table.insert(columns[COLUMN[group]], ui.column({ key = "g" .. group, gap = 2 }, lines))
    end
  end
  local sheet = {}
  for i, c in ipairs(columns) do
    table.insert(sheet, ui.column({ key = "c" .. i, gap = 14, width = 384 }, c))
  end
  panel.render(ui.column({ gap = 12, padding = 6, flexGrow = 1 }, {
    ui.row({ align = "center", gap = 12 }, {
      ui.label({ text = "Shortcuts and gestures", fontSize = 16, fontWeight = "semibold", flexGrow = 1 }),
      ui.row({ width = 280, height = 34, gap = 8, paddingH = 10, radius = look.RADIUS - 2, fill = "surface_container", border = look.LINE, borderWidth = 1, align = "center" }, {
        ui.glyph({ name = "search", size = 14, color = look.DIM }),
        ui.input({ key = "query" .. serial, placeholder = "Type to find one", frameVisible = false, focus = true, flexGrow = 1, fontSize = 12, onChange = "onQuery" }),
      }),
    }),
    ui.separator({ color = look.LINE }),
    any and ui.scroll({ key = "sheet", flexGrow = 1 }, { ui.row({ gap = 26, align = "start", paddingH = 2 }, sheet) }) or ui.column({ key = "none", flexGrow = 1, align = "center", justify = "center" }, { look.text("No key does that.", { color = look.DIM }) }),
  }))
end

function onQuery(text)
  query = text
  render()
end

function onOpen()
  open, serial, query = true, serial + 1, ""
  if #rows > 0 then
    render()
  end
  sys.hypr("binds", function(list)
    rows = gather(list)
    if open then
      render()
    end
  end)
end

function onClose()
  open = false
end
