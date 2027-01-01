-- The Standings page's table (roadmap SP3, 26 December 2026): rank, name in class colour, PR, EP, GP and last raid, a page at a time,
-- like the dungeon board. It was one block of text cut at 15 names.
--
-- Read-only: the rows come from Minimap.lua (ns.effectiveStanding), the class from the game's guild roster. "Last raid" is the newest raid
-- this PC knows the player was in: raids an officer recorded here, and the member's own raid recaps. With none known the column is hidden.
local addonName, ns = ...
ns = ns or {}

local module = { page = 1 }
ns.standingsTable = module

local function L(text) return ns.L and ns.L(text) or text end

local PER_PAGE, ROW = 13, 18 -- 13 leaves room for the page and Copy buttons in the smallest window
local HEAD, FOOT = 20, 30 -- the column titles above the rows, the page buttons below them
module.PER_PAGE = PER_PAGE

-- Places from the left: { x, width, align }. Numbers end on one line; the name takes what is left.
function module.columns(width, withLast)
  local last = withLast and 92 or 0
  local gp, ep, pr = width - last - 62, width - last - 128, width - last - 194
  return { rank = { 0, 28, "RIGHT" }, name = { 38, pr - 44, "LEFT" }, pr = { pr, 54, "RIGHT" }, ep = { ep, 54, "RIGHT" }, gp = { gp, 54, "RIGHT" },
    last = { width - 84, 80, "RIGHT" } }
end

local function epoch(stamp)
  if type(stamp) == "number" then return stamp end
  return ns.util.isoEpoch(stamp)
end
-- { name = seconds } of the newest raid each player was in, as far as this PC knows. Test raids do not count.
function module.lastRaids()
  local db, out = ns.getDb and ns.getDb(), {}
  if type(db) ~= "table" then return out end
  local function note(name, at)
    local key = ns.normalizeName(name)
    if key and at and (not out[key] or at > out[key]) then out[key] = at end
  end
  for _, raid in ipairs(type(db.raids) == "table" and db.raids or {}) do
    local at = type(raid) == "table" and not raid.test and epoch(raid.startedAt)
    if at then
      local marked = type(db.attendance) == "table" and db.attendance[raid.id] or {}
      for name, mark in pairs(marked) do if type(mark) == "table" and mark.status ~= "ABSENT" then note(name, at) end end
      -- In the group but never marked still counts as there; a player marked absent does not.
      for name in pairs(type(db.presence) == "table" and db.presence[raid.id] or {}) do if not marked[name] then note(name, at) end end
    end
  end
  for _, night in ipairs(type(db.raidRecap) == "table" and type(db.raidRecap.nights) == "table" and db.raidRecap.nights or {}) do
    if type(night) == "table" and not night.sample and type(night.people) == "table" then
      for name in pairs(night.people) do note(name, epoch(night.startedAt) or epoch(night.lastAt)) end
    end
  end
  return out
end

-- "today", "yesterday" or "24 Dec": the day is what an officer looks for.
function module.dayText(at, now)
  if not at then return nil end
  now = now or ns.util.serverTime()
  local day = date("%Y-%m-%d", at)
  if day == date("%Y-%m-%d", now) then return L("today") end
  if day == date("%Y-%m-%d", now - 86400) then return L("yesterday") end
  return string.format("%d %s", tonumber(date("%d", at)) or 0, L(date("%b", at)))
end

