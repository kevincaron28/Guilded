-- Raid answers between guildmates, at once and without a companion (31 Dec 2026; docs/RAID_SIGNUPS_IN_GAME.md).
--
-- A click on the Signups page or on the panel beside the game's calendar goes to the guildmates who are online, so their lists
-- show it right away. An officer's addon also keeps it, and that officer's companion takes it to Discord: a member needs no app.
--   * Guild raids: one short message to the guild (GUILD).
--   * A raid core's own raid is private. Nothing about it is ever sent to the guild: the answer is whispered, one player at a
--     time, to the online players who are on that raid's own list, and to nobody else.
--   * A core player without the app gets their core's raid list the same way, from a core player who has it. They ask the guild
--     "does anyone hold raids for me?", which names no raid and no core; whoever holds one that lists them answers in a whisper.
--
-- Nobody can answer for somebody else: a message only ever says "I", and who "I" is comes from the game, not from the message.
-- The latest change per player wins, here (RaidSignup.lua, M.merge) and on Discord (services/signup-answers.ts).
--
-- Messages (prefix GuildedSignup; older addons ignore the unknown prefix):
--   A1|raid|A,T or D|T,H or D|M,R or -|late 1,0 or -|guessed 1 or 0|lead 1 or 0|unix time|CLASS   my answer (GUILD, or WHISPER for a core raid)
--   Q1                 an officer with the app is here: whose answer has not reached Discord yet? (GUILD)
--   C1|stamp           no app here: does anyone hold core raids for me, newer than this? (GUILD)
--   O1|stamp           I do (WHISPER)      G1    please send them (WHISPER)
-- The guild group finder's clicks and posts (GroupFinder.lua) go the same way, for the guild's own groups, which every member may see.
-- Only an officer's addon with the app keeps them; the bot makes one group of one post and applies each click once, however many officers bring it.
--   F1|group|J or L|T,H or D|unix time            I join or leave this group (GUILD)
--   P1|post|place|size|levels|when|THD|role|unix time|note   please post this group for me (GUILD)      N1|post   no, forget it (GUILD)
--   L1|stamp|part|parts|text               the raids that list the asker, in OfficerBridge.lua's data format (WHISPER)
local _, ns = ...
local S = {}
ns.signupSync = S

local PREFIX = "GuildedSignup"
local MAX_AGE, FUTURE = 30 * 86400, 600
local MAX_RAIDS, MAX_NAMES = 20, 80
local LOGIN_SHARE, LOGIN_ASK, ASK_EVERY = 45, 60, 20 * 60
-- The bot refuses a post older than six hours and the group finder drops a click after two days.
local GROUP_AGE, POST_AGE, MAX_GROUPS, MAX_POSTS = 2 * 86400, 6 * 3600, 40, 30
local QUESTION_GAP, CHUNK, MAX_PARTS, OFFER_WAIT = 120, 180, 40, 12
-- A core list nobody renewed for two days is dropped: a player who left the core must not keep seeing its raids.
local HANDED_SECONDS = 2 * 86400
local STATUS = { ACCEPTED = "A", TENTATIVE = "T", DECLINED = "D" }
local STATUS_OF = { A = "ACCEPTED", T = "TENTATIVE", D = "DECLINED" }
local ROLE = { TANK = "T", HEALER = "H", DPS = "D" }
local ROLE_OF = { T = "TANK", H = "HEALER", D = "DPS" }
local STAMP = "^%d%d%d%d%-%d%d%-%d%dT%d%d:%d%d:%d%d[%d%.]*Z$"

local function db() return ns.getDb and ns.getDb() or nil end
local function now() return ns.util.serverTime() end
local function short(name) return type(name) == "string" and (ns.normalizeName and ns.normalizeName(name) or name) or nil end
local function me() return short(ns.playerName and ns.playerName() or nil) end
local function active() return not ns.moduleActive or ns.moduleActive("raidsignup") end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) end end
local function sameName(a, b)
  a, b = short(a), short(b)
  return a ~= nil and b ~= nil and string.lower(a) == string.lower(b)
