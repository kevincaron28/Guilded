-- Copied from addon/Guilded/Compat.lua by scripts/build-dungeons-addon.mjs. Edit the original, then run npm run dungeons:sync.
-- Compatibility layer: the ONLY place the dungeon system touches WoW APIs.
--
-- WoW Forever runs the modern client with Midnight-era restrictions, and
-- patches can move or remove functions. Every call here checks that the
-- function exists, runs in pcall, ignores "secret" values, and returns nil
-- (or a safe default) instead of erroring. A failure is logged once per
-- feature to /guilded diag, and ns.compat.features() says what works, so one
-- missing API disables one statistic, never the whole system.
--
-- If a patch breaks something, fix it here; nothing else should change.
local addonName, ns = ...
ns = ns or {}

local compat = {}
ns.compat = compat

-- WoW's Lua 5.1 has a global unpack; newer Lua moved it to table.unpack.
local unpack = unpack or table.unpack

local reported = {}

-- Logs a compatibility problem once per feature (not every call).
local function problem(feature, detail)
  if reported[feature] then return end
  reported[feature] = true
  if ns.logDiagnostic then ns.logDiagnostic("COMPAT", feature .. ": " .. tostring(detail)) end
end

local function secret(value)
  return ns.isSecret and ns.isSecret(value)
end

-- Calls fn(...) safely; returns its results, or nothing on failure.
local function try(feature, fn, ...)
  if type(fn) ~= "function" then
    problem(feature, "function missing")
    return nil
  end
  local results = { pcall(fn, ...) }
  if not results[1] then
    problem(feature, results[2])
    return nil
  end
  return unpack(results, 2)
end

local function exists(fn) return type(fn) == "function" end

-- ---------------------------------------------------------------------
-- Time
-- ---------------------------------------------------------------------

-- Server epoch seconds when available: the same clock for every player in
-- the group, so start/end times from different clients agree.
function compat.serverTime()
  local now = exists(GetServerTime) and try("serverTime", GetServerTime) or nil
  if type(now) == "number" and not secret(now) then return now end
  return time()
end

-- ---------------------------------------------------------------------
-- Instance
-- ---------------------------------------------------------------------

-- Current instance, or nil when not in one. `id` is the stable instance
-- (map) id; names are for display only.
function compat.instance()
  if not exists(GetInstanceInfo) then problem("instance", "GetInstanceInfo missing"); return nil end
  local name, instanceType, difficultyId, difficultyName, maxPlayers, _, _, instanceId = try("instance", GetInstanceInfo)
  if not name or secret(name) or secret(instanceId) then return nil end
  if instanceType == "none" or instanceType == nil then return nil end
  return {
    id = tonumber(instanceId),
    name = name,
    type = instanceType,          -- "party" = 5-man dungeon, "raid", "pvp", "arena", "scenario"
    difficultyId = tonumber(difficultyId) or 0,
    difficultyName = difficultyName or "",
    maxPlayers = tonumber(maxPlayers) or 0
  }
end

-- ---------------------------------------------------------------------
-- Group
-- ---------------------------------------------------------------------

-- A conservative observation. Unsupported, secret, disconnected or distant
-- members are unknown, never credited merely for being online. No coordinates.
function compat.dungeonPresence(unit)
  local instance = compat.instance()
  if not instance or instance.type ~= "party" then return false end
  if unit == "player" then return true end
  if not exists(UnitIsConnected) or not exists(UnitInRange) or not exists(UnitIsVisible) then return nil end
  local online = try("dungeonPresenceOnline", UnitIsConnected, unit)
  if secret(online) or online ~= true then return nil end
  local visible = try("dungeonPresenceVisible", UnitIsVisible, unit)
  local inRange, checked = try("dungeonPresenceRange", UnitInRange, unit)
  if secret(visible) or secret(inRange) or secret(checked) then return nil end
  if visible == true and checked == true and inRange == true then return true end
  return nil
end

