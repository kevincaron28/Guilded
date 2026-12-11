-- Import from TradeSkillMaster: groups, the posting and buying numbers of their operations,
-- the sales, buys, expired and cancelled history, gold logs and what each alt holds.
-- TSM's saved data is only loaded while TSM is enabled, so the import runs from the game
-- once, and TSM can be turned off afterwards. Importing again adds only what is new.
local _, ns = ...
local L = ns.L

local function split(text, sep)
  local out = {}
  for part in (text .. sep):gmatch("(.-)" .. sep) do out[#out + 1] = part end
  return out
end

-- TSM keys look like "p@<profile>@userData@groups" or "s@<char> - <faction> - <realm>@internalData@money".
local function profiles(tsm)
  local list = {}
  for key, value in pairs(tsm) do
    local profile = type(key) == "string" and key:match("^p@(.-)@userData@items$")
    if profile and type(value) == "table" then
      local n = 0
      for _ in pairs(value) do n = n + 1 end
      list[#list + 1] = { name = profile, items = n }
    end
  end
  table.sort(list, function(a, b) return a.items > b.items end)
  return list
end
ns.tsmProfiles = profiles

-- Reads a percentage that multiplies a price source in a TSM price text, e.g. "85% safemarket".
local function percentOf(text, ...)
  if type(text) ~= "string" then return nil end
  text = text:lower()
  for i = 1, select("#", ...) do
    local source = select(i, ...)
    local pct = text:match("(%d+%.?%d*)%%%s*" .. source)
    if pct then return tonumber(pct) / 100 end
  end
  return nil
end
ns.percentOf = percentOf

-- Turns a TSM auctioning operation (and the group's shopping operation) into a rule.
function ns.ruleFromTSM(op, shop, base)
  local rule = ns.copy(base or ns.DEFAULT_RULES.Flip)
  if type(op) ~= "table" then return rule end
  if tonumber(op.duration) then rule.duration = math.max(1, math.min(3, tonumber(op.duration))) end
  if tonumber(op.postCap) then rule.cap = math.max(1, tonumber(op.postCap)) end
  if op.aboveMax == "normalPrice" then rule.above = "normal" elseif op.aboveMax == "maxPrice" then rule.above = "max" end
  local gain = ns.parseMoney(op.cancelRepostThreshold)
  if gain then rule.repostGain = gain end
  rule.floorCost = percentOf(op.minPrice, "costbasis", "first%(smartavgbuy", "smartavgbuy") or rule.floorCost
  rule.floorMarket = percentOf(op.minPrice, "safemarket", "min%(dbmarket", "dbmarket") or rule.floorMarket
  rule.normalCost = percentOf(op.normalPrice, "costbasis", "first%(smartavgbuy", "smartavgbuy") or rule.normalCost
  rule.normalMarket = percentOf(op.normalPrice, "first%(dbmarket", "dbmarket", "minprice") or rule.normalMarket
  rule.normalVendor = percentOf(op.normalPrice, "vendorfloor") or rule.normalVendor
  rule.maxCost = percentOf(op.maxPrice, "costbasis", "first%(smartavgbuy", "smartavgbuy") or rule.maxCost
  rule.maxMarket = percentOf(op.maxPrice, "first%(dbmarket", "dbmarket", "minprice") or rule.maxMarket
  rule.maxVendor = percentOf(op.maxPrice, "vendorfloor", "vendorsell") or rule.maxVendor
  if type(shop) == "table" then
    rule.buyMarket = percentOf(shop.maxPrice, "safemarket", "minprice", "dbmarket") or rule.buyMarket
    rule.buyVendor = percentOf(shop.maxPrice, "vendorsell") or rule.buyVendor
  end
  return rule
end

local function parseCSV(text)
  if type(text) ~= "string" then return {} end
  local lines = split(text:gsub("\r", ""), "\n")
  local header = split(lines[1] or "", ",")
  local rows = {}
  for i = 2, #lines do
    if lines[i] ~= "" then
      local cells = split(lines[i], ",")
      local row = {}
      for k, name in ipairs(header) do row[name] = cells[k] end
      rows[#rows + 1] = row
    end
  end
  return rows
end
ns.parseCSV = parseCSV

-- Which characters TSM knew, keyed the way this addon keys them ("Name - Realm").
local function tsmCharKey(scopeKey)
  -- "Lebowski Banker - Horde - PvP" -> "Lebowski Banker - PvP", "Horde"
  local name, faction, realm = scopeKey:match("^(.-) %- (%a+) %- (.+)$")
  if name then return name .. " - " .. realm, faction, name, realm end
  return scopeKey
end

local function rowKey(kind, r) return table.concat({ kind, tostring(r.i or r.n), tostring(r.q), tostring(r.p or ""), tostring(r.c), tostring(r.t) }, "|") end

local FLIPPED = "Flipped, not in a TSM group"
ns.FLIPPED_GROUP = FLIPPED

function ns.importTSM(profileName, tsm)
  tsm = tsm or TradeSkillMasterDB
  if type(tsm) ~= "table" then
    ns.tell(L("TradeSkillMaster's data is not loaded. Enable TradeSkillMaster, log in, run /gc import, then you can disable it."))
    return nil
  end
  local db = ns.db()
  local list = profiles(tsm)
  local profile
  for _, p in ipairs(list) do if profileName and p.name:lower() == profileName:lower() then profile = p.name end end
  profile = profile or (list[1] and list[1].name)
  if not profile then ns.tell(L("No TradeSkillMaster groups found.")); return nil end
  local result = { profile = profile, groups = 0, items = 0, rules = 0, sales = 0, buys = 0, expired = 0, cancelled = 0, chars = 0 }

  -- Rules from the operations the groups use.
  local ops = tsm["p@" .. profile .. "@userData@operations"] or {}
  local auctioning, shopping = ops.Auctioning or {}, ops.Shopping or {}
  local groups = tsm["p@" .. profile .. "@userData@groups"] or {}
  local ruleNames = {}
  for path, g in pairs(groups) do
    if type(path) == "string" and path ~= "" and type(g) == "table" then
      local opName = type(g.Auctioning) == "table" and g.Auctioning[1]
      local shopName = type(g.Shopping) == "table" and g.Shopping[1]
      local ruleName
      if opName and type(auctioning[opName]) == "table" and not opName:match("^#") then
        ruleName = opName
        if not ruleNames[ruleName] then
          local base = (opName:lower():find("gear") and ns.DEFAULT_RULES.Gear) or ns.DEFAULT_RULES.Flip
          db.rules[ruleName] = ns.ruleFromTSM(auctioning[opName], shopName and shopping[shopName], base)
          ruleNames[ruleName] = true
          result.rules = result.rules + 1
        end
      end
      local existing = db.groups[path] or {}
      existing.rule = ruleName or existing.rule or ((path:lower():find("gear") or path:lower():find("recipe")) and "Gear" or "Flip")
      db.groups[path] = existing
      result.groups = result.groups + 1
    end
  end
  local function addItem(key, path)
    if db.items[key] == nil then result.items = result.items + 1 end
    db.items[key] = path
    if not db.groups[path] then db.groups[path] = { rule = "Flip" }; result.groups = result.groups + 1 end
  end
  for itemString, path in pairs(tsm["p@" .. profile .. "@userData@items"] or {}) do
    local key = ns.itemKey(itemString)
    if key and type(path) == "string" and path ~= "" then addItem(key, path) end
  end
  -- Items only another TSM profile groups: into the same group here, or the group with the same
  -- number under the same parent ("Forever Flipping`1 - ..."), or their own group.
  local function sameGroup(path)
    if groups[path] then return path end
    local parent, num = path:match("^(.*)`(%d+) %- ")
    if parent then
      for here in pairs(groups) do
        if type(here) == "string" and here:match("^(.*)`(%d+) %- ") == parent and select(2, here:match("^(.*)`(%d+) %- ")) == num then return here end
      end
    end
    return path
  end
  for _, other in ipairs(list) do
    if other.name ~= profile then
      for itemString, path in pairs(tsm["p@" .. other.name .. "@userData@items"] or {}) do
        local key = ns.itemKey(itemString)
        if key and type(path) == "string" and path ~= "" and not db.items[key] then
          addItem(key, sameGroup(path))
          result.extra = (result.extra or 0) + 1
        end
      end
    end
  end

  -- History: added once, whatever the number of imports.
  local seen = {}
  for kind, rows in pairs(db.ledger) do
    for _, r in ipairs(rows) do seen[rowKey(kind, r)] = true end
  end
  local imported = {}
  local function take(kind, row)
    local k = rowKey(kind, row)
    if seen[k] then return end
    seen[k] = true
    imported[kind] = imported[kind] or {}
    table.insert(imported[kind], row)
    result[kind] = result[kind] + 1
  end
  local charOf = {}
  for key in pairs(tsm) do
    local scope = type(key) == "string" and key:match("^s@(.-)@internalData@")
    if scope then local ck, _, name = tsmCharKey(scope); charOf[name or scope] = ck end
  end
  local function char(name)
    if not name or name == "" then return nil end
    return charOf[name] or (name .. " - " .. ns.realmName())
  end
  for key, value in pairs(tsm) do
    local kind = type(key) == "string" and key:match("^r@.-@internalData@csv(%a+)$")
    local target = ({ Sales = "sales", Buys = "buys", Expired = "expired", Cancelled = "cancelled" })[kind or ""]
    if target then
      for _, r in ipairs(parseCSV(value)) do
        local id = ns.itemID(r.itemString)
        if id then
          local row = { i = id, q = tonumber(r.quantity) or 1, c = char(r.player), t = tonumber(r.time) }
          if target == "sales" or target == "buys" then
            row.p, row.o, row.s = tonumber(r.price) or 0, r.otherPlayer, r.source
          end
          take(target, row)
        end
      end
    end
  end
  for kind, rows in pairs(imported) do
    local all = db.ledger[kind]
    for _, r in ipairs(rows) do all[#all + 1] = r end
    table.sort(all, function(a, b) return (a.t or 0) < (b.t or 0) end)
  end

  -- Items bought and sold again (a flip) that no group holds: one group, so post and cancel scans see them.
  -- Their rule: the non-gear rule most groups use.
  local function flipRule()
    local count, top, best = {}, 0, "Flip"
    for _, g in pairs(db.groups) do
      local r = g.rule
      -- GoldCandle's own starter groups do not vote: the imported TSM groups decide.
      if r and not g.starter and not r:lower():find("gear") then
        count[r] = (count[r] or 0) + 1
        if count[r] > top then top, best = count[r], r end
      end
    end
    return best
  end
  local bought, sold = {}, {}
  for _, r in ipairs(db.ledger.buys) do bought[r.i] = true end
  for _, r in ipairs(db.ledger.sales) do sold[r.i] = true end
  for id in pairs(bought) do
    local key = "i:" .. id
    if sold[id] and not db.items[key] then
      if not db.groups[FLIPPED] then db.groups[FLIPPED] = { rule = flipRule() }; result.groups = result.groups + 1 end
      db.items[key] = FLIPPED
      result.items = result.items + 1
      result.flipped = (result.flipped or 0) + 1
    end
  end

  -- Characters: gold logs, money and what each one holds (replaced, not added, on a new import).
  local touched = {}
  for key, value in pairs(tsm) do
    local scope, field = (type(key) == "string" and key or ""):match("^s@(.-)@internalData@(%a+)$")
    if scope then
      local ck, faction, name, realm = tsmCharKey(scope)
      local c = ns.char(ck)
      if not c.name then c.name, c.realm, c.faction = name, realm, faction; result.chars = result.chars + 1 end
      if field == "goldLog" then
        for _, r in ipairs(parseCSV(value)) do
          local minute, copper = tonumber(r.minute), tonumber(r.copper)
          if minute and copper then ns.recordGold(ck, copper, minute * 60) end
        end
      elseif field == "money" and type(value) == "number" and not c.seen then
        c.money = value
      elseif not c.seen and type(value) == "table" then
        local where = ({ bagQuantity = "bags", bankQuantity = "bank", reagentBankQuantity = "bank", mailQuantity = "mail", auctionQuantity = "auctions" })[field]
        if where then
          if not touched[ck .. where] then touched[ck .. where] = true; c[where] = {} end
          for itemString, qty in pairs(value) do
            local id = ns.itemID(itemString)
            if id and type(qty) == "number" then c[where][id] = (c[where][id] or 0) + qty end
          end
        end
      end
    end
  end

  db.settings.importedTSM = ns.now()
  ns.tell(string.format(L("Imported from TSM profile %s: %d groups, %d items, %d rules, %d sales, %d buys, %d expired, %d cancelled."),
    profile, result.groups, result.items, result.rules, result.sales, result.buys, result.expired, result.cancelled))
  if (result.flipped or 0) > 0 then
    ns.tell(string.format(L("%d items you bought and sold again were in no group: they are in \"%s\"."), result.flipped, FLIPPED))
  end
  if ns.refresh then ns.refresh() end
  return result
end

-- Set up like TSM out of the box: the first login with TradeSkillMaster enabled imports everything once.
ns.on("PLAYER_LOGIN", function()
  ns.after(3, function()
    local db = ns.db()
    if not db.settings.importedTSM and type(TradeSkillMasterDB) == "table" and #ns.tsmProfiles(TradeSkillMasterDB) > 0 then
      ns.importTSM()
    end
  end)
end)
