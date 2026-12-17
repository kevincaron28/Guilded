-- Guilded Duels: the window, the slash command and the login. /gduels (window) | me | top | YYYY-MM | card | line | status |
-- carry | companion | lang. The duel code itself is Guilded's (Shared/Duels.lua, copied by scripts/build-duels-addon.mjs); the
-- Guilded companion reads GuildedDuelsDB and sends the duels to the guild and global duel ladders (docs/plans/GUILDED_DUELS_ADDON.md).
local _, ns = ...

local function L(text) return ns.L and ns.L(text) or text end
local function words(text)
  local list = {}
  for word in string.gmatch(text or "", "%S+") do list[#list + 1] = word end
  return list
end

-- ----- the window: Guilded's Duels page in a small frame of its own ----------------------------------------------------------

local WIDTH, HEIGHT, PAGE_WIDTH = 640, 470, 600
local window
local function at(widget, parent, x, y)
  widget:ClearAllPoints()
  widget:SetPoint("TOPLEFT", parent, "TOPLEFT", x, y)
  return widget
end
local function newLabel(parent, text, font)
  local label = parent:CreateFontString(nil, "OVERLAY", font or "GameFontNormal")
  label:SetJustifyH("LEFT")
  if label.SetJustifyV then label:SetJustifyV("TOP") end
  label:SetText(text and text ~= "" and L(text) or "")
  return label
end
local function savePosition(frame)
  local point, _, relative, x, y = frame:GetPoint()
  if point then ns.getSettings().windowPos = { point = point, relative = relative or point, x = math.floor(x or 0), y = math.floor(y or 0) } end
end
local function build()
  window = CreateFrame("Frame", "GuildedDuelsWindow", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
  window:SetSize(WIDTH, HEIGHT)
  window:SetFrameStrata("HIGH")
  window:SetClampedToScreen(true)
  window:SetMovable(true); window:EnableMouse(true); window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing(); savePosition(self) end)
  if window.SetBackdrop then
    window:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background-Dark", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border", edgeSize = 24, insets = { left = 6, right = 6, top = 6, bottom = 6 } })
  end
  local pos = ns.getSettings().windowPos
  if type(pos) == "table" and type(pos.point) == "string" then
    window:SetPoint(pos.point, UIParent, type(pos.relative) == "string" and pos.relative or pos.point, tonumber(pos.x) or 0, tonumber(pos.y) or 0)
  else
    window:SetPoint("CENTER")
  end
  local title = window:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  title:SetPoint("TOPLEFT", 18, -16)
  title:SetText(ns.title)
  local close = ns.skinned("closeButton", CreateFrame("Button", nil, window, "UIPanelCloseButton"))
  close:SetPoint("TOPRIGHT", -4, -4)
  close:SetScript("OnClick", function() ns.util.hideWindow(window) end)
  -- How to get the companion that sends these duels to the ladders (Shim.lua's window with the links to copy).
  local companion = ns.skinned("button", CreateFrame("Button", nil, window, "UIPanelButtonTemplate"))
  companion:SetSize(120, 22)
  companion:SetPoint("TOPRIGHT", window, "TOPRIGHT", -36, -12)
  companion:SetText(L("Companion"))
  companion:SetScript("OnClick", function() ns.openCompanionWindow() end)
  window.companionButton = companion
  local page = CreateFrame("Frame", nil, window)
  page:SetPoint("TOPLEFT", 20, -44)
  page:SetSize(PAGE_WIDTH, HEIGHT - 60)
  ns.duels.buildPage(page, { newLabel = newLabel, at = at, width = PAGE_WIDTH })
  window:Hide()
end

function ns.openWindow()
  if not ns.duels or not ns.duels.buildPage then return false end
  if not window then
    local ok, err = pcall(build)
    if not ok then
      ns.logDiagnostic("LUA_ERROR", "window: " .. tostring(err))
      ns.message(L("The duels window could not open. Your duels are still recorded."))
      return false
    end
  end
  ns.util.showWindow(window)
  if ns.duels.refreshPage then pcall(ns.duels.refreshPage) end
  return true
end
function ns.toggleWindow()
  if window and window:IsShown() then ns.util.hideWindow(window) else ns.openWindow() end
end

-- ----- status: what this PC knows about its duels -----------------------------------------------------------------------------

local function count(list)
  local n = 0
  for _ in pairs(type(list) == "table" and list or {}) do n = n + 1 end
  return n
end
function ns.status()
  local store = ns.getDb().duels or {}
  ns.message(string.format(L("Saved duels: %d with guildmates, %d with other players."), count(store.results), count(store.external)))
  local carry = ns.carry
  if carry and carry.companionHere and carry.companionHere() then
    ns.message(L("Your companion runs on this PC: it sends your duels to the duel ladders after each /reload or logout."))
  else
    ns.message(L("No companion on this PC: a guild duel counts when your opponent's companion sends it, and your other duels go to a nearby player's companion. /gduels companion shows how to get one."))
    if carry and carry.ownCounts and ns.moduleActive("carry") then
      local waiting, handed = carry.ownCounts()
      ns.message(string.format(L("Duels waiting for a companion: %d (%d handed to a nearby player, waiting for the bot)."), waiting + handed, handed))
    end
  end
end

-- ----- the slash command ------------------------------------------------------------------------------------------------------

local DUEL_ARGS = { me = true, top = true, card = true, line = true }
local HELP = "Commands: /gduels (window) | me | top | YYYY-MM | card on||off||test | line on||off | status | carry | companion | lang en||fr||auto"

function ns.slash(text)
  local args = words(text)
  local action = string.lower(args[1] or "")
  if ns.guildedPresent() then
    -- Guilded is loaded: it records the duels, so the command goes to /guilded duels (nothing here opens a second window).
    local handler = SlashCmdList and SlashCmdList["GUILDED"]
    if type(handler) == "function" then pcall(handler, action == "" and "duels show" or ("duels " .. (text or ""))); return end
    ns.message(L("Guilded is installed, so it records your duels: use /guilded duels. Guilded Duels stays quiet."))
    return
  end
  if action == "" or action == "show" or action == "window" then
    ns.toggleWindow()
  elseif DUEL_ARGS[action] or action:match("^%d%d%d%d%-%d%d$") then
    if action == "top" then args = {} end
    ns.commandHandlers["duels"](args)
  elseif action == "status" then
    ns.status()
  elseif action == "companion" or action == "setup" then
    -- The standalone addon has no Home page: the companion guide (Shim.lua: the three steps, the Store link, then the website's
    -- download, in chat and in a window to copy them).
    ns.showCompanionGuide()
  elseif (action == "carry" or action == "lang") and ns.commandHandlers[action] then
    table.remove(args, 1)
    ns.commandHandlers[action](args)
  else
    ns.message(L(HELP))
  end
end

SLASH_GUILDEDDUELS1 = "/gduels"
SLASH_GUILDEDDUELS2 = "/gduel"
-- Never assign the SlashCmdList global itself (not even `SlashCmdList = SlashCmdList or {}`): that taints it, and
-- every Blizzard slash command typed afterwards (/ginvite, ...) is blocked as "only available to the Blizzard UI".
SlashCmdList["GUILDEDDUELS"] = function(text) ns.slash(text) end

-- The game's addon list button (Addon Compartment): opens the window. A global function named in nothing but this file.
function GuildedDuels_OnAddonCompartmentClick()
  if ns.guildedPresent() then ns.slash("") else ns.toggleWindow() end
end

-- ----- the game's Options > AddOns page (5 Dec 2026) ----------------------------------------------------------------------------
-- Only when Guilded is not loaded: then Guilded's own page has these switches.

local function addonVersion()
  local get = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
  local ok, v = pcall(function() return get and get("GuildedDuels", "Version") end)
  return ok and type(v) == "string" and v or nil
end
function ns.buildOptions()
  if ns.optionsPage or ns.guildedPresent() or not (ns.util and ns.util.optionsPage) or not ns.duels then return end
  ns.optionsPage = ns.util.optionsPage({
    title = "Guilded Duels", version = addonVersion(),
    text = "Duel results, a rating that starts at 1000 each season and head-to-head records. /gduels opens the window.",
    checks = {
      { "Show a card after each of my duels", "A small card with the result, the record and the rank change after each of your duels.",
        function() return ns.duels.cardEnabled() end, function(on) ns.duels.setCardEnabled(on) end },
      { "Say the result of my duels in chat", "One line in your own chat after each of your duels: who won. Only you see it.",
        function() local s = ns.getSettings(); return not (s and s.duelLine == false) end,
        function(on) if ns.duels.setNoticeEnabled then ns.duels.setNoticeEnabled(on) end end },
    },
    buttons = { { "Open the duels window", function() ns.openWindow() end }, { "Get the companion", function() ns.slash("companion") end } },
  })
end

-- ----- login ------------------------------------------------------------------------------------------------------------------

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function()
  local ok, err = pcall(function()
    -- Who this SavedVariables file belongs to, for the companion's upload (Shim.lua; nothing when Guilded is loaded).
    if not ns.captureCharacter() then return end
    pcall(ns.buildOptions)
    -- The trial-account notice, once; Guilded or Guilded Dungeons says it instead when loaded.
    if not ns.addonLoaded("GuildedDungeons") and ns.util.trialNotice then ns.util.trialNotice(ns.getDb()) end
    -- The companion line, once, while no companion was ever seen on this PC; Guilded Dungeons says its own when loaded.
    if not ns.addonLoaded("GuildedDungeons") then ns.companionFirstRun() end
    ns.noteIdentitySoon()
  end)
  if not ok then ns.logDiagnostic("LUA_ERROR", "login: " .. tostring(err)) end
end)