-- helpers: { newLabel, newButton, at, width } from the window (Minimap.lua).
function module.build(parent, ui)
  local width = ui.width
  local frame = CreateFrame("Frame", nil, parent)
  frame:SetSize(width, HEAD + ROW)
  local heads = {}
  for key, title in pairs({ rank = "#", name = "Player", pr = "PR", ep = "EP", gp = "GP", last = "Last raid" }) do
    heads[key] = ui.newLabel(frame, title, "GameFontNormalSmall")
  end
  local rows = {}
  for i = 1, PER_PAGE do
    local row = CreateFrame("Frame", nil, frame)
    row:SetPoint("TOPLEFT", frame, "TOPLEFT", 0, -HEAD - (i - 1) * ROW); row:SetSize(width, ROW)
    row.lit = row:CreateTexture(nil, "BACKGROUND"); row.lit:SetAllPoints(); row.lit:SetColorTexture(0.83, 0.69, 0.22, 0.16)
    row.zebra = row:CreateTexture(nil, "BACKGROUND", nil, -1); row.zebra:SetAllPoints(); row.zebra:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.035 or 0)
    for key in pairs(heads) do
      row[key] = ui.newLabel(row, "", "GameFontHighlightSmall")
      if row[key].SetWordWrap then row[key]:SetWordWrap(false) end
    end
    rows[i] = row
  end
  local previous = ui.newButton(frame, "Previous", 90, function() module.page = module.page - 1; module.draw() end)
  local following = ui.newButton(frame, "Next", 90, function() module.page = module.page + 1; module.draw() end)
  local pageLabel = ui.newLabel(frame, "", "GameFontHighlightSmall")
  pageLabel:SetJustifyH("CENTER"); pageLabel:SetWidth(120)
  module.frame, module.rows, module.heads, module.previous, module.following, module.pageLabel = frame, rows, heads, previous, following, pageLabel
  local placed
  local function place(withLast)
    if placed == withLast then return end
    placed = withLast
    local columns = module.columns(width, withLast)
    local function put(label, parentFrame, column, y)
      label:ClearAllPoints(); label:SetPoint("TOPLEFT", parentFrame, "TOPLEFT", column[1], y); label:SetWidth(column[2]); label:SetJustifyH(column[3])
    end
    for key, column in pairs(columns) do
      put(heads[key], frame, column, -2)
      for _, row in ipairs(rows) do put(row[key], row, column, -3) end
    end
    if withLast then heads.last:Show() else heads.last:Hide() end
  end

  function module.draw()
    local list = module.list or {}
    local pages = math.max(1, math.ceil(#list / PER_PAGE))
    module.page = math.max(1, math.min(pages, module.page))
    local last, known = module.last or {}, false
    for _, entry in ipairs(list) do if last[ns.normalizeName(entry.name)] then known = true; break end end
    place(known)
    local shown = 0
    for i, row in ipairs(rows) do
      local index = (module.page - 1) * PER_PAGE + i
      local entry = list[index]
      if entry then
        shown = shown + 1
        local panel = ns.dungeonScorePanel
        local facts = panel and panel.rosterFacts and panel.rosterFacts(entry.name)
        local name = ns.displayName(entry.name)
        row.rank:SetText(tostring(index))
        row.name:SetText(panel and panel.classColored and panel.classColored(name, facts and facts.class) or name)
        row.pr:SetText(string.format("%.2f", entry.row.pr))
        row.ep:SetText(string.format("%d", entry.row.ep)); row.gp:SetText(string.format("%d", entry.row.gp))
        row.last:SetText(known and (module.dayText(last[ns.normalizeName(entry.name)]) or "|cff777777-|r") or "")
        if module.chosen and ns.normalizeName(entry.name) == module.chosen then row.lit:Show() else row.lit:Hide() end
        row:Show()
      else row:Hide() end
    end
    local y = -HEAD - shown * ROW - 6
    for _, widget in ipairs({ previous, following, pageLabel }) do if pages > 1 then widget:Show() else widget:Hide() end end
    ui.at(previous, frame, 0, y); ui.at(following, frame, width - (following.GetWidth and tonumber(following:GetWidth()) or 90), y)
    ui.at(pageLabel, frame, math.floor((width - 120) / 2), y - 5)
    if module.page <= 1 then previous:Disable() else previous:Enable() end
    if module.page >= pages then following:Disable() else following:Enable() end
    pageLabel:SetText(string.format(L("Page %d / %d"), module.page, pages))
    module.height = shown == 0 and 1 or HEAD + shown * ROW + (pages > 1 and FOOT or 0)
    frame:SetHeight(module.height)
    if shown == 0 then frame:Hide() else frame:Show() end
    if ui.resized then ui.resized() end
  end
  return frame
end

-- list: { { name, row = { pr, ep, gp } } } in order; chosen: the name in the Player box, whose row is lit; scope: a new one starts at page 1.
function module.set(list, chosen, scope)
  if scope ~= module.scope then module.page = 1 end
  module.scope, module.list, module.chosen, module.last = scope, list, chosen and ns.normalizeName(chosen) or nil, #list > 0 and module.lastRaids() or {}
  if module.draw then module.draw() end
end
