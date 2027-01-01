-- Which Guilded version each guildmate runs, on the officer page Tools (ROADMAP NV5, 31 Dec 2026).
--
-- What this client can know, and from where:
--   * a guildmate's Guilded says its version to the guild each time it logs in (VERSION, Sync.lua); what was heard is kept here with its day,
--     so the page also knows members who are offline now;
--   * "Ask now" (officers) asks the guild: a Guilded that knows this page answers by whisper to the asker, unseen in chat. An older one
--     stays silent and shows at its next login.
-- So a guildmate without a line was not heard: that is no proof that the addon is missing, and the page says so.
-- Nobody is whispered in chat and nothing goes to Discord. "Old" means older than mine, or than a version at least two members run,
-- so that one made-up number cannot call the whole guild old.
--
-- Message (prefix GuildedSync): VERSIONASK|1 on the guild channel, answered with VERSION|x. Older versions ignore the unknown kind.
-- Saved per guild in db.addonVersions = { [name] = { v = "10.4.0", at = seconds } }.
local _, ns = ...
ns = ns or {}
local module = { page = 1 }
ns.addonCheck = module

local KEEP, MAX_KEPT = 60 * 86400, 600
local ASK_EVERY, ANSWER_EVERY = 120, 300 -- an officer's button; my answer to one and the same officer
local PER_PAGE, ROW, TOP = 13, 18, 74
module.PER_PAGE, module.HEIGHT = PER_PAGE, TOP + PER_PAGE * ROW + 34

local function L(text) return ns.L and ns.L(text) or text end
local function epoch() return ns.util.serverTime() end
local function clock() return GetTime and GetTime() or 0 end
local function mine() return ns.addonVersion and ns.addonVersion() or "0" end
local function newer(a, b) return ns.versionNewer ~= nil and ns.versionNewer(a, b) end
local function keyOf(name) return ns.normalizeName(name) end

-- "10.4.0" or "10.4.0-beta1": anything else is not a version and is not kept.
local function valid(version)
  if type(version) ~= "string" or (ns.isSecret and ns.isSecret(version)) or #version > 20 then return nil end
  return string.match(version, "^%d+%.%d[%w%.%-]*$")
end

local function store(create)
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  if type(db.addonVersions) ~= "table" then
    if not create then return nil end
    db.addonVersions = {}
  end
  return db.addonVersions
end

-- ---------------------------------------------------------------------
-- What was heard
-- ---------------------------------------------------------------------

local function prune(kept, now)
  local count, oldest, oldestAt = 0, nil, nil
  for name, row in pairs(kept) do
    local at = type(row) == "table" and tonumber(row.at)
    if not at or not valid(row.v) or now - at > KEEP then kept[name] = nil
    else
      count = count + 1
      if not oldestAt or at < oldestAt then oldest, oldestAt = name, at end
    end
  end
  if count > MAX_KEPT then kept[oldest] = nil end
end

-- A guildmate said its version. fromGuild: it came on the guild channel, which only members can use.
function module.heard(name, version, fromGuild)
  name, version = keyOf(name), valid(version)
  if not name or not version or not (fromGuild or ns.isGuildMember and ns.isGuildMember(name)) then return false end
  local kept, now = store(true), epoch()
  if not kept then return false end
  kept[name] = { v = version, at = now }
  prune(kept, now)
  module.changed()
  return true
end

-- The guild as the game lists it: { name = online }, read again after 10 seconds.
local roster, rosterAt
local function guildRoster()
  local t = clock()
  if roster and t - rosterAt < 10 and t >= rosterAt then return roster end
  roster, rosterAt = {}, t
  local okay, count = pcall(function() return GetNumGuildMembers and GetNumGuildMembers() end)
  for i = 1, math.min(okay and tonumber(count) or 0, 1000) do
    local read, raw, _, _, _, _, _, _, _, online = pcall(GetGuildRosterInfo, i)
    if read and type(raw) == "string" and not (ns.isSecret and ns.isSecret(raw)) then
      local key = keyOf(raw)
      if key then roster[key] = online and true or false end
    end
  end
  return roster
end

