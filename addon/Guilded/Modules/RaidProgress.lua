-- Raid progress (9 December 2026, WoW Forever's first raids): boss kills inside raid instances.
--
--   /guilded raidprogress     what this character has recorded so far
--
-- Records a kill when the game's own ENCOUNTER_END says success inside a raid instance (the same event the dungeon recorder
-- reads for dungeon bosses; BOSS_KILL is the fallback when the client sends only that). One row per kill: the instance, the
-- boss, the kill time and how long the pull took (from ENCOUNTER_START), the difficulty, the size of the raid group and which
-- members are in my guild (their names and count), and (9.5.12) the group's make-up: how many of each class and of each role
-- (tank, healer, damage) the game reports for the whole raid, as `comp`. Nothing is sent from here: the rows are in the saved variables
-- (raidProgress.kills) and the companion carries them to the bot, which ranks guilds on the public Raid progress board.
--
-- (10 Dec 2026) Also: one chat line after each recorded kill (so a raider knows it was seen, and whether the guild board can take it);
-- wipes per boss in raidProgress.pulls (how many, the longest pull and the lowest boss health a wipe reached, sampled once a second
-- from the boss frames while the fight lasts; skipped when the game hides the value); and this character's raid lockouts in
-- raidProgress.lockouts[name] (RequestRaidInfo / GetSavedInstanceInfo), for the sign-up posts and the officers' sheet.
-- Plain reads only: no combat log and no protected call.
--
-- (16 Dec 2026) Kills were still missing after the 15 Dec raid night. WoW Forever's 12.x client can hide values while a boss fight
-- lasts, so the recorder no longer trusts what ENCOUNTER_END shows by itself:
--  - a hidden encounter id falls back to the one ENCOUNTER_START gave for this fight;
--  - a hidden success is checked once the player is out of combat, against the game's own raid lock (the boss shows as killed), and
--    BOSS_KILL still confirms it at once; a kill that cannot be confirmed is said in chat instead of being dropped without a word;
--  - the group (names and who is in my guild) is also read out of combat and at the pull, and the better reading is kept for the kill,
--    so hidden names at the kill no longer leave too few guild members for the bot's guild raid rule.
local _, ns = ...
local rp = {}
ns.raidProgress = rp

