-- MK Edition: the pill in the middle of the bar. A small spinning disc and the song while something
-- plays, then the date and the time.
--   click        the centre card (dial, player, switches)
--   click date   the calendar
--   wheel        volume. With Shift: brightness (the bar can't see Shift, so hyprland.lua does that)
local media = require("./lib/media.luau")
media.tidy("pill")

local DISC = 20
local TURN_MS = 8000 -- one turn of the disc
local STEP_MS = 66 -- while it turns; otherwise once a second is enough
local angle = 0
local last = noctalia.nowMs()
local covered = false -- a fullscreen window hides the bar: nothing to spin for
local shown = ""

noctalia.compositor.subscribe(nil, function(event, data)
  if event == "fullscreen" then
    covered = data == "1"
  elseif event == "workspace" or event == "reset" then
    covered = false
  end
end)

local function render(force)
  local player = noctalia.mediaPlayer()
  local now = noctalia.nowMs()
  local playing = player ~= nil and player.status == "Playing" and not covered
  if playing then
    angle = (angle + (now - last) / TURN_MS * 360) % 360
  end
  last = now
  noctalia.setUpdateInterval(playing and STEP_MS or 1000)

  local date, time = noctalia.formatTime("%a %b %-d"), noctalia.formatTime("%-I:%M %p")
  local title = player and player.title or ""
  local cover = player and media.cover(player.artUrl, function() render(true) end)
  local state = table.concat({ date, time, title, cover or "", tostring(playing) }, "\n")
  if not playing and not force and state == shown then
    return
  end
  shown = state

  local row = {}
  if player ~= nil and player.status ~= "Stopped" and title ~= "" then
    table.insert(row, ui.row({ key = "disc", width = DISC, height = DISC, radius = DISC / 2, rotation = angle, align = "center", justify = "center", fill = "surface_container_highest", border = "outline_variant", borderWidth = 1 }, {
      cover and ui.image({ path = cover, width = DISC - 2, height = DISC - 2, radius = DISC / 2 - 1, fit = "cover" })
        or ui.glyph({ name = "disc", size = 14, color = "primary" }),
    }))
    table.insert(row, ui.label({ key = "title", text = title, maxWidth = 180, maxLines = 1, fontWeight = "medium" }))
    table.insert(row, ui.box({ key = "line", width = 1, height = 14, fill = "outline_variant" }))
  end
  table.insert(row, ui.row({ key = "date", onClick = "openCalendar", align = "center" }, { ui.label({ text = date, color = "on_surface_variant" }) }))
  table.insert(row, ui.label({ key = "dot", text = "·", color = "on_surface_variant" }))
  table.insert(row, ui.label({ key = "time", text = time, fontWeight = "semibold" }))
  barWidget.render(ui.row({ gap = 8, align = "center" }, row))
end

function openCalendar()
  noctalia.runAsync({ "noctalia", "msg", "panel-toggle", "control-center", "calendar" })
end

function onClick()
  noctalia.togglePanel("mk/edition:card")
end

function onRightClick()
  noctalia.runAsync({ "noctalia", "msg", "panel-toggle", "control-center", "notifications" })
end

function onMiddleClick()
  noctalia.runAsync({ "noctalia", "msg", "media", "toggle" })
end

function onScroll(axis, steps)
  if axis == "vertical" and steps ~= 0 then
    noctalia.runAsync({ "noctalia", "msg", steps < 0 and "volume-up" or "volume-down", string.format("%d%%", math.min(20, math.abs(steps) * 4)) })
  end
end

function update()
  render(false)
end
render(true)
