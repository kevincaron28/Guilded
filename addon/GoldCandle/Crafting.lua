-- Crafting: what each recipe your characters know costs to make and earns, a craft queue across
-- characters with a shopping list (bags, bank and mail of every character counted), the cheapest
-- way to level a profession, and a pane beside the profession window with Craft buttons.
-- Recipes come from Data\Recipes.lua (the game's own tables); what a profession window lists wins.
local _, ns = ...
local L = ns.L
local MAX_DEPTH = 3
local LISTED_MAX_AGE = 86400 -- a lowest listing older than a day is not "listed now"

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end

local function store()
  local db = ns.db()
  if type(db.craft) ~= "table" then db.craft = {} end
  local c = db.craft
  for _, key in ipairs({ "queue", "mats", "merchant" }) do if type(c[key]) ~= "table" then c[key] = {} end end
  return c
end
ns.craftStore = store

-- item:19364 -> 19364; enchant:7418 or spell:7418 -> -7418 (an enchant makes no item).
function ns.recipeKey(link)
  if type(link) ~= "string" or ns.secret(link) then return nil end
  local item = link:match("item:(%d+)")
  if item then return tonumber(item) end
  local spell = link:match("enchant:(%d+)") or link:match("spell:(%d+)")
  return spell and -tonumber(spell) or nil
end

-- One recipe: { key, prof, made, yellow, grey, mats = { {id, count}, ... } }.
function ns.recipe(key)
  local data = ns.RECIPES and ns.RECIPES[key]
  local live = store().mats[key]
  if type(live) ~= "table" then live = nil end
  if not data and not live then return nil end
  local r = { key = key, made = 1, mats = {} }
  if data then
    r.prof, r.made = ns.RECIPE_PROFESSIONS[data[1]], data[2]
    r.yellow, r.grey = data[3] > 0 and data[3] or nil, data[4] > 0 and data[4] or nil
  end
  local src, first = data, 5
  if live then src, first = live, 2; r.made = live[1] or r.made; r.prof = r.prof or live.prof end
  for i = first, #src - 1, 2 do r.mats[#r.mats + 1] = { src[i], src[i + 1] } end
  return r
end

function ns.recipeName(key)
  if key and key < 0 then return (ns.RECIPE_NAMES and ns.RECIPE_NAMES[key]) or ("spell " .. -key) end
  return ns.itemName(key)
end

-- Professions ----------------------------------------------------------------------------------

-- Characters on this house that know a recipe (the one logged in first).
function ns.craftersOf(key)
  local out = {}
  for _, c in ipairs(ns.myCharacters()) do
    local char = ns.db().chars[c.key]
    for _, p in pairs(type(char) == "table" and type(char.prof) == "table" and char.prof or {}) do
      if type(p) == "table" and type(p.known) == "table" and p.known[key] then out[#out + 1] = c.key; break end
    end
  end
  table.sort(out, function(a, b)
    if a == ns.charKey() then return true elseif b == ns.charKey() then return false end
    return a < b
  end)
  return out
end
function ns.canCraft(key) return ns.knownRecipes()[key] ~= nil end

-- Every recipe a character of this house knows (kept until a profession window is read again).
local knownCache
function ns.forgetKnown() knownCache = nil end
function ns.knownRecipes()
  if knownCache then return knownCache end
  local out = {}
  for _, c in ipairs(ns.myCharacters()) do
    local char = ns.db().chars[c.key]
    for prof, p in pairs(type(char) == "table" and type(char.prof) == "table" and char.prof or {}) do
      for key in pairs(type(p) == "table" and type(p.known) == "table" and p.known or {}) do out[key] = out[key] or prof end
    end
  end
  knownCache = out
  return out
end

local function apiFor(kind)
  if kind == "trade" then
    return { line = GetTradeSkillLine, count = GetNumTradeSkills, info = GetTradeSkillInfo, link = GetTradeSkillItemLink,
      made = GetTradeSkillNumMade, reagents = GetTradeSkillNumReagents, reagent = GetTradeSkillReagentInfo,
      reagentLink = GetTradeSkillReagentItemLink, expand = ExpandTradeSkillSubClass, collapse = CollapseTradeSkillSubClass, make = DoTradeSkill }
  end
  return { line = GetCraftDisplaySkillLine, count = GetNumCrafts, info = GetCraftInfo, link = GetCraftItemLink,
    reagents = GetCraftNumReagents, reagent = GetCraftReagentInfo, reagentLink = GetCraftReagentItemLink,
    expand = ExpandCraftSkillLine, collapse = CollapseCraftSkillLine }
end
ns.professionAPI = apiFor

-- The old window (GetTradeSkillInfo and GetCraftInfo): its rank, every recipe and its reagents.
local function readClassic(kind)
  local api = apiFor(kind)
  if not (api.line and api.count and api.info and api.link) then return nil end
  local prof, rank, max = api.line()
  if ns.secret(prof) or type(prof) ~= "string" or prof == "" or prof == "UNKNOWN" then return nil end
  local total = api.count()
  if not number(total, 1) then return nil end
  local opened = {}
  if api.expand then
    for i = 1, math.min(api.count() or 0, 2000) do
      local name, rowKind, _, expanded = api.info(i)
      if rowKind == "header" and not expanded then api.expand(i); opened[name or i] = true end
    end
  end
  local known, index, c = {}, {}, store()
  for i = 1, api.count() or 0 do
    local name, rowKind = api.info(i)
    if name and rowKind ~= "header" then
      local key = ns.recipeKey(api.link(i))
      if key then
        known[key], index[key] = true, i
        if api.reagents and api.reagent and api.reagentLink then
          local made = api.made and api.made(i)
          local live = { number(made, 1) and made or 1, prof = prof }
          local ok = true
          for j = 1, api.reagents(i) or 0 do
            local _, _, count = api.reagent(i, j)
            local id = ns.recipeKey(api.reagentLink(i, j))
            if id and id > 0 and number(count, 1) then live[#live + 1] = id; live[#live + 1] = count else ok = false end
          end
          if ok and #live > 1 then c.mats[key] = live end
        end
      end
    end
  end
  if api.collapse and next(opened) then
    for i = api.count() or 0, 1, -1 do
      local name, rowKind = api.info(i)
      if rowKind == "header" and opened[name] then api.collapse(i) end
    end
  end
  return prof, rank, max, known, index
end

-- The current window (C_TradeSkillUI, what WoW Forever has): recipes are spell ids; the key is the
-- item a recipe makes, or the negative spell id when it makes none (enchants).
local function modernAPI()
  local t = C_TradeSkillUI
  if type(t) == "table" and t.GetAllRecipeIDs and t.GetRecipeInfo and (t.GetBaseProfessionInfo or t.GetChildProfessionInfo) then return t end
end
ns.modernProfessionAPI = modernAPI

local function call(fn, ...)
  if not fn then return nil end
  local ok, a, b, c = pcall(fn, ...)
  if ok then return a, b, c end
end

local BASIC_REAGENT = Enum and Enum.CraftingReagentType and Enum.CraftingReagentType.Basic or 1

local function modernKey(t, recipeID, r, schematic)
  if r.isEnchantingRecipe then return -recipeID end
  local out = schematic and schematic.outputItemID
  if number(out, 1) then return out end
  local data = t.GetRecipeOutputItemData and call(t.GetRecipeOutputItemData, recipeID)
  if type(data) == "table" and number(data.itemID, 1) then return data.itemID end
  local link = r.hyperlink
  if not (type(link) == "string" and not ns.secret(link) and link:match("item:%d+")) then link = t.GetRecipeItemLink and call(t.GetRecipeItemLink, recipeID) end
  local item = type(link) == "string" and not ns.secret(link) and link:match("item:(%d+)")
  if item then return tonumber(item) end
  return -recipeID
end

-- The open window is your own profession, not one linked in chat, the guild's or a crafting NPC's.
local function ownWindow(t)
  if t.IsTradeSkillLinked and call(t.IsTradeSkillLinked) then return false end
  if t.IsTradeSkillGuild and call(t.IsTradeSkillGuild) then return false end
  if t.IsNPCCrafting and call(t.IsNPCCrafting) then return false end
  return true
end

-- What the game says a recipe takes and makes: { made, prof = , itemId, count, ... } and the most one
-- craft can make, or nil when a required reagent could not be read.
local function liveMats(schematic, prof)
  if not schematic or type(schematic.reagentSlotSchematics) ~= "table" then return nil end
  local made, most = schematic.quantityMin, schematic.quantityMax
  made = number(made, 1) and made or 1
  local live = { made, prof = prof }
  for _, slot in ipairs(schematic.reagentSlotSchematics) do
    if type(slot) == "table" and (slot.reagentType == nil or slot.reagentType == BASIC_REAGENT) and (slot.required ~= false) then
      local first = type(slot.reagents) == "table" and slot.reagents[1]
      local id, count = type(first) == "table" and first.itemID, slot.quantityRequired
      if not (number(id, 1) and number(count, 1)) then return nil end
      live[#live + 1] = id; live[#live + 1] = count
    end
  end
  if #live < 2 then return nil end
  return live, number(most, made) and most or made
end

local function readModern(t)
  if not ownWindow(t) then return nil end
  if t.IsTradeSkillReady and call(t.IsTradeSkillReady) == false then return nil end
  local info = t.GetBaseProfessionInfo and call(t.GetBaseProfessionInfo)
  if type(info) ~= "table" or not number(info.skillLevel) or info.skillLevel == 0 and not number(info.maxSkillLevel, 1) then
    local child = t.GetChildProfessionInfo and call(t.GetChildProfessionInfo)
    if type(child) == "table" and number(child.maxSkillLevel, 1) then info = type(info) == "table" and info.professionName and
      { professionName = info.professionName, skillLevel = child.skillLevel, maxSkillLevel = child.maxSkillLevel } or child end
  end
  if type(info) ~= "table" then return nil end
  local prof, rank, max = info.professionName, info.skillLevel, info.maxSkillLevel
  if ns.secret(prof) or type(prof) ~= "string" or prof == "" then return nil end
  local ids = call(t.GetAllRecipeIDs)
  if type(ids) ~= "table" then return nil end
  local known, index, c = {}, {}, store()
  for n, recipeID in ipairs(ids) do
    if n > 5000 then break end
    local r = number(recipeID, 1) and call(t.GetRecipeInfo, recipeID)
    if type(r) == "table" and r.learned == false and not r.isDummyRecipe and not r.isRecraft and ns.noteRecipeSource and t.GetRecipeSourceText then
      -- Not known yet: where it comes from (trainer, merchant) feeds the level route.
      local schematic = t.GetRecipeSchematic and call(t.GetRecipeSchematic, recipeID, false)
      local key = modernKey(t, recipeID, r, type(schematic) == "table" and schematic or nil)
      if ns.RECIPES and ns.RECIPES[key] then pcall(ns.noteRecipeSource, key, call(t.GetRecipeSourceText, recipeID)) end
    end
    if type(r) == "table" and r.learned and not r.isDummyRecipe and not r.isRecraft and r.type ~= "header" then
      local schematic = t.GetRecipeSchematic and call(t.GetRecipeSchematic, recipeID, false)
      if type(schematic) ~= "table" then schematic = nil end
      local key = modernKey(t, recipeID, r, schematic)
      known[key], index[key] = true, recipeID
      local live = liveMats(schematic, prof)
      if live then c.mats[key] = live end
    end
  end
  if not next(known) and not number(rank, 1) then return nil end
  return prof, rank, max, known, index
end

-- One recipe of the open window by its recipe id, as ns.recipe gives it, read from the game itself (two
-- recipes can make the same item): plus `most` (one craft can make up to) and `info` (the game's recipe
-- info). nil when it is not your own profession's window, or the recipe makes nothing GoldCandle can price.
function ns.windowRecipe(recipeID)
  local t = modernAPI()
  if not t or not number(recipeID, 1) or not ownWindow(t) then return nil end
  local info = call(t.GetRecipeInfo, recipeID)
  if type(info) ~= "table" or info.isDummyRecipe or info.isRecraft then return nil end
  local schematic = t.GetRecipeSchematic and call(t.GetRecipeSchematic, recipeID, false)
  if type(schematic) ~= "table" then schematic = nil end
  local key = modernKey(t, recipeID, info, schematic)
  local r = ns.recipe(key)
  local live, most = liveMats(schematic, nil)
  if live then
    r = r or { key = key }
    r.made, r.most, r.mats = live[1], most, {}
    for i = 2, #live - 1, 2 do r.mats[#r.mats + 1] = { live[i], live[i + 1] } end
  end
  if not r or #r.mats == 0 then return nil end
  r.info = info
  return r
end

-- Reads an open profession window: its rank, every recipe and what the game says each needs.
function ns.readProfession(kind)
  local prof, rank, max, known, index
  local t = modernAPI()
  if t and kind ~= "craft" then prof, rank, max, known, index = readModern(t) end
  if prof then kind = "modern" else prof, rank, max, known, index = readClassic(kind) end
  if not prof then return nil end
  local char = ns.char()
  char.prof = type(char.prof) == "table" and char.prof or {}
  knownCache = nil
  -- A window that lists nothing yet (its recipes still loading) does not empty what was read before.
  local at, saved = ns.now(), char.prof[prof]
  if not next(known) and type(saved) == "table" and type(saved.known) == "table" and next(saved.known) then known, at = saved.known, saved.at end
  char.prof[prof] = { rank = number(rank) and rank or nil, max = number(max) and max or nil, known = known, at = at }
  ns.professionIndex = { kind = kind, prof = prof, index = index }
  return char.prof[prof]
end

local reading, justOpened = false, false
local function scanLater(kind)
  if reading then return end
  reading = true
  ns.after(0.3, function()
    local ok, err = pcall(ns.readProfession, kind)
    reading = false
    if not ok then ns.debug("profession", err) end
    if ns.refreshCraftPane then ns.refreshCraftPane() end
    if ns.refreshProfessionStats then ns.refreshProfessionStats() end
    -- Only when a profession window opens: a window the player dragged back stays where they put it.
    if justOpened then
      justOpened = false
      if ns.keepOffProfession then ns.keepOffProfession() end
    end
    if ns.refresh then ns.refresh() end
  end)
end
for _, event in ipairs({ "TRADE_SKILL_SHOW", "TRADE_SKILL_UPDATE", "TRADE_SKILL_LIST_UPDATE", "TRADE_SKILL_DATA_SOURCE_CHANGED" }) do
  ns.on(event, function() if event == "TRADE_SKILL_SHOW" then justOpened = true end scanLater("trade") end)
end
for _, event in ipairs({ "CRAFT_SHOW", "CRAFT_UPDATE" }) do
  ns.on(event, function() if event == "CRAFT_SHOW" then justOpened = true end scanLater("craft") end)
end
-- Each window forgets only itself (the old Enchanting window has its own close event).
local function closed(craftWindow)
  local idx = ns.professionIndex
  if idx and (idx.kind == "craft") ~= craftWindow then return end
  ns.professionIndex = nil
  if ns.refreshCraftPane then ns.refreshCraftPane() end
  if ns.leaveProfession then ns.leaveProfession() end
end
ns.on("TRADE_SKILL_CLOSE", function() closed(false) end)
ns.on("CRAFT_CLOSE", function() closed(true) end)

-- What merchants ask (unlimited stock only), so vials, thread and flux are priced right.
ns.on("MERCHANT_SHOW", function()
  if not (GetMerchantNumItems and GetMerchantItemLink) then return end
  local c = store()
  for i = 1, GetMerchantNumItems() or 0 do
    local _, price, quantity, available = ns.merchantItem(i)
    local id = ns.itemID(GetMerchantItemLink(i))
    if id and number(price, 1) and number(quantity, 1) and available == -1 then c.merchant[id] = math.floor(price / quantity + 0.5) end
  end
  ns.pricesChanged()
end)

-- Costs and values ------------------------------------------------------------------------------

-- What one unit costs to get: buying it, a merchant, or crafting it when one of your characters can.
-- Returns copper and how ("buy", "merchant", "craft").
function ns.unitCost(id, depth, seen)
  depth = depth or 0
  local best, how
  local market = ns.market(id)
  if number(market, 1) then best, how = market, "buy" end
  local merchant = store().merchant[id]
  if number(merchant, 1) and (not best or merchant < best) then best, how = merchant, "merchant" end
  if depth < MAX_DEPTH and ns.RECIPES and ns.RECIPES[id] and not (seen and seen[id]) and ns.canCraft(id) then
    seen = seen or {}
    seen[id] = true
    local made = ns.craftCost(id, depth + 1, seen)
    seen[id] = nil
    if made and (not best or made < best) then best, how = made, "craft" end
  end
  return best, how
end

-- Cost of one craft of a recipe; nil (and the first unpriced reagent) when a reagent has no price.
function ns.recipeCost(r, depth, seen)
  if not r or #r.mats == 0 then return nil end
  local total = 0
  for _, m in ipairs(r.mats) do
    local cost = ns.unitCost(m[1], depth or 0, seen)
    if not cost then return nil, m[1] end
    total = total + cost * m[2]
  end
  return total
end

-- Cost of one unit a recipe makes.
function ns.craftCost(key, depth, seen)
  local r = ns.recipe(key)
  local total, missing = ns.recipeCost(r, depth, seen)
  if not total then return nil, missing end
  return math.floor(total / math.max(1, r.made or 1) + 0.5)
end

-- What a crafted unit is worth: the best of the house (after its cut), a merchant and disenchanting.
function ns.craftValue(id)
  local best, how = 0, nil
  local market = ns.market(id)
  if number(market, 1) then best, how = math.floor(market * ns.CUT + 0.5), "auction" end
  local sell = ns.vendorSell(id)
  if sell > best then best, how = sell, "vendor" end
  local de = ns.disenchantValue and ns.disenchantValue(id)
  if de and de > best then best, how = de, "disenchant" end
  return best, how
end

-- One line per reagent: "Silk Cloth x3: 1g 20s (buy)".
function ns.craftBreakdown(key, recipe)
  local r = recipe or ns.recipe(key)
  local lines = {}
  for _, m in ipairs(r and r.mats or {}) do
    local cost, how = ns.unitCost(m[1])
    lines[#lines + 1] = string.format("%s x%d: %s", ns.itemName(m[1]), m[2], cost and (ns.money(cost * m[2]) .. " (" .. L(how) .. ")") or L("no price"))
  end
  return lines
end

-- Units you sell a day: your own sales first, the region's (with TSM) otherwise.
function ns.sellSpeed(id)
  local lesson = ns.lesson and ns.lesson(id)
  if lesson and lesson.perDay then return lesson.perDay, "you" end
  local _, perDay = ns.regionDemand(id)
  if perDay then return perDay, "region" end
end

-- The auction house prices a craft's numbers rest on: `notes.age` (seconds, the oldest one), `notes.old`
-- (the first item whose price is out of date or of unknown age), `notes.sources` (in the order met) and
-- `notes.n` (how many prices).
local function notePrice(notes, id)
  local c = ns.priceConfidence(id)
  local age = c.historyAge or c.age
  notes.n = notes.n + 1
  if c.source and not notes.seen[c.source] then notes.seen[c.source] = true; notes.sources[#notes.sources + 1] = c.source end
  if number(age) and age > (notes.age or -1) then notes.age = age end
  if (c.stale or not number(age)) and not notes.old then notes.old, notes.oldAge = id, number(age) and age or nil end
end
local function noteMats(notes, r, depth, seen)
  for _, m in ipairs(r.mats) do
    local id = m[1]
    local _, how = ns.unitCost(id, depth, seen)
    if how == "buy" then notePrice(notes, id)
    elseif how == "craft" then
      local sub = ns.recipe(id)
      if sub and not seen[id] then
        seen[id] = true
        noteMats(notes, sub, depth + 1, seen)
        seen[id] = nil
      end
    end
  end
end

-- Everything one craft of a recipe comes to, at the Craft tab's prices. `cost`, `worth` and `profit` are
-- for one craft (all it makes); each is nil when a price is missing, never a guess: `missing` is the
-- reagent without a price, `unsold` is true when nothing says what the result is worth, `noAuction` when
-- that worth is a merchant's or a disenchant's because the house has no price for it. `brief` stops at the profit.
function ns.craftStats(r, rank, brief)
  if not r or #r.mats == 0 then return nil end
  local made = math.max(1, r.made or 1)
  local s = { key = r.key, made = made, most = r.most, notes = { n = 0, sources = {}, seen = {} } }
  s.cost, s.missing = ns.recipeCost(r)
  if s.cost then noteMats(s.notes, r, 0, {}) end
  if r.key > 0 then
    local value, how = ns.craftValue(r.key)
    if how and value > 0 then
      s.each, s.worth, s.how = value, value * made, how
      if how == "auction" then notePrice(s.notes, r.key)
      elseif how == "disenchant" then
        -- Worth what it disenchants into: those prices' age counts too.
        for _, d in ipairs(ns.disenchantResults(r.key) or {}) do notePrice(s.notes, d[1]) end
      end
    else
      s.unsold = true
    end
    s.noAuction = not number(ns.market(r.key), 1)
    s.bound = s.noAuction and ns.bindsOnPickup(r.key) or nil
  end
  if s.cost and s.worth then
    s.profit = s.worth - s.cost
    if s.cost > 0 then s.margin = s.profit / s.cost end
  end
  if brief then return s end
  if r.key > 0 then
    if s.cost and not s.bound then s.breakEven = math.ceil(s.cost / made / ns.CUT) end
    -- Reagents that bring more sold as they are: only when the house has a price for every one of them.
    local raw = 0
    for _, m in ipairs(r.mats) do
      local market = ns.market(m[1])
      if not number(market, 1) then raw = nil; break end
      raw = raw + math.floor(market * ns.CUT * m[2] + 0.5)
    end
    if raw and s.worth and raw > s.worth then s.raw = raw end
    local c = ns.priceConfidence(r.key)
    if c.min and not c.stale and number(c.age) and c.age <= LISTED_MAX_AGE then s.lowest = c.min end
    local _, sold, listed = ns.saleSpeed(r.key)
    s.sold, s.listed = sold, listed
    if not sold then s.perDay, s.perDayFrom = ns.sellSpeed(r.key) end
    s.held = ns.holdings(r.key, "house")
  end
  -- Skill: the game's own colour for the recipe wins; the chance between yellow and grey is an estimate.
  local info = r.info
  if info and rank then
    local d = info.relativeDifficulty
    if ns.secret(d) or type(d) ~= "number" then d = nil end
    if info.canSkillUp == false or d == 3 then s.chance = 0
    elseif d == 0 then s.chance = 1
    elseif r.grey then s.chance = ns.skillChance(r, rank); if s.chance == 0 then s.chance = nil end end
    if s.chance and s.chance > 0 and s.cost then
      s.perPoint = math.floor(math.max(0, s.cost - (s.worth or 0)) / s.chance + 0.5)
    end
  end
  return s
end

-- Every known recipe that makes an item, best profit first.
function ns.craftProfits()
  local out = {}
  for key, prof in pairs(ns.knownRecipes()) do
    if key > 0 then
      local cost, missing = ns.craftCost(key)
      local value, how = ns.craftValue(key)
      out[#out + 1] = { key = key, prof = prof, cost = cost, missing = missing, value = value, how = how,
        profit = cost and (value - cost) or nil, speed = ns.sellSpeed(key) }
    end
  end
  table.sort(out, function(a, b)
    if (a.profit ~= nil) ~= (b.profit ~= nil) then return a.profit ~= nil end
    if a.profit and a.profit ~= b.profit then return a.profit > b.profit end
    return a.key < b.key
  end)
  return out
end

-- The queue -------------------------------------------------------------------------------------

-- The window and the pane beside the profession window both show the queue.
function ns.queueChanged()
  if ns.refresh then ns.refresh() end
  if ns.refreshCraftPane then ns.refreshCraftPane() end
end

-- Queues `n` crafts of a recipe and, for reagents that are cheaper to craft and missing, the crafts
-- that make them.
function ns.queueCraft(key, n, depth)
  n = math.max(1, math.floor(tonumber(n) or 1))
  depth = depth or 0
  local q = store().queue
  local entry
  for _, e in ipairs(q) do if e.key == key then entry = e end end
  if entry then entry.n = entry.n + n else entry = { key = key, n = n, t = ns.now() }; q[#q + 1] = entry end
  local r = ns.recipe(key)
  if r and depth < MAX_DEPTH then
    local have = ns.houseStock()
    for _, m in ipairs(r.mats) do
      local _, how = ns.unitCost(m[1])
      if how == "craft" then
        local short = m[2] * n - (have[m[1]] or 0)
        local sub = ns.recipe(m[1])
        if short > 0 and sub then ns.queueCraft(m[1], math.ceil(short / math.max(1, sub.made or 1)), depth + 1) end
      end
    end
  end
  ns.queueChanged()
  return entry
end

function ns.unqueue(key, n)
  local q = store().queue
  for i = #q, 1, -1 do
    if q[i].key == key then
      q[i].n = q[i].n - (n or q[i].n)
      if q[i].n <= 0 then table.remove(q, i) end
    end
  end
  ns.queueChanged()
end
function ns.clearQueue() store().queue = {}; ns.queueChanged() end

-- Fills the queue with profitable crafts: as many as you sell in three days (at least one), less
-- what you already hold. Returns how many recipes were queued.
function ns.queueProfitable(minProfit)
  minProfit = minProfit or 100
  local count = 0
  local have = ns.houseStock()
  for _, row in ipairs(ns.craftProfits()) do
    if row.profit and row.profit >= minProfit and row.profit >= (row.cost or 0) * 0.1 then
      local want = math.max(1, math.ceil((row.speed or 0) * 3))
      local r = ns.recipe(row.key)
      local need = math.min(20, want - (have[row.key] or 0))
      if need > 0 then ns.queueCraft(row.key, math.ceil(need / math.max(1, r and r.made or 1))); count = count + 1 end
    end
  end
  return count
end

-- What the queue needs, less what queued crafts make and what your characters hold: { id, need,
-- have, buy, cost, where = { charKey = units on another character }, usedBy = { { key, n } queued
-- crafts that need it } }, most expensive first.
function ns.shoppingList()
  local need, made, usedBy = {}, {}, {}
  for _, e in ipairs(store().queue) do
    local r = ns.recipe(e.key)
    if r then
      made[e.key] = (made[e.key] or 0) + e.n * (r.made or 1)
      for _, m in ipairs(r.mats) do
        need[m[1]] = (need[m[1]] or 0) + m[2] * e.n
        usedBy[m[1]] = usedBy[m[1]] or {}
        usedBy[m[1]][#usedBy[m[1]] + 1] = { key = e.key, n = e.n }
      end
    end
  end
  local out = {}
  for id, n in pairs(need) do
    local covered = math.min(n, made[id] or 0)
    local stillNeed = n - covered
    if stillNeed > 0 then
      local total, by = ns.holdings(id, "house")
      local where = {}
      for key, places in pairs(by) do
        if key ~= ns.charKey() then
          local units = 0
          for _, q in pairs(places) do units = units + q end
          if units > 0 then where[key] = units end
        end
      end
      local cost, how = ns.unitCost(id)
      local buy = math.max(0, stillNeed - total)
      out[#out + 1] = { id = id, need = stillNeed, have = total, buy = buy, cost = cost, how = how, where = where, usedBy = usedBy[id] }
    end
  end
  -- Recipes that queued level up steps buy at the auction house (Learning.lua), until that character knows them.
  local listed = {}
  for _, e in ipairs(store().queue) do
    local char = e.recipe and ns.db().chars[e.recipeFor or ""]
    local known = false
    for _, p in pairs(type(char) == "table" and type(char.prof) == "table" and char.prof or {}) do
      if type(p) == "table" and type(p.known) == "table" and p.known[e.key] then known = true end
    end
    if char and not known and not listed[e.recipe] then
      listed[e.recipe] = true
      local total = ns.holdings(e.recipe, "house")
      local price = ns.house().prices[e.recipe]
      price = type(price) == "table" and number(price.min, 1) and price.min or ns.market(e.recipe)
      out[#out + 1] = { id = e.recipe, need = 1, have = math.min(1, total), buy = total > 0 and 0 or 1, cost = price, how = "buy",
        limit = price, where = {}, usedBy = { { key = e.key, n = e.n } } }
    end
  end
  table.sort(out, function(a, b) return (a.buy * (a.cost or 0)) > (b.buy * (b.cost or 0)) end)
  return out
end

-- The shopping scan's list: units to buy and a limit 10% over today's market (merchant goods excluded).
function ns.shoppingScanList()
  local list = {}
  for _, row in ipairs(ns.shoppingList()) do
    if row.buy > 0 and row.how ~= "merchant" then
      local market = row.limit or ns.market(row.id)
      if market then list[row.id] = { max = math.floor(market * 1.1 + 0.5), qty = row.buy, value = market } end
    end
  end
  return list
end

-- Levelling --------------------------------------------------------------------------------------

-- Skill-up chance: 1 below yellow, then falling to 0 at grey.
function ns.skillChance(r, rank)
  if not rank or not r.grey then return 1 end
  if rank >= r.grey then return 0 end
  local yellow = r.yellow or r.grey
  if rank < yellow then return 1 end
  return math.max(0.05, (r.grey - rank) / math.max(1, r.grey - yellow))
end
function ns.skillColor(r, rank)
  if not rank or not r.grey then return "orange" end
  if rank >= r.grey then return "grey" end
  local yellow = r.yellow or r.grey
  if rank < yellow then return "orange" end
  if rank < math.floor((yellow + r.grey) / 2) then return "yellow" end
  return "green"
end

-- The current character's professions it has a rank for, by name.
function ns.myProfessions()
  local out = {}
  for prof, p in pairs(type(ns.char().prof) == "table" and ns.char().prof or {}) do
    if type(p) == "table" and p.rank then out[#out + 1] = prof end
  end
  table.sort(out)
  return out
end

-- Recipes this character knows that still give skill, cheapest per skill point first (the cost of
-- the reagents less what the result sells for), and recipes around this rank it does not know yet.
function ns.levelPlan(prof)
  local p = type(ns.char().prof) == "table" and ns.char().prof[prof]
  if type(p) ~= "table" then return {}, {} end
  local rank, known = p.rank, type(p.known) == "table" and p.known or {}
  local plan, toLearn = {}, {}
  for key in pairs(known) do
    local r = ns.recipe(key)
    if r then
      local chance = ns.skillChance(r, rank)
      if chance > 0 then
        local cost = 0
        for _, m in ipairs(r.mats) do
          local c = ns.unitCost(m[1])
          if not c then cost = nil; break end
          cost = cost + c * m[2]
        end
        local back = key > 0 and (ns.craftValue(key) * (r.made or 1)) or 0
        local net = cost and math.max(0, cost - back) or nil
        plan[#plan + 1] = { key = key, color = ns.skillColor(r, rank), chance = chance, cost = cost, net = net, perPoint = net and math.floor(net / chance + 0.5) or nil }
      end
    end
  end
  table.sort(plan, function(a, b)
    if (a.perPoint ~= nil) ~= (b.perPoint ~= nil) then return a.perPoint ~= nil end
    if a.perPoint and a.perPoint ~= b.perPoint then return a.perPoint < b.perPoint end
    return a.key < b.key
  end)
  if rank and ns.RECIPES then
    for key, data in pairs(ns.RECIPES) do
      if ns.RECIPE_PROFESSIONS[data[1]] == prof and not known[key] and data[4] > rank and data[3] > 0 and data[3] - rank <= 40 then
        toLearn[#toLearn + 1] = { key = key, yellow = data[3], grey = data[4] }
      end
    end
    table.sort(toLearn, function(a, b) if a.yellow ~= b.yellow then return a.yellow < b.yellow end return a.key < b.key end)
  end
  return plan, toLearn
end

-- The pane beside the profession window -----------------------------------------------------------

local pane, pending
local function productCount(id)
  local read = C_Item and C_Item.GetItemCount or GetItemCount
  local ok, n = pcall(read or function() return nil end, id)
  return ok and number(n) and n or nil
end

-- Crafts the queued recipe here; the queue goes down by what lands in the bags.
function ns.craftQueued(key, n)
  local idx = ns.professionIndex
  local i = idx and idx.index[key]
  if not i or ns.inCombat() then return false end
  local make, available
  if idx.kind == "modern" then
    local t = modernAPI()
    if not (t and t.CraftRecipe) then return false end
    local r = call(t.GetRecipeInfo, i)
    available = type(r) == "table" and r.numAvailable or nil
    make = function(count) t.CraftRecipe(i, count) end
  else
    local api = apiFor(idx.kind)
    if not api.make then return false end
    local _, _, avail = api.info(i)
    available = avail
    make = function(count) api.make(i, count) end
  end
  local count = math.min(n, number(available) and available or n)
  if count < 1 then ns.tell(L("Missing materials: see the shopping list.")); return false end
  pending = { key = key, before = key > 0 and productCount(key) or nil, made = (ns.recipe(key) or {}).made or 1 }
  make(count)
  return true
end

ns.on("BAG_UPDATE_DELAYED", function()
  local p = pending
  if not p or not p.before then return end
  local now = productCount(p.key)
  if now and now > p.before then
    local crafts = math.floor((now - p.before) / math.max(1, p.made) + 0.5)
    p.before = now
    if crafts > 0 then ns.unqueue(p.key, crafts) end
    if ns.refreshCraftPane then ns.refreshCraftPane() end
  end
end)

-- The profession window on screen: the current one, the old trade skill one, or the old Enchanting one.
function ns.professionFrame()
  -- A missing frame is false, not nil, so the list keeps going past it (Classic has no ProfessionsFrame).
  for _, f in ipairs({ ProfessionsFrame or false, TradeSkillFrame or false, CraftFrame or false }) do
    if type(f) == "table" and f.IsShown and f:IsShown() == true then return f end
  end
  return TradeSkillFrame
end
function ns.craftPane() return pane end

-- Right of the window, past the profession tabs WoW Forever hangs on its right edge: they stay clickable.
function ns.professionTabs()
  local f, out = ProfessionsFrame, {}
  if type(f) ~= "table" then return out end
  out[1] = type(f.ProfessionsOverviewTab) == "table" and f.ProfessionsOverviewTab or nil
  for _, tab in ipairs(type(f.rightProfessionTabs) == "table" and f.rightProfessionTabs or {}) do out[#out + 1] = tab end
  return out
end
local function placePane(parent)
  local wide = 0
  if parent == ProfessionsFrame then
    for _, tab in ipairs(ns.professionTabs()) do
      if tab.IsShown and tab:IsShown() == true and tab.GetWidth then
        local w = tab:GetWidth()
        if number(w) and w < 200 then wide = math.max(wide, w) end
      end
    end
  end
  if pane.beside == parent and pane.past == wide then return end
  pane.beside, pane.past = parent, wide
  pane:ClearAllPoints()
  pane:SetPoint("TOPLEFT", parent, "TOPRIGHT", 2 + wide, -12)
end

local ROWS = 8
function ns.refreshCraftPane()
  local idx = ns.professionIndex
  local parent = ns.professionFrame()
  if not idx or not parent or ns.inCombat() or not ns.switchOn("craftPane", true) then if pane then pane:Hide() end return end
  if not pane then
    pane = CreateFrame("Frame", "GoldCandleCraftPane", parent, "BackdropTemplate")
    pane:SetSize(230, 60 + ROWS * 24)
    if pane.SetBackdrop then
      pane:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Buttons\\WHITE8x8", edgeSize = 1 })
      pane:SetBackdropColor(0.05, 0.06, 0.09, 0.95)
      pane:SetBackdropBorderColor(0.83, 0.69, 0.22, 0.55)
    end
    pane.title = pane:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    pane.title:SetPoint("TOPLEFT", 10, -8)
    pane.title:SetText("|cffd4b038GoldCandle|r " .. L("queue"))
    pane.empty = pane:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    pane.empty:SetPoint("TOPLEFT", 10, -32)
    pane.empty:SetWidth(210)
    pane.empty:SetJustifyH("LEFT")
    pane.rows = {}
    for i = 1, ROWS do
      local b = CreateFrame("Button", nil, pane, "UIPanelButtonTemplate")
      b:SetSize(210, 22)
      b:SetPoint("TOPLEFT", 10, -28 - (i - 1) * 24)
      b:SetScript("OnClick", function(self) if self.key then ns.craftQueued(self.key, self.n) end end)
      pane.rows[i] = b
    end
  end
  -- The pane was made beside one window; follow the other one (old or current profession window).
  if pane:GetParent() ~= parent then pane:SetParent(parent) end
  placePane(parent)
  local shown = 0
  for _, e in ipairs(store().queue) do
    if idx.index[e.key] and shown < ROWS then
      shown = shown + 1
      local b = pane.rows[shown]
      b.key, b.n = e.key, e.n
      b:SetText(string.format(L("Craft %d %s"), e.n, ns.recipeName(e.key)))
      b:Show()
    end
  end
  for i = shown + 1, ROWS do pane.rows[i]:Hide() end
  pane.empty:SetText(shown == 0 and L("Nothing queued here. Queue crafts in GoldCandle's Craft tab.") or "")
  pane:Show()
end