-- Race file token (lower case) -> faction. The classic races, plus the later ones so a future client still resolves.
compat.raceFaction = { human = "ALLIANCE", dwarf = "ALLIANCE", nightelf = "ALLIANCE", gnome = "ALLIANCE", draenei = "ALLIANCE", worgen = "ALLIANCE",
  orc = "HORDE", scourge = "HORDE", undead = "HORDE", tauren = "HORDE", troll = "HORDE", bloodelf = "HORDE", goblin = "HORDE" }

local function unitInfo(unit)
  if not exists(UnitExists) or not UnitExists(unit) then return nil end
  ns.util.unitDisplayName(unit)
  local name = ns.util.unitKey(unit)
  if not name or secret(name) then return nil end
  local _, classFile = try("unitClass", UnitClass, unit)
  local guid = exists(UnitGUID) and try("unitGuid", UnitGUID, unit) or nil
  local role = exists(UnitGroupRolesAssigned) and try("groupRoles", UnitGroupRolesAssigned, unit) or nil
  local inGuild = exists(UnitIsInMyGuild) and try("inGuild", UnitIsInMyGuild, unit) or nil
  local level = exists(UnitLevel) and try("unitLevel", UnitLevel, unit) or nil
  if secret(level) or type(level) ~= "number" or level < 1 or level > 100 then level = nil end
  local online = not exists(UnitIsConnected) or try("online", UnitIsConnected, unit)
  -- (9.3) The guild this player belongs to, as the game reports it for the unit (nil when none or not
  -- known yet, for example out of range). A plain read, the same kind as the lines above.
  local guild = exists(GetGuildInfo) and try("unitGuild", GetGuildInfo, unit) or nil
  if secret(guild) or type(guild) ~= "string" or guild == "" or #guild > 80 then guild = nil end
  -- (9.3.6) A guildmate the client cannot read a guild for (out of range) is still in our own guild: use the guild's name as we know it.
  if not guild and inGuild and exists(GetGuildInfo) then
    local own = try("ownGuild", GetGuildInfo, "player")
    if not secret(own) and type(own) == "string" and own ~= "" and #own <= 80 then guild = own end
  end
  -- (9.3.6) The player's faction (Alliance or Horde), read out of combat only: UnitFactionGroup, else the race. Nil when unknown (neutral, out of range).
  local faction = nil
  if not (InCombatLockdown and InCombatLockdown()) then
    local group = exists(UnitFactionGroup) and try("unitFaction", UnitFactionGroup, unit) or nil
    if not secret(group) then
      if group == "Alliance" then faction = "ALLIANCE" elseif group == "Horde" then faction = "HORDE" end
    end
    if not faction and exists(UnitRace) then
      local _, raceFile = try("unitRace", UnitRace, unit)
      if not secret(raceFile) and type(raceFile) == "string" then faction = compat.raceFaction[string.lower(raceFile)] end
    end
  end
  return {
    unit = unit, level = level, guild = guild, faction = faction,
    name = ns.normalizeName(name),
    guid = (not secret(guid)) and guid or nil,
    id = (not secret(guid)) and ns.util.charId(guid) or nil,
    class = (not secret(classFile)) and classFile or nil,
    role = ns.util.dungeonRole(role),
    inGuild = inGuild and true or false,
    online = online and true or false
  }
end

-- You plus your party (or raid) members that exist right now.
function compat.groupMembers()
  local members = {}
  local me = unitInfo("player")
  if me then table.insert(members, me) end
  if exists(IsInRaid) and IsInRaid() then
    local count = exists(GetNumGroupMembers) and try("groupSize", GetNumGroupMembers) or 0
    for i = 1, count or 0 do
      local info = unitInfo("raid" .. i)
      if info and (not me or info.name ~= me.name) then table.insert(members, info) end
    end
  else
    for i = 1, 4 do
      local info = unitInfo("party" .. i)
      if info then table.insert(members, info) end
    end
  end
  return members
end

function compat.isLeader()
  return exists(UnitIsGroupLeader) and try("leader", UnitIsGroupLeader, "player") and true or false
end

function compat.inGroup()
  return exists(IsInGroup) and try("inGroup", IsInGroup) and true or false
