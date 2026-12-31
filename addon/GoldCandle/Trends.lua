-- Trends: two weeks of prices for the items you deal in (grouped, held or in the ledger), the hour
-- of the day an item is usually cheapest, and a gold goal for all your characters.
local _, ns = ...
local L = ns.L
local DAY = 86400
local KEEP_DAYS = 14

local function number(v) return not ns.secret(v) and type(v) == "number" and v > 0 and v < math.huge end

-- Only items you care about keep a history, so a whole house scan does not fill the saved file.
local function tracked(id)
  if ns.groupOf(id) or (ns.watched and ns.watched(id)) then return true end
  local db = ns.db()
  return type(db.stockSince) == "table" and db.stockSince[id] ~= nil
end

-- Every price seen goes in: the lowest listing of each day, and per hour of the day how far the
-- lowest listing sits from the market (in thousandths, averaged as it goes).
function ns.notePrice(id, e, when)
  id = ns.itemID(id)
  if not id or type(e) ~= "table" or not number(e.min) or not tracked(id) then return end
  when = when or ns.now()
  local day = math.floor(when / DAY)
  e.hist = type(e.hist) == "table" and e.hist or {}
  local h = e.hist
  if not h[day] or e.min < h[day] then h[day] = e.min end
  for d in pairs(h) do if type(d) ~= "number" or d <= day - KEEP_DAYS then h[d] = nil end end
  local market = e.m or e.market
  if number(market) then
    local hour = tonumber(date("%H", when)) or 0
    e.hours = type(e.hours) == "table" and e.hours or {}
    local ratio = math.floor(1000 * e.min / market + 0.5)
    local old = e.hours[hour]
    e.hours[hour] = type(old) == "number" and math.floor(old * 0.7 + ratio * 0.3 + 0.5) or ratio
  end
end

local recordScan, recordSearch = ns.recordScan, ns.recordSearch
function ns.recordScan(id, listings, when)
  local e = recordScan(id, listings, when)
  pcall(ns.notePrice, id, e, when)
  return e
end
function ns.recordSearch(id, listings, when)
  local e = recordSearch(id, listings, when)
  pcall(ns.notePrice, id, e, when)
  return e
end

