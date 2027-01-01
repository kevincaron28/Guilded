-- Prices: what an item is worth on this auction house, learned from scans, and the posting
-- and buying prices a rule gives for it.
local _, ns = ...

local DAY = 86400
local MARKET_DAYS, HISTORY_DAYS = 14, 60
local CURRENT_MAX_AGE, HISTORY_MAX_AGE = 3600, 14 * DAY

-- Goes up each time a price is learned, so what shows prices knows when to read them again.
ns.priceTick = 0
function ns.pricesChanged() ns.priceTick = ns.priceTick + 1 end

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
  if type(e) ~= "table" then e = {}; prices[id] = e end
  ns.pricesChanged()
  e.seen, e.min, e.qty = when, minPrice, qty
  if not value then return e end
  local d = today(when)
  if e.day ~= d then
    -- A new day: yesterday's results become the base the averages move from.
    e.mb, e.hb, e.day = e.m, e.h, d
  end
  local function blend(base, days)
    if type(base) ~= "number" or base <= 0 then return value end
    local a = 2 / (days + 1)
    return math.floor(base * (1 - a) + value * a + 0.5)
  end
  if e.lastSampleDay ~= d then
    e.samples = (type(e.samples) == "number" and e.samples or 0) + 1
    e.lastSampleDay = d
  end
  e.lastSample = when
  e.m, e.h = blend(e.mb, MARKET_DAYS), blend(e.hb, HISTORY_DAYS)
  return e
end

-- A search of one item (post, cancel, buy scans) updates what is listed now, but only a whole
-- house scan moves the averages: a scan of one item at a quiet moment must not rewrite them.
function ns.recordSearch(id, listings, when)
  id = ns.itemID(id)
  if not id then return end
  local e = ns.house().prices[id]
  if type(e) ~= "table" or type(e.m) ~= "number" then return ns.recordScan(id, listings, when) end
  local minPrice, qty = nil, 0
  for _, l in ipairs(listings or {}) do
    if type(l.price) == "number" and l.price > 0 then
      qty = qty + (l.qty or 0)
      if not minPrice or l.price < minPrice then minPrice = l.price end
    end
  end
  ns.pricesChanged()
  e.seen, e.min, e.qty = when or ns.now(), minPrice, qty
  return e
end

-- An item nobody listed in a full scan is gone from the house: its minimum is cleared but
-- the averages stay.
function ns.markMissing(seenIDs, when)
  for id, e in pairs(ns.house().prices) do
    if type(e) == "table" and not seenIDs[id] then e.min, e.qty = nil, 0 end
  end
  ns.house().lastFullScan = when or ns.now()
end

function ns.priceEntry(id)
  local entry = ns.house().prices[ns.itemID(id) or 0]
  return type(entry) == "table" and entry or nil
end
-- Until this house is scanned, Auctionator's last seen price stands in when Auctionator is loaded.
function ns.auctionatorPrice(id)
  local api = type(Auctionator) == "table" and type(Auctionator.API) == "table" and Auctionator.API.v1
  if type(api) ~= "table" or type(api.GetAuctionPriceByItemID) ~= "function" then return nil end
  local ok, price = pcall(api.GetAuctionPriceByItemID, "GoldCandle", ns.itemID(id) or 0)
  if ok and type(price) == "number" and price > 0 then return price end
  return nil
end
-- And TSM's market value for this realm (or the region's when the realm has none), so crafts,
-- tooltips and the chart have a value for items this house was never scanned for. It only ever
-- values things: posting and buying wait for GoldCandle's own scan (stale = true).
function ns.tsmPrice(id)
  local api = TSM_API
  if type(api) ~= "table" or type(api.GetCustomPriceValue) ~= "function" then return nil end
  local itemString = "i:" .. tostring(ns.itemID(id) or 0)
  for _, source in ipairs({ "dbmarket", "dbregionmarketavg" }) do
    local ok, value = pcall(api.GetCustomPriceValue, source, itemString)
    if ok and type(value) == "number" and not ns.secret(value) and value > 0 then return value end
  end
  return nil
end
local function ageOf(stamp)
  if type(stamp) == "number" then return math.max(0, ns.now() - stamp) end
