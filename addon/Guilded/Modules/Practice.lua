-- Practice raid (owner, 1 January 2027: "can we also simulate a raid so we can do all those test"): /guilded practice
--
-- Pretend raiders, one pretend sign-up list, pretend bosses and drops, on the real pages and with the real loot code, alone or with
-- the players of the group. Nothing of it may ever reach Discord, the website, the companion or another guildmate, so:
--   1. The lists a raid writes to (SWAP) are put aside when it starts and a copy is used. The end, a /reload and a logout put the
--      real ones back before the game saves. The companion reads only what the game saved, so it never sees a practice raid.
--   2. While it runs, the gate lets messages and chat lines go to the group of this practice only. Everything else waits for the end.
--   3. It starts in a group only when everybody's own addon said yes (an older Guilded does not know the question), and it ends by
--      itself when somebody joins, when this player enters an instance, or when the officer's addon is silent.
--
-- Group:   ASK|1   an officer asks;   ON|<id>   it starts;   BEAT|<id>   still running;   OFF|<id>   over
-- Whisper: YES|1   to that officer
local _, ns = ...
ns = ns or {}
local M = {}
ns.practice = M

local PREFIX = "GuildedPractice"
local TITLE = "[TEST] Practice raid"
local ANSWER_SECONDS, BEAT_SECONDS, SILENT_SECONDS, TAIL_SECONDS, LONGEST = 4, 20, 75, 15, 2 * 3600
-- Everything a raid in Guilded writes to. Scalars too (activeRaidId).
local SWAP = { "raids", "activeRaidId", "attendance", "presence", "bosses", "loot", "epgp", "peerLedger", "events", "raidLoot", "lootDrops", "councilSession", "biddingSession" }

-- { name, role, class, status, melee or ranged, late }. Two words, as every WoW Forever name; none of them can be a real player by chance.
local RAIDERS = {
  { "Testalpha Practice", "T", "WARRIOR", "S" }, { "Testbravo Practice", "T", "DRUID", "S" }, { "Testcharlie Practice", "H", "PRIEST", "S" }, { "Testdelta Practice", "H", "SHAMAN", "S" },
  { "Testecho Practice", "H", "DRUID", "S" }, { "Testfoxtrot Practice", "H", "PRIEST", "S" }, { "Testgolf Practice", "D", "ROGUE", "S", "M" }, { "Testhotel Practice", "D", "WARRIOR", "S", "M" },
  { "Testindia Practice", "D", "ROGUE", "S", "M", "L" }, { "Testjuliet Practice", "D", "SHAMAN", "S", "M" }, { "Testkilo Practice", "D", "WARRIOR", "S", "M" }, { "Testlima Practice", "D", "DRUID", "S", "M" },
  { "Testmike Practice", "D", "MAGE", "S", "R" }, { "Testnovember Practice", "D", "MAGE", "S", "R" }, { "Testoscar Practice", "D", "WARLOCK", "S", "R" }, { "Testpapa Practice", "D", "HUNTER", "S", "R" },
  { "Testquebec Practice", "D", "HUNTER", "S", "R", "L" }, { "Testromeo Practice", "D", "WARLOCK", "S", "R" }, { "Testsierra Practice", "D", "PRIEST", "S", "R" }, { "Testtango Practice", "D", "MAGE", "S", "R" },
  { "Testuniform Practice", "D", "ROGUE", "S", "M" }, { "Testvictor Practice", "D", "HUNTER", "S", "R" }, { "Testwhiskey Practice", "D", "MAGE", "M", "R" }, { "Testxray Practice", "H", "PRIEST", "M" },
  { "Testyankee Practice", "D", "WARRIOR", "W", "M" }, { "Testzulu Practice", "D", "ROGUE", "W", "M" }
}
local AWAY = { "Testred Practice", "Testblue Practice" }
local ROLLERS = 8 -- how many pretend raiders roll for an item

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) ns.message(text) end
local function clock() return GetTime and GetTime() or time() end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, fn) end end
local function copy(value)
  if type(value) ~= "table" then return value end
  local out = {}
  for key, item in pairs(value) do out[key] = copy(item) end
  return out
