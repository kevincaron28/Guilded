-- Auction: searching the house, the four scans (post, cancel, buy, vendor), the full scan,
-- and recording what was bought, posted and cancelled. Posting, buying and cancelling each
-- need a click: the window's big button calls ns.nextAction() from that click.
local _, ns = ...
local L = ns.L
local AH = C_AuctionHouse

local SEARCH_TIMEOUT = 6
local FULL_SCAN_COOLDOWN = 15 * 60
local FRESH = 20 * 60
local ROW_FRESH = 120
local QUOTE_FRESH = 12
local FULL_SCAN_TIMEOUT = 15
local ACTION_TIMEOUT = 8
local DEFAULT_BUY_BUDGET = 100 * 10000
local DEFAULT_BUY_QUANTITY = 200
local MAX_PRICE = 9007199254740991
local request, ownedRequest, full
local outcomeUnknown = false
-- True after a purchase the house never answered, until it is reopened.
function ns.outcomeLocked() return outcomeUnknown end
local postedDeposits = {}
local insideAuctionCall

local function clock() return GetTime and GetTime() or 0 end
local function integer(n, minimum, maximum)
  return not ns.secret(n) and type(n) == "number" and n >= minimum and n <= maximum and n % 1 == 0
end
local function settingsLimit(key, default)
  local value = ns.db().settings[key]
  return integer(value, 1, MAX_PRICE) and value or default
end
local function apiCall(fn, ...)
  if type(fn) ~= "function" then return false end
  return pcall(fn, ...)
end

ns.ahOpen = false
ns.auctionIndex = {} -- auctionID -> { id, qty, price }

local function sorts()
  local E = Enum and Enum.AuctionHouseSortOrder
  return { { sortOrder = E and E.Price or 0, reverseSort = false } }
end

-- The variant of a piece of gear (random suffix or bonus ids), so "of the Bear" is not priced
-- against "of the Monkey". Plain items have only their id.
local function itemPayload(link)
  if ns.secret(link) or type(link) ~= "string" then return nil end
  return link:match("item:(%d+[%-%d:]*)")
end

