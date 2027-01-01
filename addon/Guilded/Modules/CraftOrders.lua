-- Crafting orders (docs/plans/CRAFTING_ORDERS.md): the guild's craft requests on the Crafting page of the
-- Guilded window. Search an item, press Request; crafters claim and finish in game.
--
--   Discord -> game  The companion writes GuildedOrders (open, claimed, and done in the last day) next to
--                    the standings. A member whose copy came from the companion shares it with the guild
--                    (GuildedOrd addon messages), so members without the companion see the orders too.
--   game -> Discord  Claim, Done and Give back are saved in db.craftOrders.actions and uploaded by your
--                    companion; the bot applies them like the Discord buttons, updates the forum post and
--                    DMs the requester. They are also said on GUILD, so a guildmate's companion carries
--                    them for crafters without one.
--   Requests (9.2)   Search an item on the Crafting page and press Request: it is saved in db.craftOrders.requests,
--                    said once on GUILD (NEW|...: crafters who can make it see it at once) and uploaded by your
--                    companion; the bot creates the Discord request. Guildmates' companions also carry it
--                    (db.craftOrders.heardRequests). Cancel is an action like Claim and Done. The feed's `ref`
--                    ties the in-game row to the real order once Discord has it.
--
-- The page shows the orders whose recipe this character knows (from the profession scan, Recipes.lua),
-- with the reagents and what is in your bags; "Show all" lists the rest. On by default: officers turn
-- it off with /config craft orders in Discord; each member turns off the login line with the Order
-- alerts button or /guilded orders alerts off. Plain Guilded frames only: safe in combat.
local addonName, ns = ...
ns = ns or {}

local PREFIX = "GuildedOrd"
local PART = 190
local MAX_PARTS = 80
local MAX_ORDERS = 500
local COOLDOWN = 60
local KEEP = 3 * 86400
local MAX_HEARD = 200

local orders = {}
ns.craftOrders = orders
-- Skin.lua (and Util.lua) give ns.skinned; without them a frame keeps the game's look.
if not ns.skinned then ns.skinned = function(_, frame) return frame end end

local function L(text) return ns.L and ns.L(text) or text end
local function clock() return (GetServerTime and GetServerTime()) or (time and time()) or 0 end
local function secret(value) return ns.isSecret and ns.isSecret(value) end
local function fold(text) return string.lower(tostring(text or "")) end
-- Cut on a UTF-8 character boundary (accented item names), and make free text safe: no control characters or bars.
local function cut(text, max)
  text = tostring(text or "")
  if ns.util and ns.util.truncate then return ns.util.truncate(text, max) end
  return string.sub(text, 1, max)
end
local function cleanText(text, max)
  local plain = (string.gsub(tostring(text or ""), "[|%c]", " "))
  return cut(string.match(plain, "^%s*(.-)%s*$") or "", max)
end
local SETTLE_AFTER = 6 * 3600   -- a request the feed never showed is settled once a feed this much newer still lacks it
local ALERT_GAP = 30            -- seconds between two chat alerts for the same sender
local PER_SENDER = 5            -- heard requests kept per sender

-- A profession as the one English name every client agrees on (Util.lua): a French "Cuisine" is "Cooking".
local function canonProfession(text)
  if type(text) ~= "string" or text == "" then return text end
  return ns.util and ns.util.professionName and ns.util.professionName(text) or text
end

local function state()
  local db = ns.getDb and ns.getDb()
  if not db then return nil end
  db.craftOrders = type(db.craftOrders) == "table" and db.craftOrders or {}
  local s = db.craftOrders
  s.actions = type(s.actions) == "table" and s.actions or {}
  s.heard = type(s.heard) == "table" and s.heard or {}
  s.requests = type(s.requests) == "table" and s.requests or {}
  s.heardRequests = type(s.heardRequests) == "table" and s.heardRequests or {}
  s.favourites = type(s.favourites) == "table" and s.favourites or {}   -- starred recipes, kept on this PC: { { id, key, name, prof } }
  s.recent = type(s.recent) == "table" and s.recent or {}               -- the last 10 searched or requested, newest first
  s.received = type(s.received) == "table" and s.received or {}   -- [order id] = when the requester pressed Mark received
  return s
end

-- The name this character signs its actions with: the full Forever name when known.
function orders.myName()
  local me = ns.playerName and ns.playerName()
  if not me then return nil end
  return ns.displayName and ns.displayName(me) or me
end

local function isMe(name)
  if type(name) ~= "string" or name == "" then return false end
  local me = ns.playerName and ns.playerName()
  if not me then return false end
  local wanted = fold(name)
  local short = string.match(me, "^([^%-]+)") or me
  return wanted == fold(me) or wanted == fold(short) or wanted == fold(orders.myName())
end

-- ---------------------------------------------------------------------
-- What to show: the companion's copy, or a guildmate's when that one is newer.
-- ---------------------------------------------------------------------
local function fromCompanion()
  local file = rawget(_G, "GuildedOrders")
  if type(file) ~= "table" or type(file.at) ~= "string" then return nil end
  return file
end

function orders.current()
  local file, s = fromCompanion(), state()
  local relayed = s and type(s.relayed) == "table" and type(s.relayed.at) == "string" and s.relayed or nil
  if file and (not relayed or file.at >= relayed.at) then
    return { at = file.at, off = file.off == true, orders = type(file.orders) == "table" and file.orders or {}, source = "companion" }
  end
  if relayed then
    return { at = relayed.at, off = relayed.off == true, orders = relayed.orders or {}, source = "guild", from = relayed.from }
  end
  return nil
end

local function findOrder(id)
  local current = orders.current()
  for _, order in ipairs(current and current.orders or {}) do
    if order.id == id then return order, current end
  end
  return nil, current
end

-- This character's recipes: [key] = profession (Recipes.lua's book, keyed by item id or minus a spell id).
function orders.myRecipes()
  local book = ns.recipes and ns.recipes.book and ns.recipes.book()
  local me = ns.playerName and ns.playerName()
  local known = {}
  for profession, entry in pairs(book and me and book.people[me] or {}) do
    for _, key in ipairs(type(entry) == "table" and entry.keys or {}) do known[key] = profession end
  end
  return known
end

-- A waiting action counts as done once the orders show it (or show the order taken by someone else).
local function reflected(action, order)
  if not order then return true end
  if action.action == "claim" then return order.status ~= "OPEN" end
  if action.action == "done" then return order.status == "DONE" or (order.status == "CLAIMED" and order.character ~= "" and order.character ~= nil and not isMe(order.character)) end
  if action.action == "release" then return order.status ~= "CLAIMED" or not isMe(order.character) end
  if action.action == "cancel" then return order.status ~= "OPEN" and order.status ~= "CLAIMED" end
  return true
end

