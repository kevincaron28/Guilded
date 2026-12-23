-- The guild's group finder in game (23 Dec 2026, owner: "I want this group finder in discord linked with the application
-- groupfinder and addon"). The Guild groups page lists the same open groups as the Discord group finder and the phone, with
-- Tank / Healer / DPS to join and Leave.
--
-- One source of truth: the bot's group, one signup per member and group.
--   * Discord and phone -> game: the companion writes the guild's open groups next to the standings
--     (GuildedGroups.list[n] = { id, kind, title, dungeon, min, max, size, status, leader, at, needs = { "TANK", ... },
--     members = { { name, "T"|"H"|"D", CLASS, level, waiting }, ... } }).
--   * Game -> Discord and phone: a click saves db.groupAnswers[groupId] = { action = "JOIN"|"LEAVE", role, at, name }; the
--     companion uploads it and the bot applies it like a button press on Discord (same seats, waitlist and level check).
--   * Conflict rule, the same on both sides: the LATEST change per member wins. Here a click newer than the standings shows as
--     "waiting for the next upload"; the bot skips a click older than the member's last change made on Discord or the phone.
-- The leader's Invite group sends the party invites (util.partyInvite); nothing here is automatic: every answer is a click.
--
--   /guilded groups                       the open groups
--   /guilded groups join N [tank|healer|dps]
--   /guilded groups leave N
--   /guilded groups invite N              the leader invites the group's players
local _, ns = ...
local M = {}
ns.groupFinder = M

local DOT = " \194\183 "
local PER_PAGE = 3
local KEEP_ANSWERS = 2 * 86400
-- After the standings file is this much newer than a click, the list is taken as the truth.
local GRACE = 120
local ROLE_TEXT = { TANK = "Tank", HEALER = "Healer", DPS = "DPS" }
local ROLE_OF = { T = "TANK", H = "HEALER", D = "DPS" }

local function L(text) return ns.L and ns.L(text) or text end
local function active() return not ns.moduleActive or ns.moduleActive("groupfinder") end
local function db() return ns.getDb and ns.getDb() or nil end
local function say(text) if ns.message then ns.message(text) end end
local function epoch()
  if type(GetServerTime) == "function" then return GetServerTime() end
  return time()
end
local function short(name)
  if type(name) ~= "string" then return nil end
  return ns.normalizeName and ns.normalizeName(name) or name
end
local function me() return short(ns.playerName and ns.playerName() or nil) end
-- Same person: the whole name, or the first name of a Forever "First Last" name.
local function sameName(a, b)
  if type(a) ~= "string" or type(b) ~= "string" then return false end
  a, b = string.lower(a), string.lower(b)
  if a == b then return true end
  local firstA, firstB = a:match("^(%S+)"), b:match("^(%S+)")
  return (not a:find(" ") and a == firstB) or (not b:find(" ") and b == firstA)
end
M.sameName = sameName

local function answers()
  local d = db()
  if not d then return {} end
  d.groupAnswers = d.groupAnswers or {}
  return d.groupAnswers
end
-- Reads never create the saved table (an empty one would be uploaded for nothing).
local function answerFor(id)
  local d = db()
  return d and d.groupAnswers and d.groupAnswers[id] or nil
end

local function standingsStamp()
  local stamp = type(GuildedGroups) == "table" and GuildedGroups.updatedAt or nil
  if type(stamp) ~= "string" then stamp = type(GuildedStandings) == "table" and GuildedStandings.updatedAt or nil end
  return ns.util and ns.util.isoEpoch and type(stamp) == "string" and ns.util.isoEpoch(stamp) or 0
end

-- The role used by the next Join: the last one picked, DPS at first.
function M.role()
  local d = db()
  local role = d and d.groupRole
  return ROLE_TEXT[role] and role or "DPS"
end
function M.setRole(role)
  local d = db()
  if d and ROLE_TEXT[role] then d.groupRole = role end
end

