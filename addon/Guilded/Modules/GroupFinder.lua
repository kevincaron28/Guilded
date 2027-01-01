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
--   * (31 Dec 2026) No companion here: the click goes to the online officers (SignupSync.lua) and an officer's companion takes it to
--     Discord; the list of groups comes from an officer too (OfficerBridge.lua). The page says each time that it is not on Discord yet.
-- The leader's Invite group sends the party invites (util.partyInvite); nothing here is automatic: every answer is a click.
--
-- Posting a new group (23 Dec 2026, roadmap "posting a new group from the addon"): Post a group picks a dungeon (English names, as on
-- Discord), the levels, a time, the roles wanted, your own role and a note. It saves db.groupPosts[requestId] = { dungeon, levels, when,
-- roles = { "TANK", ... }, role, note, at, name }; the companion uploads it and the bot creates the group with the phone's rules (the
-- guild's finder channel, at most three open groups, your own linked character) and posts it in Discord. The bot's answer comes back as
-- GuildedGroupPosts[requestId] = { status = "posted"|"refused"|"waiting", group, title, code, message }; until then it shows as on its way.
-- One post waits at a time; an answered post is marked done (the companion stops sending it).
-- PvP groups (24 Dec 2026, roadmap AN2): the same form and record, with `dungeon` naming a battleground ("wsg", "bg" for any), "arena" or
-- "worldpvp" (PVP_PLACES), and `size` for how many players. A bot from before this refuses the name, and the page says it needs an update.
-- Open raids (1 Jan 2027, roadmap FR1): the same form and record, with `dungeon` = "raid-" and the bot's preset (RAIDS), `day` (a date), `when`
-- (the hours, "20:00 to 23:00") and `loot`. The bot posts it in the raid signup channel, led by the player, with the rules of Discord's own
-- form. Open raids only: a core's raid is planned in Discord by whoever runs the core and stays private.
--
--   /guilded groups                       the open groups
--   /guilded groups join N [tank|healer|dps]
--   /guilded groups leave N
--   /guilded groups invite N              the leader invites the group's players
--   /guilded groups post DUNGEON [tank|healer|dps]   post a new group (the dungeon's short name, e.g. brd, or its English name)
--   /guilded groups post wsg|ab|av|bg|arena|worldpvp [tank|healer|dps] [note]   post a new PvP group
local _, ns = ...
local M = {}
ns.groupFinder = M

local DOT = " \194\183 "
local PER_PAGE = 3
local KEEP_ANSWERS = 2 * 86400
-- A list an officer handed over: an open group ends after a day on Discord, so an old copy never shows it for longer.
local HANDED_GROUP = 86400
-- Without a companion only the list itself shows that a click arrived; after this long the list is taken as the truth.
local NO_APP_WAIT = 12 * 3600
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

local function hasApp() return not (ns.raidSignup and ns.raidSignup.hasApp) or ns.raidSignup.hasApp() end
-- How a click or a post gets to Discord. It is never there right away, and the player is told so each time.
function M.routeText(click)
  if not hasApp() then return L("Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.") end
  if type(click) == "table" and click.savedAt then return L("On its way to Discord.") end
  return L("Not on Discord yet: it goes there after your next /reload or logout.")
end
local function clean(text, max)
  if type(text) ~= "string" then return "" end
  text = text:gsub("[%c|]", " "):gsub("%s+", " "):gsub("^%s+", ""):gsub("%s+$", "")
  return string.sub(text, 1, max)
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
  local handed = type(GuildedGroups) == "table" and GuildedGroups.handed
  for _, group in ipairs(list) do
    local made = type(group) == "table" and type(group.at) == "string" and ns.util and ns.util.isoEpoch and ns.util.isoEpoch(group.at) or nil
    if type(group) == "table" and type(group.id) == "string" and type(group.title) == "string" and not (handed and (not made or made < epoch() - HANDED_GROUP)) then
      local entry = { id = group.id, kind = group.kind or "DUNGEON", title = clean(group.title, 80), made = made, dungeon = clean(group.dungeon, 60), min = tonumber(group.min), max = tonumber(group.max),
        activity = group.activity or "", size = tonumber(group.size) or 5, status = group.status == "STARTED" and "STARTED" or "OPEN", leader = clean(group.leader, 40), needs = {}, members = {}, counts = { TANK = 0, HEALER = 0, DPS = 0 } }
      for _, role in ipairs(type(group.needs) == "table" and group.needs or {}) do if ROLE_TEXT[role] then entry.needs[role] = true end end
      for _, row in ipairs(type(group.members) == "table" and group.members or {}) do
        if type(row) == "table" and type(row[1]) == "string" then
          local member = { name = clean(row[1], 40), role = ROLE_OF[row[2]] or "DPS", class = row[3] or "", level = tonumber(row[4]), waiting = row[5] == true }
          if sameName(member.name, myName) then entry.mineRow = member end
          entry.members[#entry.members + 1] = member
          if not member.waiting then entry.counts[member.role] = entry.counts[member.role] + 1 end
        end
      end
      entry.leaderIsMe = sameName(entry.leader, myName)
      local answer = answerFor(group.id)
      if type(answer) == "table" then
        if hasApp() then
          if not ns.util.listKnowsClick(answer, stamp, GRACE) then entry.pending = answer end
        else
          -- A newer list from an officer proves nothing about this click: it is done once the list shows what it asked for.
          local shows
          if answer.action == "LEAVE" then shows = entry.mineRow == nil else shows = entry.mineRow ~= nil and entry.mineRow.role == answer.role end
          if not shows and stamp < (tonumber(answer.at) or 0) + NO_APP_WAIT then entry.pending = answer end
        end
      end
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
  return string.format("%s %d/%d", L("Players"), entry.counts.TANK + entry.counts.HEALER + entry.counts.DPS, entry.size)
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
    if pending.action == "LEAVE" then return L("Leaving.") .. " " .. M.routeText(pending) end
    return string.format(L("Joining as %s."), L(ROLE_TEXT[pending.role] or "DPS")) .. " " .. M.routeText(pending)
  end
  if entry.mineRow then
    return entry.mineRow.waiting and string.format(L("You are on the waitlist as %s."), L(ROLE_TEXT[entry.mineRow.role]))
      or string.format(L("You are in as %s."), L(ROLE_TEXT[entry.mineRow.role]))
  end
  return ""
end

-- What a PvP group plays, as Discord's post names it; nil for the others.
function M.kindText(entry)
  if entry.kind == "WORLDPVP" then return L("World PvP") end
  if entry.kind == "PVP" then return entry.activity == "arena" and L("Arena") or L("Battleground") end
  return nil
end

local function lineFor(entry, index)
  local head = string.format("|cffffd100%d. %s|r", index, entry.title)
  local facts = { M.kindText(entry) }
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
  ns.util.noteClick(answers()[entry.id])
  if action == "JOIN" then
    M.setRole(role)
    say(string.format(L("Joining %s as %s."), entry.title, L(ROLE_TEXT[role])) .. " " .. M.routeText())
  else
    say(string.format(L("Leaving %s."), entry.title) .. " " .. M.routeText())
  end
  if ns.signupSync and ns.signupSync.shareGroup then pcall(ns.signupSync.shareGroup, entry.id) end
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
-- Posting a new group from the game
-- ---------------------------------------------------------------------

-- WoW Forever's 5-player dungeons, the same keys and English names as the Discord form (src/services/group-form.ts FINDER_DUNGEONS).
local DUNGEONS = {
  { key = "rfc", name = "Ragefire Chasm", short = "RFC", min = 13, max = 18 },
  { key = "wc", name = "Wailing Caverns", short = "WC", min = 17, max = 24 },
  { key = "dm", name = "Deadmines", short = "VC", min = 17, max = 26 },
  { key = "sfk", name = "Shadowfang Keep", short = "SFK", min = 22, max = 30 },
  { key = "bfd", name = "Blackfathom Deeps", short = "BFD", min = 24, max = 32 },
  { key = "stocks", name = "Stormwind Stockade", short = "Stocks", min = 24, max = 32 },
  { key = "gnomer", name = "Gnomeregan", short = "Gnomer", min = 29, max = 38 },
  { key = "rfk", name = "Razorfen Kraul", short = "RFK", min = 29, max = 38 },
  { key = "sm", name = "Scarlet Monastery", short = "SM", min = 30, max = 45 },
  { key = "rfd", name = "Razorfen Downs", short = "RFD", min = 37, max = 46 },
  { key = "ulda", name = "Uldaman", short = "Ulda", min = 41, max = 51 },
  { key = "zf", name = "Zul'Farrak", short = "ZF", min = 44, max = 54 },
  { key = "mara", name = "Maraudon", short = "Mara", min = 46, max = 55 },
  { key = "st", name = "Sunken Temple", short = "ST", min = 50, max = 56 },
  { key = "brd", name = "Blackrock Depths", short = "BRD", min = 52, max = 60 },
  { key = "lbrs", name = "Lower Blackrock Spire", short = "LBRS", min = 55, max = 60 },
  { key = "dme", name = "Dire Maul", short = "DM", min = 56, max = 60 },
  { key = "ubrs", name = "Upper Blackrock Spire", short = "UBRS", min = 58, max = 60 },
  { key = "scholo", name = "Scholomance", short = "Scholo", min = 58, max = 60 },
  { key = "strat", name = "Stratholme", short = "Strat", min = 58, max = 60 },
  -- Last: a dungeon not listed, named in the note (as "Other" on Discord's form).
  { key = "other", name = "Other (name it in the note)", short = "", min = nil, max = nil },
}
M.DUNGEONS = DUNGEONS
-- PvP groups: the same activities as the Discord and phone finder (src/services/finder-addon.ts PVP_PLACES), with the usual group size.
-- Battlegrounds keep their English names, like dungeons. The first battleground is "any".
local PVP_PLACES = {
  BATTLEGROUND = {
    { key = "bg", label = "Any battleground", names = { "bg", "battleground", "battlegrounds" }, size = 10 },
    { key = "wsg", name = "Warsong Gulch", names = { "wsg", "warsong" }, size = 10 },
    { key = "ab", name = "Arathi Basin", names = { "ab", "arathi" }, size = 15 },
    { key = "av", name = "Alterac Valley", names = { "av", "alterac" }, size = 40 },
  },
  ARENA = { { key = "arena", label = "Arena", names = { "arena" }, size = 5 } },
  WORLDPVP = { { key = "worldpvp", label = "World PvP", names = { "worldpvp", "world-pvp", "wpvp", "world" }, size = 20 } },
}
M.PVP_PLACES = PVP_PLACES
-- WoW Forever's raids (src/services/raid-presets.ts), and the loot methods of an open raid (src/services/open-raid.ts), the default first.
local RAIDS = {
  { key = "raid-barrow", name = "Barrow Deeps", size = 10 },
  { key = "raid-hyjal", name = "Hyjal Summit", size = 20 },
  { key = "raid-onyxia", name = "Onyxia's Lair", size = 40 },
}
M.RAIDS = RAIDS
local RAID_LOOT = {
  { key = "MS_OS_PLUS1", label = "MS > OS +1" },
  { key = "MS_OS", label = "MS > OS" },
  { key = "SOFT_RES", label = "Soft reserve" },
  { key = "GROUP_LOOT", label = "Group loot" },
  { key = "MASTER_LOOT", label = "Master looter" },
  { key = "LOOT_COUNCIL", label = "Loot council" },
}
M.RAID_LOOT = RAID_LOOT
local RAID_DAYS = 14
local WEEKDAYS = { "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" }
local function raidPlace(key)
  for _, raid in ipairs(RAIDS) do if raid.key == key then return raid end end
  return nil
end

-- The day `ahead` days from today: "2027-01-02" for the bot, and "Today", "Tomorrow" or "Sat 2" for the button.
function M.raidDay(ahead)
  -- From noon, so a change of clocks never lands on the same day twice.
  local today = date("*t", epoch())
  local day = date("*t", time({ year = today.year, month = today.month, day = today.day + ahead, hour = 12 }))
  local label = ahead == 0 and L("Today") or ahead == 1 and L("Tomorrow") or L(WEEKDAYS[day.wday]) .. " " .. day.day
  return string.format("%04d-%02d-%02d", day.year, day.month, day.day), label
end

-- The hours as typed, or nil with what to say: "7:00" alone can be the morning or the evening, and nobody is there to ask when the bot reads it.
function M.raidHours(typed)
  local text = string.lower(clean(typed, 20))
  local hour, rest = string.match(text, "^(%d%d?)(.*)$")
  hour = tonumber(hour)
  if not hour or hour > 23 then return nil, L("Type when it starts, like 8pm or 20:00, or 8pm to 11pm.") end
  -- "20h \195\160 23h" in French.
  local starts = string.match(rest, "^(.-)%s+to%s+") or string.match(rest, "^(.-)%s+\195\160%s+") or string.match(rest, "^(.-)%s*%-") or rest
  local both = string.find(starts, "[ap]m") or string.find(rest, "[ap]m%s*$")
  if hour >= 1 and hour <= 11 and not both and not string.find(starts, "h") then return nil, L("Morning or evening? Type it like 8pm or 20:00.") end
  return text
end
local TYPE_TEXT = { RAID = "Raid", DUNGEON = "Dungeon", BATTLEGROUND = "Battleground", ARENA = "Arena", WORLDPVP = "World PvP" }
local SIZE_MIN, SIZE_MAX = 2, 40

-- The kinds of group this client can post. WoW Forever has no arenas.
function M.types()
  if ns.util and ns.util.isForever and ns.util.isForever() then return { "DUNGEON", "BATTLEGROUND", "WORLDPVP", "RAID" } end
  return { "DUNGEON", "BATTLEGROUND", "ARENA", "WORLDPVP" }
end

-- The PvP place with this key, and its type.
local function pvpPlace(key)
  for kind, places in pairs(PVP_PLACES) do
    for _, place in ipairs(places) do if place.key == key then return place, kind end end
  end
  return nil
end
M.pvpPlace = pvpPlace

-- A PvP place this client can post, by a word typed after /guilded groups post.
function M.findPvp(text)
  if type(text) ~= "string" or text == "" then return nil end
  local wanted = string.lower(text)
  for _, kind in ipairs(M.types()) do
    for _, place in ipairs(PVP_PLACES[kind] or {}) do
      for _, name in ipairs(place.names) do if name == wanted then return place end end
    end
  end
  return nil
end
-- The bot refuses a request older than this; the addon stops waiting for it then.
local POST_WAIT = 6 * 3600
local KEEP_POSTS = 86400
local NOTE_MAX = 40

function M.dungeonIndex(key)
  for i, dungeon in ipairs(DUNGEONS) do if dungeon.key == key then return i end end
  return nil
end

-- A dungeon by its key, short name or English name (any case), for /guilded groups post.
function M.findDungeon(text)
  if type(text) ~= "string" or text == "" then return nil end
  local wanted = string.lower(text)
  for _, dungeon in ipairs(DUNGEONS) do
    if dungeon.key == wanted or string.lower(dungeon.short) == wanted or string.lower(dungeon.name) == wanted then return dungeon end
  end
  for _, dungeon in ipairs(DUNGEONS) do
    if dungeon.key ~= "other" and string.sub(string.lower(dungeon.name), 1, #wanted) == wanted and #wanted >= 3 then return dungeon end
  end
  return nil
end

-- The dungeon a character of this level most likely wants: the highest one whose levels include it.
function M.dungeonFor(level)
  level = tonumber(level)
  local best = nil
  if level then
    for i, dungeon in ipairs(DUNGEONS) do
      if dungeon.min and level >= dungeon.min and level <= dungeon.max then best = i end
    end
  end
  return best or M.dungeonIndex("brd")
end

-- "55-60", "60" or "55+" (the Discord form's Levels box), or empty.
function M.validLevels(text)
  if type(text) ~= "string" then return true end
  text = text:gsub("^%s+", ""):gsub("%s+$", "")
  if text == "" then return true end
  return text:match("^%d%d?%s*%-%s*%d%d?$") ~= nil or text:match("^%d%d?%+?$") ~= nil
end

-- The bot's answer to one of my posts (GuildedGroupPosts, written by the companion), or nil.
local function resultFor(id)
  local list = type(GuildedGroupPosts) == "table" and GuildedGroupPosts or nil
  local result = list and list[id]
  return type(result) == "table" and result or nil
end

-- My posts, newest first, each with its state: "pending" (on its way or the bot has not run it yet), "posted", "refused" or
-- "expired" (no answer in time: the companion did not upload it). An answered post is marked done, so the companion stops sending it.
function M.posts()
  local d = db()
  local list = d and d.groupPosts
  local out = {}
  if type(list) ~= "table" then return out end
  local now = epoch()
  for id, post in pairs(list) do
    if type(post) == "table" then
      local result = resultFor(id)
      local entry = { id = id, post = post, state = "pending", at = tonumber(post.at) or 0 }
      -- Without a companion no answer comes back: the group itself, in the list an officer brought, says it was posted.
      if not result and not hasApp() and not raidPlace(post.dungeon) then
        for _, group in ipairs(M.groups()) do
          if group.leaderIsMe and group.made and group.made >= entry.at - 60 and group.made <= entry.at + POST_WAIT + 3600 then result = { status = "posted", title = group.title } end
        end
      end
      if result and (result.status == "posted" or result.status == "refused") then
        entry.state, entry.result = result.status, result
        post.done = true
      elseif entry.at < now - POST_WAIT then
        entry.state = "expired"
        post.done = true
      end
      out[#out + 1] = entry
    end
  end
  table.sort(out, function(a, b) return a.at > b.at end)
  return out
end

-- A post still on its way (one waits at a time).
function M.waitingPost()
  for _, entry in ipairs(M.posts()) do if entry.state == "pending" then return entry end end
  return nil
end

local REFUSALS = {
  ["no-channel"] = "Your guild has no group finder channel yet. Ask an officer to set one up with /setup.",
  ["too-many"] = "You already have open groups: close one in Discord before posting another.",
  ["character"] = "Post with one of your linked characters: link this one with the companion first.",
  ["invalid"] = "Pick a dungeon, or name it in the note.",
  ["too-old"] = "It waited too long for the companion: post it again.",
  ["not-member"] = "You are not an active member of the guild's Discord server.",
  ["raid-time"] = "The day or the time was not understood, or it has passed. Type it like 8pm or 20:00.",
}

local OLD_BOT = "Your guild's bot can't post PvP groups yet: it needs an update."
local OLD_BOT_RAID = "Your guild's bot can't post raids from the game yet: it needs an update."

local function dungeonText(post)
  local raid = raidPlace(post.dungeon)
  if raid then return raid.name end
  local place = pvpPlace(post.dungeon)
  if place then return place.name or L(place.key == "bg" and "Battleground" or place.label) end
  local i = M.dungeonIndex(post.dungeon)
  if i and post.dungeon ~= "other" then return DUNGEONS[i].name end
  local note = type(post.note) == "string" and post.note or ""
  return note ~= "" and note or L("your group")
end

-- One line for a post: on its way, posted, or why not.
function M.postText(entry)
  if type(entry) ~= "table" then return "" end
  local name = dungeonText(entry.post)
  if entry.state == "posted" then
    local title = entry.result and type(entry.result.title) == "string" and entry.result.title ~= "" and entry.result.title or name
    if raidPlace(entry.post.dungeon) then return string.format(L("Posted on Discord: %s. You lead it: sign up on the Sign-ups page after the next companion refresh."), title) end
    return string.format(L("Posted on Discord: %s. It shows in this list after the next companion refresh."), title)
  elseif entry.state == "refused" then
    local result = entry.result or {}
    local why = result.code == "invalid" and (raidPlace(entry.post.dungeon) and L(OLD_BOT_RAID) or pvpPlace(entry.post.dungeon) and L(OLD_BOT)) or REFUSALS[result.code] and L(REFUSALS[result.code]) or (type(result.message) == "string" and result.message ~= "" and result.message) or L("The bot refused it.")
    return string.format(L("Not posted: %s"), why)
  elseif entry.state == "expired" and not hasApp() then
    return string.format(L("No answer for %s: no officer's app took it in time, or Discord refused it. Look on Discord before you post it again."), name)
  elseif entry.state == "expired" then
    return string.format(L("Not posted: %s"), L(REFUSALS["too-old"]))
  end
  return string.format(L("Posting %s."), name) .. " " .. M.routeText(entry.post)
end

-- Saves an open raid for the companion. form = { dungeon = a raid's key, day = "2027-01-02", when, loot, note }.
function M.postRaid(form)
  local raid = type(form) == "table" and raidPlace(form.dungeon)
  if not raid or not active() then return false end
  local name, d = me(), db()
  if not name or not d then return false end
  if M.waitingPost() then say(L("Your last group is still on its way to Discord: wait for the bot's answer.")) return false end
  local hours, problem = M.raidHours(form.when)
  if not hours then say(problem) return false end
  local loot
  for _, method in ipairs(RAID_LOOT) do if method.key == form.loot then loot = method.key end end
  local note, at = clean(form.note, NOTE_MAX), epoch()
  local id = "p" .. tostring(at) .. tostring(math.random(100, 999))
  d.groupPosts = d.groupPosts or {}
  d.groupPosts[id] = { dungeon = raid.key, day = string.match(form.day or "", "^%d%d%d%d%-%d%d%-%d%d$") or M.raidDay(0), when = hours, loot = loot, roles = {}, note = note ~= "" and note or nil, at = at, name = name }
  if ns.util and ns.util.noteClick then ns.util.noteClick(d.groupPosts[id]) end
  say(string.format(L("Posting %s."), raid.name) .. " " .. M.routeText())
  if ns.signupSync and ns.signupSync.sharePost then pcall(ns.signupSync.sharePost, id) end
  if M.refreshView then M.refreshView() end
  return true, id
end

-- Saves a new group for the companion. form = { dungeon = key, levels, when, roles = { TANK = true, ... }, role, note, size }; the key is
-- a dungeon's or a PvP place's, and the size counts for PvP only.
function M.post(form)
  if not active() then say(L("The guild group finder is turned off.")) return false end
  if type(form) ~= "table" then return false end
  if raidPlace(form.dungeon) then return M.postRaid(form) end
  local name = me()
  if not name then return false end
  local waiting = M.waitingPost()
  if waiting then say(L("Your last group is still on its way to Discord: wait for the bot's answer.")) return false end
  local place = pvpPlace(form.dungeon)
  local index = M.dungeonIndex(form.dungeon)
  local note = clean(form.note, NOTE_MAX)
  if not (index or place) or (form.dungeon == "other" and #note < 2) then say(L("Pick a dungeon, or name it in the note.")) return false end
  local levels = clean(form.levels, 9)
  if not M.validLevels(levels) then say(L("Levels: one level or a range, like 60 or 55-60.")) return false end
  local size
  if place then
    local typed = clean(form.size, 4)
    size = typed == "" and place.size or (typed:match("^%d+$") and tonumber(typed))
    if not size or size < SIZE_MIN or size > SIZE_MAX then say(string.format(L("Players: a number from %d to %d."), SIZE_MIN, SIZE_MAX)) return false end
  end
  local role = ROLE_TEXT[form.role] and form.role or M.role()
  local roles = {}
  for _, wanted in ipairs({ "TANK", "HEALER", "DPS" }) do
    if type(form.roles) == "table" and form.roles[wanted] then roles[#roles + 1] = wanted end
  end
  local at = epoch()
  local id = "p" .. tostring(at) .. tostring(math.random(100, 999))
  local d = db()
  if not d then return false end
  d.groupPosts = d.groupPosts or {}
  d.groupPosts[id] = { dungeon = place and place.key or DUNGEONS[index].key, size = size, levels = levels ~= "" and levels or nil, when = clean(form.when, 20) ~= "" and clean(form.when, 20) or nil,
    roles = roles, role = role, note = note ~= "" and note or nil, at = at, name = name }
  M.setRole(role)
  if ns.util and ns.util.noteClick then ns.util.noteClick(d.groupPosts[id]) end
  say(string.format(L("Posting %s."), dungeonText(d.groupPosts[id])) .. " " .. M.routeText())
  if ns.signupSync and ns.signupSync.sharePost then pcall(ns.signupSync.sharePost, id) end
  if M.refreshView then M.refreshView() end
  return true, id
end

local function prunePosts()
  local d = db()
  local list = d and d.groupPosts
  if not list then return end
  local now = epoch()
  for id, post in pairs(list) do
    if type(post) ~= "table" or (tonumber(post.at) or 0) < now - KEEP_POSTS then list[id] = nil end
  end
end
M.prunePosts = prunePosts

-- ---------------------------------------------------------------------
-- The Guild groups page of the tools window (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local ROW = 132
local function lit(button, on)
  local method = on and "LockHighlight" or "UnlockHighlight"
  if type(button[method]) == "function" then button[method](button) end
end
local function enabled(button, on)
  local method = on and "Enable" or "Disable"
  if type(button[method]) == "function" then button[method](button) end
end
local function anchor(widget, point, to, toPoint, x, y)
  if not (widget.ClearAllPoints and widget.SetPoint) then return end
  widget:ClearAllPoints()
  widget:SetPoint(point, to, toPoint, x, y)
end

function M.buildPage(page, ui)
  local newLabel, newButton, at = ui.newLabel, ui.newButton, ui.at
  local view = { offset = 0, blocks = {} }
  M.view = view
  local intro = at(newLabel(page, "The same groups as the Discord group finder and the phone. What you press here is not on Discord right away: each group says when it gets there.", "GameFontHighlightSmall"), page, 0, 0)
  if ui.width and intro.SetWidth then intro:SetWidth(ui.width) end
  if intro.SetJustifyH then intro:SetJustifyH("LEFT") end
  for i = 1, PER_PAGE do
    local block = { top = -42 - (i - 1) * ROW }
    block.text = at(newLabel(page, "", "GameFontHighlight"), page, 0, block.top)
    if ui.width then block.text:SetWidth(ui.width) end
    block.tank = at(newButton(page, "Tank", 70, function() if block.entry then M.answer(block.entry, "JOIN", "TANK") end end), page, 0, block.top - 84)
    block.heal = at(newButton(page, "Healer", 70, function() if block.entry then M.answer(block.entry, "JOIN", "HEALER") end end), page, 76, block.top - 84)
    block.dps = at(newButton(page, "DPS", 70, function() if block.entry then M.answer(block.entry, "JOIN", "DPS") end end), page, 152, block.top - 84)
    block.leave = at(newButton(page, "Leave", 70, function() if block.entry then M.answer(block.entry, "LEAVE") end end), page, 228, block.top - 84)
    block.invite = at(newButton(page, "Invite group", 100, function() if block.entry then M.invite(block.entry) end end), page, 304, block.top - 84)
    block.mine = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, block.top - 112)
    if ui.width and block.mine.SetWidth then block.mine:SetWidth(ui.width - 4) end
    if block.mine.SetJustifyH then block.mine:SetJustifyH("LEFT") end
    -- The buttons hang from the text (three to five lines), and the line on your own seat from the buttons.
    anchor(block.tank, "TOPLEFT", block.text, "BOTTOMLEFT", 0, -6)
    for _, pair in ipairs({ { block.heal, block.tank }, { block.dps, block.heal }, { block.leave, block.dps }, { block.invite, block.leave } }) do
      anchor(pair[1], "LEFT", pair[2], "RIGHT", 6, 0)
    end
    anchor(block.mine, "TOPLEFT", block.tank, "BOTTOMLEFT", 2, -4)
    view.blocks[i] = block
  end
  view.empty = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, -46)
  if ui.width and view.empty.SetWidth then view.empty:SetWidth(ui.width) end
  view.prev = at(newButton(page, "Previous", 90, function() view.offset = math.max(0, view.offset - PER_PAGE); M.refreshView() end), page, 0, -46 - PER_PAGE * ROW)
  view.next = at(newButton(page, "Next", 90, function() view.offset = view.offset + PER_PAGE; M.refreshView() end), page, 96, -46 - PER_PAGE * ROW)
  -- (23 Dec 2026) Post a group: the form replaces the list until it is posted or Back is pressed.
  view.mode = "list"
  view.postButton = at(newButton(page, "Post a group", 120, function() view.mode = "post"; M.refreshView() end), page, 200, -46 - PER_PAGE * ROW)
  -- Where my newest post stands (on its way, posted, or why not), beside the button.
  view.myPost = at(newLabel(page, "", "GameFontDisableSmall"), page, 330, -50 - PER_PAGE * ROW)
  if ui.width and view.myPost.SetWidth then view.myPost:SetWidth(math.max(120, ui.width - 330)) end
  if ui.newEdit and ui.newCheck then M.buildPostForm(page, ui, view) end
  function M.refreshView()
    if not (page.IsShown and page:IsShown()) then return end
    local latest = M.posts()[1]
    view.myPost:SetText(latest and M.postText(latest) or "")
    if view.mode == "post" and view.form then
      for _, block in ipairs(view.blocks) do
        block.entry = nil
        block.text:Hide(); block.mine:Hide(); block.tank:Hide(); block.heal:Hide(); block.dps:Hide(); block.leave:Hide(); block.invite:Hide()
      end
      view.empty:SetText(""); view.prev:Hide(); view.next:Hide(); view.postButton:Hide(); view.myPost:Hide()
      view.form.refresh()
      return
    end
    if view.form then view.form.frame:Hide() end
    if view.form then view.postButton:Show() else view.postButton:Hide() end
    view.myPost:Show()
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
          -- A dungeon offers only the roles with a free seat (a full role still takes the waitlist from Discord): the full ones stay in
          -- their place, greyed. Other groups take any role. Your own role is lit.
          local mine = entry.mineRow and entry.mineRow.role == role
          button:Show()
          enabled(button, entry.kind ~= "DUNGEON" or entry.needs[role] or mine)
          lit(button, mine)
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

-- The Post a group form (Minimap.lua passes newEdit and newCheck): dungeon, levels, time, roles wanted, your role, a note.
function M.buildPostForm(page, ui, view)
  local newLabel, newButton, newEdit, newCheck, at = ui.newLabel, ui.newButton, ui.newEdit, ui.newCheck, ui.at
  local frame = CreateFrame("Frame", nil, page)
  frame:SetPoint("TOPLEFT", page, "TOPLEFT", 0, -52)
  frame:SetWidth(ui.width or 560)
  frame:SetHeight(336)
  local form = { frame = frame, kind = "DUNGEON", battleground = 1, raid = 1, day = 0, loot = 1, dungeon = M.dungeonFor(type(UnitLevel) == "function" and UnitLevel("player") or nil), role = M.role(), roles = {} }
  view.form = form
  -- What kind of group: a dungeon, or PvP as in the Discord and phone finder.
  at(newLabel(frame, "Type"), frame, 0, -4)
  form.typeButtons = {}
  local left = 90
  for _, kind in ipairs(M.types()) do
    local width = kind == "RAID" and 70 or kind == "ARENA" and 80 or kind == "DUNGEON" and 90 or 140
    form.typeButtons[kind] = at(newButton(frame, TYPE_TEXT[kind], width, function() form.kind = kind; form.refresh() end), frame, left, 0)
    left = left + width + 6
  end
  -- The PvP place picked, or nil for a dungeon.
  form.place = function()
    local places = PVP_PLACES[form.kind]
    return places and (places[form.kind == "BATTLEGROUND" and form.battleground or 1]) or nil
  end
  form.placeLabel = at(newLabel(frame, "Dungeon"), frame, 0, -40)
  form.dungeonText = at(newLabel(frame, "", "GameFontHighlight"), frame, 280, -40)
  local function step(by)
    if form.kind == "RAID" then form.raid = (form.raid - 1 + by) % #RAIDS + 1
    elseif form.kind == "BATTLEGROUND" then form.battleground = (form.battleground - 1 + by) % #PVP_PLACES.BATTLEGROUND + 1
    else form.dungeon = ((form.dungeon or 1) - 1 + by) % #DUNGEONS + 1 end
    form.refresh()
  end
  form.prevPlace = at(newButton(frame, "Previous", 90, function() step(-1) end), frame, 90, -36)
  form.nextPlace = at(newButton(frame, "Next", 90, function() step(1) end), frame, 186, -36)
  form.levelsLabel = at(newLabel(frame, "Levels (optional)"), frame, 0, -76)
  form.levels = at(newEdit(frame, 70), frame, 150, -72)
  -- A raid's day, in the place of the levels: each press is the next day, two weeks ahead at most.
  form.dayButton = at(newButton(frame, "Today", 84, function() form.day = (form.day + 1) % RAID_DAYS; form.refresh() end), frame, 150, -72)
  form.whenLabel = at(newLabel(frame, "Time (optional)"), frame, 240, -76)
  form.when = at(newEdit(frame, 120), frame, 370, -72)
  form.rolesLabel = at(newLabel(frame, "Roles wanted"), frame, 0, -110)
  form.checks = {
    TANK = at(newCheck(frame, "Tank"), frame, 150, -104),
    HEALER = at(newCheck(frame, "Healer"), frame, 230, -104),
    DPS = at(newCheck(frame, "DPS"), frame, 320, -104),
  }
  form.rolesHint = at(newLabel(frame, "Empty: every role", "GameFontDisableSmall"), frame, 400, -110)
  form.raidSeats = at(newLabel(frame, "", "GameFontDisableSmall"), frame, 0, -110)
  if ui.width and form.raidSeats.SetWidth then form.raidSeats:SetWidth(ui.width) end
  form.roleLabel = at(newLabel(frame, "Your role"), frame, 0, -144)
  form.lootButton = at(newButton(frame, "MS > OS +1", 160, function() form.loot = form.loot % #RAID_LOOT + 1; form.refresh() end), frame, 150, -140)
  local order = { "TANK", "HEALER", "DPS" }
  form.roleButton = at(newButton(frame, "DPS", 100, function()
    local pick = 1
    for i, role in ipairs(order) do if role == form.role then pick = i % #order + 1 end end
    form.role = order[pick]
    form.refresh()
  end), frame, 150, -140)
  -- How many players a PvP group takes (a dungeon is always five).
  form.sizeLabel = at(newLabel(frame, "Players"), frame, 280, -144)
  form.size = at(newEdit(frame, 50), frame, 370, -140)
  if form.size.SetMaxLetters then form.size:SetMaxLetters(2) end
  at(newLabel(frame, "Note (optional)"), frame, 0, -178)
  form.note = at(newEdit(frame, 280), frame, 150, -174)
  if form.note.SetMaxLetters then form.note:SetMaxLetters(NOTE_MAX) end
  if form.levels.SetMaxLetters then form.levels:SetMaxLetters(9) end
  if form.when.SetMaxLetters then form.when:SetMaxLetters(20) end
  local function text(box)
    local value = box and box.GetText and box:GetText()
    return type(value) == "string" and value or ""
  end
  form.read = function()
    if form.kind == "RAID" then return { dungeon = RAIDS[form.raid].key, day = (M.raidDay(form.day)), when = text(form.when), loot = RAID_LOOT[form.loot].key, note = text(form.note) } end
    local roles = {}
    for role, box in pairs(form.checks) do if box.GetChecked and box:GetChecked() == true then roles[role] = true end end
    local place = form.place()
    return { dungeon = place and place.key or DUNGEONS[form.dungeon] and DUNGEONS[form.dungeon].key, size = place and text(form.size) or nil, levels = text(form.levels), when = text(form.when), roles = roles, role = form.role, note = text(form.note) }
  end
  form.postButton = at(newButton(frame, "Post this group", 130, function()
    if M.post(form.read()) then
      if form.note.SetText then form.note:SetText("") end
      view.mode = "list"
    end
    M.refreshView()
  end), frame, 0, -212)
  at(newButton(frame, "Back to the list", 140, function() view.mode = "list"; M.refreshView() end), frame, 136, -212)
  form.forget = at(newButton(frame, "Forget it", 100, function()
    local waiting = M.waitingPost()
    if waiting then M.forgetPost(waiting.id) end
    M.refreshView()
  end), frame, 282, -212)
  form.status = at(newLabel(frame, "", "GameFontHighlightSmall"), frame, 0, -246)
  if ui.width and form.status.SetWidth then form.status:SetWidth(ui.width) end
  form.hint = at(newLabel(frame, "The bot posts it in the guild's group finder channel with the same rules as Discord and the phone: your own linked character, at most three open groups, two of them PvP.", "GameFontDisableSmall"), frame, 0, -282)
  if ui.width and form.hint.SetWidth then form.hint:SetWidth(ui.width) end
  local groupHint = L("The bot posts it in the guild's group finder channel with the same rules as Discord and the phone: your own linked character, at most three open groups, two of them PvP.")
  local raidOnly, groupOnly = { form.dayButton, form.lootButton, form.raidSeats }, { form.levelsLabel, form.levels, form.rolesLabel, form.rolesHint, form.checks.TANK, form.checks.HEALER, form.checks.DPS, form.roleButton }
  form.refresh = function()
    frame:Show()
    for kind, button in pairs(form.typeButtons) do lit(button, kind == form.kind) end
    local place, raid = form.place(), form.kind == "RAID" and RAIDS[form.raid] or nil
    for _, widget in ipairs(raidOnly) do if raid then widget:Show() else widget:Hide() end end
    for _, widget in ipairs(groupOnly) do if raid then widget:Hide() else widget:Show() end end
    form.whenLabel:SetText(raid and L("Hours") or L("Time (optional)"))
    form.roleLabel:SetText(raid and L("Loot") or L("Your role"))
    form.postButton:SetText(raid and L("Post this raid") or L("Post this group"))
    form.hint:SetText(raid and L("An open raid: the bot posts it in the raid signup channel and the whole guild can sign up. You lead it. Two planned at a time. A core's own raids are made on Discord.") or groupHint)
    if raid then
      form.placeLabel:SetText(L("Raid"))
      form.dungeonText:SetText(string.format("%s (%d)", raid.name, raid.size))
      form.dayButton:SetText(select(2, M.raidDay(form.day)))
      form.lootButton:SetText(L(RAID_LOOT[form.loot].label))
      form.raidSeats:SetText(L("Hours of your Discord server, like 8pm or 20:00 to 23:00. Press the day for the next one."))
    elseif place then
      form.placeLabel:SetText(L("Where"))
      form.dungeonText:SetText(form.kind == "BATTLEGROUND" and (place.name or L(place.label)) or L("Say where in the note, if you like."))
      -- The usual size of the place, until the player types another.
      if text(form.size) == "" or text(form.size) == form.sizeShown then form.sizeShown = tostring(place.size); form.size:SetText(form.sizeShown) end
    else
      local dungeon = DUNGEONS[form.dungeon] or DUNGEONS[1]
      form.placeLabel:SetText(L("Dungeon"))
      form.dungeonText:SetText(dungeon.min and string.format("%s (%d-%d)", dungeon.name, dungeon.min, dungeon.max) or L(dungeon.name))
    end
    local listed = raid ~= nil or form.kind == "DUNGEON" or form.kind == "BATTLEGROUND"
    for _, button in ipairs({ form.prevPlace, form.nextPlace }) do if listed then button:Show() else button:Hide() end end
    anchor(form.dungeonText, "TOPLEFT", frame, "TOPLEFT", listed and 280 or 92, -40)
    for _, widget in ipairs({ form.sizeLabel, form.size }) do if place then widget:Show() else widget:Hide() end end
    form.roleButton:SetText(L(ROLE_TEXT[form.role] or "DPS"))
    local latest = M.posts()[1]
    form.status:SetText(latest and M.postText(latest) or "")
    if latest and latest.state == "pending" then form.forget:Show() else form.forget:Hide() end
  end
  frame:Hide()
  return form
end

-- Drops a post that is still on its way from this addon (the companion stops sending it). One the companion already sent may still be posted.
function M.forgetPost(id)
  local d = db()
  if not (d and d.groupPosts and d.groupPosts[id]) then return false end
  d.groupPosts[id] = nil
  if ns.signupSync and ns.signupSync.withdrawPost then pcall(ns.signupSync.withdrawPost, id) end
  say(L("Forgotten here. If it already went to Discord, the group still shows there: close it there."))
  if M.refreshView then M.refreshView() end
  return true
end

-- ---------------------------------------------------------------------
-- /guilded groups
-- ---------------------------------------------------------------------

local ROLE_WORD = { tank = "TANK", healer = "HEALER", heal = "HEALER", dps = "DPS", dd = "DPS" }

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["groups"] = function(args)
  if not active() then say(L("The guild group finder is turned off.")) return end
  local first = string.lower(args[1] or "")
  if first == "post" then
    local dungeon = M.findPvp(args[2]) or M.findDungeon(args[2])
    if not dungeon then say(L("Name the dungeon (brd, strat or its English name) or the PvP group (bg, wsg, ab, av, worldpvp).")) return end
    local from = 3
    -- "world pvp" typed as two words.
    if string.lower(args[2]) == "world" and string.lower(args[3] or "") == "pvp" then from = 4 end
    local role = ROLE_WORD[string.lower(args[from] or "")]
    if role then from = from + 1 end
    local note = {}
    for i = from, #args do note[#note + 1] = args[i] end
    M.post({ dungeon = dungeon.key, role = role, note = table.concat(note, " ") })
    return
  end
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
table.insert(ns.commandHelp, "/guilded groups [join N [tank||healer||dps] || leave N || invite N || post DUNGEON or bg, wsg, ab, av, worldpvp [role]] - the guild's open groups from Discord and the phone")

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function() pcall(M.prune); pcall(prunePosts) end)
