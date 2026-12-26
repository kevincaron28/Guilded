-- GoldCandle: a lean auction house helper for WoW Forever.
-- Core: saved data, money and item helpers, the event bus and the slash command.
local addonName, ns = ...
GoldCandle = ns
local L = ns.L

ns.VERSION = (C_AddOns and C_AddOns.GetAddOnMetadata and C_AddOns.GetAddOnMetadata(addonName or "GoldCandle", "Version")) or "0.8.0"
ns.CUT = 0.95 -- a faction house keeps 5% of a sale

local function secret(v) return issecretvalue and issecretvalue(v) end
ns.secret = secret

-- Saved data ----------------------------------------------------------------

-- Two rules cover everything Kevin posts: mats and trade goods (Flip) and gear and recipes (Gear).
-- Prices are the larger of a cost, market and vendor based price, like his TSM operations.
-- The default rules: the owner's TSM flipping setup, tuned on WoW Forever's region data (11 December
-- 2026). Floor = max(115% cost / 0.95, 85% safe market, vendor floor); usual = max(135% cost / 0.95,
-- 115% market, 125% vendor floor); highest = 300% market, posted there when everyone asks more;
-- never undercut (the newest listing sells first at equal price); repost when it gains max(5s, 5% of
-- the safe market). Buy under 75% of the safe market (60% for gear) or 95% of the merchant price, only
-- items that really sell (TSM's region sale rate and sold per day, when TSM is loaded).
ns.DEFAULT_RULES = {
  Flip = {
    duration = 2, cap = 20, above = "max", repostGain = 500, repostMarket = 0.05,
    floorCost = 1.15, floorMarket = 0.85,
    normalCost = 1.35, normalMarket = 1.15, normalVendor = 1.25,
    maxCost = 2.00, maxMarket = 3.00, maxVendor = 2.00,
    buyMarket = 0.75, buyVendor = 0.95, buyRate = 0.30, buyPerDay = 25,
  },
  Gear = {
    duration = 3, cap = 2, above = "max", repostGain = 500, repostMarket = 0.05,
    floorCost = 1.25, floorMarket = 0.85,
    normalCost = 1.60, normalMarket = 1.20, normalVendor = 1.20,
    maxCost = 2.50, maxMarket = 3.00, maxVendor = 3.00,
    buyMarket = 0.60, buyVendor = 0.95, buyRate = 0.20, buyPerDay = 1,
  },
}
ns.RULE_FIELDS = { "duration", "cap", "above", "repostGain", "repostMarket", "floorCost", "floorMarket", "normalCost", "normalMarket", "normalVendor", "maxCost", "maxMarket", "maxVendor", "buyMarket", "buyVendor", "buyRate", "buyPerDay" }

local function copy(t)
  local out = {}
  for k, v in pairs(t) do out[k] = type(v) == "table" and copy(v) or v end
  return out
end
ns.copy = copy

local MAX_COPPER = 1000000000000
local function between(v, lo, hi)
  return not secret(v) and type(v) == "number" and v >= lo and v <= hi
end
local function validRuleField(field, value)
  if field == "above" then return value == "max" or value == "normal" end
  if field == "duration" then return between(value, 1, 3) and value % 1 == 0 end
  if field == "cap" then return between(value, 1, 10000) and value % 1 == 0 end
  if field == "buyPerDay" then return between(value, 0, 100000) end
  if field == "repostGain" then return between(value, 0, MAX_COPPER) and value % 1 == 0 end
  return between(value, 0, 10)
end

local normalized, fallback
function ns.db()
  local db = GoldCandleDB
  if type(db) == "table" and db == normalized then return db end
  local function quarantine(key, value)
    if type(db.recovery) ~= "table" then db.recovery = {} end
    db.recovery[key] = value
  end
  if type(db) ~= "table" then
    local old = db
    db = {}
    GoldCandleDB = db
    if old ~= nil then quarantine("database", old) end
  elseif db.version ~= nil and db.version ~= 1 and db.version ~= 2 then
    -- Work from a session-only store rather than rewriting a newer SavedVariables schema.
    fallback = fallback or {}
    if normalized == fallback then return fallback end
    db = fallback
  end
  db.version = 2
  for _, key in ipairs({"realms", "chars", "groups", "items", "rules", "ledger", "gold", "names", "settings"}) do
    if type(db[key]) ~= "table" then
      if db[key] ~= nil then quarantine(key, db[key]) end
      db[key] = {}
    end
  end
  local invalidRules = {}
  for name, rule in pairs(db.rules) do
    if type(name) ~= "string" or type(rule) ~= "table" then
      invalidRules[name] = rule
      db.rules[name] = nil
    else
      local defaults = ns.DEFAULT_RULES[name] or ns.DEFAULT_RULES.Flip
      for _, field in ipairs(ns.RULE_FIELDS) do
        if not validRuleField(field, rule[field]) then
          if rule[field] ~= nil then
            invalidRules[name] = invalidRules[name] or {}
            invalidRules[name][field] = rule[field]
          end
          rule[field] = defaults[field]
        end
      end
    end
  end
  if next(invalidRules) then quarantine("rules.rows", invalidRules) end
  if ns.cleanRuleFormulas then ns.cleanRuleFormulas(db) end
  for name, rule in pairs(ns.DEFAULT_RULES) do
    if not db.rules[name] then db.rules[name] = copy(rule) end
  end
  -- 0.4.1: rules saved with the old defaults move to the tuned ones (repost at 5s or 5% of market,
  -- gear bought under 60% of market). Values someone changed stay.
  if (tonumber(db.settings.rulesVersion) or 1) < 2 then
    for name, rule in pairs(db.rules) do
      if rule.repostGain == 10000 then rule.repostGain = 500 end
      if name == "Gear" and rule.buyMarket == 0.75 then rule.buyMarket = 0.60 end
      if name == "Gear" and rule.buyRate == ns.DEFAULT_RULES.Flip.buyRate then rule.buyRate, rule.buyPerDay = 0.20, 1 end
    end
    db.settings.rulesVersion = 2
  end
  for _, kind in ipairs({"sales", "buys", "expired", "cancelled", "posts"}) do
    if type(db.ledger[kind]) ~= "table" then
      if db.ledger[kind] ~= nil then quarantine("ledger." .. kind, db.ledger[kind]) end
      db.ledger[kind] = {}
    end
  end
  if type(db.settings.realmByCharacter) ~= "table" then db.settings.realmByCharacter = {} end
  if type(db.settings.factionByCharacter) ~= "table" then db.settings.factionByCharacter = {} end
  normalized = db
  return db
end
function ns.unsupportedSchema()
  return ns.db() == fallback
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
-- (0.6.2) The name as the mail box takes it. WoW names a Forever character's folder with a dash for the space
-- (WTF\Account\<account>\<realm>\Lebowski-Holyroller) and the Guilded companion passes those folder names on, but
-- the To box wants "Lebowski Holyroller". Every dash becomes a space (Forever names hold no dash and no realm).
function ns.mailName(name)
  if type(name) ~= "string" then return name end
  return (name:gsub("%-", " "):gsub("%s+", " "):match("^%s*(.-)%s*$"))
end
-- A blank Forever realm may be resolved from a previously verified mapping for this GUID.
local function playerGUID()
  local guid = UnitGUID and UnitGUID("player")
  return usable(guid) and guid or nil
end
-- (0.8.0) A Forever character's last name, from its full name ("Lebowski Holyroller" -> "Holyroller"); nil elsewhere.
local function lastName(name) return type(name) == "string" and name:match("^%S+%s+(%S.-)%s*$") or nil end
local function sameRealm(a, b)
  return type(a) == "string" and type(b) == "string" and a:lower():gsub("%s", "") == b:lower():gsub("%s", "")
end
local function clientRealm()
  local realm = GetRealmName and GetRealmName()
  if not usable(realm) and GetNormalizedRealmName then realm = GetNormalizedRealmName() end
  if not usable(realm) and UnitFullName then
    -- WoW Forever answers with the character's last name here, not a realm (seen in game, 26 December 2026): taken as
    -- one, every character had an auction house of its own, and none saw the others' stock, mail or prices.
    local _, fullRealm = UnitFullName("player")
    if usable(fullRealm) and not sameRealm(fullRealm, lastName(ns.playerName())) then realm = fullRealm end
  end
  return usable(realm) and realm ~= "Unknown" and realm or nil
end
-- The realm names that are only a character's last name, among everything saved.
local function nameRealms(db)
  local out = {}
  for key, c in pairs(type(db.chars) == "table" and db.chars or {}) do
    local name, realm = tostring(key):match("^(.-) %- (.+)$")
    if sameRealm(realm, lastName(name)) then out[realm] = true end
    if type(c) == "table" and sameRealm(c.realm, lastName(name)) then out[c.realm] = true end
  end
  return out
end
local function legacyRealm()
  local db = GoldCandleDB
  if type(db) ~= "table" then return nil end
  local settings = type(db.settings) == "table" and db.settings or {}
  local wrong = nameRealms(db)
  if usable(settings.realm) and settings.realm ~= "Unknown" and not wrong[settings.realm] then return settings.realm end
  local only
  for _, c in pairs(type(db.chars) == "table" and db.chars or {}) do
    local r = type(c) == "table" and c.realm
    if usable(r) and r ~= "Unknown" and not wrong[r] then
      if only and only ~= r then return nil end
      only = r
    end
  end
  return only
end
function ns.realmName()
  local realm, guid = clientRealm(), playerGUID()
  local saved = ns.db().settings.realmByCharacter
  local last = lastName(ns.playerName())
  if guid and last and sameRealm(saved[guid], last) then saved[guid] = nil end
  if realm and guid then saved[guid] = realm end
  if not realm and guid and usable(saved[guid]) then realm = saved[guid] end
  if not realm then
    -- WoW Forever often names no realm. Data saved before 0.3 used the realm last named
    -- (settings.realm) or the one TSM keyed every character with; keep using it so this
    -- character's ledger and prices stay where they are. /gc realm changes it.
    -- With none of those, a Forever character (it has a last name) is on "Forever", so all of yours share one house.
    realm = legacyRealm() or (last and "Forever")
    if realm and guid then saved[guid] = realm end
  end
  return realm or "Unknown"
end
function ns.realmVerified()
  return ns.realmName() ~= "Unknown"
end
function ns.assignRealm(realm)
  local guid = playerGUID()
  if clientRealm() or not guid or not usable(realm) or #realm > 80 or realm:find("[%c|]") or realm == "Unknown" then
    return false
  end
  ns.db().settings.realmByCharacter[guid] = realm
  ns.fixUnknownRealm()
  local character = ns.char()
  character.guid, character.name, character.realm, character.faction = guid, ns.playerName(), realm, ns.faction()
  return true
end
-- (0.5.1) The Forever API reference (wowaddons.gg docs, Lua API pitfalls, 16 December 2026) warns that the faction is not
-- known yet at a cold login. Read then (or hidden), it made this character's auction house "Realm - Neutral" for that
-- moment, so prices could land in the wrong house. The last Alliance or Horde answer is kept per character and used
-- while the game gives none.
function ns.faction()
  local faction = UnitFactionGroup and UnitFactionGroup("player")
  local guid = playerGUID()
  local saved = ns.db().settings.factionByCharacter
  if not secret(faction) and (faction == "Alliance" or faction == "Horde") then
    if guid then saved[guid] = faction end
    return faction
  end
  if guid and (saved[guid] == "Alliance" or saved[guid] == "Horde") then return saved[guid] end
  if not secret(faction) and type(faction) == "string" and faction ~= "" then return faction end
  return "Neutral"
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
  if secret(value) then return nil end
  if type(value) == "number" then return between(value, 1, 100000000) and value % 1 == 0 and value or nil end
  if type(value) ~= "string" then return nil end
  local id = value:match("item:(%d+)") or value:match("^i:(%d+)") or value:match("^(%d+)$")
  return id and tonumber(id) or nil
end
-- One merchant row: name, price (copper), units per purchase, units left (-1 = unlimited). The
-- game moved this to C_MerchantFrame.GetItemInfo (a table); the old global is the fallback.
function ns.merchantItem(index)
  if C_MerchantFrame and C_MerchantFrame.GetItemInfo then
    local ok, info = pcall(C_MerchantFrame.GetItemInfo, index)
    if ok and type(info) == "table" then return info.name, info.price, info.stackCount, info.numAvailable end
  end
  if GetMerchantItemInfo then
    local name, _, price, quantity, available = GetMerchantItemInfo(index)
    return name, price, quantity, available
  end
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
  if secret(name) then name = nil end
  if secret(link) then link = nil end
  if secret(quality) then quality = nil end
  if secret(stack) then stack = nil end
  if secret(icon) then icon = nil end
  if secret(sell) then sell = nil end
  if not name and C_Item and C_Item.RequestLoadItemDataByID then pcall(C_Item.RequestLoadItemDataByID, id) end
  if type(name) == "string" then ns.db().names[name] = id end
  return name, link, quality, stack, icon, sell
end

function ns.itemName(id)
  local name = ns.itemInfo(id)
  return name or ("item " .. tostring(id))
end

-- True when an item binds as soon as it is made or picked up, so it can never be auctioned.
function ns.bindsOnPickup(id)
  local read = C_Item and C_Item.GetItemInfo or GetItemInfo
  if not id or not read then return false end
  local bind = select(14, read(id))
  return not secret(bind) and bind == 1
end

-- What a merchant pays for one, in copper (0 when it cannot be sold).
function ns.vendorSell(id)
  local db = ns.db()
  local _, _, _, _, _, sell = ns.itemInfo(id)
  if between(sell, 0, MAX_COPPER) and id ~= nil then
    if type(db.vendor) ~= "table" then db.vendor = {} end
    db.vendor[id] = sell
    return sell, true
  end
  local cached = type(db.vendor) == "table" and db.vendor[id]
  if between(cached, 0, MAX_COPPER) then return cached, true end
  return 0, false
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
-- Streamer mode (SM7): GoldCandle follows the Guilded addon's switch (/guilded streamer, read through GuildedAPI, or
-- GuildedDB from an older Guilded). While it hides gold amounts, your own gold (totals, per character, the gold goal,
-- mail gold) and your profit lines show *** instead. Auction prices stay: they belong to the house, not to you. Nothing
-- saved changes.
ns.STREAMER_MASK = "***"
function ns.streamerHidesGold()
  local api = GuildedAPI
  if type(api) == "table" then
    local ok, on = pcall(function() return api.IsStreamerMode and api.IsStreamerMode("gold") end)
    if ok and on ~= nil then return on == true end
  end
  local db = GuildedDB
  local s = type(db) == "table" and type(db.settings) == "table" and db.settings or nil
  if not s or s.streamerMode ~= true then return false end
  return not (type(s.streamerHide) == "table" and s.streamerHide.gold == false)
