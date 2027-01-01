-- Settings: your own control over GoldCandle without TradeSkillMaster. Rule numbers changed by a
-- click, item overrides (your own floor, highest and buy price, never post, never buy), starter
-- groups made from your own ledger, and the switches.
local _, ns = ...
local L = ns.L

-- Item overrides -----------------------------------------------------------------------------
-- db.overrides[itemID] = { floor = copper, max = copper, buy = copper, noPost = true, noBuy = true }

local function overrides()
  local db = ns.db()
  db.overrides = type(db.overrides) == "table" and db.overrides or {}
  return db.overrides
end

function ns.override(id)
  id = ns.itemID(id)
  return id and overrides()[id] or nil
end

function ns.setOverride(id, field, value)
  id = ns.itemID(id)
  if not id then return false, L("Unknown item.") end
  local all = overrides()
  local o = all[id] or {}
  if field == "clear" then all[id] = nil; return true end
  if field == "noPost" or field == "noBuy" then
    if value == nil then o[field] = not o[field] or nil else o[field] = value and true or nil end
  elseif field == "floor" or field == "max" or field == "buy" then
    if value == nil or value == "off" or value == "" then o[field] = nil
    else
      local copper = type(value) == "number" and value or ns.parseMoney(value)
      if not copper or copper <= 0 then return false, L("Use an amount such as 1g or 50s.") end
      o[field] = copper
    end
  else
    return false, L("Unknown field.")
  end
  all[id] = next(o) and o or nil
  return true
end

-- Applied to a rule's prices (Prices.lua calls it). Never below what a merchant pays.
function ns.applyOverride(id, p)
  local o = ns.override(id)
  if not o or not p then return p end
  local vfloor = ns.vendorFloor(id)
  if o.floor then p.floor = math.max(o.floor, vfloor) end
  if o.max then p.max = math.max(o.max, p.floor) end
  if o.buy then p.buy = o.buy end
  if p.normal < p.floor then p.normal = p.floor end
  if p.normal > p.max then p.normal = p.max end
  p.overridden = true
  return p
end

function ns.mayPost(id) local o = ns.override(id); return not (o and o.noPost) end
function ns.mayBuy(id) local o = ns.override(id); return not (o and o.noBuy) end

