-- MK Edition: what is playing, and its cover as a file. Noctalia's own media service picks the
-- player; covers on the web are fetched once each into a few numbered files that get reused.
local M = {}

local SLOTS = 8
local slot = 0
local covers = {} -- url -> path, or false while it's on its way or when it failed

function M.cover(url, ready)
  if url == nil or url == "" then
    return nil
  end
  if string.sub(url, 1, 7) == "file://" then
    return noctalia.string.urlDecode(string.sub(url, 8))
  end
  if string.sub(url, 1, 1) == "/" then
    return url
  end
  if covers[url] ~= nil then
    return covers[url] or nil
  end
  if string.match(url, "^https?://") == nil then
    return nil
  end
  covers[url] = false
  slot = slot % SLOTS + 1
  local name = string.format("%s/cover-%s-%d-%d", noctalia.pluginDataDir(), M.owner or "x", slot, os.time())
  for old, path in pairs(covers) do
    if path and string.find(path, string.format("cover-%s-%d-", M.owner or "x", slot), 1, true) then
      noctalia.removeFile(path)
      covers[old] = nil
    end
  end
  noctalia.download(url, name, function(ok)
    if ok then
      covers[url] = name
      ready()
    end
  end)
  return nil
end

-- Covers left by an earlier run
function M.tidy(owner)
  M.owner = owner
  local dir = noctalia.pluginDataDir()
  for _, name in ipairs(noctalia.listDir(dir) or {}) do
    if string.find(name, "cover-" .. owner .. "-", 1, true) == 1 then
      noctalia.removeFile(dir .. "/" .. name)
    end
  end
end

function M.clock(ms)
  local s = math.max(0, math.floor((ms or 0) / 1000))
  if s >= 3600 then
    return string.format("%d:%02d:%02d", s // 3600, s % 3600 // 60, s % 60)
  end
  return string.format("%d:%02d", s // 60, s % 60)
end

return M
