-- GoldCandle: a lean auction house helper for WoW Forever.
-- Core: saved data, money and item helpers, the event bus and the slash command.
local addonName, ns = ...
GoldCandle = ns
local L = ns.L

ns.VERSION = (C_AddOns and C_AddOns.GetAddOnMetadata and C_AddOns.GetAddOnMetadata(addonName or "GoldCandle", "Version")) or "0.3.0"
ns.CUT = 0.95 -- a faction house keeps 5% of a sale

local function secret(v) return issecretvalue and issecretvalue(v) end
ns.secret = secret

-- Saved data ----------------------------------------------------------------

-- Two rules cover everything Kevin posts: mats and trade goods (Flip) and gear and recipes (Gear).
-- Prices are the larger of a cost, market and vendor based price, like his TSM operations.
ns.DEFAULT_RULES = {
  Flip = {
    duration = 2, cap = 20, above = "max", repostGain = 10000,
    floorCost = 1.15, floorMarket = 0.85,
    normalCost = 1.35, normalMarket = 1.15, normalVendor = 1.25,
    maxCost = 2.00, maxMarket = 3.00, maxVendor = 2.00,
    buyMarket = 0.75, buyVendor = 0.95,
  },
  Gear = {
    duration = 3, cap = 2, above = "max", repostGain = 10000,
    floorCost = 1.25, floorMarket = 0.85,
    normalCost = 1.60, normalMarket = 1.20, normalVendor = 1.20,
    maxCost = 2.50, maxMarket = 3.00, maxVendor = 3.00,
    buyMarket = 0.75, buyVendor = 0.95,
  },
}
ns.RULE_FIELDS = { "duration", "cap", "above", "repostGain", "floorCost", "floorMarket", "normalCost", "normalMarket", "normalVendor", "maxCost", "maxMarket", "maxVendor", "buyMarket", "buyVendor" }

local function copy(t)
  local out = {}
  for k, v in pairs(t) do out[k] = type(v) == "table" and copy(v) or v end
  return out
end
ns.copy = copy

function ns.db()
  local db = GoldCandleDB
  if type(db) ~= "table" then db = {}; GoldCandleDB = db end
  db.version = 1
  db.realms = type(db.realms) == "table" and db.realms or {}
  db.chars = type(db.chars) == "table" and db.chars or {}
  db.groups = type(db.groups) == "table" and db.groups or {}
  db.items = type(db.items) == "table" and db.items or {}
  db.rules = type(db.rules) == "table" and db.rules or {}
  for name, rule in pairs(ns.DEFAULT_RULES) do
    if type(db.rules[name]) ~= "table" then db.rules[name] = copy(rule) end
  end
  for _, rule in pairs(db.rules) do
    for _, field in ipairs(ns.RULE_FIELDS) do
      if rule[field] == nil then rule[field] = ns.DEFAULT_RULES.Flip[field] end
    end
  end
  db.ledger = type(db.ledger) == "table" and db.ledger or {}
  for _, kind in ipairs({ "sales", "buys", "expired", "cancelled", "posts" }) do
    db.ledger[kind] = type(db.ledger[kind]) == "table" and db.ledger[kind] or {}
  end
  db.gold = type(db.gold) == "table" and db.gold or {}
  db.names = type(db.names) == "table" and db.names or {}
  db.settings = type(db.settings) == "table" and db.settings or {}
  return db
end

function ns.now() return (GetServerTime and GetServerTime()) or time() end

local function usable(v) return type(v) == "string" and v ~= "" and not secret(v) end
-- WoW Forever characters have a first and a last name ("Lebowski Holyroller"): UnitName gives the
-- last name second, and alts often share the first, so the key holds both, as TSM's does.
function ns.playerName()
  if not UnitName then return "Unknown" end
  local first, last = UnitName("player")
  if not usable(first) then return "Unknown" end
  if usable(last) then return first .. " " .. last end
  return first
