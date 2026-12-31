-- The guild's Hardcore graveyard and longest-alive board in game (ROADMAP HC1, 26 Dec 2026).
--
--   /guilded graveyard            opens the Hardcore page of the window
--   /guilded graveyard sample     the page with made-up names (nothing is saved or sent)
--
-- What this client can know, and from where:
--   * a guildmate who runs Guilded tells it: their own character's class, level and time alive (at login, on a level, after /played and
--     every half hour) and their own death with level, zone and killer (Hardcore.lua records both);
--   * the game's own death line for a guild member (HARDCORE_DEATHS, CHAT_MSG_GUILD_DEATHS where the client has them), seen only while
--     online: the name comes from the line, level, class and zone from the guild roster, the killer stays unknown. It is kept only when
--     the guildmate's own Guilded says nothing within a few seconds;
--   * guildmates pass on what they know to somebody who logs in later.
-- So a death nobody with Guilded was online for is missing, and a living character is listed only when its player runs Guilded.
--
-- Messages (prefix GuildedHC, guild channel, only from and to Hardcore characters; unknown kinds and extra fields are ignored):
--   A|1|name|class|level|seconds|exact|first|at                          a living character (own, or passed on)
--   D|1|name|class|level|seconds|exact|died|late|first|zone|killer        a death (own, or passed on)
--   Q|1|count|digest                                                      what I know of the newest deaths: tell me if yours differs
--   X|1                                                                   the sender stopped sharing: forget their character
-- A character's own word beats the game's line, which beats what a guildmate passes on. Nobody can report me dead to myself.
-- Saved per guild in db.graveyard = { dead = { rows }, alive = { [key] = row }, off = { [key] = when } }.
local _, ns = ...
ns = ns or {}
local gy = {}
ns.graveyard = gy

local PREFIX = "GuildedHC"
local MAX_DEAD, MAX_ALIVE, MAX_OFF = 300, 200, 100
local SYNC_DEAD, SYNC_ALIVE = 60, 15      -- passed on to a newcomer: the newest deaths and the longest alive
local ALIVE_KEEP = 30 * 86400             -- like the Discord board: a character nobody heard of for 30 days is left out
local MERGE_SECONDS = 600                 -- two reports of one death
local GAME_WAIT = 12                      -- the guildmate's own report has this long to arrive after the game's line
local SELF_EVERY = 1800
local MIN_EPOCH, MAX_EPOCH = 1500000000, 2100000000
local HARDCORE_OPENS = 1801782000         -- WoW Forever: 4 February 2027, 3 PM Pacific (Blizzard, 17 December 2026)
local SELF, GAME, RELAY = 3, 2, 1
local DOT = " \194\183 "

local function L(s) return ns.L and ns.L(s) or s end
local function epoch() return ns.util.serverTime() end
local function secret(v) return ns.isSecret ~= nil and ns.isSecret(v) == true end
local function after(seconds, fn) if C_Timer and C_Timer.After then C_Timer.After(seconds, function() pcall(fn) end) end end
local function clean(s, max)
  if type(s) ~= "string" or secret(s) then return nil end
  s = s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("[|;~%c]", ""):gsub("^%s+", ""):gsub("%s+$", "")
  s = ns.util.truncate(s, max)
  return s ~= "" and s or nil
end
local function whole(v, low, high)
  v = tonumber(v)
  if not v or v ~= v or v < low or v > high then return nil end
  return math.floor(v)
end
local function active() return not ns.moduleActive or ns.moduleActive("hardcore") end
local function hardcore() return active() and ns.hardcore ~= nil and ns.hardcore.isHardcore() end
local function inGuild() return ns.currentGuildKey ~= nil and ns.currentGuildKey() ~= nil end
local function me() return ns.playerName and ns.playerName() or nil end
local function keyOf(name)
  if type(name) ~= "string" or secret(name) then return nil end
  local full = ns.normalizeName and ns.normalizeName(name) or name
  return full and string.lower(full) or nil
end

local function store(create)
  local d = ns.getDb and ns.getDb()
  if not d then return nil end
  if type(d.graveyard) ~= "table" then
    if not create then return nil end
    d.graveyard = {}
  end
  local s = d.graveyard
  for _, part in ipairs({ "dead", "alive", "off" }) do if type(s[part]) ~= "table" then s[part] = {} end end
  return s
