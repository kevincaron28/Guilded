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

local locations = { "bags", "bank", "mail", "auctions" }

local function number(value, minimum)
  return not ns.secret(value) and type(value) == "number" and value >= minimum
    and value < math.huge and value % 1 == 0
end

local function slotInfo(bag, slot)
  if not (C_Container and C_Container.GetContainerItemInfo) then return nil, nil, nil, nil, false end
  local ok, info = pcall(C_Container.GetContainerItemInfo, bag, slot)
  if not ok or ns.secret(info) then return nil, nil, nil, nil, false end
  if info == nil then return nil, nil, nil, nil, true end
  if type(info) ~= "table" then return nil, nil, nil, nil, false end
  local id, count, bound, link = info.itemID, info.stackCount, info.isBound, info.hyperlink
  if not number(id, 1) or not number(count, 1) then return nil, nil, nil, nil, false end
  if ns.secret(bound) or type(bound) ~= "boolean" then bound = nil end
  if ns.secret(link) or type(link) ~= "string" then link = nil end
  return id, count, bound, link, true
end
ns.slotInfo = slotInfo

local function numSlots(bag)
  if not (C_Container and C_Container.GetContainerNumSlots) then return 0, false end
  local ok, value = pcall(C_Container.GetContainerNumSlots, bag)
  if not ok or not number(value, 0) then return 0, false end
  return value, true
end
ns.numSlots = numSlots

-- What sat in each bag slot at the last scan: a post hook reads it, because the item may already
-- be gone from the slot when the hook runs.
ns.slotMap = {}

local function recordSnapshot(kind, counts)
  local char = ns.char()
  char[kind] = counts
  char[kind .. "At"] = ns.now()
  ns.inventoryRevision = (ns.inventoryRevision or 0) + 1
  if ns.trackStockSince then ns.trackStockSince() end
  if ns.refresh then ns.refresh() end
end

function ns.scanContainers(kind)
  local counts, slots, slotMap = {}, 0, {}
  for _, bag in ipairs(bagIDs(kind)) do
    local count, available = numSlots(bag)
    if not available then return nil end
    slots = slots + count
    for slot = 1, count do
      local id, quantity, bound, link, readable = slotInfo(bag, slot)
      if not readable then return nil end
      if kind == "bags" then slotMap[bag .. ":" .. slot] = id and { id = id, link = link, count = quantity } or nil end
      -- Bound items can never be sold: they are not stock.
      if id and bound ~= true then counts[id] = (counts[id] or 0) + quantity end
    end
  end
  -- The backpack and a loaded bank have slots even when empty.
  if slots == 0 then return nil end
  if kind == "bags" then ns.slotMap = slotMap end
  recordSnapshot(kind, counts)
  return counts
end