local KEEP = 200
local MAX_AGE = 180 * 86400
local MAX_NAMES = 40
-- Raid and boss ids known by name (the Forever client's achievement data, docs/plans/RAID_BOSSES_RESEARCH_2026-12-04.md), the same
-- list as the bot's RAID_CATALOG (src/services/raid-progress.ts). Every kill inside a raid instance is still recorded; these names only
-- fill in a boss or raid name the event did not give (and let a hidden kill be confirmed by name from the raid lock). Hyjal Summit (2981)
-- lists the 10 of its 13 encounter ids known on 16 Dec 2026; its other 3 bosses (Bandalar, Ancient of Decay, Tracker Stillwind) keep the
-- game's own name. A name here never refuses a kill: the bot decides that (it keeps Hyjal in RAID_NAME_HINTS until every id is known).
rp.KNOWN = {
  [3052] = { name = "Barrow Deeps", bosses = { [3491] = "Chillhowl", [3486] = "Elder Tangleclaw", [3489] = "Khalith the Dreadspinner",
    [3483] = "Well of Sorrow", [3484] = "Amethrax", [3487] = "Del'lynar Songwood", [3485] = "Ravus and Darlissa", [3490] = "Sonya Darkhallow" } },
  [2981] = { name = "Hyjal Summit", bosses = { [3339] = "Time-Lost Battalion", [3340] = "Sylvestris Dusksong", [3342] = "Elder Minderel",
    [3345] = "Gharalis the Abyssal", [3347] = "Council of Thorns", [3348] = "Nythus the Dreambound", [3349] = "The Wild King",
    [3338] = "Old Gloomlurker", [3341] = "Anara Chillwind", [3346] = "Kathris the Haunted" } },
  [249] = { name = "Onyxia's Lair", bosses = { [1084] = "Onyxia" } },
}

local function L(text) return ns.L and ns.L(text) or text end
local function epoch() local ok, v = pcall(GetServerTime); return ok and tonumber(v) or time() end
local function plain(text, limit)
  text = tostring(text or ""):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("[|;~%c]", ""):gsub("^%s+", ""):gsub("%s+$", "")
  return string.sub(text, 1, limit or 60)
end
local function secret(v) return ns.isSecret and ns.isSecret(v) or false end

local function store()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  db.raidProgress = type(db.raidProgress) == "table" and db.raidProgress or {}
  local s = db.raidProgress
  s.kills = type(s.kills) == "table" and s.kills or {}
  s.pulls = type(s.pulls) == "table" and s.pulls or {}
  s.lockouts = type(s.lockouts) == "table" and s.lockouts or {}
  return s
end

local pulls = {}

local function raidInstance()
  local compat = ns.compat
  local instance = compat and compat.instance and compat.instance()
  if not instance or instance.type ~= "raid" or not instance.id then return nil end
  return instance
end

-- Class files the game uses (UnitClass's second value); anything else is not counted, so a saved row stays small and plain.
local CLASSES = { WARRIOR = true, PALADIN = true, HUNTER = true, ROGUE = true, PRIEST = true, SHAMAN = true, MAGE = true,
  WARLOCK = true, DRUID = true, DEATHKNIGHT = true, MONK = true, DEMONHUNTER = true, EVOKER = true }
local ROLES = { TANK = true, HEALER = true, DPS = true }

local function guildGroup()
  local compat = ns.compat
  local names, total, inGuild = {}, 0, 0
  local classes, roles, known = {}, {}, false
  for _, member in ipairs(compat and compat.groupMembers and compat.groupMembers() or {}) do
    total = total + 1
    local class = (not secret(member.class)) and member.class or nil
    if type(class) == "string" and CLASSES[class] then classes[class] = (classes[class] or 0) + 1; known = true end
    local role = (not secret(member.role)) and member.role or nil
    if type(role) == "string" and ROLES[role] then roles[role] = (roles[role] or 0) + 1; known = true end
    if member.inGuild == true then
      inGuild = inGuild + 1
      if #names < MAX_NAMES and type(member.name) == "string" then names[#names + 1] = plain(member.name, 40) end
    end
  end
  return total, inGuild, names, known and { classes = classes, roles = roles } or nil
end

-- The last good reading of the group (out of combat or at the pull). A reading taken in combat replaces it only when it is not worse.
local GROUP_FRESH = 6 * 3600
local lastGroup = nil
local function inCombat() return type(InCombatLockdown) == "function" and InCombatLockdown() == true end
function rp.snapshotGroup()
  local total, inGuild, names, comp = guildGroup()
  if total < 1 then return end
  if inCombat() and lastGroup and epoch() - lastGroup.at < GROUP_FRESH and inGuild < lastGroup.inGuild then return end
  lastGroup = { at = epoch(), total = total, inGuild = inGuild, names = names, comp = comp }
end

-- The group at the kill: what the game shows now, or the last good reading when the game now hides names or guild membership.
local function killGroup(at)
  local total, inGuild, names, comp = guildGroup()
  local g = lastGroup
  if g and math.abs(at - g.at) < GROUP_FRESH and g.inGuild > inGuild then
    return math.max(total, g.total), g.inGuild, g.names, comp or g.comp
  end
  return total, inGuild, names, comp
end

-- The bot's rule for a guild raid (src/services/raid-progress.ts): at least 3 guild members and 40 % of the group.
local MIN_GUILD, MIN_SHARE = 3, 0.4
local function guildRaid(inGuild, size) return inGuild >= MIN_GUILD and inGuild >= math.ceil(size * MIN_SHARE) end
rp.guildRaid = guildRaid

local function prune(s, at)
  local rows = {}
  for ref, row in pairs(s.kills) do
    if type(row) ~= "table" or type(row.at) ~= "number" or at - row.at > MAX_AGE then s.kills[ref] = nil
    else rows[#rows + 1] = row end
  end
  if #rows > KEEP then
    table.sort(rows, function(a, b) return a.at > b.at end)
    for i = KEEP + 1, #rows do s.kills[rows[i].ref] = nil end
  end
end

-- Records one boss kill. Returns the stored row, or nil when it is not a raid kill (or a copy of one already recorded).
-- `opts` (16 Dec 2026), for a kill confirmed later: { at = the kill time, started = the pull time, instance = the raid it was in }.
function rp.record(encounterId, name, difficultyId, groupSize, opts)
  if secret(encounterId) or not tonumber(encounterId) then return nil end
  opts = type(opts) == "table" and opts or {}
  local instance = raidInstance() or opts.instance
  local s = store()
  if not instance or not s then return nil end
  encounterId = tonumber(encounterId)
  rp.pending[encounterId] = nil
  local at = tonumber(opts.at) or epoch()
  -- A client may send both ENCOUNTER_END and BOSS_KILL for one kill, in either order.
  for _, row in pairs(s.kills) do
    if row.instanceId == instance.id and row.encounterId == encounterId and math.abs(at - row.at) < 120 then return nil end
  end
  local started = tonumber(opts.started) or pulls[encounterId]
  pulls[encounterId] = nil
  local total, inGuild, names, comp = killGroup(at)
  local me = ns.playerName and ns.playerName() or "?"
  local ref = string.format("RK-%d-%d-%d-%d-%s", instance.id, encounterId, tonumber(difficultyId) or instance.difficultyId or 0, at, plain(me, 24))
  local first = true
  for _, row in pairs(s.kills) do
    if row.instanceId == instance.id and row.encounterId == encounterId and row.difficultyId == (tonumber(difficultyId) or instance.difficultyId or 0) then first = false end
  end
  local size = tonumber(groupSize)
  if secret(groupSize) or not size or size < 1 then size = total end
  local known = rp.KNOWN[instance.id]
  local boss = (not secret(name)) and plain(name, 60) or ""
  if boss == "" and known and known.bosses[encounterId] then boss = known.bosses[encounterId] end
  local instanceName = plain(instance.name, 60)
  if instanceName == "" and known then instanceName = known.name end
  local row = {
    ref = ref, instanceId = instance.id, instance = instanceName, encounterId = encounterId,
    boss = boss, difficultyId = tonumber(difficultyId) or instance.difficultyId or 0,
    difficulty = plain(instance.difficultyName, 30), groupSize = size, guildCount = inGuild, guildNames = names, at = at,
    first = first, reporter = plain(me, 40), comp = comp
  }
  if started and at >= started and at - started < 6 * 3600 then row.durationSec = at - started end
  s.kills[ref] = row
  prune(s, at)
  rp.receipt(row)
  if ns.raidRecap then pcall(ns.raidRecap.onKill, row) end
  if rp.requestLockouts then rp.requestLockouts() end
  return row
end

-- One chat line per recorded kill: what was saved and whether the guild's raid board can take it.
function rp.receipt(row)
  local say = ns.message
  if not say or not row then return end
  local boss = row.boss ~= "" and row.boss or tostring(row.encounterId)
  if guildRaid(row.guildCount, row.groupSize) then
    say(string.format(L("Guilded recorded %s (%d of %d in the guild). Your companion sends it to Discord."), boss, row.guildCount, row.groupSize))
  else
    say(string.format(L("Guilded recorded %s, but only %d of %d players are in the guild: Discord's raid board needs at least 3 and 40%% of the raid."), boss, row.guildCount, row.groupSize))
  end
end

-- Wipes ------------------------------------------------------------------------------------------------------------------------
local fight = nil -- { encounterId, low } while a raid boss fight lasts
local function bossHealthLow()
  if not fight or type(UnitExists) ~= "function" or type(UnitHealth) ~= "function" or type(UnitHealthMax) ~= "function" then return end
  for i = 1, 5 do
    local unit = "boss" .. i
    local okE, exists = pcall(UnitExists, unit)
    if okE and exists == true then
      local okH, health = pcall(UnitHealth, unit)
      local okM, max = pcall(UnitHealthMax, unit)
      if okH and okM and not secret(health) and not secret(max) and type(health) == "number" and type(max) == "number" and max > 0 then
        local pct = health / max
        if pct >= 0 and pct <= 1 and (not fight.low or pct < fight.low) then fight.low = pct end
      end
    end
  end
end

local function stopFight()
  if fight and fight.ticker and fight.ticker.Cancel then pcall(fight.ticker.Cancel, fight.ticker) end
  local done = fight
  fight = nil
  return done
end

function rp.startFight(encounterId)
  stopFight()
  fight = { encounterId = encounterId }
  if C_Timer and C_Timer.NewTicker then
    local ok, ticker = pcall(C_Timer.NewTicker, 1, function() pcall(bossHealthLow) end)
    if ok then fight.ticker = ticker end
  end
end

-- The raid recap (Modules/RaidRecap.lua) counts every lost pull, whoever the group was.
local function tellRecap(instance, encounterId, name, difficultyId, size, inGuild, at, started, low)
  if not ns.raidRecap then return end
  local known = rp.KNOWN[instance.id]
  local boss = (not secret(name)) and plain(name, 60) or ""
  if boss == "" and known and known.bosses[encounterId] then boss = known.bosses[encounterId] end
  local instanceName = plain(instance.name, 60)
  if instanceName == "" and known then instanceName = known.name end
  pcall(ns.raidRecap.onWipe, { instanceId = instance.id, instance = instanceName, difficultyId = difficultyId, difficulty = plain(instance.difficultyName, 30),
    encounterId = encounterId, boss = boss, groupSize = size, guildCount = inGuild, at = at, bestPct = low,
    durationSec = started and at >= started and at - started < 6 * 3600 and at - started or nil })
end

-- Records one wipe of a raid boss (ENCOUNTER_END without success) for the guild raid group, keyed by raid, boss and difficulty.
function rp.recordWipe(encounterId, name, difficultyId, groupSize)
  if secret(encounterId) or not tonumber(encounterId) then stopFight(); return nil end
  encounterId = tonumber(encounterId)
  pcall(bossHealthLow)
  local done = stopFight()
  local instance = raidInstance()
  local s = store()
  if not instance or not s then return nil end
  local total, inGuild, names = guildGroup()
  local size = tonumber(groupSize)
  if secret(groupSize) or not size or size < 1 then size = total end
  local at = epoch()
  local diff = (not secret(difficultyId)) and tonumber(difficultyId) or instance.difficultyId or 0
  tellRecap(instance, encounterId, name, diff, size, inGuild, at, pulls[encounterId], done and done.encounterId == encounterId and done.low or nil)
  if not guildRaid(inGuild, size) then return nil end
  local key = instance.id .. ":" .. encounterId .. ":" .. diff
  local known = rp.KNOWN[instance.id]
  local row = s.pulls[key] or { instanceId = instance.id, encounterId = encounterId, difficultyId = diff, wipes = 0, firstAt = at }
  local boss = (not secret(name)) and plain(name, 60) or ""
  if boss == "" and known and known.bosses[encounterId] then boss = known.bosses[encounterId] end
  local instanceName = plain(instance.name, 60)
  if instanceName == "" and known then instanceName = known.name end
  row.boss = boss ~= "" and boss or row.boss or ""
  row.instance = instanceName ~= "" and instanceName or row.instance or ""
  row.wipes = (tonumber(row.wipes) or 0) + 1
  row.lastAt = at
  row.groupSize, row.guildCount, row.guildNames = size, inGuild, names
  local started = pulls[encounterId]
  pulls[encounterId] = nil
  if started and at >= started and at - started < 6 * 3600 and at - started > (tonumber(row.longestSec) or 0) then row.longestSec = at - started end
  if done and done.encounterId == encounterId and type(done.low) == "number" then
    local low = math.floor(done.low * 1000 + 0.5) / 1000
    if not row.bestPct or low < row.bestPct then row.bestPct = low end
  end
  s.pulls[key] = row
  -- At most 100 bosses, newest kept; a boss not pulled for 60 days is dropped.
  local list = {}
  for k, r in pairs(s.pulls) do
    if type(r) ~= "table" or type(r.lastAt) ~= "number" or at - r.lastAt > 60 * 86400 then s.pulls[k] = nil else list[#list + 1] = { k = k, at = r.lastAt } end
  end
  if #list > 100 then
    table.sort(list, function(a, b) return a.at > b.at end)
    for i = 101, #list do s.pulls[list[i].k] = nil end
  end
  return row
end

-- Lockouts ---------------------------------------------------------------------------------------------------------------------
local knownByName = {}
for id, raid in pairs(rp.KNOWN) do knownByName[string.lower(raid.name)] = id end

-- Reads this character's raid lockouts (the game answers RequestRaidInfo with UPDATE_INSTANCE_INFO). Only raids still locked are kept.
function rp.readLockouts()
  local s = store()
  if not s or type(GetNumSavedInstances) ~= "function" or type(GetSavedInstanceInfo) ~= "function" then return nil end
  local okN, count = pcall(GetNumSavedInstances)
  if not okN or secret(count) or type(count) ~= "number" then return nil end
  local at = epoch()
  local rows = {}
  for i = 1, math.min(count, 40) do
    local ok, name, _, reset, difficultyId, locked, _, _, isRaid, _, _, numEncounters, progress, _, instanceId = pcall(GetSavedInstanceInfo, i)
    if ok and isRaid and locked and not secret(name) and type(reset) == "number" and not secret(reset) and reset > 0 then
      local id = tonumber(instanceId)
      if (not id or id < 1) and type(name) == "string" then id = knownByName[string.lower(name)] end
      local total, killed = tonumber(numEncounters), tonumber(progress)
      if id and total and total >= 1 and killed and killed >= 0 and killed <= total and #rows < 20 then
        rows[#rows + 1] = { instanceId = id, instance = plain(name, 60), difficultyId = tonumber(difficultyId) or 0, killed = killed, total = total, resetAt = at + math.floor(reset) }
      end
    end
  end
  local me = ns.playerName and ns.playerName() or nil
  if type(me) ~= "string" or me == "" or secret(me) then return nil end
  s.lockouts[plain(me, 40)] = { at = at, rows = rows }
  -- Characters not seen for 14 days are dropped.
  for name, entry in pairs(s.lockouts) do
    if type(entry) ~= "table" or type(entry.at) ~= "number" or at - entry.at > 14 * 86400 then s.lockouts[name] = nil end
  end
  return rows
end

function rp.requestLockouts()
  if type(RequestRaidInfo) == "function" then pcall(RequestRaidInfo) end
end

-- Kills whose success the game hid at ENCOUNTER_END, by encounter id, until they are confirmed or given up.
rp.pending = {}
local PENDING_MAX = 10 * 60

-- Whether the game's raid lock shows this boss killed: true, false, or nil when the client cannot tell.
function rp.encounterDone(instanceId, encounterId, bossName, difficultyId)
  if type(C_RaidLocks) == "table" and type(C_RaidLocks.IsEncounterComplete) == "function" then
    local ok, done = pcall(C_RaidLocks.IsEncounterComplete, instanceId, encounterId, difficultyId)
    if ok and not secret(done) and type(done) == "boolean" then return done end
  end
  if type(GetInstanceLockTimeRemaining) ~= "function" or type(GetInstanceLockTimeRemainingEncounter) ~= "function" then return nil end
  local wanted = (not secret(bossName)) and string.lower(plain(bossName, 60)) or ""
  if wanted == "" then return nil end
  local ok, _, _, total = pcall(GetInstanceLockTimeRemaining)
  if not ok or secret(total) or type(total) ~= "number" or total < 1 then return nil end
  for i = 1, math.min(total, 30) do
    local okE, name, _, killed = pcall(GetInstanceLockTimeRemainingEncounter, i)
    if okE and not secret(name) and type(name) == "string" and string.lower(plain(name, 60)) == wanted and not secret(killed) then return killed == true end
  end
  return nil
end

-- Confirms or drops the kills waiting on a hidden success. Runs out of combat only (the game may still hide the lock in combat).
function rp.resolvePending(final)
  if inCombat() then return end
  local now = epoch()
  for encounterId, p in pairs(rp.pending) do
    local known = rp.KNOWN[p.instance.id]
    local boss = (p.name ~= "" and p.name) or (known and known.bosses[encounterId]) or ""
    local done = rp.encounterDone(p.instance.id, encounterId, boss, p.difficultyId)
    if done == true then
      rp.pending[encounterId] = nil
      rp.record(encounterId, p.name, p.difficultyId, p.groupSize, { at = p.at, started = p.started, instance = p.instance })
    elseif done == false and p.fresh then
      -- Only a lock read after the game answered for this fight counts as a wipe: right at ENCOUNTER_END the lock can still be
      -- last week's (no boss killed yet), and BOSS_KILL may be hidden too, so a stale "not killed" would lose a real first kill.
      rp.pending[encounterId] = nil
      pulls[encounterId] = nil
      local total, inGuild = guildGroup()
      tellRecap(p.instance, encounterId, p.name, p.difficultyId, p.groupSize or total, inGuild, p.at, p.started, p.low)
    elseif final or now - p.at > PENDING_MAX then
      rp.pending[encounterId] = nil
      pulls[encounterId] = nil
      if ns.message then ns.message(string.format(L("Guilded could not tell whether %s died: the game hid the fight's result. Type /guilded raidprogress to see what was saved."), boss ~= "" and boss or tostring(encounterId))) end
    end
  end
end

-- The encounter waiting on a hidden success that ended last (for a BOSS_KILL whose id is hidden too).
local function latestPending()
  local id, at = nil, -1
  for encounterId, p in pairs(rp.pending) do if p.at > at then id, at = encounterId, p.at end end
  return id
end

function rp.list()
  local s = store()
  local out = {}
  for _, row in pairs(s and s.kills or {}) do out[#out + 1] = row end
  table.sort(out, function(a, b) return a.at > b.at end)
  return out
end

local function onEvent(event, ...)
  if event == "ENCOUNTER_START" then
    local encounterId = ...
    if not secret(encounterId) and tonumber(encounterId) and raidInstance() then
      pulls[tonumber(encounterId)] = epoch(); rp.startFight(tonumber(encounterId)); rp.snapshotGroup()
    end
  elseif event == "ENCOUNTER_END" then
    local encounterId, name, difficultyId, groupSize, success = ...
    -- A hidden id: the fight ENCOUNTER_START told us about.
    if secret(encounterId) or not tonumber(encounterId) then encounterId = fight and fight.encounterId end
    encounterId = tonumber(encounterId)
    if not encounterId then stopFight(); return end
    if secret(success) then
      pcall(bossHealthLow)
      local ended = stopFight()
      local instance = raidInstance()
      if instance then
        rp.pending[encounterId] = { at = epoch(), started = pulls[encounterId], instance = instance, name = (not secret(name)) and plain(name, 60) or "",
          difficultyId = (not secret(difficultyId)) and tonumber(difficultyId) or instance.difficultyId or 0, groupSize = (not secret(groupSize)) and tonumber(groupSize) or nil, low = ended and ended.encounterId == encounterId and ended.low or nil }
        rp.requestLockouts()
        rp.resolvePending()
      end
      return
    end
    if success ~= 1 then rp.recordWipe(encounterId, name, difficultyId, groupSize); pulls[encounterId] = nil; return end
    stopFight()
    rp.record(encounterId, name, difficultyId, groupSize)
  elseif event == "UPDATE_INSTANCE_INFO" then
    rp.readLockouts()
    -- The game's answer to the lock request made at ENCOUNTER_END: from now on the lock is fresh for every waiting fight.
    for _, p in pairs(rp.pending) do p.fresh = true end
    rp.resolvePending()
  elseif event == "PLAYER_ENTERING_WORLD" then
    rp.requestLockouts()
    rp.snapshotGroup()
  elseif event == "PLAYER_REGEN_ENABLED" or event == "GROUP_ROSTER_UPDATE" then
    rp.snapshotGroup()
    if event == "PLAYER_REGEN_ENABLED" and next(rp.pending) then rp.requestLockouts(); rp.resolvePending() end
  elseif event == "BOSS_KILL" then
    local encounterId, name = ...
    if secret(encounterId) or not tonumber(encounterId) then encounterId = latestPending() or (fight and fight.encounterId) end
    local p = encounterId and rp.pending[tonumber(encounterId)]
    if p then rp.record(encounterId, p.name ~= "" and p.name or name, p.difficultyId, p.groupSize, { at = p.at, started = p.started, instance = p.instance })
    else rp.record(encounterId, name) end
  end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["raidprogress"] = function()
  local rows = rp.list()
  local say = ns.message or function() end
  if #rows == 0 then say(ns.L and ns.L("No raid boss kills recorded yet. Guilded records them when a boss dies in a raid.") or "No raid boss kills recorded yet.") end
  for i = 1, math.min(#rows, 8) do
    local row = rows[i]
    say(string.format(L("%s - %s (%d/%d in guild)"), row.instance, row.boss ~= "" and row.boss or tostring(row.encounterId), row.guildCount, row.groupSize))
  end
  local s = store()
  for _, pull in pairs(s and s.pulls or {}) do
    say(string.format(L("%s - %s: %d wipes so far"), pull.instance or "?", (pull.boss and pull.boss ~= "") and pull.boss or tostring(pull.encounterId), tonumber(pull.wipes) or 0))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded raidprogress - the raid boss kills this character recorded")

local frame = CreateFrame("Frame")
for _, event in ipairs({ "ENCOUNTER_END" }) do
  if ns.compat and ns.compat.registerEvent then ns.compat.registerEvent(frame, event) end
end
if ns.compat and ns.compat.registerEvent then
  ns.compat.registerEvent(frame, "BOSS_KILL", true)
  ns.compat.registerEvent(frame, "ENCOUNTER_START", true)
  ns.compat.registerEvent(frame, "UPDATE_INSTANCE_INFO", true)
  ns.compat.registerEvent(frame, "PLAYER_ENTERING_WORLD", true)
  ns.compat.registerEvent(frame, "PLAYER_REGEN_ENABLED", true)
  ns.compat.registerEvent(frame, "GROUP_ROSTER_UPDATE", true)
end
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(onEvent, event, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded raidprogress: " .. tostring(err)) end
end)
