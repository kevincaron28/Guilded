-- Auction: searching the house, the four scans (post, cancel, buy, vendor), the full scan,
-- and recording what was bought, posted and cancelled. Posting, buying and cancelling each
-- need a click: the window's big button calls ns.nextAction() from that click.
local _, ns = ...
local L = ns.L
local AH = C_AuctionHouse

local SEARCH_TIMEOUT = 6
local FULL_SCAN_COOLDOWN = 15 * 60
local FRESH = 20 * 60

ns.ahOpen = false
ns.auctionIndex = {} -- auctionID -> { id, qty, price }

local function sorts()
  local E = Enum and Enum.AuctionHouseSortOrder
  return { { sortOrder = E and E.Price or 0, reverseSort = false } }
end

-- The variant of a piece of gear (random suffix or bonus ids), so "of the Bear" is not priced
-- against "of the Monkey". Plain items have only their id.
function ns.variant(link)
  if type(link) ~= "string" or ns.secret(link) then return nil end
  local body = link:match("item:([%-%d:]+)")
  if not body then return nil end
  local f = {}
  for part in (body .. ":"):gmatch("([^:]*):") do f[#f + 1] = part end
  local parts = { f[1], f[8] or "" }
  local nBonus = tonumber(f[14] or "")
  if nBonus and nBonus > 0 then
    local bonus = {}
    for i = 1, nBonus do bonus[#bonus + 1] = f[14 + i] or "" end
    table.sort(bonus)
    parts[#parts + 1] = table.concat(bonus, ".")
  end
  return table.concat(parts, ":")
end

function ns.isCommodity(id)
  if AH and AH.GetItemCommodityStatus and Enum and Enum.ItemCommodityStatus then
    local ok, status = pcall(AH.GetItemCommodityStatus, id)
    if ok and status == Enum.ItemCommodityStatus.Commodity then return true end
    if ok and status == Enum.ItemCommodityStatus.Item then return false end
  end
  local _, _, _, stack = ns.itemInfo(id)
  return (stack or 1) > 1
end

-- Search queue ------------------------------------------------------------------

local queue, pending = {}, nil

local function readCommodity(id)
  local rows = {}
  for i = 1, AH.GetNumCommoditySearchResults(id) or 0 do
    local r = AH.GetCommoditySearchResultInfo(id, i)
    if type(r) == "table" and r.unitPrice then
      local own = r.numOwnerItems or 0
      if own > 0 then rows[#rows + 1] = { price = r.unitPrice, qty = own, auctionID = r.auctionID, mine = true } end
      if (r.quantity or 0) - own > 0 then rows[#rows + 1] = { price = r.unitPrice, qty = r.quantity - own, auctionID = r.auctionID, mine = false } end
      ns.auctionIndex[r.auctionID] = { id = id, qty = r.quantity, price = r.unitPrice }
    end
  end
  return rows
end

local function readItems(itemKey, rows)
  for i = 1, AH.GetNumItemSearchResults(itemKey) or 0 do
    local r = AH.GetItemSearchResultInfo(itemKey, i)
    if type(r) == "table" and r.buyoutAmount and r.buyoutAmount > 0 then
      -- On WoW Forever an item that does not stack (gear, recipes) reports how many such listings
      -- there are as its quantity, while one buy gets one item for the whole buyout (seen in game:
      -- "x37" for 29s 98c bought one recipe for 29s 98c). Only a stacking item's buyout is shared.
      local _, _, _, stack = ns.itemInfo(itemKey.itemID)
      local qty = ((stack or 1) > 1) and (r.quantity or 1) or 1
      rows[#rows + 1] = { price = math.floor(r.buyoutAmount / qty + 0.5), total = r.buyoutAmount, qty = qty, auctionID = r.auctionID, mine = r.containsOwnerItem and true or false, link = r.itemLink, variant = ns.variant(r.itemLink) }
      ns.auctionIndex[r.auctionID] = { id = itemKey.itemID, qty = qty, price = r.buyoutAmount }
    end
  end
  return rows
end

local function finishSearch(rows)
  local p = pending
  pending = nil
  if p and p.callback then
    local ok, err = pcall(p.callback, rows, p.id)
    if not ok then ns.debug("search", err) end
  end
end

local function send(p)
  p.sentAt = GetTime and GetTime() or 0
  if p.commodity then
    AH.SendSearchQuery(AH.MakeItemKey(p.id), sorts(), true)
  elseif p.keys then
    -- Second step for gear: one search per variant the browse found.
    p.keyIndex = (p.keyIndex or 0) + 1
    AH.SendSearchQuery(p.keys[p.keyIndex], sorts(), true)
  else
    local name = ns.itemInfo(p.id)
    if not name then finishSearch(nil); return end
    p.browsing = true
    AH.SendBrowseQuery({ searchString = name, sorts = sorts(), filters = {}, itemClassFilters = {} })
  end
end

function ns.search(id, callback)
  queue[#queue + 1] = { id = id, callback = callback }
end
function ns.clearSearches() queue = {}; pending = nil end
function ns.searching() return pending ~= nil or #queue > 0 end

local function throttleReady()
  if AH and AH.IsThrottledMessageSystemReady then
    local ok, ready = pcall(AH.IsThrottledMessageSystemReady)
    return not ok or ready
  end
  return true
end

local function pump()
  if not ns.ahOpen or not AH then return end
  local nowT = GetTime and GetTime() or 0
  if pending then
    if nowT - (pending.sentAt or nowT) > SEARCH_TIMEOUT then
      if not pending.retried then
        pending.retried = true
        pending.browsing, pending.keys, pending.keyIndex, pending.rows = nil, nil, nil, nil
        if throttleReady() then send(pending) end
      else
        ns.debug("search timed out", pending.id)
        finishSearch(nil)
      end
    end
    return
  end
  if #queue == 0 or not throttleReady() then return end
  pending = table.remove(queue, 1)
  pending.commodity = ns.isCommodity(pending.id)
  local ok, err = pcall(send, pending)
  if not ok then ns.debug("search send", err); finishSearch(nil) end
end
ns.pumpSearches = pump

ns.on("COMMODITY_SEARCH_RESULTS_UPDATED", function(id)
  if pending and pending.commodity and pending.id == id then finishSearch(readCommodity(id)) end
end)
ns.on("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED", function()
  if not (pending and pending.browsing) then return end
  pending.browsing = false
  local keys = {}
  for _, r in ipairs(AH.GetBrowseResults() or {}) do
    if r.itemKey and r.itemKey.itemID == pending.id then keys[#keys + 1] = r.itemKey end
  end
  if #keys == 0 then finishSearch({}); return end
  pending.keys, pending.rows = keys, {}
  local ok, err = pcall(send, pending)
  if not ok then ns.debug("search send", err); finishSearch(pending.rows) end
end)
ns.on("ITEM_SEARCH_RESULTS_UPDATED", function(itemKey)
  if not (pending and pending.keys and itemKey and itemKey.itemID == pending.id) then return end
  readItems(itemKey, pending.rows)
  if pending.keyIndex < #pending.keys then
    local ok = pcall(send, pending)
    if not ok then finishSearch(pending.rows) end
  else
    finishSearch(pending.rows)
  end
end)

-- Scans -------------------------------------------------------------------------

-- ns.scan holds the current scan: kind, rows (what the window lists), counts and the row
-- the big button acts on next. Row states: "todo", "busy", "confirm", "done", "skip", "failed".
ns.scan = nil

local function changed() if ns.refresh then ns.refresh("scan") end end

local function newScan(kind)
  ns.clearSearches()
  ns.scan = { kind = kind, rows = {}, total = 0, searched = 0, started = ns.now() }
  changed()
  return ns.scan
end

local function searchAll(scan, ids, onResult)
  scan.total = #ids
  if #ids == 0 then scan.finished = true; changed(); return end
  for _, id in ipairs(ids) do
    ns.search(id, function(rows)
      if ns.scan ~= scan then return end
      scan.searched = scan.searched + 1
      if rows then ns.recordSearch(id, rows) end
      onResult(id, rows)
      if scan.searched >= scan.total then scan.finished = true end
      changed()
    end)
  end
  changed()
end

local function lowestOther(rows, variant)
  local low
  for _, r in ipairs(rows or {}) do
    if not r.mine and (not variant or not r.variant or r.variant == variant) and (not low or r.price < low) then low = r.price end
  end
  return low
end
ns.lowestOther = lowestOther

local function ownedCounts()
  local units, listings = {}, {}
  for _, a in ipairs(ns.ownedAuctions or {}) do
    units[a.id] = (units[a.id] or 0) + (a.qty or 1)
    listings[a.id] = (listings[a.id] or 0) + 1
  end
  return units, listings
end

local function sortRows(scan)
  local order = { todo = 1, confirm = 1, busy = 1, failed = 2, done = 3, skip = 4 }
  table.sort(scan.rows, function(a, b)
    local oa, ob = order[a.state] or 5, order[b.state] or 5
    if oa ~= ob then return oa < ob end
    if (a.profit or 0) ~= (b.profit or 0) then return (a.profit or 0) > (b.profit or 0) end
    return (a.name or "") < (b.name or "")
  end)
end

-- Post scan: every grouped item in the bags, at the price its rule gives.
function ns.planPost(id, rows, bag, commodity)
  local rule, ruleName = ns.ruleOf(id)
  local p = ns.rulePrices(id, rule)
  local out = {}
  local name = ns.itemName(id)
  local units, listings = ownedCounts()
  if not rows then
    out[1] = { kind = "post", id = id, name = name, state = "skip", reason = "nosearch", qty = bag.qty }
    return out
  end
  if commodity then
    local price, reason = ns.postPrice(p, lowestOther(rows), rule)
    local room = (rule and rule.cap or 0) - (units[id] or 0)
    local qty = math.min(bag.qty, room)
    if price and qty > 0 then
      out[1] = { kind = "post", id = id, name = name, state = "todo", reason = reason, qty = qty, price = price, commodity = true, duration = rule.duration, rule = ruleName, floor = p.floor }
    else
      out[1] = { kind = "post", id = id, name = name, state = "skip", reason = price and "cap" or reason, qty = bag.qty, floor = p and p.floor, lowest = lowestOther(rows) }
    end
  else
    local room = (rule and rule.cap or 0) - (listings[id] or 0)
    for _, slot in ipairs(bag.slots) do
      local variant = ns.variant(slot.link)
      local price, reason = ns.postPrice(p, lowestOther(rows, variant), rule)
      if price and room > 0 then
        room = room - 1
        out[#out + 1] = { kind = "post", id = id, name = name, state = "todo", reason = reason, qty = 1, price = price, commodity = false, bag = slot.bag, slot = slot.slot, link = slot.link, duration = rule.duration, rule = ruleName, floor = p.floor }
      else
        out[#out + 1] = { kind = "post", id = id, name = name, state = "skip", reason = price and "cap" or reason, qty = 1, link = slot.link, floor = p and p.floor, lowest = lowestOther(rows, variant) }
      end
    end
  end
  return out
end

function ns.startPost()
  local scan = newScan("post")
  local items = ns.bagItems(function(id) return ns.groupOf(id) ~= nil and (not ns.mayPost or ns.mayPost(id)) end)
  local ids = {}
  for id in pairs(items) do ids[#ids + 1] = id end
  table.sort(ids)
  ns.queryOwned(function()
    searchAll(scan, ids, function(id, rows)
      local commodity = ns.isCommodity(id)
      for _, row in ipairs(ns.planPost(id, rows, items[id], commodity)) do scan.rows[#scan.rows + 1] = row end
      sortRows(scan)
    end)
  end)
end

-- Cancel scan: own auctions someone listed cheaper (or newer at the same price, since the
-- newest sells first), when reposting stays above the floor; and auctions that can go
-- up by at least the rule's repost gain.
function ns.planCancel(a, rows)
  local rule, ruleName = ns.ruleOf(a.id)
  local p = ns.rulePrices(a.id, rule)
  local variant = ns.variant(a.link)
  local row = { kind = "cancel", id = a.id, name = ns.itemName(a.id), auctionID = a.auctionID, qty = a.qty, price = a.price, link = a.link, rule = ruleName, state = "skip" }
  if not rows then row.reason = "nosearch"; return row end
  if not p then row.reason = "noprice"; return row end
  local low = lowestOther(rows, variant)
  local newer = false
  for _, r in ipairs(rows) do
    if not r.mine and r.price == a.price and (r.auctionID or 0) > (a.auctionID or 0) and (not variant or not r.variant or r.variant == variant) then newer = true end
  end
  row.lowest, row.floor = low, p.floor
  if low and (low < (a.price or 0) or newer) then
    if low < p.floor then row.reason = "belowfloor"
    else row.state, row.reason, row.newPrice = "todo", (low < a.price) and "undercut" or "newer", low end
  else
    local target = ns.postPrice(p, low, rule)
    if target and rule.repostGain > 0 and target - (a.price or 0) >= rule.repostGain then
      row.state, row.reason, row.newPrice = "todo", "raise", target
    else
      row.reason = "ok"
    end
  end
  return row
end

function ns.startCancel()
  local scan = newScan("cancel")
  ns.queryOwned(function(list)
    local byID, ids = {}, {}
    for _, a in ipairs(list) do
      if ns.groupOf(a.id) then
        if not byID[a.id] then byID[a.id] = {}; ids[#ids + 1] = a.id end
        table.insert(byID[a.id], a)
      end
    end
    searchAll(scan, ids, function(id, rows)
      for _, a in ipairs(byID[id]) do scan.rows[#scan.rows + 1] = ns.planCancel(a, rows) end
      sortRows(scan)
    end)
  end)
end

-- Buy scan: grouped items listed under the rule's buy price. With a fresh full scan, only the
-- items it saw that cheap are searched.
function ns.planBuy(id, rows, maxPrice, profitOf)
  local out = {}
  if not rows or not maxPrice or maxPrice <= 0 then return out end
  local name = ns.itemName(id)
  if ns.isCommodity(id) then
    local qty, cost, top = 0, 0, 0
    for _, r in ipairs(rows) do
      if not r.mine and r.price <= maxPrice then qty, cost, top = qty + r.qty, cost + r.qty * r.price, math.max(top, r.price) end
    end
    if qty > 0 then
      local avg = math.floor(cost / qty + 0.5)
      out[1] = { kind = "buy", id = id, name = name, state = "todo", qty = qty, price = avg, top = top, total = cost, commodity = true, profit = profitOf(avg) * qty, maxPrice = maxPrice }
    end
  else
    for _, r in ipairs(rows) do
      if not r.mine and r.price <= maxPrice then
        out[#out + 1] = { kind = "buy", id = id, name = name, state = "todo", qty = r.qty, price = r.price, total = r.total, auctionID = r.auctionID, link = r.link, commodity = false, profit = profitOf(r.price) * r.qty, maxPrice = maxPrice }
      end
    end
  end
  return out
end

local function freshFullScan()
  local last = ns.house().lastFullScan
  return last and ns.now() - last < FRESH
end

function ns.startBuy()
  local scan = newScan("buy")
  local ids = {}
  local fresh = freshFullScan()
  for key in pairs(ns.db().items) do
    local id = ns.itemID(key)
    local p = ns.rulePrices(id, (ns.ruleOf(id)))
    local min = ns.minBuyout(id)
    if p and p.buy > 0 and (not ns.mayBuy or ns.mayBuy(id)) and (not fresh or (min and min <= p.buy)) then ids[#ids + 1] = id end
  end
  table.sort(ids)
  scan.fromFullScan = fresh
  searchAll(scan, ids, function(id, rows)
    local p = ns.rulePrices(id, (ns.ruleOf(id)))
    if not p then return end
    local resell = p.market or p.normal
    -- What this item's past flips taught: never buy an "avoid", and hold no more than you sell.
    local ok, why, room = true, nil, nil
    if ns.lessonAllowsBuy then ok, why, room = ns.lessonAllowsBuy(id) end
    for _, row in ipairs(ns.planBuy(id, rows, p.buy, function(price) return math.floor((resell or 0) * ns.CUT - price + 0.5) end)) do
      if not ok then
        row.state, row.reason = "skip", why
      elseif room then
        if room <= 0 then row.state, row.reason = "skip", "enough"
        elseif row.commodity and row.qty > room then
          row.profit = row.profit and math.floor(row.profit * room / row.qty + 0.5)
          row.total = row.total and math.floor(row.total * room / row.qty + 0.5)
          row.qty, row.reason = room, "lessoncap"
        end
        room = room - row.qty
      end
      scan.rows[#scan.rows + 1] = row
    end
    sortRows(scan)
  end)
end

-- Vendor scan: anything listed below what a merchant pays. Needs a full scan from the last 20 minutes.
function ns.startVendor()
  if not freshFullScan() then
    ns.startFullScan(function() ns.startVendor() end)
    return
  end
  -- After a /reload the deals of this session's full scan are gone: rebuild them from the saved lowest prices.
  if not ns.vendorDeals then
    ns.vendorDeals = {}
    for id, e in pairs(ns.house().prices) do
      local sell = ns.vendorSell(id)
      if type(e) == "table" and e.min and sell > 0 and e.min < sell then ns.vendorDeals[id] = e.min end
    end
  end
  local scan = newScan("vendor")
  local ids = {}
  for id in pairs(ns.vendorDeals) do ids[#ids + 1] = id end
  table.sort(ids)
  searchAll(scan, ids, function(id, rows)
    local sell = ns.vendorSell(id)
    if sell <= 0 then return end
    for _, row in ipairs(ns.planBuy(id, rows, sell - 1, function(price) return sell - price end)) do
      row.kind = "vendor"
      scan.rows[#scan.rows + 1] = row
    end
    sortRows(scan)
  end)
end

function ns.stopScan()
  ns.clearSearches()
  if ns.scan then ns.scan.finished = true; ns.scan.stopped = true end
  changed()
end

-- Owned auctions -----------------------------------------------------------------

local ownedWaiters = {}
function ns.queryOwned(callback)
  if not AH or not AH.QueryOwnedAuctions then callback(ns.ownedAuctions or {}); return end
  ownedWaiters[#ownedWaiters + 1] = callback
  if #ownedWaiters == 1 then
    pcall(AH.QueryOwnedAuctions, {})
    ns.after(5, function()
      -- No answer: carry on with what is known.
      if #ownedWaiters > 0 then
        local waiting = ownedWaiters; ownedWaiters = {}
        for _, fn in ipairs(waiting) do fn(ns.ownedAuctions or {}) end
      end
    end)
  end
end
ns.on("OWNED_AUCTIONS_UPDATED", function()
  local list = ns.readOwnedAuctions()
  local waiting = ownedWaiters
  ownedWaiters = {}
  for _, fn in ipairs(waiting) do fn(list) end
end)

-- The big button -------------------------------------------------------------------

local function current()
  local scan = ns.scan
  if not scan then return nil end
  for _, row in ipairs(scan.rows) do
    if row.state == "busy" or row.state == "confirm" then return row end
  end
  local picked = scan.picked
  if picked and picked.state == "todo" then return picked end
  for _, row in ipairs(scan.rows) do
    if row.state == "todo" then return row end
  end
  return nil
end
ns.currentRow = current

-- A click on a row makes it the next one the big button does (a kept row comes back).
function ns.pickRow(row)
  local scan = ns.scan
  if not scan or not row then return end
  for _, r in ipairs(scan.rows) do
    if r.state == "busy" or r.state == "confirm" then return end
  end
  -- A row you skipped, or one a lesson held back (you decide), comes back on a click.
  if row.state == "skip" and (row.reason == "skipped" or row.reason == "avoid" or row.reason == "enough") then row.state, row.reason = "todo", nil end
  if row.state ~= "todo" then return end
  scan.picked = row
  changed()
end

-- One chat line when the last row of a finished scan is done.
local VERB = { post = "Posted %d auctions worth %s.", cancel = "Cancelled %d auctions.", buy = "Bought %d listings for %s, expected profit %s.", vendor = "Bought %d listings for %s, expected profit %s." }
local function summarize(scan)
  if not scan or not scan.finished or scan.summarized then return end
  local n, value, profit = 0, 0, 0
  for _, r in ipairs(scan.rows) do
    if r.state == "todo" or r.state == "busy" or r.state == "confirm" then return end
    if r.state == "done" then
      n = n + 1
      value = value + (r.total or (r.price or 0) * (r.qty or 1))
      profit = profit + (r.profit or 0)
    end
  end
  if n == 0 then return end
  scan.summarized = true
  ns.tell(string.format(L(VERB[scan.kind] or VERB.buy), n, ns.money(value, true), ns.money(profit, true)))
end

local function done(row, state, reason)
  row.state = state
  if reason then row.reason = reason end
  row.busySince = nil
  if ns.scan then sortRows(ns.scan); summarize(ns.scan) end
  changed()
end

local function findInBags(row)
  if row.bag then
    local id = ns.slotInfo(row.bag, row.slot)
    if id == row.id then return row.bag, row.slot end
  end
  local items = ns.bagItems(function(id) return id == row.id end)
  local f = items[row.id]
  if not f then return nil end
  for _, s in ipairs(f.slots) do
    if not row.link or ns.variant(s.link) == ns.variant(row.link) then return s.bag, s.slot, f.qty end
  end
end

-- Called from the big button's click. Does one thing: posts, cancels or buys the next row.
function ns.nextAction()
  local row = current()
  if not row or not ns.ahOpen or not AH then return end
  if row.state == "busy" then return end
  if row.kind == "post" then
    local bag, slot, have = findInBags(row)
    if not bag then return done(row, "failed", "gone") end
    -- Never below what a merchant pays (after the house's cut).
    if row.price < ns.vendorFloor(row.id) then return done(row, "skip", "belowvendor") end
    local location = ItemLocation and ItemLocation.CreateFromBagAndSlot and ItemLocation:CreateFromBagAndSlot(bag, slot)
    row.state, row.busySince = "busy", GetTime and GetTime() or 0
    local ok
    if row.commodity then
      local qty = math.min(row.qty, have or row.qty)
      row.qty = qty
      ok = pcall(AH.PostCommodity, location, row.duration, qty, row.price)
    else
      ok = pcall(AH.PostItem, location, row.duration, 1, nil, row.price)
    end
    if not ok then return done(row, "failed", "refused") end
    ns.lastPosted = row
  elseif row.kind == "cancel" then
    row.state, row.busySince = "busy", GetTime and GetTime() or 0
    if not pcall(AH.CancelAuction, row.auctionID) then return done(row, "failed", "refused") end
  elseif row.kind == "buy" or row.kind == "vendor" then
    if row.commodity then
      if row.state == "confirm" then
        row.state, row.busySince = "busy", GetTime and GetTime() or 0
        if not pcall(AH.ConfirmCommoditiesPurchase, row.id, row.qty) then return done(row, "failed", "refused") end
      else
        row.state, row.busySince = "busy", GetTime and GetTime() or 0
        row.waitingPrice = true
        if not pcall(AH.StartCommoditiesPurchase, row.id, row.qty) then return done(row, "failed", "refused") end
      end
    else
      row.state, row.busySince = "busy", GetTime and GetTime() or 0
      if not pcall(AH.PlaceBid, row.auctionID, row.total) then return done(row, "failed", "refused") end
    end
  end
  changed()
end

function ns.skipRow()
  local row = current()
  if not row then return end
  if row.state == "confirm" and AH and AH.CancelCommoditiesPurchase then pcall(AH.CancelCommoditiesPurchase) end
  done(row, "skip", "skipped")
end

-- Posts: whoever posts (this window or the game's own Sell frame), the listing and its deposit are
-- recorded once the house creates it. The hook reads the item before the bags update.
local pendingPosts = {}
local function locationSlot(loc)
  if type(loc) ~= "table" then return nil end
  if loc.GetBagAndSlot then
    local ok, bag, slot = pcall(loc.GetBagAndSlot, loc)
    if ok and bag then return bag, slot end
  end
  return loc.bagID or loc.bag, loc.slotIndex or loc.slot
end
local function notePost(loc, duration, qty, unitPrice, commodity)
  local id, link
  if C_Item and C_Item.GetItemID then
    local ok, v = pcall(C_Item.GetItemID, loc)
    if ok and type(v) == "number" and not ns.secret(v) then id = v end
  end
  local bag, slot = locationSlot(loc)
  local known = bag and ns.slotMap[bag .. ":" .. tostring(slot)]
  if not id and known then id = known.id end
  if known and known.id == id then link = known.link end
  if not id then return end
  local deposit
  if AH then
    local ok, v
    if commodity and AH.CalculateCommodityDeposit then ok, v = pcall(AH.CalculateCommodityDeposit, id, duration, qty)
    elseif AH.CalculateItemDeposit then ok, v = pcall(AH.CalculateItemDeposit, loc, duration, qty) end
    if ok and type(v) == "number" and not ns.secret(v) then deposit = v end
  end
  local nowT = GetTime and GetTime() or 0
  while pendingPosts[1] and nowT - pendingPosts[1].at > 30 do table.remove(pendingPosts, 1) end
  pendingPosts[#pendingPosts + 1] = { id = id, qty = qty or 1, price = unitPrice, duration = duration, deposit = deposit, at = nowT }
end
if hooksecurefunc and AH then
  pcall(hooksecurefunc, AH, "PostCommodity", function(loc, duration, qty, unitPrice) notePost(loc, duration, qty, unitPrice, true) end)
  pcall(hooksecurefunc, AH, "PostItem", function(loc, duration, qty, bid, buyout) notePost(loc, duration, qty, buyout or bid, false) end)
end

-- A refused post: the oldest waiting one is dropped so the next listing is not given its details.
ns.on("AUCTION_HOUSE_SHOW_ERROR", function() table.remove(pendingPosts, 1) end)

ns.on("AUCTION_HOUSE_AUCTION_CREATED", function()
  local p = table.remove(pendingPosts, 1)
  if p and ns.recordPost then ns.recordPost(p.id, p.qty, p.price or 0, p.duration, p.deposit) end
  local row = current()
  if row and row.kind == "post" and row.state == "busy" then done(row, "done") end
end)

ns.on("AUCTION_CANCELED", function(auctionID)
  local info
  for _, a in ipairs(ns.ownedAuctions or {}) do if a.auctionID == auctionID then info = a end end
  if info then ns.recordCancelled(info.id, info.qty) end
  local row = current()
  if row and row.kind == "cancel" and row.state == "busy" and (not auctionID or row.auctionID == auctionID) then done(row, "done") end
end)

-- Buying: whoever starts it (this window or the game's own), the buy is recorded once it succeeds.
local purchase = nil
if hooksecurefunc and AH then
  pcall(hooksecurefunc, AH, "StartCommoditiesPurchase", function(id, qty) purchase = { id = id, qty = qty } end)
  pcall(hooksecurefunc, AH, "ConfirmCommoditiesPurchase", function(id, qty)
    purchase = purchase and purchase.id == id and purchase or { id = id }
    purchase.qty, purchase.confirmed = qty, true
  end)
  pcall(hooksecurefunc, AH, "PlaceBid", function(auctionID, amount) ns.pendingBid = { auctionID = auctionID, amount = amount } end)
end

ns.on("COMMODITY_PRICE_UPDATED", function(unitPrice, totalPrice)
  if purchase then purchase.unit, purchase.total = unitPrice, totalPrice end
  local row = current()
  if row and row.commodity and row.waitingPrice then
    row.waitingPrice = nil
    row.confirmUnit, row.confirmTotal = unitPrice, totalPrice
    -- The price can move between the search and the purchase; above the buy limit, stop.
    if unitPrice and row.maxPrice and unitPrice > row.maxPrice then
      if AH.CancelCommoditiesPurchase then pcall(AH.CancelCommoditiesPurchase) end
      return done(row, "skip", "pricemoved")
    end
    row.state = "confirm"
    changed()
  end
end)

ns.on("COMMODITY_PURCHASE_SUCCEEDED", function()
  if purchase and purchase.qty and purchase.qty > 0 then
    local total = purchase.total or 0
    ns.recordBuy(purchase.id, purchase.qty, math.floor(total / purchase.qty + 0.5), nil, "Auction")
  end
  purchase = nil
  local row = current()
  if row and row.commodity and row.state == "busy" then done(row, "done") end
end)
ns.on("COMMODITY_PURCHASE_FAILED", function()
  purchase = nil
  local row = current()
  if row and row.commodity then done(row, "failed", "refused") end
end)
ns.on("AUCTION_HOUSE_PURCHASE_COMPLETED", function(auctionID)
  local bid = ns.pendingBid
  local info = ns.auctionIndex[auctionID]
  if bid and bid.auctionID == auctionID and info then
    local qty = info.qty or 1
    ns.recordBuy(info.id, qty, math.floor((bid.amount or info.price or 0) / qty + 0.5), nil, "Auction")
  end
  ns.pendingBid = nil
  local row = current()
  if row and not row.commodity and row.state == "busy" and row.auctionID == auctionID then done(row, "done") end
end)

-- A refused action shows in the game's error frame; the row does not wait forever.
function ns.checkBusy()
  local row = current()
  local nowT = GetTime and GetTime() or 0
  if row and row.state == "busy" and row.busySince and nowT - row.busySince > 8 then done(row, "failed", "noanswer") end
end

-- Full scan ------------------------------------------------------------------------

local full = nil
function ns.fullScanReady()
  local last = ns.db().settings.lastReplicate
  return not last or ns.now() - last >= FULL_SCAN_COOLDOWN, last and (last + FULL_SCAN_COOLDOWN - ns.now())
end

function ns.startFullScan(after)
  if not ns.ahOpen or not AH or not AH.ReplicateItems then return false end
  local ready = ns.fullScanReady()
  if not ready then
    ns.tell(L("The whole house can be scanned once every 15 minutes."))
    return false
  end
  ns.db().settings.lastReplicate = ns.now()
  full = { stage = "waiting", after = after, byID = {}, index = 0 }
  ns.fullScanState = full
  pcall(AH.ReplicateItems)
  changed()
  return true
end

ns.on("REPLICATE_ITEM_LIST_UPDATE", function()
  if full and full.stage == "waiting" then
    full.stage, full.count = "reading", AH.GetNumReplicateItems() or 0
    changed()
  end
end)

-- Reads the full scan a slice per frame, so a big house never freezes the game.
local SLICE = 1500
function ns.fullScanStep()
  if not full then return end
  if full.stage == "reading" then
    local last = math.min(full.count - 1, full.index + SLICE - 1)
    for i = full.index, last do
      local _, _, count, _, _, _, _, _, _, buyout, _, _, _, _, _, _, id = AH.GetReplicateItemInfo(i)
      if id and buyout and buyout > 0 and (count or 0) > 0 then
        local list = full.byID[id]
        if not list then list = {}; full.byID[id] = list end
        list[#list + 1] = { price = math.floor(buyout / count + 0.5), qty = count }
      end
    end
    full.index = last + 1
    if full.index >= full.count then
      full.stage, full.ids = "pricing", {}
      for id in pairs(full.byID) do full.ids[#full.ids + 1] = id end
      full.pos = 0
    end
    changed()
  elseif full.stage == "pricing" then
    local when = ns.now()
    local stop = math.min(#full.ids, full.pos + 400)
    ns.vendorDeals = ns.vendorDeals or {}
    for k = full.pos + 1, stop do
      local id = full.ids[k]
      local e = ns.recordScan(id, full.byID[id], when)
      local sell = ns.vendorSell(id)
      if e and e.min and sell > 0 and e.min < sell then ns.vendorDeals[id] = e.min else ns.vendorDeals[id] = nil end
    end
    full.pos = stop
    if full.pos >= #full.ids then
      local seen = {}
      for id in pairs(full.byID) do seen[id] = true end
      ns.markMissing(seen, when)
      local after = full.after
      ns.tell(string.format(L("Whole house scanned: %d items."), #full.ids))
      full, ns.fullScanState = nil, nil
      changed()
      if after then after() end
    else
      changed()
    end
  end
end

-- Driving everything from the core's ticker.
local acc = 0
function ns.onTick(elapsed)
  if ns.routineTick then ns.routineTick(elapsed) end
  acc = acc + (elapsed or 0)
  if ns.fullScanStep and full then ns.fullScanStep() end
  if acc < 0.1 then return end
  acc = 0
  pump()
  ns.checkBusy()
end

ns.on("AUCTION_HOUSE_SHOW", function() ns.ahOpen = true; ns.queryOwned(function() changed() end); if ns.showDocked then ns.showDocked() end end)
ns.on("AUCTION_HOUSE_CLOSED", function()
  ns.ahOpen = false
  ns.clearSearches()
  if full then full = nil; ns.fullScanState = nil end
  if ns.scan then ns.scan.finished = true end
  if ns.hideDocked then ns.hideDocked() end
end)
