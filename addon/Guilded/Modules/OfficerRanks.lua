-- Officer ranks for the whole guild: which guild ranks (and which extra names) Guilded treats as officers.
--
-- The guild master picks them (Options > Officers, the guild leader setup, or /guilded officer) and every member's Guilded
-- follows. Until a guild master picks, everybody keeps the default: the guild master and the rank just below.
--
-- The pick lives in the guild's own settings, where every reader already looks (settings.officerRanks and settings.officers,
-- Core.lua's isOfficer / isOfficerName); settings.officerShare says when and by whom it was made.
--
-- Two messages on Sync.lua's channel ("GuildedSync"; an older Guilded skips kinds it does not know):
--   OFFREQ|<stamp>                                                  who has a newer pick than mine?
--   OFFR|<stamp>|<part>|<parts>|<rank indexes>|<guild master>|<names>   the pick itself, names split over the parts
--
-- Who is believed: the guild master (guild rank 0 in the game's own roster, checked with the full character address), or
-- somebody who already is an officer for this client and passes the guild master's pick on. Anybody else is ignored, so a
-- member cannot hand themselves the officer tools. The newest pick wins; one dated in the future is refused.
local _, ns = ...
ns = ns or {}
local M = {}
ns.officerRanks = M

local PREFIX = "GuildedSync"
local MAX_MESSAGE_BYTES = 255
local STARTUP_DELAY = 22 -- just after Sync.lua's own requests
local SHARE_DELAY = 2    -- several ticks in a row go out as one message
local MAX_NAMES, MAX_PARTS = 60, 12
local MAX_RANKS = 20

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) ns.message(text) end
local function settings() return ns.getSettings and ns.getSettings() end
local function now() return ns.util.serverTime() end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) else fn() end end
local function secret(value) return ns.isSecret ~= nil and ns.isSecret(value) end
local function isMaster() return ns.isGuildMaster ~= nil and ns.isGuildMaster() == true end
local function send(text, channel) return ns.comm.send(PREFIX, text, channel, nil, nil, "retry-lockdown") end

-- The loaded settings belong to the guild this character is in (Core.lua keeps one set per guild and swaps them at login).
local function rightGuild()
  local d = ns.getDb and ns.getDb()
  local key = ns.currentGuildKey and ns.currentGuildKey()
  return d ~= nil and key ~= nil and (d.guildKey == nil or d.guildKey == key)
end

local function stamp()
  local s = settings()
  return s and type(s.officerShare) == "table" and tonumber(s.officerShare.updatedAt) or 0
end
M.stamp = stamp
function M.isShared() return stamp() > 0 end
function M.sharedBy() local s = settings(); return s and type(s.officerShare) == "table" and s.officerShare.by or nil end

