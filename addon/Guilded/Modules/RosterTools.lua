-- Reviewed native guild operations. One explicit click per request; a fresh
-- roster event must verify it before the next request. Nothing runs on login.
local addonName, ns = ...
ns = ns or {}
local tools = { generation = 0, refreshedAt = -1000 }
ns.rosterTools = tools
local function L(s) return ns.L and ns.L(s) or s end
local function secret(v) return ns.isSecret and ns.isSecret(v) end
local function read(fn, ...)
  if type(fn) ~= "function" then return nil end
  local ok, v = pcall(fn, ...)
  if ok and not secret(v) then return v end
end
local function now() return read(GetTime) or 0 end
local function epoch() return read(GetServerTime) or (time and time()) or 0 end
local function text(v, limit)
  return not secret(v) and type(v) == "string" and #v <= limit and not v:find("[%z\1-\31|]")
end
local function outOfCombat()
  if type(InCombatLockdown) ~= "function" then return false end
  local ok, value = pcall(InCombatLockdown)
  return ok and not secret(value) and (value == false or value == nil)
end
-- Owner rule (16 Nov 2026): the Alt rank is never promoted, into or out of. Rank names that mean "alt character" in
-- English and French, without case: Alt, Alts, Alt (...), Reroll, Re-roll, R\195\169roll, Twink. Kept in step with
-- ALT_RANK_NAMES in src/services/alt-rank.ts (tests/lua/promotion-rework.test.ts checks both).
local ALT_PREFIXES = { "alt", "reroll", "re-roll", "r\195\169roll", "r\195\169-roll", "twink" }
function tools.isAltRank(rankName)
  if type(rankName) ~= "string" or secret(rankName) then return false end
  local plain = rankName:lower():gsub("^%s+", ""):gsub("%s+$", "")
  plain = plain:gsub("\195\137", "\195\169")
  for _, prefix in ipairs(ALT_PREFIXES) do
    if plain:sub(1, #prefix) == prefix then
      local nextChar = plain:sub(#prefix + 1, #prefix + 1)
      if nextChar == "s" then nextChar = plain:sub(#prefix + 2, #prefix + 2) end
      if nextChar == "" or not nextChar:find("^%a") then return true end
    end
  end
  return false
end
-- Other modules (the promotion panel) hear every roster event after the engine has processed it, and every
-- promotion the roster verified; this replaces their own timers.
tools.onRoster, tools.onVerified = {}, {}
function tools.context()
  local guild, realm = read(GetGuildInfo, "player"), read(GetRealmName)
  local edition = ns.util and ns.util.gameEdition()
  if not text(guild, 120) or guild == "" or not text(realm, 120) or not edition or edition == "unknown" then return nil end
  if realm == "" or realm == "0" then
    -- (WoW Forever 1.60.1) The game no longer gives a realm: keep the scope this guild's audit is already stored under.
    realm = ""
    local scopes = type(GuildedRosterToolsDB) == "table" and GuildedRosterToolsDB.scopes
    if type(scopes) == "table" then
      local head, tail, best = edition .. ":", ":" .. guild, nil
      for key in pairs(scopes) do
        if type(key) == "string" and #key >= #head + #tail and key:sub(1, #head) == head and key:sub(-#tail) == tail then
          local middle = key:sub(#head + 1, #key - #tail)
          if middle ~= "" and (not best or middle < best) then best = middle end
        end
      end
      if best then realm = best end
    end
  end
  return edition .. ":" .. realm .. ":" .. guild, guild, realm, edition
end
function tools.canViewPrivate()
  local api = C_GuildInfo and C_GuildInfo.CanViewOfficerNote or CanViewOfficerNote
  return read(api) == true
end
function tools.authorized()
  return ns.isOfficer and ns.isOfficer() == true and tools.context() ~= nil
end
-- Why this character is not an officer for Guilded, in one line (the buttons stay out of reach, the reason is shown).
function tools.accessMessage()
  if tools.authorized() then return "" end
  local _, rankName, rankIndex = nil, nil, nil
  if type(GetGuildInfo) == "function" then
    local ok, _a, name, index = pcall(GetGuildInfo, "player")
    if ok and not secret(name) and not secret(index) then rankName, rankIndex = name, index end
  end
  if rankName and type(rankIndex) == "number" then
    return string.format(L("Officer access needed: rank %s is not an officer rank in Guilded settings."), tostring(rankName))
  end
  return L("Current officer access is required.")
end
function tools.store()
  if not tools.authorized() then return nil end
  local key = tools.context()
  GuildedRosterToolsDB = type(GuildedRosterToolsDB) == "table" and GuildedRosterToolsDB or { scopes = {} }
  local root = GuildedRosterToolsDB
  root.scopes = type(root.scopes) == "table" and root.scopes or {}
  if not root.scopes[key] then
    local count = 0; for _ in pairs(root.scopes) do count = count + 1 end
    if count >= 10 then return nil end -- do not silently erase another guild's audit
    root.scopes[key] = { audit = {}, serial = 0 }
  end
  return root.scopes[key]
end
function tools.requestRoster()
  if not tools.authorized() or not outOfCombat() then return false end
  local fn = C_GuildInfo and C_GuildInfo.GuildRoster or GuildRoster
  if type(fn) ~= "function" then return false end
  return pcall(fn)
end
function tools.snapshot()
  if not tools.authorized() then return nil, "Current officer access is required." end
  if not outOfCombat() then return nil, "Open this tool after combat." end
  if tools.refreshedScope ~= tools.context() or now() - tools.refreshedAt > 30 or now() < tools.refreshedAt then return nil, "Refresh the full guild roster first." end
  local count, ranks = read(GetNumGuildMembers, true), read(GuildControlGetNumRanks)
  if type(count) ~= "number" or count < 1 or count > 1000 or type(ranks) ~= "number" or ranks < 2 or ranks > 20 or type(GetGuildRosterInfo) ~= "function" then return nil, "A complete readable guild roster is required." end
  local rows, me = {}, nil
  for index = 1, count do
    local ok, name, rankName, rank, level, _, _, public, officer, _, _, classFile, _, _, _, _, _, guid = pcall(GetGuildRosterInfo, index)
    if not ok or not text(name, 160) or name == "" or secret(rank) or type(rank) ~= "number" or rank < 0 or rank >= ranks then return nil, "A complete readable guild roster is required." end
    local key = ns.normalizeName(name)
    if not key or rows[key] then return nil, "Ambiguous character identity." end
    local display = ns.displayName and ns.displayName(name) or name
    rows[key] = { key = key, name = name, display = display, rank = rank, rankName = text(rankName, 120) and rankName or "?", public = text(public, 500) and public or nil,
      officer = tools.canViewPrivate() and text(officer, 500) and officer or nil, guid = text(guid, 100) and guid or nil, index = index,
      level = not secret(level) and type(level) == "number" and level or nil, classFile = text(classFile, 20) and classFile or nil }
    if key == ns.playerName() then me = rows[key] end
  end
  if not me then return nil, "Your character is missing from the roster." end
  local layout = {}
  for i = 1, ranks do
    local rankName = read(GuildControlGetRankName, i)
    layout[i] = text(rankName, 120) and rankName or tostring(i)
  end
  return { rows = rows, actor = me, ranks = ranks, rankNames = layout, layout = table.concat(layout, "\n"), scope = tools.context(), at = now() }
end
-- Where a promotion lands: the next rank up, skipping alt ranks (the Alt rank is never promoted into, and a
-- guild may keep it between Member and Initiate: 17 Nov 2026 root cause of an empty "Ready to promote" list).
-- Owner (8 Dec 2026): a Mute rank for muted members. Never promoted into or out of by the panel, and skipped on the way up like
-- the Alt rank. Same matching as isAltRank; the bot keeps a copy of this list (src/services/alt-rank.ts, MUTE_RANK_NAMES).
local MUTE_PREFIXES = { "mute", "muted", "muet", "muette", "silenced", "silence" }
function tools.isMuteRank(rankName)
  if type(rankName) ~= "string" or secret(rankName) then return false end
  local plain = rankName:lower():gsub("^%s+", ""):gsub("%s+$", "")
  for _, prefix in ipairs(MUTE_PREFIXES) do
    if plain:sub(1, #prefix) == prefix then
      local nextChar = plain:sub(#prefix + 1, #prefix + 1)
      if nextChar == "s" then nextChar = plain:sub(#prefix + 2, #prefix + 2) end
      if nextChar == "" or not nextChar:find("^%a") then return true end
    end
  end
  return false
end
-- A rank the panel never stops at on the way up: Alt or Mute.
function tools.isSkippedRank(rankName) return tools.isAltRank(rankName) or tools.isMuteRank(rankName) end
function tools.promoteTarget(snapshot, row)
  local dest = row.rank - 1
  while dest >= 0 and tools.isSkippedRank(snapshot.rankNames and snapshot.rankNames[dest + 1]) do dest = dest - 1 end
  return dest
end
-- The rank alts belong in: the last (lowest) rank whose NAME is an alt rank (owner request, 20 Nov 2026: "the ALT rank which
-- is the lowest"). nil when the guild has none: callers then show the manual line, never the lowest rank by default
-- (review, 20 Nov 2026). Rank INDEX, 0 = Guild Master.
function tools.altRankIndex(snapshot)
  for i = (snapshot.ranks or 1) - 1, 0, -1 do
    if tools.isAltRank(snapshot.rankNames and snapshot.rankNames[i + 1]) then return i end
  end
  return nil
end
-- True when the rank directly above this member is an alt rank. The addon never promotes in that case (the one-step
-- call would land the member in Alt, and skipping past it is refused or unreliable): the officer does it by hand.
function tools.altInWay(snapshot, row)
  return row.rank > 0 and tools.isSkippedRank(snapshot.rankNames and snapshot.rankNames[row.rank]) == true
end
-- SetGuildMemberRank(rosterIndex, rankNumber) sets a member straight to a rank (what Guild Roster Manager and the
-- Blizzard roster menu use), so a promotion can skip an alt rank. GetGuildRosterInfo's rank index is 0-based (0 = Guild
-- Master); the setter takes the 1-based rank number, the same one GuildControlGetRankName uses: rank number = index + 1.
-- C_GuildInfo.SetGuildRankOrder is never called (19 Nov 2026, owner decision).
tools.RANK_SETTER = "SetGuildMemberRank"
tools.LEGACY_PROMOTE = "GuildPromote"
local clientBuild
-- Self-calibrating base (per client build): the number passed is rankIndex + base. Default base 0 (the roster's own
-- index + 1); if the first promotion lands one rank lower than asked, the base becomes 0 and the officer clicks again.
-- One rank higher, or anything else, is a hard stop (manual mode). A wrong base can only err toward the lower rank.
local function calibration()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return { base = 1, confirmed = false } end
  local c = db.rosterRankBase
  if type(c) == "table" and c.build == clientBuild() and (c.base == 0 or c.base == 1) then return c end
  return { base = 1, confirmed = false }
end
local function saveCalibration(base, confirmed)
  local db = ns.getDb and ns.getDb()
  if type(db) == "table" then db.rosterRankBase = { build = clientBuild(), base = base, confirmed = confirmed } end
end
function tools.rankBase() local c = calibration(); return c.base, c.confirmed == true end
function tools.rankNumber(rankIndex) return rankIndex + calibration().base end
function tools.canSetRank() return type(SetGuildMemberRank) == "function" end
local function permitted(action, target, snapshot, value)
  if target.key == snapshot.actor.key or target.rank <= snapshot.actor.rank then return false end
  if action == "setrank" then
    local dest = tonumber(value)
    if not dest or dest ~= math.floor(dest) or dest <= snapshot.actor.rank or dest >= snapshot.ranks or dest == target.rank then return false end
    if dest < target.rank then return read(CanGuildPromote) == true end
    return read(CanGuildDemote) == true
  end
  if action == "promote" then return tools.promoteTarget(snapshot, target) > snapshot.actor.rank and read(CanGuildPromote) == true end
  if action == "demote" then return target.rank + 1 < snapshot.ranks and read(CanGuildDemote) == true end
  if action == "kick" then return read(CanGuildRemove) == true end
  if action == "public" then return target.public ~= nil and read(CanEditPublicNote) == true end
  if action == "officer" then return target.officer ~= nil and tools.canViewPrivate() and read(C_GuildInfo and C_GuildInfo.CanEditOfficerNote or CanEditOfficerNote) == true end
  return false
end
local function beforeValue(row, action)
  if action == "public" or action == "officer" then return row[action] end
  return row.rank
end
local function operation(row, action, value, dest)
  local api = C_GuildInfo or {}
  if action == "public" or action == "officer" then
    if api.SetNote and row.guid then return api.SetNote, { row.guid, value, action == "public" } end
    if action == "public" then return GuildRosterSetPublicNote, { row.index, value } end
    return GuildRosterSetOfficerNote, { row.index, value }
  end
  if action == "kick" and api.RemoveFromGuild and row.guid then return api.RemoveFromGuild, { row.guid } end
  if (action == "promote" or action == "demote" or action == "setrank") and tools.canSetRank() and row.index then
    local target = action == "promote" and (dest or row.rank - 1) or action == "setrank" and dest or row.rank + 1
    if not target then return nil end
    return SetGuildMemberRank, { row.index, tools.rankNumber(target) }
  end
  -- "setrank" without the setter: only one step up or down can use the one-step calls.
  if action == "setrank" then
    if dest == row.rank - 1 then action = "promote" elseif dest == row.rank + 1 then action = "demote" else return nil end
  end
  -- Fallback: the one-step calls, only when the next rank up IS the target (they cannot skip an alt rank).
  if action == "promote" and dest and dest ~= row.rank - 1 then return nil end
  local name = ns.util and ns.util.address(row.name) or row.name
  if ns.util.gameEdition() == "forever" and not name:find(" ", 1, true) then
    -- Only a known full display name may substitute for the raw roster spelling.
    name = row.display
    if not name:find(" ", 1, true) then return nil end
  end
  if action == "promote" then return api.Promote or GuildPromote, { name } end
  if action == "demote" then return api.Demote or GuildDemote, { name } end
  if action == "kick" then return api.Uninvite or GuildUninvite, { name } end
end
-- Actions the game refused. WoW Forever blocks addons from editing guild notes, even on a
-- click (8 Nov 2026: "Guilded has been blocked from an action only available to the Blizzard
-- UI"). Any other refusal (ADDON_ACTION_BLOCKED/FORBIDDEN right after a request) is remembered
-- per client build, so the popup shows at most once and Guilded stops asking.
local function actionClass(action)
  if action == "public" or action == "officer" then return "note" end
  if action == "kick" then return "kick" end
  return "rank"
end
function clientBuild()
  if type(GetBuildInfo) ~= "function" then return "?" end
  local ok, _, build = pcall(GetBuildInfo)
  return ok and not secret(build) and tostring(build or "?") or "?"
end
local function blockedTable()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  db.rosterBlocked = type(db.rosterBlocked) == "table" and db.rosterBlocked or {}
  return db.rosterBlocked
end
function tools.isBlocked(action)
  local class = actionClass(action)
  if class == "note" and ns.util and ns.util.gameEdition and ns.util.gameEdition() == "forever" then return true end
  local blocked = blockedTable()
  return blocked ~= nil and blocked[class] ~= nil and blocked[class] == clientBuild()
end
function tools.blockedMessage(action)
  if actionClass(action) == "note" then return "WoW does not let addons edit guild notes on this client. Edit them in the guild roster." end
  return "WoW refused this action for addons on this client. Do it from the guild roster."
end
-- Core calls this on ADDON_ACTION_BLOCKED/FORBIDDEN naming Guilded. Returns true when it was ours.
function tools.onBlocked()
  local last = tools.lastCall
  if not last or now() - last.at > 2 or now() < last.at then return false end
  tools.lastCall = nil
  local blocked = blockedTable(); if blocked then blocked[last.class] = clientBuild() end
  local p = tools.plan
  if p and p.pending then
    p.pending.record.status = "blocked"; p.pending.item.status = "blocked"; p.pending = nil; p.confirmed = false
  end
  return true
end
local function makePlan(entries)
  if tools.plan and tools.plan.pending then return nil, "Wait for the pending operation to be verified." end
  local snapshot, err = tools.snapshot(); if not snapshot then return nil, err end
  local plan = { scope = snapshot.scope, actor = snapshot.actor.key, actorGuid = snapshot.actor.guid, layout = snapshot.layout, at = now(), rows = {}, cursor = 1, confirmed = false, blocked = false, kicks = 0 }
  local seen = {}
  for _, input in ipairs(entries) do
    local row, matches
    matches = 0
    for _, candidate in pairs(snapshot.rows) do
      if input.name:lower() == candidate.name:lower() or input.name:lower() == candidate.display:lower() then row = candidate; matches = matches + 1 end
    end
    local item = { name = input.name, action = input.action, value = input.value, status = "ready" }
    if matches ~= 1 or not row then item.status = "Unknown or ambiguous character."
    elseif seen[row.key] then item.status = "Duplicate character in plan."
    elseif not permitted(input.action, row, snapshot, input.value) then item.status = "Permission or rank hierarchy prevents this action."
    else
      seen[row.key] = true
      item.key, item.guid, item.before, item.beforeRank = row.key, row.guid, beforeValue(row, input.action), row.rank
      item.after = input.action == "promote" and tools.promoteTarget(snapshot, row) or input.action == "demote" and row.rank + 1 or input.action == "setrank" and tonumber(input.value) or input.action == "kick" and "removed" or input.value
      local fn = operation(row, input.action, input.value, (input.action == "promote" or input.action == "setrank") and item.after or nil)
      if type(fn) ~= "function" then item.status = "This action is unavailable on this client."
      elseif item.before == item.after then item.status = "unchanged" end
    end
    if item.status ~= "ready" and item.status ~= "unchanged" then plan.blocked = true end
    if input.action == "kick" then plan.kicks = plan.kicks + 1 end
    plan.rows[#plan.rows + 1] = item
  end
  plan.phrase = (plan.kicks > 0 and "REMOVE " or "APPLY ") .. #plan.rows
  tools.plan = plan
  return plan
end
function tools.preview(input)
  tools.invalidatePreview()
  if tools.plan and tools.plan.pending then return nil, "Wait for the pending operation to be verified." end
  if type(input) ~= "string" or #input > 12000 then return nil, "Plan too large (50 rows maximum)." end
  input = input:gsub("\r\n", "\n")
  local rows = {}; local first = true
  for line in (input .. "\n"):gmatch("([^\n]*)\n") do
    if line ~= "" then
      if first then
        if line ~= "character\taction\tvalue" then return nil, "Expected tab-separated header: character, action, value." end
        first = false
      else
        local name, action, value = line:match("^([^\t]+)\t([^\t]+)\t([^\t]*)$")
        if not name or not text(name, 160) or not ({ promote = true, demote = true, setrank = true, kick = true, public = true, officer = true })[action]
          or not text(value, 31) or ((action == "kick" or action == "promote" or action == "demote") and value ~= "") or (action == "setrank" and not value:find("^%d+$")) then return nil, "Invalid action, name or note (31 bytes maximum)." end
        rows[#rows + 1] = { name = name, action = action, value = value }
        if #rows > 50 then return nil, "Plan too large (50 rows maximum)." end
      end
    end
  end
  if #rows == 0 then return nil, "The plan has no actions." end
  return makePlan(rows)
end
function tools.confirm(phrase)
  local p = tools.plan
  if not p or p.blocked or phrase ~= p.phrase or p.scope ~= tools.context() or now() - p.at > 120 or not tools.authorized() then return false end
  p.confirmed = true; return true
end
local function auditText(item)
  if item.action == "officer" and not tools.canViewPrivate() then return "[private]" end
  return tostring(item.before or "?") .. " -> " .. tostring(item.after or "?")
end
function tools.describe()
  if not tools.authorized() then return L("Current officer access is required.") end
  local p = tools.plan
  if not p or p.scope ~= tools.context() then return L("Preview a plan first. No actions run automatically.") end
  local lines = { L("One click sends one action. Wait for roster verification before continuing."), L("Confirmation") .. ": " .. p.phrase }
  if p.kicks > 0 then lines[#lines + 1] = L("Removal cannot be undone. Reinviting requires the player's acceptance.") end
  for i, row in ipairs(p.rows) do lines[#lines + 1] = i .. ". " .. row.name .. " / " .. row.action .. " / " .. auditText(row) .. " / " .. L(row.status) end
  return table.concat(lines, "\n")
end
function tools.step()
  local p = tools.plan
  if not p or not p.confirmed or p.blocked or p.pending or now() - p.at > 120 or p.scope ~= tools.context() then return false, "Preview and confirm a fresh plan first." end
  local snapshot, err = tools.snapshot(); if not snapshot then p.confirmed = false; return false, err end
  if snapshot.actor.key ~= p.actor or snapshot.actor.guid ~= p.actorGuid or snapshot.layout ~= p.layout then p.confirmed = false; return false, "Officer identity or guild ranks changed." end
  while p.rows[p.cursor] and p.rows[p.cursor].status == "unchanged" do p.cursor = p.cursor + 1 end
  local item = p.rows[p.cursor]; if not item then return false, "Plan complete." end
  if tools.isBlocked(item.action) then item.status = "blocked"; p.confirmed = false; return false, tools.blockedMessage(item.action) end
  local current = snapshot.rows[item.key]
  if not current or current.guid ~= item.guid or current.rank ~= item.beforeRank or beforeValue(current, item.action) ~= item.before or not permitted(item.action, current, snapshot, item.value) then
    item.status = "Roster changed; preview again."; p.confirmed = false; return false, item.status
  end
  local fn, args = operation(current, item.action, item.value, (item.action == "promote" or item.action == "setrank") and item.after or nil)
  if type(fn) ~= "function" then p.confirmed = false; return false, "This action is unavailable on this client." end
  local store = tools.store(); if not store then return false, "Local audit storage is unavailable." end
  store.serial = (store.serial or 0) + 1
  local record = { id = store.serial, at = epoch(), actor = p.actor, key = item.key, name = item.name, guid = item.guid, action = item.action, before = item.before, after = item.after, status = "requested" }
  store.audit[#store.audit + 1] = record
  while #store.audit > 200 do table.remove(store.audit, 1) end
  item.status = "requested"; p.pending = { item = item, record = record, generation = tools.generation, at = now() }
  tools.lastCall = { class = actionClass(item.action), at = now() }
  local ok = pcall(fn, unpack(args))
  if not ok then record.status = "failed"; item.status = "failed"; p.pending = nil; p.confirmed = false; return false, "The game rejected the request. Preview again." end
  tools.requestRoster()
  return true
end
function tools.verify()
  local p = tools.plan; if not p or not p.pending then return end
  local pending = p.pending
  if p.scope ~= tools.context() or now() - pending.at > 15 or now() < pending.at then
    pending.record.status = "unverified"; pending.item.status = "unverified"; p.pending = nil; p.confirmed = false; return
  end
  if tools.generation <= pending.generation or pending.checked == tools.generation then return end
  pending.checked = tools.generation
  local snapshot = tools.snapshot(); if not snapshot then return end
  local row, item = snapshot.rows[pending.item.key], pending.item
  local changed = item.action == "kick" and not row or row and row.guid == item.guid and beforeValue(row, item.action) == item.after
  -- Calibrate the rank number base from the first promotion: on target = confirmed; one rank lower = base 0 (the
  -- officer clicks again, nothing is retried here); one higher or anything else = stop, manual mode.
  if row and row.guid == item.guid and (item.action == "promote" or item.action == "setrank") and tools.canSetRank() and row.rank ~= item.beforeRank then
    local base, confirmed = tools.rankBase()
    if row.rank == item.after then
      if not confirmed then saveCalibration(base, true) end
    elseif row.rank == item.after + 1 and base == 1 and not confirmed then
      saveCalibration(0, false)
      pending.record.status = "landed one rank low"; item.status = "landed one rank low"; p.pending = nil; p.confirmed = false
      if ns.message then ns.message(L("That promotion landed one rank low. Guilded adjusted the rank numbering for this game build: click Promote again.")) end
      return
    end
  end
  -- The member moved, but not to the rank asked for (and not the one-off a base switch explains): stop asking.
  if not changed and row and row.guid == item.guid and (item.action == "promote" or item.action == "demote" or item.action == "setrank") and row.rank ~= item.beforeRank then
    pending.record.status = "landed at the wrong rank"; item.status = "landed at the wrong rank"; p.pending = nil; p.confirmed = false
    local blocked = blockedTable(); if blocked then blocked.rank = clientBuild() end
    if ns.message then ns.message(L("A promotion landed at an unexpected rank. Guilded stopped promoting; use the guild roster.")) end
    return
  end
  if changed then
    pending.record.status = "verified"; item.status = "verified"; p.pending = nil; p.cursor = p.cursor + 1
    for _, fn in ipairs(tools.onVerified) do pcall(fn, item, pending.record) end
  end
end
function tools.cancel()
  if tools.plan and tools.plan.pending then
    tools.plan.pending.record.status = "unverified"
  end
  tools.plan = nil
end
-- Editing or rejecting a draft must not leave an older plan confirmable.
-- Keep an in-flight receipt until verified; never silently lose its outcome.
function tools.invalidatePreview()
  if tools.plan and tools.plan.pending then tools.plan.confirmed = false
  else tools.plan = nil end
end
function tools.undoPreview()
  tools.invalidatePreview()
  if tools.plan and tools.plan.pending then return nil, "Wait for the pending operation to be verified." end
  local store = tools.store(); if not store then return nil, "Current officer access is required." end
  local snapshot, err = tools.snapshot(); if not snapshot then return nil, err end
  for i = #store.audit, 1, -1 do
    local record = store.audit[i]
    if record.status == "verified" and record.action ~= "kick" then
      local row = snapshot.rows[record.key]
      if not row or row.guid ~= record.guid or beforeValue(row, record.action) ~= record.after then return nil, "Roster changed; recovery would overwrite newer data." end
      if record.action == "promote" and type(record.before) == "number" and type(record.after) == "number" and record.before - record.after > 1 then return nil, "No reversible verified action is available." end -- a promotion that skipped an alt rank cannot be undone one step at a time
      if record.action == "setrank" then
        if type(record.before) ~= "number" then return nil, "No reversible verified action is available." end
        return makePlan({ { name = row.name, action = "setrank", value = tostring(record.before) } })
      end
      local action = record.action == "promote" and "demote" or record.action == "demote" and "promote" or record.action
      return makePlan({ { name = row.name, action = action, value = (action == "public" or action == "officer") and record.before or "" } })
    end
  end
  return nil, "No reversible verified action is available."
end
function tools.auditText()
  local store = tools.store(); if not store then return L("Current officer access is required.") end
  local lines = { L("Local action audit. Requested or unverified does not mean success.") }
  for i = math.max(1, #store.audit - 49), #store.audit do
    local row = store.audit[i]; lines[#lines + 1] = row.id .. " / " .. row.at .. " / " .. row.name .. " / " .. row.action .. " / " .. auditText(row) .. " / " .. L(row.status)
  end
  return table.concat(lines, "\n")
end
local frame = CreateFrame("Frame")
for _, event in ipairs({ "GUILD_ROSTER_UPDATE", "PLAYER_GUILD_UPDATE", "PLAYER_LOGIN" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event)
  if event == "GUILD_ROSTER_UPDATE" then tools.generation = tools.generation + 1; tools.refreshedAt = now(); tools.refreshedScope = tools.context(); tools.verify()
    for _, fn in ipairs(tools.onRoster) do pcall(fn) end
  elseif event == "PLAYER_GUILD_UPDATE" then tools.cancel(); tools.refreshedAt = -1000
  elseif event == "PLAYER_LOGIN" then
    local store = tools.store()
    if store then for _, record in ipairs(store.audit) do if record.status == "requested" then record.status = "unverified" end end end
  end
end)
local elapsedSinceVerify = 0
frame:SetScript("OnUpdate", function(_, elapsed)
  elapsedSinceVerify = elapsedSinceVerify + (elapsed or 0.25)
  if elapsedSinceVerify < 0.25 then return end
  elapsedSinceVerify = 0
  if tools.plan and tools.plan.pending then tools.verify() end
end)
