-- MK Edition: programs the panels run
local M = {}
local bin = noctalia.expandPath("~/.local/bin/")

function M.bin(name)
  return bin .. name
end

function M.msg(...)
  noctalia.runAsync({ "noctalia", "msg", ... })
end

-- hyprctl -j WHAT, as a table ({} when Hyprland doesn't answer)
function M.hypr(what, done)
  noctalia.runAsync({ "hyprctl", "-j", what }, function(result)
    done(noctalia.json.decode(result.stdout or "") or {})
  end, 2000)
end

-- An app's icon, looked up once
local icons = {}
function M.icon(id, size)
  if id == nil or id == "" then
    return nil
  end
  if icons[id] == nil then
    icons[id] = noctalia.appIconPath(id, size) or false
  end
  return icons[id] or nil
end

return M
