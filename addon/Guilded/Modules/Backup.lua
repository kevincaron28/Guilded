-- Backup and restore of this guild's saved data as one copyable string.
--
--   /guilded backup         shows a box with the code (Ctrl+C to copy it somewhere safe)
--   /guilded restore        opens a box: paste a code, press Restore (twice: it shows
--                      what the backup holds first, then replaces your data)
--   /guilded restore undo   puts back what was there before the last restore
--
-- The code is "QGBKP1:<checksum>:<base64>". The payload is our own small
-- format read by a plain parser (never loadstring), so pasting a code can't
-- run anything. It holds the raids, EPGP ledger, roster, attendance, loot
-- and settings for THIS guild; scratch data (diagnostics, journal, peer
-- digests, exports, Discord standings, the dungeon score board) is left out. A backup from a
-- different guild is refused.
local addonName, ns = ...
ns = ns or {}
local function L(text) return ns.L and ns.L(text) or text end

local FORMAT = "QGBKP1"
local MAX_DEPTH = 30
local MAX_CHARS = 4000000

-- Fields that are not part of a backup (scratch or per-machine data), and
-- fields that always stay in place.
-- Also left out: data that rebuilds itself (recipes are re-read and re-shared, the companion
-- writes the dungeon score board again, the calendar and consumable scans are redone, open loot sessions are minutes long), which keeps codes
-- much smaller: a very long code is slow to paste into the game's edit box.
local SKIP = {
  diagnostics = true, peerRoster = true, events = true, exports = true, standings = true, items = true,
  calendarCheck = true, character = true, preRestore = true, recipeBook = true, calendarEvents = true,
  consumeScan = true, lootRules = true, biddingSession = true, councilSession = true,
  dungeonBoard = true, trialNoticeShown = true
}
-- The copy kept for /guilded restore undo is a whole second set of data in the saved file,
-- so it is dropped after this long (or at once with /guilded restore forget).
local UNDO_KEEP_SECONDS = 7 * 86400
local KEEP = { version = true, guildKey = true, guildEdition = true, otherGuilds = true }
-- What belongs to the PC, not to the guild's records: a restore keeps the receiving PC's own
-- values (16 October: a restore turned ledger sync on, listed the player as their own sync
-- partner and opened a chat tab, all copied from the officer who made the backup).
-- (/guilded verify and its verifyCode were retired in 9.4.1.)
local PER_PC_FIELDS = { myCharacters = true, bridgeCompanionGuild = true }
local PER_PC_SETTINGS = {
  guildRealmAliases = true,
  setupMode = true, setupModeAuto = true, connectedHintShown = true, ledgerSync = true, ledgerSyncSeen = true, ledgerSyncMatch = true, officerBridge = true,
  chatTab = true, language = true, hideBossTimer = true, cardArt = true, mapShare = true, mapShow = true,
  minimapAngle = true, minimapHidden = true, panelPoint = true, panelScale = true, panelTab = true, windowState = true
}

local module = {}
ns.backup = module
module.maxChars = MAX_CHARS -- (a field so a test need not build four million characters)

-- ---------------------------------------------------------------------
-- Work spread over frames
-- (6 Dec 2026, seen in game) A 1.6 MB code pasted into /guilded restore froze WoW Forever until the client was killed: the
-- edit box held the whole paste, and the checksum, base64 and parse of it ran in one frame. Now the box keeps only what it
-- shows (the paste is collected character by character, see ensureFrame), and reading a code runs in a coroutine that
-- yields to the game every few milliseconds. Outside a coroutine (tests, small codes) the same functions run straight through.
-- ---------------------------------------------------------------------
local FRAME_BUDGET_MS = 8
local asyncOn, sliceStart = false, 0
local function clock() return debugprofilestop and debugprofilestop() or (os and os.clock and os.clock() * 1000) or 0 end
-- Gives the frame back to the game when this slice of work has used its budget (only inside module.runAsync).
local function tick()
  if asyncOn and clock() - sliceStart >= FRAME_BUDGET_MS then coroutine.yield() end
