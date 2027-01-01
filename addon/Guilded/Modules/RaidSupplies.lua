-- Raid supplies (NV1, 24 Dec 2026): one list for the next planned raid of the flasks and food its signed-up raiders need, with today's
-- price, what the guild bank holds, who can craft it, and who brings some. Every member sees it and can say "I'll bring N".
--
--   /guilded supplies                 opens the window (also from the raid on the Raid sign-up page)
--
-- One source of truth: the bot's offers, one per raid, member and item.
--   * Discord -> game: the companion writes GuildedRaidSupplies next to the standings: { id, title, at, updatedAt, raiders, pricesAt,
--     house, items = { { id, kind = "flask"|"food", name, need, price, last, bank, mine, offered, others = { { name, count }, ... },
--     crafters = { ... } }, ... } }.
--   * Game -> Discord: - and + save db.supplyAnswers["raidId:itemId"] = { qty, at, name }; the companion uploads it. The latest change
--     wins on both sides, as for raid answers: a click newer than the list is laid over it until the list is newer.
-- It says how many are needed, never who lacks what. Nothing is bought, traded, whispered or taken from the bank.
local _, ns = ...
ns = ns or {}
local M = {}
ns.raidSupplies = M

local DOT = " \194\183 "
local KEEP_ANSWERS = 9 * 86400
-- After the list is this much newer than a click, the list is the truth.
local GRACE = 120
-- The raid stays listed this long after its start.
local RAID_GRACE = 4 * 3600
local MAX_OFFER = 200
local STEP = { flask = 1, food = 5 }
local MAX_ROWS = 9
local WIDTH, ROW = 500, 58

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) if ns.message then ns.message(text) end end
local function active() return not ns.moduleActive or ns.moduleActive("raidsupplies") end
local function db() return ns.getDb and ns.getDb() or nil end
local function epoch() return ns.util.serverTime() end
local function me()
  local name = ns.playerName and ns.playerName() or nil
  return name and ns.normalizeName and ns.normalizeName(name) or name
end
local function answerKey(raidId, itemId) return raidId .. ":" .. string.format("%d", itemId) end
-- Reads never create the saved table (an empty one would be uploaded for nothing).
local function answerFor(raidId, itemId)
  local d = db()
  local answer = d and d.supplyAnswers and d.supplyAnswers[answerKey(raidId, itemId)]
  return type(answer) == "table" and tonumber(answer.qty) and answer or nil
end

-- What the guild bank held, by item id, from the newest snapshot this PC has (Modules/GuildBank.lua); nil when there is none.
local function bankCounts()
  local rows, snapshot
  if ns.guildBank and ns.guildBank.rows then
    local ok, a, b = pcall(ns.guildBank.rows)
    if ok then rows, snapshot = a, b end
  end
  if not snapshot then return nil end
  local out = {}
  for _, row in ipairs(rows or {}) do
    if row.id then out[row.id] = (out[row.id] or 0) + (tonumber(row.count) or 0) end
  end
  return out
end

