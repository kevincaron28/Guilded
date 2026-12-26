-- Hardcore death cards (10.1, ROADMAP S13). On a WoW Forever Hardcore realm this records, for the player's own characters only:
--   - that the character is a Hardcore character (name, realm, class, level, when first and last seen here);
--   - its time played, read only when the game reports it anyway (TIME_PLAYED_MSG, after /played): never asked for, so no chat spam;
--     between two reports the addon counts the time it sees itself (`seen`), so hc.alive() never falls behind for long;
--   - its death: when, at which level, in which zone, and what killed it (the game's own death recap, read once like WorldPvP.lua does).
-- The companion uploads it (db.hardcore, companion exportHardcore) and the bot posts a death card in Discord, keeps the guild
-- graveyard and the longest-alive board (src/services/hardcore.ts). Graveyard.lua shares the same facts with guildmates' addons and
-- shows them on the window's Hardcore page. Nothing is said in chat.
--
-- ON by default (ROADMAP rule 5) with a member off switch: /guilded hardcore off stops recording and the companion sends nothing
-- (db.hardcore.off); officers turn the Discord side off with /bg hardcore. The module itself can be turned off like any other.
--
--   /guilded hardcore            status
--   /guilded hardcore on | off   share my Hardcore characters' deaths and time alive with the guild (its Hardcore page and its Discord)
local _, ns = ...
local hc = {}
ns.hardcore = hc

local MAX_CHARS = 40
local RECAP_MAX_AGE = 120 -- seconds: an older death recap is not this death's

local function L(text) return ns.L and ns.L(text) or text end
local function active() return not ns.moduleActive or ns.moduleActive("hardcore") end
local function epoch() local ok, v = pcall(GetServerTime); return ok and tonumber(v) or time() end
local function safe(fn, ...)
  if type(fn) ~= "function" then return nil end
  local ok, value = pcall(fn, ...)
  if not ok or (ns.isSecret and ns.isSecret(value)) then return nil end
  return value
end
local function text(value, max)
  if type(value) ~= "string" or (ns.isSecret and ns.isSecret(value)) or value == "" then return nil end
  return string.sub(value, 1, max or 60)
end

local function clock()
  local ok, v = pcall(GetTime)
  return ok and type(v) == "number" and v or nil
end

-- Where the character is. Dungeons and raids keep their English name in every client language, like everywhere else in Guilded.
function hc.place()
  local inside, info = safe(IsInInstance), nil
  if inside == true and GetInstanceInfo then
    info = { pcall(GetInstanceInfo) }
    local id = info[1] and not (ns.isSecret and ns.isSecret(info[9])) and tonumber(info[9]) or nil
    local raid = id and ns.raidProgress and ns.raidProgress.KNOWN and ns.raidProgress.KNOWN[id]
    if raid then return raid.name end
    for _, dungeon in ipairs(id and ns.scores and ns.scores.DUNGEONS or {}) do
      if dungeon.id == id then return dungeon.name end
    end
  end
  return text(safe(GetRealZoneText), 60) or text(safe(GetZoneText), 60)
end

-- A Forever or Classic Era character on a Hardcore realm. Missing or secret Hardcore information is unknown, never assumed Hardcore.
local HARDCORE_EDITIONS = { forever = true, ["classic-era"] = true }
function hc.isHardcore()
  if not (ns.util and ns.util.gameEdition and HARDCORE_EDITIONS[ns.util.gameEdition()]) then return false end
  return safe(C_GameRules and C_GameRules.IsHardcoreActive) == true
end

local function root()
  local d = ns.getDb and ns.getDb()
  if not d then return nil end
  d.hardcore = type(d.hardcore) == "table" and d.hardcore or {}
  d.hardcore.chars = type(d.hardcore.chars) == "table" and d.hardcore.chars or {}
  return d.hardcore
end

-- Sharing is on unless the member turned it off.
function hc.sharing()
  local r = root()
  return r ~= nil and r.off ~= true
end

local function count(chars)
  local n, oldestKey, oldestAt = 0, nil, nil
  for key, entry in pairs(chars) do
    n = n + 1
    local at = type(entry) == "table" and tonumber(entry.last) or 0
    if not oldestAt or at < oldestAt then oldestKey, oldestAt = key, at end
  end
  return n, oldestKey
end

-- Adds the time since the last look to what the addon has seen of this character (while it lives, this session only).
local lastTick
local function tick(c)
  local t = clock()
  if not t then return end
  if lastTick and t > lastTick and not c.died then c.seen = (tonumber(c.seen) or 0) + (t - lastTick) end
  lastTick = t
end

-- How long a character has lived, in seconds of play, and whether that is exact: the game's own /played plus what the addon saw
-- since. Without any /played it is only the time seen with Guilded running, so at least that long. nil when nothing is known.
function hc.alive(c)
  if type(c) ~= "table" then return nil end
  local seen, played = tonumber(c.seen) or 0, tonumber(c.played)
  if played then return math.floor(played + math.max(0, seen - (tonumber(c.playedSeen) or seen))), true end
  if seen >= 1 then return math.floor(seen), false end
  return nil
end

-- Tells the graveyard (Graveyard.lua) that this character's record changed.
local function tell(c, what)
  if ns.graveyard then pcall(ns.graveyard.own, c, what) end
end

-- This character's record, made the first time it is seen on a Hardcore realm. Returns nil when not recording.
function hc.current(create)
  if not active() or not hc.isHardcore() or not hc.sharing() then return nil end
  local r = root()
  local name = text(safe(UnitName, "player"), 40)
  if not r or not name then return nil end
  local realm = text(safe(GetRealmName), 60) or ""
  local key = name .. "-" .. realm
  local c = r.chars[key]
  if type(c) ~= "table" then
    if not create then return nil end
    local n, oldest = count(r.chars)
    if n >= MAX_CHARS and oldest then r.chars[oldest] = nil end
    c = { first = epoch() }
    r.chars[key] = c
  end
  c.name, c.realm = name, realm
  local okClass, _, classFile = pcall(UnitClass or error, "player")
  if okClass and type(classFile) == "string" and not (ns.isSecret and ns.isSecret(classFile)) then c.class = string.sub(classFile, 1, 20) end
  local level = tonumber(safe(UnitLevel, "player"))
  if level and level >= 1 and level <= 80 and not c.died then c.level = math.floor(level) end
  c.last = epoch()
  tick(c)
  return c
end

-- The game's own death recap: the killing blow's source (a creature, or a player), or nil. Read once per recap.
local usedRecap
function hc.recapKiller()
  local recap = C_DeathRecap
  if not (recap and recap.GetRecapLink and recap.GetRecapEvents) then return nil end
  local link = safe(recap.GetRecapLink)
  if type(link) ~= "string" then return nil end
  local id = tonumber(link:match("death:(%d+)"))
  if not id or id == usedRecap then return nil end
  local events = safe(recap.GetRecapEvents, id)
  local blow = type(events) == "table" and events[1] or nil
  if type(blow) ~= "table" or blow.hideCaster == true then return nil end
  local stamp = tonumber(blow.timestamp)
  if stamp and stamp > 1e9 and math.abs(epoch() - stamp) > RECAP_MAX_AGE then return nil end
  usedRecap = id
  local name = text(blow.sourceName, 60)
  local guid = blow.sourceGUID
  if name and type(guid) == "string" and not (ns.isSecret and ns.isSecret(guid)) and guid:find("^Player%-") then
    name = name:match("^([^%-]+)") or name -- a player's realm is left out
  end
  return name
end

-- This Hardcore character died: recorded once, with the level, the zone and (when the recap tells) the killer.
-- `late` marks a death found at login (the character was already a ghost), so the time is when it was noticed.
function hc.noteDeath(late)
  local c = hc.current(false)
  if not c or c.died then return false end
  c.died = epoch()
  c.dlevel = tonumber(c.level) or tonumber(safe(UnitLevel, "player"))
  c.zone = hc.place()
  if late then c.late = true end
  if not late then
    local function tryRecap()
      if c.killer then return end
      local ok, name = pcall(hc.recapKiller)
      if ok and name then c.killer = name end
    end
    if C_Timer and C_Timer.After then
      C_Timer.After(0.5, tryRecap)
      C_Timer.After(2, function() tryRecap(); tell(c, "died") end)
    else
      tryRecap()
      tell(c, "died")
    end
  else
    tell(c, "died")
  end
  return true
end

-- Time played, only when the game reports it anyway (after /played).
function hc.notePlayed(total)
  local seconds = tonumber(total)
  if not seconds or seconds < 0 or seconds > 1e9 then return false end
  local c = hc.current(true)
  if not c or c.died then return false end
  c.played, c.playedAt, c.playedSeen = math.floor(seconds), epoch(), tonumber(c.seen) or 0
  tell(c, "played")
  return true
end

-- A new character with a fallen one's name (deleted and made again): alive, and below the level the old one died at (or a
-- level 1 without experience). The old record moves aside so its death stays and the new life starts a record of its own.
local function reborn()
  local r, c = root(), hc.current(false)
  if not r or not c or not c.died or safe(UnitIsDeadOrGhost, "player") ~= false then return end
  local level, fell = tonumber(safe(UnitLevel, "player")), tonumber(c.dlevel)
  if not level or not fell or not (level < fell or (level == 1 and safe(UnitXP, "player") == 0)) then return end
  for key, entry in pairs(r.chars) do
    if entry == c then
      r.chars[key] = nil
      r.chars[key .. "#" .. c.died] = c
      return
    end
  end
