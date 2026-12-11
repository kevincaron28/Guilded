-- Window: one panel beside the auction house (or on its own with /gc) with six tabs:
-- Post, Cancel, Buy, Vendor, Ledger, Groups. And the mailbox's Open all button.
local _, ns = ...
local L = ns.L

local GOLD = { 0.83, 0.69, 0.22 }
local BG = { 0.05, 0.06, 0.09, 0.97 }
local ROW_H, ROWS = 22, 14
local WIDTH, HEIGHT = 470, 540

local window, tabs, view, list, footer = nil, {}, "post", nil, {}
local ledgerView, ledgerPeriod, ledgerFilter = "resale", 30, ""
local groupOpen = nil
local scrollOffset = 0

local REASONS = {
  match = "Matches the lowest price", alone = "Nobody else sells it: usual price", abovemax = "Others ask too much: highest price",
  belowfloor = "Lowest is under your floor", cap = "Post limit reached", noprice = "No price yet: scan the whole house",
  nosearch = "Search failed", undercut = "Someone is cheaper", newer = "Newer listing at your price", raise = "Can be reposted higher",
  ok = "Still the cheapest", gone = "No longer in your bags", belowvendor = "Below vendor price", refused = "The game refused it",
  noanswer = "No answer from the house", pricemoved = "Price went up: skipped", skipped = "Skipped",
  stale = "Refresh the market price", budget = "Spending limit reached", priceunavailable = "Price unavailable",
  postwarning = "Confirm the post", unknownoutcome = "Outcome unknown · check the auction house",
  changeditem = "Item changed · scan again",
}

local function color(t, a) return t[1], t[2], t[3], a or 1 end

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

-- The list ---------------------------------------------------------------------------