end
-- Your own gold: masked while streamer mode hides gold.
function ns.ownMoney(copper, plain)
  if ns.streamerHidesGold() then return ns.STREAMER_MASK end
  return ns.money(copper, plain)
end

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
  text = text:lower():match("^%s*(.-)%s*$")
  -- "10,000g" is ten thousand gold, as GoldCandle writes it; "1,5g" and "0,500g" are decimals.
  text = text:gsub("%f[%d][1-9]%d?%d?,[%d,]+", function(n)
    if n:gsub(",%d%d%d", ""):match("^%d+$") then return (n:gsub(",", "")) end
  end)
  if text:match("^%d+$") then
    local amount = tonumber(text)
    return between(amount, 0, MAX_COPPER) and amount or nil
  end
  local total, units = 0, {}
  while text ~= "" do
    local amount, unit, rest = text:match("^(%d+[.,]?%d*)%s*([gsc])%s*(.*)$")
    if not amount or units[unit] or amount:match("[.,]$") then return nil end
    units[unit] = true
    local n = tonumber((amount:gsub(",", ".")))
    total = total + n * (unit == "g" and 10000 or unit == "s" and 100 or 1)
    text = rest
  end
  if next(units) and between(total, 0, MAX_COPPER) then return math.floor(total + 0.5) end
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
  ns.tell(L("/gc formula sets TSM-style price formulas on a rule, /gc customprice names your own prices."))
  ns.tell(L("/gc list: your shopping lists; /gc list <name> add <item> <max price> [quantity], /gc list <name> runs it; /gc snipe watches new listings under your buy prices."))
  ns.tell(L("/gc paste: paste a shopping list copied from the GoldCandle app; Craft > Shopping shows and runs your lists."))
  ns.tell(L("/candle post, /candle cancel, /candle buy, /candle run and /candle next do the next click (for macros: /candle is GoldCandle's own name, never a chat channel); /gc restock at the bank takes what your groups post."))
  ns.tell(L("/gc mail shows every mailbox, /gc auctions every auction, /gc banker <name> and /gc mailto <group> <name||keep||off> choose where items are mailed, /gc goal <gold> sets a gold goal, /gc minimap and /gc sound."))
  ns.tell(L("/gc craft shows what your crafts earn (profit, queue, shopping, level, disenchant), /gc queue the craft queue, /gc favor Merchant's Favor: the cheapest crates and the fastest way up the merchant reputation."))
  ns.tell(L("Hold Alt over an item for its 7-day price chart and typical day; /gc chart alt|shift|ctrl|off changes the key."))
  ns.tell(L("/gc market shows the GoldCandle app prices the Guilded companion fills in; /gc market pvp||normal||rp||rppvp [us||eu||kr||tw] picks your house, /gc market off||on."))
  ns.tell(L("/gc market guild off||on shares your scans with your guildmates through Guilded, /gc lone off||on leaves a lone listing far under the rest out of the lowest price."))