end

-- ---------------------------------------------------------------------
-- The game's own damage meter (C_DamageMeter, 9.6.11)
-- ---------------------------------------------------------------------
-- WoW Forever runs on the 12.x client, so addons cannot read the combat log, but the built-in damage meter can be read:
-- its "overall" session lists every group member with a running total per stat. The game hides the values (secret) during
-- boss fights, so this is read out of combat only, and nothing is kept from a reading that holds a secret value. Pets and
-- guardians are credited to their owner when the party's pet units show who owns them.
-- Stat types: Enum.DamageMeterType's numbers in the 12.x client (damage 0, healing 2, interrupts 5, dispels 6, damage taken 7).
local METER_TYPE = { d = 0, h = 2, i = 5, x = 6, t = 7 }
-- (10.0) Avoidable damage taken (8) and deaths (9) exist in Forever's enum (13 Dec 2026 probe); `/guilded probe meter` shows whether the
-- game fills them (their summed total). (10.0.3) Avoidable damage is also read with each run (`a`, role grades G7), as an extra: a missing
-- or hidden avoidable list never stops the other numbers from being read.
local PROBE_ONLY = { a = { 8, "AvoidableDamageTaken" }, k = { 9, "Deaths" } }
local function meterType(key)
  if METER_TYPE[key] then return METER_TYPE[key] end
  local probe = PROBE_ONLY[key]
  if not probe then return nil end
  local enum = type(Enum) == "table" and type(Enum.DamageMeterType) == "table" and Enum.DamageMeterType[probe[2]]
  return type(enum) == "number" and enum or probe[1]
end
compat.meterStatKeys = { "d", "h", "t", "i", "x" }
-- (10.0.3) Read when the game lists them, skipped (reading.has[key] false) when not: avoidable damage taken.
compat.meterExtraKeys = { "a" }
compat.meterProbeKeys = { "d", "h", "t", "i", "x", "a", "k" }

function compat.meterAvailable()
  local api = C_DamageMeter
  if type(api) ~= "table" or not exists(api.GetCombatSessionFromType) then return false end
  if exists(api.IsDamageMeterAvailable) then
    local ok, available = pcall(api.IsDamageMeterAvailable)
    if not ok or secret(available) or available == false then return false end
  end
  return true
end

local function overallSession()
  return Enum and Enum.DamageMeterSessionType and Enum.DamageMeterSessionType.Overall or 0
end

local function meterSession(statType)
  local ok, session = pcall(C_DamageMeter.GetCombatSessionFromType, overallSession(), statType)
  if ok and type(session) == "table" then return session end
end

-- (10.0.3) The session's seconds and largest value. The Forever API reference (wowaddons.gg/forever-api, C_DamageMeter, read
-- 16 December 2026) names these fields durationSeconds and maxAmount; this file used to read duration and maxValue, which the
-- game never fills, so every run's meter seconds stayed 0 (no DPS/HPS line, no meter in carried records). Both spellings are
-- read, then C_DamageMeter.GetSessionDurationSeconds(Overall) when the session carries no seconds.
local function sessionSeconds(session)
  local value = session.durationSeconds
  if value == nil then value = session.duration end
  if value == nil and type(C_DamageMeter.GetSessionDurationSeconds) == "function" then
    local ok, seconds = pcall(C_DamageMeter.GetSessionDurationSeconds, overallSession())
    if ok then value = seconds end
  end
  return value
end
local function sessionMax(session)
  if session.maxAmount ~= nil then return session.maxAmount end
  return session.maxValue
end

-- Pet GUID -> owner GUID, from the units the client shows right now (player, party).
local function petOwners()
  local owners = {}
  local function note(petUnit, ownerUnit)
    if not (exists(UnitExists) and UnitExists(petUnit)) then return end
    local pet = exists(UnitGUID) and try("meterPetGuid", UnitGUID, petUnit) or nil
    local owner = exists(UnitGUID) and try("meterOwnerGuid", UnitGUID, ownerUnit) or nil
    if type(pet) == "string" and type(owner) == "string" and not secret(pet) and not secret(owner) then owners[pet] = owner end
  end
  note("pet", "player")
  for i = 1, 4 do note("party" .. i .. "pet", "party" .. i) end
  return owners
