-- TEST BUILD ONLY (owner, 1 January 2027: the testing done for him): /guilded check, and /guilded practice check
--
-- 1. The practice check plays a practice raid (Practice.lua) by itself and compares every result with what it should be: alone, or with
--    one real player of the group whose own addon watches too. Only what an addon may do by itself: the game's own /roll and Guilded's own
--    functions. A group invite, the trade, the calendar and a /reload stay real clicks of the player.
-- 2. The watch writes down, on each account, what that account can see of a raid named "Test night": on the page, in the calendar, in
--    messages and in its saved data. It is how a second account shows that a core's private raid never reached it.
--
-- All of it is kept in GuildedDB.selfCheck, which the companion does not read (tests/lua/self-check.test.ts). Nothing of it is ever sent.
local _, ns = ...
ns = ns or {}
local M = {}
ns.selfCheck = M

M.word = "test night" -- what the watch looks for, in small letters
local TICK, KEEP_RUNS, KEEP_LOG = 5, 6, 300

local function clock() return GetTime and GetTime() or time() end
local function at() return ns.util.serverTime() end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) end end
local function me() return ns.playerName() end
local function store()
  local d = ns.getDb and ns.getDb()
  if type(d) ~= "table" then return nil end
  if type(d.selfCheck) ~= "table" then d.selfCheck = {} end
  if type(d.selfCheck.runs) ~= "table" then d.selfCheck.runs = {} end
  return d.selfCheck
end

-- ---------------------------------------------------------------------
-- Errors and refused actions while something runs
-- ---------------------------------------------------------------------
local errors = {}
local logDiagnostic = ns.logDiagnostic
if logDiagnostic then
  ns.logDiagnostic = function(kind, text, ...)
    if kind == "LUA_ERROR" and #errors < 20 then errors[#errors + 1] = string.sub(tostring(text), 1, 200) end
    return logDiagnostic(kind, text, ...)
  end
end