end

-- /gc market: the GoldCandle app prices the Guilded companion writes (AddOns\GoldCandleData, Prices.lua). The house the
-- companion downloads is saved here (settings.marketHouse) and read by the companion from this saved file after a /reload
-- or logout, because WoW Forever no longer tells addons the ruleset.
local MARKET_RULESETS = { pvp = "PvP", normal = "Normal", pve = "Normal", rp = "RP", rppvp = "RP-PvP" }
local MARKET_REGIONS = { us = "US", eu = "EU", kr = "KR", tw = "TW" }
function ns.marketCommand(args)
  local db = ns.db()
  local word = (args[2] or ""):lower()
  if word == "guild" then
    local switch = (args[3] or ""):lower()
    if switch == "off" or switch == "on" then db.settings.guildPrices = switch == "on" end
    ns.tell(db.settings.guildPrices ~= false and L("Guild prices are on: the Guilded companion shares your fresh scans with your guildmates and fills in theirs. /gc market guild off stops both.")
      or L("Guild prices are off: your scans are not shared and your guildmates' are not used. /gc market guild on turns them back on."))
    if ns.refresh then ns.refresh() end
    return
  end
  if word == "off" or word == "on" then
    db.settings.companionPrices = word == "on"
    ns.tell(word == "on" and L("GoldCandle app prices are used again for items this house has no fresh scan of.") or L("GoldCandle app prices are off: only your own scans, Auctionator and TSM are used."))
    if ns.refresh then ns.refresh() end
    return
  end
  local ruleset, region
  for i = 2, #args do
    local w = args[i]:lower():gsub("[^a-z]", "")
    if MARKET_RULESETS[w] then ruleset = w == "pve" and "normal" or w end
    if MARKET_REGIONS[w] then region = w end
  end
  if ruleset or region then
    local data = GoldCandleMarketData
    local current = ns.parseMarketHouse(db.settings.marketHouse)
    region = region or current.region or (type(data) == "table" and MARKET_REGIONS[data.region] and data.region) or "us"
    ruleset = ruleset or current.ruleset or "pvp"
    if (region == "kr" or region == "tw") and (ruleset == "rp" or ruleset == "rppvp") then ruleset = "pvp" end
    db.settings.marketHouse = region .. " " .. ruleset
    ns.tell(string.format(L("Saved: %s %s. The Guilded companion switches after your next /reload or logout; /reload again a few minutes later to load the prices."), MARKET_REGIONS[region], MARKET_RULESETS[ruleset]))
    return
  end
  local house, data = ns.companionHouse()
  if db.settings.companionPrices == false then
    ns.tell(L("GoldCandle app prices are off. /gc market on turns them back on."))
  elseif not house then
    ns.tell(L("No GoldCandle app prices for this character's auction house yet. Keep the Guilded companion app open on this PC: it fills them in about every 30 minutes, then /reload."))
  else
    local count = 0
    for _ in pairs(house.items) do count = count + 1 end
    ns.tell(string.format(L("GoldCandle app prices: %s %s, %s, %d items, from %s."), MARKET_REGIONS[data.region] or tostring(data.region),
      MARKET_RULESETS[data.ruleset] or tostring(data.ruleset), L(ns.faction()), count, ns.ago(house.t)))
    if data.guessed then ns.tell(L("The companion guessed your house. If it is wrong: /gc market pvp||normal||rp||rppvp [us||eu||kr||tw].")) end
  end
  -- Guild prices (GP8): how many items your guildmates' scans fill in, and the newest of them.
  local guild = db.settings.companionPrices ~= false and db.settings.guildPrices ~= false and ns.guildHouse()
  if guild then
    local count, newest = 0, nil
    for _, row in pairs(guild.items) do
      count = count + 1
      if type(row) == "table" and type(row[4]) == "number" and (not newest or row[4] > newest) then newest = row[4] end
    end
    if count > 0 then ns.tell(string.format(L("Guild prices: %d items from your guildmates' scans, the newest from %s."), count, ns.ago(newest))) end
  elseif db.settings.guildPrices == false then
    ns.tell(L("Guild prices are off. /gc market guild on turns them back on."))
  end
