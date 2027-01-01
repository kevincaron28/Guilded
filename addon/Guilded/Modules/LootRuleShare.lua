-- The loot rule for the whole guild, without the Discord bot (1 January 2027).
--
-- A guild that uses Guilded in game only keeps its raid cores and their loot rule on the PC of the officer who made them
-- (LocalGuild.lua). This hands them to everybody: other officers run the same rule, and every raider's addon knows whether to
-- answer a council, a reserve or a roll. A guild with the bot gets its rules from Discord, and nothing here applies to it.
--
-- Shared: each core's name, loot rule and number of reserves. Never its roster: who is in a core stays with its officers.
--
-- Two messages on Sync.lua's channel ("GuildedSync"; an older Guilded skips kinds it does not know):
--   LRULREQ|<stamp>                                                     who has newer rules than mine?
--   LRUL|<stamp>|<part>|<parts>|<rule>|<reserves>|<made by>|<core>      one core
--
-- Who is believed is OfficerRanks.lua's answer: the guild master, or an officer. The newest set wins; one dated in the future is refused.
local _, ns = ...
ns = ns or {}
local M = {}
ns.lootRuleShare = M

local PREFIX = "GuildedSync"
local STARTUP_DELAY = 26 -- after the officer ranks, which say who is believed
local SHARE_DELAY = 2
local MAX_CORES, MAX_NAME = 20, 48
local RAID_RETRY = 120 -- a rule that arrives during a raid waits for its end
local MODES = { EPGP = true, COUNCIL = true, RESERVE = true, PRIORITY = true, MS_OS_PLUS1 = true }

local function L(text) return ns.L and ns.L(text) or text end
local function db() return ns.getDb and ns.getDb() end
local function now() return ns.util.serverTime() end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) else fn() end end
local function secret(value) return ns.isSecret ~= nil and ns.isSecret(value) end
local function inGameOnly() return ns.isInGameOnly ~= nil and ns.isInGameOnly() == true end
local function officer() return ns.isOfficer ~= nil and ns.isOfficer() == true end
local function send(text) return ns.comm.send(PREFIX, text, "GUILD", nil, nil, "retry-lockdown") end
local function rightGuild()
  local d, key = db(), ns.currentGuildKey and ns.currentGuildKey()
  return d ~= nil and key ~= nil and (d.guildKey == nil or d.guildKey == key)
end

-- { updatedAt, by, cores = { { name, mode, reserves }, ... } }: the newest set this client knows, its own or a guildmate's.
local function held()
  local d = db()
  return d and type(d.sharedLootRules) == "table" and type(d.sharedLootRules.cores) == "table" and d.sharedLootRules or nil
end
function M.stamp() local set = held(); return set and tonumber(set.updatedAt) or 0 end
function M.sharedBy() local set = held(); return set and set.by or nil end

