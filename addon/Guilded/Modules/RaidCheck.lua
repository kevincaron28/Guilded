-- Raid night check in game (AN1, 24 Dec 2026): who of the next raid's signed-up raiders has no flask or food, the flask and food
-- that fit their role, today's lowest auction house price and up to three guild crafters who can make it.
--
--   /guilded raidcheck      the same list in chat (officers)
--
-- It sits at the bottom of the officers' Raid page. Two sources, laid over each other:
--   * The companion writes GuildedRaidCheck beside the standings (officers only): the next raid, its signed-up players with their
--     picks and what the bot knows of the last scans, and each item's price and crafters. The bot works it out exactly as the raid
--     night shopping list on Discord (services/raid-shopping-list.ts):
--     { id, title, at, pricesAt, house, players = { { name, "T"|"H"|"D", CLASS, flask id, food id, scan time, "F"|"D"|"FD"|"" }, ... },
--       items = { [id] = { kind = "flask"|"food", name, price, last, crafters = { ... } } } }
--   * This PC's own last /guilded consumes scan (db.consumeScan). For each raider the newer of the two counts.
-- Three answers, as in the scan itself: has it, lacks it, or not scanned. Nobody is listed as missing something unless a scan of
-- the last three hours saw them without it. Read only: nothing is bought, whispered or posted.
local _, ns = ...
ns = ns or {}
local M = {}
ns.raidCheck = M

local DOT = " \194\183 "
local SCAN_MAX_AGE = 3 * 3600
-- The raid stays on the page this long after its start; an older file says nothing about tonight.
local RAID_GRACE = 4 * 3600
local KIND_ICON = { flask = "Interface\\Icons\\INV_Potion_62", food = "Interface\\Icons\\INV_Misc_Food_15" }

local function L(text) return ns.L and ns.L(text) or text end
local function say(text) if ns.message then ns.message(text) end end
local function active() return not ns.moduleActive or ns.moduleActive("consumables") end
local function epoch() return ns.util.serverTime() end
local function keyOf(name) return ns.normalizeName and ns.normalizeName(name) or name end

