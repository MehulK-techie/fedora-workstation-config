-- MK Edition: the few shapes every panel shares, so they all look like one thing: matte obsidian,
-- one-pixel lines, small radii, the accent only for what is on.
local M = {}

M.LINE = "outline_variant"
M.DIM = "on_surface_variant"
M.RADIUS = 8

function M.text(text, props)
  local p = { text = text, fontSize = 13 }
  for k, v in pairs(props or {}) do
    p[k] = v
  end
  return ui.label(p)
end

-- The small heading over a column
function M.heading(text)
  return ui.label({ text = text, fontSize = 11, fontWeight = "semibold", color = M.DIM })
end

-- A key cap
function M.cap(text)
  return ui.row({ paddingH = 6, paddingV = 2, radius = 4, border = M.LINE, borderWidth = 1, fill = "surface_container", align = "center" }, {
    ui.label({ text = text, fontSize = 11, fontWeight = "medium" }),
  })
end

-- Children laid over each other in a W x H box, the first at the bottom. ui.* has no overlay
-- container, so each one is moved up over the first: painting and clicks both follow the move.
function M.stack(w, h, children)
  local layers = {}
  for i, child in ipairs(children) do
    table.insert(layers, ui.column({ key = "layer" .. i, width = w, height = h, align = "center", justify = "center", translateY = -(i - 1) * h }, { child }))
  end
  return ui.column({ width = w, height = h, gap = 0, align = "start" }, {
    ui.column({ width = w, height = h * #children, gap = 0 }, layers),
  })
end

function M.clamp(v, low, high)
  return math.max(low, math.min(high, v))
end

return M
