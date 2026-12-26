-- Ledger: every sale, buy, expired and cancelled auction, gold over time, the resale
-- view for flipping, and the mailbox's Open all.
local _, ns = ...
local L = ns.L

local MAX_ROWS = 20000
ns.ledgerLimit = MAX_ROWS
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
function ns.recordBuy(id, qty, unitPrice, seller, source, when, exactTotal)
  return add("buys", { i = ns.itemID(id), q = qty or 1, p = unitPrice or 0, gross = exactTotal,
    o = seller, c = ns.charKey(), t = when or ns.now(), s = source or "Auction" })
end
function ns.recordExpired(id, qty, when) return add("expired", { i = ns.itemID(id), q = qty or 1, c = ns.charKey(), t = when or ns.now() }) end
function ns.recordCancelled(id, qty, when) return add("cancelled", { i = ns.itemID(id), q = qty or 1, c = ns.charKey(), t = when or ns.now() }) end

-- Gold ------------------------------------------------------------------------

-- One point per hour per character; points older than two weeks thin out to one a day.
function ns.recordGold(key, copper, when, store)
  local db = store or ns.db()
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
  if #log > GOLD_POINTS then ns.thinGold(log, ns.now()) end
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

-- Keep exact invoice amounts when available. Legacy rows used unit price and an estimated cut.
local function gross(row) return row.gross or (row.q or 1) * (row.p or 0) end
local function net(row)
  if row.net ~= nil then return row.net end
  return math.floor(gross(row) * (row.s == "Vendor" and 1 or ns.CUT) + 0.5)
end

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
        qty, total = qty + take, total + take * gross(b) / (b.q or 1)
        if qty >= held then break end
      end
    end
  end
  if qty == 0 then
    local since = ns.now() - 30 * 86400
    for i = #buys, 1, -1 do
      local b = buys[i]
      if b.t and b.t < since then break end
      if b.i == id and (b.p or 0) > 0 then qty, total = qty + (b.q or 1), total + gross(b) end
    end
  end
  if qty == 0 then return nil end
  return math.floor(total / qty + 0.5)
end

