-- MK Edition: the centre card, under the pill. A dial you turn on the left, the disc player in the
-- middle, eight switches on the right.
--
-- The dial: drag round it, turn the wheel over it, or press Left / Right. The four small buttons
-- under it (or Up / Down, or 1 to 4) choose what it turns: volume, brightness, the song, the power
-- mode. Everything shown is read back from the system (mk-hypr-state), not from the last click.
local look = require("./lib/look.luau")
local media = require("./lib/media.luau")
media.tidy("card")

local HELPER = noctalia.expandPath("~/.local/bin/mk-hypr-state")
local DIAL = 176 -- px across
local SWEEP = 270 -- degrees of arc, open at the bottom
local DISC = 132
local TURN_MS = 6000

local MODES = {
  { id = "volume", name = "Volume", glyph = "volume" },
  { id = "brightness", name = "Brightness", glyph = "sun" },
  { id = "media", name = "Song", glyph = "music" },
  { id = "power", name = "Power", glyph = "bolt" },
}
local POWERS = { "power-saver", "balanced", "performance" }
local POWER_NAMES = { ["power-saver"] = "Saver", balanced = "Balanced", performance = "Performance" }

local open = false
local mode = 1
local sys = {} -- the last answer of mk-hypr-state
local held = nil -- the dial's value while a drag or key is ahead of the system, 0..1
local heldUntil = 0
local angle, tick = 0, noctalia.nowMs()
local dragging = false
local pointer = { 0.5, 0.5 }
local socket = noctalia.pluginDataDir() .. "/dial.sock"
local render

local function run(argv)
  noctalia.runAsync(argv)
end

local function refresh()
  noctalia.runAsync({ HELPER }, function(result)
    local fresh = {}
    for key, value in string.gmatch(result.stdout or "", "(%a+) ([^\n]*)") do
      fresh[key] = value
    end
    sys = fresh
    if open then
      render()
    end
  end, 3000)
end

-- ----- the dial's value
local function player()
  local p = noctalia.mediaPlayer()
  return p ~= nil and p.status ~= "Stopped" and p.title ~= "" and p or nil
end

local function powers()
  local have = {}
  for _, name in ipairs(POWERS) do
    if string.find(" " .. (sys.powers or "") .. " ", " " .. name .. " ", 1, true) then
      table.insert(have, name)
    end
  end
  return have
end

-- the value the system reports, 0..1, or nil when this machine hasn't got it
local function value()
  local id = MODES[mode].id
  if id == "media" then
    local p = player()
    return p and p.lengthMs > 0 and look.clamp(p.positionMs / p.lengthMs, 0, 1) or nil
  elseif id == "power" then
    local have = powers()
    for i, name in ipairs(have) do
      if name == sys.power then
        return #have > 1 and (i - 1) / (#have - 1) or 1
      end
    end
    return nil
  end
  local n = tonumber(sys[id])
  return n and look.clamp(n / 100, 0, 1) or nil
end

-- One command at a time, and always the newest value next: a fast drag can't queue up dozens
local sending, waiting = false, nil
local function send(argv)
  if sending then
    waiting = argv
    return
  end
  sending = noctalia.runAsync(argv, function()
    sending = false
    local again = waiting
    waiting = nil
    if again ~= nil then
      send(again)
    elseif not dragging then
      refresh()
    end
  end, 3000)
end