-- rows: the old versions first (oldest on top), then the current ones, then guildmates online now who were never heard. newest: see the top.
function module.model()
  local rows, runs, now = {}, {}, epoch()
  local me, members = keyOf(ns.playerName()), guildRoster()
  local function add(name, version, at)
    rows[#rows + 1] = { name = name, version = version, at = at }
    if version then runs[version] = (runs[version] or 0) + 1 end
  end
  if valid(mine()) then add(me, mine(), now) end
  for name, row in pairs(store() or {}) do
    local gone = ns.isGuildMember and not ns.isGuildMember(name) and members[name] == nil
    if name ~= me and not gone and type(row) == "table" and valid(row.v) and tonumber(row.at) and now - row.at <= KEEP then add(name, row.v, row.at) end
  end
  local newest = valid(mine())
  for version, count in pairs(runs) do if count >= 2 and (not newest or newer(version, newest)) then newest = version end end
  local heard = {}
  for _, row in ipairs(rows) do heard[row.name] = true end
  for name, online in pairs(members) do if online and not heard[name] then add(name) end end
  local counts = { old = 0, current = 0, unheard = 0 }
  for _, row in ipairs(rows) do
    row.state = not row.version and "unheard" or newest and newer(newest, row.version) and "old" or "current"
    counts[row.state] = counts[row.state] + 1
  end
  local order = { old = 1, current = 2, unheard = 3 }
  table.sort(rows, function(a, b)
    if a.state ~= b.state then return order[a.state] < order[b.state] end
    if a.version ~= b.version and a.version and b.version then
      if newer(b.version, a.version) then return true end
      if newer(a.version, b.version) then return false end
    end
    return a.name < b.name
  end)
  return { rows = rows, newest = newest, counts = counts }
end

-- One name a line with its version, to paste where the officer writes to the guild.
function module.oldText(model)
  local lines = {}
  for _, row in ipairs((model or module.model()).rows) do
    if row.state == "old" then lines[#lines + 1] = ns.displayName(row.name) .. " " .. row.version end
  end
  return table.concat(lines, "\n")
end

-- ---------------------------------------------------------------------
-- Ask now, and the answer
-- ---------------------------------------------------------------------

local askedAt, askedClock
function module.askWait() return askedClock and math.max(0, ASK_EVERY - (clock() - askedClock)) or 0 end
function module.ask()
  if not (ns.isOfficer and ns.isOfficer()) or not ns.syncSend or module.askWait() > 0 then return false end
  askedAt, askedClock = epoch(), clock()
  ns.syncSend("VERSIONASK|1", "GUILD")
  if C_Timer and C_Timer.After then C_Timer.After(ASK_EVERY + 1, function() module.changed() end) end
  module.changed()
  return true
end

-- An officer asked. Answered once per officer in five minutes, a few seconds apart from the others.
local answered = {}
function module.asked(name, channel, replyTo)
  if channel ~= "GUILD" or not (ns.isOfficerName and ns.isOfficerName(name)) or not valid(mine()) then return false end
  local key, t = keyOf(name), clock()
  if not key or answered[key] and t - answered[key] < ANSWER_EVERY then return false end
  answered[key] = t
  local function answer() if ns.syncSend then ns.syncSend("VERSION|" .. mine(), "WHISPER", replyTo) end end
  if C_Timer and C_Timer.After then C_Timer.After(1 + math.random() * 8, answer) else answer() end
  return true
end

-- ---------------------------------------------------------------------
-- The page
-- ---------------------------------------------------------------------

local view
local COLUMNS = { name = { 0, 230 }, version = { 240, 110 }, heard = { 360, 200 } }
local COLORS = { old = "ffffb040", current = "ff7fdc7f", unheard = "ff888888" }

-- helpers: { newLabel, newButton, tip, at, width, action } from the window (Minimap.lua).
function module.buildPage(parent, helpers)
  view = { page = parent, rows = {}, heads = {} }
  local width = helpers.width
  local function label(text, font, x, y, w)
    local l = helpers.at(helpers.newLabel(parent, text, font), parent, x, y)
    l:SetWidth(w); l:SetJustifyH("LEFT")
    return l
  end
  view.summary = label("", "GameFontNormal", 0, 0, width)
  view.note = label("", "GameFontDisableSmall", 0, -20, width)
  for key, title in pairs({ name = "Player", version = "Version", heard = "Last heard" }) do
    view.heads[key] = label(title, "GameFontNormalSmall", COLUMNS[key][1], -TOP + 18, COLUMNS[key][2])
  end
  for i = 1, PER_PAGE do
    local row = {}
    for key, column in pairs(COLUMNS) do
      row[key] = label("", "GameFontHighlightSmall", column[1], -TOP - (i - 1) * ROW, column[2])
      if row[key].SetWordWrap then row[key]:SetWordWrap(false) end
    end
    view.rows[i] = row
  end
  local foot = -TOP - PER_PAGE * ROW - 6
  view.previous = helpers.at(helpers.newButton(parent, "Previous", 90, function() module.page = module.page - 1; module.draw() end), parent, 0, foot)
  view.following = helpers.at(helpers.newButton(parent, "Next", 90, function() module.page = module.page + 1; module.draw() end), parent, 220, foot)
  view.pageLabel = label("", "GameFontHighlightSmall", 96, foot - 5, 118)
  view.pageLabel:SetJustifyH("CENTER")
  local function action(text, w, onClick, hint)
    local b = helpers.newButton(parent, text, w, onClick)
    if helpers.tip then helpers.tip(b, hint) end
    if helpers.action then helpers.action(parent, b) end
    return b
  end
  view.ask = action("Ask now", 110, function() module.ask() end,
    "Asks every Guilded in the guild for its version. The answers come back unseen: nobody gets a chat message.")
  view.copy = action("Copy names on an old version", 210, function() if ns.showCopyText then ns.showCopyText(module.oldText(), L("Names on an old version")) end end,
    "Opens the names and versions as text to copy (Ctrl+C). Nothing is sent.")
  if parent.HookScript then parent:HookScript("OnShow", function() module.page = 1; module.draw() end) end
  module.draw()
  return view
end

local function shown(widget, on) if on then widget:Show() else widget:Hide() end end

function module.draw()
  if not view then return end
  local model = module.model()
  local rows, counts = model.rows, model.counts
  local pages = math.max(1, math.ceil(#rows / PER_PAGE))
  module.page = math.max(1, math.min(pages, module.page))
  view.summary:SetText(string.format(L("Newest: %s. On it: %d. On an older one: %d. Online, not heard: %d."), model.newest or "?", counts.current, counts.old, counts.unheard))
  view.note:SetText(askedAt and string.format(L("Asked %s. An older Guilded cannot answer: it shows when its player next logs in."), ns.util.whenText(askedAt) or "")
    or L("Guilded says its version when a guildmate logs in. Not heard is no proof that the addon is missing."))
  local panel = ns.dungeonScorePanel
  for i, line in ipairs(view.rows) do
    local row = rows[(module.page - 1) * PER_PAGE + i]
    if row then
      local facts, name = panel and panel.rosterFacts and panel.rosterFacts(row.name), ns.displayName(row.name)
      line.name:SetText(panel and panel.classColored and panel.classColored(name, facts and facts.class) or name)
      line.version:SetText("|c" .. COLORS[row.state] .. (row.version or L("not heard")) .. "|r")
      line.heard:SetText(row.at and ns.standingsTable and ns.standingsTable.dayText(row.at) or "|cff777777-|r")
    else for _, cell in pairs(line) do cell:SetText("") end end
  end
  shown(view.previous, pages > 1); shown(view.following, pages > 1); shown(view.pageLabel, pages > 1)
  if module.page <= 1 then view.previous:Disable() else view.previous:Enable() end
  if module.page >= pages then view.following:Disable() else view.following:Enable() end
  view.pageLabel:SetText(string.format(L("Page %d / %d"), module.page, pages))
  if module.askWait() > 0 then view.ask:Disable() else view.ask:Enable() end
  if counts.old == 0 then view.copy:Disable() else view.copy:Enable() end
end

-- Many answers arrive within seconds: drawn once a second at most, and only while the page is open.
local waiting
function module.changed()
  if waiting or not view or not (view.page.IsShown and view.page:IsShown()) then return end
  local function draw()
    waiting = false
    local okay, err = pcall(module.draw)
    if not okay and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "versions: " .. tostring(err)) end
  end
  waiting = true
  if C_Timer and C_Timer.After then C_Timer.After(1, draw) else draw() end
end