end

-- At login: a Hardcore character seen alive before and now a ghost died while the addon was not watching.
function hc.login()
  lastTick = nil
  reborn()
  local known = hc.current(false)
  local c = known or hc.current(true)
  if not c then return false end
  if known and not c.died and safe(UnitIsDeadOrGhost, "player") == true then return hc.noteDeath(true) end
  return true
end

-- ---------------------------------------------------------------------
-- Command
-- ---------------------------------------------------------------------

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["hardcore"] = function(args)
  local what = args and args[1] and string.lower(args[1])
  local r = root()
  if r and (what == "on" or what == "off") then
    r.off = what == "off" or nil
    if what == "on" then tell(hc.current(true), "on") elseif ns.graveyard then pcall(ns.graveyard.optOut) end
  end
  ns.message(string.format(L("Hardcore death cards for your characters: %s."), hc.sharing() and L("on") or L("off")))
  if not hc.isHardcore() then ns.message(L("This character is not on a Hardcore realm.")) end
  ns.message(L("/guilded hardcore on|off - share your Hardcore characters' deaths and time alive with your guild, in game (/guilded graveyard) and in its Discord; type /played to update your time alive"))
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded hardcore - Hardcore death cards in Discord; on|off")

-- ---------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------

if CreateFrame then
  local frame = CreateFrame("Frame")
  for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_DEAD", "PLAYER_LEVEL_UP", "TIME_PLAYED_MSG", "PLAYER_LOGOUT" }) do
    pcall(frame.RegisterEvent, frame, event)
  end
  frame:SetScript("OnEvent", function(_, event, a1)
    local ok, err = pcall(function()
      if event == "PLAYER_LOGIN" then hc.login()
      elseif event == "PLAYER_DEAD" then hc.noteDeath(false)
      elseif event == "PLAYER_LEVEL_UP" then
        local c = hc.current(true)
        -- UnitLevel can still say the old level here; the event names the new one.
        if c and not c.died and tonumber(a1) and tonumber(a1) > (c.level or 0) and tonumber(a1) <= 80 then c.level = tonumber(a1) end
        tell(c, "level")
      elseif event == "PLAYER_LOGOUT" then hc.current(false)
      elseif event == "TIME_PLAYED_MSG" then hc.notePlayed(a1) end
    end)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "hardcore: " .. tostring(err)) end
  end)
end
