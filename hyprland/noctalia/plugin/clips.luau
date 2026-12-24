-- MK Edition: the clipboard (Super+V), over cliphist and MK's pins (mk-hypr-clip).
--   Up, Down      choose            Enter, click   copy it back and close
--   1-9           copy that one     P              pin or unpin
--   Delete        remove it         Tab            all, text, images, pinned
--   any letter    search ("/" starts one with a p or a digit). Esc closes
-- P and the digits are commands only while nothing is typed; after that they are part of the search.
-- A "p" with another letter right behind it is the start of a word, not a pin.
local look = require("./lib/look.luau")
local sys = require("./lib/sys.luau")
local keymap = require("./lib/keymap.luau")

local CLIP = sys.bin("mk-hypr-clip")
local WIDTH = 580 -- of a row
local TABS = { { "all", "All" }, { "text", "Text" }, { "image", "Images" }, { "pinned", "Pinned" } }

local open = false
local entries = nil -- nil until the first answer
local shown = {}
local tab, chosen = 1, 1
local query, searching = "", false
local pinning = nil -- the entry a "p" is about to pin
local PIN_WAIT = "0.32" -- seconds
local render

local function load()
  noctalia.runAsync({ CLIP, "json" }, function(result)
    entries = noctalia.json.decode(result.stdout or "") or {}
    if open then
      render()
    end
  end, 15000)
end

