-- Prices: what an item is worth on this auction house, learned from scans, and the posting
-- and buying prices a rule gives for it.
local _, ns = ...

local DAY = 86400
local MARKET_DAYS, HISTORY_DAYS = 14, 60

-- One value from a scan's listings: the average of the cheap end of the market, so a single
-- bargain or a wall of overpriced stock does not move it.
-- listings: array of { price = unit copper, qty = units }.
function ns.scanValue(listings)
  local units = {}
  local total = 0
  for _, l in ipairs(listings or {}) do
    if type(l.price) == "number" and l.price > 0 and type(l.qty) == "number" and l.qty > 0 then
      units[#units + 1] = l
      total = total + l.qty
    end
  end
  if total == 0 then return nil end
  table.sort(units, function(a, b) return a.price < b.price end)
  -- Take at least the cheapest 15% of units, then up to 30% while prices climb gently.
  -- Listings are taken as weighted chunks, so a stack of 5000 costs one step, not 5000.
  local low, high = math.max(1, math.ceil(total * 0.15)), math.max(1, math.floor(total * 0.30))
  local taken, picks, last = 0, {}, nil
  for _, l in ipairs(units) do
    if taken >= low and (taken >= high or (last and l.price > last * 1.2)) then break end
    local want = (taken < low) and math.max(low, high) - taken or high - taken
    local n = math.min(l.qty, want)
    if n <= 0 then break end
    picks[#picks + 1] = { l.price, n }
    taken, last = taken + n, l.price
  end
  local sum = 0
  for _, pk in ipairs(picks) do sum = sum + pk[1] * pk[2] end
  local mean = sum / taken
  local var = 0
  for _, pk in ipairs(picks) do var = var + pk[2] * (pk[1] - mean) ^ 2 end
  local sd = math.sqrt(var / taken)
  local kept, keptSum = 0, 0
  for _, pk in ipairs(picks) do
    if math.abs(pk[1] - mean) <= 1.5 * sd + 0.5 then kept = kept + pk[2]; keptSum = keptSum + pk[1] * pk[2] end
  end
  if kept == 0 then return math.floor(mean + 0.5) end
  return math.floor(keptSum / kept + 0.5)
end

local function today(t) return math.floor((t or ns.now()) / DAY) end

-- Records one scan of an item. The market value moves like a 14 day average and the
-- historical value like a 60 day one; several scans on the same day replace that day's value.
function ns.recordScan(id, listings, when)
  id = ns.itemID(id)
  if not id then return end
  local value = ns.scanValue(listings)
  local prices = ns.house().prices
  local e = prices[id]
  when = when or ns.now()
  local minPrice, qty = nil, 0
  for _, l in ipairs(listings or {}) do
    if type(l.price) == "number" and l.price > 0 then
      qty = qty + (l.qty or 0)
      if not minPrice or l.price < minPrice then minPrice = l.price end
    end
  end
  if not e then e = {}; prices[id] = e end
  e.seen, e.min, e.qty = when, minPrice, qty
  if not value then return e end
  local d = today(when)
  if e.day ~= d then
    -- A new day: yesterday's results become the base the averages move from.
    e.mb, e.hb, e.day = e.m, e.h, d
  end
  local function blend(base, days)
    if not base then return value end
    local a = 2 / (days + 1)
    return math.floor(base * (1 - a) + value * a + 0.5)
  end
  e.m, e.h = blend(e.mb, MARKET_DAYS), blend(e.hb, HISTORY_DAYS)
  return e
end

-- A search of one item (post, cancel, buy scans) updates what is listed now, but only a whole
-- house scan moves the averages: a scan of one item at a quiet moment must not rewrite them.
function ns.recordSearch(id, listings, when)
  id = ns.itemID(id)
  if not id then return end
  local e = ns.house().prices[id]
  if not e or not e.m then return ns.recordScan(id, listings, when) end
  local minPrice, qty = nil, 0
  for _, l in ipairs(listings or {}) do
    if type(l.price) == "number" and l.price > 0 then
      qty = qty + (l.qty or 0)
      if not minPrice or l.price < minPrice then minPrice = l.price end
    end
  end
  e.seen, e.min, e.qty = when or ns.now(), minPrice, qty
  return e
end

-- An item nobody listed in a full scan is gone from the house: its minimum is cleared but
-- the averages stay.
function ns.markMissing(seenIDs, when)
  for id, e in pairs(ns.house().prices) do
    if not seenIDs[id] then e.min, e.qty = nil, 0 end
  end
  ns.house().lastFullScan = when or ns.now()
end

function ns.priceEntry(id) return ns.house().prices[ns.itemID(id) or 0] end
-- Until this house is scanned, Auctionator's last seen price stands in when Auctionator is loaded.
function ns.auctionatorPrice(id)
  local api = type(Auctionator) == "table" and type(Auctionator.API) == "table" and Auctionator.API.v1
  if type(api) ~= "table" or type(api.GetAuctionPriceByItemID) ~= "function" then return nil end
  local ok, price = pcall(api.GetAuctionPriceByItemID, "GoldCandle", ns.itemID(id) or 0)
  if ok and type(price) == "number" and price > 0 then return price end
  return nil
end
function ns.market(id) local e = ns.priceEntry(id); return (e and (e.m or e.min)) or ns.auctionatorPrice(id) end
function ns.historical(id) local e = ns.priceEntry(id); return (e and (e.h or e.m or e.min)) or ns.auctionatorPrice(id) end
function ns.minBuyout(id) local e = ns.priceEntry(id); return e and e.min end
-- The cautious market value: the lower of the recent and long averages.
function ns.safeMarket(id)
  local m, h = ns.market(id), ns.historical(id)
  if m and h then return math.min(m, h) end
  return m or h
end
-- Never sell for less than a merchant pays, after the house's cut, plus 20%.
function ns.vendorFloor(id)
  local sell = ns.vendorSell(id)
  if not sell or sell <= 0 then return 0 end
  return math.floor(sell / ns.CUT + sell * 0.2 + 0.5)
end

-- The prices a rule gives an item. Returns nil when nothing is known about it yet.
-- floor: never post below; normal: when nobody else sells it; max: the highest it is posted at;
-- buy: the most the buy scan pays.
function ns.rulePrices(id, rule)
  id = ns.itemID(id)
  rule = type(rule) == "table" and rule or ns.DEFAULT_RULES.Flip
  local cost = ns.costBasis and ns.costBasis(id) or nil
  local market, safe = ns.market(id), ns.safeMarket(id)
  local vfloor = ns.vendorFloor(id)
  local vendor = ns.vendorSell(id) or 0
  if not cost and not market and vfloor == 0 then return nil end
  local function best(...)
    local top = 0
    for i = 1, select("#", ...) do
      local v = select(i, ...)
      if type(v) == "number" and v > top then top = v end
    end
    return math.floor(top + 0.5)
  end
  local costNet = cost and cost / ns.CUT
  local p = {}
  p.floor = best(costNet and costNet * rule.floorCost, safe and safe * rule.floorMarket, vfloor)
  p.normal = best(costNet and costNet * rule.normalCost, market and market * rule.normalMarket, vfloor * rule.normalVendor)
  p.max = best(costNet and costNet * rule.maxCost, market and market * rule.maxMarket, vfloor * rule.maxVendor)
  if p.normal < p.floor then p.normal = p.floor end
  if p.max < p.normal then p.max = p.normal end
  p.buy = best(vendor * rule.buyVendor, safe and safe * rule.buyMarket)
  p.cost, p.market, p.vendor = cost, market, vendor
  if ns.applyOverride then ns.applyOverride(id, p) end
  return p
end

-- Group and rule of an item.
function ns.groupOf(id)
  local key = ns.itemKey(id)
  return key and ns.db().items[key]
end
function ns.ruleOf(id)
  local db = ns.db()
  local group = ns.groupOf(id)
  if not group then return nil end
  local g = db.groups[group]
  local name = (g and g.rule) or "Flip"
  return db.rules[name] or db.rules.Flip, name
end

-- What to post at, given the cheapest price someone else asks. The house sells the newest
-- listing first at equal prices, so a match is enough: never undercut.
-- Returns price, reason (a short code the window explains).
function ns.postPrice(p, lowest, rule)
  if not p then return nil, "noprice" end
  if not lowest then return p.normal, "alone" end
  if lowest < p.floor then return nil, "belowfloor" end
  if lowest > p.max then
    if rule and rule.above == "normal" then return p.normal, "abovemax" end
    return p.max, "abovemax"
  end
  return lowest, "match"
end
