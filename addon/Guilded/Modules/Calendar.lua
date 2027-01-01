-- The guild calendar, both ways.
--
--   /guilded calendar check         does this game client's calendar work for addons? (read only)
--   /guilded calendar sync          read the guild's calendar events and who answered each one; the
--                                   companion sends them to Discord, where they fill in raid signups
--                                   (Discord stays the official list: an existing signup is never changed)
--   /guilded calendar list          the upcoming raids from Discord and whether they are in the game calendar
--   /guilded calendar create [n]    make an in-game guild event for the next (or nth) Discord raid
--
-- Creating an event needs a real click in some clients: the Calendar tab of the window has a button
-- for it. Everything here is guarded, so a client without the calendar API just says so.
local addonName, ns = ...
ns = ns or {}

local function L(text) return ns.L and ns.L(text) or text end

local DAYS_AHEAD = 14
local SYNC_DAYS_AHEAD = 30
local WAIT_SECONDS = 3

local waiting = false

local function has(name)
  return C_Calendar ~= nil and type(C_Calendar[name]) == "function"
end

-- Calendar day in `days` from `today` ({ year, month, monthDay }).
local function addDays(today, days)
  local t = time({ year = today.year, month = today.month, day = today.monthDay, hour = 12 }) + days * 86400
  local d = date("*t", t)
  return { year = d.year, month = d.month, monthDay = d.day }
end

local function scan()
  local result = {
    checkedAt = ns.now(),
    apiPresent = C_Calendar ~= nil,
    functions = {},
    canAddEvent = nil,
    eventsByType = {},
    guildEvents = {},
    errors = {}
  }
  for _, name in ipairs({ "OpenCalendar", "SetAbsMonth", "GetNumDayEvents", "GetDayEvent", "CanAddEvent",
    "CreateGuildSignUpEvent", "CreateGuildAnnouncementEvent", "OpenEvent", "GetEventInfo", "EventGetInvite", "GetNumInvites" }) do
    result.functions[name] = has(name)
  end
  if not result.apiPresent then return result end

  local ok, err = pcall(function()
    if has("CanAddEvent") then result.canAddEvent = C_Calendar.CanAddEvent() and true or false end
    local now = C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime and C_DateAndTime.GetCurrentCalendarTime()
    if not now then
      local d = date("*t")
      now = { year = d.year, month = d.month, monthDay = d.day }
    end
    if has("SetAbsMonth") then C_Calendar.SetAbsMonth(now.month, now.year) end
    for offset = 0, DAYS_AHEAD - 1 do
      local day = addDays(now, offset)
      local monthOffset = (day.year - now.year) * 12 + (day.month - now.month)
      local count = C_Calendar.GetNumDayEvents(monthOffset, day.monthDay) or 0
      for index = 1, count do
        local event = C_Calendar.GetDayEvent(monthOffset, day.monthDay, index)
        if event then
          local kind = tostring(event.calendarType or "UNKNOWN")
          result.eventsByType[kind] = (result.eventsByType[kind] or 0) + 1
          if kind == "GUILD_EVENT" or kind == "GUILD_ANNOUNCEMENT" then
            local start = event.startTime or {}
            table.insert(result.guildEvents, {
              title = tostring(event.title or "?"),
              kind = kind,
              date = string.format("%04d-%02d-%02d %02d:%02d", start.year or day.year, start.month or day.month,
                start.monthDay or day.monthDay, start.hour or 0, start.minute or 0),
              myStatus = event.inviteStatus
            })
          end
        end
      end
    end
  end)
  if not ok then table.insert(result.errors, tostring(err)) end
  return result
end

