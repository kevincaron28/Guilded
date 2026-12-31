-- Guild leader setup (NV3, 26 Dec 2026): five pages inside the first-run window (Modules/FirstRunSetup.lua) for whoever runs the
-- guild: add the Discord bot, pick the loot rule, put the first raid night in the guild calendar, pick the officer ranks, tell the guild.
--
--   /guilded setup leader      open it any time (guild leader and officers)
--
-- The welcome page asks "Do you lead a guild?" only when this character is a guild officer, has not answered yet and the guild is
-- not set up already; everybody else keeps the member window as it is. Nothing opens by itself for it, nothing is written in chat
-- at login. The guild chat line and the calendar event go out only from a press of their own button. An addon cannot open a web
-- page or see Discord, so the bot page shows the officer page's address to copy, and "connected" means that Discord data arrived.
local _, ns = ...
ns = ns or {}
local M = {}
ns.leaderSetup = M

local DAY = 86400
local MODES = { "EPGP", "COUNCIL", "RESERVE", "PRIORITY", "MS_OS_PLUS1" }
-- The same words as the Local guild page (Minimap.lua).
local MODE_HELP = {
  EPGP = "GP bids: players earn EP for raiding and bid GP on each item; the highest bid wins and pays it.",
  COUNCIL = "Loot council: raiders answer BiS, upgrade or off-spec, and officers decide who gets the item.",
  RESERVE = "Soft reserves: players reserve items before the raid; when one drops, its reservers roll (SR = how many each).",
  PRIORITY = "EPGP priority: every item has a set GP price; it goes to the highest PR (EP/GP) of those who want it.",
  MS_OS_PLUS1 = "MS > OS rolls, +1: main spec before off-spec; whoever won less in this raid goes first, and a tie is rolled.",
}

M.STEPS = { "bot", "loot", "raid", "officers", "share" }
M.TITLES = {
  bot = "Add the Discord bot",
  loot = "Choose your loot rule",
  raid = "Plan the first raid night",
  officers = "Your officers",
  share = "Tell your guild",
}
-- The page with the "Add Guilded to your Discord" button: what the bot does and asks for is on it, and it can be typed on a phone.
M.PAGE = "https://guildedwow.com/guide/officers/"
M.PAGE_FR = "https://guildedwow.com/fr/guide/officers/"

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) if ns.message then ns.message(text) end end
local function db() return ns.getDb and ns.getDb() end
local function settings() return ns.getSettings and ns.getSettings() end
local function now() return ns.util.serverTime() end
local function good(text) return "|cff33ff33" .. text .. "|r" end

-- Kept beside the member setup's own state (GuildedDB.setupWizard): { no, done, sharedAt, raid = { title, at } }.
local function state()
  local d = db()
  if not d then return {} end
  if type(d.setupWizard) ~= "table" then d.setupWizard = {} end
  if type(d.setupWizard.leader) ~= "table" then d.setupWizard.leader = {} end
  return d.setupWizard.leader
end

-- ---------------------------------------------------------------------
-- Who is asked, and what is done already
-- ---------------------------------------------------------------------
function M.leads() return ns.isOfficer ~= nil and ns.isOfficer() == true end

-- Discord data of this guild reached the game: only the bot sends it, through the companion or another officer.
function M.botConnected()
  if type(GuildedStandings) == "table" and type(GuildedStandings.updatedAt) == "string" then return true end
  local d = db()
  if not d then return false end
  if type(d.officerBridge) == "table" and type(d.officerBridge.snapshot) == "table" then return true end
  local s = d.standings
  return type(s) == "table" and s.from == "companion" and not s.localPublish and s.updatedAt ~= nil
end

local function inGameOnly() return ns.isInGameOnly ~= nil and ns.isInGameOnly() == true end

-- The raid team the loot rule belongs to: the selected one, else the first one made on this PC.
function M.core()
  if not (inGameOnly() and ns.localGuild) then return nil end
  local selected = ns.loot and ns.loot.core and ns.loot.core()
  if selected and selected.localOnly then return selected end
  local rules = ns.localGuild.rules()
  return rules and rules.cores[1] or nil
end