local function set(v, final)
  if value() == nil then
    return
  end
  v = look.clamp(v, 0, 1)
  local id = MODES[mode].id
  if id == "power" then
    local have = powers()
    local i = math.floor(v * (#have - 1) + 0.5) + 1
    v = #have > 1 and (i - 1) / (#have - 1) or 1
    if have[i] ~= sys.power then
      sys.power = have[i]
      send({ HELPER, "set", "power", have[i] })
    end
  elseif id == "media" then
    -- (a song jumps where you let go, not at every step on the way)
    if final then
      send({ "playerctl", "--player=" .. string.gsub(player().busName, "^org%.mpris%.MediaPlayer2%.", ""), "position", string.format("%.2f", v * player().lengthMs / 1000) })
    end
  else
    send({ HELPER, "set", id, tostring(math.floor(v * 100 + 0.5)) })
  end
  held, heldUntil = v, noctalia.nowMs() + 900
  render()
end

local function step(direction)
  local id, now = MODES[mode].id, held or value()
  if now == nil then
    return
  end
  local by = 0.05
  if id == "power" then
    by = 1 / math.max(1, #powers() - 1)
  elseif id == "media" then
    by = 5000 / math.max(5000, player().lengthMs)
  end
  set(now + direction * by, true)
end

local function choose(i)
  mode = (i - 1) % #MODES + 1
  held = nil
  render()
end

-- ----- turning it with the pointer: X, Y are 0..1 over the dial
local function turned(x, y)
  local dx, dy = x - 0.5, y - 0.5
  -- degrees clockwise from the start of the arc, at the lower left
  local at = (math.deg(math.atan2(dy, dx)) - 135) % 360
  if at > SWEEP then
    at = at > SWEEP + (360 - SWEEP) / 2 and 0 or SWEEP -- (in the gap: whichever end is nearer)
  end
  return at / SWEEP
end

local function drag(x, y, final)
  local v = turned(x, y)
  -- the gap at the bottom is a wall: a drag past one end stays there, never jumps to the other
  if held ~= nil and math.abs(v - held) > 0.5 and dragging == "moving" then
    v = held > 0.5 and 1 or 0
  end
  set(v, final)
end

function onDialDown(x, y)
  pointer = { tonumber(x), tonumber(y) }
  local dx, dy = pointer[1] - 0.5, pointer[2] - 0.5
  if math.sqrt(dx * dx + dy * dy) < 0.24 then
    dragging = false
    if MODES[mode].id == "media" then
      run({ "noctalia", "msg", "media", "toggle" })
    elseif MODES[mode].id == "volume" then
      run({ "noctalia", "msg", "volume-mute" })
      refresh()
    end
    return
  end
  dragging = "down"
  drag(pointer[1], pointer[2], false)
  dragging = "moving"
end

function onDialMove(x, y)
  pointer = { tonumber(x), tonumber(y) }
  if dragging then
    drag(pointer[1], pointer[2], false)
  end
end

function onDialUp(x, y)
  if dragging then
    drag(tonumber(x), tonumber(y), true)
    dragging = false
  end
end

function onDialCancel()
  dragging = false
end

function onDialScroll(_dx, dy)
  step(tonumber(dy) < 0 and 1 or -1)
end

-- ----- pieces
local function dial()
  local now = noctalia.nowMs()
  if held ~= nil and not dragging and now > heldUntil then
    held = nil
  end
  local v = held or value()
  local id = MODES[mode].id
  local shown, unit = "–", MODES[mode].name
  if v ~= nil then
    if id == "media" then
      shown = media.clock(v * player().lengthMs)
      unit = "of " .. media.clock(player().lengthMs)
    elseif id == "power" then
      shown = POWER_NAMES[sys.power] or "–"
    else
      shown = string.format("%d%%", math.floor(v * 100 + 0.5))
    end
    if id == "volume" and sys.muted == "true" and held == nil then
      unit = "Muted"
    end
  end
  local r = DIAL / 2
  local knob = math.rad(135 + SWEEP * (v or 0))
  local ticks = {}
  for i = 0, 10 do
    local a = math.rad(135 + SWEEP * i / 10)
    table.insert(ticks, ui.box({ width = 2, height = 2, radius = 1, fill = "outline_variant", translateX = math.cos(a) * (r - 24), translateY = math.sin(a) * (r - 24) }))
  end
  local layers = {
    ui.ring({ width = DIAL, height = DIAL, thickness = 10, progress = SWEEP / 360, rotation = -SWEEP / 2, fill = "surface_container_high", track = "#00000000" }),
    ui.ring({ width = DIAL, height = DIAL, thickness = 10, progress = SWEEP / 360 * (v or 0), rotation = -SWEEP / 2, fill = sys.muted == "true" and id == "volume" and "on_surface_variant" or "primary", track = "#00000000", visible = (v or 0) > 0.002 }),
    ui.box({ width = 18, height = 18, radius = 9, fill = "on_surface", border = "surface", borderWidth = 3, visible = v ~= nil, translateX = math.cos(knob) * (r - 5), translateY = math.sin(knob) * (r - 5) }),
    ui.column({ gap = 0, align = "center" }, {
      ui.label({ text = shown, fontSize = id == "power" and 17 or 28, fontWeight = "semibold" }),
      ui.label({ text = unit, fontSize = 12, color = look.DIM }),
    }),
    ui.pixelStream({ key = "touch", path = socket, width = DIAL, height = DIAL, fit = "stretch", onPointerDown = "onDialDown", onPointerMove = "onDialMove", onPointerUp = "onDialUp", onPointerCancel = "onDialCancel", onScroll = "onDialScroll" }),
  }
  for i, t in ipairs(ticks) do
    table.insert(layers, 2 + i, t)
  end
  local buttons = {}
  for i, m in ipairs(MODES) do
    table.insert(buttons, ui.button({ key = m.id, glyph = m.glyph, glyphSize = 15, width = 38, height = 28, variant = i == mode and "primary" or "ghost", tooltip = m.name, onClick = function() choose(i) end }))
  end
  return ui.column({ gap = 8, align = "center", width = DIAL + 8 }, {
    look.stack(DIAL, DIAL, layers),
    ui.row({ gap = 4 }, buttons),
  })
end

local function disc()
  local p = player()
  local cover = p and media.cover(p.artUrl, function() if open then render() end end)
  local progress = p and p.lengthMs > 0 and look.clamp(p.positionMs / p.lengthMs, 0, 1) or 0
  local control = function(glyph, action, big)
    return ui.button({ key = action, glyph = glyph, glyphSize = big and 20 or 17, width = big and 44 or 38, height = 34, variant = big and "primary" or "ghost", enabled = p ~= nil, onClick = function() run({ "noctalia", "msg", "media", action }) end })
  end
  local face = cover and ui.image({ path = cover, width = DISC - 14, height = DISC - 14, radius = DISC / 2 - 7, fit = "cover", rotation = angle })
    or ui.row({ width = DISC - 14, height = DISC - 14, radius = DISC / 2 - 7, fill = "surface_container_high", border = look.LINE, borderWidth = 1, rotation = angle, align = "center", justify = "center" }, {
      ui.glyph({ name = p and "music" or "disc", size = 40, color = p and "primary" or look.DIM }),
    })
  return ui.row({ gap = 16, flexGrow = 1, align = "center" }, {
    look.stack(DISC, DISC, {
      ui.ring({ width = DISC, height = DISC, thickness = 3, progress = progress, fill = "primary", track = "surface_container_high" }),
      face,
      ui.box({ width = 20, height = 20, radius = 10, fill = "surface", border = look.LINE, borderWidth = 1 }),
      ui.box({ width = 5, height = 5, radius = 2.5, fill = "on_surface_variant" }),
    }),
    ui.column({ gap = 6, flexGrow = 1 }, {
      ui.label({ text = p and p.title or "Nothing playing", fontSize = 15, fontWeight = "semibold", maxLines = 1, maxWidth = 224 }),
      ui.label({ text = p and table.concat(p.artists or {}, ", ") or "Start something and it turns up here", fontSize = 12, color = look.DIM, maxLines = 1, maxWidth = 224 }),
      ui.slider({ key = "seek", min = 0, max = 1, step = 0.001, value = progress, controlSize = "sm", enabled = p ~= nil and p.lengthMs > 0, width = 224, onChange = "onSeek", onDragEnd = "onSeekEnd" }),
      ui.row({ justify = "space_between", width = 224 }, {
        ui.label({ text = p and media.clock(p.positionMs) or "0:00", fontSize = 11, color = look.DIM }),
        ui.label({ text = p and media.clock(p.lengthMs) or "0:00", fontSize = 11, color = look.DIM }),
      }),
      ui.row({ gap = 6, justify = "center", width = 224 }, {
        control("player-skip-back", "previous"),
        control(p and p.status == "Playing" and "player-pause" or "player-play", "toggle", true),
        control("player-skip-forward", "next"),
      }),
      ui.button({ key = "output", glyph = "device-speaker", glyphSize = 13, fontSize = 11, text = string.sub(sys.output or "Choose output", 1, 28), variant = "ghost", height = 26, width = 224, tooltip = "Speakers and headphones", onClick = function() run({ "noctalia", "msg", "panel-open", "control-center", "audio" }) end }),
    }),
  })
end

local seekTo = nil
function onSeek(v)
  seekTo = tonumber(v)
end
function onSeekEnd()
  local p = player()
  if p ~= nil and seekTo ~= nil then
    run({ "playerctl", "--player=" .. string.gsub(p.busName, "^org%.mpris%.MediaPlayer2%.", ""), "position", string.format("%.2f", seekTo * p.lengthMs / 1000) })
  end
  seekTo = nil
end

-- One switch: filled with the accent when on, an outline when off
local function switch(id, glyph, name, on, action)
  return ui.column({ key = id, width = 72, height = 70, radius = look.RADIUS, gap = 5, align = "center", justify = "center", fill = on and "primary" or "surface_container", border = on and "primary" or look.LINE, borderWidth = 1, tooltip = on == nil and name or (name .. (on and ": on" or ": off")), onClick = action }, {
    ui.glyph({ name = glyph, size = 19, color = on and "on_primary" or "on_surface" }),
    ui.label({ text = name, fontSize = 11, color = on and "on_primary" or look.DIM, fontWeight = on and "semibold" or "normal" }),
  })
end

-- flips what is shown at once, then asks the system what really happened
local function toggle(key, argv)
  return function()
    sys[key] = sys[key] == "true" and "false" or "true"
    render()
    noctalia.runAsync(argv, function() refresh() end, 5000)
  end
end

local function leaveFor(argv)
  return function()
    panel.close()
    run(argv)
  end
end

local function switches()
  local night = noctalia.nightlight.state()
  local nightOn = night.enabled and (night.force or night.active)
  local on = function(key) return sys[key] == "true" end
  local bin = noctalia.expandPath("~/.local/bin/")
  return ui.column({ gap = 8 }, {
    ui.row({ gap = 8 }, {
      switch("wifi", on("wifi") and "wifi" or "wifi-off", "Wi-Fi", on("wifi"), toggle("wifi", { "noctalia", "msg", "wifi-toggle" })),
      switch("bluetooth", on("bluetooth") and "bluetooth" or "bluetooth-off", "Bluetooth", on("bluetooth"), toggle("bluetooth", { "noctalia", "msg", "bluetooth-toggle" })),
      switch("dnd", on("dnd") and "bell-off" or "bell", "Quiet", on("dnd"), toggle("dnd", { "noctalia", "msg", "notification-dnd-toggle" })),
      switch("caffeine", "coffee", "Caffeine", on("caffeine"), toggle("caffeine", { HELPER, "set", "caffeine", on("caffeine") and "false" or "true" })),
    }),
    ui.row({ gap = 8 }, {
      switch("night", "moon", "Night", nightOn, function()
        -- (forced: "on" means warm now, whatever the time)
        noctalia.nightlight.setEnabled(not nightOn)
        noctalia.nightlight.setForce(not nightOn)
        render()
      end),
      switch("snip", "screenshot", "Snip", nil, leaveFor({ bin .. "mk-hypr-shot", "area", "--settle" })),
      switch("wallpaper", "photo", "Shuffle", nil, function() run({ bin .. "mk-hypr-wallpaper", "random" }) end),
      switch("lock", "lock", "Lock", nil, leaveFor({ "loginctl", "lock-session" })),
    }),
  })
end

local function links()
  local link = function(glyph, text, argv)
    return ui.button({ key = text, glyph = glyph, glyphSize = 14, fontSize = 12, text = text, variant = "ghost", height = 28, onClick = leaveFor(argv) })
  end
  return ui.row({ gap = 4, justify = "center" }, {
    link("calendar", "Calendar", { "noctalia", "msg", "panel-open", "control-center", "calendar" }),
    link("bell", "Notifications", { "noctalia", "msg", "panel-open", "control-center", "notifications" }),
    link("wallpaper-selector", "Wallpapers", { "noctalia", "msg", "panel-open", "mk/edition:walls" }),
    link("keyboard", "Shortcuts", { "noctalia", "msg", "panel-open", "mk/edition:keys" }),
  })
end

function render()
  local p = player()
  panel.setNeedsFrameTick(open and p ~= nil and p.status == "Playing")
  panel.render(ui.column({ gap = 12, padding = 4 }, {
    ui.row({ gap = 20, align = "center" }, {
      dial(),
      ui.separator({ orientation = "vertical", color = look.LINE }),
      disc(),
      ui.separator({ orientation = "vertical", color = look.LINE }),
      switches(),
    }),
    ui.separator({ color = look.LINE }),
    links(),
  }))
end

-- ----- life
function onOpen(context)
  open = true
  held, dragging = nil, false
  for i, m in ipairs(MODES) do
    if m.id == context then
      mode = i
    end
  end
  tick = noctalia.nowMs()
  noctalia.runAsync({ "/usr/bin/python3", "-I", "-S", noctalia.pluginDir() .. "/touch.py", socket })
  noctalia.setUpdateInterval(1000)
  render()
  refresh()
end

function onClose()
  open = false
  panel.setNeedsFrameTick(false)
  noctalia.setUpdateInterval(60000)
end

local beat = 0
function update()
  if not open then
    return
  end
  beat = beat + 1
  if beat % 2 == 0 and not dragging then
    refresh()
  end
  render()
end

function onFrameTick()
  local now = noctalia.nowMs()
  if now - tick < 30 then
    return -- (about 30 a second is smooth for a slow turn)
  end
  angle = (angle + (now - tick) / TURN_MS * 360) % 360
  tick = now
  render()
end

function onKey(chord, pressed)
  if not pressed then
    return
  end
  if chord == "left" then
    step(-1)
  elseif chord == "right" then
    step(1)
  elseif chord == "up" then
    choose(mode - 1)
  elseif chord == "down" then
    choose(mode + 1)
  elseif chord == "space" then
    run({ "noctalia", "msg", "media", "toggle" })
  elseif chord == "n" then
    run({ "noctalia", "msg", "media", "next" })
  elseif chord == "p" then
    run({ "noctalia", "msg", "media", "previous" })
  elseif chord == "m" then
    run({ "noctalia", "msg", "volume-mute" })
    refresh()
  elseif tonumber(chord) then
    choose(tonumber(chord))
  end
end
