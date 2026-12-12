-- Getting your data to Discord sooner.
--
-- The game only writes the addon's saved file when you /reload or log out, and the companion
-- can only read that file. So "send to Discord" means "save now", which is a UI reload.
--
-- Newer clients do not let an addon call ReloadUI() itself: it is blocked ("Guilded tried to
-- call ReloadUI"). A *secure* button whose click runs the macro "/reload" is allowed, because
-- the click is yours. So every "Send to Discord" button (the banner, the window) is such a
-- button (module.reloadButton), and nothing ever reloads by itself.
--
--   /guilded sync              how to save now (type /reload, or press Send to Discord)
--   /guilded sync status
--
-- Pending changes are shown on Home only; no recurring popup. Logout also saves data.
local addonName, ns = ...
ns = ns or {}

local module = {}
ns.syncNow = module
local dirtyAt

local function clock() return time and time() or 0 end

-- Called by Core whenever something worth saving happens.
function module.mark()
  dirtyAt = dirtyAt or clock()
end

function module.isDirty() return dirtyAt ~= nil end

-- When the saved file was last written (a /reload or logout), shown next to the Send to Discord button.
-- That is the moment the companion can pick the data up; the addon cannot see the upload itself.
function module.savedAt()
  local db = ns.getDb and ns.getDb()
  return db and tonumber(db.syncSavedAt) or nil
end

-- "2 h ago" or nil when nothing was saved yet.
function module.savedAgoText()
  local at = module.savedAt()
  if not at or not (ns.relay and ns.relay.ageText) then return nil end
  return ns.relay.ageText(clock() - at)
end

local function L(text) return ns.L and ns.L(text) or text end

-- (5 Dec 2026) The sidebar footer of the Guilded window, in plain words: "Unsent changes - 11 h ago" read as if the
-- changes were 11 hours old. What it means: the change is kept in game and only reaches the saved file (which the
-- companion reads) at the next /reload or logout. The second line is the last save, as a time of day.
function module.footerText(dirty, toDiscord, savedAt)
  local first
  if not dirty then first = L("All saved")
  elseif toDiscord then first = L("Saved in game, waiting for /reload so the companion can send it.")
  else first = L("Saved in game, waiting for /reload or logout to reach your saved file.") end
  local when = savedAt and ns.util and ns.util.whenText and ns.util.whenText(savedAt)
  if not when then return first end
  return first .. "\n" .. string.format(L("Last /reload: %s"), when)
end

-- The save button's tooltip: what the click does (it reloads the interface), then where things stand.
function module.buttonTip(toDiscord, status)
  local what = toDiscord
    and L("Reloads your interface (/reload). The game then writes Guilded's data to your saved file, and the companion sends it to Discord.")
    or L("Reloads your interface (/reload), so the game writes Guilded's data to your saved file now.")
  if type(status) == "string" and status ~= "" then return what .. "\n\n" .. L(status) end
  return what
end

-- (9.3.5) The companion writes GuildedCompanionFeatures.at (its own heartbeat, at least hourly) into the generated addon file;
-- the game reads it at the last load, so this is "when the companion last looked at this PC's files".
function module.companionSeenAge()
  local features = type(GuildedCompanionFeatures) == "table" and GuildedCompanionFeatures or nil
  if not features then return nil end
  -- bt is the bot clock (compare with the game clock); at is the PC clock (compare with the PC clock).
  local seen, now = tonumber(features.bt), GetServerTime and GetServerTime()
  if not (seen and now) then seen, now = tonumber(features.at), clock() end
  if not seen then return nil end
  return math.max(0, now - seen)
end

-- "Last saved for the companion: 12 min ago" (nil before the first save). The companion reads the saved file after a /reload or logout.
function module.lastSavedLine()
  local ago = module.savedAgoText()
  if not ago then return nil end
  return string.format(L("Last saved for the companion: %s"), ago)
end

-- ---- One quiet reminder after a finished run or duel (off switch: settings.syncReminder = false) ----
function module.reminderEnabled()
  local s = ns.getSettings and ns.getSettings()
  return not (s and s.syncReminder == false)
end
function module.setReminder(on)
  local s = ns.getSettings and ns.getSettings()
  if s then s.syncReminder = on and true or false end
end

local reminderShown, reminderWaiting

local function inCombatNow()
  if InCombatLockdown and InCombatLockdown() then return true end
  if UnitAffectingCombat and UnitAffectingCombat("player") then return true end
  return false
end

local function sayReminder()
  reminderWaiting = nil
  if reminderShown then return end
  reminderShown = true
  if ns.message then ns.message(L("Type /reload when convenient to send this run now.")) end
end

-- Called when a dungeon run completes or a duel is recorded. Says one line per session, never in combat (it waits for the
-- fight to end), only for players who have a companion to send to, and never reloads anything itself.
function module.noteResult(kind)
  if reminderShown or not module.reminderEnabled() then return end
  if not (ns.sendsToDiscord and ns.sendsToDiscord()) then return end
  if ns.isInGameOnly and ns.isInGameOnly() then return end
  if inCombatNow() then reminderWaiting = kind or true; return end
  if kind == "duel" and ns.message then
    reminderShown = true
    ns.message(L("Type /reload when convenient to send this duel now."))
    return
  end
  sayReminder()
end

local saver = CreateFrame("Frame")
saver:RegisterEvent("PLAYER_REGEN_ENABLED")
saver:RegisterEvent("PLAYER_LOGOUT")
saver:SetScript("OnEvent", function(_, event)
  if event == "PLAYER_REGEN_ENABLED" then
    if reminderWaiting and not reminderShown then module.noteResult(reminderWaiting) end
    return
  end
  if event ~= "PLAYER_LOGOUT" then return end
  local db = ns.getDb and ns.getDb()
  if db then db.syncSavedAt = clock() end
end)

local function inCombat()
  if InCombatLockdown and InCombatLockdown() then return true end
  if UnitAffectingCombat and UnitAffectingCombat("player") then return true end
  return false
end

local function inInstance()
  if not IsInInstance then return false end
  local ok, inside = pcall(IsInInstance)
  return ok and inside and true or false
end

function module.safeMoment()
  return not inCombat() and not inInstance()
end

-- A button that reloads the UI when clicked: a secure action button running the macro
-- "/reload" (allowed from a click; calling ReloadUI() from addon code is blocked). Must be
-- created out of combat, which is always the case here (the window and the banner are built
-- from the login and ticker code, never mid-fight). `onClick` runs as well (hide a banner...).
-- `macro` replaces "/reload" (e.g. "/guilded export\n/reload" for an officer's Export and send).
function module.reloadButton(parent, text, width, height, onClick, macro)
  -- In combat a secure button cannot be set up (that is blocked too): a plain button that
  -- explains, until the window is built again after a /reload.
  if inCombat() then
    local plain = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
    plain:SetWidth(width or 140)
    plain:SetHeight(height or 22)
    plain:SetText(text)
    plain:SetScript("OnClick", function()
      if onClick then pcall(onClick) end
      ns.message(ns.isInGameOnly and ns.isInGameOnly()
        and (ns.L and ns.L("Save your local data with /reload or by logging out. Online sync is optional.") or "Save your local data with /reload or by logging out. Online sync is optional.")
        or ((ns.sendsToDiscord and ns.sendsToDiscord()) and "Type /reload to send your data to Discord (the button works when the window is opened out of combat)."
          or "Type /reload to save your data (the button works when the window is opened out of combat)."))
    end)
    return plain
  end
  local ok, button = pcall(CreateFrame, "Button", nil, parent, "SecureActionButtonTemplate,UIPanelButtonTemplate")
  if not ok or not button then button = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate")) end
  ns.skinned("button", button)
  button:SetWidth(width or 140)
  button:SetHeight(height or 22)
  button:SetText(text)
  -- Newer clients fire secure clicks on the key-down or key-up edge depending on a setting.
  if button.RegisterForClicks then button:RegisterForClicks("AnyUp", "AnyDown") end
  if button.SetAttribute then
    button:SetAttribute("type", "macro")
    button:SetAttribute("macrotext", macro or "/reload")
  end
  if onClick and button.HookScript then button:HookScript("OnClick", onClick) end
  return button
end

-- No recurring banner: saving remains an explicit Home-page action or logout.
function module.tick() end

-- One plain-language sentence for the Home page.
function module.statusLine()
  if ns.isInGameOnly and ns.isInGameOnly() then
    local text = dirtyAt and "Local changes are waiting. Save with /reload or log out. No companion is required."
      or "Your data is saved on this PC. No Discord connection is required. Keep a backup of SavedVariables."
    return ns.L and ns.L(text) or text
  end
  if ns.isOfficer and not ns.isOfficer() and IsInGuild and IsInGuild() then
    local text = "Your addon shares supported data with online guildmates. An officer handles Discord sync; personal sync is optional."
    return ns.L and ns.L(text) or text
  end
  if dirtyAt then
    local minutes = math.floor((clock() - dirtyAt) / 60)
    local when = minutes <= 0 and "just now" or (minutes .. " min")
    if ns.sendsToDiscord and ns.sendsToDiscord() then
      return string.format("Changes are waiting (%s). Press Send to Discord (it reloads the UI), or they are sent when you log out.", when)
    end
    return string.format("Changes are waiting (%s). Press Save my addon data (it reloads the UI), or they are saved when you log out.", when)
  end
  if ns.sendsToDiscord and ns.sendsToDiscord() then return "Everything is saved. After changes, press Send to Discord." end
  return "Everything is saved. After changes, press Save my addon data."
end

ns.commandHandlers = ns.commandHandlers or {}
local lastPeerRequest
ns.commandHandlers["sync"] = function(args)
  if string.lower(args[1] or "") == "reminder" then
    local choice = string.lower(args[2] or "")
    if choice == "off" then module.setReminder(false); ns.message(L("Reload reminder off."))
    elseif choice == "on" then module.setReminder(true); ns.message(L("Reload reminder on."))
    else ns.message(module.reminderEnabled() and L("Reload reminder is on. Turn it off: /guilded sync reminder off") or L("Reload reminder is off. Turn it on: /guilded sync reminder on")) end
    return
  end
  if string.lower(args[1] or "") == "stats" then
    -- (9.0) Messages, bytes, relayed items and the last catch-up (Modules/CatchUp.lua).
    if ns.catchUp then for _, line in ipairs(ns.catchUp.statsLines()) do ns.message(line) end end
    return
  end
  if string.lower(args[1] or "") == "peers" then
    if not (IsInGuild and IsInGuild()) then ns.message(ns.L("Join a guild to sync with guildmates.")); return end
    if lastPeerRequest and clock() - lastPeerRequest < 30 then
      ns.message(ns.L("A peer sync was requested recently.")); return
    end
    lastPeerRequest = clock()
    if ns.requestGuildSnapshots then ns.requestGuildSnapshots() end
    if ns.requestGuildDungeonBoard then ns.requestGuildDungeonBoard() end
    if ns.requestGuildBridge and not (ns.isInGameOnly and ns.isInGameOnly()) then ns.requestGuildBridge() end
    if ns.ledgerSync and ns.ledgerSync.active() then ns.ledgerSync.sendSum(true) end
    if ns.catchUp then ns.catchUp.sendDigest(true) end
    ns.message(ns.L("Requested updates from online guildmates."))
    return
  end
  if ns.isInGameOnly and ns.isInGameOnly() then
    ns.message(ns.L("Save your local data with /reload or by logging out. Online sync is optional."))
    return
  end
  if ns.moduleActive and not ns.moduleActive("syncnow") then return end
  local action = string.lower(args[1] or "")
  if action == "auto" then
    -- The old automatic reload: the game no longer allows it (see the top of this file).
    ns.message(L("Automatic saving is no longer possible: the game only reloads on your own click. Press Send to Discord, or type /reload."))
  elseif action == "status" then
    local saved = module.lastSavedLine()
    if saved then ns.message(saved) end
    local age = module.companionSeenAge()
    if age and ns.relay and ns.relay.ageText then
      ns.message(string.format(L("Companion last active: %s"), ns.relay.ageText(age)))
    end
    ns.message(dirtyAt and string.format(L("Sync to Discord: changes waiting since %d min."), math.floor((clock() - dirtyAt) / 60)) or L("Sync to Discord: nothing waiting."))
  else
    -- A slash command cannot reload either; the player types it (or clicks the button).
    local saved = module.lastSavedLine()
    if saved then ns.message(saved) end
    ns.message(L("To send your data to Discord now, type /reload (or press Send to Discord in the Guilded window)."))
  end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded sync reminder on|off - the one-time line suggesting /reload after a run or duel")
table.insert(ns.commandHelp, "/guilded sync peers - request shared data from online guildmates")
table.insert(ns.commandHelp, "/guilded sync stats - guild sync traffic, relayed items and the last catch-up")
table.insert(ns.commandHelp, "/guilded sync | sync status - how to send your data to Discord now (/reload, or the Send to Discord button)")
