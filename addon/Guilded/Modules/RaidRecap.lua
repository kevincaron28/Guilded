-- Raid recap (NV2, 24 Dec 2026): one card with the raid night this character just played: each boss with its kill or best try, the
-- number of tries, the loot that dropped and who came.
--
--   /guilded raidrecap            the last raid night (Older / Newer on the card walk through the last 12)
--   /guilded raidrecap on|off     whether the card opens by itself once you have left the raid
--   /guilded raidrecap sample     a made-up night, to see the card
--
-- It keeps its own small record (db.raidRecap), because db.raidProgress adds wipes up over weeks: RaidProgress.lua hands every kill
-- and every wipe to M.onKill / M.onWipe, whoever the group was. Loot comes from the game's own boss loot event and from the loot the
-- officers recorded that evening. Everything stays on this PC: nothing is posted until the player presses Share or Copy, the
-- guild chat line names no player, and nobody is ever listed as absent.
local _, ns = ...
ns = ns or {}
local M = {}
ns.raidRecap = M

local KEEP_NIGHTS = 12
local KEEP_SECONDS = 60 * 86400
-- A longer break than this between two pulls in the same raid starts a new night.
local NIGHT_GAP = 4 * 3600
-- The card waits this long outside the raid: a corpse run or a trip to the vendor is not the end of the night.
local LEAVE_SECONDS = 60
local MAX_LOOT, MAX_PEOPLE = 40, 40
local MIN_QUALITY = 3 -- rare and better
local WIDTH, BOSS_ROWS, LOOT_ROWS = 380, 14, 6

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) if ns.message then ns.message(text) end end
local function active() return not ns.moduleActive or ns.moduleActive("raidrecap") end
local function secret(v) return ns.isSecret and ns.isSecret(v) or false end
local function epoch() return ns.util.serverTime() end
local function settings() return ns.getSettings and ns.getSettings() or nil end
local function plain(text, limit)
  text = tostring(text or ""):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|H.-|h(.-)|h", "%1"):gsub("|r", ""):gsub("[|%c]", "")
  return string.sub(text, 1, limit or 60)
end
local function shown(name) return ns.displayName and ns.displayName(name) or name end

-- ---------------------------------------------------------------------
-- What is kept
-- ---------------------------------------------------------------------

local function nights()
  local db = ns.getDb and ns.getDb()
  if type(db) ~= "table" then return nil end
  db.raidRecap = type(db.raidRecap) == "table" and db.raidRecap or {}
  db.raidRecap.nights = type(db.raidRecap.nights) == "table" and db.raidRecap.nights or {}
  return db.raidRecap.nights
end
local function me() return ns.playerName and ns.playerName() or "?" end