end

-- One reading: { sec = meter seconds, sources = { [guid or name] = { guid =, name =, d =, h =, t =, i =, x =, a = } }, has = { a = true } },
-- or nil when the meter is missing, the player is in combat, or any value of the five main stats is hidden. An extra stat
-- (compat.meterExtraKeys) whose list is missing or holds a hidden value is left out (has[key] stays false) and the rest is kept.
-- (10.4.0) Without a reading the second value says why: "off" (no meter in this client), "combat" or "hidden".
-- Names are normalized like the run's player keys.
function compat.readMeter()
  if not compat.meterAvailable() then return nil, "off" end
  if compat.inCombat() then return nil, "combat" end
  local owners = petOwners()
  local sources, sec, has = {}, nil, {}
  -- The list of one stat as { [id] = { guid, name, amount } }, or nil when the list is missing, or false when a value is hidden.
  local function collect(key)
    local session = meterSession(meterType(key))
    if not (session and type(session.combatSources) == "table") then return nil end
    local seconds = sessionSeconds(session)
    if secret(seconds) or secret(sessionMax(session)) then return false end
    if key == "d" then sec = tonumber(seconds) end
    local list = {}
    for _, source in ipairs(session.combatSources) do
      local amount, guid, name = source.totalAmount, source.sourceGUID, source.name
      if secret(amount) then return false end
      if secret(guid) then guid = nil end
      if secret(name) then name = nil end
      amount = tonumber(amount) or 0
      if type(guid) == "string" and owners[guid] then guid, name = owners[guid], nil end
      local id = (type(guid) == "string" and guid ~= "" and guid) or (type(name) == "string" and name ~= "" and ns.normalizeName(name)) or nil
      if id and amount > 0 then
        local entry = list[id]
        if entry then entry.amount = entry.amount + amount
        else list[id] = { guid = type(guid) == "string" and guid or nil, name = type(name) == "string" and ns.normalizeName(name) or nil, amount = amount } end
      end
    end
    return list
  end
  local function keep(key, list)
    for id, entry in pairs(list) do
      local row = sources[id]
      if not row then
        row = { guid = entry.guid, name = entry.name }
        sources[id] = row
      end
      row[key] = (row[key] or 0) + entry.amount
    end
  end
  for _, key in ipairs(compat.meterStatKeys) do
    local list = collect(key)
    if list == false then return nil, "hidden" end
    if list then keep(key, list) end
  end
  for _, key in ipairs(compat.meterExtraKeys) do
    local list = collect(key)
    if list then keep(key, list); has[key] = true end
  end
  return { sec = sec or 0, sources = sources, has = has }
end

-- What /guilded probe meter reports: shapes and counts only, never names or amounts.
function compat.probeMeter()
  local api = C_DamageMeter
  local result = { hasApi = type(api) == "table", available = compat.meterAvailable(), inCombat = compat.inCombat(),
    enumTypes = type(Enum) == "table" and type(Enum.DamageMeterType) == "table", stats = {} }
  if result.enumTypes then
    result.enum = {}
    for key, value in pairs(Enum.DamageMeterType) do if type(key) == "string" and type(value) == "number" and #key <= 40 then result.enum[key] = value end end
  end
  if not result.available then return result end
  for _, key in ipairs(compat.meterProbeKeys) do
    local session = meterSession(meterType(key))
    local entry = { type = meterType(key), session = session ~= nil }
    if session then
      entry.secret = secret(sessionSeconds(session)) or secret(sessionMax(session)) or false
      entry.sources = type(session.combatSources) == "table" and #session.combatSources or 0
      local first = type(session.combatSources) == "table" and session.combatSources[1] or nil
      if first then
        entry.hasGuid = type(first.sourceGUID) == "string" or secret(first.sourceGUID) or false
        entry.valueSecret = secret(first.totalAmount) or false
      end
      -- The party's summed total (a number, no names): 0 means the game keeps this type empty.
      if PROBE_ONLY[key] and type(session.combatSources) == "table" and not entry.secret then
        local total = 0
        for _, source in ipairs(session.combatSources) do
          if type(source) == "table" and type(source.totalAmount) == "number" and not secret(source.totalAmount) then total = total + source.totalAmount end
        end
        entry.total = total
      end
    end
    result.stats[key] = entry
  end
  return result