end
function ns.parseMarketHouse(text)
  local out = {}
  for w in tostring(text or ""):lower():gmatch("%a+") do
    if MARKET_RULESETS[w] then out.ruleset = w == "pve" and "normal" or w end
    if MARKET_REGIONS[w] then out.region = w end
  end
  return out
end

function ns.parseRuleValue(field, value)
  local known = false
  for _, f in ipairs(ns.RULE_FIELDS) do if f == field then known = true; break end end
  if not known then return nil, L("Unknown field.") end
  value = tostring(value):lower():match("^%s*(.-)%s*$")
  local parsed, message
  if field == "above" then
    parsed, message = value, L("Use max or normal.")
  elseif field == "repostGain" then
    parsed, message = ns.parseMoney(value), L("Use an amount such as 1g or 50s.")
  elseif field == "duration" then
    local hours = {["2"] = 1, ["8"] = 2, ["24"] = 3, ["2h"] = 1, ["8h"] = 2, ["24h"] = 3}
    parsed, message = hours[value], L("Use 2, 8 or 24 hours.")
  elseif field == "cap" or field == "buyPerDay" then
    parsed, message = tonumber(value), L("Use a number from 1.")
  else
    local amount, percent = value:match("^(%d+[.,]?%d*)%s*(%%?)$")
    local n = amount and tonumber((amount:gsub(",", ".")))
    if n then parsed = (percent == "%" or n > 10) and n / 100 or n end
    message = L("Use a percentage such as 85%.")
  end
  if not validRuleField(field, parsed) then return nil, message end
  return parsed