end
-- Prices the Guilded companion downloads from the GoldCandle app for this PC's auction houses (AddOns\GoldCandleData,
-- written about every 30 minutes, read at login or /reload): { [itemID] = { lowest, market, listed, 7 day average } } per
-- faction. They fill in items this house has no fresh scan of, so a posting price is ready before the first scan.
-- Order (as Blackthornes Tradeskills does it): your own fresh scans, then the GoldCandle app, then your own older scans,
-- then Auctionator. /gc market off leaves the app's prices out.
function ns.companionHouse()
  if ns.db().settings.companionPrices == false then return nil end
  local data = GoldCandleMarketData
  if type(data) ~= "table" or type(data.houses) ~= "table" then return nil end
  local house = data.houses[ns.faction()]
  if type(house) ~= "table" or type(house.items) ~= "table" or type(house.t) ~= "number" then return nil end
  return house, data
end
function ns.companionQuote(id)
  local house = ns.companionHouse()
  local row = house and house.items[ns.itemID(id) or 0]
  if type(row) ~= "table" then return nil end
  return row, house.t
end
local function positive(v) return type(v) == "number" and v > 0 and v or nil end
-- "Sells fast / slowly" (GP8, from Blackthornes Tradeskills): from the GoldCandle app's units sold in the last 24 hours
-- and units listed now on this house. Fast: at least 5 sold and as many sold in a day as are listed. Slowly: at least 3
-- listed and a week or more of stock at that pace (nothing sold counts too). nil when the app counted no sales for the
-- item, its prices are older than 14 days, or it sits in between. Returns the mark, sold and listed.
ns.FAST_SOLD, ns.SLOW_DAYS = 5, 7
function ns.saleSpeed(id)
  local row, t = ns.companionQuote(id)
  if not row then return nil end
  local age = ageOf(t)
  local sold = type(row[5]) == "number" and row[5] >= 0 and row[5] or nil
  if not age or age > HISTORY_MAX_AGE or not sold then return nil end
  local listed = positive(row[3]) or 0
  if sold >= ns.FAST_SOLD and sold >= listed then return "fast", sold, listed end
  if listed >= 3 and listed >= sold * ns.SLOW_DAYS then return "slow", sold, listed end
  return nil, sold, listed
end
local function companionConfidence(id)
  local row, t = ns.companionQuote(id)
  if not row then return nil end
  local age = ageOf(t)
  if not age or age > HISTORY_MAX_AGE then return nil end
  local listed = positive(row[3]) or 0
  -- Sold out: the lowest price is the last one seen, never an offer.
  local min = listed > 0 and positive(row[1]) or nil
  local market = positive(row[2]) or min
  if not market then return nil end
  return {source=ns.L("GoldCandle app"), age=age, historyAge=age, qty=listed, market=market, min=min,
    historical=positive(row[4]), stale=false, current=age <= CURRENT_MAX_AGE, companion=true}
end
-- Prices your guildmates shared through Guilded (GP8): the Guilded companion sends your own fresh scans and writes the
-- guild's freshest price per item into AddOns\GoldCandleData\GuildPrices.lua: { [itemID] = { market, lowest, listed,
-- scanned at } } per faction. /gc market guild off (or /gc market off) leaves them out.
function ns.guildHouse()
  local settings = ns.db().settings
  if settings.companionPrices == false or settings.guildPrices == false then return nil end
  local data = GoldCandleGuildPrices
  if type(data) ~= "table" or type(data.houses) ~= "table" then return nil end
  local house = data.houses[ns.faction()]
  if type(house) ~= "table" or type(house.items) ~= "table" then return nil end
  return house, data
end
local function guildConfidence(id)
  local house = ns.guildHouse()
  local row = house and house.items[ns.itemID(id) or 0]
  if type(row) ~= "table" then return nil end
  local market = positive(row[1])
  local age = ageOf(positive(row[4]))
  if not market or not age or age > HISTORY_MAX_AGE then return nil end
  local listed = positive(row[3]) or 0
  return {source=ns.L("Guildmates"), age=age, historyAge=age, qty=listed, market=market, min=listed > 0 and positive(row[2]) or nil,
    stale=false, current=age <= CURRENT_MAX_AGE, guild=true}