local data = {} -- rows of { icon, name, a, b, c, id, link, tint, onClick, onRightClick }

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
  for i, spec in ipairs({ { "LEFT", 28 }, { "RIGHT", -214 }, { "RIGHT", -124 }, { "RIGHT", -4 } }) do
    local h = l:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    h:SetPoint(spec[1], l, "TOP" .. spec[1], spec[2], 8)
    l.header[i] = h
  end
  l.rows = {}
  for i = 1, ROWS do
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
    r:SetScript("OnEnter", function(self)
      local d = self.data
      if not d or ns.inCombat() or not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      local item = d.link or d.id
      ns.hoverHint = (item and d.hint) and { id = d.id or ns.itemID(d.link), text = d.hint } or nil
      if d.link then GameTooltip:SetHyperlink(d.link)
      elseif d.id then GameTooltip:SetItemByID(d.id) end
      if d.hint and not item then GameTooltip:AddLine(d.hint, 0.8, 0.8, 0.8, true) end
      GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() ns.hoverHint = nil; if GameTooltip then GameTooltip:Hide() end end)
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
    local d = data[i + scrollOffset]
    r.data = d
    if d then
      r:Show()
      local icon = d.icon
      if not icon and d.id then local _, _, _, _, tex = ns.itemInfo(d.id); icon = tex end
      r.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark")
      r.icon:SetShown(d.noIcon ~= true)
      r.barTex:SetShown(d.bar ~= nil)
      if d.bar then r.barTex:SetWidth(math.max(2, 200 * d.bar)) end
      r.name:SetPoint("LEFT", d.indent or 28, 0)
      r.name:SetText(d.name or "")
      r.a:SetText(d.a or "")
      -- The name stops before the first number column (the ledger's "96 @ 1s 8c" is wide).
      local left = d.indent or 28
      local aWidth = (d.a and d.a ~= "" and r.a.GetStringWidth) and r.a:GetStringWidth() or 0
      if type(aWidth) ~= "number" then aWidth = 0 end
      r.name:SetWidth(math.max(60, math.min(260, (WIDTH - 20 - 214 - aWidth) - left - 8)))
      r.b:SetText(d.b or "")
      r.c:SetText(d.c or "")
      local alpha = d.dim and 0.45 or 1
      r.name:SetAlpha(alpha); r.a:SetAlpha(alpha); r.b:SetAlpha(alpha); r.c:SetAlpha(alpha); r.icon:SetAlpha(alpha)
      if d.mark then r.bg:SetColorTexture(GOLD[1], GOLD[2], GOLD[3], 0.18) else r.bg:SetColorTexture(1, 1, 1, (i % 2 == 0) and 0.03 or 0) end
    else
      r:Hide()
    end
  end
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

local function setHeaders(a, b, c, name)
  list.header[1]:SetText(name or L("Item"))
  list.header[2]:SetText(a or ""); list.header[3]:SetText(b or ""); list.header[4]:SetText(c or "")
end

-- Scan views ---------------------------------------------------------------------------

local KIND_LABEL = { post = "Post", cancel = "Cancel", buy = "Buy", vendor = "Vendor" }

local function scanSummary(scan)
  local todo, doneN, skip, failed, value = 0, 0, 0, 0, 0
  for _, r in ipairs(scan.rows) do
    if r.state == "todo" or r.state == "confirm" or r.state == "busy" then todo = todo + 1; value = value + (r.profit or (r.price or 0) * (r.qty or 1))
    elseif r.state == "done" then doneN = doneN + 1
    elseif r.state == "failed" then failed = failed + 1
    else skip = skip + 1 end
  end
  return todo, doneN, skip, failed, value
end

local function rowFor(r)
  local d = { id = r.id, link = r.link, name = qualityName(r.id, r.name), dim = r.state == "skip" or r.state == "done", mark = r == ns.currentRow() }
  d.onClick = function() ns.pickRow(r); ns.refresh() end
  local reason = r.reason and L(REASONS[r.reason] or r.reason) or ""
  if r.state == "busy" then reason = L("Waiting for the auction house...") end
  if r.kind == "post" then
    d.a = r.qty and ("x" .. r.qty) or ""
    d.b = r.price and ns.money(r.price) or (r.lowest and ns.money(r.lowest) or "")
    d.c = r.state == "done" and ("|cff40c040" .. L("Posted") .. "|r") or r.state == "failed" and ("|cffe05050" .. reason .. "|r") or reason
    if r.reason == "belowfloor" then d.hint = string.format(L("Lowest %s, your floor %s. Kept in your bags."), ns.money(r.lowest), ns.money(r.floor)) end
  elseif r.kind == "cancel" then
    d.a = r.qty and ("x" .. r.qty) or ""
    d.b = ns.money(r.price)
    d.c = r.state == "done" and ("|cff40c040" .. L("Cancelled") .. "|r") or r.state == "failed" and ("|cffe05050" .. reason .. "|r") or reason
    if r.newPrice then d.hint = string.format(L("Repost at %s (floor %s)."), ns.money(r.newPrice), ns.money(r.floor)) end
    if r.reason == "belowfloor" then d.hint = string.format(L("Lowest %s is under your floor %s: kept."), ns.money(r.lowest), ns.money(r.floor)) end
  else
    d.a = "x" .. (r.qty or 1)
    d.b = ns.money(r.price)
    if r.state == "done" then d.c = "|cff40c040" .. L("Bought") .. "|r"
    elseif r.state == "failed" or r.state == "skip" then d.c = "|cffe05050" .. reason .. "|r"
    else d.c = "|cff40c040+" .. ns.money(r.profit or 0) .. "|r" end
    d.hint = string.format(L("Total %s · estimated gain %s"), ns.money(r.actualTotal or r.confirmTotal or r.total), ns.money(r.profit))
    if r.maxPrice then d.hint = d.hint .. "\n" .. string.format(L("Limit per unit %s"), ns.money(r.maxPrice)) end
  end
  if reason ~= "" and not d.hint then d.hint = reason end
  if r.floor or r.deposit or r.cancelCost then
    local costs = {}
    if r.floor then costs[#costs + 1] = string.format(L("Floor %s"), ns.money(r.floor)) end
    if r.deposit then costs[#costs + 1] = string.format(L("Deposit %s"), ns.money(r.deposit)) end
    if r.cancelCost then costs[#costs + 1] = string.format(L("Estimated cancel cost %s"), ns.money(r.cancelCost)) end
    d.hint = (d.hint and d.hint .. "\n" or "") .. table.concat(costs, " · ")
  end
  return d
end

local function actionLabel(row)
  if not row then return nil end
  if row.state == "busy" then return L("Waiting for the auction house...") end
  if row.kind == "post" and row.state == "confirm" then
    return string.format(L("Confirm post · %s per unit"), ns.money(row.price, true))
  end
  if row.kind == "post" then return string.format(L("Post %d · %s per unit"), row.qty or 1, ns.money(row.price, true)) end
  if row.kind == "cancel" then return string.format(L("Cancel %d"), row.qty or 1) end
  if row.state == "confirm" then return string.format(L("Confirm: %d for %s"), row.qty or 1, ns.money(row.confirmTotal or row.total or 0, true)) end
  return string.format(L("Buy %d for %s"), row.qty or 1, ns.money(row.total or (row.price or 0) * (row.qty or 1), true))
end

local function drawScan()
  local scan = ns.scan
  local kind = view
  setHeaders(L("Qty"), kind == "cancel" and L("Your price") or L("Price"), (kind == "buy" or kind == "vendor") and L("Profit") or L("Status"))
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
    })[kind]
  else
    for _, r in ipairs(scan.rows) do data[#data + 1] = rowFor(r) end
    list.emptyText = scan.finished and L("Nothing to do.") or L("Searching...")
    local todo, doneN, skip, failed, value = scanSummary(scan)
    if scan.finished then
      status = string.format(L("%d to do, %d done, %d kept, %d failed."), todo, doneN, skip, failed)
      if (kind == "buy" or kind == "vendor") and todo > 0 then
        status = status .. " " .. string.format(L("Estimated gain %s"), ns.money(value))
      end
      if scan.stopped then status = L("Scan stopped") .. " · " .. status end
      if (scan.failedSearches or 0) > 0 then
        status = status .. " · " .. string.format(L("%d searches incomplete"), scan.failedSearches)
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
  footer.scan:SetLabel(running and L("Stop") or (scan and scan.kind == kind and L("Scan again") or string.format(L("%s scan"), L(KIND_LABEL[kind]))))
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
      hint = hint .. string.format(" · %s (%s)", confidence.source, age)
    end
    footer.review:SetText((row.name or ns.itemName(row.id)) .. "  ·  " .. hint:gsub("\n", " · "))
    footer.review:Show()
  end
  local ready, wait = ns.fullScanReady()
  local shopping = kind == "buy" or kind == "vendor"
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
end

-- Ledger --------------------------------------------------------------------------------

local function matches(id, name)
  if ledgerFilter == "" then return true end
  local n = (name or ns.itemName(id) or ""):lower()
  return n:find(ledgerFilter:lower(), 1, true) ~= nil
end

-- What a flipper wants to know about one item, on hover in the resale view.
local function resaleHint(r)
  local lines = {}
  local market = ns.market(r.id)
  if r.unitCost and r.avgSell then
    local margin = math.floor(r.avgSell * ns.CUT - r.unitCost + 0.5)
    local pct = r.unitCost > 0 and math.floor(100 * margin / r.unitCost + 0.5) or 0
    lines[#lines + 1] = string.format(L("Margin per item: %s (%d%%) after the house's cut."), (margin >= 0 and "" or "-") .. ns.money(math.abs(margin)), pct)
  end
  if (r.unmatchedQty or 0) > 0 then lines[#lines + 1] = string.format(L("Cost unknown for %d sold units"), r.unmatchedQty) end
  local listed = r.soldQty + r.expired + r.cancelled
  if listed > 0 then
    lines[#lines + 1] = string.format(L("Sell-through: %d%% (%d sold, %d expired, %d cancelled)."), math.floor(100 * r.soldQty / listed + 0.5), r.soldQty, r.expired, r.cancelled)
  end
  if (r.stock or 0) > 0 then
    lines[#lines + 1] = string.format(L("In stock on your characters: %d"), r.stock) .. (market and string.format(L(", worth %s at market."), ns.money(market * r.stock)) or ".")
  end
  if market then lines[#lines + 1] = string.format(L("Market now: %s."), ns.money(market)) end
  lines[#lines + 1] = string.format(L("Last buy or sale: %s."), ns.ago(r.last))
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

local function drawLedger()
  data = {}
  local since = ledgerPeriod and (ns.now() - ledgerPeriod * 86400) or nil
  local totals = ns.ledgerTotals(since)
  footer.status:SetText(string.format(L("Sales %s · buys %s · cash flow %s"),
    ns.money(totals.sales, true), ns.money(totals.buys, true), ns.money(totals.cashFlow, true)))
  if ledgerView == "resale" then
    setHeaders(L("Bought"), L("Sold"), L("Profit"))
    for _, r in ipairs(ns.resale(since)) do
      if matches(r.id) then
        data[#data + 1] = {
          id = r.id, name = qualityName(r.id),
          a = r.boughtQty > 0 and (r.boughtQty .. " @ " .. ns.money(r.avgBuy)) or "-",
          b = r.soldQty > 0 and (r.soldQty .. " @ " .. ns.money(r.avgSell)) or "-",
          c = r.profit and ((r.profit >= 0 and "|cff40c040" or "|cffe05050") .. ns.money(r.profit) .. "|r")
            or L("Cost unknown"),
          hint = resaleHint(r),
        }
      end
    end
    list.emptyText = L("No buys or sales in this period yet.")
  elseif ledgerView == "sales" or ledgerView == "buys" then
    setHeaders(L("Qty"), L("Total"), ledgerView == "sales" and L("Buyer") or L("Seller"))
    local rows = ns.db().ledger[ledgerView]
    for i = #rows, 1, -1 do
      local r = rows[i]
      local id = r.i or ns.idFromName(r.n)
      if (not since or (r.t or 0) >= since) and matches(id, r.n) then
        data[#data + 1] = { id = id, name = id and qualityName(id, r.n) or (r.n or "?"), a = r.quantityUnknown and "?" or "x" .. (r.q or 1), b = ns.money(r.gross or r.total or (r.p and r.p * (r.q or 1))),
          c = "|cffb0b0b0" .. tostring(r.o or r.s or "") .. "|r", hint = string.format("%s, %s", (r.c or ""):match("^(.-) %- ") or r.c or "", ns.ago(r.t)) }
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
          bar = top > 0 and v / top or 0, c = ns.money(v) }
      end
    end
    local chars = {}
    for key, c in pairs(ns.db().chars) do if c.money then chars[#chars + 1] = { key, c.money } end end
    table.sort(chars, function(a, b) return a[2] > b[2] end)
    local first = history[1]
    footer.status:SetText(string.format(L("All characters: %s"), ns.money(ns.totalGold())) .. (first and string.format(L("   %d days: %s"), days, ns.money(ns.totalGold() - first)) or ""))
    for _, c in ipairs(chars) do data[#data + 1] = { noIcon = true, indent = 8, name = "|cff9d9d9d" .. c[1] .. "|r", c = ns.money(c[2]) } end
    local stock, priced, unpriced = ns.stockValue()
    if priced > 0 or unpriced > 0 then
      table.insert(data, 1, { noIcon = true, indent = 8, name = "|cffd4b038" .. L("Stock in this market") .. "|r", c = "|cffd4b038" .. ns.money(stock) .. "|r",
        hint = string.format(L("Recorded snapshots · %d priced units · %d unpriced"), priced, unpriced) })
    end
    list.emptyText = L("Gold is recorded as you play each character.")
  end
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

function ns.dropItem()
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
    data[1] = { noIcon = true, indent = 8, name = "|cffd4b038< " .. L("All groups") .. "|r", onClick = function() groupOpen = nil; scrollOffset = 0; ns.refresh() end }
    for _, id in ipairs(groupItems(groupOpen)) do
      data[#data + 1] = { id = id, name = qualityName(id), b = ns.money(ns.market(id)), c = "", onRightClick = function(d) ns.removeFromGroup(d.id); ns.refresh() end }
    end
    list.emptyText = ""
  else
    footer.rule:Hide()
    setHeaders(L("Items"), "", L("Rule"), L("Group"))
    local counts = {}
    for _, p in pairs(ns.db().items) do counts[p] = (counts[p] or 0) + 1 end
    for _, path in ipairs(sortedGroups()) do
      local depth = select(2, path:gsub("`", ""))
      local label = path:match("([^`]+)$") or path
      data[#data + 1] = {
        noIcon = true, indent = 8 + depth * 14, name = (depth == 0 and "|cffd4b038" or "") .. label .. (depth == 0 and "|r" or ""),
        a = tostring(counts[path] or 0), c = "|cff9fd0ff" .. (ns.db().groups[path].rule or "Flip") .. "|r",
        hint = L("Click to see items · right-click to edit the rule"),
        onClick = function() groupOpen = path; scrollOffset = 0; ns.refresh() end,
        onRightClick = function() ns.openRule(path) end,
      }
    end
    list.emptyText = L("No groups yet. Import them from TradeSkillMaster, or make one with /gc group <name>.")
    local imported = ns.db().settings.importedTSM
    footer.status:SetText(imported and (L("Imported from TSM ") .. ns.ago(imported)) or "")
  end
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
    t.line:SetShown(key == view)
    t.text:SetTextColor(key == view and GOLD[1] or 0.75, key == view and GOLD[2] or 0.75, key == view and GOLD[3] or 0.75)
  end
  local scanTab = view == "post" or view == "cancel" or view == "buy" or view == "vendor"
  for _, f in ipairs(footer.scanOnly) do f:SetShown(scanTab and ns.ahOpen) end
  for _, f in ipairs(footer.ledgerOnly) do f:SetShown(view == "ledger") end
  for _, f in ipairs(footer.groupsOnly) do f:SetShown(view == "groups") end
  footer.progress:SetShown(false)
  footer.note:SetText("")
  footer.review:Hide()
  if scanTab then drawScan()
  elseif view == "ledger" then drawLedger()
  else drawGroups() end
  for key, b in pairs(footer.ledgerTabs) do b:SetBackdropBorderColor(color(key == ledgerView and GOLD or { 0.35, 0.33, 0.28 }, key == ledgerView and 0.9 or 1)) end
  for key, b in pairs(footer.periods) do b:SetBackdropBorderColor(color(key == (ledgerPeriod or 0) and GOLD or { 0.35, 0.33, 0.28 }, key == (ledgerPeriod or 0) and 0.9 or 1)) end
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
  local scan = ns.scan
  if scan and scan.kind == view and not scan.finished then ns.stopScan(); return end
  if view == "post" then ns.startPost()
  elseif view == "cancel" then ns.startCancel()
  elseif view == "buy" then ns.startBuy()
  elseif view == "vendor" then ns.startVendor() end
  ns.refresh()
end

local function build()
  window = CreateFrame("Frame", "GoldCandleWindow", UIParent, "BackdropTemplate")
  window:SetSize(WIDTH, HEIGHT)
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

  local tabDefs = { { "post", "Post" }, { "cancel", "Cancel" }, { "buy", "Buy" }, { "vendor", "Vendor" }, { "ledger", "Ledger" }, { "groups", "Groups" } }
  local tabW = (WIDTH - 20) / #tabDefs
  for i, def in ipairs(tabDefs) do
    local t = CreateFrame("Button", nil, window)
    t:SetSize(tabW, 26)
    t:SetPoint("TOPLEFT", 10 + (i - 1) * tabW, -40)
    t.text = t:CreateFontString(nil, "OVERLAY", "GameFontNormal")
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

  footer.action = flatButton(window, "", WIDTH - 24 - 84, 34, function() ns.nextAction(); ns.refresh() end)
  footer.action:SetPoint("BOTTOMLEFT", 12, 36)
  setBackdrop(footer.action, { 0.30, 0.23, 0.05, 1 }, GOLD)
  footer.action.text:SetFontObject("GameFontNormal")
  footer.action:SetScript("OnLeave", function(self) self:SetBackdropBorderColor(color(GOLD, 0.55)) end)
  footer.skip = flatButton(window, L("Skip"), 78, 34, function() ns.skipRow(); ns.refresh() end)
  footer.skip:SetPoint("BOTTOMRIGHT", -12, 36)
  footer.scan = flatButton(window, L("Scan"), 118, 22, startScan)
  footer.scan:SetPoint("BOTTOMLEFT", 12, 10)
  footer.full = flatButton(window, L("Scan whole house"), 150, 22, function() ns.startFullScan(); ns.refresh() end)
  footer.full:SetPoint("LEFT", footer.scan, "RIGHT", 8, 0)
  footer.budget = flatButton(window, L("Spend limits"), 158, 22, function() ns.openBudget() end)
  footer.budget:SetPoint("LEFT", footer.full, "RIGHT", 8, 0)
  footer.scanOnly = { footer.action, footer.skip, footer.scan, footer.full, footer.budget }

  -- Ledger controls.
  footer.ledgerTabs, footer.periods = {}, {}
  footer.ledgerOnly = {}
  local x = 12
  for _, def in ipairs({ { "resale", "Resale" }, { "sales", "Sales" }, { "buys", "Buys" }, { "gold", "Gold" } }) do
    local b = flatButton(window, L(def[2]), 70, 22, function() ledgerView = def[1]; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 44)
    x = x + 74
    footer.ledgerTabs[def[1]] = b
    footer.ledgerOnly[#footer.ledgerOnly + 1] = b
  end
  x = 12
  for _, def in ipairs({ { 1, "Today" }, { 7, "7 days" }, { 30, "30 days" }, { 0, "All" } }) do
    local b = flatButton(window, L(def[2]), 64, 22, function() ledgerPeriod = def[1] > 0 and def[1] or nil; scrollOffset = 0; ns.redraw() end)
    b:SetPoint("BOTTOMLEFT", x, 12)
    x = x + 68
    footer.periods[def[1]] = b
    footer.ledgerOnly[#footer.ledgerOnly + 1] = b
  end
  local search = CreateFrame("EditBox", nil, window, "InputBoxTemplate")
  search:SetSize(150, 20)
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
  footer.ledgerOnly[#footer.ledgerOnly + 1] = search

  -- Groups controls.
  footer.groupsOnly = {}
  local import = flatButton(window, L("Import from TSM"), 140, 22, function()
    local plan, reason = ns.previewTSM()
    if plan then
      ns.pendingTSM = plan
      ns.openImportPreview(plan)
    else
      footer.status:SetText(L(reason or "No import available"))
    end
  end)
  import:SetPoint("BOTTOMLEFT", 12, 12)
  footer.groupsOnly[1] = import
  local newName = CreateFrame("EditBox", nil, window, "InputBoxTemplate")
  newName:SetSize(140, 20)
  newName:SetPoint("LEFT", import, "RIGHT", 14, 0)
  newName:SetAutoFocus(false)
  newName:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  local add = flatButton(window, L("New group"), 90, 22, function()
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
  footer.groupsOnly[4] = footer.rule

  window:SetScript("OnShow", function() ns.redraw() end)
  window:SetScript("OnHide", function() if window.modal then window.modal:Hide() end end)
  window:Hide()
end

-- The editor is staged locally. Closing the dialog discards proposed changes.
local function dialog(title, height)
  local frame = window.modal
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
  button:Show()
  return button
end

local function closeDialogs()
  if window.modal then window.modal:Hide() end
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
  body:SetText(L("Gold per scan (for example 100g) · maximum units per item"))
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

local fieldLabels = {
  duration = "Duration", cap = "Listing cap", above = "Above maximum strategy", repostGain = "Minimum repost gain",
  floorCost = "Floor · cost", floorMarket = "Floor · market",
  normalCost = "Usual · cost", normalMarket = "Usual · market", normalVendor = "Usual · vendor",
  maxCost = "Maximum · cost", maxMarket = "Maximum · market", maxVendor = "Maximum · vendor",
  buyMarket = "Buy ceiling · market", buyVendor = "Buy ceiling · vendor",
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
      summary = summary .. "\n" .. ns.itemName(sample) .. "  ·  "
        .. (prices and string.format(L("Floor %s · usual %s · buy %s"),
          ns.money(prices.floor, true), ns.money(prices.normal, true), ns.money(prices.buy, true)) or L("No eligible price for the sample item."))
    end
    body:SetText(summary)
  end
  local function loadField()
    local field = ns.RULE_FIELDS[fieldPosition]
    local value = db.rules[names[rulePosition]][field]
    if field == "duration" then value = ns.DURATION_HOURS[value] or 24
    elseif field == "repostGain" then value = ns.money(value, true)
    elseif field ~= "cap" and field ~= "above" then value = string.format("%.3f%%", value * 100) end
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

function ns.openImportPreview(plan)
  if ns.inCombat() or type(plan) ~= "table" or type(plan.result) ~= "table" then return end
  if not window then build() end
  selectView("groups")
  window:Show()
  closeDialogs()
  local frame, body = dialog(L("TradeSkillMaster import preview"), 208)
  local result = plan.result
  body:SetText(string.format(L("%s\n%d groups · %d items · %d rules\n%d sales · %d buys · %d alts\n%d conflicts · %d skipped · %d approximated"),
    tostring(result.profile or ""), result.groups or 0, result.items or 0, result.rules or 0,
    result.sales or 0, result.buys or 0, result.chars or 0,
    result.conflicts or 0, result.skipped or 0, result.approximated or 0))
  local apply = modalButton(frame, L("Import · keep conflicts"), 186, 26, function()
    if ns.inCombat() then return end
    local applied, reason = ns.commitTSM(plan)
    if not applied then body:SetText(L(reason or "Import unavailable")); return end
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
    if not window.docked then view = (view == "post" or view == "cancel" or view == "buy" or view == "vendor") and not ns.ahOpen and "ledger" or view end
    window:Show()
  end
end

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
  if view == "ledger" or view == "groups" then view = "post" end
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
    window:SetHeight(HEIGHT)
  end
end

-- Keep the window current while something runs.
local since = 0
local watcher = CreateFrame("Frame")
watcher:SetScript("OnUpdate", function(_, elapsed)
  since = since + (elapsed or 0)
  if since < 0.25 then return end
  since = 0
  local scanView = view == "post" or view == "cancel" or view == "buy" or view == "vendor"
  if scanView and window and window:IsShown() and (ns.searching() or ns.fullScanState) then ns.redraw() end
end)

-- Mailbox -------------------------------------------------------------------------------------

local mailButton
function ns.refreshMail()
  if not mailButton then return end
  mailButton:SetLabel(ns.isOpeningMail() and L("Stop") or L("Open all"))
end
ns.on("MAIL_SHOW", function()
  if mailButton or not MailFrame or ns.inCombat() then ns.refreshMail(); return end
  mailButton = flatButton(MailFrame, L("Open all"), 110, 22, function()
    if ns.isOpeningMail() then ns.stopMail() else ns.openAll() end
    ns.refreshMail()
  end)
  setBackdrop(mailButton, { 0.30, 0.23, 0.05, 1 }, GOLD)
  if OpenAllMail then mailButton:SetPoint("RIGHT", OpenAllMail, "LEFT", -6, 0)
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
  ns.refreshMail()
end)

-- Key binding (Options > Keybindings > AddOns > GoldCandle): one key press does the next
-- post, buy or cancel, like the big button. A key press counts as a click for the auction house.
BINDING_HEADER_GOLDCANDLE = "GoldCandle"
BINDING_NAME_GOLDCANDLE_NEXT = L("Do the next post, buy or cancel")
function GoldCandle_Next()
  if not ns.ahOpen then return end
  if window and window.modal and window.modal:IsVisible() then return end
  ns.nextAction()
  ns.refresh()
end