-- ---------------------------------------------------------------------
-- A run: its lines go to the saved data one by one, so a /reload in the middle loses nothing
-- ---------------------------------------------------------------------
local run
local function newRun(kind)
  local s = store()
  if not s then return nil end
  run = { at = at(), kind = kind, who = me(), version = ns.addonVersion and ns.addonVersion() or "?", client = ns.util.clientBuild and ns.util.clientBuild() or "?", lines = {} }
  s.runs[#s.runs + 1] = run
  while #s.runs > KEEP_RUNS do table.remove(s.runs, 1) end
  errors = {}
  return run
end
local function line(state, text, more)
  if not run then return end
  run.lines[#run.lines + 1] = state .. "|" .. text .. (more and more ~= "" and " (" .. more .. ")" or "")
  M.draw()
end
local function check(good, text, more) line(good and "PASS" or "FAIL", text, not good and more or nil) return good and true or false end
local function finish()
  if not run then return end
  check(#errors == 0, "No error and no refused action", table.concat(errors, "; "))
  run.done, run.endedAt = true, at()
  local passed, failed = M.count(run)
  ns.message(string.format("Guilded check: %d passed, %d failed.", passed, failed))
  run = nil
  M.open()
end
function M.count(one)
  local passed, failed = 0, 0
  for _, text in ipairs(one.lines or {}) do
    if text:find("^PASS") then passed = passed + 1 elseif text:find("^FAIL") then failed = failed + 1 end
  end
  return passed, failed
end

-- Every text in a table, for words that should not be there.
local function holds(value, pattern, skip, seen)
  if type(value) == "string" then local ok, found = pcall(string.find, string.lower(value), pattern) return ok and found ~= nil end
  if type(value) ~= "table" or value == skip or seen[value] then return false end
  seen[value] = true
  for key, item in pairs(value) do if holds(key, pattern, skip, seen) or holds(item, pattern, skip, seen) then return true end end
  return false
end
local function saved(pattern) local d = ns.getDb() return holds(d, pattern, d.selfCheck, {}) end

-- The loot list, without the pretend names: "item > who > +1", the same words on both accounts.
local function lootRows()
  local out = {}
  for _, row in ipairs(ns.raidLoot and ns.raidLoot.list() or {}) do
    out[#out + 1] = string.format("%s > %s > +%s", string.match(tostring(row.item), "%[(.-)%]") or tostring(row.item), ns.practice.isPretend(row.player) and "pretend" or tostring(row.player), tostring(row.plus))
  end
  return out
end

-- ---------------------------------------------------------------------
-- The practice check
-- ---------------------------------------------------------------------
local job
local function wait(seconds, test)
  local limit = clock() + seconds
  while true do
    if test and test() then return true end
    if clock() >= limit then return test == nil end
    coroutine.yield()
  end
end
local function inPractice(seconds, test)
  local done = wait(seconds, function() return not ns.practice.active() or (test and test()) end)
  if not ns.practice.active() then error("the practice raid ended before the check was over", 0) end
  return done
end
local function pump()
  local mine = job
  after(1, function()
    if not mine or job ~= mine then return end
    local ok, err = coroutine.resume(mine)
    if not ok then
      line("FAIL", "The check stopped", tostring(err))
      if ns.practice.leads() then pcall(ns.practice.stop, true) end
    end
    if coroutine.status(mine) == "dead" then job = nil; finish() else pump() end
  end)
end

local function practiceEntry()
  for _, entry in ipairs(ns.raidSignup.events()) do if entry.practice then return entry end end
  return nil
end
-- Main spec before off-spec, the fewest +1 first, then the highest roll.
local function inOrder(list)
  for i = 2, #list do
    local a, b = list[i - 1], list[i]
    if a.tier ~= b.tier then if a.tier ~= "want" then return false end
    elseif a.plus ~= b.plus then if a.plus > b.plus then return false end
    elseif (a.roll or 0) < (b.roll or 0) then return false end
  end
  return true
end
local function rowOf(list, name) for i, row in ipairs(list) do if row.name == name then return row, i end end return nil end

-- One item: it drops, everybody rolls, the time runs out, `winner(list)` gets it. Returns the list as it stood.
local function item(number, other, winner)
  local council = ns.council
  ns.practice.drop(20)
  local label = "Item " .. number .. ": "
  if not check(inPractice(4, function() return council.current and council.current.open end), label .. "the roll window opens") then error("no roll window", 0) end
  local session = council.current
  council.press("want")
  local function rolled(name) local r = session.responses[name] return r and (r.roll or 0) > 0 end
  check(inPractice(8, function() return rolled(me()) end), label .. "your own roll is read from the game and counted")
  if other then check(inPractice(14, function() return rolled(other) end), label .. "the other player's roll is counted") end
  check(inPractice(30, function() return not session.open end), label .. "it closes by itself when the time is over")
  inPractice(1)
  local list, pretend = council.ranked(), 0
  for _, row in ipairs(list) do if ns.practice.isPretend(row.name) then pretend = pretend + 1 end end
  check(pretend >= 6, label .. "the pretend raiders' rolls are listed", tostring(pretend))
  check(inOrder(list), label .. "the list is in order: main spec, fewest +1, highest roll")
  local name, before = winner(list), #ns.raidLoot.list()
  local plus = rowOf(list, name) and rowOf(list, name).plus or 0
  ns.runCommand("council award " .. ns.util.nameArg(name))
  inPractice(5, function() return #ns.raidLoot.list() > before end)
  local row = ns.raidLoot.list()[1]
  check(row and #ns.raidLoot.list() == before + 1 and row.player == name and row.plus == plus + 1, label .. "the award is on the loot list with its +1", row and tostring(row.plus))
  check(row and #ns.raidLoot.rollLines(row) >= 2, label .. "the loot list keeps every roll")
  return list
end
local function firstPretend(list) for _, row in ipairs(list) do if ns.practice.isPretend(row.name) then return row.name end end return me() end

local function others()
  local out = {}
  for _, name in ipairs(ns.groupMembers and ns.groupMembers() or {}) do if name ~= me() then out[#out + 1] = name end end
  return out
end

local function play(other)
  local d = ns.getDb()
  local loot, raids, awards = #ns.raidLoot.list(), #(d.raids or {}), #(d.loot or {})
  if other then
    local theirs = ns.peerVersions and ns.peerVersions()[other]
    check(theirs ~= nil, "Who runs which version knows the other player")
  end
  ns.practice.ask()
  if not check(wait(14, function() return ns.practice.leads() and ns.getActiveRaid() ~= nil end), "The practice raid starts") then return end
  inPractice(2)
  local entry = practiceEntry()
  ns.openToolsPage("Signups")
  check(entry and #entry.rows == 26 and ns.raidSignup.board(entry) ~= nil, "Raid sign-up shows the pretend raid with its 26 names", entry and tostring(#entry.rows))
  if entry then ns.raidSignup.answer(entry, "ACCEPTED", "DPS") end
  entry = practiceEntry()
  check(entry and entry.mine ~= nil and #entry.rows == 27, "Your own answer stands on it")
  local raid = ns.getActiveRaid()
  ns.practice.boss()
  inPractice(1)
  check(#((d.bosses or {})[raid.id] or {}) == 1, "The boss kill is counted")

  if other then
    local list = item(1, other, function() return other end)
    check(rowOf(list, other) ~= nil, "The other player stands on the list")
    local owed = ns.trades.list()[1]
    if not owed then line("SKIP", "The trade: no item in your bags can be traded")
    else
      check(#ns.trades.list() == 1 and owed.mine and owed.trade.winner == other, "The trade list names the item and the winner")
      M.todo = "Stand next to " .. other .. ", press Trade, and accept it in both windows."
      M.draw()
      local traded = inPractice(240, function() return #ns.trades.list() == 0 end)
      M.todo = nil
      check(traded, "The trade went through and left the list")
    end
    list = item(2, other, firstPretend)
    local row, place = rowOf(list, other)
    check(row and row.plus == 1, "The other player now has +1", row and tostring(row.plus))
    local free = 0
    for _, one in ipairs(list) do if one.tier == "want" and one.plus == 0 then free = free + 1 end end
    check(row and place > free, "They stand behind everybody without one")
  else
    item(1, nil, firstPretend)
    item(2, nil, me)
    local list = item(3, nil, firstPretend)
    local row, place = rowOf(list, me())
    check(row and row.plus == 1, "You now have +1", row and tostring(row.plus))
    local free = 0
    for _, one in ipairs(list) do if one.tier == "want" and one.plus == 0 then free = free + 1 end end
    check(row and place > free, "You stand behind everybody without one")
    check(#ns.trades.list() == 0, "Nobody is told to trade with a pretend raider")
  end
  ns.openToolsPage("Raid loot")
  run.rows = lootRows()
  check(#run.rows == (other and 2 or 3), "The loot list has every item once", tostring(#run.rows))
  inPractice(TICK + 3) -- the other account reads its own list once more
  ns.practice.stop(true)
  wait(2)
  check(not ns.practice.active() and ns.getActiveRaid() == nil and ns.council.current == nil and practiceEntry() == nil, "The practice raid is gone from every page")
  d = ns.getDb()
  check(#ns.raidLoot.list() == loot and #(d.raids or {}) == raids and #(d.loot or {}) == awards, "Your own raids and loot are as before")
  check(not saved("test%l+ practice"), "No pretend name is left in the saved data")
  check(wait(25, function() return ns.comm.gate == nil end), "Messages to the guild flow again")
end

function M.start()
  if job then M.open() return false end
  if not ns.isOfficer() then ns.message("The practice check is for an officer.") return false end
  local with = others()
  if #with > 1 then ns.message("The practice check is for you alone, or for a group of two.") return false end
  if ns.practice.active() then ns.practice.stop(true) end
  if not newRun(with[1] and "two" or "alone") then return false end
  job = coroutine.create(function() play(with[1]) end)
  M.open()
  pump()
  return true
end
function M.running() return job ~= nil end

-- ---------------------------------------------------------------------
-- The second account in a practice check: it rolls and writes down what it sees. Only where the watch is on.
-- ---------------------------------------------------------------------
local follow -- { run, seen = { [id] = clock }, rolled, rows }
local function followPractice()
  if ns.practice.active() and not ns.practice.leads() then
    if not follow then
      newRun("player 2")
      follow = { run = run, seen = {}, windows = 0, rolled = 0, counted = {}, rows = {} }
      local entry = practiceEntry()
      check(entry and #entry.rows == 26, "Raid sign-up shows the pretend raid with its 26 names", entry and tostring(#entry.rows))
    end
    local incoming = ns.council.incoming
    if incoming and incoming.kind == "roll" and not incoming.own then
      if not follow.seen[incoming.id] then follow.seen[incoming.id] = true; follow.windows = follow.windows + 1; ns.council.press("want")
      elseif (incoming.rolled or 0) > 0 and not follow.counted[incoming.id] then follow.counted[incoming.id] = true; follow.rolled = follow.rolled + 1 end
    end
    follow.rows = lootRows()
  elseif follow then
    run = follow.run
    run.rows = follow.rows
    check(follow.windows > 0, "The roll window opened for every item", tostring(follow.windows))
    check(follow.rolled == follow.windows, "Your own rolls were read from the game", follow.rolled .. " of " .. follow.windows)
    check(#follow.rows == follow.windows, "The loot list has every item once", tostring(#follow.rows))
    check(#ns.raidLoot.list() == 0 or not saved("test%l+ practice"), "Nothing of the practice raid is left")
    follow = nil
    finish()
  end
end

-- ---------------------------------------------------------------------
-- The watch
-- ---------------------------------------------------------------------
local now = {} -- what stands on the panel: { signup, calendar, saved, messages, answers, groups }
local function watch() local s = store() return s and type(s.watch) == "table" and s.watch.on and s.watch or nil end
local function note(key, value)
  local w = watch()
  value = tostring(value)
  if not w or now[key] == value then return end
  now[key] = value
  w.log = type(w.log) == "table" and w.log or {}
  w.log[#w.log + 1] = at() .. "|" .. key .. "|" .. value
  while #w.log > KEEP_LOG do table.remove(w.log, 1) end
end

local function onPage()
  local state, answers = "no", 0
  for _, entry in ipairs(ns.raidSignup.events()) do
    if string.find(string.lower(tostring(entry.title)), M.word, 1, true) and not entry.calendarOnly then state = entry.coreOnly and "private" or "open" end
    if entry.raidId and not entry.practice and not entry.coreOnly and ns.signupSync and ns.signupSync.answersFor then
      for name in pairs(ns.signupSync.answersFor(entry.raidId) or {}) do if name ~= me() then answers = answers + 1 end end
    end
  end
  return state, answers
end
-- What the game's own calendar holds for the next five weeks. Left alone while the player has it open.
local asked = 0
local function inCalendar()
  if not (C_Calendar and C_Calendar.GetNumDayEvents and C_Calendar.GetDayEvent) then return "none" end
  if CalendarFrame and CalendarFrame.IsShown and CalendarFrame:IsShown() then return nil end
  if C_Calendar.OpenCalendar and clock() - asked > 30 then asked = clock(); C_Calendar.OpenCalendar() end
  local today = C_DateAndTime and C_DateAndTime.GetCurrentCalendarTime and C_DateAndTime.GetCurrentCalendarTime()
  if not today then return nil end
  if C_Calendar.SetAbsMonth then C_Calendar.SetAbsMonth(today.month, today.year) end
  local found, closed = {}, string.lower(ns.calendar.closedTitle())
  for offset = 0, 1 do
    for day = 1, 31 do
      for index = 1, C_Calendar.GetNumDayEvents(offset, day) or 0 do
        local event = C_Calendar.GetDayEvent(offset, day, index)
        local title = event and string.lower(tostring(event.title)) or ""
        if title:find(M.word, 1, true) then found[event.calendarType == "GUILD_EVENT" and "guild" or "core"] = true
        elseif title == closed then found.closed = true end
      end
    end
  end
  local out = {}
  for _, key in ipairs({ "core", "guild", "closed" }) do if found[key] then out[#out + 1] = key end end
  return #out > 0 and table.concat(out, "+") or "no"
end

local function look()
  local state, answers = onPage()
  note("signup", state)
  note("answers", answers)
  note("groups", ns.groupFinder and ns.groupFinder.groups and #ns.groupFinder.groups() or 0)
  local ok, calendar = pcall(inCalendar)
  if ok and calendar then note("calendar", calendar) end
  note("saved", saved(M.word) and "yes" or "no")
end
local ticking
local function tick()
  if ticking then return end
  ticking = true
  after(TICK, function()
    ticking = false
    if not watch() then return end
    for _, part in ipairs({ followPractice, look }) do
      -- While the officer's own check or a practice raid runs, the watch rests: what it would see is pretend.
      if part == followPractice or not ns.practice.active() then
        local ok, err = pcall(part)
        if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded check: " .. tostring(err)) end
      end
    end
    M.draw()
    tick()
  end)
end
function M.watchOn()
  local s = store()
  if not s then return end
  if not (type(s.watch) == "table" and s.watch.on) then s.watch = { on = true, log = {} } end
  s.watch.who, s.watch.guest, s.watch.officer = me(), ns.guestView ~= nil and ns.guestView.on(), ns.isOfficer() == true
  now = {}
  note("start", s.watch.guest and "guest" or s.watch.officer and "officer" or "player")
  note("messages", 0)
  M.open()
  tick()
end
function M.watchOff()
  local w = watch()
  if w then note("end", "off"); w.on = false end
  if M.window then M.window:Hide() end
end

-- ---------------------------------------------------------------------
-- The panel
-- ---------------------------------------------------------------------
local COLOR = { PASS = "|cff40ff40OK|r  ", FAIL = "|cffff4040FAIL|r  ", SKIP = "|cffffd100left out|r  " }
local SIGNUP = { no = "not visible", private = "private, only the core sees it", open = "open, the guild sees it" }
local CALENDAR = { no = "not there", core = "there, for the core only", guild = "there, for the guild", closed = "only the line \"recruiting closed\"",
  ["core+guild"] = "there, for the core and for the guild", ["core+closed"] = "there for the core, closed for the guild" }
function M.text()
  local s, out = store(), {}
  if M.todo then out[#out + 1] = "|cffffd100" .. M.todo .. "|r\n" end
  if watch() then
    out[#out + 1] = "|cffffd100Test night, as " .. (now.start == "guest" and "a guildmate" or "you") .. " see it|r"
    out[#out + 1] = "On Raid sign-up: " .. (SIGNUP[now.signup or ""] or "...")
    out[#out + 1] = "In the calendar: " .. (CALENDAR[now.calendar or ""] or now.calendar or "...")
    if now.start == "guest" then out[#out + 1] = "Messages that name it: " .. (now.messages or "0") end
  end
  local last = run or s and s.runs[#s.runs]
  if last then
    local passed, failed = M.count(last)
    if #out > 0 then out[#out + 1] = "" end
    out[#out + 1] = string.format("|cffffd100Practice check|r  %s%d passed, %d failed", last.done and "" or job and "running: " or "not finished: ", passed, failed)
    local from = math.max(1, #last.lines - 11)
    for i, text in ipairs(last.lines) do
      local state, words = text:match("^(%u+)|(.*)$")
      if state and (state ~= "PASS" or i >= from) then out[#out + 1] = (COLOR[state] or "") .. words end
    end
  end
  if #out == 0 then out[1] = "Press the button to start." end
  return table.concat(out, "\n")
end
local function build()
  local window = CreateFrame("Frame", "GuildedSelfCheckWindow", UIParent, "BasicFrameTemplateWithInset")
  M.window = window
  ns.skinned("frame", window, "dialog", { strip = true })
  window:SetSize(430, 360); window:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 20, -120)
  window:SetMovable(true); window:EnableMouse(true); window:SetClampedToScreen(true)
  window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
  if window.TitleText then window.TitleText:SetText("Guilded check") end
  window.text = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.text:SetPoint("TOPLEFT", window, "TOPLEFT", 20, -36); window.text:SetWidth(390); window.text:SetJustifyH("LEFT")
  window.go = ns.skinned("button", CreateFrame("Button", nil, window, "UIPanelButtonTemplate"))
  window.go:SetSize(190, 22); window.go:SetPoint("BOTTOM", window, "BOTTOM", 0, 16); window.go:SetText("Run the practice check")
  window.go:SetScript("OnClick", function() M.start() end)
end
function M.draw()
  local window = M.window
  if not window or not window:IsShown() then return end
  window.text:SetText(M.text())
  window:SetHeight(math.max(140, 90 + (tonumber(window.text:GetStringHeight()) or 200)))
  if ns.isOfficer() and not job then window.go:Show() else window.go:Hide() end
end
function M.open()
  if not M.window then build() end
  M.window:Show()
  M.draw()
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["check"] = function(args)
  if string.lower(args and args[1] or "") == "off" then M.watchOff() else M.watchOn() end
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "ADDON_ACTION_BLOCKED", "ADDON_ACTION_FORBIDDEN", "CHAT_MSG_ADDON", "CHAT_MSG_GUILD", "CHAT_MSG_OFFICER", "CHAT_MSG_PARTY", "CHAT_MSG_RAID", "CHAT_MSG_WHISPER", "CHAT_MSG_SYSTEM" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, first, second)
  if event == "PLAYER_LOGIN" then
    after(4, function() if watch() then M.watchOn() end end)
  elseif event == "ADDON_ACTION_BLOCKED" or event == "ADDON_ACTION_FORBIDDEN" then
    if string.find(tostring(first), "^Guilded") and #errors < 20 then errors[#errors + 1] = "the game refused " .. tostring(second) end
  elseif watch() then
    -- A hidden chat text can't be compared: then it says nothing either way.
    local ok, found = pcall(function() return string.find(string.lower(event == "CHAT_MSG_ADDON" and second or first), M.word, 1, true) ~= nil end)
    if ok and found then note("messages", (tonumber(now.messages) or 0) + 1) end
  end
end)
