-- The "Ready to promote" panel and alert for officers (rework of 16 November 2026).
-- Who is ready comes from the Discord bot's rule (GuildedPromotion, written by the companion for officers only):
-- only the members the bot lists in `ready` are offered, and only while their in-game rank is still the rule's
-- starting rank. Without that list the panel falls back to a local rule (rank + days seen on this roster).
-- Nothing is promoted on a timer. When members are ready, a small alert ("N ready to promote") opens this panel;
-- the panel has one Promote button per member and a "Promote next (N left)" button. WoW lets one click run one
-- protected guild action, and RosterTools refuses to stack requests until the roster verified the last one, so
-- the batch is a step-through: one member per click. Each promotion goes through the reviewed RosterTools engine
-- (fresh roster, permission check, audit, verification on the next roster event). The Alt rank is never promoted.
-- (9.5.2) On WoW Forever the panel is in copy mode by default: it copies the game's own /gpromote and /gdemote line, one row per
-- member, and never calls the rank functions (docs/plans/PROMOTION_COPY_MODE.md).
-- Manual helper (19 Nov 2026): WoW Forever refuses addon guild actions, and an alt rank directly above a member
-- would catch the one-step promote. Then the panel only lists who is ready, opens the guild roster and copies names:
-- the officer promotes by hand. The addon never calls a promotion in that mode.
local _, ns = ...
ns = ns or {}
local module = {}
ns.promotion = module
local function L(s) return ns.L and ns.L(s) or s end
local function db() return ns.getDb and ns.getDb() end
local DAY = 86400
module.MAX_TRIES = 3 -- unverified attempts per member and session before the panel stops offering one-click retries
local lastScan, lastUpdate = -1000, -1000
local tried = {} -- character key -> attempts this session; cleared when the roster verified the promotion
local function nowSeconds() return (GetServerTime and GetServerTime()) or (time and time()) or 0 end
local function clock() return GetTime and GetTime() or 0 end
local function bare(name) return ns.normalizeName and ns.normalizeName(name) or name end
local function outOfCombat()
  if type(InCombatLockdown) ~= "function" then return true end
  local ok, value = pcall(InCombatLockdown)
  return ok and not value
end

-- The bot's rule and list, when the officer's companion wrote them.
local function feed()
  local data = _G.GuildedPromotion
  if type(data) == "table" and type(data.ready) == "table" and type(data.fromRank) == "string" and data.fromRank ~= "" then return data end
end
module.feed = feed

-- (9.5.2) WoW Forever refuses addon guild actions even from a click (guild invite, confirmed 23 Nov 2026; notes, chat lines and
-- secure macros before), and the rank functions are protected on every client. So on Forever the panel does not call them: it
-- copies the game's own slash command (/gpromote Name, /gdemote Name: typed by the player, so the game allows them), one row per
-- member. GuildedDB.promoteTry = true brings the direct one-click path back for testing a future client build.
function module.directAllowed()
  local d = db()
  if d and d.promoteTry == true then return true end
  return not (ns.util and ns.util.isForever and ns.util.isForever())
end
local COPY_DAYS = 3
-- Marks that survive a reload: character key -> { from = rank index it was copied at, to = rank index it should reach, at, done }.
local function marks()
  local d = db(); if type(d) ~= "table" then return {} end
  d.promoCopied = type(d.promoCopied) == "table" and d.promoCopied or {}
  return d.promoCopied
end
-- (12 Dec 2026) Who the bot listed ready, and the rank they were going to: character key -> { from, to, at }.
local function seenReady()
  local d = db(); if type(d) ~= "table" then return {} end
  d.promoSeen = type(d.promoSeen) == "table" and d.promoSeen or {}
  return d.promoSeen
end
-- (27 Dec 2026, owner: "the button disappears after 1 of the 3 clicks") A click on the promote or Alt button is waiting until the
-- game's roster shows the new rank. The game answers one roster request per 10 seconds and says nothing about the others, so a
-- roster event counts as "after the click" only from SETTLE seconds on: a rank that is still the same by then was refused, and
-- the step is offered again (MAX_TRIES times, then not for GIVE_UP seconds).
local SETTLE, GIVE_UP = 11, 600
local rosterAt = -math.huge -- server time of the last roster event
local function settled(sent) return rosterAt - (tonumber(sent) or 0) >= SETTLE end
-- What a mark means for a member who is still at the rank it was made at: copied (a line in the copy box), waiting (a click the
-- game has not shown yet), retry (the game did not change the rank), exhausted (refused MAX_TRIES times).
local function markState(m, rank)
  if type(m) ~= "table" or m.from ~= rank then return {} end
  if not m.sent then return { copied = true } end
  if not settled(m.sent) then return { copied = true, waiting = true } end
  if (tonumber(m.tries) or 1) >= module.MAX_TRIES and nowSeconds() - m.sent <= GIVE_UP then return { exhausted = true } end
  return { retry = true }
end
-- One more click for the same rank: how many so far (a new rank, or a pause of GIVE_UP seconds, starts over).
local function countTry(old, rank, at)
  if type(old) ~= "table" or old.from ~= rank or not at or nowSeconds() - at > GIVE_UP then return 1 end
  return (tonumber(old.tries) or 1) + 1
end
local function setMark(item, done)
  local m = marks()
  local old = m[item.key]
  m[item.key] = { from = item.rankIndex, to = item.target, at = nowSeconds(), newMember = item.newMember, done = done or (old and old.done and old.from == item.rankIndex) or nil }
  return m[item.key]
end

function module.rule()
  local f = feed()
  if f then
    local days, level = tonumber(f.minDays), tonumber(f.minLevel)
    local voice = tonumber(f.minVoice)
    return { fromRank = f.fromRank, minDays = days and math.max(0, math.min(365, math.floor(days))) or 7,
      minLevel = level and math.max(0, math.min(100, math.floor(level))) or 0, fromBot = true,
      minVoice = voice and math.max(0, math.min(10080, math.floor(voice))) or nil, requireLink = f.requireLink }
  end
  local d = db() or {}
  local rule = type(d.promotionRule) == "table" and d.promotionRule or {}
  local days = tonumber(rule.minDays)
  return { fromRank = type(rule.fromRank) == "string" and rule.fromRank ~= "" and rule.fromRank or "Initiate", minDays = days and math.max(0, math.min(365, math.floor(days))) or 7, minLevel = 0 }
end

function module.setRule(fromRank, minDays)
  local d = db(); if not d then return false end
  local tools = ns.rosterTools
  if tools and tools.isAltRank and tools.isAltRank(fromRank) then return false end
  d.promotionRule = d.promotionRule or {}
  if type(fromRank) == "string" and fromRank ~= "" and #fromRank <= 40 then d.promotionRule.fromRank = fromRank end
  if tonumber(minDays) then d.promotionRule.minDays = math.max(0, math.min(365, math.floor(tonumber(minDays)))) end
  return true
end

local function ruleLine(rule)
  if rule.minLevel and rule.minLevel > 0 then return string.format(L("Rule: rank %s for %d+ days, level %d+."), rule.fromRank, rule.minDays, rule.minLevel) end
  return string.format(L("Rule: rank %s for %d+ days."), rule.fromRank, rule.minDays)
end

-- The rule in one line, from the feed's values (nothing hardcoded): "Promotions need a linked character, 7 days at
-- Initiate and 3 h of voice in total." Only the parts the feed carries are named.
local function requirementLine(rule)
  if not rule.fromBot then return "" end
  local parts = {}
  if rule.requireLink == true then parts[#parts + 1] = L("a linked character") end
  parts[#parts + 1] = string.format(L("%d days at %s"), rule.minDays, rule.fromRank)
  if rule.minVoice and rule.minVoice > 0 then
    local m = rule.minVoice
    parts[#parts + 1] = (m % 60 == 0) and string.format(L("%d h of voice in total"), m / 60) or string.format(L("%d min of voice in total"), m)
  end
  return string.format(L("Promotions need %s."), table.concat(parts, ", "))
end
module.requirementLine = function() return requirementLine(module.rule()) end

-- Remember when each member's current rank was first seen on this roster. A changed rank starts over, except a move out of
-- an alt rank into a real rank (2 Dec 2026): a new member who landed in the Alt rank keeps the date they joined.
function module.observe()
  local tools = ns.rosterTools
  if not tools or not tools.authorized() then return end
  local d = db(); if not d then return end
  local snapshot = tools.snapshot(); if not snapshot then return end
  d.rankSince = type(d.rankSince) == "table" and d.rankSince or {}
  local at = nowSeconds()
  for key, row in pairs(snapshot.rows) do
    local seen = d.rankSince[key]
    if not seen or seen.rank ~= row.rankName then
      local keep = seen and type(seen.since) == "number" and tools.isAltRank(seen.rank) and not tools.isAltRank(row.rankName)
      d.rankSince[key] = { rank = row.rankName, since = keep and seen.since or at }
    end
  end
  for key in pairs(d.rankSince) do if not snapshot.rows[key] then d.rankSince[key] = nil end end
end

local function keySet(list)
  local out = {}
  for _, name in ipairs(list or {}) do
    if type(name) == "string" then out[bare(name) or name] = true end
  end
  return out
end

-- ----- alts and main changes (owner request, 20 Nov 2026; safety review the same day) ------------------------
-- Alt evidence: the bot's `alts` list, which it builds only from a main a member or officer CHOSE (never from a flag
-- that is just the first linked character). A guild/officer note that STARTS with alt / alt of / reroll / twink is shown
-- as information ("maybe an alt") with no button, and never takes anyone out of the promotion list. No officer-level rank is
-- ever offered (the officer ranks of /guilded officer, default 0 and 1, or a rank named like an officer), nor the officer's own characters. The move goes to the guild's
-- Alt rank only when a rank whose name passes isAltRank exists; otherwise the officer does it by hand. A demotion needs
-- an explicit second click (armed for ARM_SECONDS). A main change (`swaps`) is a pair: the new main gets the old main's
-- rank, then the old main goes to the Alt rank.
local NOTE_WORDS = { "^%s*alts?%f[%A]", "^%s*reroll%f[%A]", "^%s*re%-roll%f[%A]", "^%s*twinks?%f[%A]", "^%s*r\195\169roll%f[%A]" }
local function noteSaysAlt(note)
  if type(note) ~= "string" or note == "" then return false end
  local t = note:lower()
  for _, pattern in ipairs(NOTE_WORDS) do if t:find(pattern) then return true end end
  return false
end
module.noteSaysAlt = noteSaysAlt
local ARM_SECONDS = 15
local armed -- { key = lowercase name, at = clock } after the first click of a demotion

local function altMap()
  local f, out = feed(), {}
  if f and type(f.alts) == "table" then
    for _, e in ipairs(f.alts) do
      if type(e) == "table" and type(e.name) == "string" then out[bare(e.name) or e.name] = type(e.main) == "string" and e.main or "?" end
    end
  end
  return out
end

-- Where the rules allow a move: below the acting officer, below every officer-level rank, strictly above the Alt rank.
local function officerMax()
  local d = db()
  local ranks = d and type(d.settings) == "table" and type(d.settings.officerRanks) == "table" and d.settings.officerRanks or { [0] = true, [1] = true }
  local max = 1
  for rank, on in pairs(ranks) do if on and type(rank) == "number" and rank > max then max = rank end end
  return max
end
local OFFICER_NAMES = { "officer", "officier", "guild master", "co-gm", "co gm", "chief", "chef", "leader", "ma\195\174tre" }
local function officerNamed(rankName)
  local n = type(rankName) == "string" and rankName:lower() or ""
  for _, word in ipairs(OFFICER_NAMES) do if n:find(word, 1, true) then return true end end
  return n == "gm"
end
local function limits(snapshot)
  return officerMax(), ns.rosterTools.altRankIndex(snapshot)
end
local function movable(snapshot, row, officer, dest)
  return officer ~= nil and dest ~= nil and row.key ~= snapshot.actor.key and row.rank > snapshot.actor.rank and row.rank > officer
    and not officerNamed(row.rankName) and row.rank < dest
end

-- (11 Dec 2026, owner: "a button to change people to alt") An alt that joined lands in the guild's lowest rank (Initiate,
-- below Alt): it moves UP to Alt, one /gpromote per rank. Never from a Mute rank (put there on purpose) or an officer rank.
local function belowAlt(snapshot, row, officer, dest)
  local tools = ns.rosterTools
  return officer ~= nil and dest ~= nil and row.key ~= snapshot.actor.key and row.rank > dest and row.rank > officer
    and not officerNamed(row.rankName) and (not (tools.isMuteRank and tools.isMuteRank(row.rankName)) or module.altMoving(row.key))
end
-- Moves sent by the Alt button wait here until the roster shows the Alt rank (or 10 minutes pass): a roster that shows
-- a half-done move (one rank of three) must never offer the rest again and push the character past the Alt rank.
local ALT_WAIT = GIVE_UP
local ALT_KEEP = COPY_DAYS * DAY -- as long as a promotion is remembered
local function altSentStore()
  local d = db()
  if type(d) ~= "table" then return {} end
  if type(d.altMoves) ~= "table" then d.altMoves = {} end
  return d.altMoves
end
-- A character the Alt button moved: waits while the roster still shows the rank it had (one step per click). Once the rank
-- changed, the next step is offered; the same when the game refused the step (27 Dec 2026: it used to wait the whole 10 minutes).
-- The entry stays for 3 days as proof that this character was moved on purpose, so an alt left in a Mute rank on its way up to
-- Alt is still offered (a Mute rank is otherwise never touched).
function module.altPending(key, row)
  local m = altSentStore()[key]
  if type(m) ~= "table" then return false end
  local age = nowSeconds() - (tonumber(m.at) or 0)
  if age > ALT_KEEP or (row and row.rank == m.to) then altSentStore()[key] = nil; return false end
  if row and row.rank ~= m.from then return false end
  if settled(m.at) and (tonumber(m.tries) or 1) < module.MAX_TRIES then return false end
  return age <= ALT_WAIT
end
function module.altMoving(key)
  local m = altSentStore()[key]
  return type(m) == "table" and nowSeconds() - (tonumber(m.at) or 0) <= ALT_KEEP
end
-- (27 Dec 2026) A main change under way: new main's key -> { from = old main's key, rank = the rank to give, at }. One click moves
-- both characters one rank, so without it the old main's rank was already lower (or Alt) when the new main's next step was
-- worked out, and the new main stopped half way, often in a Mute rank.
local function swapGoals()
  local d = db()
  if type(d) ~= "table" then return {} end
  if type(d.swapGoals) ~= "table" then d.swapGoals = {} end
  return d.swapGoals
