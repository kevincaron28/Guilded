-- Soft-reserve roll-offs stay in Guilded; party games live in GuildedGames.
-- Every roll ends: when everybody rolled, or when its time is up (30 seconds unless the officer picks another time). Who did not
-- roll by then is out, so one player who is away never holds up the item.
local _, ns = ...
local roll = {}
ns.lootRoll = roll
GuildedLootRollActive = function() return roll.session ~= nil end
local function L(t) return ns.L and ns.L(t) or t end
-- The lines that end a roll come from a timer, not a click: they go out as result lines (Util.lua), never dropped for an older line.
local function announce(text)
  ns.message(text)
  local channel = ns.util.groupChannel()
  if channel then
    if ns.comm and ns.comm.chat then ns.comm.chat("[Guilded] " .. text:sub(1, 240), channel, nil, { result = true }); return end
    local send = C_ChatInfo and C_ChatInfo.SendChatMessage or SendChatMessage
    if send then pcall(send, "[Guilded] " .. text:sub(1, 240), channel) end
  end
end
-- The time for a roll, chosen by the officer who runs it.
roll.TIMES = { 15, 20, 30, 45, 60 }
local DEFAULT_SECONDS, REMIND_SECONDS = 30, 10
function roll.seconds()
  local s = ns.getSettings and ns.getSettings()
  local value = s and tonumber(s.lootRollSeconds)
  return value and math.max(10, math.min(120, math.floor(value))) or DEFAULT_SECONDS
end
function roll.setSeconds(value)
  local s = ns.getSettings and ns.getSettings()
  value = tonumber(value)
  if not s or not value or value < 10 or value > 120 then return false end
  value = math.floor(value)
  s.lootRollSeconds = value ~= DEFAULT_SECONDS and value or nil
  return true
end
local function clock() return GetTime and GetTime() or time() end
-- Seconds left of the running roll, or nil.
function roll.left()
  local s = roll.session
  return s and s.endsAt and math.max(0, math.ceil(s.endsAt - clock())) or nil
end
local function missing(s)
  local names = {}
  for name in pairs(s.players) do if not s.values[name] then names[#names + 1] = name end end
  table.sort(names)
  return names
end

local finish
-- Each round (the first roll, then every tie) has its own time.
local function startClock(s)
  s.round = (s.round or 0) + 1
  s.endsAt = clock() + s.seconds
  if not (C_Timer and C_Timer.After) then return end
  local round = s.round
  local function mine() return roll.session == s and s.round == round end
  if s.seconds >= 2 * REMIND_SECONDS then
    C_Timer.After(s.seconds - REMIND_SECONDS, function()
      local names = mine() and missing(s) or {}
      if #names > 0 then announce(string.format(L("%d seconds left to roll: %s."), REMIND_SECONDS, table.concat(names, ", "))) end
    end)
  end
  C_Timer.After(s.seconds, function() if mine() then finish(s) end end)
end

function roll.start(players, bonuses, onWinner, title)
  if not (ns.isOfficer and ns.isOfficer()) or not ns.util.groupChannel() or roll.session then return false end
  if GuildedGames and GuildedGames.state and GuildedGames.state() then
    ns.message(L("Finish Guilded Games before starting a loot roll.")); return false
  end
  local eligible = {}; for _, name in ipairs(players) do eligible[name] = true end
  if #players < 2 then return false end
  roll.session = { players = eligible, values = {}, bonus = bonuses or {}, onWinner = onWinner, seconds = roll.seconds() }
  announce((title or L("Soft-reserve roll: eligible players /roll 100. Highest total wins; ties roll again.")) .. string.format(" (%ds)", roll.session.seconds))
  startClock(roll.session)
  return true
end
function roll.receive(name, value, low, high)
  local s = roll.session
  -- A reserve list from before 8.5 may name a Forever player by first name only; the roll
  -- carries "First Last". Same character: use the name the session was started with.
  if s and name and not s.players[name] and ns.util and ns.util.sameCharacter then
    for player in pairs(s.players) do
      if ns.util.sameCharacter(player, name) then name = player break end
    end
  end
  if not s or not (ns.isOfficer and ns.isOfficer()) or not s.players[name] or s.values[name]
    or low ~= 1 or high ~= 100 or not value or value < 1 or value > 100 then return end
  s.values[name] = value
  if #missing(s) == 0 then finish(s) end
end
-- The rolls that came in decide. Nobody rolled: the roll is over without a winner, and the officer starts it again or awards.
finish = function(s)
  local late = missing(s)
  if next(s.values) == nil then
    roll.session = nil
    announce(string.format(L("Nobody rolled in time: %s."), table.concat(late, ", ")))
    ns.message(L("Start the roll again, or award the item yourself."))
    return
  end
  if #late > 0 then announce(string.format(L("Time is up. Did not roll: %s."), table.concat(late, ", "))) end
  local best, winners = -1, {}
  for player, v in pairs(s.values) do
    v = v + (s.bonus[player] or 0)
    if v > best then best, winners = v, { player } elseif v == best then winners[#winners + 1] = player end
  end
  table.sort(winners)
  if #winners > 1 then
    s.players, s.values = {}, {}
    for _, player in ipairs(winners) do s.players[player] = true end
    announce(string.format(L("Tie at %d: %s. Only these players /roll 100 again."), best, table.concat(winners, ", ")) .. string.format(" (%ds)", s.seconds))
    startClock(s)
  else
    -- "including SR+" only when somebody in this roll-off has a bonus (seen in game: it was
    -- printed for a plain 20 with no SR+ at all).
    local anyBonus = false
    for _, bonus in pairs(s.bonus) do if (bonus or 0) > 0 then anyBonus = true end end
    if anyBonus then
      announce(string.format(L("Roll winner: %s (%d including SR+). Award the item separately."), winners[1], best))
    else
      announce(string.format(L("Roll winner: %s (%d). Award the item separately."), winners[1], best))
    end
    roll.session = nil
    if s.onWinner then s.onWinner(winners[1]) end
  end
end
ns.commandHandlers.lootroll = function(args)
  if not (ns.isOfficer and ns.isOfficer()) then return end
  if args[1] == "cancel" then
    if roll.session then roll.session = nil; announce(L("Loot roll cancelled.")) else ns.message(L("No loot roll is running.")) end
  elseif args[1] == "end" then
    if roll.session then finish(roll.session) else ns.message(L("No loot roll is running.")) end
  elseif args[1] == "time" then
    if args[2] and not roll.setSeconds(args[2]) then ns.message(L("Usage: /guilded lootroll time <10 to 120 seconds>")); return end
    ns.message(string.format(L("A loot roll ends after %d seconds."), roll.seconds()))
  elseif roll.session then
    ns.message(string.format(L("Waiting for rolls (%ds left): %s"), roll.left() or 0, table.concat(missing(roll.session), ", ")))
  else
    ns.message(L("No loot roll is running.") .. " " .. string.format(L("A loot roll ends after %d seconds."), roll.seconds()))
  end
end
ns.commandHelp[#ns.commandHelp + 1] = { officer = true, text = "/guilded lootroll [end||cancel] - the running loot roll: who has not rolled, end it now or cancel it; /guilded lootroll time <seconds> sets how long a roll lasts" }
local frame = CreateFrame("Frame")
frame:RegisterEvent("CHAT_MSG_SYSTEM")
frame:SetScript("OnEvent", function(_, _, text)
  if not roll.session or ns.isSecret(text) then return end
  local ok, err = pcall(function() roll.receive(ns.parseRoll(text)) end)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", tostring(err)) end
end)
