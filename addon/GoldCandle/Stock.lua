-- Stock: how long what your characters hold has been sitting, which items are dead stock, and the
-- lesson each item's past flips teach. The buy scan follows the lessons.
local _, ns = ...
local L = ns.L
local DAY = 86400
local PLACES = { "bags", "bank", "mail", "auctions" }

-- When an item started being held on any character (account-wide), for units with no buy on
-- record (crafted, farmed, mailed in before GoldCandle). Cleared when nobody holds it any more.
function ns.trackStockSince()
  local db = ns.db()
  db.stockSince = type(db.stockSince) == "table" and db.stockSince or {}
  local held = {}
  for _, c in pairs(db.chars) do
    for _, where in ipairs(PLACES) do
      for id, n in pairs(type(c[where]) == "table" and c[where] or {}) do if type(n) == "number" and n > 0 then held[id] = true end end
    end
  end
  local nowT = ns.now()
  for id in pairs(held) do if not db.stockSince[id] then db.stockSince[id] = nowT end end
  for id in pairs(db.stockSince) do if not held[id] then db.stockSince[id] = nil end end
  return held
end

-- All-time flip results per item, cached with the books.
local lessonCache, firstSales, lessonKey = nil, nil, nil
local function allTime()
  local l = ns.db().ledger
  local key = #l.sales .. ":" .. #l.buys .. ":" .. #l.expired .. ":" .. #l.cancelled .. ":" .. #l.posts
  if lessonKey ~= key then
    lessonCache, firstSales, lessonKey = {}, {}, key
    for _, r in ipairs(ns.flipReport(nil)) do lessonCache[r.id] = r end
    for _, s in ipairs(l.sales) do
      local id = s.i or ns.idFromName(s.n)
      if id and s.t and (not firstSales[id] or s.t < firstSales[id]) then firstSales[id] = s.t end
    end
  end
  return lessonCache
end

local function firstSale(id)
  allTime()
  return firstSales[id]
end

-- What this item's flips teach. grade: "new" (too few sales to tell), "great", "ok", "slow", "avoid".
-- perDay: units you sell a day; maxHold: how many to hold at most (a week or two of your sales).
function ns.lesson(id)
  id = ns.itemID(id)
  local r = id and allTime()[id]
  local out = { id = id, grade = "new" }
  if not r then return out end
  out.report = r
  out.daysToSell, out.sellThrough = r.heldDays, r.sellThrough
  -- Units without a buy on record (farmed, crafted) would count as free: what the flips teach comes from the units
  -- whose cost is known.
  local profit, units = r.profit, r.soldQty
  if (r.costQty or 0) > 0 and r.costQty < r.soldQty then
    profit, units = r.net * r.costQty / r.soldQty - r.cost - (r.lostDeposits or 0), r.costQty
  end
  out.roi = (r.cost or 0) > 0 and profit / r.cost or nil
  out.perUnit = units > 0 and math.floor(profit / units + 0.5) or nil
  local first = firstSale(id)
  if first and r.soldQty > 0 then out.perDay = r.soldQty / math.max(7, (ns.now() - first) / DAY) end
  local listed = r.soldQty + r.expired + r.cancelled
  if r.soldQty < 3 then
    -- Too few sales to judge, unless it plainly does not sell.
    if listed >= 10 and (r.sellThrough or 0) < 0.2 then out.grade = "avoid" end
  elseif profit < 0 or (listed >= 10 and (r.sellThrough or 0) < 0.3) then out.grade = "avoid"
  elseif (out.daysToSell and out.daysToSell > 14) or (r.sellThrough and r.sellThrough < 0.5) then out.grade = "slow"
  elseif (out.roi or 0) >= 0.2 and (r.sellThrough or 1) >= 0.6 and (out.daysToSell or 0) <= 7 then out.grade = "great"
  else out.grade = "ok" end
  if out.perDay then
    local days = (out.grade == "great") and 14 or (out.grade == "slow") and 5 or 7
    out.maxHold = math.max(1, math.ceil(out.perDay * days))
  end
  return out
end

-- Everything about one held item: quantity, age, cost, value, status.
-- status: "fresh", "slow" (older than it usually takes to sell), "dead" (far older, or never sold and
-- two weeks old), "under" (the market after the cut no longer pays what it cost).
function ns.stockInfo(id, char)
  id = ns.itemID(id)
  local total, by = ns.holdings(id)
  if not total or total <= 0 then return nil end
  local nowT = ns.now()
  local lots = ns.heldLots(id)
  local lotQty, ageSum, costSum, oldest = 0, 0, 0, nil
  for _, lot in ipairs(lots) do
    lotQty, ageSum, costSum = lotQty + lot.q, ageSum + lot.q * (nowT - lot.t), costSum + lot.q * lot.p
    oldest = math.max(oldest or 0, nowT - lot.t)
  end
  local since = ns.db().stockSince and ns.db().stockSince[id]
  local rest = total - lotQty
  if rest > 0 then
    local age = since and (nowT - since) or 0
    ageSum = ageSum + rest * age
    oldest = math.max(oldest or 0, age)
  end
  local info = { id = id, total = total, where = by, avgAge = ageSum / total / DAY, oldest = (oldest or 0) / DAY }
  info.qty = total
  if char then
    info.qty = 0
    for _, n in pairs(by[char] or {}) do info.qty = info.qty + n end
  end
  info.unitCost = lotQty > 0 and math.floor(costSum / lotQty + 0.5) or nil
  info.market = ns.market and ns.market(id) or nil
  info.value = info.market and math.floor(info.market * info.qty + 0.5) or 0
  info.lesson = ns.lesson(id)
  local expect = info.lesson.daysToSell
  if expect then
    if info.avgAge > math.max(2 * expect, 7) then info.status = "dead"
    elseif info.avgAge > math.max(expect, 7) then info.status = "slow" end
  elseif info.oldest > 14 then info.status = "dead"
  elseif info.oldest > 7 then info.status = "slow" end
  if not info.status and info.unitCost and info.market and info.market * ns.CUT < info.unitCost then info.status = "under" end
  info.status = info.status or "fresh"
  return info
