-- Ledger: every sale, buy, expired and cancelled auction, gold over time, the resale
-- view for flipping, and the mailbox's Open all.
local _, ns = ...
local L = ns.L

local MAX_ROWS = 20000
local GOLD_POINTS = 3000

-- A ledger row: i = item id, q = quantity, p = price of one (copper), o = other player,
-- c = character key, t = time, s = source ("Auction", "Vendor", "tsm"...), n = item name when the id is unknown.
local function add(kind, row)
  local rows = ns.db().ledger[kind]
  rows[#rows + 1] = row
  if #rows > MAX_ROWS then table.remove(rows, 1) end
  if ns.booksChanged then ns.booksChanged() end
  if ns.refresh then ns.refresh("ledger") end
  return row
end
ns.ledgerAdd = add

-- fee = the house's cut actually taken (copper, whole sale), when the sale mail said it.
function ns.recordSale(id, qty, unitPrice, buyer, source, when, name, fee)
  return add("sales", { i = ns.itemID(id), q = qty or 1, p = unitPrice or 0, o = buyer, c = ns.charKey(), t = when or ns.now(), s = source or "Auction", n = (not id) and name or nil, f = fee })
end
-- A listing put up: d = duration index (1 = 2 h, 2 = 8 h, 3 = 24 h), dep = deposit paid (copper, whole listing).
function ns.recordPost(id, qty, unitPrice, duration, deposit, when)
  return add("posts", { i = ns.itemID(id), q = qty or 1, p = unitPrice or 0, d = duration, dep = deposit, c = ns.charKey(), t = when or ns.now() })
end
function ns.recordBuy(id, qty, unitPrice, seller, source, when)
  return add("buys", { i = ns.itemID(id), q = qty or 1, p = unitPrice or 0, o = seller, c = ns.charKey(), t = when or ns.now(), s = source or "Auction" })
end
function ns.recordExpired(id, qty, when) return add("expired", { i = ns.itemID(id), q = qty or 1, c = ns.charKey(), t = when or ns.now() }) end
function ns.recordCancelled(id, qty, when) return add("cancelled", { i = ns.itemID(id), q = qty or 1, c = ns.charKey(), t = when or ns.now() }) end

-- Gold ------------------------------------------------------------------------

-- One point per hour per character; points older than two weeks thin out to one a day.
function ns.recordGold(key, copper, when)
  local db = ns.db()
  when = when or ns.now()
  local log = db.gold[key]
  if type(log) ~= "table" then log = {}; db.gold[key] = log end
  local hour = math.floor(when / 3600)
  local last = log[#log]
  if last and last[1] == hour then last[2] = copper
  elseif last and last[1] > hour then
    -- An imported older point: keep the log in order.
    local pos = #log
    while pos > 0 and log[pos][1] > hour do pos = pos - 1 end
    if pos > 0 and log[pos][1] == hour then log[pos][2] = copper else table.insert(log, pos + 1, { hour, copper }) end
  else log[#log + 1] = { hour, copper } end
  if #log > GOLD_POINTS then ns.thinGold(log, when) end
end

function ns.thinGold(log, when)
  local cutoff = math.floor(((when or ns.now()) - 14 * 86400) / 3600)
  local out, lastDay = {}, nil
  for _, point in ipairs(log) do
    local day = math.floor(point[1] / 24)
    if point[1] >= cutoff then out[#out + 1] = point
    elseif day == lastDay then out[#out] = point
    else out[#out + 1] = point; lastDay = day end
  end
  while #out > GOLD_POINTS do table.remove(out, 1) end
  for i = #log, 1, -1 do log[i] = nil end
  for i, p in ipairs(out) do log[i] = p end
end

-- Gold of a character at a time (the last point before it).
local function goldAt(log, hour)
  local value
  for _, p in ipairs(log) do
    if p[1] <= hour then value = p[2] else break end
  end
  return value
end

-- Total gold of every character at the end of each of the last `days` days, oldest first.
function ns.goldHistory(days)
  local db = ns.db()
  local nowHour = math.floor(ns.now() / 3600)
  local out = {}
  for d = days - 1, 0, -1 do
    local hour = nowHour - d * 24
    local total, any = 0, false
    for _, log in pairs(db.gold) do
      local v = goldAt(log, hour)
      if v then total = total + v; any = true end
    end
    out[#out + 1] = any and total or nil
  end
  return out
end

function ns.totalGold()
  local total = 0
  for key, log in pairs(ns.db().gold) do
    local last = log[#log]
    local c = ns.db().chars[key]
    total = total + ((c and c.money) or (last and last[2]) or 0)
  end
  return total
end

-- Cost and resale ---------------------------------------------------------------

-- What the items held now cost: the newest buys that add up to what every character holds.
-- With nothing held, the average of the last 30 days of buys. nil when never bought.
function ns.costBasis(id)
  id = ns.itemID(id)
  if not id then return nil end
  local buys = ns.db().ledger.buys
  local held = ns.holdings and ns.holdings(id) or 0
  local qty, total = 0, 0
  if held > 0 then
    for i = #buys, 1, -1 do
      local b = buys[i]
      if b.i == id and (b.p or 0) > 0 then
        local take = math.min(b.q or 1, held - qty)
        qty, total = qty + take, total + take * b.p
        if qty >= held then break end
      end
    end
  end
  if qty == 0 then
    local since = ns.now() - 30 * 86400
    for i = #buys, 1, -1 do
      local b = buys[i]
      if b.t and b.t < since then break end
      if b.i == id and (b.p or 0) > 0 then qty, total = qty + (b.q or 1), total + (b.q or 1) * b.p end
    end
  end
  if qty == 0 then return nil end
  return math.floor(total / qty + 0.5)
end

-- The flipping view: per item, what was bought and sold in the period and the profit.
-- A sale's price is what the buyer paid; the profit counts the house's cut.
function ns.resale(sinceTime)
  local db = ns.db()
  local by = {}
  local function row(id)
    local r = by[id]
    if not r then r = { id = id, boughtQty = 0, boughtCost = 0, soldQty = 0, soldGross = 0, expired = 0, cancelled = 0 }; by[id] = r end
    return r
  end
  for _, b in ipairs(db.ledger.buys) do
    if b.i and (not sinceTime or (b.t or 0) >= sinceTime) then
      local r = row(b.i); r.boughtQty = r.boughtQty + (b.q or 1); r.boughtCost = r.boughtCost + (b.q or 1) * (b.p or 0)
      if not r.last or (b.t or 0) > r.last then r.last = b.t end
    end
  end
  for _, s in ipairs(db.ledger.sales) do
    local id = s.i or ns.idFromName(s.n)
    if id and (not sinceTime or (s.t or 0) >= sinceTime) then
      local r = row(id); r.soldQty = r.soldQty + (s.q or 1)
      local cut = (s.s == "Vendor") and 1 or ns.CUT
      r.soldGross = r.soldGross + (s.q or 1) * (s.p or 0)
      r.soldNet = (r.soldNet or 0) + (s.q or 1) * (s.p or 0) * cut
      if not r.last or (s.t or 0) > r.last then r.last = s.t end
    end
  end
  for _, kind in ipairs({ "expired", "cancelled" }) do
    for _, e in ipairs(db.ledger[kind]) do
      if e.i and by[e.i] and (not sinceTime or (e.t or 0) >= sinceTime) then by[e.i][kind] = by[e.i][kind] + (e.q or 1) end
    end
  end
  local allBuy = {}
  do
    local q, c = {}, {}
    for _, b in ipairs(db.ledger.buys) do
      if b.i and by[b.i] and (b.p or 0) > 0 then q[b.i] = (q[b.i] or 0) + (b.q or 1); c[b.i] = (c[b.i] or 0) + (b.q or 1) * b.p end
    end
    for id, n in pairs(q) do allBuy[id] = c[id] / n end
  end
  local list = {}
  for _, r in pairs(by) do
    r.soldNet = math.floor((r.soldNet or 0) + 0.5)
    r.avgBuy = r.boughtQty > 0 and math.floor(r.boughtCost / r.boughtQty + 0.5) or nil
    r.avgSell = r.soldQty > 0 and math.floor(r.soldGross / r.soldQty + 0.5) or nil
    -- Profit on what was sold: net sales minus what those units cost. Units sold in the period
    -- may have been bought before it, so the cost is the all-time average buy price.
    local unitCost = allBuy[r.id]
    if r.soldQty > 0 then
      r.profit = r.soldNet - (unitCost and math.floor(r.soldQty * unitCost + 0.5) or 0)
    else
      r.profit = -r.boughtCost
    end
    r.unitCost = unitCost
    r.stock = ns.holdings and ns.holdings(r.id) or 0
    list[#list + 1] = r
  end
  table.sort(list, function(a, b) return (a.profit or 0) > (b.profit or 0) end)
  return list
end

function ns.ledgerTotals(sinceTime)
  local totals = { sales = 0, buys = 0, salesCount = 0, buysCount = 0 }
  for _, s in ipairs(ns.db().ledger.sales) do
    if not sinceTime or (s.t or 0) >= sinceTime then
      totals.sales = totals.sales + (s.q or 1) * (s.p or 0) * ((s.s == "Vendor") and 1 or ns.CUT)
      totals.salesCount = totals.salesCount + 1
    end
  end
  for _, b in ipairs(ns.db().ledger.buys) do
    if not sinceTime or (b.t or 0) >= sinceTime then
      totals.buys = totals.buys + (b.q or 1) * (b.p or 0)
      totals.buysCount = totals.buysCount + 1
    end
  end
  totals.sales = math.floor(totals.sales + 0.5)
  totals.profit = totals.sales - totals.buys
  return totals
end

-- Mail -------------------------------------------------------------------------

local function subjectMatches(subject, format)
  if type(subject) ~= "string" or type(format) ~= "string" or format == "" then return false end
  local prefix = format:match("^(.-)%%") or format
  return prefix ~= "" and subject:sub(1, #prefix) == prefix
end
ns.subjectMatches = subjectMatches

-- Reads a mail's meaning before it is emptied: a sale (money with an invoice) or an
-- expired or cancelled auction (items coming back).
local recorded = {}
function ns.readMail(index, takingMoney)
  if not GetInboxHeaderInfo then return end
  local _, _, sender, subject, money, cod, daysLeft, itemCount = GetInboxHeaderInfo(index)
  if ns.secret(subject) or ns.secret(sender) then return end
  local key = table.concat({ tostring(sender), tostring(subject), tostring(money), tostring(daysLeft) }, "|")
  local summary = ns.mailSummary
  if takingMoney and money and money > 0 and not recorded[key] then
    recorded[key] = true
    local invoiceType, itemName, buyer, bid, consignment, count
    if GetInboxInvoiceInfo then
      local _
      -- invoiceType, itemName, playerName, bid, buyout, deposit, consignment, moneyDelay, etaHour, etaMin, count
      invoiceType, itemName, buyer, bid, _, _, consignment, _, _, _, count = GetInboxInvoiceInfo(index)
    end
    if invoiceType == "seller" and type(bid) == "number" and bid > 0 then
      local qty = (type(count) == "number" and count > 0) and count or 1
      local id = ns.idFromName(itemName)
      local fee = (type(consignment) == "number" and consignment >= 0) and consignment or nil
      ns.recordSale(id, qty, math.floor(bid / qty + 0.5), buyer, "Auction", nil, itemName, fee)
      if summary then summary.sales = summary.sales + 1 end
    end
    if summary then summary.money = summary.money + money end
  end
  if not takingMoney and (itemCount or 0) > 0 and not recorded[key .. "|items"] then
    local expired = subjectMatches(subject, AUCTION_EXPIRED_MAIL_SUBJECT)
    local cancelled = subjectMatches(subject, AUCTION_REMOVED_MAIL_SUBJECT)
    if expired or cancelled then
      recorded[key .. "|items"] = true
      for j = 1, (ATTACHMENTS_MAX_RECEIVE or 16) do
        local _, id, _, count = GetInboxItem(index, j)
        if id and expired then
          ns.recordExpired(id, count)
          if summary then summary.expired = summary.expired + 1 end
        end
      end
    end
  end
end

-- Taking money or items by hand is recorded too.
if hooksecurefunc then
  if TakeInboxMoney then hooksecurefunc("TakeInboxMoney", function(i) ns.readMail(i, true) end) end
  if AutoLootMailItem then hooksecurefunc("AutoLootMailItem", function(i) ns.readMail(i, true); ns.readMail(i, false) end) end
  if TakeInboxItem then hooksecurefunc("TakeInboxItem", function(i) ns.readMail(i, false) end) end
end

local function freeBagSlots()
  local free = 0
  if C_Container and C_Container.GetContainerNumFreeSlots then
    for _, bag in ipairs(ns.bagIDs("bags")) do free = free + (C_Container.GetContainerNumFreeSlots(bag) or 0) end
  end
  return free
end
ns.freeBagSlots = freeBagSlots

-- Open all: takes the gold and items of every mail, newest last, skipping cash on delivery
-- mails. One step every 0.3 s; stops when the bags are full or the mailbox closes.
local opening = nil
function ns.openAll()
  if opening then return end
  opening = { index = GetInboxNumItems and GetInboxNumItems() or 0 }
  ns.mailSummary = { money = 0, sales = 0, expired = 0, items = 0 }
  ns.openStep()
  if ns.refreshMail then ns.refreshMail() end
end

local function finish(reason)
  local s = ns.mailSummary
  opening = nil
  ns.char().mailAt = ns.now()
  if s then
    ns.tell(string.format(L("Mail collected: %s from %d sales, %d items, %d expired."), ns.money(s.money), s.sales, s.items, s.expired) .. (reason and (" " .. reason) or ""))
  end
  ns.mailSummary = nil
  if ns.refreshMail then ns.refreshMail() end
end

function ns.openStep()
  if not opening then return end
  local i = opening.index
  if i < 1 then return finish() end
  local _, _, _, _, money, cod, _, itemCount, _, _, _, _, isGM = GetInboxHeaderInfo(i)
  if (cod and cod > 0) or isGM then
    opening.index = i - 1
    return ns.after(0, ns.openStep)
  end
  if money and money > 0 then
    ns.readMail(i, true)
    TakeInboxMoney(i)
    return ns.after(0.3, ns.openStep)
  end
  if itemCount and itemCount > 0 then
    if freeBagSlots() < 1 then return finish(L("Your bags are full.")) end
    for j = 1, (ATTACHMENTS_MAX_RECEIVE or 16) do
      if GetInboxItem(i, j) then
        ns.readMail(i, false)
        TakeInboxItem(i, j)
        if ns.mailSummary then ns.mailSummary.items = ns.mailSummary.items + 1 end
        return ns.after(0.3, ns.openStep)
      end
    end
  end
  opening.index = i - 1
  ns.after(0.1, ns.openStep)
end

function ns.isOpeningMail() return opening ~= nil end
function ns.stopMail() if opening then finish() end end
ns.on("MAIL_CLOSED", function() if opening then finish() end end)

-- Merchant buys count as buys (vendor items bought to resell); sales to a merchant are not
-- part of flipping and are left out.
if hooksecurefunc and BuyMerchantItem then
  hooksecurefunc("BuyMerchantItem", function(index, quantity)
    if not GetMerchantItemInfo then return end
    local _, _, price, stack = GetMerchantItemInfo(index)
    local link = GetMerchantItemLink and GetMerchantItemLink(index)
    local id = ns.itemID(link)
    if id and type(price) == "number" and price > 0 then
      local qty = quantity or stack or 1
      ns.recordBuy(id, qty, math.floor(price / (stack or 1) + 0.5), L("Merchant"), "Vendor")
    end
  end)
end
