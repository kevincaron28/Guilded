-- Books: the accounting behind the ledger.
-- Every unit bought becomes a lot (when, where, what it cost). Sales use the oldest lots first, so
-- each sale knows what its units really cost and how long they waited. The lots still held are the
-- stock, with their age. Reports: per item, per character, one item's page, and CSV export.
local _, ns = ...
local L = ns.L
local DAY = 86400

-- A row's whole amount: the exact invoice total when the mail gave one, else quantity x unit price.
function ns.rowGross(r) return r.gross or (r.q or 1) * (r.p or 0) end
local function saleCut(s)
  if type(s.fee) == "number" then return s.fee end
  if type(s.f) == "number" then return s.f end
end
-- What a sale brought in after the house's cut: the amounts the sale mail named, else 5%.
function ns.saleNet(s)
  local gross = ns.rowGross(s)
  if s.s == "Vendor" then return gross end
  if type(s.net) == "number" then return s.net end
  local cut = saleCut(s)
  if cut then return gross - cut end
  return gross * ns.CUT
end
function ns.saleFee(s)
  if s.s == "Vendor" then return 0 end
  local cut = saleCut(s)
  if cut then return cut end
  if type(s.net) == "number" then return math.max(0, ns.rowGross(s) - s.net) end
  return ns.rowGross(s) * (1 - ns.CUT)
end
-- One unit's cost on a buy row (an exact total wins over the unit price).
local function unitCost(b)
  local q = b.q or 1
  if b.gross and q > 0 then return b.gross / q end
  return b.p or 0
end

local function saleID(s) return s.i or ns.idFromName(s.n) end

-- Cache: rebuilt when the ledger changes.
local cache = nil
function ns.booksChanged() cache = nil end

local function byTime(a, b) return (a.t or 0) < (b.t or 0) end

