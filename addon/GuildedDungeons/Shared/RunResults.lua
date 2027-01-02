-- Copied from addon/Guilded/Modules/RunResults.lua by scripts/build-dungeons-addon.mjs. Edit the original, then run npm run dungeons:sync.
local addonName, ns = ...
local results = {}
ns.runResults = results
local window
local pending
local loading, settle, poll = false, 0, 0

local function active() return not ns.moduleActive or ns.moduleActive("dungeon") end
local function dungeonDb()
  local root = ns.getDb and ns.getDb()
  return root and root.dungeon
end

-- Where the member left the card, like the duel card (settings.runCardPos); `/guilded cards reset` puts both cards back.
local function settings() return ns.getSettings and ns.getSettings() or nil end
function results.savePosition(frame)
  local st = settings()
  if not (st and frame and frame.GetPoint) then return end
  local ok, point, relativeTo, relPoint, x, y = pcall(frame.GetPoint, frame)
  -- Only a place measured from the screen is saved (a drag always leaves the card anchored to UIParent).
  if relativeTo and relativeTo ~= UIParent then return end
  if ok and type(point) == "string" and tonumber(x) and tonumber(y) then st.runCardPos = { point = point, relPoint = relPoint or point, x = x, y = y } end
end
function results.restorePosition(frame)
  local st = settings()
  local pos = st and st.runCardPos
  frame:ClearAllPoints()
  if type(pos) == "table" and type(pos.point) == "string" and tonumber(pos.x) and tonumber(pos.y) then
    -- A hand-edited point name must not break showing the card: the usual place is the fallback.
    local ok = pcall(frame.SetPoint, frame, pos.point, UIParent, type(pos.relPoint) == "string" and pos.relPoint or pos.point, pos.x, pos.y)
    if ok then return end
    frame:ClearAllPoints()
  end
  frame:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -110, 150) -- clear of the right action bars
end

local function inCombat()
  return (InCombatLockdown and InCombatLockdown()) or (UnitAffectingCombat and UnitAffectingCombat("player"))
end

local function L(text) return ns.L and ns.L(text) or text end
local function displayName(name) return ns.displayName and ns.displayName(name) or name end

function results.timerEnabled()
  local db = ns.getDb and ns.getDb()
  return db and db.settings and db.settings.hideBossTimer == false or false
end

function results.setTimerEnabled(enabled)
  local db = ns.getDb and ns.getDb()
  if not db then return end
  db.settings = db.settings or {}
  db.settings.hideBossTimer = not enabled
end

local function clock(seconds)
  seconds = math.max(0, math.floor(seconds))
  return string.format("%d:%02d", math.floor(seconds / 60), seconds % 60)
end

function results.liveText(run, stamp)
  local boss = run and run.activeEncounter
  if not run or run.state ~= "ACTIVE" or not run.inside or not boss
    or type(boss.startedAt) ~= "number" or stamp < boss.startedAt then return nil end
  return string.format(L("Boss fight: %s - %s"), boss.name or (L("Boss") .. " #" .. tostring(boss.id or "?")),
    clock(stamp - boss.startedAt))
end

function results.fightText(run)
  local lines = {}
  for _, boss in ipairs(run.encounters or {}) do
    local timed = type(boss.startedAt) == "number" and type(boss.at) == "number"
      and boss.at >= boss.startedAt and (not run.startedAt or boss.startedAt >= run.startedAt)
      and (not run.endedAt or boss.at <= run.endedAt)
    lines[#lines + 1] = string.format("%s - %s - %s",
      boss.name or (L("Boss") .. " #" .. tostring(boss.id or "?")),
      boss.success and L("Defeated") or L("Failed attempt"),
      timed and clock(boss.at - boss.startedAt) or L("Fight not timed"))
  end
  return #lines > 0 and (L("Boss fight times") .. "\n" .. table.concat(lines, "\n")) or ""
end

-- (9.6.11) The game's damage meter for one player in this run (Dungeon.lua readMeter), or "" when it was not read.
local function shortNumber(value)
  if value >= 1000000 then return string.format("%.1fM", value / 1000000) end
  if value >= 10000 then return string.format("%.0fk", value / 1000) end
  if value >= 1000 then return string.format("%.1fk", value / 1000) end
  return tostring(math.floor(value + 0.5))