end

local pretend = {}
for _, row in ipairs(RAIDERS) do pretend[string.lower(row[1])] = true end
for _, name in ipairs(AWAY) do pretend[string.lower(name)] = true end
function M.isPretend(name) return type(name) == "string" and pretend[string.lower(name)] == true end

local run      -- { id, host (name) or nil when this player leads it, with = { [name] = true }, saved, beat, started, rolled, bosses, drops, answer }
local asking   -- { yes = { [name] = true } } while the group is asked
function M.active() return run ~= nil end
function M.leads() return run ~= nil and run.host == nil end

-- The other players of the group, by the name the addon uses for them.
local function groupNames()
  local out = {}
  for _, name in ipairs(ns.groupMembers and ns.groupMembers() or {}) do if name ~= ns.playerName() then out[#out + 1] = name end end
  return out
end

-- ---------------------------------------------------------------------
-- 1. Nothing is saved
-- ---------------------------------------------------------------------
local function putAside()
  local d, saved = ns.getDb(), {}
  for _, key in ipairs(SWAP) do
    saved[key] = { d[key] }
    d[key] = copy(d[key])
  end
  return saved
end
local function putBack()
  local d = ns.getDb()
  if not (run and run.saved and d) then return end
  for _, key in ipairs(SWAP) do d[key] = run.saved[key][1] end
  for name in pairs(type(d.roster) == "table" and d.roster or {}) do if M.isPretend(name) then d.roster[name] = nil end end
  run.saved = nil
end

-- ---------------------------------------------------------------------
-- 2. Nothing is sent outside the group (Util.lua asks this before every message and chat line)
-- ---------------------------------------------------------------------
local GROUP = { PARTY = true, RAID = true, RAID_WARNING = true, INSTANCE_CHAT = true }
local function gate(channel, target, prefix)
  if not run then return prefix == PREFIX and GROUP[channel] == true end -- the tail after the end: only the word that it is over
  if GROUP[channel] then return true end
  if channel ~= "WHISPER" then return false end
  local name = ns.normalizeName(target)
  return name ~= nil and run.with[name] == true
end
local function closeGate() ns.comm.gate = gate end
local function openGate()
  after(TAIL_SECONDS, function() if not run and ns.comm.gate == gate then ns.comm.gate = nil end end)
end

-- ---------------------------------------------------------------------
-- Start and end
-- ---------------------------------------------------------------------
local function redraw()
  for _, fn in ipairs({ ns.onLootChange, ns.onCouncilChange }) do if fn then pcall(fn) end end
  if ns.raidSignup and ns.raidSignup.refreshAll then pcall(ns.raidSignup.refreshAll) end
  if ns.trades and ns.trades.refresh then pcall(ns.trades.refresh) end
  if M.draw then M.draw() end
end
local function begin(id, host, with)
  run = { id = id, host = host, with = with, beat = clock(), started = clock(), rolled = {}, bosses = 0, drops = 0 }
  run.saved = putAside()
  closeGate()
  -- What this PC knew of an older night stays out of it.
  local d = ns.getDb()
  d.raidLoot, d.lootDrops, d.councilSession, d.biddingSession = nil, nil, nil, nil
end

-- Ends it here. `tell`: the group hears it from the officer who leads.
function M.stop(tell, why)
  if not run then return false end
  local led, id = run.host == nil, run.id
  if ns.lootRoll then ns.lootRoll.session = nil end
  if ns.council then
    if ns.council.current and ns.commandHandlers.council then pcall(ns.commandHandlers.council, { "cancel" }) end
    ns.council.current = nil
  end
  if ns.getActiveRaid() then pcall(ns.runCommand, "end") end
  -- Lines still waiting for their turn belong to the practice: they never leave.
  if ns.comm.dropWaiting then ns.comm.dropWaiting() end
  if led and tell then ns.comm.send(PREFIX, "OFF|" .. id, ns.util.groupChannel(), nil, nil, "interactive") end
  putBack()
  run = nil
  openGate()
  say((why and why .. " " or "") .. L("The practice raid is over. Nothing of it was saved or sent to Discord."))
  redraw()
  return true
end

local function start()
  asking = nil
  local with = {}
  for _, name in ipairs(groupNames()) do with[name] = true end
  local id = tostring(ns.util.serverTime())
  local channel = ns.util.groupChannel()
  if channel then ns.comm.send(PREFIX, "ON|" .. id, channel, nil, nil, "interactive") end
  begin(id, nil, with)
  after(1, function()
    if not (run and run.id == id) then return end
    ns.runCommand("start " .. TITLE)
    local raid = ns.getActiveRaid()
    if not raid then M.stop(true) return end
    raid.test, raid.practice, raid.coreId, raid.pricingContext = true, true, nil, nil
    say(string.format(L("Practice raid with %d pretend raiders. Nothing of it is saved or sent to Discord, and the guild sees nothing."), #RAIDERS))
    M.open()
    redraw()
  end)
  M.tick(id)
end

function M.ask()
  if run then M.open() return false end
  if not ns.isOfficer() then say(L("Only officers can start a practice raid.")) return false end
  if ns.getActiveRaid() or (ns.council and ns.council.current) or (ns.lootRoll and ns.lootRoll.session) then say(L("A raid or an item is still open. End it first.")) return false end
  if ns.util.inInstance and ns.util.inInstance() then say(L("Leave the dungeon or raid first.")) return false end
  if asking then return false end
  if #groupNames() == 0 then start() return true end
  asking = { yes = {} }
  ns.comm.send(PREFIX, "ASK|1", ns.util.groupChannel(), nil, nil, "interactive")
  say(L("Asking the group..."))
  after(ANSWER_SECONDS, function()
    if not asking then return end
    local missing = {}
    for _, name in ipairs(groupNames()) do if not asking.yes[name] then missing[#missing + 1] = name end end
    if #missing > 0 then
      asking = nil
      say(string.format(L("No practice raid: %s has no Guilded with the practice raid, or is busy. Everybody in the group needs it."), table.concat(missing, ", ")))
      return
    end
    start()
  end)
  return true
end

-- ---------------------------------------------------------------------
-- The pretend raiders
-- ---------------------------------------------------------------------
local function random(low, high) return math.random(low, high) end
-- They roll for the open item, one after the other; one passes. A tie that they are part of is rolled too.
local function pretendRolls()
  local session = ns.council and ns.council.current
  if session and session.open and session.kind == "roll" and not run.rolled[session.id] then
    run.rolled[session.id] = true
    for i = 1, ROLLERS do
      local name, off = RAIDERS[6 + i][1], i % 4 == 0
      after(random(2, 12), function()
        if not (run and ns.council.current == session and session.open) then return end
        if i == ROLLERS then ns.council.addResponse(name, "pass", "") return end
        ns.council.addRoll(name, random(1, off and 99 or 100), 1, off and 99 or 100)
      end)
    end
  end
  local again = ns.lootRoll and ns.lootRoll.session
  for name in pairs(again and again.players or {}) do
    if M.isPretend(name) and not again.values[name] then ns.lootRoll.receive(name, random(1, 100), 1, 100) break end
  end
end

function M.boss()
  if not M.leads() then return false end
  run.bosses = run.bosses + 1
  ns.runCommand("boss " .. string.format(L("Practice boss %d"), run.bosses))
  return true
end

-- The first thing in the bags that can be traded, so that the Trade button can be tried. Without one: an item that exists nowhere.
local function bagItem()
  local get = C_Container and C_Container.GetContainerItemInfo
  if not get then return nil end
  for bag = 0, 4 do
    for slot = 1, C_Container.GetContainerNumSlots(bag) or 0 do
      local ok, info = pcall(get, bag, slot)
      if ok and type(info) == "table" and info.isBound == false and type(info.hyperlink) == "string" and not run["used" .. bag .. ":" .. slot] then
        run["used" .. bag .. ":" .. slot] = true
        return info.hyperlink
      end
    end
  end
  return nil
end
function M.drop(seconds)
  if not M.leads() then return false end
  run.drops = run.drops + 1
  local link = bagItem()
  local item = link or string.format("[%s]", string.format(L("Practice sword %d"), run.drops))
  ns.loot.recordDrop(item, link and ns.playerName() or nil, "practice" .. run.drops, 4)
  say(string.format(link and L("%s drops. It is really in your bags, so you can trade it to the winner.") or L("%s drops (a pretend item: nothing in your bags can be traded)."), item))
  if ns.openToolsPage then ns.openToolsPage("Council") end
  ns.council.startRolls(item, type(seconds) == "number" and seconds or 30)
  return true
end

-- The sign-up page's pretend raid (RaidSignup.lua adds it to its own list only; the calendar never hears of it).
function M.signup()
  if not run then return nil end
  local at = ns.util.serverTime()
  local rows = {}
  for i, r in ipairs(RAIDERS) do rows[i] = { r[1], r[2], r[3], r[4], at - 90000 + i, r[5] or "", r[6] } end
  return { id = "practice", title = TITLE, at = run.at or at + 86400, endsAt = (run.at or at + 86400) + 3 * 3600, core = "", signups = rows, out = { AWAY[1] }, silent = nil,
    seats = { t = 2, h = 5, d = 18 }, practice = true }
end
function M.answerOf() return run and run.answer or nil end
function M.answer(status, role, late)
  if not run then return false end
  run.answer = { status = status, role = role, at = ns.util.serverTime(), name = ns.playerName(), late = late }
  say(L("Practice: your answer shows on this page only."))
  if ns.raidSignup then ns.raidSignup.refreshAll() end
  return true
end

-- ---------------------------------------------------------------------
-- Once a second while it runs
-- ---------------------------------------------------------------------
function M.tick(id)
  after(1, function()
    if not (run and run.id == id) then return end
    local t = clock()
    if t - run.started > LONGEST then M.stop(true) return end
    if run.host then
      if t - run.beat > SILENT_SECONDS then M.stop(false, string.format(L("%s is gone."), run.host)) return end
    else
      if t - run.beat >= BEAT_SECONDS then
        run.beat = t
        local channel = ns.util.groupChannel()
        if channel then ns.comm.send(PREFIX, "BEAT|" .. id, channel, nil, nil, "interactive") end
      end
      local ok, err = pcall(pretendRolls)
      if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded practice: " .. tostring(err)) end
    end
    M.tick(id)
  end)
end

local function receive(text, channel, address)
  local sender = ns.normalizeName(address)
  if not sender or sender == ns.playerName() or not ns.util.inMyGroup(address) then return end
  local kind, id = string.match(text, "^(%u+)|(%d+)$")
  if kind == "YES" then
    if asking and channel == "WHISPER" then asking.yes[sender] = true end
    return
  end
  if channel == "WHISPER" or not ns.isOfficerName(sender) then return end
  if kind == "ASK" then
    if run or asking or ns.getActiveRaid() or (ns.council and ns.council.current) then return end
    M.said = { to = sender, at = clock() }
    ns.comm.send(PREFIX, "YES|1", "WHISPER", ns.util.address(address), nil, "interactive")
  elseif kind == "ON" then
    -- Only after this PC said yes to that officer, a moment ago.
    if run or not M.said or M.said.to ~= sender or clock() - M.said.at > 30 or ns.getActiveRaid() then return end
    local with = {}
    for _, name in ipairs(groupNames()) do with[name] = true end
    begin(id, sender, with)
    M.tick(id)
    say(string.format(L("%s started a practice raid. Nothing of it is saved or sent to Discord."), sender))
    M.open()
    redraw()
  elseif run and run.host == sender and run.id == id then
    if kind == "BEAT" then run.beat = clock() elseif kind == "OFF" then M.stop(false) end
  end
end

-- ---------------------------------------------------------------------
-- The window
-- ---------------------------------------------------------------------
local window
local function build()
  window = CreateFrame("Frame", "GuildedPracticeWindow", UIParent, "BasicFrameTemplateWithInset")
  ns.skinned("frame", window, "dialog", { strip = true })
  window:SetSize(420, 128); window:SetPoint("TOP", UIParent, "TOP", 0, -140)
  window:SetMovable(true); window:EnableMouse(true); window:SetClampedToScreen(true)
  window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
  if window.TitleText then window.TitleText:SetText(L("Practice raid")) end
  window.text = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.text:SetPoint("TOPLEFT", window, "TOPLEFT", 20, -36); window.text:SetWidth(380); window.text:SetJustifyH("LEFT")
  local function button(text, x, fn)
    local b = ns.skinned("button", CreateFrame("Button", nil, window, "UIPanelButtonTemplate"))
    b:SetSize(122, 22); b:SetPoint("BOTTOMLEFT", window, "BOTTOMLEFT", x, 16); b:SetText(L(text)); b:SetScript("OnClick", fn)
    return b
  end
  window.boss = button("A boss dies", 20, M.boss)
  window.drop = button("An item drops", 149, M.drop)
  window.stop = button("End practice", 278, function() M.stop(true) end)
end
function M.draw()
  if not window then return end
  if not run then window:Hide() return end
  window.text:SetText(run.host and string.format(L("%s leads it. Nothing of it is saved or sent to Discord."), run.host)
    or L("Pretend raiders roll by themselves. Nothing of it is saved or sent to Discord, and the guild sees nothing."))
  for _, b in ipairs({ window.boss, window.drop }) do if run.host then b:Hide() else b:Show() end end
end
function M.open()
  if not run then return end
  if not window then build() end
  window:Show()
  M.draw()
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["practice"] = function(args)
  local what = string.lower(args and args[1] or "")
  if what == "end" or what == "stop" then if not M.stop(true) then say(L("No practice raid is running.")) end
  elseif what == "boss" then M.boss()
  elseif what == "drop" then M.drop()
  elseif what == "check" then ns.selfCheck.start()
  else M.ask() end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, { officer = true, text = "/guilded practice - a pretend raid on the real pages; nothing of it is saved or sent to Discord (practice end stops it)" })

local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_LOGOUT", "PLAYER_ENTERING_WORLD", "CHAT_MSG_ADDON", "GROUP_ROSTER_UPDATE", "GROUP_LEFT" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(function(...)
    if event == "PLAYER_LOGIN" then ns.comm.register(PREFIX)
    elseif event == "PLAYER_LOGOUT" then putBack() -- just before the game saves
    elseif event == "CHAT_MSG_ADDON" then
      local prefix, text, channel, sender = ...
      if prefix == PREFIX and ns.comm.accept(prefix, text, channel, sender, PREFIX) and channel ~= "GUILD" then receive(text, channel, sender) end
    elseif not run then return
    elseif event == "PLAYER_ENTERING_WORLD" then
      if ns.util.inInstance and ns.util.inInstance() then M.stop(true) end
    else
      for _, name in ipairs(groupNames()) do
        if not run.with[name] then M.stop(true, string.format(L("%s joined the group."), name)) return end
      end
      if run.host and not ns.util.inMyGroup(run.host) then M.stop(false, string.format(L("%s is gone."), run.host)) end
    end
  end, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded practice: " .. tostring(err)) end
end)