end
-- Forever's realm label can come back blank: then the last one seen, else the realm the known
-- characters (imported from TSM) use.
function ns.realmName()
  local realm = GetRealmName and GetRealmName()
  if not usable(realm) and GetNormalizedRealmName then realm = GetNormalizedRealmName() end
  local db = GoldCandleDB
  local settings = type(db) == "table" and type(db.settings) == "table" and db.settings or nil
  if usable(realm) then
    if settings and settings.realm ~= realm then settings.realm = realm end
    return realm
  end
  if settings and usable(settings.realm) then return settings.realm end
  local count, top, best = {}, 0, nil
  for _, c in pairs(type(db) == "table" and type(db.chars) == "table" and db.chars or {}) do
    local r = type(c) == "table" and c.realm
    if usable(r) and r ~= "Unknown" then
      count[r] = (count[r] or 0) + 1
      if count[r] > top then top, best = count[r], r end
    end
  end
  return best or "Unknown"
end
function ns.faction()
  local faction = UnitFactionGroup and UnitFactionGroup("player")
  if secret(faction) or type(faction) ~= "string" then return "Neutral" end
  return faction
end
-- "Name - Realm" is how characters are keyed everywhere (TSM used the same shape, so imports line up).
function ns.charKey(name, realm) return (name or ns.playerName()) .. " - " .. (realm or ns.realmName()) end
-- Prices belong to one auction house: realm and faction.
function ns.houseKey() return ns.realmName() .. " - " .. ns.faction() end

function ns.house()
  local db = ns.db()
  local key = ns.houseKey()
  local house = db.realms[key]
  if type(house) ~= "table" then house = { prices = {} }; db.realms[key] = house end
  house.prices = type(house.prices) == "table" and house.prices or {}
  return house
end

function ns.char(key)
  local db = ns.db()
  key = key or ns.charKey()
  local c = db.chars[key]
  if type(c) ~= "table" then c = {}; db.chars[key] = c end
  for _, where in ipairs({ "bags", "bank", "mail", "auctions" }) do
    c[where] = type(c[where]) == "table" and c[where] or {}
  end
  return c
end

-- Items ---------------------------------------------------------------------

-- Every item is kept by its base id: "i:12345". Random suffixes and bonus ids are dropped so a
-- group, a price and the resale ledger all talk about the same thing.
function ns.itemID(value)
  if type(value) == "number" then return value end
  if type(value) ~= "string" or secret(value) then return nil end
  local id = value:match("item:(%d+)") or value:match("^i:(%d+)") or value:match("^(%d+)$")
  return id and tonumber(id) or nil
end
function ns.itemKey(value)
  local id = ns.itemID(value)
  return id and ("i:" .. id) or nil
end

function ns.itemInfo(id)
  if not id then return nil end
  local name, link, quality, _, _, _, _, stack, _, icon, sell
  if C_Item and C_Item.GetItemInfo then
    name, link, quality, _, _, _, _, stack, _, icon, sell = C_Item.GetItemInfo(id)
  elseif GetItemInfo then
    name, link, quality, _, _, _, _, stack, _, icon, sell = GetItemInfo(id)
  end
  if not name and C_Item and C_Item.RequestLoadItemDataByID then pcall(C_Item.RequestLoadItemDataByID, id) end
  if name then ns.db().names[name] = id end
  return name, link, quality, stack, icon, sell
end

function ns.itemName(id)
  local name = ns.itemInfo(id)
  return name or ("item " .. tostring(id))
end

-- What a merchant pays for one, in copper (0 when it cannot be sold).
function ns.vendorSell(id)
  local db = ns.db()
  local _, _, _, _, _, sell = ns.itemInfo(id)
  if type(sell) == "number" then
    db.vendor = db.vendor or {}
    db.vendor[id] = sell > 0 and sell or nil
    return sell
  end
  return (db.vendor and db.vendor[id]) or 0
end

-- A sale mail names the item but not its id; names seen in bags, auctions and tooltips are remembered.
function ns.idFromName(name)
  if type(name) ~= "string" or name == "" then return nil end
  local known = ns.db().names[name]
  if known then return known end
  if C_Item and C_Item.GetItemInfoInstant then
    local ok, id = pcall(C_Item.GetItemInfoInstant, name)
    if ok and type(id) == "number" then ns.db().names[name] = id; return id end
  end
  return nil
end

-- Money ---------------------------------------------------------------------

