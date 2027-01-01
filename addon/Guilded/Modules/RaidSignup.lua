-- In-game raid sign-up with role counts (9.0): the Signups page lists the guild's upcoming raids and
-- calendar events, with Sign up / Tentative / Can't buttons, a role pick (tank, healer, DPS) and live
-- counts such as "2 T - 4 H - 14 D" plus how many of each class are coming.
--
-- One source of truth: the Discord raid signup, one per member and raid.
--   * Discord -> game: the companion writes each upcoming raid's signup list next to the standings
--     (GuildedRaids[n].signups = { { name, "T"|"H"|"D", CLASS, "S"|"M"|"W", unixTime, "M"|"R"|"" }, ... }).
--     The sixth value (melee or ranged DPS from the spec, 7 Dec 2026) may be missing from an older companion;
--     then the class decides (Druids and Shamans stay unknown). A seventh, "L", marks a player who said they will be late.
--     Beside the list (31 Dec 2026): out = who can't come, seats = { t, h, d, m, r } an officer set, and on a core's own raid
--     silent = who gave no answer yet.
--   * Game -> Discord: a click saves db.signupAnswers[raidId] = { status, role, at, name, late }; the
--     companion uploads it and the bot applies it (services/signup-answers.ts).
--   * Conflict rule, the same on both sides: the LATEST change per member wins. Here an answer
--     hides the older list row of the same player (M.merge); the bot applies an answer only when
--     it is newer than the member's last Discord change.
--   * Guildmates' clicks arrive in game at once (SignupSync.lua) and lie over the list the same way, until the list has them.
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

-- How new the list of one raid is: a core list handed over in game has its own stamp.
function M.stampOf(raid) return type(raid) == "table" and raid.stamp or standingsStamp() end
-- Was that list written after this click reached the saved file?
function M.listKnows(raid, click) return ns.util.listKnowsClick(click, M.stampOf(raid), GRACE) end