function ns.variant(link)
  local body = itemPayload(link)
  if not body then return nil end
  local fields = {}
  for part in (body .. ":"):gmatch("([^:]*):") do fields[#fields + 1] = part end
  -- Item payload fields 2\226\128\1477 are enchants, gems and the random suffix. The unique ID
  -- in position 8 and link level in 9 must not split comparable listings.
  local parts = {fields[1]}
  for i = 2, 7 do parts[i] = tonumber(fields[i]) or 0 end
  local count = tonumber(fields[13] or "")
  if count and count > 0 and count <= #fields - 13 then
    local bonus = {}
    for i = 1, count do bonus[i] = fields[13 + i] end
    table.sort(bonus)
    parts[#parts + 1] = table.concat(bonus, ".")
  end
  return table.concat(parts, ":")
end

-- (0.5.1) C_AuctionHouse.GetItemCommodityStatus takes an ItemLocation, not an item id (Forever API reference,
-- wowaddons.gg/forever-api, C_AuctionHouse, read 16 December 2026): called with the id it always failed and every
-- item fell back to "stacks above 1", which also calls an item whose data is not loaded yet a gear item. The
-- game's answer is now read from a bag slot holding the item, and remembered for the session.
local commodityKnown = {}
local function bagLocation(id)
  local C = C_Container
  if not (C and C.GetContainerNumSlots and C.GetContainerItemID and ItemLocation and ItemLocation.CreateFromBagAndSlot) then return nil end
  for bag = 0, (NUM_BAG_SLOTS or 4) do
    local okN, slots = pcall(C.GetContainerNumSlots, bag)
    if okN and type(slots) == "number" and not ns.secret(slots) then
      for slot = 1, slots do
        local okI, itemID = pcall(C.GetContainerItemID, bag, slot)
        if okI and itemID == id then return ItemLocation:CreateFromBagAndSlot(bag, slot) end
      end
    end
  end
end
function ns.isCommodity(id)
  if commodityKnown[id] ~= nil then return commodityKnown[id] end
  local number = type(id) == "number" and id or (ns.itemID and ns.itemID(id))
  if AH and AH.GetItemCommodityStatus and Enum and Enum.ItemCommodityStatus and type(number) == "number" then
    local location = bagLocation(number)
    if location then
      local ok, status = pcall(AH.GetItemCommodityStatus, location)
      if ok and status == Enum.ItemCommodityStatus.Commodity then commodityKnown[id] = true; return true end
      if ok and status == Enum.ItemCommodityStatus.Item then commodityKnown[id] = false; return false end
    end
  end
  local _, _, _, stack = ns.itemInfo(id)
  return (stack or 1) > 1
end

-- Search queue ------------------------------------------------------------------

local queue, pending = {}, nil
local insideSearchCall

local function readCommodity(id)
  local rows = {}
  for i = 1, AH.GetNumCommoditySearchResults(id) or 0 do
    local r = AH.GetCommoditySearchResultInfo(id, i)
    if type(r) == "table" and integer(r.unitPrice, 1, MAX_PRICE) and integer(r.quantity, 1, MAX_PRICE) then
      local own = integer(r.numOwnerItems, 0, r.quantity) and r.numOwnerItems or 0
      if own > 0 then rows[#rows + 1] = { price = r.unitPrice, qty = own, auctionID = r.auctionID, mine = true } end
      if (r.quantity or 0) - own > 0 then rows[#rows + 1] = { price = r.unitPrice, qty = r.quantity - own, auctionID = r.auctionID, mine = false } end
    end
  end
  return rows
end

local function readItems(itemKey, rows)
  for i = 1, AH.GetNumItemSearchResults(itemKey) or 0 do
    local r = AH.GetItemSearchResultInfo(itemKey, i)
    if type(r) == "table" and integer(r.buyoutAmount, 1, MAX_PRICE) and integer(r.auctionID, 1, MAX_PRICE) then
      -- On WoW Forever an item that does not stack (gear, recipes) reports how many such listings
      -- there are as its quantity, while one buy gets one item for the whole buyout (seen in game:
      -- "x37" for 29s 98c bought one recipe for 29s 98c). Only a stacking item's buyout is shared.
      local _, _, _, stack = ns.itemInfo(itemKey.itemID)
      local qty = ((stack or 1) > 1 and integer(r.quantity, 1, MAX_PRICE)) and r.quantity or 1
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

local function requestSearch(fn, ...)
  insideSearchCall = true
  local ok, err = apiCall(fn, ...)
  insideSearchCall = false
  if not ok then error(err or "Unsupported auction search") end
end

local function send(p)
  p.sentAt = clock()
  if p.sniper then
    -- One query for up to 100 items: the lowest price of each (Sniper.lua).
    p.browsing = true
    requestSearch(AH.SearchForItemKeys, p.keys, sorts())
  elseif p.commodity then
    requestSearch(AH.SendSearchQuery, AH.MakeItemKey(p.id), sorts(), true)
  elseif p.keys then
    requestSearch(AH.SendSearchQuery, p.keys[p.keyIndex], sorts(), true)
  else
    local name = ns.itemInfo(p.id)
    if not name then finishSearch(nil); return end
    p.browsing = true
    requestSearch(AH.SendBrowseQuery, { searchString = name, sorts = sorts(), filters = {}, itemClassFilters = {} })
  end
end

function ns.search(id, callback)
  queue[#queue + 1] = { id = id, callback = callback }
end
-- The sniper's batch query: callback(results) with { id, price, qty } per item the house lists.
function ns.searchKeys(keys, callback)
  queue[#queue + 1] = { sniper = true, keys = keys, callback = callback }
end
function ns.clearSearches() queue = {}; pending = nil end
function ns.searching() return pending ~= nil or #queue > 0 end

local function throttleReady()
  if not AH or not AH.IsThrottledMessageSystemReady then return true end
  local ok, ready = pcall(AH.IsThrottledMessageSystemReady)
  return ok and ready == true
end

local function pump()
  if not ns.ahOpen or not AH or full or request then return end
  if pending then
    if clock() - pending.sentAt > SEARCH_TIMEOUT then
      if pending.retried or pending.page then
        ns.debug("search timed out", pending.id)
        finishSearch(nil)
        return
      end
      pending.retried = true
      pending.advance = function() send(pending) end
      pending.sentAt = clock()
    end
    if pending.advance and throttleReady() then
      local advance = pending.advance
      pending.advance = nil
      pending.sentAt = clock()
      local ok, err = pcall(advance)
      if not ok then ns.debug("search send", err); finishSearch(nil) end
    end
    return
  end
  if #queue == 0 or not throttleReady() then return end
  pending = table.remove(queue, 1)
  pending.commodity = not pending.sniper and ns.isCommodity(pending.id)
  local ok, err = pcall(send, pending)
  if not ok then ns.debug("search send", err); finishSearch(nil) end
end
ns.pumpSearches = pump

local function completePage(hasFull, requestMore, key)
  if type(hasFull) ~= "function" then return true end
  local ok, complete
  if key == nil then ok, complete = apiCall(hasFull) else ok, complete = apiCall(hasFull, key) end
  if not ok or type(complete) ~= "boolean" then finishSearch(nil); return false end
  if complete then return true end
  if type(requestMore) ~= "function" then finishSearch(nil); return false end
  if not pending.advance then
    local p = pending
    p.page = true
    p.advance = function()
      if key == nil then requestSearch(requestMore) else requestSearch(requestMore, key) end
    end
    p.sentAt = clock()
  end
  return false
end

local function keyIdentity(key)
  if type(key) ~= "table" or ns.secret(key) or not integer(key.itemID, 1, MAX_PRICE) then return nil end
  local parts = {key.itemID}
  for _, field in ipairs({"itemLevel", "itemSuffix", "battlePetSpeciesID"}) do
    local value = key[field]
    if value ~= nil and not integer(value, -MAX_PRICE, MAX_PRICE) then return nil end
    parts[#parts+1] = value or 0
  end
  return table.concat(parts, ":")
end

local function commodityResults(id)
  local p = pending
  if not (p and p.commodity and not ns.secret(id) and p.id == id and not p.advance) then return end
  if completePage(AH.HasFullCommoditySearchResults, AH.RequestMoreCommoditySearchResults, id) then
    finishSearch(readCommodity(id))
  end
end
local function browseResults()
  local p = pending
  if not (p and p.browsing and not p.advance) then return end
  if not completePage(AH.HasFullBrowseResults, AH.RequestMoreBrowseResults) then return end
  if p.sniper then
    local out = {}
    for _, result in ipairs(AH.GetBrowseResults() or {}) do
      local id = type(result) == "table" and type(result.itemKey) == "table" and result.itemKey.itemID
      local price = type(result) == "table" and result.minPrice
      if not ns.secret(id) and not ns.secret(price) and integer(id, 1, MAX_PRICE) and integer(price, 1, MAX_PRICE) then
        local qty = result.totalQuantity
        out[#out + 1] = { id = id, price = price, qty = (not ns.secret(qty) and integer(qty, 0, MAX_PRICE)) and qty or nil }
      end
    end
    finishSearch(out)
    return
  end
  local keys, seen = {}, {}
  for _, result in ipairs(AH.GetBrowseResults() or {}) do
    local key = result.itemKey
    local identity = keyIdentity(key)
    if identity and key.itemID == p.id and not seen[identity] then
      seen[identity] = true
      keys[#keys+1] = key
    end
  end
  if #keys == 0 then finishSearch({}); return end
  p.browsing, p.keys, p.keyIndex, p.rows, p.page = nil, keys, 1, {}, nil
  p.advance = function() send(p) end
  p.sentAt = clock()
end
local function itemResults(itemKey)
  local p = pending
  if not (p and p.keys and not p.advance) then return end
  local expected = keyIdentity(p.keys[p.keyIndex])
  if not expected or keyIdentity(itemKey) ~= expected then return end
  if not completePage(AH.HasFullItemSearchResults, AH.RequestMoreItemSearchResults, itemKey) then return end
  readItems(itemKey, p.rows)
  if p.keyIndex < #p.keys then
    p.keyIndex, p.page = p.keyIndex + 1, nil
    p.advance = function() send(p) end
    p.sentAt = clock()
  else
    finishSearch(p.rows)
  end
end
ns.on("COMMODITY_SEARCH_RESULTS_UPDATED", commodityResults)
ns.on("COMMODITY_SEARCH_RESULTS_ADDED", commodityResults)
ns.on("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED", browseResults)
ns.on("AUCTION_HOUSE_BROWSE_RESULTS_ADDED", browseResults)
ns.on("AUCTION_HOUSE_BROWSE_FAILURE", function()
  if pending and pending.browsing and not pending.advance then finishSearch(nil) end
end)
ns.on("ITEM_SEARCH_RESULTS_UPDATED", itemResults)
ns.on("ITEM_SEARCH_RESULTS_ADDED", itemResults)

if hooksecurefunc and AH then
  local function competingSearch()
    if not insideSearchCall and pending then finishSearch(nil) end
  end
  for _, method in ipairs({"SendBrowseQuery", "SendSearchQuery", "SendSellSearchQuery", "SearchForItemKeys"}) do
    apiCall(hooksecurefunc, AH, method, competingSearch)
  end
end

-- Scans -------------------------------------------------------------------------

-- ns.scan holds the current scan: kind, rows (what the window lists), counts and the row
-- the big button acts on next. Row states: "todo", "busy", "confirm", "done", "skip", "failed".
ns.scan = nil

local function changed() if ns.refresh then ns.refresh("scan") end end

local function newScan(kind)
  ns.stopScan()
  ns.scan = {
    kind = kind, rows = {}, total = 0, searched = 0, started = ns.now(),
    failedSearches = 0, spent = 0, boughtByID = {}, listings = {},
    budget = settingsLimit("buyBudget", DEFAULT_BUY_BUDGET),
    buyQuantity = settingsLimit("buyQuantity", DEFAULT_BUY_QUANTITY),
  }
  changed()
  return ns.scan
end

-- The cheapest price someone else asks. A lone listing far under the rest is left out (GP8, as Blackthornes
-- Tradeskills does): one listing, at most a tenth of the units others list, under half the next price, with at least two
-- more units listed above it. It goes first anyway, and matching it would sell the rest of yours far too cheap.
-- Returns the price, and the left-out price when one was left out. /gc lone off turns this off.
ns.LONE_UNDER = 0.5
local function lowestOther(rows, variant)
  local low, second, lowRows, lowQty, units = nil, nil, 0, 0, 0
  for _, r in ipairs(rows or {}) do
    if not r.mine and (not variant or r.variant == variant) and type(r.price) == "number" then
      local qty = r.qty or 1
      units = units + qty
      if not low or r.price < low then
        second, low, lowRows, lowQty = low, r.price, 1, qty
      elseif r.price == low then
        lowRows, lowQty = lowRows + 1, lowQty + qty
      elseif not second or r.price < second then
        second = r.price
      end
    end
  end
  local settings = ns.db().settings
  if low and second and settings.ignoreLoneListing ~= false and lowRows == 1 and units - lowQty >= 2
    and lowQty <= math.max(1, math.floor(units * 0.1)) and low < second * ns.LONE_UNDER then
    return second, low
  end
  return low
end
ns.lowestOther = lowestOther

-- Commodities sell cheapest first, so a few units under your floor do not block a sale above them: they go first,
-- then yours. When others list at most half your post limit under the floor, GoldCandle looks past them and matches
-- the lowest price at or above the floor instead of skipping the item ("thinwall"). A bigger wall still skips.
function ns.commodityLowest(rows, p, rule)
  local low, lone = lowestOther(rows)
  if not (low and p and p.floor and low < p.floor) then return low, nil, lone end
  local under, above = 0, nil
  for _, r in ipairs(rows or {}) do
    if not r.mine then
      if r.price < p.floor then under = under + (r.qty or 1)
      elseif not above or r.price < above then above = r.price end
    end
  end
  local allowed = math.floor(((rule and rule.cap) or 0) / 2)
  if above and under > 0 and under <= allowed then return above, true end
  return low, nil, lone
end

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

local function searchAll(scan, ids, onResult)
  if ns.scan ~= scan or scan.stopped or not ns.ahOpen then return end
  scan.total = #ids
  if #ids == 0 then scan.finished = true; changed(); return end
  for _, id in ipairs(ids) do
    ns.search(id, function(rows)
      if ns.scan ~= scan or scan.stopped then return end
      scan.searched = scan.searched + 1
      if rows then ns.recordSearch(id, rows) else scan.failedSearches = scan.failedSearches + 1 end
      -- Kept for the detail panel (Detail.lua): every listing the house showed for this item.
      if scan.listings and rows then scan.listings[id] = rows end
      local previous = #scan.rows
      onResult(id, rows)
      local observedAt = clock()
      for i = previous + 1, #scan.rows do scan.rows[i].observedAt = observedAt end
      sortRows(scan)
      if scan.searched >= scan.total then scan.finished = true end
      changed()
    end)
  end
  changed()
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
    local lowest, thin, lone = ns.commodityLowest(rows, p, rule)
    local price, reason = ns.postPrice(p, lowest, rule)
    if thin and reason == "match" then reason = "thinwall" end
    if lone and reason == "match" then reason = "lone" end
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
      local price, reason
      if variant then
        local lowest, lone = lowestOther(rows, variant)
        price, reason = ns.postPrice(p, lowest, rule)
        if lone and reason == "match" then reason = "lone" end
      else reason = "changeditem" end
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
  ns.queryOwned(function(list)
    if ns.scan ~= scan or scan.stopped then return end
    if not list then scan.finished, scan.failedSearches = true, #ids; changed(); return end
    searchAll(scan, ids, function(id, rows)
      local commodity = ns.isCommodity(id)
      for _, row in ipairs(ns.planPost(id, rows, items[id], commodity)) do scan.rows[#scan.rows + 1] = row end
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
  row.cancelCost = postedDeposits[a.auctionID]
  if not rows then row.reason = "nosearch"; return row end
  if not p or not rule then row.reason = "noprice"; return row end
  local low = lowestOther(rows, variant)
  if not variant then low = ns.commodityLowest(rows, p, rule) end
  local newer = false
  for _, r in ipairs(rows) do
    if not r.mine and r.price == a.price and (r.auctionID or 0) > (a.auctionID or 0) and (not variant or r.variant == variant) then newer = true end
  end
  row.lowest, row.floor = low, p.floor
  if low and (low < (a.price or 0) or newer) then
    if low < p.floor then row.reason = "belowfloor"
    else row.state, row.reason, row.newPrice = "todo", (low < a.price) and "undercut" or "newer", low end
  else
    local target = ns.postPrice(p, low, rule)
    local threshold = ns.repostThreshold(a.id, rule)
    if target and threshold > 0 and target - (a.price or 0) >= threshold
      and (target - (a.price or 0)) * a.qty * (ns.CUT or 0.95) > (row.cancelCost or 0) then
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
    if ns.scan ~= scan or scan.stopped then return end
    if not list then scan.finished, scan.failedSearches = true, 1; changed(); return end
    local byID, ids = {}, {}
    for _, a in ipairs(list) do
      if ns.groupOf(a.id) then
        if not byID[a.id] then byID[a.id] = {}; ids[#ids + 1] = a.id end
        table.insert(byID[a.id], a)
      end
    end
    searchAll(scan, ids, function(id, rows)
      for _, a in ipairs(byID[id]) do scan.rows[#scan.rows + 1] = ns.planCancel(a, rows) end
    end)
  end)
end

-- Buy scan: grouped items listed under the rule's buy price. With a fresh full scan, only the
-- items it saw that cheap are searched.
function ns.planBuy(id, rows, maxPrice, profitOf, quantityLimit, budget)
  local out = {}
  if not rows or not maxPrice or maxPrice <= 0 then return out end
  local name = ns.itemName(id)
  quantityLimit = quantityLimit or DEFAULT_BUY_QUANTITY
  budget = budget or DEFAULT_BUY_BUDGET
  if ns.isCommodity(id) then
    local qty, cost, top = 0, 0, 0
    local offers = {}
    for _, row in ipairs(rows) do
      if not row.mine and row.price <= maxPrice then offers[#offers+1] = row end
    end
    table.sort(offers, function(a, b) return a.price < b.price end)
    for _, row in ipairs(offers) do
      local take = math.min(row.qty, quantityLimit - qty, math.floor((budget - cost) / row.price))
      if take <= 0 then break end
      qty, cost, top = qty + take, cost + take * row.price, row.price
    end
    if qty > 0 then
      local avg = math.floor(cost / qty + 0.5)
      out[1] = { kind = "buy", id = id, name = name, state = "todo", qty = qty, price = avg, top = top, total = cost, commodity = true, profit = profitOf(avg) * qty, maxPrice = maxPrice }
    end
  else
    for _, r in ipairs(rows) do
      if not r.mine and integer(r.total, 1, MAX_PRICE) and r.total <= r.qty * maxPrice and r.total <= budget and r.qty <= quantityLimit then
        out[#out + 1] = { kind = "buy", id = id, name = name, state = "todo", qty = r.qty, price = r.price, total = r.total, auctionID = r.auctionID, link = r.link, commodity = false, profit = profitOf(r.price) * r.qty, maxPrice = maxPrice }
      end
    end
  end
  return out
end

local function freshFullScan()
  local last = ns.house().lastFullScan
  local age = last and (ns.now() - last)
  return age and age >= 0 and age < FRESH
end

function ns.startBuy()
  local scan = newScan("buy")
  local ids = {}
  local fresh = freshFullScan() -- Used as context, not a filter for newly listed bargains.
  for key in pairs(ns.db().items) do
    local id = ns.itemID(key)
    local p = ns.rulePrices(id, (ns.ruleOf(id)))
    if p and p.buy > 0 and (not ns.mayBuy or ns.mayBuy(id)) and not ns.tooRare(id, (ns.ruleOf(id))) then ids[#ids + 1] = id end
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
    local limit = scan.buyQuantity or DEFAULT_BUY_QUANTITY
    local capped = room and room > 0 and room < limit
    if capped then limit = room end
    for _, row in ipairs(ns.planBuy(id, rows, p.buy, function(price) return math.floor((resell or 0) * ns.CUT - price + 0.5) end, limit, scan.budget)) do
      if not ok then
        row.state, row.reason = "skip", why
      elseif room then
        if room <= 0 then row.state, row.reason = "skip", "enough"
        elseif capped and row.commodity and row.qty >= room then row.reason = "lessoncap" end
        room = room - row.qty
      end
      scan.rows[#scan.rows + 1] = row
    end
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
    for _, row in ipairs(ns.planBuy(id, rows, sell - 1, function(price) return sell - price end, scan.buyQuantity, scan.budget)) do
      row.kind = "vendor"
      scan.rows[#scan.rows + 1] = row
    end
  end)
end

-- Shopping scan: the craft queue's missing materials and gear worth disenchanting, each bought
-- only under its own limit. list[id] = { max = copper per unit, qty = units wanted, value = worth per unit }.
function ns.startShop(list)
  local scan = newScan("shop")
  ns.shopList = list or ns.shopList or {}
  local ids = {}
  for id, t in pairs(ns.shopList) do
    if type(t) == "table" and integer(t.max, 1, MAX_PRICE) and (t.qty or 1) >= 1 then ids[#ids + 1] = id end
  end
  table.sort(ids)
  searchAll(scan, ids, function(id, rows)
    local t = ns.shopList[id]
    if not t then return end
    local value = t.value or t.max
    local limit = math.min(t.qty or scan.buyQuantity, scan.buyQuantity)
    local found = ns.planBuy(id, rows, t.max, function(price) return value - price end, limit, scan.budget)
    -- Gear and recipes come one listing at a time: the cheapest up to the quantity you want, the rest wait for a click.
    table.sort(found, function(a, b) return (a.price or 0) < (b.price or 0) end)
    local left = limit
    for _, row in ipairs(found) do
      if row.qty > left then row.state, row.reason = "skip", "listfull" else left = left - row.qty end
      row.kind, row.deal, row.list, row.wanted = "shop", t.deal, t.list, not t.deal and t.qty or nil
      row.first = t.first
      scan.rows[#scan.rows + 1] = row
    end
  end)
end

-- A purchase came through: the list wants that many fewer, so Scan again (or the sniper) stops at the number wanted.
local function shopBought(row)
  local t = row.kind == "shop" and ns.shopList and ns.shopList[row.id]
  if t and t.qty then t.qty = math.max(0, t.qty - row.qty) end
  if row.list then ns.listBought(row.list, row.id, row.qty) end
end

-- A gear or recipe listing that was gone: the next cheapest one kept back takes its place in the list.
local function shopNext(scan, lost)
  if lost.kind ~= "shop" or lost.commodity or not scan then return end
  for _, row in ipairs(scan.rows) do
    if row.id == lost.id and row.state == "skip" and row.reason == "listfull" and row.qty <= lost.qty then
      row.state, row.reason = "todo", nil
      return
    end
  end
end

-- What a shopping list asks for against the spend limits, before the first click: cost (about, or as listed once the
-- search is done), the budget and units per item of one scan, and how many items want more units than that.
-- nil when it all fits. Deals are "as many as there are", so they never count as over.
function ns.shopOverLimits()
  local scan = ns.scan
  if not scan or scan.kind ~= "shop" or type(ns.shopList) ~= "table" then return nil end
  local out = { cost = scan.spent or 0, budget = scan.budget, units = scan.buyQuantity, items = 0 }
  local listed = {}
  for _, row in ipairs(scan.rows) do
    if row.state == "todo" or row.state == "busy" or row.state == "confirm" then
      local l = listed[row.id] or { cost = 0, qty = 0 }
      l.cost, l.qty = l.cost + (row.confirmTotal or row.total or 0), l.qty + row.qty
      listed[row.id] = l
    end
  end
  for id, t in pairs(ns.shopList) do
    if type(t) == "table" and not t.deal and integer(t.max, 1, MAX_PRICE) and (t.qty or 0) >= 1 then
      if t.qty > out.units then out.items = out.items + 1 end
      local l, each = listed[id], nil
      if l then each = l.cost / l.qty
      elseif not scan.finished then each = math.min(t.max, ns.market(id) or t.max)
      else
        -- Listed under your price but not in the rows: one alone is over the limit. Not listed: it costs nothing.
        local low = ns.lowestOther(scan.listings and scan.listings[id])
        each = low and low <= t.max and low > out.budget and low or nil
      end
      if each then out.cost = out.cost + each * t.qty end
    end
  end
  out.cost = math.floor(out.cost + 0.5)
  if out.cost <= out.budget and out.items == 0 then return nil end
  return out
end

local function cancelQuote()
  if request and (request.stage == "quote" or request.stage == "confirm") then
    local row = request.row
    local commodity = row.commodity and row.kind ~= "post"
    if row.kind == "post" then ns.forgetPost() end
    request = nil
    row.state, row.reason = "skip", "stale"
    if commodity and AH and AH.CancelCommoditiesPurchase then pcall(AH.CancelCommoditiesPurchase) end
  end
end

function ns.stopScan()
  ns.clearSearches()
  if ns.scan then ns.scan.finished = true; ns.scan.stopped = true end
  cancelQuote()
  changed()
end

-- Owned responses are shared with Blizzard's UI. Reject fallback data for posting/cancelling.
local function finishOwned(list)
  local run = ownedRequest
  ownedRequest = nil
  if run then
    for _, callback in ipairs(run.callbacks) do callback(list) end
  end
end

function ns.queryOwned(callback)
  if not AH or not AH.QueryOwnedAuctions or not ns.ahOpen then callback(nil); return end
  if ownedRequest then
    ownedRequest.callbacks[#ownedRequest.callbacks+1] = callback
    return
  end
  local run = {callbacks = {callback}}
  ownedRequest = run
  if not pcall(AH.QueryOwnedAuctions, {}) then finishOwned(nil); return end
  ns.after(5, function() if ownedRequest == run then finishOwned(nil) end end)
end
ns.on("OWNED_AUCTIONS_UPDATED", function()
  if ns.ahOpen then finishOwned(ns.readOwnedAuctions()) end
end)

-- The big button -------------------------------------------------------------------

local function current()
  local scan = ns.scan
  if not scan or scan.stopped or outcomeUnknown then return nil end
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
  if not scan or scan.stopped or not row or request then return end
  for _, r in ipairs(scan.rows) do
    if r.state == "busy" or r.state == "confirm" then return end
  end
  -- A row you skipped, or one a lesson held back (you decide), comes back on a click.
  if row.state == "skip" and (row.reason == "skipped" or row.reason == "avoid" or row.reason == "enough" or row.reason == "listfull") then row.state, row.reason = "todo", nil end
  if row.state ~= "todo" then return end
  scan.picked = row
  changed()
end

-- One chat line when the last row of a finished scan is done.
local VERB = { post = "Posted %d auctions worth %s.", cancel = "Cancelled %d auctions.", buy = "Bought %d listings for %s, expected profit %s.", vendor = "Bought %d listings for %s, expected profit %s.", shop = "Bought %d listings for %s, expected profit %s." }
local function summarize(scan)
  if not scan or not scan.finished or scan.summarized then return end
  local n, value, profit = 0, 0, 0
  for _, r in ipairs(scan.rows) do
    if r.state == "todo" or r.state == "busy" or r.state == "confirm" then return end
    if r.state == "done" then
      n = n + 1
      value = value + (r.actualTotal or r.total or (r.price or 0) * (r.qty or 1))
      profit = profit + (r.actualProfit or r.profit or 0)
    end
  end
  if n == 0 then return end
  scan.summarized = true
  ns.tell(string.format(L(VERB[scan.kind] or VERB.buy), n, ns.money(value, true), ns.money(profit, true)))
end

local function done(row, state, reason, scan)
  row.state = state
  if reason then row.reason = reason end
  row.busySince = nil
  scan = scan or ns.scan
  if state == "failed" and row.reason ~= "unknownoutcome" then shopNext(scan, row) end
  if scan then sortRows(scan); summarize(scan) end
  changed()
end

local function findInBags(row)
  local expected = row.link and itemPayload(row.link)
  if row.bag and expected then
    local id, _, bound, link = ns.slotInfo(row.bag, row.slot)
    if id == row.id and bound == false and itemPayload(link) == expected then return row.bag, row.slot end
  end
  local items = ns.bagItems(function(id) return id == row.id end)
  local found = items[row.id]
  if not found then return nil end
  for _, slot in ipairs(found.slots) do
    if row.commodity or (expected and itemPayload(slot.link) == expected) then
      return slot.bag, slot.slot, found.qty
    end
  end
end

local function activeRequest(kind, stage)
  local t = request
  if t and (not kind or t.kind == kind) and (not stage or t.stage == stage) then return t end
end

local function complete(t, state, reason)
  if request ~= t then return end
  request = nil
  done(t.row, state, reason, t.scan)
end

local function sendAction(t, method, ...)
  insideAuctionCall = method
  local ok, result = apiCall(AH[method], ...)
  insideAuctionCall = nil
  if not ok then complete(t, "failed", "refused") end
  return ok, result
end

local function begin(scan, row, kind, stage)
  local t = {scan = scan, row = row, kind = kind, stage = stage, at = clock()}
  request = t
  row.state, row.busySince = "busy", t.at
  return t
end

local function abortCommodity(t, reason)
  complete(t, "skip", reason)
  if AH.CancelCommoditiesPurchase then pcall(AH.CancelCommoditiesPurchase) end
end

local function budgetAllows(scan, row, total)
  if not integer(total, 1, MAX_PRICE) or not integer(row.qty, 1, MAX_PRICE) then return false end
  local budget = math.min(scan.budget, settingsLimit("buyBudget", DEFAULT_BUY_BUDGET))
  local quantity = math.min(scan.buyQuantity, settingsLimit("buyQuantity", DEFAULT_BUY_QUANTITY))
  local money = GetMoney and GetMoney()
  return total <= budget - scan.spent and row.qty <= quantity - (scan.boughtByID[row.id] or 0)
    and (not integer(money, 0, MAX_PRICE) or total <= money)
end

local function liveBuyLimit(row)
  if row.kind == "vendor" then return ns.vendorSell(row.id) - 1 end
  if row.kind == "shop" then local t = ns.shopList and ns.shopList[row.id]; return t and t.max or nil end
  local rule = ns.ruleOf(row.id)
  if not rule then return nil end
  local prices = ns.rulePrices(row.id, rule)
  if not prices then return nil end
  if ns.realmVerified and not ns.realmVerified() then
    return math.min(prices.buy, math.floor(ns.vendorSell(row.id) * (rule.buyVendor or 0)))
  end
  return prices.buy
end

local function pricedWithin(row, unit, total)
  local limit = liveBuyLimit(row)
  if not integer(limit, 1, MAX_PRICE) or not integer(row.maxPrice, 1, MAX_PRICE) then return false end
  local max = math.min(row.maxPrice, limit)
  return integer(unit, 1, max) and integer(total, 1, MAX_PRICE)
    and total >= row.qty and total / row.qty <= max
end

local function updateOwnedAfterPost(row, id)
  if integer(id, 1, MAX_PRICE) then
    row.createdAuctionID = id
    postedDeposits[id] = row.deposit
  end
  ns.ownedAuctions = ns.ownedAuctions or {}
  for _, owned in ipairs(ns.ownedAuctions) do
    if id and owned.auctionID == id then return end
  end
  ns.ownedAuctions[#ns.ownedAuctions+1] = {auctionID = id, id = row.id, qty = row.qty, link = row.link, price = row.price}
end

local function post(scan, row, confirmation)
  local bag, slot, have = findInBags(row)
  if not bag then
    if confirmation then complete(confirmation, "failed", "changeditem") else done(row, "failed", "changeditem") end
    return
  end
  local rule = ns.ruleOf(row.id)
  local prices = rule and ns.rulePrices(row.id, rule)
  local units, listings = ownedCounts()
  local already = row.commodity and units[row.id] or listings[row.id]
  local cap = rule and rule.cap
  local stale
  if row.edited then
    -- Your own edit (Edit post): your price, quantity and duration stand, inside the edit limits.
    local limits = ns.postEditLimits(row)
    stale = not rule or not integer(row.duration, 1, 3) or not integer(row.price, limits.minPrice, limits.maxPrice)
      or not integer(row.qty, 1, limits.maxQty) or (row.commodity and (not have or row.qty > have))
  else
    stale = not prices or rule.duration ~= row.duration or not integer(row.price, prices.floor, prices.max)
      or not integer(cap, 1, MAX_PRICE) or row.qty > cap - (already or 0)
      or (row.commodity and (not have or row.qty > have))
  end
  if stale then
    if confirmation then complete(confirmation, "skip", "stale") else done(row, "skip", "stale") end
    return
  end
  local location = ItemLocation and ItemLocation.CreateFromBagAndSlot and ItemLocation:CreateFromBagAndSlot(bag, slot)
  if not location then
    if confirmation then complete(confirmation, "failed", "gone") else done(row, "failed", "gone") end
    return
  end
  local t = confirmation or begin(scan, row, "post", "submit")
  if confirmation then
    t.stage, t.at, row.state = "submit", clock(), "busy"
  end
  local method
  local ok, needsConfirmation
  if row.commodity then
    method = confirmation and "ConfirmPostCommodity" or "PostCommodity"
    local available, deposit = apiCall(AH.CalculateCommodityDeposit, row.id, row.duration, row.qty)
    row.deposit = available and integer(deposit, 0, MAX_PRICE) and deposit or nil
    ok, needsConfirmation = sendAction(t, method, location, row.duration, row.qty, row.price)
  else
    method = confirmation and "ConfirmPostItem" or "PostItem"
    local available, deposit = apiCall(AH.CalculateItemDeposit, location, row.duration, row.qty)
    row.deposit = available and integer(deposit, 0, MAX_PRICE) and deposit or nil
    ok, needsConfirmation = sendAction(t, method, location, row.duration, 1, nil, row.price)
  end
  if ok and request == t and not confirmation and needsConfirmation == true then
    t.stage, t.at, row.state, row.reason = "confirm", clock(), "confirm", "postwarning"
  end
end

local function savePurchase(t, total)
  local row, scan = t.row, t.scan
  row.actualTotal = total
  row.actualProfit = (row.profit or 0) + (row.total - total)
  scan.spent = scan.spent + total
  scan.boughtByID[row.id] = (scan.boughtByID[row.id] or 0) + row.qty
  shopBought(row)
  ns.boughtToMail(row.id, row.qty)
  if ns.sniper then ns.sniper.shown[row.id] = nil end -- another one at that price is news again
  ns.recordBuy(row.id, row.qty, math.floor(total / row.qty + 0.5), nil, "Auction", nil, total)
  complete(t, "done")
end

-- Edit post (as TSM's): change one post's price per unit, quantity and duration before it goes up. The edit lasts
-- for this scan only; GoldCandle's own price comes back with Reset or the next scan. Limits: never under what a
-- merchant pays after the house's cut (that sale loses money against the vendor), never over 9,999,999g; at most the
-- units in your bags (your post limit does not stop an edit: it is your choice); a single gear item stays one.
ns.EDIT_MAX_PRICE = 99999999999
local EDITABLE_SKIP = { skipped = true, belowfloor = true, cap = true, noprice = true, nosearch = true, avoid = true, enough = true, stale = true }
function ns.postEditLimits(row)
  local sell = ns.vendorSell(row.id) or 0
  local minPrice = math.max(1, math.ceil(sell / ns.CUT))
  local maxQty = 1
  if row.commodity ~= false and ns.isCommodity(row.id) then
    local items = ns.bagItems(function(id) return id == row.id end)
    maxQty = math.max(1, items[row.id] and items[row.id].qty or row.qty or 1)
  end
  local rule = ns.ruleOf(row.id)
  local p = rule and ns.rulePrices(row.id, rule)
  local units, listings = ownedCounts()
  local already = (row.commodity ~= false and ns.isCommodity(row.id)) and units[row.id] or listings[row.id]
  return { minPrice = minPrice, maxPrice = ns.EDIT_MAX_PRICE, maxQty = maxQty, prices = p, rule = rule,
    room = rule and rule.cap and math.max(0, rule.cap - (already or 0)) or nil }
end

-- A row can be edited until its post is sent: rows to do, and rows kept back for a price reason.
function ns.canEditPost(row)
  local scan = ns.scan
  if not row or row.kind ~= "post" or not scan or scan.stopped or outcomeUnknown then return false end
  local inScan = false
  for _, r in ipairs(scan.rows) do if r == row then inScan = true; break end end
  if not inScan or (request and request.row == row) then return false end
  return row.state == "todo" or (row.state == "skip" and EDITABLE_SKIP[row.reason or ""] == true) or (row.state == "skip" and row.edited == true)
end

-- The price an edit starts from: the row's own, or for a row kept back (no price of its own) the lowest listing, never
-- under your floor; your usual price when nobody lists it. nil when neither is known.
function ns.editStartPrice(row)
  if row.price then return row.price end
  local rule = ns.ruleOf(row.id)
  local p = rule and ns.rulePrices(row.id, rule)
  local price = math.max(row.lowest or p and p.normal or 0, p and p.floor or 0)
  return price > 0 and price or nil
end

-- Returns true, or nil and why ("locked", "price", "qty", "duration"). Out-of-range numbers are clamped, not refused.
-- Without a price the row keeps its own (ns.editStartPrice).
function ns.editPost(row, price, qty, duration)
  if not ns.canEditPost(row) then return nil, "locked" end
  if price == nil then price = ns.editStartPrice(row) end
  if type(price) ~= "number" or ns.secret(price) then return nil, "price" end
  local commodity = row.commodity
  if commodity == nil then commodity = ns.isCommodity(row.id) end
  local rule, ruleName = ns.ruleOf(row.id)
  if not rule then return nil, "locked" end
  row.suggest = row.suggest or { state = row.state, reason = row.reason, price = row.price, qty = row.qty, duration = row.duration, commodity = row.commodity, observedAt = row.observedAt }
  row.commodity = commodity
  row.observedAt = clock() -- your own price does not go out of date while you type it
  local limits = ns.postEditLimits(row)
  price = math.floor(price + 0.5)
  row.price = math.max(limits.minPrice, math.min(limits.maxPrice, price))
  if commodity then
    qty = (type(qty) == "number" and not ns.secret(qty)) and math.floor(qty + 0.5) or row.qty or 1
    row.qty = math.max(1, math.min(limits.maxQty, qty))
  else
    row.qty = 1
  end
  duration = (type(duration) == "number" and not ns.secret(duration)) and math.floor(duration) or row.duration or rule.duration
  row.duration = math.max(1, math.min(3, duration))
  row.rule = row.rule or ruleName
  row.edited, row.deposit, row.depositKey = true, nil, nil
  row.state, row.reason = "todo", "edited"
  -- The edited row is the one the big button posts next.
  ns.scan.picked = row
  changed()
  return true
end

-- Back to GoldCandle's own price, quantity and duration for this row.
function ns.resetPost(row)
  if not row or not row.suggest or not ns.canEditPost(row) then return false end
  local s = row.suggest
  row.state, row.reason, row.price, row.qty, row.duration, row.commodity = s.state, s.reason, s.price, s.qty, s.duration, s.commodity
  row.observedAt = s.observedAt
  row.suggest, row.edited, row.deposit, row.depositKey = nil, nil, nil, nil
  if ns.scan and ns.scan.picked == row and row.state ~= "todo" then ns.scan.picked = nil end
  changed()
  return true
end

-- What the house will keep as a deposit for this post as it stands (asked again when price, quantity or duration
-- change). nil when the game cannot say.
function ns.previewDeposit(row)
  if not row or row.kind ~= "post" or not row.duration or not row.qty then return nil end
  local key = row.duration .. ":" .. row.qty
  if row.depositKey == key then return row.depositPreview end
  local deposit
  if row.commodity ~= false and ns.isCommodity(row.id) then
    local ok, v = apiCall(AH and AH.CalculateCommodityDeposit, row.id, row.duration, row.qty)
    if ok and integer(v, 0, MAX_PRICE) then deposit = v end
  else
    local bag, slot = findInBags(row)
    local location = bag and ItemLocation and ItemLocation.CreateFromBagAndSlot and ItemLocation:CreateFromBagAndSlot(bag, slot)
    if location then
      local ok, v = apiCall(AH and AH.CalculateItemDeposit, location, row.duration, row.qty)
      if ok and integer(v, 0, MAX_PRICE) then deposit = v end
    end
  end
  row.depositKey, row.depositPreview = key, deposit
  return deposit
end

-- Each protected action and confirmation is initiated from a separate click.
function ns.nextAction()
  -- A number still in Edit post's box is applied first; the next press posts it.
  if ns.commitPostEdit and ns.commitPostEdit() then changed(); return end
  local scan, row = ns.scan, current()
  if not row or not ns.ahOpen or not AH or outcomeUnknown or full or row.state == "busy" then return end
  if not row.observedAt or clock() - row.observedAt > ROW_FRESH then
    if request and request.row == row then cancelQuote() else done(row, "skip", "stale") end
    changed()
    return
  end
  if not throttleReady() then return end
  if request then
    local t = request
    if t.scan ~= scan or t.row ~= row or t.stage ~= "confirm" then return end
    if clock() - t.at > QUOTE_FRESH then cancelQuote(); changed(); return end
    if t.kind == "post" then
      post(scan, row, t)
    elseif t.kind == "commodity" then
      local hasRemaining, remaining = apiCall(AH.GetQuoteDurationRemaining)
      if hasRemaining and (ns.secret(remaining) or type(remaining) ~= "number" or remaining <= 0) then
        return abortCommodity(t, "priceunavailable")
      end
      if not pricedWithin(row, t.unit, t.total) then return abortCommodity(t, "pricemoved") end
      if not budgetAllows(scan, row, t.total) then return abortCommodity(t, "budget") end
      t.stage, t.at, row.state = "submit", clock(), "busy"
      sendAction(t, "ConfirmCommoditiesPurchase", row.id, row.qty)
    end
  elseif row.kind == "post" then
    post(scan, row)
  elseif row.kind == "cancel" then
    local currentAuction
    for _, owned in ipairs(ns.ownedAuctions or {}) do
      if owned.auctionID == row.auctionID then currentAuction = owned; break end
    end
    local supported, canCancel = apiCall(AH.CanCancelAuction, row.auctionID)
    if not currentAuction or currentAuction.id ~= row.id or currentAuction.price ~= row.price
      or currentAuction.qty ~= row.qty or (supported and canCancel == false) then
      return done(row, "failed", "gone")
    end
    local t = begin(scan, row, "cancel", "submit")
    sendAction(t, "CancelAuction", row.auctionID)
  elseif row.kind == "buy" or row.kind == "vendor" or row.kind == "shop" then
    if not pricedWithin(row, row.price, row.total) then return done(row, "skip", "pricemoved") end
    if not budgetAllows(scan, row, row.total) then return done(row, "skip", "budget") end
    if row.commodity then
      local t = begin(scan, row, "commodity", "quote")
      sendAction(t, "StartCommoditiesPurchase", row.id, row.qty)
    else
      local t = begin(scan, row, "listing", "submit")
      sendAction(t, "PlaceBid", row.auctionID, row.total)
    end
  end
  changed()
end

function ns.skipRow()
  local row = current()
  if not row or row.state == "busy" then return end
  if request and request.row == row then
    if request.kind == "commodity" then return abortCommodity(request, "skipped") end
    if request.kind == "post" then ns.forgetPost() end
    request = nil
  end
  done(row, "skip", "skipped")
end

ns.on("AUCTION_HOUSE_POST_WARNING", function()
  local t = activeRequest("post", "submit")
  if not t then return end
  t.stage, t.at, t.row.state, t.row.reason = "confirm", clock(), "confirm", "postwarning"
  changed()
end)
ns.on("AUCTION_HOUSE_POST_ERROR", function()
  local t = activeRequest("post")
  if t then complete(t, "failed", "refused") end
end)
ns.on("AUCTION_HOUSE_AUCTION_CREATED", function(auctionID)
  local t = activeRequest("post", "submit")
  if not t or not integer(auctionID, 1, MAX_PRICE) then return end
  if insideAuctionCall and (insideAuctionCall:find("Post", 1, true)) then
    updateOwnedAfterPost(t.row, auctionID)
    complete(t, "done")
    return
  end
  ns.queryOwned(function(owned)
    if request ~= t then return end
    for _, auction in ipairs(owned or {}) do
      local row = t.row
      if auction.auctionID == auctionID and auction.id == row.id and auction.qty == row.qty
        and (row.commodity or ns.variant(row.link) == ns.variant(auction.link)) then
        updateOwnedAfterPost(row, auctionID)
        complete(t, "done")
        return
      end
    end
  end)
end)

-- Posts: whoever posts (this window or the game's own Sell frame), the listing and its deposit are
-- recorded in the ledger once the house creates it. The hook reads the item before the bags update.
local pendingPosts = {}
-- The last post was called off at its warning: its details are not kept for the next one.
function ns.forgetPost() table.remove(pendingPosts) end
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
  local known = bag and ns.slotMap and ns.slotMap[bag .. ":" .. tostring(slot)]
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
ns.on("AUCTION_HOUSE_POST_ERROR", function() table.remove(pendingPosts, 1) end)
ns.on("AUCTION_HOUSE_AUCTION_CREATED", function()
  local p = table.remove(pendingPosts, 1)
  if p and ns.recordPost then ns.recordPost(p.id, p.qty, p.price or 0, p.duration, p.deposit) end
end)


ns.on("AUCTION_CANCELED", function(auctionID)
  local t = activeRequest("cancel", "submit")
  if not integer(auctionID, 1, MAX_PRICE) then return end
  for position, auction in ipairs(ns.ownedAuctions or {}) do
    if auction.auctionID == auctionID then
      if not t or t.row.auctionID ~= auctionID then ns.recordCancelled(auction.id, auction.qty) end
      table.remove(ns.ownedAuctions, position)
      break
    end
  end
  postedDeposits[auctionID] = nil
  if t and t.row.auctionID == auctionID then
    ns.recordCancelled(t.row.id, t.row.qty)
    complete(t, "done")
  end
end)

-- Native purchases are also tracked when the game returns enough context.
local purchase, bid
if hooksecurefunc and AH then
  apiCall(hooksecurefunc, AH, "StartCommoditiesPurchase", function(id, qty)
    if insideAuctionCall == "StartCommoditiesPurchase" then return end
    local t = activeRequest("commodity")
    if t then
      if t.stage == "submit" then outcomeUnknown = true end
      complete(t, "failed", "unknownoutcome")
    end
    purchase = {id = id, qty = qty, at = clock()}
  end)
  apiCall(hooksecurefunc, AH, "ConfirmCommoditiesPurchase", function(id, qty)
    if insideAuctionCall == "ConfirmCommoditiesPurchase" then return end
    local t = activeRequest("commodity")
    if t then
      if t.stage == "submit" then outcomeUnknown = true end
      complete(t, "failed", "unknownoutcome")
    end
    if purchase and purchase.id == id and purchase.qty == qty then purchase.confirmed = true end
  end)
  apiCall(hooksecurefunc, AH, "PlaceBid", function(auctionID, amount)
    if insideAuctionCall ~= "PlaceBid" then bid = {auctionID = auctionID, amount = amount, at = clock()} end
  end)
end

ns.on("COMMODITY_PRICE_UPDATED", function(unitPrice, totalPrice)
  local t = activeRequest("commodity")
  if t and (t.stage == "quote" or t.stage == "confirm") then
    if t.scan ~= ns.scan or t.scan.stopped then return abortCommodity(t, "stale") end
    local row = t.row
    if not pricedWithin(row, unitPrice, totalPrice) then return abortCommodity(t, "pricemoved") end
    if not budgetAllows(t.scan, row, totalPrice) then return abortCommodity(t, "budget") end
    t.unit, t.total, t.stage, t.at = unitPrice, totalPrice, "confirm", clock()
    row.confirmUnit, row.confirmTotal, row.state = unitPrice, totalPrice, "confirm"
    changed()
  elseif purchase and integer(unitPrice, 1, MAX_PRICE) and integer(totalPrice, 1, MAX_PRICE) then
    purchase.total = totalPrice
  end
end)
ns.on("COMMODITY_PRICE_UNAVAILABLE", function()
  purchase = nil
  local t = activeRequest("commodity")
  if t and t.stage ~= "submit" then complete(t, "failed", "priceunavailable") end
end)
ns.on("COMMODITY_PURCHASE_SUCCEEDED", function()
  local t = activeRequest("commodity", "submit")
  if t then
    purchase = nil
    savePurchase(t, t.total)
  elseif purchase and purchase.confirmed and integer(purchase.qty, 1, MAX_PRICE)
    and integer(purchase.total, 1, MAX_PRICE) and clock() - purchase.at <= QUOTE_FRESH then
    ns.boughtToMail(purchase.id, purchase.qty)
    ns.recordBuy(purchase.id, purchase.qty, math.floor(purchase.total / purchase.qty + 0.5), nil, "Auction", nil, purchase.total)
  end
  purchase = nil
end)
-- The listing you clicked was bought or taken down first: nothing was paid, so buying goes on. Any other error leaves the
-- purchase to its time limit, as it may still have gone through.
ns.on("AUCTION_HOUSE_SHOW_ERROR", function(code)
  local t = activeRequest("listing", "submit")
  local E = Enum and Enum.AuctionHouseError
  if t and E and E.ItemNotFound ~= nil and code == E.ItemNotFound then complete(t, "failed", "listinggone") end
end)
ns.on("COMMODITY_PURCHASE_FAILED", function()
  purchase = nil
  local t = activeRequest("commodity")
  if t then complete(t, "failed", "refused") end
end)
ns.on("AUCTION_HOUSE_PURCHASE_COMPLETED", function(auctionID)
  if not integer(auctionID, 1, MAX_PRICE) then return end
  local t = activeRequest("listing", "submit")
  if t and auctionID == t.row.auctionID then
    savePurchase(t, t.row.total)
  elseif bid and bid.auctionID == auctionID then
    local info = ns.auctionIndex[auctionID]
    if info and integer(bid.amount, 1, MAX_PRICE) and clock() - bid.at <= ACTION_TIMEOUT then
      ns.boughtToMail(info.id, info.qty)
      ns.recordBuy(info.id, info.qty, math.floor(bid.amount / info.qty + 0.5), nil, "Auction", nil, bid.amount)
    end
    bid = nil
  end
end)

function ns.checkBusy()
  local t = request
  if not t then return end
  local limit = t.stage == "confirm" and QUOTE_FRESH or ACTION_TIMEOUT
  if clock() - t.at <= limit then return end
  if t.stage == "submit" and (t.kind == "post" or t.kind == "cancel") then
    -- A post or cancel the house never answered (another addon scanning, lag): nothing was paid, and the next scan
    -- reads the bags and your auctions again, so the row just fails and the scan goes on.
    complete(t, "failed", "noanswer")
    ns.tell(L("The auction house did not answer. Press again to try the next row; scan again to retry this one."))
  elseif t.stage == "submit" then
    -- A purchase may have gone through: nothing more is bought until the house is reopened and shows what happened.
    outcomeUnknown = true
    complete(t, "failed", "unknownoutcome")
    ns.stopScan()
    ns.tell(L("The auction house did not answer. Close and reopen it to go on."))
  elseif t.kind == "commodity" then
    abortCommodity(t, "priceunavailable")
  else
    complete(t, "failed", "noanswer")
  end
end

-- Full scan ------------------------------------------------------------------------

function ns.fullScanReady()
  local last = ns.db().settings.lastReplicate
  local remaining = last and math.max(0, last + FULL_SCAN_COOLDOWN - ns.now()) or 0
  return not full and remaining == 0, remaining
end

function ns.startFullScan(after)
  if not ns.ahOpen or not AH or not AH.ReplicateItems or request or full or ns.searching() or ownedRequest then return false end
  local ready = ns.fullScanReady()
  if not ready then
    ns.tell(L("The whole house can be scanned once every 15 minutes."))
    return false
  end
  if not throttleReady() then return false end
  local run = {stage = "waiting", after = after, byID = {}, index = 0, askedAt = clock(), vendorDeals = {}}
  full, ns.fullScanState = run, run
  if not pcall(AH.ReplicateItems) then
    full, ns.fullScanState = nil, nil
    changed()
    return false
  end
  changed()
  return true
end

ns.on("REPLICATE_ITEM_LIST_UPDATE", function()
  if full and full.stage == "waiting" then
    local ok, count = apiCall(AH.GetNumReplicateItems)
    if not ok or not integer(count, 1, MAX_PRICE) then return end
    ns.db().settings.lastReplicate = ns.now()
    full.stage, full.count = "reading", count
    changed()
  end
end)

-- Reads the full scan a slice per frame, so a big house never freezes the game.
local SLICE = 600
function ns.fullScanStep()
  if not full then return end
  if full.stage == "waiting" and clock() - full.askedAt > FULL_SCAN_TIMEOUT then
    full, ns.fullScanState = nil, nil
    ns.tell(L("The auction house did not answer. You can retry the scan."))
    changed()
  elseif full.stage == "reading" then
    local last = math.min(full.count - 1, full.index + SLICE - 1)
    for i = full.index, last do
      local _, _, count, _, _, _, _, _, _, buyout, _, _, _, _, _, _, id = AH.GetReplicateItemInfo(i)
      if integer(id, 1, MAX_PRICE) and integer(buyout, 1, MAX_PRICE) and integer(count, 1, MAX_PRICE) then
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
    for k = full.pos + 1, stop do
      local id = full.ids[k]
      local e = ns.recordScan(id, full.byID[id], when)
      local sell = ns.vendorSell(id)
      if e and e.min and sell > 0 and e.min < sell then full.vendorDeals[id] = e.min end
    end
    full.pos = stop
    if full.pos >= #full.ids then
      local seen = {}
      for id in pairs(full.byID) do seen[id] = true end
      ns.markMissing(seen, when)
      ns.vendorDeals = full.vendorDeals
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
  if ns.sniperTick then ns.sniperTick() end
end

ns.on("AUCTION_HOUSE_SHOW", function()
  ns.ahOpen, outcomeUnknown = true, false
  ns.queryOwned(function() changed() end)
  if ns.showDocked then ns.showDocked() end
end)
ns.on("AUCTION_HOUSE_CLOSED", function()
  ns.ahOpen = false
  ns.stopScan()
  if request then complete(request, "failed", "unknownoutcome") end
  ownedRequest, purchase, bid = nil, nil, nil
  ns.auctionIndex = {}
  postedDeposits = {}
  if full then full = nil; ns.fullScanState = nil end
  if ns.hideDocked then ns.hideDocked() end
end)