end

-- Items worth showing as stock: grouped, bought before, or with a market price. Bound items are not
-- counted by the inventory at all.
local function interesting(id)
  if ns.groupOf and ns.groupOf(id) then return true end
  if allTime()[id] then return true end
  return ns.market and ns.market(id) ~= nil
end

local ORDER = { dead = 1, under = 2, slow = 3, fresh = 4 }
-- The stock list: filter "all", "dead", "slow", "under"; char = one character or nil.
function ns.stockList(filter, char)
  local held = ns.trackStockSince()
  local out = {}
  for id in pairs(held) do
    if interesting(id) then
      local info = ns.stockInfo(id, char)
      if info and info.qty > 0 and (not filter or filter == "all" or info.status == filter or (filter == "slow" and info.status == "dead")) then
        out[#out + 1] = info
      end
    end
  end
  table.sort(out, function(a, b)
    if ORDER[a.status] ~= ORDER[b.status] then return ORDER[a.status] < ORDER[b.status] end
    if a.value ~= b.value then return a.value > b.value end
    return a.id < b.id
  end)
  return out
end

-- Characters that hold anything, for the stock filter.
function ns.stockCharacters()
  local list = {}
  for key, c in pairs(ns.db().chars) do
    for _, where in ipairs(PLACES) do
      if type(c[where]) == "table" and next(c[where]) then list[#list + 1] = key; break end
    end
  end
  table.sort(list)
  return list
end

local STATUS_TEXT = { dead = "Dead stock", slow = "Slow", under = "Under water", fresh = "Fresh" }
local GRADE_TEXT = { new = "New: too few sales to judge", great = "Great flip", ok = "Good flip", slow = "Slow flip", avoid = "Avoid" }
ns.STATUS_TEXT, ns.GRADE_TEXT = STATUS_TEXT, GRADE_TEXT
local STATUS_COLOR = { dead = "|cffe05050", slow = "|cffe0a040", under = "|cffc080ff", fresh = "|cff40c040" }
local GRADE_COLOR = { new = "|cff9d9d9d", great = "|cff40c040", ok = "|cffb0d080", slow = "|cffe0a040", avoid = "|cffe05050" }
function ns.statusTag(status) return (STATUS_COLOR[status] or "") .. L(STATUS_TEXT[status] or status) .. "|r" end
function ns.gradeTag(grade) return (GRADE_COLOR[grade] or "") .. L(GRADE_TEXT[grade] or grade) .. "|r" end

-- The lesson in words, with what to do next.
function ns.lessonLines(lesson, info)
  local lines = { ns.gradeTag(lesson.grade) }
  local r = lesson.report
  if r and r.soldQty > 0 then
    if lesson.roi then
      lines[#lines + 1] = string.format(L("Past flips: %d sold, %s per unit after the cut (%d%% on cost)."), r.soldQty, ((lesson.perUnit or 0) < 0 and "-" or "") .. ns.money(math.abs(lesson.perUnit or 0)), math.floor(100 * lesson.roi + 0.5))
    else
      lines[#lines + 1] = string.format(L("Past flips: %d sold, no buy on record."), r.soldQty)
    end
    if lesson.daysToSell then lines[#lines + 1] = string.format(L("A unit sells in %.1f days on average."), lesson.daysToSell) end
    if lesson.sellThrough then lines[#lines + 1] = string.format(L("%d%% of listed units sold."), math.floor(100 * lesson.sellThrough + 0.5)) end
    if lesson.perDay then lines[#lines + 1] = string.format(L("You sell about %.1f a day."), lesson.perDay) end
  end
  if lesson.grade == "avoid" then lines[#lines + 1] = L("Advice: stop buying it. The buy scan skips it.")
  elseif lesson.grade == "slow" and lesson.maxHold then lines[#lines + 1] = string.format(L("Advice: buy less. The buy scan keeps you at %d or fewer."), lesson.maxHold)
  elseif lesson.grade == "great" then lines[#lines + 1] = L("Advice: a reliable flip. Keep buying under your buy price.") end
  if info then
    if info.status == "dead" then lines[#lines + 1] = L("Now: dead stock. Post it at market, or sell it to a merchant if the market is gone.")
    elseif info.status == "under" then lines[#lines + 1] = L("Now: the market pays less than it cost. Wait, or cut the loss.") end
  end
  return lines
end

-- The buy scan asks whether a row is worth buying. Returns ok, reason, quantity allowed (nil = any).
function ns.lessonAllowsBuy(id)
  if ns.db().settings.lessons == false then return true end
  local lesson = ns.lesson(id)
  if lesson.grade == "avoid" then return false, "avoid" end
  if lesson.maxHold then
    local held = ns.holdings(id)
    if held >= lesson.maxHold then return false, "enough" end
    return true, nil, lesson.maxHold - held
  end
  return true
end

-- Once a day, at login: a line about dead stock.
ns.on("PLAYER_LOGIN", function()
  ns.after(12, function()
    local db = ns.db()
    local today = math.floor(ns.now() / DAY)
    if db.settings.stockReminder == false or db.settings.stockDay == today then return end
    local list = ns.stockList("dead")
    if #list == 0 then return end
    db.settings.stockDay = today
    local value = 0
    for _, s in ipairs(list) do value = value + s.value end
    ns.tell(string.format(L("%d items are dead stock on your characters (worth %s at market). /gc stock shows them."), #list, ns.money(value)))
  end)
end)