-- For a member whose guild has no bot and who never picked "in game only": the same shape as the companion's rules (Sync.lua getLootRules).
function M.rules()
  local set = held()
  if not set or #set.cores == 0 then return nil end
  local cores = {}
  for i, core in ipairs(set.cores) do cores[i] = { id = "shared:" .. string.lower(core.name), name = core.name, mode = core.mode, reserves = core.reserves, pool = false, values = {}, players = {}, roster = {} } end
  return { default = #cores == 1 and cores[1].mode or "EPGP", minimumBid = 0, values = {}, cores = cores, shared = true }
end

-- ---------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------
function M.share()
  local set = held()
  if not set or not officer() or not inGameOnly() or not rightGuild() then return false end
  local by = string.gsub(tostring(set.by or "?"), "|", "")
  for i, core in ipairs(set.cores) do
    send(string.format("LRUL|%d|%d|%d|%s|%d|%s|%s", set.updatedAt, i, #set.cores, core.mode, core.reserves, by, core.name))
  end
  return #set.cores > 0
end

local waiting = false
-- An officer made or changed a core here (LocalGuild.lua): this PC's cores are the guild's rules from now on.
function M.changed()
  local d, rules = db(), ns.localGuild and ns.localGuild.rules()
  if not d or not rules or not officer() or not inGameOnly() or not rightGuild() then return false end
  local cores = {}
  for _, core in ipairs(rules.cores) do
    if #cores < MAX_CORES and MODES[core.mode] then cores[#cores + 1] = { name = core.name, mode = core.mode, reserves = core.reserves or 1 } end
  end
  if #cores == 0 then return false end
  d.sharedLootRules = { updatedAt = math.max(now(), M.stamp() + 1), by = ns.playerName(), cores = cores }
  if waiting then return true end
  waiting = true
  after(SHARE_DELAY, function() waiting = false; M.share() end)
  return true
end

-- ---------------------------------------------------------------------
-- Receiving
-- ---------------------------------------------------------------------
local function apply(before)
  local set = held()
  if not set then return end
  if inGameOnly() and ns.localGuild and ns.localGuild.adopt then ns.localGuild.adopt(set.cores) end
  for _, core in ipairs(set.cores) do
    local was = before[core.name]
    if not was or was.mode ~= core.mode or was.reserves ~= core.reserves then
      ns.helloMessage(string.format(L("Loot rule for %s, set by %s: %s."), core.name, set.by or "?", ns.loot and ns.loot.label and ns.loot.label(core.mode) or core.mode))
    end
  end
  if ns.onLootChange then pcall(ns.onLootChange) end
end

local function adopt(set)
  -- A raid keeps the rule it started with.
  if ns.getActiveRaid and ns.getActiveRaid() then
    after(RAID_RETRY, function() if set.updatedAt > M.stamp() then adopt(set) end end)
    return
  end
  local d, before = db(), {}
  local old = held()
  for _, core in ipairs(old and old.cores or {}) do before[core.name] = core end
  d.sharedLootRules = set
  apply(before)
end

local incoming -- { sender, updatedAt, total, got, parts }
local function receive(text, sender, address)
  local at, part, total, mode, reserves, by, name = string.match(text, "^LRUL|(%d+)|(%d+)|(%d+)|([%u%d_]+)|(%d+)|([^|]*)|([^|%c]+)$")
  at, part, total, reserves = tonumber(at), tonumber(part), tonumber(total), tonumber(reserves)
  if not at or not part or not total or not reserves or total < 1 or total > MAX_CORES or part < 1 or part > total then return end
  if not MODES[mode] or reserves < 1 or reserves > 10 or #name > MAX_NAME then return end
  if at <= M.stamp() or ns.util.tooFarAhead(at) or not rightGuild() or not ns.officerRanks.sourceOf(address) then return end
  if not incoming or incoming.sender ~= sender or incoming.updatedAt ~= at or incoming.total ~= total then
    incoming = { sender = sender, updatedAt = at, total = total, got = 0, parts = {} }
  end
  if not incoming.parts[part] then incoming.got = incoming.got + 1 end
  incoming.parts[part] = { name = name, mode = mode, reserves = reserves }
  if incoming.got < total then return end
  local set = { updatedAt = at, by = by ~= "" and by or sender, cores = incoming.parts }
  incoming = nil
  adopt(set)
end

local heardAt, answering = 0, false
local function answer(theirs)
  if answering or M.stamp() <= theirs or not officer() then return end
  answering = true
  local asked = GetTime()
  after(1 + math.random() * 6, function()
    answering = false
    if heardAt <= asked then M.share() end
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
      send("LRULREQ|" .. M.stamp())
      M.share()
      local d = db()
      if d and officer() and inGameOnly() and M.stamp() == 0 and not d.lootRuleShareTold and ns.localGuild and #ns.localGuild.rules().cores > 0 then
        d.lootRuleShareTold = true
        ns.message(L("Your raid cores' loot rule counts on this PC only. /guilded localcore share gives it to the whole guild."))
      end
    end)
  elseif event == "CHAT_MSG_ADDON" then
    local prefix, text, channel, address = ...
    if channel ~= "GUILD" or not ns.comm.accept(prefix, text, channel, address, PREFIX) then return end
    if secret(prefix) or secret(text) or secret(address) or prefix ~= PREFIX then return end
    local sender = ns.normalizeName(address)
    if not sender or sender == ns.playerName() then return end
    if string.find(text, "^LRULREQ|") then
      local theirs = tonumber(string.match(text, "^LRULREQ|(%d+)$"))
      if theirs then answer(theirs) end
    elseif string.find(text, "^LRUL|") then
      local at = tonumber(string.match(text, "^LRUL|(%d+)|"))
      if at and at >= M.stamp() and ns.officerRanks.sourceOf(address) then heardAt = GetTime() end
      receive(text, sender, address)
    end
  end
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("CHAT_MSG_ADDON")
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(onEvent, event, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Loot rule share: " .. tostring(err)) end
end)
