-- MK Edition: the overview (a tap on Super). Workspaces on top, every window as a card, and a search
-- that is ready the moment it opens: typing filters the windows and finds apps to start.
--   arrows, Tab   choose          Enter, click   go there (or start the app)
--   Delete        close the window (so does the x on a card)
--   Esc, a click outside the cards          close
local look = require("./lib/look.luau")
local sys = require("./lib/sys.luau")

local GAP = 14
local CAPTION = 34
local APPS = 7

local open, serial = false, 0
local query = ""
local chosen = 1
local windows, workspaces, current = {}, {}, 1
local known = false -- the first answer has come
local thumbs = {} -- stableId -> path; kept between openings, so there is a picture at once
local apps = nil
local subscription = nil
local hits = {} -- what the arrows walk over: windows, then apps
local columns = 4
local render

local function refresh()
  sys.hypr("monitors", function(monitors)
    for _, m in ipairs(monitors) do
      if m.focused and m.activeWorkspace then
        current = m.activeWorkspace.id
      end
    end
    sys.hypr("clients", function(clients)
      local list, count = {}, {}
      for _, c in ipairs(clients) do
        if c.mapped and c.workspace and c.workspace.id > 0 and (c.class ~= "" or c.title ~= "") then
          table.insert(list, {
            address = c.address,
            id = c.stableId,
            app = c.class ~= "" and c.class or c.initialClass,
            title = c.title ~= "" and c.title or c.class,
            workspace = c.workspace.id,
            recent = c.focusHistoryID or 999,
          })
          count[c.workspace.id] = (count[c.workspace.id] or 0) + 1
        end
      end
      table.sort(list, function(a, b) return a.recent < b.recent end)
      windows, known = list, true
      workspaces = {}
      for id = 1, 5 do
        workspaces[id] = { id = id, count = count[id] or 0 }
      end
      for id, n in pairs(count) do
        if id > 5 then
          table.insert(workspaces, { id = id, count = n })
        end
      end
      if current > 5 and not count[current] then
        table.insert(workspaces, { id = current, count = 0 })
      end
      table.sort(workspaces, function(a, b) return a.id < b.id end)
      if open then
        render()
      end
    end)
  end)
end

local function pictures()
  noctalia.runStream("exec '" .. string.gsub(sys.bin("mk-hypr-window"), "'", "'\\''") .. "' thumbs", function(line)
    local id, path = string.match(line, "^(%S+) (.+)$")
    if id ~= nil then
      thumbs[id] = path
      if open then
        render()
      end
    end
  end)
end

local function loadApps()
  noctalia.runAsync({ sys.bin("mk-hypr-apps") }, function(result)
    apps = noctalia.json.decode(result.stdout or "") or {}
    if open and query ~= "" then
      chosen = nil
      render()
    end
  end, 5000)
end

-- ----- searching
local function score(text, extra)
  local best = noctalia.fuzzyScore(query, text)
  if best == nil and extra ~= nil and string.find(string.lower(extra), string.lower(query), 1, true) then
    best = 0
  end
  return best
end

