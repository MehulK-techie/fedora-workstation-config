-- MK Edition: Super+Z. Windows open as wide as the screen; this is the way to put some side by side.
local look = require("./lib/look.luau")
local sys = require("./lib/sys.luau")
local keymap = require("./lib/keymap.luau")

-- the parts of the screen: { x, y, w, h }, the window you are in first
local CHOICES = {
  { "halves", "Side by side", { { 0, 0, 0.5, 1 }, { 0.5, 0, 0.5, 1 } } },
  { "wide", "Wide + narrow", { { 0, 0, 0.667, 1 }, { 0.667, 0, 0.333, 1 } } },
  { "narrow", "Narrow + wide", { { 0, 0, 0.333, 1 }, { 0.333, 0, 0.667, 1 } } },
  { "thirds", "Three columns", { { 0, 0, 0.333, 1 }, { 0.333, 0, 0.333, 1 }, { 0.667, 0, 0.333, 1 } } },
  { "stack", "Stack, unstack", { { 0, 0.5, 1, 0.5 }, { 0, 0, 1, 0.5 } } },
  { "card", "Floating card", { { 0.2, 0.14, 0.6, 0.72 } } },
  { "full", "Full width", { { 0, 0, 1, 1 } } },
  { "reset", "All full width", { { 0, 0, 0.94, 1 }, { 0.96, 0, 0.04, 1 } } },
}
local COLUMNS = 4
local W, H = 112, 66
local chosen = 1

local function use(i)
  if CHOICES[i] ~= nil then
    panel.close()
    noctalia.runAsync({ sys.bin("mk-hypr-window"), "split", CHOICES[i][1] })
  end
end

local function render()
  local rows, line = {}, {}
  for i, c in ipairs(CHOICES) do
    local on = i == chosen
    local parts = {}
    for n, p in ipairs(c[3]) do
      local w, h = p[3] * W - 3, p[4] * H - 3
      table.insert(parts, ui.box({ width = w, height = h, radius = 3, fill = n == 1 and "primary" or "on_surface_variant/0.45", translateX = (p[1] + p[3] / 2 - 0.5) * W, translateY = (p[2] + p[4] / 2 - 0.5) * H }))
    end
    table.insert(line, ui.column({ key = c[1], width = 148, height = 116, radius = look.RADIUS, gap = 9, align = "center", justify = "center", fill = on and "surface_container_high" or "surface_container", border = on and "primary" or look.LINE, borderWidth = 1, onHover = function(state)
      if state == "true" and chosen ~= i then
        chosen = i
        render()
      end
    end, onClick = function() use(i) end }, {
      ui.row({ width = W, height = H, radius = 5, fill = "surface", border = look.LINE, borderWidth = 1 }, { look.stack(W, H, parts) }),
      ui.row({ gap = 6, align = "center" }, { ui.label({ text = tostring(i), fontSize = 11, color = look.DIM }), ui.label({ text = c[2], fontSize = 12 }) }),
    }))
    if #line == COLUMNS then
      table.insert(rows, ui.row({ key = "r" .. i, gap = 8 }, line))
      line = {}
    end
  end
  table.insert(rows, look.footer(keymap.split))
  panel.render(ui.column({ gap = 8, padding = 4 }, rows))
end

function onOpen()
  chosen = 1
  render()
end

function onKey(chord, pressed)
  if not pressed then
    return
  end
  if tonumber(chord) ~= nil then
    use(tonumber(chord))
    return
  elseif chord == "Return" or chord == "KP_Enter" then
    use(chosen)
    return
  elseif chord == "Right" or chord == "Tab" then
    chosen = chosen % #CHOICES + 1
  elseif chord == "Left" then
    chosen = (chosen - 2) % #CHOICES + 1
  elseif chord == "Down" or chord == "Up" then
    chosen = (chosen - 1 + COLUMNS) % #CHOICES + 1
  end
  render()
end
