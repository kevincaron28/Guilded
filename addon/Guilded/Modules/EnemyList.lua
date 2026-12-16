-- The guild's enemy list in game (ROADMAP E3, 10.1).
--
--   /guilded enemies               the list (names and officers' notes)
--   /guilded enemies alert on|off  a quiet chat line when a listed enemy is seen nearby (default on)
--   /guilded enemies sound on|off  a soft sound with that line (default off)
--
-- Officers keep the list in Discord (/bg enemy); the companion writes it into Standings.lua as GuildedEnemies
-- ({ updatedAt, list = { { n = name, note = text }, ... } }), and only for the guild's own members. Nothing is sent from here.
-- A listed name is marked three ways, never in an instance, a battleground or a duel:
--   tooltip   "On the guild's enemy list" (and the officer's note) under an enemy player's name, out of combat only
--   banner    a guildmate's call for help names the listed attackers (CallForHelp.lua asks module.listedOf)
--   nearby    one chat line per name every 10 minutes when a listed enemy shows on the target, mouseover or a nameplate
-- The combat log is not read. Names are compared without case and without a realm.
local _, ns = ...
ns = ns or {}

local NEARBY_REPEAT_SECONDS = 600
local NOTE_MAX = 60

local module = {}
ns.enemyList = module

local lastNearby = {}   -- key -> when the nearby line was last shown (session only)

local function L(text) return ns.L and ns.L(text) or text end
local function secret(value) return ns.isSecret and ns.isSecret(value) end
local function now()
  local ok, value = pcall(GetTime)
  if ok and type(value) == "number" then return value end
  return time()
end
local function settings()
  local s = ns.getSettings and ns.getSettings()
  return s or {}
end
local function active() return not ns.moduleActive or ns.moduleActive("worldpvp") end

-- "Gank Heavyhand-Realm " -> "gank heavyhand"; nil for anything that is not a readable name.
function module.key(name)
  if type(name) ~= "string" or secret(name) then return nil end
  name = name:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("%-.*$", ""):gsub("^%s+", ""):gsub("%s+$", "")
  if name == "" then return nil end
  return string.lower(name)
end

-- The list as the companion wrote it: key -> { name, note }. Rebuilt when the file's stamp changes.
local cache, cacheStamp
function module.entries()
  local data = GuildedEnemies
  if type(data) ~= "table" or type(data.list) ~= "table" then cache, cacheStamp = {}, nil; return cache end
  local stamp = tostring(data.updatedAt or "") .. "#" .. tostring(#data.list)
  if cache and cacheStamp == stamp then return cache end
  cache, cacheStamp = {}, stamp
  for _, row in ipairs(data.list) do
    local key = type(row) == "table" and module.key(row.n)
    if key then
      local note = type(row.note) == "string" and row.note:gsub("[|%c]", ""):sub(1, NOTE_MAX) or nil
      cache[key] = { name = row.n:gsub("[|%c]", ""), note = note ~= "" and note or nil }
    end
  end
  return cache
end

function module.isListed(name)
  local key = module.key(name)
  return key ~= nil and module.entries()[key] ~= nil
end

function module.count()
  local n = 0
  for _ in pairs(module.entries()) do n = n + 1 end
  return n
end

-- The listed names among a call's attackers ({ { name = ... }, ... }), in their order.
function module.listedOf(attackers)
  local out = {}
  for _, a in ipairs(type(attackers) == "table" and attackers or {}) do
    if type(a) == "table" and module.isListed(a.name) then out[#out + 1] = a.name end
  end
  return out
end

function module.alert() return settings().enemyAlert ~= false end
function module.sound() return settings().enemySound == true end

local function inInstance()
  if not IsInInstance then return false end
  local ok, inside = pcall(IsInInstance)
  return ok and inside == true
end

-- An enemy player on this unit (never a guildmate, a party or raid member or a friend). Nil otherwise.
local function enemyName(unit)
  if not (UnitExists and UnitExists(unit) and UnitIsPlayer and UnitIsPlayer(unit)) then return nil end
  if UnitCanAttack and not UnitCanAttack("player", unit) then return nil end
  local ok, name = pcall(UnitName, unit)
  if not ok or type(name) ~= "string" or secret(name) then return nil end
  if ns.isGuildMember and ns.isGuildMember(name) then return nil end
  return name
end

-- Streamer mode (Modules/StreamerMode.lua) keeps the list's names and notes off the screen.
local function streamerHides() return ns.streamer ~= nil and ns.streamer.hides ~= nil and ns.streamer.hides("enemies") end

-- A listed enemy is on this unit: one chat line (and the sound when chosen), at most once per name every 10 minutes.
-- Returns true when the line was shown.
function module.observe(unit)
  if not active() or not module.alert() or inInstance() then return false end
  local name = enemyName(unit)
  local key = name and module.key(name)
  local entry = key and module.entries()[key]
  if not entry then return false end
  local t = now()
  if lastNearby[key] and t - lastNearby[key] < NEARBY_REPEAT_SECONDS then return false end
  lastNearby[key] = t
  local line = string.format(L("Guilded: %s from the guild's enemy list is nearby."), entry.name)
  if entry.note and not streamerHides() then line = line .. " (" .. entry.note .. ")" end
  if ns.message then ns.message(line) end
  if module.sound() and PlaySound then pcall(PlaySound, (SOUNDKIT and SOUNDKIT.RAID_WARNING) or 8959) end
  return true
end

-- Tooltip line under an enemy player's name. Out of combat only: a unit tooltip in combat holds secret values.
local RED_R, RED_G, RED_B = 1, 0.35, 0.3
local function decorateUnit(tooltip)
  if not active() or not tooltip or not tooltip.GetUnit then return false end
  if ns.util and ns.util.inCombat and ns.util.inCombat() then return false end
  if GameTooltip and tooltip ~= GameTooltip then return false end
  local ok, _, unit = pcall(tooltip.GetUnit, tooltip)
  if not ok or not unit or secret(unit) then return false end
  local name = enemyName(unit)
  local entry = name and module.entries()[module.key(name)]
  if not entry then return false end
  tooltip:AddLine(L("On the guild's enemy list") .. ((entry.note and not streamerHides()) and (": " .. entry.note) or ""), RED_R, RED_G, RED_B)
  ns.lastTooltipAt = GetTime and GetTime() or nil
  return true
end
module.decorateUnit = decorateUnit

local function hookTooltips()
  if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType and Enum.TooltipDataType.Unit then
    TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Unit, function(tooltip) pcall(decorateUnit, tooltip) end)
  elseif GameTooltip and GameTooltip.HookScript then
    pcall(GameTooltip.HookScript, GameTooltip, "OnTooltipSetUnit", function(tooltip) pcall(decorateUnit, tooltip) end)
  end
end

-- ---------------------------------------------------------------------
-- Command
-- ---------------------------------------------------------------------

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["enemies"] = function(args)
  local what, value = args and args[1] and string.lower(args[1]), args and args[2] and string.lower(args[2])
  local s = ns.getSettings and ns.getSettings()
  if (what == "alert" or what == "sound") and s and (value == "on" or value == "off") then
    if what == "alert" then s.enemyAlert = value == "on" else s.enemySound = value == "on" end
    local label = what == "alert" and L("Enemy list nearby line: %s.") or L("Enemy list sound: %s.")
    ns.message(string.format(label, value == "on" and L("on") or L("off")))
    return
  end
  local names = {}
  for _, entry in pairs(module.entries()) do names[#names + 1] = entry end
  table.sort(names, function(a, b) return a.name < b.name end)
  if #names == 0 then
    ns.message(L("The guild's enemy list is empty, or the companion has not brought it yet. Officers keep it in Discord with /bg enemy."))
  elseif streamerHides() then
    -- The list is for the guild's members only (ROADMAP E6): on stream, only how many names it holds.
    ns.message(string.format(L("The guild's enemy list has %d name(s). Streamer mode hides them: /guilded streamer off to see them."), #names))
  else
    ns.message(string.format(L("The guild's enemy list (%d):"), #names))
    for i, entry in ipairs(names) do
      if i > 40 then ns.message(string.format(L("... and %d more"), #names - 40)); break end
      ns.message("  " .. entry.name .. (entry.note and (" - " .. entry.note) or ""))
    end
  end
  ns.message(L("/guilded enemies alert on|off - a chat line when a listed enemy is nearby; /guilded enemies sound on|off - with a sound"))
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded enemies - the guild's enemy list, kept by officers in Discord; alert on|off, sound on|off")

-- ---------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------

if CreateFrame then
  local frame = CreateFrame("Frame")
  for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_TARGET_CHANGED", "UPDATE_MOUSEOVER_UNIT", "NAME_PLATE_UNIT_ADDED" }) do
    pcall(frame.RegisterEvent, frame, event)
  end
  frame:SetScript("OnEvent", function(_, event, unit)
    local ok, err = pcall(function()
      if event == "PLAYER_LOGIN" then hookTooltips()
      elseif event == "PLAYER_TARGET_CHANGED" then module.observe("target")
      elseif event == "UPDATE_MOUSEOVER_UNIT" then module.observe("mouseover")
      elseif event == "NAME_PLATE_UNIT_ADDED" and type(unit) == "string" and not secret(unit) then module.observe(unit) end
    end)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "enemy list: " .. tostring(err)) end
  end)
end
