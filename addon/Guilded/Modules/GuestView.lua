-- Test switch (1 January 2027, owner: "can we use my pc only for the test?"): /guilded guest on
--
-- Two WoW accounts of one PC share one AddOns folder, and with it the lists the Guilded app writes for its owner (Standings.lua and the
-- GuildedData folder): their private core raids too. So a second account could never stand in for a guildmate. With this switch the
-- account forgets what it saved and ignores those lists at every login, before any part of Guilded reads them: it knows only what the
-- game and other players' addons tell it, like a guildmate without the app. Saved per WoW account; nothing on the other account changes.
--
-- Loads right after Util.lua, so that its events come first.
local _, ns = ...
ns = ns or {}
local M = {}
ns.guestView = M

-- Every list the app writes (companion/standings-format.mjs; tests/lua/guest-view.test.ts keeps them equal).
M.LISTS = { "GuildedBank", "GuildedCancelledRaids", "GuildedCompanion", "GuildedCompanionFeatures", "GuildedCoreRaids", "GuildedDni", "GuildedDungeonAccepted", "GuildedDungeonNotes",
  "GuildedDungeonPending", "GuildedEnemies", "GuildedFairBench", "GuildedGroupPosts", "GuildedGroups", "GuildedInvites", "GuildedItems", "GuildedLedgerAccepted", "GuildedLinked",
  "GuildedLinkedAs", "GuildedLinkedMeta", "GuildedLoot", "GuildedNextRaid", "GuildedOrders", "GuildedPromotion", "GuildedPublicRaids", "GuildedRaidCheck", "GuildedRaidSupplies",
  "GuildedRaids", "GuildedReserveRequests", "GuildedRoleBoards" }

local function L(text) return ns.L and ns.L(text) or text end
local switching
function M.on() return type(GuildedDB) == "table" and GuildedDB.guestView == true end
local function forget()
  for _, name in ipairs(M.LISTS) do _G[name] = nil end
  GuildedStandings = { updatedAt = nil, baseGp = 0, players = {} } -- as the addon ships it
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["guest"] = function(args)
  local what = string.lower(args and args[1] or "")
  if what ~= "on" and what ~= "off" then
    ns.message(M.on() and L("This account plays a guildmate without the Guilded app. /guilded guest off ends it.") or L("Usage: /guilded guest on (only on a second WoW account, for a test)"))
    return
  end
  if what == "on" and ns.isOfficer() then ns.message(L("Not on an officer: this is for a second WoW account that plays a guildmate.")) return end
  switching = what -- the game lets only the player reload, never an addon's own code
  ns.message(L("Type /reload now."))
end

local frame = CreateFrame("Frame")
for _, event in ipairs({ "ADDON_LOADED", "PLAYER_LOGIN", "PLAYER_LOGOUT" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, name)
  if event == "PLAYER_LOGOUT" then
    -- What this account saved came from the shared lists: it starts from nothing.
    if switching then GuildedDB, GuildedPresenceDB, GuildedRosterToolsDB = switching == "on" and { guestView = true } or {}, nil, nil end
  elseif M.on() and (event == "PLAYER_LOGIN" or name == "Guilded" or name == "GuildedData") then
    forget()
    if event == "PLAYER_LOGIN" and C_Timer and C_Timer.After then
      C_Timer.After(5, function() ns.message(L("This account plays a guildmate without the Guilded app. /guilded guest off ends it.")) end)
    end
  end
end)
