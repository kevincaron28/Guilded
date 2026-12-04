-- Guilded Dungeons: slash command and login. /gdungeons (or /gdg) status | results | start |
-- complete | abandon | check | score | lang. The Guilded companion reads GuildedDungeonsDB and,
-- once paired with a personal code from guildedwow.com/me/, sends finished runs to the public
-- leaderboards.
local _, ns = ...

local DUNGEON_ACTIONS = { status = true, results = true, start = true, complete = true, abandon = true, check = true, carry = true }

local function words(text)
  local list = {}
  for word in string.gmatch(text or "", "%S+") do list[#list + 1] = word end
  return list
end

function ns.slash(text)
  if ns.guildedPresent() then
    -- Guilded is loaded: hand the command to it (a bare /gdg opens Guilded's dungeons window; the run commands go to
    -- /guilded dungeon), so nothing here opens a second window or says nothing.
    local handler = SlashCmdList and SlashCmdList["GUILDED"]
    local first = string.lower(words(text)[1] or "")
    if type(handler) == "function" and (first == "" or DUNGEON_ACTIONS[first]) then
      pcall(handler, first == "" and "dungeons" or ("dungeon " .. text))
      return
    end
    -- (20 Nov 2026) The first-run setup window lives in Guilded.
    if type(handler) == "function" and first == "setup" then pcall(handler, "setup"); return end
    ns.message(ns.L("Guilded is installed, so it records your dungeon runs: use /guilded dungeon. Guilded Dungeons stays quiet."))
    return
  end
  local args = words(text)
  local action = string.lower(args[1] or "status")
  if not args[1] and ns.dungeonScorePanel and ns.dungeonScorePanel.openOrSay then
    ns.dungeonScorePanel.openOrSay("run") -- /gdg alone opens the window (or says why not)
  elseif DUNGEON_ACTIONS[action] then
    ns.commandHandlers["dungeon"](args)
  elseif action == "score" and not args[2] and ns.dungeonScorePanel then
    ns.dungeonScorePanel.open("season")
  elseif action == "setup" then
    -- The standalone addon has no setup window: the companion steps are the setup (Guilded has the full window).
    for _, line in ipairs(ns.util.companionSteps()) do ns.message(line) end
    ns.message(ns.util.COMPANION_PAGE)
    ns.message(ns.util.COMPANION_DOWNLOAD)
  elseif action == "companion" then
    -- The three steps to get runs to Discord (the standalone addon has no Home page to show them).
    for _, line in ipairs(ns.util.companionSteps()) do ns.message(line) end
    ns.message(ns.util.COMPANION_PAGE)
    ns.message(ns.util.COMPANION_DOWNLOAD)
  elseif (action == "score" or action == "lang" or action == "cards") and ns.commandHandlers[action] then
    table.remove(args, 1)
    ns.commandHandlers[action](args)
  else
    ns.message(ns.L("Commands: /gdungeons status | results | start | complete | abandon | check | score | companion | lang en|fr|auto"))
  end
end

SLASH_GUILDEDDUNGEONS1 = "/gdungeons"
SLASH_GUILDEDDUNGEONS2 = "/gdg"
-- Never assign the SlashCmdList global itself (not even `SlashCmdList = SlashCmdList or {}`): that taints it, and
-- every Blizzard slash command typed afterwards (/ginvite, ...) is blocked as "only available to the Blizzard UI".
SlashCmdList["GUILDEDDUNGEONS"] = function(text) ns.slash(text) end

-- Who this saved file belongs to (the guild key, the characters of this account) is noted by Shim.lua, shared with Guilded Duels.

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function()
  local ok, err = pcall(function()
    -- Who this SavedVariables file belongs to, for the companion's personal upload (Shim.lua; nothing when Guilded is loaded).
    if not ns.captureCharacter() then return end
    local db = ns.getDb()
    ns.util.trialNotice(db) -- once; with Guilded loaded, Guilded says it instead (captureCharacter returned above)
    local identity = ns.compat.identity()
    -- One account SavedVariables file can be used by many alts. Never show the
    -- last synced character's public score as the newly logged-in character's.
    local board = GuildedDungeonsPublicScore
    db.dungeonBoard = nil
    if type(board) == "table" and type(board.character) == "string" and type(board.realm) == "string"
      and ns.normalizeName(board.character) == ns.playerName()
      and string.lower(board.realm) == string.lower(identity.realm or "") then db.dungeonBoard = board end
    ns.noteIdentitySoon()
    if ns.dungeonScorePanel then ns.dungeonScorePanel.refreshVisible() end
  end)
  if not ok then ns.logDiagnostic("LUA_ERROR", "login: " .. tostring(err)) end
end)