-- This character's nights, newest first.
function M.list()
  local out, mine = {}, me()
  local all = nights() or {}
  for i = #all, 1, -1 do
    if type(all[i]) == "table" and all[i].by == mine and type(all[i].bosses) == "table" then out[#out + 1] = all[i] end
  end
  return out
end

local function prune(list, at)
  for i = #list, 1, -1 do
    if type(list[i]) ~= "table" or type(list[i].lastAt) ~= "number" or at - list[i].lastAt > KEEP_SECONDS then table.remove(list, i) end
  end
  while #list > KEEP_NIGHTS do table.remove(list, 1) end
end

-- The night an event belongs to: the same raid and difficulty with no long break, else a new one.
local function nightFor(event)
  local list = nights()
  if not list then return nil end
  for i = #list, 1, -1 do
    local n = list[i]
    if type(n) == "table" and n.by == me() and n.instanceId == event.instanceId and n.difficultyId == event.difficultyId
      and math.abs(event.at - (n.lastAt or 0)) <= NIGHT_GAP then return n end
  end
  local n = { by = me(), instanceId = event.instanceId, instance = event.instance, difficultyId = event.difficultyId,
    difficulty = event.difficulty, startedAt = event.at - (event.durationSec or 0), lastAt = event.at, size = 0, guild = 0,
    bosses = {}, people = {}, loot = {} }
  list[#list + 1] = n
  prune(list, event.at)
  return n
end

local function bossFor(night, id, name)
  for _, boss in ipairs(night.bosses) do
    if boss.id == id then
      if boss.name == "" and name ~= "" then boss.name = name end
      return boss
    end
  end
  local boss = { id = id, name = name or "", wipes = 0 }
  night.bosses[#night.bosses + 1] = boss
  return boss
end

-- Everyone in the group at a pull's end joins the night's list (names the game hides are left out).
local function notePeople(night)
  local count = 0
  for _ in pairs(night.people) do count = count + 1 end
  for _, member in ipairs(ns.compat and ns.compat.groupMembers and ns.compat.groupMembers() or {}) do
    local name = member.name
    if type(name) == "string" and not secret(name) then
      name = plain(name, 40)
      if not night.people[name] and count < MAX_PEOPLE then night.people[name] = {}; count = count + 1 end
      local row = night.people[name]
      if row then
        if type(member.class) == "string" and not secret(member.class) then row.class = member.class end
        if member.inGuild == true then row.guild = true end
      end
    end
  end
end

local function note(event)
  if not active() or type(event) ~= "table" or type(event.at) ~= "number" or not event.instanceId then return nil end
  local night = nightFor(event)
  if not night then return nil end
  night.lastAt = math.max(night.lastAt, event.at)
  night.size = math.max(night.size or 0, tonumber(event.groupSize) or 0)
  night.guild = math.max(night.guild or 0, tonumber(event.guildCount) or 0)
  notePeople(night)
  return night, bossFor(night, event.encounterId, plain(event.boss, 60))
end

-- A kill row of RaidProgress.lua (rp.record).
function M.onKill(row)
  local night, boss = note(row)
  if not boss then return end
  boss.killedAt, boss.killSec = row.at, row.durationSec
  if row.first then boss.first = true end
  M.refresh()
end

-- A lost pull: { instanceId, instance, difficultyId, difficulty, encounterId, boss, at, durationSec, bestPct, groupSize, guildCount }.
function M.onWipe(event)
  local night, boss = note(event)
  if not boss then return end
  boss.wipes = (boss.wipes or 0) + 1
  local pct = tonumber(event.bestPct)
  if pct and pct >= 0 and pct <= 1 and (not boss.bestPct or pct < boss.bestPct) then boss.bestPct = pct end
  if event.durationSec and event.durationSec > (boss.longestSec or 0) then boss.longestSec = event.durationSec end
  M.refresh()
end

-- The game's own "who got what" from a boss. The boss may still be waiting for its kill row, so loot only needs the night.
function M.onLoot(link, player, quality)
  if not active() or secret(link) or secret(player) or type(link) ~= "string" or type(player) ~= "string" then return end
  local instance = ns.compat and ns.compat.instance and ns.compat.instance()
  if not instance or instance.type ~= "raid" then return end
  if not quality then pcall(function() quality = select(3, ns.util.getItemInfo(link)) end) end
  if type(quality) == "number" and quality < MIN_QUALITY then return end
  local at = epoch()
  local night = nightFor({ at = at, instanceId = instance.id, instance = plain(instance.name), difficultyId = instance.difficultyId or 0, difficulty = plain(instance.difficultyName, 30) })
  if not night or #night.loot >= MAX_LOOT then return end
  night.lastAt = math.max(night.lastAt, at)
  local item = string.match(link, "%[(.-)%]") or link
  night.loot[#night.loot + 1] = { item = plain(item, 80), to = plain(ns.normalizeName and ns.normalizeName(player) or player, 40), q = quality, at = at }
  M.refresh()
end

-- ---------------------------------------------------------------------
-- What is shown
-- ---------------------------------------------------------------------

local function clock(seconds)
  seconds = math.max(0, math.floor(tonumber(seconds) or 0))
  return string.format("%d:%02d", math.floor(seconds / 60), seconds % 60)
end
local function hours(seconds)
  local minutes = math.floor(math.max(0, seconds) / 60 + 0.5)
  if minutes < 60 then return string.format(L("%d min"), minutes) end
  return string.format(L("%d h %02d"), math.floor(minutes / 60), minutes % 60)
end
local function percent(share) return math.max(1, math.floor(share * 100 + 0.5)) end
local function bossName(boss) return boss.name ~= "" and boss.name or (L("Boss") .. " #" .. tostring(boss.id or "?")) end
local function tries(boss) return (boss.wipes or 0) + (boss.killedAt and 1 or 0) end
local function triesText(count) return count == 1 and L("1 try") or string.format(L("%d tries"), count) end
local function killsText(count) return count == 1 and L("1 boss down") or string.format(L("%d bosses down"), count) end

-- The night's loot: the game's events, then what the officers recorded that evening (the same item for the same player once).
local function lootOf(night)
  local out, seen = {}, {}
  local function add(item, to, quality, roll)
    local key = string.lower(item) .. "|" .. string.lower(to)
    if seen[key] then return end
    seen[key] = true
    out[#out + 1] = { item = item, to = to, q = quality, roll = roll }
  end
  local recorded = {}
  -- What the officers told the raid (RaidLoot.lua): every raider with the addon has these, with the winning roll.
  local shared = not night.sample and ns.raidLoot and ns.raidLoot.list(night.startedAt - 600, night.lastAt + 1800) or {}
  for i = #shared, 1, -1 do
    recorded[string.lower(shared[i].item)] = true
    add(shared[i].item, shared[i].player, nil, ns.raidLoot.rollText(shared[i]))
  end
  local db = ns.getDb and ns.getDb()
  for _, row in ipairs(db and db.loot or {}) do
    local at = type(row) == "table" and (type(row.at) == "number" and row.at or ns.util.isoEpoch(row.at)) or nil
    if at and not row.voided and at >= night.startedAt - 600 and at <= night.lastAt + 1800 and type(row.item) == "string" and type(row.player) == "string" then
      local item = plain(string.match(row.item, "%[(.-)%]") or row.item, 80)
      recorded[string.lower(item)] = true
      add(item, row.player)
    end
  end
  -- An item an officer handed out counts as theirs, not as the player's who looted it.
  for _, row in ipairs(night.loot or {}) do if not recorded[string.lower(row.item)] then add(row.item, row.to, row.q) end end
  return out
end

-- Everything the card says about one night, as plain values. A first kill is only called one when this PC knows an earlier night in
-- that raid: on the first night Guilded records, every boss would look new.
function M.view(night)
  if type(night) ~= "table" then return nil end
  local v = { title = night.instance ~= "" and night.instance or L("Raid"), at = night.startedAt, seconds = night.lastAt - night.startedAt,
    previous = M.before(night), size = night.size or 0, guild = night.guild or 0, kills = 0, tries = 0, bosses = {}, firsts = {}, loot = lootOf(night), people = {}, sample = night.sample }
  if night.difficulty and night.difficulty ~= "" then v.difficulty = night.difficulty end
  for _, boss in ipairs(night.bosses) do
    local row = { name = bossName(boss), killed = boss.killedAt ~= nil, tries = tries(boss), first = boss.first and boss.killedAt and v.previous and true or false,
      seconds = boss.killedAt and boss.killSec or nil, pct = not boss.killedAt and boss.bestPct or nil }
    v.tries = v.tries + row.tries
    if row.killed then
      v.kills = v.kills + 1
      if row.first then v.firsts[#v.firsts + 1] = row.name end
    elseif row.pct and (not v.closest or row.pct < v.closest.pct) then v.closest = row end
    v.bosses[#v.bosses + 1] = row
  end
  for name, row in pairs(night.people or {}) do v.people[#v.people + 1] = { name = name, class = row.class, guild = row.guild } end
  table.sort(v.people, function(a, b) return a.name < b.name end)
  return v
end

-- The night before in the same raid and difficulty: { kills, tries }.
function M.before(night)
  if night.sample then return night.previous end
  local best
  for _, other in ipairs(M.list()) do
    if other ~= night and other.instanceId == night.instanceId and other.difficultyId == night.difficultyId and other.lastAt < night.startedAt
      and (not best or other.lastAt > best.lastAt) then best = other end
  end
  if not best then return nil end
  local out = { kills = 0, tries = 0 }
  for _, boss in ipairs(best.bosses) do
    out.tries = out.tries + tries(boss)
    if boss.killedAt then out.kills = out.kills + 1 end
  end
  return out
end

function M.bossText(row)
  if row.killed then
    local text = row.tries == 1 and L("first try") or string.format(L("try %d"), row.tries)
    return row.seconds and (text .. ", " .. clock(row.seconds)) or text
  end
  if row.pct then return string.format(L("%d%% left"), percent(row.pct)) .. ", " .. triesText(row.tries) end
  return triesText(row.tries)
end

-- The one line worth remembering: new kills, else the closest boss, else the night before.
function M.headline(v)
  if #v.firsts == 1 then return string.format(L("First kill: %s!"), v.firsts[1]) end
  if #v.firsts > 1 then return string.format(L("First kills: %s!"), table.concat(v.firsts, ", ")) end
  if v.closest and v.closest.pct <= 0.25 then return string.format(L("So close: %s had %d%% left."), v.closest.name, percent(v.closest.pct)) end
  if v.previous and v.kills > v.previous.kills then
    local more = v.kills - v.previous.kills
    return more == 1 and L("One boss more than last time.") or string.format(L("%d bosses more than last time."), more)
  end
  if v.previous then return string.format(L("Last time: %s, %s."), killsText(v.previous.kills), triesText(v.previous.tries)) end
  return ""
end

function M.groupText(v)
  if v.size < 1 then return "" end
  if v.guild > 0 then return string.format(L("%d players, %d from the guild"), v.size, v.guild) end
  return string.format(L("%d players"), v.size)
end

-- The guild chat line: bosses and tries only, no player's name.
function M.shareText(v)
  local parts = { killsText(v.kills), triesText(v.tries), hours(v.seconds) }
  local text = string.format("%s: %s.", v.title, table.concat(parts, ", "))
  local headline = M.headline(v)
  if headline ~= "" then text = text .. " " .. headline end
  return ns.util.truncate and ns.util.truncate(text, 240) or string.sub(text, 1, 240)
end

-- The longer text for Discord or a forum.
function M.copyText(v)
  local lines = { string.format("%s - %s", v.title, ns.util.dayText(v.at)),
    string.format("%s, %s, %s", killsText(v.kills), triesText(v.tries), hours(v.seconds)) }
  local group, headline = M.groupText(v), M.headline(v)
  if group ~= "" then lines[#lines + 1] = group end
  if headline ~= "" then lines[#lines + 1] = headline end
  lines[#lines + 1] = ""
  for _, row in ipairs(v.bosses) do
    lines[#lines + 1] = string.format("%s %s - %s", row.killed and "[x]" or "[ ]", row.name, M.bossText(row))
  end
  if #v.loot > 0 then
    lines[#lines + 1] = ""
    lines[#lines + 1] = L("Loot") .. ":"
    for _, row in ipairs(v.loot) do lines[#lines + 1] = string.format("- %s: %s", row.item, shown(row.to)) .. (row.roll and row.roll ~= "" and " (" .. row.roll .. ")" or "") end
  end
  return table.concat(lines, "\n")
end

-- A made-up night for /guilded raidrecap sample and the preview pictures. Never saved.
function M.sample()
  local at = epoch() - 600
  local people = {}
  for i, class in ipairs({ "WARRIOR", "WARRIOR", "PRIEST", "PALADIN", "DRUID", "SHAMAN", "MAGE", "ROGUE", "HUNTER", "WARLOCK" }) do
    people[string.format("%s %s", L("Tester"), ({ "Ann", "Bo", "Cleo", "Dane", "Elm", "Fay", "Gus", "Hale", "Ivy", "Jo" })[i])] = { class = class, guild = i <= 8 or nil }
  end
  return { sample = true, by = me(), instanceId = 3052, instance = "Barrow Deeps", difficultyId = 0, startedAt = at - 9300, lastAt = at, size = 10, guild = 8,
    previous = { kills = 3, tries = 11 }, people = people,
    bosses = {
      { id = 3491, name = "Chillhowl", wipes = 0, killedAt = at - 8700, killSec = 312 }, { id = 3486, name = "Elder Tangleclaw", wipes = 1, killedAt = at - 7200, killSec = 268 },
      { id = 3489, name = "Khalith the Dreadspinner", wipes = 0, killedAt = at - 6100, killSec = 355 }, { id = 3483, name = "Well of Sorrow", wipes = 3, killedAt = at - 3300, killSec = 421, first = true },
      { id = 3484, name = "Amethrax", wipes = 4, bestPct = 0.07, longestSec = 402 }
    },
    loot = { { item = "Sample Sword", to = L("Tester") .. " Ann", q = 4 }, { item = "Sample Staff", to = L("Tester") .. " Gus", q = 4 }, { item = "Sample Shield", to = L("Tester") .. " Dane", q = 4 }, { item = "Sample Ring", to = L("Tester") .. " Cleo", q = 3 } } }
end

-- ---------------------------------------------------------------------
-- The card
-- ---------------------------------------------------------------------

local window
local current -- the night on the card
local waiting -- opened during a fight: shown again when it ends

local function classColor(class)
  local c = class and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
  local hex = type(c) == "table" and type(c.colorStr) == "string" and string.match(c.colorStr, "^%x%x%x%x%x%x%x%x$")
  return ns.util.textHex(hex) or "ffffffff"
end
local QUALITY = { [3] = "ff0070dd", [4] = "ffa335ee", [5] = "ffff8000" }

local function savePosition(frame)
  local st = settings()
  if not (st and frame.GetPoint) then return end
  local ok, point, relativeTo, relPoint, x, y = pcall(frame.GetPoint, frame)
  if relativeTo and relativeTo ~= UIParent then return end
  if ok and type(point) == "string" and tonumber(x) and tonumber(y) then st.raidRecapPos = { point = point, relPoint = relPoint or point, x = x, y = y } end
end
function M.restorePosition()
  if not window then return end
  local st = settings()
  local pos = st and st.raidRecapPos
  window:ClearAllPoints()
  if type(pos) == "table" and type(pos.point) == "string" and tonumber(pos.x) and tonumber(pos.y) then
    if pcall(window.SetPoint, window, pos.point, UIParent, type(pos.relPoint) == "string" and pos.relPoint or pos.point, pos.x, pos.y) then return end
    window:ClearAllPoints()
  end
  window:SetPoint("RIGHT", UIParent, "RIGHT", -110, 40)
end

local function label(font, x, width, justify)
  local text = window:CreateFontString(nil, "OVERLAY", font)
  text:SetWidth(width)
  text:SetJustifyH(justify or "LEFT")
  text.recapX = x
  return text
end
local function place(text, y)
  text:ClearAllPoints()
  text:SetPoint("TOPLEFT", window, "TOPLEFT", text.recapX, y)
end
local function oneLine(text) if text.SetWordWrap then text:SetWordWrap(false) end return text end
local function heightOf(text, fallback)
  local h = text.GetStringHeight and text:GetStringHeight()
  return type(h) == "number" and h > 0 and h or fallback or 12
end
local function button(text, onClick)
  local b = ns.skinned("button", CreateFrame("Button", nil, window, "UIPanelButtonTemplate"))
  b:SetHeight(22); b:SetText(L(text)); b:SetScript("OnClick", onClick)
  return b
end

function M.autoOpen()
  local st = settings()
  return not (st and st.raidRecapAuto == false)
end
function M.setAutoOpen(on)
  local st = settings()
  if st then st.raidRecapAuto = on and true or false end
  if window and window.auto and window.auto.SetChecked then window.auto:SetChecked(on and true or false) end
end

-- One line in guild chat, from inside the click.
function M.share()
  if not current or current.sample then say(L("This is only a sample: nothing is shared.")) return false end
  local send = (C_ChatInfo and C_ChatInfo.SendChatMessage) or SendChatMessage
  ns.guardedCall = { name = "SendChatMessage (raid recap Share)" }
  local ok, err = true, false
  if not (ns.util.chatLocked and ns.util.chatLocked()) then ok, err = pcall(send, M.shareText(M.view(current)), "GUILD") end
  ns.guardedCall = nil
  if ok and err ~= false then
    current.shared = true
    if window then window.share:SetText(L("Shared")); window.share:Disable() end
    return true
  end
  say(L("The game does not allow chat messages right now. Try again in a moment."))
  return false
end
function M.copy()
  if current and ns.showCopyText then ns.showCopyText(M.copyText(M.view(current)), L("Guilded - raid recap: copy it (Ctrl+C) into Discord or a forum")) end
end

local function step(by)
  local list = M.list()
  for i, night in ipairs(list) do
    if night == current and list[i + by] then M.show(list[i + by]); return end
  end
end

local function build()
  window = CreateFrame("Frame", "GuildedRaidRecap", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
  window:SetSize(WIDTH, 300)
  window:SetFrameStrata("MEDIUM")
  window:SetClampedToScreen(true)
  window:SetMovable(true); window:EnableMouse(true); window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing(); savePosition(self) end)
  ns.skinned("frame", window, "panel")
  if window.SetBackdrop and not rawget(window, "guildedFrameSkin") then
    window:SetBackdrop({ bgFile = "Interface\\Tooltips\\UI-Tooltip-Background", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12 })
    window:SetBackdropColor(0.035, 0.045, 0.065, 0.97)
    window:SetBackdropBorderColor(0.72, 0.54, 0.2, 1)
  end
  local inner = WIDTH - 32
  window.kicker = oneLine(label("GameFontHighlightSmall", 16, inner - 30))
  window.kicker:SetTextColor(0.65, 0.7, 0.76)
  window.title = oneLine(label("GameFontNormalLarge", 16, inner))
  window.metrics = oneLine(label("GameFontHighlight", 16, inner))
  window.headline = label("GameFontNormal", 16, inner)
  window.rows = {}
  for i = 1, BOSS_ROWS do
    local row = { icon = window:CreateTexture(nil, "ARTWORK"), name = oneLine(label("GameFontHighlight", 38, 164)), text = oneLine(label("GameFontHighlightSmall", 204, WIDTH - 220, "RIGHT")) }
    row.icon:SetSize(14, 14)
    window.rows[i] = row
  end
  window.lootTitle = label("GameFontNormal", 16, inner)
  window.loot = {}
  for i = 1, LOOT_ROWS do
    window.loot[i] = { item = oneLine(label("GameFontHighlightSmall", 16, 200)), to = oneLine(label("GameFontHighlightSmall", 220, WIDTH - 236, "RIGHT")) }
  end
  window.lootMore = label("GameFontDisableSmall", 16, inner)
  window.peopleTitle = label("GameFontNormal", 16, inner)
  window.people = label("GameFontHighlightSmall", 16, inner)
  if window.people.SetSpacing then window.people:SetSpacing(2) end
  window.close = ns.skinned("closeButton", CreateFrame("Button", nil, window, "UIPanelCloseButton"))
  window.close:SetPoint("TOPRIGHT", 0, 0)
  window.close:SetScript("OnClick", M.hide)
  window.share = button("Share in guild chat", function() M.share() end)
  window.copyButton = button("Copy", function() M.copy() end)
  -- Small arrows: the two buttons beside them are long in French and Spanish.
  local function arrow(text, hint, by)
    local b = button(text, function() step(by) end)
    b:SetWidth(24)
    b:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:AddLine(L(hint)); GameTooltip:Show()
    end)
    b:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    return b
  end
  window.older = arrow("<", "Older", 1)
  window.newer = arrow(">", "Newer", -1)
  window.share:SetPoint("BOTTOMLEFT", window, "BOTTOMLEFT", 14, 40)
  window.copyButton:SetPoint("LEFT", window.share, "RIGHT", 4, 0)
  window.newer:SetPoint("BOTTOMRIGHT", window, "BOTTOMRIGHT", -14, 13)
  window.older:SetPoint("RIGHT", window.newer, "LEFT", -4, 0)
  window.auto = ns.skinned("check", CreateFrame("CheckButton", nil, window, "UICheckButtonTemplate"))
  window.auto:SetSize(22, 22)
  window.auto:SetPoint("BOTTOMLEFT", window, "BOTTOMLEFT", 12, 13)
  window.auto:SetScript("OnClick", function(self) M.setAutoOpen(self:GetChecked() and true or false) end)
  window.autoText = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.autoText:SetPoint("LEFT", window.auto, "RIGHT", 2, 0)
  window.autoText:SetText(L("Open this card by itself after a raid"))
end

local function draw(night)
  local v = M.view(night)
  local list = M.list()
  local index = 0
  for i, other in ipairs(list) do if other == night then index = i end end
  window.kicker:SetText((v.sample and (L("Sample") .. " - ") or "") .. L("Raid recap") .. "  " .. ns.util.dayText(v.at))
  place(window.kicker, -16)
  window.title:SetText(v.title .. (v.difficulty and ("  |cffb0b8c4" .. v.difficulty .. "|r") or ""))
  place(window.title, -32)
  window.metrics:SetText((v.kills > 0 and "|cff66d98f" or "|cffffffff") .. killsText(v.kills) .. "|r   " .. triesText(v.tries) .. "   " .. hours(v.seconds))
  place(window.metrics, -54)
  local y = -72
  local headline = M.headline(v)
  window.headline:SetText(headline)
  if headline ~= "" then place(window.headline, y); y = y - heightOf(window.headline) - 4; window.headline:Show() else window.headline:Hide() end
  y = y - 8
  for i, row in ipairs(window.rows) do
    local boss = v.bosses[i]
    if boss then
      row.icon:SetTexture(boss.killed and "Interface\\RaidFrame\\ReadyCheck-Ready" or "Interface\\RaidFrame\\ReadyCheck-NotReady")
      row.icon:ClearAllPoints(); row.icon:SetPoint("TOPLEFT", window, "TOPLEFT", 16, y + 1)
      row.name:SetText(boss.name); row.text:SetText((boss.killed and "|cffb0b8c4" or "|cffffcc33") .. M.bossText(boss) .. "|r")
      place(row.name, y); place(row.text, y - 1)
      row.icon:Show(); row.name:Show(); row.text:Show()
      y = y - 18
    else row.icon:Hide(); row.name:Hide(); row.text:Hide() end
  end
  local loot = #v.loot
  if loot > 0 then y = y - 8; window.lootTitle:SetText(string.format("%s (%d)", L("Loot"), loot)); place(window.lootTitle, y); window.lootTitle:Show(); y = y - 17
  else window.lootTitle:Hide() end
  for i, row in ipairs(window.loot) do
    local drop = v.loot[i]
    if drop then
      row.item:SetText("|c" .. (QUALITY[drop.q or 4] or QUALITY[4]) .. drop.item .. "|r"); row.to:SetText(plain(shown(drop.to), 40) .. (drop.roll and string.match(drop.roll, "^%d+") and "  |cffb0b8c4" .. string.match(drop.roll, "^%d+") .. "|r" or ""))
      place(row.item, y); place(row.to, y); row.item:Show(); row.to:Show()
      y = y - 15
    else row.item:Hide(); row.to:Hide() end
  end
  if loot > LOOT_ROWS then
    window.lootMore:SetText(string.format(L("and %d more: Copy lists them all."), loot - LOOT_ROWS)); place(window.lootMore, y); window.lootMore:Show(); y = y - 15
  else window.lootMore:Hide() end
  local group = M.groupText(v)
  if group ~= "" and #v.people > 0 then
    y = y - 8
    window.peopleTitle:SetText(group); place(window.peopleTitle, y); window.peopleTitle:Show()
    y = y - 17
    local names = {} -- a first and last name stay on one line (no-break space)
    for _, person in ipairs(v.people) do names[#names + 1] = "|c" .. classColor(person.class) .. (string.gsub(plain(shown(person.name), 40), " ", "\194\160")) .. "|r" end
    window.people:SetText(table.concat(names, ", ")); place(window.people, y); window.people:Show()
    y = y - heightOf(window.people)
  else window.peopleTitle:Hide(); window.people:Hide() end
  window:SetHeight(math.floor(-y + 78))
  window.share:SetText(L(night.shared and "Shared" or "Share in guild chat"))
  if night.shared then window.share:Disable() else window.share:Enable() end
  if not IsInGuild or IsInGuild() then window.share:Show() else window.share:Hide() end
  ns.util.fitButton(window.share, 130); ns.util.fitButton(window.copyButton, 60, 20)
  if #list > 1 and index > 0 then
    window.older:Show(); window.newer:Show()
    if index < #list then window.older:Enable() else window.older:Disable() end
    if index > 1 then window.newer:Enable() else window.newer:Disable() end
  else window.older:Hide(); window.newer:Hide() end
  window.auto:SetChecked(M.autoOpen())
end

function M.show(night)
  if not active() then say(L("The raid recap is turned off.")) return false end
  night = night or M.list()[1]
  if not night then say(L("No raid night recorded yet. Guilded keeps one from the first boss pull.")) return false end
  current = night
  if ns.util.inCombat() then waiting = true; return false end
  waiting = nil
  if not UIParent or not CreateFrame then return false end
  if not window then build() end
  night.seenAt = night.lastAt
  draw(night)
  M.restorePosition()
  if ns.util.keepApart then ns.util.keepApart(window, _G.GuildedRunResults) end
  window:Show()
  return true
end
function M.hide() waiting = nil; if window then window:Hide() end end
function M.isShown() return window ~= nil and window:IsShown() == true end
-- A kill, wipe or drop while the card is open.
function M.refresh()
  if current and window and window:IsShown() and not ns.util.inCombat() then draw(current) end
end

-- ---------------------------------------------------------------------
-- Opening by itself: once the player has been out of the raid for a minute, alive and out of combat
-- ---------------------------------------------------------------------

local outsideSince
-- Worth a card: something died, or the group tried at least three times.
local function worth(night)
  local total = 0
  for _, boss in ipairs(night.bosses) do
    if boss.killedAt then return true end
    total = total + tries(boss)
  end
  return total >= 3
end
function M.check()
  if not active() or not M.autoOpen() then return false end
  local instance = ns.compat and ns.compat.instance and ns.compat.instance()
  local dead = type(UnitIsDeadOrGhost) == "function" and UnitIsDeadOrGhost("player")
  if (instance and instance.type and instance.type ~= "none") or secret(dead) or dead == true or ns.util.inCombat() then outsideSince = nil; return false end
  local night = M.list()[1]
  local at = epoch()
  if not night or night.seenAt == night.lastAt or at - night.lastAt > NIGHT_GAP or not worth(night) then return false end
  outsideSince = outsideSince or at
  if at - outsideSince < LEAVE_SECONDS then return false end
  outsideSince = nil
  return M.show(night)
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["raidrecap"] = function(args)
  local what = string.lower(args and args[1] or "")
  if what == "on" or what == "off" then
    M.setAutoOpen(what == "on")
    say(what == "on" and L("The raid recap opens by itself after a raid.") or L("The raid recap no longer opens by itself. /guilded raidrecap shows it."))
  elseif what == "sample" then M.show(M.sample())
  else M.show() end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded raidrecap - your last raid night: bosses, tries, loot, who came; on|off - whether it opens by itself after a raid; sample - see an example")

local frame = CreateFrame("Frame")
if ns.compat and ns.compat.registerEvent then
  ns.compat.registerEvent(frame, "ENCOUNTER_LOOT_RECEIVED", true)
  ns.compat.registerEvent(frame, "PLAYER_REGEN_ENABLED", true)
  ns.compat.registerEvent(frame, "PLAYER_REGEN_DISABLED", true)
end
frame:SetScript("OnEvent", function(_, event, ...)
  if event == "ENCOUNTER_LOOT_RECEIVED" then
    local _, _, link, _, player = ...
    local ok, err = pcall(M.onLoot, link, player)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded raidrecap: " .. tostring(err)) end
  elseif event == "PLAYER_REGEN_DISABLED" then
    if window and window:IsShown() then waiting = true; window:Hide() end
  elseif event == "PLAYER_REGEN_ENABLED" then
    -- Names the game hid during the fight can be read now.
    local instance = ns.compat.instance and ns.compat.instance()
    local night = active() and instance and instance.type == "raid" and M.list()[1]
    if night and night.instanceId == instance.id and epoch() - night.lastAt < 300 then pcall(notePeople, night) end
    if waiting and current then M.show(current) end
  end
end)
if C_Timer and C_Timer.NewTicker then
  C_Timer.NewTicker(10, function()
    local ok, err = pcall(M.check)
    if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "Guilded raidrecap: " .. tostring(err)) end
  end)
end