end
-- Order (GP3 and GP8): your own fresh scan; then whichever is newer of a guildmate's scan and the GoldCandle app's
-- prices (the app's on a tie); then your own older scan, Auctionator and TSM.
function ns.priceConfidence(id)
  local e = ns.priceEntry(id)
  local age = e and ageOf(e.seen)
  local historyAge = e and ageOf(e.lastSample or (type(e.day) == "number" and e.day * DAY))
  local min = e and type(e.min) == "number" and e.min > 0 and e.min or nil
  local market = e and type(e.m) == "number" and e.m > 0 and e.m or min
  local own
  if market then
    own = {source="GoldCandle", age=age, historyAge=historyAge, qty=e.qty, samples=e.samples,
      market=market, min=min, stale=not (historyAge and historyAge <= HISTORY_MAX_AGE),
      current=age and age <= CURRENT_MAX_AGE}
    if not own.stale then return own end
  end
  local app = companionConfidence(id)
  local guild = guildConfidence(id)
  if guild and (not app or guild.age < app.age) then return guild end
  if app then return app end
  if own then return own end
  local external = ns.auctionatorPrice(id)
  if external then return {source="Auctionator", market=external, stale=true} end
  external = ns.tsmPrice(id)
  return {source=external and "TSM" or nil, market=external, stale=true}
end
-- The newest lowest price known (your scan, a guildmate's or the GoldCandle app's), as { min, age, source }, or nil. The market value
-- keeps your own scans first; what an item costs right now is whatever was seen last.
function ns.newestLowest(id)
  local best
  local own = ns.priceEntry(id)
  for _, quote in ipairs({ own and { min = positive(own.min), age = ageOf(own.seen), source = "GoldCandle" } or {}, guildConfidence(id) or {}, companionConfidence(id) or {} }) do
    if quote.min and quote.age and (not best or quote.age < best.age) then best = quote end
  end
  return best
end
function ns.market(id) return ns.priceConfidence(id).market end
function ns.historical(id)
  local confidence = ns.priceConfidence(id)
  if confidence.companion or confidence.guild then return confidence.historical or confidence.market end
  local e = ns.priceEntry(id)
  if e and type(e.h) == "number" and e.h > 0 then return e.h end
  return confidence.market
end
function ns.minBuyout(id) local e = ns.priceEntry(id); return e and e.min end
function ns.safeMarket(id)
  local confidence = ns.priceConfidence(id)
  if confidence.stale then return nil end
  local m, h = confidence.market, ns.historical(id)
  local safe = m and h and math.min(m, h) or m or h
  -- With TSM loaded, its region market and region sale average count too (TSM's safemarket).
  local api = TSM_API
  if safe and type(api) == "table" and type(api.GetCustomPriceValue) == "function" then
    local itemString = "i:" .. tostring(ns.itemID(id))
    for _, source in ipairs({ "dbregionmarketavg", "dbregionsaleavg" }) do
      local ok, value = pcall(api.GetCustomPriceValue, source, itemString)
      if ok and type(value) == "number" and not ns.secret(value) and value > 0 then safe = math.min(safe, value) end
    end
  end
  return safe
end
-- Never sell for less than a merchant pays, after the house's cut, plus 8% of the merchant price
-- (vendorsell / 0.95 + 8% vendorsell, as tuned on the owner's TSM: Forever goods trade just above
-- the merchant price, and +20% left about 90 good items unpostable).
function ns.vendorFloor(id)
  local sell = ns.vendorSell(id)
  if not sell or sell <= 0 then return 0 end
  return math.floor(sell / ns.CUT + sell * 0.08 + 0.5)
end

-- The prices a rule gives an item. Returns nil when nothing is known about it yet.
-- floor: never post below; normal: when nobody else sells it; max: the highest it is posted at;
-- buy: the most the buy scan pays.
function ns.rulePrices(id, rule)
  id = ns.itemID(id)
  rule = type(rule) == "table" and rule or ns.DEFAULT_RULES.Flip
  local cost = ns.costBasis and ns.costBasis(id) or nil
  local confidence = ns.priceConfidence(id)
  local market = not confidence.stale and confidence.market or nil
  local safe = ns.safeMarket(id)
  local vfloor = ns.vendorFloor(id)
  local vendor, vendorKnown = ns.vendorSell(id)
  vendor = vendor or 0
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
  p.buy = best(vendor * rule.buyVendor, safe and safe * rule.buyMarket)
  -- A rule's own formulas (Formula.lua) replace its percentages, one price at a time. A formula that gives
  -- nothing for this item (an unknown price) leaves that price to the percentages. Whatever a formula
  -- says, an item is never posted under the vendor floor (merchant price after the cut).
  if ns.ruleFormula and rule.formulas then
    p.formulas = {}
    for _, kind in ipairs(ns.FORMULA_KINDS) do
      local text = ns.ruleFormula(rule, kind)
      local value = text and ns.evalFormula(text, id, p)
      if value then p[kind] = value; p.formulas[kind] = true end
      if kind == "floor" and p.floor < vfloor then p.floor = vfloor end
    end
  end
  if p.normal < p.floor then p.normal = p.floor end
  if p.max < p.normal then p.max = p.normal end
  p.cost, p.market, p.vendor, p.vendorKnown, p.confidence = cost, market, vendor, vendorKnown, confidence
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
  local name = (type(g) == "table" and g.rule) or "Flip"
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

-- The least a repost must gain: the rule's amount, or its share of the safe market if that is more.
function ns.repostThreshold(id, rule)
  rule = rule or ns.DEFAULT_RULES.Flip
  local gain = rule.repostGain or 0
  local safe = ns.safeMarket(id)
  if safe and (rule.repostMarket or 0) > 0 then gain = math.max(gain, math.floor(safe * rule.repostMarket + 0.5)) end
  return gain
end

-- How well an item sells across the region: TSM's sale rate and sold per day, when TSM is loaded.
-- nil when unknown (then only your own lessons decide).
function ns.regionDemand(id)
  local api = TSM_API
  if type(api) ~= "table" or type(api.GetCustomPriceValue) ~= "function" then return nil end
  local itemString = "i:" .. tostring(ns.itemID(id))
  local okRate, rate = pcall(api.GetCustomPriceValue, "dbregionsalerate", itemString)
  local okDay, perDay = pcall(api.GetCustomPriceValue, "dbregionsoldperday", itemString)
  rate = okRate and type(rate) == "number" and not ns.secret(rate) and rate or nil
  perDay = okDay and type(perDay) == "number" and not ns.secret(perDay) and perDay or nil
  if not rate and not perDay then return nil end
  -- Read as a price source, TSM may give both in thousandths: a sale rate above 1 says so.
  if rate and rate > 1 then
    rate = rate / 1000
    if perDay then perDay = perDay / 1000 end
  end
  return rate, perDay
end

-- True when the region data says the item sells too rarely for the rule's buy scan.
function ns.tooRare(id, rule)
  local rate, perDay = ns.regionDemand(id)
  if not rate and not perDay then return false end
  rule = rule or ns.DEFAULT_RULES.Flip
  if rate and rule.buyRate and rate < rule.buyRate then return true end
  if perDay and rule.buyPerDay and perDay < rule.buyPerDay then return true end
  return false
end

-- For other addons (the way Blackthornes Tradeskills offers BlackthornesTS_API): GoldCandle's market price of an item
-- (ID, link or "item:" string) in copper, how old it is in seconds, and where it came from ("GoldCandle", "Guildmates",
-- "GoldCandle app", "Auctionator" or "TSM"; the shared ones in the player's language). nil when GoldCandle knows no price. Read only.
GoldCandle_API = type(GoldCandle_API) == "table" and GoldCandle_API or {}
function GoldCandle_API.GetPrice(item)
  if not ns.itemID(item) then return nil end
  return ns.priceConfidence(item).market
end
function GoldCandle_API.GetPriceAge(item)
  if not ns.itemID(item) then return nil end
  local confidence = ns.priceConfidence(item)
  return confidence.market and confidence.age or nil
end
-- "fast", "slow" or nil, with the units sold in the last 24 hours and listed now (GoldCandle app data).
function GoldCandle_API.GetSaleSpeed(item)
  if not ns.itemID(item) then return nil end
  return ns.saleSpeed(item)
end
function GoldCandle_API.GetPriceSource(item)
  if not ns.itemID(item) then return nil end
  local confidence = ns.priceConfidence(item)
  return confidence.market and confidence.source or nil
end