local function find()
  local found, programs = {}, {}
  if query == "" then
    for _, w in ipairs(windows) do
      table.insert(found, { window = w })
    end
    return found, programs
  end
  -- (windows by the letters as typed: a loose match would put half of them before the app you mean)
  local wanted = string.lower(query)
  for _, w in ipairs(windows) do
    local at = string.find(string.lower(" " .. w.title .. " " .. w.app), wanted, 1, true)
    if at ~= nil then
      table.insert(found, { window = w, word = string.find(string.lower(" " .. w.title .. " " .. w.app), "%W" .. string.gsub(wanted, "%p", "%%%0")) ~= nil })
    end
  end
  for _, a in ipairs(apps or {}) do
    local s = score(a.name, a.words)
    if s ~= nil then
      table.insert(programs, { app = a, score = s + (string.sub(string.lower(a.name), 1, #query) == string.lower(query) and 1000 or 0) })
    end
  end
  table.sort(programs, function(a, b)
    if a.score ~= b.score then
      return a.score > b.score
    end
    return #a.app.name < #b.app.name
  end)
  while #programs > APPS do
    table.remove(programs)
  end
  return found, programs
end

-- ----- doing
local function use(hit)
  if hit == nil then
    if query ~= "" then
      sys.msg("panel-open", "launcher", query)
    end
    return
  end
  panel.close()
  if hit.window ~= nil then
    noctalia.runAsync({ sys.bin("mk-hypr-window"), "focus", hit.window.address })
  else
    noctalia.runAsync({ "gtk-launch", hit.app.id })
  end
end

local function shut(window)
  noctalia.runAsync({ sys.bin("mk-hypr-window"), "close", window.address })
end

local function goTo(id)
  panel.close()
  noctalia.runAsync({ sys.bin("mk-hypr-window"), "workspace", tostring(id) })
end

-- ----- drawing
local function strip()
  local row = {}
  for _, w in ipairs(workspaces) do
    local here = w.id == current
    local dots = {}
    for i = 1, math.min(w.count, 5) do
      table.insert(dots, ui.box({ width = 5, height = 5, radius = 2.5, fill = here and "on_primary" or "primary" }))
    end
    if w.count == 0 then
      table.insert(dots, ui.box({ width = 5, height = 5, radius = 2.5, fill = here and "on_primary/0.4" or look.LINE }))
    end
    table.insert(row, ui.column({ key = "ws" .. w.id, width = 84, height = 46, radius = look.RADIUS, gap = 5, align = "center", justify = "center", fill = here and "primary" or "surface_container", border = here and "primary" or look.LINE, borderWidth = 1, tooltip = "Workspace " .. w.id .. (w.count > 0 and (": " .. w.count .. (w.count == 1 and " window" or " windows")) or ": empty"), onClick = function() goTo(w.id) end }, {
      ui.label({ text = tostring(w.id), fontSize = 13, fontWeight = "semibold", color = here and "on_primary" or "on_surface" }),
      ui.row({ gap = 3 }, dots),
    }))
  end
  return ui.row({ gap = 8, justify = "center" }, row)
end

local function card(hit, index, width, height)
  local w = hit.window
  local on = index == chosen
  local icon = sys.icon(w.app, 32)
  return ui.column({
    key = "w" .. w.address,
    width = width,
    height = height + CAPTION,
    radius = look.RADIUS,
    fill = on and "surface_container_high" or "surface_container",
    border = on and "primary" or look.LINE,
    borderWidth = 1,
    onHover = function(state)
      if state == "true" and chosen ~= index then
        chosen = index
        render()
      end
    end,
    onClick = function() use(hit) end,
  }, {
    ui.row({ width = width, height = height, align = "center", justify = "center" }, {
      thumbs[w.id] and ui.image({ path = thumbs[w.id], width = width - 2, height = height - 1, radius = look.RADIUS - 1, fit = "contain" })
        or (icon and ui.image({ path = icon, width = 64, height = 64, fit = "contain" }) or ui.glyph({ name = "app-window", size = 48, color = look.DIM })),
    }),
    ui.row({ height = CAPTION, gap = 8, paddingH = 10, align = "center" }, {
      icon and ui.image({ path = icon, width = 18, height = 18, fit = "contain" }) or ui.glyph({ name = "app-window", size = 16, color = look.DIM }),
      ui.label({ text = w.title, fontSize = 12, maxLines = 1, maxWidth = width - 100, flexGrow = 1 }),
      -- which workspace, or the way to close it once the card is chosen
      on and ui.button({ key = "x" .. w.address, glyph = "x", glyphSize = 13, width = 24, height = 22, variant = "ghost", tooltip = "Close (Delete)", onClick = function() shut(w) end })
        or ui.label({ text = tostring(w.workspace), fontSize = 11, color = look.DIM }),
    }),
  })
end

local function appChip(hit, index)
  local on = index == chosen
  local icon = sys.icon(hit.app.id, 48) or sys.icon(hit.app.icon, 48)
  return ui.column({ key = "a" .. hit.app.id, width = 118, height = 96, radius = look.RADIUS, gap = 8, align = "center", justify = "center", fill = on and "surface_container_high" or "surface_container", border = on and "primary" or look.LINE, borderWidth = 1, onHover = function(state)
    if state == "true" and chosen ~= index then
      chosen = index
      render()
    end
  end, onClick = function() use(hit) end }, {
    icon and ui.image({ path = icon, width = 40, height = 40, fit = "contain" }) or ui.glyph({ name = "apps", size = 34, color = look.DIM }),
    ui.label({ text = hit.app.name, fontSize = 11, maxLines = 1, maxWidth = 104, textAlign = "center" }),
  })
end

function render()
  local found, programs = find()
  hits = {}
  for _, h in ipairs(found) do
    table.insert(hits, h)
  end
  for _, h in ipairs(programs) do
    table.insert(hits, h)
  end
  if chosen == nil then
    -- what Enter does without an arrow: a window with a word like that, or else the best app
    chosen = 1
    for i, h in ipairs(found) do
      if h.word then
        chosen = i
        break
      elseif i == #found and #programs > 0 then
        chosen = i + 1
      end
    end
  end
  chosen = look.clamp(chosen, 1, math.max(1, #hits))

  local W, H = 1920, 1080
  for _, o in ipairs(noctalia.outputs()) do
    if o.focused then
      W, H = o.width, o.height
    end
  end
  local n = #found
  columns = n <= 1 and 1 or n <= 4 and 2 or n <= 9 and 3 or n <= 16 and 4 or 5
  if n == 3 then
    columns = 3
  end
  -- as large as fits: every row on screen up to three of them, then it scrolls
  local rows = math.min(3, math.ceil(math.max(1, n) / columns))
  local room = H - 330 - (#programs > 0 and 130 or 0)
  local width = math.min((W - 160 - (columns - 1) * GAP) / columns, (room / rows - CAPTION - GAP) * 1.6, 620)
  width = math.floor(math.max(200, width))
  local height = math.floor(width / 1.6)

  local grid, line = {}, {}
  for i, h in ipairs(found) do
    table.insert(line, card(h, i, width, height))
    if #line == columns or i == n then
      table.insert(grid, ui.row({ key = "row" .. i, gap = GAP, justify = "center" }, line))
      line = {}
    end
  end

  local body = {
    ui.row({ key = "search", justify = "center" }, {
      ui.row({ width = 460, height = 40, gap = 10, paddingH = 14, radius = look.RADIUS, fill = "surface_container", border = look.LINE, borderWidth = 1, align = "center" }, {
        ui.glyph({ name = "search", size = 16, color = look.DIM }),
        ui.input({ key = "query" .. serial, placeholder = "Type to find a window or start an app", frameVisible = false, focus = true, flexGrow = 1, onChange = "onQuery" }),
      }),
    }),
    strip(),
  }
  if n > 0 then
    table.insert(body, ui.scroll({ key = "windows", flexGrow = 1, gap = GAP, align = "center", revealKey = hits[chosen] and hits[chosen].window and ("w" .. hits[chosen].window.address) or "" }, grid))
  elseif #programs == 0 and known then
    table.insert(body, ui.column({ key = "none", flexGrow = 1, gap = 10, align = "center", justify = "center" }, {
      ui.glyph({ name = query == "" and "layout-grid" or "search", size = 40, color = look.LINE }),
      look.text(query == "" and "No windows open. Type the name of an app to start it." or "Nothing here is called that.", { color = look.DIM }),
      query ~= "" and ui.button({ key = "everything", text = "Look in the launcher", variant = "outline", onClick = function() use(nil) end }) or nil,
    }))
  end
  if #programs > 0 then
    local row = {}
    for i, h in ipairs(programs) do
      table.insert(row, appChip(h, n + i))
    end
    table.insert(body, ui.row({ key = "apps", gap = 10, justify = "center" }, row))
    if n == 0 then
      table.insert(body, ui.spacer({ flexGrow = 1 }))
    end
  end
  panel.render(ui.column({ gap = 18, paddingV = 22, paddingH = 40, flexGrow = 1, onClick = function() panel.close() end }, body))
end

-- ----- events
function onQuery(text)
  if text ~= query then
    query = text
    chosen = text == "" and 1 or nil
    render()
  end
end

function onOpen(context)
  open = true
  serial = serial + 1
  query, chosen = "", 1
  render()
  refresh()
  pictures()
  loadApps()
  subscription = noctalia.compositor.subscribe(nil, function(event)
    if event == "openwindow" or event == "closewindow" or event == "movewindowv2" or event == "workspacev2" then
      refresh()
    end
  end)
end

function onClose()
  open = false
  if subscription ~= nil then
    noctalia.compositor.unsubscribe(subscription)
    subscription = nil
  end
end

function onKey(chord, pressed)
  if not pressed then
    return
  end
  local n = #hits
  if chord == "Return" or chord == "KP_Enter" then
    use(hits[chosen])
  elseif chord == "Delete" then
    if hits[chosen] and hits[chosen].window then
      shut(hits[chosen].window)
    end
  elseif n > 0 then
    local windowsShown = 0
    for _, h in ipairs(hits) do
      windowsShown = windowsShown + (h.window and 1 or 0)
    end
    local at = chosen
    if chord == "Right" or chord == "Tab" then
      at = at % n + 1
    elseif chord == "Left" or chord == "shift+Tab" then
      at = (at - 2) % n + 1
    elseif chord == "Down" then
      -- the row below; from the last row of windows, the apps
      at = at <= windowsShown and math.min(n, at + columns <= windowsShown and at + columns or math.max(at, windowsShown + 1)) or at
    elseif chord == "Up" then
      at = at > windowsShown and math.max(1, windowsShown) or math.max(1, at > columns and at - columns or at)
    end
    chosen = at
    render()
  end
end