end
function results.meterText(run, player)
  local meter, seconds = player and player.meter, tonumber(run and run.meterSec) or 0
  if type(meter) ~= "table" or seconds <= 0 then return "" end
  local parts = {}
  if (meter.d or 0) > 0 then parts[#parts + 1] = string.format(L("%s DPS"), shortNumber(meter.d / seconds)) end
  if (meter.h or 0) > 0 then parts[#parts + 1] = string.format(L("%s HPS"), shortNumber(meter.h / seconds)) end
  if (meter.t or 0) > 0 then parts[#parts + 1] = string.format(L("%s damage taken"), shortNumber(meter.t)) end
  if (meter.i or 0) > 0 then parts[#parts + 1] = string.format(L("%d interrupts"), meter.i) end
  if (meter.x or 0) > 0 then parts[#parts + 1] = string.format(L("%d dispels"), meter.x) end
  return table.concat(parts, "  ")
end

local function rosterText(run)
  local names, lines = {}, {}
  for name in pairs(run.players or {}) do names[#names + 1] = name end
  table.sort(names)
  local roles = { TANK = L("Tank"), HEALER = L("Healer"), DPS = "DPS", DAMAGER = "DPS" }
  for _, name in ipairs(names) do
    local player = run.players[name]
    local info = player.class or ""
    if roles[player.role] then info = info .. (info ~= "" and " / " or "") .. roles[player.role] end
    local deaths = type(player.deaths) == "number" and string.format(L("%d deaths"), player.deaths) or L("deaths unknown")
    local meter = results.meterText(run, player)
    lines[#lines + 1] = "|cffffd36a" .. displayName(name) .. "|r" .. (info ~= "" and ("  |cffb0b8c4" .. info .. "|r") or "") .. "\n  " .. deaths
      .. (meter ~= "" and ("  |cffb0b8c4" .. meter .. "|r") or "")
  end
  return table.concat(lines, "\n\n"), #names
end

function results.syncText(run)
  -- 9.0.8: the bot says why a run it received earned nothing ("Not completed", a guildmate's copy, ...).
  if run.synced and type(run.syncNote) == "string" and run.syncNote ~= "" then
    return string.format(L("Received by Discord. Not scored: %s"), L(run.syncNote))
  end
  if not run.synced and run.groupSentAt then return L("Sent to a group member's companion, not confirmed yet.") end
  return run.synced and L("Companion receipt recorded. Check the website or guild Season for validation and visibility.")
    or L("Saved in game. Type /reload or log out, then let your paired companion sync. Upload and public listing are not confirmed here.")
end

-- Public provisional plan of 18 October 2026, NOT guild-season points or an acceptance receipt.
-- Tests compare every route and rounding boundary with publicRules()/scoreRun() on the server, and the endgame rows with SEASON2_ENDGAME_ROUTES.
-- Fields: target seconds, minimum level, maximum level. Observed difficulty is 0.
local targets = {
  ["389"]={1200,15,18}, ["3065"]={1500,15,20}, ["43"]={2400,15,24},
  ["2999"]={2100,15,22}, ["36"]={2400,17,26}, ["33"]={1800,20,29},
  ["34"]={1200,24,29}, ["48"]={2400,24,29}, ["2998"]={2100,26,29},
  ["189:graveyard"]={900,26,29}, ["2959"]={2700,30,36}, ["90"]={2700,30,38},
  ["47"]={2100,30,38}, ["189:library"]={1500,30,36}, ["189:armory"]={1500,32,42},
  ["189:cathedral"]={1500,35,44}, ["129"]={2400,35,44}, ["70"]={3000,38,44},
  -- Season 2 endgame routes (src/services/dungeon-endgame-routes.ts SEASON2_ENDGAME_ROUTES: design target, competition band).
  -- Without them a run there said "No public target for this route" whenever no season board was loaded (16 Dec 2026).
  ["2970"]={2100,34,42}, ["3039"]={4200,40,44}, ["209"]={2400,45,54}, ["349"]={3000,46,55},
  ["2994"]={3600,48,56}, ["109"]={2700,50,59}, ["230"]={4200,60,60}, ["229:lower"]={4200,60,60},
  ["229:upper"]={4500,60,60}, ["429:east"]={1500,60,60}, ["429:west"]={2100,60,60}, ["429:north"]={1800,60,60},
  ["289"]={3600,60,60}, ["329:main"]={3000,60,60}, ["329:service"]={2700,60,60}
}
local wings = {
  graveyard={"bloodmage thalnos","mage de sang thalnos"}, library={"arcanist doan","arcaniste doan"},
  armory={"herod","h\195\169rode"}, cathedral={"high inquisitor whitemane","grande inquisitrice blanchet\195\170te"}
}
-- Season 2 endgame maps that hold several routes, told apart the same way (src/services/dungeon-rating.ts ENDGAME_WINGS).
local routeWings = {
  [189] = wings,
  [229] = { lower = {"overlord wyrmthalak","seigneur wyrmthalak"}, upper = {"general drakkisath","g\195\169n\195\169ral drakkisath"} },
  [429] = { east = {"alzzin the wildshaper","alzzin le modeleur"}, west = {"prince tortheldrin"}, north = {"king gordok","roi gordok"} },
  [329] = { main = {"balnazzar"}, service = {"baron rivendare"} }
}
function results.routeKey(run)
  local map = routeWings[run.instanceId]
  if not map then return tostring(run.instanceId) end
  local found
  for wing, names in pairs(map) do
    for _, boss in ipairs(run.encounters or {}) do
      if boss.success and type(boss.name) == "string" then
        for _, name in ipairs(names) do
          if string.lower(boss.name) == name then
            if found and found ~= wing then return nil end
            found = wing
          end
        end
      end
    end
  end
  return found and (run.instanceId .. ":" .. found) or nil
end
-- Scarlet Monastery is one map for four wings: name the wing (from the last boss killed) so the card says which one was run.
-- The other maps with several routes, by route key: the names the website and Discord show.
local routeNames = {
  ["229:lower"] = "Lower Blackrock Spire", ["229:upper"] = "Upper Blackrock Spire",
  ["429:east"] = "Dire Maul: East", ["429:west"] = "Dire Maul: West", ["429:north"] = "Dire Maul: North",
  ["329:main"] = "Stratholme: Main Gate", ["329:service"] = "Stratholme: Service Gate"
}
function results.displayName(run)
  local name = run and run.name
  if type(name) ~= "string" then return name end
  if run.instanceId ~= 189 then
    local key = routeWings[run.instanceId] and results.routeKey(run)
    return key and routeNames[key] or name
  end
  local lower = string.lower(name)
  if string.find(lower, "graveyard") or string.find(lower, "library") or string.find(lower, "armory") or string.find(lower, "cathedral")
    or string.find(lower, "biblioth") or string.find(lower, "armurerie") or string.find(lower, "cath") then return name end
  local key = results.routeKey(run)
  local wing = key and string.sub(key, 5)
  local label = wing == "graveyard" and L("Graveyard") or wing == "library" and L("Library") or wing == "armory" and L("Armory")
    or wing == "cathedral" and L("Cathedral") or nil
  return label and (name .. ": " .. label) or name
end
-- 9.6.10: the active season's own rules, from the board the companion writes (Standings.lua; src/services/addon-season-rules.ts):
-- the route's current target and levels, the level window and price, the minimum party and the boss rule, so the card says what
-- the bot will give the run. Without them (an older companion) the card keeps the table above.
local function activeBoard(board)
  return type(board) == "table" and board.status == "ACTIVE" and type(board.levelRule) == "table" and type(board.catalog) == "table" and board or nil
end
function results.seasonRoute(key)
  if not key then return nil end
  local db = ns.getDb and ns.getDb()
  local board = activeBoard(db and db.dungeonBoard) or activeBoard(rawget(_G, "GuildedDungeonsPublicScore"))
  if not board then return nil end
  for _, route in ipairs(board.catalog) do
    if route.dungeonKey == key and type(route.targetSec) == "number" and route.targetSec > 0 and type(route.minLevel) == "number" and type(route.maxLevel) == "number" then
      return route, board.levelRule
    end
  end
end
local function normalName(name) return (string.gsub(string.lower(type(name) == "string" and name or ""), "[^a-z0-9]", "")) end
local function isBoss(boss, event)
  for _, id in ipairs(boss.ids or {}) do if event.id == id then return true end end
  local name = normalName(event.name)
  if name == "" then return false end
  for _, known in ipairs(boss.names or {}) do if known == name then return true end end
  return false
end
-- The bosses of the route the run killed, as the bot's bossTally counts them; nil when it keeps no tally (no list, no encounters).
-- The third result names the required ones left alive by their place in route.bosses; nil when one of the kills is unknown.
function results.bossTally(run, route)
  local all = route and route.bosses
  if type(all) ~= "table" or type(run.encounters) ~= "table" or #run.encounters == 0 then return nil end
  local list = {}
  local place, missed = {}, {}
  for i, boss in ipairs(all) do if type(boss) == "table" and not boss.optional then list[#list + 1] = boss; place[boss] = i end end
  if #list < 2 then return nil end
  local kills = {}
  for _, e in ipairs(run.encounters) do if type(e) == "table" and e.success == true and e.kind ~= "npc" then kills[#kills + 1] = e end end
  local matched = 0
  for _, boss in ipairs(list) do
    local hit = boss.final == true
    for _, e in ipairs(kills) do if hit then break end; hit = isBoss(boss, e) end
    if hit then matched = matched + 1 else missed[#missed + 1] = place[boss] end
  end
  if route.unverifiedBosses then
    -- A list never recorded on Forever: a kill matching none of its bosses is one we cannot name and counts, once per boss.
    local unknown, seen = 0, {}
    for _, e in ipairs(kills) do
      local known = false
      for _, boss in ipairs(all) do if type(boss) == "table" and isBoss(boss, e) then known = true; break end end
      local tag = type(e.id) == "number" and ("#" .. e.id) or ("n:" .. string.lower(tostring(e.name or "")))
      if not known and not seen[tag] then seen[tag] = true; unknown = unknown + 1 end
    end
    matched = math.min(#list, matched + unknown)
    if unknown > 0 then missed = nil end
  end
  return matched, #list, missed
end
local function round(x) return math.floor(x + 0.5) end
local function isShare(value) return type(value) == "number" and value > 0 and value <= 1 end
-- The measured short route this run made (the same bosses left alive), with its own target and 400 time; nil when the season has none for it.
local function ownSkip(route, missed)
  if type(route.skips) ~= "table" or not missed or #missed == 0 then return nil end
  local key = table.concat(missed, ",")
  for _, skip in ipairs(route.skips) do
    if type(skip) == "table" and type(skip.missed) == "table" and isShare(skip.part) and isShare(skip.top) and table.concat(skip.missed, ",") == key then return skip end
  end
end
local function seasonEstimate(run, model, route, rule)
  local count, over, below = 0, 0, 0
  for _, player in pairs(run.players or {}) do
    local level = player.level
    if type(level) ~= "number" or level % 1 ~= 0 or level < 1 or level > 100 then model.reason = L("Party levels missing"); return model end
    local low = type(player.minLevel) == "number" and player.minLevel or level
    count = count + 1
    over = math.max(over, level - route.maxLevel); below = math.max(below, route.minLevel - low)
  end
  model.minLevel, model.maxLevel, model.season = route.minLevel, route.maxLevel, true
  if count == 0 then model.reason = L("Party levels missing"); return model end
  if over > (rule.overLevels or 0) or below > (rule.belowLevels or 0) then model.reason = L("Party levels outside the public range"); return model end
  if (rule.minParty or 0) > 0 and count < rule.minParty then model.reason = L("Party too small"); return model end
  local tpl = type(rule.timePerLevel) == "number" and rule.timePerLevel or 0
  model.target = tpl > 0 and round(route.targetSec * math.max(0.5, 1 - tpl * over + tpl * below)) or route.targetSec
  model.penalty = tpl > 0 and 0 or over * (rule.percentPerLevel or 0)
  local skipShare = type(rule.skipShare) == "number" and rule.skipShare >= 0 and rule.skipShare <= 1 and rule.skipShare or nil
  local missed
  if rule.bossRule or skipShare then model.killed, model.bossTotal, missed = results.bossTally(run, route) end
  local skipped = model.killed and model.killed < model.bossTotal
  -- (Season 3, route.topShare) The dungeon's own time for 400 points, as a part of the target; a measured short route has its own of both.
  local top = isShare(route.topShare) and route.topShare < 1 and route.topShare or nil
  local own = skipped and skipShare and top and ownSkip(route, missed)
  if own then
    model.target, top = math.max(1, round(model.target * own.part)), own.top
  elseif skipped and skipShare then
    -- Boss rule 3 (Season 3, rule.skipShare): the target matches the bosses killed, so a skip run is only asked for the time it had left to do.
    -- The first missed boss takes skipShare of its part, each further one rule.skipMore (skipShare when a board has none).
    local more = type(rule.skipMore) == "number" and rule.skipMore >= 0 and rule.skipMore <= 1 and rule.skipMore or skipShare
    model.target = math.max(1, round(model.target * (1 - (skipShare + more * (model.bossTotal - model.killed - 1)) / model.bossTotal)))
  end
  -- The season's curve (rule.curve, 12 Dec 2026): 200 x (target / time) ^ exponent; without it the exponent is 1.
  local exponent = type(rule.curve) == "number" and rule.curve >= 0.5 and rule.curve <= 1 and rule.curve or 1
  local function rating(seconds)
    local ratio = model.target / seconds
    local power = top and seconds < model.target and math.log(2) / -math.log(top) or exponent
    if power ~= 1 then ratio = ratio ^ power end
    return math.max(50, math.min(400, round(200 * ratio)))
  end
  -- The review hold (rule.fastShare): a run this much faster than its target waits for an officer before it ranks.
  -- With a 400 time the hold is on that time instead, so an honest 400 is never held.
  local hold = top and isShare(rule.topHold) and rule.topHold * top or type(rule.fastShare) == "number" and rule.fastShare or nil
  if hold and run.durationSec < hold * model.target then
    model.reason = L("Waits for an officer's review: much faster than the target"); return model
  end
  model.base = rating(run.durationSec)
  local points = model.base
  if skipped and not skipShare and rule.bossVersion == 2 then
    -- Boss rule 2: each missed boss adds 2 x target / bosses of time.
    points = rating(run.durationSec + 2 * model.target * (model.bossTotal - model.killed) / model.bossTotal)
  elseif skipped and not skipShare then
    points = math.min(points, math.max(50, round(math.min(points, 200) * model.killed / model.bossTotal)))
  end
  model.points = round(points * (100 - model.penalty) / 100)
  return model
end

function results.estimate(run)
  local key = results.routeKey(run)
  local route = targets[key]
  local model = { key = key }
  local seasonRoute, rule = results.seasonRoute(key)
  if run.state ~= "COMPLETED" or type(run.durationSec) ~= "number" or run.durationSec <= 0 then
    model.reason = L("Run not completed")
  elseif (run.gameEdition and run.gameEdition ~= "forever") or (ns.util and not ns.util.isForever()) then model.reason = L("Only WoW Forever runs are scored")
  elseif run.completedBy ~= "final boss" then model.reason = L("The last boss kill was not recorded: this run cannot be rated.")
  elseif seasonRoute and run.difficultyId == 0 then return seasonEstimate(run, model, seasonRoute, rule)
  elseif not route then model.reason = L("No public target for this route")
  elseif run.difficultyId ~= 0 then model.reason = L("Different difficulty from the public rules")
  else
    local count, low, high = 0, 100, 0
    for _, player in pairs(run.players or {}) do
      local level = player.level
      if type(level) ~= "number" or level % 1 ~= 0 or level < 1 or level > 100 then
        model.reason = L("Party levels missing"); return model
      end
      count = count + 1; low = math.min(low, level); high = math.max(high, level)
    end
    model.target, model.minLevel, model.maxLevel = route[1], route[2], route[3]
    if count == 0 then model.reason = L("Party levels missing")
    elseif low < route[2] - 3 or high > route[3] + 6 then model.reason = L("Party levels outside the public range")
    else
      model.penalty = math.max(0, high - route[3]) * 10
      model.base = math.max(50, math.min(400, math.floor(200 * route[1] / run.durationSec + 0.5)))
      model.points = math.floor(model.base * (100 - model.penalty) / 100 + 0.5)
    end
  end
  return model
end

function results.breakdown(run)
  if run.challenge then
    local c = run.challenge
    return "Mythic+ +" .. c.level .. " - " .. clock(c.durationMs / 1000) .. " - " .. L(c.onTime and "In time" or "Overtime")
      .. "\n" .. L("Affixes") .. ": " .. table.concat(c.affixIds or {}, ", ")
      .. (c.practiceRun and (" - " .. L("Practice run")) or "")
  end
  local score = results.estimate(run)
  if not score.points then return score.reason end
  if score.season then
    return string.format(L("Target %s / time %s\nTime rating %d (50-400) / bosses %s / level penalty %d%%\nEstimate with this season's rules; the Discord receipt is final."),
      clock(score.target), clock(run.durationSec), score.base, score.killed and (score.killed .. "/" .. score.bossTotal) or "-", score.penalty)
  end
  return string.format(L("Target %s / time %s\nTime rating %d (50-400) / level penalty %d%%\nProvisional public estimate; guild rules may differ."),
    clock(score.target), clock(run.durationSec), score.base, score.penalty)
end

local function forgetPending(run)
  local d = dungeonDb()
  if d and run and d.pendingResult == run.id then d.pendingResult = nil end
end
function results.dismiss()
  local run = results.last
  if run then run.resultCardDismissed = true; forgetPending(run) end
  pending = nil
  if window then window:Hide() end
end

-- Test cleanup must clear queued and visible results, not just the saved run.
function results.remove(runId)
  if results.simCards then results.simCards[runId] = nil end
  if pending and pending.run and pending.run.id == runId then pending = nil end
  local d = dungeonDb()
  if d and d.pendingResult == runId then d.pendingResult = nil end
  if results.last and results.last.id == runId then
    results.last = nil
    if window then window:Hide() end
  end
end

function results.text(run)
  local seconds = math.max(0, math.floor(run.durationSec or 0))
  local lines = { (run.name or "Dungeon") .. " - " .. (run.state or "?"),
    string.format("Time: %d:%02d", math.floor(seconds / 60), seconds % 60) }
  if run.challenge then lines[#lines + 1] = results.breakdown(run) end
  local kills = 0
  for _, boss in ipairs(run.encounters or {}) do if boss.success then kills = kills + 1 end end
  lines[#lines + 1] = "Bosses defeated: " .. kills .. (run.bossCount and ("/" .. run.bossCount) or "")
  lines[#lines + 1] = results.fightText(run)
  local names = {}
  for name in pairs(run.players or {}) do names[#names + 1] = name end
  table.sort(names)
  lines[#lines + 1] = ""
  for _, name in ipairs(names) do
    local player = run.players[name]
    lines[#lines + 1] = displayName(name) .. ": " .. (type(player.deaths) == "number" and (player.deaths .. " deaths") or "deaths unknown")
      .. (results.meterText(run, player) ~= "" and ("  " .. results.meterText(run, player)) or "")
  end
  lines[#lines + 1] = ""
  lines[#lines + 1] = results.syncText(run)
  return table.concat(lines, "\n")
end

-- Paints (or clears) the card backdrop for a dungeon name; returns the texture path used, or nil for the plain card.
function results.applyArt(name)
  local path = ns.dungeonArt and ns.dungeonArt.enabled() and ns.dungeonArt.path(name) or nil
  results.artPath = path
  if window and window.art then
    if path then window.art:SetTexture(path); window.art:Show() else window.art:Hide() end
  end
  return path
end

-- (9.3.5) The party table of the result card, the same columns as the Discord run card: level, guild, score gained by this run
-- and season total. The companion writes GuildedDungeonCards[runId] = { { n=, l=, g=, a=, t= }, ... } (at most five players) from the
-- bot's receipt; without that entry the card is exactly what it was before, and a field the bot did not know is left blank.
local CARD_PLAYERS, TABLE_HEIGHT, COLLAPSED, EXPANDED_EXTRA = 5, 96, 276, 174
results.simCards = {}
function results.cardRows(run)
  if type(run) ~= "table" or type(run.id) ~= "string" then return nil end
  local all = type(GuildedDungeonCards) == "table" and GuildedDungeonCards or nil
  local rows = all and all[run.id]
  if type(rows) ~= "table" and run.test then rows = results.simCards[run.id] end
  if type(rows) ~= "table" then return nil end
  local out = {}
  for _, row in ipairs(rows) do
    if type(row) == "table" and type(row.n) == "string" and row.n ~= "" then out[#out + 1] = row end
    if #out >= CARD_PLAYERS then break end
  end
  return #out > 0 and out or nil
end

local function plain(text) return (string.gsub(tostring(text), "|", "")) end
-- (10.0) The role grade's colour, as on the website (Warcraft Logs style): 100 gold, 99 pink, 95 orange, 75 purple, 50 blue,
-- 25 green, else grey. The grade (0-100) compares the player with the same role in the same dungeon this season; the bot sends it
-- as `r` on the card row once enough runs compare (src/services/role-grades.ts). `e` instead is an early grade (10 to 19 runs
-- compare): it reads "~62", and the line under the table says what the ~ means.
results.GRADE_TIERS = { { 100, "e5cc80" }, { 99, "e268a8" }, { 95, "ff8000" }, { 75, "a335ee" }, { 50, "4da3ff" }, { 25, "1eff00" }, { 0, "9d9d9d" } }
function results.gradeText(grade)
  grade = tonumber(grade)
  if not grade or grade < 0 or grade > 100 then return nil end
  grade = math.floor(grade + 0.5)
  for _, tier in ipairs(results.GRADE_TIERS) do
    if grade >= tier[1] then return "|cff" .. tier[2] .. tostring(grade) .. "|r" end
  end
end
-- The cells of one player's row (text only, so it can be checked without a frame). The grade is the sixth, drawn in its own column:
-- behind the name it was cut off for every name longer than about twelve letters.
function results.cardCells(row)
  local level, gain, total = tonumber(row.l), tonumber(row.a), tonumber(row.t)
  local grade = results.gradeText(row.r)
  if not grade and results.gradeText(row.e) then grade = "~" .. results.gradeText(row.e) end
  local gainText = ""
  if gain and total then
    gainText = gain > 0 and ("|cff66d98f+" .. math.floor(gain) .. "|r") or "|cff8a929e+0|r"
  end
  return {
    "|cffffd36a" .. plain(displayName(row.n)) .. "|r",
    level and tostring(math.floor(level)) or "",
    type(row.g) == "string" and plain(row.g) or "",
    gainText,
    (gain and total) and tostring(math.floor(total)) or "",
    grade or ""
  }
end
function results.cardHeader()
  return { "", L("Lv"), L("Guild"), L("This run"), L("Season") }
end

-- (10.4.0) Why the player has no role grade for this run (or what the ~ of an early one means), or nil when nothing certain can be said. The bot's card row
-- carries `w` without a grade (src/services/role-grades.ts roleWaitsOf): 0 = the game's meter gave no numbers, else how many more runs
-- of the role this dungeon needs for its first grades. Before the bot answers, a run this PC recorded without meter numbers says so by itself.
results.ROLE_WORDS = { TANK = "Tank", HEALER = "Healer", DPS = "DPS", DAMAGER = "DPS" }
function results.gradeNote(run, rows)
  if type(run) ~= "table" or run.state ~= "COMPLETED" or run.test or run.challenge then return nil end
  if (run.gameEdition and run.gameEdition ~= "forever") or (ns.util and ns.util.isForever and not ns.util.isForever()) then return nil end
  local me = ns.playerName and ns.playerName()
  local player = me and run.players and run.players[me]
  if not player then return nil end
  local waiting, early, graded
  for _, row in ipairs(rows or {}) do
    if row.e ~= nil and row.r == nil then early = true end
    if row.n == me or (ns.normalizeName and ns.normalizeName(row.n) == me) then
      graded = row.r ~= nil or row.e ~= nil
      waiting = tonumber(row.w)
    end
  end
  if graded or (early and waiting == nil) then
    return early and L("~ Early grade: fewer than 20 runs of that role compare here so far. It can still change by about 10 points.") or nil
  end
  local role = results.ROLE_WORDS[player.role]
  if waiting and waiting > 0 then
    return role and string.format(L("No role grade yet (%s): this dungeon needs %d more runs of that role this season, all guilds counted."), L(role), waiting) or nil
  end
  local observer = run.integrity and run.integrity.observer
  if waiting == 0 or ((tonumber(run.meterSec) or 0) <= 0 and observer == me) then
    return L("No role grade: the game's damage meter gave no numbers in this run.")
  end
  return nil
end

local COLUMNS = { { 14, 104, "LEFT" }, { 118, 24, "RIGHT" }, { 150, 84, "LEFT" }, { 238, 46, "RIGHT" }, { 288, 52, "RIGHT" } }
-- With a grade in the party, the sixth cell gets a column after the name and its neighbours move a little.
local GRADED = { { 14, 92, "LEFT" }, { 144, 22, "RIGHT" }, { 170, 68, "LEFT" }, { 240, 46, "RIGHT" }, { 288, 52, "RIGHT" }, { 106, 36, "RIGHT" } }
function results.hasGrades(rows)
  for _, row in ipairs(rows or {}) do if results.gradeText(row.r) or results.gradeText(row.e) then return true end end
  return false
end
local shownRows
local cellLabels = {} -- kept here, not on the frame: the labels belong to this module
local function drawTable(frame, rows)
  local graded = results.hasGrades(rows)
  local columns = graded and GRADED or COLUMNS
  for line = 0, CARD_PLAYERS do
    cellLabels[line] = cellLabels[line] or {}
    local cells = rows and (line == 0 and results.cardHeader() or (rows[line] and results.cardCells(rows[line]))) or nil
    if cells and line == 0 and graded then cells[6] = L("Grade") end
    for column = 1, #GRADED do
      local spec = columns[column]
      local label = cellLabels[line][column]
      if cells and spec and not label then
        label = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
        label:SetJustifyH(spec[3])
        if label.SetWordWrap then label:SetWordWrap(false) end
        cellLabels[line][column] = label
      end
      if label then
        if cells and spec then
          label:ClearAllPoints(); label:SetPoint("TOPLEFT", spec[1], -166 - line * 14); label:SetWidth(spec[2])
          label:SetText(cells[column]); label:Show()
          if line == 0 then label:SetTextColor(0.65, 0.7, 0.76) end
        else
          label:SetText(""); label:Hide()
        end
      end
    end
  end
end
local NOTE_HEIGHT, noteShown = 30, false -- two lines under the party table (or under the estimate without a table)
local function extraHeight(rows) return (rows and TABLE_HEIGHT or 0) + (noteShown and NOTE_HEIGHT or 0) end
local function baseHeight(rows) return COLLAPSED + extraHeight(rows) end

-- Test run for /guilded sim dungeon: sample rows (test names) so the table can be previewed with /gdg results. Never real data.
function results.simCard(runId)
  results.simCards[runId] = {
    { n = "Tester One", l = 24, g = "Sample Guild", a = 36, t = 412 }, { n = "Tester Two", l = 23, g = "Sample Guild", a = 0, t = 388 },
    { n = "Tester Three", l = 24, a = 12, t = 57 }, { n = "Tester Four", l = 22 }, { n = "Tester Five" }
  }
end

-- A card already on screen takes new data at once, or when combat ends (show() queues it then).
function results.refresh()
  if results.last and window and window.IsShown and window:IsShown() then results.show(results.last, true) end
end

-- Polled with the pending-result check: a card on screen without a table takes the companion's data once it is there. Never in combat
-- (the next poll tries again), and show() itself queues instead of drawing when combat starts.
function results.checkCards()
  if inCombat() or loading or not (window and window.IsShown and window:IsShown() and results.last) then return end
  local rows = results.cardRows(results.last)
  if rows and (not shownRows or results.gradeNote(results.last, rows) ~= results.shownNote) then results.refresh() end
end

function results.show(run, resume)
  if not active() or type(run) ~= "table" then return end
  results.last = run
  if inCombat() or loading then pending = {run=run, resume=resume}; return end
  pending = nil
  if not UIParent or not CreateFrame then return end
  -- Saved with the run, so reloads and repeated zone/completion events cannot reopen it.
  run.resultCardShown = true
  forgetPending(run)
  if not window then
    window = CreateFrame("Frame", "GuildedRunResults", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    window:SetSize(354, 276)
    window:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -110, 150)
    window:SetClampedToScreen(true)
    window:SetMovable(true); window:EnableMouse(true); window:RegisterForDrag("LeftButton")
    window:SetScript("OnDragStart", function(self) self:StartMoving() end)
    window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing(); results.savePosition(self) end)
    ns.skinned("frame", window, "panel", { noBackground = true })
    if window.SetBackdrop and not rawget(window, "guildedFrameSkin") then
      window:SetBackdrop({ bgFile = "Interface\\Tooltips\\UI-Tooltip-Background", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12 })
      window:SetBackdropColor(0.035, 0.045, 0.065, 0.97)
      window:SetBackdropBorderColor(0.72, 0.54, 0.2, 1)
    end
    -- An opaque body: the tooltip background texture is see-through, and the quest tracker text showed through the lower half.
    window.solid = window:CreateTexture(nil, "BACKGROUND", nil, -8)
    window.solid:SetPoint("TOPLEFT", 3, -3); window.solid:SetPoint("BOTTOMRIGHT", -3, 3)
    if window.solid.SetColorTexture then window.solid:SetColorTexture(0.035, 0.045, 0.065, 1) end
    -- The dungeon's painting behind the header text (Media\Dungeons, 256x128, darkened and faded into the card colour).
    -- A plain texture: no frame, no protected call. Hidden when the dungeon has no painting or the setting is off.
    window.art = window:CreateTexture(nil, "BACKGROUND", nil, 1)
    window.art:SetPoint("TOPLEFT", window, "TOPLEFT", 5, -5); window.art:SetPoint("TOPRIGHT", window, "TOPRIGHT", -5, -5)
    window.art:SetHeight(172)
    window.heading = window:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    window.heading:SetPoint("TOPLEFT", 14, -18); window.heading:SetWidth(304); window.heading:SetJustifyH("LEFT")
    window.status = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.status:SetPoint("TOPLEFT", 14, -42)
    window.metrics = window:CreateFontString(nil, "OVERLAY", "GameFontNormalHuge")
    window.metrics:SetPoint("TOPLEFT", 14, -64); window.metrics:SetWidth(326); window.metrics:SetJustifyH("LEFT")
    window.caption = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.caption:SetPoint("TOPLEFT", 14, -94); window.caption:SetWidth(326); window.caption:SetJustifyH("LEFT")
    window.breakdown = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.breakdown:SetPoint("TOPLEFT", 14, -114); window.breakdown:SetWidth(326); window.breakdown:SetJustifyH("LEFT")
    window.gradeNote = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.gradeNote:SetWidth(326); window.gradeNote:SetJustifyH("LEFT"); window.gradeNote:SetTextColor(0.65, 0.7, 0.76)
    window.scroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", nil, window, "UIPanelScrollFrameTemplate"))
    window.scroll:SetPoint("TOPLEFT", 14, -174); window.scroll:SetPoint("BOTTOMRIGHT", -30, 118)
    window.content = CreateFrame("Frame", nil, window.scroll)
    window.content:SetWidth(306)
    window.scroll:SetScrollChild(window.content)
    window.text = window.content:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    window.text:SetPoint("TOPLEFT", 0, 0); window.text:SetWidth(306); window.text:SetJustifyH("LEFT")
    window.footer = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.footer:SetPoint("BOTTOMLEFT", 14, 52); window.footer:SetWidth(326); window.footer:SetJustifyH("LEFT")
    window.footer:SetTextColor(0.65, 0.7, 0.76)
    window.close = ns.skinned("closeButton", CreateFrame("Button", nil, window, "UIPanelCloseButton"))
    window.close:SetPoint("TOPRIGHT", 0, 0)
    window.close:SetScript("OnClick", results.dismiss)
    window.details = ns.skinned("button", CreateFrame("Button", nil, window, "UIPanelButtonTemplate"))
    window.details:SetSize(90, 22); window.details:SetPoint("BOTTOMLEFT", 14, 16)
    window.details:SetScript("OnClick", function()
      window.expanded = not window.expanded
      window:SetHeight((window.expanded and EXPANDED_EXTRA or 0) + baseHeight(shownRows))
      window.details:SetText(window.expanded and L("Less detail") or L("Details"))
      if window.expanded then window.scroll:Show() else window.scroll:Hide() end
      window.age = 0; window:SetAlpha(1)
    end)
    window.hint = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    window.hint:SetPoint("BOTTOMLEFT", 114, 17); window.hint:SetWidth(226); window.hint:SetJustifyH("LEFT")
    window:SetScript("OnUpdate", function(self, elapsed)
      if inCombat() then
        pending = {run=results.last,resume=true}; self:Hide(); return
      end
      local hovered = self.IsMouseOver and self:IsMouseOver() == true
        or MouseIsOver and MouseIsOver(self) == true
      -- Keep details open for reading. Hover pauses the clock and restores full opacity.
      if self.expanded or hovered then self:SetAlpha(1); return end
      self.age = (self.age or 0) + elapsed
      self:SetAlpha(math.max(0, math.min(1, (15 - self.age) / 2)))
      if self.age >= 15 then results.dismiss() end
    end)
  end
  local roster = rosterText(run)
  shownRows = results.cardRows(run)
  results.shownNote = results.gradeNote(run, shownRows)
  noteShown = results.shownNote ~= nil
  local seconds = math.max(0, math.floor(run.durationSec or 0))
  local kills = 0
  for _, boss in ipairs(run.encounters or {}) do if boss.success then kills = kills + 1 end end
  local shownName = results.displayName(run)
  results.applyArt(shownName)
  window.heading:SetText(shownName or L("Dungeon"))
  window.status:SetText((run.state == "COMPLETED" and L("RUN COMPLETE") or L("Run not completed"))
    .. "  |cffb0b8c4" .. L("Bosses") .. " " .. kills .. (run.bossCount and ("/" .. run.bossCount) or "") .. "|r")
  if run.state == "COMPLETED" then window.status:SetTextColor(0.4, 0.85, 0.6)
  else window.status:SetTextColor(0.9, 0.7, 0.35) end
  local score = results.estimate(run)
  window.metrics:SetText((score.points and ("~" .. score.points) or L("Unrated")) .. "   |cffffffff" .. clock(seconds) .. "|r")
  window.caption:SetText(L("Estimated public score / recorded duration"))
  if run.challenge then
    window.metrics:SetText("+" .. run.challenge.level .. "   |cffffffff" .. clock(run.challenge.durationMs / 1000) .. "|r")
    window.caption:SetText(L("Keystone level / official timer"))
  end
  window.breakdown:SetText(results.breakdown(run))
  local fights = results.fightText(run)
  window.text:SetText(fights ~= "" and (fights .. "\n\n" .. roster) or roster)
  window.content:SetHeight(math.max(1, window.text:GetStringHeight() + 12))
  window.scroll:SetVerticalScroll(0)
  window.footer:SetText(results.syncText(run))
  window.hint:SetText(L("Reopen: /gdg results")) -- short enough for one line (the long form was cut off)
  if not resume then
    window.age = 0; window.expanded = false
    window.details:SetText(L("Details")); window.scroll:Hide()
  end
  window:SetHeight((window.expanded and EXPANDED_EXTRA or 0) + baseHeight(shownRows))
  drawTable(window, shownRows)
  window.gradeNote:SetText(results.shownNote or "")
  window.gradeNote:ClearAllPoints()
  window.gradeNote:SetPoint("TOPLEFT", 14, -168 - (shownRows and TABLE_HEIGHT - 4 or 0))
  window.scroll:ClearAllPoints()
  window.scroll:SetPoint("TOPLEFT", 14, -174 - extraHeight(shownRows)); window.scroll:SetPoint("BOTTOMRIGHT", -30, 118)
  window:SetAlpha(1)
  results.restorePosition(window)
  -- Stacked above the duel card when both are on screen.
  if ns.util and ns.util.keepApart then ns.util.keepApart(window, _G.GuildedDuelCard) end
  window:Show()
end

function results.queue(run)
  if not active() or not run or run.state ~= "COMPLETED" or not run.id
    or run.resultCardShown or run.resultCardDismissed then return end
  local d = dungeonDb()
  if d then d.pendingResult = run.id end
  if ns.syncNow and ns.syncNow.noteResult then pcall(ns.syncNow.noteResult, "run") end
  settle = 1
end

local function insideDungeon()
  local instance = ns.compat and ns.compat.instance and ns.compat.instance()
  -- Avoid interrupting a new dungeon/raid if the player zones straight into another instance.
  return instance and (instance.type == "party" or instance.type == "raid")
end
function results.tryPending()
  if not active() then return end
  local d = dungeonDb()
  if not pending and not (d and d.pendingResult) then return end
  if loading or settle > 0 or inCombat() or insideDungeon() then return end
  if pending then results.show(pending.run, pending.resume); return end
  local run = d and d.runs and d.runs[d.pendingResult]
  -- SavedVariables may be shared with alts. Do not pop up another character's run.
  if run and ns.playerName and not (run.players or {})[ns.playerName()] then return end
  if run and run.state == "COMPLETED" and not run.resultCardShown and not run.resultCardDismissed then
    results.show(run)
  elseif d then d.pendingResult = nil end
end

-- Recheck after loading finishes, never at the last boss or during a new pull.
-- Pending IDs and shown/dismissed flags survive /reload in either addon's own SavedVariables.
if CreateFrame then
  local events = CreateFrame("Frame")
  -- Encounter timing stays active in Dungeon.lua. Never create a floating
  -- boss overlay; optional live text belongs only inside the opened Run tab.
  events:RegisterEvent("PLAYER_REGEN_ENABLED")
  events:RegisterEvent("PLAYER_REGEN_DISABLED")
  events:RegisterEvent("PLAYER_LEAVING_WORLD")
  events:RegisterEvent("PLAYER_ENTERING_WORLD")
  events:RegisterEvent("ZONE_CHANGED_NEW_AREA")
  events:SetScript("OnEvent", function(_, event)
    if not active() then return end
    if event == "PLAYER_REGEN_DISABLED" then
      if window and window:IsShown() then pending = {run=results.last,resume=true}; window:Hide() end
    elseif event == "PLAYER_LEAVING_WORLD" then
      loading = true
      if window and window:IsShown() then pending = {run=results.last,resume=true}; window:Hide() end
    elseif event == "PLAYER_ENTERING_WORLD" or event == "ZONE_CHANGED_NEW_AREA" then
      loading = false; settle = 1
    elseif event == "PLAYER_REGEN_ENABLED" then
      results.tryPending()
    end
  end)
  events:SetScript("OnUpdate", function(_, elapsed)
    settle = math.max(0, settle - elapsed); poll = poll + elapsed
    if poll >= 0.5 then poll = 0; results.tryPending(); results.checkCards() end
  end)
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["cards"] = function(args)
  if string.lower(args and args[1] or "") == "reset" then
    local st = settings()
    if st then st.runCardPos = nil; st.duelCardPos = nil; st.shareBarPos = nil; st.raidRecapPos = nil end
    if ns.raidRecap then ns.raidRecap.restorePosition() end
    if window then results.restorePosition(window) end
    if _G.GuildedMilestoneShare and _G.GuildedMilestoneShare.ClearAllPoints then
      _G.GuildedMilestoneShare:ClearAllPoints(); _G.GuildedMilestoneShare:SetPoint("TOP", UIParent, "TOP", 0, -340)
    end
    if _G.GuildedDuelCard and _G.GuildedDuelCard.ClearAllPoints then
      _G.GuildedDuelCard:ClearAllPoints(); _G.GuildedDuelCard:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -110, 330)
    end
    ns.message(L("The result and duel cards are back in their usual place."))
  else
    ns.message(ns.standalone and "/gdg cards reset" or "/guilded cards reset")
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, ns.standalone and "/gdg cards reset - put the result and duel cards back where they start" or "/guilded cards reset - put the result and duel cards back where they start")

ns.onDungeonSummary = results.show
ns.onDungeonResultReady = results.queue
