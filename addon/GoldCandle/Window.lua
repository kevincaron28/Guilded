-- Window: one panel beside the auction house (or on its own with /gc) with eleven tabs:
-- Daily, Post, Cancel, Buy, Vendor, Auctions, Mail, Craft, Ledger, Stock, Groups. Drag its bottom
-- right corner to make it taller. And the mailbox's Open all and Fill mail buttons.
local _, ns = ...
local L = ns.L

local GOLD = { 0.83, 0.69, 0.22 }
local BG = { 0.05, 0.06, 0.09, 0.97 }
local ROW_H, ROWS, MAX_ROWS = 22, 14, 30
local WIDTH, HEIGHT, MAX_HEIGHT = 600, 540, 540 + 16 * 22
-- Rows that fit a window this tall (the footer keeps 136 pixels, the tabs 96).
local function rowsFor(height) return math.max(14, math.min(MAX_ROWS, math.floor(((height or HEIGHT) - 96 - 136) / ROW_H))) end

local window, tabs, view, list, footer = nil, {}, "today", nil, {}
local ledgerView, ledgerPeriod, ledgerFilter = "resale", 30, ""
local groupOpen = nil
local stockFilter, stockChar = "all", nil
local mailView, auctionChar, mailCharFilter = "inbox", nil, nil
local craftView, craftProf = "profit", nil
-- The recipe picked in Profit or Level up ({ view, key, n }): a click picks it, the Queue buttons
-- below queue it, so a stray click never adds a craft. followedProf: the profession window Level up
-- last followed.
local craftPick, followedProf = nil, nil
local function isScanView(v) return v == "post" or v == "cancel" or v == "buy" or v == "vendor" or v == "shop" end
local scrollOffset = 0

local REASONS = {
  match = "Matches the lowest price", alone = "Nobody else sells it: usual price", abovemax = "Others ask too much: highest price",
  belowfloor = "Lowest is under your floor", thinwall = "A few cheap units go first: matches the next price",
  lone = "One listing far under the rest left out: matches the next price", cap = "Post limit reached", noprice = "No price yet: scan the whole house",
  nosearch = "Search failed", undercut = "Someone is cheaper", newer = "Newer listing at your price", raise = "Can be reposted higher",
  ok = "Still the cheapest", gone = "No longer in your bags", belowvendor = "Below vendor price", refused = "The game refused it",
  noanswer = "No answer from the house", pricemoved = "Price went up: skipped", skipped = "Skipped",
  avoid = "Lesson: avoid (click to buy anyway)", enough = "You hold enough (click to buy anyway)", listfull = "More than you asked for (click to buy anyway)", lessoncap = "Capped to what you sell",
  stale = "Refresh the market price", budget = "Spending limit reached", priceunavailable = "Price unavailable",
  postwarning = "Confirm the post", unknownoutcome = "Outcome unknown \194\183 check the auction house",
  listinggone = "Someone took this listing first", changeditem = "Item changed \194\183 scan again", edited = "Your edit",
}
ns.REASONS = REASONS

local function color(t, a) return t[1], t[2], t[3], a or 1 end
ns.GOLD, ns.BG = GOLD, BG

local function shortChar(key) return (key or ""):match("^(.-) %- ") or key or "" end
ns.shortChar = shortChar

local function qualityName(id, fallback)
  local name, _, quality = ns.itemInfo(id)
  name = name or fallback or ("item " .. tostring(id))
  local c = ITEM_QUALITY_COLORS and quality and ITEM_QUALITY_COLORS[quality]
  if c and c.hex then return c.hex .. name .. "|r" end
  return name
end

local function setBackdrop(f, bg, edge)
  if not f.SetBackdrop then return end
  f:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Buttons\\WHITE8x8", edgeSize = 1 })
  f:SetBackdropColor(color(bg or BG))
  f:SetBackdropBorderColor(color(edge or GOLD, 0.55))
end

ns.qualityName = function(id, fallback) return qualityName(id, fallback) end
ns.setBackdrop = function(f, bg, edge) return setBackdrop(f, bg, edge) end

local function flatButton(parent, text, w, h, onClick)
  local b = CreateFrame("Button", nil, parent, "BackdropTemplate")
  b:SetSize(w, h)
  setBackdrop(b, { 0.11, 0.12, 0.16, 1 }, { 0.35, 0.33, 0.28 })
  b.text = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  b.text:SetPoint("CENTER")
  b.text:SetWidth(w - 12)
  b.text:SetWordWrap(false)
  b.text:SetText(text)
  b:SetScript("OnEnter", function(self) if self.SetBackdropBorderColor then self:SetBackdropBorderColor(color(GOLD, 0.9)) end end)
  b:SetScript("OnLeave", function(self) if self.SetBackdropBorderColor then self:SetBackdropBorderColor(0.35, 0.33, 0.28, 1) end end)
  b:SetScript("OnClick", onClick)
  function b:SetLabel(t) self.text:SetText(t) end
  return b
end
ns.flatButton = function(parent, text, w, h, onClick) return flatButton(parent, text, w, h, onClick) end

-- The list ---------------------------------------------------------------------------

local data = {} -- rows of { icon, name, a, b, c, id, link, tint, onClick, onRightClick }

