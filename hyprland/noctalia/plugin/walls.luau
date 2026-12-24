-- MK Edition: the wallpaper strip (Super+W). Small cached pictures along the bottom edge.
--   Left, Right, the wheel   move along      Enter, click   use it (the strip stays open)
--   R                        another one, at random           Esc closes
-- The wheel over a picture has to come through a transparent picture laid over the strip, see touch.py.
local look = require("./lib/look.luau")
local sys = require("./lib/sys.luau")
local keymap = require("./lib/keymap.luau")

local TILE_W, TILE_H, GAP = 208, 130, 12
local open = false
local list = nil
local chosen, current = 1, nil
local offset = 0 -- how far the strip is moved, in pixels, on its way to `target`
local target = 0
local last = 0
local socket = noctalia.pluginDataDir() .. "/walls.sock"
local render

local function room()
  for _, o in ipairs(noctalia.outputs()) do
    if o.focused then
      return math.min(o.width - 80, 1560)
    end
  end
  return 1200
end

local function reveal(jump)
  local view = room()
  local whole = #(list or {}) * (TILE_W + GAP) - GAP
  local middle = (chosen - 1) * (TILE_W + GAP) + TILE_W / 2
  target = look.clamp(middle - view / 2, 0, math.max(0, whole - view))
  if whole < view then
    target = (whole - view) / 2
  end
  if jump then
    offset = target
  end
  last = noctalia.nowMs()
  panel.setNeedsFrameTick(math.abs(offset - target) > 0.5)
end

local function load(keep)
  noctalia.runAsync({ sys.bin("mk-wallpaper"), "list", "--json" }, function(result)
    list = noctalia.json.decode(result.stdout or "") or {}
    for i, w in ipairs(list) do
      if w.current then
        current = w.path
        chosen = keep and chosen or i
      end
    end
    if open then
      reveal(not keep)
      render()
    end
  end, 30000)
end

local function use(i)
  local w = list and list[i]
  if w ~= nil then
    chosen, current = i, w.path
    reveal(false)
    render()
    noctalia.runAsync({ sys.bin("mk-hypr-wallpaper"), "set", w.path })
  end
end

local function shuffle()
  if list == nil or #list < 2 then
    return
  end
  local i = chosen
  while i == chosen or list[i].path == current do
    i = math.random(#list)
    if #list == 2 and list[i].path ~= current then
      break
    end
  end
  use(i)
end

local function move(by)
  if list ~= nil and #list > 0 then
    chosen = look.clamp(chosen + by, 1, #list)
    reveal(false)
    render()
  end
end

local function at(x)
  local px = tonumber(x) * room() + offset
  local i = math.floor(px / (TILE_W + GAP)) + 1
  if list ~= nil and list[i] ~= nil and px >= 0 and px % (TILE_W + GAP) <= TILE_W then
    return i
  end
  return nil
end

function onDown(x, y)
  if tonumber(y) * (TILE_H + 26) <= TILE_H then
    local i = at(x)
    if i ~= nil then
      use(i)
    end
  end
end

function onWheel(dx, dy)
  local by = tonumber(dy) ~= 0 and tonumber(dy) or tonumber(dx)
  if by ~= 0 then
    move(by > 0 and 1 or -1)
  end
end

function render()
  local view = room()
  local content
  if list == nil then
    content = look.text("Looking at your pictures…", { color = look.DIM })
  elseif #list == 0 then
    content = look.text("Put pictures in ~/Pictures/Wallpapers and they turn up here.", { color = look.DIM })
  else
    local tiles = {}
    -- only the ones in sight: a folder of hundreds costs no more than ten
    for i, w in ipairs(list) do
      local x = (i - 1) * (TILE_W + GAP) - offset
      if x > -TILE_W and x < view then
        local on = i == chosen
        table.insert(tiles, ui.column({ key = "w" .. i, width = TILE_W, height = TILE_H + 26, gap = 6, align = "center" }, {
          ui.image({ path = w.thumb, width = TILE_W, height = TILE_H, radius = 6, fit = "cover", border = on and "primary" or look.LINE, borderWidth = on and 2 or 1, opacity = on and 1 or 0.72 }),
          ui.label({ text = (w.path == current and "● " or "") .. w.name, fontSize = 11, color = on and "on_surface" or look.DIM, maxLines = 1, maxWidth = TILE_W - 8 }),
        }))
      end
    end
    local first = math.max(0, math.ceil((offset - TILE_W + 0.001) / (TILE_W + GAP)))
    content = look.stack(view, TILE_H + 26, {
      ui.row({ width = view, height = TILE_H + 26, clip = true, justify = "start", gap = 0 }, {
        ui.row({ gap = GAP, translateX = first * (TILE_W + GAP) - offset }, tiles),
      }),
      ui.pixelStream({ key = "touch", path = socket, width = view, height = TILE_H + 26, fit = "stretch", onPointerDown = "onDown", onScroll = "onWheel" }),
    })
  end
  panel.render(ui.column({ gap = 10, padding = 4, align = "center" }, {
    ui.row({ width = view, height = TILE_H + 26, align = "center", justify = "center" }, { content }),
    ui.row({ gap = 18, align = "center" }, {
      look.footer(keymap.walls),
      ui.button({ key = "shuffle", glyph = "arrows-shuffle", glyphSize = 14, text = "Shuffle", fontSize = 12, height = 28, variant = "outline", onClick = shuffle }),
    }),
  }))
end

function onOpen()
  open = true
  math.randomseed(noctalia.nowMs() % 2147483647)
  noctalia.runAsync({ "/usr/bin/python3", "-I", "-S", noctalia.pluginDir() .. "/touch.py", socket })
  if list ~= nil then
    reveal(true)
  end
  render()
  load(false)
end

function onClose()
  open = false
  panel.setNeedsFrameTick(false)
end

function onFrameTick()
  local now = noctalia.nowMs()
  -- closes most of the distance in about 150 ms, whatever the frame rate
  offset = offset + (target - offset) * (1 - math.exp(-(now - last) / 55))
  last = now
  if math.abs(offset - target) < 0.5 then
    offset = target
    panel.setNeedsFrameTick(false)
  end
  render()
end

function onKey(chord, pressed)
  if not pressed then
    return
  end
  if chord == "Left" or chord == "Up" then
    move(-1)
  elseif chord == "Right" or chord == "Down" then
    move(1)
  elseif chord == "Home" then
    move(-100000)
  elseif chord == "End" then
    move(100000)
  elseif chord == "Return" or chord == "KP_Enter" or chord == "space" then
    use(chosen)
  elseif chord == "r" then
    shuffle()
  end
end
