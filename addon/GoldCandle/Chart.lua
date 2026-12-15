-- Chart: hold a key (Alt by default: Shift is the game's compare key and other addons' "more") over an item for its price chart under the tooltip: the
-- lowest price of each of the last 7 days, and a typical day by hour (when the item is cheapest).
-- An item you look at this way is watched, so its history fills in from your next scans.
local _, ns = ...
local L = ns.L
local DAY = 86400
local DAYS = 7
local WATCH_MAX = 300

local KEYS = {
  shift = { label = "Shift", down = function() return IsShiftKeyDown and IsShiftKeyDown() end },
  ctrl = { label = "Ctrl", down = function() return IsControlKeyDown and IsControlKeyDown() end },
  alt = { label = "Alt", down = function() return IsAltKeyDown and IsAltKeyDown() end },
}

function ns.chartKey()
  local k = ns.db().settings.chartKey
  if k == "off" then return nil end
  return KEYS[k] and k or "alt"
end
function ns.setChartKey(k)
  k = type(k) == "string" and k:lower() or ""
  if k == "control" then k = "ctrl" end
  if k ~= "off" and not KEYS[k] then return false end
  ns.db().settings.chartKey = k
  return true
end
function ns.chartKeyLabel(k) k = k or ns.chartKey(); return k and L(KEYS[k].label) or L("chart off") end
function ns.chartKeyDown()
  local k = ns.chartKey()
  return k ~= nil and KEYS[k].down() == true
end

-- Items looked at with the chart key keep a price history even outside your groups and stock.
function ns.watchItem(id)
  id = ns.itemID(id)
  if not id then return end
  local db = ns.db()
  db.watch = type(db.watch) == "table" and db.watch or {}
  local w = db.watch
  if not w[id] then
    local n, oldest, oldestAt = 0, nil, nil
    for key, at in pairs(w) do
      n = n + 1
      if not oldestAt or (tonumber(at) or 0) < oldestAt then oldest, oldestAt = key, tonumber(at) or 0 end
    end
    if n >= WATCH_MAX and oldest then w[oldest] = nil end
  end
  w[id] = ns.now()
end
function ns.watched(id)
  local w = ns.db().watch
  return type(w) == "table" and w[id] ~= nil
end

-- What the chart draws: days = { {day, value}, ... } oldest first, hours = 24 typical prices or nil,
-- and the low and high across both.
function ns.chartData(id)
  id = ns.itemID(id)
  if not id then return nil end
  local days = ns.priceHistory(id, DAYS)
  local lo, hi, count = nil, nil, 0
  for _, p in ipairs(days) do
    if p.value then
      count = count + 1
      lo, hi = math.min(lo or p.value, p.value), math.max(hi or p.value, p.value)
    end
  end
  local hours, cheapest
  local e = ns.priceEntry(id)
  local market = e and (e.market or e.m)
  if e and type(e.hours) == "table" and type(market) == "number" and market > 0 then
    local filled = 0
    hours = {}
    for h = 0, 23 do
      local r = e.hours[h]
      if type(r) == "number" then hours[h + 1] = math.floor(market * r / 1000 + 0.5); filled = filled + 1 end
    end
    if filled < 6 then hours = nil else cheapest = ns.cheapestHour(id) end
  end
  return { days = days, count = count, lo = lo, hi = hi, hours = hours, cheapest = cheapest }
end

-- 12g / 3g40s / 75s / 9c: short enough for an axis.
function ns.shortMoney(copper)
  if type(copper) ~= "number" then return "" end
  local g, s, c = math.floor(copper / 10000), math.floor(copper / 100) % 100, copper % 100
  if g >= 100 then return g .. "g" end
  if g > 0 then return s > 0 and (g .. "g" .. s .. "s") or (g .. "g") end
  if s > 0 then return s .. "s" end
  return c .. "c"
end

-- Drawing ---------------------------------------------------------------------------------------

local WIDTH, BAR_H, HOUR_H = 240, 54, 26
local frame

local function num(v, default) return type(v) == "number" and v or default end