end
local function swapGoal(toKey, fromKey)
  local g = swapGoals()[toKey]
  if type(g) == "table" and type(g.rank) == "number" and nowSeconds() - (tonumber(g.at) or 0) <= ALT_KEEP and (fromKey == nil or g.from == fromKey) then return g end
end
-- Pairs still to do: { { to = row, from = row, rankName, rankIndex, needGive } }. Nothing when there is no Alt rank, the old
-- main is outside the allowed ranks or already in the Alt rank, or either character is the officer's own. A pair the Alt button
-- started goes on until the new main has the rank, also when the old main is in Alt already or the bot no longer lists the pair.
function module.swaps()
  local f, tools = feed(), ns.rosterTools
  local out = {}
  if not f or not tools or not tools.authorized() then return out end
  local snapshot = tools.snapshot(); if not snapshot then return out end
  local fromIdx, dest = limits(snapshot)
  local seen = {}
  local function add(toKey, fromKey)
    local toRow, fromRow = snapshot.rows[toKey], snapshot.rows[fromKey]
    if seen[toKey] or not toRow or not fromRow or toRow.key == fromRow.key or toRow.key == snapshot.actor.key then return end
    seen[toKey] = true
    local goal = swapGoal(toRow.key, fromRow.key)
    if goal and toRow.rank <= goal.rank and fromRow.rank == dest then swapGoals()[toRow.key] = nil; return end
    local rank = goal and goal.rank or fromRow.rank
    local give = toRow.rank > rank
    if (movable(snapshot, fromRow, fromIdx, dest) or (goal and give and dest ~= nil and fromRow.rank == dest)) and toRow.rank > snapshot.actor.rank
      and rank > snapshot.actor.rank and not module.altPending(fromRow.key, fromRow) and not module.altPending(toRow.key, toRow) then
      out[#out + 1] = { to = toRow, from = fromRow, rankName = goal and snapshot.rankNames[rank + 1] or fromRow.rankName, rankIndex = rank, needGive = give }
    end
  end
  for _, e in ipairs(type(f.swaps) == "table" and f.swaps or {}) do
    if type(e) == "table" and type(e.to) == "string" and type(e.from) == "string" then add(bare(e.to) or e.to, bare(e.from) or e.from) end
  end
  for toKey, g in pairs(swapGoals()) do
    if swapGoal(toKey) then add(toKey, g.from) else swapGoals()[toKey] = nil end
  end
  table.sort(out, function(a, b) return a.to.display < b.to.display end)
  return out
end

-- Alts still to move: ({ { key, name, display, main, hint, rankName } }, alreadyInAltRank). Bot alts first; note hints
-- (hint = true) are information only. Excludes the old and new mains of a pending swap.
function module.alts()
  local tools = ns.rosterTools
  if not tools or not tools.authorized() then return {}, 0 end
  local snapshot = tools.snapshot(); if not snapshot then return {}, 0 end
  local fromIdx, dest = limits(snapshot)
  local map, inSwap = altMap(), {}
  for _, s in ipairs(module.swaps()) do inSwap[s.from.key] = true; inSwap[s.to.key] = true end
  local out, done = {}, 0
  for key, row in pairs(snapshot.rows) do
    if key ~= snapshot.actor.key and not inSwap[key] then
      local main = map[key]
      local hint = main == nil and (noteSaysAlt(row.public) or noteSaysAlt(row.officer))
      if main ~= nil and dest ~= nil and row.rank == dest then done = done + 1
      elseif main ~= nil and module.altPending(key, row) then -- sent, waiting for the roster: not listed, not counted
      elseif main ~= nil and (movable(snapshot, row, fromIdx, dest) or belowAlt(snapshot, row, fromIdx, dest)) then
        out[#out + 1] = { key = key, name = row.name, display = row.display, main = main, hint = false, rankName = row.rankName,
          rankIndex = row.rank, steps = math.abs(dest - row.rank), up = row.rank > dest }
      elseif hint and row.rank > snapshot.actor.rank and (dest == nil or row.rank < dest) then
        out[#out + 1] = { key = key, name = row.name, display = row.display, hint = true, rankName = row.rankName }
      end
    end
  end
  table.sort(out, function(a, b) if a.hint ~= b.hint then return not a.hint end return a.display < b.display end)
  return out, done
end

-- (27 Dec 2026) Characters the Alt button moved whose new rank the game has not shown yet (or refused MAX_TRIES times): they keep
-- their row, so the click does not look lost. { { key, display, exhausted, toName, left } }.
function module.altMoves()
  local tools, out = ns.rosterTools, {}
  local snapshot = tools and tools.authorized() and tools.snapshot(); if not snapshot then return out end
  for key, m in pairs(altSentStore()) do
    local row = snapshot.rows[key]
    if row and module.altPending(key, row) then
      local step = m.to < row.rank and -1 or 1
      out[#out + 1] = { key = key, display = row.display, exhausted = settled(m.at), toName = snapshot.rankNames[row.rank + step + 1], left = math.abs(row.rank - m.to) - 1 }
    end
  end
  table.sort(out, function(a, b) return a.display < b.display end)
  return out
end

-- Rows the bot says are alts or part of a main change: never offered for promotion. Notes do NOT exclude anyone.
local function altKeys(snapshot)
  local keys, map = {}, altMap()
  for key in pairs(map) do keys[key] = true end
  for _, s in ipairs(module.swaps()) do keys[s.to.key] = true; keys[s.from.key] = true end
  for key in pairs(altSentStore()) do if module.altPending(key, snapshot.rows[key]) then keys[key] = true end end -- moved by the Alt button, not shown yet
  return keys
end

-- ----- new members in the Alt rank (owner, 2 Dec 2026) ----------------------------------------------------------
-- WoW puts every invite in the lowest rank; in a guild whose lowest rank is Alt, new members land there and the rule (which
-- starts at the rule's rank, "Initiate") never saw them. The bot lists them in `newMembers`: a character at an alt rank that
-- is a member's main or only character in the guild, or an unclaimed roster character. Real alts (a main in the guild) are
-- never in it. The panel offers to move each one up to the rule's starting rank (on WoW Forever: copy /gpromote, once per
-- rank). Only rows still at an alt rank (isAltRank), below the officer ranks and the acting officer, not on the bot's alt
-- list and without a note that says alt. Their days count from joining (module.observe and the bot keep the date).
-- (11 Dec 2026, owner) Only when the Alt rank is the guild's LOWEST rank: that is the only case where WoW puts joiners there.
-- Once Initiate is the bottom rank (the owner's ladder since 9 Dec), new members join straight into Initiate, and whoever sits
-- in Alt was put there on purpose (an alt nobody linked yet): never "move to Initiate".
local function joinRank(snapshot, row)
  return type(snapshot.ranks) == "number" and row.rank == snapshot.ranks - 1
end
module.joinRank = joinRank
local function fromRankIndex(snapshot)
  local want = tostring(module.rule().fromRank or ""):lower()
  for i = 0, (snapshot.ranks or 1) - 1 do
    local n = snapshot.rankNames and snapshot.rankNames[i + 1]
    if type(n) == "string" and n:lower() == want then return i end
  end
end
function module.newMembers()
  local f, tools = feed(), ns.rosterTools
  local out = {}
  if not f or type(f.newMembers) ~= "table" or not tools or not tools.authorized() or not tools.isAltRank then return out end
  local snapshot = tools.snapshot(); if not snapshot then return out end
  local officer, target, alts, at = officerMax(), fromRankIndex(snapshot), altMap(), nowSeconds()
  for _, e in ipairs(f.newMembers) do
    local row = type(e) == "table" and type(e.name) == "string" and snapshot.rows[bare(e.name) or e.name]
    if row and row.key ~= snapshot.actor.key and tools.isAltRank(row.rankName) and joinRank(snapshot, row) and row.rank > snapshot.actor.rank and row.rank > officer
      and not officerNamed(row.rankName) and alts[row.key] == nil and not noteSaysAlt(row.public) and not noteSaysAlt(row.officer) then
      local dest = target
      if dest == nil or dest >= row.rank then dest = tools.promoteTarget(snapshot, row) end
      if dest > snapshot.actor.rank and dest > officer and not tools.isAltRank(snapshot.rankNames and snapshot.rankNames[dest + 1]) then
        local m = marks()[row.key]
        local live = m ~= nil and m.from == row.rank and m.to == dest and at - (m.at or 0) <= COPY_DAYS * DAY
        local state = live and markState(m, row.rank) or {}
        if not (live and m.done) then
          local days = tonumber(e.days)
          out[#out + 1] = { key = row.key, name = row.name, display = row.display, rank = row.rankName, rankIndex = row.rank, target = dest,
            steps = math.max(1, row.rank - dest), days = days and math.max(0, math.floor(days)) or nil, readyAfter = e.ready == true, newMember = true,
            copied = state.copied or false, waiting = state.waiting, retry = state.retry, exhausted = state.exhausted or false, nextName = snapshot.rankNames and snapshot.rankNames[row.rank] or nil }
        end
      end
    end
  end
  table.sort(out, function(a, b) if (a.days or -1) ~= (b.days or -1) then return (a.days or -1) > (b.days or -1) end return a.display < b.display end)
  return out
end
-- What the row says about its next click (27 Dec 2026): waiting for the game, refused, or the rank the click leads to.
local function stepText(item)
  if item.waiting then return " - " .. string.format(L("moving to %s, waiting for the game"), tostring(item.nextName or item.toName or "?")) end
  if item.copied then return " - " .. L("copied, waiting") end
  if item.exhausted then
    local ok, may = pcall(function() return CanGuildPromote() end)
    return " - " .. ((ok and may == false) and L("your guild rank cannot promote members") or L("Tried several times; promote from the guild roster."))
  end
  if item.retry then return " - " .. string.format(L("still %s: click again"), tostring(item.rank or "?")) end
  return ""
end
local function newMemberText(item)
  local text = item.days and string.format(L("%s - %d days in the guild"), item.display, item.days) or string.format(L("%s - no Discord link"), item.display)
  if item.readyAfter then text = text .. " - " .. L("ready for the next rank after the move") end
  if item.steps and item.steps > 1 and not item.waiting then text = text .. " - " .. string.format(L("%d clicks left"), item.steps) end
  return text .. stepText(item)
end
module.newMemberText = newMemberText

local ALT_MANUAL_LINE = "Copy the command, paste it in chat and press Enter, once per rank. The list updates when the roster changes."
-- One rank change, one click: the same reviewed path a promotion uses (fresh roster, permission check, audit, verification,
-- rank-number base calibration, per-build refusal memory). `dest` is a rank index.
function module.changeRank(name, dest)
  local tools = ns.rosterTools
  if not module.directAllowed() then return false, L(ALT_MANUAL_LINE) end
  if not tools or not tools.authorized() then return false, L("Current officer access is required.") end
  if type(name) ~= "string" or name == "" or name:find("[\t\r\n]") then return false, L("Unknown or ambiguous character.") end
  if tools.isBlocked and tools.isBlocked("setrank") then return false, L(ALT_MANUAL_LINE) end
  if tools.plan and tools.plan.pending then return false, L("Wait for the roster to confirm the previous promotion.") end
  local plan, err = tools.preview("character\taction\tvalue\n" .. name .. "\tsetrank\t" .. tostring(dest))
  if not plan then return false, L(err or "Not applied. Check the preview and confirmation.") end
  if plan.blocked then tools.cancel(); return false, L(plan.rows[1] and plan.rows[1].status or "Permission or rank hierarchy prevents this action.") end
  if not tools.confirm(plan.phrase) then tools.cancel(); return false, L("Not applied. Check the preview and confirmation.") end
  local ok, message = tools.step()
  if not ok then return false, L(message or "Not applied. Check the preview and confirmation.") end
  module.followRoster(true)
  return true, L("Rank change requested. Wait for the roster to confirm it before the next one.")
end

-- True while the first click of this demotion is still waiting for its confirming click.
function module.isArmed(name)
  return armed ~= nil and type(name) == "string" and armed.key == name:lower() and clock() - armed.at <= ARM_SECONDS and clock() >= armed.at
end

-- Moving a character to the Alt rank is a demotion: the first click only arms it, the second click (within ARM_SECONDS)
-- sends it. Refused without an alt-named rank, and into the last rank before the rank numbering has been calibrated.
function module.moveToAlt(name)
  local tools = ns.rosterTools
  if not module.directAllowed() then return false, L(ALT_MANUAL_LINE) end
  local snapshot = tools and tools.authorized() and tools.snapshot()
  if not snapshot then return false, L("Refresh the full guild roster first.") end
  local dest = tools.altRankIndex(snapshot)
  if dest == nil then return false, L(ALT_MANUAL_LINE) end
  if type(name) ~= "string" or name == "" then return false, L("Unknown or ambiguous character.") end
  -- Only what this window lists: a bot alt in the allowed ranks, or the old main of a pending swap. Never a note hint or an officer.
  local listed = false
  for _, a in ipairs((module.alts())) do if not a.hint and a.name:lower() == name:lower() then listed = true end end
  for _, w in ipairs(module.swaps()) do if w.from.name:lower() == name:lower() then listed = true end end
  if not listed then return false, L("Unknown or ambiguous character.") end
  if dest == (snapshot.ranks or 0) - 1 and select(2, tools.rankBase()) ~= true then
    return false, L("Promote someone once first so Guilded can check the rank numbering for this game build, or set the rank from the guild roster.")
  end
  if not module.isArmed(name) then
    armed = { key = name:lower(), at = clock() }
    return false, string.format(L("Click again within %d seconds to confirm: move %s to the Alt rank."), ARM_SECONDS, name)
  end
  armed = nil
  return module.changeRank(name, dest)
end

-- A swap's next step: give the new main the old main's rank first (unless it already ranks as high), then the old main to Alt.
function module.swapStep(swap)
  if swap.needGive then return module.changeRank(swap.to.name, swap.rankIndex) end
  return module.moveToAlt(swap.from.name)
end

function module.altsText()
  local lines = {}
  for _, s in ipairs(module.swaps()) do
    lines[#lines + 1] = string.format(L("%s is now the main (was %s): give rank %s, then move %s to Alt"), s.to.display, s.from.display, tostring(s.rankName), s.from.display)
  end
  local alts, done = module.alts()
  for _, a in ipairs(alts) do
    lines[#lines + 1] = a.hint and string.format(L("%s - maybe an alt (note says alt) (%s)"), a.display, tostring(a.rankName)) or string.format(L("%s - alt of %s (%s)"), a.display, tostring(a.main), tostring(a.rankName))
  end
  if done > 0 then lines[#lines + 1] = string.format(L("%d alts already in the Alt rank"), done) end
  if #lines == 0 then lines[1] = L("No alts to move.") end
  return table.concat(lines, "\n")
end

-- A member whose own rank is an alt rank: never promote. (Until 17 Nov 2026 this also refused when the rank one
-- step up was an alt rank, which dropped every Initiate in a guild that keeps Alt between Member and Initiate;
-- RosterTools now skips the alt rank and lands the promotion on the next real rank.)
local function altInvolved(snapshot, row)
  local tools = ns.rosterTools
  if not tools or not tools.isAltRank then return false end
  return tools.isAltRank(row.rankName) or (tools.isMuteRank ~= nil and tools.isMuteRank(row.rankName)) -- (8 Dec 2026) Mute: never promoted either
end

-- Manual mode: this client refuses addon rank changes (remembered per client build), or an alt rank sits directly
-- above a ready member. `ready` is the list module.ready() returned (optional).
function module.manual(ready)
  local tools = ns.rosterTools
  if not module.directAllowed() then return true end
  if tools and tools.isBlocked and tools.isBlocked("promote") then return true end
  if ready then for _, item in ipairs(ready) do if item.altInWay then return true end end end
  return false
end
local MANUAL_LINE = "Copy the command, paste it in chat and press Enter. The list updates when the roster changes."
function module.openGuildRoster()
  if not outOfCombat() then return false, L("Promote next: not while in combat.") end
  for _, name in ipairs({ "ToggleGuildFrame", "ToggleCommunitiesFrame" }) do
    local fn = _G[name]
    if type(fn) == "function" and pcall(fn) then return true end
  end
  local host = _G.CommunitiesFrame or _G.GuildFrame
  if host and type(_G.ShowUIPanel) == "function" and pcall(_G.ShowUIPanel, host) then return true end
  if host and host.Show and pcall(host.Show, host) then return true end
  return false, L("Open the guild roster with the J key.")
end

local function levelOf(row)
  if GetGuildRosterInfo then
    local ok, _, _, _, lvl = pcall(GetGuildRosterInfo, row.index)
    if ok and type(lvl) == "number" then return lvl end
  end
end

-- The rest of the ladder (8 Dec 2026): the bot's `steps` (Member -> Veteran, Veteran -> Raider, ...), keyed by the lowercase starting
-- rank. A step counts only when the guild has a rank named `toRank` above the starting rank, below the officer ranks, and not an
-- Alt or Mute rank: then its `ready` members are offered with that rank as the target (on Forever: /gpromote once per rank).
local function rankIndexOf(snapshot, name)
  local want = type(name) == "string" and name:lower() or nil
  if not want then return nil end
  for i = 0, (snapshot.ranks or 1) - 1 do
    local n = snapshot.rankNames and snapshot.rankNames[i + 1]
    if type(n) == "string" and n:lower() == want then return i end
  end
end
local function stepMap(snapshot)
  local f, tools, out = feed(), ns.rosterTools, {}
  if not f or type(f.steps) ~= "table" or not tools then return out end
  local officer = officerMax()
  local base = tostring(module.rule().fromRank or ""):lower()
  for _, s in ipairs(f.steps) do
    if type(s) == "table" and type(s.fromRank) == "string" and type(s.toRank) == "string" and s.fromRank:lower() ~= base and not out[s.fromRank:lower()] then
      local from, target = rankIndexOf(snapshot, s.fromRank), rankIndexOf(snapshot, s.toRank)
      local skip = tools.isSkippedRank or tools.isAltRank
      if from and target and target < from and target > officer and not officerNamed(s.toRank) and not skip(s.toRank) and not skip(s.fromRank) then
        local minLevel = tonumber(s.minLevel) or 0
        out[s.fromRank:lower()] = { fromRank = s.fromRank, toRank = s.toRank, target = target, minLevel = minLevel, ready = keySet(s.ready), waiting = type(s.waiting) == "table" and s.waiting or {} }
      end
    end
  end
  return out
end
module.stepMap = stepMap

-- (27 Dec 2026) A character on the way to Member whom the bot now lists as an alt: the climb ends at the Alt rank. The Alt button
-- takes over, also from a Mute rank, where nothing would have offered the character again.
local function adoptAlts(snapshot)
  local dest = ns.rosterTools.altRankIndex(snapshot)
  for key in pairs(altMap()) do
    local row, m, seen = snapshot.rows[key], marks()[key], seenReady()[key]
    if type(m) == "table" and (m.from or 0) <= (m.to or -1) then m = nil end -- only a climb
    if row and dest and (m or seen) then
      local at = nowSeconds()
      local moved = row.rank < (m and m.from or seen.from or 0) or (m and m.sent) -- still at the joiner rank: an ordinary alt
      if moved and row.rank > dest and at - (m and m.at or seen.at or 0) <= ALT_KEEP and not module.altMoving(key) then
        altSentStore()[key] = { from = m and m.sent and m.from == row.rank and row.rank or -1, to = dest, at = m and m.sent or at, tries = m and m.tries or nil }
      end
      marks()[key], seenReady()[key] = nil, nil
    end
  end
end

-- Who is ready now: { { key, name, display, days, level, rank, fromBot, exhausted, toRank } }, longest at the rank first.
-- With the bot's list, ONLY its `ready` members at the rule's starting rank. Without it, the local rule.
function module.ready()
  local tools = ns.rosterTools
  if not tools or not tools.authorized() then return nil, L("Current officer access is required.") end
  local snapshot, err = tools.snapshot()
  if not snapshot then return nil, L(err or "Refresh the full guild roster first.") end
  local d0 = db()
  if d0 and (type(d0.rankSince) ~= "table" or next(d0.rankSince) == nil) then module.observe() end -- afterwards the roster listener keeps it current (60 s throttle)
  local d, rule, f = db() or {}, module.rule(), feed()
  local fromBot = f and keySet(f.ready) or {}
  local out, at = {}, nowSeconds()
  local stats = { rows = 0, atRank = 0, wrongRank = 0, self = 0, alt = 0, notListed = 0, tooLow = 0, listed = 0, fromRank = rule.fromRank, bot = f ~= nil, botNames = 0, botMissing = 0, noTarget = 0 }
  local altSkip = altKeys(snapshot)
  adoptAlts(snapshot)
  local shown = {} -- members the rule's own loop listed
  local steps = f and stepMap(snapshot) or {}
  module.lastStats = stats
  if f then for _ in pairs(fromBot) do stats.botNames = stats.botNames + 1 end
    for k in pairs(fromBot) do if not snapshot.rows[k] then stats.botMissing = stats.botMissing + 1 end end end
  for key, row in pairs(snapshot.rows) do
    stats.rows = stats.rows + 1
    local base = row.rankName:lower() == rule.fromRank:lower()
    local step = not base and steps[row.rankName:lower()] or nil
    if not base and not step then stats.wrongRank = stats.wrongRank + 1
    elseif row.key == snapshot.actor.key then stats.self = stats.self + 1
    elseif altInvolved(snapshot, row) or altSkip[key] then stats.alt = stats.alt + 1
    elseif step and (step.target >= row.rank or step.target <= snapshot.actor.rank) then stats.noTarget = stats.noTarget + 1
    elseif not step and tools.promoteTarget and tools.promoteTarget(snapshot, row) <= snapshot.actor.rank then stats.noTarget = stats.noTarget + 1
    else
      stats.atRank = stats.atRank + 1
      local seen = d.rankSince and d.rankSince[key]
      local days = seen and seen.rank == row.rankName and math.floor((at - seen.since) / DAY) or 0
      local level = levelOf(row)
      local listed = (step and step.ready[key] == true) or (not step and fromBot[key] == true)
      local minLevel = step and step.minLevel or rule.minLevel
      local take
      if f then take = listed and (minLevel == 0 or not level or level >= minLevel)
      else take = days >= rule.minDays end
      if not take then
        if f and not listed then stats.notListed = stats.notListed + 1 else stats.tooLow = stats.tooLow + 1 end
      else
        stats.listed = stats.listed + 1
        local target = step and step.target or (tools.promoteTarget and tools.promoteTarget(snapshot, row)) or row.rank - 1
        if listed then seenReady()[key] = { from = row.rank, to = target, at = at } end
        local m = marks()[key]
        if m and (m.from ~= row.rank or at - (m.at or 0) > COPY_DAYS * DAY) then marks()[key] = nil; m = nil end
        if m and m.done then stats.doneHidden = (stats.doneHidden or 0) + 1
        else
          local state = markState(m, row.rank)
          out[#out + 1] = { key = key, name = row.name, display = row.display, days = days, level = level, rank = row.rankName, fromBot = listed, exhausted = state.exhausted or (tried[key] or 0) >= module.MAX_TRIES,
            toName = snapshot.rankNames and snapshot.rankNames[target + 1] or nil,
            altInWay = tools.altInWay and not tools.canSetRank() and tools.altInWay(snapshot, row) or false,
            rankIndex = row.rank, target = target, steps = math.max(1, row.rank - target), copied = state.copied or false, waiting = state.waiting, retry = state.retry, toRank = step and step.toRank or nil }
          shown[key] = true
        end
      end
    end
  end
  -- A copied promotion that passed through an alt rank on its way (two /gpromote steps): the member now sits in the alt rank,
  -- so the loop above skipped them. Offer the next step until they reach the rank asked for.
  for key, m in pairs(marks()) do
    local row = snapshot.rows[key]
    local up = type(m) == "table" and (m.from or 0) > (m.to or -1)
    local toName = type(m) == "table" and snapshot.rankNames and m.to and snapshot.rankNames[m.to + 1] or nil
    if type(m) ~= "table" or not row or not m.to or at - (m.at or 0) > COPY_DAYS * DAY or row.rank == m.to
      or (up and row.rank > m.from) or (not up and (row.rank < m.from or row.rank > m.to)) then marks()[key] = nil
    elseif row.rank == m.from and not m.done and not shown[key] and not m.newMember and not altSkip[key] then
      -- (27 Dec 2026) The click from a rank in between (Mute, Alt) keeps its row while the game has not shown the next rank, and
      -- is offered again when the game refused it. The row used to go away with the click, and the button with it.
      local state = markState(m, row.rank)
      out[#out + 1] = { key = key, name = row.name, display = row.display, days = 0, rank = row.rankName, fromBot = false, continuing = true, demote = not up or nil,
        exhausted = state.exhausted or false, copied = state.copied or false, waiting = state.waiting, retry = state.retry,
        rankIndex = row.rank, target = m.to, steps = math.abs(row.rank - m.to), toName = toName }
    elseif up and row.rank < m.to and not m.done and m.to > snapshot.actor.rank then
      -- (12 Dec 2026, owner: "a button to fix a mistake if not at right rank") A member Guilded promoted who ends up above the rank
      -- asked for (an extra press, a line typed by hand) gets a Fix row that demotes back to it, one rank per press. A fix that
      -- overshoots downwards is not fixed again, so the two can never ping-pong.
      out[#out + 1] = { key = key, name = row.name, display = row.display, days = 0, rank = row.rankName, fromBot = false, exhausted = false, continuing = true,
        demote = true, rankIndex = row.rank, target = m.to, steps = m.to - row.rank, copied = false, toName = toName }
    elseif up and row.rank < m.from and not m.done then
      -- (11 Dec 2026, owner: "make sure the promotions go with the proper ranks") One step per press: the next step is offered once
      -- the roster shows the member half way (Mute or Alt), never before, so a press can't push them past the rank asked for.
      out[#out + 1] = { key = key, name = row.name, display = row.display, days = 0, rank = row.rankName, fromBot = false, exhausted = false, continuing = true,
        rankIndex = row.rank, target = m.to, steps = row.rank - m.to, copied = false, toName = toName }
    elseif not up and row.rank > m.from and not m.done then
      out[#out + 1] = { key = key, name = row.name, display = row.display, days = 0, rank = row.rankName, fromBot = false, exhausted = false, continuing = true,
        demote = true, rankIndex = row.rank, target = m.to, steps = m.to - row.rank, copied = false, toName = toName }
    end
  end
  -- (12 Dec 2026, owner: "I had to enter it manually 3 times") A member the bot listed ready who now sits half way, in an Alt or
  -- Mute rank between the joiner rank and Member, because a step was typed by hand or a press was missed: nothing else offers
  -- the rest of the climb (the bot lists only the joiner rank), so the remembered ready entry offers it, one step per press.
  local skipped = tools.isSkippedRank or tools.isAltRank
  for key, seen in pairs(seenReady()) do
    local row = snapshot.rows[key]
    if type(seen) ~= "table" or not row or at - (seen.at or 0) > COPY_DAYS * DAY or row.rank <= (seen.to or -1) or row.rank > (seen.from or 0) then seenReady()[key] = nil
    elseif row.rank < seen.from and not marks()[key] and not altSkip[key] and skipped and skipped(row.rankName) and seen.to > snapshot.actor.rank then
      out[#out + 1] = { key = key, name = row.name, display = row.display, days = 0, rank = row.rankName, fromBot = true, exhausted = false, continuing = true,
        rankIndex = row.rank, target = seen.to, steps = row.rank - seen.to, copied = false, toName = snapshot.rankNames and snapshot.rankNames[seen.to + 1] or nil }
    end
  end
  for _, item in ipairs(out) do item.nextName = snapshot.rankNames and snapshot.rankNames[item.rankIndex + (item.demote and 2 or 0)] or nil end
  table.sort(out, function(a, b)
    if (a.continuing or false) ~= (b.continuing or false) then return a.continuing == true end
    if a.days ~= b.days then return a.days > b.days end return a.display < b.display end)
  return out, rule
end

-- One waiting row's text. The bot's optional reason is "link" and/or "voice:<have min>:<need min>" (old feeds have none).
local function reasonText(code)
  local parts = {}
  for part in tostring(code or ""):gmatch("[^,]+") do
    if part == "link" then parts[#parts + 1] = L("needs link")
    elseif part == "core" then parts[#parts + 1] = L("not in a raid core")
    elseif part:match("^level:%d+:%d+$") then local have, need = part:match("^level:(%d+):(%d+)$"); parts[#parts + 1] = string.format(L("level %d / %d"), tonumber(have), tonumber(need))
    elseif part:match("^raids:%d+:%d+$") then local have, need = part:match("^raids:(%d+):(%d+)$"); parts[#parts + 1] = string.format(L("raids %d / %d"), tonumber(have), tonumber(need))
    else
      local have, need = part:match("^voice:(%d+):(%d+)$")
      if have then
        local function hm(n) n = tonumber(n) or 0; if n >= 60 then return string.format("%d h %02d", math.floor(n / 60), n % 60) end return string.format("%d min", n) end
        parts[#parts + 1] = string.format(L("voice %s / %s"), hm(have), hm(need))
      end
    end
  end
  return table.concat(parts, ", ")
end
local function waitingText(row)
  -- A later ladder step names the rank it leads to: "Bob -> Raider - waiting (not in a raid core)".
  if row.toRank then row = { display = row.display .. " -> " .. row.toRank, daysLeft = row.daysLeft, reason = row.reason } end
  local why = reasonText(row.reason)
  if why == "" then
    if (row.daysLeft or 0) <= 0 then return string.format(L("%s - waiting for the Discord rule"), row.display) end
    return string.format(L("%s - waiting (%d days left)"), row.display, row.daysLeft)
  end
  if (row.daysLeft or 0) > 0 then return string.format(L("%s - waiting (%d days left)"), row.display, row.daysLeft) .. ", " .. why end
  return string.format(L("%s - waiting (%s)"), row.display, why)
end

-- The bot's "not yet" members who are still at the starting rank: { { display, daysLeft } }, soonest first.
function module.waiting()
  local f = feed()
  local tools = ns.rosterTools
  if not f or type(f.waiting) ~= "table" or not tools or not tools.authorized() then return {} end
  local snapshot = tools.snapshot(); if not snapshot then return {} end
  local rule, out = module.rule(), {}
  local altSkip = altKeys(snapshot)
  for _, entry in ipairs(f.waiting) do
    if type(entry) == "table" and type(entry.name) == "string" then
      local row = snapshot.rows[bare(entry.name) or entry.name]
      if row and row.rankName:lower() == rule.fromRank:lower() and not altInvolved(snapshot, row) and not altSkip[row.key] then
        out[#out + 1] = { display = row.display, daysLeft = tonumber(entry.daysLeft) or 0, reason = type(entry.reason) == "string" and entry.reason or nil, classFile = row.classFile }
      end
    end
  end
  -- The later ladder steps' "not yet" members (8 Dec 2026), each naming the rank it leads to.
  for _, step in pairs(stepMap(snapshot)) do
    for _, entry in ipairs(step.waiting) do
      local row = type(entry) == "table" and type(entry.name) == "string" and snapshot.rows[bare(entry.name) or entry.name]
      if row and row.rankName:lower() == step.fromRank:lower() and not altInvolved(snapshot, row) and not altSkip[row.key] then
        out[#out + 1] = { display = row.display, daysLeft = tonumber(entry.daysLeft) or 0, reason = type(entry.reason) == "string" and entry.reason or nil, toRank = step.toRank, classFile = row.classFile }
      end
    end
  end
  table.sort(out, function(a, b) if a.daysLeft ~= b.daysLeft then return a.daysLeft < b.daysLeft end return a.display < b.display end)
  return out
end

-- (11 Dec 2026, owner: "a long ungrouped list ... more stats and better visually") The waiting members in groups by what they
-- still need, the closest first. A group with no link is last and starts folded: it is the longest and the officer cannot
-- act on it in game. { { id, title, rows } }, empty groups left out.
local WAIT_GROUPS = {
  { id = "time", title = "Needs more days" }, { id = "voice", title = "Needs voice time" }, { id = "level", title = "Needs a higher level" },
  { id = "core", title = "Needs a raid core" }, { id = "rule", title = "Waiting for the Discord check" }, { id = "link", title = "Needs a Discord link" },
}
local function waitGroupOf(row)
  local r = tostring(row.reason or "")
  if r:find("link", 1, true) then return "link" end
  if r:find("voice:", 1, true) then return "voice" end
  if r:find("level:", 1, true) then return "level" end
  if r:find("core", 1, true) or r:find("raids:", 1, true) then return "core" end
  if (row.daysLeft or 0) > 0 then return "time" end
  return "rule"
end
function module.waitingGroups(waiting)
  local by = {}
  for _, row in ipairs(waiting or {}) do
    local id = waitGroupOf(row)
    by[id] = by[id] or {}
    by[id][#by[id] + 1] = row
  end
  local out = {}
  for _, g in ipairs(WAIT_GROUPS) do if by[g.id] then out[#out + 1] = { id = g.id, title = L(g.title), rows = by[g.id] } end end
  return out
end
function module.isFolded(id)
  local d = db()
  local folded = type(d) == "table" and type(d.promotionFolded) == "table" and d.promotionFolded or {}
  if folded[id] == nil then return id == "link" end
  return folded[id] == true
end
function module.toggleFold(id)
  local d = db(); if type(d) ~= "table" then return end
  d.promotionFolded = type(d.promotionFolded) == "table" and d.promotionFolded or {}
  d.promotionFolded[id] = not module.isFolded(id)
end
-- A name in its class colour (the roster's class file), plain when the game has no colour for it.
local function classColored(display, classFile)
  local colors = (CUSTOM_CLASS_COLORS or RAID_CLASS_COLORS)
  local c = classFile and type(colors) == "table" and colors[classFile]
  if type(c) == "table" and c.r then
    local r, g, b = ns.util.textRGB(c.r, c.g, c.b)
    return string.format("|cff%02x%02x%02x%s|r", r * 255, g * 255, b * 255, display)
  end
  return display
end
module.classColored = classColored

-- How many members one-click promotion can still offer (the alert count).
function module.actionable()
  local ready = module.ready()
  local n = 0
  if ready then for _, item in ipairs(ready) do if not item.exhausted and not item.copied then n = n + 1 end end end
  return n, ready
end

-- One member, one click: preview, confirm and send the single reviewed action. The next promotion needs the
-- roster to verify this one first (RosterTools refuses to stack requests).
function module.promote(name)
  local tools = ns.rosterTools
  if not module.directAllowed() then return false, L(MANUAL_LINE) end
  if not tools or not tools.authorized() then return false, L("Current officer access is required.") end
  if type(name) ~= "string" or name == "" or name:find("[\t\r\n]") then return false, L("Unknown or ambiguous character.") end
  if tools.isBlocked and tools.isBlocked("promote") then return false, L(tools.blockedMessage("promote")) end
  if tools.plan and tools.plan.pending then return false, L("Wait for the roster to confirm the previous promotion.") end
  local snapshot = tools.snapshot()
  local target
  if snapshot then
    for _, row in pairs(snapshot.rows) do
      if row.name:lower() == name:lower() or row.display:lower() == name:lower() then target = row; break end
    end
    if target and altInvolved(snapshot, target) then return false, L("Alts are never promoted.") end
    if target and tools.altInWay and not tools.canSetRank() and tools.altInWay(snapshot, target) then return false, L(MANUAL_LINE) end
  end
  local plan, err = tools.preview("character\taction\tvalue\n" .. name .. "\tpromote\t")
  if not plan then return false, L(err or "Not applied. Check the preview and confirmation.") end
  if plan.blocked then tools.cancel(); return false, L(plan.rows[1] and plan.rows[1].status or "Permission or rank hierarchy prevents this action.") end
  if not tools.confirm(plan.phrase) then tools.cancel(); return false, L("Not applied. Check the preview and confirmation.") end
  local ok, message = tools.step()
  -- A try counts only when the call was actually issued (sent, or rejected by the game), not when a check refused it.
  if target and (ok or message == "The game rejected the request. Preview again.") then tried[target.key] = (tried[target.key] or 0) + 1 end
  if not ok then return false, L(message or "Not applied. Check the preview and confirmation.") end
  module.followRoster(true)
  return true, L("Promotion requested. Wait for the roster to confirm it before the next one.")
end

-- Copy mode: the game's own command for one rank step. The copy box opens (the player copies it with Ctrl+C and pastes it in
-- chat); the row is marked "copied" until the roster shows the new rank.
function module.promoteLine(item) return (item.demote and "/gdemote " or "/gpromote ") .. tostring(item.display) end
function module.copyLine(line, steps)
  -- (9 Dec 2026) below the panel (when open), so the box no longer covers the list
  local panel = module.panel
  local anchor = panel and panel.IsShown and panel:IsShown() and panel or nil
  if ns.showCopyText then pcall(ns.showCopyText, line, L("Copy with Ctrl+C, then paste in chat"), anchor) end
  if steps and steps > 1 then
    return true, string.format(L("%d steps: paste %s once per rank. The list updates as the roster changes."), steps, line)
  end
  return true, string.format(L("Paste in chat: %s"), line)
end
function module.copyPromote(item)
  if type(item) ~= "table" or not item.display or item.display == "" then return false, L("Unknown or ambiguous character.") end
  if item.rankIndex and item.target then setMark(item) end
  return module.copyLine(module.promoteLine(item), item.steps)
end
-- The command for one alt-section row (a swap's give-rank step is a promotion, everything else moves down to the Alt rank).
function module.altCommand(entry)
  local tools = ns.rosterTools
  local snapshot = tools and tools.snapshot()
  local key = entry.swap and (entry.swap.needGive and entry.swap.to.key or entry.swap.from.key) or entry.alt and entry.alt.key
  local display = entry.swap and (entry.swap.needGive and entry.swap.to.display or entry.swap.from.display) or entry.alt and entry.alt.display
  local row = snapshot and key and snapshot.rows[key]
  if not display then return nil end
  if entry.swap and entry.swap.needGive then
    return "/gpromote " .. display, row and math.max(1, row.rank - entry.swap.rankIndex) or 1
  end
  local dest = snapshot and tools.altRankIndex and tools.altRankIndex(snapshot)
  if row and dest and row.rank > dest then return "/gpromote " .. display, row.rank - dest end
  return "/gdemote " .. display, row and dest and math.max(1, dest - row.rank) or 1
end
-- "Done": the officer promoted the member another way; hide the row until the roster says otherwise.
function module.markDone(item)
  if type(item) ~= "table" or not item.rankIndex or not item.target then return false end
  setMark(item, true)
  return true
end

-- "Promote next": the first member the list still offers. Called from a click only.
function module.promoteNext()
  local _, ready = module.actionable()
  if not ready then return false, L("Refresh the full guild roster first.") end
  if module.manual(ready) then
    for _, item in ipairs(ready) do
      if not item.exhausted and not item.copied then
        local ok, message = module.copyPromote(item)
        return ok, message, item.display
      end
    end
    for _, item in ipairs(module.newMembers()) do -- (9 Dec 2026) then the new members in the Alt rank
      if not item.copied and not item.exhausted then
        local ok, message = module.copyPromote(item)
        return ok, message, item.display
      end
    end
    for _, item in ipairs(ready) do if item.waiting then return false, L("Wait for the game to show the last rank change.") end end
    return false, L("Nobody is ready to promote yet.")
  end
  for _, item in ipairs(ready) do
    if not item.exhausted and not item.altInWay then
      local ok, message = module.promote(item.name)
      return ok, message, item.display
    end
  end
  return false, L("Nobody is ready to promote yet.")
end

-- The key binding (Bindings.xml): one press, one reviewed promotion, out of combat. A key press counts as the
-- hardware event the protected guild call needs; the result is always printed.
function module.onKey()
  local function say(text) if ns.message then ns.message(text) end end
  if not (ns.isOfficer and ns.isOfficer()) then say(L("Officers only.")); return false end
  if not outOfCombat() then say(L("Promote next: not while in combat.")); return false end
  local tools = ns.rosterTools
  if tools and tools.requestRoster then tools.requestRoster() end
  local ok, message, display = module.promoteNext()
  if ok and module.manual() then say(message)
  elseif ok then say(string.format(L("Promotion requested: %s. Wait for the roster to confirm it before the next one."), display or "?"))
  else say(message or L("Nobody is ready to promote yet.")) end
  return ok
end

-- "/guilded promote test <name>": prints the call a promotion would make (function, roster index, rank number) and
-- calls nothing, so the officer can check it on the real client before clicking. Diagnostic text, English only.
function module.testLines(name)
  local tools = ns.rosterTools
  if not tools or not tools.authorized() then return { "Officer access is required." } end
  if type(name) ~= "string" or name == "" then return { "Usage: /guilded promote test <name>" } end
  local snapshot, err = tools.snapshot()
  if not snapshot then return { tostring(err or "Refresh the full guild roster first.") } end
  local target
  for _, row in pairs(snapshot.rows) do
    if row.name:lower() == name:lower() or row.display:lower() == name:lower() then target = row; break end
  end
  if not target then return { "Not found in the roster: " .. name } end
  local dest = tools.promoteTarget(snapshot, target)
  local function rn(i) return tostring(snapshot.rankNames and snapshot.rankNames[i + 1] or "?") end
  local lines = { string.format("%s: roster index %d, rank index %d (%s), promotion target rank index %d (%s). Calls nothing.", target.display, target.index or -1, target.rank, rn(target.rank), dest, rn(dest)) }
  if tools.altInWay(snapshot, target) then lines[#lines + 1] = "An alt rank is directly above this member." end
  if tools.isBlocked("promote") then lines[#lines + 1] = "This client build refused rank changes before: manual mode."
  elseif dest <= snapshot.actor.rank then lines[#lines + 1] = "No rank below yours to promote into."
  elseif tools.canSetRank() then lines[#lines + 1] = string.format("Would call: %s(%d, %d)  [rank number = rank index + %d; base %s]", tools.RANK_SETTER, target.index or -1, tools.rankNumber(dest), (tools.rankBase()), select(2, tools.rankBase()) and "confirmed" or "not confirmed yet")
  elseif dest == target.rank - 1 then lines[#lines + 1] = string.format("Would call: %s(%q)", tools.LEGACY_PROMOTE, tostring(target.name))
  else lines[#lines + 1] = "Would call nothing: the rank setter is missing and an alt rank is in the way (manual mode)." end
  return lines
end

-- "/guilded promote why": for each filter, how many roster rows it dropped.
function module.why()
  local ready, rule = module.ready()
  if not ready then return { tostring(rule) } end
  local st = module.lastStats or {}
  local lines = { string.format(L("Promote check, rank %s: %d roster rows, %d at another rank, %d you, %d alt rank, %d with no rank to move up to."),
    tostring(st.fromRank), st.rows or 0, st.wrongRank or 0, st.self or 0, st.alt or 0, st.noTarget or 0) }
  if st.bot then
    lines[#lines + 1] = string.format(L("Discord list: %d names, %d not found in the roster. Of %d at the rank: %d not on the list, %d ready."),
      st.botNames or 0, st.botMissing or 0, (st.atRank or 0), st.notListed or 0, st.listed or 0)
  else
    lines[#lines + 1] = string.format(L("No Discord list from the companion: the local rule applies. %d ready."), st.listed or 0)
  end
  return lines
end

function module.text()
  local ready, rule = module.ready()
  if not ready then return rule end
  local lines = { ruleLine(module.rule()) }
  if requirementLine(module.rule()) ~= "" then lines[#lines + 1] = requirementLine(module.rule()) end
  if #ready == 0 then lines[#lines + 1] = L("Nobody is ready to promote yet.") end
  for _, row in ipairs(ready) do
    lines[#lines + 1] = string.format("%s%s%s - %d %s", row.display, row.toRank and (" -> " .. row.toRank) or "", row.level and (" " .. row.level) or "", row.days, L("days"))
  end
  for _, row in ipairs(module.waiting()) do
    lines[#lines + 1] = waitingText(row)
  end
  local news = module.newMembers()
  if #news > 0 then
    lines[#lines + 1] = string.format(L("New members in the Alt rank -> move to %s"), tostring(module.rule().fromRank))
    for _, item in ipairs(news) do lines[#lines + 1] = newMemberText(item) .. "  " .. module.promoteLine(item) end
  end
  return table.concat(lines, "\n")
end

-- (27 Dec 2026) After a click the panel asked the game for the roster once, right away. The game ignores a request less than 10
-- seconds after the last one (the window opening makes one too), and nothing asked again: the new rank never came and the button
-- stayed away. Now a click is followed for two minutes at most, only while a new rank is still missing. A request the game
-- ignores costs nothing.
local FOLLOW = { 0.5, 2, 4, 6, 8, 11.5, 15, 20, 30, 45, 60, 90, 120 }
local follow = { id = 0 }
-- A click of the last ten minutes: a cheap look before the whole roster is read.
local function recentClick()
  local at = nowSeconds()
  for _, m in pairs(marks()) do if type(m) == "table" and m.sent and at - m.sent <= GIVE_UP then return true end end
  for _, m in pairs(altSentStore()) do if type(m) == "table" and at - (tonumber(m.at) or 0) <= GIVE_UP then return true end end
  return false
end
local function rosterMissing()
  local plan = ns.rosterTools.plan
  if plan and plan.pending then return true end -- a direct rank change (other WoW versions) the roster has not confirmed
  local clicked = recentClick()
  if not clicked and not (module.panel and module.panel:IsShown()) then return false end
  local ready = module.ready()
  if not ready then return true end -- too old to tell (30 s)
  for _, item in ipairs(ready) do if item.waiting then return true end end
  for _, item in ipairs(module.newMembers()) do if item.waiting then return true end end
  for _, m in ipairs(module.altMoves()) do if not m.exhausted then return true end end
  return false
end
-- restart = true after a click; without it a follow-up already running is left alone.
function module.followRoster(restart)
  local tools = ns.rosterTools
  if not tools or not tools.authorized() or not outOfCombat() then return end
  if not (C_Timer and C_Timer.After) then if restart then pcall(tools.requestRoster) end return end
  if follow.active and not restart then return end
  follow.id, follow.active = follow.id + 1, true
  local id = follow.id
  for i, seconds in ipairs(FOLLOW) do
    C_Timer.After(seconds, function()
      if id ~= follow.id or not follow.active then return end
      if i == #FOLLOW or not outOfCombat() or not rosterMissing() then follow.active = false; return end -- the end of a fight starts it again
      pcall(tools.requestRoster)
    end)
  end
end

-- ----- the alert ---------------------------------------------------------------

-- (8 Dec 2026) A dismissal (X or right-click) is kept in GuildedDB.promoAlertDismissed, so combat and /reload no longer bring
-- the alert back. Combat used to read as "0 ready" and cleared the dismissal, so the alert came back after every fight.
-- Now only a reading taken out of combat by an authorized officer with the bot's list counts: a real 0 clears the dismissal,
-- a lower count lowers it (promoting someone never brings the alert back), and only a count above it (someone new is ready)
-- shows the alert again.
local alert
local function dismissedAt()
  local d = db()
  return type(d) == "table" and tonumber(d.promoAlertDismissed) or nil
end
local function setDismissed(count)
  local d = db()
  if type(d) == "table" then d.promoAlertDismissed = count end
end
local function dismiss()
  if alert then setDismissed(alert.count); alert:Hide() end
end
function module.alertEnabled()
  return not ns.officerNotes or not ns.officerNotes.enabled or ns.officerNotes.enabled("promote")
end
function module.updateAlert()
  local tools = ns.rosterTools
  if not (tools and ns.isOfficer and ns.isOfficer() and tools.authorized() and module.alertEnabled() and feed() and outOfCombat()) then
    if alert then alert:Hide() end -- no trustworthy reading: hide, but keep the dismissal
    return 0
  end
  -- A member whose click waits for the game still counts (27 Dec 2026): a climb of three clicks must not read as "nobody, then
  -- someone new" at every step and bring a dismissed alert back.
  local count, list = module.actionable()
  for _, item in ipairs(list or {}) do if item.waiting then count = count + 1 end end
  for _, item in ipairs(module.newMembers()) do if item.waiting or not (item.copied or item.exhausted) then count = count + 1 end end
  local dismissed = dismissedAt()
  if dismissed and count < dismissed then dismissed = count > 0 and count or nil; setDismissed(dismissed) end
  if count == 0 or (dismissed and count <= dismissed) then
    if alert then alert:Hide() end
    return count
  end
  setDismissed(nil)
  if not alert then
    alert = ns.skinned("button", CreateFrame("Button", "GuildedPromotionAlert", UIParent, "UIPanelButtonTemplate"))
    alert:SetSize(200, 24); alert:SetPoint("TOP", UIParent, "TOP", 0, -112) -- above the bid and council popups (-140)
    if alert.RegisterForClicks then alert:RegisterForClicks("LeftButtonUp", "RightButtonUp") end
    alert:SetScript("OnClick", function(_, button)
      if button == "RightButton" then dismiss() else module.open() end
    end)
    -- (9.5.1) A visible close button (right-click was the only way): hides the alert until someone new is ready (8 Dec 2026:
    -- kept through combat and /reload). It is a child of the alert, so it goes away with it, and it never opens the panel.
    alert.close = ns.skinned("button", CreateFrame("Button", nil, alert, "UIPanelButtonTemplate"))
    alert.close:SetSize(22, 24); alert.close:SetPoint("LEFT", alert, "RIGHT", 2, 0)
    alert.close:SetText("X")
    alert.close:SetScript("OnClick", dismiss)
  end
  alert.count = count
  alert:SetText(string.format(L("%d ready to promote"), count))
  alert:Show()
  return count
end

-- ----- the panel ---------------------------------------------------------------

local window, rows, altRows, newRows = nil, {}, {}, {}
local PANEL_W, LABEL_W, BUTTON_X, BUTTON_W = 572, 340, 366, 114 -- 114: "Copy command" and its translations fit
-- (9.6.3) One scrolling list (owner, 7 Dec 2026: "make the in-game promotion scrollable", the same fix as the To invite window
-- in 9.6.0): the ready rows, the waiting rows, new members in the Alt rank and the alts all sit in one scroll child, with no
-- "+N more" cut. Rows are made the first time a list needs them and reused after. The window grows with its rows up to
-- LIST_MAX_H, then the list scrolls (mouse wheel or the scrollbar); the header and the Promote next button stay in place.
local LINE = 26
local LIST_TOP = 118 -- the list starts below the status lines and the Promote next button
local LIST_MAX_H = 13 * LINE -- the tallest the list gets before it scrolls
local FOOTER = 48 -- the tip below the list
local WAITING_MAX = 60 -- members not ready yet, shown without a button: enough to scroll through, never hundreds of frames
-- (28 Dec 2026, in-game check) How many rows each open group shows: an equal share of WAITING_MAX, and what a short group leaves
-- goes to the others from the top. One shared count left a second long group with no row at all, and one "+75 more" for both
-- groups stood under a heading that said 73.
local function waitingShares(sizes)
  local shares, left, open = {}, WAITING_MAX, 0
  for i, size in ipairs(sizes) do shares[i] = 0; if size > 0 then open = open + 1 end end
  while left > 0 and open > 0 do
    local each = math.max(1, math.floor(left / open)); open = 0
    for i, size in ipairs(sizes) do
      local take = math.min(each, size - shares[i], left)
      shares[i], left = shares[i] + take, left - take
      if size > shares[i] then open = open + 1 end
    end
  end
  return shares
end
module.waitingShares = waitingShares
local WHEEL_LINES = 3
-- One line per row, cut with "..." when it is too long; the full text shows in a tooltip on hover.
-- The hover area belongs to the list, so it scrolls and is clipped with its label.
local function oneLine(label, parent)
  if label.SetWordWrap then label:SetWordWrap(false) end
  if label.SetMaxLines then label:SetMaxLines(1) end
  local hit = CreateFrame("Frame", nil, parent or window)
  hit:SetPoint("TOPLEFT", label, "TOPLEFT", 0, 2); hit:SetPoint("BOTTOMRIGHT", label, "BOTTOMRIGHT", 0, -2)
  if hit.EnableMouse then hit:EnableMouse(true) end
  hit:SetScript("OnEnter", function(self)
    local text = label.GetText and label:GetText()
    -- Only when the name is cut, and above the line (20 Nov 2026: ANCHOR_RIGHT ran off the screen's right edge).
    if label.IsTruncated and not label:IsTruncated() then return end
    if text and text ~= "" and GameTooltip then
      GameTooltip:SetOwner(self, "ANCHOR_NONE"); GameTooltip:ClearAllPoints(); GameTooltip:SetPoint("BOTTOMLEFT", self, "TOPLEFT", 0, 2)
      if GameTooltip.SetClampedToScreen then GameTooltip:SetClampedToScreen(true) end
      GameTooltip:SetText(text, 1, 1, 1, 1, true); GameTooltip:Show()
    end
  end)
  hit:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  label.hit = hit
end
local function showRow(row, shown)
  if shown then row.label:Show(); if row.label.hit then row.label.hit:Show() end
  else row.label:Hide(); row.button:Hide(); if row.done then row.done:Hide() end; if row.label.hit then row.label.hit:Hide() end end
end
local function place(row, y, labelDrop, wide)
  row.label:SetWidth(wide and PANEL_W - 60 or LABEL_W) -- a row without a button uses the whole line
  row.label:ClearAllPoints(); row.label:SetPoint("TOPLEFT", 18, y - labelDrop)
  row.button:ClearAllPoints(); row.button:SetPoint("TOPLEFT", BUTTON_X, y)
  if row.done then row.done:ClearAllPoints(); row.done:SetPoint("TOPLEFT", BUTTON_X + BUTTON_W + 4, y) end
end

-- The promotion rows: one Promote (or Copy command) button, and Done in copy mode.
local function readyRow(i)
  if rows[i] then return rows[i] end
  local f, child = window, window.child
  local label = child:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  label:SetWidth(LABEL_W); label:SetJustifyH("LEFT"); oneLine(label, child)
  local button = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
  button:SetSize(BUTTON_W, 22); button:SetText(L("Promote"))
  local row = { label = label, button = button }
  button:SetScript("OnClick", function()
    if not row.item then return end
    if f.manual then
      local _, message = module.copyPromote(row.item)
      f.status:SetText(message or "")
      module.refresh()
      return
    end
    local ok, message = module.promote(row.item.name)
    f.status:SetText(message or "")
    if ok then button:Hide() end
  end)
  -- Copy mode only: "Done" hides the row when the officer promoted the member another way (the roster then confirms).
  row.done = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
  row.done:SetSize(56, 22); row.done:SetText(L("Done"))
  row.done:SetScript("OnClick", function()
    if row.item and module.markDone(row.item) then module.refresh() end
  end)
  row.done:Hide()
  rows[i] = row
  return row
end
-- New members in the Alt rank (2 Dec 2026): one button per row, the same copy (Forever) or reviewed rank change as a promotion.
local function newRow(i)
  if newRows[i] then return newRows[i] end
  local f, child = window, window.child
  local label = child:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  label:SetWidth(LABEL_W); label:SetJustifyH("LEFT"); label:SetHeight(24); oneLine(label, child)
  local button = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
  button:SetSize(BUTTON_W, 22); button:SetText(L("Copy command"))
  local row = { label = label, button = button }
  button:SetScript("OnClick", function()
    local item = row.item; if not item then return end
    if f.manual then
      local _, message = module.copyPromote(item)
      f.status:SetText(message or "")
      module.refresh()
      return
    end
    local ok, message = module.changeRank(item.name, item.target)
    f.status:SetText(message or "")
    if ok then button:Hide() else module.refresh() end
  end)
  newRows[i] = row
  return row
end
-- A waiting group's header: a click folds or opens the group (11 Dec 2026).
local waitHeads = {}
local function waitHead(i)
  if waitHeads[i] then return waitHeads[i] end
  local head = CreateFrame("Button", nil, window.child)
  head:SetSize(PANEL_W - 60, 20)
  local text = head:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  text:SetPoint("LEFT", 4, 0); text:SetJustifyH("LEFT")
  head.label = text
  head:SetScript("OnClick", function(self) if self.id then module.toggleFold(self.id); module.refresh() end end)
  -- "+N more" under the group's own rows, so it adds up with the count in this heading.
  head.more = window.child:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  head.more:SetWidth(PANEL_W - 60); head.more:SetJustifyH("LEFT")
  waitHeads[i] = head
  return head
end
-- Alts and main changes (20 Nov 2026).
local function altRow(i)
  if altRows[i] then return altRows[i] end
  local f, child = window, window.child
  local label = child:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  label:SetWidth(LABEL_W); label:SetJustifyH("LEFT"); label:SetHeight(24); oneLine(label, child)
  local button = ns.skinned("button", CreateFrame("Button", nil, child, "UIPanelButtonTemplate"))
  button:SetSize(BUTTON_W, 22); button:SetText(L("Move to Alt"))
  local row = { label = label, button = button }
  button:SetScript("OnClick", function()
    local e = row.item; if not e then return end
    if f.manual then
      local line, steps = module.altCommand(e)
      if line then
        local _, message = module.copyLine(line, steps)
        f.status:SetText(message or "")
      end
      return
    end
    local ok, message
    if e.swap then ok, message = module.swapStep(e.swap) else ok, message = module.moveToAlt(e.alt.name) end
    f.status:SetText(message or "")
    if ok then button:Hide() else module.refresh() end
  end)
  altRows[i] = row
  return row
end

local function scrollRange()
  local scroll = window and window.scroll
  if not scroll then return 0 end
  local range = scroll.GetVerticalScrollRange and tonumber((scroll:GetVerticalScrollRange()))
  if not range then range = math.max(0, (tonumber(window.contentHeight) or 0) - (tonumber(window.listHeight) or 0)) end
  return math.max(0, range)
end
-- Scrolls the list by whole rows (the mouse wheel: 3 rows a notch, up is a positive delta).
function module.scroll(lines)
  local scroll = window and window.scroll
  if not scroll or not scroll.SetVerticalScroll then return end
  local now = scroll.GetVerticalScroll and tonumber((scroll:GetVerticalScroll())) or tonumber(window.scrolled) or 0
  local at = math.max(0, math.min(scrollRange(), now + (tonumber(lines) or 0) * LINE))
  window.scrolled = at
  scroll:SetVerticalScroll(at)
end

-- The two secure buttons can only be made out of combat: a window first opened in a fight gets them at its next refresh.
local function secureButton(name, parent, width, height)
  local ok, button = pcall(CreateFrame, "Button", name, parent, "SecureActionButtonTemplate,UIPanelButtonTemplate")
  if not (ok and button and button.SetAttribute) then return nil end
  button:SetSize(width, height)
  ns.skinned("button", button)
  if button.RegisterForClicks then button:RegisterForClicks("AnyUp", "AnyDown") end -- newer clients fire on either edge
  button:SetAttribute("type", "macro")
  button:Hide()
  return button
end
local function makeButtons()
  if not outOfCombat() then return end
  if not window.press then
    -- (11 Dec 2026, owner: "can I have a button instead of Ctrl+Shift+P") A click is a hardware event like the key: a secure
    -- button that runs the same GuildedPromote macro.
    local press = secureButton("GuildedPromotePressButton", window, 340, 24)
    if press then press:SetPoint("TOPLEFT", 18, -82); press:SetAttribute("macro", module.MACRO_NAME or "GuildedPromote"); window.press = press end
  end
  if not window.altPress then
    -- (11 Dec 2026, owner) The Alt button: one secure click moves the listed alts to the Alt rank (module.syncAltButton).
    local altPress = secureButton("GuildedAltPressButton", window.child, 310, 22)
    if altPress then altPress:SetAttribute("macrotext", ""); window.altPress = altPress end
  end
end
-- (27 Dec 2026) What a button says while its click waits for the game. It stays in its place, greyed, instead of going away.
local function waitingButton(button, moves)
  local first, left = moves[1], 0
  for _, m in ipairs(moves) do left = math.max(left, tonumber(m.left) or 0) end
  local text = #moves > 1 and string.format(L("Waiting for the game: %s and %d more"), tostring(first.display), #moves - 1) or string.format(L("Waiting for the game: %s"), tostring(first.display))
  if left > 1 then text = text .. " " .. string.format(L("(%d clicks left)"), left) end
  button:SetText(text)
  if button.SetEnabled then button:SetEnabled(false) end
  button:Show()
end

function module.refresh()
  if not window then return end
  -- (27 Dec 2026) In a fight the roster cannot be read and the secure buttons cannot change: the list stays as it was.
  if window.drawn and not outOfCombat() then window.status:SetText(L("Open this tool after combat.")); return end
  makeButtons()
  local ready, rule = module.ready()
  -- The roster is too old to read (30 s): ask for it instead of staying empty.
  if not ready and rule == L("Refresh the full guild roster first.") then module.followRoster() end
  -- (11 Dec 2026, owner: "polished and clear") One rule line: the bot's full requirement line replaces the short local one.
  local req = ready and requirementLine(module.rule()) or ""
  local merged = req ~= "" and not ((module.rule().minLevel or 0) > 0) -- the requirement line has no level: keep both then
  window.status:SetText(ready and (merged and req or ruleLine(module.rule())) or tostring(rule))
  window.req:SetText(merged and "" or req)
  local waiting = ready and module.waiting() or {}
  local manual = module.manual(ready)
  window.manual = manual
  -- (11 Dec 2026, owner: "still requires me to copy paste") Key first: while the promote key holds ready members, the panel shows
  -- no copy buttons at all, only the key line at the top. Copy and paste stays only where the key cannot work (no free macro
  -- slot, every key taken, the switch off, or in combat before the macro is rebuilt).
  if manual and ready and module.syncMacro and outOfCombat() then pcall(module.syncMacro) end
  local ms = module.macroState
  local keyed = manual and ms and ms.keys and ms.keys[1] and type(ms.items) == "table" and #ms.items > 0 or false
  window.keyed = keyed
  -- (27 Dec 2026) Every click is made and the game has not shown the new ranks yet: the button waits in its place.
  local moves = {}
  if manual and not keyed then
    for _, list in ipairs({ ready or {}, ready and module.newMembers() or {} }) do
      for _, item in ipairs(list) do if item.waiting then moves[#moves + 1] = { display = item.display, left = (tonumber(item.steps) or 1) - 1 } end end
    end
  end
  local holding = #moves > 0 and window.press ~= false
  window.holding = holding
  if keyed then window.req:SetText("|cffffd100" .. tostring(module.macroTip()) .. "|r") end
  -- y runs down the scroll child, from its top.
  local y = -2
  -- (11 Dec 2026, owner: "more stats") One summary line: ready, rank changes to make, waiting.
  if window.summary then
    local nReady, nAlt = 0, 0
    for _, item in ipairs(ready or {}) do if not item.exhausted and not item.copied then nReady = nReady + 1 end end
    if ready then
      nReady = nReady + #module.newMembers()
      nAlt = #module.altEntries()
    end
    window.summary:ClearAllPoints(); window.summary:SetPoint("TOPLEFT", 18, y - 2)
    window.summary:SetText(ready and string.format(L("|cff40ff40%d ready|r     |cffffd100%d rank changes|r     |cffa0a0a0%d waiting|r"), nReady, nAlt, #waiting) or "")
    if ready then y = y - 22 end
  end
  local used = 0
  for i, item in ipairs(ready or {}) do
    local row = readyRow(i); used = i
    place(row, y, 4, keyed or item.waiting); y = y - LINE
    row.button:SetText(manual and L("Copy command") or L("Promote"))
    -- A member half way (in Mute or Alt) has no day count of their own. A climb of several clicks names the rank the next one leads to.
    local climbing = manual and not item.demote and not item.copied and not item.exhausted and item.nextName and (item.continuing or (item.steps or 1) > 1)
    row.label:SetText(string.format("%s%s%s%s%s%s%s%s%s", item.display, item.toRank and (" -> " .. item.toRank) or "", item.level and (" " .. item.level) or "",
      item.continuing and "" or string.format(" - %d %s", item.days, L("days")), (item.fromBot and not item.continuing) and " (Discord)" or "",
      climbing and (" - " .. string.format(L("next: %s"), item.nextName)) or "",
      (manual and item.steps and item.steps > 1 and not item.waiting) and (" - " .. string.format(L("%d clicks left"), item.steps)) or "",
      stepText(item),
      item.demote and (" - " .. string.format(L("too high: Fix moves back to %s"), tostring(item.toName or "?"))) or ""))
    row.item = item; showRow(row, true)
    if keyed or item.waiting then row.button:Hide(); row.done:Hide()
    else row.button:Show(); if manual and item.rankIndex then row.done:Show() else row.done:Hide() end end
  end
  -- (9 Dec 2026) "Nobody is ready" is the list's first line, so it no longer sits on top of the first waiting row.
  -- (10 Dec 2026) New members in the Alt rank come right after the ready rows, before the waiting list: the alert's
  -- "N ready" counts them, and with 60 waiting rows above them the panel read "Nobody is ready" with 6 left.
  local news = ready and module.newMembers() or {}
  if ready and #ready == 0 and #news == 0 then
    local row = readyRow(1); used = 1
    place(row, y, 4, true); y = y - LINE
    row.item = nil; row.label:SetText(L("Nobody is ready to promote yet.")); showRow(row, true); row.button:Hide(); row.done:Hide()
  end
  local actionable = 0
  if ready then for _, item in ipairs(ready) do if not item.exhausted and not item.copied then actionable = actionable + 1 end end end
  if manual and ready then for _, item in ipairs(module.newMembers()) do if not item.copied and not item.exhausted then actionable = actionable + 1 end end end
  if holding then
    window.all:Hide()
    if outOfCombat() then waitingButton(window.press, moves) end
    window.tip:SetText(L("The button comes back by itself when the game shows the new rank."))
  elseif keyed then
    window.all:Hide()
    if window.press and outOfCombat() then
      local items = module.macroState.items
      local text = #items > 1 and string.format(L("Promote %s and %d more"), tostring(items[1].display), #items - 1)
        or (items[1].demote and string.format(L("Fix %s"), tostring(items[1].display))) or string.format(L("Promote %s"), tostring(items[1].display))
      -- (12 Dec 2026, owner: "state how many clicks left") one rank per click: the most any listed member still needs
      local left = 1
      for _, it in ipairs(items) do left = math.max(left, tonumber(it.steps) or 1) end
      if left > 1 then text = text .. " " .. string.format(L("(%d clicks left)"), left) end
      window.press:SetText(text)
      if window.press.SetEnabled then window.press:SetEnabled(true) end
      window.press:Show()
    end
    window.tip:SetText(L("Each press promotes everyone it lists; the list updates when the roster changes."))
  elseif manual then
    if window.press and outOfCombat() then window.press:Hide() end
    window.all:Show()
    window.all:SetText(actionable > 0 and string.format(L("Copy next command (%d left)"), actionable) or L("Nothing to promote"))
    if ns.util and ns.util.fitButton then ns.util.fitButton(window.all, 230) end
    if window.all.SetEnabled then window.all:SetEnabled(actionable > 0) end
    local key = actionable == 0 and module.macroEnabled and module.macroEnabled() and module.promoteKey and module.promoteKey()
    window.tip:SetText(module.macroTip and module.macroTip()
      or (key and string.format(L("When someone is ready, press %s once to promote them."), key))
      or (L(MANUAL_LINE) .. " " .. L("Tip: bind a key in Key Bindings > Guilded")))
  else
    if window.press and outOfCombat() then window.press:Hide() end
    window.all:Show()
    window.all:SetText(string.format(L("Promote next (%d left)"), actionable))
    if window.all.SetEnabled then window.all:SetEnabled(actionable > 0) end
    window.tip:SetText(L("Tip: bind a key in Key Bindings > Guilded"))
  end
  -- New members in the Alt rank (2 Dec 2026): their own section, between the promotion rows and the alts.
  window.newHead:ClearAllPoints(); window.newHead:SetPoint("TOPLEFT", 18, y - 4)
  window.newHead:SetText(#news > 0 and string.format(L("New members in the Alt rank -> move to %s"), tostring(module.rule().fromRank)) or "")
  if #news > 0 then y = y - 22 end
  for i, item in ipairs(news) do
    local row = newRow(i)
    place(row, y, 2, keyed or item.waiting); y = y - LINE
    row.label:SetText(newMemberText(item))
    row.button:SetText(manual and L("Copy command") or L("Move up"))
    row.item = item; showRow(row, true)
    if keyed or item.waiting then row.button:Hide() else row.button:Show() end
  end
  for i = #news + 1, #newRows do newRows[i].item = nil; showRow(newRows[i], false) end
  -- Alts and main changes: one button per row (the next rank change). (11 Dec 2026, owner: "are you sure nobody is ready
  -- to move to alt?") Above the waiting list, so a pending move is never hidden under 60 waiting rows.
  local swaps = ready and module.swaps() or {}
  local alts, altDone = {}, 0
  if ready then alts, altDone = module.alts() end
  local entries = {}
  for _, s in ipairs(swaps) do entries[#entries + 1] = { swap = s } end
  for _, a in ipairs(alts) do entries[#entries + 1] = { alt = a } end
  local altMoves, altWaiting = ready and module.altMoves() or {}, {}
  for _, m in ipairs(altMoves) do
    entries[#entries + 1] = { moving = m }
    if not m.exhausted then altWaiting[#altWaiting + 1] = m end
  end
  window.altHead:ClearAllPoints(); window.altHead:SetPoint("TOPLEFT", 18, y - 4)
  window.altHead:SetText((#entries > 0 or altDone > 0) and L("Alts and main changes") or "")
  if #entries > 0 or altDone > 0 then y = y - 22 end
  local altKeyed = manual and window.altPress and outOfCombat() and module.syncAltButton(window.altPress) or false
  if window.altPress and outOfCombat() then
    if altKeyed then
      local packed = module.altMacroState.entries
      local first = packed[1].swap and packed[1].swap.from.display or packed[1].alt.display
      window.altPress:SetText(#packed > 1 and string.format(L("Move %s and %d more to Alt"), tostring(first), #packed - 1) or string.format(L("Move %s to Alt"), tostring(first)))
      if window.altPress.SetEnabled then window.altPress:SetEnabled(true) end
      window.altPress:Show()
    elseif manual and #altWaiting > 0 then waitingButton(window.altPress, altWaiting)
    else window.altPress:Hide() end
    window.altPress:ClearAllPoints(); window.altPress:SetPoint("TOPRIGHT", window.child, "TOPRIGHT", -22, y + 22)
  end
  window.altKeyed = altKeyed
  for i, e in ipairs(entries) do
    local row = altRow(i)
    place(row, y, 2, altKeyed or e.moving or (e.alt and e.alt.hint)); y = y - LINE
    row.item = not e.moving and e or nil; showRow(row, true)
    if e.moving then
      local m = e.moving
      row.label:SetText(m.display .. stepText({ exhausted = m.exhausted, waiting = not m.exhausted, nextName = m.toName }))
      row.button:Hide()
    elseif e.swap then
      local s = e.swap
      row.label:SetText(string.format(L("%s is now the main (was %s): give rank %s, then move %s to Alt"), s.to.display, s.from.display, tostring(s.rankName), s.from.display) .. (s.needGive and " (1/2)" or " (2/2)"))
      row.button:SetText(manual and L("Copy command") or (s.needGive and L("Give rank") or (module.isArmed(s.from.name) and L("Confirm") or L("Move to Alt"))))
      if altKeyed then row.button:Hide() else row.button:Show() end
    else
      local a = e.alt
      row.label:SetText(a.hint and string.format(L("%s - maybe an alt (note says alt) (%s)"), a.display, tostring(a.rankName)) or string.format(L("%s - alt of %s (%s)"), a.display, tostring(a.main), tostring(a.rankName)))
      row.button:SetText(manual and L("Copy command") or (module.isArmed(a.name) and L("Confirm") or L("Move to Alt")))
      if a.hint or altKeyed then row.button:Hide() else row.button:Show() end
    end
  end
  for i = #entries + 1, #altRows do altRows[i].item = nil; showRow(altRows[i], false) end
  window.altMore:ClearAllPoints(); window.altMore:SetPoint("TOPLEFT", 18, y - 2)
  window.altMore:SetText(altDone > 0 and string.format(L("%d alts already in the Alt rank"), altDone) or "")
  if altDone > 0 then y = y - 18 end
  if #entries > 0 or altDone > 0 then y = y - 6 end
  -- Members who are not ready yet follow the new members, without a button.
  if #news > 0 then y = y - 6 end
  -- (11 Dec 2026, owner) Waiting members in groups by what they still need, each with a header that folds it (click).
  local groups = module.waitingGroups(waiting)
  local waitShown, sizes = 0, {}
  for gi, g in ipairs(groups) do sizes[gi] = module.isFolded(g.id) and 0 or #g.rows end
  local shares = waitingShares(sizes)
  for gi, g in ipairs(groups) do
    local head = waitHead(gi)
    head.id = g.id
    head:ClearAllPoints(); head:SetPoint("TOPLEFT", 14, y - 2)
    local folded = module.isFolded(g.id)
    head.label:SetText(string.format("%s %s |cffa0a0a0(%d)|r", folded and "+" or "-", g.title, #g.rows))
    head:Show(); y = y - 22
    for i = 1, shares[gi] do
      local w = g.rows[i]
      waitShown = waitShown + 1
      local row = readyRow(used + waitShown)
      place(row, y, 4, true); y = y - LINE -- no button: the whole line (27 Dec 2026: "waiting (38 days le...")
      local shown = { display = classColored(w.display, w.classFile), daysLeft = w.daysLeft, reason = w.reason, toRank = w.toRank }
      row.item = nil; row.label:SetText("   " .. waitingText(shown)); showRow(row, true); row.button:Hide(); row.done:Hide()
    end
    local hidden = sizes[gi] - shares[gi]
    head.more:ClearAllPoints(); head.more:SetPoint("TOPLEFT", 18, y - 2)
    head.more:SetText(hidden > 0 and ("     " .. string.format(L("+%d more"), hidden)) or "")
    if hidden > 0 then y = y - 20 end
  end
  for i = #groups + 1, #waitHeads do waitHeads[i]:Hide(); waitHeads[i].more:SetText("") end
  for i = used + waitShown + 1, #rows do rows[i].item = nil; showRow(rows[i], false) end
  -- Size: the window grows with its rows, up to LIST_MAX_H of list; past that the list scrolls.
  local content = math.max(LINE, -y + 4)
  local list = math.min(content, LIST_MAX_H)
  window.contentHeight, window.listHeight = content, list
  window.child:SetHeight(content)
  window.scroll:SetHeight(list)
  window:SetHeight(math.max(190, LIST_TOP + list + FOOTER))
  -- Keep the place in the list when it shrinks (a promoted member leaves it): never past its new end.
  local at = math.min(tonumber(window.scrolled) or 0, math.max(0, content - list))
  window.scrolled = at
  if window.scroll.SetVerticalScroll then pcall(window.scroll.SetVerticalScroll, window.scroll, at) end
  window.tip:ClearAllPoints(); window.tip:SetPoint("BOTTOMLEFT", 18, 12)
  window.empty:SetText("")
  window.drawn = true
end

function module.open()
  local tools = ns.rosterTools
  if not tools or not tools.authorized() then if ns.message then ns.message(tools and tools.accessMessage and tools.accessMessage() or L("Current officer access is required.")) end; return end
  tools.requestRoster()
  if window then window:Show(); if window.Raise then window:Raise() end; module.refresh(); if ns.util and ns.util.placeBeside then ns.util.placeBeside(window) end; return end
  local f = CreateFrame("Frame", "GuildedPromotionPanel", UIParent, "BasicFrameTemplateWithInset")
  ns.skinned("frame", f, "dialog", { strip = true })
  f.press, f.altPress, f.drawn = false, false, false -- the buttons: makeButtons
  window = f; module.panel = f; f:SetSize(PANEL_W, LIST_TOP + LIST_MAX_H + FOOTER); f:SetPoint("CENTER");
  -- Above the Roster admin window (DIALOG), which opens this panel: at the default strata it opened behind it.
  if f.SetFrameStrata then f:SetFrameStrata("DIALOG") end
 f:SetMovable(true); f:EnableMouse(true); f:SetClampedToScreen(true)
  f:RegisterForDrag("LeftButton"); f:SetScript("OnDragStart", f.StartMoving); f:SetScript("OnDragStop", f.StopMovingOrSizing)
  if f.TitleText then f.TitleText:SetText(L("Ready to promote")) end
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedPromotionPanel") end
  local function text(y, template)
    local t = f:CreateFontString(nil, "OVERLAY", template or "GameFontHighlightSmall")
    t:SetPoint("TOPLEFT", 18, y); t:SetWidth(PANEL_W - 40); t:SetJustifyH("LEFT"); return t
  end
  f.status = text(-34)
  f.req = text(-50)
  f.req:SetHeight(28)
  f.empty = text(-112)
  f.tip = f:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  f.tip:SetPoint("BOTTOMLEFT", 18, 12); f.tip:SetWidth(PANEL_W - 40); f.tip:SetJustifyH("LEFT")
  f.tip:SetText(L("Tip: bind a key in Key Bindings > Guilded"))
  f.tip:SetHeight(30)
  local all = ns.skinned("button", CreateFrame("Button", nil, f, "UIPanelButtonTemplate"))
  all:SetPoint("TOPLEFT", 18, -82); all:SetSize(230, 24); all:SetText(string.format(L("Promote next (%d left)"), 0))
  all:SetScript("OnClick", function()
    local ok, message = module.promoteNext()
    f.status:SetText(message or "")
    if ok then module.refresh() end
  end)
  f.all = all
  -- The list: a scroll frame whose child holds every row; x positions inside it match the window's.
  local scroll = ns.skinned("scrollBar", CreateFrame("ScrollFrame", "GuildedPromotionScroll", f, "UIPanelScrollFrameTemplate"))
  scroll:SetPoint("TOPLEFT", 0, -LIST_TOP); scroll:SetSize(PANEL_W - 30, LIST_MAX_H)
  local child = CreateFrame("Frame", nil, scroll)
  child:SetSize(PANEL_W - 30, LINE); scroll:SetScrollChild(child)
  f.scroll, f.child = scroll, child
  scroll.scrollBarHideable = true -- the game's own template hides the scrollbar while everything fits
  if scroll.EnableMouseWheel then scroll:EnableMouseWheel(true) end
  scroll:SetScript("OnMouseWheel", function(_, delta) module.scroll(-(tonumber(delta) or 0) * WHEEL_LINES) end)
  -- Dragging the scrollbar: remember where the list is, so a refresh keeps the place.
  if scroll.HookScript then
    pcall(scroll.HookScript, scroll, "OnVerticalScroll", function(_, value) local at = tonumber(value); if at then f.scrolled = at end end)
  end
  local function listText(template)
    local t = child:CreateFontString(nil, "OVERLAY", template)
    t:SetWidth(PANEL_W - 50); t:SetJustifyH("LEFT"); return t
  end
  f.summary = listText("GameFontHighlight")
  f.newHead = listText("GameFontNormal")
  f.altHead = listText("GameFontNormal")
  f.altMore = listText("GameFontDisableSmall")
  f:SetScript("OnShow", function(self) if self.Raise then self:Raise() end; module.refresh() end)
  module.refresh()
  if ns.util and ns.util.placeBeside then ns.util.placeBeside(f) end
end

-- (9 Dec 2026) One-key promote on WoW Forever. The game refuses the rank functions from addon code, but a real macro run from a
-- key binding is the player's own command: on the owner's client (9 Dec 2026) a /gpromote macro on an override binding promoted
-- a member and /gdemote put him back. Guild Roster Manager's Macro Tool works the same way. In copy mode Guilded keeps one
-- character macro, GuildedPromote, whose body is the next ready member's /gpromote lines (one per rank step), and points the
-- keys bound to "Promote next ready member" at it. A press runs the lines; the last line marks the member and the macro is
-- rebuilt for the next one. Macros and bindings cannot change in combat, and the macro stops itself in combat, so the next
-- member waits for the end of combat. Copy and paste stays the fallback. GuildedDB.promoteMacro = false turns it off.
module.MACRO_NAME = "GuildedPromote"
local MACRO_ICON = 134400
local MACRO_DONE = "/run GuildedPromoteMacro_Done()"
local macroOwner = CreateFrame("Frame")
local macro = { item = nil, items = nil, keys = nil, body = nil, pending = false }
module.macroState = macro

local function macroApi()
  return type(CreateMacro) == "function" and type(EditMacro) == "function" and type(GetMacroIndexByName) == "function"
    and type(SetOverrideBindingMacro) == "function" and type(ClearOverrideBindings) == "function" and type(GetBindingKey) == "function"
end
function module.macroEnabled()
  local d = db()
  if type(d) == "table" and d.promoteMacro == false then return false end
  return macroApi() and module.manual()
end
-- The macro text for the next ready members (nil when not even the first fits WoW's 255-character macro), and the members it
-- holds. (11 Dec 2026, owner: "make sure this is the final and optimal one") Like Guild Roster Manager's Macro Tool, one press
-- promotes as many members as fit in one macro, each with all of their /gpromote lines (one per rank step); the rest wait for
-- the next press. `items` is one item or a list.
function module.macroBody(items)
  if type(items) == "table" and items.display ~= nil then items = { items } end
  if type(items) ~= "table" then return nil end
  local lines, packed = { "/stopmacro [combat]" }, {}
  local used = #lines[1] + 1 + #MACRO_DONE
  for _, item in ipairs(items) do
    if type(item) ~= "table" or not item.display or item.display == "" or tostring(item.display):find("[\r\n]") then break end
    local mine = {}
    -- (11 Dec 2026, seen in game) ONE line per member per press: two /gpromote lines for the same member in one macro both
    -- act on the rank the server had before the first one ("promoted X to Mute" twice), so a member never passes a rank in
    -- one press. The next step is offered once the roster shows the new rank (the "continuing" rows in module.ready()).
    mine[1] = module.promoteLine(item)
    local size = 0
    for _, line in ipairs(mine) do size = size + #line + 1 end
    if used + size > 255 then break end
    used = used + size
    for _, line in ipairs(mine) do lines[#lines + 1] = line end
    packed[#packed + 1] = item
  end
  if #packed == 0 then return nil end
  lines[#lines + 1] = MACRO_DONE
  return table.concat(lines, "\n"), packed
end
-- (9 Dec 2026, owner: "can this be done automatically") With no key bound by the officer, the first of these keys that the
-- game leaves free is used. It is an override binding: never saved in the officer's key bindings, and it exists only while
-- someone is ready, so the key keeps doing nothing the rest of the time. GuildedDB.promoteKey picks another key.
module.DEFAULT_KEYS = { "CTRL-SHIFT-P", "ALT-SHIFT-P", "CTRL-ALT-P", "CTRL-SHIFT-F9" }
local function freeKey(key)
  if type(GetBindingAction) ~= "function" then return true end
  local ok, action = pcall(GetBindingAction, key)
  return ok and (action == nil or action == "")
end
local function bindingKeys()
  local keys = {}
  for _, key in ipairs({ GetBindingKey("GUILDED_PROMOTE_NEXT") }) do if type(key) == "string" and key ~= "" then keys[#keys + 1] = key end end
  macro.bound = { GetBindingKey("GUILDED_PROMOTE_NEXT") } -- what UPDATE_BINDINGS compares against (our overrides fire it too)
  if #keys > 0 then return keys end
  local d = db()
  local chosen = type(d) == "table" and type(d.promoteKey) == "string" and d.promoteKey ~= "" and d.promoteKey or nil
  if chosen then return { chosen:upper() } end
  for _, key in ipairs(module.DEFAULT_KEYS) do
    if freeKey(key) then return { key } end -- GetBindingAction reads the saved binding, not our override
  end
  return keys
end
local function clearKeys()
  if macro.keys then pcall(ClearOverrideBindings, macroOwner) end
  macro.keys, macro.item, macro.items = nil, nil, nil
end
-- (11 Dec 2026) Like GRM's reset: once a press ran, or nobody is left, the macro is emptied, so a second click of the panel
-- button (or the macro dragged to a bar) can never repeat a promotion before the roster shows the new ranks.
local function blankMacro()
  if not outOfCombat() or type(GetMacroIndexByName) ~= "function" then return end
  local index = GetMacroIndexByName(module.MACRO_NAME) or 0
  if index > 0 then pcall(EditMacro, index, module.MACRO_NAME, nil, "") end
  macro.body = nil
end
local function nextMacroItems()
  local out = {}
  local _, ready = module.actionable()
  for _, item in ipairs(ready or {}) do if not item.exhausted and not item.copied then out[#out + 1] = item end end
  for _, item in ipairs(module.newMembers()) do if not item.copied and not item.exhausted then out[#out + 1] = item end end -- new members in the Alt rank
  return out
end
-- Keeps the macro and the key pointed at the next ready member. Returns true when a key press promotes someone.
function module.syncMacro()
  if not macroApi() then return false end
  if not outOfCombat() then macro.pending = true; return false end
  macro.pending = false
  if not (module.macroEnabled() and ns.isOfficer and ns.isOfficer()) then clearKeys(); return false end
  local keys = bindingKeys()
  local body, items
  if #keys > 0 then body, items = module.macroBody(nextMacroItems()) end
  if not body then clearKeys(); if macro.body ~= nil then blankMacro() end; return false end
  local index = GetMacroIndexByName(module.MACRO_NAME) or 0
  if index == 0 then
    pcall(CreateMacro, module.MACRO_NAME, MACRO_ICON, body, true)
    index = GetMacroIndexByName(module.MACRO_NAME) or 0
    if index == 0 then macro.full = true; clearKeys(); return false end -- no free character macro slot: copy mode
    macro.body = body
  elseif macro.body ~= body then
    if not pcall(EditMacro, index, module.MACRO_NAME, nil, body) then clearKeys(); return false end
    macro.body = body
  end
  macro.full = nil
  pcall(ClearOverrideBindings, macroOwner)
  for _, key in ipairs(keys) do pcall(SetOverrideBindingMacro, macroOwner, false, key, module.MACRO_NAME) end
  macro.keys, macro.item, macro.items = keys, items[1], items
  return true
end
-- The macro's last line: the members are marked like copied lines (the roster confirms them) and the key moves to the next ones.
function GuildedPromoteMacro_Done()
  local items = macro.items or {}
  module.pressedAt = clock()
  clearKeys() -- a second press before the rebuild must not promote the same members again
  blankMacro()
  local names = {}
  for _, item in ipairs(items) do
    if item.rankIndex and item.target then
      local old = marks()[item.key]
      local tries = countTry(old, item.rankIndex, old and old.sent)
      local m = setMark(item)
      m.sent, m.tries = nowSeconds(), tries
    end
    names[#names + 1] = tostring(item.display)
  end
  if #names > 0 and ns.message then
    ns.message(string.format(L("Promoted with the key: %s. The list updates when the roster changes."), table.concat(names, ", ")))
  end
  module.followRoster(true)
  local function again() pcall(module.syncMacro); if module.panel and module.panel:IsShown() then pcall(module.refresh) end end
  if C_Timer and C_Timer.After then C_Timer.After(0.3, again) else again() end
end
-- (11 Dec 2026, owner: "make sure we have a button to change people to alt") The Alt button: a secure click, like the Promote
-- button, runs the rank lines for the alts the bot knows (a main chosen on Discord) and the old mains of main changes. One
-- line per rank: /gdemote from a higher rank, /gpromote from a rank below Alt (a joiner in Initiate). The new main of a
-- main change gets the old main's rank first. Packed into one 255-character macro like the promote key; the rest wait for
-- the next click. The text is emptied after each click and the moved characters wait until the roster shows them in Alt.
local ALT_DONE = "/run GuildedAltMacro_Done()"
local altMacro = { entries = nil, text = nil }
module.altMacroState = altMacro
local function entryLines(entry, dest)
  local lines = {}
  -- One line per character per click (11 Dec 2026, seen in game: a second line for the same character acts on the old rank).
  local function add(cmd, display, n) if (tonumber(n) or 0) >= 1 then lines[#lines + 1] = cmd .. " " .. display end end
  if entry.swap then
    local s = entry.swap
    if s.needGive then add("/gpromote", s.to.display, s.to.rank - s.rankIndex) end
    add("/gdemote", s.from.display, dest - s.from.rank)
  elseif entry.alt and not entry.alt.hint then
    add(entry.alt.up and "/gpromote" or "/gdemote", entry.alt.display, entry.alt.steps)
  else return nil end
  for _, line in ipairs(lines) do if line:find("[\r\n]") then return nil end end
  return lines
end
function module.altMacroBody(entries, dest)
  if type(entries) ~= "table" or type(dest) ~= "number" then return nil end
  local lines, packed = { "/stopmacro [combat]" }, {}
  local used = #lines[1] + 1 + #ALT_DONE
  for _, entry in ipairs(entries) do
    local mine = entryLines(entry, dest)
    if mine then
      local size = 0
      for _, line in ipairs(mine) do size = size + #line + 1 end
      if used + size > 255 then break end
      used = used + size
      for _, line in ipairs(mine) do lines[#lines + 1] = line end
      packed[#packed + 1] = entry
    end
  end
  if #packed == 0 then return nil end
  lines[#lines + 1] = ALT_DONE
  return table.concat(lines, "\n"), packed
end
-- The entries of the alt section, swaps first (the same order as the rows).
function module.altEntries()
  local entries = {}
  for _, s in ipairs(module.swaps()) do entries[#entries + 1] = { swap = s } end
  for _, a in ipairs((module.alts())) do if not a.hint then entries[#entries + 1] = { alt = a } end end
  return entries
end
-- Points the Alt button at the next alts. Out of combat only (a secure button cannot change in combat). True when a click acts.
function module.syncAltButton(button)
  if not button or not button.SetAttribute or not outOfCombat() then return false end
  local tools = ns.rosterTools
  local snapshot = tools and tools.authorized and tools.authorized() and tools.snapshot()
  local dest = snapshot and tools.altRankIndex(snapshot)
  local text, packed
  if dest and module.manual() and ns.isOfficer and ns.isOfficer() then text, packed = module.altMacroBody(module.altEntries(), dest) end
  if text ~= altMacro.text then pcall(button.SetAttribute, button, "macrotext", text or "") end
  altMacro.text, altMacro.entries, altMacro.dest, altMacro.button = text, packed, dest, button
  return text ~= nil
end
function GuildedAltMacro_Done()
  local entries, dest = altMacro.entries or {}, altMacro.dest
  local button = altMacro.button or (module.panel and module.panel.altPress)
  if button and button.SetAttribute and outOfCombat() then pcall(button.SetAttribute, button, "macrotext", "") end
  altMacro.text, altMacro.entries = nil, nil -- a second click before the roster updates does nothing
  module.pressedAt = clock()
  local sent = altSentStore()
  local function moved(key, from, to) sent[key] = { from = from, to = to, at = nowSeconds(), tries = countTry(sent[key], from, sent[key] and sent[key].at) } end
  local names = {}
  for _, entry in ipairs(entries) do
    local row = entry.swap and entry.swap.from or entry.alt
    -- (An old main already in the Alt rank while the new main still climbs has no line of its own.)
    local from = row and (entry.swap and row.rank or row.rankIndex)
    if row and row.key and dest and from ~= dest then moved(row.key, from, dest) end
    local give = entry.swap and entry.swap.needGive and entry.swap.to
    if give and give.key then
      moved(give.key, give.rank, entry.swap.rankIndex)
      swapGoals()[give.key] = { from = row.key, rank = entry.swap.rankIndex, at = nowSeconds() }
    end
    names[#names + 1] = tostring(row and row.display)
  end
  if #names > 0 and ns.message then
    ns.message(string.format(L("Moved to the Alt rank: %s. The list updates when the roster changes."), table.concat(names, ", ")))
  end
  module.followRoster(true)
  if C_Timer and C_Timer.After then C_Timer.After(0.3, function() if module.panel and module.panel:IsShown() then pcall(module.refresh) end end) end
end
-- The key a press would use (the officer's binding, else the first free default key), for the panel's idle tip.
function module.promoteKey() local keys = bindingKeys(); return keys[1] end
-- The panel's tip line while the key is ready.
function module.macroTip()
  if macro.item and macro.keys and macro.keys[1] then
    local more = macro.items and #macro.items - 1 or 0
    if more > 0 then
      return string.format(L("Press %s once to promote %s and %d more."), macro.keys[1], tostring(macro.item.display), more)
    end
    local steps = tonumber(macro.item.steps) or 1
    if macro.item.demote and #(macro.items or {}) <= 1 then
      return string.format(L("Press %s to move %s back down to %s."), macro.keys[1], tostring(macro.item.display), tostring(macro.item.toName or "?"))
    end
    if steps > 1 and macro.item.toName then
      -- (12 Dec 2026) WoW moves a member one rank per /gpromote and refuses two for the same member in one press.
      return string.format(L("Press %s to promote %s: %d presses to reach %s, the key stays ready between them."), macro.keys[1], tostring(macro.item.display), steps, tostring(macro.item.toName))
    end
    return string.format(L("Press %s to promote %s."), macro.keys[1], tostring(macro.item.display))
  end
  if macro.full then return L("No free character macro slot: copy the command instead.") end
  return nil
end

-- The key binding (Bindings.xml: Options > Keybindings > Guilded).
BINDING_NAME_GUILDED_PROMOTE_NEXT = L("Promote next ready member")
function GuildedPromoteNext_OnKey() return module.onKey() end

-- Event driven, no timers: every roster event (throttled) keeps the "since" dates, the alert and an open panel
-- current; a verified promotion refreshes at once.
local function update()
  local t = clock()
  lastUpdate = t
  if t - lastScan >= 60 then lastScan = t; pcall(module.observe) end
  pcall(module.updateAlert)
  pcall(module.syncMacro)
  if window and window:IsShown() then pcall(module.refresh) end
end
local late = false
local function onRoster()
  rosterAt = nowSeconds()
  local t = clock()
  -- (12 Dec 2026) Right after a click the next step is wanted at once: 0.5 s instead of 3 s for a minute.
  local gap = (module.pressedAt and t - module.pressedAt < 60) and 0.5 or 3
  if t - lastUpdate < gap then
    -- (27 Dec 2026) The last event of a burst is the one that carries the new ranks (a promotion fires one at once, with the old
    -- ranks, and the answer comes right behind it): it is read when the pause ends, never dropped.
    if not late and C_Timer and C_Timer.After then
      late = true
      C_Timer.After(gap - math.max(0, t - lastUpdate) + 0.05, function() late = false; update() end)
    end
    return
  end
  update()
end
local function onVerified(item)
  if item and item.action == "promote" and item.key then
    tried[item.key] = nil
    if ns.officerNotes and ns.officerNotes.markPromoted then ns.officerNotes.markPromoted(item.key, item.name, item.beforeRank) end
  end
  lastUpdate = -1000
  pcall(module.updateAlert)
  pcall(module.syncMacro)
  if window and window:IsShown() then pcall(module.refresh) end
end
function module.attach()
  local tools = ns.rosterTools
  if not tools or module.attached then return end
  module.attached = true
  table.insert(tools.onRoster, onRoster)
  table.insert(tools.onVerified, onVerified)
end
module.attach()
local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_REGEN_DISABLED", "PLAYER_REGEN_ENABLED", "UPDATE_BINDINGS" }) do pcall(frame.RegisterEvent, frame, event) end
local function sameKeys(a, b)
  if #a ~= #(b or {}) then return false end
  for i = 1, #a do if a[i] ~= b[i] then return false end end
  return true
end
frame:SetScript("OnEvent", function(_, event)
  if event == "PLAYER_REGEN_DISABLED" then if alert then alert:Hide() end
  elseif event == "UPDATE_BINDINGS" then
    -- Our own override bindings fire this too: resync only when the officer changed the key itself.
    if type(GetBindingKey) == "function" and not sameKeys({ GetBindingKey("GUILDED_PROMOTE_NEXT") }, macro.bound or {}) then pcall(module.syncMacro) end
  else
    lastUpdate = -1000; pcall(module.updateAlert); pcall(module.syncMacro)
    -- (27 Dec 2026) A fight empties the list and stops the follow-up of a click: both start again when it ends.
    if window and window:IsShown() then pcall(module.refresh) end
    if ns.isOfficer and ns.isOfficer() and rosterMissing() then module.followRoster(true) end
  end
end)

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHelp = ns.commandHelp or {}
ns.commandHandlers.promote = function(args)
  if not (ns.isOfficer and ns.isOfficer()) then
    if ns.message then ns.message(L("Officers only.")) end
    return
  end
  local sub = args and args[2] and args[2]:lower()
  if sub == "rule" then
    if not module.setRule(args[3], args[4]) and ns.message then ns.message(L("Alts are never promoted.")) end
    if ns.message then ns.message(ruleLine(module.rule())) end
  elseif sub == "why" then
    if ns.message then for _, line in ipairs(module.why()) do ns.message(line) end end
  elseif sub == "test" then
    local name = table.concat(args, " ", 3)
    if ns.message then for _, line in ipairs(module.testLines(name)) do ns.message(line) end end
  elseif sub == "alts" then
    if ns.showCopyText then ns.showCopyText(module.altsText(), L("Alts and main changes")) end
  elseif sub == "list" then
    if ns.showCopyText then ns.showCopyText(module.text(), L("Ready to promote")) end
  else module.open() end
end
table.insert(ns.commandHelp, { officer = true, text = "/guilded promote - officers: who is ready to promote, one click each (rule: /guilded promote rule <rank> <days>; why: /guilded promote why; a key can promote the next one: Keybindings > Guilded)" })