local hovered = {} -- the line under the mouse: { row, data, enter }
local function buildList(parent)
  local l = CreateFrame("Frame", nil, parent)
  l:SetPoint("TOPLEFT", 10, -96)
  l:SetPoint("TOPRIGHT", -10, -96)
  l:SetHeight(ROW_H * ROWS)
  l:EnableMouseWheel(true)
  l:SetScript("OnMouseWheel", function(_, delta)
    scrollOffset = math.max(0, math.min(math.max(0, #data - ROWS), scrollOffset - delta * 3))
    ns.drawList()
  end)
  l.header = {}
  local cols = { "name", "a", "b", "c" }
  for i, spec in ipairs({ { "LEFT", 28 }, { "RIGHT", -214 }, { "RIGHT", -124 }, { "RIGHT", -4 } }) do
    local h = l:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    h:SetPoint(spec[1], l, "TOP" .. spec[1], spec[2], 8)
    l.header[i] = h
    local hit = CreateFrame("Button", nil, l)
    hit:SetSize(i == 1 and 160 or 90, 14)
    hit:SetPoint(spec[1], l, "TOP" .. spec[1], spec[2], 8)
    hit:SetScript("OnClick", function() if ns.sortColumn then ns.sortColumn(cols[i]) end end)
  end
  l.rows = {}
  for i = 1, MAX_ROWS do
    local r = CreateFrame("Button", nil, l)
    r:SetHeight(ROW_H)
    r:SetPoint("TOPLEFT", 0, -(i - 1) * ROW_H)
    r:SetPoint("TOPRIGHT", 0, -(i - 1) * ROW_H)
    r:RegisterForClicks("LeftButtonUp", "RightButtonUp")
    r.bg = r:CreateTexture(nil, "BACKGROUND")
    r.bg:SetAllPoints()
    r.bg:SetColorTexture(1, 1, 1, (i % 2 == 0) and 0.03 or 0)
    r.hl = r:CreateTexture(nil, "HIGHLIGHT")
    r.hl:SetAllPoints()
    r.hl:SetColorTexture(GOLD[1], GOLD[2], GOLD[3], 0.12)
    r.icon = r:CreateTexture(nil, "ARTWORK")
    r.icon:SetSize(18, 18)
    r.icon:SetPoint("LEFT", 4, 0)
    r.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92)
    r.barTex = r:CreateTexture(nil, "ARTWORK")
    r.barTex:SetHeight(10)
    r.barTex:SetPoint("LEFT", 110, 0)
    r.barTex:SetColorTexture(GOLD[1], GOLD[2], GOLD[3], 0.55)
    r.name = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    r.name:SetPoint("LEFT", 28, 0)
    r.name:SetWidth(190)
    r.name:SetJustifyH("LEFT")
    r.name:SetWordWrap(false)
    r.a = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    r.a:SetPoint("RIGHT", -214, 0)
    r.b = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    r.b:SetPoint("RIGHT", -124, 0)
    r.c = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    r.c:SetPoint("RIGHT", -4, 0)
    r.c:SetWidth(118)
    r.c:SetJustifyH("RIGHT")
    r.c:SetWordWrap(false)
    local enter
    function enter(self)
      local d = self.data
      hovered.row, hovered.data, hovered.enter = self, d, enter
      if not d or ns.inCombat() or not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      local item = d.link or d.id
      -- Text cut off in a column is shown whole in the tooltip.
      local full = {}
      for _, key in ipairs({ "name", "c" }) do
        local fs = self[key]
        if d[key] and d[key] ~= "" and fs.IsTruncated and fs:IsTruncated() == true and not (key == "name" and item) then full[#full + 1] = d[key] end
      end
      local hint = d.hint
      if #full > 0 then hint = table.concat(full, "\n") .. (hint and ("\n" .. hint) or "") end
      if not item and not hint then GameTooltip:Hide(); return end
      ns.hoverHint = (item and hint) and { id = d.id or ns.itemID(d.link), text = hint } or nil
      if d.link then GameTooltip:SetHyperlink(d.link)
      elseif d.id then GameTooltip:SetItemByID(d.id) end
      if hint and not item then GameTooltip:AddLine(hint, 0.8, 0.8, 0.8, true) end
      GameTooltip:Show()
    end
    r:SetScript("OnEnter", enter)
    r:SetScript("OnLeave", function() hovered.row, hovered.data, ns.hoverHint = nil, nil, nil; if GameTooltip then GameTooltip:Hide() end end)
    r:SetScript("OnClick", function(self, button)
      local d = self.data
      if not d then return end
      local link = d.link or (d.id and select(2, ns.itemInfo(d.id)))
      if button == "LeftButton" and link and IsModifiedClick and IsModifiedClick("CHATLINK") and ChatEdit_InsertLink then ChatEdit_InsertLink(link)
      elseif button == "RightButton" and d.onRightClick then d.onRightClick(d)
      elseif d.onClick then d.onClick(d) end
    end)
    r:SetScript("OnReceiveDrag", function() if ns.dropItem then ns.dropItem() end end)
    l.rows[i] = r
  end
  l.empty = l:CreateFontString(nil, "OVERLAY", "GameFontDisable")
  l.empty:SetPoint("TOP", 0, -60)
  l.empty:SetWidth(380)
  l:SetScript("OnReceiveDrag", function() if ns.dropItem then ns.dropItem() end end)
  l:EnableMouse(true)
  l:SetScript("OnMouseUp", function() if CursorHasItem and CursorHasItem() and ns.dropItem then ns.dropItem() end end)
  return l
end

function ns.drawList()
  if not list then return end
  scrollOffset = math.max(0, math.min(scrollOffset, math.max(0, #data - ROWS)))
  for i, r in ipairs(list.rows) do
    local d = i <= ROWS and data[i + scrollOffset] or nil
    r.data = d
    if d then
      r:Show()
      local icon = d.icon
      if not icon and d.id then local _, _, _, _, tex = ns.itemInfo(d.id); icon = tex end
      r.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark")
      r.icon:SetShown(d.noIcon ~= true)
      r.barTex:SetShown(d.bar ~= nil)
      if d.bar then
        r.barTex:SetWidth(math.max(2, 200 * d.bar))
        local tint = d.barColor or GOLD
        r.barTex:SetColorTexture(tint[1], tint[2], tint[3], 0.55)
      end
      r.name:SetPoint("LEFT", d.indent or 28, 0)
      r.name:SetText(d.name or "")
      r.a:SetText(d.a or "")
      -- The name stops before the first number column (the ledger's "96 @ 1s 8c" is wide).
      local left = d.indent or 28
      local aWidth = (d.a and d.a ~= "" and r.a.GetStringWidth) and r.a:GetStringWidth() or 0
      if type(aWidth) ~= "number" then aWidth = 0 end
      r.b:SetText(d.b or "")
      r.c:SetText(d.c or "")
      if (d.a or "") == "" and (d.b or "") == "" then
        -- Label and value rows (Daily, summaries): the value takes what it needs, the label the rest.
        local cw = (d.c or "") ~= "" and r.c.GetStringWidth and r.c:GetStringWidth() or 0
        if type(cw) ~= "number" then cw = 0 end
        cw = cw > 0 and math.min(320, math.max(118, cw + 6)) or 0
        r.c:SetWidth(math.max(118, cw))
        r.name:SetWidth(math.max(60, WIDTH - 20 - left - cw - 16))
      else
        r.c:SetWidth(118)
        r.name:SetWidth(math.max(60, math.min(260, (WIDTH - 20 - 214 - aWidth) - left - 8)))
      end
      local alpha = d.dim and 0.45 or 1
      r.name:SetAlpha(alpha); r.a:SetAlpha(alpha); r.b:SetAlpha(alpha); r.c:SetAlpha(alpha); r.icon:SetAlpha(alpha)
      if d.selected then r.bg:SetColorTexture(GOLD[1], GOLD[2], GOLD[3], 0.38)
      elseif d.mark then r.bg:SetColorTexture(GOLD[1], GOLD[2], GOLD[3], 0.18) else r.bg:SetColorTexture(1, 1, 1, (i % 2 == 0) and 0.03 or 0) end
    else
      r:Hide()
    end
  end
  -- (0.8.0) The list moved under the mouse (the wheel, a new page): the tooltip follows the line that is there now.
  local was, now = hovered.data, hovered.row and hovered.row.data
  if now and (not was or now.id ~= was.id or now.link ~= was.link or now.hint ~= was.hint or now.name ~= was.name) then hovered.enter(hovered.row) end
  list.empty:SetText(#data == 0 and (list.emptyText or "") or "")
  if list.bar then
    local more = #data > ROWS
    list.bar:SetShown(more)
    if more then
      local h = ROW_H * ROWS
      local thumb = math.max(20, h * ROWS / #data)
      list.bar:SetHeight(thumb)
      list.bar:SetPoint("TOPRIGHT", list, "TOPRIGHT", 6, -((h - thumb) * scrollOffset / math.max(1, #data - ROWS)))
    end
  end
end

-- Sortable lists: a click on a column title sorts by it, a second click reverses.
local sortBy = {}
local function sortKeyName() return view == "ledger" and ("ledger:" .. ledgerView) or view end
function ns.sortColumn(col)
  local key = sortKeyName()
  local cur = sortBy[key]
  if cur and cur.col == col then cur.desc = not cur.desc else sortBy[key] = { col = col, desc = col ~= "name" } end
  scrollOffset = 0
  ns.redraw()
end
local function applySort()
  local cur = sortBy[sortKeyName()]
  if not cur then return end
  table.sort(data, function(x, y)
    local a, b = x.sort and x.sort[cur.col], y.sort and y.sort[cur.col]
    if a == nil or b == nil then return a ~= nil and b == nil end
    if a == b then return (x.id or 0) < (y.id or 0) end
    if cur.desc then return a > b end
    return a < b
  end)
end

local function setHeaders(a, b, c, name)
  list.titles = { name or L("Item"), a or "", b or "", c or "" }
  for i, text in ipairs(list.titles) do list.header[i]:SetText(text) end
end

-- Scan views ---------------------------------------------------------------------------

local STOP_GUARD = 1.5 -- seconds the scan button ignores clicks after Stop
local stoppedAt, guardTimer
local KIND_LABEL = { post = "Post", cancel = "Cancel", buy = "Buy", vendor = "Vendor", shop = "Shopping" }

local function scanSummary(scan)
  local todo, doneN, skip, failed, value, cost = 0, 0, 0, 0, 0, 0
  for _, r in ipairs(scan.rows) do
    -- Shopping list rows are bought for a use of yours, not resold: they count as cost, not gain. So do new items.
    if (r.state == "todo" or r.state == "confirm" or r.state == "busy") and (r.list or r.first) then todo = todo + 1; cost = cost + (r.total or (r.price or 0) * (r.qty or 1))
    elseif r.state == "todo" or r.state == "confirm" or r.state == "busy" then todo = todo + 1; value = value + (r.profit or (r.price or 0) * (r.qty or 1))
    elseif r.state == "done" then doneN = doneN + 1
    elseif r.state == "failed" then failed = failed + 1
    else skip = skip + 1 end
  end
  return todo, doneN, skip, failed, value, cost
end

-- The status column is 118 wide: these fit it, and the row's tooltip and the detail panel keep the whole sentence.
local SHORT_REASONS = { match = "Matches lowest", belowfloor = "Under your floor" }
local function rowFor(r)
  local d = { id = r.id, link = r.link, name = qualityName(r.id, r.name), dim = r.state == "skip" or r.state == "done", mark = r == ns.currentRow(),
    selected = ns.detailRow ~= nil and r == ns.detailRow and r ~= ns.currentRow() }
  -- A click shows the row in the detail panel (Detail.lua) and makes it the next one; a right-click on a post opens Edit post.
  d.onClick = function() ns.detailRow = r; ns.pickRow(r); ns.refresh() end
  if r.kind == "post" then d.onRightClick = function() ns.detailRow = r; if ns.openPostEdit then ns.openPostEdit(r) end; ns.refresh() end end
  local reason = r.reason and L(SHORT_REASONS[r.reason] or REASONS[r.reason] or r.reason) or ""
  if r.state == "busy" then reason = L("Waiting for the auction house...") end
  if r.kind == "post" then
    d.a = r.qty and ("x" .. r.qty) or ""
    d.b = r.price and ns.money(r.price) or (r.lowest and ns.money(r.lowest) or "")
    d.c = r.state == "done" and ("|cff40c040" .. L("Posted") .. "|r") or r.state == "failed" and ("|cffe05050" .. reason .. "|r") or reason
    if r.reason == "belowfloor" then d.hint = string.format(L("Lowest %s, your floor %s. Kept in your bags."), ns.money(r.lowest), ns.money(r.floor)) end
    d.hint = (d.hint and d.hint .. "\n" or "") .. ns.postingHistoryText(r.id)
  elseif r.kind == "cancel" then
    d.a = r.qty and ("x" .. r.qty) or ""
    d.b = ns.money(r.price)
    d.c = r.state == "done" and ("|cff40c040" .. L("Cancelled") .. "|r") or r.state == "failed" and ("|cffe05050" .. reason .. "|r") or reason
    if r.newPrice then d.hint = string.format(L("Repost at %s (floor %s)."), ns.money(r.newPrice), ns.money(r.floor)) end
    if r.reason == "belowfloor" then d.hint = string.format(L("Lowest %s is under your floor %s: kept."), ns.money(r.lowest), ns.money(r.floor)) end
    d.hint = (d.hint and d.hint .. "\n" or "") .. ns.postingHistoryText(r.id)
  else
    d.a = "x" .. (r.qty or 1)
    d.b = ns.money(r.price)
    if r.state == "done" then d.c = "|cff40c040" .. L("Bought") .. "|r"
    elseif r.state == "failed" or r.state == "skip" then d.c = "|cffe05050" .. reason .. "|r"
    elseif r.list then d.c = "|cffb0b0b0" .. string.format(L("list %s"), r.list) .. "|r"
    elseif r.first then d.c = "|cffb0b0b0" .. string.format(L("first %s"), ns.money(r.first)) .. "|r"
    elseif r.kind == "shop" and not r.deal then d.c = "|cffb0b0b0" .. L("for your craft queue") .. "|r"
    else d.c = "|cff40c040+" .. ns.money(r.profit or 0) .. "|r" end
    if r.list then
      d.hint = string.format(L("Shopping list %s \194\183 total %s"), r.list, ns.money(r.actualTotal or r.confirmTotal or r.total))
    elseif r.kind == "shop" and not r.deal then
      d.hint = string.format(L("Total %s"), ns.money(r.actualTotal or r.confirmTotal or r.total))
    else
      d.hint = string.format(L("Total %s \194\183 estimated gain %s"), ns.money(r.actualTotal or r.confirmTotal or r.total), ns.money(r.profit))
    end
    if r.maxPrice then d.hint = d.hint .. "\n" .. string.format(L("Limit per unit %s"), ns.money(r.maxPrice)) end
    if r.commodity and r.wanted and r.qty < r.wanted then d.hint = d.hint .. "\n" .. string.format(L("%d of the %d you want: the rest costs more or is over your spend limits."), r.qty, r.wanted) end
  end
  if reason ~= "" and not d.hint then d.hint = reason end
  if r.floor or r.deposit or r.cancelCost then
    local costs = {}
    if r.floor then costs[#costs + 1] = string.format(L("Floor %s"), ns.money(r.floor)) end
    if r.deposit then costs[#costs + 1] = string.format(L("Deposit %s"), ns.money(r.deposit)) end
    if r.cancelCost then costs[#costs + 1] = string.format(L("Estimated cancel cost %s"), ns.money(r.cancelCost)) end
    d.hint = (d.hint and d.hint .. "\n" or "") .. table.concat(costs, " \194\183 ")
  end
  return d
end

local function actionLabel(row)
  if not row then return nil end
  if row.state == "busy" then return L("Waiting for the auction house...") end
  if row.kind == "post" and row.state == "confirm" then
    return string.format(L("Confirm post \194\183 %s per unit"), ns.money(row.price, true))
  end
  if row.kind == "post" and row.edited then return string.format(L("Post %d \194\183 %s per unit \194\183 your edit"), row.qty or 1, ns.money(row.price, true)) end
  if row.kind == "post" then return string.format(L("Post %d \194\183 %s per unit"), row.qty or 1, ns.money(row.price, true)) end
  if row.kind == "cancel" then return string.format(L("Cancel %d"), row.qty or 1) end
  if row.state == "confirm" then return string.format(L("Confirm: %d for %s"), row.qty or 1, ns.money(row.confirmTotal or row.total or 0, true)) end
  return string.format(L("Buy %d for %s"), row.qty or 1, ns.money(row.total or (row.price or 0) * (row.qty or 1), true))
end

-- The first price and how far it moved, short enough for the last column: no copper from 1g, no silver from 100g (the hover
-- text has the exact price), and no percentage over 999.
local function firstPrice(copper)
  if copper >= 1000000 then copper = math.floor(copper / 10000 + 0.5) * 10000
  elseif copper >= 10000 then copper = math.floor(copper / 100 + 0.5) * 100 end
  return "|cffb0b0b0" .. string.format(L("first %s"), ns.money(copper)) .. "|r"
end
local function priceMove(now, first)
  local change = (now - first) / first
  if change > 9.99 then return "|cff40c040>999%|r" end
  return ns.trendText(change) or ""
end
-- New items the game hasn't loaded yet show as "item 123" until their name arrives.
local namesWanted = {}
ns.on("GET_ITEM_INFO_RECEIVED", function(id)
  if namesWanted[id] then namesWanted[id] = nil; ns.refresh() end
end)

local function drawScan(kindOverride)
  local scan = ns.scan
  local kind = kindOverride or view
  local title = (kind == "buy" or kind == "vendor" or kind == "shop") and L("Profit") or L("Status")
  -- A search of new items shows each one's first price, never a profit.
  if kind == "shop" then for _, t in pairs(ns.shopList or {}) do if type(t) == "table" and t.first then title = L("First price"); break end end end
  local function headers(last) setHeaders(L("Qty"), kind == "cancel" and L("Your price") or L("Price"), last) end
  headers(title)
  data = {}
  local status
  if not ns.ahOpen then
    list.emptyText = L("Open the auction house to scan.")
  elseif not scan or scan.kind ~= kind then
    list.emptyText = ({
      post = L("Post scan: finds your grouped items in your bags and prices them with their rule."),
      cancel = L("Cancel scan: finds your auctions that someone undercut or that can go higher."),
      buy = L("Buy scan: finds your grouped items listed under their buy price."),
      vendor = L("Vendor scan: finds anything listed below what a merchant pays for it."),
      shop = L("Shopping scan: buys what your craft queue lacks, or gear worth disenchanting, under its limit."),
    })[kind]
    if kind == "buy" then
      -- Sniper: watches new listings of grouped and shopping-list items while the house is open (Sniper.lua).
      data[#data + 1] = { noIcon = true, indent = 4,
        name = "|cffd4b038" .. (ns.sniperStatus and ns.sniperStatus() or L("Sniper off: click to watch new listings under your buy prices.")) .. "|r",
        hint = L("The sniper asks the house for the lowest price of every item you buy, 100 at a time, round and round, and chimes when one is under your buy price. Each buy still needs your click."),
        onClick = function() ns.toggleSniper() end }
      -- Great deals from the last whole-house scan, any item: click one, or the first row for all.
      local deals = ns.greatDeals()
      local fresh, total, made = ns.newItems()
      -- Profit for the deals, the first price for the new items: with both, each part's own line carries its title.
      local both = #deals > 0 and #fresh > 0
      if #fresh > 0 then headers(both and "" or L("First price")) end
      local function partTitle(text) return both and ("|cff808080" .. text .. "|r") or nil end
      if #deals > 0 then
        data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. string.format(L("Great deals from the last whole-house scan: %d. Click here to search them all."), #deals) .. "|r", c = partTitle(L("Profit")),
          onClick = function() ns.startShop(ns.dealShopList(deals)); ns.selectView("shop") end }
        for _, deal in ipairs(deals) do
          data[#data + 1] = { id = deal.id, name = qualityName(deal.id), a = "x" .. (deal.qty or 0), b = ns.money(deal.min), c = "|cff40c040+" .. ns.money(deal.gain) .. "|r",
            hint = string.format(L("Listed at %s%% of its market %s, %s. Click to search it now."), math.floor(100 * deal.min / deal.market + 0.5), ns.money(deal.market), ns.ago(deal.seen)),
            onClick = function() ns.startShop(ns.dealShopList({ deal })); ns.selectView("shop") end }
        end
      end
      -- New on the auction house, from the companion's data: click one, or the first row for all.
      if #fresh > 0 then
        data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. string.format(L("New on the auction house, last %d days: %s. Click here to search them all."), ns.NEW_DAYS, total > #fresh and (#fresh .. " / " .. total) or tostring(total)) .. "|r", c = partTitle(L("First price")),
          hint = L("Items never seen for sale on your auction house before, from the GoldCandle app. The search looks for one of each; every buy still needs your click.")
            .. (total > #fresh and ("\n" .. string.format(L("What sells for the most gold comes first: %d of %d shown."), #fresh, total)) or "") .. "\n" .. string.format(L("Prices updated %s."), ns.ago(made)),
          onClick = function() ns.startShop(ns.newShopList(fresh)); ns.selectView("shop") end }
        for _, e in ipairs(fresh) do
          if not ns.itemInfo(e.id) then namesWanted[e.id] = true end
          local lines = { string.format(L("First seen %s at %s."), ns.ago(e.at), ns.money(e.first)) }
          if e.sold > 0 then lines[#lines + 1] = string.format(L("%d sold in the last 24 hours."), e.sold) end
          lines[#lines + 1] = L("Click to search it now.")
          data[#data + 1] = { id = e.id, name = qualityName(e.id), a = "x" .. e.qty, b = ns.money(e.min),
            c = firstPrice(e.first) .. "  " .. priceMove(e.min, e.first), hint = table.concat(lines, "\n"),
            onClick = function() ns.startShop(ns.newShopList({ e })); ns.selectView("shop") end }
        end
      end
    end
  else
    -- A list your spend limits would cut short says so before the first click.
    local over = kind == "shop" and ns.shopOverLimits()
    if over then
      local function warn(text)
        data[#data + 1] = { noIcon = true, indent = 4, name = "|cffe0a040" .. text .. "|r",
          hint = L("GoldCandle stops at your limits, so part of the list would be left. Click to change them, then Scan again."),
          onClick = function() ns.openBudget() end }
      end
      if over.cost > over.budget then warn(string.format(L("This list costs about %s and your limit is %s a scan."), ns.money(over.cost, true), ns.money(over.budget, true))) end
      if over.items > 0 then warn(string.format(L("Items that want more than the %d units your limit allows: %d."), over.units, over.items)) end
    end
    for _, r in ipairs(scan.rows) do data[#data + 1] = rowFor(r) end
    list.emptyText = scan.finished and L("Nothing to do.") or L("Searching...")
    local todo, doneN, skip, failed, value, cost = scanSummary(scan)
    if scan.finished then
      status = string.format(L("%d to do, %d done, %d kept, %d failed."), todo, doneN, skip, failed)
      if (kind == "buy" or kind == "vendor" or kind == "shop") and todo > 0 and (value ~= 0 or cost == 0) then
        status = status .. " " .. string.format(L("Estimated gain %s"), ns.money(value))
      end
      if cost > 0 then status = status .. " " .. string.format(L("Shopping list cost %s"), ns.money(cost)) end
      if scan.stopped then status = L("Scan stopped") .. " \194\183 " .. status end
      if (scan.failedSearches or 0) > 0 then
        status = status .. " \194\183 " .. string.format(L("%d searches incomplete"), scan.failedSearches)
      end
    else
      status = string.format(L("Searching %d of %d..."), scan.searched, scan.total)
    end
  end
  local full = ns.fullScanState
  if full then
    status = full.stage == "waiting" and L("Asking the house for every listing...") or string.format(L("Reading the whole house: %d%%"), math.floor(100 * ((full.stage == "pricing" and (full.pos / math.max(1, #full.ids)) * 0.5 + 0.5) or (full.index / math.max(1, full.count)) * 0.5)))
  end
  footer.status:SetText(status or "")
  local progress = 0
  if full then progress = full.stage == "pricing" and 0.5 + 0.5 * full.pos / math.max(1, #full.ids) or 0.5 * (full.index or 0) / math.max(1, full.count or 1)
  elseif scan and scan.kind == kind and scan.total > 0 then progress = scan.searched / scan.total end
  footer.progress:SetValue(progress)
  footer.progress:SetShown(ns.ahOpen and (full ~= nil or (scan ~= nil and scan.kind == kind and not scan.finished)))
  local running = scan and scan.kind == kind and not scan.finished
  local guard = not running and stoppedAt and GetTime and GetTime() - stoppedAt < STOP_GUARD
  if guard and not guardTimer and C_Timer and C_Timer.After then
    guardTimer = true
    C_Timer.After(STOP_GUARD, function() guardTimer = nil; if ns.refresh then ns.refresh() end end)
  end
  footer.scan:SetEnabled(not guard)
  footer.scan:SetLabel(running and L("Stop") or guard and L("Stopped") or (scan and scan.kind == kind and L("Scan again") or (kind == "cancel" and L("Scan my auctions")) or string.format(L("%s scan"), L(KIND_LABEL[kind]))))
  footer.scan:SetShown(ns.ahOpen)
  local row = scan and scan.kind == kind and ns.currentRow() or nil
  footer.action:SetShown(row ~= nil)
  footer.skip:SetShown(row ~= nil and row.state ~= "busy")
  footer.action:SetEnabled(row ~= nil and row.state ~= "busy")
  footer.skip:SetEnabled(row ~= nil and row.state ~= "busy")
  if row then
    footer.action:SetLabel(actionLabel(row))
    local hint = rowFor(row).hint or ""
    local confidence = ns.priceConfidence and ns.priceConfidence(row.id)
    if confidence and confidence.source then
      local age = confidence.age and ns.ago(ns.now() - confidence.age) or L("age unknown")
      hint = hint .. string.format(" \194\183 %s (%s)", confidence.source, age)
    end
    footer.review:SetText((row.name or ns.itemName(row.id)) .. "  \194\183  " .. hint:gsub("\n", " \194\183 "))
    footer.review:Show()
  end
  local ready, wait = ns.fullScanReady()
  local shopping = kind == "buy" or kind == "vendor" or kind == "shop"
  footer.full:SetShown(shopping and ns.ahOpen)
  footer.full:SetEnabled(ready == true)
  footer.budget:SetShown(shopping and ns.ahOpen)
  footer.budget:SetEnabled(not scan or scan.stopped == true or (scan.finished and ns.currentRow() == nil))
  footer.full:SetLabel(ready and L("Scan whole house") or string.format(L("Whole house in %d min"), math.ceil((wait or 0) / 60)))
  local last = ns.house().lastFullScan
  footer.note:SetText(shopping and not row and not full and (L("Whole house: ") .. ns.ago(last)) or "")
  if shopping and scan and scan.kind == kind and scan.budget then
    footer.budget:SetLabel(string.format(L("Limit %s / %s"), ns.money(scan.spent or 0, true), ns.money(scan.budget, true)))
  else
    footer.budget:SetLabel(L("Spend limits"))
  end
  return status
end

-- Today: the daily run, and what needs doing.
local STEP_LABEL = { cancel = "Cancel", post = "Post", buy = "Buy" }
local function drawToday()
  local r = ns.routine
  if ns.routineActive() then
    local kind = ns.routineKind()
    local status = drawScan(kind) or ""
    footer.status:SetText(string.format(L("Daily run, step %d of %d: %s."), r.step, #ns.ROUTINE_STEPS, L(STEP_LABEL[kind])) .. "  " .. status)
    footer.scan:SetLabel(L("Next step"))
    footer.full:SetShown(true)
    footer.full:SetEnabled(true) -- the scan button's 15 minutes do not hold it back
    footer.full:SetLabel(L("Stop the run"))
    local steps = {}
    for k, step in ipairs(ns.ROUTINE_STEPS) do
      local mark = k < r.step and "|cff40c040" or (k == r.step and "|cffd4b038" or "|cff9d9d9d")
      steps[#steps + 1] = mark .. L(STEP_LABEL[step]) .. "|r"
    end
    footer.note:SetText(table.concat(steps, " > "))
    footer.progress:SetShown(true)
    local stepFrac = 0
    if ns.scan and ns.scan.total > 0 then stepFrac = ns.scan.searched / ns.scan.total * 0.5 end
    footer.progress:SetValue(((r.step - 1) + stepFrac) / #ns.ROUTINE_STEPS)
    return
  end
  data = {}
  setHeaders("", "", "", L("Today"))
  local st = ns.todayStats()
  local function line(name, value, onClick, hint)
    data[#data + 1] = { noIcon = true, indent = 8, name = name, c = value or "", onClick = onClick, hint = hint }
  end
  local function head(text) data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. text .. "|r" } end
  head(L("Daily run"))
  if ns.ahOpen then
    line(L("Press the gold button or your GoldCandle key: cancel, post, then buy."), "", nil,
      L("Each step scans by itself. The same key does every click and moves to the next step when a step is done. Click a row to do it next, Skip passes it."))
  else
    line(L("Open the auction house to start the daily run."), "")
  end
  local run = st.lastRun
  if run then
    line(string.format(L("Last run %s, %s"), ns.ago(run.t), ns.duration(run.dur)), string.format(L("%d cancelled, %d posted, %d bought"), run.cancel or 0, run.post or 0, run.buy or 0))
  end
  head(L("Last 24 hours"))
  local t = st.totals
  line(string.format(L("Sold %d"), t.soldCount), ns.ownMoney(t.net))
  line(string.format(L("Bought %d"), t.boughtCount), ns.ownMoney(t.bought))
  line(L("Profit on what sold"), ns.signedMoney(t.profit))
  head(L("Before you start"))
  local mail = st.mail[1]
  line(L("Mail"), mail and string.format(L("collected %s on %s"), ns.ago(mail[2]), shortChar(mail[1])) or L("not collected yet"), nil,
    L("Sales gold, expired and cancelled items wait in the mailbox: Open all there first so the ledger and your bags are up to date."))
  line(string.format(L("Ready to post in your bags: %d items"), st.ready), st.readyQty > 0 and (st.readyQty .. " " .. L("units")) or "")
  local lt = ns.listingTotals()
  line(string.format(L("Your auctions up: %d"), st.auctions), lt.under > 0 and ("|cffe05050" .. string.format(L("%d undercut on your characters"), lt.under) .. "|r") or "",
    function() ns.selectView("auctions") end, L("Click to see every character's auctions."))
  local expiring = #ns.expiringMail()
  if expiring > 0 then
    line(L("Mail running out"), "|cffe05050" .. string.format(L("%d within 3 days"), expiring) .. "|r", function() mailView = "inbox"; ns.selectView("mail") end,
      L("Mail with items or gold that runs out soon, on any character. Click to see it."))
  end
  local progress, total, goal = ns.goalProgress()
  if progress then line(L("Gold goal"), string.format("%s / %s  (%d%%)", ns.ownMoney(total), ns.ownMoney(goal), math.floor(progress * 100))) end
  local fresh = st.fullScan and ns.now() - st.fullScan < 6 * 3600
  line(L("Whole house scan"), (fresh and "|cff40c040" or "|cffe0a040") .. ns.ago(st.fullScan) .. "|r", function() if ns.ahOpen then ns.startFullScan(); ns.refresh() end end,
    L("Market values come from it. Click to scan the whole house (once every 15 minutes) before the run when it is older than a few hours."))
  line(L("Dead stock"), st.dead > 0 and ("|cffe05050" .. string.format(L("%d items, %s"), st.dead, ns.money(st.deadValue)) .. "|r") or ("|cff40c040" .. L("none") .. "|r"),
    function() stockFilter = "dead"; ns.selectView("stock") end, L("Click to see them in Stock."))
  footer.status:SetText("")
  footer.scan:SetShown(false)
  footer.full:SetShown(false)
  footer.skip:SetShown(false)
  footer.budget:SetShown(false)
  footer.action:SetShown(ns.ahOpen)
  footer.action:SetEnabled(true)
  footer.action:SetLabel(L("Start the daily run"))
  list.emptyText = ""
end

-- Ledger --------------------------------------------------------------------------------

local function matches(id, name)
  if ledgerFilter == "" then return true end
  local n = (name or ns.itemName(id) or ""):lower()
  return n:find(ledgerFilter:lower(), 1, true) ~= nil
end

-- What a flipper wants to know about one item, on hover in the resale view.
local function pct(v) return math.floor(100 * v + 0.5) .. "%" end
-- A market estimate (a craft's or a deal's profit): never masked. Your own profit (signed) is masked in streamer mode.
local function plainSigned(copper) return (copper >= 0 and "|cff40c040" or "|cffe05050-") .. ns.money(math.abs(copper)) .. "|r" end
local function signed(copper)
  if ns.streamerHidesGold() then return "|cff9d9d9d" .. ns.STREAMER_MASK .. "|r" end
  return plainSigned(copper)
end
ns.signedMoney = signed

local function resaleHint(r)
  local lines = {}
  local market = ns.market(r.id)
  if r.soldQty > 0 then
    lines[#lines + 1] = string.format(L("Sold %d for %s, the house kept %s: %s in."), r.soldQty, ns.ownMoney(r.gross), ns.ownMoney(r.fees), ns.ownMoney(r.net))
    if r.costQty > 0 then
      lines[#lines + 1] = string.format(L("Those units cost %s (oldest first): profit %s, %s per unit."), ns.ownMoney(r.cost), ns.ownMoney(r.profit), ns.ownMoney(math.floor(r.profit / r.soldQty + 0.5)))
    end
    if (r.noCost or 0) > 0 then lines[#lines + 1] = string.format(L("%d sold with no buy on record (crafted, farmed or older than the ledger): counted at no cost."), r.noCost) end
  end
  if r.heldDays then lines[#lines + 1] = string.format(L("A sold unit waited %.1f days on average."), r.heldDays) end
  if r.sellThrough then
    lines[#lines + 1] = string.format(L("Sell-through: %s (%d sold, %d expired, %d cancelled)."), pct(r.sellThrough), r.soldQty, r.expired, r.cancelled)
  end
  if (r.lostDeposits or 0) > 0 then lines[#lines + 1] = string.format(L("Deposits lost on listings that did not sell: %s."), ns.money(r.lostDeposits)) end
  if (r.stock or 0) > 0 then
    lines[#lines + 1] = string.format(L("In stock on your characters: %d"), r.stock) .. (market and string.format(L(", worth %s at market."), ns.money(market * r.stock)) or ".")
  end
  if market then lines[#lines + 1] = string.format(L("Market now: %s."), ns.money(market)) end
  lines[#lines + 1] = string.format(L("Last buy or sale: %s."), ns.ago(r.last))
  lines[#lines + 1] = "|cff9d9d9d" .. L("Click for the item's page.") .. "|r"
  return table.concat(lines, "\n")
end

-- Everything the characters hold, at market value.
function ns.stockValue()
  local total, priced, unpriced = 0, 0, 0
  for id, quantity in pairs(ns.houseStock()) do
    local market = ns.market(id)
    if market then
      total, priced = total + market * quantity, priced + quantity
    else
      unpriced = unpriced + quantity
    end
  end
  return math.floor(total + 0.5), priced, unpriced
end

local ledgerChar, itemOpen = nil, nil

-- One item's page: three columns (7 days, 30 days, all time), then where it is, then its history.
local function drawItemPage()
  local page = ns.itemPage(itemOpen, ledgerChar)
  setHeaders(L("7 days"), L("30 days"), L("All"), "")
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038< " .. L("Back to resale") .. "|r", onClick = function() itemOpen = nil; ledgerView = "resale"; scrollOffset = 0; ns.redraw() end }
  data[#data + 1] = { id = page.id, name = qualityName(page.id), c = page.market and (L("Market") .. " " .. ns.money(page.market)) or "" }
  local w = page.windows
  local function line(label, fn)
    data[#data + 1] = { noIcon = true, indent = 12, name = "|cffb0b0b0" .. label .. "|r", a = fn(w[1]) or "-", b = fn(w[2]) or "-", c = fn(w[3]) or "-" }
  end
  line(L("Bought"), function(r) return r.boughtQty > 0 and (r.boughtQty .. " @ " .. ns.money(r.avgBuy)) or nil end)
  line(L("Sold"), function(r) return r.soldQty > 0 and (r.soldQty .. " @ " .. ns.money(r.avgSell)) or nil end)
  line(L("House cut"), function(r) return (r.fees or 0) > 0 and ns.ownMoney(r.fees) or nil end)
  line(L("Cost of sold"), function(r) return (r.cost or 0) > 0 and ns.ownMoney(r.cost) or nil end)
  line(L("Profit"), function(r) return (r.soldQty > 0) and signed(r.profit) or nil end)
  line(L("Per unit"), function(r) return (r.soldQty > 0) and signed(math.floor(r.profit / r.soldQty + 0.5)) or nil end)
  line(L("Margin"), function(r) return (r.cost or 0) > 0 and pct(r.profit / r.cost) or nil end)
  line(L("Sell-through"), function(r) return r.sellThrough and pct(r.sellThrough) or nil end)
  line(L("Expired"), function(r) return (r.expired or 0) > 0 and tostring(r.expired) or nil end)
  line(L("Cancelled"), function(r) return (r.cancelled or 0) > 0 and tostring(r.cancelled) or nil end)
  line(L("Days to sell"), function(r) return r.heldDays and string.format("%.1f", r.heldDays) or nil end)
  line(L("Listings"), function(r) return (r.posts or 0) > 0 and tostring(r.posts) or nil end)
  local info = ns.stockInfo(page.id)
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. string.format(L("Held now: %d"), page.total or 0) .. "|r",
    c = info and (ns.statusTag(info.status) .. "  " .. string.format(L("%d d"), math.floor(info.avgAge + 0.5))) or "" }
  for _, text in ipairs(ns.lessonLines(ns.lesson(page.id), info)) do
    data[#data + 1] = { noIcon = true, indent = 16, name = text }
  end
  -- Two weeks of the lowest price, drawn as bars, its trend and the usual cheapest hour.
  local history, top = ns.priceHistory(page.id, 14), 0
  for _, point in ipairs(history) do if point.value and point.value > top then top = point.value end end
  if top > 0 then
    local trend = ns.trendText(ns.priceTrend(page.id))
    local hour, ratio = ns.cheapestHour(page.id)
    data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Lowest price, 14 days") .. "|r",
      c = trend and (L("Week") .. " " .. trend) or "",
      hint = L("The lowest listing seen each day, from your scans. Days with no scan stay empty.") }
    if hour then
      data[#data + 1] = { noIcon = true, indent = 16, name = string.format(L("Usually cheapest around %02d:00"), hour),
        c = string.format(L("%d%% of market"), math.floor(ratio * 100 + 0.5)), hint = L("From the hours of your scans: buy then, post away from it.") }
    end
    local lowest
    for _, point in ipairs(history) do if point.value and (not lowest or point.value < lowest) then lowest = point.value end end
    for _, point in ipairs(history) do
      data[#data + 1] = { noIcon = true, indent = 16, name = "|cffb0b0b0" .. date("%a %d", point.day * 86400 + 43200) .. "|r",
        bar = point.value and (point.value / top) or nil, barColor = point.value == lowest and { 0.25, 0.75, 0.25 } or nil,
        c = point.value and ns.money(point.value) or "|cff9d9d9d-|r" }
    end
  end
  -- Your own say over this item.
  local itemID = page.id
  local o = ns.override(itemID) or {}
  local rule, ruleName = ns.ruleOf(itemID)
  local p = ns.rulePrices(itemID, rule)
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Your control") .. "|r", c = ruleName and (L("Rule") .. " " .. ruleName .. ", " .. (ns.groupOf(itemID) or ""):gsub("`", " > ")) or L("in no group") }
  if p then
    data[#data + 1] = { noIcon = true, indent = 16, name = L("Floor") .. " / " .. L("Usual") .. " / " .. L("Highest"), c = ns.money(p.floor) .. " / " .. ns.money(p.normal) .. " / " .. ns.money(p.max),
      hint = L("Set your own with /gc price <item> floor 1g (or max, buy; off to clear).") }
    data[#data + 1] = { noIcon = true, indent = 16, name = L("Buy under"), c = ns.money(p.buy) }
  end
  data[#data + 1] = { noIcon = true, indent = 16, name = L("Never post it"), c = o.noPost and ("|cffe05050" .. L("On") .. "|r") or L("Off"),
    onClick = function() ns.setOverride(itemID, "noPost"); ns.refresh() end, hint = L("Click to switch. The post scan leaves it in your bags.") }
  data[#data + 1] = { noIcon = true, indent = 16, name = L("Never buy it"), c = o.noBuy and ("|cffe05050" .. L("On") .. "|r") or L("Off"),
    onClick = function() ns.setOverride(itemID, "noBuy"); ns.refresh() end, hint = L("Click to switch. The buy scan leaves it alone.") }
  if ns.setPreviewItem then ns.setPreviewItem(itemID) end
  local chars = {}
  for key, where in pairs(page.where or {}) do chars[#chars + 1] = { key, where } end
  table.sort(chars, function(a, b) return a[1] < b[1] end)
  for _, c in ipairs(chars) do
    local parts = {}
    for _, place in ipairs({ "bags", "bank", "mail", "auctions" }) do
      if c[2][place] then parts[#parts + 1] = c[2][place] .. " " .. L(place) end
    end
    data[#data + 1] = { noIcon = true, indent = 16, name = shortChar(c[1]), c = table.concat(parts, ", ") }
  end
  for _, lot in ipairs(page.lots or {}) do
    data[#data + 1] = { noIcon = true, indent = 16, name = "|cff9d9d9d" .. string.format(L("%d bought %s"), lot.q, ns.ago(lot.t)) .. "|r", b = ns.money(lot.p), c = shortChar(lot.c) }
  end
  if #page.history > 0 then data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("History") .. "|r" } end
  local KIND = { sales = "Sold", buys = "Bought", expired = "Expired", cancelled = "Cancelled", posts = "Listed" }
  for i, h in ipairs(page.history) do
    if i > 60 then break end
    local r = h.row
    data[#data + 1] = { noIcon = true, indent = 16, name = L(KIND[h.kind]) .. " x" .. (r.q or 1) .. "  |cff9d9d9d" .. ns.ago(r.t) .. "|r",
      b = r.p and ns.money(r.p) or "", c = "|cffb0b0b0" .. shortChar(r.c) .. "|r" }
  end
  list.emptyText = ""
end

local function drawLedger()
  data = {}
  local since = ledgerPeriod and (ns.now() - ledgerPeriod * 86400) or nil
  local totals = ns.flipTotals(since, ledgerChar)
  footer.status:SetText(string.format(L("In %s   Spent %s   Profit %s   Cut %s"), ns.ownMoney(totals.net), ns.ownMoney(totals.bought), signed(totals.profit), ns.ownMoney(totals.fees))
    .. (ledgerChar and ("   |cffd4b038" .. shortChar(ledgerChar) .. "|r") or ""))
  if footer.charButton then footer.charButton:SetLabel(ledgerChar and shortChar(ledgerChar) or L("All characters")) end
  if ledgerView == "item" and itemOpen then return drawItemPage() end
  if ledgerView == "resale" then
    setHeaders(L("Bought"), L("Sold"), L("Profit"))
    for _, r in ipairs(ns.flipReport(since, ledgerChar)) do
      if matches(r.id) then
        local id = r.id
        data[#data + 1] = {
          id = id, name = qualityName(id),
          a = r.boughtQty > 0 and (r.boughtQty .. " @ " .. ns.money(r.avgBuy)) or "-",
          b = r.soldQty > 0 and (r.soldQty .. " @ " .. ns.money(r.avgSell)) or "-",
          c = r.soldQty > 0 and signed(r.profit) or "|cff9d9d9d" .. L("unsold") .. "|r",
          hint = resaleHint(r),
          onClick = function() itemOpen = id; ledgerView = "item"; scrollOffset = 0; ns.redraw() end,
          sort = { name = ns.itemName(id) or "", a = r.boughtCost, b = r.soldQty, c = r.profit },
        }
      end
    end
    applySort()
    list.emptyText = L("No buys or sales in this period yet.")
  elseif ledgerView == "chars" then
    setHeaders(L("In"), L("Spent"), L("Profit"), L("Character"))
    for _, t in ipairs(ns.characterReport(since)) do
      local key = t.key
      data[#data + 1] = { noIcon = true, indent = 8, name = shortChar(key), a = ns.ownMoney(t.net), b = ns.ownMoney(t.bought), c = signed(t.profit),
        hint = string.format(L("%d sold, %d bought. House cut %s. Click to see only this character."), t.soldCount, t.boughtCount, ns.ownMoney(t.fees)),
        onClick = function() ledgerChar = key; ledgerView = "resale"; scrollOffset = 0; ns.redraw() end }
    end
    list.emptyText = L("Nothing recorded in this period yet.")
  elseif ledgerView == "alts" then
    setHeaders(L("Level"), L("Gold"), L("Professions"), L("Character"))
    local total = 0
    for _, t in ipairs(ns.altsReport()) do
      total = total + (t.money or 0)
      local colors = type(RAID_CLASS_COLORS) == "table" and t.class and RAID_CLASS_COLORS[t.class]
      local hex = type(colors) == "table" and type(colors.colorStr) == "string" and colors.colorStr or "ffe0e0e0"
      local hint = {}
      if t.zone then hint[#hint + 1] = t.zone end
      if t.rested and t.rested > 0 then hint[#hint + 1] = string.format(L("Rested: %d%% of a level"), t.rested) end
      if t.placeholder then hint[#hint + 1] = L("GoldCandle has not run on this character yet: turn it on for all characters at character select (AddOns).")
      elseif type(t.other) == "string" then hint[#hint + 1] = string.format(L("Another WoW account (%s), from the Guilded companion."), t.other) end
      hint[#hint + 1] = string.format(L("Last played %s"), ns.ago(t.seen))
      hint[#hint + 1] = ns.profText(t.profs)
      if t.mail > 0 then hint[#hint + 1] = string.format(L("%d mails waiting (%d run out within 3 days)"), t.mail, t.expiring) end
      if t.auctions > 0 then hint[#hint + 1] = string.format(L("%d auctions up"), t.auctions) end
      data[#data + 1] = { noIcon = true, indent = 8, name = "|c" .. hex .. t.name .. "|r" .. (t.expiring > 0 and "  |cffe05050" .. L("mail") .. "|r" or "")
          .. (t.other and ("  |cff9d9d9d" .. (t.placeholder and L("not seen yet") or L("other account")) .. "|r") or ""),
        a = t.level and tostring(t.level) or "?", b = t.money and ns.ownMoney(t.money) or "?", c = ns.profText(t.profs, true),
        hint = table.concat(hint, "\n"),
        sort = { name = t.name, a = t.level or 0, b = t.money or 0, c = (t.profs[1] and t.profs[1].rank) or 0 } }
    end
    applySort()
    if #data <= 1 then
      data[#data + 1] = { noIcon = true, indent = 8, name = "|cff9d9d9d" .. L("Only characters with GoldCandle on show here: at character select, AddOns, tick GoldCandle for all characters, then log in on each once. The Guilded companion adds your other WoW account's characters by itself.") .. "|r" }
    end
    footer.status:SetText(string.format(L("All characters: %s"), ns.ownMoney(total)))
    list.emptyText = L("Log in on each character once so GoldCandle knows it.")
  elseif ledgerView == "sales" or ledgerView == "buys" then
    setHeaders(L("Qty"), L("Total"), ledgerView == "sales" and L("Buyer") or L("Seller"))
    local rows = ns.db().ledger[ledgerView]
    for i = #rows, 1, -1 do
      local r = rows[i]
      local id = r.i or ns.idFromName(r.n)
      if (not since or (r.t or 0) >= since) and matches(id, r.n) and (not ledgerChar or r.c == ledgerChar) then
        data[#data + 1] = { id = id, name = id and qualityName(id, r.n) or (r.n or "?"), a = r.quantityUnknown and "?" or "x" .. (r.q or 1), b = ns.money(r.gross or r.total or (r.p and r.p * (r.q or 1))),
          c = "|cffb0b0b0" .. tostring(r.o or r.s or "") .. "|r", hint = string.format("%s, %s", shortChar(r.c), ns.ago(r.t)),
          onClick = id and function() itemOpen = id; ledgerView = "item"; scrollOffset = 0; ns.redraw() end or nil }
      end
      if #data >= 500 then break end
    end
    list.emptyText = L("Nothing recorded in this period yet.")
  else
    setHeaders("", "", L("Gold"), L("Day"))
    local days = math.min(ledgerPeriod or 90, 90)
    local history = ns.goldHistory(days)
    local top = 0
    for _, v in ipairs(history) do if v and v > top then top = v end end
    for i = #history, 1, -1 do
      local v = history[i]
      if v then
        local ago = #history - i
        data[#data + 1] = { noIcon = true, indent = 8, name = ago == 0 and L("Today") or ago == 1 and L("Yesterday") or string.format(L("%d days ago"), ago),
          bar = top > 0 and v / top or 0, c = ns.ownMoney(v) }
      end
    end
    local chars = {}
    for key, c in pairs(ns.db().chars) do if c.money then chars[#chars + 1] = { key, c.money } end end
    table.sort(chars, function(a, b) return a[2] > b[2] end)
    local first = history[1]
    footer.status:SetText(string.format(L("All characters: %s"), ns.ownMoney(ns.totalGold())) .. (first and string.format(L("   %d days: %s"), days, ns.ownMoney(ns.totalGold() - first)) or ""))
    for _, c in ipairs(chars) do data[#data + 1] = { noIcon = true, indent = 8, name = "|cff9d9d9d" .. c[1] .. "|r", c = ns.ownMoney(c[2]) } end
    local stock, priced, unpriced = ns.stockValue()
    if priced > 0 or unpriced > 0 then
      table.insert(data, 1, { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Stock in this market") .. "|r", c = "|cffd4b038" .. ns.ownMoney(stock) .. "|r",
        hint = string.format(L("Recorded snapshots \194\183 %d priced units \194\183 %d unpriced"), priced, unpriced) })
    end
    list.emptyText = L("Gold is recorded as you play each character.")
  end
end

-- Next character filter: all, then each character with ledger rows.
function ns.cycleLedgerChar()
  local chars = ns.ledgerCharacters()
  local nextKey = nil
  if not ledgerChar then nextKey = chars[1]
  else
    for i, k in ipairs(chars) do if k == ledgerChar then nextKey = chars[i + 1] end end
  end
  ledgerChar = nextKey
  scrollOffset = 0
  ns.redraw()
end
function ns.setLedgerView(viewName, id, char)
  ledgerView, itemOpen = viewName, id
  if char ~= nil then ledgerChar = char or nil end
  scrollOffset = 0
end

-- A box with text to copy (Ctrl+C), for the CSV export.
local copyBox
function ns.showCopy(title, text)
  if not copyBox then
    copyBox = CreateFrame("Frame", "GoldCandleCopy", UIParent, "BackdropTemplate")
    copyBox:SetSize(440, 300)
    copyBox:SetPoint("CENTER")
    copyBox:SetFrameStrata("DIALOG")
    setBackdrop(copyBox)
    copyBox:EnableMouse(true)
    copyBox.title = copyBox:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    copyBox.title:SetPoint("TOPLEFT", 12, -10)
    local close = CreateFrame("Button", nil, copyBox, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    local scroll = CreateFrame("ScrollFrame", nil, copyBox, "UIPanelScrollFrameTemplate")
    scroll:SetPoint("TOPLEFT", 12, -32)
    scroll:SetPoint("BOTTOMRIGHT", -30, 12)
    local edit = CreateFrame("EditBox", nil, scroll)
    edit:SetMultiLine(true)
    edit:SetFontObject("ChatFontNormal")
    edit:SetWidth(390)
    edit:SetAutoFocus(false)
    edit:SetScript("OnEscapePressed", function() copyBox:Hide() end)
    scroll:SetScrollChild(edit)
    copyBox.edit = edit
    if UISpecialFrames then table.insert(UISpecialFrames, "GoldCandleCopy") end
  end
  copyBox.title:SetText(title .. "  |cff9d9d9d" .. L("Ctrl+C to copy") .. "|r")
  copyBox.edit:SetText(text)
  copyBox:Show()
  copyBox.edit:SetFocus()
  copyBox.edit:HighlightText()
end

function ns.exportLedger()
  local since = ledgerPeriod and (ns.now() - ledgerPeriod * 86400) or nil
  local kind = ledgerView == "resale" and "resale" or "all"
  ns.showCopy(L("Ledger CSV"), ns.ledgerCSV(kind, since, ledgerChar))
end

-- Stock: what your characters hold, how long it has sat, dead stock first.
local function stockHint(info)
  local lines = { ns.statusTag(info.status) }
  lines[#lines + 1] = string.format(L("Held %d. Average age %.1f days, oldest %.1f days."), info.total, info.avgAge, info.oldest)
  local chars = {}
  for key, where in pairs(info.where or {}) do
    local n = 0
    for _, v in pairs(where) do n = n + v end
    chars[#chars + 1] = shortChar(key) .. " " .. n
  end
  table.sort(chars)
  if #chars > 0 then lines[#lines + 1] = table.concat(chars, ", ") end
  if info.unitCost then lines[#lines + 1] = string.format(L("Cost %s each, market %s."), ns.money(info.unitCost), info.market and ns.money(info.market) or "?") end
  for _, l in ipairs(ns.lessonLines(info.lesson, info)) do lines[#lines + 1] = l end
  lines[#lines + 1] = "|cff9d9d9d" .. L("Click for the item's page.") .. "|r"
  return table.concat(lines, "\n")
end

local function drawStock()
  data = {}
  setHeaders(L("Qty"), L("Age"), L("Value"))
  local stock = ns.stockList(stockFilter, stockChar)
  local total, deadN, deadValue = 0, 0, 0
  for _, info in ipairs(ns.stockList("all", stockChar)) do
    total = total + info.value
    if info.status == "dead" then deadN, deadValue = deadN + 1, deadValue + info.value end
  end
  for _, info in ipairs(stock) do
    if matches(info.id) then
      local id = info.id
      data[#data + 1] = { id = id, name = qualityName(id) .. "  " .. ns.statusTag(info.status), a = tostring(info.qty),
        b = string.format(L("%d d"), math.floor(info.avgAge + 0.5)), c = info.value > 0 and ns.money(info.value) or "-",
        hint = stockHint(info), mark = info.status == "dead",
        onClick = function() ledgerView, itemOpen = "item", id; view = "ledger"; scrollOffset = 0; ns.redraw() end,
        sort = { name = ns.itemName(id) or "", a = info.qty, b = info.avgAge, c = info.value } }
    end
  end
  applySort()
  footer.status:SetText(string.format(L("Stock %s at market.   Dead: %d items, %s."), ns.money(total), deadN, ns.money(deadValue))
    .. (stockChar and ("   |cffd4b038" .. shortChar(stockChar) .. "|r") or ""))
  footer.stockChar:SetLabel(stockChar and shortChar(stockChar) or L("All characters"))
  list.emptyText = stockFilter == "all" and L("Nothing held yet. Open each character's bank once so GoldCandle knows what is there.") or L("Nothing here. Good.")
end

function ns.cycleStockChar()
  local chars = ns.stockCharacters()
  local nextKey = nil
  if not stockChar then nextKey = chars[1]
  else for i, k in ipairs(chars) do if k == stockChar then nextKey = chars[i + 1] end end end
  stockChar = nextKey
  scrollOffset = 0
  ns.redraw()
end
function ns.setStockFilter(f, char) stockFilter = f or "all"; if char ~= nil then stockChar = char or nil end; scrollOffset = 0 end

-- Auctions --------------------------------------------------------------------------------

-- "in 2 d", "in 5 h", "ended": when something runs out.
local function timeLeft(at)
  if type(at) ~= "number" then return "" end
  local d = at - ns.now()
  if d <= 0 then return "|cff9d9d9d" .. L("ended") .. "|r" end
  local textLeft = d >= 86400 and string.format(L("in %d d"), math.floor(d / 86400 + 0.5)) or string.format(L("in %d h"), math.max(1, math.floor(d / 3600 + 0.5)))
  if d < 3 * 86400 then return "|cffe0a040" .. textLeft .. "|r" end
  return textLeft
end
ns.timeLeft = timeLeft

local LISTING_STATE = {
  under = { "|cffe05050", "Undercut" }, lowest = { "|cff40c040", "Lowest" }, unknown = { "|cff9d9d9d", "Not checked" },
  sold = { "|cffd4b038", "Sold" }, ended = { "|cff9d9d9d", "Ended" },
}
local function stateTag(state) local s = LISTING_STATE[state] or LISTING_STATE.unknown; return s[1] .. L(s[2]) .. "|r" end

local function drawAuctions()
  data = {}
  setHeaders(L("Qty"), L("Each"), L("Status"), L("Your auctions"))
  local byChar, order = {}, {}
  for _, r in ipairs(ns.allListings(auctionChar)) do
    if matches(r.id) then
      if not byChar[r.key] then byChar[r.key] = {}; order[#order + 1] = r.key end
      table.insert(byChar[r.key], r)
    end
  end
  table.sort(order, function(a, b) if a == ns.charKey() then return true elseif b == ns.charKey() then return false end return a < b end)
  for _, key in ipairs(order) do
    local rows = byChar[key]
    local c = ns.db().chars[key]
    local seen = c and c.listings and c.listings.at
    data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. shortChar(key) .. "|r  |cff9d9d9d" .. string.format(L("seen %s"), ns.ago(seen)) .. "|r", c = string.format(L("%d listings"), #rows) }
    for _, r in ipairs(rows) do
      local id, mine = r.id, key == ns.charKey()
      local hint
      if r.state == "under" then hint = string.format(L("Someone lists it at %s, under your %s. Cancel it and post again (Cancel tab)."), ns.money(r.lowest), ns.money(r.p))
      elseif r.state == "sold" then hint = L("Sold: the gold waits in the mail.")
      elseif r.state == "unknown" then hint = L("No price seen since it was listed: a scan at the auction house checks it.") end
      data[#data + 1] = { id = id, link = r.link, name = qualityName(id), a = tostring(r.q), b = r.p and ns.money(r.p) or "-",
        c = stateTag(r.state) .. ((r.state ~= "sold" and r.exp) and ("  " .. timeLeft(r.exp)) or ""), hint = hint, mark = r.state == "under",
        onClick = function()
          if mine and ns.ahOpen and r.state == "under" then ns.selectView("cancel")
          else ledgerView, itemOpen = "item", id; view = "ledger"; scrollOffset = 0; ns.redraw() end
        end }
    end
  end
  local t = ns.listingTotals()
  footer.status:SetText(string.format(L("%d auctions up, worth %s.   Undercut: %d.   Sold, gold in the mail: %d."), t.count, ns.money(t.value), t.under, t.sold))
  footer.auctionChar:SetLabel(auctionChar and shortChar(auctionChar) or L("All characters"))
  list.emptyText = L("No auctions seen yet. Each character's auctions are saved when it opens the auction house.")
end

function ns.cycleAuctionChar()
  local keys, seen = {}, {}
  for _, r in ipairs(ns.allListings()) do if not seen[r.key] then seen[r.key] = true; keys[#keys + 1] = r.key end end
  table.sort(keys)
  local nextKey = nil
  if not auctionChar then nextKey = keys[1] else for i, k in ipairs(keys) do if k == auctionChar then nextKey = keys[i + 1] end end end
  auctionChar = nextKey
  scrollOffset = 0
  ns.redraw()
end

-- Mail ----------------------------------------------------------------------------------------

local MAIL_KIND = {
  sale = { "|cff40c040", "Sale" }, expired = { "|cffe0a040", "Expired" }, cancelled = { "|cffe0a040", "Cancelled" },
  won = { "|cff40c0ff", "Won" }, outbid = { "|cff9d9d9d", "Outbid" }, cod = { "|cffe05050", "Cash on delivery" },
  alt = { "|cffd4b038", "From an alt" }, guild = { "|cff40ff40", "From a guildmate" }, other = { "|cffb0b0b0", "Mail" },
}
local function kindTag(kind) local k = MAIL_KIND[kind] or MAIL_KIND.other; return k[1] .. L(k[2]) .. "|r" end

local function itemsText(items)
  local parts = {}
  for i, item in ipairs(items or {}) do
    if i > 3 then parts[#parts + 1] = string.format(L("+%d more"), #items - 3); break end
    parts[#parts + 1] = (ns.itemName(item[1]) or ("item " .. tostring(item[1]))) .. (item[2] and item[2] > 1 and (" x" .. item[2]) or "")
  end
  return table.concat(parts, ", ")
end

local function drawInbox()
  setHeaders(L("Items"), L("Gold"), L("Runs out"), L("Every mailbox"))
  local rows = ns.allMail(function(mail, key) return (mailCharFilter == nil or key == mailCharFilter) end)
  local lastKey
  table.sort(rows, function(a, b)
    if a.key ~= b.key then return a.key < b.key end
    return (a.mail.exp or math.huge) < (b.mail.exp or math.huge)
  end)
  for _, row in ipairs(rows) do
    local m = row.mail
    if row.key ~= lastKey then
      lastKey = row.key
      data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. shortChar(row.key) .. "|r  |cff9d9d9d" .. string.format(L("seen %s"), ns.ago(row.seen)) .. "|r" }
    end
    local first = m.items and m.items[1]
    local label = kindTag(ns.shownMailKind(m)) .. "  " .. (m.transit and ("|cff9d9d9d" .. L("on its way") .. "|r ") or "") .. (m.s or "")
    local count = 0
    for _, item in ipairs(m.items or {}) do count = count + (item[2] or 1) end
    local soon = m.exp and (m.m or 0) + count > 0 and not ns.mailGone(m) and m.exp - ns.now() < 3 * 86400
    data[#data + 1] = { id = first and first[1] or nil, icon = not first and "Interface\\Icons\\INV_Letter_15" or nil, name = label,
      a = count > 0 and tostring(count) or "", b = (m.m or 0) > 0 and ns.ownMoney(m.m) or (m.cod and ("|cffe05050" .. ns.money(m.cod) .. "|r") or ""),
      c = timeLeft(m.exp), mark = soon,
      hint = (m.j and (m.j .. "\n") or "") .. (count > 0 and itemsText(m.items) or L("No items.")) .. (soon and ("\n|cffe05050" .. L("Runs out soon: take it, or it goes back to its sender (auction house mail is lost).") .. "|r") or "") }
  end
  local t = ns.mailTotals()
  footer.status:SetText(string.format(L("%d mails on %d characters: %s and %d items waiting.   Running out within 3 days: %d."), t.mails, t.chars, ns.ownMoney(t.money), t.items, t.expiring))
  list.emptyText = L("No mail seen yet. Each character's mailbox is saved when it opens a mailbox.")
end

local function drawSent()
  setHeaders(L("Items"), L("Gold"), L("When"), L("Mail you sent"))
  for _, e in ipairs(ns.mailStore().sent) do
    if mailCharFilter == nil or e.c == mailCharFilter or e.alt == mailCharFilter then
      local count = 0
      for _, item in ipairs(e.items or {}) do count = count + (item[2] or 1) end
      local first = e.items and e.items[1]
      data[#data + 1] = { id = first and first[1] or nil, icon = not first and "Interface\\Icons\\INV_Letter_15" or nil,
        name = string.format(L("%s to %s"), shortChar(e.c), e.to or "?") .. ((e.alt or ns.charByName(e.to)) and ("  |cffd4b038" .. L("alt") .. "|r") or ""),
        a = count > 0 and tostring(count) or "", b = (e.m or 0) > 0 and ns.money(e.m) or (e.cod and ("|cffe05050" .. ns.money(e.cod) .. "|r") or ""),
        c = ns.ago(e.t), hint = (e.j and (e.j .. "\n") or "") .. (count > 0 and itemsText(e.items) or L("No items.")) }
    end
  end
  footer.status:SetText(string.format(L("%d mails sent. Items sent to your own characters count in their stock at once."), #ns.mailStore().sent))
  list.emptyText = L("Nothing sent yet. Mail you send is logged here.")
end

-- Where each group's items go: click a row for the next character, right-click for nobody.
local function drawBanker()
  setHeaders("", "", L("Send to"), L("Banker"))
  local m = ns.mailStore()
  local chars = ns.myCharacters()
  local function cycle(current)
    if #chars == 0 then return nil end
    for i, c in ipairs(chars) do if current and c.name:lower() == current:lower() then return chars[i + 1] and chars[i + 1].name or nil end end
    return chars[1].name
  end
  local hint = L("Click: next character. Right-click: nobody. At a mailbox, Fill mail puts these items on the Send page; you press Send.")
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Banker: every grouped item") .. "|r", c = m.banker or ("|cff9d9d9d" .. L("nobody") .. "|r"), hint = hint,
    onClick = function() ns.setMailTo(nil, cycle(m.banker)) end, onRightClick = function() ns.setMailTo(nil, nil) end }
  local tops, seen = {}, {}
  for path in pairs(ns.db().groups) do
    local top = path:match("^([^`]+)") or path
    if not seen[top] then seen[top] = true; tops[#tops + 1] = top end
  end
  table.sort(tops)
  for _, top in ipairs(tops) do
    local to = m.to[top]
    local shown = to == false and ("|cffe05050" .. L("keep here") .. "|r") or to or ("|cff9d9d9d" .. (m.banker and string.format(L("banker (%s)"), m.banker) or L("nobody")) .. "|r")
    data[#data + 1] = { noIcon = true, indent = 16, name = top, c = shown, hint = hint,
      onClick = function() ns.setMailTo(top, cycle(type(to) == "string" and to or nil)) end,
      onRightClick = function() if to == false then ns.setMailTo(top, nil) else ns.setMailTo(top, false) end end }
  end
  local plan, order = ns.mailPlan()
  local parts = {}
  for _, to in ipairs(order) do parts[#parts + 1] = string.format("%s %d", to, #plan[to]) end
  footer.status:SetText(#parts > 0 and (L("In these bags to mail: ") .. table.concat(parts, ", ")) or L("Nothing in these bags to mail."))
  list.emptyText = ""
end

function ns.cycleMailChar()
  local keys = {}
  for key in pairs(ns.db().chars) do keys[#keys + 1] = key end
  table.sort(keys)
  local nextKey = nil
  if not mailCharFilter then nextKey = keys[1] else for i, k in ipairs(keys) do if k == mailCharFilter then nextKey = keys[i + 1] end end end
  mailCharFilter = nextKey
  scrollOffset = 0
  ns.redraw()
end

local function drawMail()
  data = {}
  if mailView == "sent" then drawSent() elseif mailView == "banker" then drawBanker() else drawInbox() end
  footer.mailChar:SetLabel(mailCharFilter and shortChar(mailCharFilter) or L("All characters"))
end
function ns.setMailView(v) mailView = v or "inbox"; scrollOffset = 0 end

-- Craft ---------------------------------------------------------------------------------------

local COLOR_HEX = { orange = "|cffff8040", yellow = "|cffffff00", green = "|cff40c040", grey = "|cff808080" }
local HOW_TEXT = { buy = "buy", merchant = "merchant", craft = "craft", auction = "auction", vendor = "vendor", disenchant = "disenchant" }
local dealsCache, dealsAt = nil, -100

local function drawProfits()
  setHeaders(L("Cost"), L("Worth"), L("Profit"), L("Your crafts"))
  local rows = ns.craftProfits()
  for _, r in ipairs(rows) do
    if matches(r.key) then
      local key = r.key
      local hint = { table.concat(ns.craftBreakdown(key), "\n") }
      hint[#hint + 1] = string.format(L("Best sold to: %s (%s)."), L(HOW_TEXT[r.how] or "auction"), ns.money(r.value))
      local e = ns.priceEntry(key)
      if e and e.min then hint[#hint + 1] = string.format(L("Cheapest listing: %s."), ns.money(e.min)) end
      if r.speed then hint[#hint + 1] = string.format(L("Sells about %.1f a day."), r.speed) end
      local who = {}
      for _, k in ipairs(ns.craftersOf(key)) do who[#who + 1] = shortChar(k) end
      if #who > 0 then hint[#hint + 1] = L("Crafted by: ") .. table.concat(who, ", ") end
      hint[#hint + 1] = "|cff9d9d9d" .. L("Click to pick it, then Queue 1 or Queue 5 below.") .. "|r"
      data[#data + 1] = { id = key, name = qualityName(key) .. (r.speed and string.format("  |cff9d9d9d%.1f/" .. L("day") .. "|r", r.speed) or ""),
        a = r.cost and ns.money(r.cost) or ("|cff9d9d9d" .. L("no price") .. "|r"), b = ns.money(r.value), c = r.profit and plainSigned(r.profit) or "-",
        hint = table.concat(hint, "\n"), mark = r.profit and r.profit > 0 and r.speed and r.speed >= 1,
        selected = craftPick ~= nil and craftPick.view == "profit" and craftPick.key == key,
        onClick = function() craftPick = { view = "profit", key = key }; ns.redraw() end,
        sort = { name = ns.itemName(key) or "", a = r.cost or 0, b = r.value or 0, c = r.profit or -math.huge } }
    end
  end
  applySort()
  local good = 0
  for _, r in ipairs(rows) do if r.profit and r.profit > 0 then good = good + 1 end end
  footer.status:SetText(string.format(L("%d recipes known, %d make a profit."), #rows, good))
  list.emptyText = L("No recipes yet. Open each profession window once on each character so GoldCandle knows what you can craft.")
end

local function drawQueue()
  setHeaders(L("Crafts"), L("Cost"), L("Crafter"), L("Craft queue"))
  local total, worth = 0, 0
  for _, e in ipairs(ns.craftStore().queue) do
    local r = ns.recipe(e.key)
    local made = r and r.made or 1
    local cost = ns.craftCost(e.key)
    if cost then total = total + cost * made * e.n end
    if e.key > 0 then worth = worth + ns.craftValue(e.key) * made * e.n end
    local who = ns.craftersOf(e.key)[1]
    data[#data + 1] = { id = e.key > 0 and e.key or nil, icon = e.key < 0 and "Interface\\Icons\\Trade_Engraving" or nil, name = e.key > 0 and qualityName(e.key) or ns.recipeName(e.key),
      a = tostring(e.n), b = cost and ns.money(cost * made * e.n) or "-",
      c = who and (who == ns.charKey() and ("|cff40c040" .. shortChar(who) .. "|r") or shortChar(who)) or ("|cffe05050" .. L("nobody") .. "|r"),
      hint = L("Click: one less. Right-click: take it off the queue.") .. (who and who ~= ns.charKey() and ("\n" .. string.format(L("Log on %s to craft it."), shortChar(who))) or ""),
      onClick = function() ns.unqueue(e.key, 1) end, onRightClick = function() ns.unqueue(e.key) end }
  end
  footer.status:SetText(string.format(L("Queue costs %s and is worth %s: %s."), ns.money(total), ns.money(worth), plainSigned(worth - total)))
  list.emptyText = L("Nothing queued. Pick a craft in Profit and press Queue 1, or Queue all profitable.")
end

-- Your shopping lists (/gc list, or pasted from the app) under the craft queue's needs: a click on a list runs it.
local listArmed, listArmedAt
local function drawLists()
  local names = {}
  for name, l in pairs(ns.shoppingLists()) do if type(l) == "table" then names[#names + 1] = name end end
  table.sort(names)
  if #data == 0 and #names > 0 then footer.status:SetText(L("Click a list to search what it still wants at the auction house.")) end
  for _, name in ipairs(names) do
    local rows, left, cost = {}, 0, 0
    for id, entry in pairs(ns.shoppingLists()[name]) do
      if type(entry) == "table" then
        local limit, want = ns.listLimit(id, entry), ns.listLeft(entry, id)
        if want > 0 then left, cost = left + 1, cost + want * (limit or 0) end
        rows[#rows + 1] = { id = id, entry = entry, limit = limit, left = want }
      end
    end
    table.sort(rows, function(a, b)
      local x, y = a.left * (a.limit or 0), b.left * (b.limit or 0)
      if x ~= y then return x > y end
      return a.id < b.id
    end)
    data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. name .. "|r",
      c = left > 0 and string.format(L("%d to buy, up to %s"), left, ns.money(cost)) or ("|cff40c040" .. L("ok") .. "|r"),
      hint = L("Click: search this list at the auction house. Right-click twice: delete the list."),
      onClick = function() ns.runList(name) end,
      onRightClick = function()
        local nowT = GetTime and GetTime() or 0
        if listArmed == name and nowT - listArmedAt < 5 then
          ns.shoppingLists()[name] = nil
          listArmed = nil
          ns.redraw()
        else
          listArmed, listArmedAt = name, nowT
          ns.tell(string.format(L("Right-click %s again to delete this list."), name))
        end
      end }
    for _, r in ipairs(rows) do
      if matches(r.id) then
        local e = r.entry
        local hint = { r.limit and string.format(L("Limit per unit %s"), ns.money(r.limit)) or L("no price") }
        if e.once then hint[#hint + 1] = string.format(L("You had %d when you pasted the list and bought %d through it."), e.held or 0, e.got or 0) end
        data[#data + 1] = { id = r.id, name = qualityName(r.id), a = tostring(e.qty or 200), b = e.once and tostring((e.held or 0) + (e.got or 0)) or "-",
          c = r.left > 0 and (r.left .. (r.limit and ("  " .. ns.money(r.left * r.limit)) or "")) or ("|cff40c040" .. L("ok") .. "|r"),
          hint = table.concat(hint, "\n"), mark = r.left > 0 }
      end
    end
  end
end

local function drawShopping()
  setHeaders(L("Need"), L("Have"), L("To buy"), L("Shopping list"))
  local spend = 0
  for _, row in ipairs(ns.shoppingList()) do
    if matches(row.id) then
      local hint = {}
      for key, units in pairs(row.where) do hint[#hint + 1] = string.format(L("%d on %s: mail them to the crafter."), units, shortChar(key)) end
      if row.usedBy and #row.usedBy > 0 then
        local names = {}
        for _, u in ipairs(row.usedBy) do names[#names + 1] = u.n .. " " .. ns.recipeName(u.key) end
        hint[#hint + 1] = string.format(L("For your queued crafts: %s. Take one off in Queue (right-click) to drop it from this list."), table.concat(names, ", "))
      end
      if row.cost then hint[#hint + 1] = string.format(L("%s each (%s)."), ns.money(row.cost), L(HOW_TEXT[row.how] or "buy")) end
      if row.buy > 0 and row.cost then spend = spend + row.buy * row.cost end
      data[#data + 1] = { id = row.id, name = qualityName(row.id), a = tostring(row.need), b = tostring(row.have),
        c = row.buy > 0 and (row.buy .. (row.cost and ("  " .. ns.money(row.buy * row.cost)) or "")) or ("|cff40c040" .. L("ok") .. "|r"),
        hint = table.concat(hint, "\n"), mark = row.buy > 0 }
    end
  end
  footer.status:SetText(string.format(L("To buy: about %s. Bags, bank and mail of all your characters count."), ns.money(spend)))
  list.emptyText = L("Nothing to buy: the queue is empty or you hold everything.")
  drawLists()
end

local RECIPE_FROM_TEXT = {
  cheapest = "Recipes from a merchant or the auction house, whichever is cheaper",
  vendor = "Recipes from merchants only", auction = "Recipes from the auction house only",
}
local SOURCE_TAG = { trainer = "|cff40c0ff", vendor = "|cffffd100", auction = "|cffd4b038" }
-- Level up shows the profession whose window is open (once each time one opens; the button below
-- still switches), and otherwise the one last shown.
local function followOpenProfession()
  local open = ns.professionIndex and ns.professionIndex.prof
  if open == followedProf then return end
  followedProf = open
  local profs = type(ns.char().prof) == "table" and ns.char().prof or nil
  if open and profs and type(profs[open]) == "table" and craftProf ~= open then
    craftProf = open
    if craftPick and craftPick.view == "level" then craftPick = nil end
  end
end

local function drawLevel()
  local profs = ns.myProfessions()
  followOpenProfession()
  if not craftProf or not ns.char().prof or not ns.char().prof[craftProf] then craftProf = profs[1] end
  footer.craftProf:SetLabel(craftProf and (craftProf .. " " .. (ns.char().prof[craftProf].rank or "?")) or L("No profession"))
  setHeaders(L("Skill"), L("Crafts"), L("Cost"), L("Cheapest route"))
  if not craftProf then
    footer.status:SetText("")
    list.emptyText = L("Open a profession window on this character first.")
    return
  end
  local segments, totals = ns.levelRoute(craftProf)
  if footer.craftRoute then footer.craftRoute:SetLabel(string.format(L("Queue the whole route: %d steps"), #segments)) end
  data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. L(RECIPE_FROM_TEXT[ns.recipeFrom()]) .. "|r",
    hint = L("Click to change where the route buys recipes. What a trainer teaches is always learned there."),
    onClick = function() ns.cycleRecipeFrom(); craftPick = nil; ns.redraw() end }
  local picked = craftPick ~= nil and craftPick.view == "level" and craftPick or nil
  local function recipeTag(buy) return buy and ("  " .. (SOURCE_TAG[buy.how] or "") .. L(buy.how == "trainer" and "learn" or "buy recipe") .. "|r") or "" end
  for _, seg in ipairs(segments) do
    local key = seg.key
    local name = (COLOR_HEX[seg.color] or "") .. ns.recipeName(key) .. "|r" .. recipeTag(seg.buy)
    local hint = {}
    if seg.buy then hint[#hint + 1] = ns.sourceText(seg.buy) end
    hint[#hint + 1] = table.concat(ns.craftBreakdown(key), "\n")
    if seg.swapped then name = name .. "  |cff9d9d9d" .. L("your choice") .. "|r"; hint[#hint + 1] = L("You swapped this craft in. Right-click: back to the cheapest.") end
    hint[#hint + 1] = "|cff9d9d9d" .. L("Cost: materials less what a merchant pays for the result, plus the recipe. Click to pick it, then Queue this step below.") .. "|r"
    local from = seg.from
    local selected = picked ~= nil and picked.key == key and picked.from == from
    if selected then picked.n, picked.seg = seg.crafts, seg end
    data[#data + 1] = { id = key > 0 and key or nil, icon = key < 0 and "Interface\\Icons\\Trade_Engraving" or nil, name = name,
      a = seg.from .. "-" .. seg.to, b = "~" .. seg.crafts, c = ns.money(seg.cost + (seg.buy and seg.buy.price or 0)),
      hint = table.concat(hint, "\n"), mark = seg.buy ~= nil, selected = selected,
      onClick = function() craftPick = { view = "level", key = key, n = seg.crafts, from = from, seg = seg }; ns.redraw() end,
      onRightClick = seg.swapped and function() ns.swapCraft(craftProf, seg, nil); craftPick = nil; ns.redraw() end or nil }
    -- The picked step opens its two next cheapest crafts: a click swaps one in and the route is worked out again.
    for _, other in ipairs(selected and ns.levelBackups(craftProf, seg) or {}) do
      local more = other.extra > 0 and ("+" .. ns.money(other.extra)) or other.extra < 0 and ns.money(other.extra) or L("same cost")
      local lines = { other.buy and ns.sourceText(other.buy) or nil }
      lines[#lines + 1] = table.concat(ns.craftBreakdown(other.key), "\n")
      if other.to < seg.to then lines[#lines + 1] = string.format(L("It stops giving points at %d: the cheapest craft takes over there."), other.to) end
      lines[#lines + 1] = "|cff9d9d9d" .. L("Click to use it for this step. The last column is what the whole route costs more.") .. "|r"
      data[#data + 1] = { noIcon = true, indent = 40, name = L("or") .. " " .. ns.recipeName(other.key) .. recipeTag(other.buy),
        b = "~" .. other.crafts, c = more, hint = table.concat(lines, "\n"),
        onClick = function()
          ns.swapCraft(craftProf, seg, other.key)
          craftPick = { view = "level", key = other.key, n = other.crafts, from = from }
          ns.redraw()
        end }
    end
  end
  if totals and totals.points > 0 then
    footer.status:SetText(string.format(L("%s %d to %d: about %d crafts, %s in materials (%s after selling what you make) and %s in recipes."), craftProf, totals.from, totals.to, totals.crafts, ns.money(totals.spend), ns.money(totals.materials), ns.money(totals.recipes)))
  else
    footer.status:SetText(L("Visit your trainer and recipe merchants once, and scan the whole house, so the route can use the recipes you can buy."))
  end
  list.emptyText = L("No recipe you know or can buy still gives skill. Visit a trainer or recipe merchant, or scan the whole house for recipes.")
end

function ns.cycleCraftProf()
  local profs = ns.myProfessions()
  local nextProf = profs[1]
  for i, p in ipairs(profs) do if p == craftProf then nextProf = profs[i % #profs + 1] end end
  craftProf = nextProf
  if craftPick and craftPick.view == "level" then craftPick = nil end
  scrollOffset = 0
  ns.redraw()
end

local function drawDisenchant()
  setHeaders(L("Gets"), L("Sells for"), L("Gain"), L("Disenchant"))
  local rank = ns.enchantingRank()
  local bags = ns.disenchantBags()
  if #bags > 0 then data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. L("In your bags") .. "|r" } end
  for _, item in ipairs(bags) do
    local blocked = rank and item.skill and rank < item.skill
    data[#data + 1] = { id = item.id, link = item.link, name = qualityName(item.id) .. (blocked and ("  |cffe05050" .. string.format(L("needs %d"), item.skill) .. "|r") or ""),
      a = ns.money(item.value), b = ns.money(item.sell), c = plainSigned(item.gain), dim = blocked }
  end
  local nowT = GetTime and GetTime() or 0
  if not dealsCache or nowT - dealsAt > 30 then dealsCache, dealsAt = ns.disenchantDeals(), nowT end
  if #dealsCache > 0 then
    data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. L("On the auction house") .. "|r",
      hint = L("Gear the last scans saw listed under what it disenchants into. Buy at the house searches and buys them.") }
  end
  for i, d in ipairs(dealsCache) do
    if i > 80 then break end
    if matches(d.id) then
      data[#data + 1] = { id = d.id, name = qualityName(d.id) .. (d.skill and ("  |cff9d9d9d" .. string.format(L("needs %d"), d.skill) .. "|r") or ""),
        a = ns.money(d.value), b = ns.money(d.price), c = plainSigned(d.profit), hint = string.format(L("Seen %s."), ns.ago(d.seen)) }
    end
  end
  footer.status:SetText((rank and string.format(L("Enchanting %d."), rank) or L("No enchanting on this character (open its profession window if it has it).")) .. "  "
    .. L("Results follow the classic disenchant table, valued at today's market."))
  list.emptyText = L("Nothing worth disenchanting. Scan the whole house to find gear listed under its disenchant value.")
end

-- Favor: Merchant's Favor and the merchant factions (Favor.lua has the data and the sums).
local function section(text, hint) data[#data + 1] = { noIcon = true, indent = 4, name = "|cffd4b038" .. text .. "|r", hint = hint } end

local function favorText(info) return (info.confirmed and "" or "~") .. info.favor end

local function crateHint(r)
  local hint = { string.format(L("%s crate, level %d: %s Merchant's Favor once filled and handed in at the camp."), L(r.rankName), r.level, favorText(r)) }
  if not r.confirmed then hint[#hint + 1] = "|cff9d9d9d" .. L("Artisan crates: the Favor follows the other ranks but is not confirmed in game yet.") .. "|r" end
  hint[#hint + 1] = L("Fill it with any one bundle:")
  for _, b in ipairs(r.bundles) do
    local line = string.format("  %d %s: %s", b.qty, ns.itemName(b.id), b.cost and (ns.money(b.cost) .. " (" .. L(HOW_TEXT[b.how] or "buy") .. ")") or L("no price"))
    if b.have and b.have > 0 then line = line .. "  |cff40c040" .. string.format(L("you hold %d"), b.have) .. "|r" end
    if r.best and b.id == r.best.id then line = line .. "  |cffd4b038" .. L("cheapest") .. "|r" end
    hint[#hint + 1] = line
  end
  hint[#hint + 1] = r.cratePrice and string.format(L("The empty crate costs %s on the auction house."), ns.money(r.cratePrice)) or L("No price for the empty crate yet: scan the whole house.")
  return table.concat(hint, "\n")
end

local PLAN_HINT = {
  quest = "Once per character, at your faction's camp: Marcy Baker (Three Corners, Redridge) or Dokimi (west of the Crossroads, Barrens).",
  writ = "Craftsman's Writs drop from monsters and sell on the auction house. Each one asks for one crafted item and counts once per character.",
  receipt = "Forged Delivery Receipts: 15 Favor each at the camp from Friendly, used on an empty crate (any kind). No limit, so they fill whatever is left.",
}

local function drawFavor()
  local p = ns.favorPage()
  setHeaders(L("Favor"), L("Cost"), L("Per Favor"), L("Merchant's Favor"))
  local rank, nextRank = ns.rankOf(p.rep)
  if p.faction then
    section(string.format(L("%s: %s (%s of %s)"), p.faction.name, L(rank.name), ns.thousands(p.rep), ns.thousands(nextRank and nextRank.at or p.rep)),
      p.faction.saved and string.format(L("Last seen %s. Open the reputation panel to refresh it."), ns.ago(ns.now() - p.faction.saved)) or nil)
  else
    section(L("No merchant reputation on this character yet."), L("Fill a Waylaid Crate and hand it in at your faction's camp to start."))
  end

  -- Reputation: the cheapest way to the goal.
  if p.rep >= p.goal.at then
    data[#data + 1] = { noIcon = true, indent = 16, name = string.format(L("You are %s already. The Goal button below picks another rank."), L(p.goal.name)) }
  else
    section(string.format(L("Fastest way to %s: %s reputation to go"), L(p.goal.name), ns.thousands(p.goal.at - p.rep)),
      L("One-time camp quests first, then Craftsman's Writs (no Favor), then Forged Delivery Receipts for the rest. Diplomat (legacy talent) adds up to 10%."))
    for _, st in ipairs(p.steps) do
      local name, cost
      if st.kind == "quest" then
        name = L(st.name) .. "  |cff9d9d9d" .. L(st.note) .. (st.ifNotDone and (", " .. L("if not done yet")) or "") .. "|r"
        cost = "|cff40c040+" .. st.earn .. " " .. L("Favor") .. "|r"
      elseif st.kind == "writ" then
        name = string.format(L("%s Craftsman's Writs"), L(st.name))
        cost = L("their item")
      else
        name = L("Forged Delivery Receipts")
        cost = ns.thousands(st.favor) .. " " .. L("Favor")
      end
      local hint = L(PLAN_HINT[st.kind])
      if st.kind == "receipt" and st.gold and st.gold > 0 then hint = hint .. "\n" .. string.format(L("About %s in gold at the cheapest crate below, empty crates included."), ns.money(st.gold)) end
      data[#data + 1] = { noIcon = true, indent = 16, name = name, a = "+" .. ns.thousands(st.rep), b = "x" .. st.count, c = cost, hint = hint, dim = st.ifNotDone }
    end
    -- Writs come only as they drop: the same goal with receipts alone, for comparison.
    local n, favor, gold = ns.receiptsFor(p.goal.at - math.max(p.rep, ns.FAVOR_RECEIPT.rank), p.cheapest and p.cheapest.perFavor, p.emptyCrate)
    if n > 0 then
      data[#data + 1] = { noIcon = true, indent = 16, dim = true, name = L("Or receipts only, from Friendly"), a = "+" .. ns.FAVOR_RECEIPT.rep, b = "x" .. ns.thousands(n),
        c = ns.thousands(favor) .. " " .. L("Favor"),
        hint = L(PLAN_HINT.receipt) .. (gold > 0 and p.cheapest and ("\n" .. string.format(L("About %s in gold at the cheapest crate below, empty crates included."), ns.money(gold))) or "") }
    end
  end

  -- Crates already in the bags: only the fill to pay.
  local held = {}
  for _, r in ipairs(p.crates) do if r.held > 0 and matches(r.id, ns.itemInfo(r.id) or r.name) then held[#held + 1] = r end end
  if #held > 0 then
    section(L("Crates in your bags"), L("Filling costs only the bundle. Green: your characters hold enough of it."))
    for _, r in ipairs(held) do
      local ready = r.best and r.best.have >= r.best.qty
      data[#data + 1] = { id = r.id, name = qualityName(r.id, r.name) .. "  x" .. r.held, a = favorText(r),
        b = ready and ("|cff40c040" .. L("you hold it") .. "|r") or (r.fill and ns.money(r.fill) or "-"), c = r.fillPerFavor and ns.money(r.fillPerFavor) or "-",
        hint = crateHint(r), mark = ready, sort = { name = r.name, a = r.favor, b = r.fill or math.huge, c = r.fillPerFavor or math.huge } }
    end
  end

  -- Every crate, cheapest Favor first.
  section(L("Cheapest Favor: crate and fill bought today"), L("Per Favor: the crate's price plus its cheapest bundle, divided by the Favor it gives."))
  for _, r in ipairs(p.crates) do
    if matches(r.id, ns.itemInfo(r.id) or r.name) then
      data[#data + 1] = { id = r.id, name = qualityName(r.id, r.name), a = favorText(r), b = r.total and ns.money(r.total) or ("|cff9d9d9d" .. L("no price") .. "|r"),
        c = r.perFavor and ns.money(r.perFavor) or "-", hint = crateHint(r), dim = not r.perFavor, mark = p.cheapest == r,
        sort = { name = r.name, a = r.favor, b = r.total or math.huge, c = r.perFavor or math.huge } }
    end
  end

  -- Rewards: Favor still missing and what it costs at the cheapest crate.
  section(L("What Favor buys"), L("Gold: the Favor still missing, made with the cheapest crate above."))
  for _, w in ipairs(ns.FAVOR_REWARDS) do
    local need, crates, gold = ns.favorToGo(w.cost, p.favor, p.cheapest)
    local needRank = w.rank and ns.rankAt(w.rank)
    local rankText = needRank and ((p.rep >= needRank.at and "" or "|cffe05050") .. L(needRank.name) .. "|cff9d9d9d, ") or ""
    data[#data + 1] = { noIcon = true, indent = 16, name = L(w.name) .. "  |cff9d9d9d" .. rankText .. ns.thousands(w.cost) .. " " .. L("Favor") .. "|r",
      a = need == 0 and ("|cff40c040" .. L("ok") .. "|r") or ns.thousands(need), b = crates and ("x" .. crates) or "", c = gold and ns.money(gold) or "",
      hint = (w.note and (L(w.note) .. "\n") or "") .. (crates and p.cheapest and string.format(L("%d %s."), crates, p.cheapest.name) or L("Scan the whole house so GoldCandle can price the crates.")) }
  end

  if footer.favorGoal then footer.favorGoal:SetLabel(L("Goal") .. ": " .. L(p.goal.name)) end
  if p.cheapest then
    footer.status:SetText(string.format(L("You have %s Favor. Cheapest Favor: %s at %s each."), p.favor and ns.thousands(p.favor) or "?", p.cheapest.name, ns.money(p.cheapest.perFavor)))
  else
    footer.status:SetText(string.format(L("You have %s Favor. Scan the whole house to price the 30 crates and their bundles."), p.favor and ns.thousands(p.favor) or "?"))
  end
  list.emptyText = L("No crate matches the search.")
end

local function drawCraft()
  data = {}
  if craftView == "queue" then drawQueue() elseif craftView == "shopping" then drawShopping()
  elseif craftView == "level" then drawLevel() elseif craftView == "disenchant" then drawDisenchant()
  elseif craftView == "favor" then drawFavor() else drawProfits() end
  for key, frames in pairs(footer.craftOnlyFor) do for _, f in ipairs(frames) do f:SetShown(view == "craft" and key == craftView) end end
  if footer.craftBuy then footer.craftBuy:SetShown(view == "craft" and (craftView == "shopping" or craftView == "disenchant")) end
  ns.placeDisenchantButton(view == "craft" and craftView == "disenchant")
end

-- The Disenchant next button is a secure button (the game allows the cast only from one). It hangs
-- on UIParent, never on this window, so the window can still close in combat; it is placed over the
-- footer out of combat and hidden when combat starts.
local deButton
function ns.placeDisenchantButton(shown)
  if ns.inCombat() then return end
  if not shown or not window or not window:IsShown() then if deButton then deButton:Hide() end return end
  if not deButton then
    if not ns.makeDisenchantButton then return end
    deButton = ns.makeDisenchantButton(UIParent, 150, 22)
    setBackdrop(deButton, { 0.30, 0.23, 0.05, 1 }, GOLD)
    deButton.text = deButton:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    deButton.text:SetPoint("CENTER")
    deButton.text:SetText(L("Disenchant next"))
    deButton:SetFrameStrata("DIALOG")
  end
  local left, bottom, scale = window:GetLeft(), window:GetBottom(), window:GetEffectiveScale()
  local parentScale = UIParent:GetEffectiveScale()
  if type(left) ~= "number" or type(bottom) ~= "number" or type(scale) ~= "number" or type(parentScale) ~= "number" or parentScale <= 0 then return end
  deButton:SetScale(scale / parentScale)
  deButton:ClearAllPoints()
  deButton:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", left + 170, bottom + 12)
  deButton:Show()
end
ns.on("PLAYER_REGEN_DISABLED", function() if deButton then deButton:Hide() end end)
function ns.setCraftView(v) craftView = v or "profit"; scrollOffset = 0 end

-- Queues the recipe picked in Profit (n crafts) or the Level up step picked (its crafts).
function ns.queuePicked(n)
  local pick = craftPick
  if not pick or pick.view ~= craftView then ns.tell(L("Click a recipe first, then press Queue.")); return nil end
  local count = pick.view == "level" and pick.n or n or 1
  if pick.view == "level" and pick.seg then ns.queueRouteSegment(pick.seg) else ns.queueCraft(pick.key, count) end
  ns.tell(string.format(L("Queued %d %s."), count, ns.recipeName(pick.key)))
  return count
end
function ns.craftProfession() return craftProf end
function ns.pickCraft(key, n, from) craftPick = key and { view = craftView, key = key, n = n, from = from } or nil end

-- Two clicks to empty the queue: the first asks, the second (within a few seconds) clears it.
local function clearQueueButton(x)
  local b
  b = flatButton(window, L("Clear queue"), 130, 22, function()
    if #ns.craftStore().queue == 0 then ns.tell(L("The craft queue is already empty.")); return end
    if b.armed then
      b.armed = nil
      b:SetLabel(L("Clear queue"))
      ns.clearQueue()
      ns.tell(L("Craft queue cleared."))
      return
    end
    b.armed = true
    b:SetLabel(L("Click again to clear"))
    ns.after(4, function() if b.armed then b.armed = nil; b:SetLabel(L("Clear queue")) end end)
  end)
  b:SetPoint("BOTTOMLEFT", x, 12)
  return b
end

-- Groups --------------------------------------------------------------------------------

local function sortedGroups()
  local out = {}
  for path in pairs(ns.db().groups) do out[#out + 1] = path end
  table.sort(out)
  return out
end

local function groupItems(path)
  local ids = {}
  for key, p in pairs(ns.db().items) do if p == path then ids[#ids + 1] = ns.itemID(key) end end
  table.sort(ids, function(a, b) return ns.itemName(a) < ns.itemName(b) end)
  return ids
end

function ns.addToGroup(id, path)
  local key = ns.itemKey(id)
  if not key or not path or not ns.db().groups[path] then return false end
  ns.db().items[key] = path
  return true
end
function ns.removeFromGroup(id)
  local key = ns.itemKey(id)
  if key then ns.db().items[key] = nil end
end
function ns.newGroup(name)
  if type(name) ~= "string" or ns.secret(name) then return nil end
  name = name:gsub("^%s+", ""):gsub("%s+$", "")
  if name == "" or #name > 80 or name:find("[%c|]") then return nil end
  ns.db().groups[name] = ns.db().groups[name] or { rule = "Flip" }
  return name
end
function ns.deleteGroup(path)
  for key, p in pairs(ns.db().items) do if p == path then ns.db().items[key] = nil end end
  ns.db().groups[path] = nil
end

function ns.dropItemOnSettings()
  if not (CursorHasItem and CursorHasItem()) or not GetCursorInfo then return false end
  local kind, id = GetCursorInfo()
  if kind ~= "item" then return false end
  ns.setPreviewItem(id)
  if ClearCursor then ClearCursor() end
  ns.refresh()
  return true
end

function ns.dropItem()
  if view == "settings" then ns.dropItemOnSettings(); return end
  if not (GetCursorInfo and groupOpen) then return end
  local kind, id = GetCursorInfo()
  if kind == "item" and id then
    ns.addToGroup(id, groupOpen)
    if ClearCursor then ClearCursor() end
    ns.refresh()
  end
end

local function drawGroups()
  data = {}
  if groupOpen and ns.db().groups[groupOpen] then
    setHeaders("", L("Market"), L("Rule"), L("Drop an item here to add it. Right-click removes."))
    local rule = ns.db().groups[groupOpen].rule
    footer.status:SetText(ns.describeRule(rule))
    footer.rule:Show()
    footer.mine:Hide()
    data[1] = { noIcon = true, indent = 8, name = "|cffd4b038< " .. L("All groups") .. "|r", onClick = function() groupOpen = nil; scrollOffset = 0; ns.refresh() end }
    for _, id in ipairs(groupItems(groupOpen)) do
      data[#data + 1] = { id = id, name = qualityName(id), b = ns.money(ns.market(id)), c = "", onRightClick = function(d) ns.removeFromGroup(d.id); ns.refresh() end }
    end
    list.emptyText = ""
  else
    footer.rule:Hide()
    footer.mine:Show()
    setHeaders(L("Items"), "", L("Rule"), L("Group"))
    local counts = {}
    for _, p in pairs(ns.db().items) do counts[p] = (counts[p] or 0) + 1 end
    for _, path in ipairs(sortedGroups()) do
      local depth = select(2, path:gsub("`", ""))
      local label = path:match("([^`]+)$") or path
      data[#data + 1] = {
        noIcon = true, indent = 8 + depth * 14, name = (depth == 0 and "|cffd4b038" or "") .. label .. (depth == 0 and "|r" or ""),
        a = tostring(counts[path] or 0), c = "|cff9fd0ff" .. (ns.db().groups[path].rule or "Flip") .. "|r",
        hint = L("Click to see items \194\183 right-click to edit the rule"),
        onClick = function() groupOpen = path; scrollOffset = 0; ns.refresh() end,
        onRightClick = function() ns.openRule(path) end,
      }
    end
    list.emptyText = L("No groups yet. Press Group my flips, import them from TradeSkillMaster, or make one below.")
    local imported = ns.db().settings.importedTSM
    footer.status:SetText(imported and (L("Imported from TSM ") .. ns.ago(imported)) or "")
  end
end

-- Settings: rules (click raises, right-click lowers, Shift for big steps), a live price
-- preview for one item, and the switches.
local settingsRule, previewID = "Flip", nil
function ns.setPreviewItem(id) previewID = ns.itemID(id) end
function ns.previewItem() return previewID end

local function drawSettings()
  data = {}
  local db = ns.db()
  if not db.rules[settingsRule] then settingsRule = "Flip" end
  local rule = db.rules[settingsRule]
  setHeaders("", "", L("Value"), L("Rule"))
  local names = {}
  for name in pairs(db.rules) do names[#names + 1] = name end
  table.sort(names)
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. settingsRule .. "|r  |cff9d9d9d" .. string.format(L("(%d of %d, click for the next rule)"), (function() for k, n in ipairs(names) do if n == settingsRule then return k end end return 1 end)(), #names) .. "|r",
    onClick = function()
      local nextName = names[1]
      for k, n in ipairs(names) do if n == settingsRule then nextName = names[k % #names + 1] end end
      settingsRule = nextName
      ns.refresh()
    end }
  for _, step in ipairs(ns.RULE_STEPS) do
    local field = step[1]
    data[#data + 1] = { noIcon = true, indent = 16, name = L(step[2]), c = "|cffffffff" .. ns.ruleValueText(rule, field) .. "|r", hint = L(step[3]) .. "\n|cff9d9d9d" .. L("Click raises, right-click lowers, Shift for bigger steps.") .. "|r",
      onClick = function() ns.stepRule(settingsRule, field, 1, IsShiftKeyDown and IsShiftKeyDown()) end,
      onRightClick = function() ns.stepRule(settingsRule, field, -1, IsShiftKeyDown and IsShiftKeyDown()) end }
  end
  -- Price formulas: each price of the rule can be a TSM-style formula instead of the percentages.
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Price formulas") .. "|r  |cff9d9d9d" .. L("(optional, like TSM)") .. "|r" }
  for _, kind in ipairs(ns.FORMULA_KINDS) do
    local text = ns.ruleFormula(rule, kind)
    data[#data + 1] = { noIcon = true, indent = 16, name = L(ns.FORMULA_KIND_LABEL[kind]),
      c = text and ("|cffffffff" .. text .. "|r") or ("|cff9d9d9d" .. L("percentages above") .. "|r"),
      hint = (text or ns.formulaOfPercents(rule, kind)) .. "\n|cff9d9d9d" .. L("Click to write a formula. Right-click goes back to the percentages.") .. "|r",
      onClick = function() ns.openFormula(settingsRule, kind) end,
      onRightClick = function() ns.setRuleFormula(settingsRule, kind, nil); ns.refresh() end }
  end
  local customNames = {}
  for n in pairs(ns.customPrices()) do customNames[#customNames + 1] = n end
  table.sort(customNames)
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Custom prices") .. "|r  |cff9d9d9d" .. L("(names you can use in any formula)") .. "|r" }
  for _, n in ipairs(customNames) do
    data[#data + 1] = { noIcon = true, indent = 16, name = n, c = "|cffffffff" .. ns.customPrices()[n] .. "|r",
      hint = L("Click to change. Right-click deletes."),
      onClick = function() ns.openFormula(nil, nil, n) end,
      onRightClick = function() ns.setCustomPrice(n, nil); ns.refresh() end }
  end
  data[#data + 1] = { noIcon = true, indent = 16, name = "|cff9fd0ff+ " .. L("New custom price") .. "|r", onClick = function() ns.openFormula(nil, nil, nil) end }
  -- Preview: what this rule gives one item right now.
  local pid = previewID
  if pid then
    local p = ns.rulePrices(pid, rule)
    data[#data + 1] = { id = pid, name = qualityName(pid), c = L("Preview"), hint = L("Drop another item here to preview it.") }
    if p then
      data[#data + 1] = { noIcon = true, indent = 16, name = L("Floor") .. " / " .. L("Usual") .. " / " .. L("Highest"), c = ns.money(p.floor) .. " / " .. ns.money(p.normal) .. " / " .. ns.money(p.max) }
      data[#data + 1] = { noIcon = true, indent = 16, name = L("Buy under"), c = ns.money(p.buy) }
      if p.overridden then data[#data + 1] = { noIcon = true, indent = 16, name = "|cffe0a040" .. ns.describeOverride(pid) .. "|r" } end
    else
      data[#data + 1] = { noIcon = true, indent = 16, name = L("No price known yet: scan the whole house.") }
    end
  else
    data[#data + 1] = { noIcon = true, indent = 8, name = "|cff9d9d9d" .. L("Drop an item here to see what this rule gives it.") .. "|r" }
  end
  data[#data + 1] = { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Switches") .. "|r" }
  for _, sw in ipairs(ns.SWITCHES) do
    local key, default = sw[1], sw[3]
    local on = ns.switchOn(key, default)
    data[#data + 1] = { noIcon = true, indent = 16, name = L(sw[2]), c = on and ("|cff40c040" .. L("On") .. "|r") or ("|cffe05050" .. L("Off") .. "|r"),
      onClick = function() ns.toggleSwitch(key, default) end }
  end
  footer.status:SetText(ns.describeRule(settingsRule))
  list.emptyText = ""
end

local headerCache, headerAt, headerMasked = nil, 0, nil
function ns.headerText()
  local nowT = GetTime and GetTime() or 0
  local masked = ns.streamerHidesGold()
  if not headerCache or nowT - headerAt > 30 or masked ~= headerMasked then
    headerMasked = masked
    local t = ns.flipTotals(ns.now() - 86400, nil)
    local progress = ns.goalProgress()
    headerCache, headerAt = ns.ownMoney(ns.totalGold()) .. (progress and (" |cff9d9d9d(" .. math.floor(progress * 100) .. "%)|r") or "") .. "   " .. ns.signedMoney(t.profit) .. " |cff9d9d9d" .. L("24 h") .. "|r", nowT
  end
  return headerCache
end

-- Refresh ---------------------------------------------------------------------------------

local pendingRefresh = false
function ns.refresh()
  if not window or not window:IsShown() then return end
  if pendingRefresh then return end
  pendingRefresh = true
  ns.after(0.05, function()
    pendingRefresh = false
    ns.redraw()
  end)
end

function ns.redraw()
  if not window then return end
  for key, t in pairs(tabs) do
    local on = key == view or (view == "shop" and key == "craft")
    t.line:SetShown(on)
    t.text:SetTextColor(on and GOLD[1] or 0.75, on and GOLD[2] or 0.75, on and GOLD[3] or 0.75)
  end
  local scanTab = isScanView(view)
  for _, f in ipairs(footer.scanOnly) do f:SetShown((scanTab or view == "today") and ns.ahOpen) end
  for _, f in ipairs(footer.ledgerOnly) do f:SetShown(view == "ledger") end
  for _, f in ipairs(footer.stockOnly) do f:SetShown(view == "stock") end
  for _, f in ipairs(footer.settingsOnly) do f:SetShown(view == "settings") end
  for _, f in ipairs(footer.mailOnly) do f:SetShown(view == "mail") end
  for _, f in ipairs(footer.auctionsOnly) do f:SetShown(view == "auctions") end
  for _, f in ipairs(footer.craftOnly) do f:SetShown(view == "craft") end
  if view ~= "craft" then
    for _, frames in pairs(footer.craftOnlyFor) do for _, f in ipairs(frames) do f:SetShown(false) end end
    if footer.craftBuy then footer.craftBuy:SetShown(false) end
    ns.placeDisenchantButton(false)
  end
  if window.header then window.header:SetText(ns.headerText()) end
  if window.goal then
    local progress = ns.goalProgress()
    window.goal:SetShown(progress ~= nil)
    if progress then window.goal:SetValue(progress) end
  end
  footer.search:SetShown(view == "ledger" or view == "stock" or view == "auctions" or view == "craft")
  for _, f in ipairs(footer.groupsOnly) do f:SetShown(view == "groups") end
  footer.progress:SetShown(false)
  footer.note:SetText("")
  footer.review:Hide()
  if view == "today" then drawToday()
  elseif scanTab then drawScan()
  elseif view == "ledger" then drawLedger()
  elseif view == "stock" then drawStock()
  elseif view == "auctions" then drawAuctions()
  elseif view == "mail" then drawMail()
  elseif view == "craft" then drawCraft()
  elseif view == "settings" then drawSettings()
  else drawGroups() end
  for key, b in pairs(footer.ledgerTabs) do b:SetBackdropBorderColor(color(key == ledgerView and GOLD or { 0.35, 0.33, 0.28 }, key == ledgerView and 0.9 or 1)) end
  for key, b in pairs(footer.craftTabs) do b:SetBackdropBorderColor(color(key == craftView and GOLD or { 0.35, 0.33, 0.28 }, key == craftView and 0.9 or 1)) end
  for key, b in pairs(footer.mailTabs) do b:SetBackdropBorderColor(color(key == mailView and GOLD or { 0.35, 0.33, 0.28 }, key == mailView and 0.9 or 1)) end
  for key, b in pairs(footer.stockFilters) do b:SetBackdropBorderColor(color(key == stockFilter and GOLD or { 0.35, 0.33, 0.28 }, key == stockFilter and 0.9 or 1)) end
  for key, b in pairs(footer.periods) do b:SetBackdropBorderColor(color(key == (ledgerPeriod or 0) and GOLD or { 0.35, 0.33, 0.28 }, key == (ledgerPeriod or 0) and 0.9 or 1)) end
  ns.drawList()
  if ns.refreshDetail then ns.refreshDetail() end
end
-- The view the window shows, and the scan kind the detail panel follows (a scan tab, or the daily run's step).
function ns.currentView() return view end
function ns.detailKind()
  if view == "today" then return ns.routineActive() and ns.routineKind() or nil end
  return isScanView(view) and view or nil
end
function ns.reasonText(r)
  if not r or not r.reason then return "" end
  return L(REASONS[r.reason] or r.reason)
end

-- How many rows fit: the list grows with the window.
function ns.savedHeight()
  local h = tonumber(ns.db().settings.height)
  if not h then return HEIGHT end
  return math.max(HEIGHT, math.min(MAX_HEIGHT, h))
end
function ns.layoutRows()
  if not window or not list then return end
  local h = window:GetHeight()
  ROWS = rowsFor(type(h) == "number" and h or ns.savedHeight())
  list:SetHeight(ROW_H * ROWS)
  ns.drawList()
end

local function selectView(key)
  view = key
  scrollOffset = 0
  ns.redraw()
end
ns.selectView = selectView

-- Building the window -----------------------------------------------------------------------

local function startScan()
  if view == "today" then ns.routineNextStep(); ns.refresh(); return end
  local scan = ns.scan
  if scan and scan.kind == view and not scan.finished then ns.stopScan(); stoppedAt = GetTime and GetTime() or 0; ns.refresh(); return end
  -- Stop and Scan again are the same button: a second click right after Stop (or a double click) must not restart.
  if stoppedAt and GetTime and GetTime() - stoppedAt < STOP_GUARD then return end
  stoppedAt = nil
  if ns.outcomeLocked and ns.outcomeLocked() then ns.tell(L("The auction house did not answer. Close and reopen it to go on.")); return end
  if view == "post" then ns.startPost()
  elseif view == "cancel" then ns.startCancel()
  elseif view == "buy" then ns.startBuy()
  elseif view == "vendor" then ns.startVendor()
  elseif view == "shop" then ns.startShop() end
  ns.refresh()
end
ns.clickScanButton = function() startScan() end

local function build()
  window = CreateFrame("Frame", "GoldCandleWindow", UIParent, "BackdropTemplate")
  window:SetSize(WIDTH, ns.savedHeight())
  local parentWidth, parentHeight = UIParent:GetWidth(), UIParent:GetHeight()
  if parentWidth > 0 and parentHeight > 0 then
    window:SetScale(math.max(0.2, math.min(1, (parentWidth - 24) / WIDTH, (parentHeight - 24) / HEIGHT)))
  end
  local saved = ns.db().settings.pos
  if type(saved) == "table" and saved[1] then window:SetPoint(saved[1], UIParent, saved[2], saved[3], saved[4]) else window:SetPoint("CENTER") end
  window:SetFrameStrata("HIGH")
  window:SetClampedToScreen(true)
  window:SetMovable(true)
  window:EnableMouse(true)
  window:RegisterForDrag("LeftButton")
  window:SetScript("OnDragStart", function(self) self:StartMoving() end)
  window:SetScript("OnDragStop", function(self)
    self:StopMovingOrSizing()
    -- Remembered at the auction house (where TSM or another addon may cover the default spot) and away from it.
    local point, _, rel, x, y = self:GetPoint(1)
    if type(x) == "number" then ns.db().settings[ns.ahOpen and "posAH" or "pos"] = { point, rel, x, y } end
    self.besideProfession = nil
    ns.placeDisenchantButton(view == "craft" and craftView == "disenchant")
  end)
  setBackdrop(window)
  if UISpecialFrames then table.insert(UISpecialFrames, "GoldCandleWindow") end

  local logo = window:CreateTexture(nil, "ARTWORK")
  logo:SetSize(24, 24)
  logo:SetPoint("TOPLEFT", 10, -8)
  logo:SetTexture("Interface\\AddOns\\GoldCandle\\Media\\Logo")
  local title = window:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  title:SetPoint("LEFT", logo, "RIGHT", 8, 0)
  title:SetText("GoldCandle")
  title:SetTextColor(color(GOLD))
  local close = CreateFrame("Button", nil, window, "UIPanelCloseButton")
  close:SetPoint("TOPRIGHT", 2, 2)
  local gear = flatButton(window, L("Settings"), 70, 20, function() selectView(view == "settings" and "today" or "settings") end)
  gear:SetPoint("TOPRIGHT", -30, -10)
  window.gear = gear
  window.header = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  window.header:SetPoint("RIGHT", gear, "LEFT", -8, 0)
  window.header:SetJustifyH("RIGHT")

  local tabDefs = { { "today", "Daily" }, { "post", "Post" }, { "cancel", "Cancel" }, { "buy", "Buy" }, { "vendor", "Vendor" }, { "auctions", "Auctions" }, { "mail", "Mail" }, { "craft", "Craft" }, { "ledger", "Ledger" }, { "stock", "Stock" }, { "groups", "Groups" } }
  local tabW = (WIDTH - 20) / #tabDefs
  for i, def in ipairs(tabDefs) do
    local t = CreateFrame("Button", nil, window)
    t:SetSize(tabW, 26)
    t:SetPoint("TOPLEFT", 10 + (i - 1) * tabW, -40)
    t.text = t:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    t.text:SetPoint("CENTER")
    t.text:SetText(L(def[2]))
    t.line = t:CreateTexture(nil, "ARTWORK")
    t.line:SetHeight(2)
    t.line:SetPoint("BOTTOMLEFT", 6, 0)
    t.line:SetPoint("BOTTOMRIGHT", -6, 0)
    t.line:SetColorTexture(color(GOLD))
    local hl = t:CreateTexture(nil, "HIGHLIGHT")
    hl:SetAllPoints()
    hl:SetColorTexture(1, 1, 1, 0.05)
    t:SetScript("OnClick", function() selectView(def[1]) end)
    tabs[def[1]] = t
  end
  local rule = window:CreateTexture(nil, "ARTWORK")
  rule:SetHeight(1)
  rule:SetPoint("TOPLEFT", 10, -66)
  rule:SetPoint("TOPRIGHT", -10, -66)
  rule:SetColorTexture(color(GOLD, 0.25))

  list = buildList(window)
  list.bar = list:CreateTexture(nil, "OVERLAY")
  list.bar:SetWidth(3)
  list.bar:SetColorTexture(color(GOLD, 0.5))

  -- Footer: status, progress, buttons.
  footer.status = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  footer.status:SetPoint("BOTTOMLEFT", 12, 110)
  footer.status:SetPoint("BOTTOMRIGHT", -12, 110)
  footer.status:SetJustifyH("LEFT")
  footer.note = window:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  footer.note:SetPoint("BOTTOMRIGHT", -12, 82)
  footer.review = window:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  footer.review:SetPoint("BOTTOMLEFT", 12, 74)
  footer.review:SetPoint("BOTTOMRIGHT", -12, 74)
  footer.review:SetHeight(28)
  footer.review:SetJustifyH("LEFT")
  footer.review:SetJustifyV("TOP")
  footer.progress = CreateFrame("StatusBar", nil, window)
  footer.progress:SetPoint("BOTTOMLEFT", 12, 98)
  footer.progress:SetPoint("BOTTOMRIGHT", -12, 98)
  footer.progress:SetHeight(3)
  footer.progress:SetStatusBarTexture("Interface\\Buttons\\WHITE8x8")
  footer.progress:SetStatusBarColor(color(GOLD))
  footer.progress:SetMinMaxValues(0, 1)

  footer.action = flatButton(window, "", WIDTH - 24 - 84, 34, function()
    ns.detailRow = nil -- the detail panel follows the next row once this one goes
    -- "Start the daily run" starts it: it never does a click left over from another tab's scan.
    if view ~= "today" then ns.nextAction() elseif ns.routineActive() then ns.routineKey() else ns.startRoutine() end
    ns.refresh()
  end)
  footer.action:SetPoint("BOTTOMLEFT", 12, 36)
  setBackdrop(footer.action, { 0.30, 0.23, 0.05, 1 }, GOLD)
  footer.action.text:SetFontObject("GameFontNormal")
  footer.action:SetScript("OnLeave", function(self) self:SetBackdropBorderColor(color(GOLD, 0.55)) end)
  footer.skip = flatButton(window, L("Skip"), 78, 34, function() ns.detailRow = nil; ns.skipRow(); ns.refresh() end)
  footer.skip:SetPoint("BOTTOMRIGHT", -12, 36)
  footer.scan = flatButton(window, L("Scan"), 118, 22, startScan)
  footer.scan:SetPoint("BOTTOMLEFT", 12, 10)
  footer.full = flatButton(window, L("Scan whole house"), 150, 22, function()
    if view == "today" then ns.stopRoutine() else ns.startFullScan() end
    ns.refresh()
  end)
  footer.full:SetPoint("LEFT", footer.scan, "RIGHT", 8, 0)
  footer.budget = flatButton(window, L("Spend limits"), 158, 22, function() ns.openBudget() end)
  footer.budget:SetPoint("LEFT", footer.full, "RIGHT", 8, 0)
  footer.scanOnly = { footer.action, footer.skip, footer.scan, footer.full, footer.budget }

  -- Ledger controls.
  footer.ledgerTabs, footer.periods = {}, {}
  footer.ledgerOnly = {}
  local x = 12
  for _, def in ipairs({ { "resale", "Resale" }, { "chars", "Characters" }, { "sales", "Sales" }, { "buys", "Buys" }, { "gold", "Gold" }, { "alts", "Alts" } }) do
    local b = flatButton(window, L(def[2]), def[1] == "chars" and 72 or 58, 22, function() ledgerView = def[1]; itemOpen = nil; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 44)
    x = x + (def[1] == "chars" and 76 or 62)
    footer.ledgerTabs[def[1]] = b
    footer.ledgerOnly[#footer.ledgerOnly + 1] = b
  end
  local tabsEnd = x
  x = 12
  for _, def in ipairs({ { 1, "Today" }, { 7, "7 days" }, { 30, "30 days" }, { 0, "All" } }) do
    local b = flatButton(window, L(def[2]), 64, 22, function() ledgerPeriod = def[1] > 0 and def[1] or nil; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 12)
    x = x + 68
    footer.periods[def[1]] = b
    footer.ledgerOnly[#footer.ledgerOnly + 1] = b
  end
  -- The character button sits after the ledger tabs on their row (it used to overlap Gold).
  footer.charButton = flatButton(window, L("All characters"), WIDTH - 12 - tabsEnd, 22, function() ns.cycleLedgerChar() end)
  footer.charButton:SetPoint("BOTTOMLEFT", tabsEnd, 44)
  footer.charButton:SetScript("OnEnter", function(self)
    self:SetBackdropBorderColor(color(GOLD, 0.9))
    if GameTooltip then GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:AddLine(L("Click: next character. Right-click: all characters."), 1, 1, 1, true); GameTooltip:Show() end
  end)
  footer.charButton:SetScript("OnLeave", function(self) self:SetBackdropBorderColor(0.35, 0.33, 0.28, 1); if GameTooltip then GameTooltip:Hide() end end)
  footer.charButton:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  footer.charButton:SetScript("OnClick", function(_, button)
    if button == "RightButton" then ledgerChar = nil; scrollOffset = 0; ns.redraw() else ns.cycleLedgerChar() end
  end)
  footer.ledgerOnly[#footer.ledgerOnly + 1] = footer.charButton
  local export = flatButton(window, L("Export"), 58, 22, function() ns.exportLedger() end)
  export:SetPoint("BOTTOMLEFT", 288, 12)
  footer.ledgerOnly[#footer.ledgerOnly + 1] = export
  local search = CreateFrame("EditBox", nil, window, "InputBoxTemplate")
  search:SetSize(100, 20)
  search:SetPoint("BOTTOMRIGHT", -14, 13)
  search:SetAutoFocus(false)
  local searchHint = search:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  searchHint:SetPoint("LEFT", 2, 0)
  searchHint:SetText(L("Search"))
  search:SetScript("OnTextChanged", function(self)
    ledgerFilter = self:GetText() or ""
    searchHint:SetShown(ledgerFilter == "")
    scrollOffset = 0
    ns.refresh()
  end)
  search:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  footer.search = search

  -- Stock controls.
  footer.stockOnly, footer.stockFilters = {}, {}
  x = 12
  for _, def in ipairs({ { "all", "All" }, { "dead", "Dead stock" }, { "slow", "Slow" }, { "under", "Under water" } }) do
    local w = def[1] == "all" and 48 or 90
    local b = flatButton(window, L(def[2]), w, 22, function() stockFilter = def[1]; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 44)
    x = x + w + 4
    footer.stockFilters[def[1]] = b
    footer.stockOnly[#footer.stockOnly + 1] = b
  end
  footer.stockChar = flatButton(window, L("All characters"), WIDTH - 14 - x, 22, function() ns.cycleStockChar() end)
  footer.stockChar:SetPoint("BOTTOMLEFT", x + 2, 44)
  footer.stockChar:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  footer.stockChar:SetScript("OnClick", function(_, button)
    if button == "RightButton" then stockChar = nil; scrollOffset = 0; ns.redraw() else ns.cycleStockChar() end
  end)
  footer.stockOnly[#footer.stockOnly + 1] = footer.stockChar

  -- Groups controls.
  footer.groupsOnly = {}
  local import = flatButton(window, L("Import from TSM"), 140, 22, function()
    local plan, reason = ns.previewTSM()
    if plan then
      ns.pendingTSM = plan
      ns.openImportPreview(plan)
    else
      footer.status:SetText(ns.importProblem(reason))
    end
  end)
  import:SetPoint("BOTTOMLEFT", 12, 12)
  footer.groupsOnly[1] = import
  local mine = flatButton(window, L("Group my flips"), 110, 22, function()
    ns.tell(string.format(L("%d items you flipped were added to your groups."), ns.groupMyFlips(true)))
    ns.refresh()
  end)
  mine:SetPoint("BOTTOMLEFT", 12, 44)
  footer.mine = mine
  local newName = CreateFrame("EditBox", nil, window, "InputBoxTemplate")
  newName:SetSize(120, 20)
  newName:SetPoint("LEFT", import, "RIGHT", 14, 0)
  newName:SetAutoFocus(false)
  newName:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  local add = flatButton(window, L("New group"), 104, 22, function()
    local path = ns.newGroup(newName:GetText())
    if path then newName:SetText(""); newName:ClearFocus(); groupOpen = path; ns.refresh() end
  end)
  add:SetPoint("LEFT", newName, "RIGHT", 8, 0)
  newName:SetScript("OnEnterPressed", function() add:Click() end)
  footer.groupsOnly[2], footer.groupsOnly[3] = newName, add
  footer.rule = flatButton(window, L("Edit group rule"), 138, 24, function()
    if groupOpen then ns.openRule(groupOpen) end
  end)
  footer.rule:SetPoint("BOTTOMLEFT", 12, 42)
  footer.groupsOnly[4], footer.groupsOnly[5] = footer.rule, mine

  -- Settings controls.
  footer.settingsOnly = {}
  local newRule = CreateFrame("EditBox", nil, window, "InputBoxTemplate")
  newRule:SetSize(140, 20)
  newRule:SetPoint("BOTTOMLEFT", 18, 13)
  newRule:SetAutoFocus(false)
  newRule:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  local copy = flatButton(window, L("Copy rule as"), 110, 22, function()
    local name = (newRule:GetText() or ""):gsub("^%s+", ""):gsub("%s+$", "")
    if ns.copyRule(settingsRule, name) then settingsRule = name; newRule:SetText(""); newRule:ClearFocus(); ns.refresh() end
  end)
  copy:SetPoint("LEFT", newRule, "RIGHT", 8, 0)
  newRule:SetScript("OnEnterPressed", function() copy:Click() end)
  footer.settingsOnly[1], footer.settingsOnly[2] = newRule, copy

  -- Auctions controls.
  footer.auctionsOnly = {}
  footer.auctionChar = flatButton(window, L("All characters"), 160, 22, function() ns.cycleAuctionChar() end)
  footer.auctionChar:SetPoint("BOTTOMLEFT", 12, 12)
  footer.auctionChar:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  footer.auctionChar:SetScript("OnClick", function(_, button)
    if button == "RightButton" then auctionChar = nil; scrollOffset = 0; ns.redraw() else ns.cycleAuctionChar() end
  end)
  footer.auctionsOnly[1] = footer.auctionChar
  local toCancel = flatButton(window, L("Cancel undercut ones"), 160, 22, function() ns.selectView("cancel") end)
  toCancel:SetPoint("LEFT", footer.auctionChar, "RIGHT", 8, 0)
  footer.auctionsOnly[2] = toCancel

  -- Mail controls.
  footer.mailOnly, footer.mailTabs = {}, {}
  x = 12
  for _, def in ipairs({ { "inbox", "Mailboxes" }, { "sent", "Sent" }, { "banker", "Banker" } }) do
    local b = flatButton(window, L(def[2]), 90, 22, function() mailView = def[1]; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 44)
    x = x + 94
    footer.mailTabs[def[1]] = b
    footer.mailOnly[#footer.mailOnly + 1] = b
  end
  footer.mailChar = flatButton(window, L("All characters"), 160, 22, function() ns.cycleMailChar() end)
  footer.mailChar:SetPoint("BOTTOMLEFT", 12, 12)
  footer.mailChar:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  footer.mailChar:SetScript("OnClick", function(_, button)
    if button == "RightButton" then mailCharFilter = nil; scrollOffset = 0; ns.redraw() else ns.cycleMailChar() end
  end)
  footer.mailOnly[#footer.mailOnly + 1] = footer.mailChar
  local sound = flatButton(window, "", 160, 22, function() ns.cycleSaleSound() end)
  sound:SetPoint("LEFT", footer.mailChar, "RIGHT", 8, 0)
  function sound:Update() self:SetLabel(L("Sale sound") .. ": " .. L(ns.saleSound())) end
  sound:SetScript("OnShow", function(self) self:Update() end)
  footer.saleSound = sound
  footer.mailOnly[#footer.mailOnly + 1] = sound

  -- Craft controls.
  footer.craftOnly, footer.craftTabs, footer.craftOnlyFor = {}, {}, {}
  x = 12
  for _, def in ipairs({ { "profit", "Profit" }, { "queue", "Queue" }, { "shopping", "Shopping" }, { "level", "Level up" }, { "disenchant", "Disenchant" }, { "favor", "Favor" } }) do
    local b = flatButton(window, L(def[2]), 84, 22, function() craftView = def[1]; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 44)
    x = x + 88
    footer.craftTabs[def[1]] = b
    footer.craftOnly[#footer.craftOnly + 1] = b
  end
  local queueAll = flatButton(window, L("Queue all profitable"), 160, 22, function()
    ns.tell(string.format(L("%d profitable crafts queued."), ns.queueProfitable()))
    craftView = "queue"; scrollOffset = 0; ns.redraw()
  end)
  queueAll:SetPoint("BOTTOMLEFT", 12, 12)
  local queueOne = flatButton(window, L("Queue 1"), 80, 22, function() ns.queuePicked(1) end)
  queueOne:SetPoint("BOTTOMLEFT", 180, 12)
  local queueFive = flatButton(window, L("Queue 5"), 80, 22, function() ns.queuePicked(5) end)
  queueFive:SetPoint("BOTTOMLEFT", 266, 12)
  footer.craftOnlyFor.profit = { queueAll, queueOne, queueFive }
  footer.craftOnlyFor.queue = { clearQueueButton(12) }
  footer.craftProf = flatButton(window, "", 160, 22, function() ns.cycleCraftProf() end)
  footer.craftProf:SetPoint("BOTTOMLEFT", 12, 12)
  local queueStep = flatButton(window, L("Queue this step"), 110, 22, function() ns.queuePicked() end)
  queueStep:SetPoint("BOTTOMLEFT", 180, 12)
  footer.craftRoute = flatButton(window, L("Queue the whole route"), 180, 22, function()
    local n, learn = ns.queueRoute(craftProf)
    if not n or n == 0 then ns.tell(L("No route to queue for this profession yet.")); return end
    ns.tell(learn > 0 and string.format(L("%d steps queued. Learn the recipes marked learn or buy recipe first."), n) or string.format(L("%d steps queued."), n))
  end)
  footer.craftRoute:SetPoint("BOTTOMLEFT", 296, 12)
  footer.craftOnlyFor.level = { footer.craftProf, queueStep, footer.craftRoute }
  local paste = flatButton(window, L("Paste a list"), 130, 22, function() ns.openPasteList() end)
  paste:SetPoint("BOTTOMLEFT", 308, 12)
  footer.craftOnlyFor.shopping = { clearQueueButton(170), paste }
  footer.favorGoal = flatButton(window, L("Goal") .. ": " .. L("Exalted"), 160, 22, function() ns.cycleFavorGoal(); scrollOffset = 0; ns.redraw() end)
  footer.favorGoal:SetPoint("BOTTOMLEFT", 12, 12)
  footer.craftOnlyFor.favor = { footer.favorGoal }
  footer.craftBuy = flatButton(window, L("Buy at the house"), 150, 22, function()
    if not ns.ahOpen then ns.tell(L("Open the auction house to buy.")); return end
    ns.startShop(craftView == "disenchant" and ns.disenchantScanList() or ns.shoppingScanList())
    ns.selectView("shop")
  end)
  footer.craftBuy:SetPoint("BOTTOMLEFT", 12, 12)

  -- The gold goal, as a thin bar under the title (/gc goal 10000g).
  window.goal = CreateFrame("StatusBar", nil, window)
  window.goal:SetPoint("TOPLEFT", 10, -35)
  window.goal:SetPoint("TOPRIGHT", -10, -35)
  window.goal:SetHeight(2)
  window.goal:SetStatusBarTexture("Interface\\Buttons\\WHITE8x8")
  window.goal:SetStatusBarColor(0.25, 0.75, 0.25)
  window.goal:SetMinMaxValues(0, 1)
  window.goal:Hide()

  -- Taller on demand: drag the bottom right corner.
  if window.SetResizable then window:SetResizable(true) end
  if window.SetResizeBounds then window:SetResizeBounds(WIDTH, HEIGHT, WIDTH, MAX_HEIGHT)
  elseif window.SetMinResize then window:SetMinResize(WIDTH, HEIGHT); if window.SetMaxResize then window:SetMaxResize(WIDTH, MAX_HEIGHT) end end
  local grip = CreateFrame("Button", nil, window)
  grip:SetSize(14, 14)
  grip:SetPoint("BOTTOMRIGHT", -1, 1)
  grip:SetNormalTexture("Interface\\ChatFrame\\UI-ChatIM-SizeGrabber-Up")
  grip:SetHighlightTexture("Interface\\ChatFrame\\UI-ChatIM-SizeGrabber-Highlight")
  grip:SetPushedTexture("Interface\\ChatFrame\\UI-ChatIM-SizeGrabber-Down")
  grip:SetScript("OnMouseDown", function() if not ns.inCombat() then window:StartSizing("BOTTOMRIGHT") end end)
  grip:SetScript("OnMouseUp", function()
    window:StopMovingOrSizing()
    local h = window:GetHeight()
    if type(h) == "number" then ns.db().settings.height = math.floor(h + 0.5) end
    ns.layoutRows()
  end)
  window:SetScript("OnSizeChanged", function() ns.layoutRows() end)
  ns.layoutRows()

  window:SetScript("OnShow", function() ns.redraw() end)
  window:SetScript("OnHide", function() local m = rawget(window, "modal"); if m then m:Hide() end; ns.placeDisenchantButton(false) end)
  window:Hide()
end

-- The editor is staged locally. Closing the dialog discards proposed changes.
local function dialog(title, height)
  local frame = rawget(window, "modal")
  if not frame then
    frame = CreateFrame("Frame", nil, window, "BackdropTemplate")
    window.modal = frame
  end
  for _, control in ipairs(frame.controls or {}) do control:Hide() end
  frame.controlIndex, frame.editIndex = 0, 0
  frame.controls = frame.controls or {}
  frame:ClearAllPoints()
  frame:SetPoint("CENTER")
  frame:SetSize(WIDTH - 30, height)
  frame:SetFrameStrata("DIALOG")
  frame:EnableMouse(true)
  setBackdrop(frame)
  local heading = frame.heading or frame:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  frame.heading = heading
  heading:SetPoint("TOPLEFT", 14, -14)
  heading:SetText(title)
  local close = frame.close or CreateFrame("Button", nil, frame, "UIPanelCloseButton")
  frame.close = close
  close:SetPoint("TOPRIGHT", 0, 0)
  close:SetScript("OnClick", function() frame:Hide() end)
  local body = frame.body or frame:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  frame.body = body
  body:SetPoint("TOPLEFT", 14, -46)
  body:SetPoint("TOPRIGHT", -14, -46)
  body:SetJustifyH("LEFT")
  frame:Show()
  return frame, body
end

local function input(parent, width, x, y)
  parent.editIndex = (parent.editIndex or 0) + 1
  parent.edits = parent.edits or {}
  local edit = parent.edits[parent.editIndex]
  if not edit then
    edit = CreateFrame("EditBox", nil, parent, "InputBoxTemplate")
    parent.edits[parent.editIndex] = edit
    parent.controls[#parent.controls + 1] = edit
  end
  edit:ClearFocus()
  edit:SetScript("OnTextChanged", nil)
  edit:ClearAllPoints()
  edit:SetSize(width, 24)
  edit:SetPoint("TOPLEFT", x, y)
  edit:SetAutoFocus(false)
  edit:SetMaxLetters(40)
  edit:SetScript("OnEscapePressed", function() parent:Hide() end)
  edit:Show()
  return edit
end

local function modalButton(frame, label, width, height, onClick)
  frame.controlIndex = frame.controlIndex + 1
  frame.buttons = frame.buttons or {}
  local button = frame.buttons[frame.controlIndex]
  if not button then
    button = flatButton(frame, label, width, height, onClick)
    frame.buttons[frame.controlIndex] = button
    frame.controls[#frame.controls + 1] = button
  end
  button:ClearAllPoints()
  button:SetSize(width, height)
  button.text:SetWidth(width - 12)
  button:SetLabel(label)
  button:SetScript("OnClick", onClick)
  button:SetEnabled(true) -- the dialogs share their buttons
  button:Show()
  return button
end

local function closeDialogs()
  local modal = window and rawget(window, "modal")
  if modal then modal:Hide() end
end

function ns.openBudget()
  if ns.inCombat() then return end
  closeDialogs()
  local frame, body = dialog(L("Spend limits"), 186)
  local settings = ns.db().settings
  local money = input(frame, 128, 16, -91)
  local quantity = input(frame, 128, 208, -91)
  money:SetText(ns.money(settings.buyBudget or 1000000, true))
  quantity:SetText(tostring(settings.buyQuantity or 200))
  body:SetText(L("Gold per scan (for example 100g) \194\183 maximum units per item"))
  local apply = modalButton(frame, L("Apply"), 120, 25, function()
    if ns.inCombat() then return end
    local cap, units = ns.parseMoney(money:GetText()), tonumber(quantity:GetText())
    if not cap or cap < 1 or cap > 10000000000 or not units or units < 1 or units > 10000 or units % 1 ~= 0 then
      body:SetText(L("Enter 1 copper to 1,000,000 gold and 1 to 10,000 units."))
      return
    end
    settings.buyBudget, settings.buyQuantity = cap, units
    frame:Hide()
    ns.refresh()
  end)
  apply:SetPoint("BOTTOMRIGHT", -14, 14)
end

-- Paste a list copied from the GoldCandle app (Lists.lua): read as you paste, with what it would buy, kept on the button.
function ns.openPasteList(text)
  if ns.inCombat() then return end
  if not window then build() end
  craftView, scrollOffset = "shopping", 0
  selectView("craft")
  window:Show()
  closeDialogs()
  local frame, body = dialog(L("Paste a shopping list"), 190)
  local edit = input(frame, WIDTH - 66, 16, -112)
  edit:SetMaxLetters(8000)
  local read, keep
  local function show()
    local line, why = edit:GetText() or "", nil
    read, why = ns.readList(line)
    if read then
      local _, t = ns.listPlan(read)
      local lines = { "|cffffffff" .. read.name .. "|r", string.format(L("%d items to buy, at most %s."), t.items, ns.money(t.cost)) }
      if t.held > 0 then lines[2] = lines[2] .. " " .. string.format(L("You have enough of %d already."), t.held) end
      if ns.findList(read.name) then lines[#lines + 1] = "|cffe0a040" .. L("Replaces your list with the same name.") .. "|r" end
      body:SetText(table.concat(lines, "\n"))
    else
      body:SetText(line:match("%S") and ("|cffe05050" .. why .. "|r") or L("In the GoldCandle app press Copy for GoldCandle, then paste the line here (Ctrl+V)."))
    end
    if keep then keep:SetEnabled(read ~= nil) end
  end
  keep = modalButton(frame, ns.ahOpen and L("Keep and search") or L("Keep the list"), 150, 25, function()
    if ns.inCombat() or not read then return end
    local name, t = ns.saveList(read)
    frame:Hide()
    ns.tell(string.format(L("Shopping list %s: %d items to buy, at most %s."), name, t.items, ns.money(t.cost)))
    if ns.ahOpen and t.items > 0 then ns.runList(name) end
    ns.refresh()
  end)
  keep:SetPoint("BOTTOMRIGHT", -14, 14)
  edit:SetScript("OnTextChanged", show)
  edit:SetText(text or "")
  show()
  if edit.SetFocus then edit:SetFocus() end
end

local fieldLabels = {
  duration = "Duration", cap = "Listing cap", above = "Above maximum strategy", repostGain = "Minimum repost gain",
  floorCost = "Floor \194\183 cost", floorMarket = "Floor \194\183 market",
  normalCost = "Usual \194\183 cost", normalMarket = "Usual \194\183 market", normalVendor = "Usual \194\183 vendor",
  maxCost = "Maximum \194\183 cost", maxMarket = "Maximum \194\183 market", maxVendor = "Maximum \194\183 vendor",
  buyMarket = "Buy ceiling \194\183 market", buyVendor = "Buy ceiling \194\183 vendor",
  repostMarket = "Minimum repost gain \194\183 market", buyRate = "Buy only if sale rate", buyPerDay = "And sold per day",
}
function ns.openRule(path)
  if ns.inCombat() then return end
  local db = ns.db()
  local group = db.groups[path]
  if not group then return end
  closeDialogs()
  local frame, body = dialog(L("Edit group rule"), 246)
  local names = {}
  for name in pairs(db.rules) do names[#names + 1] = name end
  table.sort(names)
  local rulePosition = 1
  for i, name in ipairs(names) do if name == group.rule then rulePosition = i end end
  local fieldPosition = 1
  local edit = input(frame, 141, 278, -127)
  local nextRule, nextField
  local sample = groupItems(path)[1]
  local function show()
    local name, field = names[rulePosition], ns.RULE_FIELDS[fieldPosition]
    local trial = ns.copy(db.rules[name])
    local value, err = ns.parseRuleValue(field, edit:GetText())
    if value ~= nil then trial[field] = value end
    nextRule:SetLabel(name)
    nextField:SetLabel(L(fieldLabels[field] or field))
    local summary = tostring(path):gsub("`", " > ") .. "\n" .. (err or L("Applies to every group using this rule."))
    if sample then
      local prices = ns.rulePrices(sample, trial)
      summary = summary .. "\n" .. ns.itemName(sample) .. "  \194\183  "
        .. (prices and string.format(L("Floor %s \194\183 usual %s \194\183 buy %s"),
          ns.money(prices.floor, true), ns.money(prices.normal, true), ns.money(prices.buy, true)) or L("No eligible price for the sample item."))
    end
    body:SetText(summary)
  end
  local function loadField()
    local field = ns.RULE_FIELDS[fieldPosition]
    local value = db.rules[names[rulePosition]][field]
    if field == "duration" then value = ns.DURATION_HOURS[value] or 24
    elseif field == "repostGain" then value = ns.money(value, true)
    elseif field ~= "cap" and field ~= "above" and field ~= "buyPerDay" then value = string.format("%.3f%%", value * 100) end
    edit:SetText(tostring(value))
    show()
  end
  nextRule = modalButton(frame, "", 246, 24, function()
    rulePosition = rulePosition % #names + 1
    loadField()
  end)
  nextRule:SetPoint("TOPLEFT", 14, -99)
  nextField = modalButton(frame, "", 246, 24, function()
    fieldPosition = fieldPosition % #ns.RULE_FIELDS + 1
    loadField()
  end)
  nextField:SetPoint("TOPLEFT", 14, -127)
  edit:SetScript("OnTextChanged", show)
  local apply = modalButton(frame, L("Apply rule edit"), 138, 26, function()
    if ns.inCombat() or ns.db().groups[path] ~= group then return end
    local ok, err = ns.setRule(names[rulePosition], ns.RULE_FIELDS[fieldPosition], edit:GetText())
    if not ok then body:SetText(err); return end
    group.rule = names[rulePosition]
    frame:Hide()
    ns.refresh()
  end)
  apply:SetPoint("BOTTOMRIGHT", -14, 14)
  local assign = modalButton(frame, L("Assign only"), 124, 26, function()
    if ns.inCombat() or ns.db().groups[path] ~= group then return end
    group.rule = names[rulePosition]
    frame:Hide()
    ns.refresh()
  end)
  assign:SetPoint("RIGHT", apply, "LEFT", -8, 0)
  loadField()
end

-- A rule's price formula (Formula.lua): typed TSM-style, checked and previewed as you type.
-- kind: floor, normal, max or buy. With customName set, edits a custom price instead.
function ns.openFormula(ruleName, kind, customName)
  if ns.inCombat() then return end
  local db = ns.db()
  local rule = ruleName and db.rules[ruleName]
  if ruleName and not rule then return end
  closeDialogs()
  local title = rule and (ruleName .. " \194\183 " .. L(ns.FORMULA_KIND_LABEL[kind])) or L("Custom price")
  local frame, body = dialog(title, 230)
  local name
  if not rule then
    name = input(frame, 140, 16, -100)
    name:SetText(customName or "")
  end
  local edit = input(frame, rule and (WIDTH - 66) or (WIDTH - 220), rule and 16 or 170, -100)
  edit:SetMaxLetters(400)
  local current = rule and ns.ruleFormula(rule, kind) or (customName and ns.customPrices()[customName]) or nil
  edit:SetText(current or (rule and ns.formulaOfPercents(rule, kind)) or "max(85% safemarket, vendorfloor)")
  local function show()
    local text = edit:GetText() or ""
    local ok, err = ns.checkFormula(text)
    local lines = { rule and L("Like TSM: max(115% cost / 0.95, 85% safemarket, vendorfloor). Never posted under the vendor floor.")
      or L("A name of letters (myfloor) and its formula; use the name in any rule.") }
    if not ok then
      lines[#lines + 1] = "|cffe05050" .. err .. "|r"
    else
      local id = previewID
      if id then
        local value = ns.evalFormula(text, id, rule and ns.rulePrices(id, rule) or nil)
        lines[#lines + 1] = "|cff40c040" .. ns.itemName(id) .. ": " .. (value and ns.money(value, true) or L("not known yet")) .. "|r"
      else
        lines[#lines + 1] = "|cff40c040" .. L("The formula reads well.") .. "|r |cff9d9d9d" .. L("Drop an item on Settings to preview it.") .. "|r"
      end
    end
    lines[#lines + 1] = "\n\n\n|cff9d9d9d" .. L("Prices: market, historical, safemarket, lowest, vendorsell, vendorfloor, cost, disenchant, craftcost, app, appavg, floor, usual. Functions: min, max, avg, first, round, check, ifgt.") .. "|r"
    body:SetText(table.concat(lines, "\n"))
  end
  edit:SetScript("OnTextChanged", show)
  show()
  local apply = modalButton(frame, L("Apply"), 110, 25, function()
    if ns.inCombat() then return end
    local ok, err
    if rule then ok, err = ns.setRuleFormula(ruleName, kind, edit:GetText())
    else
      local typed = (name:GetText() or ""):lower()
      ok, err = ns.setCustomPrice(typed, edit:GetText())
      -- A rename: the old name goes only once the new one is kept.
      if ok and customName and typed ~= customName then ns.setCustomPrice(customName, nil) end
    end
    if not ok then body:SetText("|cffe05050" .. tostring(err) .. "|r"); return end
    frame:Hide()
    ns.refresh()
  end)
  apply:SetPoint("BOTTOMRIGHT", -14, 14)
  local clear = modalButton(frame, rule and L("Use the percentages") or L("Delete"), 150, 25, function()
    if ns.inCombat() then return end
    if rule then ns.setRuleFormula(ruleName, kind, nil) elseif customName then ns.setCustomPrice(customName, nil) end
    frame:Hide()
    ns.refresh()
  end)
  clear:SetPoint("RIGHT", apply, "LEFT", -8, 0)
end

function ns.openImportPreview(plan)
  if ns.inCombat() or type(plan) ~= "table" or type(plan.result) ~= "table" then return end
  if not window then build() end
  selectView("groups")
  window:Show()
  closeDialogs()
  local frame, body = dialog(L("TradeSkillMaster import preview"), 208)
  local result = plan.result
  body:SetText(string.format(L("%s\n%d groups \194\183 %d items \194\183 %d rules\n%d sales \194\183 %d buys \194\183 %d alts\n%d conflicts \194\183 %d skipped \194\183 %d approximated"),
    tostring(result.profile or ""), result.groups or 0, result.items or 0, result.rules or 0,
    result.sales or 0, result.buys or 0, result.chars or 0,
    result.conflicts or 0, result.skipped or 0, result.approximated or 0))
  local apply = modalButton(frame, L("Import \194\183 keep conflicts"), 186, 26, function()
    if ns.inCombat() then return end
    local applied, reason = ns.commitTSM(plan)
    if not applied then body:SetText(ns.importProblem(reason)); return end
    ns.pendingTSM = nil
    frame:Hide()
    ns.refresh()
  end)
  apply:SetPoint("BOTTOMRIGHT", -14, 14)
end

function ns.toggleWindow()
  if ns.inCombat() then ns.tell(L("Open it after combat.")); return end
  if not window then build() end
  if window:IsShown() then window:Hide() else
    if not window.docked then view = isScanView(view) and not ns.ahOpen and "ledger" or view end
    window:Show()
    ns.keepOffProfession()
  end
end

function ns.openView(key)
  if ns.inCombat() then ns.tell(L("Open it after combat.")); return end
  if not window then build() end
  view = key
  scrollOffset = 0
  if not window:IsShown() then window:Show(); ns.keepOffProfession() end
  ns.redraw()
end

-- Beside the profession window ----------------------------------------------------------------

-- A shown frame's edges in UIParent units, or nil.
local function screenRect(f)
  if type(f) ~= "table" or not f.IsShown or f:IsShown() ~= true then return nil end
  local l, r, t, b = f:GetLeft(), f:GetRight(), f:GetTop(), f:GetBottom()
  local scale, parentScale = f:GetEffectiveScale(), UIParent:GetEffectiveScale()
  for _, v in ipairs({ l, r, t, b, scale, parentScale }) do if type(v) ~= "number" then return nil end end
  if parentScale <= 0 then return nil end
  local k = scale / parentScale
  return { l = l * k, r = r * k, t = t * k, b = b * k }
end

-- Where the window's top left goes (UIParent units) so it stops covering `avoid`: right of it when
-- it fits, else left of it, else against the screen edge with more room. nil when nothing overlaps.
function ns.spotBeside(win, avoid, screenWidth)
  if not (win and avoid and type(screenWidth) == "number") then return nil end
  if win.l >= avoid.r or win.r <= avoid.l or win.b >= avoid.t or win.t <= avoid.b then return nil end
  local width, gap = win.r - win.l, 4
  if avoid.r + gap + width <= screenWidth then return avoid.r + gap, avoid.t end
  if avoid.l - gap - width >= 0 then return avoid.l - gap - width, avoid.t end
  if avoid.l > screenWidth - avoid.r then return 0, avoid.t end
  return math.max(0, screenWidth - width), avoid.t
end

-- When a profession window opens (or GoldCandle opens beside one), moves GoldCandle off it and off
-- its queue pane, without changing the spot it is remembered at; leaveProfession puts it back.
function ns.keepOffProfession()
  if not window or not window:IsShown() or window.docked == true or ns.inCombat() then return false end
  local avoid
  local pane = ns.craftPane and ns.craftPane()
  local frames = { ProfessionsFrame or false, TradeSkillFrame or false, CraftFrame or false, pane or false }
  -- The profession tabs on its right edge stay clickable too.
  if ProfessionsFrame and screenRect(ProfessionsFrame) and ns.professionTabs then
    for _, tab in ipairs(ns.professionTabs()) do frames[#frames + 1] = tab end
  end
  for _, f in ipairs(frames) do
    local r = f and screenRect(f)
    if r then
      avoid = avoid and { l = math.min(avoid.l, r.l), r = math.max(avoid.r, r.r), t = math.max(avoid.t, r.t), b = math.min(avoid.b, r.b) } or r
    end
  end
  if not avoid then return false end
  local x, y = ns.spotBeside(screenRect(window), avoid, UIParent:GetWidth())
  local scale = window:GetScale()
  if not x or type(scale) ~= "number" or scale <= 0 then return false end
  window:ClearAllPoints()
  window:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", x / scale, y / scale)
  window.besideProfession = true
  return true
end

function ns.leaveProfession()
  if not window or window.besideProfession ~= true then return end
  window.besideProfession = nil
  if window.docked == true or ns.inCombat() then return end
  window:ClearAllPoints()
  local saved = ns.db().settings.pos
  if type(saved) == "table" and saved[1] then window:SetPoint(saved[1], UIParent, saved[2], saved[3], saved[4]) else window:SetPoint("CENTER") end
end

-- For tests and other addons: the window frame and the rows the list shows now.
function ns.mainWindow() return window end
function ns.listRows() return data end
function ns.listTitles() return list and list.titles or {} end

function ns.showDocked()
  if ns.inCombat() then return end
  if not window then build() end
  local saved = ns.db().settings.posAH
  window:ClearAllPoints()
  if type(saved) == "table" and saved[1] then
    window:SetPoint(saved[1], UIParent, saved[2], saved[3], saved[4])
    window.docked = true
  elseif AuctionHouseFrame and AuctionHouseFrame:IsShown() then
    local width = WIDTH * window:GetScale() + 4
    local right, left = AuctionHouseFrame:GetRight(), AuctionHouseFrame:GetLeft()
    if right and right + width <= UIParent:GetWidth() then
      window:SetPoint("TOPLEFT", AuctionHouseFrame, "TOPRIGHT", 4, 0)
    elseif left and left >= width then
      window:SetPoint("TOPRIGHT", AuctionHouseFrame, "TOPLEFT", -4, 0)
    else
      window:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -12, -76)
    end
    window.docked = true
  else
    -- Another addon replaced the auction house window: stand at the left edge until dragged.
    window:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 20, -80)
    window.docked = true
  end
  if view == "ledger" or view == "groups" or view == "stock" then view = "today" end
  window:Show()
  ns.redraw()
end

function ns.hideDocked()
  if not window then return end
  if window.docked then
    window.docked = false
    window:Hide()
    window:ClearAllPoints()
    local saved = ns.db().settings.pos
    if type(saved) == "table" and saved[1] then window:SetPoint(saved[1], UIParent, saved[2], saved[3], saved[4]) else window:SetPoint("CENTER") end
    window:SetHeight(ns.savedHeight())
  end
end

-- Keep the window current while something runs.
local since = 0
local watcher = CreateFrame("Frame")
watcher:SetScript("OnUpdate", function(_, elapsed)
  since = since + (elapsed or 0)
  if since < 0.25 then return end
  since = 0
  local scanView = isScanView(view)
  if scanView and window and window:IsShown() and (ns.searching() or ns.fullScanState) then ns.redraw() end
end)

-- Mailbox -------------------------------------------------------------------------------------

-- Room after the mail window's last tab: with a controller the game draws its RB hint there, 26 wide, over whatever stands
-- beside the tab. It hid the first letter of "Remplir le courrier".
local TAB_GAP = 30
local mailButton
function ns.refreshMail()
  if not mailButton then return end
  mailButton:SetLabel(ns.isOpeningMail() and L("Stop") or L("Open all"))
end
ns.on("MAIL_SHOW", function()
  if mailButton or not MailFrame or ns.inCombat() then ns.refreshMail(); return end
  -- (0.6.2) On the inbox page only: parented to the mail window it stayed on the Send Mail page, half hidden behind
  -- the money boxes.
  mailButton = flatButton(InboxFrame or MailFrame, L("Open all"), 110, 22, function()
    if ns.isOpeningMail() then ns.stopMail() else ns.openAll() end
    ns.refreshMail()
  end)
  setBackdrop(mailButton, { 0.30, 0.23, 0.05, 1 }, GOLD)
  -- Beside the window's own tabs: left of the game's Open All it covered the Prev button.
  local tabs = MailFrame.numTabs or 2
  local lastTab = _G["MailFrameTab" .. tabs] or MailFrameTab2
  if lastTab then mailButton:SetPoint("LEFT", lastTab, "RIGHT", TAB_GAP, 0)
  elseif InboxFrame then mailButton:SetPoint("BOTTOM", InboxFrame, "BOTTOM", 0, 92)
  else mailButton:SetPoint("TOP", MailFrame, "BOTTOM", 0, -4) end
  mailButton:SetScript("OnEnter", function(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine("GoldCandle")
    GameTooltip:AddLine(L("Takes the gold and items of every mail (not cash on delivery) and records your sales."), 1, 1, 1, true)
    GameTooltip:Show()
  end)
  mailButton:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  -- Fill mail: on the Send Mail page, the items your groups send to another character (Mail tab, Banker).
  local fillParent = SendMailFrame or MailFrame
  local fill = flatButton(fillParent, L("Fill mail"), 110, 22, function()
    local to, added = ns.fillMail()
    if added == nil then return end -- another character's items are attached: it said so
    if not to then ns.tell(L("Nothing in your bags to mail. Choose where groups go in the Mail tab, Banker."))
    else ns.mailHint(to); ns.tell(string.format(L("%d stacks ready for %s: check them and press Send."), added, to)) end
  end)
  setBackdrop(fill, { 0.30, 0.23, 0.05, 1 }, GOLD)
  -- The same place as Open all, which only shows on the inbox: on the page itself it covered the money boxes.
  if SendMailFrame and lastTab then fill:SetPoint("LEFT", lastTab, "RIGHT", TAB_GAP, 0) else fill:SetPoint("TOP", MailFrame, "BOTTOM", 120, -4) end
  fill:SetScript("OnEnter", function(self)
    if not GameTooltip then return end
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine("GoldCandle")
    local plan, order = ns.mailPlan()
    if #order == 0 then GameTooltip:AddLine(L("Nothing in your bags to mail. Choose where groups go in the Mail tab, Banker."), 1, 1, 1, true) end
    for _, to in ipairs(order) do GameTooltip:AddDoubleLine(to, string.format(L("%d stacks"), #plan[to]), 1, 1, 1, 1, 1, 1) end
    GameTooltip:Show()
  end)
  fill:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  ns.fillButton = fill
  ns.refreshMail()
end)

-- The mailbox's alt list: every other character with its role and professions, beside the mail window. A click fills
-- the Send Mail page with that character's name and what is ready for it (grouped goods by role, reagents of crafts
-- queued for it); right-click changes its role. You still press Send.
-- (0.9.0) GoldCandle never opens the Send Mail page itself. Pressing the game's tab from an addon marks the mail
-- window's own state as the addon's, and the game then refuses to close the window ("GoldCandle has been blocked").
-- From the inbox, the name waits until the player clicks Send Mail.
local altPanel, waiting, hooked, hinted
-- The Send Mail tab as the game writes it, in the game's own language.
local function sendTabName()
  local text = MailFrameTab2 and MailFrameTab2.GetText and MailFrameTab2:GetText()
  return type(text) == "string" and text ~= "" and text or SENDMAIL or "Send Mail"
end
function ns.mailHint(name, waits)
  if not altPanel then return end
  hinted = not waits and name or nil
  altPanel.hint:SetText(not name and "" or waits and "|cffd4b038" .. string.format(L("Now click \"%s\": %s"), sendTabName(), name) .. "|r" or string.format(L("To: %s"), name))
end
local function sendPageOpen() return not SendMailFrame or SendMailFrame:IsShown() end
local function fillFor(name)
  waiting = nil
  local added = ns.fillMailFor(name)
  if added == nil then ns.mailHint(); return end -- another character's items are attached: it said so
  ns.mailHint(name)
  if added > 0 then ns.tell(string.format(L("%d stacks ready for %s: check them and press Send."), added, name))
  else ns.tell(string.format(L("%s is in the To box. Nothing in your bags goes to them yet: add items or give them a role (right-click)."), name)) end
end
local ALT_ROWS = 12
function ns.refreshAltPanel()
  if not altPanel or not altPanel:IsShown() then return end
  local list = ns.mailAltList()
  altPanel.empty:SetShown(#list == 0)
  for i = 1, ALT_ROWS do
    local b, row = altPanel.rows[i], list[i]
    if row then
      local role = row.role and ("|cffd4b038" .. L(ns.MAIL_ROLE_LABEL[row.role]) .. "|r") or ("|cff9d9d9d" .. ns.profText(row.profs, true) .. "|r")
      b:SetLabel(row.name .. "  " .. role .. (row.ready > 0 and ("  |cff40c040" .. string.format(L("%d ready"), row.ready) .. "|r") or ""))
      b.row = row
      b:Show()
    else
      b.row = nil
      b:Hide()
    end
  end
end
local function buildAltPanel()
  if altPanel or not MailFrame then return end
  altPanel = CreateFrame("Frame", nil, MailFrame, "BackdropTemplate")
  altPanel:SetSize(270, 68 + ALT_ROWS * 24)
  altPanel:SetPoint("TOPLEFT", MailFrame, "TOPRIGHT", 4, 0)
  setBackdrop(altPanel)
  local title = altPanel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  title:SetPoint("TOPLEFT", 10, -10)
  title:SetText("|cffd4b038GoldCandle|r  " .. L("Send to"))
  altPanel.empty = altPanel:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  altPanel.empty:SetPoint("TOPLEFT", 10, -34)
  altPanel.empty:SetWidth(250)
  altPanel.empty:SetJustifyH("LEFT")
  altPanel.empty:SetText(L("Log in once on each character so GoldCandle knows it."))
  altPanel.hint = altPanel:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  altPanel.hint:SetPoint("BOTTOMLEFT", 10, 10)
  altPanel.hint:SetWidth(250)
  altPanel.hint:SetJustifyH("LEFT")
  -- The line goes when the box holds another name: typed by hand, or the game's own Reply. Looked at from here, because
  -- nothing of GoldCandle may listen to the game's box (Mail.lua).
  local since = 0
  altPanel:SetScript("OnUpdate", function(_, elapsed)
    since = since + (elapsed or 0)
    if since < 0.3 then return end
    since = 0
    local box = SendMailNameEditBox
    local text = hinted and box and box.GetText and box:GetText()
    if text and not ns.secret(text) and text ~= ns.mailName(hinted) then ns.mailHint() end
  end)
  if SendMailFrame and MailFrameTab2 and not hooked then
    hooked = true
    -- Only the player's own click on the tab fills the waiting mail, once the game is done opening the page. The page
    -- also opens for the game's Reply, which then writes the sender's name over ours: the items would be attached for
    -- one character and addressed to someone else. Opened any other way, the waiting name is forgotten.
    MailFrameTab2:HookScript("OnClick", function()
      if waiting and sendPageOpen() and not ns.inCombat() then fillFor(waiting); ns.refreshAltPanel() end
    end)
    SendMailFrame:HookScript("OnShow", function()
      if waiting then ns.after(0, function() if waiting and sendPageOpen() then waiting = nil; ns.mailHint() end end) end
    end)
  end
  altPanel.rows = {}
  for i = 1, ALT_ROWS do
    local b = flatButton(altPanel, "", 250, 22, nil)
    b:SetPoint("TOPLEFT", 10, -32 - (i - 1) * 24)
    b.text:SetJustifyH("LEFT")
    b:RegisterForClicks("LeftButtonUp", "RightButtonUp")
    b:SetScript("OnClick", function(self, button)
      local row = self.row
      if not row or ns.inCombat() then return end
      if button == "RightButton" then
        ns.cycleMailRole(row.name)
      elseif sendPageOpen() then
        fillFor(row.name)
      else
        waiting = row.name
        ns.mailHint(row.name, true)
        ns.tell(string.format(L("Now click \"%s\": the mail for %s fills in by itself."), sendTabName(), row.name))
      end
      ns.refreshAltPanel()
    end)
    b:SetScript("OnEnter", function(self)
      self:SetBackdropBorderColor(color(GOLD, 0.9))
      local row = self.row
      if not row or not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(row.name)
      if row.role then GameTooltip:AddLine(L(ns.MAIL_ROLE_LABEL[row.role]), GOLD[1], GOLD[2], GOLD[3]) end
      GameTooltip:AddLine(ns.profText(row.profs), 1, 1, 1, true)
      local counts = {}
      for _, s in ipairs(ns.mailItemsFor(row.name)) do counts[s.id] = (counts[s.id] or 0) + (s.count or 1) end
      for id, n in pairs(counts) do GameTooltip:AddDoubleLine(ns.itemName(id), "x" .. n, 1, 1, 1, 1, 1, 1) end
      GameTooltip:AddLine(L("Click: fill a mail for them. Right-click: role (AH flipper, asset manager, banker)."), 0.6, 0.6, 0.6, true)
      GameTooltip:Show()
    end)
    b:SetScript("OnLeave", function(self) self:SetBackdropBorderColor(0.35, 0.33, 0.28, 1); if GameTooltip then GameTooltip:Hide() end end)
    altPanel.rows[i] = b
  end
  altPanel:SetScript("OnShow", function() ns.refreshAltPanel() end)
end
ns.on("MAIL_SHOW", function()
  if ns.inCombat() or not ns.switchOn("mailAlts", true) then return end
  buildAltPanel()
  if altPanel then altPanel:Show(); ns.refreshAltPanel() end
end)
ns.on("BAG_UPDATE_DELAYED", function() ns.refreshAltPanel() end)
ns.on("MAIL_SEND_SUCCESS", function() ns.mailHint(); ns.after(0.5, ns.refreshAltPanel) end)
ns.on("MAIL_CLOSED", function() waiting = nil; ns.mailHint() end)

-- The card after Open all: gold collected, sales and their real profit, items, expired, what is left; with the sale
-- sound (GoldCandle's chime by default).
local summaryCard
function ns.showMailSummary(sum)
  if ns.inCombat() or (not sum.force and not ns.switchOn("mailCard", true)) then return end
  if not summaryCard then
    summaryCard = CreateFrame("Frame", nil, UIParent, "BackdropTemplate")
    summaryCard:SetSize(260, 150)
    summaryCard:SetFrameStrata("DIALOG")
    setBackdrop(summaryCard, nil, GOLD)
    summaryCard.icon = summaryCard:CreateTexture(nil, "ARTWORK")
    summaryCard.icon:SetSize(36, 36)
    summaryCard.icon:SetPoint("TOPLEFT", 12, -12)
    summaryCard.icon:SetTexture("Interface\\AddOns\\GoldCandle\\Media\\Logo")
    summaryCard.title = summaryCard:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
    summaryCard.title:SetPoint("TOPLEFT", 56, -14)
    summaryCard.gold = summaryCard:CreateFontString(nil, "OVERLAY", "GameFontHighlightLarge")
    summaryCard.gold:SetPoint("TOPLEFT", 56, -34)
    summaryCard.body = summaryCard:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    summaryCard.body:SetPoint("TOPLEFT", 14, -60)
    summaryCard.body:SetWidth(232)
    summaryCard.body:SetJustifyH("LEFT")
    local close = CreateFrame("Button", nil, summaryCard, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 0, 0)
    close:SetScript("OnClick", function() summaryCard:Hide() end)
    summaryCard:EnableMouse(true)
    summaryCard:SetScript("OnMouseUp", function() summaryCard:Hide() end)
  end
  summaryCard:ClearAllPoints()
  if MailFrame and MailFrame:IsShown() then summaryCard:SetPoint("TOPLEFT", MailFrame, "BOTTOMLEFT", 0, -6)
  else summaryCard:SetPoint("TOP", UIParent, "TOP", 0, -140) end
  summaryCard.title:SetText(sum.title or L("Mail collected"))
  summaryCard.gold:SetText(sum.big or ("+" .. ns.ownMoney(sum.money or 0)))
  local lines = {}
  for _, line in ipairs(sum.lines or {}) do lines[#lines + 1] = line end
  if (sum.sales or 0) > 0 then
    lines[#lines + 1] = string.format(L("%d sales"), sum.sales) .. (sum.profit and ("  \194\183  " .. L("profit") .. " " .. ns.signedMoney(sum.profit)) or "")
  end
  if (sum.items or 0) > 0 then lines[#lines + 1] = string.format(L("%d items into your bags"), sum.items) end
  if (sum.expired or 0) > 0 then lines[#lines + 1] = "|cffe0a040" .. string.format(L("%d expired back: post them again"), sum.expired) .. "|r" end
  if (sum.left or 0) > 0 then lines[#lines + 1] = "|cff9d9d9d" .. string.format(L("%d mails left"), sum.left) .. (sum.reason and (" \194\183 " .. sum.reason) or "") .. "|r" end
  summaryCard.body:SetText(table.concat(lines, "\n"))
  summaryCard:SetHeight(72 + 16 * math.max(1, #lines))
  summaryCard:Show()
  local shownAt = GetTime and GetTime() or 0
  summaryCard.shownAt = shownAt
  ns.after(20, function() if summaryCard.shownAt == shownAt then summaryCard:Hide() end end)
end

-- Gold from someone you don't know, after Open all (Ledger.lua): one question per sender. Take opens their mail with
-- the next Open all pass, Leave keeps it in the mailbox.
local question
function ns.hideMailQuestion() if question then question:Hide() end end
function ns.askMailGold(list)
  local allowed, at, any = {}, 0, false
  local function ask()
    at = at + 1
    local who = list[at]
    if not who then
      question:Hide()
      if any then ns.openAll(allowed); if ns.refreshMail then ns.refreshMail() end end
      return
    end
    local name = who.sender ~= "" and who.sender or L("an unknown sender")
    question.body:SetText(string.format(who.mails > 1 and L("%s sent you %s in %d mails.") or L("%s sent you %s."), "|cffffffff" .. name .. "|r", ns.ownMoney(who.money), who.mails)
      .. "\n" .. L("Not one of your characters, a guildmate, a friend or someone you traded with. Gold you did not expect can get an account held by Blizzard."))
    question.who = who
  end
  if not question then
    question = CreateFrame("Frame", nil, UIParent, "BackdropTemplate")
    question:SetSize(330, 136)
    question:SetFrameStrata("DIALOG")
    question:EnableMouse(true)
    setBackdrop(question, nil, GOLD)
    question.title = question:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    question.title:SetPoint("TOPLEFT", 12, -10)
    question.title:SetText("GoldCandle \194\183 " .. L("Take this gold?"))
    question.body = question:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    question.body:SetPoint("TOPLEFT", 12, -30)
    question.body:SetWidth(306)
    question.body:SetJustifyH("LEFT")
    question.take = flatButton(question, L("Take it"), 120, 22, function() question.answer(true) end)
    question.take:SetPoint("BOTTOMLEFT", 12, 10)
    question.leave = flatButton(question, L("Leave it in the mailbox"), 178, 22, function() question.answer(false) end)
    question.leave:SetPoint("BOTTOMRIGHT", -12, 10)
  end
  question.answer = function(yes)
    allowed[question.who.sender] = yes
    any = any or yes
    ask()
  end
  question:ClearAllPoints()
  if MailFrame and MailFrame:IsShown() then question:SetPoint("CENTER", MailFrame, "CENTER", 0, 0)
  else question:SetPoint("TOP", UIParent, "TOP", 0, -60) end
  question:Show()
  ask()
end
function ns.mailQuestion() return question end

-- The card after the daily run: what it did and the profit it expects, with the sale sound.
function ns.showRunCard(run)
  if ns.inCombat() or not ns.switchOn("runCard", true) then return end
  local lines = {
    string.format(L("Cancelled %d \194\183 posted %d worth %s"), run.cancel or 0, run.post or 0, ns.ownMoney(run.postValue or 0, true)),
    string.format(L("Bought %d for %s"), run.buy or 0, ns.ownMoney(run.spent or 0, true)),
    "|cff9d9d9d" .. string.format(L("Done in %s. Next: Open all at a mailbox tomorrow."), ns.duration(run.dur or 0)) .. "|r",
  }
  ns.showMailSummary({ title = L("Daily run done"), big = L("Expected profit") .. " " .. ns.signedMoney(run.profit or 0), lines = lines, force = true })
  if ns.playSaleSound then ns.playSaleSound() end
end

-- At the bank: Take to post moves what your groups post from the bank into your bags (up to each rule's cap).
-- Bag addons often hide Blizzard's BankFrame and show their own, so the button belongs to UIParent and sits under
-- whichever bank window is on screen: a known bag addon's, Blizzard's, or, when none is found, the top of the screen.
local BANK_HOSTS = {
  "Baganator_SingleViewBankViewFrame", "Baganator_CategoryViewBankViewFrame", "Baganator_BankViewFrame",
  "BagnonBankFrame1", "BagnonFramebank", "ARKINV_Frame3", "AdiBagsContainer2", "ElvUI_BankContainerFrame",
  "BankFrame",
}
ns.BANK_HOSTS = BANK_HOSTS
function ns.bankHost()
  for _, name in ipairs(BANK_HOSTS) do
    local frame = _G[name]
    if type(frame) == "table" and frame.IsVisible and frame:IsVisible() then return frame, name end
  end
end
local restockButton
local function placeRestockButton()
  if not restockButton or not ns.bankIsOpen() then return end
  local host = ns.bankHost()
  restockButton:ClearAllPoints()
  if host then restockButton:SetPoint("TOPRIGHT", host, "BOTTOMRIGHT", 0, -4)
  else restockButton:SetPoint("TOP", UIParent, "TOP", 0, -120) end
  ns.restockAnchor = host or false
  restockButton:Show()
end
ns.placeRestockButton = placeRestockButton
ns.restockButton = function() return restockButton end
ns.on("BANKFRAME_OPENED", function()
  if ns.inCombat() or not UIParent then return end
  if not restockButton then
    restockButton = flatButton(UIParent, L("Take to post"), 120, 22, function() ns.restockCommand() end)
    setBackdrop(restockButton, { 0.30, 0.23, 0.05, 1 }, GOLD)
    restockButton:SetFrameStrata("HIGH")
    restockButton:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_TOP")
      GameTooltip:AddLine("GoldCandle")
      local plan, items = ns.restockPlan()
      GameTooltip:AddLine(string.format(L("Takes %d stacks of %d items your groups post, up to each rule's cap less what your bags and auctions hold."), #plan, items), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    restockButton:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end
  placeRestockButton()
  -- Bag addons open their bank window a moment after the event: look again once it is up.
  if C_Timer and C_Timer.After then C_Timer.After(0.3, placeRestockButton) end
end)
ns.on("BANKFRAME_CLOSED", function() if restockButton then restockButton:Hide() end end)

-- Key binding (Options > Keybindings > AddOns > GoldCandle): one key press does the next
-- post, buy or cancel, like the big button. A key press counts as a click for the auction house.
BINDING_HEADER_GOLDCANDLE = "GoldCandle"
BINDING_NAME_GOLDCANDLE_NEXT = L("Do the next post, buy or cancel")
-- The key binding: the next click of the scan on screen, or of the daily run (which it starts
-- when there is nothing else to click).
function GoldCandle_Next()
  if not ns.ahOpen then return end
  local modal = window and rawget(window, "modal")
  if modal and modal:IsVisible() then return end
  ns.detailRow = nil
  if view == "today" or ns.routineActive() or not ns.currentRow() then ns.routineKey() else ns.nextAction() end
  ns.refresh()
end