local GOLD, SILVER, COPPER = "|cffffd100", "|cffc7c7cf", "|cffeda55f"
function ns.money(copper, plain)
  if type(copper) ~= "number" then return "-" end
  local negative = copper < 0
  copper = math.floor(math.abs(copper) + 0.5)
  local g, s, c = math.floor(copper / 10000), math.floor(copper / 100) % 100, copper % 100
  local parts = {}
  if plain then
    if g > 0 then parts[#parts + 1] = g .. "g" end
    if s > 0 or (g > 0 and c > 0) then parts[#parts + 1] = s .. "s" end
    if c > 0 or #parts == 0 then parts[#parts + 1] = c .. "c" end
  else
    if g > 0 then parts[#parts + 1] = ns.thousands(g) .. GOLD .. "g|r" end
    if s > 0 or (g > 0 and c > 0) then parts[#parts + 1] = s .. SILVER .. "s|r" end
    if (c > 0 and g < 100) or #parts == 0 then parts[#parts + 1] = c .. COPPER .. "c|r" end
  end
  return (negative and "-" or "") .. table.concat(parts, " ")
end

function ns.thousands(n)
  local s = tostring(math.floor(n))
  local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
  return (out:gsub("^,", ""))
end

-- Parses "1g 20s", "1g", "45s 3c", "12000" (copper) into copper.
function ns.parseMoney(text)
  if type(text) ~= "string" then return nil end
  text = text:lower():gsub("%s+", "")
  if text:match("^%d+$") then return tonumber(text) end
  local total, found = 0, false
  for amount, unit in text:gmatch("(%d+%.?%d*)([gsc])") do
    found = true
    local n = tonumber(amount)
    total = total + (unit == "g" and n * 10000 or unit == "s" and n * 100 or n)
  end
  return found and math.floor(total + 0.5) or nil
end

function ns.ago(seconds)
  if type(seconds) ~= "number" then return L("never") end
  local d = ns.now() - seconds
  if d < 90 then return L("just now") end
  if d < 5400 then return string.format(L("%d min ago"), math.floor(d / 60 + 0.5)) end
  if d < 129600 then return string.format(L("%d h ago"), math.floor(d / 3600 + 0.5)) end
  return string.format(L("%d days ago"), math.floor(d / 86400 + 0.5))
end

-- Chat ----------------------------------------------------------------------

function ns.tell(text)
  if DEFAULT_CHAT_FRAME then DEFAULT_CHAT_FRAME:AddMessage("|cffd4b038GoldCandle:|r " .. tostring(text)) end
end

-- Events --------------------------------------------------------------------

local handlers = {}
local frame = CreateFrame("Frame")
ns.eventFrame = frame
function ns.on(event, fn)
  if not handlers[event] then
    handlers[event] = {}
    -- An event this client does not know must not stop the addon from loading.
    pcall(frame.RegisterEvent, frame, event)
  end
  table.insert(handlers[event], fn)
end
function ns.fire(event, ...)
  for _, fn in ipairs(handlers[event] or {}) do
    local ok, err = pcall(fn, ...)
    if not ok then ns.debug(event, err) end
  end
end
frame:SetScript("OnEvent", function(_, event, ...) ns.fire(event, ...) end)

-- A small timer list driven by one OnUpdate (C_Timer is not needed and the tests can drive it).
local timers = {}
function ns.after(delay, fn) timers[#timers + 1] = { at = (GetTime and GetTime() or 0) + delay, fn = fn } end
local ticker = CreateFrame("Frame")
ns.tickFrame = ticker
ticker:SetScript("OnUpdate", function(_, elapsed)
  local nowT = GetTime and GetTime() or 0
  if #timers > 0 then
    local due = {}
    for i = #timers, 1, -1 do
      if timers[i].at <= nowT then due[#due + 1] = table.remove(timers, i) end
    end
    for i = #due, 1, -1 do
      local ok, err = pcall(due[i].fn)
      if not ok then ns.debug("timer", err) end
    end
  end
  if ns.onTick then ns.onTick(elapsed) end
end)
-- Tests run timers without waiting.
function ns.runTimers()
  local due = timers
  timers = {}
  for _, t in ipairs(due) do pcall(t.fn) end
end

ns.debugLog = {}
function ns.debug(...)
  local parts = {}
  for i = 1, select("#", ...) do parts[#parts + 1] = tostring((select(i, ...))) end
  table.insert(ns.debugLog, table.concat(parts, " "))
  if #ns.debugLog > 50 then table.remove(ns.debugLog, 1) end
end

function ns.inCombat() return InCombatLockdown and InCombatLockdown() end

-- Slash command -------------------------------------------------------------

local function help()
  ns.tell(L("/gc opens the window. /gc import copies your TradeSkillMaster groups, rules and history (TSM must be enabled)."))
  ns.tell(L("/gc rule <Flip|Gear> <field> <value> changes a rule, /gc rules lists them, /gc group <name> makes a group, /gc tooltip turns the tooltip lines on or off."))
  ns.tell(L("/gc stock shows what sits on your characters, /gc ledger your sales and profit, /gc lessons turns the buy scan's lessons on or off."))
  ns.tell(L("/gc settings changes rules and switches, /gc price <item> floor|max|buy <amount> sets one item's own price, /gc autogroup groups everything you flipped."))
end

function ns.setRule(name, field, value)
  local db = ns.db()
  local rule = db.rules[name]
  if not rule then return false, L("No rule with that name.") end
  local known = false
  for _, f in ipairs(ns.RULE_FIELDS) do if f == field then known = true end end
  if not known then return false, L("Unknown field.") end
  if field == "above" then
    if value ~= "max" and value ~= "normal" then return false, L("Use max or normal.") end
    rule.above = value
  elseif field == "repostGain" then
    local copper = ns.parseMoney(value)
    if not copper then return false, L("Use an amount such as 1g or 50s.") end
    rule.repostGain = copper
  elseif field == "duration" then
    local hours = { ["2"] = 1, ["8"] = 2, ["24"] = 3, ["2h"] = 1, ["8h"] = 2, ["24h"] = 3 }
    if not hours[value] then return false, L("Use 2, 8 or 24 hours.") end
    rule.duration = hours[value]
  elseif field == "cap" then
    local n = tonumber(value)
    if not n or n < 1 or n > 10000 then return false, L("Use a number from 1.") end
    rule.cap = math.floor(n)
  else
    local n = tonumber((tostring(value):gsub("%%", "")))
    if not n or n < 0 then return false, L("Use a percentage such as 85.") end
    rule[field] = n > 10 and n / 100 or n
  end
  return true
end

ns.DURATION_HOURS = { 2, 8, 24 }
function ns.describeRule(name)
  local rule = ns.db().rules[name]
  if not rule then return name end
  local pct = function(v) return math.floor(v * 100 + 0.5) .. "%" end
  return string.format(L("%s: %d h, up to %d. Floor: %s of market or cost +%s. Usual: %s of market. Highest: %s of market. Buy under %s of market."),
    name, ns.DURATION_HOURS[rule.duration] or 24, rule.cap, pct(rule.floorMarket), pct(rule.floorCost - 1),
    pct(rule.normalMarket), pct(rule.maxMarket), pct(rule.buyMarket))
end

SLASH_GOLDCANDLE1 = "/goldcandle"
SLASH_GOLDCANDLE2 = "/gc"
-- The names it had as Guilded Market keep working.
SLASH_GOLDCANDLE3 = "/gmarket"
SLASH_GOLDCANDLE4 = "/gmk"
SlashCmdList.GOLDCANDLE = function(input)
  local args = {}
  for word in tostring(input or ""):gmatch("%S+") do args[#args + 1] = word end
  local cmd = (args[1] or ""):lower()
  if cmd == "" or cmd == "show" then
    if ns.toggleWindow then ns.toggleWindow() end
  elseif cmd == "stock" then
    if ns.openView then ns.openView("stock") end
  elseif cmd == "ledger" then
    if ns.openView then ns.openView("ledger") end
  elseif cmd == "lessons" then
    local db = ns.db()
    db.settings.lessons = db.settings.lessons == false
    ns.tell(db.settings.lessons and L("The buy scan follows your flip lessons.") or L("The buy scan ignores your flip lessons."))
  elseif cmd == "price" then
    local ok, text = ns.priceCommand(tostring(input or ""):gsub("^%s*%S+%s*", ""))
    ns.tell(text)
    if ns.refresh then ns.refresh() end
  elseif cmd == "settings" or cmd == "options" then
    if ns.openView then ns.openView("settings") end
  elseif cmd == "autogroup" then
    ns.tell(string.format(L("%d items you flipped were added to your groups."), ns.groupMyFlips(true)))
    if ns.refresh then ns.refresh() end
  elseif cmd == "import" then
    if ns.importTSM then ns.importTSM(args[2]) end
  elseif cmd == "rule" and args[2] and args[3] and args[4] then
    local name = args[2]:sub(1, 1):upper() .. args[2]:sub(2):lower()
    for existing in pairs(ns.db().rules) do if existing:lower() == args[2]:lower() then name = existing end end
    local ok, err = ns.setRule(name, args[3], args[4])
    ns.tell(ok and ns.describeRule(name) or err)
    if ns.refresh then ns.refresh() end
  elseif cmd == "group" and args[2] then
    local path = ns.newGroup and ns.newGroup(table.concat(args, " ", 2))
    if path then ns.tell(string.format(L("Group %s is ready: open Groups and drop items on it."), path)) end
    if ns.refresh then ns.refresh() end
  elseif cmd == "tooltip" then
    local db = ns.db()
    db.settings.tooltip = db.settings.tooltip == false
    ns.tell(db.settings.tooltip and L("Tooltip lines on.") or L("Tooltip lines off."))
  elseif cmd == "rules" then
    local names = {}
    for name in pairs(ns.db().rules) do names[#names + 1] = name end
    table.sort(names)
    for _, name in ipairs(names) do ns.tell(ns.describeRule(name)) end
  elseif cmd == "debug" then
    if #ns.debugLog == 0 then ns.tell(L("No errors recorded.")) end
    for _, line in ipairs(ns.debugLog) do ns.tell(line) end
  else
    help()
  end
end

-- Data saved before the realm was known (" - Unknown") moves to the real realm.
function ns.fixUnknownRealm()
  local db = ns.db()
  local realm = ns.realmName()
  if realm == "Unknown" then return end
  for _, list in ipairs({ db.chars, db.gold }) do
    for key in pairs(list) do
      if type(key) == "string" and key:sub(-10) == " - Unknown" then list[key] = nil end
    end
  end
  for key, house in pairs(db.realms) do
    local faction = type(key) == "string" and key:match("^Unknown %- (.+)$")
    if faction then
      local real = realm .. " - " .. faction
      if type(db.realms[real]) ~= "table" then db.realms[real] = house end
      db.realms[key] = nil
    end
  end
end

-- GoldCandle was called Guilded Market before 0.2.0. WoW keeps an addon's saved data in a file named
-- after its folder, so the old data is in GuildedMarket.lua: the small GuildedMarket addon shipped beside
-- GoldCandle loads it (first, see OptionalDeps), and GoldCandle takes it over once. Data GoldCandle
-- already has is never replaced; the old file then keeps only a note that the data moved.
local function hasData(db)
  if type(db) ~= "table" then return false end
  local function filled(t) return type(t) == "table" and next(t) ~= nil end
  local ledger = type(db.ledger) == "table" and db.ledger or {}
  return filled(db.items) or filled(db.chars) or filled(db.groups) or filled(ledger.sales) or filled(ledger.buys)
end
function ns.adoptOldData()
  local old = GuildedMarketDB
  if type(old) ~= "table" or old.movedTo or not hasData(old) then return false end
  if hasData(GoldCandleDB) then return false end
  GoldCandleDB = old
  GuildedMarketDB = { movedTo = "GoldCandle", at = ns.now() }
  local db = ns.db()
  db.settings.movedFrom = "GuildedMarket"
  ns.after(5, function() ns.tell(L("Guilded Market is now GoldCandle: your groups, rules, prices and ledger came along. /gc opens it.")) end)
  return true
end
ns.on("ADDON_LOADED", function(name) if name == addonName then ns.adoptOldData() end end)

ns.on("PLAYER_LOGIN", function()
  ns.adoptOldData()
  ns.db()
  ns.fixUnknownRealm()
  local c = ns.char()
  c.name, c.realm, c.faction = ns.playerName(), ns.realmName(), ns.faction()
  local _, class = UnitClass("player")
  if not secret(class) then c.class = class end
  c.seen = ns.now()
end)