local function build()
  frame = CreateFrame("Frame", "GoldCandleChart", UIParent, "BackdropTemplate")
  frame:SetFrameStrata("TOOLTIP")
  frame:SetSize(WIDTH, 150)
  if frame.SetBackdrop then
    frame:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Buttons\\WHITE8x8", edgeSize = 1 })
    frame:SetBackdropColor(0.04, 0.05, 0.08, 0.94)
    frame:SetBackdropBorderColor(0.83, 0.69, 0.22, 0.6)
  end
  local function text(font, point, x, y)
    local t = frame:CreateFontString(nil, "OVERLAY", font)
    t:SetPoint(point, frame, point, x, y)
    return t
  end
  frame.title = text("GameFontNormalSmall", "TOPLEFT", 8, -6)
  frame.hi = text("GameFontHighlightSmall", "TOPRIGHT", -8, -6)
  frame.lo = text("GameFontDisableSmall", "TOPRIGHT", -8, -6 - 14 - BAR_H)
  frame.empty = text("GameFontDisableSmall", "TOPLEFT", 8, -26)
  frame.empty:SetWidth(WIDTH - 16)
  frame.empty:SetJustifyH("LEFT")
  frame.bars, frame.labels, frame.values = {}, {}, {}
  for i = 1, DAYS do
    frame.bars[i] = frame:CreateTexture(nil, "ARTWORK")
    frame.labels[i] = frame:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    frame.values[i] = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  end
  frame.hourTitle = frame:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  frame.hours = {}
  for h = 1, 24 do frame.hours[h] = frame:CreateTexture(nil, "ARTWORK") end
  frame.hourAxis = {}
  for i = 1, 3 do frame.hourAxis[i] = frame:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall") end
  frame:Hide()
end

local function weekday(day) return date and date("%a", day * DAY + DAY / 2) or "" end