-- Post candidates must come from readable slots with explicit unbound status.
function ns.bagItems(filter)
  local found = {}
  for _, bag in ipairs(bagIDs("bags")) do
    for slot = 1, numSlots(bag) do
      local id, count, bound, link = slotInfo(bag, slot)
      if id and bound == false and (not filter or filter(id)) then
        local item = found[id]
        if not item then
          item = { id = id, qty = 0, slots = {} }
          found[id] = item
        end
        item.qty = item.qty + count
        item.slots[#item.slots + 1] = { bag = bag, slot = slot, count = count, link = link }
      end
    end
  end
  return found
end

function ns.scanMail()
  if not (GetInboxNumItems and GetInboxItem) then return nil end
  local n, total = GetInboxNumItems()
  if not number(n, 0) or (total ~= nil and (not number(total, n) or total > n)) then return nil end
  local counts, names = {}, {}
  for i = 1, n do
    for j = 1, (ATTACHMENTS_MAX_RECEIVE or 16) do
      local ok, name, id, _, count = pcall(GetInboxItem, i, j)
      if not ok or ns.secret(name) or ns.secret(id) or ns.secret(count) then return nil end
      if name or id then
        if not number(id, 1) or not number(count, 1) then return nil end
        counts[id] = (counts[id] or 0) + count
        if type(name) == "string" then names[name] = id end
      end
    end
  end
  local db = ns.db()
  for name, id in pairs(names) do db.names[name] = id end
  recordSnapshot("mail", counts)
  return counts
end

-- A partial owned-auction response cannot replace the previous snapshot.
function ns.readOwnedAuctions()
  local list, counts, sold = {}, {}, {}
  local AH = C_AuctionHouse
  if not (AH and AH.GetNumOwnedAuctions and AH.GetOwnedAuctionInfo) then return list end
  local ok, n = pcall(AH.GetNumOwnedAuctions)
  if not ok or not number(n, 0) then return list end
  for i = 1, n do
    local read, info = pcall(AH.GetOwnedAuctionInfo, i)
    if not read or ns.secret(info) or type(info) ~= "table" or not number(info.status, 0) then return {} end
    if info.status == 0 then
      local itemKey = info.itemKey
      if ns.secret(itemKey) or type(itemKey) ~= "table" then return {} end
      local id, quantity, auctionID = itemKey.itemID, info.quantity, info.auctionID
      if not number(id, 1) or not number(quantity, 1) or not number(auctionID, 1) then return {} end
      list[#list + 1] = {
        auctionID = auctionID, id = id, qty = quantity,
        price = number(info.buyoutAmount, 0) and info.buyoutAmount or nil,
        link = not ns.secret(info.itemLink) and info.itemLink or nil,
        timeLeft = number(info.timeLeftSeconds, 0) and info.timeLeftSeconds or nil,
      }
      counts[id] = (counts[id] or 0) + quantity
    elseif info.status == 1 then
      -- Sold: the gold is on its way by mail.
      local itemKey = info.itemKey
      local id = type(itemKey) == "table" and not ns.secret(itemKey) and itemKey.itemID
      if number(id, 1) then
        sold[#sold + 1] = { id = id, q = number(info.quantity, 1) and info.quantity or 1, p = number(info.buyoutAmount, 0) and info.buyoutAmount or nil }
      end
    end
  end
  recordSnapshot("auctions", counts)
  ns.ownedAuctions = list
  -- Kept per character for the Auctions tab, which also shows the listings of characters logged out.
  local nowT, saved = ns.now(), {}
  for _, a in ipairs(list) do
    saved[#saved + 1] = { id = a.id, q = a.qty, p = a.price, link = a.link, exp = a.timeLeft and (nowT + a.timeLeft) or nil }
  end
  ns.char().listings = { at = nowT, list = saved, sold = sold }
  if ns.trackStockSince then ns.trackStockSince() end
  return list
end

-- What you win at the auction house waits in this character's mailbox: it counts as held at once, so a shopping list does
-- not buy it a second time. The next look at the mailbox replaces this with what is really there.
function ns.boughtToMail(id, qty)
  id = ns.itemID(id)
  if not id or not number(qty, 1) then return end
  local mail = ns.char().mail
  mail[id] = (number(mail[id], 0) and mail[id] or 0) + qty
  ns.inventoryRevision = (ns.inventoryRevision or 0) + 1
end

local function compatible(key, char, playerKey, realm, faction)
  if key == playerKey then return true end
  if realm == "Unknown" or faction == "Neutral" or type(char.realm) ~= "string" then return false end
  return char.realm == realm and char.faction == faction
end

-- Scope "house" requires a verified realm and faction for alternate characters.
-- The default retains account-wide counts for callers such as the resale ledger.
function ns.holdings(id, scope)
  id = ns.itemID(id)
  if not id then return 0, {}, {} end
  local total, by, ages = 0, {}, {}
  local playerKey, realm, faction
  if scope == "house" then playerKey, realm, faction = ns.charKey(), ns.realmName(), ns.faction() end
  for key, char in pairs(ns.db().chars) do
    if type(char) == "table" and (scope ~= "house" or compatible(key, char, playerKey, realm, faction)) then
      for _, where in ipairs(locations) do
        local quantity = type(char[where]) == "table" and char[where][id]
        if number(quantity, 1) then
          by[key] = by[key] or {}
          ages[key] = ages[key] or {}
          by[key][where] = quantity
          ages[key][where] = char[where .. "At"]
          total = total + quantity
        end
      end
    end
  end
  return total, by, ages
end

function ns.houseStock()
  local quantities = {}
  local playerKey, realm, faction = ns.charKey(), ns.realmName(), ns.faction()
  for key, char in pairs(ns.db().chars) do
    if type(char) == "table" and compatible(key, char, playerKey, realm, faction) then
      for _, where in ipairs(locations) do
        for id, quantity in pairs(type(char[where]) == "table" and char[where] or {}) do
          if number(id, 1) and number(quantity, 1) then quantities[id] = (quantities[id] or 0) + quantity end
        end
      end
    end
  end
  return quantities
end

function ns.recordMoney()
  local money = GetMoney and GetMoney()
  if not number(money, 0) then return end
  ns.char().money = money
  if ns.recordGold then ns.recordGold(ns.charKey(), money) end
end

local bagsPending, bankOpen, bankPending, mailOpen
ns.on("BAG_UPDATE_DELAYED", function()
  if bagsPending then return end
  bagsPending = true
  ns.after(0.5, function() bagsPending = false; ns.scanContainers("bags") end)
end)
ns.on("PLAYER_LOGIN", function() ns.after(2, function() ns.scanContainers("bags"); ns.recordMoney() end) end)
local function bankChanged()
  if not bankOpen or bankPending then return end
  bankPending = true
  ns.after(0.3, function()
    bankPending = false
    if bankOpen then ns.scanContainers("bank") end
  end)
end
ns.on("BANKFRAME_OPENED", function() bankOpen = true; bankChanged() end)
ns.on("BANKFRAME_CLOSED", function() bankOpen = false end)
ns.on("PLAYERBANKSLOTS_CHANGED", bankChanged)
ns.on("MAIL_SHOW", function() mailOpen = true end)
ns.on("MAIL_CLOSED", function() mailOpen = false end)
ns.on("MAIL_INBOX_UPDATE", function() if mailOpen then ns.scanMail() end end)
ns.on("PLAYER_MONEY", function() ns.recordMoney() end)
ns.on("OWNED_AUCTIONS_UPDATED", function() if ns.ahOpen then ns.readOwnedAuctions() end end)
