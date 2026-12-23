-- MK Edition: remembers what each window looked like when you last used it, for the overview's cards.
-- Hyprland can't draw a window that is scrolled off the screen, so the picture has to be taken while
-- you are there: one small one (480 px, in memory), a moment after a window gets the focus.
local sys = require("./lib/sys.luau")
local SETTLE_MS = 900 -- long enough to have drawn itself, and to skip the ones you only pass by
local due = nil

noctalia.compositor.subscribe(nil, function(event, data)
  if event == "activewindowv2" and data ~= "" and data ~= "," then
    due = noctalia.nowMs() + SETTLE_MS
    noctalia.setUpdateInterval(SETTLE_MS)
  end
end)

function update()
  if due == nil then
    noctalia.setUpdateInterval(3600000)
  elseif noctalia.nowMs() >= due - 20 then
    due = nil
    noctalia.setUpdateInterval(3600000)
    noctalia.runAsync({ sys.bin("mk-hypr-window"), "thumbs", "active" })
  end
end