-- Does this PC run the Guilded app (its companion writes a heartbeat into the addon's folder)?
function M.hasApp()
  if not (ns.syncNow and ns.syncNow.companionSeenAge) then return true end
  local ok, age = pcall(ns.syncNow.companionSeenAge)
  return ok and type(age) == "number" and age < 14 * 86400
end

-- The signup list of one raid, with the player's own answer laid over it. `remote` are the rows the
-- bot wrote ({ name, role T/H/D, class, status S/M/W, at }); `answer` is { status, role, at, name }.
-- Latest wins: a row of the same player stays unless the answer is newer.
-- `more` (31 Dec 2026): { shared = guildmates' answers by name, out = "can't come" names of the list, noApp = no companion here }.
function M.merge(remote, answer, myName, stamp, more)
  local rows, mine = {}, nil
  for _, raw in ipairs(type(remote) == "table" and remote or {}) do
    if type(raw) == "table" and type(raw[1]) == "string" then
      local row = { name = raw[1], role = ROLE_OF[raw[2]] or "DPS", class = tostring(raw[3] or ""), status = raw[4] or "S", at = tonumber(raw[5]) or 0 }
      row.kind = M.dpsKind(raw[6], row.class)
      row.late = raw[7] == "L" or nil
      if isMe(row.name, myName) then mine = row else rows[#rows + 1] = row end
    end
  end
  local use
  if type(answer) == "table" and answer.status then
    local at = tonumber(answer.at) or 0
    if mine then use = at > mine.at
    else use = not ns.util.listKnowsClick(answer, stamp, GRACE) end
    -- Without a companion a newer list proves nothing: an officer's app may not have taken this answer yet. It stays until the list
    -- names the player, here (`mine`) or under "can't come".
    if not mine and not use and type(more) == "table" and more.noApp then
      use = true
      for _, name in ipairs(more.out or {}) do if isMe(name, myName) then use = false end end
    end
  end
  if use then
    if answer.status ~= "DECLINED" then
      local class = mine and mine.class or ""
      local late = answer.late
      if late == nil then late = mine and mine.late end
      if class == "" and UnitClass then local ok, _, file = pcall(UnitClass, "player"); if ok and type(file) == "string" then class = file end end
      rows[#rows + 1] = { name = myName or answer.name or "?", role = ROLE_TEXT[answer.role] and answer.role or "DPS", class = class,
        status = answer.status == "TENTATIVE" and "M" or "S", at = tonumber(answer.at) or 0, mine = true, late = late or nil, kind = M.dpsKind(answer.kind or mine and mine.kind, class) }
    end
  elseif mine then
    mine.mine = true
    rows[#rows + 1] = mine
  end
  M.mergeShared(rows, type(more) == "table" and more.shared, myName, stamp)
  return rows
end

-- Guildmates' own clicks over the list: newer than their row and not in the list yet.
function M.mergeShared(rows, shared, myName, stamp)
  if type(shared) ~= "table" then return end
  local place = {}
  for index, row in ipairs(rows) do place[short(row.name) or ""] = index end
  local gone = {}
  for name, click in pairs(shared) do
    if type(name) == "string" and type(click) == "table" and not isMe(name, myName) and not ns.util.listKnowsClick(click, stamp, GRACE) then
      local index = place[short(name) or ""]
      local old = index and rows[index]
      local at = tonumber(click.at) or 0
      if not old or at > old.at then
        if click.status == "DECLINED" then
          if index then gone[#gone + 1] = index end
        else
          local class = old and old.class ~= "" and old.class or click.class or ""
          local late = click.late
          if late == nil then late = old and old.late end
          rows[index or #rows + 1] = { name = name, role = ROLE_TEXT[click.role] and click.role or "DPS", class = class, status = click.status == "TENTATIVE" and "M" or "S",
            at = at, late = late or nil, kind = M.dpsKind(click.kind or old and old.kind, class), shared = true }
        end
      end
    end
  end
  table.sort(gone)
  for index = #gone, 1, -1 do table.remove(rows, gone[index]) end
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
  local myName, noApp = me(), not M.hasApp()
  local scan = d and d.calendarEvents and d.calendarEvents.events or {}
  local raids = ns.calendar and ns.calendar.discordRaids and (ns.calendar.allRaids or ns.calendar.discordRaids)() or {}
  for _, raid in ipairs(raids) do
    if raid.id ~= "" and not raid.id:find("^discord:") then
      local link, game
      -- (11 Dec 2026) A raid the bot made from an in-game event names that event (gref).
      -- The one that stands for it now: the core's own event of a private raid, the guild's while an officer recruits.
      local stands = ns.calendar.standsFor
      for _, event in ipairs(scan) do
        if (event.botRaidId == raid.id and (not stands or stands(event, raid))) or (raid.gref and tostring(event.ref) == raid.gref) then link, game = event.ref, event.me end
      end
      local stamp = M.stampOf(raid)
      local shared = ns.signupSync and ns.signupSync.answersFor and ns.signupSync.answersFor(raid.id) or nil
      local rows = M.merge(raid.signups, answerFor(raid.id), myName, stamp, { shared = shared, out = raid.out, noApp = noApp })
      local out_ = raid.out
      for name, click in pairs(shared or {}) do
        if type(click) == "table" and click.status == "DECLINED" and not ns.util.listKnowsClick(click, stamp, GRACE) then
          if out_ == raid.out then out_ = { unpack(raid.out or {}) } end
          out_[#out_ + 1] = name
        end
      end
      local counts = M.counts(rows)
      local mine
      for _, row in ipairs(rows) do if row.mine then mine = row end end
      local answer = answerFor(raid.id)
      -- A Lead request is done once the standings name a leader (this player or someone faster).
      if answer and answer.lead and raid.lead then answer.lead = nil end
      -- "I'll be late" is sent once: the list written after the click has it, and Discord may have changed it since.
      if answer and answer.late ~= nil and ns.util.listKnowsClick(answer, stamp, GRACE) then answer.late = nil end
      out[#out + 1] = { raidId = raid.id, calendarRef = link, title = raid.title, at = raid.at, endsAt = raid.endsAt, cal = raid.cal, core = raid.core, rows = rows, counts = counts, mine = mine,
        open = raid.open, loot = raid.loot, lead = raid.lead, leadAsked = answer and answer.lead or nil,
        coreOnly = raid.coreOnly, seats = raid.seats, out = out_, silent = raid.silent, stamp = raid.stamp,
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
        out[#out + 1] = { calendarRef = tostring(event.ref), title = tostring(event.title), at = event.startsAt, rows = {}, counts = counts, invites = event.invites,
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
  local late = row.late and (" " .. L("You'll be late.")) or ""
  if row.status == "M" then return string.format(L("Tentative as %s."), role) .. late end
  if row.status == "W" then return string.format(L("On the waitlist as %s."), role) .. late end
  return string.format(L("Signed up as %s."), role) .. late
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
  if clicker and clicker ~= myName and answer.status ~= "DECLINED" and not ns.util.listKnowsClick(answer, M.stampOf(entry), GRACE) then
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
  say(string.format(L("You asked to lead %s. You send the invites and fill missing seats with pugs."), entry.title) .. " " .. M.routeText(entry))
  M.shareAnswer(entry)
  M.refreshAll()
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
      guessed = type(extra) == "table" and extra.guessed == true or nil,
      -- "I'll be late" still unsent stays with the new answer; "can't come" ends it.
      late = status ~= "DECLINED" and previous and previous.late or nil }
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
    say(text .. " " .. M.routeText(entry))
    M.shareAnswer(entry)
  end
  M.refreshAll()
  return true
end

-- "I'll be late" on or off, for a player who is on the list (31 Dec 2026). The rest of their answer stays as it is.
function M.setLate(entry, on)
  if not active() or type(entry) ~= "table" or not entry.raidId or not entry.mine then return false end
  local mine, previous = entry.mine, answerFor(entry.raidId)
  if previous and previous.status == "DECLINED" then previous = nil end
  answers()[entry.raidId] = { status = mine.status == "M" and "TENTATIVE" or "ACCEPTED", role = mine.role, at = epoch(), name = me(),
    lead = previous and previous.lead or nil, kind = previous and previous.role == mine.role and previous.kind or nil,
    guessed = previous and previous.role == mine.role and previous.guessed or nil, late = on == true }
  ns.util.noteClick(answers()[entry.raidId])
  say(string.format(L(on and "You'll be late for %s." or "You'll be on time for %s."), entry.title) .. " " .. M.routeText(entry))
  M.shareAnswer(entry)
  M.refreshAll()
  return true
end

-- A role button: the role of the next answer, and at once the role of an answer already given.
function M.pickRole(entry, role)
  if not ROLE_TEXT[role] then return end
  M.setRole(role)
  local mine = type(entry) == "table" and entry.mine
  if mine and mine.role ~= role then M.answer(entry, mine.status == "M" and "TENTATIVE" or "ACCEPTED", role) return end
  M.refreshAll()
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

-- "Fri 25 Dec 20:00 to 23:00", or the start alone when nobody gave an end. A raid that ends after midnight keeps its first day.
function M.whenText(entry)
  if not entry.endsAt then return dayText(entry.at) end
  return string.format(L("%s to %s"), dayText(entry.at), date("%H:%M", entry.endsAt))
end

local function lineFor(entry, index)
  local text = string.format("|cffffd100%d. %s|r - %s", index, entry.title, M.whenText(entry))
  if entry.calendarOnly then
    return text .. "\n" .. string.format(L("%d yes") .. DOT .. L("%d maybe") .. DOT .. L("%d no"), entry.counts.yes, entry.counts.maybe, entry.counts.no)
  end
  local classes = M.classText(entry.counts)
  local open = M.openText(entry)
  return text .. "\n" .. M.countText(entry.counts) .. (classes ~= "" and ("\n" .. classes) or "") .. (open and ("\n" .. open) or "")
end

-- ---------------------------------------------------------------------
-- Who is coming, laid out by role (31 Dec 2026): the Signups page draws it
-- ---------------------------------------------------------------------

M.COLUMNS = {
  { key = "T", seat = "t", text = "Tanks", color = { 0.36, 0.62, 0.95 } }, { key = "H", seat = "h", text = "Healers", color = { 0.35, 0.80, 0.42 } },
  { key = "M", seat = "m", text = "Melee", color = { 0.88, 0.45, 0.32 } }, { key = "R", seat = "r", text = "Ranged", color = { 0.80, 0.55, 0.95 } }
}
-- An event that is only in the game's calendar has no roles: its answers fill the same columns.
M.CALENDAR_COLUMNS = {
  { key = "ACCEPTED", text = "Yes", color = { 0.35, 0.80, 0.42 } }, { key = "TENTATIVE", text = "Maybe", color = { 0.95, 0.75, 0.30 } },
  { key = "DECLINED", text = "No", color = { 0.70, 0.40, 0.36 } }
}
local AMBER, GREEN, GREY, CREAM = "|cffffb840", "|cff59d96b", "|cff9aa3b5", "|cffd8c48a"

-- What Guilded knows of a guildmate whose list row says nothing more: their class and shared item level.
local function peer(name)
  local d = db()
  local found = d and type(d.peerRoster) == "table" and d.peerRoster[short(name) or ""]
  return type(found) == "table" and found or nil
end
function M.classOf(name, known)
  if type(known) == "string" and known ~= "" then return known end
  if isMe(name, me()) and UnitClass then local ok, _, file = pcall(UnitClass, "player"); if ok and type(file) == "string" then return file end end
  local found = peer(name)
  local class = found and type(found.identity) == "table" and found.identity.class
  return type(class) == "string" and class ~= "" and class or nil
end
function M.itemLevel(name)
  local d = db()
  local own = d and isMe(name, me()) and type(d.readiness) == "table" and d.readiness[me()]
  if type(own) == "table" and tonumber(own.itemLevel) then return math.floor(tonumber(own.itemLevel) + 0.5) end
  local found = peer(name)
  return found and tonumber(string.match(tostring(found.flags or ""), "IL:(%d+)")) or nil
end
-- A name in its class color. The game's Shaman blue is too dark on Guilded's navy: the lighter blue the window already uses.
function M.nameText(name, class)
  class = M.classOf(name, class)
  local color = class and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
  local hex = class == "SHAMAN" and "ff4da3ff" or type(color) == "table" and type(color.colorStr) == "string" and color.colorStr or "ffffffff"
  local shown = ns.displayName and ns.displayName(name) or name
  return "|c" .. hex .. tostring(shown) .. "|r"
end

-- One raid's list by role: { columns = { T, H, M, R }, wait, maybe, out, silent, seats, total, room }. `room` is nil when the
-- officer set no size for the raid. A DPS whose class and spec do not tell melee from ranged goes in the shorter of the two, marked.
function M.board(entry)
  local board = { columns = {}, wait = {}, maybe = {}, out = {}, silent = {}, seats = {}, total = 0 }
  if type(entry) ~= "table" then return board end
  if entry.calendarOnly then
    for _, column in ipairs(M.CALENDAR_COLUMNS) do board.columns[column.key] = {} end
    for _, invite in ipairs(entry.invites or {}) do
      local list = type(invite) == "table" and invite.name and board.columns[invite.status]
      if list then list[#list + 1] = { name = invite.name, class = invite.class } end
    end
    board.total = #board.columns.ACCEPTED
    return board
  end
  for _, column in ipairs(M.COLUMNS) do board.columns[column.key] = {} end
  local listed, unsure = {}, {}
  for _, row in ipairs(entry.rows or {}) do
    listed[short(row.name) or ""] = true
    if row.status == "M" then board.maybe[#board.maybe + 1] = row
    elseif row.status == "W" then board.wait[#board.wait + 1] = row
    else
      board.total = board.total + 1
      local key = row.role == "TANK" and "T" or row.role == "HEALER" and "H" or row.kind
      if key then table.insert(board.columns[key], row) else unsure[#unsure + 1] = row end
    end
  end
  local function byTime(a, b) if a.at ~= b.at then return a.at < b.at end return tostring(a.name) < tostring(b.name) end
  for _, list in pairs(board.columns) do table.sort(list, byTime) end
  table.sort(board.wait, byTime); table.sort(board.maybe, byTime); table.sort(unsure, byTime)
  for _, row in ipairs(unsure) do
    local list = #board.columns.M <= #board.columns.R and board.columns.M or board.columns.R
    row.unsure = true
    list[#list + 1] = row
  end
  local myName = me()
  local declined = entry.wanted == "DECLINED"
  local function names(from, into, keepMe)
    for _, name in ipairs(type(from) == "table" and from or {}) do
      if type(name) == "string" and not listed[short(name) or ""] and (keepMe or not isMe(name, myName)) then
        listed[short(name) or ""] = true
        into[#into + 1] = { name = name }
      end
    end
  end
  if declined and myName then names({ myName }, board.out, true) end
  names(entry.out, board.out)
  -- "No answer yet" leaves this player out as soon as they answered here, before Discord knows.
  names(entry.silent, board.silent, not (entry.mine or declined))
  local seats = type(entry.seats) == "table" and entry.seats or {}
  for _, key in ipairs({ "t", "h", "d", "m", "r" }) do board.seats[key] = tonumber(seats[key]) end
  local s = board.seats
  local dps = s.d or (s.m and s.r and s.m + s.r) or nil
  board.room = s.t and s.h and dps and s.t + s.h + dps or nil
  return board
end

local function plural(n, one, many) return string.format(L(n == 1 and one or many), n) end

-- "Still needed: 1 healer, 2 melee", "Every spot is filled", or nil when the raid has no size set.
function M.needText(board)
  local s, c = board.seats, board.columns
  if not (s.t or s.h or s.d or s.m or s.r) then return nil end
  local parts = {}
  local function need(limit, have, one, many) if limit and limit > have then parts[#parts + 1] = plural(limit - have, one, many) end end
  need(s.t, #c.T, "%d tank", "%d tanks"); need(s.h, #c.H, "%d healer", "%d healers")
  if s.m or s.r then need(s.m, #c.M, "%d melee", "%d melee"); need(s.r, #c.R, "%d ranged", "%d ranged")
  else need(s.d, #c.M + #c.R, "%d DPS", "%d DPS") end
  if #parts == 0 then return GREEN .. L("Every spot is filled.") .. "|r" end
  return AMBER .. string.format(L("Still needed: %s"), table.concat(parts, ", ")) .. "|r"
end

-- When the Discord list on this PC was written: seconds ago, or nil when none ever arrived. The standings stamp moves only when
-- the guild's data changes; the companion's own refresh stamp (public raids, every few minutes) says the list was still right then.
function M.listAge(entry)
  if type(entry) == "table" and entry.stamp then return math.max(0, epoch() - entry.stamp) end
  local stamp = standingsStamp()
  local public = type(GuildedPublicRaids) == "table" and type(GuildedPublicRaids.fetchedAt) == "string" and ns.util.isoEpoch(GuildedPublicRaids.fetchedAt) or nil
  if stamp and public and public > stamp then stamp = public end
  return stamp and math.max(0, epoch() - stamp) or nil
end
function M.agoText(seconds)
  if seconds < 60 then return L("just now") end
  if seconds < 3600 then return string.format(L("%d min ago"), math.floor(seconds / 60)) end
  if seconds < 2 * 86400 then return string.format(L("%d h ago"), math.floor(seconds / 3600)) end
  return string.format(L("%d d ago"), math.floor(seconds / 86400))
end
local FRESH = 30 * 60
function M.freshText(entry)
  local age = M.listAge(entry)
  if not age then return AMBER .. L("Discord list not received yet") .. "|r" end
  return (age <= FRESH and GREEN or AMBER) .. string.format(L("Discord list: %s"), M.agoText(age)) .. "|r"
end

-- How an answer given here gets to Discord, and when: it is never there yet (31 Dec 2026).
function M.routeText(entry)
  if M.hasApp() then return L("Not on Discord yet: it goes there after your next /reload or logout.") end
  if type(entry) == "table" and entry.coreOnly then return L("Your core sees it when they are online.") .. " " .. M.officerRoute() end
  return L("Online guildmates see it now.") .. " " .. M.officerRoute()
end
function M.officerRoute() return L("Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.") end
-- Tells the online guildmates who may know this raid (SignupSync.lua).
function M.shareAnswer(entry) if ns.signupSync and ns.signupSync.share then pcall(ns.signupSync.share, entry.raidId) end end

-- ---------------------------------------------------------------------
-- The Signups page of the tools window (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local CARDS, COLUMN_ROWS, EXTRAS = 3, 24, 5
local COLUMN_WIDTH, COLUMN_STEP = 141, 145
local BAR_TOP = -438
-- The player's own answer is lit; every other button of the row stays plain.
local function lit(button, on)
  local method = on and "LockHighlight" or "UnlockHighlight"
  if type(button[method]) == "function" then button[method](button) end
end
local function place(widget, parent, x, y)
  if not (widget.ClearAllPoints and widget.SetPoint) then return widget end
  widget:ClearAllPoints()
  widget:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y)
  return widget
end
-- The next button of a row starts where the last one ends, so a longer translation never runs under its neighbor.
local function beside(widget, left, gap)
  if not (widget.ClearAllPoints and widget.SetPoint) then return widget end
  widget:ClearAllPoints()
  widget:SetPoint("LEFT", left, "RIGHT", gap, 0)
  return widget
end
local function show(widget, on) if on then widget:Show() else widget:Hide() end end
local function fill(parent, color, alpha, layer)
  local texture = parent:CreateTexture(nil, layer or "BACKGROUND")
  texture:SetColorTexture(color[1], color[2], color[3], alpha or 1)
  return texture
end
local function size(widget, w, h) widget:SetWidth(w); widget:SetHeight(h); return widget end
local GOLD = { 1, 0.82, 0 }

function M.entryKey(entry) return entry.raidId or ("calendar:" .. tostring(entry.calendarRef)) end

-- Opens the window on one raid (the button beside the game's event window).
function M.open(entry)
  if not ns.openToolsPage then return false end
  M.selected = entry and M.entryKey(entry) or M.selected
  M.reveal = true
  ns.openToolsPage("Signups")
  M.refreshAll()
  return true
end

function M.buildPage(page, ui)
  local newLabel, newButton = ui.newLabel, ui.newButton
  local width = ui.width or 576
  local view = { offset = 0, cards = {}, columns = {}, extras = {} }
  M.view = view
  local body = CreateFrame("Frame", nil, page)
  place(body, page, 0, 0); size(body, width, 490)
  view.body = body
  local function text(parent, font, w, justify)
    local label = newLabel(parent, "", font)
    if w and label.SetWidth then label:SetWidth(w) end
    if justify and label.SetJustifyH then label:SetJustifyH(justify) end
    return label
  end
  local function oneLine(label) if label.SetWordWrap then label:SetWordWrap(false) end return label end

  -- The raids to come: three cards, the open one in gold.
  for i = 1, CARDS do
    local card = CreateFrame("Button", nil, body)
    size(card, 188, 46)
    card.back = fill(card, { 0.10, 0.13, 0.22 }, 0.85); card.back:SetAllPoints(card)
    card.edge = fill(card, GOLD, 0.9, "BORDER"); size(card.edge, 188, 2); card.edge:SetPoint("TOPLEFT", card, "TOPLEFT", 0, 0)
    card.wash = fill(card, { 1, 0.82, 0 }, 0.08, "HIGHLIGHT"); card.wash:SetAllPoints(card)
    card.title = oneLine(place(text(card, "GameFontNormal", 124), card, 8, -7))
    card.when = oneLine(place(text(card, "GameFontHighlightSmall", 172), card, 8, -23))
    card.count = place(text(card, "GameFontHighlight", 48, "RIGHT"), card, 132, -7)
    card.track = fill(card, { 0.25, 0.27, 0.34 }, 1, "ARTWORK"); place(size(card.track, 172, 3), card, 8, -38)
    card.bar = fill(card, GOLD, 1, "OVERLAY"); place(size(card.bar, 1, 3), card, 8, -38)
    card:SetScript("OnClick", function() if card.entry then M.selected = M.entryKey(card.entry); M.refreshView() end end)
    view.cards[i] = card
  end
  view.prev = newButton(body, "<", 26, function() view.offset = math.max(0, view.offset - CARDS); M.refreshView() end, 46)
  view.next = newButton(body, ">", 26, function() view.offset = view.offset + CARDS; M.refreshView() end, 46)
  size(view.prev, 26, 46); size(view.next, 26, 46) -- newButton widens a button to its text's padding
  place(view.prev, body, 0, 0)
  if view.next.ClearAllPoints and view.next.SetPoint then view.next:ClearAllPoints(); view.next:SetPoint("TOPRIGHT", body, "TOPLEFT", width, 0) end

  view.title = oneLine(place(text(body, "GameFontNormalLarge", 320), body, 0, -58))
  view.fresh = place(text(body, "GameFontHighlightSmall", 246, "RIGHT"), body, width - 246, -62)
  view.sub = oneLine(place(text(body, "GameFontHighlightSmall", width), body, 0, -78))
  view.loot = oneLine(text(body, "GameFontHighlightSmall", width - 80))
  view.need = text(body, "GameFontNormal", width)
  view.lead = newButton(body, "Lead", 70, function() if view.entry then M.lead(view.entry) end end)

  for i = 1, #M.COLUMNS do
    local column = { rows = {}, x = (i - 1) * COLUMN_STEP }
    column.back = size(fill(body, GOLD, 0.3), COLUMN_WIDTH, 20)
    column.edge = size(fill(body, GOLD, 0.9, "BORDER"), COLUMN_WIDTH, 2)
    column.title = oneLine(text(body, "GameFontNormal", 94))
    column.count = text(body, "GameFontHighlight", 45, "RIGHT")
    view.columns[i] = column
  end
  local function rowOf(column, i)
    local row = column.rows[i]
    if row then return row end
    row = { back = size(fill(body, GOLD, 0.16), COLUMN_WIDTH, 14), name = oneLine(text(body, "GameFontHighlightSmall", 116)), side = text(body, "GameFontHighlightSmall", 41, "RIGHT") }
    column.rows[i] = row
    return row
  end
  -- Waitlist, maybe, can't come, no answer: one line each; pointing at it names everyone.
  for i = 1, EXTRAS do
    local extra = CreateFrame("Button", nil, body)
    size(extra, width, 15)
    extra.label = place(text(extra, "GameFontHighlightSmall", 128), extra, 0, -1)
    extra.names = oneLine(place(text(extra, "GameFontHighlightSmall", width - 132), extra, 132, -1))
    extra:SetScript("OnEnter", function(self)
      if not (GameTooltip and self.full) then return end
      GameTooltip:SetOwner(self, "ANCHOR_TOPLEFT")
      GameTooltip:SetText(self.heading, 1, 0.82, 0)
      for _, line in ipairs(self.full) do GameTooltip:AddLine(line) end
      GameTooltip:Show()
    end)
    extra:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    view.extras[i] = extra
  end

  -- The player's own answer, always in the same place at the bottom.
  view.line = place(size(fill(body, GOLD, 0.35, "BORDER"), width, 1), body, 0, BAR_TOP + 6)
  view.mine = oneLine(place(text(body, "GameFontHighlight", 300), body, 0, BAR_TOP - 2))
  local function answer(status) return function() if view.entry then M.answer(view.entry, status) end end end
  view.yes = place(newButton(body, "Coming", 88, answer("ACCEPTED")), body, 0, BAR_TOP - 20)
  view.maybe = beside(newButton(body, "Maybe", 88, answer("TENTATIVE")), view.yes, 4)
  view.no = beside(newButton(body, "Can't", 88, answer("DECLINED")), view.maybe, 4)
  view.late = beside(newButton(body, "I'll be late", 88, function()
    local entry = view.entry
    if entry and entry.mine then M.setLate(entry, not entry.mine.late) end
  end), view.no, 4)
  view.roleButtons = {}
  local left, gap = view.late, 8
  for _, role in ipairs({ "TANK", "HEALER", "DPS" }) do
    view.roleButtons[role] = beside(newButton(body, ROLE_TEXT[role], 58, function() M.pickRole(view.entry, role) end), left, gap)
    left, gap = view.roleButtons[role], 2
  end
  -- Small tools at the right of the player's line, from the edge inwards.
  local tools = {}
  tools[#tools + 1] = newButton(body, "Read calendar", 96, function()
    if ns.calendar and ns.calendar.scanEvents then ns.calendar.scanEvents(function() M.refreshView() end) end
  end, 18)
  view.scan = tools[1]
  -- The last raid night (Modules/RaidRecap.lua): the same card that opens by itself after a raid.
  if ns.raidRecap and (not ns.moduleActive or ns.moduleActive("raidrecap")) then
    view.recap = newButton(body, "Raid recap", 84, function() ns.raidRecap.show() end, 18)
    tools[#tools + 1] = view.recap
  end
  -- Raid supplies (Modules/RaidSupplies.lua), for the raid the list is for.
  if ns.raidSupplies then
    view.supplies = newButton(body, "Supplies", 76, function() ns.raidSupplies.open() end, 18)
    tools[#tools + 1] = view.supplies
  end
  for i, tool in ipairs(tools) do
    if tool.ClearAllPoints and tool.SetPoint then
      tool:ClearAllPoints()
      if i == 1 then tool:SetPoint("TOPRIGHT", body, "TOPLEFT", width, BAR_TOP + 1) else tool:SetPoint("RIGHT", tools[i - 1], "LEFT", -4, 0) end
    end
  end

  view.empty = place(text(body, "GameFontHighlight", width), body, 0, -8)

  local function drawCards(events)
    local paged = #events > CARDS
    show(view.prev, paged and view.offset > 0); show(view.next, paged and view.offset + CARDS < #events)
    local w, step, from = paged and 169 or 188, paged and 173 or 194, paged and 30 or 0
    for i, card in ipairs(view.cards) do
      local entry = events[view.offset + i]
      card.entry = entry
      show(card, entry ~= nil)
      if entry then
        local board = M.board(entry)
        local open = M.entryKey(entry) == M.selected
        place(size(card, w, 46), body, from + (i - 1) * step, 0)
        card.edge:SetWidth(w); show(card.edge, open)
        card.back:SetColorTexture(open and 0.55 or 0.10, open and 0.40 or 0.13, open and 0.10 or 0.22, open and 0.45 or 0.85)
        card.title:SetText(entry.title); card.title:SetWidth(w - 64)
        card.when:SetText(M.whenText(entry))
        place(card.count, card, w - 56, -7)
        card.count:SetText(board.room and (board.total .. "/" .. board.room) or tostring(board.total))
        show(card.track, board.room ~= nil); card.track:SetWidth(w - 16)
        local part = board.room and board.room > 0 and math.min(1, board.total / board.room) or 0
        show(card.bar, part > 0)
        if part > 0 then
          card.bar:SetWidth(math.max(1, math.floor((w - 16) * part)))
          card.bar:SetColorTexture(part == 1 and 0.35 or 1, part == 1 and 0.85 or 0.72, part == 1 and 0.42 or 0.25, 1)
        end
      end
    end
  end

  local function sideText(row)
    if row.late then return AMBER .. L("late") .. "|r" end
    if row.unsure then return GREY .. L("DPS") .. "|r" end
    local level = M.itemLevel(row.name)
    return level and (GREY .. level .. "|r") or ""
  end

  -- The columns between `top` and `floor`: every name when they fit, "+N more" when they do not.
  local function drawColumns(entry, board, top, floor)
    local defs = entry.calendarOnly and M.CALENDAR_COLUMNS or M.COLUMNS
    local longest = 1
    for _, def in ipairs(defs) do
      local seats = def.seat and board.seats[def.seat]
      longest = math.max(longest, #board.columns[def.key] + (seats and seats > #board.columns[def.key] and 1 or 0))
    end
    local space = top - 24 - floor
    local step = math.max(13, math.min(18, math.floor(space / longest)))
    local fits = math.min(COLUMN_ROWS, math.max(1, math.floor(space / step)))
    local lowest = 0
    for i, column in ipairs(view.columns) do
      local def = defs[i]
      for _, part in ipairs({ column.back, column.edge, column.title, column.count }) do show(part, def ~= nil) end
      local used = 0
      if def then
        local list, seats = board.columns[def.key], def.seat and board.seats[def.seat] or nil
        column.back:SetColorTexture(def.color[1], def.color[2], def.color[3], 0.30); column.edge:SetColorTexture(def.color[1], def.color[2], def.color[3], 0.90)
        place(column.back, body, column.x, top); place(column.edge, body, column.x, top)
        place(column.title, body, column.x + 6, top - 4); place(column.count, body, column.x + 90, top - 4)
        column.title:SetText(L(def.text))
        column.count:SetText(seats and ((#list >= seats and GREEN or AMBER) .. #list .. "/" .. seats .. "|r") or tostring(#list))
        local function line(name, side, wide, mine)
          used = used + 1
          local row = rowOf(column, used)
          local y = top - 24 - (used - 1) * step
          place(size(row.back, COLUMN_WIDTH, step - 1), body, column.x, y + 2); show(row.back, mine == true)
          place(row.name, body, column.x + 5, y - math.floor((step - 12) / 2) + 1); row.name:SetWidth(wide); row.name:SetText(name)
          place(row.side, body, column.x + 96, y - math.floor((step - 12) / 2) + 1); row.side:SetText(side)
          row.name:Show(); row.side:Show()
        end
        local openSeats = seats and seats > #list and seats - #list or 0
        local shown = #list
        if #list + (openSeats > 0 and 1 or 0) > fits then shown = fits - 1 end
        for k = 1, shown do
          local row = list[k]
          line(M.nameText(row.name, row.class), entry.calendarOnly and "" or sideText(row), row.late and 88 or 112, row.mine or entry.calendarOnly and isMe(row.name, me()))
        end
        if shown < #list then line(GREY .. string.format(L("+%d more"), #list - shown) .. "|r", "", 130)
        elseif openSeats > 0 then
          if step >= 16 and openSeats <= fits - used then
            for _ = 1, openSeats do line(GREY .. L("open spot") .. "|r", "", 130) end
          else line(GREY .. plural(openSeats, "%d open spot", "%d open spots") .. "|r", "", 130) end
        end
      end
      for k = used + 1, #column.rows do column.rows[k].back:Hide(); column.rows[k].name:Hide(); column.rows[k].side:Hide() end
      lowest = math.max(lowest, used)
    end
    return top - 24 - lowest * step
  end

  local function extraRows(entry, board)
    local rows = {}
    local function add(label, list, color)
      if #list == 0 then return end
      local all, few = {}, {}
      for k, row in ipairs(list) do
        all[k] = M.nameText(row.name, row.class) .. (row.late and (" (" .. AMBER .. L("late") .. "|r)") or "")
        if k <= 6 then few[k] = all[k] end
      end
      rows[#rows + 1] = { label = color .. label .. " (" .. #list .. ")|r", heading = label .. " (" .. #list .. ")", names = table.concat(few, ", ") .. (#list > 6 and (" +" .. (#list - 6)) or ""), full = all }
    end
    if not entry.calendarOnly then
      add(L("Waitlist"), board.wait, CREAM); add(L("Maybe"), board.maybe, CREAM); add(L("Can't come"), board.out, CREAM); add(L("No answer yet"), board.silent, AMBER)
    end
    return rows
  end

  function M.refreshView()
    if not (page.IsShown and page:IsShown()) then return end
    local events = M.events()
    local at
    for i, entry in ipairs(events) do if M.entryKey(entry) == M.selected then at = i end end
    if not at then at = 1; M.selected = events[1] and M.entryKey(events[1]) or nil; view.offset = 0 end
    -- Opened on one raid from the game's calendar: turn to its card.
    if M.reveal then M.reveal = nil; view.offset = math.floor((at - 1) / CARDS) * CARDS end
    if view.offset >= #events then view.offset = 0 end
    local entry = events[at]
    view.entry = entry
    drawCards(events)
    for _, part in ipairs({ view.title, view.fresh, view.sub, view.loot, view.need, view.line, view.mine, view.yes, view.maybe, view.no }) do show(part, entry ~= nil) end
    view.empty:SetText(entry and "" or ns.hasLeftGuild and ns.hasLeftGuild() and L("This character left the guild, so its raids are not shown.") or L("No upcoming raids known yet. The companion brings them with the standings; Read calendar adds the game's own events."))
    show(view.empty, entry == nil)
    if not entry then
      for _, part in ipairs({ view.lead, view.late }) do part:Hide() end
      for _, button in pairs(view.roleButtons) do button:Hide() end
      if view.supplies then view.supplies:Hide() end
      for _, extra in ipairs(view.extras) do extra:Hide() end
      for _, column in ipairs(view.columns) do
        column.back:Hide(); column.edge:Hide(); column.title:Hide(); column.count:Hide()
        for _, row in ipairs(column.rows) do row.back:Hide(); row.name:Hide(); row.side:Hide() end
      end
      return
    end

    local board = M.board(entry)
    view.title:SetText(entry.title)
    view.fresh:SetText(entry.calendarOnly and M.listAge() and "" or M.freshText(entry))
    local parts = { M.whenText(entry) }
    if entry.core then parts[#parts + 1] = entry.core elseif not entry.calendarOnly then parts[#parts + 1] = L("Open to the guild") end
    if entry.coreOnly then parts[#parts + 1] = "|cff9fb4ff" .. L("Only the core sees this") .. "|r" end
    view.sub:SetText(table.concat(parts, DOT))
    local y = -96
    local open = M.openText(entry)
    view.loot:SetText(open or ""); show(view.loot, open ~= nil)
    local leadWanted = entry.open and not entry.lead
    show(view.lead, leadWanted and true or false)
    if leadWanted then place(view.lead, body, width - 70, y + 4) end
    if open then place(view.loot, body, 0, y); y = y - 18 end
    local need
    if entry.calendarOnly then need = L("This event is only in the game's calendar: these are the answers given there.")
    elseif board.total == 0 and #board.wait == 0 and #board.maybe == 0 then need = AMBER .. L("Nobody has signed up yet. Be the first!") .. "|r"
    else need = M.needText(board) or M.classText(entry.counts) end
    place(view.need, body, 0, y); view.need:SetText(need)
    y = y - 20
    local supplies = ns.raidSupplies and ns.raidSupplies.lineFor(entry.raidId)
    if view.supplies then show(view.supplies, supplies ~= nil) end
    local rows = extraRows(entry, board)
    if supplies then rows[#rows + 1] = { label = CREAM .. L("Supplies") .. "|r", names = supplies } end
    while #rows > #view.extras do table.remove(rows, 1) end
    local lowest = drawColumns(entry, board, y, BAR_TOP + 12 + #rows * 16 + (#rows > 0 and 8 or 0))
    for i, extra in ipairs(view.extras) do
      local row = rows[i]
      show(extra, row ~= nil)
      if row then
        place(extra, body, 0, lowest - 8 - (i - 1) * 16)
        extra.label:SetText(row.label); extra.names:SetText(row.names); extra.full, extra.heading = row.full, row.heading
      end
    end

    -- What this player said, from their row or the calendar: that button is lit and the line above says it in words.
    local wanted = entry.wanted
    if entry.calendarOnly then wanted = entry.answer and entry.answer.status end
    lit(view.yes, wanted == "ACCEPTED"); lit(view.maybe, wanted == "TENTATIVE"); lit(view.no, wanted == "DECLINED")
    view.mine:SetText((wanted == "ACCEPTED" and "|cff55dd55" or wanted == "TENTATIVE" and "|cffffcc33" or "|cff999999") .. M.mineText(entry) .. "|r")
    show(view.late, entry.mine ~= nil)
    lit(view.late, entry.mine and entry.mine.late == true)
    local role = entry.mine and entry.mine.role or M.role()
    for key, button in pairs(view.roleButtons) do
      show(button, not entry.calendarOnly)
      lit(button, key == role)
    end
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
  M.refreshPanel()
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

-- (31 Dec 2026) The panel is also the raid's list: who is coming by role, open spots, who is late, waitlist and the rest, then the answer.
local PANEL_WIDTH, SMALL_WIDTH, GROUP_WIDTH = 306, 280, 134
local PANEL_ROWS, PANEL_LEFT, PANEL_RIGHT = 30, 16, 156

local function buildSignupPanel(window)
  if signupPanel or not CreateFrame then return end
  signupPanel = CreateFrame("Frame", "GuildedSignupPanel", window, BackdropTemplateMixin and "BackdropTemplate" or nil)
  signupPanel:SetSize(SMALL_WIDTH, 190)
  if signupPanel.SetClampedToScreen then signupPanel:SetClampedToScreen(true) end
  ns.skinned("frame", signupPanel, "panel")
  if signupPanel.SetBackdrop and not rawget(signupPanel, "guildedFrameSkin") then
    pcall(signupPanel.SetBackdrop, signupPanel, { bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
      tile = true, tileSize = 32, edgeSize = 16, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
  end
  local p = signupPanel
  -- The game's calendar shows through a skinned panel: a dark sheet keeps names readable.
  p.sheet = fill(p, { 0.04, 0.06, 0.11 }, 0.92)
  if p.sheet.SetPoint then p.sheet:SetPoint("TOPLEFT", p, "TOPLEFT", 6, -6); p.sheet:SetPoint("BOTTOMRIGHT", p, "BOTTOMRIGHT", -6, 6) end
  local function text(font, w, justify)
    local label = p:CreateFontString(nil, "OVERLAY", font)
    label:SetJustifyH(justify or "LEFT")
    if label.SetJustifyV then label:SetJustifyV("TOP") end
    if w then label:SetWidth(w) end
    return label
  end
  local function oneLine(label) if label.SetWordWrap then label:SetWordWrap(false) end return label end
  p.text, p.oneLine = text, oneLine
  local function button(width, label, onClick)
    local b = ns.skinned("button", CreateFrame("Button", nil, p, "UIPanelButtonTemplate"))
    b:SetSize(width, 22)
    if label then b:SetText(label) end
    b:SetScript("OnClick", onClick)
    return b
  end
  p.title = oneLine(text("GameFontNormal", 200))
  p.count = text("GameFontHighlight", 70, "RIGHT")
  p.when = oneLine(text("GameFontHighlightSmall", 274))
  p.fresh = oneLine(text("GameFontHighlightSmall", 180))
  p.private = text("GameFontHighlightSmall", 94, "RIGHT")
  p.need = text("GameFontHighlightSmall", 274)
  p.groups = {}
  for i = 1, #M.COLUMNS do
    p.groups[i] = { rows = {}, back = size(fill(p, GOLD, 0.3, "BORDER"), GROUP_WIDTH, 15), title = oneLine(text("GameFontNormalSmall", 84)), count = text("GameFontHighlightSmall", 44, "RIGHT") }
  end
  p.extras = {}
  for i = 1, 4 do p.extras[i] = oneLine(text("GameFontHighlightSmall", 274)) end
  p.role = button(200, nil, function() M.cyclePick() end)
  p.yes = button(64, L("Coming"), function() M.panelAnswer("ACCEPTED") end)
  p.maybe = button(64, L("Maybe"), function() M.panelAnswer("TENTATIVE") end)
  p.no = button(64, L("Can't"), function() M.panelAnswer("DECLINED") end)
  p.late = button(90, L("I'll be late"), function() if p.entry and p.entry.mine then M.setLate(p.entry, not p.entry.mine.late) end end)
  p.hint = text("GameFontHighlightSmall", 200, "CENTER")
  p.note = text("GameFontDisableSmall", 200, "CENTER")
  p.list = button(200, L("Open the raid page"), function() M.open(p.entry) end)
  local elapsed = 0
  p:SetScript("OnUpdate", function(_, dt)
    elapsed = elapsed + (tonumber(dt) or 0)
    if elapsed >= 5 then elapsed = 0; M.refreshPanel() end
  end)
end

-- One role with its names from `y` down; returns where the next one starts. `most`: the rows it may take.
local function drawGroup(group, def, board, x, y, step, most)
  local p, list, seats = signupPanel, board.columns[def.key], board.seats[def.seat]
  place(group.back, p, x, y); group.back:SetColorTexture(def.color[1], def.color[2], def.color[3], 0.35); group.back:Show()
  place(group.title, p, x + 4, y - 2); group.title:SetText(L(def.text)); group.title:Show()
  place(group.count, p, x + GROUP_WIDTH - 48, y - 2); group.count:Show()
  group.count:SetText(seats and ((#list >= seats and GREEN or AMBER) .. #list .. "/" .. seats .. "|r") or tostring(#list))
  y = y - 18
  local used = 0
  local function line(name, side)
    used = used + 1
    local row = group.rows[used]
    if not row then row = { name = p.oneLine(p.text("GameFontHighlightSmall")), side = p.text("GameFontHighlightSmall", 42, "RIGHT") }; group.rows[used] = row end
    place(row.name, p, x + 4, y); row.name:SetWidth(side ~= "" and 86 or 128); row.name:SetText(name); row.name:Show()
    place(row.side, p, x + GROUP_WIDTH - 44, y); row.side:SetText(side); row.side:Show()
    y = y - step
  end
  local open = seats and seats > #list and seats - #list or 0
  local shown = #list
  if #list + (open > 0 and 1 or 0) > most then shown = math.max(0, most - 1) end
  for k = 1, shown do line((list[k].mine and "|cffffd100>|r " or "") .. M.nameText(list[k].name, list[k].class), list[k].late and (AMBER .. L("late") .. "|r") or "") end
  if shown < #list then line(GREY .. string.format(L("+%d more"), #list - shown) .. "|r", "")
  elseif open > 0 then line(GREY .. plural(open, "%d open spot", "%d open spots") .. "|r", "") end
  for k = used + 1, #group.rows do group.rows[k].name:Hide(); group.rows[k].side:Hide() end
  return y - 4
end

local function rowsOf(board, def)
  local count, seats = #board.columns[def.key], board.seats[def.seat]
  return count + (seats and seats > count and 1 or 0)
end

function M.refreshPanel()
  local p = signupPanel
  if not p or (p.IsVisible and p:IsVisible() == false) then return end
  -- The entry as it is now: a guildmate's click, a new list or this player's own answer may have changed it.
  if p.entry then
    local key = M.entryKey(p.entry)
    for _, entry in ipairs(M.events()) do if M.entryKey(entry) == key then p.entry = entry end end
  end
  local entry = p.entry
  local full = entry ~= nil and entry.raidId ~= nil
  local width = full and PANEL_WIDTH or SMALL_WIDTH
  local y = -14
  p.title:SetText(L(full and "Discord sign-ups" or "Guilded: sign up")); place(p.title, p, 16, y)
  for _, part in ipairs({ p.count, p.fresh, p.private, p.need, p.late }) do show(part, full) end
  -- The game's own event window shows the start only and no raid core: a line here for the hours when the raid has an end, and the core.
  local about = {}
  if full and entry.endsAt ~= nil then about[1] = M.whenText(entry) end
  if full and entry.core then about[#about + 1] = entry.core end
  local hours = #about > 0
  show(p.when, hours)
  if full then
    local board = M.board(entry)
    place(p.count, p, PANEL_WIDTH - 86, y); p.count:SetText(board.room and (board.total .. "/" .. board.room) or tostring(board.total))
    local down = 0
    if hours then place(p.when, p, 16, -32); p.when:SetText(table.concat(about, DOT)); down = 16 end
    place(p.fresh, p, 16, -32 - down); p.fresh:SetText(M.freshText(entry))
    place(p.private, p, PANEL_WIDTH - 110, -32 - down); p.private:SetText(entry.coreOnly and ("|cff9fb4ff" .. L("Core only") .. "|r") or "")
    local nobody = board.total == 0 and #board.wait == 0 and #board.maybe == 0
    place(p.need, p, 16, -48 - down)
    p.need:SetText(nobody and (AMBER .. L("Nobody has signed up yet. Be the first!") .. "|r") or M.needText(board) or M.classText(entry.counts))
    local tall = p.need.GetStringHeight and p.need:GetStringHeight()
    y = -52 - down - math.max(12, type(tall) == "number" and tall or 12)
    -- Two columns: the roles in order, cut where the longer one is shortest (tanks and healers beside the damage dealers, or melee with them
    -- in a 40-player raid).
    local cut, best = 2, nil
    for at = 1, 3 do
      local left, right = 0, 0
      for i, def in ipairs(M.COLUMNS) do local n = rowsOf(board, def) + 1.5; if i <= at then left = left + n else right = right + n end end
      if not best or math.max(left, right) < best then cut, best = at, math.max(left, right) end
    end
    local step = best > 18 and 13 or 15
    local top, lows = y, { y, y }
    local room = { PANEL_ROWS, PANEL_ROWS }
    for i, def in ipairs(M.COLUMNS) do
      local side = i <= cut and 1 or 2
      -- What the roles still to come in this column need stays free for them.
      local later = 0
      for k = i + 1, side == 1 and cut or #M.COLUMNS do later = later + math.min(3, rowsOf(board, M.COLUMNS[k])) + 1 end
      local most = math.max(1, room[side] - later)
      room[side] = room[side] - math.min(most, rowsOf(board, def)) - 1
      lows[side] = drawGroup(p.groups[i], def, board, side == 1 and PANEL_LEFT or PANEL_RIGHT, lows[side], step, most)
    end
    y = math.min(lows[1], lows[2], top) - 2
    local used = 0
    local function add(label, list, color)
      if #list == 0 then return end
      used = used + 1
      local names = {}
      for k = 1, math.min(2, #list) do names[k] = M.nameText(list[k].name, list[k].class) end
      place(p.extras[used], p, 16, y); p.extras[used]:SetText(color .. label .. " (" .. #list .. ")|r  " .. table.concat(names, ", ") .. (#list > 2 and (" +" .. (#list - 2)) or "")); p.extras[used]:Show()
      y = y - 15
    end
    add(L("Waitlist"), board.wait, CREAM); add(L("Maybe"), board.maybe, CREAM); add(L("Can't come"), board.out, CREAM); add(L("No answer yet"), board.silent, AMBER)
    for k = used + 1, #p.extras do p.extras[k]:Hide() end
    y = y - 6
  else
    for _, group in ipairs(p.groups) do
      group.back:Hide(); group.title:Hide(); group.count:Hide()
      for _, row in ipairs(group.rows) do row.name:Hide(); row.side:Hide() end
    end
    for _, extra in ipairs(p.extras) do extra:Hide() end
    y = -30
  end
  -- The answer: role, then coming, maybe or can't.
  local inner = width - 32
  place(p.role, p, 16, y); p.role:SetWidth(full and inner - 94 or inner)
  local role = L(PICK_TEXT[panelPick] or "DPS") .. (panelGuessed and (" (" .. L("guessed") .. ")") or "")
  p.role:SetText(L("Role") .. ": " .. role)
  local label = p.role.GetFontString and p.role:GetFontString()
  local long = label and label.GetStringWidth and label:GetStringWidth()
  if full and type(long) == "number" and long > inner - 94 - 12 then p.role:SetText(role) end
  if full then place(p.late, p, 16 + inner - 90, y); p.late:SetWidth(90); if p.late.SetEnabled then p.late:SetEnabled(entry.mine ~= nil) end; lit(p.late, entry.mine and entry.mine.late == true) end
  y = y - 26
  local each = math.floor((inner - 8) / 3)
  for i, b in ipairs({ p.yes, p.maybe, p.no }) do place(b, p, 16 + (i - 1) * (each + 4), y); b:SetWidth(each) end
  local wanted = entry and entry.wanted
  if entry and entry.calendarOnly then wanted = entry.answer and entry.answer.status end
  lit(p.yes, wanted == "ACCEPTED"); lit(p.maybe, wanted == "TENTATIVE"); lit(p.no, wanted == "DECLINED")
  y = y - 28
  p.hint:SetWidth(inner); place(p.hint, p, 16, y)
  p.hint:SetText((entry and (M.mineText(entry) .. "\n") or "") .. (panelGuessed and (L("Click the role to confirm or change it.") .. "\n") or "") .. linkLine())
  local tall = p.hint.GetStringHeight and p.hint:GetStringHeight()
  y = y - (type(tall) == "number" and tall or 36) - 4
  p.note:SetWidth(inner); place(p.note, p, 16, y)
  p.note:SetText((full and L("Your answer goes to the Discord raid too.") or L("No Discord raid for this event yet: your answer is kept for it.")) .. M.localStartLine(entry))
  tall = p.note.GetStringHeight and p.note:GetStringHeight()
  y = y - (type(tall) == "number" and tall or 24) - 6
  show(p.list, entry ~= nil)
  if entry then p.list:SetWidth(inner); place(p.list, p, 16, y); y = y - 26 end
  p:SetSize(width, -y + 10)
end
-- Everything that shows sign-ups, after a click here or a guildmate's answer.
function M.refreshAll()
  if M.refreshView then M.refreshView() end
  M.refreshPanel()
end

-- `editing`: the window of an event this player made, where Guilded's own choices (Calendar.lua) stand beside it already.
function M.showSignupPanel(window, editing)
  if not window or not active() then return end
  local entry = M.entryForOpenEvent()
  if editing and not (entry and entry.raidId) then
    if signupPanel then signupPanel:Hide() end
    return
  end
  buildSignupPanel(window)
  if not signupPanel then return end
  local choices = editing and _G.GuildedCalendarPanel
  signupPanel:SetParent(window)
  signupPanel:ClearAllPoints()
  if choices and choices.IsShown and choices:IsShown() then signupPanel:SetPoint("TOPLEFT", choices, "TOPRIGHT", 4, 0)
  else signupPanel:SetPoint("TOPLEFT", window, "TOPRIGHT", 4, -24) end
  signupPanel.entry = entry
  panelPick, panelGuessed = M.guessPick()
  -- Signed up already: the role they gave, so pressing an answer never changes it by surprise.
  local mine = entry and entry.mine
  if mine then
    if mine.role ~= "DPS" then panelPick, panelGuessed = mine.role, false
    elseif mine.kind then panelPick, panelGuessed = mine.kind == "R" and "RANGED" or "MELEE", false
    elseif panelPick ~= "RANGED" then panelPick = "MELEE" end
  end
  signupPanel:Show()
  M.refreshPanel()
end

-- The game's calendar loads on demand: hook its event windows when it arrives, the one guild events are answered in and the one their
-- maker sees (the same window makes a new event, where there is no list yet).
local hookFrame = CreateFrame("Frame")
hookFrame:RegisterEvent("ADDON_LOADED")
hookFrame:SetScript("OnEvent", function(_, _, name)
  if name ~= "Blizzard_Calendar" and name ~= "Blizzard_GroupCalendar" then return end
  if M.signupHooked then return end
  local window, own = _G.CalendarViewEventFrame, _G.CalendarCreateEventFrame
  if window and window.HookScript then
    M.signupHooked = true
    window:HookScript("OnShow", function(self) pcall(M.showSignupPanel, self) end)
  end
  if own and own.HookScript then
    own:HookScript("OnShow", function(self)
      if rawget(self, "mode") == "edit" then pcall(M.showSignupPanel, self, true)
      elseif signupPanel then signupPanel:Hide() end
    end)
  end
end)
