local _, ns = ...
local L = ns.L

-- Sniper and shopping lists (17 December 2026; gaps 1 and 2 of the in-game review against TSM, Blackthornes and
-- Auctionator).
--
-- Sniper: while the auction house is open and it is on, GoldCandle asks the house for the lowest price of every item
-- your groups and shopping lists buy, 100 items per question (C_AuctionHouse.SearchForItemKeys), round and round.
-- When something is listed under its buy price it chimes and opens a shopping scan of those items; each buy still
-- needs your click, as the game requires. It waits while another scan has rows to click.
--
-- Shopping lists: named lists of items, each with the most you pay per unit (an amount such as 2g50s, or a formula
-- such as 80% market) and how many you want. /gc list <name> runs the list's shopping scan; the sniper watches them too.

local BATCH = 100
local PAUSE = 2 -- seconds between two rounds when nothing was found

-- Shopping lists --------------------------------------------------------------------------------------------------

local function lists()
  local s = ns.db().settings
  if type(s.shoppingLists) ~= "table" then s.shoppingLists = {} end
  return s.shoppingLists
end
ns.shoppingLists = lists

-- The most to pay for one unit of an entry: an amount, or a formula worked out for the item now.
function ns.listLimit(id, entry)
  if type(entry) ~= "table" then return nil end
  local max = entry.max
  if type(max) == "number" then return max > 0 and max or nil end
  if type(max) == "string" then return ns.parseMoney(max) or ns.evalFormula(max, id) end
end

local function findList(name)
  if type(name) ~= "string" then return nil end
  for existing in pairs(lists()) do if existing:lower() == name:lower() then return existing end end
end

ns.findList = findList

function ns.addToList(name, item, max, qty)
  local id = ns.itemID(item) or ns.idFromName(item)
  if not id then return false, L("Unknown item: use its link (shift-click) or its exact name.") end
  if type(max) ~= "string" or max == "" then return false, L("Give the most you pay: an amount (2g50s) or a formula (80% market).") end
  if not ns.parseMoney(max) then
    local ok, err = ns.checkFormula(max)
    if not ok then return false, err end
  end
  local key = findList(name) or name
  local list = lists()[key] or {}
  lists()[key] = list
  list[id] = { max = ns.parseMoney(max) or max, qty = math.max(1, math.min(10000, math.floor(tonumber(qty) or 200))) }
  return true, key, id
end

function ns.removeFromList(name, item)
  local key = findList(name)
  if not key then return false end
  local id = ns.itemID(item) or ns.idFromName(item)
  if id then lists()[key][id] = nil end
  if not id or not next(lists()[key]) then lists()[key] = nil end
  return true
end

-- A list ready for the shopping scan: { [id] = { max, qty, value } }.
function ns.listShop(name)
  local key = findList(name)
  if not key then return nil end
  local out = {}
  for id, entry in pairs(lists()[key]) do
    local limit = ns.listLimit(id, entry)
    local left = ns.listLeft(entry, id)
    if limit and left > 0 then out[id] = { max = limit, qty = left, value = ns.market(id) or limit, list = key } end
  end
  return out, key
end

-- The item's name for chat: its name when the game has it loaded, else the link or name typed, else its number.
local function listItemName(id, typed)
  local name = ns.itemInfo(id)
  if name then return name end
  if C_Item and C_Item.RequestLoadItemDataByID then pcall(C_Item.RequestLoadItemDataByID, id) end
  if type(typed) == "string" and typed:match("%S") then return (typed:gsub("^%s+", ""):gsub("%s+$", "")) end
  local _, link = GetItemInfo and GetItemInfo(id)
  return link or ns.itemName(id)
end