-- The guild's ranks as the game names them: { { index, name, on, master }, ... }. Empty until the game knows them.
function M.ranks()
  local out, s = {}, settings()
  local ok, count = pcall(function() return GuildControlGetNumRanks and GuildControlGetNumRanks() end)
  if not s or not ok or secret(count) or type(count) ~= "number" then return out end
  for i = 1, math.min(MAX_RANKS, count) do
    local good, name = pcall(function() return GuildControlGetRankName and GuildControlGetRankName(i) end)
    if not good or secret(name) or type(name) ~= "string" or name == "" then name = string.format(L("Rank %d"), i) end
    out[#out + 1] = { index = i - 1, name = name, on = i == 1 or s.officerRanks[i - 1] == true, master = i == 1 }
  end
  return out
end

local function sortedRanks(set)
  local list = {}
  for rank, on in pairs(set or {}) do if on and type(rank) == "number" then list[#list + 1] = rank end end
  table.sort(list)
  return list
end
local function sortedNames(set)
  local list = {}
  for name, on in pairs(set or {}) do if on then list[#list + 1] = name end end
  table.sort(list)
  return list
end

-- "Guild Master, Officer, Veteran": the officer ranks by their own names, for one line of text.
function M.rankText()
  local s = settings()
  if not s then return "" end
  local names = {}
  for _, rank in ipairs(M.ranks()) do names[rank.index] = rank.name end
  local out = {}
  for _, index in ipairs(sortedRanks(s.officerRanks)) do out[#out + 1] = names[index] or string.format(L("Rank %d"), index + 1) end
  return table.concat(out, ", ")
end
function M.names() local s = settings(); return sortedNames(s and s.officers) end

-- ---------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------
local function messages()
  local s = settings()
  local by = string.gsub(tostring(M.sharedBy() or "?"), "[|,]", "")
  local ranks = table.concat(sortedRanks(s.officerRanks), ",")
  local budget = MAX_MESSAGE_BYTES - #string.format("OFFR|%d|99|99|%s|%s|", stamp(), ranks, by)
  local parts, current = {}, ""
  for i, name in ipairs(sortedNames(s.officers)) do
    if i > MAX_NAMES then break end
    if current ~= "" and #current + 1 + #name > budget then parts[#parts + 1] = current; current = "" end
    current = current == "" and name or current .. "," .. name
  end
  parts[#parts + 1] = current
  local out = {}
  for i, names in ipairs(parts) do out[i] = string.format("OFFR|%d|%d|%d|%s|%s|%s", stamp(), i, #parts, ranks, by, names) end
  return out
end

local function share()
  if not (M.isShared() and rightGuild() and (isMaster() or ns.isOfficer())) then return end
  for _, text in ipairs(messages()) do send(text, "GUILD") end
end
M.share = share

local shareWaiting = false
local function shareSoon()
  if shareWaiting then return end
  shareWaiting = true
  after(SHARE_DELAY, function() shareWaiting = false; share() end)
end

-- ---------------------------------------------------------------------
-- The guild master's own changes
-- ---------------------------------------------------------------------
local function redraw() if ns.onModulesChange then pcall(ns.onModulesChange) end end

local function store(ranks, names, updatedAt, by)
  local s = settings()
  ranks[0] = true -- the guild master always is one
  s.officerRanks, s.officers = ranks, names
  s.officerShare = { updatedAt = updatedAt, by = by }
end

-- change(ranks, names) edits copies of the current pick; nil keeps it and only shares it. Returns false for anybody but the guild master.
function M.edit(change)
  local s = settings()
  if not s or not isMaster() or not rightGuild() then return false end
  local ranks, names = {}, {}
  for rank, on in pairs(s.officerRanks) do if on then ranks[rank] = true end end
  for name, on in pairs(s.officers) do if on then names[name] = true end end
  if change then change(ranks, names) end
  store(ranks, names, math.max(now(), stamp() + 1), ns.playerName())
  shareSoon()
  redraw()
  return true
end
function M.setRank(index, on)
  if type(index) ~= "number" or index < 1 or index >= MAX_RANKS or index ~= math.floor(index) then return false end
  return M.edit(function(ranks) ranks[index] = on and true or nil end)
end
function M.setName(name, on)
  name = ns.normalizeName(name)
  if not name or string.find(name, "[|,]") then return false end
  return M.edit(function(_, names) names[name] = on and true or nil end)
end

-- ---------------------------------------------------------------------
-- Receiving
-- ---------------------------------------------------------------------
-- "master" (guild rank 0), "officer" (already one for this client, passes the pick on) or nil: not believed.
local function sourceOf(address)
  if ns.guildRankOf and ns.guildRankOf(address) == 0 then return "master" end
  if ns.ledgerPeerRole and ns.ledgerPeerRole(address) == "officer" then return "officer" end
  return nil
end

M.sourceOf = sourceOf -- LootRuleShare.lua believes the same people

local function adopt(ranks, names, updatedAt, by)
  local before, wasShared = ns.isOfficer(), M.rankText() .. "/" .. table.concat(M.names(), ",")
  store(ranks, names, updatedAt, by)
  local officer = ns.isOfficer()
  if officer and not before then
    say(string.format(L("%s made you an officer in Guilded: the officer tools are open now."), by))
  elseif before and not officer then
    say(string.format(L("%s changed the officer ranks: the officer tools are closed for your rank."), by))
  elseif officer and wasShared ~= M.rankText() .. "/" .. table.concat(M.names(), ",") then
    ns.helloMessage(string.format(L("Officer ranks in Guilded, picked by %s: %s."), by, M.rankText()))
  end
  redraw()
end

local incoming -- { sender, updatedAt, total, got, parts }
local function receivePick(text, sender, address)
  local at, part, total, rankList, by, nameList = string.match(text, "^OFFR|(%d+)|(%d+)|(%d+)|([%d,]*)|([^|]*)|([^|]*)$")
  at, part, total = tonumber(at), tonumber(part), tonumber(total)
  if not at or not part or not total or total < 1 or total > MAX_PARTS or part < 1 or part > total then return end
  if at <= stamp() or ns.util.tooFarAhead(at) or not rightGuild() or not sourceOf(address) then return end
  if not incoming or incoming.sender ~= sender or incoming.updatedAt ~= at or incoming.total ~= total then
    incoming = { sender = sender, updatedAt = at, total = total, got = 0, parts = {} }
  end
  if not incoming.parts[part] then incoming.got = incoming.got + 1 end
  incoming.parts[part] = nameList
  if incoming.got < total then return end
  local joined = table.concat(incoming.parts, ",")
  incoming = nil
  local ranks, names, count = {}, {}, 0
  for index in string.gmatch(rankList, "%d+") do
    index = tonumber(index)
    if index < MAX_RANKS then ranks[index] = true end
  end
  for name in string.gmatch(joined, "[^,]+") do
    name = ns.normalizeName(name)
    if name and count < MAX_NAMES then names[name] = true; count = count + 1 end
  end
  adopt(ranks, names, at, by ~= "" and by or sender)
end

-- One answer for the whole guild: the guild master's client first, then officers a few seconds apart; whoever hears the same
-- pick go out meanwhile stays quiet.
local heardAt, answerWaiting = 0, false
local function answer(theirs)
  if answerWaiting or stamp() <= theirs or not (isMaster() or ns.isOfficer()) then return end
  answerWaiting = true
  local asked = GetTime()
  after(isMaster() and 1 or 2 + math.random() * 6, function()
    answerWaiting = false
    if heardAt <= asked then share() end
  end)
end

local started = false
local function onEvent(event, ...)
  if event == "PLAYER_ENTERING_WORLD" then
    if started then return end
    started = true
    ns.comm.register(PREFIX)
    after(STARTUP_DELAY, function()
      if not (IsInGuild and IsInGuild()) then return end
      send("OFFREQ|" .. stamp(), "GUILD")
      share() -- somebody online may still have an older pick
      local s = settings()
      if s and isMaster() and not M.isShared() and not s.officerShareTold and (next(s.officers) or M.isChanged()) then
        s.officerShareTold = true
        say(L("Your officer ranks count on this PC only. /guilded officer share gives them to the whole guild."))
      end
    end)
  elseif event == "CHAT_MSG_ADDON" then
    local prefix, text, channel, address = ...
    if channel ~= "GUILD" or not ns.comm.accept(prefix, text, channel, address, PREFIX) then return end
    if secret(prefix) or secret(text) or secret(address) or prefix ~= PREFIX then return end
    local sender = ns.normalizeName(address)
    if not sender or sender == ns.playerName() then return end
    if string.find(text, "^OFFREQ|") then
      local theirs = tonumber(string.match(text, "^OFFREQ|(%d+)$"))
      if theirs then answer(theirs) end
    elseif string.find(text, "^OFFR|") then
      local at = tonumber(string.match(text, "^OFFR|(%d+)|"))
      if at and at >= stamp() and sourceOf(address) then heardAt = GetTime() end
      receivePick(text, sender, address)
    end
  end
end

-- Not the default any more (the guild master and the rank just below).
function M.isChanged()
  local s = settings()
  return s ~= nil and table.concat(sortedRanks(s.officerRanks), ",") ~= "0,1"
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("CHAT_MSG_ADDON")
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(onEvent, event, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Officer ranks: " .. tostring(err)) end
end)