end

local function trim(map, max, field)
  local n, oldest, at = 0, nil, nil
  for key, row in pairs(map) do
    n = n + 1
    local stamp = tonumber(field and type(row) == "table" and row[field] or row) or 0
    if not at or stamp < at then oldest, at = key, stamp end
  end
  if n > max then map[oldest] = nil end
end

-- ---------------------------------------------------------------------
-- What is known
-- ---------------------------------------------------------------------

local FACTS = { "class", "level", "sec", "exact", "first", "zone", "killer" }

-- The row of the same death, or nil. A character made again under a fallen one's name is another life: `first`, when its own addon
-- first saw it, is one number per life and is passed on as it is.
local function sameDeath(s, key, new)
  for _, row in ipairs(s.dead) do
    if row.key == key then
      if row.first and new.first then
        if row.first == new.first or math.abs(row.died - new.died) <= 60 then return row end
      elseif math.abs(row.died - new.died) <= ((row.late or new.late) and ALIVE_KEEP or MERGE_SECONDS) then return row end
    end
  end
  return nil
end

-- A death: { name, died, class, level, sec, exact, first, zone, killer, late }. Returns true when something new was learned.
function gy.addDeath(new, trust)
  local s, key = store(true), keyOf(new.name)
  if not s or not key then return false end
  if trust < SELF and (s.off[key] or key == keyOf(me())) then return false end
  local living = s.alive[key]
  -- Heard alive after that, in the same life: a wrong report.
  if living and trust < SELF and (living.first or 0) <= new.died and (living.at or 0) > new.died + 60 then return false end
  if trust == SELF then s.off[key] = nil end
  local row = sameDeath(s, key, new)
  local changed = false
  if row then
    local better = trust > (row.t or RELAY)
    for _, field in ipairs(FACTS) do
      local value = new[field]
      if value ~= nil and value ~= row[field] and (row[field] == nil or better) then row[field] = value; changed = true end
    end
    if row.late and not new.late or (better and not new.late and row.died ~= new.died) then row.died, row.late = new.died, nil; changed = true end
    if better then row.t = trust end
  else
    row = { key = key, name = new.name, died = new.died, late = new.late or nil, t = trust }
    for _, field in ipairs(FACTS) do row[field] = new[field] end
    s.dead[#s.dead + 1] = row
    table.sort(s.dead, function(a, b) return a.died > b.died end)
    while #s.dead > MAX_DEAD do table.remove(s.dead) end
    changed = true
  end
  if living and (living.first or 0) <= new.died then s.alive[key] = nil; changed = true end
  return changed
end

-- A living character: { name, class, level, sec, exact, first, at }.
function gy.addAlive(new, trust)
  local s, key = store(true), keyOf(new.name)
  if not s or not key then return false end
  if trust == SELF then
    s.off[key] = nil
    -- It speaks, so a death others reported for this life was wrong.
    for i = #s.dead, 1, -1 do
      local row = s.dead[i]
      if row.key == key and (row.t or RELAY) < SELF and row.died >= (new.first or MAX_EPOCH) and row.died <= new.at then table.remove(s.dead, i) end
    end
  else
    if s.off[key] or key == keyOf(me()) then return false end
    for _, row in ipairs(s.dead) do if row.key == key and row.died >= (new.first or 0) then return false end end
  end
  local old = s.alive[key]
  if old and (old.at or 0) > new.at then return false end
  s.alive[key] = { name = new.name, class = new.class, level = new.level, sec = new.sec, exact = new.exact or nil, first = new.first, at = new.at }
  trim(s.alive, MAX_ALIVE, "at")
  return true
end

-- The guildmate turned sharing off: their living character and the death they reported go, and nobody's report brings them back.
function gy.forget(name)
  local s, key = store(true), keyOf(name)
  if not s or not key then return end
  s.alive[key] = nil
  for i = #s.dead, 1, -1 do if s.dead[i].key == key then table.remove(s.dead, i) end end
  s.off[key] = epoch()
  trim(s.off, MAX_OFF)
end

-- The two lists: the living longest first (a time nobody knows goes last, then by level), the fallen newest first.
function gy.lists()
  local alive, dead, s = {}, {}, store(false)
  if not s then return alive, dead end
  local now, mine = epoch(), keyOf(me())
  for key, row in pairs(s.alive) do
    local member = key == mine or not ns.isGuildMember or ns.isGuildMember(row.name)
    if member and now - (tonumber(row.at) or 0) <= ALIVE_KEEP then alive[#alive + 1] = row end
  end
  table.sort(alive, function(a, b)
    if (a.sec or -1) ~= (b.sec or -1) then return (a.sec or -1) > (b.sec or -1) end
    if (a.level or 0) ~= (b.level or 0) then return (a.level or 0) > (b.level or 0) end
    return a.name < b.name
  end)
  for i, row in ipairs(s.dead) do dead[i] = row end
  return alive, dead
end

-- ---------------------------------------------------------------------
-- Telling the guild
-- ---------------------------------------------------------------------

local heard = {}    -- "A key" / "D key first|died" -> when this row last went over the guild channel (session only)
local function now() local ok, v = pcall(GetTime); return ok and tonumber(v) or 0 end
local function number(v) return v and string.format("%d", v) or "" end

local function send(text)
  if not hardcore() or not inGuild() or not (ns.comm and ns.comm.send) then return false end
  local guild = ns.currentGuildKey()
  return ns.comm.send(PREFIX, text, "GUILD", nil, function() return ns.currentGuildKey() == guild end, "hold-in-instance")
end
local function aliveText(row)
  return table.concat({ "A", "1", clean(row.name, 40) or "", row.class or "", number(row.level), number(row.sec), row.exact and "1" or "0", number(row.first), number(row.at) }, "|")
end
local function deathText(row)
  return table.concat({ "D", "1", clean(row.name, 40) or "", row.class or "", number(row.level), number(row.sec), row.exact and "1" or "0", number(row.died),
    row.late and "1" or "0", number(row.first), clean(row.zone, 40) or "", clean(row.killer, 40) or "" }, "|")
end
local function rowKey(kind, row) return kind .. " " .. (keyOf(row.name) or "") .. (kind == "D" and (" " .. (row.first or math.floor(row.died / MERGE_SECONDS))) or "") end

-- This character's own record (Hardcore.lua) as a row of the board.
local function ownRow(c)
  local name = me()
  if type(c) ~= "table" or not name then return nil end
  local sec, exact = ns.hardcore.alive(c)
  return { name = name, class = c.class, level = c.dlevel or c.level, sec = sec, exact = exact or nil, first = whole(c.first, MIN_EPOCH, MAX_EPOCH), at = epoch(),
    died = whole(c.died, MIN_EPOCH, MAX_EPOCH), late = c.late or nil, zone = clean(c.zone, 40), killer = clean(c.killer, 40) }
end

-- Puts this character's own record on the board of this PC. Returns the row, or nil when there is nothing to keep.
local function keepOwn(c)
  local row = hardcore() and inGuild() and ownRow(c or ns.hardcore.current(false)) or nil
  if row and row.died then gy.addDeath(row, SELF) elseif row then gy.addAlive(row, SELF) end
  return row
end
-- Hardcore.lua calls this when the player's own record changed: kept here at once, and told to the guild.
function gy.own(c)
  local row = c and keepOwn(c)
  if not row then return false end
  gy.refresh()
  return send(row.died and deathText(row) or aliveText(row))
end
local function tellOwn() return gy.own(ns.hardcore and ns.hardcore.current(false)) end
function gy.optOut()
  if me() then gy.forget(me()) end
  gy.refresh()
  return send("X|1")
end

-- A short digest of the newest deaths, the same on two clients that know the same names. Small numbers only: the tests' Lua has
-- 32-bit integers.
function gy.digest()
  local s = store(false)
  local count, sum = 0, 0
  for i = 1, math.min(SYNC_DEAD, s and #s.dead or 0) do
    local h = 7
    for j = 1, #s.dead[i].key do h = (h * 31 + string.byte(s.dead[i].key, j)) % 16777213 end
    count, sum = count + 1, (sum + h) % 16777213
  end
  return count, sum
end
local lastAsked
local function ask()
  lastAsked = now()
  local count, sum = gy.digest()
  send(string.format("Q|1|%d|%d", count, sum))
end

-- Passes rows on one by one; a row somebody else sent meanwhile is skipped, so a guild answers a newcomer about once.
local waiting
local function passOn()
  local item = waiting and table.remove(waiting, 1)
  if not item then waiting = nil; return end
  if not heard[item.key] or now() - heard[item.key] > item.quiet then
    heard[item.key] = now()
    send(item.text)
    after(1.5, passOn)
  else passOn() end
end
function gy.answer(count, sum)
  local alive, dead = gy.lists()
  local mine, digest = gy.digest()
  local list = {}
  if mine ~= count or digest ~= sum then
    for i = 1, math.min(SYNC_DEAD, #dead) do list[#list + 1] = { key = rowKey("D", dead[i]), text = deathText(dead[i]), quiet = 45 } end
    -- They may know deaths I don't: ask in turn, unless somebody with my digest just did.
    if not lastAsked or now() - lastAsked > 600 then
      lastAsked = now()
      after(40 + math.random(0, 40), function() if not gy.askedAs or gy.askedAs ~= table.concat({ gy.digest() }, "|") then ask() end end)
    end
  end
  for i = 1, math.min(SYNC_ALIVE, #alive) do list[#list + 1] = { key = rowKey("A", alive[i]), text = aliveText(alive[i]), quiet = 900 } end
  if #list == 0 then return 0 end
  if waiting then waiting = list return #list end
  waiting = list
  after(3 + math.random(0, 22), passOn)
  return #list
end

-- ---------------------------------------------------------------------
-- Hearing from the guild and the game
-- ---------------------------------------------------------------------

function gy.receive(text, sender)
  local f = {}
  for part in (text .. "|"):gmatch("([^|]*)|") do f[#f + 1] = part end
  local kind = f[1]
  if kind == "X" then gy.forget(sender); gy.refresh(); return true end
  if kind == "Q" then
    local count, sum = whole(f[3], 0, SYNC_DEAD), whole(f[4], 0, 16777213)
    if not count or not sum then return false end
    gy.askedAs = count .. "|" .. sum
    if ns.hardcore.sharing and not ns.hardcore.sharing() then after(3 + math.random(0, 22), function() send("X|1") end) return true end
    gy.answer(count, sum)
    return true
  end
  if kind ~= "A" and kind ~= "D" then return false end
  local name = clean(f[3], 40)
  if not name or not keyOf(name) then return false end
  local trust = keyOf(name) == keyOf(sender) and SELF or RELAY
  local row = { name = ns.normalizeName and ns.normalizeName(name) or name, class = f[4] and f[4]:match("^%u+$") and #f[4] <= 20 and f[4] or nil,
    level = whole(f[5], 1, 80), sec = whole(f[6], 0, 100000000), exact = f[7] == "1" or nil }
  local latest = epoch() + 600
  local changed
  if kind == "A" then
    row.first, row.at = whole(f[8], MIN_EPOCH, latest), whole(f[9], MIN_EPOCH, latest)
    if not row.at then return false end
    if trust == SELF then row.at = epoch() end
    changed = gy.addAlive(row, trust)
  else
    row.died, row.late, row.first = whole(f[8], MIN_EPOCH, latest), f[9] == "1" or nil, whole(f[10], MIN_EPOCH, latest)
    row.zone, row.killer = clean(f[11], 40), clean(f[12], 40)
    if not row.died then return false end
    changed = gy.addDeath(row, trust)
  end
  heard[rowKey(kind, row)] = now()
  if changed then gy.refresh() end
  return changed
end

-- The guild member a line of the game names (the first one in it), from the live roster: { name, level, class, zone }.
function gy.memberIn(line)
  if type(line) ~= "string" or secret(line) or line == "" or not GetNumGuildMembers or not GetGuildRosterInfo then return nil end
  local lower, best, bestAt = string.lower(line), nil, nil
  local function letter(byte) return byte ~= nil and (byte > 127 or string.char(byte):match("%a") ~= nil) end
  for i = 1, tonumber((GetNumGuildMembers())) or 0 do
    local ok, name, _, _, level, _, zone, _, _, _, _, class = pcall(GetGuildRosterInfo, i)
    local bare = ok and type(name) == "string" and not secret(name) and ns.util.bareName(name) or nil
    if bare and bare ~= "" then
      local from, to = string.find(lower, string.lower(bare), 1, true)
      if from and not letter(string.byte(lower, from - 1)) and not letter(string.byte(lower, to + 1))
        and (not bestAt or from < bestAt or (from == bestAt and #bare > #ns.util.bareName(best.raw))) then
        bestAt = from
        best = { raw = name, name = ns.normalizeName and ns.normalizeName(name) or bare, level = whole(level, 1, 80), zone = clean(zone, 40),
          class = type(class) == "string" and class:match("^%u+$") or nil }
      end
    end
  end
  return best
end

-- The game says a guild member died. Their own Guilded usually says more a moment later, so this waits for it.
function gy.fromGame(line)
  if not hardcore() or not inGuild() then return false end
  local row = gy.memberIn(line)
  if not row or keyOf(row.name) == keyOf(me()) then return false end
  row.raw, row.died = nil, epoch()
  after(GAME_WAIT, function() if gy.addDeath(row, GAME) then gy.refresh() end end)
  return true
end

-- ---------------------------------------------------------------------
-- The page (Minimap.lua lists it under Guild on a Hardcore character, or once it was asked for)
-- ---------------------------------------------------------------------

local asked, sample = false, false
function gy.visible() return active() and (asked or hardcore()) end

local TESTERS = {
  { "Ann", "PRIEST", 41, 382000, 9, "Stranglethorn Vale", "Kurzen Jungle Fighter" }, { "Bo", "WARRIOR", 24, 151000, 20, "Deadmines", "Edwin VanCleef" },
  { "Cleo", "MAGE", 11, 21400, 31, "Elwynn Forest", "Hogger" }, { "Dane", "ROGUE", 19, 96000, 55, "Wailing Caverns", "Mutanus the Devourer" },
  { "Elm", "DRUID", 28, 201000, 80, "Duskwood" , "Stitches" }, { "Fay", "HUNTER", 6, 5200, 100 },
  { "Gus", "PALADIN", 52, 610000 }, { "Hale", "SHAMAN", 47, 498000 }, { "Ivy", "WARLOCK", 44, 431000 }, { "Jo", "WARRIOR", 33, 260000, nil, nil, nil, true }, { "Kim", "PRIEST", 12, 19000 },
}
-- Made-up names for the example, never saved or sent.
function gy.sample()
  local alive, dead = {}, {}
  for _, t in ipairs(TESTERS) do
    local row = { name = L("Tester") .. " " .. t[1], class = t[2], level = t[3], sec = t[4], exact = not t[8] and true or nil, zone = t[6], killer = t[7] }
    if t[5] then row.died = epoch() - t[5] * 3600; dead[#dead + 1] = row else alive[#alive + 1] = row end
  end
  return alive, dead
end

function gy.timeText(sec, exact)
  if not sec then return "?" end
  local days, hours, minutes = math.floor(sec / 86400), math.floor(sec % 86400 / 3600), math.floor(sec % 3600 / 60)
  local text = days > 0 and string.format(L("%dd %dh"), days, hours) or hours > 0 and string.format(L("%dh %02dm"), hours, minutes) or string.format(L("%dm"), minutes)
  return exact and text or (text .. "+")
end

local function colored(row)
  local c = row.class and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[row.class]
  local hex = type(c) == "table" and type(c.colorStr) == "string" and c.colorStr:match("^%x%x%x%x%x%x%x%x$") or "ffffffff"
  hex = ns.util and ns.util.textHex and ns.util.textHex(hex) or hex
  return "|c" .. hex .. (tostring(ns.displayName and ns.displayName(row.name) or row.name):gsub("|", "")) .. "|r"
end

-- "Hogger - Elwynn Forest - 5h 56m alive"
function gy.storyText(row)
  local parts = { row.killer or L("cause unknown") }
  if row.zone then parts[#parts + 1] = row.zone end
  if row.sec then parts[#parts + 1] = string.format(L("%s alive"), gy.timeText(row.sec, row.exact)) end
  return table.concat(parts, DOT)
end

-- What the page says when there is nothing to list.
function gy.emptyText()
  if not inGuild() then return L("Join a guild to keep a graveyard together.") end
  if hardcore() then return L("This guild's Hardcore story starts here. Its living characters and its fallen are listed by themselves as guildmates play with Guilded.") end
  if ns.util.gameEdition() == "forever" and epoch() < HARDCORE_OPENS then
    return L("Hardcore opens on WoW Forever on February 4, 2027. When your guild plays it, its fallen and its longest-living characters are listed here by themselves. Until then this page stays out of the window; /guilded graveyard opens it.")
  end
  return L("This character is not a Hardcore one. On a Hardcore character this page lists the guild's fallen and its longest-living characters.")
end

local ALIVE_ROWS, DEAD_ROWS = 16, 8
local LEFT, GAP = 224, 18
local view
local page = 1

function gy.buildPage(parent, helpers)
  local width = helpers.width or 576
  local right = width - LEFT - GAP
  view = { page = parent, alive = {}, dead = {} }
  local function label(font, x, y, w, justify)
    local l = helpers.at(helpers.newLabel(parent, "", font), parent, x, y)
    l:SetWidth(w)
    if justify then l:SetJustifyH(justify) end
    return l
  end
  local function line(...) local l = label(...); if l.SetWordWrap then l:SetWordWrap(false) end; return l end
  view.summary = label("GameFontNormal", 0, 0, width)
  view.empty = label("GameFontHighlight", 0, -28, width - 40)
  view.aliveHead = line("GameFontNormal", 0, -30, LEFT)
  view.deadHead = line("GameFontNormal", LEFT + GAP, -30, right)
  view.aliveNone = label("GameFontDisableSmall", 0, -52, LEFT)
  view.deadNone = label("GameFontDisableSmall", LEFT + GAP, -52, right)
  for i = 1, ALIVE_ROWS do
    local y = -52 - (i - 1) * 21
    view.alive[i] = { rank = line("GameFontDisableSmall", 0, y, 18, "RIGHT"), name = line("GameFontHighlightSmall", 24, y, 122), level = line("GameFontDisableSmall", 146, y, 20, "RIGHT"),
      time = line("GameFontHighlightSmall", 168, y, LEFT - 168, "RIGHT") }
  end
  for i = 1, DEAD_ROWS do
    local x, y = LEFT + GAP, -52 - (i - 1) * 42
    view.dead[i] = { name = line("GameFontHighlight", x, y, right - 110), when = line("GameFontDisableSmall", x + right - 106, y - 1, 106, "RIGHT"), story = line("GameFontHighlightSmall", x, y - 17, right) }
  end
  view.note = label("GameFontDisableSmall", 0, -394, width)
  local function action(text, w, onClick)
    local b = helpers.newButton(parent, text, w, onClick)
    if helpers.action then helpers.action(parent, b) end
    return b
  end
  view.example = action("See an example", 130, function() sample = not sample; page = 1; gy.refresh() end)
  view.played = action("Update my time", 130, function() if RequestTimePlayed then pcall(RequestTimePlayed) end end)
  view.older = helpers.newButton(parent, "Older", 70, function() page = page + 1; gy.refresh() end)
  view.newer = helpers.newButton(parent, "Newer", 70, function() page = math.max(1, page - 1); gy.refresh() end)
  -- From the right edge, so a longer translation grows to the left.
  view.older:SetPoint("TOPRIGHT", parent, "TOPLEFT", width, -24)
  view.newer:SetPoint("RIGHT", view.older, "LEFT", -6, 0)
  if parent.HookScript then parent:HookScript("OnShow", function() page = 1; pcall(keepOwn); gy.refresh() end) end
  gy.draw()
  return view
end

local function shown(widget, on) if on then widget:Show() else widget:Hide() end end

function gy.draw()
  if not view then return end
  local alive, dead
  if sample then alive, dead = gy.sample()
  elseif inGuild() then alive, dead = gy.lists()
  else alive, dead = {}, {} end
  local none = #alive == 0 and #dead == 0
  local pages = math.max(1, math.ceil(#dead / DEAD_ROWS))
  page = math.min(page, pages)
  local counts = string.format(L("%d alive"), #alive) .. DOT .. string.format(L("%d fallen"), #dead)
  view.summary:SetText(sample and ("|cffff8844" .. L("Example") .. "|r" .. DOT .. L("made-up names, nothing is saved or sent")) or none and L("Hardcore graveyard") or counts)
  view.empty:SetText(none and gy.emptyText() or "")
  view.aliveHead:SetText(none and "" or L("Longest alive"))
  view.deadHead:SetText(none and "" or (L("Graveyard") .. (pages > 1 and string.format("  |cff999999%d / %d|r", page, pages) or "")))
  view.aliveNone:SetText(not none and #alive == 0 and L("No living Hardcore character known yet.") or "")
  view.deadNone:SetText(not none and #dead == 0 and L("No one has fallen yet.") or "")
  for i, row in ipairs(view.alive) do
    local a = alive[i]
    row.rank:SetText(a and tostring(i) or "")
    row.name:SetText(a and colored(a) or "")
    row.level:SetText(a and tostring(a.level or "?") or "")
    row.time:SetText(a and gy.timeText(a.sec, a.exact) or "")
  end
  for i, row in ipairs(view.dead) do
    local d = dead[(page - 1) * DEAD_ROWS + i]
    row.name:SetText(d and (colored(d) .. "  |cffffd100" .. string.format(L("Level %d"), d.level or 0) .. "|r") or "")
    if d and not d.level then row.name:SetText(colored(d)) end
    row.when:SetText(d and ((d.late and "< " or "") .. (ns.util.whenText(d.died) or "")) or "")
    row.story:SetText(d and gy.storyText(d) or "")
  end
  view.note:SetText(none and "" or L("Not the whole story: a living character is listed only when its player runs Guilded, and a death only when it was reported by a guildmate with Guilded or by the game while one was online. A time with + is at least that long; Update my time makes yours exact."))
  local living = hardcore() and ns.hardcore.current(false)
  shown(view.played, not sample and living and not living.died)
  view.example:SetText(sample and L("Close the example") or L("See an example"))
  if ns.util.fitButton then ns.util.fitButton(view.example, 130) end
  shown(view.newer, pages > 1 and page > 1)
  shown(view.older, pages > 1 and page < pages)
end

function gy.refresh()
  if not view or (view.page.IsShown and not view.page:IsShown()) then return end
  local ok, err = pcall(gy.draw)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "graveyard: " .. tostring(err)) end
end

function gy.open(example)
  asked, sample = true, example == true
  if not ns.openToolsPage then return end
  -- Home first: an open window lists the page only after it lays its pages out again.
  ns.openToolsPage("Home")
  ns.openToolsPage("Hardcore")
  pcall(keepOwn)
  gy.refresh()
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["graveyard"] = function(args)
  local example = args ~= nil and args[1] ~= nil and string.lower(args[1]) == "sample"
  if ns.util.afterCombat then ns.util.afterCombat("graveyard.open", function() gy.open(example) end) else gy.open(example) end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded graveyard - the guild's Hardcore graveyard and who is longest alive; sample - see an example")

-- ---------------------------------------------------------------------
-- Events: everything stays asleep on a character that is not Hardcore.
-- ---------------------------------------------------------------------

local started = false
local function heartbeat()
  after(SELF_EVERY, function() tellOwn(); heartbeat() end)
end
local function start()
  if started or not hardcore() then return end
  started = true
  after(20 + math.random(0, 20), function() if ns.hardcore.sharing() then tellOwn() else send("X|1") end end)
  after(50 + math.random(0, 25), function() if hardcore() then ask() end end)
  heartbeat()
end

if CreateFrame then
  local frame = CreateFrame("Frame")
  for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "CHAT_MSG_ADDON", "HARDCORE_DEATHS", "CHAT_MSG_GUILD_DEATHS" }) do pcall(frame.RegisterEvent, frame, event) end
  frame:SetScript("OnEvent", function(_, event, a1, a2, a3, a4)
    local ok, err = pcall(function()
      if event == "PLAYER_ENTERING_WORLD" then
        ns.comm.register(PREFIX)
        start()
      elseif event == "CHAT_MSG_ADDON" then
        if not ns.comm.accept(a1, a2, a3, a4, PREFIX, function(author, channel) return channel == "GUILD" and ns.comm.authorized(author, "guild") end) then return end
        if not hardcore() or not inGuild() or keyOf(a4) == keyOf(me()) then return end
        gy.receive(a2, ns.normalizeName(a4))
      elseif event == "HARDCORE_DEATHS" or event == "CHAT_MSG_GUILD_DEATHS" then gy.fromGame(a1) end
    end)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "graveyard: " .. tostring(err)) end
  end)
end
