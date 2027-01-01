-- The raid's loot list (31 Dec 2026): who won what this raid night, with the rolls, for everybody in the raid who has the addon, and the
-- one +1 count that every officer in the raid shares.
--
-- The officer who awards an item tells the group (private addon messages on the raid or party channel, "GuildedLoot"):
--   START|<night>                                                      a raid began in Guilded
--   END|<night>                                                        ... and was ended
--   WIN|<id>|<night>|<at>|<player>|<spec>|<roll>|<+1 after>|<item>      one award. spec: m main, o off-spec, p plain award, x no +1
--   ROLLS|<id>|<part>|<player>:<m or o>:<roll>:<+1 before>;...          everybody's rolls for it, in as many lines as needed
--   VOID|<id>                                                          taken back
-- Somebody who comes late or reloads asks once (REQ|<night>|<rows>), and one officer answers with OLD lines (the same as WIN). Rolls of
-- an older item are asked for when a player opens it (GET|<id>), so nothing is sent that nobody looks at.
--
-- Every line counts only from an officer of the guild in the same group. Nothing here leaves the group, and nothing is uploaded: Discord
-- keeps its own count from the loot each officer recorded. The rows stay on this PC so a /reload or a new officer keeps the count.
--
-- A night: the count starts at 0 with the first raid somebody starts in Guilded, and goes on when another officer starts one while it
-- still runs (that is a hand-over). It ends with the raid's end and the next start, on leaving the group, or after 8 hours.
local _, ns = ...
ns = ns or {}
local M = {}
ns.raidLoot = M

local PREFIX = "GuildedLoot"
local NIGHT_SECONDS = 8 * 3600
local KEEP_SECONDS, KEEP_ROWS = 60 * 86400, 200
local LINE = 240                 -- a chat line of the game holds 255 bytes
local MAX_CHAT_LINES = 8
local ROWS, ROW = 8, 20
local COUNTS = { m = true, p = true }

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) ns.message(text) end
local function secret(value) return ns.isSecret ~= nil and ns.isSecret(value) end
local function me() return ns.playerName() end
local function officer() return ns.isOfficer ~= nil and ns.isOfficer() == true end
local function now() return ns.util.serverTime() end
local function shown(name) return ns.displayName and ns.displayName(name) or name end
local function plain(text, limit)
  text = string.match(text or "", "%[(.-)%]") or tostring(text or "")
  return string.sub((string.gsub(text, "[|%c]", "")), 1, limit or 80)
end
local function changed() if ns.onLootChange then pcall(ns.onLootChange) end end

-- ---------------------------------------------------------------------
-- What is kept
-- ---------------------------------------------------------------------
local function store()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  if type(db.raidLoot) ~= "table" then db.raidLoot = {} end
  if type(db.raidLoot.rows) ~= "table" then db.raidLoot.rows = {} end
  return db.raidLoot
end
-- The night that runs, or nil.
local function current()
  local s = store()
  local n = s and s.night
  if type(n) ~= "table" or n.left or now() - (tonumber(n.last) or 0) > NIGHT_SECONDS then return nil end
  return n, s