-- The groups as the companion wrote them, with the player's own pending click laid over each.
-- Latest wins: a click stays "pending" until the standings are newer than it (plus a short grace), then the list is the truth.
function M.groups()
  local list = type(GuildedGroups) == "table" and type(GuildedGroups.list) == "table" and GuildedGroups.list or {}
  local stamp, myName, out = standingsStamp(), me(), {}
  for _, group in ipairs(list) do
    if type(group) == "table" and type(group.id) == "string" and type(group.title) == "string" then
      local entry = { id = group.id, kind = group.kind or "DUNGEON", title = group.title, dungeon = group.dungeon or "", min = tonumber(group.min), max = tonumber(group.max),
        size = tonumber(group.size) or 5, status = group.status == "STARTED" and "STARTED" or "OPEN", leader = group.leader or "", needs = {}, members = {}, counts = { TANK = 0, HEALER = 0, DPS = 0 } }
      for _, role in ipairs(type(group.needs) == "table" and group.needs or {}) do if ROLE_TEXT[role] then entry.needs[role] = true end end
      for _, row in ipairs(type(group.members) == "table" and group.members or {}) do
        if type(row) == "table" and type(row[1]) == "string" then
          local member = { name = row[1], role = ROLE_OF[row[2]] or "DPS", class = row[3] or "", level = tonumber(row[4]), waiting = row[5] == true }
          if sameName(member.name, myName) then entry.mineRow = member end
          entry.members[#entry.members + 1] = member
          if not member.waiting then entry.counts[member.role] = entry.counts[member.role] + 1 end
        end
      end
      entry.leaderIsMe = sameName(entry.leader, myName)
      local answer = answerFor(group.id)
      if type(answer) == "table" and (tonumber(answer.at) or 0) + GRACE > stamp then entry.pending = answer end
      out[#out + 1] = entry
    end
  end
  return out
end

local function levelsText(entry)
  if entry.min and entry.max then return entry.min == entry.max and tostring(entry.min) or (entry.min .. "-" .. entry.max) end
  if entry.min then return entry.min .. "+" end
  return nil
end

-- "Tank 0/1 - Healer 1/1 - DPS 2/3" for a dungeon; "4/10" for a group that takes any role.
function M.countText(entry)
  if entry.kind == "DUNGEON" then
    return string.format("%s %d/1%s%s %d/1%s%s %d/3", L("Tank"), entry.counts.TANK, DOT, L("Healer"), entry.counts.HEALER, DOT, L("DPS"), entry.counts.DPS)
  end
  return string.format("%d/%d", entry.counts.TANK + entry.counts.HEALER + entry.counts.DPS, entry.size)
end

-- The players, as on Discord: "Lebowski Holyroller (60, Healer)".
function M.membersText(entry)
  local parts = {}
  for _, member in ipairs(entry.members) do
    local facts = {}
    if member.level then facts[#facts + 1] = tostring(member.level) end
    facts[#facts + 1] = L(ROLE_TEXT[member.role])
    if member.waiting then facts[#facts + 1] = L("waiting") end
    parts[#parts + 1] = member.name .. " (" .. table.concat(facts, ", ") .. ")"
  end
  return #parts > 0 and table.concat(parts, ", ") or L("Nobody yet")
end

-- Where the player stands: in the group, a click on its way, or nothing.
function M.mineText(entry)
  local pending = entry.pending
  if pending then
    if pending.action == "LEAVE" then return L("Leaving: reaches Discord with the next companion upload.") end
    return string.format(L("Joining as %s: reaches Discord with the next companion upload."), L(ROLE_TEXT[pending.role] or "DPS"))
  end
  if entry.mineRow then
    return entry.mineRow.waiting and string.format(L("You are on the waitlist as %s."), L(ROLE_TEXT[entry.mineRow.role]))
      or string.format(L("You are in as %s."), L(ROLE_TEXT[entry.mineRow.role]))
  end
  return ""
end

local function lineFor(entry, index)
  local head = string.format("%d. %s", index, entry.title)
  local facts = {}
  local levels = levelsText(entry)
  if levels then facts[#facts + 1] = L("Levels") .. " " .. levels end
  facts[#facts + 1] = entry.status == "STARTED" and L("Started") or L("Open")
  if entry.leader ~= "" then facts[#facts + 1] = L("Leader") .. ": " .. entry.leader end
  return head .. "\n" .. table.concat(facts, DOT) .. "\n" .. M.countText(entry) .. "\n" .. M.membersText(entry)
end
M.lineFor = lineFor

-- Join as a role, or Leave. Saved for the companion; the bot applies it like the Discord buttons.
function M.answer(entry, action, role)
  if not active() or type(entry) ~= "table" or type(entry.id) ~= "string" then return false end
  if action ~= "JOIN" and action ~= "LEAVE" then return false end
  local name = me()
  if not name then return false end
  if action == "LEAVE" and not entry.mineRow and not (entry.pending and entry.pending.action == "JOIN") then
    say(L("You are not in this group.")) return false
  end
  role = ROLE_TEXT[role] and role or M.role()
  answers()[entry.id] = { action = action, role = action == "JOIN" and role or nil, at = epoch(), name = name }
  if action == "JOIN" then
    M.setRole(role)
    say(string.format(L("Joining %s as %s."), entry.title, L(ROLE_TEXT[role])) .. " " .. L("It reaches Discord with the next companion upload."))
  else
    say(string.format(L("Leaving %s."), entry.title) .. " " .. L("It reaches Discord with the next companion upload."))
  end
  if M.refreshView then M.refreshView() end
  return true
end

-- The leader sends the party invites to the group's seated players (never in combat; the game may refuse: then the copy box line).
function M.invite(entry)
  if type(entry) ~= "table" then return 0 end
  if not entry.leaderIsMe then say(L("Only the group's leader can invite its players.")) return 0 end
  local sent, myName = 0, me()
  for _, member in ipairs(entry.members) do
    if not member.waiting and not sameName(member.name, myName) then
      if ns.util and ns.util.partyInvite and ns.util.partyInvite(member.name, "guild group") then sent = sent + 1 end
    end
  end
  if sent > 0 then say(string.format(L("Invited %d player(s) to %s."), sent, entry.title))
  else say(L("No invite was sent: you may be in combat, not the party's leader, or the game refused it. Type /invite and the name.")) end
  return sent
end

-- Old clicks are dropped (a group lasts a day).
function M.prune()
  local d = db()
  local list = d and d.groupAnswers
  if not list then return end
  local now = epoch()
  for id, answer in pairs(list) do
    if type(answer) ~= "table" or (tonumber(answer.at) or 0) < now - KEEP_ANSWERS then list[id] = nil end
  end
end

-- ---------------------------------------------------------------------
-- The Guild groups page of the tools window (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local ROW = 140

function M.buildPage(page, ui)
  local newLabel, newButton, at = ui.newLabel, ui.newButton, ui.at
  local view = { offset = 0, blocks = {} }
  M.view = view
  local intro = at(newLabel(page, "The same groups as the Discord group finder and the phone. Your clicks reach Discord with the next companion upload; new groups show after it refreshes the standings.", "GameFontHighlightSmall"), page, 0, 0)
  if ui.width and intro.SetWidth then intro:SetWidth(ui.width) end
  if intro.SetJustifyH then intro:SetJustifyH("LEFT") end
  for i = 1, PER_PAGE do
    local block = { top = -52 - (i - 1) * ROW }
    block.text = at(newLabel(page, "", "GameFontHighlight"), page, 0, block.top)
    if ui.width then block.text:SetWidth(ui.width) end
    block.tank = at(newButton(page, "Tank", 70, function() if block.entry then M.answer(block.entry, "JOIN", "TANK") end end), page, 0, block.top - 84)
    block.heal = at(newButton(page, "Healer", 70, function() if block.entry then M.answer(block.entry, "JOIN", "HEALER") end end), page, 76, block.top - 84)
    block.dps = at(newButton(page, "DPS", 70, function() if block.entry then M.answer(block.entry, "JOIN", "DPS") end end), page, 152, block.top - 84)
    block.leave = at(newButton(page, "Leave", 70, function() if block.entry then M.answer(block.entry, "LEAVE") end end), page, 228, block.top - 84)
    block.invite = at(newButton(page, "Invite group", 100, function() if block.entry then M.invite(block.entry) end end), page, 304, block.top - 84)
    block.mine = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, block.top - 112)
    view.blocks[i] = block
  end
  view.empty = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, -56)
  if ui.width and view.empty.SetWidth then view.empty:SetWidth(ui.width) end
  view.prev = at(newButton(page, "Previous", 90, function() view.offset = math.max(0, view.offset - PER_PAGE); M.refreshView() end), page, 0, -52 - PER_PAGE * ROW)
  view.next = at(newButton(page, "Next", 90, function() view.offset = view.offset + PER_PAGE; M.refreshView() end), page, 96, -52 - PER_PAGE * ROW)
  function M.refreshView()
    if not (page.IsShown and page:IsShown()) then return end
    local groups = M.groups()
    if view.offset >= #groups then view.offset = 0 end
    for i, block in ipairs(view.blocks) do
      local entry = groups[view.offset + i]
      block.entry = entry
      if entry then
        block.text:SetText(lineFor(entry, view.offset + i))
        block.mine:SetText(M.mineText(entry))
        block.text:Show(); block.mine:Show(); block.leave:Show()
        for role, button in pairs({ TANK = block.tank, HEALER = block.heal, DPS = block.dps }) do
          -- A dungeon offers only the roles with a free seat (a full role still takes the waitlist from Discord); other groups any role.
          if entry.kind ~= "DUNGEON" or entry.needs[role] or (entry.mineRow and entry.mineRow.role == role) then button:Show() else button:Hide() end
        end
        if entry.leaderIsMe then block.invite:Show() else block.invite:Hide() end
      else
        block.text:SetText(""); block.mine:SetText("")
        block.text:Hide(); block.mine:Hide(); block.tank:Hide(); block.heal:Hide(); block.dps:Hide(); block.leave:Hide(); block.invite:Hide()
      end
    end
    view.empty:SetText(#groups == 0 and L("No open guild groups known yet. Post one with the pinned button in Discord or on the phone; the companion brings them here.") or "")
    if #groups > PER_PAGE then view.prev:Show(); view.next:Show() else view.prev:Hide(); view.next:Hide() end
  end
  local elapsed = 0
  page:SetScript("OnShow", function() M.refreshView() end)
  page:SetScript("OnUpdate", function(_, dt)
    elapsed = elapsed + dt
    if elapsed >= 5 then elapsed = 0; M.refreshView() end
  end)
  M.refreshView()
end

-- ---------------------------------------------------------------------
-- /guilded groups
-- ---------------------------------------------------------------------

local ROLE_WORD = { tank = "TANK", healer = "HEALER", heal = "HEALER", dps = "DPS", dd = "DPS" }

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["groups"] = function(args)
  if not active() then say(L("The guild group finder is turned off.")) return end
  local first = string.lower(args[1] or "")
  local groups = M.groups()
  if first == "join" or first == "leave" or first == "invite" then
    local entry = groups[tonumber(args[2]) or 0]
    if not entry then say(L("Use the number from /guilded groups.")) return end
    if first == "join" then M.answer(entry, "JOIN", ROLE_WORD[string.lower(args[3] or "")])
    elseif first == "leave" then M.answer(entry, "LEAVE")
    else M.invite(entry) end
    return
  end
  if #groups == 0 then say(L("No open guild groups known yet. Post one with the pinned button in Discord or on the phone; the companion brings them here.")) return end
  for i, entry in ipairs(groups) do
    local mine = M.mineText(entry)
    say((lineFor(entry, i):gsub("\n", " - ")) .. (mine ~= "" and (" (" .. mine .. ")") or ""))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded groups [join N [tank||healer||dps] || leave N || invite N] - the guild's open groups from Discord and the phone")

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function() pcall(M.prune) end)