end

function ns.setRule(name, field, value)
  if ns.unsupportedSchema() then return false, L("Saved data uses a newer GoldCandle version.") end
  local rule = ns.db().rules[name]
  if not rule then return false, L("No rule with that name.") end
  local parsed, why = ns.parseRuleValue(field, value)
  if parsed == nil then return false, why end
  rule[field] = parsed
  return true
end

ns.DURATION_HOURS = { 2, 8, 24 }
function ns.describeRule(name)
  local rule = ns.db().rules[name]
  if not rule then return name end
  local pct = function(v) return math.floor(v * 100 + 0.5) .. "%" end
  if type(rule.formulas) == "table" and next(rule.formulas) then
    local parts = {}
    for _, kind in ipairs(ns.FORMULA_KINDS or {}) do
      if rule.formulas[kind] then parts[#parts + 1] = L(ns.FORMULA_KIND_LABEL[kind]) .. " = " .. rule.formulas[kind] end
    end
    return string.format(L("%s: %d h, up to %d. Formulas: %s."), name, ns.DURATION_HOURS[rule.duration] or 24, rule.cap, table.concat(parts, "; "))
  end
  return string.format(L("%s: %d h, up to %d. Floor: %s of market or cost +%s. Usual: %s of market. Highest: %s of market. Buy under %s of market."),
    name, ns.DURATION_HOURS[rule.duration] or 24, rule.cap, pct(rule.floorMarket), pct(rule.floorCost - 1),
    pct(rule.normalMarket), pct(rule.maxMarket), pct(rule.buyMarket))
end

SLASH_GOLDCANDLE1 = "/goldcandle"
SLASH_GOLDCANDLE2 = "/gc"
-- The names it had as Guilded Market keep working.
SLASH_GOLDCANDLE3 = "/gmarket"
SLASH_GOLDCANDLE4 = "/gmk"
-- /gc is also a chat shortcut in some clients: with GoldCandle off, "/gc post" would be said in a channel. These two
-- never fall back to chat, so macros use them.
SLASH_GOLDCANDLE5 = "/candle"
SLASH_GOLDCANDLE6 = "/goldc"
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
  elseif cmd == "legacy" then
    local preview = ns.previewLegacy()
    if args[2] == "apply" then
      ns.tell(ns.mergeLegacy() and L("Legacy data copied. Existing values and the original were preserved.")
        or L("No pending legacy migration."))
    elseif preview then
      ns.tell(preview .. " \194\183 /gc legacy apply")
    else
      ns.tell(L("No pending legacy migration."))
    end
  elseif cmd == "realm" then
    local realm = #args > 1 and table.concat(args, " ", 2)
    if realm and not ns.assignRealm(realm) then ns.tell(L("Realm could not be assigned.")) end
    ns.tell(L("Auction house realm: ") .. ns.realmName())
  elseif cmd == "market" then
    ns.marketCommand(args)
  elseif cmd == "lone" then
    local db = ns.db()
    local word = (args[2] or ""):lower()
    if word == "on" or word == "off" then db.settings.ignoreLoneListing = word == "on" end
    ns.tell(db.settings.ignoreLoneListing ~= false and L("A lone listing far under the rest is left out when matching the lowest price. /gc lone off matches it.")
      or L("The lowest listing is always matched, even a lone one far under the rest. /gc lone on leaves it out."))
  elseif cmd == "tooltip" then
    local db = ns.db()
    db.settings.tooltip = db.settings.tooltip == false
    ns.tell(db.settings.tooltip and L("Tooltip lines on.") or L("Tooltip lines off."))
  elseif cmd == "post" or cmd == "cancel" or cmd == "buy" or cmd == "run" or cmd == "next" then
    ns.actionCommand(cmd)
  elseif cmd == "restock" then
    ns.restockCommand()
  elseif cmd == "list" or cmd == "lists" then
    ns.listCommand(args, tostring(input or ""))
  elseif cmd == "paste" then
    if ns.openPasteList then ns.openPasteList() end
  elseif cmd == "snipe" or cmd == "sniper" then
    ns.toggleSniper()
  elseif cmd == "role" then
    -- /gc role <name> banker|assets|flipper|none
    local roleWord = (args[#args] or ""):lower()
    local role = ({ banker = "banker", bank = "banker", assets = "assets", asset = "assets", flipper = "flipper", flip = "flipper", ah = "flipper" })[roleWord]
    local name = #args >= 3 and table.concat(args, " ", 2, #args - 1) or nil
    if name and (role or roleWord == "none") and ns.setMailRole(name, role) then
      ns.tell(name .. ": " .. (role and L(ns.MAIL_ROLE_LABEL[role]) or L("no role")))
    else
      ns.tell(L("/gc role <name> banker||assets||flipper||none: who gets what at the mailbox."))
    end
  elseif cmd == "formula" or cmd == "formulas" then
    ns.formulaCommand(args, tostring(input or ""))
  elseif cmd == "customprice" or cmd == "customprices" or cmd == "cp" then
    ns.customPriceCommand(args, tostring(input or ""))
  elseif cmd == "rules" then
    local names = {}
    for name in pairs(ns.db().rules) do names[#names + 1] = name end
    table.sort(names)
    for _, name in ipairs(names) do ns.tell(ns.describeRule(name)) end
  elseif cmd == "craft" or cmd == "crafts" then
    if ns.setCraftView then ns.setCraftView(args[2] and args[2]:lower() or "profit") end
    if ns.openView then ns.openView("craft") end
  elseif cmd == "favor" or cmd == "favour" or cmd == "faveur" then
    if ns.setCraftView then ns.setCraftView("favor") end
    if ns.openView then ns.openView("craft") end
  elseif cmd == "queue" then
    if ns.setCraftView then ns.setCraftView("queue") end
    if ns.openView then ns.openView("craft") end
  elseif cmd == "mail" then
    if ns.openView then ns.openView("mail") end
  elseif cmd == "auctions" then
    if ns.openView then ns.openView("auctions") end
  elseif cmd == "banker" then
    local name = #args > 1 and table.concat(args, " ", 2) or nil
    if name and name:lower() == "off" then name = nil end
    if name or args[2] then ns.setMailTo(nil, name) end
    local banker = ns.mailStore().banker
    ns.tell(banker and string.format(L("Grouped items are mailed to %s (Fill mail at a mailbox)."), banker) or L("No banker: /gc banker <name>."))
  elseif cmd == "mailto" and args[2] and args[3] then
    local group, target = args[2], table.concat(args, " ", 3)
    for path in pairs(ns.db().groups) do
      local top = path:match("^([^`]+)") or path
      if top:lower() == group:lower() then group = top end
    end
    if target:lower() == "off" then ns.setMailTo(group, nil) elseif target:lower() == "keep" then ns.setMailTo(group, false) else ns.setMailTo(group, target) end
    ns.tell(string.format(L("Group %s: %s."), group, tostring(ns.mailStore().to[group] == false and L("keep here") or ns.mailStore().to[group] or L("the banker"))))
  elseif cmd == "goal" then
    local value = #args > 1 and table.concat(args, " ", 2) or nil
    if value and not ns.setGoldGoal(value) then ns.tell(L("Give the goal in gold, for example /gc goal 10000g, or off.")); return end
    local progress, total, goal = ns.goalProgress()
    ns.tell(progress and string.format(L("Gold goal %s: %s so far (%d%%)."), ns.ownMoney(goal), ns.ownMoney(total), math.floor(progress * 100)) or L("No gold goal: /gc goal 10000g."))
    if ns.refresh then ns.refresh() end
  elseif cmd == "minimap" then
    ns.toggleSwitch("minimap", true)
    ns.tell(ns.switchOn("minimap", true) and L("Minimap button on.") or L("Minimap button off."))
  elseif cmd == "chart" then
    if args[2] and not ns.setChartKey(args[2]) then ns.tell(L("Use /gc chart shift, ctrl, alt or off.")); return end
    ns.tell(string.format(L("Price chart key: %s."), ns.chartKeyLabel()))
  elseif cmd == "sound" then
    ns.tell(L("Sale sound") .. ": " .. L(ns.cycleSaleSound()))
  elseif cmd == "debug" then
    if #ns.debugLog == 0 then ns.tell(L("No errors recorded.")) end
    for _, line in ipairs(ns.debugLog) do ns.tell(line) end
  else
    help()
  end
end

-- Resolve only this player's data and only with a stable character identity.
function ns.fixUnknownRealm()
  local db = ns.db()
  local realm, guid = ns.realmName(), playerGUID()
  if realm == "Unknown" or not guid then return end
  local unknownKey, realKey = ns.charKey(nil, "Unknown"), ns.charKey(nil, realm)
  local unknown = db.chars[unknownKey]
  if type(unknown) ~= "table" or unknown.guid ~= guid then return end
  if not db.chars[realKey] then
    db.chars[realKey] = copy(unknown)
    db.chars[realKey].realm = realm
    unknown.resolvedTo = realKey
  end
  if type(db.gold[unknownKey]) == "table" then
    if db.gold[realKey] == nil then db.gold[realKey] = {} end
    if type(db.gold[realKey]) ~= "table" then return end
    for day, value in pairs(db.gold[unknownKey]) do
      if db.gold[realKey][day] == nil then db.gold[realKey][day] = value end
    end
  end
  -- Unknown house prices have no trustworthy realm provenance and stay isolated.
end

-- (0.8.0) Characters, prices and history saved under a character's last name as if it were its realm (see clientRealm)
-- move to the real one, so all your characters share one auction house again. Of two copies of one thing, the one seen
-- last stays; what only one of them has is kept.
local WHERE = { "bags", "bank", "mail", "auctions" }
local function joinChar(a, b) -- a: seen last
  for _, where in ipairs(WHERE) do
    local mine, other = a[where], b[where]
    if type(other) == "table" then
      local at, otherAt = tonumber(a[where .. "At"]) or 0, tonumber(b[where .. "At"]) or 0
      if type(mine) ~= "table" or otherAt > at or (otherAt == at and next(mine) == nil) then a[where], a[where .. "At"] = other, b[where .. "At"] end
    end
  end
  for field, value in pairs(b) do if a[field] == nil and field ~= "resolvedTo" then a[field] = value end end
  return a
end
local function joinPrices(a, b)
  a.prices = type(a.prices) == "table" and a.prices or {}
  for id, e in pairs(type(b.prices) == "table" and b.prices or {}) do
    local mine = a.prices[id]
    if type(mine) ~= "table" or (type(e) == "table" and (tonumber(e.seen) or 0) > (tonumber(mine.seen) or 0)) then a.prices[id] = e end
  end
  for field, value in pairs(b) do
    if field ~= "prices" and (a[field] == nil or (type(value) == "number" and type(a[field]) == "number" and value > a[field])) then a[field] = value end
  end
end
function ns.fixNameRealms()
  local db, realm = ns.db(), ns.realmName()
  if realm == "Unknown" then return 0 end
  local wrong = nameRealms(db)
  wrong[realm] = nil
  if not next(wrong) then return 0 end
  local moved, count = {}, 0
  for key in pairs(db.chars) do
    local name, r = tostring(key):match("^(.-) %- (.+)$")
    if wrong[r] then moved[key] = name .. " - " .. realm; count = count + 1 end
  end
  for key, to in pairs(moved) do
    local c, there = db.chars[key], db.chars[to]
    db.chars[key] = nil
    if type(c) == "table" then
      if type(there) == "table" then
        -- A name-only entry never wins over a character that was seen.
        if c.placeholder and not there.placeholder or not (there.placeholder and not c.placeholder) and (tonumber(there.seen) or 0) > (tonumber(c.seen) or 0) then c, there = there, c end
        if not there.placeholder then c = joinChar(c, there) end
      end
      if c.realm ~= nil then c.realm = realm end
      db.chars[to] = c
    end
  end
  for key, to in pairs(moved) do
    local log, there = db.gold[key], db.gold[to]
    if type(log) == "table" then
      db.gold[key] = nil
      if type(there) == "table" then
        local newer, older = log, there
        if (log[#log] and log[#log][1] or 0) < (there[#there] and there[#there][1] or 0) then newer, older = there, log end
        local at, all = {}, {}
        for _, list in ipairs({ older, newer }) do
          for _, point in ipairs(list) do if type(point) == "table" and type(point[1]) == "number" then at[point[1]] = point[2] end end
        end
        for hour, copper in pairs(at) do all[#all + 1] = { hour, copper } end
        table.sort(all, function(x, y) return x[1] < y[1] end)
        log = all
      end
      db.gold[to] = log
      if ns.thinGold then ns.thinGold(log) end
    end
  end
  local houses = {}
  for key in pairs(db.realms) do
    local r, faction = tostring(key):match("^(.+) %- (.-)$")
    if wrong[r] then houses[key] = realm .. " - " .. faction end
  end
  for key, to in pairs(houses) do
    local house = db.realms[key]
    db.realms[key] = nil
    if type(house) == "table" then
      if type(db.realms[to]) == "table" then joinPrices(db.realms[to], house) else db.realms[to] = house end
    end
  end
  for guid, r in pairs(db.settings.realmByCharacter) do if wrong[r] then db.settings.realmByCharacter[guid] = realm end end
  if wrong[db.settings.realm] then db.settings.realm = realm end
  -- Everything else that names a character by its key: the ledger, sent mail, mail roles, the craft queue, daily runs.
  local function rename(t)
    local keys
    for k, v in pairs(t) do
      if type(v) == "table" then rename(v) elseif moved[v] then t[k] = moved[v] end
      if moved[k] then keys = keys or {}; keys[#keys + 1] = k end
    end
    for _, k in ipairs(keys or {}) do
      if t[moved[k]] == nil then t[moved[k]] = t[k] end
      t[k] = nil
    end
  end
  for field, value in pairs(db) do
    if type(value) == "table" and field ~= "chars" and field ~= "gold" and field ~= "realms" and field ~= "names" and field ~= "vendor" and field ~= "recovery" then rename(value) end
  end
  if ns.pricesChanged then ns.pricesChanged() end
  ns.inventoryRevision = (ns.inventoryRevision or 0) + 1
  return count
end
-- The same for characters another WoW account saved: their key and record under your realm.
function ns.realRealmKey(key, c)
  local name, r = tostring(key):match("^(.-) %- (.+)$")
  if not name or not sameRealm(r, lastName(name)) or ns.realmName() == "Unknown" then return key end
  if type(c) == "table" and c.realm ~= nil then c.realm = ns.realmName() end
  return name .. " - " .. ns.realmName()
end

local function hasData(db)
  if type(db) ~= "table" then return false end
  for _, key in ipairs({"realms", "chars", "groups", "items", "gold", "names"}) do
    if type(db[key]) == "table" and next(db[key]) then return true end
  end
  if type(db.ledger) == "table" then
    for _, rows in pairs(db.ledger) do
      if type(rows) == "table" and next(rows) then return true end
    end
  end
  for name, rule in pairs(type(db.rules) == "table" and db.rules or {}) do
    local defaults = ns.DEFAULT_RULES[name]
    if not defaults or type(rule) ~= "table" then return true end
    for field, value in pairs(rule) do
      if value ~= defaults[field] then return true end
    end
  end
  return false
end

-- The migration stub loads the original SavedVariables without changing them.
function ns.adoptOldData()
  local old = GuildedMarketDB
  if ns.unsupportedSchema() or type(old) ~= "table" or old.movedTo or not hasData(old) then return false end
  local db = ns.db()
  if db.settings.movedFrom then return false end
  local occupied = db.settings.nativeLogin == true or hasData(db) or (type(db.recovery) == "table" and next(db.recovery) ~= nil)
  if occupied then return false, "conflict" end
  GoldCandleDB = copy(old)
  local adopted = ns.db()
  adopted.settings.movedFrom = "GuildedMarket"
  ns.after(5, function() ns.tell(L("Guilded Market data copied. Original history is available for recovery.")) end)
  return true
end

function ns.previewLegacy()
  local old = GuildedMarketDB
  if not hasData(old) or old.movedTo then return nil end
  local result = {}
  for _, key in ipairs({"realms", "chars", "groups", "items", "rules", "gold"}) do
    local count = 0
    for _ in pairs(type(old[key]) == "table" and old[key] or {}) do count = count + 1 end
    result[#result+1] = key .. "=" .. count
  end
  return table.concat(result, ", ")
end

function ns.mergeLegacy()
  local old, db = GuildedMarketDB, ns.db()
  if ns.unsupportedSchema() or not ns.previewLegacy() or db.settings.movedFrom then return false end
  local staged = copy(db)
  local function fill(target, source)
    if type(source) ~= "table" then return end
    for key, value in pairs(source) do
      if target[key] == nil then target[key] = type(value) == "table" and copy(value) or value
      elseif type(target[key]) == "table" and type(value) == "table" then fill(target[key], value) end
    end
  end
  for _, key in ipairs({"realms", "chars", "groups", "items", "rules", "gold", "names"}) do
    fill(staged[key], old[key])
  end
  -- Keep legacy ledger separately if both ledgers have history. Old entries lack stable IDs.
  if type(old.ledger) == "table" then
    staged.legacyLedger = copy(old.ledger)
    for _, kind in ipairs({"sales", "buys", "expired", "cancelled", "posts"}) do
      if #staged.ledger[kind] == 0 and type(old.ledger[kind]) == "table" then
        staged.ledger[kind] = copy(old.ledger[kind])
      end
    end
  end
  staged.settings.movedFrom = "GuildedMarket"
  GoldCandleDB = staged
  ns.db()
  return true
end
ns.on("ADDON_LOADED", function(name) if name == addonName then ns.adoptOldData() end end)

ns.on("PLAYER_LOGIN", function()
  ns.adoptOldData()
  local db = ns.db()
  if ns.unsupportedSchema() then
    ns.tell(L("Saved data uses a newer GoldCandle version. Changes in this session will not be saved."))
  end
  db.settings.nativeLogin = true
  ns.fixUnknownRealm()
  ns.fixNameRealms()
  local c = ns.char()
  c.name, c.realm, c.faction, c.guid = ns.playerName(), ns.realmName(), ns.faction(), playerGUID()
  local _, class = UnitClass("player")
  if not secret(class) then c.class = class end
  c.seen = ns.now()
end)
