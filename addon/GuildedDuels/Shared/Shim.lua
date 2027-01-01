-- Copied from addon/GuildedDungeons/Shim.lua by scripts/build-duels-addon.mjs. Edit the original, then run npm run duels:sync.
-- The standalone addons' shim (Guilded Dungeons 7.0, Guilded Duels 9.6). The files in Shared/ are copied from Guilded by
-- scripts/build-dungeons-addon.mjs and scripts/build-duels-addon.mjs (Guilded Duels takes this file too); this file gives them
-- the few things Guilded's Core.lua normally provides, with the addon's own SavedVariables (<addon>DB: GuildedDungeonsDB,
-- GuildedDuelsDB), named from the addon's folder so one file serves both.
--
-- When Guilded is installed too, Guilded does the work: every shared module checks ns.moduleActive first, and that answers
-- false here, so this addon stays silent.
local addonName, ns = ...
ns = ns or {}
ns.standalone = true
-- Only the two standalone addons load this file; any other name (the Lua test harness passes "Guilded") is Guilded Dungeons.
local TITLES = { GuildedDungeons = "Guilded Dungeons", GuildedDuels = "Guilded Duels" }
if not TITLES[addonName] then addonName = "GuildedDungeons" end
local DB_NAME = addonName .. "DB"
ns.title = TITLES[addonName]

local function addonLoaded(name)
  if C_AddOns and C_AddOns.IsAddOnLoaded then
    local ok, loaded = pcall(C_AddOns.IsAddOnLoaded, name)
    if ok then return loaded == true or loaded == 1 end
  end
  if IsAddOnLoaded then
    local ok, loaded = pcall(IsAddOnLoaded, name)
    if ok then return loaded == true or loaded == 1 end
  end
  return false
end
ns.addonLoaded = addonLoaded

local guildedSeen = false
function ns.guildedPresent()
  if not guildedSeen then guildedSeen = addonLoaded("Guilded") end
  return guildedSeen
end
-- (Guilded Duels) One PC runs one carry module: Guilded first, then Guilded Dungeons, then Guilded Duels. With Guilded Dungeons
-- and Guilded Duels both loaded (no Guilded), Guilded Dungeons carries and hands over Guilded Duels' outside duels too
-- (ns.otherDuelStore below), so a carrier never hears two copies of every whisper on one PC.
function ns.moduleActive(module)
  if ns.guildedPresent() then return false end
  if module == "carry" and addonName == "GuildedDuels" and addonLoaded("GuildedDungeons") then return false end
  return true
end
-- Guilded Duels' duel table, for Guilded Dungeons' carry module when both standalone addons are loaded (nil otherwise).
function ns.otherDuelStore()
  if addonName ~= "GuildedDungeons" or ns.guildedPresent() or not addonLoaded("GuildedDuels") then return nil end
  local other = rawget(_G, "GuildedDuelsDB")
  return type(other) == "table" and type(other.duels) == "table" and other.duels or nil
end

function ns.getDb()
  local db = rawget(_G, DB_NAME)
  if type(db) ~= "table" then db = {}; _G[DB_NAME] = db end
  db.settings = type(db.settings) == "table" and db.settings or {}
  db.character = type(db.character) == "table" and db.character or {}
  return db
end
function ns.getSettings() return ns.getDb().settings end

function ns.isSecret(value)
  return issecretvalue ~= nil and issecretvalue(value) == true
end

-- Same spellings as Guilded (Core.lua), so the addons agree on run ids and player names.
function ns.playerName()
  if ns.util and ns.util.playerKey then return ns.util.playerKey() or "Unknown" end
  if ns.util and ns.util.unitKey then return ns.util.unitKey("player") or "Unknown" end
  local name = UnitName and UnitName("player")
  if type(name) == "string" and not ns.isSecret(name) then name = string.match(name, "^([^%-%s]+)") or name end
  return name or "Unknown"
end

function ns.normalizeName(name)
  if ns.util and ns.util.characterKey then return ns.util.characterKey(name) end
  if type(name) ~= "string" or ns.isSecret(name) then return nil end
  name = string.match(name, "^%s*(.-)%s*$")
  name = string.match(name, "^([^%-%s]+)") or name
  if name == "" then return nil end
  return string.upper(string.sub(name, 1, 1)) .. string.lower(string.sub(name, 2))
