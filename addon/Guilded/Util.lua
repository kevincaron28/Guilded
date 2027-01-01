-- Shared helpers (ns.util) and the paced addon-message queue (ns.comm), used by Core and
-- every module. Loaded first (see Guilded.toc); whatever it needs from Core (names,
-- diagnostics) is looked up when called, so it works before Core has run.
local addonName, ns = ...
ns = ns or {}

local MAX_ADDON_MESSAGE = 255

local function isSecret(value)
  return issecretvalue ~= nil and issecretvalue(value) == true
end

local function normalizeName(name)
  if ns.normalizeName then return ns.normalizeName(name) end
  if type(name) ~= "string" or isSecret(name) then return nil end
  return string.match(name, "^([^%-%s]+)") or name
end

local function playerName()
  if ns.playerName then return ns.playerName() end
  return UnitName and UnitName("player") or "Unknown"
end

local function diag(kind, detail)
  if ns.logDiagnostic then pcall(ns.logDiagnostic, kind, detail) end
end

-- ---------------------------------------------------------------------
-- Small helpers every module shares (ns.util), so each rule lives once.
-- ---------------------------------------------------------------------
local util = ns.util or {}
ns.util = util
-- The game's blue (0070dd: Shaman names, good scores) is hard to read as text on Guilded's navy panels, so text uses a lighter blue.
-- Icons, bars and item links keep the game's own colour; so does a colour the player set with another addon.
util.TEXT_BLUE = "4da3ff"
function util.textRGB(r, g, b)
  if type(r) == "number" and type(g) == "number" and type(b) == "number" and r < 0.02 and math.abs(g - 0.44) < 0.02 and math.abs(b - 0.87) < 0.02 then return 0.3, 0.64, 1 end
  return r, g, b
end
function util.textHex(hex)
  if type(hex) ~= "string" then return hex end
  return (string.gsub(hex, "0070[dD][dDeE]$", util.TEXT_BLUE))
end

-- Quiet login (9.3.6): Core.lua replaces these with the real filters. Until then (and in the standalone
-- Guilded Dungeons addon, which has no Core) they simply print.
local function plainMessage(text) if ns.message then return ns.message(text) end end
ns.infoMessage = ns.infoMessage or plainMessage
ns.helloMessage = ns.helloMessage or plainMessage

-- Whether this PC's companion is alive and has the named feature (GuildedCompanionFeatures, written into the generated files).
-- (9.3.3) A marker with hb = 1 is rewritten by the companion at least hourly, so one a few hours old means the companion stopped;
-- an older companion wrote it only when the guild's data changed, so such a marker keeps the long window.
util.COMPANION_HEARTBEAT_FRESH = 3 * 3600
util.COMPANION_LEGACY_FRESH = 7 * 86400
-- The game replaces the file's global only at a load (login or /reload), so the marker is judged AT THE LOAD: the time of the load and the
-- marker as it was then. A player with a healthy companion who plays for many hours without reloading keeps relaying; one whose marker was
-- already old at the load does not. util.noteCompanionLoad() is called once at login; before that (and in tests) the live time is used.
local function serverNow() return (GetServerTime and GetServerTime()) or time() end
function util.noteCompanionLoad()
  local features = type(GuildedCompanionFeatures) == "table" and GuildedCompanionFeatures or nil
  if util.companionLoad and util.companionLoad.source == features then return end
  local copy = {}
  if features then for key, value in pairs(features) do copy[key] = value end end
  util.companionLoad = { at = serverNow(), features = copy, source = features }
end
function util.companionFeatureFresh(name)
  -- A different table than the one noted (the game never does this inside a session; a test does) is noted again.
  if util.companionLoad then util.noteCompanionLoad() end
  local load = util.companionLoad
  local features = load and load.features or (type(GuildedCompanionFeatures) == "table" and GuildedCompanionFeatures or nil)
  if not features or features[name] ~= true then return false end
  -- `bt` (the bot's time at the write, in the same clock as the game's server time) wins over `at` (the PC's clock) when present.
  local at = tonumber(features.bt) or tonumber(features.at)
  if not at then return false end
  local current = load and load.at or serverNow()
  local heartbeat = features.hb == 1
  local window = heartbeat and util.COMPANION_HEARTBEAT_FRESH or util.COMPANION_LEGACY_FRESH
  local ahead = heartbeat and 3600 or 86400
  return current - at <= window and at <= current + ahead
end

-- The companion (Windows app that sends your data to Discord), in the same three steps everywhere
-- members look: Home, /guilded companion, the login reminder and the "runs waiting" notice.
-- Zero setup since 9.1.0: it finds WoW and the Discord server by itself; signing in is optional.
-- Two cards on the screen at once (the dungeon result card and the duel card) never overlap: when `frame` is about to be shown over
-- `other` (a frame that is already shown), `frame` is moved just above it. The new place is an absolute offset from UIParent,
-- computed from the other card's rectangle: one card is never anchored to the other (two cards anchored to each other is an error).
-- A frame that was just positioned and has no rectangle yet is measured from its own anchor and size.
local ANCHOR_FRACTION = { LEFT = 0, RIGHT = 1, CENTER = 0.5, BOTTOM = 0, TOP = 1 }
local function anchorFractions(point)
  point = tostring(point or "CENTER")
  local x = ANCHOR_FRACTION[point:find("LEFT") and "LEFT" or point:find("RIGHT") and "RIGHT" or "CENTER"]
  local y = ANCHOR_FRACTION[point:find("BOTTOM") and "BOTTOM" or point:find("TOP") and "TOP" or "CENTER"]
  return x, y
end
local function cardRect(f)
  local l, r, t, b = f.GetLeft and f:GetLeft(), f.GetRight and f:GetRight(), f.GetTop and f:GetTop(), f.GetBottom and f:GetBottom()
  if type(l) == "number" and type(r) == "number" and type(t) == "number" and type(b) == "number" then
    -- The game gives a frame's edges in its own scale: the main window at 60% or 150% (/guilded menu scale) is measured in
    -- the screen's units, or the windows beside it land on top of it (150%) or far from it (60%).
    local own, screen = f.GetEffectiveScale and f:GetEffectiveScale(), UIParent and UIParent.GetEffectiveScale and UIParent:GetEffectiveScale()
    local k = type(own) == "number" and type(screen) == "number" and screen > 0 and own / screen or 1
    return l * k, r * k, t * k, b * k
  end
  -- Not laid out yet: from its first anchor to UIParent and its size.
  if not (f.GetPoint and f.GetWidth and f.GetHeight and UIParent and UIParent.GetWidth and UIParent.GetHeight) then return end
  local ok, point, rel, relPoint, x, y = pcall(f.GetPoint, f, 1)
  local w, h = f:GetWidth(), f:GetHeight()
  local pw, ph = UIParent:GetWidth(), UIParent:GetHeight()
  if not (ok and type(w) == "number" and type(h) == "number" and type(pw) == "number" and type(ph) == "number") then return end
  if rel and rel ~= UIParent then return end
  local sx, sy = anchorFractions(point)
  local px, py = anchorFractions(relPoint or point)
  local left = px * pw + (tonumber(x) or 0) - sx * w
  local bottom = py * ph + (tonumber(y) or 0) - sy * h
  return left, left + w, bottom + h, bottom
end
function util.keepApart(frame, other, gap)
  if not (frame and other and other ~= frame and other.IsShown and other:IsShown()) then return false end
  local fl, fr, ft, fb = cardRect(frame)
  local ol, orr, ot, ob = cardRect(other)
  if not (fl and ol) or fr <= ol or fl >= orr or ft <= ob or fb >= ot then return false end
  local ok = pcall(function()
    frame:ClearAllPoints()
    frame:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", ol, ot + (gap or 8))
  end)
  return ok
end

-- Officer windows (Roster admin, Ready to promote, Invite queue) never cover each other or the main Guilded window.
-- `util.placeBeside(frame)` puts `frame` next to the windows that are shown (right side first, then left), clamped to the
-- screen, top aligned with the first of them. With no room beside them, the other officer side windows close (one side
-- window at a time, the main window stays) and it goes beside the main window; only on a screen narrower than both does
-- it cover one window squarely, one strata up. Absolute offsets from UIParent, never anchored to another window.
-- 20 Nov 2026 (seen in game after windows had been dragged): WoW restores a dragged, named window to its saved spot after
-- we place it, and the click that opened a window raises the window it came from afterwards. So positions are never
-- saved, and the placement and raise run again one frame later.
util.OFFICER_WINDOWS = { "GuildedPanel", "GuildedRosterAdmin", "GuildedPromotionPanel", "GuildedInviteQueuePanel" }
local function shownOfficerWindows(frame)
  local list = {}
  for _, name in ipairs(util.OFFICER_WINDOWS) do
    local o = _G[name]
    if o and o ~= frame and o.IsShown and o:IsShown() then
      local l, r, t, b = cardRect(o)
      if l then
        local menu, width = name == "GuildedPanel" and rawget(o, "guildedMenu") or nil, o.GetWidth and o:GetWidth()
        local k = menu and type(width) == "number" and width > 0 and (r - l) / width or 1
        list[#list + 1] = { l = l, r = r, t = t, b = b, main = name == "GuildedPanel", frame = o, menuX = menu and menu.x * k, menuY = menu and menu.y * k }
      end
    end
  end
  return list
end
local function placeOnce(frame, gap)
  local w, h = frame:GetWidth(), frame:GetHeight()
  local sw, sh = UIParent:GetWidth(), UIParent:GetHeight()
  if not (type(w) == "number" and type(h) == "number" and type(sw) == "number" and type(sh) == "number") then return false end
  local others = shownOfficerWindows(frame)
  if #others == 0 then return false end
  local function free(l, t)
    if l < 0 or l + w > sw or t > sh or t - h < 0 then return false end
    for _, o in ipairs(others) do
      if l < o.r and l + w > o.l and t > o.b and t - h < o.t then return false end
    end
    return true
  end
  local function findSpot()
    local top = math.min(others[1].t, sh)
    if top - h < 0 then top = h end
    for _, o in ipairs(others) do
      if free(o.r + gap, top) then return o.r + gap, top end
      if free(o.l - w - gap, top) then return o.l - w - gap, top end
    end
  end
  local left, spotTop = findSpot()
  local covering = false
  if not left then
    -- 9.5.4: no room beside the others. Before any side window is closed (Ready to promote hid Roster admin), go over the
    -- MAIN window's top-left when this window fits inside its width: the other side windows stay fully visible.
    local mainRect
    for _, o in ipairs(others) do if o.main then mainRect = o end end
    -- (28 Dec 2026, in-game check) Roster admin lay on the menu and the page tabs, so no other page could be chosen before it was
    -- moved. First choice: over the page only, right of the menu and under the tabs, also when it sticks out on the right.
    if mainRect and mainRect.menuX then
      local l, t = mainRect.l + mainRect.menuX, math.max(h, math.min(sh, mainRect.t - mainRect.menuY))
      local clear = l >= 0 and l + w <= sw
      for _, o in ipairs(others) do
        if not o.main and l < o.r and l + w > o.l and t > o.b and t - h < o.t then clear = false end
      end
      if clear then left, spotTop, covering = l, t, true end
    end
    if not left and mainRect and w <= (mainRect.r - mainRect.l) then
      local l = math.max(0, math.min(sw - w, mainRect.l))
      local t = math.max(h, math.min(sh, mainRect.t))
      local clear = true
      for _, o in ipairs(others) do
        if not o.main and l < o.r and l + w > o.l and t > o.b and t - h < o.t then clear = false end
      end
      if clear then left, spotTop, covering = l, t, true end
    end
  end
  if not left then
    local closed = false
    for _, o in ipairs(others) do
      if not o.main and o.frame.Hide then o.frame:Hide(); closed = true end
    end
    if closed then
      others = shownOfficerWindows(frame)
      if #others > 0 then left, spotTop = findSpot() end
    end
  end
  if not left and #others > 0 then
    -- Screen narrower than this window and the main one: cover ONE window squarely (its top-left), never half of it.
    local pick = others[1]
    for _, o in ipairs(others) do if (o.r - o.l) * (o.t - o.b) > (pick.r - pick.l) * (pick.t - pick.b) then pick = o end end
    left = math.max(0, math.min(sw - w, pick.l))
    spotTop = math.max(h, math.min(sh, pick.t))
    covering = true
  end
  if not left then return false end
  return pcall(function()
    frame:ClearAllPoints()
    frame:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left, spotTop)
    -- Covering, one strata up (FULLSCREEN, still under tooltips) so the covered window's buttons never draw through it;
    -- beside, DIALOG like the others. Either way above every other shown officer window of its strata.
    if frame.SetFrameStrata then frame:SetFrameStrata(covering and "FULLSCREEN" or "DIALOG") end
    if frame.SetFrameLevel and frame.GetFrameLevel then
      local level = 1
      for _, o in ipairs(others) do
        local ol = o.frame.GetFrameLevel and o.frame:GetFrameLevel()
        if type(ol) == "number" and ol + 10 > level then level = ol + 10 end
      end
      if level > (frame:GetFrameLevel() or 0) then frame:SetFrameLevel(math.min(level, 9000)) end
    end
    if frame.Raise then frame:Raise() end
  end)
end
-- (27 Dec 2026, in-game test) Roster admin stayed on top of every page chosen after it. Choosing a page in the main window
-- closes the officer windows that lie over it; one that stands beside it, or was dragged clear of it, stays.
function util.closeCovering()
  local main = _G.GuildedPanel
  if not (main and main.IsShown and main:IsShown()) then return end
  local l, r, t, b = cardRect(main)
  if not l then return end
  for _, o in ipairs(shownOfficerWindows(main)) do
    if o.l < r and o.r > l and o.b < t and o.t > b and o.frame.Hide then o.frame:Hide() end
  end
end
function util.placeBeside(frame, gap)
  if not (frame and frame.GetWidth and UIParent and UIParent.GetWidth) then return false end
  gap = gap or 8
  if frame.SetDontSavePosition then pcall(frame.SetDontSavePosition, frame, true) end
  if frame.SetUserPlaced then pcall(frame.SetUserPlaced, frame, false) end
  local placed = placeOnce(frame, gap)
  if C_Timer and C_Timer.After then
    C_Timer.After(0, function()
      if frame.IsShown and not frame:IsShown() then return end
      placeOnce(frame, gap)
    end)
  end
  return placed
end

-- Store first, the website's download second (the guides' order everywhere).
util.COMPANION_STORE = "https://apps.microsoft.com/detail/9N680XX3QFL9"
util.COMPANION_PAGE = "https://guildedwow.com/companion/"
util.COMPANION_DOWNLOAD = "https://guildedwow.com/downloads/Guilded.Companion.Setup.exe"
function util.companionSteps()
  local function L(text) return ns.L and ns.L(text) or text end
  return {
    L("Sync with Discord in 3 steps (Windows only):"),
    L("1) Get it from the Microsoft Store (search \"Guild Sync Companion\"), or copy the download link."),
    L("2) Run the installer. It finds WoW and your guild's Discord server by itself."),
    L("3) Keep it open (it starts with Windows). Signing in with Discord is optional."),
  }