-- /gc price <item name or link> floor|max|buy <amount|off>, nopost, nobuy, clear
function ns.priceCommand(rest)
  rest = tostring(rest or "")
  local link = rest:match("|H(item:[^|]+)|h")
  local id, tail
  if link then
    id = ns.itemID(link)
    tail = rest:gsub("|c.-|H.-|h.-|h|r", ""):gsub("|H.-|h.-|h", "")
  else
    -- The field is the first known word; everything before it is the item's name.
    local words = {}
    for w in rest:gmatch("%S+") do words[#words + 1] = w end
    local at
    for i, w in ipairs(words) do
      local lw = w:lower()
      if lw == "floor" or lw == "max" or lw == "buy" or lw == "nopost" or lw == "nobuy" or lw == "clear" then at = i; break end
    end
    if not at or at == 1 then return false, L("Use /gc price <item> floor|max|buy <amount|off>, nopost, nobuy or clear.") end
    id = ns.idFromName(table.concat(words, " ", 1, at - 1))
    tail = table.concat(words, " ", at)
  end
  if not id then return false, L("Unknown item.") end
  local field, value = tail:match("^%s*(%S+)%s*(.-)%s*$")
  field = (field or ""):lower()
  local map = { floor = "floor", max = "max", buy = "buy", nopost = "noPost", nobuy = "noBuy", clear = "clear" }
  if not map[field] then return false, L("Use /gc price <item> floor|max|buy <amount|off>, nopost, nobuy or clear.") end
  local ok, err = ns.setOverride(id, map[field], (value ~= "" and value) or nil)
  if not ok then return false, err end
  return true, ns.describeOverride(id)
end

function ns.describeOverride(id)
  local o = ns.override(id)
  local name = ns.itemName(id) or tostring(id)
  if not o then return string.format(L("%s follows its rule."), name) end
  local parts = {}
  if o.floor then parts[#parts + 1] = L("floor") .. " " .. ns.money(o.floor) end
  if o.max then parts[#parts + 1] = L("highest") .. " " .. ns.money(o.max) end
  if o.buy then parts[#parts + 1] = L("buy under") .. " " .. ns.money(o.buy) end
  if o.noPost then parts[#parts + 1] = L("never posted") end
  if o.noBuy then parts[#parts + 1] = L("never bought") end
  return name .. ": " .. table.concat(parts, ", ")
end

-- Rules: one click up, right-click down --------------------------------------------------------

ns.RULE_STEPS = {
  { "duration", "Duration", "How long a listing stays up: 2, 8 or 24 hours." },
  { "cap", "Post up to", "Most units (stackable goods) or listings (gear) on the house at once." },
  { "floorMarket", "Floor: % of market", "Never posted below this share of the market value." },
  { "floorCost", "Floor: % of cost", "Never posted below what the units cost you, plus the house's cut, times this." },
  { "normalMarket", "Usual: % of market", "The price when nobody else sells it." },
  { "maxMarket", "Highest: % of market", "Never posted above this; when everyone asks more, you post here." },
  { "above", "When all ask more", "Post at your highest price, or at your usual price." },
  { "repostGain", "Repost when it gains", "The cancel scan cancels to repost higher when the new price is at least this much more." },
  { "repostMarket", "Or % of market", "Or at least this share of the market value, when that is more." },
  { "buyMarket", "Buy under: % of market", "The buy scan pays at most this share of the market value." },
  { "buyVendor", "Buy under: % of vendor", "Or this share of what a merchant pays, if higher." },
  { "buyRate", "Buy only if sale rate", "With TradeSkillMaster loaded: skip items whose region sale rate is under this." },
  { "buyPerDay", "And sold per day", "With TradeSkillMaster loaded: skip items the region sells fewer of per day." },
}

-- delta: +1 (click) or -1 (right-click); big: shift held.
function ns.stepRule(name, field, delta, big)
  local rule = ns.db().rules[name]
  if not rule then return false end
  if field == "duration" then
    rule.duration = ((rule.duration or 2) - 1 + delta) % 3 + 1
  elseif field == "above" then
    rule.above = rule.above == "max" and "normal" or "max"
  elseif field == "cap" then
    rule.cap = math.max(1, math.min(10000, (rule.cap or 1) + delta * (big and 10 or 1)))
  elseif field == "repostGain" then
    rule.repostGain = math.max(0, (rule.repostGain or 0) + delta * (big and 10000 or 500))
  elseif field == "buyPerDay" then
    rule.buyPerDay = math.max(0, (rule.buyPerDay or 0) + delta * (big and 25 or 1))
  else
    local v = (rule[field] or 1) + delta * (big and 0.25 or 0.05)
    rule[field] = math.max(0, math.floor(v * 100 + 0.5) / 100)
  end
  if ns.refresh then ns.refresh() end
  return true
end

function ns.ruleValueText(rule, field)
  local v = rule[field]
  if field == "duration" then return (ns.DURATION_HOURS[v] or 24) .. " h" end
  if field == "above" then return v == "normal" and L("usual price") or L("highest price") end
  if field == "cap" then return tostring(v) end
  if field == "repostGain" then return ns.money(v or 0) end
  if field == "buyPerDay" then return tostring(v or 0) end
  return math.floor((v or 0) * 100 + 0.5) .. "%"
end

-- A new rule, copied from another.
function ns.copyRule(from, name)
  local db = ns.db()
  if not db.rules[from] or not name or name == "" or db.rules[name] then return false end
  db.rules[name] = ns.copy(db.rules[from])
  return true
end

-- Starter groups from your own ledger -----------------------------------------------------------
-- Without TSM: everything you bought and sold again goes in "Flips" (rule Flip, gear in "Gear").
function ns.groupMyFlips(makeEmpty)
  local db = ns.db()
  local bought, sold = {}, {}
  for _, r in ipairs(db.ledger.buys) do if r.i then bought[r.i] = true end end
  for _, r in ipairs(db.ledger.sales) do local id = r.i or ns.idFromName(r.n); if id then sold[id] = true end end
  local added = 0
  for id in pairs(bought) do
    if sold[id] and not ns.groupOf(id) then
      local gear = not ns.isCommodity(id)
      local path = gear and "Gear" or "Flips"
      if not db.groups[path] then db.groups[path] = { rule = gear and "Gear" or "Flip", starter = true } end
      db.items["i:" .. id] = path
      added = added + 1
    end
  end
  if added == 0 and makeEmpty and not db.groups.Flips then db.groups.Flips = { rule = "Flip", starter = true } end
  return added
end

-- The shipped starter list (Starter.lua): groups any player can flip at once. Items already in a
-- group stay where they are. Returns the number of items added.
function ns.addStarterGroups()
  local db = ns.db()
  local added = 0
  for _, g in ipairs(ns.STARTER_GROUPS or {}) do
    if not db.groups[g.path] then db.groups[g.path] = { rule = g.rule, starter = true } end
    for _, itemString in ipairs(g.items) do
      local key = ns.itemKey and ns.itemKey(itemString) or itemString
      if key and not db.items[key] then db.items[key] = g.path; added = added + 1 end
    end
  end
  return added
end

local function ownGroups(db)
  for _, g in pairs(db.groups) do
    if type(g) == "table" and not g.starter then return true end
  end
  return false
end

-- Plug and play. The first login with no groups of your own: TradeSkillMaster's groups, rules and
-- history come over by themselves when TSM's data is there; without TSM, the starter list and the
-- items you already flipped. Either way the scans work at once.
function ns.firstRunSetup()
  local db = ns.db()
  if db.settings.starterDone then return end
  if ownGroups(db) or next(db.items) then db.settings.starterDone = ns.now(); return end
  if type(TradeSkillMasterDB) == "table" and not db.settings.importedTSM and ns.previewTSM and ns.commitTSM then
    local plan = ns.previewTSM()
    -- (1 January 2027) TSM installed but never set up for this account holds nothing: no import, and the starter list follows.
    local r, found = plan and plan.result or {}, 0
    for _, field in ipairs({ "groups", "items", "rules", "sales", "buys", "expired", "cancelled", "customPrices" }) do found = found + (tonumber(r[field]) or 0) end
    if found > 0 and ns.commitTSM(plan) then
      db.settings.starterDone = ns.now()
      ns.tell(L("Your TradeSkillMaster groups, rules and history are in GoldCandle. TSM can be disabled."))
      return
    end
  end
  db.settings.starterDone = ns.now()
  local flipped = ns.groupMyFlips(false)
  local listed = ns.addStarterGroups()
  ns.tell(string.format(L("GoldCandle is ready: %d items to flip in its starter groups, %d more you already flipped. Drop more items on a group in the Groups tab."), listed, flipped))
  if ns.refresh then ns.refresh() end
end
ns.on("PLAYER_LOGIN", function() ns.after(8, function() ns.firstRunSetup() end) end)

-- Switches shown in the settings page.
ns.SWITCHES = {
  { "lessons", "The buy scan follows your flip lessons", true },
  { "tooltip", "Prices and stock in item tooltips", true },
  { "stockReminder", "Dead stock line at login", true },
  { "mailReminder", "Line at login when mail runs out soon", true },
  { "minimap", "Minimap button", true },
  { "craftPane", "Craft queue beside the profession window", true },
  { "craftStats", "Craft profit and stats in the profession window", true },
  { "craftList", "Craft profit in its recipe list", true },
  { "autoJunk", "Sell junk by itself at merchants", false },
  { "mailAlts", "Alt list beside the mailbox", true },
  { "mailCard", "Summary card after Open all", true },
  { "mailAskGold", "Ask before Open all takes gold from someone you don't know", true },
  { "mailWaiting", "Line at login with gold waiting in mail", true },
  { "runCard", "Summary card after the daily run", true },
}
function ns.switchOn(key, default)
  local v = ns.db().settings[key]
  if v == nil then return default end
  return v ~= false
end
function ns.toggleSwitch(key, default)
  local s = ns.db().settings
  s[key] = not ns.switchOn(key, default)
  if key == "minimap" and ns.updateMinimapButton then ns.updateMinimapButton() end
  if (key == "craftStats" or key == "craftList") and ns.refreshProfessionStats then ns.refreshProfessionStats() end
  if ns.refresh then ns.refresh() end
end
