-- Disenchant: what a piece of gear gives when disenchanted (the game's classic disenchant table,
-- valued at today's market), gear in your bags worth more disenchanted than sold, gear on the
-- auction house listed under what it disenchants into, and one button that breaks the next item.
local _, ns = ...
local L = ns.L
local DISENCHANT_SPELL = 13262

-- Uncommon gear by item level: { up to level, dust id, dust qty, essence id, essence qty, shard id }.
-- Armor gives dust 75%, essence 20%, a shard 5%; weapons swap dust and essence.
local UNCOMMON = {
  { 15, 10940, 1.5, 10938, 1.5, nil },
  { 20, 10940, 2.5, 10939, 1.5, 10978 },
  { 25, 10940, 5, 10998, 1.5, 10978 },
  { 30, 11083, 1.5, 11082, 1.5, 11084 },
  { 35, 11083, 3.5, 11134, 1.5, 11138 },
  { 40, 11137, 1.5, 11135, 1.5, 11139 },
  { 45, 11137, 3.5, 11174, 1.5, 11177 },
  { 50, 11176, 1.5, 11175, 1.5, 11178 },
  { 55, 11176, 3.5, 16202, 1.5, 14343 },
  { 60, 16204, 1.5, 16203, 1.5, 14344 },
  { 1000, 16204, 3.5, 16203, 2.5, 14344 },
}
-- Rare gear: one shard. Epic gear: three radiant or brilliant shards, a Nexus Crystal from level 56.
local RARE = { { 25, 10978 }, { 30, 11084 }, { 35, 11138 }, { 40, 11139 }, { 45, 11177 }, { 50, 11178 }, { 55, 14343 }, { 1000, 14344 } }
local EPIC = { { 45, 11177, 3 }, { 50, 11178, 3 }, { 55, 14343, 3 }, { 1000, 20725, 1 } }
local SKILL = { { 20, 1 }, { 25, 25 }, { 30, 50 }, { 35, 75 }, { 40, 100 }, { 45, 125 }, { 50, 150 }, { 55, 175 }, { 60, 200 }, { 1000, 225 } }

local function band(list, level) for _, row in ipairs(list) do if level <= row[1] then return row end end end

-- Quality, item level and class (2 weapon, 4 armor) of an item, or nil while the game has not loaded it.
function ns.gearInfo(id)
  local get = C_Item and C_Item.GetItemInfo or GetItemInfo
  if not get then return nil end
  local ok, name, _, quality, level, _, _, _, _, _, _, _, classID = pcall(get, id)
  if not ok or not name or ns.secret(quality) or ns.secret(level) or ns.secret(classID) then return nil end
  if type(quality) ~= "number" or type(level) ~= "number" then return nil end
  return quality, level, classID
end

-- { {id, expected units}, ... } one disenchant gives, or nil when it cannot be disenchanted.
function ns.disenchantResults(id)
  local quality, level, classID = ns.gearInfo(id)
  if not quality or (classID ~= 2 and classID ~= 4) or quality < 2 or quality > 4 then return nil end
  if quality == 2 then
    local b = band(UNCOMMON, level)
    local dust, essence = 0.75, 0.20
    if b == UNCOMMON[1] then dust, essence = 0.80, 0.20 end
    if classID == 2 then dust, essence = essence, dust end
    local out = { { b[2], b[3] * dust }, { b[4], b[5] * essence } }
    if b[6] then out[#out + 1] = { b[6], 0.05 } end
    return out
  elseif quality == 3 then
    return { { band(RARE, level)[2], 1 } }
  end
  local b = band(EPIC, level)
  return { { b[2], b[3] } }
end

function ns.disenchantSkill(id)
  local _, level = ns.gearInfo(id)
  return level and band(SKILL, level)[2] or nil
end

-- What one disenchant is worth: its materials at market, after the house's cut.
function ns.disenchantValue(id)
  local results = ns.disenchantResults(id)
  if not results then return nil end
  local total = 0
  for _, r in ipairs(results) do
    local market = ns.market(r[1])
    if not market then return nil end
    total = total + market * ns.CUT * r[2]
  end
  return math.floor(total + 0.5)
end

-- Your enchanting skill on this character (from its profession window), or nil.
function ns.enchantingRank()
  local p = type(ns.char().prof) == "table" and ns.char().prof
  for name, data in pairs(p or {}) do
    if type(data) == "table" and data.rank and (name == "Enchanting" or (ENCHANTING and name == ENCHANTING)) then return data.rank end
  end
end

-- Gear in these bags (bound too) worth more disenchanted than sold.
function ns.disenchantBags()
  local out = {}
  for _, bag in ipairs(ns.bagIDs("bags")) do
    for slot = 1, ns.numSlots(bag) do
      local id, _, bound, link = ns.slotInfo(bag, slot)
      local value = id and ns.disenchantValue(id)
      if value then
        local sell = ns.vendorSell(id)
        if bound == false then
          local market = ns.market(id)
          if market then sell = math.max(sell, math.floor(market * ns.CUT + 0.5)) end
        end
        if value > sell then
          out[#out + 1] = { id = id, bag = bag, slot = slot, link = link, value = value, sell = sell, gain = value - sell, skill = ns.disenchantSkill(id) }
        end
      end
    end
  end
  table.sort(out, function(a, b) return a.gain > b.gain end)
  return out
end

-- Gear the last scans saw listed under what it disenchants into (15% margin kept).
function ns.disenchantDeals()
  local out = {}
  for id, e in pairs(ns.house().prices) do
    if type(e) == "table" and e.min and e.min > 0 then
      local value = ns.disenchantValue(id)
      if value and e.min <= value * 0.85 then
        out[#out + 1] = { id = id, price = e.min, value = value, profit = value - e.min, skill = ns.disenchantSkill(id), seen = e.seen }
      end
    end
  end
  table.sort(out, function(a, b) return a.profit > b.profit end)
  return out
end

function ns.disenchantScanList()
  local list = {}
  for _, d in ipairs(ns.disenchantDeals()) do list[d.id] = { max = math.floor(d.value * 0.85), qty = 5, value = d.value } end
  return list
end

local function spellName()
  if C_Spell and C_Spell.GetSpellName then
    local ok, name = pcall(C_Spell.GetSpellName, DISENCHANT_SPELL)
    if ok and type(name) == "string" then return name end
  end
  if GetSpellInfo then
    local ok, name = pcall(GetSpellInfo, DISENCHANT_SPELL)
    if ok and type(name) == "string" then return name end
  end
  return "Disenchant"
end

-- The macro that breaks the next item worth breaking, or nil.
function ns.disenchantMacro()
  local rank = ns.enchantingRank()
  for _, item in ipairs(ns.disenchantBags()) do
    if not rank or not item.skill or rank >= item.skill then
      return "/cast " .. spellName() .. "\n/use " .. item.bag .. " " .. item.slot, item
    end
  end
end

-- A button that disenchants the next item each click (a secure button: the game allows the cast
-- only from a click). Its macro is chosen just before the click, out of combat.
function ns.makeDisenchantButton(parent, width, height)
  local b = CreateFrame("Button", "GoldCandleDisenchantButton", parent, "SecureActionButtonTemplate, BackdropTemplate")
  b:SetSize(width or 150, height or 22)
  b:RegisterForClicks("AnyUp", "AnyDown")
  b:SetAttribute("type", "macro")
  b:SetAttribute("macrotext", "")
  b:SetScript("PreClick", function(self, _, down)
    if ns.inCombat() then return end
    local macro, item = ns.disenchantMacro()
    self:SetAttribute("macrotext", macro or "")
    if not item and not down then ns.tell(L("Nothing in your bags is worth more disenchanted.")) end
  end)
  return b
end