end

-- (Guilded Duels) The shared duel and carry modules name Guilded's commands in their lines ("/guilded duels card on | off"). With
-- Guilded Duels alone those commands are /gduels ones, so its lines say so; with Guilded loaded the lines are Guilded's own.
local OWN_COMMANDS = { GuildedDuels = { { "/guilded duels", "/gduels" }, { "/guilded carry", "/gduels carry" }, { "/guilded lang", "/gduels lang" } },
  -- (1 January 2027) Guilded Dungeons alone told players to type /guilded carry off, which does not exist there.
  GuildedDungeons = { { "/guilded dungeon carry", "/gdungeons carry" }, { "/guilded carry", "/gdungeons carry" } } }
function ns.message(text)
  text = tostring(text)
  local own = OWN_COMMANDS[addonName]
  if own and not ns.guildedPresent() then
    for _, pair in ipairs(own) do text = string.gsub(text, pair[1], pair[2]) end
  end
  if DEFAULT_CHAT_FRAME then DEFAULT_CHAT_FRAME:AddMessage("|cffd4af37[" .. ns.title .. "]|r " .. text) end
end

-- No guild officers here: start/complete/abandon follow the group leader (or solo play).
function ns.isOfficer() return false end

-- Who may send guild sync messages (Transport.lua's "guild" and "officer" policies). Guilded's
-- Core.lua answers these from its saved roster and officer settings; this addon keeps neither, so
-- it reads the game's guild roster. Without them every guild message was refused: a guildmate's
-- "my bot has your run" (ACK) and an officer's replay request never arrived, and the same runs
-- were replayed at every login.
-- (9.3) One scan builds a name -> rank map that every check then reads (a guild message used to rescan the whole roster per
-- chunk); GUILD_ROSTER_UPDATE drops it (the frame at the end of this file; Dungeon.lua also calls ns.invalidateRoster). A roster
-- that is not loaded yet (nothing in it, right after login) is never cached, and ns.rosterReady() says so, so a guild message is
-- held back instead of refused.
local rosterMap
function ns.invalidateRoster() rosterMap = nil end
function ns.rosterReady()
  if not GetNumGuildMembers then return true end
  local ok, count = pcall(GetNumGuildMembers)
  return ok and type(count) == "number" and count > 0
end
local function rosterRank(name)
  name = ns.normalizeName(name)
  if not name or not GetNumGuildMembers or not GetGuildRosterInfo then return nil end
  if not rosterMap then
    local ok, count = pcall(GetNumGuildMembers)
    if not ok or type(count) ~= "number" or count < 1 then return nil end
    local map = {}
    for i = 1, count do
      local read, rosterName, _, rankIndex = pcall(GetGuildRosterInfo, i)
      if read and not ns.isSecret(rosterName) then
        local key = ns.normalizeName(rosterName)
        if key then map[key] = type(rankIndex) == "number" and rankIndex or 99 end
      end
    end
    rosterMap = map
  end
  return rosterMap[name]
end
function ns.isGuildMember(name) return rosterRank(name) ~= nil end
-- The guild master and the rank below: Guilded's default officer ranks (this addon has no setting).
function ns.isOfficerName(name)
  local rank = rosterRank(name)
  return rank ~= nil and rank <= 1
end

function ns.logDiagnostic(kind, detail)
  local db = ns.getDb()
  db.diagnostics = type(db.diagnostics) == "table" and db.diagnostics or {}
  table.insert(db.diagnostics, { kind = kind, detail = tostring(detail), at = time and time() or 0 })
  while #db.diagnostics > 25 do table.remove(db.diagnostics, 1) end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHelp = ns.commandHelp or {}

-- ----- the companion: how to get it (5 December 2026) -------------------------------------------------------------------------
-- Guilded has its Home page and /guilded companion; a player with only this addon gets the same three steps, the Microsoft Store
-- link first and the website's download second: in chat and in a small window with the links ready to copy (the game cannot
-- open web pages), from /gdungeons companion, /gduels companion and a Companion button in the addon's window. One chat line at
-- the first login with no companion seen says where to look (once per saved file).
local function tr(text) return ns.L and ns.L(text) or text end
local COMPANION_COMMANDS = { GuildedDungeons = "/gdungeons companion", GuildedDuels = "/gduels companion" }
ns.companionCommand = COMPANION_COMMANDS[addonName]

