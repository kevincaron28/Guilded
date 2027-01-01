-- In-game raid sign-up with role counts (9.0): the Signups page lists the guild's upcoming raids and
-- calendar events, with Sign up / Tentative / Can't buttons, a role pick (tank, healer, DPS) and live
-- counts such as "2 T - 4 H - 14 D" plus how many of each class are coming.
--
-- One source of truth: the Discord raid signup, one per member and raid.
--   * Discord -> game: the companion writes each upcoming raid's signup list next to the standings
--     (GuildedRaids[n].signups = { { name, "T"|"H"|"D", CLASS, "S"|"M"|"W", unixTime, "M"|"R"|"" }, ... }).
--     The sixth value (melee or ranged DPS from the spec, 7 Dec 2026) may be missing from an older companion;
--     then the class decides (Druids and Shamans stay unknown).
--   * Game -> Discord: a click saves db.signupAnswers[raidId] = { status, role, at, name }; the
--     companion uploads it and the bot applies it (services/signup-answers.ts).
--   * Conflict rule, the same on both sides: the LATEST change per member wins. Here an answer
--     hides the older list row of the same player (M.merge); the bot applies an answer only when
--     it is newer than the member's last Discord change.
-- A raid that is also a calendar event gets the player's answer in the game's own calendar too,
-- but only where the API allows it and only on the click (Calendar.lua, calendar.reply). Nothing
-- here is protected or automatic: every answer is a button press.
--
--   /guilded signups                   the upcoming raids with their counts
--   /guilded signups yes|maybe|no N [tank|healer|dps]    answer raid number N
--   /guilded signups lead N            lead open raid number N (sends the invites, fills seats with pugs)
--
-- Open raids (December 2026): a guild raid with no core shows its loot method and its leader ("Leader wanted" when nobody
-- leads yet). Lead signs the player up (if they are not) and saves answer.lead = true; the companion uploads it and the bot
-- makes them the leader if the seat is still free. The flag is dropped once the standings show any leader.
local _, ns = ...
local M = {}
ns.raidSignup = M