-- Copper as "12g 50s"; copper coins only below one gold.
function M.coins(copper)
  copper = math.floor(tonumber(copper) or 0)
  local gold, silver, rest = math.floor(copper / 10000), math.floor(copper % 10000 / 100), copper % 100
  local parts = {}
  if gold > 0 then parts[#parts + 1] = gold .. "g" end
  if silver > 0 then parts[#parts + 1] = silver .. "s" end
  if gold == 0 and (rest > 0 or silver == 0) then parts[#parts + 1] = rest .. "c" end
  return table.concat(parts, " ")
end

-- This PC's last scan by character key, when it is from the last three hours: { [key] = { noFlask, noFood } }, scan time.
local function localScan()
  local db = ns.getDb and ns.getDb()
  local scan = db and db.consumeScan
  local at = type(scan) == "table" and ns.util.isoEpoch(scan.at) or nil
  if not at or epoch() - at > SCAN_MAX_AGE then return {}, nil end
  local byKey = {}
  for _, player in ipairs(scan.players or {}) do
    local key = keyOf(player.character)
    local missing = key and type(scan.missing) == "table" and scan.missing[key] or {}
    local hasFlask = player.flask ~= nil or #(player.elixirs or {}) > 0
    -- A buff list the game partly hid proves only what is there: that raider counts as scanned when something is surely missing
    -- or both are surely up, and stays "not scanned" otherwise.
    if key and (missing.flask or missing.food or (hasFlask and player.food ~= nil)) then
      byKey[key] = { noFlask = missing.flask == true, noFood = missing.food == true }
    end
  end
  return byKey, at
end

-- The item's name in the game's language once the client knows it, else the English name the bot sent.
local function itemName(id, item)
  local name = type(id) == "number" and ns.util.getItemInfo(id) or nil
  if type(name) == "string" and name ~= "" then return name end
  if item and item.name and item.name ~= "" then return item.name end
  return id == "food" and L("Food") or L("Flask or elixir")
end

local function itemIcon(id, kind)
  local icon
  if type(id) == "number" then
    if C_Item and C_Item.GetItemIconByID then icon = select(2, pcall(C_Item.GetItemIconByID, id)) end
    if not icon and GetItemIcon then icon = select(2, pcall(GetItemIcon, id)) end
  end
  return (type(icon) == "number" or type(icon) == "string") and icon or KIND_ICON[kind]
end

M.itemIcon = itemIcon

-- What the page shows, or nil when no raid is known:
-- { title, at, total, checked, ready, missing, unchecked = { names }, scanAt, pricesAt, house,
--   items = { { id, kind, name, price, last, crafters, raiders = { names } }, ... } }
function M.view()
  local data = GuildedRaidCheck
  local at = type(data) == "table" and ns.util.isoEpoch(data.at) or nil
  local now = epoch()
  if not at or now - at > RAID_GRACE then return nil end
  local view = { title = tostring(data.title or ""), at = at, total = 0, checked = 0, ready = 0, missing = 0, unchecked = {}, items = {},
    pricesAt = tonumber(data.pricesAt) or 0, house = tostring(data.house or "") }
  local mine, mineAt = localScan()
  local byItem = {}
  local function need(id, kind, name)
    local key = id > 0 and id or kind
    local entry = byItem[key]
    if not entry then
      local item = id > 0 and type(data.items) == "table" and data.items[id] or nil
      entry = { id = key, kind = kind, name = itemName(key, item), price = item and tonumber(item.price) or 0, last = item and tonumber(item.last) or 0,
        crafters = item and item.crafters or {}, raiders = {} }
      byItem[key] = entry
      view.items[#view.items + 1] = entry
    end
    entry.raiders[#entry.raiders + 1] = name
  end
  for _, raw in ipairs(type(data.players) == "table" and data.players or {}) do
    if type(raw) == "table" and type(raw[1]) == "string" then
      local name, seenAt = raw[1], tonumber(raw[6]) or 0
      local own = mine[keyOf(name) or ""]
      local noFlask, noFood, known
      if own and mineAt >= seenAt then
        noFlask, noFood, known, seenAt = own.noFlask, own.noFood, true, mineAt
      elseif seenAt > 0 and now - seenAt <= SCAN_MAX_AGE then
        local flags = tostring(raw[7] or "")
        noFlask, noFood, known = flags:find("F", 1, true) ~= nil, flags:find("D", 1, true) ~= nil, true
      end
      view.total = view.total + 1
      if not known then view.unchecked[#view.unchecked + 1] = name
      else
        view.checked = view.checked + 1
        if not view.scanAt or seenAt > view.scanAt then view.scanAt = seenAt end
        if noFlask or noFood then view.missing = view.missing + 1 else view.ready = view.ready + 1 end
        if noFlask then need(tonumber(raw[4]) or 0, "flask", name) end
        if noFood then need(tonumber(raw[5]) or 0, "food", name) end
      end
    end
  end
  table.sort(view.items, function(a, b)
    if a.kind ~= b.kind then return a.kind == "flask" end
    if #a.raiders ~= #b.raiders then return #a.raiders > #b.raiders end
    return a.name < b.name
  end)
  return view
end

-- "Amy, Bob, Cy +2"
function M.names(list, max)
  local shown = {}
  for i = 1, math.min(max or #list, #list) do shown[i] = list[i] end
  local text = table.concat(shown, ", ")
  if #list > #shown then text = text .. " +" .. (#list - #shown) end
  return text
end

-- text, whether it is a price someone can pay now.
function M.priceText(item, view)
  if type(item.id) ~= "number" then return "", false end
  if item.price > 0 then return M.coins(item.price), true end
  if view.pricesAt <= 0 then return L("no price"), false end
  if item.last > 0 then return string.format(L("none listed, last %s"), M.coins(item.last)), false end
  return L("none listed"), false
end

function M.crafterText(item)
  if type(item.id) ~= "number" then return "" end
  if #item.crafters == 0 then return L("No guild crafter recorded") end
  return string.format(L("Crafters: %s"), M.names(item.crafters, 3))
end

function M.headline(view)
  return view.title .. DOT .. (type(view.at) == "number" and ns.util.dayText(view.at) or ns.util.whenText(view.at) or "?")
end

function M.summary(view)
  if view.total == 0 then return L("Nobody has signed up yet.") end
  if view.checked == 0 then return string.format(L("%d signed up, nobody scanned in the last 3 hours."), view.total) end
  local text = string.format(L("%d signed up, %d scanned (%s): %d ready, %d missing a flask or food."), view.total, view.checked,
    ns.util.whenText(view.scanAt) or "?", view.ready, view.missing)
  if view.missing == 0 and view.checked == view.total then text = L("Everyone signed up has a flask and food.") end
  return text
end

local function priceNote(view)
  if view.pricesAt <= 0 then return L("No recent auction house prices.") end
  return string.format(L("Lowest auction house prices from GoldCandle (%s), %s."), view.house, ns.util.whenText(view.pricesAt) or "?")
end

local function emptyText()
  if not active() then return L("The consumable scan is turned off, so there is no raid night check.") end
  return L("No raid in the next 7 days, or the companion has not brought it yet (it arrives with the standings, then /reload).")
end

-- ---------------------------------------------------------------------
-- The bottom of the Raid page (Minimap.lua passes its widget helpers)
-- ---------------------------------------------------------------------

local ROW_HEIGHT = 50
local PRICE_WIDTH = 220
local MAX_ROWS = 12
local section

local function textHeight(label)
  local height = label.GetStringHeight and label:GetStringHeight()
  return type(height) == "number" and height > 0 and height or 12
end

local function buildRow(page, ui)
  local row = CreateFrame("Frame", nil, page)
  row:SetWidth(ui.width); row:SetHeight(ROW_HEIGHT - 4)
  if row.EnableMouse then row:EnableMouse(true) end
  row.icon = row:CreateTexture(nil, "ARTWORK")
  row.icon:SetWidth(32); row.icon:SetHeight(32)
  row.icon:SetPoint("TOPLEFT", row, "TOPLEFT", 2, -2)
  row.name = ui.at(ui.newLabel(row, "", "GameFontNormal"), row, 42, 0)
  row.name:SetWidth(ui.width - 42 - PRICE_WIDTH - 4)
  row.price = ui.newLabel(row, "", "GameFontHighlight")
  row.price:SetWidth(PRICE_WIDTH)
  row.price:SetPoint("TOPRIGHT", row, "TOPRIGHT", 0, 0)
  row.price:SetJustifyH("RIGHT")
  row.raiders = ui.at(ui.newLabel(row, "", "GameFontHighlightSmall"), row, 42, -16)
  row.crafters = ui.at(ui.newLabel(row, "", "GameFontDisableSmall"), row, 42, -30)
  for _, label in ipairs({ row.name, row.price, row.raiders, row.crafters }) do
    if label.SetWordWrap then label:SetWordWrap(false) end
  end
  row.raiders:SetWidth(ui.width - 42); row.crafters:SetWidth(ui.width - 42)
  -- The item's name, then everyone who needs it (a long list is cut on the row). Text only: Guilded never fills the
  -- game's tooltip from an item link (taint, see tests/addon-no-global-taint.test.ts).
  row:SetScript("OnEnter", function(self)
    local item = self.item
    if not (item and GameTooltip) then return end
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine(item.name)
    GameTooltip:AddLine(string.format(L("Missing it: %s"), M.names(item.raiders)), 1, 1, 1, true)
    GameTooltip:Show()
  end)
  row:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  return row
end

-- Builds the section from `top` (a negative y) down. `ui` = { newLabel, newButton, at, tip, run, relayout, width }.
function M.buildSection(page, ui, top)
  section = { page = page, ui = ui, top = top, rows = {} }
  local s = section
  s.rule = ns.skin and ns.skin.divider and ns.skin.divider(page) or nil
  if s.rule then
    s.rule:SetPoint("TOPLEFT", page, "TOPLEFT", 0, top)
    s.rule:SetPoint("TOPRIGHT", page, "TOPLEFT", ui.width, top)
  end
  s.title = ui.at(ui.newLabel(page, "Raid night check", "GameFontNormalLarge"), page, 0, top - 20)
  s.scan = ui.tip(ui.at(ui.newButton(page, "Scan group", 130, function() ui.run("consumes") end), page, ui.width - 130, top - 18),
    "Looks at the buffs of everyone in your group (the same as /guilded consumes). It only reads: nothing is bought, whispered or posted.")
  s.headline = ui.at(ui.newLabel(page, "", "GameFontHighlight"), page, 0, top - 44)
  s.summary = ui.at(ui.newLabel(page, "", "GameFontHighlightSmall"), page, 0, top - 62)
  s.unchecked = ui.newLabel(page, "", "GameFontDisableSmall")
  s.note = ui.newLabel(page, "", "GameFontDisableSmall")
  for _, label in ipairs({ s.headline, s.summary, s.unchecked, s.note }) do label:SetWidth(ui.width) end
  M.refresh()
end

-- How far down the section reaches (the Raid page scrolls to it).
function M.bottom() return section and section.bottom or nil end

local waitingForNames = false

function M.refresh()
  local s = section
  if not s then return end
  local ui = s.ui
  local view = active() and M.view() or nil
  s.headline:SetText(view and M.headline(view) or "")
  s.summary:SetText(view and M.summary(view) or emptyText())
  if active() then s.scan:Show() else s.scan:Hide() end
  local y = (view and s.top - 62 or s.top - 44)
  ui.at(s.summary, s.page, 0, y)
  y = y - textHeight(s.summary) - 12
  local items = view and view.items or {}
  local unnamed = false
  for i = 1, math.max(#s.rows, math.min(#items, MAX_ROWS)) do
    local item = i <= MAX_ROWS and items[i] or nil
    local row = s.rows[i]
    if item and not row then row = buildRow(s.page, ui); s.rows[i] = row end
    row.item = item
    if item then
      ui.at(row, s.page, 0, y)
      row.icon:SetTexture(itemIcon(item.id, item.kind))
      row.name:SetText(item.name .. "  |cffffffffx" .. #item.raiders .. "|r")
      local price, buyable = M.priceText(item, view)
      row.price:SetText(buyable and ("|cffffd700" .. price .. "|r") or ("|cff999999" .. price .. "|r"))
      row.raiders:SetText(M.names(item.raiders, 5))
      row.crafters:SetText(M.crafterText(item))
      row:Show()
      y = y - ROW_HEIGHT
      if type(item.id) == "number" and not ns.util.getItemInfo(item.id) then unnamed = true end
    else
      row:Hide()
    end
  end
  local function line(label, text)
    label:SetText(text)
    if text == "" then label:Hide() return end
    ui.at(label, s.page, 0, y)
    label:Show()
    y = y - textHeight(label) - 6
  end
  line(s.unchecked, view and view.checked > 0 and #view.unchecked > 0 and string.format(L("Not scanned (%d): %s"), #view.unchecked, M.names(view.unchecked, 12)) or "")
  line(s.note, #items > 0 and priceNote(view) or "")
  s.bottom = -y
  if ui.relayout then ui.relayout() end
  -- The client names an item a moment after it is first asked: one more look, so a French client shows French names.
  if unnamed and not waitingForNames and C_Timer and C_Timer.After then
    waitingForNames = true
    C_Timer.After(1.5, function()
      if s.page.IsShown and s.page:IsShown() then M.refresh() end
      waitingForNames = false
    end)
  end
end

-- ---------------------------------------------------------------------
-- /guilded raidcheck
-- ---------------------------------------------------------------------

function M.lines()
  local view = active() and M.view() or nil
  if not view then return { emptyText() } end
  local lines = { M.headline(view), M.summary(view) }
  for _, item in ipairs(view.items) do
    local price = M.priceText(item, view)
    local parts = { item.name .. " x" .. #item.raiders }
    if price ~= "" then parts[#parts + 1] = price end
    local crafters = M.crafterText(item)
    if crafters ~= "" then parts[#parts + 1] = crafters end
    lines[#lines + 1] = "  " .. table.concat(parts, DOT) .. ": " .. M.names(item.raiders, 8)
  end
  if view.checked > 0 and #view.unchecked > 0 then lines[#lines + 1] = string.format(L("Not scanned (%d): %s"), #view.unchecked, M.names(view.unchecked, 12)) end
  if #view.items > 0 then lines[#lines + 1] = priceNote(view) end
  return lines
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["raidcheck"] = function()
  if ns.isOfficer and not ns.isOfficer() then say(L("Only officers can do that.")) return end
  for _, line in ipairs(M.lines()) do say(line) end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, { officer = true, text = "/guilded raidcheck - tonight's raid: who is missing a flask or food, what fits them, its price and who can craft it" })
