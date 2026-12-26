-- Learning: where each recipe can be had (a trainer, a merchant, the auction house) and the skill it
-- needs, learned in game: trainers and merchants are recorded when one of your characters opens them,
-- recipe items ("Pattern: ...") are matched to their recipe by name, and the house's prices come from
-- your scans. With it, the cheapest route from your rank to the top, buying recipes where they pay.
local _, ns = ...
local L = ns.L

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end
local function text(v) if not ns.secret(v) and type(v) == "string" and v ~= "" then return v end end

local function sources()
  local c = ns.craftStore()
  if type(c.sources) ~= "table" then c.sources = {} end
  if type(c.recipeItems) ~= "table" then c.recipeItems = {} end
  return c.sources, c.recipeItems
end

-- Names to recipe keys: the shipped English names, and the game's own names once it has loaded them.
-- A few names belong to two recipes (WoW Forever remade some): byName[name] lists every key, lowest first.
local byName
local function normal(name) return (tostring(name or ""):lower():gsub("^%s+", ""):gsub("%s+$", "")) end
local function nameIndex()
  if byName then return byName end
  byName = {}
  local function add(name, key)
    local list = byName[normal(name)] or {}
    for _, k in ipairs(list) do if k == key then return end end
    list[#list + 1] = key
    table.sort(list)
    byName[normal(name)] = list
  end
  for key, name in pairs(ns.RECIPE_NAMES or {}) do add(name, key) end
  for key in pairs(ns.RECIPES or {}) do
    if key > 0 then
      local get = C_Item and C_Item.GetItemInfo or GetItemInfo
      local ok, name = pcall(get or function() end, key)
      if ok and text(name) then add(name, key) end
    end
  end
  return byName
end
-- The recipe of that name; with two, the one whose yellow rank sits just above `req` (the skill the
-- recipe item asks for), else the older one.
function ns.recipeKeyByName(name, req)
  name = text(name)
  local list = name and nameIndex()[normal(name)]
  if not list then return nil end
  if #list == 1 or not req then return list[1] end
  local best, gap
  for _, key in ipairs(list) do
    local data = ns.RECIPES and ns.RECIPES[key]
    local d = data and data[3] - req
    if d and d >= 0 and (not gap or d < gap) then best, gap = key, d end
  end
  return best or list[1]
end

-- The recipe a recipe item teaches ("Pattern: Spider Silk Slippers" -> 4321), or nil.
local notRecipe = {}
function ns.recipeItemKey(itemID)
  itemID = ns.itemID(itemID)
  if not itemID or notRecipe[itemID] then return nil end
  local _, items = sources()
  if items[itemID] then return items[itemID] end
  local get = C_Item and C_Item.GetItemInfo or GetItemInfo
  if not get then return nil end
  local ok, name, _, _, _, _, _, _, _, _, _, _, classID = pcall(get, itemID)
  if not ok or not text(name) then return nil end
  if classID ~= nil and classID ~= 9 then notRecipe[itemID] = true; return nil end
  local taught = name:match("^[^:]+:%s*(.+)$")
  local list = taught and nameIndex()[normal(taught)]
  local key = taught and ns.recipeKeyByName(taught, list and #list > 1 and ns.recipeItemSkill(itemID) or nil)
  if key then items[itemID] = key else notRecipe[itemID] = true end
  return key
end

-- The skill a recipe item asks for, read from its tooltip ("Requires Tailoring (125)").
local function skillPattern()
  local format = type(ITEM_MIN_SKILL) == "string" and ITEM_MIN_SKILL or "Requires %s (%d)"
  return "^" .. format:gsub("([%%%(%)%.%[%]%+%-%*%?%^%$])", "%%%1"):gsub("%%%%s", "(.+)"):gsub("%%%%d", "(%%d+)") .. "$"
end
function ns.recipeItemSkill(itemID)
  if not (C_TooltipInfo and C_TooltipInfo.GetItemByID) then return nil end
  local ok, info = pcall(C_TooltipInfo.GetItemByID, itemID)
  if not ok or type(info) ~= "table" or type(info.lines) ~= "table" then return nil end
  local pattern = skillPattern()
  for _, line in ipairs(info.lines) do
    local left = type(line) == "table" and text(line.leftText)
    if left then
      local _, rank = left:match(pattern)
      if rank then return tonumber(rank) end
    end
  end
end

local function npcAndZone()
  local npc = UnitName and text((UnitName("npc")))
  local zone = GetZoneText and text(GetZoneText())
  return npc, zone
end

-- A merchant that sells recipes: remembered with its price, whether its stock is limited, who and where.
ns.on("MERCHANT_SHOW", function()
  if not (GetMerchantNumItems and GetMerchantItemLink) then return end
  local src = sources()
  local npc, zone = npcAndZone()
  for i = 1, GetMerchantNumItems() or 0 do
    local link = GetMerchantItemLink(i)
    local itemID = ns.itemID(link)
    local key = itemID and ns.recipeItemKey(itemID)
    if key then
      local _, price, quantity, available = ns.merchantItem(i)
      if number(price, 1) then
        local s = src[key] or {}
        s.vendor = { price = math.floor(price / math.max(1, number(quantity, 1) and quantity or 1)), limited = available ~= -1 or nil,
          npc = npc, zone = zone, item = itemID, at = ns.now() }
        s.req = s.req or ns.recipeItemSkill(itemID)
        src[key] = s
      end
    end
  end
end)

-- A profession trainer: what it teaches, for how much and from what rank.
function ns.readTrainer()
  if not (GetNumTrainerServices and GetTrainerServiceInfo) then return 0 end
  local src = sources()
  local npc, zone = npcAndZone()
  local n = 0
  for i = 1, GetNumTrainerServices() or 0 do
    local name, _, category = GetTrainerServiceInfo(i)
    if text(name) and category ~= "header" then
      local key = GetTrainerServiceItemLink and ns.recipeKey(GetTrainerServiceItemLink(i))
      if not key or not (ns.RECIPES and ns.RECIPES[key]) then key = ns.recipeKeyByName(name) end
      if key then
        local cost = GetTrainerServiceCost and GetTrainerServiceCost(i)
        local _, rank = nil, nil
        if GetTrainerServiceSkillReq then _, rank = GetTrainerServiceSkillReq(i) end
        local s = src[key] or {}
        s.trainer = { price = number(cost) and cost or 0, npc = npc, zone = zone, at = ns.now() }
        if number(rank) then s.req = rank end
        src[key] = s
        n = n + 1
      end
    end
  end
  return n
end
ns.on("TRAINER_SHOW", function() ns.after(0.3, function() pcall(ns.readTrainer) end) end)
ns.on("TRAINER_UPDATE", function() ns.after(0.3, function() pcall(ns.readTrainer) end) end)

-- The profession window lists recipes you do not know yet with where they come from ("Trainer",
-- "Vendor: <name>  Zone: <zone>  Cost: 1g 20s", "Drop", "Quest"): trainers and merchants go in the
-- sources, marked as read from the window. A trainer or merchant you open yourself wins over it.
local function plain(t)
  t = t:gsub("|T[^|]*GoldIcon[^|]*|t", "g"):gsub("|T[^|]*SilverIcon[^|]*|t", "s"):gsub("|T[^|]*CopperIcon[^|]*|t", "c")
  t = t:gsub("|T[^|]*|t", ""):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("|n", "\n")
  return t
end
local function moneyIn(t)
  local g, sv, c = t:match("(%d+)%s*g"), t:match("(%d+)%s*s"), t:match("(%d+)%s*c")
  if not (g or sv or c) then return nil end
  return (tonumber(g) or 0) * 10000 + (tonumber(sv) or 0) * 100 + (tonumber(c) or 0)
end
function ns.noteRecipeSource(key, sourceText)
  local raw = text(sourceText)
  if not key or not raw then return nil end
  local t = plain(raw)
  local low = t:lower()
  local how
  if low:find("trainer", 1, true) or low:find("entra\195\174neur", 1, true) or low:find("ma\195\174tre", 1, true) then how = "trainer"
  elseif low:find("vendor", 1, true) or low:find("vendeur", 1, true) or low:find("marchand", 1, true) then how = "vendor" end
  if not how then return nil end
  local src = sources()
  local s = src[key] or {}
  local seen = s[how]
  if seen and not seen.window then return how end
  local costLine = t:match("[Cc]ost[^\n]*") or t:match("[Pp]rix[^\n]*") or t:match("[Cc]o\195\187t[^\n]*")
  local price = moneyIn(costLine or "") or (how == "trainer" and moneyIn(t)) or nil
  local npc = how == "vendor" and t:match("[Vv]endor:%s*([^\n]-)%s*\n") or nil
  local zone = t:match("[Zz]one:%s*([^\n]+)")
  s[how] = { price = price or 0, unknownPrice = price == nil or nil, npc = npc, zone = zone and zone:gsub("%s+$", "") or nil, window = true, at = ns.now() }
  src[key] = s
  return how
end

-- Recipe items the last scans saw on the house: { [recipe key] = { price, item } }, cheapest kept.
function ns.recipesOnAuction()
  local out = {}
  for itemID, e in pairs(ns.house().prices) do
    if type(e) == "table" and number(e.min, 1) then
      local key = ns.recipeItemKey(itemID)
      if key and (not out[key] or e.min < out[key].price) then out[key] = { price = e.min, item = itemID, seen = e.seen } end
    end
  end
  return out
end

-- The cheapest way to get a recipe: { how = "trainer"|"vendor"|"auction", price, req, npc, zone, limited, item }.
-- from: "vendor" or "auction" leaves the other one out (what a trainer teaches always counts); nil takes the cheapest.
function ns.recipeSource(key, onAuction, from)
  local s = sources()[key]
  local best
  local function consider(how, t)
    if t and number(t.price) and (not best or t.price < best.price) then
      best = { how = how, price = t.price, npc = t.npc, zone = t.zone, limited = t.limited, item = t.item, unknownPrice = t.unknownPrice }
    end
  end
  if s then consider("trainer", s.trainer); if from ~= "auction" then consider("vendor", s.vendor) end end
  local ah = (onAuction or ns.recipesOnAuction())[key]
  if ah and from ~= "vendor" then consider("auction", ah) end
  if not best then return nil end
  best.req = s and s.req
  if not best.req and ah and ah.item then
    best.req = ns.recipeItemSkill(ah.item)
    if best.req then local all = sources(); all[key] = all[key] or {}; all[key].req = best.req end
  end
  if not best.req then
    -- Not known: a recipe is usually learned some 10 to 25 points before it turns yellow.
    local data = ns.RECIPES and ns.RECIPES[key]
    if data and data[3] > 0 then best.req, best.guess = math.max(1, data[3] - 15), true end
  end
  return best
end

-- The route ------------------------------------------------------------------------------------

-- Where the route may buy recipes: "cheapest" (a merchant or the auction house, whichever is cheaper), "vendor" or
-- "auction". Trainer recipes are always learned from the trainer.
ns.RECIPE_FROM = { "cheapest", "vendor", "auction" }
function ns.recipeFrom()
  local v = ns.db().settings.recipeFrom
  return (v == "vendor" or v == "auction") and v or "cheapest"
end
function ns.cycleRecipeFrom()
  local now = ns.recipeFrom()
  for i, v in ipairs(ns.RECIPE_FROM) do
    if v == now then ns.db().settings.recipeFrom = ns.RECIPE_FROM[i % #ns.RECIPE_FROM + 1]; break end
  end
  return ns.recipeFrom()
end

-- Crafts you chose over the cheapest one, for some of the route's points: { { from, to, key }, ... } per character and
-- profession. A choice goes once your skill is past it.
local function swaps(prof)
  local char = ns.char()
  if type(char.levelSwaps) ~= "table" then char.levelSwaps = {} end
  local list = type(char.levelSwaps[prof]) == "table" and char.levelSwaps[prof] or {}
  char.levelSwaps[prof] = list
  local rank = type(char.prof) == "table" and type(char.prof[prof]) == "table" and char.prof[prof].rank or 0
  for i = #list, 1, -1 do
    local w = list[i]
    if type(w) ~= "table" or not (number(w.from) and number(w.to)) or w.to <= rank then table.remove(list, i) end
  end
  return list
end

-- Every recipe of the profession the route could use: its cost, net cost, where to buy it, and the points it covers.
local function routeCandidates(prof, rank, known)
  local onAuction, from = ns.recipesOnAuction(), ns.recipeFrom()
  local candidates = {}
  for key, data in pairs(ns.RECIPES) do
    if ns.RECIPE_PROFESSIONS[data[1]] == prof and data[4] > rank then
      local r = ns.recipe(key)
      local cost = 0
      for _, m in ipairs(r.mats) do
        local c = ns.unitCost(m[1])
        if not c then cost = nil; break end
        cost = cost + c * m[2]
      end
      if cost then
        local back = key > 0 and ns.vendorSell(key) * (r.made or 1) or 0
        local source = not known[key] and ns.recipeSource(key, onAuction, from) or nil
        if known[key] or source then
          candidates[#candidates + 1] = { key = key, r = r, cost = cost, net = math.max(0, cost - back), source = source, req = source and source.req or 0 }
        end
      end
    end
  end
  table.sort(candidates, function(a, b) return a.key < b.key end)
  return candidates
end

-- What one point costs with a candidate at skill `at`, and the chance of that point (0: it gives none).
local function pointCost(c, at, target, owned)
  local chance = (c.req or 0) <= at and at < (c.r.grey or math.huge) and ns.skillChance(c.r, at) or 0
  if chance <= 0 then return nil, 0 end
  local score = c.net / chance
  if c.source and not owned then score = score + c.source.price / math.max(1, math.min(c.r.grey or target, target) - at) end
  return score, chance
end

local function walkRoute(candidates, rank, target, chosen)
  local segments, owned, byKey = {}, {}, {}
  for _, c in ipairs(candidates) do byKey[c.key] = c end
  local totals = { crafts = 0, materials = 0, spend = 0, recipes = 0, points = 0 }
  local current
  for at = rank, target - 1 do
    local best, bestScore, bestChance, swapped
    for _, w in ipairs(chosen) do
      local c = at >= w.from and at < w.to and byKey[w.key]
      local score, chance
      if c then score, chance = pointCost(c, at, target, owned[c.key]) end
      if score then best, bestScore, bestChance, swapped = c, score, chance, true end
    end
    if not best then
      for _, c in ipairs(candidates) do
        local score, chance = pointCost(c, at, target, owned[c.key])
        if score and (not bestScore or score < bestScore) then best, bestScore, bestChance = c, score, chance end
      end
    end
    if not best then break end
    local buy = best.source and not owned[best.key] and best.source or nil
    if buy then owned[best.key] = true; totals.recipes = totals.recipes + buy.price end
    if not current or current.key ~= best.key then
      current = { key = best.key, from = at, to = at, crafts = 0, cost = 0, buy = buy, color = ns.skillColor(best.r, at) }
      segments[#segments + 1] = current
    end
    current.swapped = current.swapped or swapped
    current.to = at + 1
    current.crafts = current.crafts + 1 / bestChance
    current.cost = current.cost + best.net / bestChance
    totals.crafts = totals.crafts + 1 / bestChance
    totals.materials = totals.materials + best.net / bestChance
    totals.spend = totals.spend + best.cost / bestChance
    totals.points = totals.points + 1
  end
  for _, s in ipairs(segments) do s.crafts = math.ceil(s.crafts - 0.01); s.cost = math.floor(s.cost + 0.5) end
  totals.crafts, totals.materials, totals.spend = math.ceil(totals.crafts - 0.01), math.floor(totals.materials + 0.5), math.floor(totals.spend + 0.5)
  totals.from, totals.to = rank, rank + totals.points
  return segments, totals
end

local function routeStart(prof, target)
  local p = type(ns.char().prof) == "table" and ns.char().prof[prof]
  if type(p) ~= "table" or not p.rank or not ns.RECIPES then return nil end
  return p.rank, math.min(target or p.max or 300, 450), type(p.known) == "table" and p.known or {}
end

-- The cheapest route from this character's rank to `target` (its maximum by default): at each point the
-- recipe with the lowest expected cost for that point, counting a recipe's price once, spread over the
-- points it can still give, or the one you swapped in. Crafts are costed at their materials less what a merchant
-- pays for the result (the house would not take hundreds of the same levelling craft). Returns segments in order
-- { key, from, to, crafts, cost, buy = source or nil, swapped } and totals { crafts, materials (net of resale), spend (materials bought), recipes, points }.
function ns.levelRoute(prof, target)
  local rank, top, known = routeStart(prof, target)
  if not rank then return {}, nil end
  return walkRoute(routeCandidates(prof, rank, known), rank, top, swaps(prof))
end

local function without(list, from, to)
  local out = {}
  for _, w in ipairs(list) do if w.to <= from or w.from >= to then out[#out + 1] = w end end
  return out
end

-- Up to two other crafts for one step, the next cheapest first: { key, extra, crafts, buy, to }. `extra` is what the
-- whole route costs more with it, recipes included. A craft with an unpriced material or no source is never offered.
function ns.levelBackups(prof, seg, target)
  local rank, top, known = routeStart(prof, target)
  if not rank or not seg then return {} end
  local candidates, chosen = routeCandidates(prof, rank, known), swaps(prof)
  local byKey = {}
  for _, c in ipairs(candidates) do byKey[c.key] = c end
  local _, now = walkRoute(candidates, rank, top, chosen)
  local ranked = {}
  for _, c in ipairs(candidates) do
    if c.key ~= seg.key then
      local sum, points = 0, 0
      for at = seg.from, seg.to - 1 do
        local score = pointCost(c, at, top, false)
        if not score then break end
        sum, points = sum + score, points + 1
      end
      if points > 0 then ranked[#ranked + 1] = { key = c.key, each = sum / points } end
    end
  end
  table.sort(ranked, function(a, b) if a.each ~= b.each then return a.each < b.each end return a.key < b.key end)
  local out = {}
  for i = 1, math.min(2, #ranked) do
    local try = without(chosen, seg.from, seg.to)
    try[#try + 1] = { from = seg.from, to = seg.to, key = ranked[i].key }
    local segments, totals = walkRoute(candidates, rank, top, try)
    for _, s in ipairs(segments) do
      if s.key == ranked[i].key and s.from <= seg.from and s.to > seg.from then
        -- (0.8.0) Its crafts for this step only: the next step can be the same craft, and then both are one segment.
        local crafts, to = 0, math.min(s.to, seg.to)
        for at = seg.from, to - 1 do
          local _, chance = pointCost(byKey[s.key], at, top, true)
          if chance > 0 then crafts = crafts + 1 / chance end
        end
        out[#out + 1] = { key = s.key, crafts = math.ceil(crafts - 0.01), buy = s.buy, to = to,
          extra = (totals.materials + totals.recipes) - (now.materials + now.recipes) }
      end
    end
  end
  return out
end

-- Uses `key` for the points of a step instead of the cheapest craft; nil goes back to the cheapest.
function ns.swapCraft(prof, seg, key)
  local list = without(swaps(prof), seg.from, seg.to)
  if key then list[#list + 1] = { from = seg.from, to = seg.to, key = key } end
  ns.char().levelSwaps[prof] = list
end

-- A step of the route goes in the queue; a recipe it buys at the auction house goes on the shopping list with it, until
-- this character has learned it.
local function queueStep(seg)
  local entry = ns.queueCraft(seg.key, seg.crafts)
  if seg.buy and seg.buy.how == "auction" and seg.buy.item then
    entry.recipe, entry.recipeFor = seg.buy.item, ns.charKey()
    ns.queueChanged()
  end
  return entry
end
ns.queueRouteSegment = queueStep

-- Queues every step of the route; returns how many steps and how many need a recipe first.
function ns.queueRoute(prof)
  local segments = ns.levelRoute(prof)
  local learn = 0
  for _, seg in ipairs(segments) do
    queueStep(seg)
    if seg.buy then learn = learn + 1 end
  end
  return #segments, learn
end

-- Queues the crafts of the route's first step that this character already knows.
function ns.queueRouteStep(prof)
  local segments = ns.levelRoute(prof)
  local first = segments[1]
  if not first or first.buy then return nil end
  ns.queueCraft(first.key, first.crafts)
  return first
end

function ns.sourceText(s)
  if not s then return "" end
  local where = s.npc and (s.npc .. (s.zone and (", " .. s.zone) or "")) or nil
  local line
  local price = s.unknownPrice and L("price not seen yet") or ns.money(s.price)
  if s.how == "trainer" then line = string.format(L("Trainer%s: %s"), where and (" (" .. where .. ")") or "", price)
  elseif s.how == "vendor" then line = string.format(L("Sold by %s: %s"), where or L("a merchant"), price) .. (s.limited and (" " .. L("(limited stock)")) or "")
  else line = string.format(L("On the auction house: %s"), ns.money(s.price)) end
  if s.req then line = line .. "  " .. string.format(s.guess and L("about %d skill") or L("needs %d skill"), s.req) end
  return line
end
