-- Inventory: what every character holds in bags, bank, mail and on the auction house,
-- remembered between sessions so alts count when they are logged out.
local _, ns = ...

local function bagIDs(kind)
  local ids = {}
  local E = Enum and Enum.BagIndex
  if kind == "bags" then
    for i = 0, (NUM_TOTAL_EQUIPPED_BAG_SLOTS or NUM_BAG_SLOTS or 4) do ids[#ids + 1] = i end
    if E and E.ReagentBag and E.ReagentBag > (NUM_BAG_SLOTS or 4) and E.ReagentBag > ids[#ids] then ids[#ids + 1] = E.ReagentBag end
  else
    local seen = {}
    local function add(id) if type(id) == "number" and not seen[id] then seen[id] = true; ids[#ids + 1] = id end end
    if E then
      for name, id in pairs(E) do
        if type(name) == "string" and (name == "Bank" or name == "Reagentbank" or name:match("^BankBag_%d+$") or name:match("^CharacterBankTab_%d+$")) then add(id) end
      end
    end
    if #ids == 0 then
      add(BANK_CONTAINER or -1)
      for i = (NUM_BAG_SLOTS or 4) + 1, (NUM_BAG_SLOTS or 4) + (NUM_BANKBAGSLOTS or 7) do add(i) end
    end
    table.sort(ids)
  end
  return ids
end
ns.bagIDs = bagIDs

local function slotInfo(bag, slot)
  if C_Container and C_Container.GetContainerItemInfo then
    local info = C_Container.GetContainerItemInfo(bag, slot)
    if type(info) == "table" then return info.itemID, info.stackCount, info.isBound, info.hyperlink end
    return nil
  end
end
ns.slotInfo = slotInfo

local function numSlots(bag)
  if C_Container and C_Container.GetContainerNumSlots then return C_Container.GetContainerNumSlots(bag) or 0 end
  return 0
end
ns.numSlots = numSlots

-- What sat in each bag slot at the last scan: a post hook reads it, because the item may already
-- be gone from the slot when the hook runs.
ns.slotMap = {}

function ns.scanContainers(kind)
  local counts = {}
  for _, bag in ipairs(bagIDs(kind)) do
    for slot = 1, numSlots(bag) do
      local id, count, bound, link = slotInfo(bag, slot)
      if kind == "bags" then ns.slotMap[bag .. ":" .. slot] = id and { id = id, link = link, count = count or 1 } or nil end
      -- Bound items can never be sold: they are not stock.
      if id and not bound and not ns.secret(id) then
        counts[id] = (counts[id] or 0) + (count or 1)
      end
    end
  end
  ns.char()[kind] = counts
  if ns.trackStockSince then ns.trackStockSince() end
  return counts
end

-- Unbound items of a set in the bags, with where they are (for posting).
function ns.bagItems(filter)
  local found = {}
  for _, bag in ipairs(bagIDs("bags")) do
    for slot = 1, numSlots(bag) do
      local id, count, bound, link = slotInfo(bag, slot)
      if id and not bound and (not filter or filter(id)) then
        local f = found[id]
        if not f then f = { id = id, qty = 0, slots = {} }; found[id] = f end
        f.qty = f.qty + (count or 1)
        f.slots[#f.slots + 1] = { bag = bag, slot = slot, count = count or 1, link = link }
      end
    end
  end
  return found
end

function ns.scanMail()
  local counts = {}
  local n = GetInboxNumItems and GetInboxNumItems() or 0
  for i = 1, n do
    for j = 1, (ATTACHMENTS_MAX_RECEIVE or 16) do
      local name, id, _, count = GetInboxItem(i, j)
      if id and not ns.secret(id) then
        counts[id] = (counts[id] or 0) + (count or 1)
        if type(name) == "string" and not ns.secret(name) then ns.db().names[name] = id end
      end
    end
  end
  ns.char().mail = counts
  if ns.trackStockSince then ns.trackStockSince() end
end

-- Owned auctions, kept as id -> quantity plus the full list for the cancel scan.
function ns.readOwnedAuctions()
  local list, counts = {}, {}
  local AH = C_AuctionHouse
  if not AH or not AH.GetNumOwnedAuctions then return list end
  for i = 1, AH.GetNumOwnedAuctions() or 0 do
    local info = AH.GetOwnedAuctionInfo(i)
    if type(info) == "table" and info.itemKey and info.status == 0 then
      local id = info.itemKey.itemID
      list[#list + 1] = { auctionID = info.auctionID, id = id, qty = info.quantity or 1, price = info.buyoutAmount, link = info.itemLink, timeLeft = info.timeLeftSeconds }
      counts[id] = (counts[id] or 0) + (info.quantity or 1)
    end
  end
  ns.char().auctions = counts
  ns.char().auctionsAt = ns.now()
  ns.ownedAuctions = list
  if ns.trackStockSince then ns.trackStockSince() end
  return list
end

-- How many of an item every character has, by place. Returns total, { [charKey] = { bags=, bank=, mail=, auctions= } }.
function ns.holdings(id)
  id = ns.itemID(id)
  local total, by = 0, {}
  for key, c in pairs(ns.db().chars) do
    for _, where in ipairs({ "bags", "bank", "mail", "auctions" }) do
      local n = type(c[where]) == "table" and c[where][id] or nil
      if n and n > 0 then
        by[key] = by[key] or {}
        by[key][where] = n
        total = total + n
      end
    end
  end
  return total, by
end

-- Money on every character.
function ns.recordMoney()
  local money = GetMoney and GetMoney()
  if type(money) ~= "number" or ns.secret(money) then return end
  ns.char().money = money
  if ns.recordGold then ns.recordGold(ns.charKey(), money) end
end

local bagsDirty = false
ns.on("BAG_UPDATE_DELAYED", function() bagsDirty = true; ns.after(0.5, function() if bagsDirty then bagsDirty = false; ns.scanContainers("bags") end end) end)
ns.on("PLAYER_LOGIN", function() ns.after(2, function() ns.scanContainers("bags"); ns.recordMoney() end) end)
ns.on("BANKFRAME_OPENED", function() ns.after(0.3, function() ns.scanContainers("bank") end) end)
ns.on("PLAYERBANKSLOTS_CHANGED", function() ns.after(0.3, function() ns.scanContainers("bank") end) end)
ns.on("MAIL_INBOX_UPDATE", function() ns.scanMail() end)
ns.on("PLAYER_MONEY", function() ns.recordMoney() end)
ns.on("OWNED_AUCTIONS_UPDATED", function() ns.readOwnedAuctions() end)