local DOT = " \194\183 "
local PER_PAGE = 3
local MAX_EVENTS = 12
-- After the standings file is this much newer than an answer, the list is taken as the truth even
-- when it no longer shows the player (they cancelled on Discord afterwards).
local GRACE = 120
local KEEP_ANSWERS = 30 * 86400
local ROLE_OF = { T = "TANK", H = "HEALER", D = "DPS" }
local LETTER_OF = { TANK = "T", HEALER = "H", DPS = "D" }
-- Melee or ranged by class when the bot sent no spec-based answer (the same table as the bot's services/dps-kind.ts).
local CLASS_KIND = { WARRIOR = "M", PALADIN = "M", ROGUE = "M", DEATHKNIGHT = "M", MONK = "M", DEMONHUNTER = "M",
  HUNTER = "R", PRIEST = "R", MAGE = "R", WARLOCK = "R", EVOKER = "R" }
function M.dpsKind(sent, class)
  if sent == "M" or sent == "R" then return sent end
  return CLASS_KIND[class or ""]
end
local ROLE_TEXT = { TANK = "Tank", HEALER = "Healer", DPS = "DPS" }
-- The loot methods of open raids (bot services/open-raid.ts OPEN_RAID_LOOT).
local LOOT_TEXT = {
  MS_OS_PLUS1 = "Need roll MS > OS, +1 (one MS item each first)",
  MS_OS = "Need roll, main spec > off spec", SOFT_RES = "Soft reserve", GROUP_LOOT = "Group loot (need before greed)",
  MASTER_LOOT = "Master looter", LOOT_COUNCIL = "Loot council"
}
M.LOOT_TEXT = LOOT_TEXT

local function L(text) return ns.L and ns.L(text) or text end
local function active() return not ns.moduleActive or ns.moduleActive("raidsignup") end
local function db() return ns.getDb and ns.getDb() or nil end
local function epoch()
  if GetServerTime then local ok, v = pcall(GetServerTime); if ok and tonumber(v) then return tonumber(v) end end
  return time()
end
local function short(name)
  if type(name) ~= "string" then return nil end
  return ns.normalizeName and ns.normalizeName(name) or name
end
local function me() return short(ns.playerName and ns.playerName() or nil) end
-- Is this list name the player? Their character name, or (13 Dec 2026) the one-word Discord name the bot sends for a sign-up
-- with no character linked, when it is the player's first name ("Vaquero" for "Vaquero Gordo").
local function isMe(name, myName)
  name = short(name)
  if not name or not myName then return false end
  if name == myName then return true end
  return not name:find(" ") and string.lower(name) == string.lower(myName:match("^(%S+)") or "")
end
M.isMe = isMe
local function say(text) if ns.message then ns.message(text) end end

local function answers()
  local d = db()
  if not d then return {} end
  d.signupAnswers = d.signupAnswers or {}
  return d.signupAnswers
end

local function calendarAnswers()
  local d = db()
  if not d then return {} end
  d.signupCalendar = d.signupCalendar or {}
  return d.signupCalendar
end

-- Reads never create the saved tables (an empty answers table would be uploaded for nothing).
local function answerFor(raidId)
  local d = db()
  return d and d.signupAnswers and d.signupAnswers[raidId] or nil
end

-- The role used by the next answer: the last one picked, DPS at first.
function M.role()
  local d = db()
  local role = d and d.signupRole
  return ROLE_TEXT[role] and role or "DPS"
end

function M.setRole(role)
  local d = db()
  if d and ROLE_TEXT[role] then d.signupRole = role end
end

-- When the standings file was written (the bot's view of every signup), as unix time.
local function standingsStamp()
  local text = type(GuildedStandings) == "table" and GuildedStandings.updatedAt
  return type(text) == "string" and ns.util and ns.util.isoEpoch and ns.util.isoEpoch(text) or nil
end

-- The signup list of one raid, with the player's own answer laid over it. `remote` are the rows the
-- bot wrote ({ name, role T/H/D, class, status S/M/W, at }); `answer` is { status, role, at, name }.
-- Latest wins: a row of the same player stays unless the answer is newer.
function M.merge(remote, answer, myName, stamp)
  local rows, mine = {}, nil
  for _, raw in ipairs(type(remote) == "table" and remote or {}) do
    if type(raw) == "table" and type(raw[1]) == "string" then
      local row = { name = raw[1], role = ROLE_OF[raw[2]] or "DPS", class = tostring(raw[3] or ""), status = raw[4] or "S", at = tonumber(raw[5]) or 0 }
      row.kind = M.dpsKind(raw[6], row.class)
      if isMe(row.name, myName) then mine = row else rows[#rows + 1] = row end
    end
  end
  local use
  if type(answer) == "table" and answer.status then
    local at = tonumber(answer.at) or 0
    if mine then use = at > mine.at
    else use = not ns.util.listKnowsClick(answer, stamp, GRACE) end
  end
  if use then
    if answer.status ~= "DECLINED" then
      local class = mine and mine.class or ""
      if class == "" and UnitClass then local ok, _, file = pcall(UnitClass, "player"); if ok and type(file) == "string" then class = file end end
      rows[#rows + 1] = { name = myName or answer.name or "?", role = ROLE_TEXT[answer.role] and answer.role or "DPS", class = class,
        status = answer.status == "TENTATIVE" and "M" or "S", at = tonumber(answer.at) or 0, mine = true, kind = M.dpsKind(mine and mine.kind, class) }
    end
  elseif mine then
    mine.mine = true
    rows[#rows + 1] = mine
  end
  return rows
end

-- Role and class numbers of a merged list. Only "S" rows fill the roles; tentative and waitlist are counted apart.
function M.counts(rows)
  local counts = { T = 0, H = 0, D = 0, melee = 0, ranged = 0, maybe = 0, wait = 0, unknown = 0, classes = {} }
  for _, row in ipairs(rows or {}) do
    if row.status == "M" then counts.maybe = counts.maybe + 1
    elseif row.status == "W" then counts.wait = counts.wait + 1
    else
      local letter = LETTER_OF[row.role] or "D"
      counts[letter] = counts[letter] + 1
      if letter == "D" and row.kind == "M" then counts.melee = counts.melee + 1 elseif letter == "D" and row.kind == "R" then counts.ranged = counts.ranged + 1 end
      if row.class and row.class ~= "" then counts.classes[row.class] = (counts.classes[row.class] or 0) + 1 else counts.unknown = counts.unknown + 1 end
    end
  end
  return counts
end

function M.countText(counts)
  local text = string.format("%d T" .. DOT .. "%d H" .. DOT .. "%d D", counts.T, counts.H, counts.D)
  -- DPS split into melee and ranged once any DPS player's class or spec tells (as on the Discord post).
  if (counts.melee or 0) + (counts.ranged or 0) > 0 then text = text .. string.format(" (" .. L("%d melee, %d ranged") .. ")", counts.melee, counts.ranged) end
  if counts.maybe > 0 then text = text .. DOT .. string.format(L("%d tentative"), counts.maybe) end
  if counts.wait > 0 then text = text .. DOT .. string.format(L("%d waitlisted"), counts.wait) end
  return text
end

local function className(file)
  local names = LOCALIZED_CLASS_NAMES_MALE
  if type(names) == "table" and names[file] then return names[file] end
  return (file:sub(1, 1) .. file:sub(2):lower())
end

function M.classText(counts)
  local list = {}
  for file, n in pairs(counts.classes or {}) do list[#list + 1] = { file = file, n = n } end
  table.sort(list, function(a, b) if a.n ~= b.n then return a.n > b.n end return a.file < b.file end)
  local parts = {}
  for _, item in ipairs(list) do parts[#parts + 1] = className(item.file) .. " " .. item.n end
  -- So the numbers add up to the sign-ups.
  if #parts > 0 and (counts.unknown or 0) > 0 then parts[#parts + 1] = string.format(L("%d of unknown class"), counts.unknown) end
  return table.concat(parts, DOT)
end

local function inviteCounts(invites)
  local counts = { T = 0, H = 0, D = 0, maybe = 0, wait = 0, classes = {}, yes = 0, no = 0 }
  for _, invite in ipairs(invites or {}) do
    if invite.status == "ACCEPTED" then counts.yes = counts.yes + 1
    elseif invite.status == "TENTATIVE" then counts.maybe = counts.maybe + 1
    elseif invite.status == "DECLINED" then counts.no = counts.no + 1 end
  end
  return counts
end

-- The player's Guilded answer as a calendar answer: ACCEPTED, TENTATIVE, DECLINED, or nil when they gave none.
-- `mine` is their merged list row, `answer` their own click here, `out` the names that said "can't come" on Discord.
function M.wanted(mine, answer, out, myName)
  if mine then return mine.status == "M" and "TENTATIVE" or "ACCEPTED" end
  if type(answer) == "table" and answer.status == "DECLINED" then return "DECLINED" end
  if myName and type(out) == "table" then
    for _, name in ipairs(out) do if isMe(name, myName) then return "DECLINED" end end
  end
  return nil
end

-- After a calendar read: where the game calendar shows this player another answer than Guilded, as WoW's automatic
-- Confirmed for the event's creator, the game answer is changed to match. (13 Dec 2026, owner: "if Vaquero uses the addon
-- can it sign him up auto") A player signed up on Discord who is not on the event's list at all is signed up in the game too,
-- whoever made the event. One event at a time (the calendar opens events one by one), each tried once per session; an
-- answer the game refuses is said, not retried.
local tried = {}
function M.alignCalendar()
  if not active() or not (ns.calendar and ns.calendar.reply) then return 0 end
  local todo = {}
  for _, entry in ipairs(M.events()) do
    local key = entry.calendarRef and entry.wanted and (tostring(entry.calendarRef) .. ":" .. entry.wanted)
    local missing = entry.gameStatus == nil and entry.wanted ~= "DECLINED"
    if key and (missing or entry.gameStatus) and entry.gameStatus ~= entry.wanted and not tried[key] then
      tried[key] = true
      todo[#todo + 1] = entry
    end
  end
  local position = 0
  local function nextOne()
    position = position + 1
    local entry = todo[position]
    if not entry then return end
    ns.calendar.reply(entry.calendarRef, entry.wanted, function(ok)
      if ok then say(string.format(L("Your answer in the game calendar now matches Discord: %s."), entry.title))
      else
        -- Said once per event and answer, not at every login (the automatic read retries each session).
        local d = db()
        local told = d and (type(d.calendarAlignTold) == "table" and d.calendarAlignTold or {}) or {}
        if d then d.calendarAlignTold = told end
        local key = tostring(entry.calendarRef) .. ":" .. tostring(entry.wanted)
        if not told[key] then
          told[key] = true
          say(string.format(L("The game calendar kept your old answer for %s. Discord still counts; change it in the calendar if you like."), entry.title))
        end
      end
      nextOne()
    end)
  end
  nextOne()
  return #todo
end

-- Upcoming raids and events, soonest first: the Discord raids (with their signup lists), then
-- calendar events that are no Discord raid.
function M.events()
  local out = {}
  local d = db()
  local now = epoch()
  local myName, stamp = me(), standingsStamp()
  local scan = d and d.calendarEvents and d.calendarEvents.events or {}
  local raids = ns.calendar and ns.calendar.discordRaids and (ns.calendar.allRaids or ns.calendar.discordRaids)() or {}
  for _, raid in ipairs(raids) do
    if raid.id ~= "" and not raid.id:find("^discord:") then
      local link, game
      -- (11 Dec 2026) A raid the bot made from an in-game event names that event (gref).
      for _, event in ipairs(scan) do
        if event.botRaidId == raid.id or (raid.gref and tostring(event.ref) == raid.gref) then link, game = event.ref, event.me end
      end
      local rows = M.merge(raid.signups, answerFor(raid.id), myName, stamp)
      local counts = M.counts(rows)
      local mine
      for _, row in ipairs(rows) do if row.mine then mine = row end end
      local answer = answerFor(raid.id)
      -- A Lead request is done once the standings name a leader (this player or someone faster).
      if answer and answer.lead and raid.lead then answer.lead = nil end
      out[#out + 1] = { raidId = raid.id, calendarRef = link, title = raid.title, at = raid.at, cal = raid.cal, core = raid.core, rows = rows, counts = counts, mine = mine,
        open = raid.open, loot = raid.loot, lead = raid.lead, leadAsked = answer and answer.lead or nil,
        wanted = M.wanted(mine, answer, raid.out, myName), gameStatus = game }
    end
  end
  for _, event in ipairs(scan) do
    local linked = event.botRaidId ~= nil
    if not linked and tonumber(event.startsAt) and event.startsAt >= now then
      for _, raid in ipairs(raids) do
        if tostring(raid.title):lower() == tostring(event.title):lower() and math.abs((raid.cal or raid.at) - event.startsAt) <= 5400 then linked = true end
      end
      if not linked then
        local counts = inviteCounts(event.invites)
        local d2 = db()
        local answer = d2 and d2.signupCalendar and d2.signupCalendar[tostring(event.ref)]
        out[#out + 1] = { calendarRef = tostring(event.ref), title = tostring(event.title), at = event.startsAt, rows = {}, counts = counts,
          calendarOnly = true, answer = answer }
      end
    end
  end
  table.sort(out, function(a, b) return a.at < b.at end)
  while #out > MAX_EVENTS do out[#out] = nil end
  return out
end

-- "Signed up as Healer" / "Tentative as DPS" / "Not signed up".
function M.mineText(entry)
  if entry.calendarOnly then
    local answer = entry.answer
    if answer and answer.status == "ACCEPTED" then return L("You said yes in the calendar.") end
    if answer and answer.status == "TENTATIVE" then return L("You said maybe in the calendar.") end
    if answer and answer.status == "DECLINED" then return L("You said no in the calendar.") end
    return L("No answer from you yet.")
  end
  local row = entry.mine
  if not row then
    local answer = answerFor(entry.raidId)
    if answer and answer.status == "DECLINED" then return L("You can't make it.") end
    return L("Not signed up.")
  end
  local role = L(ROLE_TEXT[row.role] or "DPS")
  if row.status == "M" then return string.format(L("Tentative as %s."), role) end
  if row.status == "W" then return string.format(L("On the waitlist as %s."), role) end
  return string.format(L("Signed up as %s."), role)
end

-- "Loot: Need roll... - Leader: Thrak" / "Leader wanted" for an open raid; nil for other raids.
function M.openText(entry)
  if type(entry) ~= "table" or not entry.open then return nil end
  local parts = {}
  if entry.loot and LOOT_TEXT[entry.loot] then parts[#parts + 1] = string.format(L("Loot: %s"), L(LOOT_TEXT[entry.loot])) end
  if entry.lead then parts[#parts + 1] = string.format(L("Leader: %s"), entry.lead)
  elseif entry.leadAsked then parts[#parts + 1] = L("Leader: you asked, waiting for Discord")
  else parts[#parts + 1] = L("Leader wanted") end
  return table.concat(parts, DOT)
end

-- One sign-up per player and raid: another character of this player that already has it, as { name, role }, or nil. Known from
-- the standings (the same Discord member), the alts list, this PC's own characters, and a click not sent yet.
function M.otherCharacter(entry)
  local myName = me()
  if type(entry) ~= "table" or not entry.raidId or not myName then return nil end
  local d = db()
  local mains, accounts, own = {}, {}, {}
  for _, row in ipairs(type(GuildedPromotion) == "table" and type(GuildedPromotion.alts) == "table" and GuildedPromotion.alts or {}) do
    local alt, main = short(row.name), short(row.main)
    if alt and main then mains[alt] = main end
  end
  for _, row in ipairs(type(GuildedStandings) == "table" and type(GuildedStandings.players) == "table" and GuildedStandings.players or {}) do
    local name = type(row) == "table" and short(row.name)
    if name and type(row.account) == "string" and row.account ~= "" then accounts[name] = row.account end
  end
  for _, info in pairs(d and type(d.myCharacters) == "table" and d.myCharacters or {}) do
    local name = type(info) == "table" and short(info.name)
    if name then own[name] = true end
  end
  for _, row in ipairs(entry.rows or {}) do
    local name = not row.mine and short(row.name)
    if name and name ~= myName and (own[name] or (accounts[name] and accounts[name] == accounts[myName])
      or (mains[name] or name) == (mains[myName] or myName)) then return { name = row.name, role = row.role } end
  end
  local answer = answerFor(entry.raidId)
  local clicker = answer and short(answer.name)
  if clicker and clicker ~= myName and answer.status ~= "DECLINED" and not ns.util.listKnowsClick(answer, standingsStamp(), GRACE) then
    return { name = answer.name, role = answer.role }
  end
  return nil
end

-- The first click only says whose sign-up it would replace; the same click again within half a minute does it, and this
-- character is not asked about that raid again until the next /reload.
local CONFIRM_SECONDS = 30
local asked, replaced = nil, {}
local function mayReplace(entry, status)
  local other = not replaced[entry.raidId or ""] and M.otherCharacter(entry)
  if not other then return true end
  if asked and asked.raidId == entry.raidId and asked.status == status and epoch() - asked.at <= CONFIRM_SECONDS then
    asked = nil
    replaced[entry.raidId] = true
    return true
  end
  asked = { raidId = entry.raidId, status = status, at = epoch() }
  local role = L(ROLE_TEXT[other.role] or "DPS")
  if status == "DECLINED" then
    say(string.format(L("%s is signed up for %s as %s. You have one sign-up per raid: click again to cancel it."), other.name, entry.title, role))
  else
    say(string.format(L("%s is signed up for %s as %s. You have one sign-up per raid: click again to replace it with %s."), other.name, entry.title, role, me()))
  end
  return false
end

-- Lead an open raid: signs the player up when they are not (with the selected role) and asks the bot to make them the leader.
function M.lead(entry)
  if not active() or type(entry) ~= "table" or not entry.raidId then return false end
  if not entry.open then say(L("Only open guild raids take a volunteer leader.")) return false end
  if entry.lead then
    if short(entry.lead) == me() then say(L("You already lead this raid.")) else say(string.format(L("%s already leads this raid."), entry.lead)) end
    return false
  end
  if not mayReplace(entry, "ACCEPTED") then return false end
  local mine = entry.mine
  local current = answerFor(entry.raidId)
  if not (mine and (mine.status == "S" or mine.status == "W")) and not (current and current.status == "ACCEPTED") then
    M.answer(entry, "ACCEPTED", mine and mine.role or nil)
    current = answerFor(entry.raidId)
  end
  if not current then
    -- Signed up on Discord already: the answer only carries the Lead request (same role, a fresh time).
    answers()[entry.raidId] = { status = "ACCEPTED", role = (mine and mine.role) or M.role(), at = epoch(), name = me() }
    current = answers()[entry.raidId]
  end
  current.lead = true
  current.at = epoch()
  ns.util.noteClick(current)
  say(string.format(L("You asked to lead %s. You send the invites and fill missing seats with pugs. It reaches Discord with the next companion upload."), entry.title))
  if M.refreshView then M.refreshView() end
  return true
end

-- Saves a click: status ACCEPTED, TENTATIVE or DECLINED for this raid/event. Returns true when saved.
-- `extra` (11 Dec 2026, the sign-up panel): { kind = "M"|"R" for DPS, guessed = true when the role is the addon's guess }.
function M.answer(entry, status, role, extra)
  if not active() or type(entry) ~= "table" then return false end
  if status ~= "ACCEPTED" and status ~= "TENTATIVE" and status ~= "DECLINED" then return false end
  role = role or M.role()
  if not ROLE_TEXT[role] then role = "DPS" end
  if entry.raidId and not mayReplace(entry, status) then return false end
  local at = epoch()
  if entry.raidId then
    -- "Can't" drops a pending Lead request; another answer keeps it.
    local previous = answerFor(entry.raidId)
    answers()[entry.raidId] = { status = status, role = role, at = at, name = me(), lead = status ~= "DECLINED" and previous and previous.lead or nil,
      kind = type(extra) == "table" and role == "DPS" and (extra.kind == "M" or extra.kind == "R") and extra.kind or nil,
      guessed = type(extra) == "table" and extra.guessed == true or nil }
    ns.util.noteClick(answers()[entry.raidId])
    M.setRole(role)
  elseif entry.calendarRef then
    calendarAnswers()[entry.calendarRef] = { status = status, at = at }
  else
    return false
  end
  if entry.calendarRef and ns.calendar and ns.calendar.reply then
    ns.calendar.reply(entry.calendarRef, status, function(ok)
      if ok then say(string.format(L("Answered in the game calendar too: %s."), entry.title)) end
    end)
  end
  if entry.raidId then
    local text
    if status == "ACCEPTED" then text = string.format(L("Signed up for %s as %s."), entry.title, L(ROLE_TEXT[role]))
    elseif status == "TENTATIVE" then text = string.format(L("Tentative for %s as %s."), entry.title, L(ROLE_TEXT[role]))
    else text = string.format(L("You can't make %s."), entry.title) end
    say(text .. " " .. L("It reaches Discord with the next companion upload."))
  end
  if M.refreshView then M.refreshView() end
  return true
end

-- A sign-up or answer of this character that the companion still has to send (the window's left bar says so).
function M.hasUnsent()
  if type(GuildedStandings) ~= "table" then return false end -- no companion: nothing here sends it
  local d = db()
  for _, answer in pairs(d and d.signupAnswers or {}) do
    if type(answer) == "table" and short(answer.name) == me() and not ns.util.listKnowsClick(answer, standingsStamp(), GRACE) then return true end
  end
  return false
end

-- Old answers are dropped (a raid is long over).
function M.prune()
  local d = db()
  local list = d and d.signupAnswers
  if not list then return end
  local now = epoch()
  for id, answer in pairs(list) do
    if type(answer) ~= "table" or (tonumber(answer.at) or 0) < now - KEEP_ANSWERS then list[id] = nil end
  end
end

-- "Fri 25 Dec 20:00" in the player's language: the game's date() only knows the English names.
local function dayText(at)
  if ns.util and ns.util.dayText then return ns.util.dayText(at) end
  return date("%a %d %b %H:%M", at)
end

local function lineFor(entry, index)
  local text = string.format("|cffffd100%d. %s|r - %s", index, entry.title, dayText(entry.at))
  if entry.calendarOnly then
    return text .. "\n" .. string.format(L("%d yes") .. DOT .. L("%d maybe") .. DOT .. L("%d no"), entry.counts.yes, entry.counts.maybe, entry.counts.no)
  end
  local classes = M.classText(entry.counts)
  local open = M.openText(entry)
  return text .. "\n" .. M.countText(entry.counts) .. (classes ~= "" and ("\n" .. classes) or "") .. (open and ("\n" .. open) or "")
end

-- ---------------------------------------------------------------------
-- The Signups page of the tools window (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local ROW = 122
-- The player's own answer is lit; every other button of the row stays plain.
local function lit(button, on)
  local method = on and "LockHighlight" or "UnlockHighlight"
  if type(button[method]) == "function" then button[method](button) end
end
-- Hangs a widget from another one, so nothing floats under a short text or runs over a long one.
local function under(widget, anchor, point, x, y)
  if not (widget.ClearAllPoints and widget.SetPoint) then return end
  widget:ClearAllPoints()
  widget:SetPoint(point == "RIGHT" and "LEFT" or "TOPLEFT", anchor, point, x, y)
end

function M.buildPage(page, ui)
  local newLabel, newButton, at = ui.newLabel, ui.newButton, ui.at
  local view = { offset = 0, blocks = {} }
  M.view = view
  -- Wrapped to the page width (it was cut off at the right edge), so the rest starts lower.
  local intro = at(newLabel(page, "Your answers reach Discord with the next companion upload; Discord signups show here after it refreshes the standings.", "GameFontHighlightSmall"), page, 0, 0)
  if ui.width and intro.SetWidth then intro:SetWidth(ui.width) end
  if intro.SetJustifyH then intro:SetJustifyH("LEFT") end
  view.roleButtons = {}
  for i, role in ipairs({ "TANK", "HEALER", "DPS" }) do
    view.roleButtons[role] = at(newButton(page, ROLE_TEXT[role], 90, function() M.setRole(role); M.refreshView() end), page, (i - 1) * 96, -36)
  end
  view.scan = at(newButton(page, "Read calendar", 110, function()
    if ns.calendar and ns.calendar.scanEvents then ns.calendar.scanEvents(function() M.refreshView() end) end
  end), page, 300, -36)
  -- The last raid night (Modules/RaidRecap.lua): the same card that opens by itself after a raid.
  if ns.raidRecap and (not ns.moduleActive or ns.moduleActive("raidrecap")) then
    view.recap = at(newButton(page, "Raid recap", 110, function() ns.raidRecap.show() end), page, 416, -36)
    under(view.recap, view.scan, "RIGHT", 6, 0)
  end
  for i = 1, PER_PAGE do
    local block = { top = -76 - (i - 1) * ROW }
    block.text = at(newLabel(page, "", "GameFontHighlight"), page, 0, block.top)
    if ui.width then block.text:SetWidth(ui.width) end
    block.yes = at(newButton(page, "Sign up", 90, function() if block.entry then M.answer(block.entry, "ACCEPTED") end end), page, 0, block.top - 66)
    block.maybe = at(newButton(page, "Tentative", 90, function() if block.entry then M.answer(block.entry, "TENTATIVE") end end), page, 96, block.top - 66)
    block.no = at(newButton(page, "Can't", 90, function() if block.entry then M.answer(block.entry, "DECLINED") end end), page, 192, block.top - 66)
    block.lead = at(newButton(page, "Lead", 70, function() if block.entry then M.lead(block.entry) end end), page, 288, block.top - 66)
    block.mine = at(newLabel(page, "", "GameFontDisableSmall"), page, 364, block.top - 71)
    -- Raid supplies (Modules/RaidSupplies.lua), under the answers of the raid the list is for.
    if ns.raidSupplies then
      block.supplies = at(newButton(page, "Supplies", 90, function() ns.raidSupplies.open() end), page, 0, block.top - 94)
      block.suppliesText = at(newLabel(page, "", "GameFontHighlightSmall"), page, 102, block.top - 98)
      under(block.supplies, block.yes, "BOTTOMLEFT", 0, -6)
      under(block.suppliesText, block.supplies, "RIGHT", 12, 0)
    end
    under(block.yes, block.text, "BOTTOMLEFT", 0, -6)
    under(block.maybe, block.yes, "RIGHT", 6, 0)
    under(block.no, block.maybe, "RIGHT", 6, 0)
    under(block.lead, block.no, "RIGHT", 6, 0)
    view.blocks[i] = block
  end
  view.empty = at(newLabel(page, "", "GameFontDisableSmall"), page, 0, -80)
  if ui.width and view.empty.SetWidth then view.empty:SetWidth(ui.width) end
  view.prev = at(newButton(page, "Previous", 90, function() view.offset = math.max(0, view.offset - PER_PAGE); M.refreshView() end), page, 0, -78 - PER_PAGE * ROW)
  view.next = at(newButton(page, "Next", 90, function() view.offset = view.offset + PER_PAGE; M.refreshView() end), page, 96, -78 - PER_PAGE * ROW)
  function M.refreshView()
    if not (page.IsShown and page:IsShown()) then return end
    local events = M.events()
    if view.offset >= #events then view.offset = 0 end
    local selected = M.role()
    for role, button in pairs(view.roleButtons) do
      lit(button, role == selected)
    end
    for i, block in ipairs(view.blocks) do
      local entry = events[view.offset + i]
      block.entry = entry
      local supplies = entry and ns.raidSupplies and ns.raidSupplies.lineFor(entry.raidId)
      if block.supplies then
        block.suppliesText:SetText(supplies or "")
        if supplies then block.supplies:Show(); block.suppliesText:Show() else block.supplies:Hide(); block.suppliesText:Hide() end
      end
      if entry then
        block.text:SetText(lineFor(entry, view.offset + i))
        -- What this player said, from their row or the calendar: that button is lit and the line beside it says it in words.
        local wanted = entry.wanted
        if entry.calendarOnly then wanted = entry.answer and entry.answer.status
        elseif not wanted and answerFor(entry.raidId) then wanted = answerFor(entry.raidId).status end
        lit(block.yes, wanted == "ACCEPTED"); lit(block.maybe, wanted == "TENTATIVE"); lit(block.no, wanted == "DECLINED")
        block.mine:SetText((wanted == "ACCEPTED" and "|cff55dd55" or wanted == "TENTATIVE" and "|cffffcc33" or "|cff999999") .. M.mineText(entry) .. "|r")
        under(block.mine, entry.open and not entry.lead and block.lead or block.no, "RIGHT", 12, 0)
        block.text:Show(); block.yes:Show(); block.maybe:Show(); block.no:Show(); block.mine:Show()
        if entry.open and not entry.lead then block.lead:SetText(L("Lead")); block.lead:Show() else block.lead:Hide() end
        if entry.calendarOnly then
          block.yes:SetText(L("Yes")); block.maybe:SetText(L("Maybe")); block.no:SetText(L("No"))
        else
          block.yes:SetText(L("Sign up")); block.maybe:SetText(L("Tentative")); block.no:SetText(L("Can't"))
        end
      else
        block.text:SetText(""); block.mine:SetText("")
        block.text:Hide(); block.yes:Hide(); block.maybe:Hide(); block.no:Hide(); block.mine:Hide(); block.lead:Hide()
      end
    end
    view.empty:SetText(#events == 0 and ns.hasLeftGuild and ns.hasLeftGuild() and L("This character left the guild, so its raids are not shown.") or #events == 0 and L("No upcoming raids known yet. The companion brings them with the standings; Read calendar adds the game's own events.") or "")
    if #events > PER_PAGE then view.prev:Show(); view.next:Show() else view.prev:Hide(); view.next:Hide() end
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
-- /guilded signups
-- ---------------------------------------------------------------------

local ANSWER_WORD = { yes = "ACCEPTED", signup = "ACCEPTED", maybe = "TENTATIVE", tentative = "TENTATIVE", no = "DECLINED", cant = "DECLINED" }
local ROLE_WORD = { tank = "TANK", healer = "HEALER", heal = "HEALER", dps = "DPS", dd = "DPS" }

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["signups"] = function(args)
  if not active() then say(L("Raid sign-up is turned off.")) return end
  local first = string.lower(args[1] or "")
  local events = M.events()
  if first == "lead" then
    local entry = events[tonumber(args[2]) or 0]
    if not entry then say(L("Use the number from /guilded signups.")) return end
    M.lead(entry)
    return
  end
  if ANSWER_WORD[first] then
    local entry = events[tonumber(args[2]) or 0]
    if not entry then say(L("Use the number from /guilded signups.")) return end
    M.answer(entry, ANSWER_WORD[first], ROLE_WORD[string.lower(args[3] or "")])
    return
  end
  if #events == 0 then say(L("No upcoming raids known yet. The companion brings them with the standings; Read calendar adds the game's own events.")) return end
  for i, entry in ipairs(events) do say(lineFor(entry, i):gsub("\n", " - ") .. " (" .. M.mineText(entry) .. ")") end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded signups [yes||maybe||no N [tank||healer||dps]] - upcoming raids with role counts, and your answer")
table.insert(ns.commandHelp, "/guilded signups lead N - lead open raid N: you send the invites and fill missing seats")

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function() pcall(M.prune) end)

-- ---------------------------------------------------------------------
-- Sign-up panel beside the game's event window (11 Dec 2026)
-- ---------------------------------------------------------------------
-- The game's own Accept / Tentative ask nothing. Beside the event window Guilded offers the role (Tank, Healer, Melee DPS,
-- Ranged DPS) and the answer, sent to Discord with this character. The role is guessed first: the character's last picked
-- role, a damage-only class (certain), else the talent tree with the most points, shown "guessed" until the player clicks it.

local PICKS = { "TANK", "HEALER", "MELEE", "RANGED" }
local PICK_TEXT = { TANK = "Tank", HEALER = "Healer", MELEE = "Melee DPS", RANGED = "Ranged DPS" }
local DPS_ONLY = { ROGUE = "MELEE", MAGE = "RANGED", WARLOCK = "RANGED", HUNTER = "RANGED" }
-- The role of each talent tree, in the game's tab order (Classic and WoW Forever).
local TAB_ROLE = {
  WARRIOR = { "MELEE", "MELEE", "TANK" }, PALADIN = { "HEALER", "TANK", "MELEE" }, PRIEST = { "HEALER", "HEALER", "RANGED" },
  DRUID = { "RANGED", "MELEE", "HEALER" }, SHAMAN = { "RANGED", "MELEE", "HEALER" }
}
local CLASS_PICK = { WARRIOR = "MELEE", PALADIN = "MELEE", PRIEST = "RANGED", DRUID = "MELEE", SHAMAN = "MELEE" }

local function playerClass()
  if not UnitClass then return nil end
  local ok, _, file = pcall(UnitClass, "player")
  return ok and type(file) == "string" and file or nil
end

-- Points in talent tree i: old clients answer name, icon, points; newer ones id, name, description, icon, points.
local function tabPoints(index)
  if not GetTalentTabInfo then return 0 end
  local r = { pcall(GetTalentTabInfo, index) }
  if not r[1] then return 0 end
  if type(r[2]) == "number" and type(r[6]) == "number" then return r[6] end
  return type(r[4]) == "number" and r[4] or 0
end

function M.pickParts(pick)
  if pick == "TANK" or pick == "HEALER" then return pick, nil end
  return "DPS", pick == "RANGED" and "R" or "M"
end

-- The role this character last picked on the panel (confirmed), if any.
local function savedPick()
  local d = db()
  local name = me()
  local pick = d and d.signupPicks and name and d.signupPicks[name]
  return PICK_TEXT[pick or ""] and pick or nil
end

-- pick, guessed: the remembered pick, a damage-only class, else the talent tree with the most points, else the class.
function M.guessPick(class)
  local saved = savedPick()
  if saved then return saved, false end
  class = class or playerClass()
  if class and DPS_ONLY[class] then return DPS_ONLY[class], false end
  local tabs = class and TAB_ROLE[class]
  if tabs then
    local best, most = nil, 0
    for index = 1, 3 do
      local points = tabPoints(index)
      if points > most then best, most = tabs[index], points end
    end
    if best then return best, true end
  end
  return (class and CLASS_PICK[class]) or "MELEE", true
end

function M.rememberPick(pick)
  local d = db()
  local name = me()
  if not (d and name and PICK_TEXT[pick]) then return end
  d.signupPicks = d.signupPicks or {}
  d.signupPicks[name] = pick
end

-- The Guilded entry (Discord raid or calendar event) of the event open in the game's window.
function M.entryForOpenEvent()
  if not (C_Calendar and C_Calendar.GetEventInfo) then return nil end
  local ok, info = pcall(C_Calendar.GetEventInfo)
  if not ok or type(info) ~= "table" then return nil end
  local id = info.eventID and tostring(info.eventID)
  local at = ns.calendar and ns.calendar.eventEpoch and info.startTime and ns.calendar.eventEpoch(info.startTime) or nil
  local title = string.lower(tostring(info.title or ""))
  local best, gap
  for _, entry in ipairs(M.events()) do
    if id and entry.calendarRef and tostring(entry.calendarRef) == id then return entry end
    if string.lower(tostring(entry.title or "")) == title then
      local distance = at and entry.at and math.abs((entry.cal or entry.at) - at) or 0
      if distance <= 5400 and (not gap or distance < gap) then best, gap = entry, distance end
    end
  end
  return best
end

local signupPanel
local panelPick, panelGuessed

local function linkLine()
  local link = ns.companionLink
  local state = link and link.linkedState and link.linkedState() or nil
  if state and state.confirmed then return string.format(L("Linked to Discord as %s"), state.name) end
  return L("Not linked to Discord yet: /guilded companion to link this character.")
end

local function refreshSignupPanel()
  if not signupPanel then return end
  local text = L(PICK_TEXT[panelPick] or "DPS")
  signupPanel.role:SetText(L("Role") .. ": " .. text .. (panelGuessed and (" (" .. L("guessed") .. ")") or ""))
  signupPanel.hint:SetText((panelGuessed and (L("Click the role to confirm or change it.") .. "\n") or "") .. linkLine())
  local entry = signupPanel.entry
  signupPanel.note:SetText((entry and entry.raidId and L("Your answer goes to the Discord raid too.")
    or L("No Discord raid for this event yet: your answer is kept for it.")) .. M.localStartLine(entry))
end

-- (14 Dec 2026) Calendar hours are read in the Discord server's time zone (owner's choice), so a player in that zone sees the
-- real start. A player elsewhere gets the start on this PC's clock, from the Discord raid's real time, when it differs.
function M.localStartLine(entry)
  if not (entry and not entry.calendarOnly and tonumber(entry.at) and C_Calendar and C_Calendar.GetEventInfo) then return "" end
  local ok, info = pcall(C_Calendar.GetEventInfo)
  local start = ok and type(info) == "table" and info.startTime or nil
  if not start then return "" end
  local here = date("%H:%M", tonumber(entry.at))
  local shown = string.format("%02d:%02d", start.hour or 0, start.minute or 0)
  if here == shown then return "" end
  return "\n" .. string.format(L("Starts %s on your clock (%s in the calendar)."), here, shown)
end

function M.cyclePick()
  if panelGuessed then
    panelGuessed = false
  else
    local at = 1
    for index, pick in ipairs(PICKS) do if pick == panelPick then at = index end end
    panelPick = PICKS[at % #PICKS + 1]
  end
  M.rememberPick(panelPick)
  refreshSignupPanel()
  return panelPick
end

function M.panelAnswer(status)
  local entry = signupPanel and signupPanel.entry
  if not entry then say(L("This event is not known to Guilded yet. Read the calendar, then try again.")) return false end
  local role, kind = M.pickParts(panelPick)
  return M.answer(entry, status, role, { kind = kind, guessed = panelGuessed or nil })
end

-- For tests: the panel's current pick.
function M.panelState() return panelPick, panelGuessed end

local function buildSignupPanel(window)
  if signupPanel or not CreateFrame then return end
  signupPanel = CreateFrame("Frame", "GuildedSignupPanel", window, BackdropTemplateMixin and "BackdropTemplate" or nil)
  signupPanel:SetSize(220, 190)
  signupPanel:SetPoint("TOPLEFT", window, "TOPRIGHT", 4, -24)
  ns.skinned("frame", signupPanel, "panel")
  if signupPanel.SetBackdrop and not rawget(signupPanel, "guildedFrameSkin") then
    pcall(signupPanel.SetBackdrop, signupPanel, { bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
      tile = true, tileSize = 32, edgeSize = 16, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
  end
  local title = signupPanel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  title:SetPoint("TOP", 0, -10)
  title:SetText(L("Guilded: sign up"))
  local function button(y, width, x, label, onClick)
    local b = ns.skinned("button", CreateFrame("Button", nil, signupPanel, "UIPanelButtonTemplate"))
    b:SetSize(width, 22)
    b:SetPoint("TOP", x, y)
    if label then b:SetText(label) end
    b:SetScript("OnClick", onClick)
    return b
  end
  signupPanel.role = button(-30, 200, 0, nil, function() M.cyclePick() end)
  button(-58, 64, -68, L("Coming"), function() M.panelAnswer("ACCEPTED") end)
  button(-58, 64, 0, L("Tentative"), function() M.panelAnswer("TENTATIVE") end)
  button(-58, 64, 68, L("Can't"), function() M.panelAnswer("DECLINED") end)
  signupPanel.hint = signupPanel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  signupPanel.hint:SetPoint("TOP", 0, -88)
  signupPanel.hint:SetWidth(200)
  signupPanel.note = signupPanel:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  signupPanel.note:SetPoint("TOP", 0, -140)
  signupPanel.note:SetWidth(200)
end

function M.showSignupPanel(window)
  if not window or not active() then return end
  buildSignupPanel(window)
  if not signupPanel then return end
  signupPanel.entry = M.entryForOpenEvent()
  panelPick, panelGuessed = M.guessPick()
  refreshSignupPanel()
  signupPanel:Show()
end

-- The game's calendar loads on demand: hook its event window (guild events players answer) when it arrives.
local hookFrame = CreateFrame("Frame")
hookFrame:RegisterEvent("ADDON_LOADED")
hookFrame:SetScript("OnEvent", function(_, _, name)
  if name ~= "Blizzard_Calendar" and name ~= "Blizzard_GroupCalendar" then return end
  local window = _G.CalendarViewEventFrame
  if not (window and window.HookScript) or M.signupHooked then return end
  M.signupHooked = true
  window:HookScript("OnShow", function(self) pcall(M.showSignupPanel, self) end)
end)