end
module.tick = tick
-- Runs fn() over several frames; done(result, err) is called once at the end. One job at a time.
function module.runAsync(fn, done)
  if module.busy then return false end
  module.busy = true
  local co = coroutine.create(fn)
  local function finish(a, b)
    module.busy = false
    done(a, b)
  end
  local step
  step = function()
    while true do
      asyncOn, sliceStart = true, clock()
      local ok, a, b = coroutine.resume(co)
      asyncOn = false
      if not ok then return finish(nil, L("The backup could not be read: ") .. tostring(a)) end
      if coroutine.status(co) == "dead" then return finish(a, b) end
      if C_Timer and C_Timer.After then return C_Timer.After(0, step) end
    end
  end
  step()
  return true
end

-- ---------------------------------------------------------------------
-- base64 (RFC 4648)
-- ---------------------------------------------------------------------

local b64encode, b64decode = ns.util.base64Encode, ns.util.base64Decode
module.b64encode, module.b64decode = b64encode, b64decode

-- ---------------------------------------------------------------------
-- Serializer / parser for plain data (strings, numbers, booleans, tables)
--   value := "text" | number | true | false | { key:value, ... }
--   key   := "text" | #number
-- ---------------------------------------------------------------------

local function quote(text)
  return '"' .. (string.gsub(text, '[\\"\n\r]', function(c)
    if c == "\n" then return "\\n" elseif c == "\r" then return "\\r" end
    return "\\" .. c
  end)) .. '"'
end

local function number(n)
  if n ~= n or n == math.huge or n == -math.huge then return "0" end
  if n == math.floor(n) and math.abs(n) < 1e15 then return string.format("%.0f", n) end
  return string.format("%.14g", n)
end

local function keyOrder(a, b)
  local ta, tb = type(a), type(b)
  if ta ~= tb then return ta < tb end
  return a < b
end