end
local function prune(s)
  local list, at = {}, now()
  for id, row in pairs(s.rows) do
    if type(row) ~= "table" or at - (tonumber(row.at) or 0) > KEEP_SECONDS then s.rows[id] = nil else list[#list + 1] = id end
  end
  if #list <= KEEP_ROWS then return end
  table.sort(list, function(a, b) return s.rows[a].at < s.rows[b].at end)
  for i = 1, #list - KEEP_ROWS do s.rows[list[i]] = nil end
end
local function open(id, owner)
  local s = store()
  if not s then return nil end
  s.night = { id = id, owner = owner, running = true, last = now() }
  prune(s)
  return s.night
end

-- Rows newest first: of the running (or last) night, or between two times.
function M.list(from, to)
  local s, out = store(), {}
  if not s then return out end
  local id = s.night and s.night.id
  for key, row in pairs(s.rows) do
    if not row.voided and row.item and (from and row.at >= from and row.at <= to or not from and id and row.night == id) then
      row.id = key
      out[#out + 1] = row
    end
  end
  table.sort(out, function(a, b) if a.at ~= b.at then return a.at > b.at end return a.id > b.id end)
  return out
end
-- The +1 of a player that this PC knows from the group. `seen`: the awards already counted from this officer's own list (Loot.lua).
function M.count(name, seen)
  local night, s = current()
  if not night then return 0 end
  local count = 0
  for id, row in pairs(s.rows) do
    if row.night == night.id and row.player == name and COUNTS[row.spec or ""] and not row.voided and not (seen and seen[id]) then count = count + 1 end
  end
  return count
end

-- ---------------------------------------------------------------------
-- Telling the group
-- ---------------------------------------------------------------------
local function channel()
  local raid = ns.getActiveRaid and ns.getActiveRaid()
  if raid and raid.test and not (ns.practice and ns.practice.active()) then return nil end
  return ns.util.groupChannel()
end
local function tell(text, target)
  local where = target and "WHISPER" or channel()
  if where then ns.comm.send(PREFIX, text, where, target, nil, "retry-lockdown") end
end
local function winLine(kind, id, row)
  return string.format("%s|%s|%s|%d|%s|%s|%d|%s|%s", kind, id, row.night, row.at, row.player, row.spec, row.roll or 0, row.plus and tostring(row.plus) or "", plain(row.item))
end
local function tellRolls(id, row, target)
  local part, line = 1, ""
  for _, r in ipairs(row.rolls or {}) do
    local piece = string.format("%s:%s:%d:%d;", r.name, r.spec, r.roll or 0, r.plus or 0)
    if #id + #line + #piece > 225 then
      tell(string.format("ROLLS|%s|%d|%s", id, part, line), target)
      part, line = part + 1, ""
    end
    line = line .. piece
  end
  if line ~= "" then tell(string.format("ROLLS|%s|%d|%s", id, part, line), target) end
end

-- Core.lua, when a raid starts or ends in Guilded on this PC.
local function begin(id, owner)
  local n = current()
  if n and n.running and n.owner ~= owner then n.last = now() return end -- another officer takes over: the count goes on
  open(id, owner)
end
function M.onStart(raid)
  begin(raid.id, me())
  tell("START|" .. raid.id)
end
local function finish(owner)
  local n = current()
  if n and n.owner == owner then n.running = false end
end
function M.onEnd(raid)
  finish(me())
  tell("END|" .. raid.id)
end

-- Core.lua, for every award. `detail` comes from an item that was rolled for: { roll, rolls }.
function M.onAward(entry, detail)
  local s = store()
  if not (s and entry and entry.id and entry.player) then return end
  local n = current() or open(entry.raid or (now() .. "-" .. me()), me())
  n.last = now()
  local spec = entry.response == "offspec" and "o" or entry.response == "other" and "x" or entry.response == "main" and "m" or "p"
  local row = { night = n.id, at = now(), by = me(), player = entry.player, spec = spec, item = plain(entry.item), roll = detail and detail.roll or nil, rolls = detail and detail.rolls or nil }
  s.rows[entry.id] = row
  -- The +1 is shown where it decides something, not on a guild that bids GP.
  if detail or (ns.loot and ns.loot.mode and ns.loot.mode() == "MS_OS_PLUS1") then row.plus = ns.loot and ns.loot.plusOnes and ns.loot.plusOnes(entry.player) or 0 end
  tell(winLine("WIN", entry.id, row))
  tellRolls(entry.id, row)
  changed()
end
function M.onVoid(entry)
  local s = store()
  if not (s and entry and s.rows[entry.id]) then return end
  s.rows[entry.id].voided = true
  tell("VOID|" .. entry.id)
  changed()
end
-- /guilded sim clear: the made-up awards of a test raid.
function M.forget(ids)
  local s = store()
  for id in pairs(ids or {}) do if s then s.rows[id] = nil end end
end

-- ---------------------------------------------------------------------
-- Somebody comes late, or reloads
-- ---------------------------------------------------------------------
local askedAt, heardAt, answering = -1000, -1000, false
local wanted = {}               -- rolls asked for: [id] = when
local function clock() return GetTime and GetTime() or time() end
local function rowCount(n, s)
  local count = 0
  if n then for _, row in pairs(s.rows) do if row.night == n.id then count = count + 1 end end end
  return count
end
function M.ask()
  if not (IsInRaid and IsInRaid()) or clock() - askedAt < 60 then return false end
  askedAt = clock()
  local n, s = current()
  n = n or (store() or {}).night -- left and came back: the same night may still run here
  tell(string.format("REQ|%s|%d", n and n.id or "-", rowCount(n, s or store())))
  return true
end
local function answer()
  answering = false
  local n, s = current()
  if not n or clock() - heardAt < 20 then return end
  heardAt = clock()
  local ids = {}
  for id, row in pairs(s.rows) do if row.night == n.id then ids[#ids + 1] = id end end
  table.sort(ids, function(a, b) return s.rows[a].at < s.rows[b].at end)
  tell(string.format("NIGHT|%s|%s|%d", n.id, n.owner, n.running and 1 or 0))
  for _, id in ipairs(ids) do
    if s.rows[id].voided then tell("VOID|" .. id) else tell(winLine("OLD", id, s.rows[id])) end
  end
end
-- Rolls of one item, when a player opens it and this PC does not have them.
function M.askRolls(row)
  if not row or row.rolls or not row.roll or not row.by or row.by == me() or not ns.util.inMyGroup(row.by) then return false end
  if wanted[row.id] and clock() - wanted[row.id] < 30 then return false end
  wanted[row.id] = clock()
  tell("GET|" .. row.id, ns.util.address(row.by))
  return true
end

local function readWin(text)
  local id, night, at, player, spec, roll, plus, item = string.match(text, "^%u+|([^|]+)|([^|]+)|(%d+)|([^|]+)|([mopx])|(%d+)|(%d*)|([^|]+)$")
  at, player = tonumber(at), player and ns.normalizeName(player)
  if not (id and at and player) or math.abs(now() - at) > NIGHT_SECONDS or #id > 80 then return nil end
  roll = tonumber(roll)
  return id, { night = night, at = at, player = player, spec = spec, roll = roll > 0 and roll <= 100 and roll or nil, plus = tonumber(plus), item = plain(item) }
end
local function take(id, row, by)
  local n, s = current()
  -- Gone and back in the same group: the night goes on.
  if not n and s == nil and store() and store().night and store().night.id == row.night and now() - store().night.last <= NIGHT_SECONDS then
    store().night.left = nil
    n, s = current()
  end
  if not n then open(row.night, by); n, s = current() end
  if not n or s.rows[id] and (s.rows[id].voided or s.rows[id].item) then return false end
  local count = rowCount(n, s)
  if count >= KEEP_ROWS then return false end
  n.last = math.max(n.last, row.at)
  row.night, row.by = n.id, by
  s.rows[id] = row
  return true
end
local function author(id) return string.match(id, "^(.+)%-%d+%-%d+$") end

local function receive(text, address)
  local kind = string.match(text, "^(%u+)|")
  local sender = ns.normalizeName(address)
  if not kind or not sender or sender == me() or not ns.util.inMyGroup(address) then return end
  if kind == "REQ" then
    -- Anybody in the group may ask; only officers answer, one of them, and only when there is something to tell.
    local night, count = string.match(text, "^REQ|([^|]+)|(%d+)$")
    local n, s = current()
    if not night or not officer() or not n or answering then return end
    local mine = rowCount(n, s)
    if mine == 0 or (night == n.id and tonumber(count) >= mine) then return end
    answering = true
    if C_Timer and C_Timer.After then C_Timer.After(1 + math.random() * 3, answer) else answer() end
    return
  elseif kind == "GET" then
    local id = string.match(text, "^GET|(.+)$")
    local s = store()
    local row = s and id and s.rows[id]
    if row and row.rolls and row.by == me() then tellRolls(id, row, address) end
    return
  end
  if not ns.isOfficerName(sender) then return end
  if kind == "START" then
    local id = string.match(text, "^START|([^|]+)$")
    if id then begin(id, sender); changed() end
  elseif kind == "END" then finish(sender)
  elseif kind == "NIGHT" then
    heardAt = clock()
    local id, owner, running = string.match(text, "^NIGHT|([^|]+)|([^|]+)|([01])$")
    if not id then return end
    local s = store()
    local n = s and s.night
    if n and n.id == id then n.left, n.last = nil, math.max(tonumber(n.last) or 0, now()) return end
    -- Another night than this PC's: theirs, unless this officer runs a raid with awards of its own.
    if not current() or not (ns.getActiveRaid and ns.getActiveRaid()) or rowCount(n, s) == 0 then
      open(id, owner)
      s.night.running = running == "1"
      changed()
    end
  elseif kind == "WIN" or kind == "OLD" then
    local id, row = readWin(text)
    if not id then return end
    -- An award's id starts with its author's name: a new one only from that officer, an old one about any officer.
    local by = author(id)
    if kind == "WIN" and by ~= sender or not by or not ns.isOfficerName(by) then return end
    if kind == "OLD" then heardAt = clock() end
    if take(id, row, by) then changed() end
  elseif kind == "VOID" then
    local id = string.match(text, "^VOID|([^|]+)$")
    local n, s = current()
    if not (id and n) then return end
    local row = s.rows[id]
    if row then row.voided = true elseif #id <= 80 and rowCount(n, s) < KEEP_ROWS then s.rows[id] = { night = n.id, at = now(), voided = true } end
    changed()
  elseif kind == "ROLLS" then
    local id, part, body = string.match(text, "^ROLLS|([^|]+)|(%d+)|(.+)$")
    local s = store()
    local row = s and id and s.rows[id]
    if not row or row.by ~= sender then return end
    if part == "1" or not row.rolls then row.rolls = {} end
    for name, spec, roll, plus in string.gmatch(body, "([^:;]+):([mo]):(%d+):(%d+);") do
      if #row.rolls < 40 then row.rolls[#row.rolls + 1] = { name = ns.normalizeName(name), spec = spec, roll = tonumber(roll), plus = tonumber(plus) } end
    end
    changed()
  end
end

-- ---------------------------------------------------------------------
-- Words
-- ---------------------------------------------------------------------
local function specWord(spec) return spec == "o" and L("off-spec") or spec == "m" and L("main spec") or "" end
-- "87 main spec", "main spec", or nothing for a plain award.
function M.rollText(row)
  local word = specWord(row.spec)
  if (row.roll or 0) > 0 then return row.roll .. (word ~= "" and " " .. word or "") end
  return word
end
local function rollNames(row, spec)
  local out = {}
  for _, r in ipairs(row.rolls or {}) do
    if r.spec == spec then
      out[#out + 1] = shown(r.name) .. " " .. ((r.roll or 0) > 0 and tostring(r.roll) or "?") .. ((r.plus or 0) > 0 and string.format(" (+%d)", r.plus) or "")
    end
  end
  return out
end
-- Pieces joined with commas into lines the game's chat takes; `head` opens the first one.
local function wrap(head, pieces, into)
  local line, empty = head, true
  for _, piece in ipairs(pieces) do
    if not empty and #line + 2 + #piece > LINE then into[#into + 1] = line; line, empty = "", true end
    line = line .. (empty and "" or ", ") .. piece
    empty = false
  end
  into[#into + 1] = line
  return into
end
-- What "Post the rolls" says: the winner, then both groups, best first.
function M.rollLines(row)
  local lines = {}
  local main, off = rollNames(row, "m"), rollNames(row, "o")
  local text = M.rollText(row)
  lines[1] = string.format(L("%s: %s won"), row.item, shown(row.player)) .. (text ~= "" and " (" .. text .. ")" or "")
  if #main > 0 then wrap(L("Main spec") .. ": ", main, lines) end
  if #off > 0 then wrap(L("Off-spec") .. ": ", off, lines) end
  return lines
end
function M.listLines(list)
  local pieces, lines = {}, {}
  for i = #list, 1, -1 do
    local row = list[i]
    pieces[#pieces + 1] = row.item .. " > " .. shown(row.player) .. ((row.roll or 0) > 0 and " " .. row.roll or "") .. (row.spec == "o" and " " .. L("off-spec") or "")
  end
  wrap(string.format(L("Loot tonight (%d)"), #list) .. ": ", pieces, lines)
  return lines
end
-- "+1 tonight: Ann +2, Bob +1", most first.
function M.plusText()
  local seen, list = {}, {}
  for _, row in ipairs(M.list()) do
    if COUNTS[row.spec or ""] and row.plus and not seen[row.player] then
      seen[row.player] = true
      list[#list + 1] = { name = row.player, count = ns.loot and ns.loot.plusOnes and ns.loot.plusOnes(row.player) or M.count(row.player) }
    end
  end
  table.sort(list, function(a, b) if a.count ~= b.count then return a.count > b.count end return a.name < b.name end)
  local out = {}
  for _, entry in ipairs(list) do if entry.count > 0 then out[#out + 1] = shown(entry.name) .. " +" .. entry.count end end
  return #out > 0 and string.format(L("+1 so far: %s"), table.concat(out, ", ")) or ""
end

-- Only from an officer's press, never by itself.
local postedAt = -1000
local function post(lines)
  if not officer() then say(L("Only officers can post the loot.")) return false end
  local where = ns.util.groupChannel()
  if not where then say(L("Join a party or raid first.")) return false end
  if clock() - postedAt < 5 then return false end
  postedAt = clock()
  for i = 1, math.min(#lines, MAX_CHAT_LINES) do ns.comm.chat("[Guilded] " .. lines[i], where, nil, { result = true }) end
  return true
end
function M.postRolls(row)
  row = row or M.list()[1]
  if not row then say(L("No loot yet.")) return false end
  return post(M.rollLines(row))
end
function M.postAll()
  local list = M.list()
  if #list == 0 then say(L("No loot yet.")) return false end
  return post(M.listLines(list))
end

-- ---------------------------------------------------------------------
-- The page (Raids > Loot list), for everybody
-- ---------------------------------------------------------------------
local page
function M.available()
  local s = store()
  return (IsInRaid ~= nil and IsInRaid() == true) or (s ~= nil and s.night ~= nil and #M.list() > 0)
end
function M.draw()
  if not page or not (page.frame.IsShown and page.frame:IsShown()) then return end
  local list = M.list()
  local pages = math.max(1, math.ceil(#list / ROWS))
  page.at = math.max(1, math.min(pages, page.at))
  page.head:SetText(#list == 0 and L("No loot yet. Every item an officer awards shows here, with its rolls.") or string.format(L("Loot tonight (%d)"), #list))
  local chosen
  for _, row in ipairs(list) do if row.id == page.chosen then chosen = row end end
  chosen = chosen or list[1]
  for i, line in ipairs(page.rows) do
    local row = list[(page.at - 1) * ROWS + i]
    line.row = row
    if row then
      line.item:SetText("|cffa335ee" .. row.item .. "|r")
      line.who:SetText(ns.dungeonScorePanel and ns.dungeonScorePanel.classColored and ns.dungeonScorePanel.classColored(shown(row.player), (ns.dungeonScorePanel.rosterFacts and ns.dungeonScorePanel.rosterFacts(row.player) or {}).class) or shown(row.player))
      line.roll:SetText(M.rollText(row))
      line.plus:SetText(row.plus and "+" .. row.plus or "")
      if row == chosen then line.lit:Show() else line.lit:Hide() end
      line:Show()
    else line:Hide() end
  end
  for _, widget in ipairs({ page.previous, page.following, page.pageLabel }) do if pages > 1 then widget:Show() else widget:Hide() end end
  page.pageLabel:SetText(page.at .. " / " .. pages)
  local detail = {}
  if chosen then
    M.askRolls(chosen)
    local main, off = rollNames(chosen, "m"), rollNames(chosen, "o")
    page.title:SetText(chosen.item)
    if #main > 0 then detail[#detail + 1] = "|cffffd100" .. string.format("%s (%d)", L("Main spec"), #main) .. "|r  " .. table.concat(main, ", ") end
    if #off > 0 then detail[#detail + 1] = "|cffffd100" .. string.format("%s (%d)", L("Off-spec"), #off) .. "|r  " .. table.concat(off, ", ") end
    if #detail == 0 then detail[1] = L("Nobody rolled for this one: an officer handed it out.") end
  else page.title:SetText("") end
  page.detail:SetText(table.concat(detail, "\n"))
  page.plus:SetText(M.plusText())
  for _, b in ipairs({ page.postRolls, page.postAll }) do
    if officer() then b:Show() else b:Hide() end
    if #list > 0 then b:Enable() else b:Disable() end
  end
end
-- ui: { newLabel, newButton, at, width, action } from the window (Minimap.lua).
function M.buildPage(frame, ui)
  local width = ui.width
  page = { frame = frame, rows = {}, at = 1 }
  page.head = ui.at(ui.newLabel(frame, "", "GameFontNormal"), frame, 0, 0)
  for i = 1, ROWS do
    local line = CreateFrame("Button", nil, frame)
    line:SetPoint("TOPLEFT", frame, "TOPLEFT", 0, -24 - (i - 1) * ROW); line:SetSize(width, ROW)
    line.lit = line:CreateTexture(nil, "BACKGROUND"); line.lit:SetAllPoints(); line.lit:SetColorTexture(0.83, 0.69, 0.22, 0.16)
    line.zebra = line:CreateTexture(nil, "BACKGROUND", nil, -1); line.zebra:SetAllPoints(); line.zebra:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.035 or 0)
    local function put(key, x, w, align)
      line[key] = ui.newLabel(line, "", "GameFontHighlightSmall")
      line[key]:ClearAllPoints(); line[key]:SetPoint("TOPLEFT", line, "TOPLEFT", x, -4); line[key]:SetWidth(w); line[key]:SetJustifyH(align)
      if line[key].SetWordWrap then line[key]:SetWordWrap(false) end
    end
    put("item", 6, 214, "LEFT"); put("who", 226, 134, "LEFT"); put("roll", 366, width - 366 - 44, "LEFT"); put("plus", width - 40, 34, "RIGHT")
    line:SetScript("OnClick", function(self) if self.row then page.chosen = self.row.id; M.draw() end end)
    page.rows[i] = line
  end
  local below = -24 - ROWS * ROW - 10
  page.title = ui.at(ui.newLabel(frame, "", "GameFontNormal"), frame, 0, below)
  page.detail = ui.at(ui.newLabel(frame, "", "GameFontHighlightSmall"), frame, 0, below - 20)
  page.detail:SetWidth(width - 8); page.detail:SetJustifyH("LEFT")
  if page.detail.SetSpacing then page.detail:SetSpacing(3) end
  page.plus = ui.newLabel(frame, "", "GameFontHighlightSmall")
  page.plus:ClearAllPoints(); page.plus:SetPoint("TOPLEFT", page.detail, "BOTTOMLEFT", 0, -12); page.plus:SetWidth(width - 8); page.plus:SetJustifyH("LEFT")
  page.previous = ui.at(ui.newButton(frame, "<", 24, function() page.at = page.at - 1; M.draw() end, 18), frame, width - 112, 0)
  page.following = ui.at(ui.newButton(frame, ">", 24, function() page.at = page.at + 1; M.draw() end, 18), frame, width - 26, 0)
  page.pageLabel = ui.at(ui.newLabel(frame, "", "GameFontHighlightSmall"), frame, width - 84, -3)
  page.pageLabel:SetWidth(50); page.pageLabel:SetJustifyH("CENTER")
  page.postRolls = ui.newButton(frame, "Post these rolls", 130, function()
    for _, row in ipairs(M.list()) do if row.id == page.chosen then M.postRolls(row) return end end
    M.postRolls()
  end)
  page.postAll = ui.newButton(frame, "Post all the loot", 130, function() M.postAll() end)
  ui.action(frame, page.postAll); ui.action(frame, page.postRolls)
  if frame.HookScript then frame:HookScript("OnShow", M.draw) end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["lootlist"] = function(args)
  local what = string.lower(args and args[1] or "")
  if what == "rolls" then M.postRolls() return end
  if what == "all" then M.postAll() return end
  if M.available() and ns.openToolsPage then ns.openToolsPage("Raid loot") else say(L("No loot yet.")) end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded lootlist - who won what in this raid, with the rolls (officers: lootlist rolls | all posts it in chat)")

-- ---------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------
local inRaid = false
local function askSoon() if C_Timer and C_Timer.After then C_Timer.After(5 + math.random() * 5, M.ask) end end
local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_ENTERING_WORLD", "CHAT_MSG_ADDON", "GROUP_ROSTER_UPDATE", "GROUP_LEFT" }) do pcall(frame.RegisterEvent, frame, event) end
frame:SetScript("OnEvent", function(_, event, ...)
  local ok, err = pcall(function(...)
    if event == "PLAYER_LOGIN" then ns.comm.register(PREFIX)
    elseif event == "CHAT_MSG_ADDON" then
      local prefix, text, where, sender = ...
      if prefix ~= PREFIX or not ns.comm.accept(prefix, text, where, sender, PREFIX) then return end
      if secret(prefix) or secret(text) or secret(sender) or (where == "GUILD") then return end
      receive(text, sender)
    elseif event == "GROUP_LEFT" then
      inRaid = false
      local n = current()
      if n then n.left = true end
    else
      local raid = IsInRaid ~= nil and IsInRaid() == true
      if raid and not inRaid then askSoon() end
      inRaid = raid
    end
  end, ...)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded loot list: " .. tostring(err)) end
end)