function orders.prune()
  local s = state()
  if not s then return end
  local current, now = orders.current(), clock()
  for id, action in pairs(s.actions) do
    local order = findOrder(id)
    if type(action) ~= "table" or now - (tonumber(action.at) or 0) > KEEP
      or (current and current.source == "companion" and reflected(action, order))
      or (current and not order and type(action.ordersAt) == "string" and current.at > action.ordersAt) then
      s.actions[id] = nil
    end
  end
  local count = 0
  for key, action in pairs(s.heard) do
    if type(action) ~= "table" or now - (tonumber(action.at) or 0) > KEEP then s.heard[key] = nil else count = count + 1 end
  end
  -- Requests made in game: kept for the companion for three days (the bot keeps the order itself). A request whose
  -- order Discord showed (this player's, by name) and that has left the feed since is finished or cancelled: settled.
  -- One the feed never showed is settled once a feed 6 hours newer than it still lacks it (the upload had its chance).
  local feedRefs = {}
  for _, order in ipairs(current and current.orders or {}) do
    if order.ref and order.ref ~= "" and isMe(order.by) then feedRefs[order.ref] = true end
  end
  local feedAt = current and ns.util and ns.util.isoEpoch and ns.util.isoEpoch(current.at)
  -- Only the companion's own feed proves an upload had its chance; a guildmate's relayed feed may be newer without ever
  -- having heard of this request (and its ORDREFS may not be applied yet), so it settles nothing by absence alone.
  local ownFeed = current and current.source == "companion"
  local feedHasRefs = false
  for _, order in ipairs(current and current.orders or {}) do if order.ref and order.ref ~= "" then feedHasRefs = true; break end end
  for ref, request in pairs(s.requests) do
    if type(request) ~= "table" or now - (tonumber(request.at) or 0) > KEEP then s.requests[ref] = nil
    elseif feedRefs[ref] then
      if not request.seenFeed then request.seenFeed = current.at end
    elseif request.seenFeed and current and current.at >= request.seenFeed and (ownFeed or feedHasRefs) then s.requests[ref] = nil
    elseif ownFeed and feedAt and feedAt > (tonumber(request.at) or 0) + SETTLE_AFTER then s.requests[ref] = nil end
  end
  for id, at in pairs(s.received) do if type(at) ~= "number" or now - at > KEEP then s.received[id] = nil end end
  local heardCount = 0
  for key, request in pairs(s.heardRequests) do
    if type(request) ~= "table" or now - (tonumber(request.at) or 0) > KEEP then s.heardRequests[key] = nil else heardCount = heardCount + 1 end
  end
  while heardCount > 60 do
    local oldestKey, oldestAt
    for key, request in pairs(s.heardRequests) do if not oldestAt or request.at < oldestAt then oldestKey, oldestAt = key, request.at end end
    s.heardRequests[oldestKey] = nil
    heardCount = heardCount - 1
  end
  while count > MAX_HEARD do
    local oldestKey, oldestAt
    for key, action in pairs(s.heard) do if not oldestAt or action.at < oldestAt then oldestKey, oldestAt = key, action.at end end
    s.heard[oldestKey] = nil
    count = count - 1
  end
end

-- The order as this player sees it: their waiting action applied on top of what Discord said.
function orders.view(order)
  local s = state()
  local action = s and s.actions[order.id]
  local status, mine = order.status, isMe(order.character)
  if action then
    if action.action == "claim" then status, mine = "CLAIMED", true
    elseif action.action == "done" then status, mine = "DONE", true
    elseif action.action == "release" then status, mine = "OPEN", false
    elseif action.action == "cancel" then status = "CANCELLED" end
  end
  return { status = status, mine = mine, waiting = action ~= nil }
end

-- An order this player asked for: the requester is this character (a copied ref alone proves nothing).
function orders.isMyRequest(order)
  return isMe(order.by)
end

-- Does a requester name from Discord (order.by) name the sender of a heard request?
local function sameRequester(by, sender)
  local wanted = fold(by)
  if wanted == "" or type(sender) ~= "string" then return false end
  local shown = ns.displayName and ns.displayName(sender) or sender
  return wanted == fold(sender) or wanted == fold(shown) or wanted == fold(string.match(shown, "^(%S+)") or shown)
end

-- Orders for the page: this character's recipes first (orders asked of you on top), then, with `all`, the rest.
function orders.list(all)
  local current = orders.current()
  if not current or current.off then return {} end
  local known, rows = orders.myRecipes(), {}
  for _, order in ipairs(current.orders) do
    local view = orders.view(order)
    local canCraft = order.key and known[order.key] ~= nil or false
    local forMe = isMe(order.asked)
    local open = view.status == "OPEN" or (view.status == "CLAIMED" and view.mine) or (view.status == "DONE" and view.mine and view.waiting)
    if open and (all or canCraft or forMe or view.mine) then
      rows[#rows + 1] = { order = order, view = view, canCraft = canCraft, forMe = forMe }
    end
  end
  table.sort(rows, function(a, b)
    local function rank(row) return (row.view.mine and 0) or (row.forMe and 1) or (row.canCraft and 2) or 3 end
    if rank(a) ~= rank(b) then return rank(a) < rank(b) end
    return (tonumber(a.order.at) or 0) < (tonumber(b.order.at) or 0)
  end)
  return rows
end

-- (9.5.4) How many of an item (by numeric id) you carry: bags, and the bank when the game knows it. GetItemCount was nil for some
-- ids on WoW Forever (the row showed "?/1 Lion Meat"), so a nil answer falls back to counting the bag slots; never nil.
local function bagItemCount(id)
  local container = C_Container
  local slots = (container and container.GetContainerNumSlots) or GetContainerNumSlots
  local itemId = (container and container.GetContainerItemID) or GetContainerItemID
  local info = container and container.GetContainerItemInfo
  if not (slots and itemId) then return 0 end
  local total = 0
  for bag = 0, 4 do
    for slot = 1, (slots(bag) or 0) do
      if itemId(bag, slot) == id then
        local stack = 1
        if info then
          local ok, result = pcall(info, bag, slot)
          if ok and type(result) == "table" then stack = tonumber(result.stackCount) or 1 end
        elseif GetContainerItemInfo then
          local ok, _, count = pcall(GetContainerItemInfo, bag, slot)
          if ok then stack = tonumber(count) or 1 end
        end
        total = total + stack
      end
    end
  end
  return total
end
function orders.haveCount(id)
  id = tonumber(id)
  if not id then return 0 end
  local count
  if GetItemCount then
    local ok, value = pcall(GetItemCount, id, true)
    if ok and type(value) == "number" then count = value end
  end
  if count == nil then count = bagItemCount(id) end
  return count
end

-- Reagents of a recipe you know, times the order's count, with what is in your bags (and bank).
function orders.reagents(order)
  -- (9.5.2) Your own profession scan first, else the reagents shipped with the addon (Data/Reagents.lua).
  local mats = ns.recipes and ns.recipes.matsFor and order.key and ns.recipes.matsFor(order.key)
  if type(mats) ~= "table" then return nil end
  local rows = {}
  for _, mat in ipairs(mats) do
    local need = (tonumber(mat.count) or 1) * math.max(1, tonumber(order.qty) or 1)
    local have = orders.haveCount(mat.id)
    -- The game's name when it knows the item (a scan saved "item 2840" before the item was cached).
    local name = ns.recipes and ns.recipes.reagentName and ns.recipes.reagentName(mat.id, mat.name) or mat.name
    rows[#rows + 1] = { id = mat.id, name = name or ("item " .. tostring(mat.id)), need = need, have = have }
  end
  return rows
end

local function send(text)
  if not (IsInGuild and IsInGuild()) or not ns.comm then return end
  local key = ns.currentGuildKey and ns.currentGuildKey() or nil
  ns.comm.send(PREFIX, text, "GUILD", nil, function() return (ns.currentGuildKey and ns.currentGuildKey() or nil) == key end, "hold-in-instance")
end

local function sayAction(action)
  send(string.format("ACT|%s|%s|%d|%s", action.order, action.action, tonumber(action.at) or 0, (string.gsub(tostring(action.character or ""), "|", ""))))
end

-- Claim, Done or Give back. Returns the saved action, or nil and why.
function orders.act(id, action)
  local order, current = findOrder(id)
  if not order then return nil, L("That order is no longer open.") end
  if current.off then return nil, L("Your officers turned crafting orders off.") end
  local s, me = state(), orders.myName()
  if not s or not me then return nil, L("Guilded is not ready yet.") end
  local view = orders.view(order)
  if action == "claim" then
    if view.status ~= "OPEN" then return nil, L("Someone already took that order.") end
  elseif action == "done" then
    if view.status == "DONE" then return nil, L("That order is already done.") end
    if view.status == "CLAIMED" and not view.mine and order.character and order.character ~= "" then return nil, L("Someone already took that order.") end
  elseif action == "cancel" then
    if not orders.isMyRequest(order) then return nil, L("Only the member who asked can cancel a request.") end
    if view.status ~= "OPEN" and view.status ~= "CLAIMED" then return nil, L("That order is no longer open.") end
  elseif action == "release" then
    if view.status ~= "CLAIMED" or not view.mine then return nil, L("Only the crafter who took an order can give it back.") end
    -- Giving back a claim that never reached Discord: just forget it.
    local waiting = s.actions[id]
    if waiting and waiting.action == "claim" then
      s.actions[id] = nil
      if ns.onOrdersChange then pcall(ns.onOrdersChange) end
      return waiting
    end
  else
    return nil, L("Guilded is not ready yet.")
  end
  local row = { order = id, action = action, character = me, at = clock(), ordersAt = current.at }
  s.actions[id] = row
  sayAction(row)
  if action == "cancel" and order.ref and s.requests[order.ref] then s.requests[order.ref] = nil end   -- cancelled: no longer waiting to be uploaded
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
  return row
end

-- A request that has not reached Discord (as far as this addon knows): taken back, so it is no longer said or uploaded.
-- If Discord got it anyway, its order shows up in the feed and can be cancelled like any other.
function orders.cancelPending(ref)
  local s = state()
  if not (s and type(ref) == "string" and s.requests[ref]) then return false end
  s.requests[ref] = nil
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
  return true
end

-- ---------------------------------------------------------------------
-- Sharing the orders with guildmates and hearing their actions.
-- ---------------------------------------------------------------------
local function encode(value)
  return (string.gsub(tostring(value or ""), "[%%;\r\n|]", function(c) return string.format("%%%02X", string.byte(c)) end))
end
local function decode(value)
  return (string.gsub(value, "%%(%x%x)", function(hex) return string.char(tonumber(hex, 16)) end))
end
local STATUS = { OPEN = "O", CLAIMED = "C", DONE = "D" }
local STATUS_BACK = { O = "OPEN", C = "CLAIMED", D = "DONE" }

-- One line per order: id;key;qty;status;at;mats;item;by;crafter;character;asked;prof;note (notes cut to 80).
function orders.encode(current)
  if current.off then return "X" end
  -- At most MAX_ORDERS and at most MAX_PARTS of text: the newest orders are chosen, and they keep their own order.
  local function lineOf(o)
    return table.concat({ encode(o.id), tonumber(o.key) or 0, tonumber(o.qty) or 1, STATUS[o.status] or "O", tonumber(o.at) or 0, o.mats and 1 or 0,
      encode(o.item), encode(o.by), encode(o.crafter), encode(o.character), encode(o.asked), encode(o.prof), encode(string.sub(tostring(o.note or ""), 1, 80)) }, ";")
  end
  local list = current.orders or {}
  local all, byAge = {}, {}
  for index, o in ipairs(list) do all[index] = lineOf(o); byAge[index] = index end
  table.sort(byAge, function(x, y)
    local ax, ay = tonumber(list[x].at) or 0, tonumber(list[y].at) or 0
    if ax ~= ay then return ax > ay end
    return x < y
  end)
  local chosen, size, count = {}, 0, 0
  for _, index in ipairs(byAge) do
    if count >= MAX_ORDERS or size + #all[index] + 1 > PART * MAX_PARTS then break end
    chosen[index] = true; size = size + #all[index] + 1; count = count + 1
  end
  local lines = {}
  for index = 1, #all do if chosen[index] then lines[#lines + 1] = all[index] end end
  return #lines > 0 and table.concat(lines, "\n") or "E"
end

function orders.decode(text)
  if text == "X" then return { off = true, orders = {} } end
  local result = { orders = {} }
  local bad = 0
  if text == "E" then return result end
  for line in string.gmatch(text .. "\n", "([^\n]*)\n") do
    local id, key, qty, status, at, mats, rest = string.match(line, "^([%w_%-]+);(%-?%d+);(%d+);([OCD]);(%d+);([01]);(.*)$")
    -- A bad line is skipped, never the whole list; the list is capped at MAX_ORDERS.
    if #result.orders >= MAX_ORDERS then break end
    local fields = {}
    if id and #id <= 40 then for field in string.gmatch(rest .. ";", "([^;]*);") do fields[#fields + 1] = decode(field) end end
    if id and #id <= 40 and #fields == 7 then
    key = tonumber(key)
    result.orders[#result.orders + 1] = { id = id, key = key ~= 0 and key or nil, qty = math.max(1, tonumber(qty) or 1), status = STATUS_BACK[status], at = tonumber(at), mats = mats == "1",
      item = string.sub(fields[1], 1, 100), by = string.sub(fields[2], 1, 60), crafter = string.sub(fields[3], 1, 60), character = string.sub(fields[4], 1, 60),
      asked = string.sub(fields[5], 1, 60), prof = canonProfession(string.sub(fields[6], 1, 40)), note = string.sub(fields[7], 1, 80) }
    else bad = bad + 1 end
  end
  -- Text with nothing readable in it is not a list.
  if #result.orders == 0 and bad > 0 then return nil end
  return result
end

local lastShare, heardStamp, heardAt, replyScheduled, incoming = 0, nil, 0, false, nil

function orders.share()
  local current = orders.current()
  if not current or clock() - lastShare < COOLDOWN then return false end
  if heardStamp and heardStamp >= current.at and clock() - heardAt < COOLDOWN then return false end
  local payload = orders.encode(current)
  local total = math.ceil(#payload / PART)
  if total < 1 or total > MAX_PARTS then return false end
  lastShare = clock()
  for part = 1, total do
    send(string.format("ORDERS|%s|%d|%d|%s", current.at, part, total, string.sub(payload, (part - 1) * PART + 1, part * PART)))
  end
  -- The requests' refs ride in a message of their own (the order lines keep the layout older addons decode).
  local line, sentRefs = {}, 0
  local function flush()
    if #line == 0 or sentRefs >= 5 then line = {}; return end
    sentRefs = sentRefs + 1
    send(string.format("ORDREFS|%s|%s", current.at, table.concat(line, ",")))
    line = {}
  end
  for _, o in ipairs(current.orders or {}) do
    if type(o.ref) == "string" and #o.ref >= 6 and #o.ref <= 40 and string.find(o.ref, "^[%w_%-]+$") and string.find(o.id, "^[%w_%-]+$") then
      local pair = o.id .. ":" .. o.ref
      if #table.concat(line, ",") + #pair + 1 > 200 then flush() end
      line[#line + 1] = pair
    end
  end
  flush()
  return true
end

local function scheduleReply()
  if replyScheduled then return end
  replyScheduled = true
  local current = orders.current()
  local quick = (current and current.source == "companion") or (ns.isOfficer and ns.isOfficer())
  local delay = quick and 1 + math.random() * 4 or 6 + math.random() * 9
  local function reply() replyScheduled = false; orders.share() end
  if C_Timer and C_Timer.After then C_Timer.After(delay, reply) else reply() end
end

-- The refs of the shared orders (ORDREFS|stamp|id:ref,...) are put on the orders of that same share.
local function applyRefs(list, map)
  for _, order in ipairs(list or {}) do if map[order.id] then order.ref = map[order.id] end end
end

local function receiveOrders(text, sender)
  local stamp, part, total, payload = string.match(text, "^ORDERS|([^|]+)|(%d+)|(%d+)|(.*)$")
  part, total = tonumber(part), tonumber(total)
  if not stamp or #stamp > 40 or not part or not total or total < 1 or total > MAX_PARTS or part < 1 or part > total or #payload > PART then return end
  if ns.util and ns.util.tooFarAhead and ns.util.tooFarAhead(stamp) then return end
  if not heardStamp or stamp >= heardStamp or clock() - heardAt >= COOLDOWN then heardStamp, heardAt = stamp, clock() end
  local current = orders.current()
  if current and current.at >= stamp then return end
  if not incoming or incoming.stamp ~= stamp or incoming.sender ~= sender or clock() - incoming.started > 60 then
    incoming = { stamp = stamp, sender = sender, total = total, started = clock(), parts = {}, received = 0 }
  end
  if incoming.total ~= total then return end
  if not incoming.parts[part] then incoming.parts[part] = payload; incoming.received = incoming.received + 1 end
  if incoming.received ~= total then return end
  local whole = table.concat(incoming.parts)
  incoming = nil
  local decoded = orders.decode(whole)
  local s = state()
  if not decoded or not s then return end
  decoded.at, decoded.from = stamp, sender
  s.relayed = decoded
  local waiting = s.refsWaiting
  if type(waiting) == "table" and waiting.stamp == stamp and waiting.sender == sender then applyRefs(decoded.orders, waiting.map) end
  s.refsWaiting = nil
  orders.prune()
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
end

-- ORDREFS|stamp|id:ref,id:ref: put on the orders of that same share, or kept until it arrives.
local function receiveRefs(text, sender)
  local stamp, body = string.match(text, "^ORDREFS|([^|]+)|(.*)$")
  if not stamp or #stamp > 40 or #body > 240 then return end
  local s = state()
  if not s then return end
  local map, count = {}, 0
  for id, ref in string.gmatch(body, "([%w_%-]+):([%w_%-]+)") do
    if #id <= 40 and #ref >= 6 and #ref <= 40 and count < 12 then map[id] = ref; count = count + 1 end
  end
  if count == 0 then return end
  if s.relayed and s.relayed.at == stamp and s.relayed.from == sender then
    applyRefs(s.relayed.orders, map)
  else
    local waiting = s.refsWaiting
    if type(waiting) ~= "table" or waiting.stamp ~= stamp or waiting.sender ~= sender then waiting = { stamp = stamp, sender = sender, map = {} }; s.refsWaiting = waiting end
    for id, ref in pairs(map) do waiting.map[id] = ref end
  end
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
end

-- A guildmate's claim, finish or give-back, as the game reported its sender: kept for this PC's companion to carry.
local function receiveAction(text, sender)
  local id, action, at, character = string.match(text, "^ACT|([%w_%-]+)|(%a+)|(%d+)|(.+)$")
  at = tonumber(at)
  if not id or #id > 40 or not (action == "claim" or action == "done" or action == "release" or action == "cancel") or not at or at > clock() + 600 or clock() - at > KEEP then return end
  if #character > 80 or string.find(character, "[%c|]") then return end
  local s = state()
  if not s then return end
  local key = id .. "@" .. sender
  local old = s.heard[key]
  if old and (tonumber(old.at) or 0) >= at then return end
  s.heard[key] = { order = id, action = action, at = at, character = character, name = sender }
  orders.prune()
end

function orders.request()
  local current = orders.current()
  send("REQ|" .. ((current and current.at) or "0"))
end

-- ---------------------------------------------------------------------
-- Alerts, text for chat, and the page.
-- ---------------------------------------------------------------------
function orders.alertsOn()
  local s = state()
  return not (s and s.alerts == false)
end
function orders.setAlerts(on)
  local s = state()
  if s then s.alerts = on and true or false end
end

-- Once per new order you can make, at login: "2 craft orders you can make...". Off with /guilded orders alerts off.
function orders.loginAlert()
  local s = state()
  if not s then return false end
  local newest, count = tonumber(s.seenAt) or 0, 0
  for _, row in ipairs(orders.list(false)) do
    if row.view.status == "OPEN" and (row.canCraft or row.forMe) then
      count = count + 1
      newest = math.max(newest, tonumber(row.order.at) or 0)
    end
  end
  if count == 0 or newest <= (tonumber(s.seenAt) or 0) then return false end
  s.seenAt = newest
  if not orders.alertsOn() or not ns.message then return false end
  ns.infoMessage(string.format(L("%d craft order(s) from Discord you can make: the Crafting page of the Guilded window (/guilded orders)."), count))
  return true
end

function orders.sourceText(current)
  if not current then return L("No orders from Discord yet. They arrive after your companion syncs, or when a guildmate who has it shares them.") end
  if current.off then return L("Your officers turned crafting orders off (in Discord: /config craft orders).") end
  if current.source == "guild" then return string.format(L("Shared by %s (from Discord)."), ns.displayName and ns.displayName(current.from) or tostring(current.from)) end
  return L("From Discord, through your companion.")
end

local function clip(text, max)
  text = tostring(text or "")
  if #text <= max then return text end
  return string.sub(text, 1, max - 3) .. "..."
end

-- The item's name in its quality colour when the game knows the item.
local function itemText(order)
  local name = tostring(order.item or "?")
  local key = tonumber(order.key)
  if key and key > 0 then
    local ok, _, _, quality = pcall(ns.util.getItemInfo, key)
    if ok and quality and ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[quality] and ITEM_QUALITY_COLORS[quality].hex then
      return ITEM_QUALITY_COLORS[quality].hex .. name .. "|r"
    end
  end
  return "|cffffd100" .. name .. "|r"
end

function orders.statusText(row)
  local order, view = row.order, row.view
  if view.waiting then
    if view.status == "DONE" then return L("Done by you - goes to Discord with your next sync") end
    if view.status == "CLAIMED" then return L("Yours - goes to Discord with your next sync") end
    return L("Given back - goes to Discord with your next sync")
  end
  if view.status == "CLAIMED" then
    return view.mine and L("Yours") or string.format(L("Taken by %s"), tostring(order.character ~= "" and order.character or order.crafter or "?"))
  end
  if row.forMe then return L("Open - asked of you") end
  return L("Open")
end

function orders.reagentText(order)
  local rows = orders.reagents(order)
  if not rows then
    return order.mats and L("The requester brings the materials.") or L("Reagents: open your profession window once so Guilded can read this recipe.")
  end
  local parts = {}
  for _, mat in ipairs(rows) do
    local enough = mat.have and mat.have >= mat.need
    local colour = mat.have == nil and "|cffffffff" or enough and "|cff20ff20" or "|cffff4040"
    parts[#parts + 1] = string.format("%s%s/%d|r %s", colour, mat.have and tostring(mat.have) or "?", mat.need, clip(mat.name, 28))
  end
  return (order.mats and (L("Requester brings them") .. ": ") or (L("Reagents") .. ": ")) .. table.concat(parts, ", ")
end

-- ---------------------------------------------------------------------
-- Requests made in game (9.2): "item -> who can craft it", a Request button, and the two lists.
-- ---------------------------------------------------------------------
local LEFT_ROWS = 14     -- rows of the recipe list (matches, or Favourites, Recent and the professions) when the window's height is unknown
local MIN_LEFT_ROWS, MAX_LEFT_ROWS = 8, 30   -- the list grows to fill the window's height, so a whole list shows without scrolling
local LEFT_ROW_H = 22
local FOOTER_H, SOURCE_X = 30, 284   -- the footer line (Share my recipes, Advanced, then the source text)
local LEFT_W = 228
local MAX_HIT_ROWS = 30   -- rows of the results table (a category or a search), Auction House style
local HIT_ROW_H = 22
-- Rows to move for a wheel event: a fast spin can reach the game as one event worth several notches (delta 3, or 2.5 on
-- a free-spinning wheel); it counted as one notch, so 10 quick notches moved 2 rows (in-game test, 12 Dec 2026).
local function wheelRows(delta)
  delta = tonumber(delta) or 0
  if delta == 0 then return 0 end
  local notches = math.max(1, math.floor(math.abs(delta) + 0.5))
  return (delta > 0 and -1 or 1) * notches * 2
end
local WHEEL_ROWS = 2      -- rows a mouse-wheel notch moves a list (3 jumped too far: "the scrolling is a bit off", 12 Dec 2026)
local LIST_W = LEFT_W - 22   -- the rows; the scroll buttons take the strip on the right
local DETAIL_W = 292      -- the detail pane (recomputed from the page width in buildCraftingPage; a margin stays for the scroll bar)
local DETAIL_X = LEFT_W + 10
local MAX_REAGENT_ROWS = 8
local MAX_CRAFTER_ROWS = 5
local CRAFTER_H = 15      -- a crafter line in the order form (16 left a reagent out at the window's real height, 12 Dec 2026)
local SHOP_ROWS = 10      -- reagent rows of the shopping list
local LIST_ROWS = 5      -- rows in each of the two lists
local ROW_H = 28
local MINE_ROW_H = 48   -- My requests rows carry a second line with the status chips
local MINE_ROWS = 8
local MAX_PENDING = 5    -- requests of mine waiting for Discord or open there (the bot allows five)
local NEW_COOLDOWN = 20  -- seconds between two requests for the same item

-- (10 Dec 2026 polish, owner: "perfect, polished and very easy to navigate, search and use") The page in the game's own
-- look: profession icons on the list's headers, the item's icon on each recipe row, a star instead of red "Fav" buttons.
local PROF_ICONS = {
  alchemy = "Interface\\Icons\\Trade_Alchemy", blacksmithing = "Interface\\Icons\\Trade_BlackSmithing",
  cooking = "Interface\\Icons\\INV_Misc_Food_15", enchanting = "Interface\\Icons\\Trade_Engraving",
  engineering = "Interface\\Icons\\Trade_Engineering", leatherworking = "Interface\\Icons\\INV_Misc_ArmorKit_17",
  tailoring = "Interface\\Icons\\Trade_Tailoring", ["first aid"] = "Interface\\Icons\\Spell_Holy_SealOfSacrifice",
  jewelcrafting = "Interface\\Icons\\INV_Misc_Gem_01", inscription = "Interface\\Icons\\INV_Inscription_Tradeskill01",
  poisons = "Interface\\Icons\\Trade_BrewPoison", mining = "Interface\\Icons\\Trade_Mining", fishing = "Interface\\Icons\\Trade_Fishing",
  herbalism = "Interface\\Icons\\Trade_Herbalism", skinning = "Interface\\Icons\\INV_Misc_Pelt_Wolf_01",
}
local QUESTION = "Interface\\Icons\\INV_Misc_QuestionMark"
-- The top categories of the recipe browser (CraftCatalog.lua), with the game's own icons.
local CATEGORY_ICONS = {
  Weapons = "Interface\\Icons\\INV_Sword_04", Projectiles = "Interface\\Icons\\INV_Ammo_Arrow_02", Armor = "Interface\\Icons\\INV_Chest_Plate01", Consumables = "Interface\\Icons\\INV_Potion_51",
  Enchants = "Interface\\Icons\\Trade_Engraving", Bags = "Interface\\Icons\\INV_Misc_Bag_08", ["Trade goods"] = "Interface\\Icons\\INV_Fabric_Linen_01",
  Miscellaneous = "Interface\\Icons\\INV_Misc_Gear_01",
}
function orders.professionIcon(prof)
  return prof and PROF_ICONS[string.lower(canonProfession(prof) or tostring(prof))] or nil
end

-- A recipe's icon: the item's (key > 0) or the enchant spell's (key < 0), else its profession's. Never an error.
function orders.recipeIcon(key, prof)
  key = tonumber(key)
  local icon
  if key and key ~= 0 then
    pcall(function()
      if key > 0 then
        if C_Item and C_Item.GetItemIconByID then icon = C_Item.GetItemIconByID(key) end
        if not icon and GetItemIcon then icon = GetItemIcon(key) end
      else
        if C_Spell and C_Spell.GetSpellTexture then icon = C_Spell.GetSpellTexture(-key) end
        if not icon and GetSpellTexture then icon = GetSpellTexture(-key) end
      end
    end)
  end
  if type(icon) ~= "number" and type(icon) ~= "string" then icon = nil end
  return icon or orders.professionIcon(prof) or QUESTION
end

-- A small star button (the auction house's favourite star where the client has it, a gold "*" otherwise).
local function newStar(parent, size, onClick)
  local b = CreateFrame("Button", nil, parent)
  b:SetWidth(size); b:SetHeight(size)
  local art = b:CreateTexture(nil, "ARTWORK")
  art:SetAllPoints(b)
  local atlas = art.SetAtlas and pcall(art.SetAtlas, art, "auctionhouse-icon-favorite") or false
  if not atlas then
    art:SetTexture("Interface\\Common\\ReputationStar")
    if art.SetTexCoord then art:SetTexCoord(0, 0.5, 0, 0.5) end
  end
  b.art = art
  pcall(b.SetHighlightTexture, b, "Interface\\Buttons\\UI-Common-MouseHilight", "ADD")
  b:SetScript("OnClick", onClick)
  function b.setOn(on)
    b.on = on and true or false
    if art.SetDesaturated then art:SetDesaturated(not on) end
    if art.SetAlpha then art:SetAlpha(on and 1 or 0.35) end
  end
  b.setOn(false)
  return b
end

-- "Ann (online), Bo (online), Cy (3d) +2 more", you first, then online, then the most recently seen.
function orders.crafterText(entry)
  local names, shown = {}, 0
  for _, crafter in ipairs(entry.crafters or {}) do
    shown = shown + 1
    if shown <= 3 then
      local label = crafter.me and L("you") or crafter.shown
      local ago = not crafter.me and ns.recipes and ns.recipes.lastSeenText and ns.recipes.lastSeenText(crafter.name, crafter.online, crafter.seenAt)
      names[#names + 1] = ago and (label .. " (" .. ago .. ")") or label
    end
  end
  if shown == 0 then return L("nobody known") end
  return table.concat(names, ", ") .. (shown > 3 and (" +" .. (shown - 3)) or "")
end

-- Rows for "My requests": waiting ones (not on Discord yet), then orders that are mine. Newest first.
function orders.myRequests()
  local s, rows = state(), {}
  if not s then return rows end
  local current = orders.current()
  local made = {}
  for _, order in ipairs(current and not current.off and current.orders or {}) do
    if orders.isMyRequest(order) then
      local view = orders.view(order)
      if (view.status == "OPEN" or view.status == "CLAIMED" or view.status == "DONE") and not s.received[order.id] then
        rows[#rows + 1] = { order = order, view = view, at = tonumber(order.at) or 0 }
      end
    end
    if order.ref and isMe(order.by) then made[order.ref] = true end
  end
  for ref, request in pairs(s.requests) do
    if type(request) == "table" and not made[ref] then
      rows[#rows + 1] = { pending = request, at = tonumber(request.at) or 0 }
    end
  end
  table.sort(rows, function(a, b) return a.at > b.at end)
  return rows
end

-- Requests a guildmate made that are not orders yet (heard on GUILD), for the recipes I can make or that ask me.
function orders.heardForMe()
  local s, rows = state(), {}
  if not s then return rows end
  local current = orders.current()
  local made = {}   -- ref -> requester names of the feed orders carrying it
  for _, order in ipairs(current and current.orders or {}) do
    if order.ref then made[order.ref] = made[order.ref] or {}; table.insert(made[order.ref], order.by) end
  end
  local function onDiscord(request)
    for _, by in ipairs(made[request.ref] or {}) do if sameRequester(by, request.name) then return true end end
    return false
  end
  local known = orders.myRecipes()
  for _, request in pairs(s.heardRequests) do
    if type(request) == "table" and not onDiscord(request) and not (s.requests and s.requests[request.ref]) then
      local canCraft = request.key and known[request.key] ~= nil or false
      if canCraft or isMe(request.asked) then rows[#rows + 1] = { pending = request, canCraft = canCraft, forMe = isMe(request.asked), at = tonumber(request.at) or 0 } end
    end
  end
  table.sort(rows, function(a, b) return a.at > b.at end)
  return rows
end

-- Sends a request. Returns the saved row, or nil and why. `opts`: item, key, prof, qty, note, asked, mats (the requester brings the materials).
function orders.submit(opts)
  local s, me = state(), orders.myName()
  if not (s and me) then return nil, L("Guilded is not ready yet.") end
  orders.prune()   -- finished requests must not count against the limit
  if not (IsInGuild and IsInGuild()) then return nil, L("Join a guild to request a craft.") end
  if ns.util and ns.util.inCombat and ns.util.inCombat() then return nil, L("You can request a craft after combat.") end
  local current = orders.current()
  if current and current.off then return nil, L("Your officers turned crafting orders off.") end
  local item = cleanText(opts.item, 60)
  if #item < 2 then return nil, L("Name the item you want crafted.") end
  local mine = orders.myRequests()
  local open = 0
  for _, row in ipairs(mine) do
    if row.pending or (row.view and row.view.status ~= "DONE") then open = open + 1 end
  end
  if open >= MAX_PENDING then return nil, string.format(L("You already have %d open craft requests."), MAX_PENDING) end
  local now = clock()
  for _, request in pairs(s.requests) do
    if type(request) == "table" and request.item == item and now - (tonumber(request.at) or 0) < NEW_COOLDOWN then
      return nil, L("You just asked for that.")
    end
  end
  local qty = math.max(1, math.min(200, math.floor(tonumber(opts.qty) or 1)))
  -- Two requests in the same second could draw the same random part and one would replace the other: draw again.
  local ref
  repeat ref = string.format("g%x%03x", now, math.random(0, 4095)) until s.requests[ref] == nil
  local row = { ref = ref, item = item, key = tonumber(opts.key), prof = opts.prof and canonProfession(cleanText(opts.prof, 40)) or nil, qty = qty,
    note = opts.note and cleanText(opts.note, 80) or nil, mats = opts.mats == true,
    asked = opts.asked and cleanText(opts.asked, 60) or nil, character = me, at = now }
  for _, field in ipairs({ "prof", "note", "asked" }) do if row[field] == "" then row[field] = nil end end
  s.requests[ref] = row
  orders.sayRequest(row)
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
  return row
end

-- NEW|ref|key|qty|mats|at|prof|asked|item|note. Said once; guildmates who can make it (or are asked) see it at once.
function orders.encodeRequest(row)
  local function field(text, max) return encode(cut(text, max)) end
  local head = { "NEW", row.ref, tonumber(row.key) or 0, tonumber(row.qty) or 1, row.mats and 1 or 0, tonumber(row.at) or 0 }
  local function build(prof, note) return table.concat({ head[1], head[2], head[3], head[4], head[5], head[6], prof, field(row.asked, 40), field(row.item, 50), note }, "|") end
  local text = build(field(row.prof, 24), field(row.note, 40))
  if #text > 250 then text = build("", "") end
  return text
end

function orders.sayRequest(row)
  if ns.util and ns.util.inCombat and ns.util.inCombat() then return end   -- nothing is sent in combat
  send(orders.encodeRequest(row))
end

function orders.decodeRequest(text)
  local ref, key, qty, mats, at, rest = string.match(text, "^NEW|([%w_%-]+)|(%-?%d+)|(%d+)|([01])|(%d+)|(.*)$")
  if not ref or #ref < 6 or #ref > 40 then return nil end
  local fields = {}
  for field in string.gmatch(rest .. "|", "([^|]*)|") do fields[#fields + 1] = decode(field) end
  if #fields ~= 4 or #fields[3] < 2 then return nil end
  key = tonumber(key)
  return { ref = ref, key = key ~= 0 and key or nil, qty = math.max(1, math.min(200, tonumber(qty) or 1)), mats = mats == "1", at = tonumber(at),
    prof = fields[1] ~= "" and fields[1] or nil, asked = fields[2] ~= "" and fields[2] or nil, item = string.sub(fields[3], 1, 100), note = fields[4] ~= "" and fields[4] or nil }
end

local lastAlertAt = {}
local function receiveNew(text, sender)
  local request = orders.decodeRequest(text)
  local s = state()
  if not request or not s or not request.at or clock() - request.at > KEEP then return end
  request.at = math.min(request.at, clock() + 60)          -- a clock far ahead cannot pin a request to the top
  request.item = cleanText(request.item, 60)
  if #request.item < 2 then return end
  request.prof, request.asked, request.note = canonProfession(cleanText(request.prof, 24)), cleanText(request.asked, 60), cleanText(request.note, 40)
  for _, field in ipairs({ "prof", "asked", "note" }) do if request[field] == "" then request[field] = nil end end
  local key = request.ref .. "@" .. sender
  if s.heardRequests[key] then return end             -- asked once, never again
  -- At most five kept per sender: a sender over the limit replaces only its own oldest, never anyone else's.
  local mineKept, oldestKey, oldestAt = 0, nil, nil
  for heardKey, heard in pairs(s.heardRequests) do
    if type(heard) == "table" and heard.name == sender then
      mineKept = mineKept + 1
      if not oldestAt or (tonumber(heard.at) or 0) < oldestAt then oldestKey, oldestAt = heardKey, tonumber(heard.at) or 0 end
    end
  end
  if mineKept >= PER_SENDER and oldestKey then s.heardRequests[oldestKey] = nil end
  request.character, request.name = sender, sender
  s.heardRequests[key] = request
  orders.prune()
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
  local known = orders.myRecipes()
  local forMe = request.asked and isMe(request.asked)
  if orders.alertsOn() and ns.message and ((request.key and known[request.key]) or forMe) and clock() - (lastAlertAt[sender] or -ALERT_GAP) >= ALERT_GAP then
    lastAlertAt[sender] = clock()
    ns.message(string.format(L("%s asks for %dx %s%s. Open Guilded, Crafting."), ns.displayName and ns.displayName(sender) or sender, request.qty, request.item, forMe and (" (" .. L("asked of you") .. ")") or ""))
  end
end

local function chatLines()
  local current = orders.current()
  ns.message(orders.sourceText(current))
  if not current or current.off then return end
  local rows = orders.list(false)
  if #rows == 0 then ns.message(L("No open orders for your recipes. /guilded orders all lists every open order.")) end
  for i = 1, math.min(8, #rows) do
    local row = rows[i]
    ns.message(string.format("  %d. %dx %s - %s (%s)", i, tonumber(row.order.qty) or 1, tostring(row.order.item or "?"), tostring(row.order.by or "?"), orders.statusText(row)))
  end
end

ns.commandHandlers = ns.commandHandlers or {}
ns.commandHandlers["orders"] = function(args)
  args = args or {}
  local action = string.lower(args[1] or "")
  if action == "alerts" then
    local on = string.lower(args[2] or "") ~= "off"
    orders.setAlerts(on)
    ns.message(on and L("Craft order alerts at login are on.") or L("Craft order alerts at login are off."))
    return
  end
  if action == "all" then
    local rows = orders.list(true)
    for i = 1, math.min(12, #rows) do
      local row = rows[i]
      ns.message(string.format("  %d. %dx %s - %s (%s)", i, tonumber(row.order.qty) or 1, tostring(row.order.item or "?"), tostring(row.order.by or "?"), orders.statusText(row)))
    end
    if #rows == 0 then ns.message(L("No open orders.")) end
    return
  end
  chatLines()
  if ns.openToolsPage then pcall(ns.openToolsPage, "Crafting") end
end
ns.commandHelp = ns.commandHelp or {}
table.insert(ns.commandHelp, "/guilded orders [all | alerts on|off] - craft requests you can make; the Crafting page requests one")

-- ---------------------------------------------------------------------
-- The Crafting page. Plain frames only: safe in combat.
-- ---------------------------------------------------------------------
local function setShown(widget, shown) if shown then widget:Show() else widget:Hide() end end

-- (12 Dec 2026, owner after the in-game test: "things don't click nicely") Every clickable row of the Crafting page gets the
-- window's own hover wash and a selected marker (Skin.lua's sidebar art when it is loaded, flat gold otherwise), so the
-- mouse always shows what a click will pick and what is picked. Returns setSelected(on).
local function rowStates(frame)
  local skin = ns.skin
  local sel, bar, hover
  if skin and skin.navTexture then
    sel = skin.navTexture(frame, "side", false, "BORDER")
    hover = skin.navTexture(frame, "side", true, "HIGHLIGHT")
    if sel and sel.SetAllPoints then sel:SetAllPoints(frame) end
    if hover then
      if hover.SetAllPoints then hover:SetAllPoints(frame) end
      if hover.SetBlendMode then hover:SetBlendMode("ADD") end
    end
  end
  if not sel then
    sel = frame:CreateTexture(nil, "BORDER")
    sel:SetAllPoints(frame)
    if sel.SetColorTexture then sel:SetColorTexture(0.85, 0.62, 0.12, 0.28) end
    bar = frame:CreateTexture(nil, "ARTWORK")
    bar:SetPoint("TOPLEFT", frame, "TOPLEFT", 0, 0); bar:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", 0, 0)
    bar:SetWidth(3)
    if bar.SetColorTexture then bar:SetColorTexture(1, 0.82, 0, 1) end
  end
  if not hover then pcall(frame.SetHighlightTexture, frame, "Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD") end
  local function setSelected(on)
    setShown(sel, on)
    if bar then setShown(bar, on) end
  end
  setSelected(false)
  return setSelected
end

-- Where a request of mine stands, from what this addon knows (no more): 1 sent (not on Discord yet), 2 on Discord,
-- 3 claimed (and by whom), 4 done. Returns the stage and the crafter's name.
function orders.stage(row)
  if row.pending then return 1 end
  local view, order = row.view, row.order
  local who = tostring(order.character ~= "" and order.character or order.crafter ~= "" and order.crafter or "?")
  if view.status == "DONE" then return 4, who end
  if view.status == "CLAIMED" then return 3, who end
  return 2
end

-- How many known guildmates can make the item (the recipes shared with this addon): the honest "seen by" figure.
function orders.crafterCount(key)
  key = tonumber(key)
  if not (key and key ~= 0 and ns.recipes and ns.recipes.crafters) then return 0 end
  return #ns.recipes.crafters(key)
end

-- "[Sent] > [On Discord, 3 can craft] > [Claimed by Eve] > [Done]": passed stages green, the current one gold, the rest grey.
function orders.chipText(row)
  local stage, who = orders.stage(row)
  local key = row.pending and row.pending.key or row.order and row.order.key
  local count = orders.crafterCount(key)
  local labels = {
    L("Sent"),
    count > 0 and string.format(L("On Discord, %d can craft"), count) or L("On Discord"),
    stage >= 3 and string.format(L("Claimed by %s"), who) or L("Claimed"),
    stage >= 4 and string.format(L("Done by %s"), who) or L("Done"),
  }
  local parts = {}
  for i, label in ipairs(labels) do
    local colour = i < stage and "|cff20c020" or i == stage and "|cffffd100" or "|cff707070"
    parts[#parts + 1] = colour .. "[" .. label .. "]|r"
  end
  return table.concat(parts, " |cff707070>|r ")
end

-- The requester got the item: the request leaves My requests here. Nothing goes to Discord for it (the crafter's Done
-- already did, or Cancel is the way to withdraw one nobody made).
function orders.markReceived(id)
  local s = state()
  if not (s and type(id) == "string") then return false end
  s.received[id] = clock()
  if ns.onOrdersChange then pcall(ns.onOrdersChange) end
  return true
end

-- Favourites (star) and Recent: stored locally in SavedVariables, never sent anywhere.
local MAX_FAVOURITES, MAX_RECENT = 30, 10
local function entryId(entry)
  if entry.key then return tostring(entry.key) end
  return "n:" .. fold(entry.name)
end
local function plainEntry(entry)
  local prof = entry.prof or entry.profession or (entry.crafters and entry.crafters[1] and entry.crafters[1].profession)
  return { id = entryId(entry), key = tonumber(entry.key), name = cut(entry.name, 60), prof = prof and canonProfession(prof) or nil }
end

function orders.isFavourite(entry)
  local s = state()
  if not (s and entry) then return false end
  local id = entryId(entry)
  for _, fav in ipairs(s.favourites) do if fav.id == id then return true end end
  return false
end

function orders.toggleFavourite(entry)
  local s = state()
  if not (s and entry and entry.name) then return false end
  local id = entryId(entry)
  for i, fav in ipairs(s.favourites) do
    if fav.id == id then table.remove(s.favourites, i); return false end
  end
  if #s.favourites >= MAX_FAVOURITES then table.remove(s.favourites, 1) end
  s.favourites[#s.favourites + 1] = plainEntry(entry)
  return true
end

function orders.favourites()
  local s = state()
  local list = {}
  for _, fav in ipairs(s and s.favourites or {}) do if type(fav) == "table" and type(fav.name) == "string" then list[#list + 1] = fav end end
  return list
end

-- A long "Enchant Bracer - Greater Stamina" keeps the part that tells recipes apart: "Bracer - Greater Stamina"
-- (the row's icon already says it is an enchant; the full name is in the tooltip and the detail pane).
function orders.shortName(name, max)
  name = tostring(name or "?")
  if #name <= max then return name end
  local head, tail = string.match(name, "^(.-)%s+%-%s+(.+)$")
  if not head then return name end
  local last = string.match(head, "(%S+)$") or head
  return last .. " - " .. tail
end

function orders.guildStats()
  local ok, stats = pcall(function() return ns.recipes and ns.recipes.stats and ns.recipes.stats() end)
  return ok and type(stats) == "table" and stats or { recipes = 0, crafters = 0, online = 0 }
end

function orders.isRecent(entry)
  local s = state()
  if not (s and entry) then return false end
  local id = entryId(entry)
  for _, saved in ipairs(s.recent) do if type(saved) == "table" and saved.id == id then return true end end
  return false
end

function orders.addRecent(entry)
  local s = state()
  if not (s and entry and entry.name) then return end
  local id = entryId(entry)
  for i = #s.recent, 1, -1 do if type(s.recent[i]) ~= "table" or s.recent[i].id == id then table.remove(s.recent, i) end end
  table.insert(s.recent, 1, plainEntry(entry))
  while #s.recent > MAX_RECENT do table.remove(s.recent) end
end

-- The recipe's name in this client's language when its id is known (names saved from another client may be French);
-- the stored text otherwise. Keys: item id above 0, a negative spell id for an enchant.
function orders.localName(entry)
  if not entry then return nil end
  local key = tonumber(entry.key)
  local name
  if key and key ~= 0 then
    pcall(function()
      if key > 0 then
        if C_Item and C_Item.GetItemNameByID then name = C_Item.GetItemNameByID(key) end
        if (not name or name == "") then name = ns.util.getItemInfo(key) end
      else
        if C_Spell and C_Spell.GetSpellName then name = C_Spell.GetSpellName(-key) end
        if (not name or name == "") then name = ns.util.getSpellName(-key) end
      end
    end)
  end
  if type(name) == "string" and name ~= "" then return name end
  return entry.name
end

function orders.recents()
  local s = state()
  local list = {}
  for _, entry in ipairs(s and s.recent or {}) do if type(entry) == "table" and type(entry.name) == "string" then list[#list + 1] = entry end end
  return list
end

-- The recipe the detail pane shows: every crafter of a known recipe, or just the name (the bot looks the item up).
function orders.detail(sel)
  if not sel then return nil end
  local entry = sel.key and ns.recipes and ns.recipes.entry and ns.recipes.entry(sel.key) or nil
  if entry then
    if entry.name == nil or entry.name == "" then entry.name = sel.name end
    entry.prof = sel.prof
    return entry
  end
  return { key = sel.key, name = sel.name, prof = sel.prof, crafters = {} }
end

local function onlineElsewhere(entry)
  for _, crafter in ipairs(entry.crafters or {}) do if crafter.online and not crafter.me then return true end end
  return false
end

-- (12 Dec 2026, Dragonflight-style orders) The left list: Favourites, Recent, then the Auction House style category tree of
-- every recipe the game has (CraftCatalog.lua), with counts that follow the search and the filters. A category opens its
-- results in the right pane; a recipe row (Favourites, Recent) opens the order form. `onlineOnly` keeps recipes a guildmate
-- (not you) who can craft them has online right now.
local function catalogFilter(view)
  local catalog = ns.craftCatalog
  return { query = catalog and catalog.parseQuery(view.query) or nil, guildOnly = view.guildOnly, onlineOnly = view.onlineOnly,
    profession = view.profession, cat = view.cat }
end

-- Entries and results for this draw (recomputed each time: the roster's online state changes under us).
function orders.browseState(view)
  local catalog = ns.craftCatalog
  if not catalog then view.entries, view.hits = {}, nil; return end
  view.entries = catalog.entries(catalog.guildIndex())
  view.filter = catalogFilter(view)
  local f = view.filter
  view.hits = nil
  if f.query or f.cat then
    view.hits = catalog.results(view.entries, f, view.sortBy, view.sortDesc)
    view.total = #view.hits
    -- Typed a name nobody in the guild is known for: it can still be requested by name (the bot looks the item up).
    if #view.hits == 0 and f.query and not f.query.key and not f.profession and not f.cat and #(view.query or "") >= 2 then
      view.hits[1] = { name = cleanText(string.match(view.query, "%[(.-)%]") or view.query, 60), crafters = 0, online = 0, level = 0, quality = 1, nameOnly = true }
      view.total = 0
    end
  end
  view.results = view.hits or {}
end

function orders.requestItems(view)
  local items = {}
  local function recipeItem(entry) items[#items + 1] = { kind = "recipe", entry = entry } end
  local filter = view.onlineOnly
  local function section(label, list)
    local kept = {}
    for _, saved in ipairs(list) do
      local keep = true
      if filter then
        local detail = orders.detail(saved)
        keep = detail and onlineElsewhere(detail)
      end
      if keep and view.profession then
        local prof = saved.prof or saved.profession
        keep = prof ~= nil and fold(canonProfession(prof) or prof) == fold(canonProfession(view.profession) or view.profession)
      end
      if keep then kept[#kept + 1] = saved end
    end
    if #kept == 0 then return end
    local open = view.expanded[label] ~= false
    items[#items + 1] = { kind = "header", id = label, label = string.format("%s (%d)", L(label), #kept), open = open, group = true }
    if open then for _, saved in ipairs(kept) do recipeItem(saved) end end
  end
  section("Favourites", orders.favourites())
  section("Recent", orders.recents())
  local catalog = ns.craftCatalog
  if catalog then
    if not view.entries then orders.browseState(view) end
    for _, node in ipairs(catalog.tree(view.entries or {}, view.filter or catalogFilter(view), view.expanded, view.cat)) do
      items[#items + 1] = { kind = "cat", node = node }
    end
  end
  return items, "browse"
end

-- Shopping list: the reagents of every order you claimed (and have not finished), summed, with what is in your bags.
-- Orders whose requester brings the materials add nothing. Returns { rows = { { id, name, need, have } }, orders = n, unknown = n }
-- (`unknown` counts claimed orders whose recipe reagents this addon has not read: open the profession window once).
function orders.shoppingList()
  local sums, order, result = {}, {}, { rows = {}, orders = 0, unknown = 0 }
  for _, row in ipairs(orders.list(true)) do
    if row.view.status == "CLAIMED" and row.view.mine and not row.order.mats then
      result.orders = result.orders + 1
      local reagents = orders.reagents(row.order)
      if not reagents then result.unknown = result.unknown + 1 end
      for _, mat in ipairs(reagents or {}) do
        local sum = sums[mat.id]
        if not sum then sum = { id = mat.id, name = mat.name, need = 0, have = mat.have }; sums[mat.id] = sum; order[#order + 1] = sum end
        sum.need = sum.need + mat.need
      end
    end
  end
  table.sort(order, function(a, b)
    local aMissing, bMissing = (a.have or 0) < a.need, (b.have or 0) < b.need
    if aMissing ~= bMissing then return aMissing end
    return tostring(a.name) < tostring(b.name)
  end)
  result.rows = order
  return result
end

-- New open requests you can make, for the number on the Craft for the guild sub-tab.
function orders.craftBadge()
  local n = 0
  for _, row in ipairs(orders.list(false)) do
    if row.view.status == "OPEN" and (row.canCraft or row.forMe) and not orders.isMyRequest(row.order) then n = n + 1 end
  end
  for _ in ipairs(orders.heardForMe()) do n = n + 1 end
  return n
end

orders.SUBTABS = {
  { id = "request", label = "Request" },
  { id = "mine", label = "My requests" },
  { id = "craft", label = "Craft for the guild" },
}

function orders.requestStatusText(row)
  if row.pending then return L("Sent. Discord gets it with the next sync.") end
  local view, order = row.view, row.order
  if view.waiting then return orders.statusText(row) end
  if view.status == "DONE" then return string.format(L("Done by %s. Check your mail."), tostring(order.character ~= "" and order.character or order.crafter or "?")) end
  if view.status == "CLAIMED" then return string.format(L("Taken by %s"), tostring(order.character ~= "" and order.character or order.crafter or "?")) end
  return L("Open")
end

-- (12 Dec 2026) A tip (commission, in gold) rides at the front of the note: "Tip 5g - for my alt", so Discord, older addons and
-- the phone all show it without a new field. Gold itself never goes through Guilded: it is traded or mailed with the item.
function orders.noteWithTip(note, tipText)
  note = cleanText(note, 80)
  local gold = math.floor(tonumber(string.match(tostring(tipText or ""), "%d+") or "") or 0)
  if gold <= 0 then return note end
  gold = math.min(gold, 99999)
  local head = string.format(L("Tip %dg"), gold)
  return note ~= "" and (head .. " - " .. note) or head
end

-- The line under the crafters that says how the item changes hands: face to face when a crafter is online, by mail otherwise.
function orders.deliveryText(detail, asked, mats)
  local online, askedOnline = 0, nil
  for _, crafter in ipairs(detail and detail.crafters or {}) do
    if crafter.online and not crafter.me then online = online + 1 end
    if asked and crafter.name == asked then askedOnline = crafter.online and true or false end
  end
  local how
  if askedOnline or (askedOnline == nil and online > 0) then
    how = "|cff20ff20" .. L("Online now: whisper, meet and trade it face to face.") .. "|r"
  elseif #(detail and detail.crafters or {}) > 0 then
    how = "|cffffd100" .. L("Offline: a crafter claims it later and mails you the item.") .. "|r"
  else
    how = "|cff909090" .. L("Nobody is known for it yet: it waits on Discord for a crafter who knows it.") .. "|r"
  end
  if mats then how = how .. "\n|cffaaaaaa" .. L("You bring the materials: trade them, or mail them once someone claims it.") .. "|r" end
  return how
end

function orders.buildCraftingPage(page, helpers)
  local width = helpers.width or 580
  local newLabel, newButton, newEdit, at = helpers.newLabel, helpers.newButton, helpers.newEdit, helpers.at
  local view = { page = page, width = width, results = {}, all = false, advanced = false, sub = "request", onlineOnly = false, expanded = {}, mats = false,
    guildOnly = true, sortBy = "name", sortDesc = false, hitOffset = 0 }
  orders.ui = view
  view.relayout = helpers.relayout
  DETAIL_W = math.max(240, width - DETAIL_X - 24)

  -- Three sub-tabs (9.4): Request, My requests, Craft for the guild. One shows at a time.
  view.tabs = {}
  for i, key in ipairs(orders.SUBTABS) do
    view.tabs[i] = newButton(page, key.label, 140, function() view.sub = key.id; view.browse = nil; orders.refresh(true) end, 24)
    -- The flat section tabs of the rest of the window (gold underline on the open one), not red panel buttons.
    if helpers.skinNav then helpers.skinNav(view.tabs[i], "tab") end
    view.tabs[i].subId = key.id
    view.tabs[i]:SetPoint("TOPLEFT", page, "TOPLEFT", (i - 1) * 144, 0)
  end

  -- Search: one box (type a name, or shift-click an item), results under it.
  view.box = at(newEdit(page, 330), page, 6, -34)
  if helpers.itemBox then helpers.itemBox(view.box) end
  if helpers.placeholder then helpers.placeholder(view.box, "Item or recipe: type a name, or shift-click an item") end
  local function search()
    local text = view.box:GetText() or ""
    -- A new search looks in every category (the tree then shows where the matches are); picking a category afterwards narrows it.
    if text ~= "" and (view.query or "") == "" then view.cat = nil end
    view.query = text
    view.offset, view.hitOffset = 0, 0
    if text ~= "" then view.sel = nil end
    orders.browseState(view)
    -- A shift-clicked item (or a typed item id) with one match is the one picked. A name being typed never jumps to the
    -- order form under the keyboard: Enter or a click picks it (in-game test, 12 Dec 2026).
    local exact = string.find(text, "|Hitem:", 1, true) or string.match(text, "^%s*%d+%s*$")
    if exact and view.hits and #view.hits == 1 and not view.hits[1].nameOnly then
      local only = view.hits[1]
      view.sel = { key = tonumber(only.key), name = only.name, prof = only.prof }
      view.asked, view.askedShown = nil, nil
    end
    orders.refresh(true)
  end
  view.search = search
  view.box:SetScript("OnEnterPressed", function(self)
    self:ClearFocus(); search()
    -- Enter picks the top match (one match is already picked by the search).
    -- A name that matches no recipe opens nothing (it opened an empty "nobody known" form, in-game test, 12 Dec 2026);
    -- the results' "Request by name" row still can, with a click.
    local first = view.hits and view.hits[1]
    if first and not first.nameOnly and not view.sel then view.select(first) end
  end)
  local function clearSearch()
    view.box:SetText("")
    if (view.query or "") ~= "" then search() end
  end
  -- Escape empties the box first, then leaves it.
  view.box:SetScript("OnEscapePressed", function(self)
    if (self:GetText() or "") ~= "" then clearSearch() else self:ClearFocus() end
  end)
  view.clearButton = CreateFrame("Button", nil, page)
  view.clearButton:SetWidth(14); view.clearButton:SetHeight(14)
  view.clearButton.art = view.clearButton:CreateTexture(nil, "ARTWORK")
  view.clearButton.art:SetAllPoints(view.clearButton)
  view.clearButton.art:SetTexture("Interface\\FriendsFrame\\ClearBroadcastIcon")
  if view.clearButton.art.SetAlpha then view.clearButton.art:SetAlpha(0.7) end
  view.clearButton:SetScript("OnClick", function() clearSearch(); view.box:ClearFocus() end)
  -- The X sits inside the search box: above it, or the box takes the click and the text stays (in-game test, 12 Dec 2026).
  do
    local level = view.box.GetFrameLevel and view.box:GetFrameLevel()
    if type(level) == "number" and view.clearButton.SetFrameLevel then view.clearButton:SetFrameLevel(level + 3) end
  end
  local typed = view.box:GetScript("OnTextChanged")
  view.box:SetScript("OnTextChanged", function(self, user, ...)
    if type(typed) == "function" then typed(self, user, ...) end
    -- Results follow what is typed or shift-clicked (the game reports a pasted link as not typed by the user).
    if (self:GetText() or "") ~= (view.query or "") then search() end
    setShown(view.clearButton, (self:GetText() or "") ~= "")
  end)
  view.searchButton = newButton(page, "Search", 90, search)
  view.searchButton:SetPoint("TOPLEFT", page, "TOPLEFT", 344, -31)
  -- A real tick box (it used to be a button whose text was "[ ]").
  view.onlineButton = ns.skinned("check", CreateFrame("CheckButton", nil, page, "UICheckButtonTemplate"))
  view.onlineButton:SetWidth(24); view.onlineButton:SetHeight(24)
  view.onlineButton.label = view.onlineButton:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  view.onlineButton.label:SetPoint("LEFT", view.onlineButton, "RIGHT", 2, 0)
  view.onlineButton.label:SetText(L("Crafter online now"))
  -- The words beside a tick box click it too (only the 24 px box did).
  if view.onlineButton.SetHitRectInsets then view.onlineButton:SetHitRectInsets(0, -130, 0, 0) end
  view.onlineButton:SetScript("OnClick", function() view.onlineOnly = not view.onlineOnly; view.browse = nil; view.offset = 0; orders.refresh(true) end)
  if view.onlineButton.SetScript then
    view.onlineButton:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(L("Only recipes a guildmate can craft right now."), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    view.onlineButton:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end
  -- (12 Dec 2026) Guild can craft: on by default, the results keep recipes a guildmate (or you) shared. Off: every recipe in the game.
  view.guildButton = ns.skinned("check", CreateFrame("CheckButton", nil, page, "UICheckButtonTemplate"))
  view.guildButton:SetWidth(24); view.guildButton:SetHeight(24)
  view.guildButton.label = view.guildButton:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  view.guildButton.label:SetPoint("LEFT", view.guildButton, "RIGHT", 2, 0)
  view.guildButton.label:SetText(L("Guild can craft"))
  if view.guildButton.SetHitRectInsets then view.guildButton:SetHitRectInsets(0, -110, 0, 0) end
  view.guildButton:SetScript("OnClick", function() view.guildOnly = not view.guildOnly; view.offset, view.hitOffset = 0, 0; orders.refresh(true) end)
  if view.guildButton.SetScript then
    view.guildButton:SetScript("OnEnter", function(self)
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(L("Only recipes someone in the guild has shared. Untick to browse every recipe in the game."), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    view.guildButton:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
  end
  -- Profession: a menu of the professions (it was a button that moved to the next profession on each click).
  function view.pickProfession(prof)
    view.profession = prof
    view.offset, view.hitOffset = 0, 0
    view.sel = nil
    if view.profMenu then view.profMenu:Hide() end
    orders.refresh(true)
  end
  view.profButton = newButton(page, "Profession: All", 170, function()
    if view.profMenu and view.profMenu:IsShown() then view.profMenu:Hide() else view.openProfMenu() end
  end, 22)
  view.profMenu = CreateFrame("Frame", nil, page)
  view.profMenu:SetWidth(170)
  local pageLevel = page.GetFrameLevel and page:GetFrameLevel()
  if type(pageLevel) ~= "number" then pageLevel = 1 end
  if view.profMenu.SetFrameLevel then view.profMenu:SetFrameLevel(pageLevel + 30) end
  if view.profMenu.EnableMouse then view.profMenu:EnableMouse(true) end
  view.profMenu.back = view.profMenu:CreateTexture(nil, "BACKGROUND")
  view.profMenu.back:SetAllPoints(view.profMenu)
  if view.profMenu.back.SetColorTexture then view.profMenu.back:SetColorTexture(0.06, 0.06, 0.09, 1) end
  -- Solid and on top: the rows under it showed through (in-game test, 12 Dec 2026).
  if view.profMenu.SetFrameStrata then view.profMenu:SetFrameStrata("DIALOG") end
  if view.profMenu.SetToplevel then view.profMenu:SetToplevel(true) end
  view.profMenu.rows = {}
  view.profMenu:Hide()
  function view.openProfMenu()
    local menu = view.profMenu
    local list = { false }
    for _, prof in ipairs(ns.craftCatalog and ns.craftCatalog.professions(view.entries or {}) or {}) do list[#list + 1] = prof end
    for i, prof in ipairs(list) do
      local b = menu.rows[i]
      if not b then
        b = CreateFrame("Button", nil, menu)
        b:SetHeight(20); b:SetWidth(162)
        b.setSelected = rowStates(b)
        b.icon = b:CreateTexture(nil, "ARTWORK")
        b.icon:SetWidth(16); b.icon:SetHeight(16); b.icon:SetPoint("LEFT", b, "LEFT", 4, 0)
        if b.icon.SetTexCoord then b.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
        b.text = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
        b.text:SetPoint("LEFT", b, "LEFT", 24, 0); b.text:SetWidth(134); b.text:SetJustifyH("LEFT")
        b:SetScript("OnClick", function(self) view.pickProfession(rawget(self, "profValue") or nil) end)
        menu.rows[i] = b
      end
      b.profValue = prof
      b.text:SetText(prof and (ns.util and ns.util.professionLabel and ns.util.professionLabel(prof) or prof) or L("All professions"))
      if b.icon.SetTexture then b.icon:SetTexture(prof and orders.professionIcon(prof) or "Interface\\Icons\\INV_Misc_Book_09") end
      b.setSelected((view.profession or false) == prof)
      b:ClearAllPoints(); b:SetPoint("TOPLEFT", menu, "TOPLEFT", 4, -4 - (i - 1) * 20); b:Show()
    end
    for i = #list + 1, #menu.rows do menu.rows[i]:Hide() end
    menu:SetHeight(8 + #list * 20)
    menu:ClearAllPoints(); menu:SetPoint("TOPLEFT", view.profButton, "BOTTOMLEFT", 0, -2)
    menu:Show()
  end
  view.note = newLabel(page, "", "GameFontHighlightSmall")           -- the detail pane's hint when no recipe is picked
  view.note:SetWidth(width - LEFT_W - 16)
  view.leftNote = newLabel(page, "", "GameFontDisableSmall")         -- the list's own message when it is empty
  view.leftNote:SetWidth(LEFT_W - 8)
  view.more = newLabel(page, "", "GameFontDisableSmall")      -- "Showing 15-28 of 120" under a list that scrolls
  view.more:SetWidth(LEFT_W)
  if view.more.SetWordWrap then view.more:SetWordWrap(false) end -- one line: a second one lay under the buttons
  view.offset = 0                                               -- the first list item shown (the list scrolls)
  local function tip(frame, ...)
    local lines = { ... }
    if not frame.SetScript then return end
    local oldEnter, oldLeave = frame.GetScript and frame:GetScript("OnEnter"), frame.GetScript and frame:GetScript("OnLeave")
    frame:SetScript("OnEnter", function(self, ...)
      if type(oldEnter) == "function" then oldEnter(self, ...) end
      if not GameTooltip then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      for i, line in ipairs(lines) do
        local text = type(line) == "function" and line() or line
        if text and text ~= "" then GameTooltip:AddLine(text, i == 1 and 1 or 0.8, i == 1 and 1 or 0.8, i == 1 and 1 or 0.8, true) end
      end
      GameTooltip:Show()
    end)
    frame:SetScript("OnLeave", function(self, ...)
      if type(oldLeave) == "function" then oldLeave(self, ...) end
      if GameTooltip then GameTooltip:Hide() end
    end)
  end
  -- Scroll the list by `steps` items (negative: up). Plain offset arithmetic, no protected calls.
  -- A scroll moves the rows only: the lists computed for the last draw are kept (each notch re-filtered and re-sorted
  -- every recipe, which made the wheel stutter), and a list already at its end does not redraw at all.
  function view.scrollBy(steps)
    local before = view.offset or 0
    view.offset = math.max(0, math.min(before + steps, view.maxOffset or math.huge))
    if view.offset == before then return end
    view.keepLists = true
    orders.refresh(true)
    view.keepLists = nil
  end
  local function wheel(frame)
    if frame.EnableMouseWheel then frame:EnableMouseWheel(true) end
    frame:SetScript("OnMouseWheel", function(_, delta) view.scrollBy(wheelRows(delta)) end)
  end
  -- The game's own scroll arrows (they were red "^" and "v" buttons).
  local function arrow(template, steps)
    local b = CreateFrame("Button", nil, page, template)
    b:SetWidth(18); b:SetHeight(18)
    b:SetScript("OnClick", function() view.scrollBy(steps()) end)
    ns.skinned("scrollArrow", b, template:find("Down") and "down" or "up")
    return b
  end
  -- A page is the rows that are visible now, less one so the last row stays in view.
  view.scrollUp = arrow("UIPanelScrollUpButtonTemplate", function() return -(view.visibleRows or LEFT_ROWS) + 1 end)
  view.scrollDown = arrow("UIPanelScrollDownButtonTemplate", function() return (view.visibleRows or LEFT_ROWS) - 1 end)
  -- A track with a thumb between the arrows shows where the list is and how much of it shows (there were only arrows).
  local function track()
    local t = CreateFrame("Frame", nil, page)
    t:SetWidth(8)
    t.back = t:CreateTexture(nil, "BACKGROUND")
    t.back:SetAllPoints(t)
    if t.back.SetColorTexture then t.back:SetColorTexture(0, 0, 0, 0.35) end
    t.thumb = t:CreateTexture(nil, "ARTWORK")
    t.thumb:SetWidth(6)
    if t.thumb.SetColorTexture then t.thumb:SetColorTexture(1, 0.82, 0, 0.75) end
    -- Where the thumb is: the share of the list shown sets its height, the first row shown its place.
    function t.update(height, offset, maxOffset, shown, total)
      height = math.max(12, height)
      t:SetHeight(height)
      local thumbH = math.max(12, math.floor(height * math.min(1, shown / math.max(1, total))))
      local y = maxOffset > 0 and math.floor((height - thumbH) * offset / maxOffset) or 0
      t.thumb:SetHeight(thumbH)
      t.thumb:ClearAllPoints(); t.thumb:SetPoint("TOP", t, "TOP", 0, -y)
      t.thumbY, t.thumbH = y, thumbH
    end
    t:Hide()
    return t
  end
  view.leftTrack = track()
  view.hitTrack = track()
  tip(view.scrollUp, function() return L("Previous page of recipes") end)
  tip(view.scrollDown, function() return L("Next page of recipes") end)

  -- Wheel catchers under the two lists: the wheel scrolls a list anywhere over it, not only over a row (between rows, and
  -- under a short list, it scrolled the whole window instead).
  local function catcher(onWheel)
    local c = CreateFrame("Frame", nil, page)
    local level = page.GetFrameLevel and page:GetFrameLevel()
    if c.SetFrameLevel and type(level) == "number" then c:SetFrameLevel(level) end
    if c.EnableMouseWheel then c:EnableMouseWheel(true) end
    c:SetScript("OnMouseWheel", function(_, delta) onWheel(delta) end)
    c:Hide()
    return c
  end
  view.leftWheel = catcher(function(delta) view.scrollBy(wheelRows(delta)) end)
  view.hitWheel = catcher(function(delta) if view.scrollHits then view.scrollHits(wheelRows(delta)) end end)
  -- The left list: matches, or Favourites, Recent and the professions. A row picks the recipe; its star favourites it.
  view.resultRows = {}
  for i = 1, MAX_LEFT_ROWS do
    local frame = CreateFrame("Button", nil, page)
    frame:SetWidth(LIST_W)
    frame:SetHeight(LEFT_ROW_H - 2)
    local row = { frame = frame, index = i }
    row.back = frame:CreateTexture(nil, "BACKGROUND")
    row.back:SetAllPoints(frame)
    row.setSelected = rowStates(frame)
    row.icon = frame:CreateTexture(nil, "ARTWORK")
    row.icon:SetWidth(16); row.icon:SetHeight(16)
    row.icon:SetPoint("LEFT", frame, "LEFT", 4, 0)
    if row.icon.SetTexCoord then row.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
    row.text = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint("LEFT", frame, "LEFT", 24, 0)
    row.text:SetWidth(LIST_W - 46)
    row.text:SetJustifyH("LEFT")
    -- One line, cut by its width with "..." (names were cut at 22 letters: "Bracer - Lesser Sta...").
    if row.text.SetWordWrap then row.text:SetWordWrap(false) end
    -- The star keeps the recipe in Favourites (gold = kept). The whole row picks the recipe.
    row.star = newStar(frame, 16, function()
      if row.item and row.item.entry then orders.toggleFavourite(row.item.entry); orders.refresh(true) end
    end)
    row.star:SetPoint("RIGHT", frame, "RIGHT", -4, 0)
    tip(row.star, function() return row.item and row.item.entry and orders.isFavourite(row.item.entry) and L("Remove from Favourites") or L("Add to Favourites") end)
    wheel(frame)
    if frame.SetScript then
      frame:SetScript("OnEnter", function(self)
        local item = row.item
        if not (GameTooltip and item and item.entry) then return end
        GameTooltip:SetOwner(self, "ANCHOR_LEFT")   -- left: the detail pane on the right stays readable
        GameTooltip:AddLine(tostring(orders.localName(item.entry) or "?"), 1, 0.82, 0)
        local detail = orders.detail({ key = tonumber(item.entry.key), name = item.entry.name, prof = item.entry.prof })
        local text = detail and orders.crafterText(detail)
        if text and text ~= "" then GameTooltip:AddLine(text, 1, 1, 1, true) end
        GameTooltip:AddLine(L("Click to see the reagents and request it."), 0.6, 0.6, 0.6, true)
        GameTooltip:Show()
      end)
      frame:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    end
    frame:SetScript("OnClick", function()
      local item = row.item
      if not item then return end
      if item.kind == "cat" then
        -- A category shows its recipes on the right; a branch also opens (or closes, when it was already the one shown).
        -- A closed branch opens and shows its recipes; a click on the open, shown branch closes it. One top category is
        -- open at a time, so the list stays short and what is under the mouse does not move far (Auction House style).
        local node = item.node
        if not node.leaf then
          local closing = node.open and view.cat == node.id
          if node.depth == 0 and not closing then
            for id in pairs(view.expanded) do if id ~= "Favourites" and id ~= "Recent" and id ~= node.id then view.expanded[id] = nil end end
          end
          view.expanded[node.id] = not closing
        end
        view.cat = node.id
        view.sel, view.hitOffset = nil, 0
        view.asked, view.askedShown = nil, nil
        orders.refresh(true)
      elseif item.kind == "header" then
        if item.group then
          view.expanded[item.id] = view.expanded[item.id] == false
          orders.refresh(true)
        end
      elseif item.entry then
        view.select(item.entry)
      end
    end)
    frame:Hide()
    view.resultRows[i] = row
  end

  -- (12 Dec 2026) The results table of a category or a search, Auction House style: Item, Lvl, Crafters, Online; a column
  -- heading sorts by it (a second click reverses), a row opens the order form.
  view.hitHeader = newLabel(page, "", "GameFontNormal")
  view.hitNote = newLabel(page, "", "GameFontDisableSmall")
  view.hitMore = newLabel(page, "", "GameFontDisableSmall")
  view.allCatsButton = newButton(page, "All categories", 120, function() view.cat = nil; view.sel = nil; view.hitOffset = 0; orders.refresh(true) end, 20)
  view.columns = {}
  for _, col in ipairs({ { id = "name", label = "Item" }, { id = "level", label = "Lvl" }, { id = "crafters", label = "Crafters" }, { id = "online", label = "Online" } }) do
    local b = CreateFrame("Button", nil, page)
    b:SetHeight(16)
    b.text = b:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    b.text:SetAllPoints(b)
    b.text:SetJustifyH(col.id == "name" and "LEFT" or "RIGHT")
    b.col = col
    pcall(b.SetHighlightTexture, b, "Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
    b:SetScript("OnClick", function()
      if view.sortBy == col.id then view.sortDesc = not view.sortDesc
      else view.sortBy = col.id; view.sortDesc = col.id ~= "name" and col.id ~= "level" end
      view.hitOffset = 0
      orders.refresh(true)
    end)
    tip(b, function() return L("Sort by this column (click again to reverse).") end)
    b:Hide()
    view.columns[#view.columns + 1] = b
  end
  function view.scrollHits(steps)
    local before = view.hitOffset or 0
    view.hitOffset = math.max(0, math.min(before + steps, view.hitMaxOffset or math.huge))
    if view.hitOffset == before then return end
    view.keepLists = true
    orders.refresh(true)
    view.keepLists = nil
  end
  view.hitUp = arrow("UIPanelScrollUpButtonTemplate", function() return 0 end)
  view.hitUp:SetScript("OnClick", function() view.scrollHits(-((view.hitRowsShown or 10) - 1)) end)
  view.hitDown = arrow("UIPanelScrollDownButtonTemplate", function() return 0 end)
  view.hitDown:SetScript("OnClick", function() view.scrollHits((view.hitRowsShown or 10) - 1) end)
  tip(view.hitUp, function() return L("Previous page of recipes") end)
  tip(view.hitDown, function() return L("Next page of recipes") end)
  view.hitRows = {}
  for i = 1, MAX_HIT_ROWS do
    local frame = CreateFrame("Button", nil, page)
    frame:SetHeight(HIT_ROW_H - 2)
    local row = { frame = frame, index = i }
    row.back = frame:CreateTexture(nil, "BACKGROUND")
    row.back:SetAllPoints(frame)
    row.setSelected = rowStates(frame)
    row.icon = frame:CreateTexture(nil, "ARTWORK")
    row.icon:SetWidth(18); row.icon:SetHeight(18)
    row.icon:SetPoint("LEFT", frame, "LEFT", 4, 0)
    if row.icon.SetTexCoord then row.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
    row.text = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint("LEFT", frame, "LEFT", 26, 0)
    row.text:SetJustifyH("LEFT")
    if row.text.SetWordWrap then row.text:SetWordWrap(false) end
    row.level = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.level:SetJustifyH("RIGHT")
    row.crafters = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.crafters:SetJustifyH("RIGHT")
    row.online = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.online:SetJustifyH("RIGHT")
    if frame.EnableMouseWheel then frame:EnableMouseWheel(true) end
    frame:SetScript("OnMouseWheel", function(_, delta) view.scrollHits(wheelRows(delta)) end)
    frame:SetScript("OnClick", function() if row.entry then view.select(row.entry) end end)
    frame:SetScript("OnEnter", function(self)
      local entry = row.entry
      if not (GameTooltip and entry) then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      -- Guilded never fills the game's tooltip from an item or spell (taint, see tests/addon-no-global-taint.test.ts):
      -- the name in its quality colour and the level, then who in the guild can make it.
      local q = ns.craftCatalog and ns.craftCatalog.QUALITY and ns.craftCatalog.QUALITY[entry.quality or 1] or "ffffd100"
      GameTooltip:AddLine("|c" .. q .. tostring(orders.localName(entry) or "?") .. "|r")
      if entry.level and entry.level > 0 then GameTooltip:AddLine(string.format(L("Level %d"), entry.level), 0.8, 0.8, 0.8) end
      if entry.nameOnly then
        GameTooltip:AddLine(L("Nobody in the guild is known for this. Request it by name and a crafter who knows it can claim it."), 1, 1, 1, true)
      else
        local detail = orders.detail({ key = tonumber(entry.key), name = entry.name, prof = entry.prof })
        local text = detail and orders.crafterText(detail)
        if text and text ~= "" then GameTooltip:AddLine("|cff40c0ffGuilded|r " .. text, 1, 1, 1, true) end
      end
      GameTooltip:AddLine(L("Click to see the reagents and request it."), 0.6, 0.6, 0.6, true)
      GameTooltip:Show()
    end)
    frame:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    frame:Hide()
    view.hitRows[i] = row
  end
  view.backButton = newButton(page, "< Results", 84, function() view.sel = nil; view.asked, view.askedShown = nil, nil; orders.refresh(true) end, 20)
  tip(view.backButton, function() return view.backWhere end)
  view.dDelivery = newLabel(page, "", "GameFontHighlightSmall")
  view.dDelivery:SetWidth(DETAIL_W)
  -- The detail pane: reagents, crafters, quantity, note, who brings the materials, Request.
  view.dTitle = newLabel(page, "", "GameFontNormalLarge")
  view.dTitle:SetWidth(DETAIL_W)
  view.dIcon = page:CreateTexture(nil, "ARTWORK")
  view.dIcon:SetWidth(32); view.dIcon:SetHeight(32)
  if view.dIcon.SetTexCoord then view.dIcon:SetTexCoord(0.08, 0.92, 0.08, 0.92) end
  view.dStar = newStar(page, 20, function()
    if view.sel then orders.toggleFavourite(view.sel); orders.refresh(true) end
  end)
  tip(view.dStar, function() return view.sel and orders.isFavourite(view.sel) and L("Remove from Favourites") or L("Add to Favourites") end)
  view.dProf = newLabel(page, "", "GameFontDisableSmall")
  view.dProf:SetWidth(DETAIL_W)
  -- One line, cut with "..." ("Cooking - level 25 - Consumables > Food and drink" wrapped onto the Reagents line).
  if view.dProf.SetWordWrap then view.dProf:SetWordWrap(false) end
  view.dReagentHeader = newLabel(page, "Reagents (have/need)", "GameFontNormalSmall")
  view.dReagents = {}
  for i = 1, MAX_REAGENT_ROWS do
    local frame = CreateFrame("Frame", nil, page)
    frame:SetWidth(DETAIL_W)
    frame:SetHeight(18)
    local row = { frame = frame }
    row.icon = frame:CreateTexture(nil, "ARTWORK")
    row.icon:SetWidth(16); row.icon:SetHeight(16)
    row.icon:SetPoint("LEFT", frame, "LEFT", 0, 0)
    row.text = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint("LEFT", frame, "LEFT", 22, 0)
    row.text:SetWidth(DETAIL_W - 24)
    row.text:SetJustifyH("LEFT")
    frame:Hide()
    view.dReagents[i] = row
  end
  view.dReagentNote = newLabel(page, "", "GameFontDisableSmall")
  view.dReagentNote:SetWidth(DETAIL_W)
  view.dCraftersHeader = newLabel(page, "Crafters", "GameFontNormalSmall")
  view.dCrafters = {}
  view.dCrafterHits = {}
  for i = 1, MAX_CRAFTER_ROWS do
    local label = newLabel(page, "", "GameFontHighlightSmall")
    label:SetWidth(DETAIL_W)
    view.dCrafters[i] = label
    -- A click on a crafter asks that one (a second click: anyone again).
    local hit = CreateFrame("Button", nil, page)
    hit:SetWidth(DETAIL_W); hit:SetHeight(CRAFTER_H)
    hit.setSelected = rowStates(hit)
    hit:SetScript("OnClick", function(self)
      local crafter = self.crafter
      if not crafter or crafter.me then return end
      if view.asked == crafter.name then view.asked, view.askedShown = nil, nil
      else view.asked, view.askedShown = crafter.name, crafter.shown end
      orders.refresh(true)
    end)
    hit:SetScript("OnEnter", function(self)
      if not (GameTooltip and self.crafter and not self.crafter.me) then return end
      GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
      GameTooltip:AddLine(view.asked == self.crafter.name and L("Click to ask anyone instead.") or string.format(L("Click to ask %s for it."), tostring(self.crafter.shown)), 1, 1, 1, true)
      GameTooltip:Show()
    end)
    hit:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    hit:Hide()
    view.dCrafterHits[i] = hit
  end
  -- Who is asked: a click on a crafter in the list asks that one; this button goes back to anyone (it used to cycle
  -- through the crafters, one click each, without showing who came next).
  view.askLine = newLabel(page, "", "GameFontHighlightSmall")
  if view.askLine.SetWordWrap then view.askLine:SetWordWrap(false) end
  view.askButton = newButton(page, "Ask anyone", 110, function()
    view.asked, view.askedShown = nil, nil
    orders.refresh(true)
  end, 20)
  view.qtyLabel = newLabel(page, "Quantity", "GameFontNormalSmall")
  view.qtyBox = newEdit(page, 40, true)
  view.qtyBox:SetText("1")
  view.tipLabel = newLabel(page, "Tip (gold)", "GameFontNormalSmall")
  view.tipBox = newEdit(page, 50, true)
  if view.tipBox.SetMaxLetters then view.tipBox:SetMaxLetters(5) end
  view.noteLabel = newLabel(page, "Note", "GameFontNormalSmall")
  view.noteBox = newEdit(page, DETAIL_W - 160)
  view.noteBox:SetMaxLetters(60)
  -- Materials: two choices side by side, the chosen one lit (it was one button whose text flipped on each click).
  view.matsLabel = newLabel(page, "Materials", "GameFontNormalSmall")
  local function matsChoice(text, value)
    local b = newButton(page, text, 120, function() view.mats = value; orders.refresh(true) end, 22)
    if helpers.skinNav then helpers.skinNav(b, "tab") end
    b.value = value
    return b
  end
  view.matsMine = matsChoice("I bring them", true)
  tip(view.matsMine, L("I bring them"), L("You bring the materials: trade them, or mail them once someone claims it."))
  view.matsCrafter = matsChoice("Crafter provides", false)
  view.requestButton = newButton(page, "Request", 120, function() view.request() end, 24)
  view.requestWidgets = { view.onlineButton, view.guildButton, view.profButton, view.hitHeader, view.hitNote, view.hitMore, view.allCatsButton,
    view.hitUp, view.hitDown, view.backButton, view.dDelivery, view.tipLabel, view.tipBox, view.scrollUp, view.scrollDown, view.note, view.leftNote, view.more, view.dTitle, view.dIcon, view.dStar, view.dProf, view.dReagentHeader, view.dReagentNote,
    view.dCraftersHeader, view.askButton, view.qtyLabel, view.qtyBox, view.noteLabel, view.noteBox, view.matsLabel, view.matsMine, view.matsCrafter, view.askLine, view.requestButton, view.clearButton,
    view.leftWheel, view.hitWheel, view.leftTrack, view.hitTrack }
  for _, label in ipairs(view.dCrafters) do view.requestWidgets[#view.requestWidgets + 1] = label end
  for _, hit in ipairs(view.dCrafterHits) do view.requestWidgets[#view.requestWidgets + 1] = hit end
  for _, col in ipairs(view.columns) do view.requestWidgets[#view.requestWidgets + 1] = col end

  function view.select(entry)
    -- A name nobody is known for (the results' "Request by name" row) is picked as that name alone.
    if entry and entry.nameOnly then entry = { name = entry.name } end
    view.sel = entry and { key = tonumber(entry.key), name = entry.name, prof = entry.prof or entry.profession or (type(entry.crafters) == "table" and entry.crafters[1] and entry.crafters[1].profession) or nil } or nil
    view.asked, view.askedShown = nil, nil
    -- A recipe already in Recent stays where it is, so the list does not jump under the mouse; Request moves it up.
    -- A typed name with no recipe behind it is not a pick worth keeping: it reaches Recent only when it is requested.
    if entry and entry.key and not orders.isRecent(entry) then orders.addRecent(entry) end
    orders.refresh(true)
  end

  function view.request()
    local sel = view.sel
    if not sel then return end
    local detail = orders.detail(sel)
    local asked = nil   -- the asked crafter, by full "First Last" name, only when that one can make this item
    for _, crafter in ipairs(detail.crafters or {}) do
      if view.asked and crafter.name == view.asked then asked = crafter.shown or crafter.name end
    end
    local saved, why = orders.submit({ item = detail.name, key = detail.key, prof = detail.crafters[1] and detail.crafters[1].profession or sel.prof,
      qty = tonumber(view.qtyBox:GetText()) or 1, note = orders.noteWithTip(view.noteBox:GetText(), view.tipBox:GetText()), asked = asked, mats = view.mats })
    if not saved then if ns.message then ns.message(why) end return end
    orders.addRecent(sel)
    view.noteBox:SetText("")
    view.tipBox:SetText("")
    view.qtyBox:SetText("1")
    view.asked, view.askedShown, view.mats = nil, nil, false   -- the options are for that one request
    orders.refresh()
    if ns.message then ns.message(string.format(L("Asked the guild for %dx %s. It is posted on Discord with your next sync."), saved.qty, saved.item)) end
  end

  -- The two lists.
  local function listRow(parent, withTooltip, tall)
    local frame = CreateFrame("Frame", nil, parent)
    frame:SetWidth(width)
    frame:SetHeight(tall and MINE_ROW_H - 2 or ROW_H - 2)
    local row = { frame = frame }
    row.text = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint(tall and "TOPLEFT" or "LEFT", frame, tall and "TOPLEFT" or "LEFT", 4, tall and -5 or 0)
    row.text:SetWidth(width - (tall and 210 or 176))
    row.text:SetJustifyH("LEFT")
    if tall then
      row.chips = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      row.chips:SetPoint("TOPLEFT", frame, "TOPLEFT", 4, -28) -- under the buttons: the steps take the whole width
      row.chips:SetWidth(width - 8)
      row.chips:SetJustifyH("LEFT")
    end
    row.second = newButton(frame, "Done", 80, nil, 22)
    row.second:SetPoint(tall and "TOPRIGHT" or "RIGHT", frame, tall and "TOPRIGHT" or "RIGHT", -2, tall and -2 or 0)
    row.first = newButton(frame, "Claim", 80, nil, 22)
    row.first:SetPoint("RIGHT", row.second, "LEFT", -4, 0)
    local back = frame:CreateTexture(nil, "BACKGROUND")
    back:SetAllPoints(frame)
    if back.SetColorTexture then back:SetColorTexture(1, 1, 1, 0.06) end
    if withTooltip and frame.EnableMouse then
      frame:EnableMouse(true)
      frame:SetScript("OnEnter", function(self)
        if not (GameTooltip and row.order) then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        GameTooltip:AddLine(tostring(row.order.item or "?"))
        GameTooltip:AddLine(orders.reagentText(row.order), 1, 1, 1, true)
        if row.order.note and row.order.note ~= "" then GameTooltip:AddLine("\"" .. row.order.note .. "\"", 0.7, 0.7, 0.7, true) end
        GameTooltip:Show()
      end)
      frame:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    end
    frame:Hide()
    return row
  end
  local function act(self)
    if self.action == "received" then
      if orders.markReceived(self.orderId) and ns.message then ns.message(L("Marked as received. It leaves My requests.")) end
      orders.refresh(true)
      return
    end
    if type(self.ref) == "string" then   -- a request that has not reached Discord: taken back
      if orders.cancelPending(self.ref) and ns.message then ns.message(L("Request withdrawn. If Discord already has it, it shows up again here to cancel.")) end
      orders.refresh()
      return
    end
    local saved, why = orders.act(self.orderId, self.action)
    if ns.message then
      if not saved then ns.message(why)
      elseif self.action == "claim" then ns.message(L("Order claimed. Your companion tells Discord with your next sync (or a guildmate's does)."))
      elseif self.action == "done" then ns.message(L("Order marked done. The requester gets a Discord message after your next sync."))
      elseif self.action == "cancel" then ns.message(L("Request cancelled. Discord is told with your next sync."))
      else ns.message(L("Order given back.")) end
    end
    orders.refresh(true)
  end
  view.mineHeader = newLabel(page, "My requests", "GameFontNormal")
  view.mineEmpty = newLabel(page, "", "GameFontDisableSmall")
  view.mineEmpty:SetWidth(width)
  view.goRequest = newButton(page, "Find something to request", 200, function() view.sub = "request"; view.browse = nil; orders.refresh(true) end, 22)
  view.mineRows = {}
  for i = 1, MINE_ROWS do
    local row = listRow(page, false, true)
    row.first:SetScript("OnClick", act); row.second:SetScript("OnClick", act)
    view.mineRows[i] = row
  end
  view.forMeHeader = newLabel(page, "Requests for me", "GameFontNormal")
  view.allButton = newButton(page, "Show all open orders", 170, function() view.all = not view.all; orders.refresh(true) end, 22)
  view.forMeEmpty = newLabel(page, "", "GameFontDisableSmall")
  view.forMeEmpty:SetWidth(width)
  view.forMeRows = {}
  for i = 1, LIST_ROWS do
    local row = listRow(page, true)
    row.first:SetScript("OnClick", act); row.second:SetScript("OnClick", act)
    view.forMeRows[i] = row
  end
  view.shopHeader = newLabel(page, "Shopping list", "GameFontNormal")
  view.shopNote = newLabel(page, "", "GameFontDisableSmall")
  view.shopNote:SetWidth(width)
  view.shopRows = {}
  for i = 1, SHOP_ROWS do
    local frame = CreateFrame("Frame", nil, page)
    frame:SetWidth(width)
    frame:SetHeight(18)
    local row = { frame = frame }
    row.icon = frame:CreateTexture(nil, "ARTWORK")
    row.icon:SetWidth(16); row.icon:SetHeight(16)
    row.icon:SetPoint("LEFT", frame, "LEFT", 4, 0)
    row.text = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    row.text:SetPoint("LEFT", frame, "LEFT", 26, 0)
    row.text:SetWidth(width - 30)
    row.text:SetJustifyH("LEFT")
    frame:Hide()
    view.shopRows[i] = row
  end
  view.hint = newLabel(page, "Claim an order, craft it, then press Done. Trade or mail the item to the requester; gold never goes through Guilded.", "GameFontDisableSmall")
  view.hint:SetWidth(width - 12) -- inside the visible page, wrapping

  view.shareButton = newButton(page, "Share my recipes", 150, function() if helpers.run then helpers.run("recipes share") end end, 22)
  view.sourceLabel = newLabel(page, "", "GameFontDisableSmall")
  view.sourceLabel:SetWidth(math.max(120, width - SOURCE_X - 6))

  -- Advanced: my professions, cooldowns, order alerts (collapsed).
  view.advancedButton = newButton(page, "Advanced", 120, function() view.advanced = not view.advanced; orders.refresh(true) end, 22)
  view.alertsButton = newButton(page, "Order alerts: on", 150, function() orders.setAlerts(not orders.alertsOn()); orders.refresh(true) end, 22)
  view.professions = newLabel(page, "My professions", "GameFontNormal")
  view.mineLabel = newLabel(page, "", "GameFontHighlightSmall")
  view.mineLabel:SetWidth(width)
  view.cooldowns = newLabel(page, "Cooldowns", "GameFontNormal")
  view.cooldownLabel = newLabel(page, "", "GameFontHighlightSmall")
  view.cooldownLabel:SetWidth(width)
  if helpers.ui then helpers.ui.craftMine, helpers.ui.craftCooldowns, helpers.ui.craftHeight = view.mineLabel, view.cooldownLabel, function() return view.height() end end

  function view.height()
    return view.contentHeight or 600
  end
  -- The height of the area that shows the page (the main window's scroll frame), or nil when unknown.
  function view.viewport()
    local scroll = helpers.ui and helpers.ui.guildScroll
    local height = scroll and scroll.GetHeight and scroll:GetHeight()
    if type(height) == "number" and height >= 200 then return height end
    return nil
  end

  page:HookScript("OnShow", function() view.browse = nil; orders.refresh(true) end)
  return view
end

local function textHeight(label)
  local height = label and label.GetStringHeight and label:GetStringHeight()
  return type(height) == "number" and height or 16
end

local function place(widget, page, x, y)
  widget:ClearAllPoints()
  widget:SetPoint("TOPLEFT", page, "TOPLEFT", x, y)
end

-- Request sub-tab: search, results, options.
-- The item's icon, when the game knows it (never an error).
local function iconFor(id)
  if not id then return nil end
  local ok, icon = pcall(function()
    if C_Item and C_Item.GetItemIconByID then return C_Item.GetItemIconByID(id) end
    if GetItemIcon then return GetItemIcon(id) end
  end)
  return ok and icon or nil
end

local function crafterLine(crafter)
  local who = crafter.me and L("you") or crafter.shown
  local state
  if crafter.online then state = "|cff20ff20" .. L("online") .. "|r"
  else
    local ago = ns.recipes and ns.recipes.lastSeenText and ns.recipes.lastSeenText(crafter.name, false, crafter.seenAt)
    state = "|cff909090" .. (ago and string.format(L("seen %s ago"), ago) or L("last seen unknown")) .. "|r"
  end
  local prof = crafter.profession and (ns.util and ns.util.professionLabel and ns.util.professionLabel(crafter.profession) or crafter.profession) or nil
  return string.format("%s  %s%s", who, state, prof and ("  |cffaaaaaa" .. prof .. "|r") or "")
end

local function renderDetail(view, page, x, y, off)
  local sel = view.sel
  if not sel then
    if off then
      view.note:SetText(L("Your officers turned crafting orders off (in Discord: /config craft orders)."))
    else
      -- A short how-to and what the guild knows, instead of an empty pane.
      local lines = { "|cffffd100" .. L("How it works") .. "|r",
        "1. " .. L("Find it: browse the categories on the left, or type a name (or shift-click an item) above."),
        "2. " .. L("Pick it, say who brings the materials, add a tip if you like, ask one crafter or anyone, and press Request."),
        "3. " .. L("A crafter claims it. Online: meet and trade. Offline: they mail you the item. Discord tells you when it is done."),
        "", "|cffffd100" .. L("Tips for a quick craft") .. "|r",
        "- " .. L("Pick a recipe with a green online count: it can be made today."),
        "- " .. L("Bring the materials (shown with what is in your bags): crafters take those orders first."),
        "- " .. L("A small tip thanks the crafter for their time and rare recipes.") }
      local stats = orders.guildStats()
      if stats.recipes > 0 then
        lines[#lines + 1] = ""
        lines[#lines + 1] = "|cffaaaaaa" .. string.format(L("%d recipes from %d crafters, %d online now."), stats.recipes, stats.crafters, stats.online) .. "|r"
      end
      view.note:SetText(table.concat(lines, "\n"))
    end
    place(view.note, page, x, y - 4); view.note:Show()
    return y - math.max(18, textHeight(view.note) + 6)
  end
  local detail = orders.detail(sel)
  local qty = math.max(1, math.min(200, math.floor(tonumber(view.qtyBox:GetText()) or 1)))
  -- Back to the results the recipe came from (a category or a search), like the Auction House.
  -- It sits on the title's line, left of the star, and says where it goes back to on hover (its own line under the
  -- form's top cost the order form a reagent and a crafter, 12 Dec 2026).
  local back = view.hits and #view.hits > 1
  if back then
    local where = view.filter and view.filter.cat and ns.craftCatalog and ns.craftCatalog.categoryLabel(view.filter.cat) or nil
    view.backWhere = where or string.format(L("Search: %s"), clip(view.query or "", 30))
    if view.backButton.SetWidth then view.backButton:SetWidth(84) end
    place(view.backButton, page, x + DETAIL_W - 22 - 88, y + 2); view.backButton:Show()
  end
  -- The item's icon beside its name, the favourite star on the right.
  local prof = sel.prof and (ns.util and ns.util.professionLabel and ns.util.professionLabel(sel.prof) or sel.prof)
  if view.dIcon.SetTexture then view.dIcon:SetTexture(orders.recipeIcon(detail.key, sel.prof)) end
  place(view.dIcon, page, x, y); view.dIcon:Show()
  view.dTitle:SetWidth(DETAIL_W - 64 - (back and 88 or 0))
  -- Beside "< Results" the name stays on one line and ends in "..." (two lines took a reagent's room, 12 Dec 2026).
  if view.dTitle.SetWordWrap then view.dTitle:SetWordWrap(not back) end
  local meta = ns.craftCatalog and ns.craftCatalog.data() and detail.key and ns.craftCatalog.data().items[detail.key]
  local colour = meta and ns.craftCatalog.QUALITY[meta[3]] or "ffffd100"
  view.dTitle:SetText("|c" .. colour .. tostring(orders.localName(detail) or "?") .. "|r")
  place(view.dTitle, page, x + 38, y); view.dTitle:Show()
  view.dStar.setOn(orders.isFavourite(sel))
  place(view.dStar, page, x + DETAIL_W - 22, y); view.dStar:Show()
  -- The title may wrap onto two lines: the lines under it start below its real height.
  local titleH = math.min(40, textHeight(view.dTitle))
  y = y - math.max(18, titleH + 2)
  view.dProf:SetWidth(DETAIL_W - 64)
  -- Profession, required level and where it sits in the categories: "Tailoring - level 22 - Armor > Cloth > Chest".
  local sub = { prof }
  if meta and meta[4] and meta[4] > 0 then sub[#sub + 1] = string.format(L("level %d"), meta[4]) end
  if meta and ns.craftCatalog then sub[#sub + 1] = ns.craftCatalog.categoryLabel(ns.craftCatalog.categoryId(meta[1])) end
  view.dProf:SetText(table.concat(sub, " - "))
  place(view.dProf, page, x + 38, y); view.dProf:Show()
  y = y - math.max(18, 36 - titleH - 2)

  -- Reagents with what is in your bags.
  view.dReagentHeader:SetText(view.mats and L("Reagents you bring (have/need)") or L("Reagents (have/need)"))
  place(view.dReagentHeader, page, x, y); view.dReagentHeader:Show()
  y = y - 16
  local reagents = orders.reagents({ key = detail.key, qty = qty }) or {}
  -- The order block's height is known first: the reagents and the crafters share the room above it, and at least four
  -- crafter lines always stay (the online ones first), so the list is never just "21 more crafters" (in-game test, 12 Dec 2026).
  -- (The "you bring the materials" hint is the "I bring them" button's tooltip, and the reagent header says it: as a second
  -- line here it took the room of a reagent and a crafter, 12 Dec 2026.)
  view.dDelivery:SetText(orders.deliveryText(detail, view.asked, false))
  local deliveryH = math.max(14, textHeight(view.dDelivery) + 2)
  local blockH = deliveryH + 6 + 26 + 26 + 26 + 28   -- the rows below: quantity and tip, note, materials, who is asked and Request
  local floor = view.paneBottom   -- the lowest y the pane may use (nil when the window's height is unknown)
  local reagentRows = #view.dReagents
  -- The room left for reagents: the crafters header (18), five crafter lines (5 x 16) and the gaps (4 + 6 + 4). A cut list
  -- spends its last row on the "N more" note, which is one pixel taller than a row: the "I bring them" hint (two lines) made
  -- the form 11 px taller than the window (in-game test, 12 Dec 2026).
  -- (The "< Results  Search: ..." line above can leave too little: the reagents then give up rows down to one line, and
  -- only after that the crafters go below five lines, so the bottom row is never cut, in-game test, 12 Dec 2026.)
  if floor then
    -- Exact: the crafters take their header (16), five lines and the gap under them (4); 4 px under the reagents. A list
    -- that is cut spends its last row on the "N more" note (one line). Only when two rows do not fit does the list go lower.
    -- Only as many crafter lines as there are crafters (up to five: four names and "N more"); a recipe with one or two
    -- crafters gives the rest to its reagents (the flask showed 1 of 4 reagents over 60 px of nothing, 12 Dec 2026).
    local crafterLines = math.min(5, math.max(1, #(detail.crafters or {})))
    local room = y - (floor + blockH) - 16 - crafterLines * CRAFTER_H - 4 - 4
    local fitAll = math.floor(room / 19)
    if #reagents <= fitAll then reagentRows = math.max(1, #reagents)
    else reagentRows = math.max(1, math.min(reagentRows, math.floor((room - 1) / 19))) end
  end
  local reagentsShown = #reagents <= reagentRows and #reagents or reagentRows - 1
  for i, row in ipairs(view.dReagents) do
    local mat = i <= reagentsShown and reagents[i] or nil
    if mat then
      local enough = mat.have and mat.have >= mat.need
      local colour = mat.have == nil and "|cffffffff" or enough and "|cff20ff20" or "|cffff4040"
      row.text:SetText(string.format("%s%s/%d|r %s", colour, mat.have and tostring(mat.have) or "?", mat.need, clip(mat.name, 34)))
      local icon = iconFor(mat.id)
      if row.icon.SetTexture then row.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark") end
      place(row.frame, page, x, y); row.frame:Show()
      y = y - 19
    else
      row.frame:Hide()
    end
  end
  if #reagents == 0 or reagentsShown < #reagents then
    view.dReagentNote:SetText(#reagents == 0 and L("Open your profession window once to see the reagents.")
      or string.format(L("%d more reagents"), #reagents - reagentsShown))
    place(view.dReagentNote, page, x, y); view.dReagentNote:Show()
    y = y - math.max(14, textHeight(view.dReagentNote)) - 4
  else view.dReagentNote:Hide() end
  y = y - 4
  -- The order block (delivery, quantity and tip, note, materials, who is asked, Request) sits at the bottom of the pane,
  -- always in the same place like the Auction House's Buy button; the crafters list takes the room between.
  -- Crafters: online state, last seen and profession.
  local crafters = detail.crafters or {}
  local others = 0
  for _, crafter in ipairs(crafters) do if not crafter.me then others = others + 1 end end
  view.dCraftersHeader:SetText(string.format("%s (%d)", L("Crafters"), #crafters) .. (others > 0 and not view.asked and ("  |cff808080" .. L("click one to ask them") .. "|r") or ""))
  place(view.dCraftersHeader, page, x, y); view.dCraftersHeader:Show()
  -- "Ask anyone" sits on the Crafters line, so the "Asking X" line by Request has room for the whole name
  -- (it was cut to "Asking Aeth...", in-game test, 12 Dec 2026).
  if view.asked then
    view.askButton:SetText(L("Ask anyone"))
    place(view.askButton, page, x + DETAIL_W - 110, y + 3); view.askButton:Show()
  else view.askButton:Hide() end
  y = y - 16
  local room = #view.dCrafters
  -- At least four names and the "N more" line (only three names showed, in-game test, 12 Dec 2026); the reagents give up their rows first.
  if floor then room = math.max(2, math.min(room, math.floor((y - (floor + blockH) - 4) / CRAFTER_H))) end
  for _, hit in ipairs(view.dCrafterHits) do hit:Hide(); hit.crafter = nil end
  for _, label in ipairs(view.dCrafters) do label:Hide() end
  if #crafters == 0 then
    view.dCrafters[1]:SetText("|cff909090" .. L("nobody known") .. "|r")
    place(view.dCrafters[1], page, x, y); view.dCrafters[1]:Show()
    y = y - CRAFTER_H
  else
    -- The ones online first, so the ones who can craft now are never cut off. Clicking a crafter does not move them
    -- (moving the asked one to the top felt jumpy, 12 Dec 2026); only when they would be cut off do they take the last line.
    local list = {}
    for _, crafter in ipairs(crafters) do if crafter.online then list[#list + 1] = crafter end end
    for _, crafter in ipairs(crafters) do if not crafter.online then list[#list + 1] = crafter end end
    local fits = #list <= room and #list or room - 1   -- the last line says how many more when they do not all fit
    if view.asked and fits >= 1 and fits < #list then
      for i = fits + 1, #list do
        if list[i].name == view.asked then table.insert(list, fits, table.remove(list, i)); break end
      end
    end
    for i = 1, fits do
      local crafter, label = list[i], view.dCrafters[i]
      local asked = view.asked and crafter.name == view.asked
      label:SetText((asked and "|cffffd100> |r" or "") .. crafterLine(crafter))
      place(label, page, x + 4, y); label:Show()
      local hit = view.dCrafterHits[i]
      if hit and not crafter.me then
        hit.crafter = crafter
        if hit.setSelected then hit.setSelected(asked) end
        place(hit, page, x, y + 1); hit:Show()
      end
      y = y - CRAFTER_H
    end
    if fits < #list then
      local label = view.dCrafters[fits + 1]
      label:SetText("|cff909090" .. string.format(L("%d more crafters"), #list - fits) .. "|r")
      place(label, page, x + 4, y); label:Show()
      y = y - CRAFTER_H
    end
  end
  y = y - 4
  if floor then y = math.min(y, floor + blockH) end
  place(view.dDelivery, page, x, y); view.dDelivery:Show()
  y = y - deliveryH - 6
  -- Quantity and tip, then the note.
  place(view.qtyLabel, page, x, y - 5); view.qtyLabel:Show()
  place(view.qtyBox, page, x + 62, y - 1); view.qtyBox:Show()
  place(view.tipLabel, page, x + 112, y - 5); view.tipLabel:Show()
  place(view.tipBox, page, x + 182, y - 1); view.tipBox:Show()
  y = y - 26
  place(view.noteLabel, page, x, y - 5); view.noteLabel:Show()
  view.noteBox:SetWidth(math.max(60, DETAIL_W - 66))
  place(view.noteBox, page, x + 62, y - 1); view.noteBox:Show()
  y = y - 26
  -- Materials: I bring them | Crafter provides (the chosen one lit).
  place(view.matsLabel, page, x, y - 5); view.matsLabel:Show()
  local choiceW = math.max(90, math.floor((DETAIL_W - 66 - 4) / 2))
  for i, b in ipairs({ view.matsMine, view.matsCrafter }) do
    b:SetWidth(choiceW)
    if b.LockHighlight then if (view.mats and true or false) == b.value then b:LockHighlight() else b:UnlockHighlight() end end
    place(b, page, x + 62 + (i - 1) * (choiceW + 4), y); b:Show()
  end
  y = y - 26
  -- Who is asked, and Request on the right.
  view.askLine:SetWidth(math.max(80, DETAIL_W - 124 - 8))
  view.askLine:SetText(view.askedShown and string.format(L("Asking %s"), "|cffffd100" .. tostring(view.askedShown) .. "|r")
    or ("|cffaaaaaa" .. L("Asking anyone in the guild") .. "|r"))
  place(view.askLine, page, x, y - 6); view.askLine:Show()
  setShown(view.requestButton, not off)
  place(view.requestButton, page, x + DETAIL_W - 124, y - 2)
  y = y - 28
  return y
end

-- The results table (a category or a search) in the right pane: a heading with where you are, sortable columns, rows that
-- scroll with the wheel. Returns the y under it.
local function renderResults(view, page, x, y, rows)
  local catalog = ns.craftCatalog
  local hits = view.hits or {}
  local f = view.filter or {}
  local where = f.cat and catalog.categoryLabel(f.cat) or L("All categories")
  local heading = f.query and string.format(L("%s: %d matches for \"%s\""), where, view.total or 0, clip(view.query or "", 24))
    or string.format("%s (%d)", where, view.total or #hits)
  view.hitHeader:SetWidth(DETAIL_W - (f.cat and 126 or 0))
  view.hitHeader:SetText("|cffffd100" .. heading .. "|r")
  place(view.hitHeader, page, x, y); view.hitHeader:Show()
  if f.cat then place(view.allCatsButton, page, x + DETAIL_W - 122, y + 3); view.allCatsButton:Show() end
  y = y - 20
  -- Column headings: Item | Lvl | Crafters | Online, the sorted one marked with an arrow.
  local cols = { name = { 22, DETAIL_W - 172 }, level = { DETAIL_W - 148, 30 }, crafters = { DETAIL_W - 112, 52 }, online = { DETAIL_W - 56, 46 } }
  for _, b in ipairs(view.columns) do
    local c = cols[b.col.id]
    local label = L(b.col.label)
    if view.sortBy == b.col.id then label = label .. (view.sortDesc and " v" or " ^") end
    b.text:SetText(label)
    b:SetWidth(c[2])
    place(b, page, x + c[1], y); b:Show()
  end
  y = y - 18
  -- As many rows as the pane has room for above its bottom (less the "Showing a-b of n" line), else what the caller says.
  if view.paneBottom then rows = math.floor((y - view.paneBottom - 18) / HIT_ROW_H) end
  local shownRows = math.max(4, math.min(MAX_HIT_ROWS, rows))
  view.hitRowsShown = shownRows
  local maxOffset = math.max(0, #hits - shownRows)
  view.hitMaxOffset = maxOffset
  view.hitOffset = math.max(0, math.min(view.hitOffset or 0, maxOffset))
  local top = y
  local shown = 0
  for i, row in ipairs(view.hitRows) do
    local entry = i <= shownRows and hits[view.hitOffset + i] or nil
    row.entry = entry
    if entry then
      shown = shown + 1
      row.frame:SetWidth(DETAIL_W)
      local name = entry.nameOnly and string.format(L("Request \"%s\" by name"), entry.name) or orders.shortName(orders.localName(entry), 40)
      local colour = entry.nameOnly and "ffffd100" or catalog.QUALITY[entry.quality or 1] or "ffffffff"
      row.text:SetWidth(DETAIL_W - 172)
      row.text:SetText("|c" .. colour .. clip(name, 60) .. "|r" .. (entry.mine and " |cff808080(" .. L("you") .. ")|r" or ""))
      if row.icon.SetTexture then row.icon:SetTexture(entry.nameOnly and QUESTION or orders.recipeIcon(entry.key, entry.prof)) end
      row.level:SetText(entry.level and entry.level > 0 and tostring(entry.level) or "")
      row.crafters:SetText(entry.nameOnly and "" or entry.crafters > 0 and tostring(entry.crafters) or "|cff808080-|r")
      row.online:SetText(entry.nameOnly and "" or entry.online > 0 and ("|cff20ff20" .. entry.online .. "|r") or "|cff8080800|r")
      for id, label in pairs({ level = row.level, crafters = row.crafters, online = row.online }) do
        label:ClearAllPoints(); label:SetWidth(cols[id][2]); label:SetPoint("LEFT", row.frame, "LEFT", cols[id][1], 0)
      end
      local selected = view.sel and entry.key and view.sel.key == entry.key
      if row.back.SetColorTexture then row.back:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.05 or 0.015) end
      row.setSelected(selected and true or false)
      place(row.frame, page, x, y); row.frame:Show()
      y = y - HIT_ROW_H
    else
      row.frame:Hide()
    end
  end
  view.hitWheel:SetWidth(DETAIL_W); view.hitWheel:SetHeight(math.max(1, shownRows * HIT_ROW_H))
  place(view.hitWheel, page, x, top); view.hitWheel:Show()
  local scrolls = #hits > shownRows
  setShown(view.hitUp, scrolls); setShown(view.hitDown, scrolls)
  if scrolls then
    place(view.hitUp, page, x + DETAIL_W + 2, top)
    place(view.hitDown, page, x + DETAIL_W + 2, top - (shownRows - 1) * HIT_ROW_H)
    view.hitTrack.update(shownRows * HIT_ROW_H - 40, view.hitOffset, maxOffset, shown, #hits)
    place(view.hitTrack, page, x + DETAIL_W + 7, top - 19); view.hitTrack:Show()
    view.hitMore:SetText(string.format(L("Showing %d-%d of %d. Scroll with the mouse wheel."), view.hitOffset + 1, view.hitOffset + shown, #hits))
    place(view.hitMore, page, x, y - 2); view.hitMore:Show(); y = y - 16
  end
  if #hits == 0 or (hits[1] and hits[1].nameOnly) then
    local message
    if view.onlineOnly then message = L("Nobody who can craft these is online right now.")
    elseif view.guildOnly then message = L("Nobody in the guild has shared a recipe for that yet. Untick Guild can craft to see every recipe in the game.")
    else message = L("Nothing matches. Try fewer words, another category or All professions.") end
    view.hitNote:SetWidth(DETAIL_W)
    view.hitNote:SetText(message)
    place(view.hitNote, page, x, y - 4); view.hitNote:Show()
    y = y - math.max(18, textHeight(view.hitNote) + 8)
  end
  return y
end

-- Request sub-tab (12 Dec 2026, Dragonflight-style): the search and filters on top, the category tree on the left, and on the
-- right the results of a category or a search, or the order form of the picked recipe.
local function renderRequest(view, page, y, off)
  local keep = view.keepLists and view.lastItems
  if not keep then orders.browseState(view) end
  setShown(view.box, true); setShown(view.searchButton, true)
  place(view.box, page, 6, y); place(view.searchButton, page, 344, y + 3)
  place(view.clearButton, page, 314, y - 4)
  local boxLevel = view.box.GetFrameLevel and view.box:GetFrameLevel()
  if type(boxLevel) == "number" and view.clearButton.SetFrameLevel then view.clearButton:SetFrameLevel(boxLevel + 3) end
  setShown(view.clearButton, (view.box:GetText() or "") ~= "")
  y = y - 28
  -- Filters: Guild can craft, Crafter online now, the profession.
  place(view.guildButton, page, 2, y + 3)
  if view.guildButton.SetChecked then view.guildButton:SetChecked(view.guildOnly and true or false) end
  view.guildButton:Show()
  -- After the words of the first box, whatever their length.
  local words = view.guildButton.label.GetStringWidth and view.guildButton.label:GetStringWidth()
  local onlineX = math.max(150, type(words) == "number" and math.ceil(words) + 34 or 0)
  place(view.onlineButton, page, onlineX, y + 3)
  if view.onlineButton.label.SetWidth then view.onlineButton.label:SetWidth(290 - onlineX); view.onlineButton.label:SetJustifyH("LEFT") end
  if view.onlineButton.SetChecked then view.onlineButton:SetChecked(view.onlineOnly and true or false) end
  view.onlineButton:Show()
  local prof = view.profession and (ns.util and ns.util.professionLabel and ns.util.professionLabel(view.profession) or view.profession) or L("All")
  view.profButton:SetText(string.format(L("Profession: %s"), prof))
  place(view.profButton, page, 316, y + 2); view.profButton:Show()
  y = y - 30
  local top = y
  -- Left list. It takes the window's whole height under the filter line, less the footer (Share and Advanced on one
  -- line) and the page's padding, so the window itself never needs a scrollbar for it; with the whole list fitting,
  -- it has no scroll arrows and no "Showing a-b of n" line either (seen with 24 items on 14 rows, 10 Dec 2026).
  local items = keep and view.lastItems or orders.requestItems(view)
  view.lastItems = items
  local rows = LEFT_ROWS
  local viewport = view.viewport and view.viewport()
  -- The lowest y the right pane may use: its order block is pinned there (nil when the window's height is unknown).
  -- (No scroll padding: the page is exactly the window's height while it fits, so those 24 px were empty space.)
  view.paneBottom = viewport and (y - (viewport - (-y) - FOOTER_H - 12 - 6 - 30)) or nil
  if viewport then
    local room = viewport - (-y) - FOOTER_H - 12 - 6 - 30   -- 12 + 6: the margins under the list, 30: the window's status line
    local fitAll = math.floor(room / LEFT_ROW_H)
    if #items <= fitAll then rows = fitAll
    else rows = math.floor((room - 16) / LEFT_ROW_H) end   -- 16: the "Showing a-b of n" line
    rows = math.max(MIN_LEFT_ROWS, math.min(MAX_LEFT_ROWS, rows))
  end
  view.visibleRows = rows
  local maxOffset = math.max(0, #items - rows)
  view.maxOffset = maxOffset
  view.offset = math.max(0, math.min(view.offset or 0, maxOffset))
  local listTop = y
  local shown = 0
  for i, row in ipairs(view.resultRows) do
    local item = i <= rows and items[view.offset + i] or nil
    row.item = item
    if item then
      shown = shown + 1
      local selected = view.sel and item.entry and ((view.sel.key and view.sel.key == tonumber(item.entry.key)) or (not view.sel.key and fold(view.sel.name) == fold(item.entry.name)))
      row.text:ClearAllPoints()
      if item.kind == "cat" then
        local node = item.node
        local mark = node.leaf and "" or (node.open and "- " or "+ ")
        local on = view.cat == node.id
        local colour = on and "|cffffffff" or node.depth == 0 and "|cffffd100" or "|cffd8d8d8"
        row.text:SetText(colour .. mark .. clip(node.label, 40) .. "|r |cff808080(" .. node.count .. ")|r")
        row.text:SetWidth(LIST_W - (node.depth == 0 and 28 or 14 + node.depth * 12))
        row.setSelected(on)
        row.text:SetPoint("LEFT", row.frame, "LEFT", node.depth == 0 and 24 or 10 + node.depth * 12, 0)
        row.star:Hide()
        local icon = node.depth == 0 and CATEGORY_ICONS[node.id] or nil
        if icon and row.icon.SetTexture then row.icon:SetTexture(icon); row.icon:Show() else row.icon:Hide() end
        if row.back.SetColorTexture then row.back:SetColorTexture(1, 0.82, 0, node.depth == 0 and 0.06 or 0.0) end
      elseif item.kind == "header" then
        row.text:SetPoint("LEFT", row.frame, "LEFT", 24, 0)
        row.text:SetText("|cffffd100" .. (item.group and (item.open and "- " or "+ ") or "") .. item.label .. "|r")
        row.star:Hide()
        local icon = (item.id == "Favourites" and "Interface\\Icons\\INV_Misc_Gem_Pearl_04") or (item.id == "Recent" and "Interface\\Icons\\INV_Misc_PocketWatch_01") or "Interface\\Icons\\INV_Misc_Book_09"
        if row.icon.SetTexture then row.icon:SetTexture(icon) end
        row.icon:Show()
        if row.back.SetColorTexture then row.back:SetColorTexture(1, 1, 1, 0.10) end
        row.text:SetWidth(LIST_W - 28)
        row.setSelected(false)
      else
        row.text:SetPoint("LEFT", row.frame, "LEFT", 24, 0)
        local entry = item.entry
        local online = entry.online
        if online == nil then
          online = 0
          local detail = orders.detail({ key = tonumber(entry.key), name = entry.name, prof = entry.prof })
          for _, crafter in ipairs(detail and detail.crafters or {}) do if crafter.online and not crafter.me then online = online + 1 end end
        end
        -- A green count of guildmates online who can craft it now (grey 0 when nobody is).
        local tail = " |cff" .. (online > 0 and "20ff20" or "808080") .. "(" .. online .. ")|r"
        row.text:SetWidth(LIST_W - 46)
        row.text:SetText((selected and "|cffffd100" or "|cffffffff") .. clip(orders.shortName(orders.localName(entry), 48), 48) .. "|r" .. tail)
        row.setSelected(selected and true or false)
        local prof = entry.prof or entry.profession or (entry.crafters and entry.crafters[1] and entry.crafters[1].profession)
        if row.icon.SetTexture then row.icon:SetTexture(orders.recipeIcon(entry.key, prof)) end
        row.icon:Show()
        row.star.setOn(orders.isFavourite(entry))
        row.star:Show()
        if row.back.SetColorTexture then row.back:SetColorTexture(1, 1, 1, 0.03) end
      end
      place(row.frame, page, 0, y)
      row.frame:Show()
      y = y - LEFT_ROW_H
    else
      row.frame:Hide()
    end
  end
  -- Scroll buttons (right of the rows) and the "Showing a-b of n" line appear only when the list is longer than the rows.
  view.leftWheel:SetWidth(LIST_W); view.leftWheel:SetHeight(math.max(1, rows * LEFT_ROW_H))
  place(view.leftWheel, page, 0, listTop); view.leftWheel:Show()
  local scrolls = #items > rows
  setShown(view.scrollUp, scrolls); setShown(view.scrollDown, scrolls)
  if scrolls then
    place(view.scrollUp, page, LIST_W + 2, listTop)
    place(view.scrollDown, page, LIST_W + 2, listTop - (rows - 1) * LEFT_ROW_H)
    view.leftTrack.update(rows * LEFT_ROW_H - 40, view.offset, maxOffset, shown, #items)
    place(view.leftTrack, page, LIST_W + 7, listTop - 19); view.leftTrack:Show()
  end
  if #items == 0 then
    local message
    if view.onlineOnly then message = L("Nobody who can craft these is online right now.")
    elseif view.guildOnly then message = L("No recipes shared yet. Open a profession window, then Share my recipes.")
    else message = L("Nothing matches. Type at least 2 letters.") end
    view.leftNote:SetText(message)
    place(view.leftNote, page, 4, y); view.leftNote:Show()
    y = y - math.max(18, textHeight(view.leftNote) + 6)
  else view.leftNote:Hide() end
  if shown > 0 and scrolls then
    view.more:SetText(string.format(L("%d-%d of %d, mouse wheel for more"), view.offset + 1, view.offset + shown, #items))
    place(view.more, page, 4, y); view.more:Show(); y = y - 16
  else view.more:Hide() end
  local leftBottom = y
  -- Right pane: the order form of the picked recipe, else the results of a category or a search, else the how-to.
  local rightBottom
  if view.sel then rightBottom = renderDetail(view, page, DETAIL_X, top, off)
  elseif view.hits then rightBottom = renderResults(view, page, DETAIL_X, top, rows + 1)
  else rightBottom = renderDetail(view, page, DETAIL_X, top, off) end
  return math.min(leftBottom, rightBottom) - 6
end

-- My requests sub-tab.
local function renderMine(view, page, y, off)
  local mine = orders.myRequests()
  view.mineHeader:SetText(string.format("%s (%d)", L("My requests"), #mine))
  view.mineHeader:Show(); place(view.mineHeader, page, 0, y); y = y - 20
  for i, row in ipairs(view.mineRows) do
    local entry = mine[i]
    if entry then
      local qty = entry.pending and entry.pending.qty or entry.order.qty
      local item = entry.pending and entry.pending.item or entry.order.item
      row.order = entry.order
      row.text:SetText(string.format("%dx |cffffd100%s|r", tonumber(qty) or 1, tostring(item or "?")))
      row.chips:SetText(orders.chipText(entry))
      local cancellable = entry.pending or (entry.order and (entry.view.status == "OPEN" or entry.view.status == "CLAIMED") and not entry.view.waiting)
      local received = entry.order and not entry.view.waiting and (entry.view.status == "DONE" or entry.view.status == "CLAIMED")
      row.first.orderId, row.first.action = entry.order and entry.order.id or nil, "received"
      row.first:SetText(L("Mark received")); ns.util.fitButton(row.first, 110, 16)
      setShown(row.first, received)
      row.second.orderId, row.second.action = entry.order and entry.order.id or nil, "cancel"
      row.second.ref = entry.pending and entry.pending.ref or nil
      row.second:SetText(L("Cancel"))
      setShown(row.second, cancellable)
      place(row.frame, page, 0, y)
      row.frame:Show()
      y = y - MINE_ROW_H
    else
      row.frame:Hide()
    end
  end
  if #mine > MINE_ROWS then view.mineEmpty:SetText(string.format(L("... and %d more."), #mine - MINE_ROWS)) elseif #mine == 0 then view.mineEmpty:SetText(L("No requests of yours.")) else view.mineEmpty:SetText("") end
  -- (9.3.4) An empty list says so on the header's own line (no second line of empty space under it).
  if #mine == 0 then
    place(view.mineEmpty, page, 150, y + 20); view.mineEmpty:SetWidth((view.width or 580) - 160); view.mineEmpty:Show()
  elseif view.mineEmpty:GetText() ~= "" then view.mineEmpty:SetWidth(view.width or 580); place(view.mineEmpty, page, 4, y); view.mineEmpty:Show(); y = y - 18
  else view.mineEmpty:Hide() end
  if #mine == 0 and not off then
    place(view.goRequest, page, 0, y - 2); view.goRequest:Show(); y = y - 30
  end
  y = y - 6
  return y
end

-- Craft for the guild sub-tab: orders for my recipes, asked of me, mine in progress, then guildmates' not on Discord yet.
local function renderCraft(view, page, y, off, mine)
  local forMe = off and {} or orders.list(view.all)
  local mineIds = {}
  for _, entry in ipairs(mine) do if entry.order then mineIds[entry.order.id] = true end end
  local rows = {}
  for _, row in ipairs(forMe) do if not mineIds[row.order.id] and not orders.isMyRequest(row.order) then rows[#rows + 1] = row end end
  for _, heard in ipairs(off and {} or orders.heardForMe()) do rows[#rows + 1] = heard end
  view.forMeHeader:SetText(string.format("%s (%d)", L("Requests for me"), #rows))
  view.forMeHeader:Show(); view.allButton:Show(); place(view.forMeHeader, page, 0, y)
  view.allButton:SetText(view.all and L("Show my recipes") or L("Show all open orders"))
  -- Wide enough for the translated text (French "Toutes les commandes ouvertes" was cut off), kept inside the page.
  local allWidth = 170
  local allText = view.allButton.GetFontString and view.allButton:GetFontString()
  local needed = allText and allText.GetStringWidth and allText:GetStringWidth()
  if type(needed) == "number" and needed + 28 > allWidth then allWidth = math.ceil(needed + 28) end
  view.allButton:SetWidth(allWidth)
  place(view.allButton, page, (view.width or 580) - allWidth - 8, y + 4)
  y = y - 22
  for i, row in ipairs(view.forMeRows) do
    local entry = rows[i]
    if entry then
      row.order = entry.order
      if entry.pending then
        local request = entry.pending
        row.text:SetText(string.format("%dx |cffffd100%s|r  |cffaaaaaa%s %s - %s|r", tonumber(request.qty) or 1, tostring(request.item), L("for"), ns.displayName and ns.displayName(request.name) or tostring(request.name), L("not on Discord yet")))
        row.first:Hide(); row.second:Hide()
      else
        local order, view2 = entry.order, entry.view
        local mark = entry.forMe and ("|cff40c0ff" .. L("For you") .. "|r  ") or (not entry.canCraft and ("|cff808080" .. L("Not in your recipes") .. "|r  ")) or ""
        row.text:SetText(string.format("%s%dx %s  |cffaaaaaa%s %s - %s|r", mark, tonumber(order.qty) or 1, itemText(order), L("for"), tostring(order.by or "?"), orders.statusText(entry)))
        row.first.orderId, row.second.orderId = order.id, order.id
        if view2.status == "OPEN" then
          row.first.action, row.second.action = "claim", "done"
          row.first:SetText(L("Claim")); row.second:SetText(L("Done")); row.first:Show(); row.second:Show()
        elseif view2.status == "CLAIMED" and view2.mine then
          row.first.action, row.second.action = "done", "release"
          row.first:SetText(L("Done")); row.second:SetText(L("Give back")); row.first:Show(); row.second:Show()
        else row.first:Hide(); row.second:Hide() end
      end
      -- The words end where the buttons start, however long those are.
      local buttons = row.first:IsShown() and ns.util.fitButton(row.first, 80, 20) + ns.util.fitButton(row.second, 80, 20) + 16 or 8
      row.text:SetWidth((view.width or 580) - buttons)
      place(row.frame, page, 0, y)
      row.frame:Show()
      y = y - ROW_H
    else
      row.frame:Hide()
    end
  end
  if #rows > LIST_ROWS then view.forMeEmpty:SetText(string.format(L("... and %d more."), #rows - LIST_ROWS))
  elseif #rows == 0 then view.forMeEmpty:SetText(off and "" or (view.all and L("No open orders.") or L("No open orders for you."))) else view.forMeEmpty:SetText("") end
  if #rows == 0 and view.forMeEmpty:GetText() ~= "" then
    -- On the header's line, left of the Show all button.
    if view.forMeEmpty.SetWordWrap then view.forMeEmpty:SetWordWrap(false) end
    place(view.forMeEmpty, page, 190, y + 22); view.forMeEmpty:SetWidth(math.max(60, (view.width or 580) - allWidth - 206)); view.forMeEmpty:Show()
  elseif view.forMeEmpty:GetText() ~= "" then view.forMeEmpty:SetWidth(view.width or 580); place(view.forMeEmpty, page, 4, y); view.forMeEmpty:Show(); y = y - 18
  else view.forMeEmpty:Hide() end
  y = y - 8
  -- Shopping list across the orders you claimed.
  local shop = orders.shoppingList()
  view.shopHeader:SetText(string.format("%s (%d)", L("Shopping list"), #shop.rows))
  view.shopHeader:Show(); place(view.shopHeader, page, 0, y); y = y - 20
  for i, row in ipairs(view.shopRows) do
    local mat = shop.rows[i]
    if mat then
      local enough = mat.have and mat.have >= mat.need
      local colour = mat.have == nil and "|cffffffff" or enough and "|cff20ff20" or "|cffff4040"
      local lack = (mat.have and mat.have < mat.need) and ("  |cffff4040" .. string.format(L("%d to get"), mat.need - mat.have) .. "|r") or ""
      row.text:SetText(string.format("%s%s/%d|r %s%s", colour, mat.have and tostring(mat.have) or "?", mat.need, clip(mat.name, 40), lack))
      local icon = iconFor(mat.id)
      if row.icon.SetTexture then row.icon:SetTexture(icon or "Interface\\Icons\\INV_Misc_QuestionMark") end
      place(row.frame, page, 0, y); row.frame:Show()
      y = y - 19
    else
      row.frame:Hide()
    end
  end
  local note
  if shop.orders == 0 then note = L("Claim an order and its reagents add up here.")
  elseif #shop.rows > SHOP_ROWS then note = string.format(L("... and %d more reagents."), #shop.rows - SHOP_ROWS)
  elseif shop.unknown > 0 then note = string.format(L("%d claimed order(s) have no reagents yet: open that profession window once."), shop.unknown) end
  if note then view.shopNote:SetText(note); place(view.shopNote, page, 4, y); view.shopNote:Show(); y = y - 18 else view.shopNote:Hide() end
  y = y - 6
  view.hint:Show(); place(view.hint, page, 4, y); y = y - math.max(16, textHeight(view.hint) + 4)
  y = y - 8
  return y
end

function orders.render(view)
  if not view then return end
  orders.prune()
  local page, y = view.page, -34
  local current = orders.current()
  local off = current and current.off
  local sub = view.sub
  local mine = orders.myRequests()
  -- Sub-tab bar (the active one in gold, with counts).
  for _, button in ipairs(view.tabs) do
    local label = L(button.subId == "request" and "Request" or button.subId == "mine" and "My requests" or "Craft for the guild")
    if button.subId == "mine" and #mine > 0 then label = label .. " (" .. #mine .. ")" end
    if button.subId == "craft" and not off then
      local badge = orders.craftBadge()
      if badge > 0 then label = label .. " |cff40c0ff(" .. badge .. ")|r" end
    end
    if button.guildedSkin then
      -- Flat tabs: the open one is marked by the gold underline (LockHighlight), like the window's other sections.
      button:SetText(label)
      if button.subId == sub then button:LockHighlight() else button:UnlockHighlight() end
    else
      button:SetText(button.subId == sub and ("|cffffd100" .. label .. "|r") or label)
    end
  end
  -- Each as wide as its words and count, one after the other.
  local tabX = 0
  for _, button in ipairs(view.tabs) do
    local wide = ns.util.fitButton(button, 140, 20)
    button:SetPoint("TOPLEFT", page, "TOPLEFT", tabX, 0)
    tabX = tabX + wide + 4
  end
  -- Everything of the other sub-tabs is hidden first.
  for _, widget in ipairs(view.requestWidgets) do widget:Hide() end
  if view.profMenu then view.profMenu:Hide() end   -- any other click closes the profession menu
  for _, row in ipairs(view.dReagents) do row.frame:Hide() end
  -- The search box is never hidden while the Request sub-tab is open: hiding an EditBox drops its keyboard focus, so
  -- each letter typed re-drew the page and the next letter went nowhere (seen in game, 10 Dec 2026).
  if sub ~= "request" then view.box:Hide(); view.searchButton:Hide() end
  for _, widget in ipairs({
    view.mineHeader, view.mineEmpty, view.goRequest, view.forMeHeader, view.forMeEmpty, view.allButton, view.hint, view.shopHeader, view.shopNote }) do widget:Hide() end
  for _, list in ipairs({ view.resultRows, view.hitRows, view.mineRows, view.forMeRows, view.shopRows }) do for _, row in ipairs(list) do row.frame:Hide() end end
  if sub == "mine" then y = renderMine(view, page, y, off)
  elseif sub == "craft" then y = renderCraft(view, page, y, off, mine)
  else y = renderRequest(view, page, y, off) end
  -- Share, Advanced and the source, on one line (they were two lines: 30 px of the window for nothing).
  place(view.shareButton, page, 0, y)
  local shareWide = ns.util.fitButton(view.shareButton, 150, 20)
  local advancedWide = ns.util.fitButton(view.advancedButton, 120, 20)
  place(view.advancedButton, page, shareWide + 6, y)
  view.sourceLabel:SetText(orders.sourceText(current))
  local sourceX = math.max(SOURCE_X, shareWide + 6 + advancedWide + 8)
  view.sourceLabel:SetWidth(math.max(120, (view.width or 580) - sourceX - 6))
  place(view.sourceLabel, page, sourceX, y - 2)
  y = y - math.max(FOOTER_H, textHeight(view.sourceLabel) + 8)
  for _, widget in ipairs({ view.alertsButton, view.professions, view.mineLabel, view.cooldowns, view.cooldownLabel }) do setShown(widget, view.advanced) end
  if view.advanced then
    view.alertsButton:SetText(orders.alertsOn() and L("Order alerts: on") or L("Order alerts: off"))
    place(view.alertsButton, page, 0, y); y = y - 30
    place(view.professions, page, 0, y); y = y - 20
    if ns.recipes and ns.recipes.mineText then view.mineLabel:SetText(ns.recipes.mineText()) end
    place(view.mineLabel, page, 0, y); y = y - textHeight(view.mineLabel) - 12
    place(view.cooldowns, page, 0, y); y = y - 20
    local lines = ns.recipes and ns.recipes.cooldownLines and ns.recipes.cooldownLines(false) or {}
    local shown = {}
    for i = 1, math.min(8, #lines) do shown[i] = lines[i] end
    view.cooldownLabel:SetText(#shown > 0 and table.concat(shown, "\n") or ("|cff999999" .. L("No profession cooldowns are known. They are read when you open a profession window.") .. "|r"))
    place(view.cooldownLabel, page, 0, y); y = y - textHeight(view.cooldownLabel) - 8
  end
  -- 30 px under the footer: the window's status line ("X left the guild") sits over the bottom of the page, and covered the
  -- Share and Advanced buttons there (in-game test, 12 Dec 2026).
  -- (The Request sub-tab already keeps that room free above the footer: its list and order block stop 30 px higher.)
  view.contentHeight = -y + (sub == "request" and 12 or 42)
  -- The Request sub-tab is sized to the window: never taller, so the window's own scrollbar stays hidden there.
  local viewport = sub == "request" and not view.advanced and view.viewport and view.viewport()
  if viewport then view.contentHeight = math.min(view.contentHeight, viewport - 26) end
end

-- (11 Dec 2026) The Guild crafters panel beside a profession window: opens the Request sub-tab on this recipe, with one
-- crafter asked when given (askedName is the stored name, askedShown how the page writes it). False in combat or before the page exists.
function orders.openRequest(entry, askedName, askedShown)
  if type(entry) ~= "table" or not ns.openToolsPage then return false end
  if InCombatLockdown and InCombatLockdown() then return false end
  pcall(ns.openToolsPage, "Crafting")
  local view = orders.ui
  if not (view and view.select) then return false end
  view.sub = "request"
  view.browse = nil
  view.select(entry)
  if askedName then
    view.asked, view.askedShown = askedName, askedShown or askedName
    orders.refresh(true)
  end
  return true
end

function orders.refresh()
  local view = orders.ui
  if not view or (view.page and view.page.IsShown and not view.page:IsShown()) then return end
  local before = view.contentHeight
  local ok, err = pcall(orders.render, view)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "craft orders: " .. tostring(err)) end
  if view.relayout and view.contentHeight ~= before then pcall(view.relayout) end   -- the page grew or shrank: size the scroll area
end
ns.onOrdersChange = orders.refresh

-- ---------------------------------------------------------------------
-- Events: share at login, answer requests, hear orders and actions.
-- ---------------------------------------------------------------------
local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("CHAT_MSG_ADDON")
frame:RegisterEvent("GET_ITEM_INFO_RECEIVED")
local started = false
local itemRedraw = false
frame:SetScript("OnEvent", function(_, event, prefix, text, channel, sender)
  local ok, err = pcall(function()
    if event == "GET_ITEM_INFO_RECEIVED" then
      -- An item name or icon the page asked for arrived: one redraw shortly after (many arrive together).
      local view = orders.ui
      if itemRedraw or not (view and view.page and view.page.IsShown and view.page:IsShown()) then return end
      itemRedraw = true
      if C_Timer and C_Timer.After then C_Timer.After(0.3, function() itemRedraw = false; orders.refresh() end) else itemRedraw = false end
      return
    end
    if event == "PLAYER_ENTERING_WORLD" then
      if ns.comm and ns.comm.register then ns.comm.register(PREFIX) end
      if started then return end
      started = true
      local function later()
        orders.prune()
        local current = orders.current()
        if current and current.source == "companion" then orders.share() end
        orders.request()
        -- Actions still waiting: said again once, for a guildmate's companion to carry.
        local s = state()
        for _, action in pairs(s and s.actions or {}) do sayAction(action) end
        -- Requests not on Discord yet (the feed has no order with their ref): said again once for a guildmate's companion.
        local made = {}
        for _, order in ipairs(current and current.orders or {}) do if order.ref and orders.isMyRequest(order) then made[order.ref] = true end end
        for ref, request in pairs(s and s.requests or {}) do
          if not made[ref] and type(request) == "table" then orders.sayRequest(request) end
        end
        orders.loginAlert()
      end
      if C_Timer and C_Timer.After then C_Timer.After(35, later) end
      return
    end
    if not (ns.comm and ns.comm.accept(prefix, text, channel, sender, PREFIX)) or channel ~= "GUILD" or secret(text) or secret(sender) then return end
    sender = ns.normalizeName and ns.normalizeName(sender) or sender
    if not sender or sender == (ns.playerName and ns.playerName()) or (ns.isGuildMember and not ns.isGuildMember(sender)) then return end
    if string.sub(text, 1, 4) == "REQ|" then
      local current = orders.current()
      if current and current.at > string.sub(text, 5) then scheduleReply() end
    elseif string.sub(text, 1, 4) == "NEW|" then receiveNew(text, sender)
    elseif string.sub(text, 1, 7) == "ORDERS|" then receiveOrders(text, sender)
    elseif string.sub(text, 1, 8) == "ORDREFS|" then receiveRefs(text, sender)
    elseif string.sub(text, 1, 4) == "ACT|" then receiveAction(text, sender) end
  end)
  if not ok and ns.logDiagnostic then ns.logDiagnostic("LUA_ERROR", "craft orders: " .. tostring(err)) end
end)
