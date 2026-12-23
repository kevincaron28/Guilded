-- Favor: WoW Forever's merchant factions (Azeroth Commerce Authority for the Alliance, Durotar Supply
-- and Logistics for the Horde) and their currency, Merchant's Favor. Which Waylaid Crate gives Favor
-- for the least gold at today's prices, the cheapest way to the next reputation rank, and what each
-- reward still costs.
--
-- Data (checked 22 December 2026):
-- - The 30 crates and the bundles that fill them: the game's own item tooltips (WoW Forever 1.60.1,
--   hotfixes applied), the same data the GoldCandle app shows; item ids from the Forever Flipping list.
-- - Favor per filled crate: Apprentice 5 / 10, Journeyman 10 / 20, Expert 15 / 30 (raw / crafted),
--   confirmed on live servers by players. Artisan 20 / 40 follows the same steps but no source has
--   confirmed it yet, so the window marks it with a "~".
-- - Filled crates give Favor only, no reputation. Reputation comes from the three one-time camp quests
--   (Shipping Label 2,000, You're Hired! 3,000, Special Deliveries 4,000), Craftsman's Writs (one-time
--   each since the 8 December 2026 hotfix: Journeyman 175, Expert 225 from level 20, Artisan 300 from
--   level 35) and Forged Delivery Receipts (15 Favor from Friendly, turns an empty crate into a
--   Notarized Shipping Container worth 50 reputation).
local _, ns = ...
local L = ns.L

ns.FAVOR_CURRENCY = 3402
-- Standing earned from Neutral at the start of each rank (the game's classic reputation bar).
ns.FAVOR_RANKS = {
  { key = "neutral", name = "Neutral", at = 0 },
  { key = "friendly", name = "Friendly", at = 3000 },
  { key = "honored", name = "Honored", at = 9000 },
  { key = "revered", name = "Revered", at = 21000 },
  { key = "exalted", name = "Exalted", at = 42000 },
}
local RANK_NAMES = { "Apprentice", "Journeyman", "Expert", "Artisan" }
local RANK_LEVEL = { 10, 10, 20, 35 }
local FAVOR = { raw = { 5, 10, 15, 20 }, crafted = { 10, 20, 30, 40 } }
local CONFIRMED_RANK = 3 -- Artisan Favor is expected, not confirmed

-- id = { English name, rank 1-4, kind, { item id, quantity }... }
local CRATES = {
  [248682] = { "Waylaid Crate: Apprentice Herbs", 1, "raw", { 2447, 20 }, { 765, 20 }, { 2449, 10 }, { 785, 10 }, { 2450, 10 } },
  [248683] = { "Waylaid Crate: Apprentice Ore", 1, "raw", { 2770, 20 }, { 2771, 20 } },
  [248684] = { "Waylaid Crate: Apprentice Textiles", 1, "raw", { 2589, 40 }, { 2318, 20 } },
  [248685] = { "Waylaid Crate: Apprentice Curiosities", 1, "raw", { 10940, 20 }, { 10939, 4 }, { 10978, 6 }, { 11084, 2 } },
  [248686] = { "Waylaid Crate: Journeyman Herbs", 2, "raw", { 3820, 10 }, { 2453, 10 }, { 3355, 10 }, { 3369, 10 }, { 3356, 10 } },
  [248687] = { "Waylaid Crate: Journeyman Ore", 2, "raw", { 2775, 10 }, { 2772, 20 } },
  [248688] = { "Waylaid Crate: Journeyman Textiles", 2, "raw", { 2592, 20 }, { 4306, 40 }, { 2319, 20 } },
  [248689] = { "Waylaid Crate: Journeyman Curiosities", 2, "raw", { 11083, 20 }, { 11082, 4 }, { 11138, 6 }, { 11139, 2 } },
  [248690] = { "Waylaid Crate: Earthly Expert Herbs", 3, "raw", { 3357, 20 }, { 3818, 10 }, { 3821, 10 }, { 3358, 10 } },
  [248691] = { "Waylaid Crate: Flowering Expert Herbs", 3, "raw", { 3819, 10 }, { 4625, 10 }, { 8831, 20 }, { 8836, 10 } },
  [248692] = { "Waylaid Crate: Expert Ore", 3, "raw", { 2776, 10 }, { 3858, 20 } },
  [248693] = { "Waylaid Crate: Expert Textiles", 3, "raw", { 4338, 40 }, { 4234, 20 } },
  [248694] = { "Waylaid Crate: Expert Curiosities", 3, "raw", { 11137, 20 }, { 11135, 4 }, { 11177, 6 }, { 11178, 2 } },
  [248695] = { "Waylaid Crate: Earthly Artisan Herbs", 4, "raw", { 13464, 10 }, { 8838, 20 }, { 8839, 10 }, { 8845, 10 }, { 8846, 10 } },
  [248696] = { "Waylaid Crate: Flowering Artisan Herbs", 4, "raw", { 13463, 20 }, { 13465, 20 }, { 13466, 20 }, { 13467, 20 } },
  [248697] = { "Waylaid Crate: Artisan Ore", 4, "raw", { 7911, 10 }, { 10620, 20 }, { 11370, 20 } },
  [248698] = { "Waylaid Crate: Artisan Textiles", 4, "raw", { 14047, 40 }, { 4304, 20 }, { 8170, 20 } },
  [248699] = { "Waylaid Crate: Artisan Curiosities", 4, "raw", { 11176, 20 }, { 11175, 4 }, { 14343, 6 }, { 14344, 2 } },
  [248702] = { "Waylaid Crate: Apprentice Fabrics", 1, "crafted", { 4231, 2 }, { 2996, 20 } },
  [248703] = { "Waylaid Crate: Apprentice Ingots", 1, "crafted", { 2840, 20 }, { 3576, 20 }, { 2841, 10 } },
  [248704] = { "Waylaid Crate: Apprentice Parts", 1, "crafted", { 4359, 16 }, { 4361, 16 }, { 4363, 4 } },
  [248705] = { "Waylaid Crate: Journeyman Fabrics", 2, "crafted", { 2997, 6 }, { 4305, 10 }, { 4233, 2 } },
  [248706] = { "Waylaid Crate: Journeyman Ingots", 2, "crafted", { 2842, 10 }, { 3575, 20 } },
  [248707] = { "Waylaid Crate: Journeyman Parts", 2, "crafted", { 4371, 8 }, { 4375, 7 }, { 4382, 4 }, { 10558, 45 } },
  [248708] = { "Waylaid Crate: Expert Fabrics", 3, "crafted", { 4339, 8 }, { 4236, 2 } },
  [248709] = { "Waylaid Crate: Expert Ingots", 3, "crafted", { 3860, 20 }, { 3859, 15 }, { 3577, 10 } },
  [248710] = { "Waylaid Crate: Expert Parts", 3, "crafted", { 4387, 8 }, { 10559, 5 }, { 10560, 12 }, { 10561, 5 } },
  [248711] = { "Waylaid Crate: Artisan Fabrics", 4, "crafted", { 14048, 8 }, { 8172, 2 } },
  [248712] = { "Waylaid Crate: Artisan Ingots", 4, "crafted", { 11371, 2 }, { 6037, 10 }, { 12359, 20 } },
  [248713] = { "Waylaid Crate: Artisan Parts", 4, "crafted", { 15994, 5 }, { 18631, 5 }, { 16000, 2 } },
}
ns.FAVOR_CRATES = CRATES

-- The one-time camp quests, in order. Shipping Label's quest ids tell whether it is done.
ns.FAVOR_STARTERS = {
  { name = "Shipping Label", rep = 2000, favor = 50, needs = "1 filled crate", quest = { Alliance = 98247, Horde = 98248 } },
  { name = "You're Hired!", rep = 3000, favor = 25, needs = "3 filled crates" },
  { name = "Special Deliveries", rep = 4000, favor = 30, needs = "3 Craftsman's Writs" },
}
-- Craftsman's Writs: one-time each. Pool sizes as guides list them (not confirmed in game).
ns.FAVOR_WRITS = {
  { name = "Journeyman", rep = 175, level = 10, pool = 45 },
  { name = "Expert", rep = 225, level = 20, pool = 60 },
  { name = "Artisan", rep = 300, level = 35, pool = 45 },
}
ns.FAVOR_RECEIPT = { favor = 15, rep = 50, rank = 3000 }

-- What Merchant's Favor buys, besides recipes (30 to 360 Favor at the camp vendors).
ns.FAVOR_REWARDS = {
  { name = "Forged Delivery Receipt", cost = 15, rank = "friendly", note = "50 reputation on an empty crate" },
  { name = "Forger's Quill", cost = 15, rank = "honored", note = "rewrites a Craftsman's Writ of the same tier" },
  { name = "Faction tabard", cost = 200, rank = "exalted" },
  { name = "Profession Certification", cost = 1000, note = "a title, needs 300 in the profession" },
  { name = "Advertising License Application", cost = 1200, rank = "honored", note = "a toy" },
  { name = "Packmule Treat", cost = 1500, rank = "revered", note = "a pet" },
  { name = "Reins of the Pack Kodo", cost = 6000, rank = "exalted", note = "a mount" },
}

local FACTION_NAMES = { ["Azeroth Commerce Authority"] = true, ["Durotar Supply and Logistics"] = true }
local CURRENCY_NAMES = { ["Merchant's Favor"] = true, ["Merchant's Favour"] = true }

local function settings() return ns.db().settings end
local function int(v) return type(v) == "number" and v == v and v > -math.huge and v < math.huge and not ns.secret(v) end

function ns.crateInfo(id)
  local c = CRATES[id]
  if not c then return nil end
  return { id = id, name = c[1], rank = c[2], rankName = RANK_NAMES[c[2]], level = RANK_LEVEL[c[2]], kind = c[3],
    favor = FAVOR[c[3]][c[2]], confirmed = c[2] <= CONFIRMED_RANK }
end

function ns.isCrate(id) return CRATES[id] ~= nil end

-- Cheapest bundle for a crate: { id, qty, cost, how, have }, every bundle, and whether one is held.
function ns.crateFill(id)
  local c = CRATES[id]
  if not c then return nil end
  local best, all = nil, {}
  for i = 4, #c do
    local item, qty = c[i][1], c[i][2]
    local unit, how = ns.unitCost(item)
    local have = ns.holdings(item, "house")
    local row = { id = item, qty = qty, cost = unit and unit * qty or nil, how = how, have = have }
    all[#all + 1] = row
    if row.cost and (not best or row.cost < best.cost) then best = row end
  end
  return best, all
end

-- Crates in this character's bags: id -> count.
function ns.cratesInBags()
  local out = {}
  if not ns.bagItems then return out end
  for id, item in pairs(ns.bagItems(ns.isCrate)) do out[id] = item.qty end
  return out
end

-- Every crate with what a filled one costs: the cheapest bundle, plus the crate's own price when you
-- would have to buy it. perFavor is copper per Merchant's Favor (nil until a bundle has a price).
function ns.favorCrates()
  local held = ns.cratesInBags()
  local rows = {}
  for id in pairs(CRATES) do
    local info = ns.crateInfo(id)
    local best, bundles = ns.crateFill(id)
    info.best, info.bundles, info.held = best, bundles, held[id] or 0
    info.fill = best and best.cost or nil
    local cratePrice = ns.market(id)
    info.cratePrice = int(cratePrice) and cratePrice > 0 and cratePrice or nil
    if info.fill and info.cratePrice then info.total = info.fill + info.cratePrice end
    info.perFavor = info.total and math.floor(info.total / info.favor + 0.5) or nil
    info.fillPerFavor = info.fill and math.floor(info.fill / info.favor + 0.5) or nil
    rows[#rows + 1] = info
  end
  table.sort(rows, function(a, b)
    if (a.perFavor ~= nil) ~= (b.perFavor ~= nil) then return a.perFavor ~= nil end
    if a.perFavor and a.perFavor ~= b.perFavor then return a.perFavor < b.perFavor end
    return a.id < b.id
  end)
  return rows
end

-- The cheapest Favor you can make from crates on sale: the crate row, or nil without prices.
function ns.cheapestFavor(rows)
  for _, r in ipairs(rows or ns.favorCrates()) do if r.perFavor then return r end end
  return nil
end

-- Reading the game ---------------------------------------------------------------------------

local function currencyFromList()
  local api = C_CurrencyInfo
  local size = (api and api.GetCurrencyListSize and api.GetCurrencyListSize()) or (GetCurrencyListSize and GetCurrencyListSize()) or 0
  for i = 1, (int(size) and size or 0) do
    local name, count
    if api and api.GetCurrencyListInfo then
      local info = api.GetCurrencyListInfo(i)
      if type(info) == "table" then name, count = info.name, info.quantity end
    elseif GetCurrencyListInfo then
      local n, _, _, _, _, c = GetCurrencyListInfo(i)
      name, count = n, c
    end
    local link = (api and api.GetCurrencyListLink and api.GetCurrencyListLink(i)) or (GetCurrencyListLink and GetCurrencyListLink(i))
    local id = type(link) == "string" and tonumber(link:match("currency:(%d+)")) or nil
    if (id == ns.FAVOR_CURRENCY or CURRENCY_NAMES[name]) and int(count) then return count end
  end
  return nil
end

-- Merchant's Favor on this character, or nil when the game does not say.
function ns.readFavor()
  local count
  if C_CurrencyInfo and C_CurrencyInfo.GetCurrencyInfo then
    local ok, info = pcall(C_CurrencyInfo.GetCurrencyInfo, ns.FAVOR_CURRENCY)
    if ok and type(info) == "table" and type(info.name) == "string" and info.name ~= "" and int(info.quantity) then count = info.quantity end
  end
  if count == nil then count = currencyFromList() end
  if count ~= nil then ns.char().favor = { n = count, t = ns.now() } end
  return count
end

local function factionRow(i)
  if C_Reputation and C_Reputation.GetFactionDataByIndex then
    local d = C_Reputation.GetFactionDataByIndex(i)
    if type(d) == "table" then return d.name, d.currentStanding, d.factionID, d.isHeader end
  end
  if GetFactionInfo then
    local name, _, _, _, _, value, _, _, isHeader, _, _, _, _, factionID = GetFactionInfo(i)
    return name, value, factionID, isHeader
  end
end

-- This character's merchant faction: { name, value (earned from Neutral), id }, or nil.
function ns.readMerchantFaction()
  local known = settings().favorFaction
  local count = (C_Reputation and C_Reputation.GetNumFactions and C_Reputation.GetNumFactions()) or (GetNumFactions and GetNumFactions()) or 0
  for i = 1, (int(count) and count or 0) do
    local name, value, id, isHeader = factionRow(i)
    if not isHeader and int(value) and ((known and id == known) or FACTION_NAMES[name]) then
      if int(id) then settings().favorFaction = id end
      local out = { name = name, value = value, id = id }
      ns.char().merchantRep = { v = value, t = ns.now(), name = name }
      return out
    end
  end
  local saved = ns.char().merchantRep
  if type(saved) == "table" and int(saved.v) then return { name = saved.name, value = saved.v, saved = saved.t } end
  return nil
end

function ns.rankOf(value)
  local rank, nextRank = ns.FAVOR_RANKS[1], nil
  for i, r in ipairs(ns.FAVOR_RANKS) do
    if value >= r.at then rank, nextRank = r, ns.FAVOR_RANKS[i + 1] end
  end
  return rank, nextRank
end

function ns.rankAt(key)
  for _, r in ipairs(ns.FAVOR_RANKS) do if r.key == key then return r end end
  return nil
end

-- Shipping Label done (true / false), or nil when the game cannot say.
function ns.shippingLabelDone()
  local q = ns.FAVOR_STARTERS[1].quest[ns.faction()]
  local fn = (C_QuestLog and C_QuestLog.IsQuestFlaggedCompleted) or IsQuestFlaggedCompleted
  if not q or not fn then return nil end
  local ok, done = pcall(fn, q)
  if not ok or ns.secret(done) then return nil end
  return done and true or false
end

-- Planning -----------------------------------------------------------------------------------

-- The cheapest way from `rep` to `goal` reputation, step by step. Pure: everything it uses is passed in.
-- opts: level (writ tiers you can take), shipping (true / false / nil unknown), favorPrice (copper per
-- Favor, for the receipt cost), crate (copper for an empty crate), bonus (0.1 with Diplomat rank 5).
-- Returns steps { kind, name, rep (each), count, favor, gold, note } and totals.
function ns.favorRepPlan(rep, goal, opts)
  opts = opts or {}
  local bonus = 1 + (int(opts.bonus) and opts.bonus or 0)
  local steps, left = {}, goal - rep
  local totals = { rep = 0, favor = 0, gold = 0, earnFavor = 0 }
  if left <= 0 then return steps, totals end
  local function add(step)
    steps[#steps + 1] = step
    local gained = math.floor(step.rep * bonus + 0.5) * step.count
    left = left - gained
    totals.rep = totals.rep + gained
    totals.favor = totals.favor + (step.favor or 0)
    totals.gold = totals.gold + (step.gold or 0)
    totals.earnFavor = totals.earnFavor + (step.earn or 0)
  end
  -- 1. The camp quests: the most reputation for the least, once per character. Without a quest answer
  -- from the game they count only at zero reputation (Shipping Label is the first reputation there is).
  local shipping = opts.shipping
  if shipping == nil and rep <= 0 then shipping = false end
  if shipping == false then
    for _, q in ipairs(ns.FAVOR_STARTERS) do
      if left <= 0 then break end
      add({ kind = "quest", name = q.name, rep = q.rep, count = 1, earn = q.favor, note = q.needs })
    end
  else
    for i = shipping == nil and 1 or 2, #ns.FAVOR_STARTERS do
      local q = ns.FAVOR_STARTERS[i]
      steps[#steps + 1] = { kind = "quest", name = q.name, rep = q.rep, count = 1, earn = q.favor, note = q.needs, ifNotDone = true }
    end
  end
  -- 2. Craftsman's Writs, highest tier first: no Favor, only the item each one asks for.
  local level = int(opts.level) and opts.level or 60
  for i = #ns.FAVOR_WRITS, 1, -1 do
    local w = ns.FAVOR_WRITS[i]
    if left <= 0 then break end
    if level >= w.level then
      local each = math.floor(w.rep * bonus + 0.5)
      local n = math.min(w.pool, math.ceil(left / each))
      if n > 0 then add({ kind = "writ", name = w.name, rep = w.rep, count = n, note = "one-time" }) end
    end
  end
  -- 3. Forged Delivery Receipts fill the rest (from Friendly), as many as you like.
  if left > 0 then
    local each = math.floor(ns.FAVOR_RECEIPT.rep * bonus + 0.5)
    local n = math.ceil(left / each)
    local favor = n * ns.FAVOR_RECEIPT.favor
    local gold = (int(opts.favorPrice) and favor * opts.favorPrice or 0) + (int(opts.crate) and n * opts.crate or 0)
    add({ kind = "receipt", name = "Forged Delivery Receipt", rep = ns.FAVOR_RECEIPT.rep, count = n, favor = favor, gold = gold })
  end
  return steps, totals
end

-- Receipts alone, the way to go when writs do not drop: count, Favor and gold for `need` reputation.
function ns.receiptsFor(need, favorPrice, crate, bonus)
  if need <= 0 then return 0, 0, 0 end
  local each = math.floor(ns.FAVOR_RECEIPT.rep * (1 + (bonus or 0)) + 0.5)
  local n = math.ceil(need / each)
  local favor = n * ns.FAVOR_RECEIPT.favor
  return n, favor, favor * (favorPrice or 0) + n * (crate or 0)
end

-- Favor still missing for `cost`, and the crates and gold it takes at the cheapest crate.
function ns.favorToGo(cost, have, crate)
  local need = math.max(0, cost - (have or 0))
  if need == 0 or not crate or not crate.perFavor then return need, nil, nil end
  return need, math.ceil(need / crate.favor), math.ceil(need / crate.favor) * crate.total
end

-- Everything the Favor page shows, read fresh.
function ns.favorPage()
  local crates = ns.favorCrates()
  local cheapest = ns.cheapestFavor(crates)
  local faction = ns.readMerchantFaction()
  local favor = ns.readFavor()
  if favor == nil and type(ns.char().favor) == "table" then favor = ns.char().favor.n end
  local goalKey = settings().favorGoal or "exalted"
  local goal = ns.rankAt(goalKey) or ns.FAVOR_RANKS[#ns.FAVOR_RANKS]
  local rep = faction and faction.value or 0
  -- An empty crate for a receipt: the cheapest crate on sale.
  local emptyCrate
  for _, r in ipairs(crates) do if r.cratePrice and (not emptyCrate or r.cratePrice < emptyCrate) then emptyCrate = r.cratePrice end end
  local steps, totals = ns.favorRepPlan(rep, goal.at, {
    level = UnitLevel and UnitLevel("player") or 60, shipping = ns.shippingLabelDone(),
    favorPrice = cheapest and cheapest.perFavor or nil, crate = emptyCrate,
  })
  return { crates = crates, cheapest = cheapest, faction = faction, favor = favor, rep = rep, goal = goal,
    steps = steps, totals = totals, emptyCrate = emptyCrate }
end

function ns.cycleFavorGoal()
  local order = { "friendly", "honored", "revered", "exalted" }
  local now = settings().favorGoal or "exalted"
  for i, k in ipairs(order) do if k == now then settings().favorGoal = order[i % #order + 1]; return settings().favorGoal end end
  settings().favorGoal = "friendly"
  return "friendly"
end

ns.on("CURRENCY_DISPLAY_UPDATE", function() if ns.readFavor then ns.readFavor() end end)
ns.on("UPDATE_FACTION", function() if ns.readMerchantFaction then ns.readMerchantFaction() end end)