end
local function secret(value) return ns.isSecret and ns.isSecret(value) or false end
local function send(text, channel, target, lane) return ns.comm.send(PREFIX, text, channel, target, nil, lane) end

-- ---- which raid is whose --------------------------------------------------------------------------------------------------------

local function find(list, id) for _, raid in ipairs(list or {}) do if raid.id == id then return raid end end end
local function guildRaid(id) return ns.calendar and ns.calendar.discordRaids and find(ns.calendar.discordRaids(), id) or nil end
local function coreRaid(id) return ns.calendar and ns.calendar.coreRaids and find(ns.calendar.coreRaids(), id) or nil end

-- The players a core raid's list names: the core, and whoever is down for it (as the bot decides who may see it).
local function onList(raid, name)
  for _, row in ipairs(type(raid.signups) == "table" and raid.signups or {}) do if type(row) == "table" and sameName(row[1], name) then return true end end
  for _, listed in ipairs(type(raid.crew) == "table" and raid.crew or {}) do if sameName(listed, name) then return true end end
  return false
end
S.onList = onList

-- The guildmates online now, by the name the game uses for them.
local function online()
  local out = {}
  if not (GetNumGuildMembers and GetGuildRosterInfo) then return out end
  local total = GetNumGuildMembers()
  for i = 1, type(total) == "number" and math.min(total, 1000) or 0 do
    local ok, name, _, _, _, _, _, _, _, here = pcall(GetGuildRosterInfo, i)
    if ok and here == true and type(name) == "string" and not secret(name) and not sameName(name, me()) then out[#out + 1] = name end
  end
  return out
end

-- ---- my answer ------------------------------------------------------------------------------------------------------------------

local function wire(id, answer)
  if type(answer) ~= "table" or not STATUS[answer.status] or not string.match(id, "^[%w_%-]+$") or #id > 80 then return nil end
  local class = ""
  if UnitClass then local ok, _, file = pcall(UnitClass, "player"); if ok and type(file) == "string" then class = string.sub(string.gsub(file, "[^A-Z]", ""), 1, 20) end end
  return string.format("A1|%s|%s|%s|%s|%s|%s|%s|%d|%s", id, STATUS[answer.status], ROLE[answer.role] or "D",
    (answer.kind == "M" or answer.kind == "R") and answer.kind or "-", answer.late == true and "1" or answer.late == false and "0" or "-",
    answer.guessed and "1" or "0", answer.lead and "1" or "0", math.floor(tonumber(answer.at) or 0), class)
end

-- Sends this player's answer for one raid to whoever may know it. `only`: just this player (a core raid) or, for a guild raid, the guild.
function S.share(id, only)
  local d = db()
  local answer = d and type(d.signupAnswers) == "table" and d.signupAnswers[id]
  local text = active() and answer and wire(id, answer)
  if not text then return 0 end
  -- An answer of another character of this account is not this character's to give.
  if answer.name and not sameName(answer.name, me()) then return 0 end
  local core = coreRaid(id)
  if core then
    local sent = 0
    for _, name in ipairs(online()) do
      if onList(core, name) and (not only or sameName(name, only)) and send(text, "WHISPER", name) then sent = sent + 1 end
    end
    return sent
  end
  if not guildRaid(id) then return 0 end
  return send(text, "GUILD", nil, "interactive") and 1 or 0
end

-- Has Discord not got this answer yet, as far as this PC can tell? With the app, the first list written after the save has it. Without,
-- only the list itself can tell: a newer Discord change of this player, the same answer, or their name under "can't come".
function S.pending(id, answer)
  if type(answer) ~= "table" or not answer.status then return false end
  local raid = guildRaid(id) or coreRaid(id)
  if not raid then return false end
  local mine
  for _, row in ipairs(type(raid.signups) == "table" and raid.signups or {}) do if type(row) == "table" and ns.raidSignup.isMe(row[1], me()) then mine = row end end
  if mine then
    if (tonumber(mine[5]) or 0) >= (tonumber(answer.at) or 0) then return false end
    local status = mine[4] == "M" and "TENTATIVE" or "ACCEPTED"
    return not (status == answer.status and ROLE_OF[mine[2]] == answer.role and (answer.late == nil or answer.late == (mine[7] == "L")))
  end
  for _, name in ipairs(type(raid.out) == "table" and raid.out or {}) do if ns.raidSignup.isMe(name, me()) then return answer.status ~= "DECLINED" and not ns.raidSignup.listKnows(raid, answer) end end
  return not ns.raidSignup.hasApp() or not ns.raidSignup.listKnows(raid, answer)
end

-- My answers Discord has not got, again: at login, and when an officer with the app comes online.
function S.shareAgain(only)
  local d = db()
  local sent = 0
  for id, answer in pairs(d and type(d.signupAnswers) == "table" and d.signupAnswers or {}) do
    if sent >= 5 then break end
    if type(id) == "string" and S.pending(id, answer) and (not only or guildRaid(id) or onList(coreRaid(id) or {}, only)) and S.share(id, only) > 0 then sent = sent + 1 end
  end
  return sent
end

-- ---- guildmates' answers --------------------------------------------------------------------------------------------------------

local function sharedStore()
  local d = db()
  if not d then return nil end
  if type(d.sharedAnswers) ~= "table" then d.sharedAnswers = {} end
  return d.sharedAnswers
end
-- What guildmates said in game about one raid: { [name] = { status, role, kind, late, guessed, lead, at, class } }, or nil.
function S.answersFor(id)
  local d = db()
  local list = d and type(d.sharedAnswers) == "table" and d.sharedAnswers[id]
  return type(list) == "table" and list or nil
end

local function onAnswer(text, channel, sender)
  local id, status, role, kind, late, guessed, lead, at, class = string.match(text, "^A1|([%w_%-]+)|([ATD])|([THD])|([MR%-])|([10%-])|([10])|([10])|(%d+)|(%u*)$")
  at = tonumber(at)
  if not id or #id > 80 or not at or at > now() + FUTURE or at < now() - MAX_AGE then return end
  -- A guild raid is answered in the guild; a core raid in a whisper, between two players of its list. Anything else is dropped.
  local raid
  if channel == "GUILD" then raid = guildRaid(id)
  elseif channel == "WHISPER" then
    raid = coreRaid(id)
    if raid and not onList(raid, sender) then raid = nil end
  end
  if not raid then return end
  local store = sharedStore()
  if not store then return end
  local list = store[id]
  if type(list) ~= "table" then
    local count = 0
    for _ in pairs(store) do count = count + 1 end
    if count >= MAX_RAIDS then return end
    list = {}; store[id] = list
  end
  local who = short(sender)
  local held = list[who]
  -- Two clicks in one second carry the same time: the message that came last is the later one.
  if held and (tonumber(held.at) or 0) > at then return end
  if not held then
    local count = 0
    for _ in pairs(list) do count = count + 1 end
    if count >= MAX_NAMES then return end
  end
  local entry = { status = STATUS_OF[status], role = ROLE_OF[role], at = at, class = class ~= "" and class or nil,
    kind = role == "D" and kind ~= "-" and kind or nil, guessed = guessed == "1" or nil, lead = lead == "1" and status == "A" or nil }
  if late ~= "-" and status ~= "D" then entry.late = late == "1" end
  list[who] = entry
  ns.util.noteClick(entry)
  ns.raidSignup.refreshAll()
end

-- Answers of raids that are over, and those the Discord list has caught up with, are dropped.
function S.prune()
  local d = db()
  if not d then return end
  for id, list in pairs(type(d.sharedAnswers) == "table" and d.sharedAnswers or {}) do
    local raid = guildRaid(id) or coreRaid(id)
    local left = false
    for name, answer in pairs(type(list) == "table" and list or {}) do
      if type(answer) ~= "table" or (tonumber(answer.at) or 0) < now() - MAX_AGE or raid and ns.raidSignup.listKnows(raid, answer) then list[name] = nil else left = true end
    end
    if not left then d.sharedAnswers[id] = nil end
  end
  for id, list in pairs(type(d.sharedGroupAnswers) == "table" and d.sharedGroupAnswers or {}) do
    local left = false
    for name, click in pairs(type(list) == "table" and list or {}) do
      if type(click) ~= "table" or (tonumber(click.at) or 0) < now() - GROUP_AGE then list[name] = nil else left = true end
    end
    if not left then d.sharedGroupAnswers[id] = nil end
  end
  for name, post in pairs(type(d.sharedGroupPosts) == "table" and d.sharedGroupPosts or {}) do
    if type(post) ~= "table" or (tonumber(post.at) or 0) < now() - POST_AGE then d.sharedGroupPosts[name] = nil end
  end
  if type(d.coreHandover) == "table" and (tonumber(d.coreHandover.at) or 0) < now() - HANDED_SECONDS then d.coreHandover = nil end
end

-- ---- the group finder -----------------------------------------------------------------------------------------------------------

-- Tells the online officers what I pressed for one group.
function S.shareGroup(id)
  local d = db()
  local click = d and type(d.groupAnswers) == "table" and d.groupAnswers[id]
  if not active() or type(click) ~= "table" or not sameName(click.name, me()) or not string.match(id, "^[%w_%-]+$") or #id > 80 then return false end
  if click.action ~= "JOIN" and click.action ~= "LEAVE" then return false end
  return send(string.format("F1|%s|%s|%s|%d", id, click.action == "JOIN" and "J" or "L", ROLE[click.role] or "D", math.floor(tonumber(click.at) or 0)), "GUILD", nil, "interactive") and true or false
end

local function plain(value, max) return type(value) == "string" and string.sub(string.gsub(value, "[%c|]", " "), 1, max) or "" end
function S.sharePost(id)
  local d = db()
  local post = d and type(d.groupPosts) == "table" and d.groupPosts[id]
  if not active() or type(post) ~= "table" or post.done or not sameName(post.name, me()) or not string.match(id, "^[%w_%-]+$") or #id > 40 then return false end
  local roles = ""
  for _, role in ipairs(type(post.roles) == "table" and post.roles or {}) do roles = roles .. (ROLE[role] or "") end
  -- An open raid has no levels: its day and loot travel in their place ("2027-01-02 SOFT_RES").
  local levels = string.match(post.dungeon or "", "^raid%-") and plain((post.day or "") .. " " .. (post.loot or ""), 31) or plain(post.levels, 9)
  return send(string.format("P1|%s|%s|%s|%s|%s|%s|%s|%d|%s", id, plain(post.dungeon, 20), tonumber(post.size) and math.floor(tonumber(post.size)) or "", levels, plain(post.when, 20), roles,
    ROLE[post.role] or "D", math.floor(tonumber(post.at) or 0), plain(post.note, 60)), "GUILD", nil, "interactive") and true or false
end
function S.withdrawPost(id)
  return active() and string.match(id, "^[%w_%-]+$") ~= nil and #id <= 40 and send("N1|" .. id, "GUILD", nil, "interactive") and true or false
end

-- What Discord has not got yet, again: at login and when an officer with the app comes online.
function S.shareGroupsAgain()
  local finder = ns.groupFinder
  if not finder or not finder.groups then return end
  local sent = 0
  for _, entry in ipairs(finder.groups()) do if entry.pending and sent < 5 and S.shareGroup(entry.id) then sent = sent + 1 end end
  local post = finder.waitingPost()
  if post then S.sharePost(post.id) end
end

-- Kept only where it can go on: an officer's addon with the app.
local function carries() return ns.isOfficer and ns.isOfficer() and ns.raidSignup.hasApp() end
local function size(list) local count = 0; for _ in pairs(list) do count = count + 1 end return count end

local function onGroupClick(text, sender)
  local id, action, role, at = string.match(text, "^F1|([%w_%-]+)|([JL])|([THD])|(%d+)$")
  at = tonumber(at)
  local d = db()
  if not d or not carries() or not id or #id > 80 or not at or at > now() + FUTURE or at < now() - GROUP_AGE then return end
  d.sharedGroupAnswers = type(d.sharedGroupAnswers) == "table" and d.sharedGroupAnswers or {}
  local list, who = d.sharedGroupAnswers[id], short(sender)
  if type(list) ~= "table" then
    if size(d.sharedGroupAnswers) >= MAX_GROUPS then return end
    list = {}; d.sharedGroupAnswers[id] = list
  end
  if list[who] and (tonumber(list[who].at) or 0) > at or not list[who] and size(list) >= MAX_NAMES then return end
  list[who] = { action = action == "J" and "JOIN" or "LEAVE", role = action == "J" and ROLE_OF[role] or nil, at = at }
end

local function onGroupPost(text, sender)
  local id, place, count, levels, when, roles, role, at, note = string.match(text, "^P1|([%w_%-]+)|([%l%d_%-]+)|(%d*)|([^|]*)|([^|]*)|([THD]*)|([THD])|(%d+)|([^|]*)$")
  at = tonumber(at)
  local d = db()
  if not d or not carries() or not id or #id < 4 or #id > 40 or #place > 20 or #roles > 3 or not at or at > now() + FUTURE or at < now() - POST_AGE then return end
  d.sharedGroupPosts = type(d.sharedGroupPosts) == "table" and d.sharedGroupPosts or {}
  local who = short(sender)
  local held = d.sharedGroupPosts[who]
  -- One waits at a time for each player, as on their own page: the newest.
  if held and (tonumber(held.at) or 0) > at or not held and size(d.sharedGroupPosts) >= MAX_POSTS then return end
  local wanted = {}
  for letter in string.gmatch(roles, ".") do wanted[#wanted + 1] = ROLE_OF[letter] end
  local day, loot
  if string.match(place, "^raid%-") then
    day, loot = string.match(levels, "^(%d%d%d%d%-%d%d%-%d%d) ?([%u%d_]*)$")
    if not day or #loot > 20 then return end
    levels = ""
  end
  d.sharedGroupPosts[who] = { id = id, dungeon = place, day = day, loot = loot ~= "" and loot or nil, size = tonumber(count), levels = levels ~= "" and plain(levels, 9) or nil, when = when ~= "" and plain(when, 20) or nil,
    roles = wanted, role = ROLE_OF[role], note = note ~= "" and plain(note, 60) or nil, at = at }
end
local function onForget(id, sender)
  local d = db()
  local held = d and type(d.sharedGroupPosts) == "table" and d.sharedGroupPosts[short(sender)]
  if type(held) == "table" and held.id == id then d.sharedGroupPosts[short(sender)] = nil end
end

-- ---- a core's raids for its players without the app -------------------------------------------------------------------------------

-- The core raids a guildmate handed over, for a player whose own PC brings none.
function S.handed()
  local d = db()
  local kept = d and type(d.coreHandover) == "table" and d.coreHandover
  if not kept or type(kept.raids) ~= "table" or (tonumber(kept.at) or 0) < now() - HANDED_SECONDS then return nil end
  return kept.raids, kept.stamp
end

local function heldStamp() return type(GuildedStandings) == "table" and type(GuildedStandings.updatedAt) == "string" and GuildedStandings.updatedAt or nil end
-- Only what this PC's own app wrote is handed on, never a handed copy: a list always comes from someone Discord gave it to.
local function mayHandOver(name)
  local out = {}
  if not ns.raidSignup.hasApp() or not heldStamp() or not ns.calendar or not ns.calendar.isoEpoch then return out end
  for _, raid in ipairs(type(GuildedCoreRaids) == "table" and GuildedCoreRaids or {}) do
    local at = type(raid) == "table" and ns.calendar.isoEpoch(raid.at)
    if at and at >= now() and onList(raid, name) and #out < 6 then
      out[#out + 1] = { id = raid.id, title = raid.title, at = raid.at, wall = raid.wall, endAt = raid.endAt, core = raid.core, note = raid.note, signups = raid.signups,
        out = raid.out, silent = raid.silent, crew = raid.crew, seats = raid.seats }
    end
  end
  return out
end

local offered, offers, chosen, incoming, answeredQuestion, sentTo = {}, nil, nil, nil, nil, {}

local function onAsk(sender, stamp)
  local mine = heldStamp()
  local last = offered[short(sender)]
  if not mine or (stamp ~= "0" and stamp >= mine) or (last and now() - last < 60) or #mayHandOver(sender) == 0 then return end
  after(1 + math.random() * 8, function() offered[short(sender)] = now(); send("O1|" .. mine, "WHISPER", sender) end)
end

local function onOffer(sender, stamp)
  if not offers or not string.match(stamp, STAMP) or #stamp > 32 or ns.util.tooFarAhead(stamp) then return end
  offers[#offers + 1] = { from = sender, stamp = stamp }
end

function S.ask()
  if not active() or ns.raidSignup.hasApp() or type(GuildedCoreRaids) == "table" or not (IsInGuild and IsInGuild()) then return false end
  local _, stamp = S.handed()
  offers = {}
  if not send("C1|" .. (stamp or "0"), "GUILD", nil, "hold-in-instance") then offers = nil return false end
  after(OFFER_WAIT, function()
    local best
    for _, offer in ipairs(offers or {}) do if (not best or offer.stamp > best.stamp) and (not stamp or offer.stamp > stamp) then best = offer end end
    offers = nil
    if not best then return end
    chosen, incoming = { from = short(best.from), stamp = best.stamp, at = now() }, nil
    send("G1", "WHISPER", best.from)
  end)
  return true
end

local function onGive(sender)
  local who = short(sender)
  if not offered[who] or now() - offered[who] > 120 or (sentTo[who] and now() - sentTo[who] < 120) then return end
  local raids, codec = mayHandOver(sender), ns.bridgeCodec
  if #raids == 0 or not codec then return end
  -- A big core's lists can be too long for one hand-over: the soonest raids go, the later ones when they come closer.
  local text, parts
  repeat
    local ok, payload = pcall(codec.encode, raids)
    if not ok then return end
    text = codec.escape(payload)
    parts = math.ceil(#text / CHUNK)
    if parts > MAX_PARTS then raids[#raids] = nil end
  until parts <= MAX_PARTS or #raids == 0
  if #raids == 0 then return end
  sentTo[who] = now()
  for part = 1, parts do
    send(string.format("L1|%s|%d|%d|%s", heldStamp(), part, parts, string.sub(text, (part - 1) * CHUNK + 1, part * CHUNK)), "WHISPER", sender)
  end
end

local function text(value, max) return type(value) == "string" and not string.find(value, "[%z\1-\31|]") and string.sub(value, 1, max) or nil end
local function names(list)
  local out = {}
  for _, name in ipairs(type(list) == "table" and list or {}) do
    name = text(name, 40)
    if name and name ~= "" and #out < 60 then out[#out + 1] = name end
  end
  return #out > 0 and out or nil
end
-- Every field is checked and copied; anything unknown is left behind. `make` and `invite` never travel, so a handed raid makes no event.
local function cleanRaid(raid)
  if type(raid) ~= "table" or type(raid.id) ~= "string" or not string.match(raid.id, "^[%w_%-]+$") or #raid.id > 80 then return nil end
  local title, at = text(raid.title, 60), text(raid.at, 40)
  if not title or not at or not string.match(at, STAMP) then return nil end
  local ends = text(raid.endAt, 40)
  local rows = {}
  for _, row in ipairs(type(raid.signups) == "table" and raid.signups or {}) do
    local name = type(row) == "table" and text(row[1], 40)
    if name and #rows < 60 then
      rows[#rows + 1] = { name, ROLE_OF[row[2]] and row[2] or "D", text(row[3], 20) or "", (row[4] == "M" or row[4] == "W") and row[4] or "S", tonumber(row[5]) or 0,
        (row[6] == "M" or row[6] == "R") and row[6] or "", row[7] == "L" and "L" or nil }
    end
  end
  local seats = {}
  for _, key in ipairs({ "t", "h", "d", "m", "r" }) do seats[key] = type(raid.seats) == "table" and tonumber(raid.seats[key]) or nil end
  return { id = raid.id, title = title, at = at, wall = text(raid.wall, 20), endAt = ends and string.match(ends, STAMP) and ends or nil, core = text(raid.core, 60) or "", note = text(raid.note, 200) or "",
    signups = #rows > 0 and rows or nil, out = names(raid.out), silent = names(raid.silent), crew = names(raid.crew), seats = next(seats) and seats or nil }
end

local function onList1(sender, stamp, part, parts, payload)
  if not chosen or chosen.from ~= short(sender) or chosen.stamp ~= stamp or now() - chosen.at > 600 then return end
  part, parts = tonumber(part), tonumber(parts)
  if parts < 1 or parts > MAX_PARTS or part < 1 or part > parts or #payload > CHUNK then return end
  if not incoming then incoming = { total = parts, parts = {} } end
  if incoming.total ~= parts then incoming, chosen = nil, nil return end
  incoming.parts[part] = payload
  for i = 1, parts do if not incoming.parts[i] then return end end
  local whole = table.concat(incoming.parts)
  incoming, chosen = nil, nil
  local codec, d = ns.bridgeCodec, db()
  local ok, list = pcall(function() return codec.decode(codec.unescape(whole)) end)
  if not ok or type(list) ~= "table" or not d then return end
  local raids = {}
  for _, raid in ipairs(list) do
    raid = #raids < 6 and cleanRaid(raid) or nil
    -- Sent to the wrong player, or from a list this player is not on: not theirs to see.
    if raid and onList(raid, me()) then raids[#raids + 1] = raid end
  end
  d.coreHandover = #raids > 0 and { at = now(), stamp = stamp, from = short(sender), raids = raids } or nil
  ns.raidSignup.refreshAll()
end

-- ---- wiring ---------------------------------------------------------------------------------------------------------------------

function S.receive(text_, channel, sender)
  if not active() or sameName(sender, me()) or not ns.comm.authorized(sender, "guild") then return end
  local tag = string.sub(text_, 1, 2)
  if tag == "A1" then onAnswer(text_, channel, sender)
  elseif channel == "GUILD" then
    if tag == "F1" then onGroupClick(text_, sender)
    elseif tag == "P1" then onGroupPost(text_, sender)
    elseif tag == "N1" then onForget(string.sub(text_, 4), sender)
    elseif text_ == "Q1" then
      if not ns.comm.authorized(sender, "officer") or (answeredQuestion and now() - answeredQuestion < QUESTION_GAP) then return end
      answeredQuestion = now()
      after(2 + math.random() * 10, function() S.shareAgain(sender); S.shareGroupsAgain() end)
    else
      local stamp = string.match(text_, "^C1|(.+)$")
      if stamp and (stamp == "0" or (#stamp <= 32 and string.match(stamp, STAMP))) then onAsk(sender, stamp) end
    end
  elseif channel == "WHISPER" then
    local offer = string.match(text_, "^O1|(.+)$")
    if offer then onOffer(sender, offer)
    elseif text_ == "G1" then onGive(sender)
    else
      local stamp, part, parts, payload = string.match(text_, "^L1|([^|]+)|(%d+)|(%d+)|([^|]*)$")
      if stamp then onList1(sender, stamp, part, parts, payload) end
    end
  end
end

local function askAgain() S.ask(); after(ASK_EVERY, askAgain) end
local started = false
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD"); frame:RegisterEvent("CHAT_MSG_ADDON")
frame:SetScript("OnEvent", function(_, event, prefix, text_, channel, sender)
  local ok, problem = pcall(function()
    if event == "PLAYER_ENTERING_WORLD" then
      if started then return end
      started = true
      ns.comm.register(PREFIX)
      after(10, S.prune)
      after(LOGIN_SHARE + math.random() * 20, function()
        S.shareAgain(); S.shareGroupsAgain()
        if ns.isOfficer and ns.isOfficer() and ns.raidSignup.hasApp() then send("Q1", "GUILD", nil, "hold-in-instance") end
      end)
      after(LOGIN_ASK + math.random() * 20, askAgain)
    elseif ns.comm.accept(prefix, text_, channel, sender, PREFIX) then S.receive(text_, channel, sender) end
  end)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Signup sync: " .. tostring(problem)) end
end)