-- The guild's loot rules in one line, or nil.
function M.lootSummary()
  local cores
  if inGameOnly() then cores = { M.core() }
  else
    local rules = ns.getLootRules and ns.getLootRules()
    cores = rules and rules.cores or {}
  end
  local out = {}
  for i = 1, math.min(3, #cores) do
    out[i] = string.format("%s (%s)", tostring(cores[i].name or "?"), ns.loot and ns.loot.label and ns.loot.label(cores[i].mode) or tostring(cores[i].mode))
  end
  return out[1] and table.concat(out, ", ") or nil
end

-- The next raid night Guilded knows about: from Discord, or a guild event read from the game calendar.
function M.nextRaid()
  local best
  local function consider(title, at)
    if type(at) == "number" and at >= now() and (not best or at < best.at) then best = { title = tostring(title or "?"), at = at } end
  end
  local raids = ns.calendar and ns.calendar.discordRaids and ns.calendar.discordRaids() or {}
  for _, raid in ipairs(raids) do consider(raid.title, raid.cal or raid.at) end
  -- (31 Dec 2026) A raid moved on Discord from 7:00 to 19:00 still showed 07:00 here: the calendar read before the move held the
  -- old hour. An event that is one of the Discord raids is left out: Discord knows its hour. The calendar cuts a title at 30 letters.
  local function known(event)
    local title = string.lower(tostring(event.title or "")):sub(1, 30)
    for _, raid in ipairs(raids) do
      if raid.gref and raid.gref == tostring(event.ref) or event.botRaidId and event.botRaidId == raid.id then return true end
      if title == string.lower(raid.title):sub(1, 30) and type(event.startsAt) == "number" and math.abs(event.startsAt - (raid.cal or raid.at)) < 24 * 3600 then return true end
    end
    return false
  end
  local d = db()
  for _, event in ipairs(d and type(d.calendarEvents) == "table" and d.calendarEvents.events or {}) do
    local marked = ns.calendar and ns.calendar.isMarked and ns.calendar.isMarked(event.title)
    if (event.kind == nil or event.kind == "RAID") and not marked and not known(event) then consider(event.title, event.startsAt) end
  end
  return best
end

-- The night added from this window, while it is still ahead: its record, and whether the game's calendar shows it.
local function added()
  local raid = state().raid
  if type(raid) ~= "table" or type(raid.at) ~= "number" or raid.at < now() then return nil end
  -- Reading the calendar moves it to this month: never under a calendar the player has open.
  local busy = CalendarFrame and CalendarFrame.IsShown and CalendarFrame:IsShown()
  local ok, there = false, false
  if not busy and ns.calendar and ns.calendar.alreadyInGame then ok, there = pcall(ns.calendar.alreadyInGame, { id = "", title = raid.title, at = raid.at }) end
  if ok and there then raid.seen = true end
  return raid, raid.seen == true
end

function M.stepDone(key)
  if key == "bot" then return M.botConnected() end
  if key == "loot" then return M.lootSummary() ~= nil end
  if key == "raid" then
    local raid, there = added()
    return (raid ~= nil and there) or M.nextRaid() ~= nil
  end
  if key == "officers" then return ns.officerRanks ~= nil and ns.officerRanks.isShared() end
  return key == "share" and state().sharedAt ~= nil
end

-- The question on the welcome page.
function M.asks()
  if not M.leads() then return false end
  local st = state()
  if st.no or st.done then return false end
  return not (M.stepDone("bot") and M.stepDone("loot"))
end
function M.decline() state().no = true end
function M.finish() state().done = true end
function M.handles(key) return M.TITLES[key] ~= nil end

-- ---------------------------------------------------------------------
-- The first raid night
-- ---------------------------------------------------------------------
function M.hasCalendar()
  return type(C_Calendar) == "table" and type(C_Calendar.CreateGuildSignUpEvent) == "function" and type(C_Calendar.AddEvent) == "function"
    and ns.calendar ~= nil and ns.calendar.createEvent ~= nil
end

local plan -- { day = days ahead, minutes = minutes after midnight }
local function planned() plan = plan or { day = 7, minutes = 20 * 60 }; return plan end
function M.move(days, minutes)
  local p = planned()
  p.day = math.max(0, math.min(28, p.day + (days or 0)))
  p.minutes = (p.minutes + (minutes or 0)) % 1440
end

-- The calendar's hours are what everybody reads there (Calendar.lua), so the chosen day and hour go in as they are shown.
function M.planEpoch()
  local p, cal = planned(), ns.calendar
  local day = cal.serverClock(now() + p.day * DAY)
  return cal.wallEpoch(cal.wallText({ year = day.year, month = day.month, monthDay = day.monthDay, hour = math.floor(p.minutes / 60), minute = p.minutes % 60 }))
end
local function dayText(epoch)
  local clock = ns.calendar.serverClock(epoch)
  local noon = time({ year = clock.year, month = clock.month, day = clock.monthDay, hour = 12 })
  return string.format("%s %d %s", L(date("%a", noon)), clock.monthDay, L(date("%b", noon)))
end
local function hourText(epoch)
  local clock = ns.calendar.serverClock(epoch)
  return string.format("%02d:%02d", clock.hour, clock.minute)
end

-- From the click on the button only (the game refuses an event added without one).
function M.addRaid(title)
  title = tostring(title or ""):gsub("[|%c]", ""):match("^%s*(.-)%s*$")
  if title == "" then title = L("Raid night") end
  local at = M.planEpoch()
  if not at or at < now() then say(L("Pick a day and an hour that are still ahead.")) return false end
  local ok, problem = ns.calendar.createEvent({ id = "", title = title, at = at, cal = at, plain = true, eventType = 0,
    note = L("Planned with Guilded. Sign up here so we know who comes.") })
  if not ok then say(L("Could not create the event: ") .. L(tostring(problem))) return false end
  -- The calendar keeps the first 30 characters of a title.
  state().raid = { title = string.sub(title, 1, 30), at = at }
  return true
end

-- ---------------------------------------------------------------------
-- The loot rule and the guild line
-- ---------------------------------------------------------------------
function M.saveLoot(mode, name)
  if not (MODE_HELP[mode] and ns.localGuild) then return false end
  local core = M.core()
  if not core then
    if not ns.localGuild.create(name) then return false end -- it says why
    core = M.core()
  end
  if not core then return false end
  local s = settings()
  if s then s.activeCore = core.id end
  return ns.localGuild.configure(core.id, mode, core.reserves or 1)
end

function M.shareText()
  return L("We use Guilded for our raids, our loot and our dungeon runs. The addon is free: guildedwow.com/guide/start")
end

local sharedNow = false
function M.share()
  if sharedNow then return false end
  local send = (C_ChatInfo and C_ChatInfo.SendChatMessage) or SendChatMessage
  ns.guardedCall = { name = "SendChatMessage (leader setup Share)" }
  local ok, err = true, false
  if type(send) == "function" and not ns.util.chatLocked() then ok, err = pcall(send, M.shareText(), "GUILD") end
  ns.guardedCall = nil
  if not ok or err == false then
    say(L("The game does not allow chat messages right now. Try again in a moment."))
    return false
  end
  sharedNow = true
  state().sharedAt = now()
  return true
end

-- ---------------------------------------------------------------------
-- Text of each step (the window shows the lines as one block)
-- ---------------------------------------------------------------------
function M.body(key)
  if key == "bot" then
    if M.botConnected() then
      return { good(L("Your guild's Discord data reaches the game: the bot is connected.")), L("Nothing to do here. Press Next.") }
    end
    return {
      L("The free Guilded bot brings raid sign-ups, standings and polls to your guild's Discord. No Discord? Press Next: the rest works in game."),
      L("1) Click the box, press Ctrl+C and paste the address in your browser. The first button on that page adds the bot; you need the Manage Server permission."),
      L("2) In your Discord server, type /setup start and pick your language, roles and channels."),
      L("3) Basic raid sign-ups and dungeon groups work right away. Addon sync, EP/GP and leaderboards open once your server is approved."),
    }
  elseif key == "loot" then
    if not inGameOnly() then
      local rules = M.lootSummary()
      return { rules and good(string.format(L("Your loot rules come from Discord: %s"), rules)) or L("Your loot rules come from Discord. None arrived yet."),
        L("Change them in Discord with /core setup and /core edit.") }
    end
    local core = M.core()
    return {
      core and good(string.format(L("Saved: %s"), M.lootSummary())) or L("How does your guild give out loot? Pick one; you can change it any time."),
    }
  elseif key == "raid" then
    if not M.hasCalendar() then
      return { L("This game version has no guild calendar that addons can fill."), L("Plan the night in Discord with /lead create once the bot is there, or tell your guild on the next page.") }
    end
    local raid, there = added()
    if raid then
      return { (there and good(L("In the guild calendar: %s")) or L("Sent to the guild calendar: %s")):format(raid.title .. ", " .. dayText(raid.at) .. " " .. hourText(raid.at)),
        there and L("Your guildmates see it in the game calendar and can sign up there.") or L("The game can take a moment. Open the calendar to check that it is there.") }
    end
    local known = M.nextRaid()
    if known then
      return { good(string.format(L("Next raid: %s"), known.title .. ", " .. dayText(known.at) .. " " .. hourText(known.at))), L("A raid night is planned already. Press Next, or add another one below.") }
    end
    return { L("Pick a day and an hour. The button puts the night in the guild calendar, where your guildmates can sign up.") }
  elseif key == "officers" then
    local picks = ns.officerRanks
    if not (ns.isGuildMaster and ns.isGuildMaster()) then
      return { L("Officers plan raids, hand out loot and points, and change the guild's settings in Guilded."),
        string.format(L("Only the guild master picks them. Officer ranks now: %s."), picks.rankText()) }
    end
    return { L("Officers plan raids, hand out loot and points, and change the guild's settings in Guilded."),
      L("Tick the guild ranks that may do that. Everybody's Guilded follows your choice by itself."),
      picks.isShared() and good(string.format(L("Officer ranks now: %s."), picks.rankText())) or nil }
  end
  return { L("Your guildmates need the addon too. This line goes to guild chat when you press the button, never by itself:"),
    "|cff40ff40" .. M.shareText() .. "|r" }
end

-- ---------------------------------------------------------------------
-- The controls under the text: one panel per step, inside the first-run window
-- ---------------------------------------------------------------------
local panels = {}
local MAX_RANK_ROWS, RANK_COLUMN = 12, 250 -- the officers page: a tick per guild rank, two columns
local chosen -- the loot rule ticked and not saved yet

local function button(parent, text, x, y, width, click)
  local b = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
  b:SetSize(width, 24)
  b:SetPoint("TOPLEFT", parent, "TOPLEFT", x, -y)
  b:SetText(L(text))
  ns.util.fitButton(b, width)
  b:SetScript("OnClick", click)
  return b
end
local function label(parent, font, x, y, width)
  local text = parent:CreateFontString(nil, "OVERLAY", font)
  text:SetPoint("TOPLEFT", parent, "TOPLEFT", x, -y)
  text:SetWidth(width)
  text:SetJustifyH("LEFT")
  return text
end
local function height(text, least)
  local h = text.GetStringHeight and text:GetStringHeight()
  return math.max(least, type(h) == "number" and math.ceil(h) or 0)
end
local function redraw() if ns.firstRunSetup then ns.firstRunSetup.render() end end

-- win: the first-run window; copyBox(parent, caption, text, y): its read-only link box; answer(yes): the welcome question.
function M.build(win, copyBox, answer)
  for _, key in ipairs({ "welcome", "bot", "loot", "raid", "officers", "share" }) do
    local p = CreateFrame("Frame", nil, win)
    p:SetSize(win:GetWidth(), 10)
    panels[key] = p
  end
  local p = panels.welcome
  p.question = label(p, "GameFontNormal", 24, 0, 500)
  p.question:SetText(L("Do you lead a guild?"))
  p.hint = label(p, "GameFontHighlight", 24, 20, 500)
  p.hint:SetText(L("Five short steps: the Discord bot, the loot rule, the first raid night, your officers and a line for your guild."))
  p.yes = button(p, "Yes, set up my guild", 24, 60, 180, function() answer(true) end)
  p.no = button(p, "No, just me", 214, 60, 120, function() answer(false) end)
  p.no:ClearAllPoints(); p.no:SetPoint("LEFT", p.yes, "RIGHT", 8, 0)

  p = panels.bot
  p.box = copyBox(p, L("Officer page (Ctrl+C to copy, or type it on your phone)"), ns.language and ns.language() == "fr" and M.PAGE_FR or M.PAGE, 0)

  local loot = panels.loot -- the click handlers below read their own panel, not p, which moves on
  p = loot
  p.rows = {}
  for i, mode in ipairs(MODES) do
    local row = ns.skinned("check", CreateFrame("CheckButton", nil, p, "UICheckButtonTemplate"))
    row.help = label(p, "GameFontHighlight", 0, 0, 450)
    -- "Loot council: raiders answer ...": the name in gold. How many reserves each is set on the Local guild page.
    row.help:SetText((L(MODE_HELP[mode]):gsub("%s*%(SR[^)]*%)", ""):gsub("^([^:]+:)", "|cffffd100%1|r")))
    row:SetScript("OnClick", function() chosen = mode; redraw() end)
    p.rows[i] = row
  end
  p.team = label(p, "GameFontNormalSmall", 24, 0, 160)
  p.team:SetText(L("Raid team name"))
  p.name = ns.skinned("editBox", CreateFrame("EditBox", nil, p, "InputBoxTemplate"))
  p.name:SetSize(200, 20); p.name:SetAutoFocus(false); p.name:SetMaxLetters(48); p.name:SetText(L("Main raid"))
  p.name:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  p.save = button(p, "Save loot rule", 0, 0, 150, function()
    if M.saveLoot(chosen, loot.name:GetText()) then chosen = nil end
    redraw()
  end)
  p.note = label(p, "GameFontDisableSmall", 24, 0, 500)
  p.note:SetText(L("It stays on this PC and counts in your raids. When your guild moves to the bot, set the same rule there with /core setup."))

  local raid = panels.raid
  p = raid
  p.title = ns.skinned("editBox", CreateFrame("EditBox", nil, p, "InputBoxTemplate"))
  p.title:SetSize(230, 20); p.title:SetPoint("TOPLEFT", p, "TOPLEFT", 30, -2)
  p.title:SetAutoFocus(false); p.title:SetMaxLetters(30); p.title:SetText(L("Raid night"))
  p.title:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  local function stepper(y, days, minutes)
    button(p, "-", 24, y, 28, function() M.move(-days, -minutes); redraw() end)
    local value = label(p, "GameFontHighlight", 58, y + 6, 130)
    value:SetJustifyH("CENTER")
    button(p, "+", 194, y, 28, function() M.move(days, minutes); redraw() end)
    return value
  end
  p.day = stepper(34, 1, 0)
  p.hour = stepper(64, 0, 30)
  p.add = button(p, "Add to the guild calendar", 24, 100, 210, function()
    if M.addRaid(raid.title:GetText()) and C_Timer and C_Timer.After then
      -- The game answers a moment later: look again, so the page can say that the night is really there.
      for _, seconds in ipairs({ 2, 6 }) do
        C_Timer.After(seconds, function() if ns.firstRunSetup.isOpen() and ns.firstRunSetup.current() == "raid" then redraw() end end)
      end
    end
    redraw()
  end)

  p = panels.officers
  p.rows = {}
  for i = 1, MAX_RANK_ROWS do
    local row = ns.skinned("check", CreateFrame("CheckButton", nil, p, "UICheckButtonTemplate"))
    row.name = label(p, "GameFontHighlight", 0, 0, RANK_COLUMN - 44)
    row:SetScript("OnClick", function(self)
      if row.rank then ns.officerRanks.setRank(row.rank, self:GetChecked() and true or false) end
      redraw()
    end)
    p.rows[i] = row
  end

  p = panels.share
  p.send = button(p, "Share in guild chat", 24, 0, 170, function() M.share(); redraw() end)
  p.box = copyBox(p, L("Or copy it for Discord"), M.shareText(), -36)
end

-- Next (or Done) on the loot page keeps the ticked rule: nobody should lose a choice for not pressing Save.
-- It writes this PC's own copy only, exactly like the button.
function M.leave(key)
  local p = panels.loot
  if key ~= "loot" or not (chosen and p and inGameOnly()) then return end
  local core = M.core()
  if (core and core.mode == chosen) or M.saveLoot(chosen, p.name:GetText()) then chosen = nil end
end

local function drawLoot(p)
  local core = M.core()
  local ticked = chosen or core and core.mode or nil
  local y = 0
  for i, mode in ipairs(MODES) do
    local row = p.rows[i]
    row:ClearAllPoints(); row:SetPoint("TOPLEFT", p, "TOPLEFT", 24, -y)
    row.help:ClearAllPoints(); row.help:SetPoint("TOPLEFT", p, "TOPLEFT", 60, -y - 4)
    row:SetChecked(mode == ticked)
    y = y + math.max(32, height(row.help, 12) + 14)
  end
  if core then p.team:Hide(); p.name:Hide() else
    p.team:ClearAllPoints(); p.team:SetPoint("TOPLEFT", p, "TOPLEFT", 24, -y - 6); p.team:Show()
    local words = p.team.GetStringWidth and p.team:GetStringWidth()
    p.name:ClearAllPoints(); p.name:SetPoint("TOPLEFT", p, "TOPLEFT", math.max(160, type(words) == "number" and math.ceil(words) + 24 + 14 or 0), -y - 2); p.name:Show()
    y = y + 30
  end
  p.save:ClearAllPoints(); p.save:SetPoint("TOPLEFT", p, "TOPLEFT", 24, -y)
  if chosen and not (core and core.mode == chosen) then p.save:Enable() else p.save:Disable() end
  p.note:ClearAllPoints(); p.note:SetPoint("TOPLEFT", p, "TOPLEFT", 24, -y - 32)
  return y + 32 + height(p.note, 12)
end

-- One tick per guild rank below the guild master, in two columns. Only the guild master sees them.
local function drawOfficers(p)
  local shown = 0
  if ns.isGuildMaster and ns.isGuildMaster() then
    for _, rank in ipairs(ns.officerRanks.ranks()) do
      local row = not rank.master and p.rows[shown + 1]
      if row then
        local x, y = 24 + (shown % 2) * RANK_COLUMN, math.floor(shown / 2) * 34
        shown = shown + 1
        row.rank = rank.index
        row:ClearAllPoints(); row:SetPoint("TOPLEFT", p, "TOPLEFT", x, -y); row:SetChecked(rank.on); row:Show()
        row.name:ClearAllPoints(); row.name:SetPoint("TOPLEFT", p, "TOPLEFT", x + 36, -y - 8); row.name:SetText(rank.name); row.name:Show()
      end
    end
  end
  for i = shown + 1, #p.rows do p.rows[i].rank = nil; p.rows[i]:Hide(); p.rows[i].name:Hide() end
  return math.ceil(shown / 2) * 34
end

-- Shows the controls of one step `top` pixels under the window's top; returns the height they take (0: none).
function M.render(win, key, top)
  for name, p in pairs(panels) do if name ~= key then p:Hide() end end
  local p = panels[key]
  if not p then return 0 end
  local tall = 0
  if key == "welcome" then tall = M.asks() and 84 or 0
  elseif key == "bot" then tall = M.botConnected() and 0 or 40
  elseif key == "loot" then tall = inGameOnly() and drawLoot(p) or 0
  elseif key == "raid" then
    if M.hasCalendar() and not added() then
      local at = M.planEpoch()
      p.day:SetText(at and dayText(at) or "?"); p.hour:SetText(at and hourText(at) or "?")
      tall = 124
    end
  elseif key == "officers" then tall = drawOfficers(p)
  elseif key == "share" then
    p.send:SetText(L(sharedNow and "Shared" or "Share in guild chat"))
    if sharedNow then p.send:Disable() else p.send:Enable() end
    tall = 76
  end
  if tall == 0 then p:Hide() return 0 end
  p:ClearAllPoints()
  p:SetPoint("TOPLEFT", win, "TOPLEFT", 0, -top)
  p:SetHeight(tall)
  p:Show()
  return tall
end

-- /guilded setup leader
function M.open()
  if not M.leads() then
    say(L("The guild leader setup is for the guild master and the rank just below. /guilded setup opens your own setup."))
    return false
  end
  chosen = nil
  return ns.firstRunSetup ~= nil and ns.firstRunSetup.open(false, false, "leader")
end
ns.commandHelp[#ns.commandHelp + 1] = { officer = true, text = "/guilded setup leader - guild leaders: add the Discord bot, pick the loot rule, plan the first raid night, pick the officer ranks, tell the guild" }