end

function compat.inCombat()
  if exists(InCombatLockdown) and try("combat", InCombatLockdown) then return true end
  return exists(UnitAffectingCombat) and try("combat", UnitAffectingCombat, "player") and true or false
end

-- A challenge ends when the client confirms all objectives, not on its last boss. Mythic+ is Retail only:
-- every other WoW version answers false, so its runs keep ending on their final boss.
function compat.challengeActive()
  if ns.util.gameEdition() ~= "retail" then return false end
  local active = C_ChallengeMode and exists(C_ChallengeMode.IsChallengeModeActive)
    and try("challenge", C_ChallengeMode.IsChallengeModeActive)
  return not secret(active) and active == true or false
end

local function challengeNumber(value, minimum, maximum)
  return not secret(value) and type(value) == "number" and value == math.floor(value)
    and value >= minimum and value <= maximum and value or nil
end

-- Capture the key before completion clears active data. Never substitute a player's
-- personal best for this attempt's result. The native timer includes death penalties.
function compat.challengeInfo()
  if ns.util.gameEdition() ~= "retail" or not C_ChallengeMode then return nil end
  local mapId = challengeNumber(try("challengeMap", C_ChallengeMode.GetActiveChallengeMapID), 1, 1000000)
  if not mapId then return nil end
  local level, affixes = try("challengeKey", C_ChallengeMode.GetActiveKeystoneInfo)
  level = challengeNumber(level, 1, 100)
  if not mapId or not level or secret(affixes) or type(affixes) ~= "table" then return nil end
  local _, _, limit = try("challengeLimit", C_ChallengeMode.GetMapUIInfo, mapId)
  limit = challengeNumber(limit, 1, 14400)
  if not limit then return nil end
  local ids = {}
  for _, value in ipairs(affixes) do
    local id = challengeNumber(value, 1, 1000000)
    if not id or #ids >= 10 then return nil end
    ids[#ids + 1] = id
  end
  table.sort(ids)
  for i = 2, #ids do if ids[i] == ids[i - 1] then return nil end end
  return { mapId = mapId, level = level, affixIds = ids, timeLimitSec = limit }
end

function compat.challengeCompletion(active)
  if ns.util.gameEdition() ~= "retail" or not C_ChallengeMode or not active then return nil end
  local info = try("challengeCompletion", C_ChallengeMode.GetChallengeCompletionInfo)
  if secret(info) or type(info) ~= "table" then return nil end
  local mapId = challengeNumber(info.mapChallengeModeID, 1, 1000000)
  local level = challengeNumber(info.level, 1, 100)
  local duration = challengeNumber(info.time, 1, 14400000)
  if not mapId or not level or not duration or mapId ~= active.mapId or level ~= active.level then return nil end
  for _, field in ipairs({ "onTime", "practiceRun", "isEligibleForScore" }) do
    if secret(info[field]) or type(info[field]) ~= "boolean" then return nil end
  end
  return { mapId = mapId, level = level, durationMs = duration, timeLimitSec = active.timeLimitSec,
    affixIds = active.affixIds, onTime = info.onTime, practiceRun = info.practiceRun,
    eligibleForScore = info.isEligibleForScore }
end

-- ---------------------------------------------------------------------
-- Encounter Journal: which bosses a dungeon has, so the last one can end
-- the run automatically. Optional: without it, runs end by button.
-- ---------------------------------------------------------------------

local bossCache = {}

-- Forever dungeons may not be exposed through the Encounter Journal.
-- IDs confirmed in the owner's saved runs: Hall of Thanes (13 Oct 2026)
-- and Deadmines / Edwin VanCleef (14 Oct 2026).
-- Numeric identities work independently of the client's locale.
local finalBossFallbacks = {
  [36] = 2747,
  [389] = 2735,  -- Bazzalan, seen in the owner's Ragefire Chasm run of 5 Nov 2026
  [3065] = 3496,
  [2970] = 3479,  -- Min'loth the Serpent, last in both full clears of the Drowned City (10-14 Nov 2026)
  [3039] = 3451, -- Overseer Mugg, last boss in every complete Krol'dok Stronghold run (19 Nov 2026)
  [2994] = 3409, -- Blazeroar, last boss of the Alcaz Prison run (19 Nov 2026)
  -- From the client's own DungeonEncounter table (build 1.60.1.71346, data/dungeons/encounters.csv, 11 Dec 2026): the last boss of
  -- each dungeon, so a run ends on the id in any client language. Several ids: the same boss under each difficulty the client lists;
  -- a wing map lists the last boss of every wing (the same bosses as foreverFinalBossNames below).
  [33] = 2755, [34] = 2760, [43] = 592, [47] = 2778, [48] = { 2910, 2767 }, [70] = 554, [90] = 2772, [129] = 2785,
  [2959] = 3303, [2998] = 3482, [2999] = 3354,
  [209] = 600, [349] = 429, [109] = { 3584, 493 }, [230] = 2790, [289] = 2801,
  [189] = { 2779, 447, 448, 450 }, -- Scarlet Monastery: Thalnos, Doan, Herod, Whitemane (by id too, for clients in other languages)
  [229] = { 275, 3069 }, [429] = { 346, 361, 368 }, [329] = { 478, 484 },
  [2974] = 3334, -- Blackmaw Hold: Varrox Bleakhoof (the game's "Kill Varrox Bleakhoof" achievement)
  [3001] = 3502  -- Shaper's Terrace: Nanaya ("Kill Nanaya")
}

-- Forever reports its own encounter ids (Ragefire Chasm 2732-2735, not the Classic Era
-- 6xx/29xx ids in the sourced catalog), and the ids of most dungeons are not confirmed yet.
-- A successful final-boss kill is therefore also recognised by NAME inside the matching
-- instance (English and French, case-insensitive); the instance id comes from the client.
-- The first run that goes unrecognised is kept in full (see Dungeon.lua recovery) and can
-- be completed afterwards once its id or name is added here.
local foreverFinalBossNames = {
  [389] = { "Bazzalan" },
  [43]  = { "Mutanus the Devourer", "Mutanus le D\195\169voreur" },
  [36]  = { "Edwin VanCleef" },
  [33]  = { "Archmage Arugal", "Archimage Arugal" },
  [34]  = { "Bazil Thredd" },
  [48]  = { "Aku'mai" },
  [129] = { "Amnennar the Coldbringer", "Amnennar le Porte-Froid" },
  [90]  = { "Mekgineer Thermaplugg", "M\195\169kgin\195\169er Thermaplugg" },
  [47]  = { "Charlga Razorflank" },
  [70]  = { "Archaedas" },
  [3065] = { "Durgen Dirgehammer" },
  [2970] = { "Min'loth the Serpent" },
  [3039] = { "Overseer Mugg" },
  [2994] = { "Blazeroar" },
  -- Forever-only dungeons, from the community guides of 7 Nov 2026 (no saved run yet; English
  -- names only until a French client reports them). Ruins of Lordaeron's secret boss Viktor
  -- the Vile and Dalaran's Lyn the Ignored are optional, so they do not end the run.
  [2999] = { "Rath'mael" },
  [2998] = { "Relic Guardian" },
  [2959] = { "Shade of the Archmage" },
  -- Level 45-60 dungeons of Season 2 (map ids are the Classic ones). Wing maps list the last boss of each wing: the run ends at
  -- the first of them (the bot tells the wings apart by the same names, dungeon-rating.ts ROUTE_WINGS).
  -- French names from the Wowhead FR NPC pages (classic/fr/npc=...), accents as \ddd escapes.
  [209] = { "Chief Ukorz Sandscalp", "Chef Ukorz Scalpessable" },
  [349] = { "Princess Theradras", "Princesse Theradras" },
  [109] = { "Shade of Eranikus", "Ombre d'Eranikus" },
  [230] = { "Emperor Dagran Thaurissan", "Empereur Dagran Thaurissan" },
  [289] = { "Darkmaster Gandling", "Sombre Ma\195\174tre Gandling" },
  [229] = { "Overlord Wyrmthalak", "General Drakkisath", "Seigneur Wyrmthalak", "G\195\169n\195\169ral Drakkisath" },
  [429] = { "Alzzin the Wildshaper", "Prince Tortheldrin", "King Gordok", "Alzzin le Modeleur", "Roi Gordok" },
  [329] = { "Balnazzar", "Baron Rivendare" },
  -- Forever's level 55-60 dungeons (11 Dec 2026, from the client tables; English names until a French client reports them).
  [2974] = { "Varrox Bleakhoof" },
  [3001] = { "Nanaya" }
}

local function lowerName(value)
  if type(value) ~= "string" or secret(value) then return nil end
  return (string.lower(value):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function foreverFinalName(instanceId, name)
  local wanted, aliases = lowerName(name), foreverFinalBossNames[instanceId]
  if not wanted or not aliases then return false end
  for _, alias in ipairs(aliases) do
    if lowerName(alias) == wanted then return true end
  end
  return false
end

-- Diagnostic for /guilded dungeon check and run recovery.
function compat.isForeverFinalBossName(instanceId, name) return foreverFinalName(instanceId, name) end

-- (9.1.7) True when this client already knows which boss ends the instance (by name or id), so a run
-- that stops earlier is simply unfinished, not an unknown dungeon.
function compat.dungeonFinalKnown(instanceId)
  if type(instanceId) ~= "number" then return false end
  return (foreverFinalBossNames[instanceId] ~= nil) or (finalBossFallbacks[instanceId] ~= nil)
end

function compat.isDungeonFinalBoss(instanceId, encounterId, name, difficultyId)
  if ns.dungeonRoutes and not secret(encounterId) and not secret(difficultyId)
    and ns.dungeonRoutes.sourceFinal(instanceId, difficultyId, tonumber(encounterId)) then return true end
  if ns.dungeonRoutes and not secret(encounterId) and not secret(name) and not secret(difficultyId)
    and ns.dungeonRoutes.matchesFinal(ns.dungeonRoutes.verified, instanceId, difficultyId, tonumber(encounterId), name) then return true end
  -- Scarlet wings share map 189. English/French event names identify their endpoints
  -- (the same names the bot uses to tell the wings apart); unknown names still use the
  -- native journal when available.
  if (ns.util.isForever() or ns.util.gameEdition() == "classic-era" or ns.util.gameEdition() == "classic-tbc") and instanceId == 189 and not secret(name) and type(name) == "string" then
    local bosses = { ["Bloodmage Thalnos"]=true, ["Mage de sang Thalnos"]=true,
      ["Arcanist Doan"]=true, ["Arcaniste Doan"]=true, ["Herod"]=true, ["H\195\169rode"]=true,
      ["High Inquisitor Whitemane"]=true, ["Grande Inquisitrice Blanchet\195\170te"]=true }
    if bosses[name] then return true end
  end
  if ns.util.isForever() and foreverFinalName(instanceId, name) then return true end
  local boss = ns.util.isForever() and finalBossFallbacks[instanceId] or nil
  if not boss then return false end
  if secret(encounterId) then return false end
  local id = tonumber(encounterId)
  if type(boss) == "table" then
    for _, known in ipairs(boss) do if known == id then return true end end
    return false
  end
  return id == boss
end

-- List of { id = dungeonEncounterId, name } for the current instance, in
-- journal order, or nil if the journal isn't available. Not called in
-- combat (the journal is shared with Blizzard's UI).
function compat.dungeonBosses(instanceId)
  if instanceId and bossCache[instanceId] then return bossCache[instanceId] end
  if compat.inCombat() then return nil end
  if not (exists(EJ_GetInstanceForMap) and exists(EJ_GetEncounterInfoByIndex) and C_Map and exists(C_Map.GetBestMapForUnit)) then
    problem("encounterJournal", "journal API missing")
    return nil
  end
  local mapId = try("encounterJournal", C_Map.GetBestMapForUnit, "player")
  local journalInstance = mapId and try("encounterJournal", EJ_GetInstanceForMap, mapId)
  if not journalInstance or journalInstance == 0 then return nil end
  local bosses = {}
  for index = 1, 40 do
    local name, _, _, _, _, _, dungeonEncounterId = try("encounterJournal", EJ_GetEncounterInfoByIndex, index, journalInstance)
    if not name then break end
    if not secret(name) and tonumber(dungeonEncounterId) then
      table.insert(bosses, { id = tonumber(dungeonEncounterId), name = name })
    end
  end
  if #bosses == 0 then return nil end
  if instanceId then bossCache[instanceId] = bosses end
  return bosses
end

-- ---------------------------------------------------------------------
-- Misc
-- ---------------------------------------------------------------------

function compat.addonVersion()
  if C_AddOns and exists(C_AddOns.GetAddOnMetadata) then return try("version", C_AddOns.GetAddOnMetadata, addonName, "Version") or "0" end
  if exists(GetAddOnMetadata) then return try("version", GetAddOnMetadata, addonName, "Version") or "0" end
  return "0"
end

function compat.interfaceVersion()
  if not exists(GetBuildInfo) then return nil end
  local _, _, _, interface = try("buildInfo", GetBuildInfo)
  return interface
end

-- Registers an event if the client knows it; returns true on success.
function compat.registerEvent(frame, event, optional)
  local ok = pcall(frame.RegisterEvent, frame, event)
  if not ok and not optional then problem("event:" .. event, "event not available") end
  return ok
end

-- Who this character is, tolerant of how the client names things. Other
-- Forever addons report that Forever has no real realms and that names can
-- carry a hyphen, so nothing here assumes a realm exists. Returns the raw
-- values too, so /guilded diag can show exactly what this client says.
function compat.identity()
  local name = exists(UnitName) and try("identity.name", UnitName, "player") or nil
  local realmName = exists(GetRealmName) and try("identity.realm", GetRealmName) or nil
  local normalized = exists(GetNormalizedRealmName) and try("identity.normalized", GetNormalizedRealmName) or nil
  local unitRealm
  if exists(UnitName) then
    local ok, _, r = pcall(UnitName, "player")
    if ok then unitRealm = r end
  end
  local full = exists(GetUnitName) and try("identity.full", GetUnitName, "player", true) or nil
  local function text(value)
    if type(value) == "string" and not secret(value) and value ~= "" then return value end
    return nil
  end
  local realm = ns.util.isForever() and (text(realmName) or text(normalized) or "")
    or (text(normalized) or text(realmName) or text(unitRealm) or "")
  return {
    name = text(name) or "Unknown",
    realm = realm,
    hasRealm = realm ~= "",
    raw = { realmName = text(realmName), normalizedRealm = text(normalized), unitNameRealm = text(unitRealm), fullName = text(full) }
  }
end

-- What the dungeon system can and can't do on this client.
function compat.features()
  return {
    instanceInfo = exists(GetInstanceInfo),
    serverTime = exists(GetServerTime),
    groupRoles = exists(UnitGroupRolesAssigned),
    guids = exists(UnitGUID),
    guildCheck = exists(UnitIsInMyGuild),
    encounterJournal = exists(EJ_GetInstanceForMap) and exists(EJ_GetEncounterInfoByIndex) and C_Map ~= nil and exists(C_Map.GetBestMapForUnit),
    addonMessages = (C_ChatInfo ~= nil and exists(C_ChatInfo.SendAddonMessage)) or exists(SendAddonMessage)
  }
end