-- The last `days` days, oldest first: { day, value or nil }.
function ns.priceHistory(id, days)
  local e = ns.priceEntry(id)
  local h = e and type(e.hist) == "table" and e.hist or {}
  local today = math.floor(ns.now() / DAY)
  local out = {}
  for d = today - (days or KEEP_DAYS) + 1, today do out[#out + 1] = { day = d, value = h[d] } end
  return out
end

-- Change of the lowest price over a week: (now - then) / then, or nil without two points.
function ns.priceTrend(id)
  local first, last, points = nil, nil, 0
  for _, p in ipairs(ns.priceHistory(id, 8)) do
    if p.value then first = first or p.value; last = p.value; points = points + 1 end
  end
  if points < 2 or first == 0 then return nil end
  return (last - first) / first
end

-- The hour of the day the item is usually cheapest, once at least six hours have prices.
function ns.cheapestHour(id)
  local e = ns.priceEntry(id)
  local hours = e and type(e.hours) == "table" and e.hours
  if not hours then return nil end
  local best, bestRatio, filled = nil, nil, 0
  for h = 0, 23 do
    local r = hours[h]
    if type(r) == "number" then
      filled = filled + 1
      if not bestRatio or r < bestRatio then best, bestRatio = h, r end
    end
  end
  if filled < 6 then return nil end
  return best, bestRatio / 1000
end

function ns.trendText(change)
  if not change then return nil end
  local pct = math.floor(math.abs(change) * 100 + 0.5)
  if pct == 0 then return L("steady") end
  return (change > 0 and "|cff40c040+" or "|cffe05050-") .. pct .. "%|r"
end

-- Gold goal -------------------------------------------------------------------------------------

function ns.goldGoal()
  local g = ns.db().settings.goldGoal
  return number(g) and g or nil
end
function ns.setGoldGoal(value)
  local s = ns.db().settings
  if value == nil or value == "" or value == "off" then s.goldGoal = nil; return true end
  local copper = ns.parseMoney(value)
  if not number(copper) then return false end
  s.goldGoal = copper
  if ns.refresh then ns.refresh() end
  return true
end
-- Share of the goal reached (0..1), and the total.
function ns.goalProgress()
  local goal = ns.goldGoal()
  local total = ns.totalGold()
  if not goal then return nil, total end
  return math.min(1, total / goal), total, goal
end

-- Great deals ------------------------------------------------------------------------------------

-- Items the last whole-house scan saw listed far under their market (at most 60%), where buying
-- the cheapest and reselling at market pays at least 1g after the house's cut. Only items with
-- three days of market history, so a new item's first price is not taken as its value.
function ns.greatDeals(maxAge)
  local out = {}
  local now, fresh = ns.now(), maxAge or 6 * 3600
  for id, e in pairs(ns.house().prices) do
    if type(e) == "table" and number(e.min) and number(e.m) and type(e.seen) == "number" and now - e.seen <= fresh
      and (e.samples or 0) >= 3 and e.min <= e.m * 0.6 then
      local gain = math.floor(e.m * ns.CUT - e.min)
      if gain >= 10000 then out[#out + 1] = { id = id, min = e.min, market = e.m, gain = gain, qty = e.qty, seen = e.seen } end
    end
  end
  table.sort(out, function(a, b) if a.gain ~= b.gain then return a.gain > b.gain end return a.id < b.id end)
  while #out > 50 do out[#out] = nil end
  return out
end

-- The shopping list a deal scan uses: the cheapest price (2% over, as listings move) per item.
function ns.dealShopList(deals)
  local list = {}
  for _, d in ipairs(deals) do
    list[d.id] = { max = math.floor(d.min * 1.02 + 0.5), qty = 1000, value = math.floor(d.market * ns.CUT + 0.5), deal = true }
  end
  return list
end

-- New on the auction house (GL5) -----------------------------------------------------------------

-- Items seen for sale on this house for the first time in the last NEW_DAYS days, and listed now. The Guilded companion
-- brings each one's first hour and first price with the GoldCandle app's prices (your own scans can't tell a new item from
-- one you never scanned). Nothing without them, with /gc market off, or once they are more than a day old.
-- What sells for the most gold a day comes first, then the newest; at most NEW_MAX. Also returns how many there are in all
-- and when the prices were made.
ns.NEW_DAYS, ns.NEW_MAX = 3, 50
function ns.newItems()
  local out = {}
  local house = ns.companionHouse()
  if not house or type(house.new) ~= "table" then return out, 0 end
  local now, t = ns.now(), house.t
  if now - t > 86400 then return out, 0 end
  local scanned = ns.house().lastFullScan
  for id, first in pairs(house.new) do
    local row = house.items[id]
    local hour, price = type(first) == "table" and first[1], type(first) == "table" and first[2]
    if type(row) == "table" and number(hour) and number(price) then
      local min, qty = row[1], row[3]
      -- Your own look at the house since then knows better what is listed.
      local own = ns.priceEntry(id)
      local seen = own and type(own.seen) == "number" and own.seen or 0
      if seen >= t or (type(scanned) == "number" and scanned >= t) then min, qty = own and own.min, own and own.qty end
      if number(min) and number(qty) and now - hour * 3600 <= ns.NEW_DAYS * 86400 then
        local sold = type(row[5]) == "number" and row[5] > 0 and row[5] or 0
        out[#out + 1] = { id = id, first = price, at = hour * 3600, min = min, qty = qty, sold = sold, worth = sold * (number(row[2]) and row[2] or min) }
      end
    end
  end
  table.sort(out, function(a, b)
    if a.worth ~= b.worth then return a.worth > b.worth end
    if a.at ~= b.at then return a.at > b.at end
    return a.id < b.id
  end)
  local total = #out
  while #out > ns.NEW_MAX do out[#out] = nil end
  return out, total, t
end

-- The shopping list a click on new items searches: one of each, up to 20% over the price shown (a new item's price still
-- moves a lot). Not deals: nobody knows yet what a new item is worth, so no gain is shown.
function ns.newShopList(items)
  local list = {}
  for _, e in ipairs(items) do list[e.id] = { max = math.floor(e.min * 1.2 + 0.5), qty = 1, first = e.first } end
  return list
end