-- Account-wide FIFO by base item ID. Earlier sales consume lots before the display
-- period, and purchases after a sale never contribute to its cost basis.
function ns.resale(sinceTime)
  local ledger = ns.db().ledger
  local by, lots, entries = {}, {}, {}
  local function row(id)
    if not by[id] then
      by[id] = { id=id, boughtQty=0, boughtCost=0, soldQty=0, soldGross=0, soldNet=0,
        matchedQty=0, unmatchedQty=0, matchedCost=0, expired=0, cancelled=0 }
    end
    return by[id]
  end
  for _, kind in ipairs({"buys", "sales"}) do
    for _, e in ipairs(ledger[kind]) do
      local id = e.i or ns.idFromName(e.n)
      if id then entries[#entries+1] = { id=id, data=e, buy=kind=="buys", order=#entries+1 } end
    end
  end
  table.sort(entries, function(a,b)
    local at, bt = a.data.t or 0, b.data.t or 0
    if at ~= bt then return at < bt end
    -- Legacy records only have second granularity. Treat same-second buys as
    -- unconfirmed for that sale unless the ledger can establish their order.
    if a.buy ~= b.buy then return not a.buy end
    return a.order < b.order
  end)
  for _, entry in ipairs(entries) do
    local id, e, buy = entry.id, entry.data, entry.buy
    local q, t = e.q or 1, e.t or 0
    local r = (not sinceTime or t >= sinceTime) and row(id) or nil
    local queue = lots[id]
    if not queue then queue={first=1,last=0}; lots[id]=queue end
    if buy then
      if t > 0 and q > 0 and gross(e) > 0 then
        queue.last=queue.last+1
        queue[queue.last]={quantity=q,unit=gross(e)/q}
      end
      if r then r.boughtQty=r.boughtQty+q; r.boughtCost=r.boughtCost+gross(e) end
    else
      local remaining, cost = q, 0
      while not e.quantityUnknown and remaining > 0 and queue.first <= queue.last do
        local lot = queue[queue.first]
        local take = math.min(remaining, lot.quantity)
        remaining, lot.quantity, cost = remaining-take, lot.quantity-take, cost+take*lot.unit
        if lot.quantity == 0 then queue[queue.first]=nil; queue.first=queue.first+1 end
      end
      if r then
        r.soldQty=r.soldQty+q
        r.soldGross=r.soldGross+gross(e)
        r.soldNet=r.soldNet+net(e)
        r.matchedQty=r.matchedQty+q-remaining
        r.unmatchedQty=r.unmatchedQty+remaining
        r.matchedCost=r.matchedCost+cost
      end
    end
    if r then r.last = math.max(r.last or 0,t) end
  end
  for _, kind in ipairs({"expired", "cancelled"}) do
    for _, e in ipairs(ledger[kind]) do
      if e.i and by[e.i] and (not sinceTime or (e.t or 0) >= sinceTime) then by[e.i][kind]=by[e.i][kind]+(e.q or 1) end
    end
  end
  local out = {}
  for _, r in pairs(by) do
    r.avgBuy = r.boughtQty > 0 and math.floor(r.boughtCost / r.boughtQty + 0.5) or nil
    r.avgSell = r.soldQty > 0 and math.floor(r.soldGross / r.soldQty + 0.5) or nil
    r.unitCost = r.matchedQty > 0 and r.matchedCost / r.matchedQty or nil
    r.matchedCost = math.floor(r.matchedCost + 0.5)
    r.profit = r.soldQty > 0 and r.unmatchedQty == 0 and r.soldNet-r.matchedCost or nil
    r.stock = ns.holdings and ns.holdings(r.id) or 0
    out[#out+1] = r
  end
  table.sort(out, function(a,b)
    if (a.profit ~= nil) ~= (b.profit ~= nil) then return a.profit ~= nil end
    if a.profit ~= b.profit then return a.profit > b.profit end
    return a.id < b.id
  end)
  return out
end

function ns.ledgerTotals(sinceTime)
  local totals = { sales=0, buys=0, salesCount=0, buysCount=0 }
  for _, s in ipairs(ns.db().ledger.sales) do
    if not sinceTime or (s.t or 0) >= sinceTime then
      totals.sales=totals.sales+net(s)
      totals.salesCount=totals.salesCount+1
    end
  end
  for _, b in ipairs(ns.db().ledger.buys) do
    if not sinceTime or (b.t or 0) >= sinceTime then
      totals.buys=totals.buys+gross(b)
      totals.buysCount=totals.buysCount+1
    end
  end
  totals.cashFlow=totals.sales-totals.buys
  totals.profit=totals.cashFlow -- Compatibility for existing consumers.
  return totals
end

-- Mail -------------------------------------------------------------------------

local function subjectMatches(subject, format)
  if type(subject) ~= "string" or type(format) ~= "string" or format == "" then return false end
  local first, last = format:find("%%[%d%$]*s")
  if not first then return subject == format end
  local prefix, suffix = format:sub(1, first-1), format:sub(last+1)
  return #subject >= #prefix+#suffix and subject:sub(1,#prefix)==prefix
    and (suffix=="" or subject:sub(-#suffix)==suffix)
end
ns.subjectMatches = subjectMatches

local function plainNumber(value)
  if not ns.secret(value) and type(value)=="number" and value>=0 and value<math.huge then return value end
end
local function readMail(index)
  if not GetInboxHeaderInfo then return end
  local _, _, sender, subject, money, cod, _, _, _, returned, _, canReply, isGM = GetInboxHeaderInfo(index)
  if ns.secret(subject) or ns.secret(sender) or ns.secret(cod) or ns.secret(isGM)
    or type(subject)~="string" then return end
  local mail = { money=plainNumber(money) or 0, blocked=(plainNumber(cod) or 0)>0 or isGM==true, items={} }
  mail.key = tostring(sender) .. "\n" .. subject
  -- Written by a player (the game lets you reply to it) and not your own mail coming back: Open all may ask first.
  mail.sender = type(sender)=="string" and sender or nil
  mail.player = not ns.secret(canReply) and canReply==true and (ns.secret(returned) or returned~=true)
  if mail.money>0 and GetInboxInvoiceInfo then
    local kind, name, buyer, bid, buyout, deposit, fee, _, _, _, quantity = GetInboxInvoiceInfo(index)
    if not ns.secret(kind) and kind=="seller" and not ns.secret(name) and type(name)=="string" then
      mail.sale={ name=name, buyer=not ns.secret(buyer) and buyer or nil, bid=plainNumber(bid),
        buyout=plainNumber(buyout), deposit=plainNumber(deposit), fee=plainNumber(fee),
        quantity=plainNumber(quantity) }
    end
  end
  if GetInboxItem then
    for slot=1,(ATTACHMENTS_MAX_RECEIVE or 16) do
      local _, id, _, quantity = GetInboxItem(index,slot)
      if plainNumber(id) and id>0 then mail.items[slot]={id=id, quantity=plainNumber(quantity) or 1} end
    end
  end
  mail.expired=subjectMatches(subject,AUCTION_EXPIRED_MAIL_SUBJECT)
  return mail
end

local mailbox, opening, pending = {}, nil, nil
local function scanMailbox()
  local snapshot = {}
  for i=1,(GetInboxNumItems and GetInboxNumItems() or 0) do snapshot[i]=readMail(i) end
  return snapshot
end

local function remaining(snapshot, key, id)
  local count=0
  for _, mail in pairs(snapshot) do
    if mail.key==key then
      if id then
        for _, item in pairs(mail.items) do if item.id==id then count=count+item.quantity end end
      else count=count+mail.money end
    end
  end
  return count
end

local function freeBagSlots()
  local reader=C_Container and C_Container.GetContainerNumFreeSlots or GetContainerNumFreeSlots
  if not reader then return nil end
  local free=0
  for _, bag in ipairs(ns.bagIDs("bags")) do free=free+(reader(bag) or 0) end
  return free
end
ns.freeBagSlots = freeBagSlots

local function finish(reason)
  opening=nil
  ns.char().mailAt = ns.now()
  local summary=ns.mailSummary
  ns.mailSummary=nil
  if summary then
    ns.tell(string.format(L("Mail collected: %s from %d sales, %d items, %d expired."),
      ns.ownMoney(summary.money),summary.sales,summary.items,summary.expired) .. (reason and (" " .. reason) or ""))
    -- The summary card (Window.lua) with the real profit of the sales just collected, and a sound.
    if summary.sales>0 and summary.since and ns.flipTotals then
      local ok,totals=pcall(ns.flipTotals,summary.since,ns.charKey())
      if ok and type(totals)=="table" then summary.profit,summary.cost=totals.profit,totals.cost end
    end
    summary.left=GetInboxNumItems and GetInboxNumItems() or 0
    summary.reason=reason
    if summary.money>0 or summary.items>0 then
      if ns.showMailSummary then ns.showMailSummary(summary) end
      if ns.playSaleSound then ns.playSaleSound() end
    end
  end
  if ns.refreshMail then ns.refreshMail() end
end

local function confirmMail(action, snapshot)
  local summary=ns.mailSummary
  local mail=action.mail
  if action.money then
    local paid=action.money-remaining(snapshot,mail.key)
    if paid < mail.money then return false end
    local invoice=mail.sale
    if invoice then
      local q=invoice.quantity
      -- If the client omits count, preserve the receipt with unknown quantity.
      local knownQuantity=q and q>=1 and q%1==0
      q=knownQuantity and q or 1
      local total=(invoice.deposit and invoice.fee) and (mail.money-invoice.deposit+invoice.fee) or invoice.bid or invoice.buyout
      local saleNet=invoice.deposit and math.max(0,mail.money-invoice.deposit) or nil
      if total and total>0 then
        local sale=add("sales",{ i=ns.idFromName(invoice.name), n=invoice.name, q=q,
          p=math.floor(total/q+0.5), gross=total, net=saleNet, deposit=invoice.deposit, fee=invoice.fee,
          quantityUnknown=not knownQuantity or nil, received=mail.money,
          o=invoice.buyer, c=ns.charKey(), t=ns.now(), s="Auction" })
        if summary and sale then summary.sales=summary.sales+1 end
      end
    end
    if summary then summary.money=summary.money+mail.money end
    action.money=nil
  end
  for id,item in pairs(action.items) do
    if item.before-remaining(snapshot,mail.key,id)>=item.quantity then
      if mail.expired then
        ns.recordExpired(id,item.quantity)
        if summary then summary.expired=summary.expired+1 end
      end
      if summary then summary.items=summary.items+item.attachments end
      action.items[id]=nil
    end
  end
  return next(action.items)==nil
end

local function reconcile()
  mailbox=scanMailbox()
  if pending and confirmMail(pending,mailbox) then
    pending=nil
    if opening then opening.failed=0; ns.after(0.3,ns.openStep) end
  end
end

local function beginMail(index, takeMoney, slot)
  if pending then return false end
  local mail=mailbox[index]
  if not mail or mail.blocked then return false end
  local action={mail=mail, items={}}
  if takeMoney and mail.money>0 then action.money=remaining(mailbox,mail.key) end
  if slot then
    for i,item in pairs(mail.items) do
      if i==slot or slot=="all" then
        local n=action.items[item.id]
        if not n then n={before=remaining(mailbox,mail.key,item.id),quantity=0,attachments=0}; action.items[item.id]=n end
        n.quantity=n.quantity+item.quantity
        n.attachments=n.attachments+1
      end
    end
  end
  if not action.money and next(action.items)==nil then return false end
  pending=action
  ns.after(3,function()
    if pending~=action then return end
    reconcile()
    if pending==action then
      pending=nil
      -- One mail that cannot be taken (a unique item you already have) does not hold back the others. Three in a
      -- row and the mailbox itself is not answering.
      if opening then
        opening.skip[mail.key], opening.failed = true, opening.failed+1
        opening.reason=L("A mail action could not be confirmed. Try again.")
        if opening.failed>=3 then finish(opening.reason) else ns.openStep() end
      end
    end
  end)
  return true
end

-- Hand looting uses the last inbox snapshot as hooks run after the API call.
if hooksecurefunc then
  if TakeInboxMoney then hooksecurefunc("TakeInboxMoney",function(i) beginMail(i,true) end) end
  if AutoLootMailItem then hooksecurefunc("AutoLootMailItem",function(i) beginMail(i,true,"all") end) end
  if TakeInboxItem then hooksecurefunc("TakeInboxItem",function(i,j) beginMail(i,false,j) end) end
end

-- Gold from someone you don't know (F8): Open all leaves that mail closed, collects the rest, then asks. Blizzard can put
-- a hold on an account that received gold it thinks was bought, and some players send it on purpose. It only asks:
-- nothing is blocked, and mail you open yourself is never touched. Off with the switch in Settings.
local function strangerGold(mail)
  if not (mail.player and mail.money>0) or not ns.switchOn("mailAskGold",true) then return false end
  local who=mail.sender or ""
  if opening.allowed[who] then return false end
  if opening.known[who]==nil then opening.known[who]=ns.senderIs(mail.sender)~=nil end
  return not opening.known[who]
end

-- Who still waits for your answer: { { sender ("" when the game gives no name), money, mails } }.
local function strangers()
  local out, by = {}, {}
  for i=1,(GetInboxNumItems and GetInboxNumItems() or 0) do
    local mail=mailbox[i]
    local who=mail and mail.sender or ""
    if mail and not mail.blocked and opening.allowed[who]==nil and strangerGold(mail) then
      if not by[who] then by[who]={sender=who, money=0, mails=0}; out[#out+1]=by[who] end
      by[who].money, by[who].mails = by[who].money+mail.money, by[who].mails+1
    end
  end
  return out
end

-- allowed: your answers so far, by sender: true takes that gold, false leaves it without asking again this time.
function ns.openAll(allowed)
  if opening or pending then return end
  if ns.hideMailQuestion then ns.hideMailQuestion() end
  mailbox=scanMailbox()
  opening={skip={},failed=0,allowed=type(allowed)=="table" and allowed or {},known={}}
  ns.mailSummary={money=0,sales=0,expired=0,items=0,since=ns.now()}
  ns.openStep()
  if ns.refreshMail then ns.refreshMail() end
end

function ns.openStep()
  if not opening or pending then return end
  for i=(GetInboxNumItems and GetInboxNumItems() or 0),1,-1 do
    local mail=mailbox[i]
    if mail and not mail.blocked and not opening.skip[mail.key] and not strangerGold(mail) then
      if mail.money>0 and TakeInboxMoney and beginMail(i,true) then
        TakeInboxMoney(i)
        return
      end
      local slot=next(mail.items)
      if slot and TakeInboxItem then
        -- Full bags leave the items; the gold of the other mails still comes.
        if freeBagSlots()==0 then opening.reason=L("Your bags are full.")
        elseif beginMail(i,false,slot) then
          TakeInboxItem(i,slot)
          return
        end
      end
    end
  end
  local ask=strangers()
  finish(opening.reason)
  if #ask>0 and ns.askMailGold then ns.askMailGold(ask) end
end

function ns.isOpeningMail() return opening~=nil end
function ns.stopMail() if opening then finish() end end
ns.on("MAIL_SHOW",reconcile)
ns.on("MAIL_INBOX_UPDATE",reconcile)
ns.on("MAIL_CLOSED",function()
  if opening then finish() end
  if ns.hideMailQuestion then ns.hideMailQuestion() end
  mailbox,pending={},nil
end)

-- A merchant call is a request. Confirm its actual bag and copper deltas before
-- recording a buy so rejected and partially fulfilled requests cannot create phantom lots.
local merchant, merchantBuy
local function bagCount(id)
  local read=C_Item and C_Item.GetItemCount or GetItemCount
  return read and plainNumber(read(id,false,false,false,false)) or nil
end
local function merchantBalance()
  return GetMoney and plainNumber(GetMoney()) or nil
end
local function merchantSnapshot()
  if not (GetMerchantNumItems and GetMerchantItemLink) then return end
  local counts={}
  for index=1,GetMerchantNumItems() do
    local id=ns.itemID(GetMerchantItemLink(index))
    if id and counts[id]==nil then counts[id]=bagCount(id) end
  end
  merchant={counts=counts,balance=merchantBalance()}
end
local function confirmMerchantBuy()
  local buy=merchantBuy
  if not buy then return end
  local count,balance=bagCount(buy.id),merchantBalance()
  if not count or not balance then return end
  local acquired,paid=count-buy.quantity,buy.balance-balance
  if acquired<=0 or paid<=0 or paid*buy.batch~=acquired*buy.price then return end
  merchantBuy=nil
  ns.recordBuy(buy.id,acquired,math.floor(paid/acquired+0.5),L("Merchant"),"Vendor",nil,paid)
  if merchant then
    merchant.counts[buy.id],merchant.balance=count,balance
  end
end
ns.on("MERCHANT_SHOW",merchantSnapshot)
ns.on("MERCHANT_CLOSED",function() merchant=nil end)
ns.on("PLAYER_MONEY",function()
  if merchantBuy then confirmMerchantBuy()
  elseif merchant then merchant.balance=merchantBalance() end
end)
ns.on("BAG_UPDATE_DELAYED",function()
  if merchantBuy then confirmMerchantBuy()
  elseif merchant then
    for id in pairs(merchant.counts) do merchant.counts[id]=bagCount(id) end
  end
end)
if hooksecurefunc and BuyMerchantItem then
  hooksecurefunc("BuyMerchantItem",function(index)
    if merchantBuy then confirmMerchantBuy() end
    if not merchant or merchantBuy or not GetMerchantItemLink then return end
    local _, price, batch=ns.merchantItem(index)
    local id=ns.itemID(GetMerchantItemLink(index))
    local count=id and merchant.counts[id]
    if not count or not merchant.balance or not plainNumber(price) or price<=0
      or not plainNumber(batch) or batch<=0 then return end
    local buy={id=id,quantity=count,balance=merchant.balance,price=price,batch=batch}
    merchantBuy=buy
    confirmMerchantBuy()
    ns.after(2,function()
      if merchantBuy~=buy then return end
      confirmMerchantBuy()
      if merchantBuy==buy then
        merchantBuy=nil
        if merchant then merchantSnapshot() end
      end
    end)
  end)
end