end
-- Dungeon roles have one canonical spelling; old snapshots/native APIs use DAMAGER.
function util.dungeonRole(value)
  if type(value) ~= "string" or isSecret(value) then return nil end
  local role = string.upper((string.gsub(value, "^%s*(.-)%s*$", "%1")))
  if role == "DAMAGER" or role == "DPS" then return "DPS" end
  if role == "TANK" or role == "HEALER" then return role end
  return nil
end

-- WoW Forever clients report 1600x (1.60.1 is 16001, 1.60.2 is 16002) and later 16xxx; no other WoW
-- version uses that range. Treat the whole range as Forever so a Forever patch does not turn Guilded off.
local function isForeverInterface(api)
  return type(api) == "number" and api >= 16000 and api < 17000
end
util.isForeverInterface = isForeverInterface

-- Forever's second UnitName result is a surname, not a realm. Since 8.5 Forever keys are the
-- full "First Last" (see util.characterKey); never treat the surname as a realm.
function util.isForever()
  if not GetBuildInfo then return false end
  local ok, _, _, _, interface = pcall(GetBuildInfo)
  return ok and not isSecret(interface) and isForeverInterface(interface)
end

function util.clientInterface()
  if not GetBuildInfo then return nil end
  local ok, _, _, _, api = pcall(GetBuildInfo)
  if ok and not isSecret(api) and type(api) == "number" then return api end
end

-- WoW Forever, plus in game only Classic Era (and its Hardcore realms, 1.15.x = 115xx), TBC Anniversary
-- (2.5.x = 205xx), Mists of Pandaria Classic (5.5.x = 505xx) and Retail (Midnight 12.x = 12xxxx): the companion skips
-- their folders and the bot refuses their uploads. Any other client is "unknown": nothing edition-specific runs.
-- Old saved data may still carry other edition names.
function util.gameEdition()
  local api = util.clientInterface()
  if isForeverInterface(api) then return "forever" end
  if type(api) == "number" and api >= 11500 and api < 11600 then return "classic-era" end
  if type(api) == "number" and api >= 20500 and api < 20600 then return "classic-tbc" end
  if type(api) == "number" and api >= 50500 and api < 50600 then return "classic-mists" end
  if type(api) == "number" and api >= 120000 and api < 130000 then return "retail" end
  return "unknown"
end

-- Blizzard characters are identified by name AND realm; Forever characters by "First Last"
-- (its second UnitName value is a surname, and its realm labels are unreliable).
function util.realmKey(realm)
  if type(realm) ~= "string" or isSecret(realm) then return "" end
  return (realm:gsub("%s+", ""))
end

function util.localRealm()
  local fn = GetNormalizedRealmName or GetRealmName
  if fn then
    local ok, realm = pcall(fn)
    if ok then return util.realmKey(realm) end
  end
  return ""
end