-- Builds, per item, its sales with their cost and the lots left over.
-- sales[k] = { row, cost (copper for the known part), costQty (units with a known cost), held (unit-seconds waited) }
local function build()
  local db = ns.db()
  local items = {}
  local function item(id)
    local it = items[id]
    if not it then it = { buys = {}, sales = {}, lots = {} }; items[id] = it end
    return it
  end
  for _, b in ipairs(db.ledger.buys) do if b.i then local list = item(b.i).buys; list[#list + 1] = b end end
  for _, s in ipairs(db.ledger.sales) do local id = saleID(s); if id then local list = item(id).sales; list[#list + 1] = s end end
  for id, it in pairs(items) do
    table.sort(it.buys, byTime)
    table.sort(it.sales, byTime)
    -- Walk buys and sales in time order; a sale takes from the oldest lots bought before it.
    local queue, qi, bi = {}, 1, 1
    it.costed = {}
    for _, s in ipairs(it.sales) do
      while it.buys[bi] and (it.buys[bi].t or 0) <= (s.t or 0) do
        local b = it.buys[bi]
        queue[#queue + 1] = { t = b.t or 0, q = b.q or 1, p = unitCost(b), c = b.c }
        bi = bi + 1
      end
      local need, cost, costQty, held = s.q or 1, 0, 0, 0
      while need > 0 and queue[qi] do
        local lot = queue[qi]
        local take = math.min(need, lot.q)
        cost, costQty = cost + take * lot.p, costQty + take
        held = held + take * math.max(0, (s.t or 0) - lot.t)
        lot.q, need = lot.q - take, need - take
        if lot.q <= 0 then qi = qi + 1 end
      end
      it.costed[#it.costed + 1] = { row = s, cost = cost, costQty = costQty, held = held }
    end
    while it.buys[bi] do
      local b = it.buys[bi]
      queue[#queue + 1] = { t = b.t or 0, q = b.q or 1, p = unitCost(b), c = b.c }
      bi = bi + 1
    end
    for i = qi, #queue do if queue[i].q > 0 then it.lots[#it.lots + 1] = queue[i] end end
  end
  return items
end

function ns.books()
  local l = ns.db().ledger
  local n = #l.sales + #l.buys
  if not cache or cache.__n ~= n then cache = build(); cache.__n = n end
  return cache
end

-- The lots of an item still on hand: the newest ones adding up to what the characters hold now
-- (older units were used, vendored or sold without a record). Each lot: t, q, p, c.
function ns.heldLots(id)
  id = ns.itemID(id)
  local it = id and ns.books()[id]
  local held = ns.holdings and ns.holdings(id) or 0
  local out = {}
  if not it or held <= 0 then return out end
  for i = #it.lots, 1, -1 do
    local lot = it.lots[i]
    local take = math.min(lot.q, held)
    if take > 0 then table.insert(out, 1, { t = lot.t, q = take, p = lot.p, c = lot.c }); held = held - take end
    if held <= 0 then break end
  end
  return out
end

local function inPeriod(t, since) return not since or (t or 0) >= since end
local function forChar(c, char) return not char or c == char end

-- Per item flip results for a period, optionally for one character.
-- Fields: id, boughtQty, boughtCost, soldQty, gross, fees, net, cost (of the units sold, oldest lots
-- first), costQty, profit, posts, postedQty, deposits, expired, cancelled, heldDays (average wait of a
-- sold unit), last, stock, avgBuy, avgSell, unitCost.
function ns.flipReport(since, char)
  local db = ns.db()
  local by = {}
  local function row(id)
    local r = by[id]
    if not r then
      r = { id = id, boughtQty = 0, boughtCost = 0, soldQty = 0, gross = 0, fees = 0, net = 0, cost = 0, costQty = 0, profit = 0,
        posts = 0, postedQty = 0, deposits = 0, expired = 0, cancelled = 0, heldSum = 0 }
      by[id] = r
    end
    return r
  end
  local function touch(r, t) if not r.last or (t or 0) > r.last then r.last = t end end
  for _, b in ipairs(db.ledger.buys) do
    if b.i and inPeriod(b.t, since) and forChar(b.c, char) then
      local r = row(b.i); r.boughtQty = r.boughtQty + (b.q or 1); r.boughtCost = r.boughtCost + ns.rowGross(b); touch(r, b.t)
    end
  end
  for id, it in pairs(ns.books()) do
    if id ~= "__n" then for _, sc in ipairs(it.costed) do
      local s = sc.row
      if inPeriod(s.t, since) and forChar(s.c, char) then
        local r = row(id)
        r.soldQty = r.soldQty + (s.q or 1)
        r.gross = r.gross + ns.rowGross(s)
        r.fees = r.fees + ns.saleFee(s)
        r.net = r.net + ns.saleNet(s)
        r.cost, r.costQty, r.heldSum = r.cost + sc.cost, r.costQty + sc.costQty, r.heldSum + sc.held
        touch(r, s.t)
      end
    end end
  end
  for _, p in ipairs(db.ledger.posts) do
    if p.i and inPeriod(p.t, since) and forChar(p.c, char) then
      local r = row(p.i); r.posts = r.posts + 1; r.postedQty = r.postedQty + (p.q or 1); r.deposits = r.deposits + (p.dep or 0)
    end
  end
  for _, kind in ipairs({ "expired", "cancelled" }) do
    for _, e in ipairs(db.ledger[kind]) do
      if e.i and by[e.i] and inPeriod(e.t, since) and forChar(e.c, char) then by[e.i][kind] = by[e.i][kind] + (e.q or 1) end
    end
  end
  local list = {}
  for _, r in pairs(by) do
    r.gross, r.fees, r.net = math.floor(r.gross + 0.5), math.floor(r.fees + 0.5), math.floor(r.net + 0.5)
    -- Profit on what was sold: what came in, minus what those units cost and the deposits of the
    -- period's listings (a deposit comes back on a sale, so only listings that did not sell cost one;
    -- without a record per listing, the deposits of expired and cancelled units are counted).
    local lostDeposits = 0
    if r.postedQty > 0 and r.deposits > 0 then
      lostDeposits = math.floor(r.deposits * math.min(1, (r.expired + r.cancelled) / r.postedQty) + 0.5)
    end
    r.lostDeposits = lostDeposits
    r.profit = r.net - r.cost - lostDeposits
    r.avgBuy = r.boughtQty > 0 and math.floor(r.boughtCost / r.boughtQty + 0.5) or nil
    r.avgSell = r.soldQty > 0 and math.floor(r.gross / r.soldQty + 0.5) or nil
    r.unitCost = r.costQty > 0 and math.floor(r.cost / r.costQty + 0.5) or nil
    r.noCost = r.soldQty - r.costQty
    r.heldDays = r.costQty > 0 and (r.heldSum / r.costQty / DAY) or nil
    local listed = r.soldQty + r.expired + r.cancelled
    r.sellThrough = listed > 0 and (r.soldQty / listed) or nil
    r.stock = ns.holdings and ns.holdings(r.id) or 0
    list[#list + 1] = r
  end
  table.sort(list, function(a, b)
    if (a.profit or 0) ~= (b.profit or 0) then return (a.profit or 0) > (b.profit or 0) end
    return (a.id or 0) < (b.id or 0)
  end)
  return list
end

-- Totals of a period (all items), optionally for one character.
function ns.flipTotals(since, char)
  local t = { gross = 0, fees = 0, net = 0, cost = 0, profit = 0, bought = 0, soldCount = 0, boughtCount = 0, deposits = 0 }
  for _, r in ipairs(ns.flipReport(since, char)) do
    t.gross, t.fees, t.net, t.cost, t.profit = t.gross + r.gross, t.fees + r.fees, t.net + r.net, t.cost + r.cost, t.profit + r.profit
    t.bought, t.soldCount, t.boughtCount, t.deposits = t.bought + r.boughtCost, t.soldCount + r.soldQty, t.boughtCount + r.boughtQty, t.deposits + r.lostDeposits
  end
  return t
end

-- Every character that has a buy, sale or listing on record, by profit in the period.
function ns.characterReport(since)
  local seen = {}
  for _, kind in ipairs({ "sales", "buys", "posts" }) do
    for _, r in ipairs(ns.db().ledger[kind]) do if r.c then seen[r.c] = true end end
  end
  local out = {}
  for key in pairs(seen) do
    local t = ns.flipTotals(since, key)
    t.key = key
    out[#out + 1] = t
  end
  table.sort(out, function(a, b) if a.profit ~= b.profit then return a.profit > b.profit end return a.key < b.key end)
  return out
end

function ns.ledgerCharacters()
  local list = {}
  for _, t in ipairs(ns.characterReport(nil)) do list[#list + 1] = t.key end
  table.sort(list)
  return list
end

-- One item's page: the same numbers over 7 days, 30 days and all time, plus where it is now.
function ns.itemPage(id, char)
  id = ns.itemID(id)
  local page = { id = id, windows = {} }
  for i, days in ipairs({ 7, 30, 0 }) do
    local since = days > 0 and (ns.now() - days * DAY) or nil
    local found
    for _, r in ipairs(ns.flipReport(since, char)) do if r.id == id then found = r end end
    page.windows[i] = found or { id = id, boughtQty = 0, soldQty = 0, profit = 0, expired = 0, cancelled = 0, posts = 0, fees = 0, net = 0, gross = 0 }
  end
  page.total, page.where = 0, {}
  if ns.holdings then page.total, page.where = ns.holdings(id) end
  page.lots = ns.heldLots(id)
  page.market = ns.market and ns.market(id) or nil
  page.history = {}
  local db = ns.db()
  for _, kind in ipairs({ "sales", "buys", "expired", "cancelled", "posts" }) do
    for _, r in ipairs(db.ledger[kind]) do
      local rid = (kind == "sales") and saleID(r) or r.i
      if rid == id and forChar(r.c, char) then page.history[#page.history + 1] = { kind = kind, row = r } end
    end
  end
  table.sort(page.history, function(a, b) return (a.row.t or 0) > (b.row.t or 0) end)
  return page
end

-- CSV ------------------------------------------------------------------------------------

local function csvField(v)
  v = tostring(v == nil and "" or v)
  if v:find('[,"\n]') then v = '"' .. v:gsub('"', '""') .. '"' end
  return v
end
local function csvLine(fields)
  local out = {}
  for i, f in ipairs(fields) do out[i] = csvField(f) end
  return table.concat(out, ",")
end
local function stamp(t) return (t and date) and date("%Y-%m-%d %H:%M", t) or tostring(t or "") end

-- kind: "resale" (one line per item) or "all" (every ledger row). Prices in copper.
function ns.ledgerCSV(kind, since, char)
  local lines = {}
  if kind == "resale" then
    lines[1] = "item,itemID,bought,boughtCost,sold,gross,fees,net,costOfSold,profit,posted,expired,cancelled,sellThrough,avgDaysToSell,stock"
    for _, r in ipairs(ns.flipReport(since, char)) do
      lines[#lines + 1] = csvLine({ ns.itemName(r.id) or r.id, r.id, r.boughtQty, r.boughtCost, r.soldQty, r.gross, r.fees, r.net, r.cost, r.profit,
        r.postedQty, r.expired, r.cancelled, r.sellThrough and string.format("%.2f", r.sellThrough) or "", r.heldDays and string.format("%.1f", r.heldDays) or "", r.stock })
    end
  else
    lines[1] = "time,type,item,itemID,quantity,unitPrice,fee,deposit,character,otherPlayer,source"
    local rows = {}
    for _, k in ipairs({ "sales", "buys", "posts", "expired", "cancelled" }) do
      for _, r in ipairs(ns.db().ledger[k]) do
        if inPeriod(r.t, since) and forChar(r.c, char) then rows[#rows + 1] = { k = k, r = r } end
      end
    end
    table.sort(rows, function(a, b) return (a.r.t or 0) < (b.r.t or 0) end)
    for _, x in ipairs(rows) do
      local r = x.r
      local id = (x.k == "sales") and saleID(r) or r.i
      lines[#lines + 1] = csvLine({ stamp(r.t), x.k, id and ns.itemName(id) or r.n or "", id or "", r.q or 1, r.p or "", r.fee or r.f or "", r.dep or "", r.c or "", r.o or "", r.s or "" })
    end
  end
  return table.concat(lines, "\n")
end