-- The list with this player's own newer clicks laid over it, or nil when there is no raid to prepare.
function M.view()
  local data = rawget(_G, "GuildedRaidSupplies")
  if not active() or type(data) ~= "table" or type(data.id) ~= "string" or type(data.items) ~= "table" then return nil end
  local at = ns.util.isoEpoch(data.at)
  if at and epoch() > at + RAID_GRACE then return nil end
  local stamp = ns.util.isoEpoch(data.updatedAt) or 0
  local bank = bankCounts()
  local view = { id = data.id, title = tostring(data.title or ""), at = at, raiders = tonumber(data.raiders) or 0, pricesAt = tonumber(data.pricesAt) or 0,
    house = tostring(data.house or ""), items = {}, pending = false }
  for _, raw in ipairs(data.items) do
    local id = type(raw) == "table" and tonumber(raw.id)
    if id and #view.items < MAX_ROWS then
      local item = { id = id, kind = raw.kind == "food" and "food" or "flask", need = tonumber(raw.need) or 0, price = tonumber(raw.price) or 0, last = tonumber(raw.last) or 0,
        mine = tonumber(raw.mine) or 0, others = {}, crafters = type(raw.crafters) == "table" and raw.crafters or {}, bank = bank and (bank[id] or 0) or tonumber(raw.bank) }
      local known = ns.util.getItemInfo(id)
      item.name = type(known) == "string" and known ~= "" and known or tostring(raw.name or "")
      item.offered = math.max(tonumber(raw.offered) or 0, item.mine) - item.mine
      for _, row in ipairs(type(raw.others) == "table" and raw.others or {}) do
        if type(row) == "table" and type(row[1]) == "string" then item.others[#item.others + 1] = { name = row[1], count = tonumber(row[2]) or 0 } end
      end
      local answer = answerFor(data.id, id)
      if answer and not ns.util.listKnowsClick(answer, stamp, GRACE) then
        if answer.qty ~= item.mine then item.pending = true; view.pending = true end
        item.mine = answer.qty
      end
      item.offered = item.offered + item.mine
      item.left = math.max(0, item.need - item.offered)
      view.items[#view.items + 1] = item
    end
  end
  return #view.items > 0 and view or nil
end

-- Saves "I'll bring N" for the companion. Returns the number saved, or nil when nothing could be.
function M.offer(raidId, itemId, count)
  local d, name = db(), me()
  if not active() or not d or not name or type(raidId) ~= "string" or not tonumber(itemId) then return nil end
  count = math.max(0, math.min(MAX_OFFER, math.floor(tonumber(count) or 0)))
  d.supplyAnswers = type(d.supplyAnswers) == "table" and d.supplyAnswers or {}
  d.supplyAnswers[answerKey(raidId, itemId)] = { qty = count, at = epoch(), name = name }
  ns.util.noteClick(d.supplyAnswers[answerKey(raidId, itemId)])
  M.refresh()
  return count
end

function M.prune()
  local d = db()
  local list = d and d.supplyAnswers
  if type(list) ~= "table" then return end
  for key, answer in pairs(list) do
    if type(answer) ~= "table" or (tonumber(answer.at) or 0) < epoch() - KEEP_ANSWERS then list[key] = nil end
  end
  if not next(list) then d.supplyAnswers = nil end
end

-- "Raid supplies: 3 of 10 flasks, 20 of 50 food" for the sign-up page; nil when the raid is another one.
function M.lineFor(raidId)
  local view = M.view()
  if not view or view.id ~= raidId then return nil end
  local have, need = { flask = 0, food = 0 }, { flask = 0, food = 0 }
  for _, item in ipairs(view.items) do
    have[item.kind] = have[item.kind] + math.min(item.offered, item.need)
    need[item.kind] = need[item.kind] + item.need
  end
  return string.format(L("Flasks %d/%d, food %d/%d promised"), have.flask, need.flask, have.food, need.food)
end

function M.factsText(item, view)
  local parts = {}
  if ns.raidCheck and ns.raidCheck.priceText then
    local text, buyable = ns.raidCheck.priceText(item, view)
    parts[#parts + 1] = buyable and ("|cffffd700" .. string.format(L("%s each"), text) .. "|r") or text
  end
  if item.bank and item.bank > 0 then parts[#parts + 1] = string.format(L("guild bank: %d"), item.bank) end
  if #item.crafters > 0 then parts[#parts + 1] = string.format(L("Crafters: %s"), table.concat(item.crafters, ", ", 1, math.min(3, #item.crafters))) end
  return table.concat(parts, DOT)
end

function M.peopleText(item)
  local parts = {}
  if item.mine > 0 then parts[#parts + 1] = L("you") .. " x" .. item.mine end
  for _, row in ipairs(item.others) do parts[#parts + 1] = (ns.displayName and ns.displayName(row.name) or row.name) .. " x" .. row.count end
  if #parts == 0 then return L("Nobody brings any yet") end
  return string.format(L("Bringing it: %s"), table.concat(parts, ", "))
end

-- What the rest would cost at today's lowest price, after what the bank holds; nil when nothing is left or a price is missing.
function M.cost(view)
  local total = 0
  for _, item in ipairs(view.items) do
    local buy = math.max(0, item.left - (item.bank or 0))
    if buy > 0 then
      if item.price <= 0 then return nil end
      total = total + buy * item.price
    end
  end
  return total > 0 and total or nil
end

-- ---------------------------------------------------------------------
-- The window
-- ---------------------------------------------------------------------

local window

local function buildRow(index)
  local row = CreateFrame("Frame", nil, window)
  row:SetSize(WIDTH - 40, ROW - 4)
  row:SetPoint("TOPLEFT", window, "TOPLEFT", 20, -84 - (index - 1) * ROW)
  row.icon = row:CreateTexture(nil, "ARTWORK")
  row.icon:SetSize(34, 34); row.icon:SetPoint("TOPLEFT", row, "TOPLEFT", 0, -2)
  local function text(font, x, y, width, justify)
    local label = row:CreateFontString(nil, "OVERLAY", font)
    label:SetPoint("TOPLEFT", row, "TOPLEFT", x, y); label:SetWidth(width); label:SetJustifyH(justify or "LEFT")
    if label.SetWordWrap then label:SetWordWrap(false) end
    return label
  end
  row.name = text("GameFontNormal", 44, 0, 236)
  row.count = text("GameFontHighlight", 280, 0, 70, "RIGHT")
  row.facts = text("GameFontHighlightSmall", 44, -17, WIDTH - 84)
  row.people = text("GameFontDisableSmall", 44, -32, WIDTH - 84)
  local function button(label, x, by)
    local b = ns.skinned("button", CreateFrame("Button", nil, row, "UIPanelButtonTemplate"))
    b:SetSize(26, 20); b:SetPoint("TOPLEFT", row, "TOPLEFT", x, 2); b:SetText(label)
    b:SetScript("OnClick", function()
      if row.item then M.offer(row.raidId, row.item.id, row.item.mine + by * STEP[row.item.kind]) end
    end)
    return b
  end
  row.less = button("-", WIDTH - 130, -1)
  row.mine = text("GameFontHighlight", WIDTH - 104, 0, 34, "CENTER")
  row.more = button("+", WIDTH - 66, 1)
  return row
end

local function build()
  window = CreateFrame("Frame", "GuildedRaidSuppliesWindow", UIParent, "BasicFrameTemplateWithInset")
  ns.skinned("frame", window, "dialog", { strip = true })
  window:SetSize(WIDTH, 300); window:SetPoint("CENTER")
  window:SetMovable(true); window:EnableMouse(true); window:SetClampedToScreen(true)
  if window.SetFrameStrata then window:SetFrameStrata("DIALOG") end
  if window.SetToplevel then window:SetToplevel(true) end
  window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
  if window.TitleText then window.TitleText:SetText(L("Raid supplies")) end
  if UISpecialFrames then table.insert(UISpecialFrames, "GuildedRaidSuppliesWindow") end
  local function text(font, y, width)
    local label = window:CreateFontString(nil, "OVERLAY", font)
    label:SetWidth(width or WIDTH - 40); label:SetJustifyH("LEFT")
    if y then label:SetPoint("TOPLEFT", window, "TOPLEFT", 20, y) end
    return label
  end
  window.raid = text("GameFontNormalLarge", -34)
  if window.raid.SetWordWrap then window.raid:SetWordWrap(false) end
  window.intro = text("GameFontHighlightSmall", -56, WIDTH - 170)
  window.bring = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.bring:SetPoint("TOPRIGHT", window, "TOPRIGHT", -20, -62); window.bring:SetWidth(120); window.bring:SetJustifyH("RIGHT")
  window.bring:SetText(L("I'll bring"))
  window.cost = text("GameFontNormal")
  window.note = text("GameFontDisableSmall")
  window.rows = {}
end

local function draw(view)
  window.raid:SetText(view.title .. DOT .. (view.at and ns.util.dayText(view.at) or "?"))
  window.intro:SetText(string.format(L("What %d signed-up raiders need for the night."), view.raiders))
  for i = 1, math.max(#window.rows, #view.items) do
    local item = view.items[i]
    local row = window.rows[i]
    if item and not row then row = buildRow(i); window.rows[i] = row end
    row.item, row.raidId = item, view.id
    if item then
      row.icon:SetTexture(ns.raidCheck and ns.raidCheck.itemIcon and ns.raidCheck.itemIcon(item.id, item.kind) or "Interface\\Icons\\INV_Misc_QuestionMark")
      row.name:SetText(item.name)
      row.count:SetText((item.left == 0 and "|cff66d98f" or "|cffffcc33") .. item.offered .. " / " .. item.need .. "|r")
      row.facts:SetText(M.factsText(item, view))
      row.people:SetText(M.peopleText(item))
      row.mine:SetText(tostring(item.mine))
      if item.mine > 0 then row.less:Enable() else row.less:Disable() end
      if item.mine < MAX_OFFER then row.more:Enable() else row.more:Disable() end
      row:Show()
    else row:Hide() end
  end
  local y = -84 - #view.items * ROW - 2
  local cost, left = M.cost(view), false
  for _, item in ipairs(view.items) do if item.left > 0 then left = true end end
  window.cost:SetText(not left and L("Everything is covered.") or cost and ns.raidCheck and string.format(L("Buying the rest: about %s."), ns.raidCheck.coins(cost)) or "")
  window.cost:ClearAllPoints(); window.cost:SetPoint("TOPLEFT", window, "TOPLEFT", 20, y)
  if not left or cost then y = y - 20 end
  local lines = {}
  if view.pricesAt > 0 then lines[1] = string.format(L("Lowest auction house prices from GoldCandle (%s), %s."), view.house, ns.util.whenText(view.pricesAt) or "?") end
  lines[#lines + 1] = view.pending and L("Your change reaches Discord with the next companion upload.") or L("A promise between guildmates: nothing is bought or traded for you.")
  window.note:SetText(table.concat(lines, "\n"))
  window.note:ClearAllPoints(); window.note:SetPoint("TOPLEFT", window, "TOPLEFT", 20, y)
  local height = window.note.GetStringHeight and window.note:GetStringHeight()
  window:SetHeight(math.floor(-y + (type(height) == "number" and height > 0 and height or 24) + 20))
end

local function emptyText()
  if not active() then return L("Raid supplies are turned off.") end
  return L("No supplies list yet: it needs a planned raid with sign-ups in the next 7 days, and the companion to bring it.")
end

function M.open()
  local view = M.view()
  if not view then say(emptyText()) return false end
  local function show()
    if not window then build() end
    draw(view)
    window:Show()
    if ns.util.placeBeside then ns.util.placeBeside(window) end
  end
  if ns.util.afterCombat then ns.util.afterCombat("raidSupplies.open", show) else show() end
  return true
end
function M.isShown() return window ~= nil and window:IsShown() == true end

function M.refresh()
  if window and window:IsShown() then
    local view = M.view()
    if view then draw(view) else window:Hide() end
  end
  if ns.raidSignup and ns.raidSignup.refreshView then pcall(ns.raidSignup.refreshView) end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["supplies"] = function() M.open() end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded supplies - the next raid's flasks and food: how many are needed, prices, crafters, and what you bring")

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function() pcall(M.prune) end)