-- WoW Forever characters have a first AND a last name, and one player's alts often share the
-- first name ("Lebowski Holyroller", "Lebowski Greenleaf"). Since 8.5 a Forever key is the full
-- "First Last" (each word capitalized); before, it was the first word only, so such alts shared
-- one ledger account, roster row and Discord character. A first name alone (old saved data, an
-- older guildmate's addon, a bot row from before the fix, a typed command) resolves to the full
-- name only when exactly one known character has that first name; otherwise it stays as is and
-- Modules/ForeverNames.lua lists it for an officer.
local function capitalized(word)
  return word:sub(1, 1):upper() .. word:sub(2):lower()
end

local fullNames, fullNamesSeeded = {}, false -- lower(first) -> { [full] = true }
local seedFullNames
function util.learnFullName(full)
  if type(full) ~= "string" or isSecret(full) then return end
  local first = full:match("^(%S+) %S+$")
  if not first then return end
  seedFullNames()
  local key = first:lower()
  fullNames[key] = fullNames[key] or {}
  fullNames[key][full] = true
end

-- Full names this PC already knows from saved data (roster, guildmates heard, own characters).
seedFullNames = function()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" or fullNamesSeeded == db then return end
  -- Another guild's saved data (or the first call): its own names only.
  fullNames, fullNamesSeeded = {}, db
  for _, tableName in ipairs({ "roster", "peerRoster", "myCharacters", "displayNames" }) do
    for key, value in pairs(type(db[tableName]) == "table" and db[tableName] or {}) do
      if type(key) == "string" then util.learnFullName(util.characterKey(key)) end
      if type(value) == "string" then util.learnFullName(util.characterKey(value))
      elseif type(value) == "table" and type(value.displayName) == "string" then util.learnFullName(util.characterKey(value.displayName)) end
    end
  end
end
-- After a guild switch or in tests: forget and re-read.
function util.resetFullNames() fullNames, fullNamesSeeded = {}, false end

-- The one full name known for a first name, or nil (none, or several: ambiguous).
function util.fullNameFor(first)
  if type(first) ~= "string" then return nil end
  seedFullNames()
  local found
  for full in pairs(fullNames[first:lower()] or {}) do
    if found then return nil end
    found = full
  end
  return found
end
-- Every known full name sharing this first name (for the officer's list of ambiguous keys).
function util.fullNamesFor(first)
  seedFullNames()
  local list = {}
  for full in pairs(fullNames[(first or ""):lower()] or {}) do table.insert(list, full) end
  table.sort(list)
  return list
end

-- A name as one argument of a /guilded command: in quotes when it has two words, so the last name is not read as the next argument.
function util.nameArg(name)
  return type(name) == "string" and name:find(" ", 1, true) and ('"' .. name .. '"') or name
end

function util.characterKey(name, realm)
  if type(name) ~= "string" or isSecret(name) then return nil end
  if isSecret(realm) then return nil end
  name = name:match("^%s*(.-)%s*$")
  -- Missing build information is the old client/test contract: first names only.
  if util.isForever() then
    local base = name:match("^([^%-]+)%-") or name
    local first, last = base:match("^(%S+)%s+(%S+)")
    first = first or base:match("^(%S+)")
    if not first or first == "" then return nil end
    first = capitalized(first)
    if last then
      local full = first .. " " .. capitalized(last)
      util.learnFullName(full)
      return full
    end
    return util.fullNameFor(first) or first
  end
  local first, suffix = name:match("^([^%-%s]+)%-(.+)$")
  first = first or name:match("^([^%-%s]+)")
  if not first or first == "" then return nil end
  first = capitalized(first)
  if not util.clientInterface() then return first end
  realm = util.realmKey(suffix or (realm ~= "" and realm) or util.localRealm())
  return realm ~= "" and (first .. "-" .. realm:lower()) or first
end

-- Saved data from before 8.5 keyed Forever characters by first name. After each roster load
-- (the roster lists every guild member's full name, so "only one Lebowski" is a fact and not a
-- guess from partial data), a first-name key moves to the one full name known for it. Descriptive tables
-- (roster, digests heard, recipes...) merge into an existing full-name entry, newest first.
-- Accounting tables (EP/GP, reserves) never merge: if both keys exist, or several characters
-- share the first name, the old key stays untouched and is listed for an officer
-- (db.nameMigration.flagged, /guilded names). Nothing is ever deleted without a new home.
local NAME_TABLES = {
  { path = { "roster" } }, { path = { "peerRoster" } }, { path = { "readiness" } },
  { path = { "displayNames" } }, { path = { "myCharacters" } }, { path = { "attunements" } },
  { path = { "crafterSeen" } }, { path = { "recipeBook", "people" } }, { path = { "recipeBook", "cooldowns" } },
  { path = { "recipeBook", "cooldownAt" } }, { path = { "scores", "bests" } }, { path = { "scores", "board" } },
  { path = { "relay", "carriers" } }, { path = { "settings", "officers" } },
  { path = { "epgp" }, accounting = true }, { path = { "reserves", "entries" }, accounting = true },
  { path = { "reserves", "plus" }, accounting = true }
}

local function tableAt(db, path)
  local node = db
  for _, step in ipairs(path) do
    if type(node) ~= "table" then return nil end
    node = node[step]
  end
  return type(node) == "table" and node or nil
end

function util.migrateForeverNames(db)
  if not util.isForever() or type(db) ~= "table" then return { moved = 0, flagged = 0 } end
  db.nameMigration = type(db.nameMigration) == "table" and db.nameMigration or {}
  local state = db.nameMigration
  state.flagged = type(state.flagged) == "table" and state.flagged or {}
  local moved, flagged = 0, 0
  for _, spec in ipairs(NAME_TABLES) do
    local where = table.concat(spec.path, ".")
    local entries = tableAt(db, spec.path)
    local keys = {}
    for key in pairs(entries or {}) do
      if type(key) == "string" and not key:find(" ", 1, true) and not key:find("-", 1, true) then table.insert(keys, key) end
    end
    table.sort(keys)
    for _, key in ipairs(keys) do
      local flagKey = where .. ":" .. key
      local full = util.fullNameFor(key)
      local value = entries[key]
      if full and entries[full] == nil then
        entries[full], entries[key] = value, nil
        state.flagged[flagKey] = nil
        moved = moved + 1
      elseif full and not spec.accounting and type(value) == "table" and type(entries[full]) == "table" then
        for field, old in pairs(value) do
          local current = entries[full][field]
          -- The roster scan just created the full-name row: the old row knows the real first sighting.
          if current == nil or ((field == "firstSeen" or field == "joinedAt") and type(old) == "string"
            and type(current) == "string" and old < current) then entries[full][field] = old end
        end
        entries[key] = nil
        state.flagged[flagKey] = nil
        moved = moved + 1
      elseif full and not spec.accounting and type(value) ~= "table" then
        entries[key] = nil -- a string/flag already present under the full name
        moved = moved + 1
      elseif full or #util.fullNamesFor(key) > 1 then
        local candidates = full and { full } or util.fullNamesFor(key)
        if not state.flagged[flagKey] then flagged = flagged + 1 end
        state.flagged[flagKey] = { table = where, key = key, candidates = candidates,
          reason = full and "both" or "shared first name" }
      end
    end
  end
  return { moved = moved, flagged = flagged }
end

-- Lines for /guilded names: first-name keys an officer must sort out by hand.
function util.nameMigrationLines(db)
  local lines = {}
  for _, entry in pairs(type(db) == "table" and type(db.nameMigration) == "table" and db.nameMigration.flagged or {}) do
    if type(entry) == "table" then
      table.insert(lines, string.format("%s %s -> %s (%s)", tostring(entry.table), tostring(entry.key),
        table.concat(type(entry.candidates) == "table" and entry.candidates or {}, " / "), tostring(entry.reason)))
    end
  end
  table.sort(lines)
  return lines
end

-- The first name of a key ("Lebowski" for "Lebowski Holyroller"); the key itself elsewhere.
function util.firstName(key)
  if type(key) ~= "string" then return nil end
  return key:match("^(%S+) ") or key
end

-- (9.4.x, docs/plans/CHARACTER_ID_MATCHING_2026-11-20.md) The character id: the low part of the GUID
-- "Player-<server>-<hex>" as lowercase hex without leading zeros, the same number the bot stores as `wowId`.
-- Nil for anything that is not a plain player GUID (and for a secret value). Never part of a hashed field.
function util.charId(guid)
  if type(guid) ~= "string" or isSecret(guid) or #guid > 40 then return nil end
  local hex = guid:match("^Player%-[^%-]*%-(%x+)$")
  if not hex or #hex > 16 then return nil end
  hex = hex:lower():gsub("^0+", "")
  return hex ~= "" and hex or nil
end
-- A character id as received (from a peer or the saved data): the same shape or nil.
function util.validId(value)
  if type(value) ~= "string" or isSecret(value) or #value < 1 or #value > 16 or not value:match("^%x+$") then return nil end
  value = value:lower():gsub("^0+", "")
  return value ~= "" and value or nil
end
-- The id of a unit token (player, partyN, target...); nil when the client does not give one.
function util.unitId(unit)
  if type(UnitGUID) ~= "function" or type(unit) ~= "string" then return nil end
  local ok, guid = pcall(UnitGUID, unit)
  return ok and util.charId(guid) or nil
end

-- Two names are the same character: equal keys, or (an older addon or saved row that knew only
-- the first name) one is a bare first name and the other a full name starting with it.
-- With both ids known the ids decide (equal = same, different = different, whatever the names say);
-- with an id missing on either side the name rule below applies.
function util.sameCharacter(a, b, idA, idB)
  local ia, ib = util.validId(idA), util.validId(idB)
  if ia and ib then return ia == ib end
  local ka, kb = util.characterKey(a or ""), util.characterKey(b or "")
  if not ka or not kb then return false end
  if ka == kb then return true end
  if not util.isForever() then return false end
  local short, long = ka, kb
  if ka:find(" ", 1, true) then short, long = kb, ka end
  return not short:find(" ", 1, true) and long:find(" ", 1, true) ~= nil and util.firstName(long) == short
end

-- (9.0) The key under which `map` holds this character: the exact key, or, while saved data from
-- an 8.4 companion or guildmate still uses first names, the one key that is the same character
-- (util.sameCharacter). Like the bot's transitional rule, a first name counts only when it is not
-- shared: two matching keys, or two known full names for that first name, mean no match.
function util.findCharacterKey(map, name, id)
  if type(map) ~= "table" or type(name) ~= "string" then return nil end
  if map[name] ~= nil then return name end
  -- (stage B) With a known id the roster's name for it decides, with no scan: that key, or nothing.
  local viaId = id and ns.idToKey and ns.idToKey[util.validId(id) or ""]
  if viaId and map[viaId] ~= nil then return viaId end
  if not util.isForever() then return nil end
  local found
  for key in pairs(map) do
    if type(key) == "string" and util.sameCharacter(key, name) then
      if found then return nil end
      found = key
    end
  end
  if not found then return nil end
  if #util.fullNamesFor(util.firstName(found:find(" ", 1, true) and found or name)) > 1 then return nil end
  return found
end

function util.unitKey(unit)
  local fn = (not util.isForever() and UnitFullName) or UnitName
  if not fn then return nil end
  local ok, first, second = pcall(fn, unit)
  if not ok then return nil end
  if util.isForever() then
    -- Forever's second UnitName value is the surname, not a realm.
    if type(first) == "string" and not isSecret(first) and not first:find(" ", 1, true)
      and type(second) == "string" and not isSecret(second) and second:match("^%S+$") then
      return util.characterKey(first .. " " .. second)
    end
    return util.characterKey(first)
  end
  return util.characterKey(first, second)
end

-- (9.5.12) The player's own key (ns.playerName), asked for in loops and on every addon message. util.unitKey("player") checks the
-- build three times, makes a protected call and rebuilds the name each time; on 4 December 2026 the game's script-time watchdog
-- stopped the dungeon module inside it ("script ran too long") while trash died in a dungeon. A full "First Last" key only depends on
-- what UnitName says, so it is kept while UnitName gives the same answer (one plain call to compare). A first name alone is never
-- kept: it can still become a full name once one is learned (util.fullNameFor).
local playerKeyCache, playerKeyFirst, playerKeySecond
function util.playerKey()
  local first, second
  if UnitName then
    local ok, a, b = pcall(UnitName, "player")
    if ok and type(a) == "string" and not isSecret(a) and not isSecret(b) then first, second = a, b end
  end
  if first and playerKeyCache and first == playerKeyFirst and second == playerKeySecond then return playerKeyCache end
  local key = util.unitKey("player")
  if first and type(key) == "string" and key:find(" ", 1, true) then
    playerKeyCache, playerKeyFirst, playerKeySecond = key, first, second
  else
    playerKeyCache, playerKeyFirst, playerKeySecond = nil, nil, nil
  end
  return key
end

-- A name without its realm. On Forever that keeps "First Last".
function util.bareName(name)
  if type(name) ~= "string" or isSecret(name) then return nil end
  if util.isForever() then return (name:match("^([^%-]+)") or name):match("^%s*(.-)%s*$") end
  return name:match("^([^%-%s]+)") or name
end

local function safeName(value)
  if type(value) ~= "string" or isSecret(value) or #value > 80 or value:find("[|%c]") then return nil end
  value = value:match("^%s*(.-)%s*$")
  return value ~= "" and value or nil
end

function util.rememberDisplayName(raw)
  if not util.isForever() then return end
  raw = safeName(raw)
  if not raw or not raw:find(" ", 1, true) then return end
  local key = normalizeName(raw)
  local db = ns.getDb and ns.getDb()
  if key and db then
    db.displayNames = db.displayNames or {}
    db.displayNames[key] = raw
  end
end

function util.unitDisplayName(unit)
  if not UnitName then return nil end
  local ok, first, second = pcall(UnitName, unit)
  if not ok then return nil end
  first, second = safeName(first), safeName(second)
  if not first then return nil end
  if not util.isForever() then return util.bareName(first) end
  local full
  if GetUnitName then
    local fullOk, value = pcall(GetUnitName, unit, true)
    if fullOk then full = safeName(value) end
  end
  -- The observed Forever API returns "First Last". Never append a realm
  -- on Retail/Classic, or invent a surname when the client withholds it.
  if not full or not full:find(" ", 1, true) then
    full = first:find(" ", 1, true) and first or (second and (first .. " " .. second) or first)
  end
  util.rememberDisplayName(full)
  return full
end

function util.displayName(name)
  if not util.isForever() then return util.bareName(name) end
  local db = ns.getDb and ns.getDb()
  local key = normalizeName(name)
  return (db and db.displayNames and key and safeName(db.displayNames[key])) or name
end
ns.displayName = util.displayName

-- Same spelling rule as the bot's item keys: lower case, separators and control characters
-- become spaces, runs of spaces collapse.
function util.itemKey(name)
  if type(name) ~= "string" then return nil end
  local key = string.lower(name)
  key = string.gsub(key, "[|;~:,%c]", " ")
  key = string.gsub(key, "%s+", " ")
  key = string.gsub(key, "^ ", "")
  key = string.gsub(key, " $", "")
  if key == "" then return nil end
  return key
end

-- Days since 1970-01-01 of a civil date (no time zone in it).
function util.daysFromCivil(y, m, d)
  if m <= 2 then y = y - 1 end
  local era = math.floor(y / 400)
  local yoe = y - era * 400
  local mp = (m + 9) % 12
  local doy = math.floor((153 * mp + 2) / 5) + d - 1
  local doe = yoe * 365 + math.floor(yoe / 4) - math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
end

-- "2026-10-01T23:00:00Z" (fractions allowed) -> seconds since 1970 (UTC), or nil.
function util.isoEpoch(text)
  local y, m, d, hh, mm, ss = string.match(tostring(text or ""), "^(%d+)-(%d+)-(%d+)T(%d+):(%d+):(%d+)")
  if not y then return nil end
  return util.daysFromCivil(tonumber(y), tonumber(m), tonumber(d)) * 86400 + tonumber(hh) * 3600 + tonumber(mm) * 60 + tonumber(ss)
end

-- A bot timestamp (ISO UTC, or seconds) in the player's own time, short: "today 11:56",
-- "yesterday 21:03" or "14/10 21:03". Shown instead of "2026-10-16T15:56:40.149Z".
function util.whenText(stamp)
  local seconds = type(stamp) == "number" and stamp or util.isoEpoch(stamp)
  if not seconds then return nil end
  local L = ns.L or function(text) return text end
  local now = util.serverTime()
  local day, clock = date("%Y-%m-%d", seconds), date("%H:%M", seconds)
  if day == date("%Y-%m-%d", now) then return string.format(L("today %s"), clock) end
  if day == date("%Y-%m-%d", now - 86400) then return string.format(L("yesterday %s"), clock) end
  return date("%d/%m", seconds) .. " " .. clock
end

-- A button at least `min` wide, wider when its translated words need it (`pad`: room around them, 24). Returns the width.
function util.fitButton(button, min, pad)
  local text = button and button.GetFontString and button:GetFontString()
  local needed = text and text.GetStringWidth and text:GetStringWidth()
  local width = type(needed) == "number" and math.max(min, math.ceil(needed + (pad or 24))) or min
  button:SetWidth(width)
  return width
end

-- "Fri 25 Dec 20:00" in the player's language: the game's date() only knows the English names.
function util.dayText(seconds)
  local L = ns.L or function(text) return text end
  return string.format("%s %s %s %s", L(date("%a", seconds)), date("%d", seconds), L(date("%b", seconds)), date("%H:%M", seconds))
end

-- Opens one of the game's own windows (dungeon finder, calendar, guild) the way the game does, so
-- Escape and the other windows treat it normally. A plain frame:Show() bypasses the game's window
-- manager: Escape then opened the Game Menu and left the window open (seen on WoW Forever).
local escapeNames = {}
function util.showWindow(frame)
  if not frame then return end
  local name = frame.GetName and frame:GetName()
  if name and UIPanelWindows and UIPanelWindows[name] and ShowUIPanel then
    ShowUIPanel(frame)
    return
  end
  frame:Show()
  if name and UISpecialFrames and not escapeNames[name] then
    escapeNames[name] = true
    local listed = false
    for _, existing in ipairs(UISpecialFrames) do if existing == name then listed = true break end end
    if not listed then table.insert(UISpecialFrames, name) end
  end
end

-- Closes such a window the same way.
function util.hideWindow(frame)
  if not frame then return end
  local name = frame.GetName and frame:GetName()
  if name and UIPanelWindows and UIPanelWindows[name] and HideUIPanel then HideUIPanel(frame) else frame:Hide() end
end

-- Combat lockdown: the game refuses Show/Hide/SetParent/SetPoint on protected frames (and on
-- anything anchored to or parented under one, like our panel inside the guild window) while
-- the player is in combat, and logs ADDON_ACTION_BLOCKED. util.afterCombat(key, fn) runs fn
-- now out of combat; in combat it queues fn (one slot per key, the latest wins) for
-- PLAYER_REGEN_ENABLED and tells the player once. Returns true when it deferred.
local pendingAfterCombat, pendingOrder, combatNoticeShown, combatWatcher = {}, {}, false, nil
function util.inCombat()
  if type(InCombatLockdown) ~= "function" then return false end
  local ok, value = pcall(InCombatLockdown)
  return ok and value == true
end
local function runAfterCombat()
  local order = pendingOrder
  local actions = pendingAfterCombat
  pendingOrder, pendingAfterCombat = {}, {}
  for _, key in ipairs(order) do
    local fn = actions[key]
    if fn then
      local ok, err = pcall(fn)
      if not ok then diag("LUA_ERROR", "after combat " .. tostring(key) .. ": " .. tostring(err)) end
    end
  end
end
function util.afterCombat(key, fn, quiet)
  if not util.inCombat() then fn() return false end
  if pendingAfterCombat[key] == nil then pendingOrder[#pendingOrder + 1] = key end
  pendingAfterCombat[key] = fn
  if not combatWatcher and CreateFrame then
    combatWatcher = CreateFrame("Frame")
    combatWatcher:RegisterEvent("PLAYER_REGEN_ENABLED")
    combatWatcher:SetScript("OnEvent", function() runAfterCombat() end)
  end
  if not combatNoticeShown and not quiet and ns.message then
    combatNoticeShown = true
    pcall(ns.message, ns.L and ns.L("Guilded will finish this after combat.") or "Guilded will finish this after combat.")
  end
  return true
end
-- For tests: whether anything is waiting for combat to end.
function util.pendingAfterCombat(key) return pendingAfterCombat[key] ~= nil end

-- Invites. On WoW Forever the invite API (GuildInvite, C_GuildInfo.Invite, InviteUnit) is refused to addon code
-- even from a click ("Guilded has been blocked from an action only available to the Blizzard UI"). A secure
-- button running the macro "/ginvite First Last" is refused as well: the owner's taint log of 10 November 2026
-- shows "An action was blocked because of taint from (null) - Invite()" through RunMacroText, with no addon
-- taint at all. A line the addon puts in the chat box is refused too, even after the player types in it ("blocked
-- because of taint from Guilded - Invite()": the chat box's text counts as the addon's; owner tests, same day).
-- Only a line the player typed or pasted is accepted. So the Invite button shows "/ginvite First Last" (guild)
-- or "/invite First Last" (party) selected in Guilded's copy box: Ctrl+C, then paste it in chat and press Enter.
-- util.inviteMacro builds that line; util.inviteButton makes the button (a plain button: no secure frame).
-- Never write to the game's chat box here (ChatFrame_OpenChat, SetText, Insert).

function util.inviteMacro(kind, name)
  if type(name) ~= "string" or isSecret(name) then return nil end
  name = name:match("^%s*(.-)%s*$")
  if name == "" or #name > 80 or name:find("[|%c]") then return nil end
  return (kind == "party" and "/invite " or "/ginvite ") .. name
end

-- (9.4) Party invites go straight to the game: C_PartyInfo.InviteUnit (or InviteUnit) is not a protected call for a
-- PARTY invite. Popular layer addons call it from chat and addon-message events with no click (AutoLayer on Classic,
-- ForeverLayers' "Auto-help" on WoW Forever 1.60.1, 16 Nov 2026). Guilded's earlier refusals were other calls: the
-- guild invite (GuildInvite / C_GuildInfo.Invite, #681: "Guilded tried to call UNKNOWN()"), a secure macro button
-- running /ginvite or /invite, and a line the addon wrote in the chat box ("blocked because of taint from Guilded -
-- Invite()", taint.log 9 Nov: the chat box path). Guild invites stay a copy-box line.
-- Never in combat; only alone or as the group's leader. A refusal anyway (the game raises ADDON_ACTION_BLOCKED or
-- ADDON_ACTION_FORBIDDEN inside the call; Core.lua hands it to util.noteInviteBlocked) is remembered for this client
-- build: from then on every party Invite shows the copy box, with no second popup.
-- Saved: GuildedDB.inviteDirect = { off = true|nil (the player's off switch), refused = "<build>"|nil }.
local function clientBuild()
  if type(GetBuildInfo) ~= "function" then return "?" end
  local ok, _, build = pcall(GetBuildInfo)
  return ok and not isSecret(build) and tostring(build or "?") or "?"
end
util.clientBuild = clientBuild
local function directState()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  db.inviteDirect = type(db.inviteDirect) == "table" and db.inviteDirect or {}
  return db.inviteDirect
end
-- kind "guild" (9.5.1) keeps its own refusal memory (refusedGuild): a refused guild invite must not stop party invites.
function util.directInviteRefused(kind)
  local state = directState()
  local key = kind == "guild" and "refusedGuild" or "refused"
  return state ~= nil and state[key] ~= nil and state[key] == clientBuild()
end
-- On unless the player switched it off or the game refused it on this build.
function util.directInviteOn(kind)
  local state = directState()
  if state and state.off == true then return false end
  return not util.directInviteRefused(kind)
end
function util.setDirectInvite(on)
  local state = directState()
  if not state then return false end
  state.off = (not on) and true or nil
  return true
end
-- Alone, or the leader of my party (a member's invite only asks the leader).
-- allowRaid (optional, 9.5): the leader or an assistant of a raid may invite too (a party converted to a raid).
function util.canPartyInvite(allowRaid)
  if not (IsInGroup and IsInGroup()) then return true end
  if IsInRaid and IsInRaid() then
    if not allowRaid then return false end
    local okRaid, lead = pcall(function() return (UnitIsGroupLeader and UnitIsGroupLeader("player")) or (UnitIsGroupAssistant and UnitIsGroupAssistant("player")) end)
    return okRaid and lead and true or false
  end
  local ok, leader = pcall(function() return UnitIsGroupLeader and UnitIsGroupLeader("player") end)
  return ok and leader and true or false
end
local directAttempt   -- { at = GetTime(), refused = bool } while (and just after) a direct invite runs
local function recordRefusal()
  local state = directState()
  local guild = directAttempt and directAttempt.kind == "guild"
  if state then state[guild and "refusedGuild" or "refused"] = clientBuild() end
  if directAttempt then directAttempt.refused = true end
end
-- Core.lua calls this on every ADDON_ACTION_BLOCKED/FORBIDDEN naming Guilded. True when it was the party invite.
function util.noteInviteBlocked(named)
  local attempt = directAttempt
  if not attempt then return false end
  local now = GetTime and GetTime() or 0
  if now < attempt.at or now - attempt.at > 2 then directAttempt = nil; return false end
  if type(named) == "string" and named ~= "" and named ~= "UNKNOWN" and not named:find("Invite") then return false end
  recordRefusal()
  return true
end
-- A party invite now. Returns true when the game took it without refusing; false (nothing sent) in combat, in a
-- group I do not lead, after a refusal on this build, or when the player switched direct invites off.
function util.partyInvite(name, why, allowRaid)
  if type(name) ~= "string" or isSecret(name) or name == "" or name:find("[|%c]") then return false end
  if util.inCombat() or not util.directInviteOn() or not util.canPartyInvite(allowRaid) then return false end
  local invite = (C_PartyInfo and C_PartyInfo.InviteUnit) or InviteUnit
  if type(invite) ~= "function" then return false end
  directAttempt = { at = GetTime and GetTime() or 0, refused = false }
  ns.guardedCall = { name = "C_PartyInfo.InviteUnit (" .. tostring(why or "party invite") .. ")" }
  local ok = pcall(invite, name)
  ns.guardedCall = nil
  if not ok then recordRefusal() end
  return not directAttempt.refused
end

-- (9.5.1) A guild invite straight from the click: C_GuildInfo.Invite (or GuildInvite) called inside the OnClick of the plain
-- Invite button, nothing deferred, the pattern Fast Guild Invite - Revived uses on Retail. Guilded's own try of 9 Nov 2026
-- (#681) was refused on WoW Forever ("Guilded tried to call UNKNOWN()"), so this is a candidate to confirm in game, not a
-- known-good path: a refusal is remembered per client build (state.refusedGuild) and the button shows the copy box from
-- then on. Never in combat, never without CanGuildInvite, and the name has no realm part.
function util.guildInvite(name)
  if type(name) ~= "string" or isSecret(name) or name == "" or name:find("[|%c]") then return false end
  if util.inCombat() or not util.directInviteOn("guild") then return false end
  -- (9.5.2) Owner test of 23 Nov 2026: WoW Forever refuses C_GuildInfo.Invite even from the click of a plain button ("Guilded has
  -- been blocked from an action only available to the Blizzard UI", then the copy box). So on Forever the API is not called at
  -- all, not even once per build: the copy box comes first. inviteDirect.guildTry = true (set by hand) re-enables the attempt.
  if util.isForever() then
    local state = directState()
    if not (state and state.guildTry == true) then return false end
  end
  if CanGuildInvite and not CanGuildInvite() then return false end
  local invite = (C_GuildInfo and C_GuildInfo.Invite) or GuildInvite
  if type(invite) ~= "function" then return false end
  directAttempt = { at = GetTime and GetTime() or 0, refused = false, kind = "guild" }
  ns.guardedCall = { name = "C_GuildInfo.Invite (Invite button)" }
  local ok = pcall(invite, name)
  ns.guardedCall = nil
  if not ok then recordRefusal() end
  return not directAttempt.refused
end

-- kind: "guild" or "party". The returned button has button.setInvite(name), button.inviteName() (the name it
-- invites right now) and button.inviteLine() (the chat line). A click shows the line in the copy box and says to
-- copy and paste it (or, without a copy box, which line to type), then runs onClick(name, shown).
-- A party button invites directly (util.partyInvite); when the game takes it, onClick(name, false, line, true) runs
-- and no copy box is shown. A guild button always shows the /ginvite line.
function util.inviteButton(parent, kind, text, width, height, onClick)
  local button = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
  if width and button.SetWidth then button:SetWidth(width) end
  if height and button.SetHeight then button:SetHeight(height) end
  if button.SetText then button:SetText(text) end
  local line, target
  function button.inviteName() return target end
  function button.inviteLine() return line end
  function button.setInvite(name)
    -- Forever names are "First Last" (no realm); the roster may append "-Realm", which /ginvite does not need.
    local bare = type(name) == "string" and util.isForever() and util.bareName(name) or name
    line = util.inviteMacro(kind, bare)
    target = line and bare or nil
  end
  local function tr(textKey) return ns.L and ns.L(textKey) or textKey end
  button:SetScript("OnClick", function()
    if not line then return end
    if (kind == "party" and util.partyInvite(target, "Invite button")) or (kind == "guild" and util.guildInvite(target)) then
      if ns.message and button.quiet ~= true then ns.message(string.format(tr("Invited %s."), target)) end
      if onClick then onClick(target, false, line, true) end
      return
    end
    local anchor = type(button.copyAnchor) == "function" and button.copyAnchor() or button.copyAnchor
    local nextFn = type(button.copyNext) == "function" and button.copyNext(target) or nil
    local shown = type(ns.showCopyText) == "function" and (pcall(ns.showCopyText, line, tr("Copy with Ctrl+C, then paste in chat"), anchor, nextFn)) or false
    if ns.message and button.quiet ~= true then
      ns.message(string.format(shown and tr("Copy %s (Ctrl+C), paste it in your chat box (Ctrl+V) and press Enter.") or tr("Type %s to invite them."), line))
    end
    if onClick then onClick(target, shown, line) end
  end)
  return button
end

-- (28 December 2026) A click the companion takes to Discord (a raid answer, a group join, a supply promise) is laid over the list the
-- companion wrote until that list can know it. The click reaches the companion only when the game saves (/reload or logout), so a list written
-- before that save, for someone else's change, says nothing about it. `savedAt` on the click is the first save that held it.
local unsavedClicks, clickSaver = {}, nil
function util.noteClick(click)
  unsavedClicks[click] = true
  if clickSaver or not CreateFrame then return end
  clickSaver = CreateFrame("Frame")
  clickSaver:RegisterEvent("PLAYER_LOGOUT")
  clickSaver:SetScript("OnEvent", function(_, event)
    if event ~= "PLAYER_LOGOUT" then return end
    for saved in pairs(unsavedClicks) do saved.savedAt = util.serverTime() end
    unsavedClicks = {}
  end)
end
-- Whether a list written at `stamp` is newer than the click, `grace` seconds after it included. A click of an older addon has no savedAt.
function util.listKnowsClick(click, stamp, grace)
  if not stamp or unsavedClicks[click] then return false end
  return stamp >= (tonumber(click.at) or 0) + grace and stamp > (tonumber(click.savedAt) or 0)
end

function util.serverTime()
  if GetServerTime then
    local ok, value = pcall(GetServerTime)
    if ok and type(value) == "number" and not isSecret(value) then return value end
  end
  return time()
end

-- Shared data (standings, module switches, ...) is replaced by a "newer" copy. A clock
-- far in the future would pin one copy for good, so anything more than 10 minutes ahead
-- of the server clock is refused. Accepts ISO text or epoch seconds.
local FUTURE_SLACK_SECONDS = 600
function util.tooFarAhead(stamp)
  if type(stamp) == "string" then
    -- A later year is refused before any arithmetic (Lua builds with 32-bit integers would
    -- overflow on far-future seconds).
    local year = tonumber(string.match(stamp, "^(%d+)-"))
    local ok, parts = pcall(date, "!*t", util.serverTime())
    local nowYear = ok and type(parts) == "table" and parts.year or nil
    if year and nowYear and year > nowYear + 1 then return true end
  end
  local seconds = type(stamp) == "number" and stamp or util.isoEpoch(stamp)
  if not seconds then return false end
  return seconds > util.serverTime() + FUTURE_SLACK_SECONDS
end

-- The group chat channel right now, or nil when alone.
function util.groupChannel()
  if IsInRaid and IsInRaid() then return "RAID" end
  if IsInGroup and IsInGroup() then return "PARTY" end
  return nil
end

-- True when `name` is in your raid or party right now (whispered bids and answers only
-- count from the group, never from anyone who happens to whisper a number).
function util.inMyGroup(name)
  name = normalizeName(name)
  if not name then return false end
  if name == playerName() then return true end
  local units = {}
  if IsInRaid and IsInRaid() then
    for i = 1, (GetNumGroupMembers and GetNumGroupMembers() or 0) do units[#units + 1] = "raid" .. i end
  elseif IsInGroup and IsInGroup() then
    for i = 1, 4 do units[#units + 1] = "party" .. i end
  end
  for _, unit in ipairs(units) do
    local ok, unitName = pcall(util.unitKey, unit)
    if ok and not isSecret(unitName) and normalizeName(unitName) == name then return true end
  end
  return false
end

-- The sender text the game last gave for each player in a Guilded addon message. A whisper
-- to a name from the roster or the group must use it: on WoW Forever the first name alone
-- is not a player ("No player named 'Naomine'", 16 October).
local addresses = {}
function util.rememberAddress(raw)
  if type(raw) ~= "string" or isSecret(raw) then return end
  local name = normalizeName(raw)
  if name then addresses[name] = raw end
  util.rememberDisplayName(raw)
  -- Heard from, so online again: whispers to this name may go out.
  if ns.comm and ns.comm.heardFrom then pcall(ns.comm.heardFrom, raw) end
end
function util.address(name)
  local key = normalizeName(name)
  return key and addresses[key] or name
end
-- Plain base64 (RFC 4648), so a pasted string survives chat, edit boxes and Discord.
local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local B64_INDEX = {}
for i = 1, #B64 do B64_INDEX[string.sub(B64, i, i)] = i - 1 end

function util.base64Encode(data)
  local out = {}
  for i = 1, #data, 3 do
    local a, b, c = string.byte(data, i, i + 2)
    local n = a * 65536 + (b or 0) * 256 + (c or 0)
    local c1, c2, c3, c4 = math.floor(n / 262144) % 64, math.floor(n / 4096) % 64, math.floor(n / 64) % 64, n % 64
    out[#out + 1] = string.sub(B64, c1 + 1, c1 + 1) .. string.sub(B64, c2 + 1, c2 + 1)
      .. (b and string.sub(B64, c3 + 1, c3 + 1) or "=") .. (c and string.sub(B64, c4 + 1, c4 + 1) or "=")
  end
  return table.concat(out)
end

function util.base64Decode(text)
  text = string.gsub(text, "%s", "")
  if #text % 4 ~= 0 or string.find(text, "[^A-Za-z0-9+/=]") then return nil end
  local out = {}
  for i = 1, #text, 4 do
    local a, b = B64_INDEX[string.sub(text, i, i)], B64_INDEX[string.sub(text, i + 1, i + 1)]
    local c3, c4 = string.sub(text, i + 2, i + 2), string.sub(text, i + 3, i + 3)
    if not a or not b then return nil end
    local c, d = B64_INDEX[c3] or 0, B64_INDEX[c4] or 0
    local n = a * 262144 + b * 4096 + c * 64 + d
    out[#out + 1] = string.char(math.floor(n / 65536) % 256)
    if c3 ~= "=" then out[#out + 1] = string.char(math.floor(n / 256) % 256) end
    if c4 ~= "=" then out[#out + 1] = string.char(n % 256) end
  end
  return table.concat(out)
end

-- Cuts text to at most `limit` bytes without splitting a UTF-8 character in two.
function util.truncate(text, limit)
  if #text <= limit then return text end
  local cut = string.sub(text, 1, limit)
  -- Walk back over a trailing character that lost some of its bytes.
  local i = #cut
  while i > 0 and i > #cut - 4 do
    local byte = string.byte(cut, i)
    if byte < 128 then break end
    if byte >= 192 then
      local need = byte >= 240 and 4 or byte >= 224 and 3 or 2
      if #cut - i + 1 < need then cut = string.sub(cut, 1, i - 1) end
      break
    end
    i = i - 1
  end
  return cut
end

-- ---------------------------------------------------------------------
-- Trial and veteran accounts: from game version 1.60.1 they cannot send addon messages, so guild sync fails
-- without a word. One local notice, remembered in the addon's saved data until the account is a full one.
-- ---------------------------------------------------------------------
function util.restrictedAccount()
  for _, name in ipairs({ "IsTrialAccount", "IsVeteranTrialAccount" }) do
    local fn = _G[name]
    if type(fn) == "function" then
      local ok, value = pcall(fn)
      if ok and value == true then return true end
    end
  end
  return false
end

function util.trialNotice(store)
  if type(store) ~= "table" then return false end
  if not util.restrictedAccount() then store.trialNoticeShown = nil; return false end
  if store.trialNoticeShown or not ns.message then return false end
  store.trialNoticeShown = true
  local text = "This is a trial or veteran account: WoW does not let it send addon messages, so Guilded cannot sync with your guildmates from it."
  ns.message(ns.L and ns.L(text) or text)
  return true
end

-- ---------------------------------------------------------------------
-- Outgoing addon messages (ns.comm). The server lets each prefix send a
-- burst of about ten messages, then about one a second; anything faster is
-- dropped without a word. Every module sends through this one paced queue
-- per prefix, which also retries a message the game says was throttled.
-- ---------------------------------------------------------------------
local comm = ns.comm or {}
ns.comm = comm
local BURST, PER_SECOND, MAX_TRIES = 8, 1, 5
local MAX_QUEUED = 1024
local INTERACTIVE_RESERVE = 16
local LOCKDOWN_RETRY_SECONDS = 5
-- An urgent ("interactive") message waits out an addon-message lockdown this long, then counts as not sent.
local URGENT_LOCKDOWN_SECONDS = 30
local INSTANCE_RETRY_SECONDS = 10
-- Inside a 5-player dungeon, raid, battleground, arena or scenario (IsInInstance's type).
local HELD_INSTANCES = { party = true, raid = true, pvp = true, arena = true, scenario = true }
function util.inInstance()
  if type(IsInInstance) ~= "function" then return false end
  local ok, inside, kind = pcall(IsInInstance)
  return ok and inside == true and HELD_INSTANCES[kind or ""] == true
end
-- SendAddonMessage result codes (Enum.SendAddonMessageResult) that mean "try again".
local THROTTLED = { [3] = true, [8] = true }
local buckets = {}

-- (9.1.7) One budget for EVERY prefix and channel. Each prefix keeps its own bucket, but about twenty
-- prefixes at a login together sent far more than the server lets one player send: it refused the excess
-- and printed "The number of messages that can be sent is limited" into the chat (owner report, 13 November
-- 2026). The budget lives in a global so Guilded and Guilded Dungeons, which each load this file, share it.
-- The rate adapts (AIMD): it starts at RATE_MAX (2 messages a second) and each real refusal cuts it by 40%
-- (2 becomes 1.2, floor RATE_MIN 0.8); after 30 quiet seconds it recovers 0.5 messages a second per quiet minute.
-- (November 2026) The rate used to be 4 a second, and the game still printed its line ten times in one burst
-- (owner report, 28 November 2026). The server's limit is not published and other addons share it; 2 full
-- messages a second stays under the 800 bytes a second the community's ChatThrottleLib allows itself (the burst
-- of 8 is already inside its 4000 bytes). For CALM_SECONDS after a login or reload, when every addon sends at
-- once, it is CALM_BURST and CALM_RATE.
-- The game prints one refusal line per refused send: only the FIRST of a burst counts as a strike (none while a
-- back-off is running), both addons see the same line, and the chat filter below shows one line per window.
local GLOBAL_BURST, RATE_MAX, RATE_MIN = 8, 2, 0.8
local CALM_SECONDS, CALM_BURST, CALM_RATE = 30, 3, 1
local RECENT_SECONDS, RECENT_MAX = 10, 100  -- what was sent just before a refusal, for /guilded diag
local OWN_LINE_SECONDS = 5         -- a throttle line this soon after one of our sends may be hidden as a repeat
local RESUME_TOKENS = 2            -- after a back-off sending resumes gently, not with a full burst
local HIGH_RESERVE = 2             -- tokens only high-value traffic may use
local LOW_VALUE_RESERVE = 3        -- low-value traffic may only use tokens above this many
local LOW_VALUE_MAX_QUEUED = 3     -- a stale position or presence note is replaced, not queued behind itself
local BACKOFF_FIRST, BACKOFF_MAX, BACKOFF_FORGET = 2, 60, 30
-- Positions and "free to group" notes are the first traffic to wait or be dropped.
local LOW_VALUE = { GuildedMap = true, GuildedLayer = true }
-- Call for help and dungeon run receipts (plus any message queued "interactive") may use the reserved tokens.
-- Of the dungeon traffic only the receipts ("ACK|", "ACKS|") do: a run summary of many parts is ordinary traffic.
local function highValue(prefix, text)
  if prefix == "GuildedSOS" then return true end
  if prefix ~= "GuildedDgn" or type(text) ~= "string" then return false end
  return string.sub(text, 1, 4) == "ACK|" or string.sub(text, 1, 5) == "ACKS|"
end
local function globalBudget()
  local g = _G.GuildedCommBudget
  if type(g) ~= "table" then
    g = { tokens = GLOBAL_BURST, at = nil, rate = RATE_MAX, strikes = 0, throttles = 0, refusals = 0, lastStrike = -1000, backoffUntil = 0 }
    _G.GuildedCommBudget = g
  end
  return g
end

local function nowSeconds()
  local ok, value = pcall(GetTime)
  if ok and type(value) == "number" then return value end
  return time()
end

local function remember(list, entry)
  list[#list + 1] = entry
  while list[1] and (entry.at - list[1].at > RECENT_SECONDS or #list > RECENT_MAX) do table.remove(list, 1) end
end

-- True while the client refuses addon chat (Midnight-era chat messaging lockdown). Missing API: never locked.
function util.chatLocked()
  local fn = C_ChatInfo and C_ChatInfo.InChatMessagingLockdown
  if type(fn) ~= "function" then return false end
  local ok, locked = pcall(fn)
  return ok and locked == true
end

local function rawCall(prefix, text, channel, target, chat)
  if chat then
    if util.chatLocked() then return "refused" end
    local ok, result = pcall(function()
      if C_ChatInfo and C_ChatInfo.SendChatMessage then return C_ChatInfo.SendChatMessage(text, channel, nil, target) end
      if SendChatMessage then return SendChatMessage(text, channel, nil, target) end
      return false
    end)
    if not ok or result == false then return "refused" end
    return "sent"
  end
  local ok, result = pcall(function()
    if C_ChatInfo and C_ChatInfo.SendAddonMessage then return C_ChatInfo.SendAddonMessage(prefix, text, channel, target) end
    if SendAddonMessage then return SendAddonMessage(prefix, text, channel, target) end
    return false
  end)
  if not ok then return "error" end
  if type(result) == "number" then
    if result == 0 then return "sent", result end
    return THROTTLED[result] and "throttled" or "refused", result
  end
  if result == false then return "refused" end
  return "sent"
end

-- ---- whispers to players who are not online ------------------------------------------------------------
-- A whisper (addon message or chat line) to a name that is offline makes the game print "No player named 'X'
-- is currently playing." (ERR_CHAT_PLAYER_NOT_FOUND_S). Guilded whispers guildmates and officers it heard earlier
-- (ledger sums, carried records, dungeon summaries, replies), who may have logged off since: owner report,
-- 11 December 2026. Every whisper Guilded sends is remembered for a few seconds; the game's answer about one of
-- those names is hidden, and the name is skipped for a while (until it is heard again). One shared record and one
-- chat filter for every Guilded addon loaded (Guilded, Guilded Dungeons, Guilded Duels).
local WHISPER_ANSWER_SECONDS = 10 -- the game answers within a second or two; a little slack for lag
local OFFLINE_SKIP_SECONDS = 300  -- a name the game called offline is not whispered again for this long

local function whisperKey(name)
  if type(name) ~= "string" or isSecret(name) or name == "" then return nil end
  return string.lower(string.match(name, "^([^%-]+)") or name)
end

-- (10.0.3) Owner's screenshots, 15 December 2026: "No player named 'Shawir Forever'" four times right after "Shawir Forever went
-- offline", and nothing about it in /guilded diag, so none of those lines matched a remembered whisper. Two more ways to know:
--   * a whisper target written "First-Last" (the game's name-realm form, where Forever's realm slot holds the surname) is also
--     remembered as "first last", the spelling of the game's answer;
--   * the game's own "X has gone offline." line marks X offline at once: queued and new whispers to X are dropped before they
--     go out (no answer line at all), and an answer line about X in the next few minutes is hidden even when the whisper that
--     caused it was sent by code Guilded cannot see, unless the player typed a whisper to X. "X has come online." clears it.
local LEFT_RECENT_SECONDS = 300
local function whisperKeys(name)
  local key = whisperKey(name)
  if not key then return {} end
  local keys = { key }
  if not string.find(name, " ", 1, true) then
    local first, last = string.match(name, "^([^%-%s]+)%-([^%-%s]+)$")
    if first and last then keys[2] = string.lower(first .. " " .. last) end
  end
  return keys
end

local function linePattern(globalName)
  local text = _G[globalName]
  if type(text) ~= "string" or text == "" or isSecret(text) then return nil end
  local escaped = string.gsub(text, "([%^%$%(%)%%%.%[%]%*%+%-%?])", "%%%1")
  local pattern, found = string.gsub(escaped, "%%%%s", "(.+)")
  if found == 0 then return nil end
  return "^" .. pattern .. "$"
end

local function notFoundPattern() return linePattern("ERR_CHAT_PLAYER_NOT_FOUND_S") end

-- The name in a "No player named" line when Guilded whispered it a moment ago (or the game said a moment ago that this player
-- went offline, and the player did not type a whisper to them), else nil.
local function ourOfflineName(text)
  if type(text) ~= "string" or isSecret(text) then return nil end
  local pattern = notFoundPattern()
  local who = pattern and string.match(text, pattern)
  local key = whisperKey(who)
  if not key then return nil end
  local g, t = globalBudget(), nowSeconds()
  local sent = g.whispers and g.whispers[key]
  if sent and t - sent.at <= WHISPER_ANSWER_SECONDS then return who, key, sent end
  local typed = g.typed and g.typed[key]
  if typed and t - typed <= WHISPER_ANSWER_SECONDS then return nil end
  local left = g.left and g.left[key]
  if left and t - left <= LEFT_RECENT_SECONDS then return who, key, { who = "an addon Guilded cannot see" } end
  return nil
end

-- Hides the line (in every chat window) and remembers the name as offline. Listeners (Carry counts a failed
-- carrier) hear each line once, not once per chat window.
function comm.onNotFoundLine(text, lineId)
  local who, key, sent = ourOfflineName(text)
  if not who then return false end
  local g, t = globalBudget(), nowSeconds()
  g.offline = g.offline or {}
  local mark = g.offline[key]
  if type(lineId) ~= "number" or isSecret(lineId) then lineId = 0 end
  local fresh = not mark or (lineId > 0 and mark.line ~= lineId) or (lineId == 0 and t - mark.at > 1)
  if mark and not fresh then return true end
  g.offline[key] = { at = t, line = lineId }
  g.offlineLogged = g.offlineLogged or {}
  local logged = g.offlineLogged[key]
  if not logged or t - logged > OFFLINE_SKIP_SECONDS then
    g.offlineLogged[key] = t
    diag("SEND", string.format("%s is not online: hid the game's line (whispered by %s)", who, tostring(sent.who)))
  end
  for _, listener in ipairs(g.notFoundListeners or {}) do pcall(listener, who) end
  return true
end

-- fn(name) runs once for each hidden "No player named" line about a name Guilded whispered.
function comm.onNotFound(fn)
  if type(fn) ~= "function" then return end
  local g = globalBudget()
  g.notFoundListeners = g.notFoundListeners or {}
  table.insert(g.notFoundListeners, fn)
end

-- True while the game said this name is offline (a few minutes, or until the name is heard again).
function comm.knownOffline(name)
  local g = globalBudget()
  if not g.offline then return false end
  for _, key in ipairs(whisperKeys(name)) do
    local mark = g.offline[key]
    if mark then
      if nowSeconds() - mark.at > OFFLINE_SKIP_SECONDS then g.offline[key] = nil else return true end
    end
  end
  return false
end

function comm.heardFrom(name)
  local g = globalBudget()
  for _, key in ipairs(whisperKeys(name)) do
    if g.offline then g.offline[key] = nil end
    if g.left then g.left[key] = nil end
    if g.offlineLogged then g.offlineLogged[key] = nil end
  end
end

-- One diagnostics line per name (every few minutes at most) when a whisper is not sent because its player is offline.
local function noteOfflineDrop(prefix, target)
  local key = whisperKey(target)
  if not key then return end
  local g, t = globalBudget(), nowSeconds()
  g.dropLogged = g.dropLogged or {}
  local at = g.dropLogged[key]
  if at and t - at <= OFFLINE_SKIP_SECONDS then return end
  g.dropLogged[key] = t
  diag("SEND", string.format("%s is offline: a %s whisper was not sent", tostring(target), tostring(prefix)))
end
comm.noteOfflineDrop = noteOfflineDrop

-- The game's "X has gone offline." (guildmates and friends): X is offline now, before any whisper finds out the hard way.
function comm.wentOffline(name)
  local key = whisperKey(name)
  if not key then return end
  local g, t = globalBudget(), nowSeconds()
  g.offline = g.offline or {}
  g.left = g.left or {}
  g.offline[key] = { at = t, line = 0 }
  g.left[key] = t
  for other, at in pairs(g.left) do
    if t - at > LEFT_RECENT_SECONDS then g.left[other] = nil end
  end
end

-- One game system line about a guildmate or friend logging off or on (ERR_FRIEND_OFFLINE_S, ERR_FRIEND_ONLINE_SS).
-- Returns whether they came online, and their name; nil when the line is neither.
function comm.onPresenceLine(text)
  if type(text) ~= "string" or isSecret(text) then return nil end
  local off = linePattern("ERR_FRIEND_OFFLINE_S")
  local who = off and string.match(text, off)
  if who then
    comm.wentOffline(who)
    return false, who
  end
  local on = linePattern("ERR_FRIEND_ONLINE_SS")
  if on then
    local link, shown = string.match(text, on)
    who = shown or link
    if who then
      comm.heardFrom(who)
      return true, who
    end
  end
  return nil
end

local function rememberWhisper(who, target, t)
  local keys = whisperKeys(target)
  if not keys[1] then return end
  local g = globalBudget()
  g.whispers = g.whispers or {}
  for _, key in ipairs(keys) do g.whispers[key] = { at = t, who = who } end
  for name, entry in pairs(g.whispers) do
    if t - entry.at > WHISPER_ANSWER_SECONDS * 6 then g.whispers[name] = nil end
  end
end

-- A whisper the player typed: the game's answer about that name is theirs and always shows.
local function rememberTyped(target, t)
  local g = globalBudget()
  g.typed = g.typed or {}
  for _, key in ipairs(whisperKeys(target)) do g.typed[key] = t end
  for name, at in pairs(g.typed) do
    if t - at > WHISPER_ANSWER_SECONDS * 6 then g.typed[name] = nil end
  end
end

local function rawSend(prefix, text, channel, target, chat)
  -- A practice raid (Practice.lua) keeps everything inside its own group until it is over.
  if comm.gate and not comm.gate(channel, target, prefix) then return "refused" end
  local g, t = globalBudget(), nowSeconds()
  if channel == "WHISPER" then rememberWhisper(chat and "chat" or prefix, target, t) end
  g.lastSend = t
  g.recent = g.recent or {}
  remember(g.recent, { at = t, who = chat and "chat" or prefix })
  g.sending = true -- the hook below counts only what other addons send
  local status, code = rawCall(prefix, text, channel, target, chat)
  g.sending = false
  return status, code
end

-- Counts other addons' addon messages (they share the server's limit) so a refusal can say who was busy. A
-- post-hook only: it reads nothing, changes nothing and cannot taint the call.
do
  local g = globalBudget()
  if not g.hooked and type(hooksecurefunc) == "function" and type(C_ChatInfo) == "table" and C_ChatInfo.SendAddonMessage then
    g.hooked = pcall(hooksecurefunc, C_ChatInfo, "SendAddonMessage", function()
      local shared = globalBudget()
      if shared.sending then return end
      shared.others = shared.others or {}
      remember(shared.others, { at = nowSeconds() })
    end)
  end
end

-- (10.0.0) Whispers sent by addon code outside comm.send: other addons (their peer and layer whispers), and the raid tools'
-- chat lines that call SendChatMessage directly. Owner's in-game test, 13 December 2026: four "No player named 'Akyza Lilou'"
-- lines right after she logged off, while /guilded diag showed the shared filter hiding the answers to Guilded's own
-- whispers (Ezeja Urbanis, 6 times that day). Every addon whisper is now remembered the same way, so the game's answer about
-- it is hidden too. A whisper the player typed (a chat edit box has the keyboard focus while it is sent: the default chat
-- box, WIM's windows) is never remembered: its "No player named" line is the player's answer and stays. Post-hooks only.
-- Returns true when the keyboard is in an edit box, i.e. the player is typing.
function comm.playerTyping()
  local focus = type(GetCurrentKeyBoardFocus) == "function" and GetCurrentKeyBoardFocus() or nil
  return focus ~= nil and not isSecret(focus)
end
local function noteAddonWhisper(channel, target, chat)
  local shared = globalBudget()
  if shared.sending then return end -- comm.send remembered it already
  if type(channel) ~= "string" or isSecret(channel) or string.upper(channel) ~= "WHISPER" then return end
  if type(target) ~= "string" or isSecret(target) then return end
  if chat and comm.playerTyping() then rememberTyped(target, nowSeconds()); return end
  rememberWhisper(chat and "another addon (chat line)" or "another addon", target, nowSeconds())
end
do
  local g = globalBudget()
  if not g.whisperHooks and type(hooksecurefunc) == "function" then
    local hooked = false
    if type(C_ChatInfo) == "table" and C_ChatInfo.SendAddonMessage then
      hooked = pcall(hooksecurefunc, C_ChatInfo, "SendAddonMessage", function(_, _, channel, target)
        pcall(noteAddonWhisper, channel, target, false)
      end) or hooked
    end
    -- (10.0.3) The logged variant whispers too.
    if type(C_ChatInfo) == "table" and C_ChatInfo.SendAddonMessageLogged then
      hooked = pcall(hooksecurefunc, C_ChatInfo, "SendAddonMessageLogged", function(_, _, channel, target)
        pcall(noteAddonWhisper, channel, target, false)
      end) or hooked
    end
    if type(C_ChatInfo) == "table" and C_ChatInfo.SendChatMessage then
      hooked = pcall(hooksecurefunc, C_ChatInfo, "SendChatMessage", function(_, channel, _, target)
        pcall(noteAddonWhisper, channel, target, true)
      end) or hooked
    end
    if type(SendChatMessage) == "function" and not (type(C_ChatInfo) == "table" and C_ChatInfo.SendChatMessage == SendChatMessage) then
      hooked = pcall(hooksecurefunc, "SendChatMessage", function(_, channel, _, target)
        pcall(noteAddonWhisper, channel, target, true)
      end) or hooked
    end
    g.whisperHooks = hooked
  end
end

-- "last 10 s: Guilded 9 (GuildedSync 5, GuildedDgn 4); other addons 31"
local function recentTraffic(g, t)
  local counts, names, ours, others = {}, {}, 0, 0
  for _, entry in ipairs(g.recent or {}) do
    if t - entry.at <= RECENT_SECONDS then
      if not counts[entry.who] then names[#names + 1] = entry.who end
      counts[entry.who] = (counts[entry.who] or 0) + 1
      ours = ours + 1
    end
  end
  for _, entry in ipairs(g.others or {}) do
    if t - entry.at <= RECENT_SECONDS then others = others + 1 end
  end
  table.sort(names, function(a, b)
    if counts[a] ~= counts[b] then return counts[a] > counts[b] end
    return a < b
  end)
  local parts = {}
  for i = 1, math.min(#names, 4) do parts[i] = names[i] .. " " .. counts[names[i]] end
  return string.format("last %d s: Guilded %d%s; other addons %s", RECENT_SECONDS, ours,
    parts[1] and " (" .. table.concat(parts, ", ") .. ")" or "", g.hooked and tostring(others) or "not counted")
end

local function bucket(prefix)
  local b = buckets[prefix]
  local t = nowSeconds()
  if not b then
    b = { tokens = BURST, at = t, queue = {}, results = { sent = 0, refused = 0, error = 0, throttled = 0, oversized = 0, overflow = 0, abandoned = 0, cancelled = 0, dropped = 0 } }
    buckets[prefix] = b
  end
  b.tokens = math.min(BURST, b.tokens + math.max(0, t - b.at) * PER_SECOND)
  b.at = t
  return b
end

local function removeItem(b, index) return table.remove(b.queue, index) end

local function inCombatNow()
  return (type(InCombatLockdown) == "function" and InCombatLockdown() == true)
    or (type(UnitAffectingCombat) == "function" and UnitAffectingCombat("player") == true)
end

-- The game (or the server through the game) said "slow down". Only the first refusal of a burst is a strike
-- (the game prints one line per refused send, and both addons hear it): while a back-off runs further
-- reports are only counted. A strike silences everything for a growing, jittered while, lowers the rate,
-- empties the budget (sending resumes with RESUME_TOKENS, see globalWait) and drops what is cheap to lose.
-- Returns the seconds of back-off now running.
function comm.noteThrottle()
  local g, t = globalBudget(), nowSeconds()
  g.refusals = (g.refusals or 0) + 1
  if t < (g.backoffUntil or 0) then return g.backoffUntil - t end
  g.throttles = (g.throttles or 0) + 1
  -- The quiet window counts from the END of the previous back-off (it may be 60 s long): a throttle that
  -- persists keeps escalating to BACKOFF_MAX instead of starting over at strike 1.
  if t - math.max(g.lastStrike or -1000, g.backoffUntil or -1000) > BACKOFF_FORGET then g.strikes = 0 end
  g.strikes = math.min((g.strikes or 0) + 1, 8)
  g.lastStrike = t
  g.rate = math.max(RATE_MIN, (g.rate or RATE_MAX) * 0.6)
  local seconds = math.min(BACKOFF_MAX, BACKOFF_FIRST * 2 ^ (g.strikes - 1))
  seconds = seconds * (1 + 0.5 * math.random())
  g.backoffUntil = t + seconds
  g.resume = true
  g.tokens = 0
  g.at = g.backoffUntil
  for prefix, other in pairs(buckets) do
    if LOW_VALUE[prefix] then
      while other.queue[1] do removeItem(other, 1); other.results.dropped = other.results.dropped + 1 end
    end
  end
  if g.strikes == 1 then diag("SEND", string.format("the game throttled sending; everything waits %.0f seconds (%s)", seconds, recentTraffic(g, t))) end
  return seconds
end

-- The throttle line is recognised with the game's own global string, so every language works. If this
-- client's string or event differs from what is matched here, nothing is counted from the chat line and the
-- protection that remains is the budget itself plus the throttled result of SendAddonMessage (codes 3 and 8,
-- rawSend), which calls noteThrottle on its own.
function comm.onSystemMessage(text)
  local known = _G.ERR_CHAT_THROTTLED
  if type(known) ~= "string" or known == "" or type(text) ~= "string" or isSecret(text) then return false end
  if text ~= known then return false end
  comm.noteThrottle()
  return true
end

-- A login or reload: every addon sends at once, so start small and slow.
function comm.loginCalm()
  local g, t = globalBudget(), nowSeconds()
  g.calmUntil = t + CALM_SECONDS
  g.tokens = math.min(g.tokens or CALM_BURST, CALM_BURST)
  g.at = math.max(g.at or t, t)
end

do
  local ok, frame = pcall(CreateFrame, "Frame")
  if ok and type(frame) == "table" and frame.RegisterEvent and frame.SetScript then
    pcall(frame.RegisterEvent, frame, "CHAT_MSG_SYSTEM")
    pcall(frame.RegisterEvent, frame, "PLAYER_ENTERING_WORLD")
    frame:SetScript("OnEvent", function(_, event, first, second)
      if event == "PLAYER_ENTERING_WORLD" then
        if first == true or second == true then pcall(comm.loginCalm) end
        return
      end
      pcall(comm.onSystemMessage, first)
      pcall(comm.onPresenceLine, first)
    end)
  end
end

-- True when this chat window should NOT show a throttle line: one is shown per back-off window, and only
-- repeats that follow our own sends are hidden (with Guilded quiet, the player's refused message is always
-- told). Each chat window asks separately, so the line that is shown is shown in all of them.
function comm.hideThrottleLine(window, text, lineId)
  local known = _G.ERR_CHAT_THROTTLED
  if type(text) ~= "string" or isSecret(text) or type(known) ~= "string" or known == "" or text ~= known then return false end
  local g, t = globalBudget(), nowSeconds()
  if t - (g.lastSend or -1000) > OWN_LINE_SECONDS then return false end
  if type(lineId) ~= "number" or isSecret(lineId) then lineId = 0 end
  local line = g.line
  if not line or t >= math.max(line.expires, g.backoffUntil or 0) then
    g.line = { id = lineId, expires = t + BACKOFF_FIRST, windows = { [window or "?"] = true } }
    return false
  end
  if lineId > 0 and line.id > 0 then return lineId ~= line.id end
  if not line.windows[window or "?"] then
    line.windows[window or "?"] = true
    return false
  end
  return true
end
do
  local add = (ChatFrameUtil and ChatFrameUtil.AddMessageEventFilter) or ChatFrame_AddMessageEventFilter
  local g = globalBudget()
  -- Once for both addons: two filters would each count the other's window as a repeat.
  if type(add) == "function" and not g.lineFilter then
    g.lineFilter = pcall(add, "CHAT_MSG_SYSTEM", function(window, _, text, ...)
      local lineId = (select(10, ...))
      local ok, hide = pcall(comm.hideThrottleLine, window, text, lineId)
      if ok and hide == true then return true end
      -- "No player named" after one of Guilded's own whispers (see onNotFoundLine).
      ok, hide = pcall(comm.onNotFoundLine, text, lineId)
      return ok and hide == true
    end)
  end
end

-- Seconds until the global budget could allow one more message (0 = now), for this lane. Refills only after
-- the back-off check; the first refill after a back-off starts from RESUME_TOKENS.
local function globalWait(item, prefix)
  local g, t = globalBudget(), nowSeconds()
  if (g.backoffUntil or 0) > t then return g.backoffUntil - t end
  if g.resume then
    g.resume = false
    g.tokens, g.at = RESUME_TOKENS, t
  end
  g.at = g.at or t
  local dt = math.max(0, t - g.at)
  g.rate = g.rate or RATE_MAX
  if t - (g.lastStrike or -1000) > 30 and g.rate < RATE_MAX then g.rate = math.min(RATE_MAX, g.rate + 0.5 * dt / 60) end
  local calm = t < (g.calmUntil or 0)
  local rate = calm and math.min(g.rate, CALM_RATE) or g.rate
  g.tokens = math.min(calm and CALM_BURST or GLOBAL_BURST, g.tokens + dt * rate)
  g.at = t
  local need = 1 + HIGH_RESERVE
  if item.interactive or highValue(prefix, item.text) then need = 1
  elseif LOW_VALUE[prefix] then need = 1 + LOW_VALUE_RESERVE end
  if g.tokens >= need then return 0 end
  -- Positions need more than a calm budget holds: they wait for its end (and are replaced meanwhile).
  if calm and need > CALM_BURST then return g.calmUntil - t end
  return (need - g.tokens) / rate
end

local pump
local function schedule(prefix, b)
  if b.scheduled or not (C_Timer and C_Timer.After) then return end
  b.scheduled = true
  local delay = math.max(1 / PER_SECOND, (b.retryAt or 0) - b.at)
  -- A wait caused by the shared budget is usually shorter than the per-prefix second.
  if b.sharedWait then delay = math.max(0.25, (b.retryAt or 0) - b.at); b.sharedWait = nil end
  C_Timer.After(delay, function() b.scheduled = false; pump(prefix) end)
end

pump = function(prefix)
  local b = bucket(prefix)
  if b.retryAt and b.at < b.retryAt then
    schedule(prefix, b)
    return
  end
  b.retryAt = nil
  while b.queue[1] and b.tokens >= 1 do
    -- Only explicitly independent traffic may bypass bulk transfers. Keep FIFO
    -- inside each lane, with one bulk packet after four interactive packets.
    local index = 1
    if (b.interactiveBurst or 0) < 4 then
      for i, candidate in ipairs(b.queue) do if candidate.interactive then index = i break end end
    else
      for i, candidate in ipairs(b.queue) do if not candidate.interactive then index = i break end end
    end
    local item = b.queue[index]
    -- (9.3) Guild items held back inside an instance never stand in front of the group messages of the live run.
    if item.holdInInstance and util.inInstance() then
      for i, candidate in ipairs(b.queue) do
        if not candidate.holdInInstance then index = i; item = candidate break end
      end
    end
    -- The shared budget: wait for it (and any back-off) for the lane about to send, so an interactive
    -- message does not wait behind a bulk head of the queue.
    local wait = globalWait(item, prefix)
    if LOW_VALUE[prefix] and inCombatNow() then wait = math.max(wait, 2) end
    if wait > 0 then
      b.retryAt = b.at + math.max(0.25, wait)
      b.sharedWait = true
      break
    end
    if item.holdInInstance and util.inInstance() then
      -- Background sync waits outside; FIFO order and the guard are kept for the retry.
      b.retryAt = b.at + INSTANCE_RETRY_SECONDS
      b.lastResult, b.lastCode = "held", nil
      b.results.held = (b.results.held or 0) + 1
      break
    end
    local allowed = true
    if item.guard then
      local ok, value = pcall(item.guard)
      allowed = ok and value == true
    end
    if not allowed then
      removeItem(b, index)
      b.results.cancelled = b.results.cancelled + 1
    elseif item.channel == "WHISPER" and comm.knownOffline(item.target) then
      -- (10.0.3) The player logged off while this whisper waited (a throttle back-off, a busy queue): it would only print
      -- "No player named" in chat. The sender hears it was not sent.
      removeItem(b, index)
      b.results.dropped = b.results.dropped + 1
      noteOfflineDrop(prefix, item.target)
      if type(item.onAbandon) == "function" then pcall(item.onAbandon) end
    else
      local status, code = rawSend(prefix, item.text, item.channel, item.target, item.chat)
      -- Lockdown may outlast a combat encounter. Keep ordered, replay-safe data
      -- queued without using its throttle retries or probing on each enqueue.
      local locked = code == 11
      if locked and item.interactive then
        item.lockedAt = item.lockedAt or b.at
        locked = b.at - item.lockedAt < URGENT_LOCKDOWN_SECONDS
      end
      if locked and (item.retryLockdown or item.interactive) then
        b.retryAt = b.at + LOCKDOWN_RETRY_SECONDS
        b.lastResult, b.lastCode = "lockdown", code
        break
      end
      b.results[status] = b.results[status] + 1
      if status == "sent" then b.results.bytes = (b.results.bytes or 0) + #item.text end
      b.lastResult, b.lastCode = status, code
      if status == "throttled" then
        b.tokens = 0
        comm.noteThrottle()
        b.retryAt = b.at + math.max(1, (globalBudget().backoffUntil or 0) - b.at)
        item.tries = (item.tries or 0) + 1
        if item.tries >= MAX_TRIES then
          removeItem(b, index)
          b.results.abandoned = b.results.abandoned + 1
          -- (9.3) The sender may want to offer the data again later instead of losing it silently.
          if type(item.onAbandon) == "function" then pcall(item.onAbandon) end
          diag("SEND", prefix .. ": gave up on a message after " .. MAX_TRIES .. " throttled tries")
        end
        break
      end
      removeItem(b, index)
      b.interactiveBurst = item.interactive and ((b.interactiveBurst or 0) + 1) or 0
      b.tokens = b.tokens - 1
      local g = globalBudget()
      g.tokens = math.max(0, g.tokens - 1)
      if status == "sent" then
        if type(item.onSent) == "function" then pcall(item.onSent) end
      elseif item.interactive then
        diag("SEND", string.format("%s: an urgent message was not sent (%s, code %s; %d refused so far)",
          prefix, status, tostring(code or "none"), b.results.refused))
        if type(item.onAbandon) == "function" then pcall(item.onAbandon) end
      end
    end
  end
  if b.queue[1] then schedule(prefix, b) end
end

-- (10.0.3) On WoW Forever a first name alone is never a player ("No player named 'Naomine'", 16 October). A whisper to one (old
-- saved data that still uses first names: /guilded names) goes to the one full name known for it; when several characters share
-- that first name ("Shawir Qc", "Shawir Forever") nobody is whispered, so the message can never reach the wrong character.
-- Returns the target to use, or nil.
local firstNameNoted = {}
function comm.whisperTarget(target)
  if type(target) ~= "string" or isSecret(target) then return target end
  if not util.isForever() then return target end
  local bare = string.match(target, "^([^%-]+)") or target
  if string.find(bare, " ", 1, true) then return target end
  local first = string.match(bare, "^%s*(%S+)%s*$")
  if not first then return target end
  local known = util.fullNamesFor(first)
  if #known == 1 then return util.address(known[1]) end
  if #known > 1 then
    if not firstNameNoted[string.lower(first)] then
      firstNameNoted[string.lower(first)] = true
      diag("SEND", string.format("not whispered: '%s' is a first name shared by %d characters (/guilded names)", first, #known))
    end
    return nil
  end
  return target
end

-- Queues one message; it goes out at once when the prefix has room. Returns false when
-- there is nowhere to send it, the payload exceeds the limit, or the queue is full.
-- FIFO within each lane: leave all snapshot headers/chunks/end markers on the
-- default lane. Only independent, latency-sensitive messages opt into interactive.
-- Optional guard is rechecked before every attempt, including throttled retries.
-- "retry-lockdown" uses the bulk FIFO and retains packets through AddOnMessageLockdown.
-- "hold-in-instance" does the same and also waits while the player is inside a dungeon, raid,
-- battleground or arena (guild messages are unreliable there), for background sync only.
-- A false result or error discards the packet without consuming a send token.
-- True only means "queued". An "interactive" sender that must tell the player what happened passes onSent (the game
-- took it) and onAbandon (refused, or still locked down after URGENT_LOCKDOWN_SECONDS); exactly one is called, unless
-- its guard cancels it. Both may run before comm.send returns.
function comm.send(prefix, text, channel, target, guard, priority, onAbandon, onSent)
  if not channel then return false end
  text = tostring(text)
  local b = bucket(prefix)
  -- The game just said this player is offline: another whisper would only print "No player named" again.
  if channel == "WHISPER" then
    target = comm.whisperTarget(target)
    if not target or comm.knownOffline(target) then
      b.results.dropped = b.results.dropped + 1
      if target then noteOfflineDrop(prefix, target) end
      return false
    end
  end
  if #text > MAX_ADDON_MESSAGE then
    b.results.oversized = b.results.oversized + 1
    diag("SEND", string.format("%s: rejected a %d-byte message (limit %d)", prefix, #text, MAX_ADDON_MESSAGE))
    return false
  end
  pump(prefix)
  if #b.queue >= (priority == "interactive" and MAX_QUEUED or MAX_QUEUED - INTERACTIVE_RESERVE) then
    b.results.overflow = b.results.overflow + 1
    if b.results.overflow == 1 then diag("SEND", prefix .. ": message queue full; retry sync later") end
    return false
  end
  local hold = priority == "hold-in-instance"
  local item = { text = text, channel = channel, target = target, guard = guard,
    onAbandon = onAbandon, onSent = onSent, interactive = priority == "interactive", retryLockdown = hold or priority == "retry-lockdown", holdInInstance = hold }
  -- A position or presence note is only worth sending fresh: the oldest waiting one gives way.
  if LOW_VALUE[prefix] then
    while #b.queue >= LOW_VALUE_MAX_QUEUED do
      removeItem(b, 1)
      b.results.dropped = b.results.dropped + 1
    end
  end
  table.insert(b.queue, item)
  pump(prefix)
  return true
end

-- A SendChatMessage line (raid or party text, whispers) that spends the same global budget. It is sent at
-- once, inside the click that asked for it, or not at all: a line delayed by a queue would leave a timer,
-- which the game may refuse outside a hardware event, and a ready check or bid arriving seconds late is
-- worse than none. Returns true when it went out; false (with one short local note) when the budget or a
-- back-off says wait.
--
-- RESULT lines (auction winner or "no bids", council close, bid and reserve acknowledgements) pass
-- opts.result = true: they matter and are often raised by a timer or a whisper, not a click. They use the
-- reserve like SOS and receipts, and when even that is unavailable (budget empty, a back-off running) they
-- wait in a short bounded list and go out in order as soon as the budget allows, for at most RESULT_RETRY_SECONDS
-- (the list holds RESULT_RETRY_MAX lines; the oldest goes first, the newest is refused when full). Only after
-- that is a line dropped, with one local note. Convenience lines (ready check post, roll announce) are never
-- queued: immediate-or-drop. Every chat line, result or convenience, is "interactive" for the budget, so all
-- of them may use the tokens kept back from bulk sync; the difference is only that a result line waits.
local RESULT_RETRY_MAX, RESULT_RETRY_SECONDS = 12, 120
local resultQueue, resultScheduled = {}, false
local function noteChatDropped()
  if ns.message and ns.L then pcall(ns.message, ns.L("Too many messages just now: wait a moment and try again.")) end
end
local function pumpResults()
  resultScheduled = false
  while resultQueue[1] do
    local item = resultQueue[1]
    if nowSeconds() > item.deadline then
      table.remove(resultQueue, 1)
      noteChatDropped()
    else
      local wait = globalWait({ interactive = true }, "chat")
      if wait > 0 then
        if C_Timer and C_Timer.After then
          resultScheduled = true
          C_Timer.After(math.max(0.5, wait + 0.05), pumpResults)
        end
        return
      end
      local g = globalBudget()
      g.tokens = math.max(0, g.tokens - 1)
      table.remove(resultQueue, 1)
      rawSend("chat", item.text, item.channel, item.target, true)
    end
  end
end

function comm.chat(text, channel, target, opts)
  if not channel then return false end
  text = tostring(text)
  -- (10.0.3) Same rule as comm.send: no whisper line to a player the game said is offline, or to a shared first name.
  if channel == "WHISPER" then
    target = comm.whisperTarget(target)
    if not target or comm.knownOffline(target) then
      if target then noteOfflineDrop("chat", target) end
      return false
    end
  end
  local result = type(opts) == "table" and opts.result or opts == true
  -- A waiting result line keeps its place: a newer one never jumps ahead of it.
  local wait = (result and resultQueue[1]) and 1 or globalWait({ interactive = true }, "chat")
  if wait > 0 then
    if result and C_Timer and C_Timer.After and #resultQueue < RESULT_RETRY_MAX then
      resultQueue[#resultQueue + 1] = { text = text, channel = channel, target = target, deadline = nowSeconds() + RESULT_RETRY_SECONDS }
      if not resultScheduled then
        resultScheduled = true
        C_Timer.After(0.5, pumpResults)
      end
      return true
    end
    noteChatDropped()
    return false
  end
  local g = globalBudget()
  g.tokens = math.max(0, g.tokens - 1)
  return rawSend("chat", text, channel, target, true) == "sent"
end

-- Result lines still waiting to go out (tests and /guilded sync stats).
function comm.resultsWaiting() return #resultQueue end

-- Forgets what still waits for its turn to the group or to one player (the end of a practice raid).
function comm.dropWaiting()
  for _, b in pairs(buckets) do
    for i = #b.queue, 1, -1 do if b.queue[i].channel ~= "GUILD" and b.queue[i].channel ~= "OFFICER" then removeItem(b, i) end end
  end
  for i = #resultQueue, 1, -1 do table.remove(resultQueue, i) end
end

-- Messages still waiting for a prefix (0 when everything went out).
function comm.pending(prefix)
  local b = buckets[prefix]
  return b and #b.queue or 0
end

-- Client API results, not delivery receipts. No payloads or destinations are retained.
-- Return a copy so diagnostics cannot change the queue or its counters.
function comm.status(prefix)
  local b = buckets[prefix]
  return {
    sent = b and b.results.sent or 0, refused = b and b.results.refused or 0,
    errors = b and b.results.error or 0, throttled = b and b.results.throttled or 0,
    oversized = b and b.results.oversized or 0, overflow = b and b.results.overflow or 0,
    abandoned = b and b.results.abandoned or 0, cancelled = b and b.results.cancelled or 0,
    dropped = b and b.results.dropped or 0,
    queued = b and #b.queue or 0, lastResult = b and b.lastResult or nil,
    lastCode = b and b.lastCode or nil
  }
end

-- Back-off state for tests and /guilded sync stats: throttle reports seen and seconds left to wait.
function comm.budget()
  local g = globalBudget()
  return { throttles = g.throttles or 0, refusals = g.refusals or 0, rate = g.rate or RATE_MAX, strikes = g.strikes or 0, waiting = math.max(0, (g.backoffUntil or 0) - nowSeconds()) }
end

-- (9.0) This session's addon traffic, all prefixes together (for /guilded sync stats):
-- messages sent and their bytes, messages held inside instances, and what Transport.lua
-- counted as received from guildmates' Guilded addons.
comm.received = comm.received or { count = 0, bytes = 0 }
function comm.totals()
  local out = { sent = 0, bytes = 0, held = 0, queued = 0, received = comm.received.count, receivedBytes = comm.received.bytes }
  for _, b in pairs(buckets) do
    out.sent = out.sent + (b.results.sent or 0)
    out.bytes = out.bytes + (b.results.bytes or 0)
    out.held = out.held + (b.results.held or 0)
    out.queued = out.queued + #b.queue
  end
  return out
end

-- Registers an addon message prefix with whichever API this client has.
function comm.register(prefix)
  pcall(function()
    if C_ChatInfo and C_ChatInfo.RegisterAddonMessagePrefix then C_ChatInfo.RegisterAddonMessagePrefix(prefix)
    elseif RegisterAddonMessagePrefix then RegisterAddonMessagePrefix(prefix) end
  end)
end

-- ---------------------------------------------------------------------
-- Professions have ONE identity in every game language (owner report, 9 November 2026: "Cooking" and
-- "Cuisine" showed as two professions). The key is the English name, from the skill line id when the
-- game gives it, else from any client's localized name. Same table as the bot's
-- src/services/profession-names.ts (tests/lua/profession-names.test.ts keeps them equal). Accented
-- names are escapes because the validator rejects non-ASCII.
-- ---------------------------------------------------------------------
local SKILL_LINES = { [171] = "Alchemy", [164] = "Blacksmithing", [333] = "Enchanting", [202] = "Engineering", [182] = "Herbalism", [773] = "Inscription", [755] = "Jewelcrafting", [165] = "Leatherworking", [186] = "Mining", [393] = "Skinning", [197] = "Tailoring", [185] = "Cooking", [129] = "First Aid", [356] = "Fishing", [794] = "Archaeology", [40] = "Poisons" }
local NAMES = {
  ["Alchemy"] = "Alchemy", ["Alchimie"] = "Alchemy", ["Alquimia"] = "Alchemy", ["Alchimia"] = "Alchemy", ["\208\144\208\187\209\133\208\184\208\188\208\184\209\143"] = "Alchemy",
  ["Blacksmithing"] = "Blacksmithing", ["Forge"] = "Blacksmithing", ["Schmiedekunst"] = "Blacksmithing", ["Herrer\195\173a"] = "Blacksmithing", ["Ferraria"] = "Blacksmithing", ["Forgiatura"] = "Blacksmithing", ["\208\154\209\131\208\183\208\189\208\181\209\135\208\189\208\190\208\181 \208\180\208\181\208\187\208\190"] = "Blacksmithing",
  ["Enchanting"] = "Enchanting", ["Enchantement"] = "Enchanting", ["Verzauberkunst"] = "Enchanting", ["Encantamiento"] = "Enchanting", ["Encantamento"] = "Enchanting", ["Incantamento"] = "Enchanting", ["\208\157\208\176\208\187\208\190\208\182\208\181\208\189\208\184\208\181 \209\135\208\176\209\128"] = "Enchanting",
  ["Engineering"] = "Engineering", ["Ing\195\169nierie"] = "Engineering", ["Ingenieurskunst"] = "Engineering", ["Ingenier\195\173a"] = "Engineering", ["Engenharia"] = "Engineering", ["Ingegneria"] = "Engineering", ["\208\152\208\189\208\182\208\181\208\189\208\181\209\128\208\189\208\190\208\181 \208\180\208\181\208\187\208\190"] = "Engineering",
  ["Herbalism"] = "Herbalism", ["Herboristerie"] = "Herbalism", ["Kr\195\164uterkunde"] = "Herbalism", ["Herborister\195\173a"] = "Herbalism", ["Herborismo"] = "Herbalism", ["Erboristeria"] = "Herbalism", ["\208\162\209\128\208\176\208\178\208\189\208\184\209\135\208\181\209\129\209\130\208\178\208\190"] = "Herbalism",
  ["Inscription"] = "Inscription", ["Calligraphie"] = "Inscription", ["Inschriftenkunde"] = "Inscription", ["Inscripci\195\179n"] = "Inscription", ["Escrivania"] = "Inscription", ["Runografia"] = "Inscription", ["\208\157\208\176\209\135\208\181\209\128\209\130\208\176\208\189\208\184\208\181"] = "Inscription",
  ["Jewelcrafting"] = "Jewelcrafting", ["Joaillerie"] = "Jewelcrafting", ["Juwelenschleifen"] = "Jewelcrafting", ["Joyer\195\173a"] = "Jewelcrafting", ["Joalheria"] = "Jewelcrafting", ["Oreficeria"] = "Jewelcrafting", ["\208\174\208\178\208\181\208\187\208\184\209\128\208\189\208\190\208\181 \208\180\208\181\208\187\208\190"] = "Jewelcrafting",
  ["Leatherworking"] = "Leatherworking", ["Travail du cuir"] = "Leatherworking", ["Lederverarbeitung"] = "Leatherworking", ["Peleter\195\173a"] = "Leatherworking", ["Couraria"] = "Leatherworking", ["Conciatura"] = "Leatherworking", ["\208\154\208\190\208\182\208\181\208\178\208\189\208\184\209\135\208\181\209\129\209\130\208\178\208\190"] = "Leatherworking",
  ["Mining"] = "Mining", ["Minage"] = "Mining", ["Bergbau"] = "Mining", ["Miner\195\173a"] = "Mining", ["Minera\195\167\195\163o"] = "Mining", ["Estrazione"] = "Mining", ["\208\147\208\190\209\128\208\189\208\190\208\181 \208\180\208\181\208\187\208\190"] = "Mining",
  ["Skinning"] = "Skinning", ["D\195\169pe\195\167age"] = "Skinning", ["K\195\188rschnerei"] = "Skinning", ["Desuello"] = "Skinning", ["Desollar"] = "Skinning", ["Esfolamento"] = "Skinning", ["Scuoiatura"] = "Skinning", ["\208\161\208\189\209\143\209\130\208\184\208\181 \209\136\208\186\209\131\209\128"] = "Skinning",
  ["Tailoring"] = "Tailoring", ["Couture"] = "Tailoring", ["Schneiderei"] = "Tailoring", ["Sastrer\195\173a"] = "Tailoring", ["Alfaiataria"] = "Tailoring", ["Sartoria"] = "Tailoring", ["\208\159\208\190\209\128\209\130\208\189\209\143\208\182\208\189\208\190\208\181 \208\180\208\181\208\187\208\190"] = "Tailoring",
  ["Cooking"] = "Cooking", ["Cuisine"] = "Cooking", ["Kochkunst"] = "Cooking", ["Cocina"] = "Cooking", ["Culin\195\161ria"] = "Cooking", ["Cucina"] = "Cooking", ["\208\154\209\131\208\187\208\184\208\189\208\176\209\128\208\184\209\143"] = "Cooking",
  ["First Aid"] = "First Aid", ["Premiers soins"] = "First Aid", ["Secourisme"] = "First Aid", ["Erste Hilfe"] = "First Aid", ["Primeros auxilios"] = "First Aid", ["Primeiros Socorros"] = "First Aid", ["Primo Soccorso"] = "First Aid", ["\208\159\208\181\209\128\208\178\208\176\209\143 \208\191\208\190\208\188\208\190\209\137\209\140"] = "First Aid",
  ["Fishing"] = "Fishing", ["P\195\170che"] = "Fishing", ["Angeln"] = "Fishing", ["Pesca"] = "Fishing", ["\208\160\209\139\208\177\208\189\208\176\209\143 \208\187\208\190\208\178\208\187\209\143"] = "Fishing",
  ["Archaeology"] = "Archaeology", ["Arch\195\169ologie"] = "Archaeology", ["Arch\195\164ologie"] = "Archaeology", ["Arqueolog\195\173a"] = "Archaeology", ["Arqueologia"] = "Archaeology", ["Archeologia"] = "Archaeology",
  ["Poisons"] = "Poisons", ["Gifte"] = "Poisons", ["Venenos"] = "Poisons", ["Veleni"] = "Poisons", ["\208\175\208\180\209\139"] = "Poisons", ["\208\144\209\128\209\133\208\181\208\190\208\187\208\190\208\179\208\184\209\143"] = "Archaeology",
}

local function trimText(text)
  return (string.gsub(string.gsub(text, "^%s+", ""), "%s+$", ""))
end
local LOWER_NAMES = {}
for name, canonical in pairs(NAMES) do LOWER_NAMES[string.lower(name)] = canonical end

-- The canonical (English) profession for a skill line id or a name in any client language; nil when unknown.
function util.professionKey(name, skillLine)
  local byLine = SKILL_LINES[tonumber(skillLine) or -1]
  if byLine then return byLine end
  if type(name) ~= "string" or isSecret(name) then return nil end
  local text = trimText(name)
  return NAMES[text] or LOWER_NAMES[string.lower(text)]
end
-- The name to store and send: canonical when known, else the name as it was (trimmed).
function util.professionName(name, skillLine)
  local key = util.professionKey(name, skillLine)
  if key then return key end
  if type(name) ~= "string" or isSecret(name) then return nil end
  return trimText(name)
end
-- The profession shown in the player's language (Locale.lua translates the canonical English names).
function util.professionLabel(name)
  local key = util.professionKey(name) or name
  if type(key) ~= "string" then return key end
  return ns.L and ns.L(key) or key
end
-- "Cuisine:300,Cooking:150,Fishing:75" (the digest format) -> "Cooking:300,Fishing:75": canonical names, the
-- highest skill when one profession appears twice, first-seen order kept.
function util.professionSkillText(text)
  if type(text) ~= "string" or text == "" then return text end
  local order, best = {}, {}
  for name, skill in string.gmatch(text, "([^:,]+):(%d+)") do
    local key = util.professionName(name)
    local value = tonumber(skill) or 0
    if best[key] == nil then order[#order + 1] = key end
    if best[key] == nil or value > best[key] then best[key] = value end
  end
  local parts = {}
  for _, key in ipairs(order) do parts[#parts + 1] = key .. ":" .. tostring(best[key]) end
  return table.concat(parts, ",")
end
-- Renames the keys of { [profession] = value } to canonical names; when two collapse, merge(old, new) picks.
function util.professionKeyedTable(source, merge)
  if type(source) ~= "table" then return source end
  local out, changed = {}, false
  for name, value in pairs(source) do
    local key = type(name) == "string" and util.professionName(name) or name
    if key ~= name then changed = true end
    if out[key] ~= nil and merge then out[key] = merge(out[key], value) else out[key] = value end
  end
  if not changed then return source end
  return out
end
-- (9.0.10) Saved data from before the canonical names: the same profession was kept under every client language's
-- name ("Cooking" and "Cuisine"). Rewrites the recipe book and the guildmates' digests in place.
-- Two saved lists for one profession (one under each language's name): the newer list's order and stamp, plus every recipe
-- the other one knew, so nothing is lost.
local function newerRecipes(a, b)
  if type(a) ~= "table" then return b end
  if type(b) ~= "table" then return a end
  local newer, older = a, b
  if (tonumber(b.v) or 0) > (tonumber(a.v) or 0) then newer, older = b, a end
  if type(newer.keys) ~= "table" or type(older.keys) ~= "table" then return newer end
  local merged, seen = {}, {}
  for _, key in ipairs(newer.keys) do if not seen[key] then seen[key] = true; merged[#merged + 1] = key end end
  for _, key in ipairs(older.keys) do if not seen[key] then seen[key] = true; merged[#merged + 1] = key end end
  local out = {}
  for field, value in pairs(newer) do out[field] = value end
  out.keys = merged
  return out
end
function util.normalizeProfessionData(db)
  if type(db) ~= "table" then return false end
  local changed = false
  local book = db.recipeBook
  if type(book) == "table" then
    if type(book.people) == "table" then
      for player, professions in pairs(book.people) do
        local fixed = util.professionKeyedTable(professions, newerRecipes)
        if fixed ~= professions then book.people[player] = fixed; changed = true end
      end
    end
    if type(book.cooldowns) == "table" then
      for player, list in pairs(book.cooldowns) do
        if type(list) == "table" then
          for _, cooldown in ipairs(list) do
            if type(cooldown) == "table" and type(cooldown.prof) == "string" then
              local key = util.professionName(cooldown.prof)
              if key ~= cooldown.prof then cooldown.prof = key; changed = true end
            end
          end
        end
      end
    end
  end
  -- Reminders ("Name:Cuisine" -> "Name:Cooking"), kept once per canonical profession.
  if type(book) == "table" and type(book.reminded) == "table" then
    local fixed, moved = {}, false
    for key, value in pairs(book.reminded) do
      local player, profession = string.match(tostring(key), "^(.*):([^:]+)$")
      local name = player and util.professionName(profession) or nil
      local newKey = name and (player .. ":" .. name) or key
      if newKey ~= key then moved = true end
      fixed[newKey] = fixed[newKey] or value
    end
    if moved then book.reminded = fixed; changed = true end
  end
  -- Craft orders saved or heard before this version: the profession on each.
  local orders = db.craftOrders
  if type(orders) == "table" then
    local function fixList(list)
      if type(list) ~= "table" then return end
      for _, order in pairs(list) do
        if type(order) == "table" and type(order.prof) == "string" and order.prof ~= "" then
          local name = util.professionName(order.prof)
          if name ~= order.prof then order.prof = name; changed = true end
        end
      end
    end
    fixList(orders.requests)
    fixList(orders.heardRequests)
    if type(orders.relayed) == "table" then fixList(orders.relayed.orders) end
  end
  if type(db.peerRoster) == "table" then
    for _, peer in pairs(db.peerRoster) do
      if type(peer) == "table" and type(peer.professions) == "string" then
        local fixed = util.professionSkillText(peer.professions)
        if fixed ~= peer.professions then peer.professions = fixed; changed = true end
      end
    end
  end
  return changed
end

-- (5 Dec 2026) A small page in the game's Options > AddOns for the standalone addons (Guilded Dungeons, Guilded Duels):
-- a title, one line of text, check boxes and buttons. Guilded has its own page (Modules/Options.lua). Returns a table
-- with open(), or nil on a client with no addon options. opts: title, text, checks = { { label, desc, get, set } },
-- buttons = { { label, run } }.
function util.optionsPage(opts)
  local registerNew = Settings and Settings.RegisterCanvasLayoutCategory and Settings.RegisterAddOnCategory
  if not (CreateFrame and (registerNew or InterfaceOptions_AddCategory)) then return nil end
  local L = ns.L or function(text) return text end
  local panel = CreateFrame("Frame", nil, UIParent)
  panel.name = opts.title
  local title = panel:CreateFontString(nil, "ARTWORK", "GameFontNormalLarge")
  title:SetPoint("TOPLEFT", 16, -16)
  title:SetText(opts.version and (opts.title .. " - " .. opts.version) or opts.title)
  local text = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
  text:SetPoint("TOPLEFT", 16, -46); text:SetWidth(560); text:SetJustifyH("LEFT")
  text:SetText(L(opts.text or ""))
  local y, boxes = -96, {}
  for _, check in ipairs(opts.checks or {}) do
    local box = ns.skinned("check", CreateFrame("CheckButton", nil, panel, "UICheckButtonTemplate"))
    box:SetSize(24, 24); box:SetPoint("TOPLEFT", 16, y)
    local label = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    label:SetPoint("LEFT", box, "RIGHT", 4, 0); label:SetText(L(check[1]))
    local desc = panel:CreateFontString(nil, "ARTWORK", "GameFontDisableSmall")
    desc:SetPoint("TOPLEFT", 46, y - 22); desc:SetWidth(530); desc:SetJustifyH("LEFT"); desc:SetText(L(check[2] or ""))
    box:SetScript("OnClick", function(self)
      pcall(check[4], self:GetChecked() and true or false)
      local ok, on = pcall(check[3]); self:SetChecked(ok and on and true or false)
    end)
    boxes[#boxes + 1] = { box = box, get = check[3] }
    y = y - 52
  end
  local x = 16
  for _, item in ipairs(opts.buttons or {}) do
    local b = ns.skinned("button", CreateFrame("Button", nil, panel, "UIPanelButtonTemplate"))
    local w = math.max(150, #L(item[1]) * 7 + 24)
    b:SetSize(w, 24); b:SetPoint("TOPLEFT", x, y - 8); b:SetText(L(item[1]))
    b:SetScript("OnClick", function() pcall(item[2]) end)
    x = x + w + 8
  end
  local page = { panel = panel, boxes = boxes }
  function page.refresh()
    for _, row in ipairs(boxes) do local ok, on = pcall(row.get); row.box:SetChecked(ok and on and true or false) end
  end
  panel:SetScript("OnShow", function() page.refresh() end)
  if registerNew then
    page.category = Settings.RegisterCanvasLayoutCategory(panel, opts.title)
    Settings.RegisterAddOnCategory(page.category)
  else
    InterfaceOptions_AddCategory(panel)
  end
  function page.open()
    if InCombatLockdown and InCombatLockdown() then return false end
    local category = page.category
    if category and Settings and Settings.OpenToCategory then
      pcall(Settings.OpenToCategory, category.GetID and category:GetID() or category.ID)
    elseif InterfaceOptionsFrame_OpenToCategory then
      pcall(InterfaceOptionsFrame_OpenToCategory, panel)
    end
    return true
  end
  return page
end

-- Item and spell lookups that work with either the C_Item / C_Spell namespaces or the older globals.
-- Varargs only (never a table + unpack): GetItemInfo returns nils between values, and unpack of a table with holes loses them.
local function legacyItemInfo(item)
  if type(GetItemInfo) ~= "function" then return nil end
  local function strip(ok, ...) if ok then return ... end return nil end
  return strip(pcall(GetItemInfo, item))
end
function util.getItemInfo(item)
  if item == nil then return nil end
  local fn = C_Item and C_Item.GetItemInfo
  if type(fn) ~= "function" then return legacyItemInfo(item) end
  local function pass(ok, ...)
    if ok and (...) ~= nil then return ... end
    return legacyItemInfo(item)
  end
  return pass(pcall(fn, item))
end

function util.getSpellName(id)
  if id == nil then return nil end
  if C_Spell and type(C_Spell.GetSpellName) == "function" then
    local ok, name = pcall(C_Spell.GetSpellName, id)
    if ok and type(name) == "string" and name ~= "" then return name end
  end
  if C_Spell and type(C_Spell.GetSpellInfo) == "function" then
    local ok, info = pcall(C_Spell.GetSpellInfo, id)
    if ok and type(info) == "table" and type(info.name) == "string" and info.name ~= "" then return info.name end
  end
  if type(GetSpellInfo) == "function" then
    local ok, name = pcall(GetSpellInfo, id)
    if ok and type(name) == "string" and name ~= "" then return name end
  end
  return nil
end

-- The window look (Skin.lua, loaded right after this file) when it is there: ns.skinned("button", frame) skins the frame
-- and returns it, and simply returns it when the skin is missing or refuses (a test double, an old client).
function ns.skinned(kind, frame, ...)
  local skin = ns.skin
  if type(frame) == "table" and type(skin) == "table" and type(skin[kind]) == "function" then pcall(skin[kind], frame, ...) end
  return frame
end