-- True when a Guilded companion has written this PC's generated files at least once (Guilded Dungeons' Accepted.lua, Guilded Duels'
-- Companion.lua or Guilded's Standings.lua): its alive marker, the unsigned-PC line or a public score.
function ns.companionSeen()
  return type(rawget(_G, "GuildedCompanionFeatures")) == "table" or type(rawget(_G, "GuildedCompanion")) == "table"
    or type(rawget(_G, "GuildedDungeonsPublicScore")) == "table"
end

-- The guide, one chat line each: the three steps, then the Store link, then the website's download.
function ns.companionLines()
  local util = ns.util or {}
  local lines = {}
  if ns.companionSeen() then lines[1] = tr("A Guilded companion has synced from this PC before. If it stopped, start it again (or install it again):") end
  for _, line in ipairs(util.companionSteps and util.companionSteps() or {}) do lines[#lines + 1] = line end
  lines[#lines + 1] = util.COMPANION_STORE
  lines[#lines + 1] = util.COMPANION_DOWNLOAD
  return lines
end

local guideWindow
local function copyRow(parent, caption, text, y)
  local label = parent:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  label:SetPoint("TOPLEFT", parent, "TOPLEFT", 22, y)
  label:SetText(caption)
  local box = ns.skinned("editBox", CreateFrame("EditBox", nil, parent, "InputBoxTemplate"))
  box:SetSize(470, 20)
  box:SetPoint("TOPLEFT", parent, "TOPLEFT", 28, y - 16)
  box:SetAutoFocus(false)
  box:SetText(text)
  box.link = text
  -- The box only shows the link: a key press puts it back, selected, ready for Ctrl+C.
  box:SetScript("OnTextChanged", function(self, user)
    if user and self:GetText() ~= self.link then self:SetText(self.link); self:HighlightText() end
  end)
  box:SetScript("OnEditFocusGained", function(self) self:HighlightText() end)
  box:SetScript("OnEscapePressed", function(self) self:ClearFocus(); if guideWindow then guideWindow:Hide() end end)
  return box
end

-- The window with both links to copy and the three steps. Returns the window.
function ns.openCompanionWindow()
  local util = ns.util or {}
  if not guideWindow then
    local name = addonName .. "CompanionWindow"
    local f = CreateFrame("Frame", name, UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    f:SetSize(530, 268)
    f:SetPoint("CENTER", UIParent, "CENTER", 0, 120)
    f:SetFrameStrata("DIALOG")
    f:SetClampedToScreen(true)
    if UISpecialFrames then table.insert(UISpecialFrames, name) end
    f:SetMovable(true); f:EnableMouse(true); f:RegisterForDrag("LeftButton")
    f:SetScript("OnDragStart", function(self) self:StartMoving() end)
    f:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
    if f.SetBackdrop then
      f:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
        tile = true, tileSize = 32, edgeSize = 32, insets = { left = 8, right = 8, top = 8, bottom = 8 } })
    end
    local title = f:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
    title:SetPoint("TOPLEFT", f, "TOPLEFT", 20, -18)
    title:SetText(tr("Get the Windows companion"))
    local hint = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    hint:SetPoint("TOPLEFT", f, "TOPLEFT", 20, -44)
    hint:SetWidth(490); hint:SetJustifyH("LEFT")
    hint:SetText(tr("The game cannot open web pages. Press Ctrl+C to copy the link, then paste it (Ctrl+V) in your browser."))
    f.storeBox = copyRow(f, tr("Microsoft Store (recommended)"), util.COMPANION_STORE or "", -76)
    f.downloadBox = copyRow(f, tr("Or download it from the website"), util.COMPANION_DOWNLOAD or "", -118)
    f.steps = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    f.steps:SetPoint("TOPLEFT", f, "TOPLEFT", 22, -162)
    f.steps:SetWidth(486); f.steps:SetJustifyH("LEFT")
    local close = ns.skinned("button", CreateFrame("Button", nil, f, "UIPanelButtonTemplate"))
    close:SetSize(90, 22)
    close:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -20, 16)
    close:SetText(tr("Close"))
    close:SetScript("OnClick", function() f:Hide() end)
    guideWindow = f
  end
  guideWindow.steps:SetText(table.concat(util.companionSteps and util.companionSteps() or {}, "\n"))
  guideWindow:Show()
  if guideWindow.Raise then guideWindow:Raise() end
  guideWindow.storeBox:SetFocus()
  guideWindow.storeBox:HighlightText()
  return guideWindow
end

-- /gdungeons companion, /gduels companion: the guide in chat, and the window with the links.
function ns.showCompanionGuide()
  for _, line in ipairs(ns.companionLines()) do ns.message(line) end
  local ok, err = pcall(ns.openCompanionWindow)
  if not ok then ns.logDiagnostic("LUA_ERROR", "companion window: " .. tostring(err)) end
end

-- At login: one line, once per saved file, while no companion was ever seen on this PC. Returns true when it spoke.
local FIRST_RUN_LINES = {
  GuildedDungeons = "Your runs can count on the Guilded leaderboards with the free Guild Sync Companion (Windows): type /gdungeons companion.",
  GuildedDuels = "Your duels can count on the Guilded duel ladders with the free Guild Sync Companion (Windows): type /gduels companion.",
}
function ns.companionFirstRun()
  local db = ns.getDb()
  if db.companionHintShown or ns.guildedPresent() or ns.companionSeen() then return false end
  db.companionHintShown = true
  ns.message(tr(FIRST_RUN_LINES[addonName]))
  return true
end

-- ----- who this saved file belongs to (moved here from Guilded Dungeons' Main.lua for Guilded Duels) -----------------------

-- The guild key, spelled exactly like full Guilded's saved guild key (addon/Guilded/Core.lua
-- currentGuildKey: "<guild name>-<home realm>", Forever realms without spaces). The companion matches a
-- standalone-only PC to its Discord server from this. Plain reads only: no protected calls.
local function compactRealm(realm) return (string.gsub(realm, "%s+", "")) end
function ns.currentGuildKey()
  if not (IsInGuild and IsInGuild()) then return nil end
  local guildName = GetGuildInfo and GetGuildInfo("player")
  if type(guildName) ~= "string" or guildName == "" or ns.isSecret(guildName) then return nil end
  local realm = (ns.compat and ns.compat.identity().realm) or (GetRealmName and GetRealmName()) or ""
  if type(realm) ~= "string" or ns.isSecret(realm) or realm == "0" then realm = "" end
  local home
  if ns.util.isForever() and GetGuildInfo then
    local ok, _, _, _, value = pcall(GetGuildInfo, "player")
    if ok and type(value) == "string" and value ~= "" and not ns.isSecret(value) then home = value end
  end
  if ns.util.isForever() and home == nil and realm == "" then
    -- (WoW Forever 1.60.1) No realm is revealed any more: keep the key already stored for this guild name (never a new key).
    local db = ns.getDb and ns.getDb()
    local prefix = guildName .. "-"
    local stored = db and db.guildKey
    if type(stored) == "string" and string.sub(stored, 1, #prefix) == prefix and not string.find(string.sub(stored, #prefix + 1), "-", 1, true) then
      return stored, true
    end
    return prefix, true
  end
  if ns.util.isForever() then return guildName .. "-" .. compactRealm(home or realm), home ~= nil end
  return guildName .. "-" .. (home or realm), home ~= nil
end

local MAX_CHARACTERS = 50
-- Forever: the guild's home realm may arrive after the guild name. Until it does (or this wait is over: on the guild's own
-- realm segment it never comes) no key is stored, so a character on another segment never saves a wrong one.
-- Same wait as Core.lua (the Lua test harness sets GUILDED_TEST_HOME_WAIT).
local HOME_WAIT_SECONDS = rawget(_G, "GUILDED_TEST_HOME_WAIT") or 20
local homeWaitStart, homeWaitOver
local function clock() return (GetServerTime and GetServerTime()) or time() end

-- Everything the companion needs about whose records these are: the guild key and edition, and every
-- character of this account that logged in with this addon (name, realm, class, level, guild key).
-- guildKey "" on a character means "no guild"; the root key is cleared then. A guildless alt logging in last never
-- leaves another character's guild on the file. Old files without these fields load as before.
local function noteIdentity()
  if ns.guildedPresent() then return end
  local db = ns.getDb()
  local character = db.character
  if type(character) ~= "table" or not character.name or character.name == "Unknown" then return end
  local inGuild = IsInGuild and IsInGuild() or false
  local key, homeKnown = ns.currentGuildKey()
  if inGuild and not key then return end -- the guild is not loaded yet: try again later
  if key and ns.util.isForever() and not homeKnown and db.guildKey ~= key and not homeWaitOver then
    homeWaitStart = homeWaitStart or clock()
    if clock() - homeWaitStart < HOME_WAIT_SECONDS then return end
    homeWaitOver = true
  end
  if key then
    db.guildKey = key
    db.guildEdition = ns.util.gameEdition()
  elseif not inGuild then
    db.guildKey = nil
  end
  db.myCharacters = type(db.myCharacters) == "table" and db.myCharacters or {}
  local id = ns.util.characterKey(character.name, character.realm)
  db.myCharacters[id] = {
    name = character.name, displayName = character.displayName, realm = character.realm,
    class = character.class, level = character.level, guildKey = key or "",
    gameEdition = character.gameEdition, interface = character.interface,
    capturedAt = time and time() or 0,
  }
  local count, oldest, oldestAt = 0, nil, nil
  for name, entry in pairs(db.myCharacters) do
    count = count + 1
    if not oldestAt or (entry.capturedAt or 0) < oldestAt then oldest, oldestAt = name, entry.capturedAt or 0 end
  end
  if count > MAX_CHARACTERS and oldest and oldest ~= id then db.myCharacters[oldest] = nil end
end
ns.noteIdentity = noteIdentity

-- The guild is only known once the client has loaded it: try again a few times after login, and on guild changes.
-- One set of retries at a time: a burst of PLAYER_GUILD_UPDATE events adds no timers.
local GUILD_RETRY_SECONDS = { 2, 5, 15, 25 }
local retrying = false
function ns.noteIdentitySoon()
  local function try()
    local ok, err = pcall(noteIdentity)
    if not ok then ns.logDiagnostic("LUA_ERROR", "identity: " .. tostring(err)) end
  end
  try()
  if retrying then return end
  if C_Timer and C_Timer.After then
    retrying = true
    for index, delay in ipairs(GUILD_RETRY_SECONDS) do
      C_Timer.After(delay, function()
        try()
        if index == #GUILD_RETRY_SECONDS then retrying = false end
      end)
    end
  end
end

-- At login: who this SavedVariables file belongs to, for the companion's upload. Returns false (and saves nothing but the
-- version) when Guilded is loaded: Guilded's own file answers then. The caller adds its own login work, then calls
-- ns.noteIdentitySoon().
function ns.captureCharacter()
  local db = ns.getDb()
  db.addonVersion = ns.compat.addonVersion()
  if ns.guildedPresent() then return false end
  local identity = ns.compat.identity()
  local class = UnitClass and select(2, UnitClass("player")) or nil
  db.character = { name = ns.util.bareName(ns.playerName()), displayName = ns.util.unitDisplayName("player"), realm = identity.realm, class = class, level = UnitLevel and UnitLevel("player") or nil, spec = db.character.spec }
  db.character.gameEdition = ns.util.gameEdition()
  db.character.interface = ns.util.clientInterface()
  return true
end

local shimFrame = CreateFrame and CreateFrame("Frame")
if shimFrame then
  shimFrame:RegisterEvent("PLAYER_GUILD_UPDATE")
  shimFrame:RegisterEvent("GUILD_ROSTER_UPDATE")
  shimFrame:SetScript("OnEvent", function(_, event)
    if event == "GUILD_ROSTER_UPDATE" then ns.invalidateRoster()
    elseif event == "PLAYER_GUILD_UPDATE" and not ns.guildedPresent() and ns.getDb().character.name then ns.noteIdentitySoon() end
  end)
end