local function filter()
  local kind, wanted = TABS[tab][1], string.lower(query)
  shown = {}
  for _, e in ipairs(entries or {}) do
    if (kind == "all" or kind == e.kind or (kind == "pinned" and e.pinned)) and (wanted == "" or string.find(string.lower(e.text), wanted, 1, true)) then
      table.insert(shown, e)
    end
  end
  chosen = look.clamp(chosen, 1, math.max(1, #shown))
end

local function use(e)
  if e ~= nil then
    panel.close()
    noctalia.runAsync({ CLIP, "copy", e.id })
  end
end

local function pin(e)
  if e ~= nil then
    noctalia.runAsync({ CLIP, e.pinned and "unpin" or "pin", e.id }, load, 10000)
  end
end

local function remove(e)
  if e == nil then
    return
  end
  -- off the list at once; the reload afterwards has the last word
  for i, other in ipairs(entries or {}) do
    if other.id == e.id then
      table.remove(entries, i)
      break
    end
  end
  render()
  noctalia.runAsync({ CLIP, "delete", e.id }, load, 10000)
end

local function row(e, i)
  local on = i == chosen
  local body
  if e.kind == "image" then
    local size = string.gsub(e.text, "\n", "  ·  ")
    body = ui.row({ gap = 12, align = "center", flexGrow = 1 }, {
      e.thumb ~= "" and ui.image({ path = e.thumb, width = 132, height = 78, radius = 4, fit = "cover", border = look.LINE, borderWidth = 1 }) or ui.glyph({ name = "photo", size = 30, color = look.DIM }),
      ui.label({ text = size, fontSize = 12, color = look.DIM }),
    })
  else
    body = ui.label({ text = e.text, fontSize = 13, maxLines = 2, maxWidth = WIDTH - 130, flexGrow = 1 })
  end
  return ui.row({
    key = "e" .. e.id,
    gap = 10,
    paddingH = 10,
    paddingV = 7,
    minHeight = 40,
    radius = look.RADIUS - 2,
    align = "center",
    fill = on and "surface_container_high" or "surface/0",
    border = on and "primary" or "surface/0",
    borderWidth = 1,
    onHover = function(state)
      if state == "true" and chosen ~= i then
        chosen = i
        render()
      end
    end,
    onClick = function() use(e) end,
  }, {
    ui.row({ width = 14, minWidth = 14, justify = "center" }, { ui.label({ text = i <= 9 and tostring(i) or " ", fontSize = 11, color = look.DIM }) }),
    body,
    ui.button({ key = "p" .. e.id, glyph = e.pinned and "pinned-filled" or "pin", glyphSize = 14, width = 28, height = 26, variant = "ghost", visible = on or e.pinned, tooltip = e.pinned and "Unpin (P)" or "Pin (P)", onClick = function() pin(e) end }),
    ui.button({ key = "d" .. e.id, glyph = "trash", glyphSize = 14, width = 28, height = 26, variant = "ghost", visible = on, tooltip = "Remove (Delete)", onClick = function() remove(e) end }),
  })
end

function render()
  filter()
  local tabs = {}
  for i, t in ipairs(TABS) do
    table.insert(tabs, ui.button({ key = t[1], text = t[2], fontSize = 12, height = 28, variant = i == tab and "primary" or "ghost", onClick = function()
      tab, chosen = i, 1
      render()
    end }))
  end
  local list = {}
  for i, e in ipairs(shown) do
    table.insert(list, row(e, i))
  end
  local middle
  if #list > 0 then
    middle = ui.scroll({ key = "list" .. TABS[tab][1], flexGrow = 1, gap = 3, revealKey = "e" .. shown[chosen].id }, list)
  else
    middle = ui.column({ key = "none", flexGrow = 1, align = "center", justify = "center", gap = 8 }, entries == nil and {} or {
      ui.glyph({ name = "clipboard", size = 34, color = look.LINE }),
      look.text(query ~= "" and "Nothing like that." or tab == 4 and "Nothing pinned. P keeps an entry for good." or "Nothing copied yet.", { color = look.DIM }),
    })
  end
  panel.render(ui.column({ gap = 10, padding = 4, flexGrow = 1 }, {
    ui.row({ gap = 4, align = "center" }, {
      ui.row({ key = "search", flexGrow = 1, height = 32, gap = 8, paddingH = 10, radius = look.RADIUS - 2, align = "center", fill = "surface_container", border = searching and "primary" or look.LINE, borderWidth = 1, onClick = function()
        searching = true
        render()
      end }, {
        ui.glyph({ name = "search", size = 14, color = look.DIM }),
        ui.label({ text = query ~= "" and query .. "│" or searching and "│" or "Type to search", fontSize = 13, color = query ~= "" and "on_surface" or look.DIM, maxLines = 1, maxWidth = 220 }),
      }),
      ui.row({ gap = 2 }, tabs),
    }),
    middle,
    ui.separator({ color = look.LINE }),
    look.footer(keymap.clips, 6),
  }))
end

function onOpen()
  open = true
  tab, chosen, query, searching = 1, 1, "", false
  render()
  load()
end

function onClose()
  open, pinning = false, nil
  entries, shown = nil, {}
end

local SIGNS = { space = " ", period = ".", minus = "-", comma = ",", ["shift+underscore"] = "_", ["shift+colon"] = ":", ["shift+at"] = "@", ["shift+numbersign"] = "#" }

local function typed(text)
  query = query .. text
  searching = true
  chosen = 1
  render()
end

-- (a panel has no timer of its own shorter than a second)
local function pinSoon(e)
  pinning = e
  noctalia.runAsync({ "sleep", PIN_WAIT }, function()
    if pinning == e then
      pinning = nil
      pin(e)
    end
  end)
end

function onKey(chord, pressed)
  if not pressed then
    return
  end
  local e = shown[chosen]
  if pinning ~= nil then
    local waiting = pinning
    pinning = nil
    if #chord == 1 or SIGNS[chord] ~= nil then
      typed("p")
    else
      pin(waiting)
    end
  end
  local plain = query == "" and not searching
  if chord == "Return" or chord == "KP_Enter" then
    use(e)
  elseif chord == "Up" or chord == "Down" or chord == "Page_Up" or chord == "Page_Down" then
    if #shown > 0 then
      local by = (chord == "Up" and -1) or (chord == "Down" and 1) or (chord == "Page_Up" and -6) or 6
      if math.abs(by) == 1 then
        chosen = (chosen - 1 + by) % #shown + 1
      else
        chosen = look.clamp(chosen + by, 1, #shown)
      end
      render()
    end
  elseif chord == "Home" or chord == "End" then
    chosen = chord == "Home" and 1 or math.max(1, #shown)
    render()
  elseif chord == "Tab" or chord == "shift+Tab" then
    tab = (tab - 1 + (chord == "Tab" and 1 or -1)) % #TABS + 1
    chosen = 1
    render()
  elseif chord == "Delete" then
    remove(e)
  elseif chord == "BackSpace" then
    if query ~= "" then
      query = string.sub(query, 1, #query - 1)
      searching = query ~= ""
      chosen = 1
      render()
    elseif searching then
      searching = false
      render()
    else
      remove(e)
    end
  elseif chord == "slash" then
    if plain then
      searching = true
      render()
    else
      typed("/")
    end
  elseif plain and chord == "p" then
    pinSoon(e)
  elseif plain and tonumber(chord) ~= nil and tonumber(chord) > 0 then
    use(shown[tonumber(chord)])
  else
    local text = SIGNS[chord] or string.gsub(chord, "^shift%+", "")
    if #text == 1 then
      typed(text)
    end
  end
end
