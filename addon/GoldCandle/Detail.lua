-- Detail: a panel docked beside the window while a post, cancel or buy scan (or the daily run's step) is open, for the
-- row you picked: its rule, buyout, deposit, duration and quantity, the rule's floor, usual and highest prices, your 30
-- days of sales, and every listing the house showed for it, with your floor, usual price and your post marked among
-- them. A post row also has Edit post: price per unit, quantity and duration, changed before it goes up (Auction.lua's
-- ns.editPost), with a Reset to GoldCandle's own price. A click on a listing posts at that price (shift-click: 1c under).
-- The panel opens on the side of the window with room on screen; its X hides it until the Details button brings it back.
local _, ns = ...
local L = ns.L

local PANEL_W = 300
local ROW_H = 18
local MAX_LIST = 28
local LINE_H = 16
local EDIT_H = 186

local panel, reopen
local shownRow, editing, listOffset = nil, false, 0
local headerBesideReopen = false

local function gold() return ns.GOLD or { 0.83, 0.69, 0.22 } end
local function color(t, a) return t[1], t[2], t[3], a or 1 end
local function money(v) return type(v) == "number" and ns.money(v) or "-" end
local function hours(d) return string.format(L("%d hours"), (ns.DURATION_HOURS and ns.DURATION_HOURS[d]) or 24) end

local function label(parent, font, x, y, w, justify)
  local fs = parent:CreateFontString(nil, "OVERLAY", font or "GameFontHighlightSmall")
  fs:SetPoint("TOPLEFT", x, y)
  if w then fs:SetWidth(w) end
  fs:SetJustifyH(justify or "LEFT")
  fs:SetWordWrap(false)
  return fs
end

local function box(parent, y, h)
  local f = CreateFrame("Frame", nil, parent, "BackdropTemplate")
  f:SetPoint("TOPLEFT", 10, y)
  f:SetPoint("TOPRIGHT", -10, y)
  f:SetHeight(h)
  ns.setBackdrop(f, { 0.09, 0.10, 0.13, 1 }, { 0.30, 0.28, 0.22 })
  return f
end

-- The scan row the panel shows: the one you clicked, else the next one to do, else the first.
local function rowToShow(kind)
  local scan = ns.scan
  if not kind or not scan or scan.kind ~= kind or #scan.rows == 0 then return nil end
  local picked = ns.detailRow
  if picked then
    for _, r in ipairs(scan.rows) do if r == picked then return r end end
    ns.detailRow = nil
  end
  return ns.currentRow() or scan.rows[1]
end

-- Listings for a row, cheapest first, with marker lines for the floor, the usual price and your post among them.
function ns.detailListings(row)
  local scan = ns.scan
  local rows = scan and scan.listings and scan.listings[row.id] or {}
  local variant = row.link and not row.commodity and ns.variant(row.link) or nil
  local out = {}
  for _, l in ipairs(rows) do
    if type(l.price) == "number" and (not variant or not l.variant or l.variant == variant) then
      out[#out + 1] = { price = l.price, qty = l.qty or 1, mine = l.mine == true }
    end
  end
  table.sort(out, function(a, b)
    if a.price ~= b.price then return a.price < b.price end
    return (a.mine and 1 or 0) > (b.mine and 1 or 0)
  end)
  local rule = ns.ruleOf(row.id)
  local p = rule and ns.rulePrices(row.id, rule)
  local marks = {}
  if p and p.floor and p.floor > 0 then marks[#marks + 1] = { marker = "floor", price = p.floor } end
  if p and p.normal and p.normal > 0 and p.normal ~= p.floor then marks[#marks + 1] = { marker = "normal", price = p.normal } end
  if row.kind == "post" and row.price and row.state ~= "done" then
    local listed = false
    for _, l in ipairs(out) do if l.price == row.price then l.post = true; listed = true; break end end
    if not listed then marks[#marks + 1] = { marker = "post", price = row.price } end
  end
  table.sort(marks, function(a, b) return a.price < b.price end)
  for _, m in ipairs(marks) do
    local at = #out + 1
    for i, l in ipairs(out) do if l.price >= m.price then at = i; break end end
    table.insert(out, at, m)
  end
  return out, p
end

local function markerText(m)
  if m.marker == "floor" then return string.format(L("Floor (%s)"), ns.money(m.price)) end
  if m.marker == "normal" then return string.format(L("Usual price (%s)"), ns.money(m.price)) end
  return string.format(L("Your post (%s)"), ns.money(m.price))
end

-- Building ----------------------------------------------------------------------------------------------------------

local function applyEdit(price, qty, duration)
  local row = shownRow
  if not row then return end
  local ok, why = ns.editPost(row, price, qty or row.qty, duration or row.duration)
  if not ok and why == "locked" then editing = false end
  if ns.refresh then ns.refresh() end
end

local function editBox(parent, w, x, y, onCommit)
  local e = CreateFrame("EditBox", nil, parent, "InputBoxTemplate")
  e:SetSize(w, 20)
  e:SetPoint("TOPLEFT", x, y)
  e:SetAutoFocus(false)
  -- What you type belongs to the row it was typed for (`typed`): it is never given to another row, and it goes when the
  -- box closes under it. Clicking elsewhere neither applies nor forgets it: Enter, a button of the editor or the big
  -- button applies it, Escape or another row forgets it. Returns true when there was something to apply.
  function e:Commit()
    local row = self.typed
    self.typed = nil
    if not row or row ~= shownRow then return false end
    onCommit(self:GetText())
    return true
  end
  e:SetScript("OnTextChanged", function(self, user) if user then self.typed = shownRow end end)
  e:SetScript("OnEnterPressed", function(self) self:Commit(); self:ClearFocus(); if ns.refresh then ns.refresh() end end)
  e:SetScript("OnEscapePressed", function(self) self.typed = nil; self:ClearFocus(); if ns.refresh then ns.refresh() end end)
  e:SetScript("OnEditFocusLost", function(self) if self:IsVisible() == false then self.typed = nil end end)
  return e
end

-- Forgets a number typed but not entered, before the panel moves to another row or closes.
local function dropTyped()
  local f = panel and panel.editor
  if not f then return end
  for _, e in ipairs({ f.price, f.qty }) do
    e.typed = nil
    if e:HasFocus() then e:ClearFocus() end
  end
end

-- Applies a number typed but not entered: any button of the editor does this first, so the last thing you did counts.
local function applyTyped()
  local f = panel and panel.editor
  if not f then return end
  for _, e in ipairs({ f.price, f.qty }) do
    e:Commit()
    if e:HasFocus() then e:ClearFocus() end
  end
end

-- A number still being typed when you press the big button: it is applied first and the button shows the new post, so
-- nothing goes up at a price you had just changed. Returns true when the post changed (press again to post it).
function ns.commitPostEdit()
  local row = shownRow
  if not editing or not row then return false end
  local price, qty = row.price, row.qty
  applyTyped()
  return row.price ~= price or row.qty ~= qty
end

local function buildEdit(parent)
  local f = box(parent, -44, EDIT_H)
  f.priceLabel = label(f, "GameFontNormalSmall", 10, -10, 100)
  f.priceLabel:SetText(L("Price per unit"))
  f.price = editBox(f, 112, 116, -6, function(text)
    local copper = ns.parseMoney(text or "")
    if copper then applyEdit(copper) elseif ns.refresh then ns.refresh() end
  end)
  f.under = ns.flatButton(f, L("-1c"), 40, 20, function() applyTyped(); if shownRow and shownRow.price then applyEdit(shownRow.price - 1) end end)
  f.under:SetPoint("TOPLEFT", 234, -6)
  -- Quick prices: the cheapest other listing, and the rule's floor, usual and highest prices.
  f.quick = {}
  for i, def in ipairs({ { "lowest", "Lowest" }, { "floor", "Floor" }, { "normal", "Usual" }, { "max", "Highest" } }) do
    local b = ns.flatButton(f, L(def[2]), 64, 20, function()
      applyTyped()
      local row = shownRow
      if not row then return end
      local _, p = ns.detailListings(row)
      local v
      if def[1] == "lowest" then
        local scan = ns.scan
        v = ns.lowestOther(scan and scan.listings and scan.listings[row.id], not row.commodity and row.link and ns.variant(row.link) or nil)
      else v = p and p[def[1]] end
      if v then applyEdit(v) end
    end)
    b:SetPoint("TOPLEFT", 10 + (i - 1) * 66, -32)
    f.quick[def[1]] = b
  end
  f.qtyLabel = label(f, "GameFontNormalSmall", 10, -64, 100)
  f.qtyLabel:SetText(L("Quantity"))
  f.qty = editBox(f, 50, 116, -60, function(text)
    local n = tonumber(text or "")
    if n then applyEdit(nil, n) elseif ns.refresh then ns.refresh() end
  end)
  f.minus = ns.flatButton(f, "-", 24, 20, function() applyTyped(); if shownRow then applyEdit(nil, (shownRow.qty or 1) - 1) end end)
  f.minus:SetPoint("TOPLEFT", 172, -60)
  f.plus = ns.flatButton(f, "+", 24, 20, function() applyTyped(); if shownRow then applyEdit(nil, (shownRow.qty or 1) + 1) end end)
  f.plus:SetPoint("TOPLEFT", 198, -60)
  f.all = ns.flatButton(f, L("All"), 50, 20, function() applyTyped(); if shownRow then applyEdit(nil, ns.postEditLimits(shownRow).maxQty) end end)
  f.all:SetPoint("TOPLEFT", 224, -60)
  f.durLabel = label(f, "GameFontNormalSmall", 10, -90, 100)
  f.durLabel:SetText(L("Duration"))
  f.durations = {}
  for d = 1, 3 do
    local b = ns.flatButton(f, ((ns.DURATION_HOURS and ns.DURATION_HOURS[d]) or 24) .. " h", 50, 20, function() applyTyped(); applyEdit(nil, nil, d) end)
    b:SetPoint("TOPLEFT", 116 + (d - 1) * 54, -86)
    f.durations[d] = b
  end
  f.deposit = label(f, "GameFontHighlightSmall", 10, -116, 258)
  f.warn = label(f, "GameFontHighlightSmall", 10, -134, 258)
  f.warn:SetWordWrap(true)
  f.warn:SetHeight(24)
  f.warn:SetJustifyV("TOP")
  f.reset = ns.flatButton(f, L("Reset to GoldCandle's price"), 170, 20, function()
    dropTyped()
    if shownRow then ns.resetPost(shownRow) end
    if ns.refresh then ns.refresh() end
  end)
  f.reset:SetPoint("BOTTOMLEFT", 8, 6)
  f.done = ns.flatButton(f, L("Done"), 86, 20, function() applyTyped(); editing = false; if ns.refresh then ns.refresh() end end)
  f.done:SetPoint("BOTTOMRIGHT", -8, 6)
  return f
end

local function build()
  local window = ns.mainWindow and ns.mainWindow()
  if not window then return nil end
  panel = CreateFrame("Frame", "GoldCandleDetail", window, "BackdropTemplate")
  panel:SetWidth(PANEL_W)
  ns.setBackdrop(panel)
  panel:EnableMouse(true)

  panel.icon = panel:CreateTexture(nil, "ARTWORK")
  panel.icon:SetSize(22, 22)
  panel.icon:SetPoint("TOPLEFT", 12, -11)
  panel.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92)
  panel.name = label(panel, "GameFontNormal", 40, -15, 150)
  panel.edit = ns.flatButton(panel, L("Edit post"), 72, 20, function()
    applyTyped()
    editing = not editing and shownRow ~= nil and ns.canEditPost(shownRow)
    if ns.refresh then ns.refresh() end
  end)
  panel.edit:SetPoint("TOPRIGHT", -30, -12)
  panel.edit.text:SetTextColor(color(gold()))
  local close = CreateFrame("Button", nil, panel, "UIPanelCloseButton")
  close:SetPoint("TOPRIGHT", 2, 2)
  close:SetScript("OnClick", function()
    ns.db().settings.detailPanel = false
    editing = false
    if ns.refresh then ns.refresh() end
  end)

  -- Details: rule, buyout, deposit, duration, quantity, why.
  panel.info = box(panel, -44, 6 * LINE_H + 12)
  panel.info.keys, panel.info.values = {}, {}
  for i = 1, 6 do
    panel.info.keys[i] = label(panel.info, "GameFontNormalSmall", 10, -6 - (i - 1) * LINE_H, 96)
    panel.info.values[i] = label(panel.info, "GameFontHighlightSmall", 108, -6 - (i - 1) * LINE_H, 162)
  end
  panel.editor = buildEdit(panel)

  -- Prices: floor, usual, highest, market (and where it comes from), merchant.
  panel.prices = box(panel, -160, 3 * LINE_H + 12)
  panel.prices.cells = {}
  for i = 1, 6 do
    local col, line = (i - 1) % 2, math.floor((i - 1) / 2)
    panel.prices.cells[i] = {
      key = label(panel.prices, "GameFontDisableSmall", 10 + col * 136, -6 - line * LINE_H, 52),
      value = label(panel.prices, "GameFontHighlightSmall", 62 + col * 136, -6 - line * LINE_H, 82),
    }
  end
  panel.history = label(panel, "GameFontDisableSmall", 12, -224, PANEL_W - 24)
  panel.history:SetWordWrap(true)
  panel.history:SetHeight(28)
  panel.history:SetJustifyV("TOP")

  -- The house's listings for the item.
  panel.listHead = CreateFrame("Frame", nil, panel)
  panel.listHead:SetHeight(20)
  panel.listHead.price = label(panel.listHead, "GameFontNormalSmall", 0, -3, 150, "RIGHT")
  panel.listHead.price:SetText(L("Unit price"))
  panel.listHead.qty = label(panel.listHead, "GameFontNormalSmall", 170, -3, 96, "RIGHT")
  panel.listHead.qty:SetText(L("Quantity"))
  panel.listHead.line = panel.listHead:CreateTexture(nil, "ARTWORK")
  panel.listHead.line:SetHeight(1)
  panel.listHead.line:SetPoint("BOTTOMLEFT", 0, 0)
  panel.listHead.line:SetPoint("BOTTOMRIGHT", 0, 0)
  panel.listHead.line:SetColorTexture(color(gold(), 0.25))
  panel.list = CreateFrame("Frame", nil, panel)
  panel.list:EnableMouseWheel(true)
  panel.list:SetScript("OnMouseWheel", function(_, delta)
    listOffset = math.max(0, listOffset - delta * 3)
    if ns.refreshDetail then ns.refreshDetail() end
  end)
  panel.rows = {}
  for i = 1, MAX_LIST do
    local r = CreateFrame("Button", nil, panel.list)
    r:SetHeight(ROW_H)
    r:SetPoint("TOPLEFT", 0, -(i - 1) * ROW_H)
    r:SetPoint("TOPRIGHT", 0, -(i - 1) * ROW_H)
    r.bg = r:CreateTexture(nil, "BACKGROUND")
    r.bg:SetAllPoints()
    r.hl = r:CreateTexture(nil, "HIGHLIGHT")
    r.hl:SetAllPoints()
    r.hl:SetColorTexture(color(gold(), 0.12))
    r.price = label(r, "GameFontHighlightSmall", 0, -3, 150, "RIGHT")
    r.qty = label(r, "GameFontHighlightSmall", 170, -3, 96, "RIGHT")
    r.mark = label(r, "GameFontDisableSmall", 0, -3, PANEL_W - 24, "CENTER")
    r.left = r:CreateTexture(nil, "ARTWORK")
    r.left:SetHeight(1)
    r.left:SetPoint("LEFT", 4, 0)
    r.left:SetWidth(58)
    r.right = r:CreateTexture(nil, "ARTWORK")
    r.right:SetHeight(1)
    r.right:SetPoint("RIGHT", -4, 0)
    r.right:SetWidth(58)
    r:SetScript("OnClick", function(self)
      local l, row = self.data, shownRow
      if not l or l.marker or not row or not ns.canEditPost(row) then return end
      local shift = IsShiftKeyDown and IsShiftKeyDown()
      applyTyped()
      editing = true
      applyEdit(shift and l.price - 1 or l.price)
    end)
    r:SetScript("OnEnter", function(self)
      local l, row = self.data, shownRow
      if not l or l.marker or not row or not ns.canEditPost(row) or not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(L("Click: post at this price. Shift-click: 1c under it."), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    panel.rows[i] = r
  end
  panel.listEmpty = label(panel.list, "GameFontDisable", 0, -10, PANEL_W - 24, "CENTER")

  -- Brings the panel back after its X.
  reopen = ns.flatButton(window, L("Details"), 64, 20, function()
    ns.db().settings.detailPanel = true
    if ns.refresh then ns.refresh() end
  end)
  if window.gear then reopen:SetPoint("RIGHT", window.gear, "LEFT", -6, 0) else reopen:SetPoint("TOPRIGHT", -106, -10) end
  return panel
end

-- Docks beside the window, on the side with room on screen.
local function place(window)
  panel:ClearAllPoints()
  local scale = window.GetEffectiveScale and window:GetEffectiveScale()
  local uiScale = UIParent.GetEffectiveScale and UIParent:GetEffectiveScale()
  local right, screen = window.GetRight and window:GetRight(), UIParent.GetWidth and UIParent:GetWidth()
  local ratio = (type(scale) == "number" and type(uiScale) == "number" and uiScale > 0) and scale / uiScale or 1
  local left = window.GetLeft and window:GetLeft()
  local onLeft = type(right) == "number" and type(screen) == "number" and (right + PANEL_W + 4) * ratio > screen
  -- No room on either side: the side with more of it.
  if onLeft and type(left) == "number" and left < PANEL_W + 4 and screen - right * ratio > left * ratio then onLeft = false end
  if onLeft then
    panel:SetPoint("TOPRIGHT", window, "TOPLEFT", -4, 0)
    panel:SetPoint("BOTTOMRIGHT", window, "BOTTOMLEFT", -4, 0)
  else
    panel:SetPoint("TOPLEFT", window, "TOPRIGHT", 4, 0)
    panel:SetPoint("BOTTOMLEFT", window, "BOTTOMRIGHT", 4, 0)
  end
  panel.side = onLeft and "left" or "right"
end

-- Filling ----------------------------------------------------------------------------------------------------------

local function setInfo(lines)
  for i = 1, 6 do
    local line = lines[i]
    panel.info.keys[i]:SetText(line and line[1] or "")
    panel.info.values[i]:SetText(line and line[2] or "")
  end
end

local function infoLines(row)
  local reason = ns.reasonText(row)
  local _, ruleName = ns.ruleOf(row.id)
  if row.kind == "post" then
    local deposit = ns.previewDeposit(row) or row.deposit
    local total = row.price and row.qty and (ns.money(row.price * row.qty) .. " |cff9d9d9d" .. string.format(L("for %d"), row.qty) .. "|r") or "-"
    local rule = ns.ruleOf(row.id)
    local duration = row.duration or (rule and rule.duration)
    -- A row kept back has no price of its own: the cheapest other listing shows instead.
    local buyout = row.price and { L("Buyout"), money(row.price) .. " |cff9d9d9d" .. L("each") .. "|r" }
      or { L("Lowest"), row.lowest and money(row.lowest) or "-" }
    return {
      { L("Rule"), ruleName or row.rule or "-" },
      buyout,
      { L("Total"), total },
      { L("Deposit cost"), deposit and money(deposit) or "-" },
      { L("Duration"), duration and hours(duration) or "-" },
      { L("Why"), reason },
    }
  elseif row.kind == "cancel" then
    return {
      { L("Rule"), ruleName or "-" },
      { L("Your price"), money(row.price) },
      { L("Quantity"), tostring(row.qty or 1) },
      { L("Repost at"), row.newPrice and money(row.newPrice) or "-" },
      { L("Cancel cost"), row.cancelCost and money(row.cancelCost) or "-" },
      { L("Why"), reason },
    }
  end
  return {
    { L("Price"), money(row.price) .. " |cff9d9d9d" .. L("each") .. "|r" },
    { L("Quantity"), tostring(row.qty or 1) },
    { L("Total"), money(row.actualTotal or row.confirmTotal or row.total) },
    row.first and { L("First price"), money(row.first) } or { row.list and L("Shopping list") or L("Estimated gain"), row.list or money(row.profit) },
    { L("Limit per unit"), row.maxPrice and money(row.maxPrice) or "-" },
    { L("Why"), reason ~= "" and reason or (row.state == "done" and L("Bought") or "") },
  }
end

local function fillEditor(row)
  local f = panel.editor
  local limits = ns.postEditLimits(row)
  local p = limits.prices
  if not f.price:HasFocus() and f.price.typed ~= row then f.price:SetText(row.price and ns.money(row.price, true) or "") end
  if not f.qty:HasFocus() and f.qty.typed ~= row then f.qty:SetText(tostring(row.qty or 1)) end
  local commodity = row.commodity
  if commodity == nil then commodity = ns.isCommodity(row.id) end
  for _, b in ipairs({ f.minus, f.plus, f.all }) do b:SetEnabled(commodity == true) end
  f.qty:SetEnabled(commodity == true)
  for d, b in pairs(f.durations) do
    local on = row.duration == d
    b:SetBackdropBorderColor(color(on and gold() or { 0.35, 0.33, 0.28 }, on and 0.9 or 1))
  end
  for key, b in pairs(f.quick) do b:SetEnabled(key == "lowest" or (p and p[key]) ~= nil) end
  local deposit = ns.previewDeposit(row)
  f.deposit:SetText(string.format(L("Deposit cost %s \194\183 %d in your bags"), deposit and ns.money(deposit) or "-", limits.maxQty))
  local warn
  if not row.price then
    warn = "|cffffd100" .. L("Kept in your bags: set a price to post it.") .. "|r"
  elseif row.price and p and p.floor and row.price < p.floor then
    warn = "|cffe05050" .. string.format(L("Under your floor (%s): sells at a loss on your rule."), ns.money(p.floor)) .. "|r"
  elseif row.price and p and p.max and row.price > p.max then
    warn = "|cffffd100" .. string.format(L("Over your highest price (%s)."), ns.money(p.max)) .. "|r"
  elseif row.price == limits.minPrice and (ns.vendorSell(row.id) or 0) > 0 then
    warn = "|cffffd100" .. L("At the merchant price after the house's cut: the lowest an edit goes.") .. "|r"
  elseif limits.room and row.qty and row.qty > limits.room then
    warn = "|cffffd100" .. string.format(L("Over your post limit (%d more)."), limits.room) .. "|r"
  end
  f.warn:SetText(warn or (row.edited and ("|cff40c040" .. L("Your edit is posted by the big button.") .. "|r") or ""))
  f.reset:SetEnabled(row.suggest ~= nil)
end

local function fillPrices(row)
  local rule = ns.ruleOf(row.id)
  local p = rule and ns.rulePrices(row.id, rule)
  local confidence = ns.priceConfidence and ns.priceConfidence(row.id) or {}
  local source = confidence.source and (confidence.source .. (confidence.age and (", " .. ns.ago(ns.now() - confidence.age)) or "")) or "-"
  local cells = {
    { L("Floor"), p and money(p.floor) or "-" }, { L("Usual"), p and money(p.normal) or "-" },
    { L("Highest"), p and money(p.max) or "-" }, { L("Market"), money(confidence.market) },
    { L("Merchant"), money(ns.vendorSell(row.id)) }, { L("From"), source },
  }
  for i, c in ipairs(panel.prices.cells) do c.key:SetText(cells[i][1]); c.value:SetText(cells[i][2]) end
  panel.history:SetText(ns.postingHistoryText(row.id))
end

local function fillListings(row, top)
  panel.listHead:ClearAllPoints()
  panel.listHead:SetPoint("TOPLEFT", 12, top)
  panel.listHead:SetPoint("TOPRIGHT", -12, top)
  panel.list:ClearAllPoints()
  panel.list:SetPoint("TOPLEFT", 12, top - 22)
  panel.list:SetPoint("BOTTOMRIGHT", -12, 10)
  local h = panel:GetHeight()
  local fit = (type(h) == "number" and h > 0) and math.max(3, math.min(MAX_LIST, math.floor((h + top - 22 - 10) / ROW_H))) or 12
  local listings = ns.detailListings(row)
  listOffset = math.max(0, math.min(listOffset, math.max(0, #listings - fit)))
  local G = gold()
  for i, r in ipairs(panel.rows) do
    local l = i <= fit and listings[i + listOffset] or nil
    r.data = l
    r:SetShown(l ~= nil)
    if l then
      local isMark = l.marker ~= nil
      r.price:SetShown(not isMark); r.qty:SetShown(not isMark)
      r.mark:SetShown(isMark); r.left:SetShown(isMark); r.right:SetShown(isMark)
      if isMark then
        local tint = l.marker == "post" and G or (l.marker == "floor" and { 0.88, 0.31, 0.31 } or { 0.6, 0.6, 0.6 })
        r.mark:SetText(markerText(l))
        r.mark:SetTextColor(tint[1], tint[2], tint[3])
        r.left:SetColorTexture(tint[1], tint[2], tint[3], 0.6)
        r.right:SetColorTexture(tint[1], tint[2], tint[3], 0.6)
        r.bg:SetColorTexture(0, 0, 0, 0)
      else
        r.price:SetText(ns.money(l.price))
        r.qty:SetText((l.mine and ("|cffd4b038" .. L("yours") .. "|r  ") or "") .. tostring(l.qty))
        if l.post then r.bg:SetColorTexture(G[1], G[2], G[3], 0.30)
        elseif l.mine then r.bg:SetColorTexture(G[1], G[2], G[3], 0.12)
        else r.bg:SetColorTexture(1, 1, 1, (i % 2 == 0) and 0.03 or 0) end
      end
    end
  end
  local scan = ns.scan
  local searched = scan and scan.listings and scan.listings[row.id] ~= nil
  local real = 0
  for _, l in ipairs(listings) do if not l.marker then real = real + 1 end end
  panel.listEmpty:SetText(real == 0 and (searched and L("Nobody else lists it.") or L("No listings read yet.")) or "")
end

function ns.refreshDetail()
  local window = ns.mainWindow and ns.mainWindow()
  if not window then return end
  if not panel and not build() then return end
  local kind = ns.detailKind and ns.detailKind()
  local active = window:IsShown() and ns.ahOpen and kind ~= nil
  local off = ns.db().settings.detailPanel == false
  local row = active and rowToShow(kind) or nil
  local showReopen = active and off and row ~= nil
  reopen:SetShown(showReopen)
  -- The gold header moves left of Details while it shows (only when that changes).
  if window.header and window.gear and showReopen ~= headerBesideReopen then
    headerBesideReopen = showReopen
    window.header:ClearAllPoints()
    window.header:SetPoint("RIGHT", showReopen and reopen or window.gear, "LEFT", -8, 0)
  end
  if not row or off then
    dropTyped()
    panel:Hide()
    shownRow, editing = nil, false
    return
  end
  if row ~= shownRow then dropTyped(); listOffset = 0; if not ns.openingEdit then editing = false end end
  shownRow = row
  ns.openingEdit = nil
  if editing and not ns.canEditPost(row) then editing = false end
  place(window)
  panel:Show()
  local icon = select(5, ns.itemInfo(row.id))
  panel.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark")
  panel.name:SetText(ns.qualityName(row.id, row.name))
  panel.edit:SetShown(row.kind == "post")
  panel.edit:SetEnabled(ns.canEditPost(row))
  panel.edit:SetLabel(editing and L("Close edit") or L("Edit post"))
  panel.info:SetShown(not editing)
  panel.editor:SetShown(editing)
  local shift = 0
  if editing then fillEditor(row); shift = EDIT_H - (6 * LINE_H + 12) else setInfo(infoLines(row)) end
  panel.prices:ClearAllPoints()
  panel.prices:SetPoint("TOPLEFT", 10, -160 - shift)
  panel.prices:SetPoint("TOPRIGHT", -10, -160 - shift)
  panel.history:ClearAllPoints()
  panel.history:SetPoint("TOPLEFT", 12, -224 - shift)
  fillPrices(row)
  fillListings(row, -256 - shift)
end

-- Right-click on a post row, or Edit post: opens the editor for that row.
function ns.openPostEdit(row)
  if not row or not ns.canEditPost(row) then return false end
  ns.detailRow = row
  -- The big button follows the editor, as it does a click on the row (a row kept back has nothing to post until it
  -- gets a price: ns.editPost picks it then).
  if ns.pickRow then ns.pickRow(row) end
  ns.db().settings.detailPanel = true
  ns.openingEdit = true
  if row ~= shownRow then dropTyped(); listOffset = 0 end
  editing = true
  shownRow = row
  if ns.refreshDetail then ns.refreshDetail() end
  return true
end

function ns.detailPanel() return panel end
function ns.detailEditing() return editing end