local function draw(id, width)
  local d = ns.chartData(id)
  if not d then return false end
  if not frame then build() end
  local w = math.max(WIDTH, num(width, WIDTH))
  frame.empty:SetWidth(w - 16)
  frame.title:SetText(L("Lowest price, last 7 days"))
  local top = -22
  local slot = (w - 16) / DAYS
  local span = d.hi and d.lo and math.max(1, d.hi - d.lo) or 1
  local last
  for i, p in ipairs(d.days) do
    local bar, label, value = frame.bars[i], frame.labels[i], frame.values[i]
    local x = 8 + (i - 1) * slot
    bar:ClearAllPoints()
    if p.value then
      -- Bars start at 15% so the cheapest day still shows; the rest scales between low and high.
      local h = math.floor(BAR_H * (0.15 + 0.85 * (p.value - (d.lo or 0)) / span) + 0.5)
      bar:SetPoint("BOTTOMLEFT", frame, "TOPLEFT", x + 3, top - BAR_H)
      bar:SetSize(slot - 6, math.max(2, h))
      local up = last and p.value > last
      local down = last and p.value < last
      bar:SetColorTexture(down and 0.25 or (up and 0.88 or 0.83), down and 0.75 or (up and 0.38 or 0.69), down and 0.35 or (up and 0.32 or 0.22), 0.9)
      value:SetText(ns.shortMoney(p.value))
      last = p.value
    else
      bar:SetPoint("BOTTOMLEFT", frame, "TOPLEFT", x + 3, top - BAR_H)
      bar:SetSize(slot - 6, 2)
      bar:SetColorTexture(0.4, 0.4, 0.4, 0.6)
      value:SetText("")
    end
    bar:Show()
    value:ClearAllPoints()
    value:SetPoint("BOTTOM", bar, "TOP", 0, 1)
    value:SetShown(i == DAYS or i == 1 or (p.value ~= nil and (p.value == d.hi or p.value == d.lo)))
    label:ClearAllPoints()
    label:SetPoint("TOP", frame, "TOPLEFT", x + slot / 2, top - BAR_H - 2)
    label:SetText(i == DAYS and L("today") or weekday(p.day))
  end
  frame.hi:SetText("")
  frame.lo:SetText("")
  if d.count == 0 then
    frame.empty:SetText(ns.watched(ns.itemID(id)) and L("No price history yet: it fills in from your next scans.") or "")
    frame.empty:Show()
  else
    frame.empty:Hide()
  end
  local height = 22 + BAR_H + 16
  frame.hourTitle:ClearAllPoints()
  if d.hours then
    frame.hourTitle:SetPoint("TOPLEFT", frame, "TOPLEFT", 8, -height - 4)
    frame.hourTitle:SetText(d.cheapest and string.format(L("Typical day, cheapest around %02d:00"), d.cheapest) or L("Typical day, by hour"))
    frame.hourTitle:Show()
    local hlo, hhi
    for h = 1, 24 do local v = d.hours[h]; if v then hlo, hhi = math.min(hlo or v, v), math.max(hhi or v, v) end end
    local hspan = math.max(1, (hhi or 1) - (hlo or 0))
    local hslot = (w - 16) / 24
    local base = -height - 20 - HOUR_H
    for h = 1, 24 do
      local t, v = frame.hours[h], d.hours[h]
      t:ClearAllPoints()
      t:SetPoint("BOTTOMLEFT", frame, "TOPLEFT", 8 + (h - 1) * hslot + 1, base)
      t:SetSize(math.max(1, hslot - 2), v and math.max(2, math.floor(HOUR_H * (0.15 + 0.85 * (v - hlo) / hspan) + 0.5)) or 1)
      if v and d.cheapest == h - 1 then t:SetColorTexture(0.25, 0.75, 0.35, 0.95)
      elseif v then t:SetColorTexture(0.55, 0.6, 0.7, 0.8)
      else t:SetColorTexture(0.4, 0.4, 0.4, 0.4) end
      t:Show()
    end
    for i, hour in ipairs({ 0, 12, 23 }) do
      local a = frame.hourAxis[i]
      a:ClearAllPoints()
      a:SetPoint("TOP", frame, "TOPLEFT", 8 + (hour + 0.5) * hslot, base - 2)
      a:SetText(string.format("%02d:00", hour))
      a:Show()
    end
    height = height + 20 + HOUR_H + 16
  else
    frame.hourTitle:Hide()
    for i = 1, 3 do frame.hourAxis[i]:Hide() end
    for h = 1, 24 do frame.hours[h]:Hide() end
  end
  frame:SetHeight(height + 4)
  return true
end

local shownFor, owner
function ns.hideChart()
  shownFor, owner = nil, nil
  if frame then frame:Hide() end
end

-- Shows the chart under a tooltip for an item, or hides it when the key is not held.
function ns.updateChart(tooltip, id)
  if not id or not ns.chartKeyDown() or ns.inCombat() then ns.hideChart(); return false end
  ns.watchItem(id)
  -- As wide as the tooltip above it, and the bars spread over that width.
  local width = math.max(WIDTH, num(tooltip.GetWidth and tooltip:GetWidth(), WIDTH))
  if not draw(id, width) then ns.hideChart(); return false end
  shownFor, owner = id, tooltip
  frame:ClearAllPoints()
  frame:SetPoint("TOPLEFT", tooltip, "BOTTOMLEFT", 0, -2)
  frame:SetWidth(width)
  frame:Show()
  return true
end
function ns.chartShownFor() return shownFor end

-- The tooltip's item, remembered so pressing or letting go of the key updates the chart at once.
local lastTooltip, lastId
function ns.noteTooltipItem(tooltip, id) lastTooltip, lastId = tooltip, id end

ns.on("MODIFIER_STATE_CHANGED", function()
  if not lastTooltip or not lastId then return end
  local visible = lastTooltip.IsShown and lastTooltip:IsShown() == true
  if not visible then ns.hideChart(); return end
  ns.updateChart(lastTooltip, lastId)
end)

for _, name in ipairs({ "GameTooltip", "ItemRefTooltip" }) do
  local tip = _G[name]
  if tip and tip.HookScript then
    tip:HookScript("OnHide", function(self)
      if owner == self then ns.hideChart() end
      if lastTooltip == self then lastTooltip, lastId = nil, nil end
    end)
  end
end
