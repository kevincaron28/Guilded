local S, order = {}, {}
local function scene(name, fn) S[name] = fn; order[#order + 1] = name end
local DAY = 86400
local function iso(t) return (os.date("%Y-%m-%dT%H:%M:%SZ", math.floor(t))) end
local function run(id, name, role, seconds, daysAgo, players)
  local ended = NOW - daysAgo * DAY - 3600
  return { id = "RUN-" .. id .. "-" .. ended, protocolVersion = 1, state = "COMPLETED", instanceId = id, name = name, difficultyId = 1, startedAt = ended - seconds, endedAt = ended,
    durationSec = seconds, completedBy = "boss", recorder = "Nora Lightwell", reporters = { ["Nora Lightwell"] = true }, encounters = {}, players = players, resultCardShown = true }
end
local function party(...)
  local out, roles = { ["Nora Lightwell"] = { role = "HEALER", deaths = 0, presentSec = 3600, inGuild = true, addon = true } }, { "TANK", "DPS", "DPS", "DPS" }
  for i, index in ipairs({ ... }) do out[ROSTER[index][1]] = { role = roles[i], deaths = i == 3 and 1 or 0, presentSec = 3600, inGuild = true, class = ROSTER[index][2] } end
  return out
end
local function fill()
  local db = NS.getDb()
  db.settings.setupMode = "connected"; db.settings.setupModeAuto = nil
  for i, r in ipairs(ROSTER) do
    db.roster[r[1]] = db.roster[r[1]] or {}
    db.roster[r[1]].inGuild, db.roster[r[1]].class, db.roster[r[1]].level = true, r[2], r[3]
  end
  db.dungeon = db.dungeon or {}; db.dungeon.runs = db.dungeon.runs or {}
  for _, r in ipairs({ run(230, "Blackrock Depths", "HEALER", 4590, 1, party(2, 5, 7, 8)), run(289, "Scholomance", "HEALER", 3616, 2, party(9, 5, 7, 10)), run(229, "Lower Blackrock Spire", "HEALER", 4084, 4, party(2, 5, 4, 8)) }) do db.dungeon.runs[r.id] = r end
  db.peerRoster = db.peerRoster or {}
  local flags = { "IL:63", "IL:61,ENCH:Head+Legs", "IL:58,ENCH:Hands", "IL:64", "IL:55,ENCH:Chest+Legs+Feet", "IL:60" }
  for i = 2, 10 do
    db.peerRoster[ROSTER[i][1]] = { identity = { level = ROSTER[i][3], class = ROSTER[i][2] }, missing = i == 5 and 1 or 0, minDurability = ({ 92, 78, 34, 100, 61, 88 })[i % 6 + 1], flags = flags[i % 6 + 1], seenAt = NOW - i * 900, at = NOW - i * 900 }
  end
  local duels = NS.duels
  if duels and duels.record then
    for k, d in ipairs({ { 1, 5 }, { 7, 5 }, { 1, 7 }, { 8, 1 }, { 9, 2 }, { 2, 9 }, { 2, 10 }, { 7, 10 }, { 12, 11 }, { 4, 13 }, { 1, 4 }, { 5, 8 } }) do
      duels.record(ROSTER[d[1]][1], ROSTER[d[2]][1], NOW - k * 7000, k % 3 == 0 and "retreat" or "knockout", { dur = 40 + k * 7, zone = "Elwynn Forest" })
    end
  end
  GuildedPublicRaids = { fetchedAt = iso(NOW - 120), raids = {} }
  for i, r in ipairs({ { "Molten Core", "Emberwatch", 1, 2, 4 }, { "Onyxia's Lair", "The Quiet Ones", 0, 1, 6 }, { "Zul'Gurub", "Second Breakfast", 1, 0, 3 } }) do
    GuildedPublicRaids.raids[i] = { title = r[1], guildName = r[2], at = iso(NOW + i * DAY), realm = "Everlook", faction = "Alliance", language = i == 2 and "fr" or "en", tanks = r[3], healers = r[4], dps = r[5], inviteUrl = "https://example.com" }
  end
  local book = NS.recipes and NS.recipes.book and NS.recipes.book()
  if book then
    local names = { [2580] = "Brown Linen Shirt", [7026] = "Linen Belt", [13510] = "Flask of the Titans", [13512] = "Flask of Supreme Power", [12640] = "Lionheart Helm", [14152] = "Robe of the Archmage", [18283] = "Biznicks 247x128 Accurascope" }
    for key, name in pairs(names) do book.names[key] = name end
    book.people[ROSTER[3][1]] = { Tailoring = { v = NOW - DAY, keys = { 2580, 7026, 14152 } }, Alchemy = { v = NOW - DAY, keys = { 13510 } } }
    book.people[ROSTER[2][1]] = { Blacksmithing = { v = NOW - DAY, keys = { 12640 } } }
    book.people[ROSTER[1][1]] = { Alchemy = { v = NOW - DAY, keys = { 13510, 13512 } } }
    book.people[ROSTER[10][1]] = { Engineering = { v = NOW - DAY, keys = { 18283 } } }
  end
  local mine = NS.craftOrders and NS.craftOrders.myName and NS.craftOrders.myName() or "Nora Lightwell"
  GuildedOrders = { at = iso(NOW - 600), orders = {
    { id = "req_flask0001", key = 13510, item = "Flask of the Titans", qty = 2, prof = "Alchemy", status = "OPEN", by = ROSTER[2][1], crafter = "", character = "", asked = "", mats = true, note = "For the raid", at = NOW - 7200 },
    { id = "req_power0002", key = 13512, item = "Flask of Supreme Power", qty = 1, prof = "Alchemy", status = "OPEN", by = ROSTER[5][1], crafter = "", character = "", asked = "Nora Lightwell", mats = false, note = "", at = NOW - 9000 },
    { id = "req_mine00001", ref = "g6a0b1c2d3", key = 14152, item = "Robe of the Archmage", qty = 1, prof = "Tailoring", status = "CLAIMED", by = mine, crafter = "Mirabelle", character = ROSTER[3][1], asked = "", mats = true, note = "", at = NOW - 20000 },
    { id = "req_mine00002", ref = "g6a0b1c2d4", key = 18283, item = "Biznicks 247x128 Accurascope", qty = 1, prof = "Engineering", status = "OPEN", by = mine, crafter = "", character = "", asked = "", mats = false, note = "", at = NOW - 40000 },
  } }
  GuildedPromotion = { updatedAt = iso(NOW - 600), fromRank = "Member", minDays = 7, minLevel = 20, minVoice = 180, requireLink = true, ready = { ROSTER[16][1], ROSTER[19][1] },
    waiting = { { name = ROSTER[21][1], why = "3 more days" } }, steps = { { fromRank = "Raider", toRank = "Veteran", minDays = 30, minLevel = 60, minRaids = 4, ready = { ROSTER[8][1] }, waiting = {} } } }
end
function START()
  fire_event("ADDON_LOADED", "Guilded"); fire_event("PLAYER_LOGIN")
  -- A window size kept from last time is there before the window is built (a moment after the login), as after a /reload.
  if SCALE and SCALE ~= 1 then NS.getSettings().panelScale = SCALE end
 ; fire_event("PLAYER_ENTERING_WORLD")
  RUN_TIMERS(10)
  if not EMPTY then
    local ok, err = pcall(fill)
    if not ok then print("fill: " .. tostring(err)); ERRORS = ERRORS or {}; ERRORS[#ERRORS + 1] = "fill: " .. tostring(err) end
    fire_event("GUILD_ROSTER_UPDATE"); RUN_TIMERS(10)
  end
  NS.commandHandlers["menu"]()
end
local function closeAll()
  for _, f in ipairs(FRAMES) do if f:GetParent() == UIParent and f:IsShown() then f:Hide() end end
end
local function page(name, after)
  return function() closeAll(); NS.openToolsPage(name); RUN_TIMERS(1, 1); if after then after(); RUN_TIMERS(1, 1) end end
end
local function popup(fn) return function() closeAll(); fn(); RUN_TIMERS(1, 1) end end
local function press(label)
  for _, f in ipairs(FRAMES) do
    if f:IsVisible() and f.GetText and f:GetObjectType() == "Button" and f:GetText() and f:GetText():find(NS.L and NS.L(label) or label, 1, true) then f:Click(); return true end
  end
  error("no button " .. label)
end
for _, p in ipairs({ "Home", "Me", "Guild overview", "Standings", "Dungeon board", "Role grades", "Duels", "Dungeons", "Dungeon runs", "Guild groups",
  "Open raids", "Ready", "Reserves", "Signups", "Raid", "Loot", "Council", "Crafting", "Layer invite", "Gear", "Calendar", "EPGP", "Local guild", "Officer tools", "Tools", "Info" }) do
  scene("page-" .. p:lower():gsub("%s+", "-"), page(p))
end
-- Raid sign-up: a full 40-player raid, one nobody answered yet, one with no size set, and an event that is only in the game's calendar.
local function signups(pick) return page("Signups", function() local view = NS.raidSignup.view; for _, e in ipairs(NS.raidSignup.events()) do if e.title == pick then NS.raidSignup.open(e) end end; assert(view.entry.title == pick, pick) end) end
scene("page-signups-forty", signups("Onyxia's Lair"))
scene("page-signups-empty", signups("Molten Core"))
scene("page-signups-no-size", signups("Hyjal Summit"))
scene("page-signups-calendar", page("Signups", function()
  local db = NS.getDb()
  local kept = db.calendarEvents
  db.calendarEvents = { events = { { ref = "900", title = "Guild picnic", startsAt = NOW + 2 * DAY, invites = { { name = ROSTER[2][1], class = ROSTER[2][2], status = "ACCEPTED" }, { name = ROSTER[5][1], class = ROSTER[5][2], status = "ACCEPTED" }, { name = ROSTER[7][1], status = "TENTATIVE" }, { name = ROSTER[9][1], status = "DECLINED" } } } } }
  for _, e in ipairs(NS.raidSignup.events()) do if e.calendarOnly then NS.raidSignup.open(e) end end
  db.calendarEvents = kept
end))
-- The list beside the game's own event window: Guilded's panel is the real one, the game's window a plain stand-in.
local gameWindow
local function besideCalendar(title)
  return popup(function()
    if not gameWindow then
      gameWindow = CreateFrame("Frame", nil, UIParent); gameWindow:SetSize(300, 420); gameWindow:SetFrameStrata("DIALOG")
      gameWindow:SetPoint("TOPLEFT", UIParent, "CENTER", -310, 270)
      local back = gameWindow:CreateTexture(nil, "BACKGROUND"); back:SetAllPoints(gameWindow); back:SetColorTexture(0.13, 0.12, 0.11, 1)
      gameWindow.label = gameWindow:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall"); gameWindow.label:SetPoint("TOPLEFT", gameWindow, "TOPLEFT", 14, -14); gameWindow.label:SetWidth(270)
    end
    gameWindow.label:SetText("The game's own event window stands here.")
    gameWindow:Show()
    local kept = C_Calendar and C_Calendar.GetEventInfo
    C_Calendar = C_Calendar or {}
    C_Calendar.GetEventInfo = function() return { title = title } end
    NS.raidSignup.showSignupPanel(gameWindow)
    C_Calendar.GetEventInfo = kept
  end)
end
scene("calendar-signups", besideCalendar("Chillhowl 10"))
scene("calendar-signups-forty", besideCalendar("Onyxia's Lair"))
scene("calendar-signups-empty", besideCalendar("Molten Core"))
scene("calendar-signups-unknown", besideCalendar("Guild picnic"))
-- A new event: Guilded's choices for the raid the bot will make, an open raid and a core's.
local function choices(core)
  return popup(function()
    besideCalendar("New event")(); if GuildedSignupPanel then GuildedSignupPanel:Hide() end
    local box = { text = core and ("Core: " .. core) or "" }
    function box:GetText() return self.text end
    function box:SetText(text) self.text = text end
    local loot = GuildedLoot
    GuildedLoot = { cores = { { name = "Pull Before Ready" } } }
    CalendarCreateEventDescriptionEdit = box
    NS.calendar.showPanel(gameWindow)
    CalendarCreateEventDescriptionEdit, GuildedLoot = nil, loot
  end)
end
scene("calendar-choices", choices())
scene("calendar-choices-core", choices("Pull Before Ready"))
-- Who runs which version, before anybody was heard and with a guild on three versions (two pages, asked a moment ago).
scene("page-versions", page("Officer tools", function() press("Who runs which version") end))
scene("page-versions-heard", page("Officer tools", function()
  local real = NS.addonVersion
  NS.addonVersion = function() return "10.4.0" end
  for i = 1, 22 do NS.addonCheck.heard(ROSTER[i][1], i % 5 == 0 and "10.2.1" or i % 3 == 0 and "10.3.0" or NS.addonVersion(), true) end
  for i, row in ipairs(NS.addonCheck.model().rows) do if row.at and NS.getDb().addonVersions[row.name] then NS.getDb().addonVersions[row.name].at = NOW - (i % 4) * DAY end end
  NS.addonCheck.ask(); NS.addonCheck.draw(); NS.addonVersion = real
end))
scene("page-versions-back", page("Officer tools", function() press("Back") end))
-- The whole guild with raids this PC recorded: the Last raid column and the page buttons.
scene("page-standings-guild", page("Standings", function()
  local db = NS.getDb()
  local function iso(at) return date("!%Y-%m-%dT%H:%M:%SZ", at) end
  local kept = { db.raids, db.attendance }
  db.raids = { { id = "p1", title = "Barrow Deeps", startedAt = iso(NOW - 8 * DAY) }, { id = "p2", title = "Chillhowl 10", startedAt = iso(NOW - DAY) } }
  db.attendance = { p1 = {}, p2 = {} }
  for i = 1, 16 do db.attendance[i % 4 == 0 and "p1" or "p2"][ROSTER[i][1]] = { status = i == 6 and "LATE" or "PRESENT" } end
  NS.windowState().standingsCoreId = ""; NS.openToolsPage("Standings"); db.raids, db.attendance = kept[1], kept[2]
end))
scene("page-crafting-mine", page("Crafting", function() press("My requests") end))
scene("page-crafting-guild", page("Crafting", function() press("Craft for the guild") end))
scene("page-crafting-advanced", page("Crafting", function() press("Advanced") end))
-- The Post a group form, from the list each time.
local function postForm(after) return page("Guild groups", function() NS.groupFinder.view.mode = "list"; NS.groupFinder.refreshView(); press("Post a group"); if after then after() end end) end
scene("page-guild-groups-post", postForm())
-- A join and a post that are not on Discord yet, on a PC without the companion.
scene("page-guild-groups-waiting", page("Guild groups", function()
  NS.raidSignup.hasApp = function() return false end
  NS.groupFinder.answer(NS.groupFinder.groups()[1], "JOIN", "TANK"); NS.groupFinder.answer(NS.groupFinder.groups()[2], "LEAVE")
  NS.groupFinder.post({ dungeon = "brd", role = "TANK" }); NS.groupFinder.refreshView()
end))
scene("page-guild-groups-post-pvp", postForm(function() press("Battleground"); press("Next") end))
scene("page-guild-groups-post-world-pvp", postForm(function() press("World PvP") end))
scene("window-roster-admin", popup(function() NS.openRosterAdmin() end))
scene("window-promotion", popup(function() NS.promotion.open() end))
scene("window-invites", popup(function() NS.inviteQueue.open() end))
for i = 1, 5 do scene("window-first-run-" .. i, popup(function() NS.firstRunSetup.open(); NS.firstRunSetup.go(i) end)) end
-- The guild leader's pages, in a guild without the bot yet; "-done" after saving a loot rule and adding a raid night.
local calendarDay = {}
local function leader(step, after)
  return popup(function()
    local db = NS.getDb()
    GuildedStandings, GuildedLoot, GuildedRaids, db.standings, db.lootRules, db.officerBridge, db.calendarEvents = nil, nil, nil, nil, nil, nil, nil
    db.setupWizard, db.localGuild, db.settings.activeCore, db.settings.setupMode, calendarDay = nil, nil, nil, "local", {}
    C_DateAndTime = { GetCurrentCalendarTime = function() local t = os.date("!*t", NOW); return { year = t.year, month = t.month, monthDay = t.day, hour = t.hour, minute = t.min } end }
    local event = {}
    C_Calendar = { OpenCalendar = function() end, SetAbsMonth = function() end, CanAddEvent = function() return true end, GetNumDayEvents = function() return #calendarDay end,
      GetDayEvent = function(_, _, i) return calendarDay[i] end, CreateGuildSignUpEvent = function() event = { calendarType = "GUILD_EVENT", startTime = {} } end,
      EventSetTitle = function(t) event.title = t end, EventSetDescription = function() end, EventSetType = function() end,
      EventSetDate = function(m, d, y) event.startTime.month, event.startTime.monthDay, event.startTime.year = m, d, y end,
      EventSetTime = function(h, m) event.startTime.hour, event.startTime.minute = h, m end, AddEvent = function() calendarDay[#calendarDay + 1] = event end }
    if step == 0 then NS.firstRunSetup.open() else NS.leaderSetup.open(); NS.firstRunSetup.go(step) end
    if after then after(); NS.firstRunSetup.render() end
  end)
end
scene("window-leader-0-question", leader(0))
scene("window-leader-1-bot", leader(1))
scene("window-leader-2-loot", leader(2))
scene("window-leader-2-loot-done", leader(2, function() NS.leaderSetup.saveLoot("RESERVE", NS.L("Main raid")) end))
scene("window-leader-3-raid", leader(3))
scene("window-leader-3-raid-done", leader(3, function() NS.leaderSetup.addRaid(NS.L("Raid night")) end))
-- As the guild master: only they pick the officer ranks (Modules/OfficerRanks.lua).
local function asGuildMaster(fn)
  return function()
    local rank, set = GetGuildInfo, NS.getSettings()
    local kept = { set.officerRanks, set.officerShare }
    GetGuildInfo = function() return "Pull Before Ready", "Guild Master", 0 end
    fn()
    GetGuildInfo, set.officerRanks, set.officerShare = rank, kept[1], kept[2]
  end
end
scene("window-leader-4-officers", asGuildMaster(leader(4, function() NS.officerRanks.setRank(2, true) end)))
scene("window-leader-4-officers-look", leader(4))
scene("window-leader-5-share", leader(5))
scene("window-leader-member", popup(function() local rank = NS.isOfficer; NS.isOfficer = function() return false end; NS.getDb().setupWizard = nil; NS.firstRunSetup.open(); NS.isOfficer = rank end))
-- Items to hand over (Modules/Trades.lua): three this player carries, two that others hold.
scene("window-trades", popup(function()
  local function epic(id, name) return "|cffa335ee|Hitem:" .. id .. "::|h[" .. name .. "]|h|r" end
  for _, t in ipairs({ { 12640, "Lionheart Helm", "Nora Lightwell", 2, 20 }, { 18814, "Choker of the Fire Lord", "Nora Lightwell", 5, 95 }, { 17063, "Band of Accuria", "Nora Lightwell", 2, 45 },
    { 16921, "Halo of Transcendence", ROSTER[7][1], 3, 60 }, { 18832, "Brutality Blade", ROSTER[8][1], 9, 130 } }) do
    NS.loot.addTrade({ link = epic(t[1], t[2]), holder = t[3], winner = ROSTER[t[4]][1], at = NOW - t[5] * 60 })
  end
  NS.trades.open()
end))
scene("window-setup", popup(function() NS.options.openSetup() end))
scene("window-backup", popup(function() NS.commandHandlers["backup"]() end))
scene("window-restore", popup(function() NS.commandHandlers["restore"]({}) end))
scene("window-paste", popup(function() NS.showPasteBox("Import soft reserves", "Paste the export from softres.it, then press Import.", function() end) end))
scene("window-copy", popup(function() NS.showCopyText("/gpromote " .. ROSTER[16][1], "Copy, then paste in chat", function() end) end))
scene("window-companion", popup(function() NS.companionLink.openCopyWindow() end))
local function whisper(prefix, text, channel, who) fire_event("CHAT_MSG_ADDON", prefix, text, channel, who or ROSTER[2][1]) end
scene("popup-help-incoming", popup(function()
  local h = NS.callForHelp
  local zone = "Tanaris"
  GetRealZoneText, GetZoneText, GetSubZoneText = function() return zone end, function() return zone end, function() return "Gadgetzan" end
  h.receive(h.encode({ id = "abc123", level = 54, mapId = 1446, x = 0.514, y = 0.287, zone = zone, subzone = "Gadgetzan", attackers = { { name = "Skullbash", class = "WARRIOR", level = 60, faction = "Horde" }, { name = "Zapzul", class = "SHAMAN", level = 58, faction = "Horde" } }, time = NOW }), ROSTER[6][1], "GUILD")
end))
scene("popup-layer", popup(function() NS.layerInvite.show({ key = "k", id = "1", name = ROSTER[7][1], zone = "Winterspring", at = NOW, state = "open", continent = 1 }) end))
scene("menu-quick", popup(function()
  for _, f in ipairs(FRAMES) do if f:GetName() == "GuildedMinimapButton" then f:Show(); f:GetScript("OnClick")(f, "RightButton"); return end end
  error("no minimap button")
end))
scene("window-game-options-officers", asGuildMaster(popup(function() GuildedOptionsPanel:ClearAllPoints(); GuildedOptionsPanel:SetPoint("CENTER"); GuildedOptionsPanel:SetSize(660, 560); GuildedOptionsPanel:Show(); press("Officers") end)))
scene("window-game-options", popup(function() GuildedOptionsPanel:ClearAllPoints(); GuildedOptionsPanel:SetPoint("CENTER"); GuildedOptionsPanel:SetSize(660, 560); GuildedOptionsPanel:Show() end))
scene("popup-duel-card", popup(function() NS.duels.showCard(NS.duels.sampleCard(), true) end))
scene("popup-run-result", popup(function() local _, r = next(NS.getDb().dungeon.runs); NS.runResults.show(r) end))
scene("popup-raid-supplies", popup(function() NS.raidSupplies.open() end))
scene("popup-raid-supplies-covered", popup(function()
  for _, item in ipairs(NS.raidSupplies.view().items) do NS.raidSupplies.offer("r1", item.id, item.mine + item.left) end
  NS.raidSupplies.open(); NS.getDb().supplyAnswers = nil
end))
-- The Hardcore page: before Hardcore opens, empty on a Hardcore character, and full of made-up names (its own example, never saved).
local function hardcorePage(on, example, fn)
  return function()
    closeAll()
    C_GameRules = { IsHardcoreActive = function() return on end }
    NS.getDb().graveyard = nil
    if on then NS.hardcore.login() end
    if fn then fn() end
    NS.graveyard.open(example); RUN_TIMERS(1, 1)
    C_GameRules, NS.getDb().graveyard, NS.getDb().hardcore = nil, nil, nil
  end
end
scene("page-hardcore-before", hardcorePage(false))
scene("page-hardcore-empty", hardcorePage(true))
scene("page-hardcore-sample", hardcorePage(true, true))
scene("popup-raid-recap", popup(function() NS.raidRecap.show(NS.raidRecap.sample()) end))
-- Two real nights through the game's events, so the arrows and the "last time" line show too.
scene("popup-raid-recap-close", popup(function()
  local me = NS.playerName()
  local function night(at, bosses) return { by = me, instanceId = 249, instance = "Onyxia's Lair", difficultyId = 0, startedAt = at - 3900, lastAt = at, size = 10, guild = 10, bosses = bosses, people = {}, loot = {} } end
  local tonight = night(NOW - 900, { { id = 1084, name = "Onyxia", wipes = 6, bestPct = 0.034 } })
  for i = 1, 10 do tonight.people[ROSTER[i][1]] = { class = ROSTER[i][2], guild = true } end
  NS.getDb().raidRecap = { nights = { night(NOW - 7 * DAY, { { id = 1084, name = "Onyxia", wipes = 4, bestPct = 0.31 } }), tonight } }
  NS.raidRecap.show()
end))
scene("popup-bid", popup(function() whisper("GuildedBid", "OPEN|b1|40|45|Lionheart Helm", "RAID") end))
scene("popup-council", popup(function() whisper("GuildedLC", "OPEN|c1|60|Lionheart Helm", "RAID") end))
scene("popup-council-priority", popup(function() whisper("GuildedLC", "OPENP|c2|60|120|Lionheart Helm", "RAID") end))
scene("popup-milestone", popup(function()
  for _, c in pairs(GuildedMilestones and GuildedMilestones.chars or NS.getDb().milestones and NS.getDb().milestones.chars or {}) do c.baselined = true end
  NS.milestones.reach("dungeon:preview", "preview", { kind = "dungeon", value = 1, label = "Stratholme" }); NS.milestones.offer() end))
-- An evening of loot: a running test raid, an open auction with bids, then the council on the next item.
scene("page-raid-running", page("Raid", function() NS.commandHandlers["sim"]({ "start" }) end))
-- The fair bench under the raid night check: two core raids, more damage dealers than places, one of them waiting again.
local function benchPage(press2)
  return page("Raid", function()
    local function iso(at) return date("%Y-%m-%dT%H:%M:%SZ", at) end
    local function row(i, role, out, of, now) return { ROSTER[i][1], role, ROSTER[i][2], out, of, now or "" } end
    GuildedFairBench = {
      { id = "b1", title = "Hyjal Summit", at = iso(NOW + 2 * DAY), nights = 8, signed = { T = 2, H = 4, D = 9 }, places = { T = 2, H = 3, D = 6 },
        players = { row(3, "D", 3, 8, "W"), row(6, "D", 2, 7), row(9, "H", 1, 8), row(12, "D", 1, 5, "W") } },
      { id = "b2", title = "Chillhowl 10", at = iso(NOW + 5 * DAY), nights = 4, signed = { T = 2, H = 2, D = 5 }, places = { T = 2, H = 2, D = 6 }, players = {} } }
    NS.fairBench.at = 1; NS.fairBench.refresh()
    if press2 then press("Next raid") end
  end)
end
scene("page-raid-bench", benchPage())
scene("page-raid-bench-none", benchPage(true))
scene("page-loot-bids", page("Loot", function() NS.commandHandlers["bid"]({ "start", "40", "Lionheart", "Helm" }); NS.simulateBids() end))
-- The same evening with a long list, a real raid's names and notes: two pages of bids, one of them waiting for its second press.
scene("page-loot-bids-long", page("Loot", function() NS.commandHandlers["bid"]({ "start", "40", "Lionheart", "Helm" })
  for i, name in ipairs({ "Alder Ashwood", "Mirabelle Songwind", "Thorga Wolfheart", "Bastien Mistral", "Oona Brackenfoot", "Petit Voleur", "Xalda Emberveil", "Grokdar Ironhide" }) do NS.bidding.addBid(name, 40 + (i * 7) % 5 * 15) end
  NS.windowState().lootRows.rows[1].button:GetScript("OnClick")(NS.windowState().lootRows.rows[1].button) end))
scene("page-council-open", page("Council", function() NS.commandHandlers["council"]({ "start", "Lionheart", "Helm" }); NS.simulateCouncil() end))
-- The in-game test of 10.4.0 (27 Dec 2026): each fault it found, as a scene. The core's own point pool stays on after page-epgp-core.
scene("window-promotion-waiting", popup(function()
  local p = GuildedPromotion
  p.ready, p.steps[1].ready = {}, {}
  p.waiting = { { name = ROSTER[16][1], daysLeft = 38 }, { name = ROSTER[21][1], daysLeft = 3, reason = "voice:40:180" }, { name = ROSTER[19][1], daysLeft = 5, reason = "level:18:20" } }
  p.steps[1].waiting = { { name = ROSTER[10][1], daysLeft = 38, reason = "raids:1:4" } }
  NS.promotion.open()
end))
scene("window-dungeons-small", function()
  closeAll()
  local v = NS.dungeonScorePanel
  if not v.previewSmall then v.previewSmall = v.build(UIParent, true); v.previewSmall:SetPoint("CENTER", UIParent, "CENTER") end
  -- The dungeon with the longest name is the suggestion.
  for _, profile in ipairs(NS.getDb().dungeonBoard.profiles) do
    for _, g in ipairs(profile.guidance and profile.guidance.routes or {}) do if g.next then g.next.durationSec = g.targetSec * (g.key == "109" and 1.5 or 1) end end
  end
  v.previewSmall.mode = "season"; v.previewSmall:Show(); v.previewSmall:Refresh(); RUN_TIMERS(1, 1)
end)
scene("window-dungeons-small-board", function() S["window-dungeons-small"](); NS.dungeonScorePanel.previewSmall.setTab("board"); RUN_TIMERS(1, 1) end)
scene("window-roster-over-page", function() closeAll(); NS.openToolsPage("EPGP"); NS.openRosterAdmin(); RUN_TIMERS(1, 1) end)
scene("window-roster-then-page", function() S["window-roster-over-page"](); NS.openToolsPage("Raid"); RUN_TIMERS(1, 1) end)
scene("page-epgp-core", page("EPGP", function()
  NS.getSettings().setupMode = "connected" -- the guild leader pages before it leave a guild without rules behind
  NS.getDb().lootRules = NS.getDb().lootRules or { default = "EPGP", cores = { { id = "core1", name = "Pull Before Ready", mode = "EPGP", players = {} } } }
  local core = NS.getLootRules().cores[1]
  core.pool = true; NS.getSettings().activeCore = core.name
  NS.runCommand("award \"" .. NS.playerName() .. "\" 50 Raid attendance"); NS.openToolsPage("EPGP")
end))
-- The second in-game check (28 Dec 2026): two long waiting groups open at once, scrolled to each group's end, and the longest rules line.
local function manyWaiting(at)
  return popup(function()
    GuildedPromotion.ready, GuildedPromotion.steps[1].ready = {}, {}
    local real, rows = NS.promotion.waiting, {}
    for i = 1, 135 do rows[i] = { display = ROSTER[(i - 1) % 24 + 1][1], daysLeft = 0, reason = i <= 62 and "voice:40:180" or nil } end
    NS.promotion.waiting = function() return rows end
    NS.promotion.open(); GuildedPromotionPanel.scrolled = 0; NS.promotion.scroll(at); NS.promotion.waiting = real
  end)
end
scene("window-promotion-many-first", manyWaiting(840))
scene("window-promotion-many-last", manyWaiting(9999))
scene("window-dungeons-small-provisional", function()
  local board = NS.getDb().dungeonBoard; local before = board.provisionalTargets
  board.provisionalTargets = true; S["window-dungeons-small"](); board.provisionalTargets = before
end)
-- Last, because it changes the loot system: a core that decides by loot council has its own page, here closed and waiting for the officers.
scene("page-council-rows", page("Council", function() NS.getSettings().lootMode = "COUNCIL"
  NS.commandHandlers["council"]({ "start", "Lionheart", "Helm" }); NS.council.addResponse("Oona Brackenfoot", "bis", "Helm of Wrath (76)"); NS.council.addResponse("Alder Ashwood", "bis", "Lionheart Helm (56)")
  NS.council.addResponse("Thorga Wolfheart", "up", ""); NS.council.addResponse("Petit Voleur", "os", ""); NS.council.addResponse("Bastien Mistral", "pass", ""); NS.commandHandlers["council"]({ "close" })
  NS.council.addVote("Nora Lightwell", NS.council.current.id, "Oona Brackenfoot"); NS.onLootChange(); NS.windowState().selectTabByName("Council") end))
-- The same page for a core on MS > OS +1 and for one on set prices, with nothing open: their own words, no GP box (game check, 31 Dec 2026).
for name, mode in pairs({ ["page-loot-plus1"] = "MS_OS_PLUS1", ["page-loot-priority"] = "PRIORITY" }) do
  scene(name, page("Council", function() NS.council.current = nil; NS.getSettings().lootMode = mode; NS.onLootChange(); NS.windowState().selectTabByName("Loot") end))
end
-- Rolls in chat (/roll main spec, /roll 99 off-spec), read by the officer's addon: on the Council page, and on the Reserves page for an item
-- nobody reserved.
local function chatRolls(mode, tab)
  return page(tab, function() if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
    NS.getSettings().lootMode = mode; NS.commandHandlers["rolls"]({ "Lionheart", "Helm", "30" })
    for _, r in ipairs({ { "Oona Brackenfoot", 88, 100 }, { "Alder Ashwood", 61, 100 }, { "Petit Voleur", 94, 99 }, { "Thorga Wolfheart", 17, 100 } }) do NS.council.addRoll(r[1], r[2], 1, r[3]) end
    NS.onLootChange(); NS.windowState().selectTabByName(tab) end)
end
scene("page-council-rolls", chatRolls("COUNCIL", "Council"))
-- A core on MS > OS +1: the epics that dropped, one press each; the rolls once the time is up; the game hiding the chat; the raider's popup.
local function plusOne(fn) return page("Council", function() if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
  NS.getSettings().lootMode = "MS_OS_PLUS1"; NS.getDb().lootDrops = nil; fn(); NS.onLootChange(); NS.windowState().selectTabByName("Council") end) end
local function rollLines() for _, r in ipairs({ { "Oona Brackenfoot", 88, 100 }, { "Alder Ashwood", 61, 100 }, { "Petit Voleur", 94, 99 }, { "Thorga Wolfheart", 17, 100 } }) do NS.council.addRoll(r[1], r[2], 1, r[3]) end end
scene("page-plus1-drops", plusOne(function() for i, name in ipairs({ "Lionheart Helm", "Halo of Transcendence", "Brutality Blade", "Band of Accuria" }) do NS.loot.recordDrop("|cffa335ee|Hitem:" .. 12639 + i .. "::|h[" .. name .. "]|h|r", ROSTER[i][1], "p" .. i, 4) end end))
scene("page-plus1-rolls", plusOne(function() NS.commandHandlers["rolls"]({ "Lionheart", "Helm", "30" }); rollLines(); NS.commandHandlers["council"]({ "close" }) end))
scene("page-plus1-open", plusOne(function() NS.commandHandlers["rolls"]({ "Lionheart", "Helm", "30" }); rollLines() end))
scene("page-plus1-hidden", plusOne(function() NS.commandHandlers["rolls"]({ "Lionheart", "Helm", "30" }); NS.council.current.hidden = true end))
-- The raid's loot list (Modules/RaidLoot.lua): a night of nine items, one of them rolled for by the whole raid, and the page before the first.
local function lootNight(count) return function()
  local db = NS.getDb()
  if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
  NS.getSettings().lootMode = "MS_OS_PLUS1"; db.raidLoot = { rows = {}, night = { id = "n1", owner = "Nora Lightwell", running = true, last = NOW } }
  local items = { "Lionheart Helm", "Halo of Transcendence", "Brutality Blade", "Band of Accuria", "Choker of the Fire Lord", "Onslaught Girdle", "Ancient Petrified Leaf", "Mana Igniting Cord", "Quick Strike Ring" }
  local wins = {}
  for i = 1, count do
    local rolls, who = {}, ROSTER[(i * 3) % 8 + 1][1]
    for j, member in ipairs(ROSTER) do if i % 4 ~= 0 and (i == count or j % 3 == i % 3) then rolls[#rolls + 1] = { name = member[1], spec = j > #ROSTER * 0.7 and "o" or "m", roll = math.max(2, 97 - #rolls * 5), plus = j == 4 and 1 or 0 } end end
    if rolls[1] then who = rolls[1].name end
    if rolls[1] then wins[who] = (wins[who] or 0) + 1 end
    db.raidLoot.rows["Nora Lightwell-1-" .. i] = { night = "n1", at = NOW - (count - i) * 600, by = "Nora Lightwell", player = who, spec = rolls[1] and "m" or "x", roll = rolls[1] and rolls[1].roll, plus = wins[who] or 0, item = items[i], rolls = rolls[1] and rolls or nil }
  end
  NS.onLootChange(); NS.windowState().selectTabByName("Raid loot")
end end
scene("page-raid-loot", page("Raid loot", lootNight(9)))
scene("page-raid-loot-empty", page("Raid loot", function() local raid = IsInRaid; IsInRaid = function() return true end; lootNight(0)(); IsInRaid = raid end))
scene("popup-roll", popup(function() if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end; whisper("GuildedLC", "ROLL|c9|30|Lionheart Helm", "RAID") end))
scene("page-reserves-rolls", chatRolls("RESERVE", "Reserves"))
-- A core with soft reserves: the page is listed only then.
scene("page-reserves-core", page("Reserves", function() if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
  NS.getSettings().lootMode = "RESERVE"; NS.onLootChange(); NS.windowState().selectTabByName("Reserves") end))
-- Items still to hand over and a message on the window's own line: in 10.4.0, from the fourth item on, the lines about them lay on it.
scene("page-loot-trade-waiting", page("Loot", function()
  if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
  for _, trade in ipairs(NS.loot.openTrades()) do trade.done = true end
  NS.getSettings().lootMode = "EPGP"; NS.onLootChange()
  for i, name in ipairs({ "Lionheart Helm", "Halo of Transcendence", "Brutality Blade", "Band of Accuria" }) do
    NS.loot.addTrade({ link = "|cffa335ee|Hitem:" .. 12639 + i .. "::|h[" .. name .. "]|h|r", holder = ROSTER[7][1], winner = ROSTER[i + 1][1], at = NOW - i * 20 * 60 })
  end
  NS.windowState().selectTabByName("Loot")
  NS.message(NS.L("Bidding is already running for %s. Award or cancel it first."):format("Lionheart Helm"))
end))
-- Priority loot, two raiders with exactly the same PR: they roll, with the time left in the head line.
scene("page-council-roll", page("Council", function() if NS.council.current then NS.commandHandlers["council"]({ "cancel" }) end
  NS.loot.prFor = function(name) return name == "Petit Voleur" and 1.2 or 2.75 end
  NS.getSettings().lootMode = "PRIORITY"; NS.council.startPriority("Lionheart Helm", 120, 60)
  for _, name in ipairs({ "Oona Brackenfoot", "Alder Ashwood", "Petit Voleur" }) do NS.council.addResponse(name, "want", "") end
  NS.commandHandlers["council"]({ "close" }); NS.onLootChange(); NS.windowState().selectTabByName("Council") end))
scene("window-game-options-loot-rolls", popup(function() GuildedOptionsPanel:ClearAllPoints(); GuildedOptionsPanel:SetPoint("CENTER"); GuildedOptionsPanel:SetSize(660, 560); GuildedOptionsPanel:Show(); press("Officers") end))
function SCENE_NAMES() return table.concat(order, ",") end
function RUN_SCENE(name) S[name]() end
-- The practice raid (Modules/Practice.lua), last of all because it keeps running: its window, and its pretend raid on the sign-up page.
local function practice()
  if NS.practice.active() then return end
  local members = NS.groupMembers
  NS.groupMembers = function() return { NS.playerName() } end -- alone: nobody has to answer
  NS.practice.ask()
  NS.groupMembers = members
end
scene("window-practice", popup(function() practice(); NS.practice.open() end))
scene("page-signups-practice", page("Signups", function() practice(); for _, e in ipairs(NS.raidSignup.events()) do if e.practice then NS.raidSignup.open(e) end end end))
-- The check that plays it by itself (Modules/SelfCheck.lua): the watch, and a finished run with one fault.
scene("window-check", popup(function()
  NS.getDb().selfCheck = { runs = { { done = true, kind = "alone", lines = { "PASS|The practice raid starts", "PASS|Raid sign-up shows the pretend raid with its 26 names", "PASS|The boss kill is counted",
    "PASS|Item 3: the roll window opens", "PASS|Item 3: your own roll is read from the game and counted", "PASS|Item 3: it closes by itself when the time is over",
    "FAIL|Item 3: the list is in order: main spec, fewest +1, highest roll", "PASS|Item 3: the award is on the loot list with its +1", "PASS|You now have +1", "PASS|Your own raids and loot are as before",
    "PASS|No pretend name is left in the saved data", "PASS|Messages to the guild flow again", "PASS|No error and no refused action" } } } }
  NS.selfCheck.watchOn()
  NS.selfCheck.todo = "Stand next to Cora Ironvale, press Trade, and accept it in both windows."
  NS.selfCheck.draw()
end))