-- "<item> <max> [qty]": the item is a link or the longest run of words that names an item; the max may be a formula
-- with spaces; a last whole number after it is the quantity.
function ns.splitListAdd(rest)
  local item, after
  local link = rest:match("^%s*(|c.-|H.-|h.-|h|r)")
  if link then item, after = link, rest:sub(rest:find(link, 1, true) + #link) else
    local words = {}
    for w in rest:gmatch("%S+") do words[#words + 1] = w end
    for i = #words - 1, 1, -1 do
      local name = table.concat(words, " ", 1, i)
      if ns.itemID(name) or ns.idFromName(name) then item, after = name, table.concat(words, " ", i + 1); break end
    end
    if not item then item, after = rest:match("^(.-)%s+(%S+)$") end
  end
  after = (after or ""):match("^%s*(.-)%s*$")
  local max, qty = after:match("^(.-)%s+(%d+)$")
  if not (max and max ~= "" and (ns.parseMoney(max) or ns.checkFormula(max))) then max, qty = after, nil end
  return item, max, qty
end

-- /gc list: every list; /gc list <name>: run it; /gc list <name> add <item> <max> [qty]; /gc list <name> remove <item>
function ns.listCommand(args, input)
  local name = args[2]
  if not name then
    local names = {}
    for n, l in pairs(lists()) do
      local count = 0
      for _ in pairs(l) do count = count + 1 end
      names[#names + 1] = string.format("%s (%d)", n, count)
    end
    table.sort(names)
    ns.tell(#names > 0 and (L("Shopping lists: ") .. table.concat(names, ", ")) or L("No shopping list yet. /gc list <name> add <item> <max price> [quantity]"))
    return
  end
  local action = (args[3] or ""):lower()
  if action == "add" then
    local item, max, qty = ns.splitListAdd(input:match("[Aa][Dd][Dd]%s+(.+)$") or "")
    local ok, key, id = ns.addToList(name, item, max, qty)
    if not ok then ns.tell(key) else ns.tell(string.format(L("%s added to %s."), listItemName(id, item), key)) end
  elseif action == "remove" then
    local item = input:match("[Rr][Ee][Mm][Oo][Vv][Ee]%s+(.+)$")
    ns.tell(ns.removeFromList(name, item) and L("Removed.") or L("No list with that name."))
  else
    local list, key = ns.listShop(name)
    if not list then ns.tell(L("No list with that name.")); return end
    if not ns.ahOpen then
      -- Away from the house: what the list holds, and how to run it.
      local key2 = findList(name)
      local ids = {}
      for id in pairs(lists()[key2]) do ids[#ids + 1] = id end
      table.sort(ids)
      ns.tell(string.format(L("Shopping list %s (%d items, run it at the auction house):"), key2, #ids))
      for _, id in ipairs(ids) do
        local entry = lists()[key2][id]
        local max = type(entry.max) == "number" and ns.money(entry.max) or tostring(entry.max)
        ns.tell(string.format(L("  %s: up to %s each, %d wanted"), listItemName(id), max, ns.listLeft(entry, id)))
      end
      return
    end
    if ns.runList(key) then ns.tell(string.format(L("Shopping list %s: searching."), key)) end
  end
  if ns.refresh then ns.refresh() end
end

-- Sniper ----------------------------------------------------------------------------------------------------------

ns.sniper = nil

-- Every item the sniper watches, with its buy limit now: grouped items (their rule's buy price, the same checks as
-- the buy scan) and shopping list entries.
function ns.sniperTargets()
  local out = {}
  for key in pairs(ns.db().items) do
    local id = ns.itemID(key)
    local rule = id and ns.ruleOf(id)
    local p = id and ns.rulePrices(id, rule)
    if p and p.buy > 0 and (not ns.mayBuy or ns.mayBuy(id)) and not ns.tooRare(id, rule) then
      out[id] = { max = p.buy, value = p.market or p.normal or p.buy }
    end
  end
  for name, list in pairs(lists()) do
    for id, entry in pairs(type(list) == "table" and list or {}) do
      local limit = ns.listLimit(id, entry)
      if limit and ns.listLeft(entry, id) > 0 and (not out[id] or limit > out[id].max) then out[id] = { max = limit, qty = ns.listLeft(entry, id), value = ns.market(id) or limit, list = name } end
    end
  end
  return out
end

local function busy()
  if ns.routineActive() then return true end -- the daily run keeps the window and its scan
  local scan = ns.scan
  return scan and (not scan.finished or ns.currentRow() ~= nil)
end

function ns.startSniper()
  if not ns.ahOpen then ns.tell(L("Open the auction house first.")); return end
  if not (C_AuctionHouse and C_AuctionHouse.SearchForItemKeys) then ns.tell(L("This game client has no batch search: the sniper cannot run.")); return end
  local targets = ns.sniperTargets()
  local ids = {}
  for id in pairs(targets) do ids[#ids + 1] = id end
  table.sort(ids)
  if #ids == 0 then ns.tell(L("Nothing to watch: group items or make a shopping list first.")); return end
  ns.sniper = { targets = targets, ids = ids, pos = 1, rounds = 0, hits = {}, shown = {}, found = 0, waitUntil = 0 }
  ns.tell(string.format(L("Sniper on: watching %d items, %d per question. Each buy still needs your click."), #ids, BATCH))
  if ns.refresh then ns.refresh() end
end

function ns.stopSniper()
  if not ns.sniper then return end
  ns.sniper = nil
  ns.tell(L("Sniper off."))
  if ns.refresh then ns.refresh() end
end
function ns.toggleSniper() if ns.sniper then ns.stopSniper() else ns.startSniper() end end

local function nowClock() return (GetTime and GetTime()) or (ns.now and ns.now()) or 0 end

-- Hits found in a round go to one shopping scan, with a chime.
local function flushHits(sn)
  if not next(sn.hits) or busy() then return false end
  ns.startShop(sn.hits)
  if ns.selectView then ns.selectView("shop") end
  local count = 0
  for _ in pairs(sn.hits) do count = count + 1 end
  sn.found = sn.found + count
  sn.hits = {}
  if ns.playSaleSound then ns.playSaleSound() end
  ns.tell(string.format(L("Sniper: %d items listed under your buy price. Click to buy."), count))
  return true
end

function ns.sniperTick()
  local sn = ns.sniper
  if not sn then return end
  if not ns.ahOpen then ns.sniper = nil; return end
  if ns.searching() or busy() then return end
  if nowClock() < sn.waitUntil then return end
  if sn.pos > #sn.ids then
    sn.rounds = sn.rounds + 1
    sn.pos = 1
    if not flushHits(sn) then sn.waitUntil = nowClock() + PAUSE end
    -- Prices move: limits are worked out again every 10 rounds.
    if sn.rounds % 10 == 0 then sn.targets = ns.sniperTargets() end
    return
  end
  local keys = {}
  local last = math.min(#sn.ids, sn.pos + BATCH - 1)
  for k = sn.pos, last do keys[#keys + 1] = C_AuctionHouse.MakeItemKey(sn.ids[k]) end
  sn.pos = last + 1
  ns.searchKeys(keys, function(results)
    if ns.sniper ~= sn or type(results) ~= "table" then return end
    -- A listing it already showed you (skipped, your own, over your limit) is not a new hit: only a lower price is, or
    -- one that comes back after it was gone.
    local still = {}
    for _, r in ipairs(results) do
      local t = sn.targets[r.id]
      if t and r.price <= t.max then still[r.id] = true end
    end
    for _, key in ipairs(keys) do if not still[key.itemID] then sn.shown[key.itemID] = nil end end
    for _, r in ipairs(results) do
      local t = sn.targets[r.id]
      if t and r.price <= t.max and r.price < (sn.shown[r.id] or math.huge) then
        sn.shown[r.id] = r.price
        sn.hits[r.id] = { max = t.max, qty = t.qty, value = t.value, deal = not t.list, list = t.list }
      end
    end
    if next(sn.hits) then flushHits(sn) end
  end)
end

function ns.sniperStatus()
  local sn = ns.sniper
  if not sn then return nil end
  return string.format(L("Sniper on: round %d, %d of %d items, %d found."), sn.rounds + 1, math.min(sn.pos - 1, #sn.ids), #sn.ids, sn.found)
end

ns.on("AUCTION_HOUSE_CLOSED", function() ns.sniper = nil end)