local function serialize(value, out, depth)
  local kind = type(value)
  if kind == "string" then out[#out + 1] = quote(value)
  elseif kind == "number" then out[#out + 1] = number(value)
  elseif kind == "boolean" then out[#out + 1] = value and "true" or "false"
  elseif kind == "table" then
    if depth > MAX_DEPTH then out[#out + 1] = "{}" return end
    local keys = {}
    for key in pairs(value) do
      local t = type(key)
      if t == "string" or t == "number" then keys[#keys + 1] = key end
    end
    table.sort(keys, keyOrder)
    out[#out + 1] = "{"
    for i, key in ipairs(keys) do
      local item = value[key]
      local itemKind = type(item)
      if itemKind == "string" or itemKind == "number" or itemKind == "boolean" or itemKind == "table" then
        if i > 1 then out[#out + 1] = "," end
        out[#out + 1] = (type(key) == "number") and ("#" .. number(key)) or quote(key)
        out[#out + 1] = ":"
        serialize(item, out, depth + 1)
      end
    end
    out[#out + 1] = "}"
  end
end

local function encode(value)
  local out = {}
  serialize(value, out, 0)
  return table.concat(out)
end
module.encode = encode

-- Reads the format above. Errors are raised as strings; callers use pcall.
local function decode(text)
  local pos, nodes = 1, 0
  local function fail(what) error(what .. " at position " .. pos, 0) end
  local function skip()
    local _, e = string.find(text, "^%s*", pos)
    pos = e + 1
  end
  local function readString()
    pos = pos + 1 -- opening quote
    local parts = {}
    while true do
      local s = string.find(text, '["\\]', pos)
      if not s then fail("unterminated text") end
      parts[#parts + 1] = string.sub(text, pos, s - 1)
      local c = string.sub(text, s, s)
      if c == '"' then pos = s + 1 break end
      local n = string.sub(text, s + 1, s + 1)
      parts[#parts + 1] = (n == "n" and "\n") or (n == "r" and "\r") or n
      pos = s + 2
    end
    return table.concat(parts)
  end
  local readValue
  local function readTable(depth)
    if depth > MAX_DEPTH then fail("too deeply nested") end
    pos = pos + 1 -- {
    local result = {}
    skip()
    if string.sub(text, pos, pos) == "}" then pos = pos + 1 return result end
    while true do
      skip()
      local key
      local c = string.sub(text, pos, pos)
      if c == '"' then key = readString()
      elseif c == "#" then
        local num = string.match(text, "^#(-?[%d%.eE+-]+)", pos)
        if not num then fail("bad key") end
        pos = pos + 1 + #num
        key = tonumber(num)
        if not key then fail("bad key") end
      else fail("expected a key") end
      skip()
      if string.sub(text, pos, pos) ~= ":" then fail("expected :") end
      pos = pos + 1
      result[key] = readValue(depth + 1)
      skip()
      local d = string.sub(text, pos, pos)
      pos = pos + 1
      if d == "}" then return result end
      if d ~= "," then fail("expected , or }") end
    end
  end
  readValue = function(depth)
    nodes = nodes + 1
    if nodes > 2000000 then fail("too much data") end
    if nodes % 512 == 0 then tick() end
    skip()
    local c = string.sub(text, pos, pos)
    if c == '"' then return readString()
    elseif c == "{" then return readTable(depth)
    elseif string.sub(text, pos, pos + 3) == "true" then pos = pos + 4 return true
    elseif string.sub(text, pos, pos + 4) == "false" then pos = pos + 5 return false end
    local num = string.match(text, "^-?[%d%.eE+-]+", pos)
    if not num then fail("unexpected data") end
    pos = pos + #num
    local value = tonumber(num)
    if not value then fail("bad number") end
    return value
  end
  local value = readValue(0)
  skip()
  if pos <= #text then fail("extra data") end
  return value
end
module.decode = decode

-- ---------------------------------------------------------------------
-- The backup code
-- ---------------------------------------------------------------------

local function checksum(text)
  local h = 5381
  for i = 1, #text do
    h = (h * 33 + string.byte(text, i)) % 4294967296
    if i % 16384 == 0 then tick() end
  end
  -- Hex by hand: string.format("%x") is picky about large numbers on some Lua builds.
  local hex = ""
  for _ = 1, 8 do
    local digit = h % 16
    hex = string.sub("0123456789abcdef", digit + 1, digit + 1) .. hex
    h = math.floor(h / 16)
  end
  return hex
end

local function activeDb()
  return ns.getDb and ns.getDb()
end

function module.build()
  local db = activeDb()
  if not db then return nil, "Saved data is not loaded yet." end
  local data = {}
  for field, value in pairs(db) do
    if not KEEP[field] and not SKIP[field] then data[field] = value end
  end
  -- A standalone handover needs the same accounting baseline as its ledger.
  -- Otherwise the receiving PC's old snapshot can double-count the restored entries.
  local standalone = db.settings and db.settings.setupMode == "local"
  local standaloneStandings
  if standalone then standaloneStandings = db.standings or false end
  local payload = encode({ v = 1, guildKey = db.guildKey or "", gameEdition = ns.util.gameEdition(), at = ns.now and ns.now() or "", by = ns.playerName and ns.playerName() or "", data = data,
    standaloneStandings = standaloneStandings })
  local code = FORMAT .. ":" .. checksum(payload) .. ":" .. b64encode(payload)
  -- Restore refuses a longer code, so never hand one out as a backup.
  if #code > module.maxChars then
    return nil, L("This guild's saved data is too large for a backup code. Copy the SavedVariables/Guilded.lua file instead.")
  end
  return code
end

-- base64 in slices (a multiple of 4 characters), so a long code yields between them.
local B64_SLICE = 65536
local function decodeBody(body)
  if #body % 4 ~= 0 then return nil end
  local parts = {}
  for i = 1, #body, B64_SLICE do
    local part = b64decode(string.sub(body, i, i + B64_SLICE - 1))
    if not part then return nil end
    parts[#parts + 1] = part
    tick()
  end
  return table.concat(parts)
end

-- Reads and checks a code without changing anything.
function module.inspect(code)
  local db = activeDb()
  if type(code) ~= "string" then return nil, "Paste the backup code first." end
  code = string.gsub(code, "%s", "")
  if #code > module.maxChars then return nil, "That is too large to be a backup." end
  local sum, body = string.match(code, "^" .. FORMAT .. ":(%x+):(.+)$")
  if not sum then return nil, "That is not a Guilded backup code (it should start with " .. FORMAT .. ":)." end
  local payload = decodeBody(body)
  if not payload then return nil, "The backup code is damaged (bad characters). Copy the whole code again." end
  if checksum(payload) ~= sum then return nil, "The backup code is damaged (checksum does not match). Copy the whole code again." end
  -- (Lua 5.1 cannot yield through pcall: inside runAsync a parse error ends the coroutine and runAsync reports it.)
  local ok, parsed
  if asyncOn then ok, parsed = true, decode(payload) else ok, parsed = pcall(decode, payload) end
  if not ok or type(parsed) ~= "table" or type(parsed.data) ~= "table" then return nil, "The backup could not be read: " .. tostring(parsed) end
  -- Realm aliases require an explicit local mapping on Forever. Same names
  -- are not evidence that two guilds or editions share a ledger.
  local function guildPart(key) return (string.match(key, "^(.*)%-[^%-]*$")) or key end
  local edition = ns.util.gameEdition()
  if not parsed.gameEdition and edition ~= "forever" then return nil, "This old backup has no WoW edition. Its scope cannot be verified. Nothing was changed." end
  if parsed.gameEdition and parsed.gameEdition ~= edition then return nil, "This backup belongs to a different WoW edition. Nothing was changed." end
  local aliases = db and db.settings and db.settings.guildRealmAliases
  local explicitAlias = edition == "forever" and parsed.gameEdition == "forever" and type(aliases) == "table"
    and aliases[parsed.guildKey] == db.guildKey and guildPart(parsed.guildKey) == guildPart(db.guildKey)
  if db and db.guildKey and parsed.guildKey and parsed.guildKey ~= "" and parsed.guildKey ~= db.guildKey and not explicitAlias then
    return nil, "This backup is from guild " .. parsed.guildKey .. ", but your saved data belongs to " .. db.guildKey .. ". Nothing was changed."
  end
  local data = parsed.data
  local count = 0
  for _ in pairs(data.raids or {}) do count = count + 1 end
  local ledger = 0
  for _, account in pairs(data.epgp or {}) do
    if type(account) == "table" then for _ in pairs(account.ledger or {}) do ledger = ledger + 1 end end
  end
  local members = 0
  for _ in pairs(data.roster or {}) do members = members + 1 end
  local cores, coreMembers = 0, 0
  for _, core in ipairs(data.localGuild and data.localGuild.cores or {}) do
    cores = cores + 1; coreMembers = coreMembers + #(core.roster or {})
  end
  return { parsed = parsed, raids = count, ledger = ledger, members = members, cores = cores, coreMembers = coreMembers }
end

-- Replaces the guild's saved data with the backup. The data that was there
-- is kept once, so /guilded restore undo can put it back.
function module.restore(code, checked)
  local info, err = checked, nil
  if not info then info, err = module.inspect(code) end
  if not info then return nil, err end
  local db = activeDb()
  local before = {}
  for field, value in pairs(db) do
    if not KEEP[field] and not SKIP[field] then before[field] = value end
  end
  for field in pairs(before) do db[field] = nil end
  for field, value in pairs(info.parsed.data) do db[field] = value end
  local oldStandings
  if info.parsed.standaloneStandings ~= nil and info.parsed.data.settings and info.parsed.data.settings.setupMode == "local" then
    oldStandings = db.standings or false
    db.standings = type(info.parsed.standaloneStandings) == "table" and info.parsed.standaloneStandings or nil
  end
  for field in pairs(PER_PC_FIELDS) do db[field] = before[field] end
  local restored = type(db.settings) == "table" and db.settings or {}
  local mine = type(before.settings) == "table" and before.settings or {}
  for key in pairs(PER_PC_SETTINGS) do restored[key] = mine[key] end
  db.settings = restored
  db.preRestore = { at = ns.now and ns.now() or "", data = before, standaloneStandings = oldStandings }
  if ns.ensureDb then ns.ensureDb() end
  return info
end

function module.undo()
  local db = activeDb()
  local saved = db and db.preRestore
  if not saved or type(saved.data) ~= "table" then return nil, "There is nothing to undo." end
  local current = {}
  for field, value in pairs(db) do
    if not KEEP[field] and not SKIP[field] then current[field] = value end
  end
  for field in pairs(current) do db[field] = nil end
  for field, value in pairs(saved.data) do db[field] = value end
  if saved.standaloneStandings ~= nil then db.standings = type(saved.standaloneStandings) == "table" and saved.standaloneStandings or nil end
  db.preRestore = nil
  if ns.ensureDb then ns.ensureDb() end
  return true
end

-- ---------------------------------------------------------------------
-- Boxes and commands
-- ---------------------------------------------------------------------

local frame
local previewed

local function ensureFrame()
  if frame then return frame end
  frame = CreateFrame("Frame", "GuildedBackupFrame", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
  frame:SetSize(600, 190)
  frame:SetPoint("CENTER")
  -- Above the Guilded window (DIALOG), or its buttons draw through this box.
  frame:SetFrameStrata("FULLSCREEN_DIALOG")
  frame:SetToplevel(true)
  frame:EnableMouse(true)
  if frame.SetBackdrop then frame:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border", tile = true, tileSize = 32, edgeSize = 32, insets = { left = 8, right = 8, top = 8, bottom = 8 } }) end
  local background = frame:CreateTexture(nil, "BACKGROUND")
  background:SetPoint("TOPLEFT", frame, "TOPLEFT", 8, -8)
  background:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", -8, 8)
  background:SetColorTexture(0, 0, 0, 0.9)
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedBackupFrame") end
  frame.title = frame:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  frame.title:SetPoint("TOP", 0, -10)
  local box = CreateFrame("EditBox", nil, frame)
  box:SetMultiLine(false)
  box:SetMaxLetters(0)
  box:SetSize(570, 26)
  box:SetPoint("CENTER", 0, 5)
  box:SetAutoFocus(true)
  box:SetFontObject(ChatFontNormal or GameFontNormal)
  box:SetScript("OnEscapePressed", function() frame:Hide() end)
  frame.box = box
  -- Restore box: a paste reaches OnChar one character at a time. The characters are kept in a table and the box itself is
  -- limited to a few bytes, so the game's edit box never lays out a megabyte of text (that froze the client). Everything
  -- that arrives in one frame is one paste; the next frame puts it together and the box shows only its size.
  local pasteParts, pasteCount, pasteAt = {}, 0, nil
  local function pasteDone(self)
    self:SetScript("OnUpdate", nil)
    pasteAt = nil
    frame.pasted = string.gsub(table.concat(pasteParts), "%s", "")
    pasteParts, pasteCount = {}, 0
    previewed = nil
    self:SetText("")
    frame.note:SetText(string.format(L("Pasted: %d characters. Press Restore."), #frame.pasted))
  end
  box:SetScript("OnChar", function(self, char)
    if not frame.collecting then return end
    local now = GetTime and GetTime() or 0
    if pasteAt ~= now then
      pasteParts, pasteCount, pasteAt = {}, 0, now
      self:SetScript("OnUpdate", pasteDone)
    end
    pasteCount = pasteCount + 1
    pasteParts[pasteCount] = char
  end)
  frame.note = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  frame.note:SetPoint("TOP", box, "BOTTOM", 0, -6)
  local close = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
  close:SetSize(90, 22)
  close:SetPoint("BOTTOMRIGHT", -12, 10)
  close:SetText(L("Close"))
  close:SetScript("OnClick", function() frame:Hide() end)
  local restore = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
  restore:SetSize(120, 22)
  restore:SetPoint("BOTTOMLEFT", 12, 10)
  restore:SetText(L("Restore"))
  restore:SetScript("OnClick", function()
    local code = frame.pasted or frame.box:GetText() or ""
    if module.busy then ns.message(L("Still reading the backup code, please wait.")) return end
    local scope = (activeDb().guildKey or "") .. "|" .. ns.util.gameEdition()
    if previewed and previewed.code == code and previewed.scope == scope then
      local checked = previewed.info
      previewed = nil
      local done, problem = module.restore(code, checked)
      if done then
        ns.message(L("Backup restored. /reload now so everything uses it. The old data is kept for 7 days for /guilded restore undo (/guilded restore forget removes it now)."))
        frame:Hide()
      else
        ns.message(problem)
      end
      return
    end
    frame.note:SetText(L("Reading the backup code..."))
    module.runAsync(function() return module.inspect(code) end, function(info, err)
      frame.note:SetText("")
      if not info then ns.message(err) return end
      previewed = { code = code, scope = scope, info = info }
      ns.message(string.format(L("Backup from %s by %s: %d raid(s), %d ledger entries, %d known members. Press Restore again to replace your saved data (undo: /guilded restore undo)."),
        info.parsed.at ~= "" and info.parsed.at or "?", info.parsed.by ~= "" and info.parsed.by or "?", info.raids, info.ledger, info.members))
      local text = "Local guild: %d core(s), %d roster entries. Restore replaces this PC's copy; it does not merge officers' records."
      ns.message(string.format(ns.L and ns.L(text) or text, info.cores, info.coreMembers))
    end)
  end)
  frame.restore = restore
  return frame
end

local function openBox(title, text, showRestore)
  local f = ensureFrame()
  f.title:SetText(title)
  -- The restore box collects pastes itself (OnChar) and holds only a few bytes; the backup box shows the whole code.
  f.collecting = showRestore and true or false
  f.pasted = nil
  if f.box.SetMaxBytes then f.box:SetMaxBytes(showRestore and 64 or 0) end
  f.box:SetText(text or "")
  f.note:SetText(showRestore and L("Paste the code (Ctrl+V); only its size is shown here.") or "")
  if showRestore then f.restore:Show() else f.restore:Hide() end
  previewed = nil
  f:Show()
  f.box:SetFocus()
  if text and text ~= "" then f.box:HighlightText() end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["backup"] = function()
  if ns.moduleActive and not ns.moduleActive("backup") then return end
  local code, err = module.build()
  if not code then ns.message(err) return end
  ns.message(string.format(L("Backup code: %d characters. Copy it from the box (Ctrl+C) and keep it somewhere safe.%s"), #code,
    #code > 200000 and (" " .. L("It is large; paste it into a text file, not a chat window.")) or ""))
  ns.lastBackupCode = code
  local scopeNote = "This code excludes per-character imported loot history. Back up the character's SavedVariables/Guilded.lua file separately."
  ns.message(ns.L and ns.L(scopeNote) or scopeNote)
  openBox("Guilded backup - copy this (Ctrl+C)", code, false)
end
-- Drops the undo copy once it is older than UNDO_KEEP_SECONDS. Returns true if it did.
function module.expireUndo()
  local db = activeDb()
  local saved = db and db.preRestore
  if type(saved) ~= "table" then return false end
  local at = ns.util.isoEpoch(saved.at)
  if at and ns.util.serverTime() - at < UNDO_KEEP_SECONDS then return false end
  db.preRestore = nil
  return true
end

local events = CreateFrame("Frame")
events:RegisterEvent("PLAYER_LOGIN")
events:SetScript("OnEvent", function()
  local ok, err = pcall(module.expireUndo)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "backup: " .. tostring(err)) end
end)

ns.commandHandlers["restore"] = function(args)
  if ns.moduleActive and not ns.moduleActive("backup") then return end
  if string.lower(args[1] or "") == "forget" then
    local db = activeDb()
    if db and db.preRestore then
      db.preRestore = nil
      ns.message(L("The copy kept for /guilded restore undo was removed."))
    else
      ns.message(L("There is no undo copy to remove."))
    end
    return
  end
  if string.lower(args[1] or "") == "undo" then
    local ok, err = module.undo()
    ns.message(ok and "Put back what was there before the last restore. /reload now." or err)
    return
  end
  openBox("Guilded restore - paste your backup code, then press Restore", "", true)
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded backup | restore [undo|forget] - copy this guild's saved data as one code / put it back")