local function report(result)
  local db = ns.getDb and ns.getDb()
  if db then db.calendarCheck = result end
  if not result.apiPresent then
    ns.message(L("Calendar check: this client has NO calendar API for addons. Calendar sync isn't possible here."))
    return
  end
  local missing = {}
  for name, present in pairs(result.functions) do
    if not present then table.insert(missing, name) end
  end
  table.sort(missing)
  ns.message(L("Calendar check: calendar API found.") .. " " .. (#missing > 0 and string.format(L("Missing: %s"), table.concat(missing, ", ")) or L("All needed functions are present.")))
  ns.message(string.format(L("Can this character create events: %s"), L(result.canAddEvent == nil and "unknown" or (result.canAddEvent and "yes" or "no"))))
  local kinds = {}
  for kind, count in pairs(result.eventsByType) do table.insert(kinds, kind .. " " .. count) end
  table.sort(kinds)
  ns.message(string.format(L("Next %d days: %s."), DAYS_AHEAD, #kinds > 0 and table.concat(kinds, ", ") or L("no events at all")))
  if #result.guildEvents > 0 then
    for i = 1, math.min(8, #result.guildEvents) do
      local event = result.guildEvents[i]
      ns.message("  " .. string.format(L("Guild event: %s - %s"), event.date, event.title))
    end
  else
    ns.message(L("No guild events found. To test fully, have an officer create a test guild event in the calendar, then run this again."))
  end
  if #result.errors > 0 then ns.message(string.format(L("Errors: %s"), table.concat(result.errors, " | "))) end
  ns.message(L("Saved. Send a screenshot of these lines (or /guilded export) so we know what to build."))
end

-- The calendar loads asynchronously: ask for it, then scan once the game
-- says it's ready (or after a few seconds, whichever comes first).
local frame = CreateFrame("Frame")
frame:SetScript("OnEvent", function(self)
  if not waiting then return end
  waiting = false
  self:UnregisterEvent("CALENDAR_UPDATE_EVENT_LIST")
  local ok, err = pcall(function() report(scan()) end)
  if not ok then ns.message(string.format(L("Calendar check failed: %s"), tostring(err))) end
end)

local function check()
  if C_Calendar == nil then
    report(scan())
    return
  end
  waiting = true
  frame:RegisterEvent("CALENDAR_UPDATE_EVENT_LIST")
  ns.message(L("Checking the in-game calendar..."))
  pcall(function() if has("OpenCalendar") then C_Calendar.OpenCalendar() end end)
  if C_Timer and C_Timer.After then
    C_Timer.After(WAIT_SECONDS, function()
      if waiting then frame:GetScript("OnEvent")(frame) end
    end)
  end
end

-- ---------------------------------------------------------------------
-- Time: the calendar speaks server time, Discord speaks UTC
-- ---------------------------------------------------------------------

local calendar = {}
ns.calendar = calendar

-- A date and clock reading taken as UTC -> seconds since 1970 (date math in Util.lua).
local function utcEpoch(y, m, d, hour, minute, second)
  return ns.util.daysFromCivil(y, m, d) * 86400 + (hour or 0) * 3600 + (minute or 0) * 60 + (second or 0)
end
calendar.utcEpoch = utcEpoch

-- "2026-10-01T23:00:00.000Z" -> seconds since 1970 (UTC), or nil.
local function isoEpoch(text) return ns.util.isoEpoch(text) end
calendar.isoEpoch = isoEpoch

local function serverNow()
  if GetServerTime then return GetServerTime() end
  return time()
end

-- Seconds the server's clock is ahead of UTC (rounded to a quarter hour: no time zone is finer).
local function serverOffset()
  local clock
  pcall(function()
    if C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime then
      local now = C_DateAndTime.GetCurrentCalendarTime()
      if now and now.year then clock = utcEpoch(now.year, now.month, now.monthDay, now.hour, now.minute, 0) end
    end
  end)
  if not clock and GetGameTime then
    local hour, minute = GetGameTime()
    local utc = serverNow() % 86400
    local diff = (hour * 3600 + minute * 60) - utc
    clock = serverNow() + diff
  end
  if not clock then return 0 end
  local offset = clock - serverNow()
  return math.floor(offset / 900 + 0.5) * 900
end

-- { year, month, monthDay, hour, minute } (server clock) -> seconds since 1970 (UTC).
local function eventEpoch(start, offset)
  if type(start) ~= "table" or not start.year then return nil end
  return utcEpoch(start.year, start.month, start.monthDay, start.hour or 0, start.minute or 0, 0) - (offset or serverOffset())
end
calendar.eventEpoch = eventEpoch

-- seconds since 1970 (UTC) -> server clock fields.
local function serverClock(epoch, offset)
  local t = date("!*t", epoch + (offset or serverOffset()))
  return { year = t.year, month = t.month, monthDay = t.day, hour = t.hour, minute = t.min }
end
calendar.serverClock = serverClock

-- (14 Dec 2026) Calendar hours mean the Discord server's time zone (owner: "Read hours as server time zone"): officers type and
-- players read the hour as their own, not as realm time. { year, month, monthDay, hour, minute } -> "2026-12-15T19:00".
function calendar.wallText(start)
  if type(start) ~= "table" or not start.year then return nil end
  return string.format("%04d-%02d-%02dT%02d:%02d", start.year, start.month or 1, start.monthDay or 1, start.hour or 0, start.minute or 0)
end

-- "2026-12-15T19:00" -> the instant the calendar reports for that hour (what scans compare with), or nil.
function calendar.wallEpoch(text, offset)
  local y, m, d, h, mi = string.match(tostring(text or ""), "^(%d%d%d%d)%-(%d%d)%-(%d%d)T(%d%d):(%d%d)$")
  if not y then return nil end
  return eventEpoch({ year = tonumber(y), month = tonumber(m), monthDay = tonumber(d), hour = tonumber(h), minute = tonumber(mi) }, offset)
end

-- ---------------------------------------------------------------------
-- Reading the guild's events and who answered them
-- ---------------------------------------------------------------------

-- Enum.CalendarStatus: 0 invited, 1 available, 2 declined, 3 confirmed, 4 out, 5 standby,
-- 6 signed up, 7 not signed up, 8 tentative.
local ANSWER = { [1] = "ACCEPTED", [3] = "ACCEPTED", [6] = "ACCEPTED", [5] = "TENTATIVE", [8] = "TENTATIVE", [2] = "DECLINED", [4] = "DECLINED" }
calendar.ANSWER = ANSWER

-- Returns the answers, and this player's own answer in the game ("NONE" when invited without one, nil when not on the list).
-- WoW marks whoever made the event Confirmed by itself (owner, 8 Dec 2026: Confirmed in game, Absent on Discord). That is no
-- answer, so it is left out of the list sent to Discord; the creator answers on Discord or with the Signups buttons.
local CONFIRMED = 3
local function readInvites()
  local invites, mine, creator, creatorClass = {}, nil, nil, nil
  local count = 0
  local player = UnitName and UnitName("player")
  pcall(function()
    if has("GetNumInvites") then count = C_Calendar.GetNumInvites() or 0 end
  end)
  for i = 1, math.min(count, 100) do
    pcall(function()
      local first, _, _, classFile, status, modStatus, isMine = C_Calendar.EventGetInvite(i)
      local name, answer
      if type(first) == "table" then name, answer, modStatus, isMine, classFile = first.name, first.inviteStatus, first.modStatus, first.inviteIsMine, first.classFilename
      else name, answer = first, status end
      -- (11 Dec 2026) The class (e.g. WARRIOR): an answer from a character linked to nobody still shows its class and likely role.
      classFile = type(classFile) == "string" and classFile:match("^%u+$") and classFile or nil
      local mapped = ANSWER[tonumber(answer) or -1]
      if isMine == true or (type(name) == "string" and player and (name == player or name:match("^([^-]+)") == player)) then mine = mapped or "NONE" end
      -- The maker's automatic Confirmed is not an answer, but who made the event is kept: the bot makes them the open raid's leader.
      if modStatus == "CREATOR" and type(name) == "string" and name ~= "" then creator, creatorClass = ns.normalizeName and ns.normalizeName(name) or name, classFile end
      if mapped and tonumber(answer) == CONFIRMED and modStatus == "CREATOR" then mapped = nil end
      if type(name) == "string" and name ~= "" and mapped then
        table.insert(invites, { name = ns.normalizeName and ns.normalizeName(name) or name, status = mapped, class = classFile })
      end
    end)
  end
  return invites, mine, creator, creatorClass
end

-- Raids cancelled on Discord (GuildedCancelledRaids, written by the companion): an officer's scan removes their in-game
-- events by itself (owner, 10 Dec 2026: "make auto delete in next update if cancelled"). Where the game refuses the call
-- (ADDON_ACTION_BLOCKED), that is remembered for this client build and the officer gets one line per event to delete it by hand.
local removeAttempt, createAttempt, inviteAttempt = false, false, false
local blockFrame = CreateFrame("Frame")
blockFrame:RegisterEvent("ADDON_ACTION_BLOCKED")
blockFrame:RegisterEvent("ADDON_ACTION_FORBIDDEN")
blockFrame:SetScript("OnEvent", function(_, _, blockedAddon)
  if blockedAddon ~= addonName then return end
  if removeAttempt then removeAttempt = "refused" end
  if createAttempt then createAttempt = "refused" end
  if inviteAttempt then inviteAttempt = "refused" end
end)
-- Events of raids cancelled on Discord, waiting for the officer's next click (the game removes an event only during one).
local pendingRemovals = {}
local lastScanAt = nil

local function cancelledRaids()
  local set, any = {}, false
  if type(GuildedCancelledRaids) == "table" then
    for _, id in ipairs(GuildedCancelledRaids) do
      if type(id) == "string" and id ~= "" then set[id] = true; any = true end
    end
  end
  return any and set or nil
end

-- WoW Forever refuses addon deletes (10 Dec 2026 in game: ContextMenuEventCanEdit/CanRemove false even for the event's
-- creator, ContextMenuEventRemove and RemoveEvent do nothing; the game's own menu offers no Delete either), but an opened
-- event can be renamed. So a cancelled raid's event gets "CANCELLED - " in front of its title, on the officer's next click.
local function cancelledMark() return L("CANCELLED") end
-- In every language the addon speaks: another officer's client may have renamed it.
local function isMarked(title)
  title = tostring(title or "")
  for _, mark in ipairs({ "CANCELLED", "ANNUL\195\137", "ABGESAGT", "CANCELADA", cancelledMark() }) do
    if string.sub(title, 1, #mark) == mark then return true end
  end
  return false
end
calendar.isMarked = isMarked

-- (31 Dec 2026, owner: "when recruiting the raid shows up in everybodys calendar in game not only the cores") While an officer recruits
-- for a core's raid it is a raid of the whole guild (GuildedRaids) and gets a guild event like any other; the core's own invite-only event
-- stays beside it. When recruiting stops the raid is the core's again (GuildedCoreRaids). The game deletes nothing for an addon, so the
-- guild event loses its name and text, and whoever made it does that on their next click.
-- An officer's list can be older than what others did since: an event is closed, or made again after it was closed, only by a list
-- written after this addon first saw it that way. { [event] = { open = time, closed = time } }, and ["raid:" .. id] for one just made here.
local function seenEvents()
  local db = ns.getDb and ns.getDb() or {}
  db.calendarSeen = type(db.calendarSeen) == "table" and db.calendarSeen or {}
  return db.calendarSeen
end
local function listStamp() return type(GuildedStandings) == "table" and isoEpoch(GuildedStandings.updatedAt) or 0 end
local function noteSeen(found)
  local before, now = seenEvents(), {}
  for key, made in pairs(before) do
    if string.sub(tostring(key), 1, 5) == "raid:" and type(made) == "table" and serverNow() - (tonumber(made.open) or 0) < 86400 then now[key] = made end
  end
  for _, event in ipairs(found) do
    if event.botRaidId and not event.private then
      local ref, closed = tostring(event.ref), isMarked(event.title)
      local old = type(before[ref]) == "table" and before[ref] or {}
      local made = before["raid:" .. event.botRaidId]
      now[ref] = closed and { closed = old.closed or serverNow() } or { open = old.open or type(made) == "table" and made.open or serverNow() }
    end
  end
  local db = ns.getDb and ns.getDb()
  if db then db.calendarSeen = now end
end
-- Does this event, tagged with the raid's id, stand for the raid as it is now? A private raid has the core's own event, a guild raid a
-- guild event. A renamed one no longer counts once a newer list has the raid among the guild's.
local function standsFor(event, raid)
  if raid.gref and raid.gref == tostring(event.ref) then return true end
  if raid.coreOnly or event.private then return (raid.coreOnly == true) == (event.private == true) end
  if not isMarked(event.title) then return true end
  local seen = seenEvents()[tostring(event.ref)]
  return not (seen and seen.closed and listStamp() > seen.closed)
end
calendar.standsFor = standsFor
-- "CANCELLED - recruiting closed", at most the 30 letters the game keeps.
function calendar.closedTitle() return string.sub(cancelledMark() .. " - " .. L("recruiting closed"), 1, 30) end

local function removeCancelled(found)
  local cancelled = cancelledRaids() or {}
  pendingRemovals = {}
  if not (ns.isOfficer and ns.isOfficer()) then return end
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  local canMark = db.calendarMarkRefused ~= build and has("OpenEvent") and has("EventSetTitle") and has("UpdateEvent")
  db.calendarRemoveTold = type(db.calendarRemoveTold) == "table" and db.calendarRemoveTold or {}
  -- The cores' private raids as Discord gave them to this officer: { [raid] = the event it was made from, if any }.
  local private = {}
  for _, raid in ipairs(type(GuildedCoreRaids) == "table" and GuildedCoreRaids or {}) do
    if type(raid) == "table" and type(raid.id) == "string" and raid.id ~= "" then private[raid.id] = type(raid.gref) == "string" and raid.gref or "" end
  end
  for _, event in ipairs(found) do
    if event.botRaidId and cancelled[event.botRaidId] and not isMarked(event.title) then
      if canMark then
        table.insert(pendingRemovals, { ref = event.ref, title = event.title, raidId = event.botRaidId })
      elseif not db.calendarRemoveTold[event.ref] then
        db.calendarRemoveTold[event.ref] = true
        ns.message(string.format(L("%s was cancelled on Discord: delete its in-game event (right-click it in the calendar)."), event.title))
      end
    elseif event.botRaidId and private[event.botRaidId] and not event.private and not isMarked(event.title) and private[event.botRaidId] ~= tostring(event.ref) then
      local seen = seenEvents()[tostring(event.ref)]
      if seen and seen.open and listStamp() > seen.open then
        if canMark and calendar.canEdit(event.ref) then
          table.insert(pendingRemovals, { ref = event.ref, title = event.title, raidId = event.botRaidId, stopped = true })
        elseif not db.calendarRemoveTold[event.ref] then
          db.calendarRemoveTold[event.ref] = true
          ns.message(string.format(L("Recruiting for %s stopped, but the whole guild still sees its event. Guilded clears it when %s is online, or delete it in the calendar."), event.title, event.creator or L("whoever made it")))
        end
      end
    end
  end
end

-- (13 Dec 2026, owner: "why doesn't Vaquero show up in the game calendar as a sign-up") Guild events this player can edit,
-- from the last scan: who is already on each one's list (any status), so a Discord sign-up is invited only once.
local editable = {}
function calendar.canEdit(ref) return editable[ref] ~= nil end
local function listedNames()
  local names, count = {}, 0
  pcall(function() count = has("GetNumInvites") and C_Calendar.GetNumInvites() or 0 end)
  for i = 1, math.min(count, 100) do
    pcall(function()
      local first, _, _, _, status = C_Calendar.EventGetInvite(i)
      local name = type(first) == "table" and first.name or first
      if type(first) == "table" then status = first.inviteStatus end
      if type(name) == "string" and name ~= "" then
        names[string.lower(name:match("^([^%-]+)") or name)] = { index = i, status = tonumber(status) }
      end
    end)
  end
  return names
end
calendar.listedNames = listedNames
-- (31 Dec 2026, owner in game: "i keep getting this popup") A guild sign-up event, the kind Guilded makes for every raid but a private core's, takes no
-- invites: its members sign themselves up, and the game answers each EventInvite with a "Members are automatically invited to
-- sign up for this event." window. So names are invited only to an open event the game itself reports as an invite event.
local NORMAL_INVITE_TYPE = 0 -- Enum.CalendarInviteType.Normal (1 = Signup)
local function takesInvites()
  local ok, info = pcall(function() return has("GetEventInfo") and C_Calendar.GetEventInfo() end)
  return ok and type(info) == "table" and tonumber(info.inviteType) == NORMAL_INVITE_TYPE
end
function calendar.noteEditable(event)
  local can = has("EventCanEdit") and select(2, pcall(C_Calendar.EventCanEdit))
  if can == true then
    editable[event.ref] = { title = event.title, startsAt = event.startsAt, raidId = event.botRaidId, names = listedNames(), invites = takesInvites(), private = event.personal }
  end
end
-- The game's own calendar error window after an invite, whatever the reason: no more invites to that event this session.
local invitesStopped, lastInvite = {}, nil
local errorFrame = CreateFrame("Frame")
for _, name in ipairs({ "CALENDAR_UPDATE_ERROR", "CALENDAR_UPDATE_ERROR_WITH_COUNT", "CALENDAR_UPDATE_ERROR_WITH_PLAYER_NAME" }) do
  pcall(errorFrame.RegisterEvent, errorFrame, name)
end
errorFrame:SetScript("OnEvent", function()
  if lastInvite and serverNow() - lastInvite.at <= 10 then invitesStopped[lastInvite.ref] = true end
end)

local scanning = false
local replying = false -- calendar.reply has an event open: no scan or click work until it is done
local openFrame = CreateFrame("Frame")
local onOpened

openFrame:SetScript("OnEvent", function(_, eventName)
  if eventName ~= "CALENDAR_OPEN_EVENT" and eventName ~= "CALENDAR_UPDATE_INVITE_LIST" then return end
  if onOpened then onOpened(eventName) end
end)

-- Opens each guild event in turn (the calendar loads an event asynchronously), reads who
-- answered, and saves the list. `done(events)` is called when finished.
-- Enum.CalendarEventType (Raid 0, Dungeon 1, PvP 2, Meeting 3, Other 4, Heroic 5): the bot makes Discord raids for RAID only.
local EVENT_KINDS = { [0] = "RAID", [1] = "DUNGEON", [2] = "PVP", [3] = "MEETING", [4] = "OTHER", [5] = "DUNGEON" }

-- The event's maker, description (without Guilded's own raid tag) and the raid chosen in the event window, read from the
-- open event (C_Calendar.GetEventInfo). Every field is guarded: a client without one just leaves it out.
function calendar.readDetails(event, info)
  local creator = type(info.creator) == "string" and info.creator or nil
  if creator and creator ~= "" then event.creator = creator:match("^([^%-]+)") or creator end
  local text = tostring(info.description or ""):gsub("%[Guilded raid:[%w_-]+%]", ""):gsub("^%s+", ""):gsub("%s+$", "")
  if text ~= "" then event.description = string.sub(text, 1, 500) end
  local kind = EVENT_KINDS[tonumber(info.eventType) or -1]
  if kind then event.kind = kind end
  if kind == "RAID" and has("EventGetTextures") and tonumber(info.textureIndex) then
    local ok, textures = pcall(C_Calendar.EventGetTextures, info.eventType)
    local texture = ok and type(textures) == "table" and textures[tonumber(info.textureIndex)] or nil
    local name = type(texture) == "table" and texture.title or nil
    if type(name) == "string" and name ~= "" then event.instance = string.sub(name, 1, 80) end
  end
end

-- The core raids this player may see now, and the ones whose event this player's addon made (kept so a cancelled one is still found).
local function coreEvents()
  local db = ns.getDb and ns.getDb()
  if not db then return {} end
  db.calendarCoreEvents = type(db.calendarCoreEvents) == "table" and db.calendarCoreEvents or {}
  for id, made in pairs(db.calendarCoreEvents) do
    if type(made) ~= "table" or (tonumber(made.at) or 0) < serverNow() - 30 * 86400 then db.calendarCoreEvents[id] = nil end
  end
  return db.calendarCoreEvents
end
local function isCoreRaid(id)
  if coreEvents()[id] then return true end
  for _, raid in ipairs(calendar.coreRaids()) do if raid.id == id then return true end end
  return false
end
-- A player event is opened only when its title is a core raid's: other people's private invitations are never read.
local function maybeCoreEvent(event)
  local title = string.lower(tostring(event.title or ""))
  -- "CANCELLED - Molten Core" is still Molten Core's (a longer title is cut there, so its start is enough).
  if isMarked(event.title) then
    local rest = title:match("^%S+ %- (.+)$") or ""
    for _, made in pairs(coreEvents()) do if type(made) == "table" and rest ~= "" and string.sub(string.lower(tostring(made.title or "")), 1, #rest) == rest then return true end end
  end
  for _, raid in ipairs(calendar.coreRaids()) do if string.lower(string.sub(raid.title, 1, 30)) == title then return true end end
  for _, made in pairs(coreEvents()) do if type(made) == "table" and string.lower(tostring(made.title or "")) == title then return true end end
  return false
end

local function scanEvents(done)
  if scanning or replying then return end
  if not (C_Calendar and has("GetNumDayEvents") and has("GetDayEvent")) then
    done(nil, "This game client has no calendar for addons.")
    return
  end
  scanning = true
  local found = {}
  editable = {}
  local ok, err = pcall(function()
    if has("OpenCalendar") then C_Calendar.OpenCalendar() end
    local now = C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime and C_DateAndTime.GetCurrentCalendarTime()
    if not now then
      local d = date("*t")
      now = { year = d.year, month = d.month, monthDay = d.day }
    end
    if has("SetAbsMonth") then C_Calendar.SetAbsMonth(now.month, now.year) end
    local offset = serverOffset()
    for dayOffset = 0, SYNC_DAYS_AHEAD - 1 do
      local day = addDays(now, dayOffset)
      local monthOffset = (day.year - now.year) * 12 + (day.month - now.month)
      for index = 1, (C_Calendar.GetNumDayEvents(monthOffset, day.monthDay) or 0) do
        local event = C_Calendar.GetDayEvent(monthOffset, day.monthDay, index)
        local kind = event and tostring(event.calendarType)
        if kind == "GUILD_EVENT" or (kind == "PLAYER" and maybeCoreEvent(event, offset)) then
          local at = eventEpoch(event.startTime or { year = day.year, month = day.month, monthDay = day.monthDay }, offset)
          if at then
            table.insert(found, {
              ref = tostring(event.eventID or (tostring(event.title) .. "|" .. at)),
              title = tostring(event.title or "?"), startsAt = at, invites = {},
              -- (14 Dec 2026) The hour the calendar shows: the bot reads it in the Discord server's time zone, not realm time.
              wall = calendar.wallText(event.startTime),
              -- (11 Dec 2026) The event type the officer picked: the bot makes a Discord raid only for a raid.
              kind = EVENT_KINDS[tonumber(event.eventType) or -1],
              personal = kind == "PLAYER" or nil,
              monthOffset = monthOffset, day = day.monthDay, index = index
            })
          end
        end
      end
    end
  end)
  if not ok then
    scanning = false
    done(nil, tostring(err))
    return
  end

  local position = 0
  local function finishAll()
    scanning = false
    onOpened = nil
    pcall(function() openFrame:UnregisterEvent("CALENDAR_OPEN_EVENT") end)
    pcall(function() openFrame:UnregisterEvent("CALENDAR_UPDATE_INVITE_LIST") end)
    -- A player's own event is kept only when it is a core raid's (its Guilded tag says so): nothing else of theirs is saved or sent.
    for i = #found, 1, -1 do
      if found[i].personal then
        if not (found[i].botRaidId and isCoreRaid(found[i].botRaidId)) then editable[found[i].ref] = nil; table.remove(found, i)
        else found[i].personal, found[i].private = nil, true end
      end
    end
    pcall(noteSeen, found)
    pcall(removeCancelled, found)
    lastScanAt = serverNow()
    for _, event in ipairs(found) do
      event.monthOffset, event.day, event.index = nil, nil, nil
    end
    local db = ns.getDb and ns.getDb()
    if db then db.calendarEvents = { scannedAt = ns.now and ns.now() or nil, events = found } end
    done(found)
  end

  local function nextEvent()
    position = position + 1
    local event = found[position]
    if not event then finishAll() return end
    if not (has("OpenEvent") and has("EventGetInvite")) then nextEvent() return end
    local answered, opened = false, false
    onOpened = function(eventName)
      if answered then return end
      -- The answers can arrive just after the event opens (owner, 9 Dec 2026: answers given in game were missing on
      -- Discord): wait for the invite list, or one more second, before reading it.
      if eventName == "CALENDAR_OPEN_EVENT" and not opened and C_Timer and C_Timer.After then
        opened = true
        C_Timer.After(1, function() if not answered and onOpened then onOpened("WAITED") end end)
        return
      end
      answered = true
      if has("GetEventInfo") then
        local okInfo, info = pcall(C_Calendar.GetEventInfo)
        if okInfo and type(info) == "table" then
          event.botRaidId = tostring(info.description or ""):match("%[Guilded raid:([%w_-]+)%]")
          -- (11 Dec 2026) For the Discord raid the bot makes from an event with no raid: who made it, its description (the
          -- Core / Loot / Lead line of Guilded's panel is in it), the raid picked in the event window and the event type.
          pcall(calendar.readDetails, event, info)
        end
      end
      local creator, creatorClass
      event.invites, event.me, creator, creatorClass = readInvites()
      -- (13 Dec 2026) Can this player edit the event (its maker or a moderator)? Then Discord sign-ups can be invited to it.
      pcall(calendar.noteEditable, event)
      if creator and not event.creator then event.creator = creator end
      if creatorClass and event.creator == creator then event.creatorClass = creatorClass end
      pcall(function() if has("CloseEvent") then C_Calendar.CloseEvent() end end)
      nextEvent()
    end
    pcall(function() openFrame:RegisterEvent("CALENDAR_OPEN_EVENT") end)
    pcall(function() openFrame:RegisterEvent("CALENDAR_UPDATE_INVITE_LIST") end)
    local openOk = pcall(C_Calendar.OpenEvent, event.monthOffset, event.day, event.index)
    if not openOk then answered = true; nextEvent() return end
    -- If the game never says the event opened, read what is there and move on.
    if C_Timer and C_Timer.After then C_Timer.After(3, function() if not answered and onOpened then onOpened() end end)
    elseif onOpened then onOpened() end
  end
  nextEvent()
end
calendar.scanEvents = scanEvents

-- Answers one guild event in the game's own calendar, like the buttons in its window (9.0, the
-- Signups page, and since 13 Dec 2026 the automatic read: answering needs no click, unlike adding an event). Where the API is
-- missing or refuses, nothing happens and done(false) says so; the Guilded answer is kept either way.
local REPLY_CALLS = { ACCEPTED = { "EventAvailable", "EventSignUp" }, TENTATIVE = { "EventTentative" }, DECLINED = { "EventDecline" } }
local SIGNUP_INVITE_TYPE = 1 -- Enum.CalendarInviteType.Signup: a guild sign-up event, answered with Sign Up, not Accept
function calendar.reply(ref, answer, done)
  done = done or function() end
  local calls = REPLY_CALLS[answer]
  if not calls or scanning or replying or not (C_Calendar and has("GetNumDayEvents") and has("GetDayEvent") and has("OpenEvent")) then done(false) return end
  local target
  pcall(function()
    local now = C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime and C_DateAndTime.GetCurrentCalendarTime()
    if not now then local d = date("*t"); now = { year = d.year, month = d.month, monthDay = d.day } end
    if has("SetAbsMonth") then C_Calendar.SetAbsMonth(now.month, now.year) end
    for dayOffset = 0, SYNC_DAYS_AHEAD - 1 do
      local day = addDays(now, dayOffset)
      local monthOffset = (day.year - now.year) * 12 + (day.month - now.month)
      for index = 1, (C_Calendar.GetNumDayEvents(monthOffset, day.monthDay) or 0) do
        local event = C_Calendar.GetDayEvent(monthOffset, day.monthDay, index)
        if event and (event.calendarType == "GUILD_EVENT" or event.calendarType == "PLAYER") and tostring(event.eventID) == tostring(ref) then
          target = { monthOffset, day.monthDay, index }
          return
        end
      end
    end
  end)
  if not target then done(false) return end
  local finished = false
  replying = true
  local function act()
    if finished then return end
    finished = true
    replying = false
    onOpened = nil
    pcall(function() openFrame:UnregisterEvent("CALENDAR_OPEN_EVENT") end)
    local ok = false
    -- A guild sign-up event, or not on the event's list yet (made by someone else): the game's own Sign Up button, not Accept.
    local info = has("GetEventInfo") and select(2, pcall(C_Calendar.GetEventInfo)) or nil
    local signUpEvent = type(info) == "table" and tonumber(info.inviteType) == SIGNUP_INVITE_TYPE
    if answer == "ACCEPTED" and (signUpEvent or select(2, readInvites()) == nil) and has("EventSignUp") then ok = pcall(C_Calendar.EventSignUp) end
    for _, name in ipairs(calls) do
      if not ok and has(name) then ok = pcall(C_Calendar[name]) end
    end
    pcall(function() if has("CloseEvent") then C_Calendar.CloseEvent() end end)
    done(ok)
  end
  onOpened = act
  pcall(function() openFrame:RegisterEvent("CALENDAR_OPEN_EVENT") end)
  if not pcall(C_Calendar.OpenEvent, target[1], target[2], target[3]) then finished = true; replying = false; onOpened = nil; done(false) return end
  if C_Timer and C_Timer.After then C_Timer.After(2, function() if not finished then act() end end) end
end

-- `auto`: the background scan, which says nothing in chat.
local function syncEvents(silent, auto)
  scanEvents(function(events, problem)
    if not events then
      if not silent then ns.message(L("Calendar sync: ") .. tostring(problem)) end
      return
    end
    local answers = 0
    for _, event in ipairs(events) do answers = answers + #event.invites end
    if not auto and (not silent or #events > 0) then
      ns.message(string.format(L("Calendar: %d guild event(s) with %d answer(s) read. The companion sends them to Discord."), #events, answers))
    end
    if ns.onCalendarChange then pcall(ns.onCalendarChange) end
    -- The player's own in-game answers follow their Guilded answer (Discord, the phone or the Signups page). Since 13 Dec 2026
    -- also after the quiet automatic read: answering an event (EventSignUp, EventTentative...) needs no click, unlike adding one.
    if (not silent or auto) and ns.raidSignup and ns.raidSignup.alignCalendar then pcall(ns.raidSignup.alignCalendar) end
  end)
end
calendar.sync = syncEvents

-- ---------------------------------------------------------------------
-- Discord raids -> the in-game calendar
-- ---------------------------------------------------------------------

-- A planned end counts only after the start and within a day of it.
function calendar.endEpoch(text, at)
  local ends = isoEpoch(text)
  return ends and at and ends > at and ends - at <= 86400 and ends or nil
end

local function readRaids(list, coreOnly)
  local out = {}
  if type(list) ~= "table" or (ns.hasLeftGuild and ns.hasLeftGuild()) then return out end
  for _, raid in ipairs(list) do
    local at = type(raid) == "table" and isoEpoch(raid.at)
    if at and at >= serverNow() then local core = type(raid.core) == "string" and raid.core ~= "" and raid.core or nil
      local note = type(raid.note) == "string" and raid.note ~= "" and raid.note or nil
      -- Open raids (December 2026): open, the loot method code and the leader's character name (nil when nobody leads yet).
      local lead = type(raid.lead) == "string" and raid.lead ~= "" and raid.lead or nil
      table.insert(out, { id = tostring(raid.id or ""), title = tostring(raid.title or "Raid"), at = at, core = core, note = note,
        -- (14 Dec 2026) Where the raid goes in the calendar: its hour in the server's time zone (wall, from the bot), read as a
        -- calendar hour. An older companion sends no wall: the real instant, as before.
        cal = calendar.wallEpoch(raid.wall) or at,
        -- (31 Dec 2026) When it is planned to end, if somebody said so. The game's calendar only takes a start.
        endsAt = calendar.endEpoch(raid.endAt, at),
        -- (11 Dec 2026) The bot made this raid from an in-game event: that event's id, so it is never made in game a second time.
        gref = type(raid.gref) == "string" and raid.gref ~= "" and raid.gref or nil,
        signups = type(raid.signups) == "table" and raid.signups or nil,
        open = raid.open == true or nil, loot = type(raid.loot) == "string" and raid.loot or nil, lead = lead,
        -- Who said "can't come" on Discord (names; 8 Dec 2026, missing from an older companion).
        out = type(raid.out) == "table" and raid.out or nil,
        -- (31 Dec 2026) The seats of each role ({ t, h, d, m, r }, only those an officer set) and, on a core's own raid, who gave no answer yet.
        seats = type(raid.seats) == "table" and raid.seats or nil, silent = coreOnly and type(raid.silent) == "table" and raid.silent or nil,
        -- The core's players by name: with the sign-ups, the only ones this raid may ever be told to in game (SignupSync.lua).
        crew = coreOnly and type(raid.crew) == "table" and raid.crew or nil,
        coreOnly = coreOnly, make = coreOnly and raid.make == true or nil, invite = coreOnly and type(raid.invite) == "table" and raid.invite or nil }) end
  end
  table.sort(out, function(a, b) return a.at < b.at end)
  return out
end

-- The upcoming raids the bot wrote next to the standings (GuildedRaids): the whole guild may see these.
function calendar.discordRaids() return readRaids(GuildedRaids) end

-- (27 Dec 2026, owner: "make sure they dont also sync to everyones calendar in game but only to those that are supposed to see")
-- Raids of this player's own raid cores that no officer recruits for (GuildedCoreRaids). Never a guild event, never passed on to
-- guildmates. The addon of whoever made the raid (`make`) adds one event only the invited players see, then invites the core.
-- A core player whose PC runs no companion has the list a core mate handed over in whispers (SignupSync.lua); it makes no event.
function calendar.coreRaids()
  if type(GuildedCoreRaids) == "table" then return readRaids(GuildedCoreRaids, true) end
  local handed, stamp = nil, nil
  if ns.signupSync and ns.signupSync.handed then handed, stamp = ns.signupSync.handed() end
  local out = readRaids(handed, true)
  for _, raid in ipairs(out) do raid.make, raid.invite, raid.stamp = nil, nil, stamp and isoEpoch(stamp) or nil end
  return out
end
function calendar.allRaids()
  local out = calendar.discordRaids()
  for _, raid in ipairs(calendar.coreRaids()) do out[#out + 1] = raid end
  table.sort(out, function(a, b) return a.at < b.at end)
  return out
end

-- Is there already a guild event at (about) this time with this title, from the last scan?
local pendingCreates = {}
local function alreadyInGame(raid)
  local db = ns.getDb and ns.getDb()
  local scan = db and db.calendarEvents
  local linked = {}
  for _, event in ipairs(scan and scan.events or {}) do
    if raid.gref and tostring(event.ref) == raid.gref then return true end
    if event.botRaidId then
      linked[tostring(event.ref)] = event
      if raid.id ~= "" and event.botRaidId == raid.id and standsFor(event, raid) then return true end
    end
  end
  -- Read the actual day, including announcements, instead of relying on a six-hour-old scan.
  if has("GetNumDayEvents") and has("GetDayEvent") then
    local clock = serverClock(raid.cal or raid.at)
    local now = serverClock(serverNow())
    if has("SetAbsMonth") then C_Calendar.SetAbsMonth(now.month, now.year) end
    local offset = (clock.year - now.year) * 12 + clock.month - now.month
    for i = 1, (C_Calendar.GetNumDayEvents(offset, clock.monthDay) or 0) do
      local event = C_Calendar.GetDayEvent(offset, clock.monthDay, i)
      if event and (event.calendarType == "GUILD_EVENT" or event.calendarType == "GUILD_ANNOUNCEMENT") then
        local at = eventEpoch(event.startTime or {}, serverOffset())
        local identity = linked[tostring(event.eventID)]
        if raid.gref and tostring(event.eventID) == raid.gref then return true end
        if identity then
          if identity.botRaidId == raid.id and standsFor(identity, raid) then return true end
        elseif at and math.abs(at - (raid.cal or raid.at)) <= 30 * 60 and string.lower(event.title or "") == string.lower(raid.title) then return true end
      end
    end
  end
  for _, event in ipairs(scan and scan.events or {}) do
    if not event.botRaidId and math.abs(event.startsAt - (raid.cal or raid.at)) <= 30 * 60 and string.lower(event.title) == string.lower(raid.title) then return true end
  end
  return false
end
calendar.alreadyInGame = alreadyInGame

-- The event's description starts with the Discord time on the clock of the PC that made it, with its UTC offset, and the hour
-- the calendar shows (since 14 Dec 2026 the server's time zone hour, not realm time: calendar.wallText). cal: that calendar instant.
function calendar.timeLine(epoch, cal)
  local here, utc = date("*t", epoch), date("!*t", epoch)
  local offset = utcEpoch(here.year, here.month, here.day, here.hour, here.min, 0) - utcEpoch(utc.year, utc.month, utc.day, utc.hour, utc.min, 0)
  local hours = math.floor(math.abs(offset) / 3600)
  local minutes = math.floor(math.abs(offset) % 3600 / 60)
  local zone = "UTC" .. (offset < 0 and "-" or "+") .. hours .. (minutes > 0 and string.format(":%02d", minutes) or "")
  local shown = serverClock(cal or epoch)
  return string.format(L("Starts %s (%s, as on Discord). In the calendar: %s."), date("%H:%M", epoch), zone,
    string.format("%02d:%02d", shown.hour, shown.minute))
end

-- Makes the in-game guild event. Returns true, or false and the reason.
function calendar.createEvent(raid)
  if not raid then return false, L("No upcoming Discord raid to create.") end
  if scanning then return false, "Calendar scan in progress; try again when it finishes." end
  if InCombatLockdown and InCombatLockdown() then return false, "Sync calendar events outside combat." end
  if not (C_Calendar and has(raid.coreOnly and "CreatePlayerEvent" or "CreateGuildSignUpEvent") and has("EventSetTitle") and has("EventSetDate")
    and has("EventSetTime") and has("AddEvent")) then
    return false, L("This game client cannot create calendar events for addons.")
  end
  if raid.at < serverNow() - 3600 then return false, L("That raid is in the past.") end
  if raid.coreOnly and coreEvents()[raid.id] or alreadyInGame(raid) then return false, L("That raid is already in the game calendar.") end
  local ref = raid.id ~= "" and raid.id or (raid.title .. "|" .. raid.at)
  if pendingCreates[ref] and serverNow() - pendingCreates[ref] < 30 then return false, "Waiting for the calendar to confirm this event. Try again shortly." end
  if has("CanAddEvent") and not C_Calendar.CanAddEvent() then return false, "This character cannot add calendar events right now." end
  local ok, err = pcall(function()
    if has("OpenCalendar") then C_Calendar.OpenCalendar() end
    local clock = serverClock(raid.cal or raid.at)
    -- A core raid's event is a player event: only the players invited to it see it, never the guild.
    if raid.coreOnly then C_Calendar.CreatePlayerEvent() else C_Calendar.CreateGuildSignUpEvent() end
    C_Calendar.EventSetTitle(string.sub(raid.title, 1, 30))
    if has("EventSetDescription") then
      local description = raid.note or ("Guilded raid" .. (raid.core and (" - " .. raid.core) or ""))
      -- plain: a night planned in game (LeaderSetup.lua), with no Discord hour to explain.
      if not raid.plain then description = calendar.timeLine(raid.at, raid.cal) .. "\n" .. description end
      if raid.id ~= "" and raid.id:match("^[%w_-]+$") and not raid.id:match("^discord:") then
        description = "[Guilded raid:" .. raid.id .. "]\n" .. description
      end
      C_Calendar.EventSetDescription(description)
    end
    C_Calendar.EventSetDate(clock.month, clock.monthDay, clock.year)
    C_Calendar.EventSetTime(clock.hour, clock.minute)
    if raid.eventType and has("EventSetType") then C_Calendar.EventSetType(raid.eventType) end
    C_Calendar.AddEvent()
  end)
  if not ok then return false, tostring(err) end
  pendingCreates[ref] = serverNow()
  if not raid.coreOnly and raid.id ~= "" and createAttempt ~= "refused" then seenEvents()["raid:" .. raid.id] = { open = serverNow() } end
  if raid.coreOnly and createAttempt ~= "refused" then coreEvents()[raid.id] = { title = string.sub(raid.title, 1, 30), at = raid.at } end
  return true
end

-- One event per real click: AddEvent is a hardware-event restricted API.
function calendar.createMissing()
  for _, raid in ipairs(calendar.discordRaids()) do
    if not alreadyInGame(raid) then
      local ok, problem = calendar.createEvent(raid)
      ns.message(ok and ("Calendar event submitted: " .. raid.title .. ". Click again for the next missing event.") or (L("Could not create the event: ") .. tostring(problem)))
      if ns.onCalendarChange then pcall(ns.onCalendarChange) end
      return ok
    end
  end
  ns.message(L("All upcoming Discord events are already in the guild calendar (or none are available)."))
  return false
end

function calendar.createNext(n)
  local raids = calendar.discordRaids()
  local ok, problem = calendar.createEvent(raids[tonumber(n) or 1])
  if ok then
    ns.message(L("Created the in-game event. Members answer it in the calendar; run /guilded calendar sync later to send the answers to Discord."))
  else
    ns.message(L("Could not create the event: ") .. tostring(problem))
  end
  return ok
end

function calendar.statusText()
  local db = ns.getDb and ns.getDb()
  local scan = db and db.calendarEvents
  local lines = {}
  if not (C_Calendar and has("GetNumDayEvents")) then
    table.insert(lines, L("This game client has no calendar for addons."))
  elseif scan then
    local answers = 0
    for _, event in ipairs(scan.events or {}) do answers = answers + #event.invites end
    table.insert(lines, string.format(L("Last scan: %d guild event(s), %d answer(s) (%s)."), #(scan.events or {}), answers,
      (ns.util and ns.util.whenText and ns.util.whenText(scan.scannedAt)) or tostring(scan.scannedAt or "?")))
  else
    table.insert(lines, L("The calendar has not been read yet: press Scan."))
  end
  local raids = calendar.discordRaids()
  if #raids == 0 then
    table.insert(lines, L("No upcoming Discord raids known (the companion sends them with the standings)."))
  else
    table.insert(lines, L("Upcoming Discord raids:"))
    for i = 1, math.min(6, #raids) do
      local raid = raids[i]
      table.insert(lines, string.format("%d. %s - %s%s", i, raid.title,
        ns.util and ns.util.dayText and ns.util.dayText(raid.at) or date("%Y-%m-%d %H:%M", raid.at),
        alreadyInGame(raid) and (" (" .. L("in the calendar") .. ")") or ""))
    end
  end
  return table.concat(lines, "\n")
end

-- Read the calendar by itself, quietly (owner, 9 Dec 2026: "make the calendar sync automatically instead of an officer
-- needing to go into a panel"). Every player whose game data reaches Discord (an officer, or a member with the companion)
-- reads it a minute after login, when the game says guild events changed, and every 15 minutes; never in combat or while
-- the game's own calendar window is open (opening events there would change its selection). The answers reach Discord
-- with the next save of the game's files (a /reload or logout), like every other Guilded record.
local AUTO_GAP = 5 * 60
local AUTO_EVERY = 15 * 60
local function autoAllowed()
  if ns.moduleActive and not ns.moduleActive("calendar") then return false end
  local officer = ns.isOfficer and ns.isOfficer()
  local sends = ns.sendsToDiscord and ns.sendsToDiscord()
  if not (officer or sends) then return false end
  if InCombatLockdown and InCombatLockdown() then return false end
  if CalendarFrame and CalendarFrame.IsShown and CalendarFrame:IsShown() then return false end
  return true
end
local function autoScan(gap)
  if scanning or not autoAllowed() then return end
  local db = ns.getDb and ns.getDb()
  local last = db and tonumber(db.calendarAutoAt)
  if last and serverNow() - last < gap then return end
  if db then db.calendarAutoAt = serverNow() end
  pcall(syncEvents, true, true)
end
calendar.autoScan = autoScan
-- After this addon changed an event it is read again as soon as the gap allows: the core is invited to its event minutes after it is made,
-- not half an hour.
local AFTER_CHANGE = AUTO_GAP + 5

local autoFrame = CreateFrame("Frame")
autoFrame:RegisterEvent("PLAYER_LOGIN")
autoFrame:RegisterEvent("CALENDAR_UPDATE_GUILD_EVENTS")
autoFrame:RegisterEvent("CALENDAR_UPDATE_EVENT_LIST")
local ticking = false
autoFrame:SetScript("OnEvent", function(_, event)
  if not (C_Timer and C_Timer.After) then return end
  if event == "PLAYER_LOGIN" then
    C_Timer.After(60, function() autoScan(AUTO_GAP) end)
    -- A /reload soon after the last read: nothing is added or closed before the first read, so it does not wait for the quarter-hour one.
    C_Timer.After(60 + AFTER_CHANGE, function() if not lastScanAt then autoScan(AUTO_GAP) end end)
    if not ticking and C_Timer.NewTicker then
      ticking = true
      C_Timer.NewTicker(AUTO_EVERY, function() autoScan(AUTO_EVERY - 30) end)
    end
  elseif (event == "CALENDAR_UPDATE_GUILD_EVENTS" or event == "CALENDAR_UPDATE_EVENT_LIST") and not scanning then
    -- A guild event was added, changed or answered: read it soon (at most every 5 minutes).
    C_Timer.After(5, function() autoScan(AUTO_GAP) end)
  end
end)

-- Both ways without a command (owner, 10 Dec 2026: "make calendar sync automatic"). The game lets an addon add or remove
-- a calendar event only during a real click or key press, so an officer's addon does the waiting work on the officer's
-- next click in the game world or key press: one Discord raid of the next two weeks added to the guild calendar, or one event of a raid
-- cancelled on Discord removed, per click. Only once the calendar was read in this session (so a raid is never added
-- twice), never in combat or with the calendar window open, and not again on a client build where the game refused it.
-- /guilded calendar auto off turns it off for this player.
local AUTO_CREATE_AHEAD = 14 * 86400
local SCAN_FRESH = 20 * 60
local CLICK_GAP = 10
local lastClickWork = 0
local markOpening = nil

local function findEventLive(ref)
  local target
  pcall(function()
    local now = C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime and C_DateAndTime.GetCurrentCalendarTime()
    if not now then local d = date("*t"); now = { year = d.year, month = d.month, monthDay = d.day } end
    if has("SetAbsMonth") then C_Calendar.SetAbsMonth(now.month, now.year) end
    for dayOffset = 0, SYNC_DAYS_AHEAD - 1 do
      local day = addDays(now, dayOffset)
      local monthOffset = (day.year - now.year) * 12 + (day.month - now.month)
      for index = 1, (C_Calendar.GetNumDayEvents(monthOffset, day.monthDay) or 0) do
        local event = C_Calendar.GetDayEvent(monthOffset, day.monthDay, index)
        if event and tostring(event.eventID) == tostring(ref) then
          target = { monthOffset, day.monthDay, index }
          return
        end
      end
    end
  end)
  return target
end

-- Discord sign-ups -> the in-game event's list (13 Dec 2026, owner: "why doesn't Vaquero show up in the game guild calendar as a
-- sign up"). The game lets an event's maker or moderators invite players and set their status (the Invite box of the event's
-- edit window), so their addon invites each Discord sign-up missing from the list and marks them Signed up (Tentative for a
-- maybe, Standby for the waiting list): one step per click or key press, like the rest. Only on an invite event (a guild sign-up
-- event refuses invites, see takesInvites; there players sign themselves up). Only characters in the guild, only
-- the bot's own Discord rows (in-game answers carry at = 0 and are already on the list), each name tried at most twice.
local INVITE_STATUS = { S = 6, M = 8, W = 5 }
local INVITED = 0
local OUT = 4
local COMING = { [0] = true, [1] = true, [3] = true, [5] = true, [6] = true, [8] = true }
local inviteState = {}
local inviteOpen = nil
calendar.inviteState = inviteState
local function shortName(name) return string.lower(tostring(name or ""):match("^([^%-]+)") or tostring(name or "")) end
local function raidOfEvent(ref, event, raids)
  -- A guild event of a raid that is the core's again: nobody is invited to it, and it never gets the raid's name back. The core's own
  -- event takes no guests while the whole guild has one.
  if isMarked(event.title) then return nil end
  for _, raid in ipairs(raids) do
    if event.raidId and raid.id == event.raidId and not standsFor({ ref = ref, title = event.title, private = event.private }, raid) then return nil end
    if (event.raidId and raid.id == event.raidId) or (raid.gref and raid.gref == tostring(ref)) then return raid end
  end
end
-- The guild character a Discord sign-up names: the name itself when it is a guild member, else the one guild character whose
-- first name it is (a Discord name such as "Vaquero" for "Vaquero Gordo"). Nil when unknown or when two characters fit.
function calendar.guildName(name)
  if type(name) ~= "string" or name == "" then return nil end
  if not ns.isGuildMember then return name end
  if ns.isGuildMember(name) then return name end
  local roster = ns.getDb and ns.getDb() and ns.getDb().roster
  if type(roster) ~= "table" then return nil end
  local wanted, found = string.lower(name), nil
  for full, entry in pairs(roster) do
    if type(full) == "string" and not (type(entry) == "table" and entry.inGuild == false) then
      local first = string.lower(full:match("^(%S+)") or full)
      if string.lower(full) == wanted or first == wanted then
        if found and found ~= full then return nil end
        found = full
      end
    end
  end
  return found
end

function calendar.nextInvite()
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  if db.calendarInviteRefused == build or not has("EventInvite") then return nil end
  local refs = {}
  for ref, event in pairs(editable) do
    if event.startsAt > serverNow() and event.startsAt - serverNow() <= AUTO_CREATE_AHEAD then refs[#refs + 1] = ref end
  end
  table.sort(refs, function(a, b) return editable[a].startsAt < editable[b].startsAt end)
  local raids = calendar.allRaids()
  local me = UnitName and shortName(UnitName("player")) or nil
  for _, ref in ipairs(refs) do
    local event = editable[ref]
    local raid = raidOfEvent(ref, event, raids)
    -- A core raid's event: the core's characters, then whoever else signed up. They are invited and answer for themselves.
    local invites = raid and event.invites and not invitesStopped[ref]
    if invites and raid.coreOnly then
      local wantedNames = {}
      for _, name in ipairs(raid.invite or {}) do wantedNames[#wantedNames + 1] = name end
      for _, row in ipairs(raid.make and raid.signups or {}) do if type(row) == "table" and (tonumber(row[5]) or 0) > 0 then wantedNames[#wantedNames + 1] = row[1] end end
      for _, wantedName in ipairs(wantedNames) do
        local name = calendar.guildName(wantedName)
        local key = name and (tostring(ref) .. ":" .. shortName(name))
        local state = key and inviteState[key]
        if name and shortName(name) ~= me and not (state and state.step == "done") and not event.names[shortName(name)] then
          return { ref = ref, title = event.title, name = name, key = key, only = true }
        end
      end
    end
    for _, row in ipairs(invites and not raid.coreOnly and raid.signups or {}) do
      local fresh = type(row) == "table" and type(row[1]) == "string" and (tonumber(row[5]) or 0) > 0
      local name = fresh and calendar.guildName(row[1]) or nil
      local wanted = name and INVITE_STATUS[row[4] or "S"]
      local key = name and (tostring(ref) .. ":" .. shortName(name))
      local state = key and inviteState[key]
      if wanted and shortName(name) ~= me and not (state and state.step == "done") and (state or not event.names[shortName(name)]) then
        return { ref = ref, title = event.title, name = name, wanted = wanted, key = key }
      end
    end
    -- Said "can't come" on Discord but still coming on the event's list: marked Out, so the game list matches Discord.
    for _, outName in ipairs(raid and not raid.coreOnly and raid.out or {}) do
      local name = calendar.guildName(outName)
      local key = name and (tostring(ref) .. ":out:" .. shortName(name))
      local listed = name and event.names[shortName(name)]
      local state = key and inviteState[key]
      if listed and COMING[listed.status or -1] and shortName(name) ~= me and not (state and state.step == "done") then
        return { ref = ref, title = event.title, name = name, wanted = OUT, key = key, out = true }
      end
    end
  end
  return nil
end

-- (13 Dec 2026, calendar polish) A Discord raid moved to another time after its in-game event was made: the event's maker or a
-- moderator moves the event too (its title follows as well), on a click like the rest. Only events Guilded made from a Discord
-- raid (the [Guilded raid:id] tag): an event made in the game is the one the bot follows, never the other way round.
local MOVE_SLACK = 5 * 60
local movedTried = {}
function calendar.nextMove()
  if not (has("EventSetDate") and has("EventSetTime") and has("UpdateEvent")) then return nil end
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  if db.calendarMarkRefused == build then return nil end
  local raids = calendar.allRaids()
  for ref, event in pairs(editable) do
    if event.raidId and not movedTried[ref] and not isMarked(event.title) then
      for _, raid in ipairs(raids) do
        if raid.id == event.raidId and (event.private or not raid.coreOnly) and raid.at > serverNow() and math.abs((raid.cal or raid.at) - event.startsAt) > MOVE_SLACK then
          return { ref = ref, title = event.title, raid = raid }
        end
      end
    end
  end
  return nil
end

-- The event's description with its "Starts 20:00 (UTC-5...)" line written for the new time (the tag and the rest kept).
function calendar.movedDescription(text, raid)
  local lines = {}
  for line in (tostring(text or "") .. "\n"):gmatch("([^\n]*)\n") do lines[#lines + 1] = line end
  local rest, tagged = {}, false
  for _, line in ipairs(lines) do
    if line:match("^%[Guilded raid:[%w_-]+%]$") then tagged = true
    elseif not (#rest == 0 and line:find("UTC") and line:find("%d%d:%d%d")) then rest[#rest + 1] = line end
  end
  while #rest > 0 and rest[#rest] == "" do rest[#rest] = nil end
  local out = calendar.timeLine(raid.at, raid.cal) .. (#rest > 0 and ("\n" .. table.concat(rest, "\n")) or "")
  if tagged then out = "[Guilded raid:" .. raid.id .. "]\n" .. out end
  return out
end

local function moveStep(item, now)
  local info = has("GetEventInfo") and select(2, pcall(C_Calendar.GetEventInfo)) or nil
  local open = type(info) == "table" and tostring(info.description or ""):match("%[Guilded raid:([%w_-]+)%]") or nil
  if inviteOpen ~= item.ref or open ~= item.raid.id then
    local where = findEventLive(item.ref)
    if not where then editable[item.ref] = nil return nil end
    inviteOpen = item.ref
    pcall(C_Calendar.OpenEvent, where[1], where[2], where[3])
    lastClickWork = now - CLICK_GAP + 2
    return "opening"
  end
  movedTried[item.ref] = true
  if not select(2, pcall(C_Calendar.EventCanEdit)) then editable[item.ref] = nil return nil end
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  local clock = serverClock(item.raid.cal or item.raid.at)
  removeAttempt = true
  ns.guardedCall = { name = "C_Calendar.UpdateEvent (raid moved on Discord)" }
  local ok = pcall(function()
    C_Calendar.EventSetTitle(string.sub(item.raid.title, 1, 30))
    if has("EventSetDescription") then C_Calendar.EventSetDescription(calendar.movedDescription(info.description, item.raid)) end
    C_Calendar.EventSetDate(clock.month, clock.monthDay, clock.year)
    C_Calendar.EventSetTime(clock.hour, clock.minute)
    C_Calendar.UpdateEvent()
  end)
  ns.guardedCall = nil
  local refused = removeAttempt == "refused"
  removeAttempt = false
  if refused or not ok then
    if refused then db.calendarMarkRefused = build end
    ns.message(string.format(L("%s moved on Discord: change its time in the game calendar by hand."), item.raid.title))
    return "move-refused"
  end
  editable[item.ref].startsAt = item.raid.cal or item.raid.at
  ns.message(string.format(L("Moved the in-game event %s to its new Discord time."), item.raid.title))
  return "moved"
end

function calendar.autoWork()
  if not autoAllowed() or scanning or replying then return nil end
  local db = ns.getDb and ns.getDb() or {}
  if db.calendarAuto == false then return nil end
  if not lastScanAt or serverNow() - lastScanAt > SCAN_FRESH then return nil end
  if ns.isOfficer and ns.isOfficer() then
    if pendingRemovals[1] then
      return "remove", pendingRemovals[1]
    end
    local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
    if db.calendarCreateRefused ~= build then
      local cancelled = cancelledRaids() or {}
      for _, raid in ipairs(calendar.discordRaids()) do
        if raid.at - serverNow() <= AUTO_CREATE_AHEAD and not (raid.id ~= "" and cancelled[raid.id]) and not alreadyInGame(raid) then
          return "create", raid
        end
      end
    end
  end
  -- The maker of a core raid, officer or not: its invite-only event, once.
  local coreBuild = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  if db.calendarCoreRefused ~= coreBuild and has("CreatePlayerEvent") then
    for _, raid in ipairs(calendar.coreRaids()) do
      if raid.make and raid.id ~= "" and raid.at - serverNow() <= AUTO_CREATE_AHEAD and not coreEvents()[raid.id] and not alreadyInGame(raid) then return "create", raid end
    end
  end
  local move = calendar.nextMove()
  if move then return "move", move end
  local invite = calendar.nextInvite()
  if invite then return "invite", invite end
  if inviteOpen then
    inviteOpen = nil
    pcall(function() if has("CloseEvent") then C_Calendar.CloseEvent() end end)
  end
  return nil
end

-- One step of inviting a Discord sign-up, inside a click: open the event, then invite the name, then set its status.
-- A status is set only where the game's own right-click menu offers it for that player (sign-up events included).
local function statusOffered(index, status)
  if not has("EventGetStatusOptions") then return true end
  local ok, options = pcall(C_Calendar.EventGetStatusOptions, index)
  if not ok or type(options) ~= "table" then return true end
  for _, option in ipairs(options) do if type(option) == "table" and tonumber(option.status) == status then return true end end
  return false
end
-- (31 Dec 2026, owner's picture: four "did not add" lines in a row) The names the game did not add, told once per event, in one line,
-- when nobody is left to try for it.
local notAdded = {}
local function tellNotAdded()
  local left = calendar.nextInvite()
  for ref, names in pairs(notAdded) do
    if not (left and left.ref == ref) then
      notAdded[ref] = nil
      if #names == 1 then ns.message(string.format(L("The game did not add %s to the calendar event %s. Invite them from the event window."), names[1], names.title))
      else
        local shown = table.concat(names, ", ", 1, math.min(#names, 8)) .. (#names > 8 and (" +" .. (#names - 8)) or "")
        ns.message(string.format(L("The game did not add %d players to the calendar event %s: %s. Invite them from the event window."), #names, names.title, shown))
      end
    end
  end
end
local function inviteStep(item, now)
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  local info = has("GetEventInfo") and select(2, pcall(C_Calendar.GetEventInfo)) or nil
  if inviteOpen ~= item.ref or type(info) ~= "table" or info.title ~= item.title then
    local where = findEventLive(item.ref)
    if not where then editable[item.ref] = nil return nil end
    inviteOpen = item.ref
    pcall(C_Calendar.OpenEvent, where[1], where[2], where[3])
    lastClickWork = now - CLICK_GAP + 2
    return "opening"
  end
  if not select(2, pcall(C_Calendar.EventCanEdit)) then editable[item.ref] = nil; inviteOpen = nil return nil end
  local state = inviteState[item.key] or { tries = 0 }
  inviteState[item.key] = state
  local listed = listedNames()[shortName(item.name)]
  local ok
  inviteAttempt = true
  if item.out then
    state.step = "done"
    if listed and COMING[listed.status or -1] and has("EventSetInviteStatus") and statusOffered(listed.index, OUT) then
      ns.guardedCall = { name = "C_Calendar.EventSetInviteStatus (can't come on Discord)" }
      ok = pcall(C_Calendar.EventSetInviteStatus, listed.index, OUT)
    end
  elseif listed then
    state.step = "done"
    if not item.only and listed.status == INVITED and has("EventSetInviteStatus") and statusOffered(listed.index, item.wanted) then
      ns.guardedCall = { name = "C_Calendar.EventSetInviteStatus (Discord sign-up)" }
      ok = pcall(C_Calendar.EventSetInviteStatus, listed.index, item.wanted)
    end
  elseif not takesInvites() then
    state.step = "done"
    if editable[item.ref] then editable[item.ref].invites = false end
  elseif state.tries >= 2 then
    state.step = "done"
    notAdded[item.ref] = notAdded[item.ref] or { title = item.title }
    table.insert(notAdded[item.ref], item.name)
  else
    state.tries = state.tries + 1
    state.step = "invited"
    ns.guardedCall = { name = "C_Calendar.EventInvite (Discord sign-up)" }
    lastInvite = { ref = item.ref, at = serverNow() }
    ok = pcall(C_Calendar.EventInvite, item.name)
  end
  ns.guardedCall = nil
  local refused = inviteAttempt == "refused"
  inviteAttempt = false
  if refused then
    db.calendarInviteRefused = build
    ns.message(L("The game refused to add Discord sign-ups to the calendar event by itself. Invite them from the event window."))
    return "invite-refused"
  end
  if ok == nil then return "skipped" end
  if listed then return "status" end
  return "invited"
end

-- Runs inside the officer's click. Returns what it did, for the tests.
function calendar.onWorldClick(now)
  now = now or serverNow()
  if now - lastClickWork < CLICK_GAP then return nil end
  lastClickWork = now
  local work, item = calendar.autoWork()
  if not work then return nil end
  local db = ns.getDb and ns.getDb() or {}
  local build = ns.util and ns.util.clientBuild and ns.util.clientBuild() or "?"
  if work == "remove" then
    -- First click: open the event (the game loads it in the background). Next click: rename it, if it is still the one open.
    local info = has("GetEventInfo") and select(2, pcall(C_Calendar.GetEventInfo)) or nil
    local open = type(info) == "table" and tostring(info.description or ""):match("%[Guilded raid:([%w_-]+)%]") or nil
    if markOpening ~= item.ref or open ~= item.raidId then
      local where = findEventLive(item.ref)
      if not where then table.remove(pendingRemovals, 1) return nil end
      markOpening = item.ref
      pcall(C_Calendar.OpenEvent, where[1], where[2], where[3])
      lastClickWork = now - CLICK_GAP + 2 -- the next click, two seconds from now, may finish it
      return "opening"
    end
    table.remove(pendingRemovals, 1)
    markOpening = nil
    local canEdit = not has("EventCanEdit") or select(2, pcall(C_Calendar.EventCanEdit))
    removeAttempt = true
    ns.guardedCall = { name = "C_Calendar.UpdateEvent (raid cancelled on Discord)" }
    local ok = canEdit and pcall(function()
      C_Calendar.EventSetTitle(item.stopped and calendar.closedTitle() or string.sub(cancelledMark() .. " - " .. tostring(info.title or item.title), 1, 30))
      -- The tag alone stays: it names nothing, and keeps the bot and the other officers from taking the event for a new raid.
      if item.stopped and has("EventSetDescription") then C_Calendar.EventSetDescription("[Guilded raid:" .. item.raidId .. "]") end
      C_Calendar.UpdateEvent()
    end)
    ns.guardedCall = nil
    pcall(function() if has("CloseEvent") then C_Calendar.CloseEvent() end end)
    local refused = removeAttempt == "refused"
    removeAttempt = false
    if refused or not ok then
      if refused then db.calendarMarkRefused = build end
      db.calendarRemoveTold = type(db.calendarRemoveTold) == "table" and db.calendarRemoveTold or {}
      if not db.calendarRemoveTold[item.ref] then
        db.calendarRemoveTold[item.ref] = true
        ns.message(string.format(item.stopped and L("Recruiting for %s stopped: delete its guild event (right-click it in the calendar).")
          or L("%s was cancelled on Discord: delete its in-game event (right-click it in the calendar)."), item.title))
      end
      return "remove-refused"
    end
    if item.stopped then
      seenEvents()[tostring(item.ref)] = { closed = serverNow() }
      if editable[item.ref] then editable[item.ref].title = calendar.closedTitle() end
      ns.message(string.format(L("Recruiting for %s stopped: its guild event no longer names the raid. The core keeps its own event."), item.title))
      return "closed"
    end
    ns.message(string.format(L("Marked the in-game event %s as cancelled: its raid was cancelled on Discord."), item.title))
    return "marked"
  end
  if work == "invite" then local did = inviteStep(item, now); tellNotAdded(); return did end
  if work == "move" then return moveStep(item, now) end
  createAttempt = true
  ns.guardedCall = { name = "C_Calendar.AddEvent (Discord raid added by itself)" }
  local ok, problem = calendar.createEvent(item)
  ns.guardedCall = nil
  local refused = createAttempt == "refused"
  createAttempt = false
  if refused and item.coreOnly then
    db.calendarCoreRefused = build
    coreEvents()[item.id] = nil
    ns.message(string.format(L("The game refused to add the core raid %s to the calendar by itself. Make a player event and invite the core by hand."), item.title))
    return "create-refused"
  end
  if refused then
    db.calendarCreateRefused = build
    ns.message(L("The game refused to add Discord raids to the calendar by itself. Use /guilded calendar create."))
    return "create-refused"
  end
  if not ok then return nil, problem end
  ns.message(string.format(item.coreOnly and L("Added %s to your calendar. Only the core is invited: the guild does not see it.") or L("Added %s to the guild calendar (from Discord)."), item.title))
  if C_Timer and C_Timer.After then C_Timer.After(AFTER_CHANGE, function() autoScan(AUTO_GAP) end) end
  if ns.onCalendarChange then pcall(ns.onCalendarChange) end
  return "created"
end

if WorldFrame and WorldFrame.HookScript then
  WorldFrame:HookScript("OnMouseDown", function() pcall(calendar.onWorldClick) end)
end
-- Any key press counts too (owner, 10 Dec 2026: "make this automatic without clicks"; seen in game the same day: a
-- calendar change from a timer is refused, "Interface action failed because of an AddOn"). The officer walking or
-- casting is enough: this frame only listens and passes every key on to the game.
local keyFrame = CreateFrame("Frame", nil, UIParent)
if keyFrame.EnableKeyboard and keyFrame.SetPropagateKeyboardInput then
  keyFrame:EnableKeyboard(true)
  keyFrame:SetPropagateKeyboardInput(true)
  keyFrame:SetScript("OnKeyDown", function() pcall(calendar.onWorldClick) end)
end
calendar.keyFrame = keyFrame

-- ---------------------------------------------------------------------
-- Guilded's panel beside the game's Create Event window (11 Dec 2026, owner: "add an option in the addon to link cores, loot
-- system etc when creating in game raids"). The bot makes the Discord raid of a guild event that has none; this panel picks
-- what it is: a raid core's raid, or an open raid with its loot method and leader. The choice is written as one line in the
-- event's description ("Core: Pull Before Ready | Loot: MS > OS +1 | Lead: Kevin"), so every guildmate's calendar read carries
-- it to the bot, raiders see it in game, and officers without Guilded can type the same words. Plain buttons that cycle through
-- the choices (no dropdown menus, which taint), and the panel never touches the window's buttons: the game's own Create click
-- still makes the event.
local LOOT_CHOICES = {
  { code = "MS_OS_PLUS1", text = "MS > OS +1" }, { code = "MS_OS", text = "MS > OS" }, { code = "SOFT_RES", text = "Soft reserve" },
  { code = "GROUP_LOOT", text = "Group loot" }, { code = "MASTER_LOOT", text = "Master looter" }, { code = "LOOT_COUNCIL", text = "Loot council" }
}
calendar.LOOT_CHOICES = LOOT_CHOICES
local CHOICE_LINE = "^%s*[Cc]ore%s*:"

-- The raid cores the bot wrote for the addon (GuildedLoot.cores), by name.
function calendar.coreNames()
  local names = {}
  local cores = type(GuildedLoot) == "table" and type(GuildedLoot.cores) == "table" and GuildedLoot.cores or {}
  for _, core in ipairs(cores) do
    if type(core) == "table" and type(core.name) == "string" and core.name ~= "" then table.insert(names, core.name) end
  end
  return names
end

-- The line written into the description. state = { core = name|nil, loot = index, lead = true (me) | false (not me) }.
-- The maker leads and is signed up by default; "Lead: volunteer" makes an event for the guild without taking part (owner,
-- 11 Dec 2026), and someone else presses Lead on Discord.
function calendar.choiceLine(state, me)
  if state.core then return "Core: " .. state.core end
  local loot = LOOT_CHOICES[state.loot or 1] or LOOT_CHOICES[1]
  return "Core: none | Loot: " .. loot.text .. " | Lead: " .. ((state.lead ~= false and me and me ~= "") and me or "volunteer")
end

-- The description with its choice line replaced (or added at the end).
function calendar.withChoiceLine(text, line)
  local kept = {}
  for row in (tostring(text or "") .. "\n"):gmatch("([^\n]*)\n") do
    if not row:match(CHOICE_LINE) then table.insert(kept, row) end
  end
  while #kept > 0 and kept[#kept]:match("^%s*$") do table.remove(kept) end
  table.insert(kept, line)
  return table.concat(kept, "\n")
end

-- What an existing description already says (an event opened for editing).
function calendar.readChoiceLine(text, cores)
  local state = { loot = 1, lead = true }
  for row in (tostring(text or "") .. "\n"):gmatch("([^\n]*)\n") do
    if row:match(CHOICE_LINE) then
      local core = row:match("[Cc]ore%s*:%s*([^|\n]+)")
      core = core and core:gsub("%s+$", "") or nil
      for _, name in ipairs(cores or {}) do if core and string.lower(name) == string.lower(core) then state.core = name end end
      local loot = row:match("[Ll]oot%s*:%s*([^|\n]+)")
      if loot then
        loot = loot:gsub("%s+$", "")
        for index, choice in ipairs(LOOT_CHOICES) do if string.lower(choice.text) == string.lower(loot) then state.loot = index end end
      end
      local lead = row:match("[Ll]ead%s*:%s*([^|\n]+)")
      if lead and lead:gsub("%s+$", "") == "volunteer" then state.lead = false end
    end
  end
  return state
end

-- The window's description box, in the older (CalendarCreateEventDescriptionEdit) and newer (ScrollingEditBox) layouts.
local function descriptionBox()
  local box = _G.CalendarCreateEventDescriptionEdit
  if box and box.GetText and box.SetText then return box end
  local frame = _G.CalendarCreateEventFrame
  local container = _G.CalendarCreateEventDescriptionContainer or (frame and frame.DescriptionContainer)
  local scrolling = container and container.ScrollingEditBox
  if scrolling and scrolling.GetEditBox then
    local ok, inner = pcall(scrolling.GetEditBox, scrolling)
    if ok and inner and inner.GetText then return inner end
  end
  return nil
end
calendar.descriptionBox = descriptionBox

local panel, panelState
local function myName() return UnitName and UnitName("player") or nil end

local function refreshPanel()
  if not panel then return end
  local cores = calendar.coreNames()
  panel.core:SetText(L("Core") .. ": " .. (panelState.core or L("none (open raid)")))
  local loot = LOOT_CHOICES[panelState.loot] or LOOT_CHOICES[1]
  panel.loot:SetText(L("Loot") .. ": " .. L(loot.text))
  panel.lead:SetText(L("Leader") .. ": " .. (panelState.lead ~= false and (myName() or L("me")) or L("not me (someone presses Lead)")))
  local open = panelState.core == nil
  -- A core's raid is private on Discord, but an event made here is a guild event: say so before it is made.
  panel.hint:SetText(open and L("Click to change. The bot makes the Discord raid from this event.")
    or L("The whole guild sees a guild event. For a raid only the core sees, make it on Discord."))
  if panel.loot.SetEnabled then panel.loot:SetEnabled(open); panel.lead:SetEnabled(open) end
  panel.cores = cores
end

-- Writes the choice line into the description box; when the window has none the officer gets the line to paste.
local function writeChoice()
  local line = calendar.choiceLine(panelState, myName())
  local box = descriptionBox()
  if box then
    local ok = pcall(function() box:SetText(calendar.withChoiceLine(box:GetText(), line)) end)
    if ok then return end
  end
  if type(ns.showCopyText) == "function" then ns.showCopyText(line, L("Paste this line in the event description:")) else ns.message(L("Add this line to the event description:") .. " " .. line) end
end

local function cycle(which)
  if which == "core" then
    local cores = calendar.coreNames()
    local at = 0
    for index, name in ipairs(cores) do if name == panelState.core then at = index end end
    panelState.core = cores[at + 1]
  elseif which == "loot" then
    panelState.loot = (panelState.loot or 1) % #LOOT_CHOICES + 1
  else
    panelState.lead = panelState.lead == false
  end
  refreshPanel()
  writeChoice()
end
calendar.cyclePanel = cycle

local function buildPanel(window)
  if panel or not CreateFrame then return end
  panel = CreateFrame("Frame", "GuildedCalendarPanel", window, BackdropTemplateMixin and "BackdropTemplate" or nil)
  panel:SetSize(220, 166)
  panel:SetPoint("TOPLEFT", window, "TOPRIGHT", 4, -24)
  ns.skinned("frame", panel, "panel")
  if panel.SetBackdrop and not rawget(panel, "guildedFrameSkin") then
    pcall(panel.SetBackdrop, panel, { bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
      tile = true, tileSize = 32, edgeSize = 16, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
  end
  local title = panel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  title:SetPoint("TOP", 0, -10)
  title:SetText(L("Guilded: Discord raid"))
  local function button(y, which)
    local b = ns.skinned("button", CreateFrame("Button", nil, panel, "UIPanelButtonTemplate"))
    b:SetSize(200, 22)
    b:SetPoint("TOP", 0, y)
    b:SetScript("OnClick", function() cycle(which) end)
    return b
  end
  panel.core = button(-30, "core")
  panel.loot = button(-56, "loot")
  panel.lead = button(-82, "lead")
  panel.hint = panel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  panel.hint:SetPoint("TOP", 0, -110)
  panel.hint:SetWidth(200)
end

-- Is the event open in the game's window a raid Discord already has? Its description names the raid, or the raid list knows the event.
function calendar.openEventIsOnDiscord()
  local ok, info = pcall(function() return C_Calendar.GetEventInfo() end)
  if ok and type(info) == "table" and tostring(info.description or ""):find("[Guilded raid:", 1, true) then return true end
  local known, entry = pcall(function() return ns.raidSignup.entryForOpenEvent() end)
  return known and type(entry) == "table" and entry.raidId ~= nil
end

-- (31 Dec 2026, seen in game: "Core: none (open raid)" on an event of Pull Before Ready) The choices are only for the raid the bot
-- still has to make. For one Discord has, its core and loot are set there and nothing pressed here would change them, so the panel
-- stays away and the sign-up list (RaidSignup.lua) stands alone.
function calendar.showPanel(window)
  if not window then return end
  if rawget(window, "mode") == "edit" and calendar.openEventIsOnDiscord() then
    if panel then panel:Hide() end
    return
  end
  buildPanel(window)
  if not panel then return end
  local box = descriptionBox()
  local text = ""
  if box then pcall(function() text = box:GetText() or "" end) end
  panelState = calendar.readChoiceLine(text, calendar.coreNames())
  refreshPanel()
  panel:Show()
end

-- The game's calendar loads on demand: hook its Create Event window when it arrives (HookScript leaves its own scripts alone).
local panelFrame = CreateFrame("Frame")
panelFrame:RegisterEvent("ADDON_LOADED")
panelFrame:SetScript("OnEvent", function(_, _, name)
  if name ~= "Blizzard_Calendar" and name ~= "Blizzard_GroupCalendar" then return end
  local window = _G.CalendarCreateEventFrame
  if not (window and window.HookScript) or calendar.panelHooked then return end
  calendar.panelHooked = true
  window:HookScript("OnShow", function(self)
    if ns.moduleActive and not ns.moduleActive("calendar") then return end
    pcall(calendar.showPanel, self)
  end)
end)

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["calendar"] = function(args)
  local action = string.lower(args[1] or "check")
  if action == "check" then check()
  elseif action == "sync" or action == "scan" then
    if not ns.isOfficer() then ns.message(L("Only officers can do that.")) return end
    ns.message(L("Reading the guild calendar..."))
    syncEvents(false)
  elseif action == "list" or action == "status" then
    ns.message(calendar.statusText())
  elseif action == "auto" then
    local db = ns.getDb and ns.getDb() or {}
    local want = string.lower(args[2] or "")
    if want == "off" then db.calendarAuto = false elseif want == "on" then db.calendarAuto = nil end
    ns.message(db.calendarAuto == false and L("Automatic calendar: off. Add Discord raids with /guilded calendar create.")
      or L("Automatic calendar: on. Officers add Discord raids to the game calendar on their next click in the game world."))
  elseif action == "create" then
    if not ns.isOfficer() then ns.message(L("Only officers can do that.")) return end
    calendar.createNext(args[2])
  elseif action == "import" then
    if not ns.isOfficer() then ns.message(L("Only officers can do that.")) return end
    calendar.createMissing()
  else
    ns.message(L("/guilded calendar check | sync | list | create [n] | auto on|off"))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded calendar check | sync | list | create - the guild calendar, both ways with Discord")
