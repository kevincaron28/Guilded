local _, ns = ...
local L = ns.L

-- Price formulas (17 December 2026, owner: "customise GoldCandle like TSM with custom prices, operation groups, and it's
-- easy and simple"). A rule's floor, usual, highest and buy prices can each be a formula instead of the percentages, and
-- you can name your own prices ("custom prices") and use them in any formula. The syntax is TSM's, so a TSM price string
-- such as max(115% costbasis / 0.95, 85% safemarket, vendorfloor) works unchanged, and TSM's own operations come over
-- exactly at import.
--
-- What a formula can hold:
--   numbers (1.5), money (5g, 1g20s, 30c), percentages (115% market = 1.15 x market), + - * / and parentheses
--   min, max, avg, first (the first known value), round, roundup, rounddown, check(a, b, c) (b when a > 0, else c),
--   ifgt / ifgte / iflt / iflte / ifeq(a, b, then, else)
--   prices of the item: market, historical, safemarket, lowest, vendorsell, vendorbuy, vendorfloor, cost, disenchant,
--   craftcost, app, appmin, appavg (the GoldCandle app), and in a usual or highest formula floor and usual; any TSM price source (dbregionmarketavg, dbregionsaleavg...) while TSM is loaded; your custom prices.
-- A value nobody knows makes min / max / avg / first skip it (as TSM does) and anything else unknown.
-- Nothing here runs code: the text is read by a small parser, never by loadstring.

local MAX_LENGTH, MAX_DEPTH = 400, 8
ns.FORMULA_KINDS = { "floor", "normal", "max", "buy" }
local KIND_LABEL = { floor = "Floor", normal = "Usual", max = "Highest", buy = "Buy under" }
ns.FORMULA_KIND_LABEL = KIND_LABEL

-- Sources by name (lowercase). Aliases point at the same thing, so TSM's names work.
local SOURCE_ALIASES = {
  market = "market", dbmarket = "market",
  historical = "historical", dbhistorical = "historical",
  safemarket = "safemarket",
  lowest = "lowest", minbuyout = "lowest", dbminbuyout = "lowest", dbrecent = "lowest",
  vendorsell = "vendorsell", vendor = "vendorsell",
  vendorbuy = "vendorbuy",
  vendorfloor = "vendorfloor",
  cost = "cost", costbasis = "cost", smartavgbuy = "cost", avgbuy = "cost",
  disenchant = "disenchant", destroy = "disenchant",
  craftcost = "craftcost", crafting = "craftcost", matprice = "craftcost",
  app = "app", appmarket = "app", appmin = "appmin", appavg = "appavg", appavg7d = "appavg",
  floor = "floor", usual = "normal", highest = "max",
}
ns.FORMULA_SOURCES = { "market", "historical", "safemarket", "lowest", "vendorsell", "vendorbuy", "vendorfloor", "cost",
  "disenchant", "craftcost", "app", "appmin", "appavg", "floor", "usual" }
local FUNCTIONS = { min = true, max = true, avg = true, first = true, round = true, roundup = true, rounddown = true,
  check = true, ifgt = true, ifgte = true, iflt = true, iflte = true, ifeq = true }

-- Tokens ------------------------------------------------------------------------------------------------------------

local function tokenize(text)
  local tokens, i, n = {}, 1, #text
  while i <= n do
    local c = text:sub(i, i)
    if c:match("%s") then
      i = i + 1
    elseif c:match("[%d%.]") then
      -- A number, maybe money (1g20s5c) or a percentage (115%).
      local money = text:match("^%d+[gG]%s*%d*[sS]?%s*%d*[cC]?", i) or text:match("^%d+[sS]%s*%d*[cC]?", i) or text:match("^%d+[cC]", i)
      local nextChar = money and text:sub(i + #money, i + #money)
      if money and not nextChar:match("[%w_]") then
        local copper = 0.0
        for amount, unit in money:lower():gmatch("(%d+)%s*([gsc])") do
          copper = copper + tonumber(amount) * (unit == "g" and 10000 or unit == "s" and 100 or 1)
        end
        tokens[#tokens + 1] = { "num", copper }
        i = i + #money
      else
        local num = text:match("^%d*%.?%d+", i) or text:match("^%d+%.?", i)
        if not num or not tonumber(num) then return nil, string.format(L("Unexpected '%s'."), c) end
        i = i + #num
        if text:sub(i, i) == "%" then
          tokens[#tokens + 1] = { "pct", tonumber(num) / 100 }
          i = i + 1
        else
          tokens[#tokens + 1] = { "num", tonumber(num) + 0.0 }
        end
      end
    elseif c:match("[%a_]") then
      local word = text:match("^[%a_][%w_]*", i)
      i = i + #word
      -- TSM writes item-specific sources as dbmarket(i:1234); GoldCandle prices the item in hand only.
      if text:sub(i, i + 1) == "(i" and text:match("^%(i:%d+%)", i) then return nil, L("Prices of another item (i:...) are not supported.") end
      tokens[#tokens + 1] = { "word", word:lower() }
    elseif c:match("[%+%-%*/%(%),]") then
      tokens[#tokens + 1] = { c }
      i = i + 1
    else
      return nil, string.format(L("Unexpected '%s'."), c)
    end
  end
  return tokens
end

-- Parser: expression := term (('+'|'-') term)*; term := unary (('*'|'/') unary | <implicit after %> unary)*;
-- unary := '-' unary | primary; primary := num | pct [operand] | word | word '(' args ')' | '(' expression ')'.
local function parse(text)
  if type(text) ~= "string" then return nil, L("A formula is text.") end
  if #text > MAX_LENGTH then return nil, string.format(L("Keep a formula under %d letters."), MAX_LENGTH) end
  local tokens, err = tokenize(text)
  if not tokens then return nil, err end
  if #tokens == 0 then return nil, L("The formula is empty.") end
  local pos = 1
  local function peek() return tokens[pos] end
  local function take() pos = pos + 1; return tokens[pos - 1] end
  local expression
  local function startsOperand(t) return t and (t[1] == "num" or t[1] == "pct" or t[1] == "word" or t[1] == "(") end
  local function primary()
    local t = take()
    if not t then return nil, L("The formula ends too soon.") end
    if t[1] == "num" then return { "num", t[2] } end
    if t[1] == "pct" then
      -- "115% market" multiplies; a percentage alone is a number (115% = 1.15).
      if startsOperand(peek()) then
        local rhs, e = primary()
        if not rhs then return nil, e end
        return { "*", { "num", t[2] }, rhs }
      end
      return { "num", t[2] }
    end
    if t[1] == "(" then
      local inner, e = expression()
      if not inner then return nil, e end
      if not peek() or peek()[1] ~= ")" then return nil, L("A ( is not closed.") end
      take()
      return inner
    end
    if t[1] == "word" then
      if peek() and peek()[1] == "(" then
        if not FUNCTIONS[t[2]] then return nil, string.format(L("Unknown function '%s'."), t[2]) end
        take()
        local args = {}
        if peek() and peek()[1] == ")" then take() else
          while true do
            local a, e = expression()
            if not a then return nil, e end
            args[#args + 1] = a
            local sep = take()
            if not sep then return nil, L("A ( is not closed.") end
            if sep[1] == ")" then break end
            if sep[1] ~= "," then return nil, L("Separate values with commas.") end
          end
        end
        if #args == 0 then return nil, string.format(L("%s needs at least one value."), t[2]) end
        return { "call", t[2], args }
      end
      return { "src", t[2] }
    end
    return nil, string.format(L("Unexpected '%s'."), t[1])
  end
  local function unary()
    if peek() and peek()[1] == "-" then take(); local v, e = unary(); if not v then return nil, e end; return { "neg", v } end
    return primary()
  end
  local function term()
    local left, e = unary()
    if not left then return nil, e end
    while peek() and (peek()[1] == "*" or peek()[1] == "/") do
      local op = take()[1]
      local right, e2 = unary()
      if not right then return nil, e2 end
      left = { op, left, right }
    end
    return left
  end
  function expression()
    local left, e = term()
    if not left then return nil, e end
    while peek() and (peek()[1] == "+" or peek()[1] == "-") do
      local op = take()[1]
      local right, e2 = term()
      if not right then return nil, e2 end
      left = { op, left, right }
    end
    return left
  end
  local tree, e = expression()
  if not tree then return nil, e end
  if pos <= #tokens then return nil, string.format(L("Unexpected '%s'."), tostring(tokens[pos][2] or tokens[pos][1])) end
  return tree
end

local cache = {}
function ns.parseFormula(text)
  if type(text) ~= "string" then return nil, L("A formula is text.") end
  local hit = cache[text]
  if hit then return hit.tree, hit.err end
  local tree, err = parse(text)
  cache[text] = { tree = tree, err = err }
  return tree, err
end

-- Custom prices -----------------------------------------------------------------------------------------------------

local function customPrices()
  local settings = ns.db().settings
  if type(settings.customPrices) ~= "table" then settings.customPrices = {} end
  for name, text in pairs(settings.customPrices) do
    if type(name) ~= "string" or type(text) ~= "string" then settings.customPrices[name] = nil end
  end
  return settings.customPrices
end
ns.customPrices = customPrices

local function knownWord(word)
  return SOURCE_ALIASES[word] or customPrices()[word] or (word:match("^db") and word)
end

-- Every source a tree names, for checking. Returns the first unknown word.
local function unknownWord(tree, seen)
  if type(tree) ~= "table" or tree[1] == "num" then return nil end
  if tree[1] == "src" then
    local word = tree[2]
    if SOURCE_ALIASES[word] then return nil end
    local custom = customPrices()[word]
    if custom then
      seen = seen or {}
      if seen[word] then return nil end
      seen[word] = true
      local sub = ns.parseFormula(custom)
      return unknownWord(sub, seen)
    end
    -- TSM price sources are looked up live while TSM is loaded.
    if word:match("^db") or word == "auctioningopmin" then return nil end
    return word
  end
  if tree[1] == "call" then
    for _, a in ipairs(tree[3]) do local w = unknownWord(a, seen); if w then return w end end
    return nil
  end
  return unknownWord(tree[2], seen) or unknownWord(tree[3], seen)
end

-- Checks a formula: true, or false and why.
function ns.checkFormula(text)
  local tree, err = ns.parseFormula(text)
  if not tree then return false, err end
  local word = unknownWord(tree)
  if word then return false, string.format(L("Unknown price '%s'. Use market, safemarket, cost, vendorfloor... or a custom price."), word) end
  return true
end

function ns.isBuiltinPrice(name) return SOURCE_ALIASES[name] ~= nil or FUNCTIONS[name] ~= nil end

local function validName(name)
  return type(name) == "string" and name:match("^[%a_][%w_]*$") and #name <= 32
end

-- Adds, changes or (text nil / "delete") removes a custom price. Returns true or false and why.
function ns.setCustomPrice(name, text)
  name = type(name) == "string" and name:lower() or nil
  if not validName(name) then return false, L("A custom price name is one word of letters and digits, such as myfloor.") end
  if SOURCE_ALIASES[name] or FUNCTIONS[name] then return false, string.format(L("'%s' is already a GoldCandle price."), name) end
  local prices = customPrices()
  if text == nil or text == "" or text == "delete" or text == "remove" then
    prices[name] = nil
    cache = {}
    return true
  end
  local old = prices[name]
  prices[name] = text
  local ok, err = ns.checkFormula(text)
  if ok then
    -- A custom price that names itself, directly or through another, never ends.
    local tree = ns.parseFormula(text)
    local function loops(t, path)
      if type(t) ~= "table" or t[1] == "num" then return false end
      if t[1] == "src" then
        local sub = prices[t[2]]
        if not sub then return false end
        if path[t[2]] then return true end
        path[t[2]] = true
        local r = loops(ns.parseFormula(sub), path)
        path[t[2]] = nil
        return r
      end
      if t[1] == "call" then for _, a in ipairs(t[3]) do if loops(a, path) then return true end end return false end
      return loops(t[2], path) or loops(t[3], path)
    end
    if loops(tree, { [name] = true }) then ok, err = false, L("A custom price cannot use itself.") end
  end
  if not ok then prices[name] = old; return false, err end
  return true
end

-- Evaluating --------------------------------------------------------------------------------------------------------

local function tsmValue(word, id)
  -- TSM gives sale rate and sold per day in thousandths when read as prices; regionDemand reads them right.
  if word == "dbregionsalerate" or word == "dbregionsoldperday" then
    local rate, perDay = ns.regionDemand(id)
    if word == "dbregionsalerate" then return rate end
    return perDay
  end
  local api = TSM_API
  if type(api) ~= "table" or type(api.GetCustomPriceValue) ~= "function" then return nil end
  local ok, value = pcall(api.GetCustomPriceValue, word, "i:" .. tostring(id))
  if ok and type(value) == "number" and not ns.secret(value) and value > 0 then return value end
  return nil
end

local function positive(v) return type(v) == "number" and v > 0 and v or nil end

-- One item's base prices, worked out once per evaluation and only when a formula asks.
local BASE = {
  market = function(id) local c = ns.priceConfidence(id); return not c.stale and c.market or nil end,
  historical = function(id) return ns.historical(id) end,
  safemarket = function(id) return ns.safeMarket(id) end,
  lowest = function(id)
    local c = ns.priceConfidence(id)
    if c.stale then return nil end
    return c.min or ns.minBuyout(id)
  end,
  vendorsell = function(id) local v = ns.vendorSell(id); return v end,
  vendorbuy = function(id)
    local store = ns.craftStore and ns.craftStore()
    return store and positive(store.merchant[id]) or nil
  end,
  vendorfloor = function(id) return ns.vendorFloor(id) end,
  cost = function(id) return ns.costBasis and ns.costBasis(id) or nil end,
  disenchant = function(id) return ns.disenchantValue and select(1, ns.disenchantValue(id)) or nil end,
  craftcost = function(id)
    if not ns.craftCost then return nil end
    local ok, value = pcall(ns.craftCost, id)
    return ok and positive(value) or nil
  end,
  app = function(id) local row = ns.companionQuote and ns.companionQuote(id); return row and positive(row[2]) end,
  appmin = function(id) local row = ns.companionQuote and ns.companionQuote(id); return row and positive(row[1]) end,
  appavg = function(id) local row = ns.companionQuote and ns.companionQuote(id); return row and positive(row[4]) end,
}

local function evaluate(tree, ctx, depth)
  if depth > MAX_DEPTH then return nil end
  local kind = tree[1]
  if kind == "num" then return tree[2] end
  if kind == "src" then
    local word = tree[2]
    local alias = SOURCE_ALIASES[word]
    if alias == "floor" or alias == "normal" or alias == "max" then return ctx.prices and ctx.prices[alias] or nil end
    if alias then
      if ctx.values[alias] == nil then
        local ok, v = pcall(BASE[alias], ctx.id)
        ctx.values[alias] = ok and type(v) == "number" and v > 0 and v or false
      end
      return ctx.values[alias] or nil
    end
    local custom = customPrices()[word]
    if custom then
      local sub = ns.parseFormula(custom)
      return sub and evaluate(sub, ctx, depth + 1) or nil
    end
    return tsmValue(word, ctx.id)
  end
  if kind == "neg" then local v = evaluate(tree[2], ctx, depth); return v and -v or nil end
  if kind == "call" then
    local name, args = tree[2], tree[3]
    if name == "min" or name == "max" or name == "avg" or name == "first" then
      local best, total, count
      for _, a in ipairs(args) do
        local v = evaluate(a, ctx, depth)
        if v then
          if name == "first" then return v end
          count = (count or 0) + 1
          total = (total or 0) + v
          if not best or (name == "min" and v < best) or (name == "max" and v > best) then best = v end
        end
      end
      if name == "avg" then return count and total / count or nil end
      return best
    end
    if name == "round" or name == "roundup" or name == "rounddown" then
      local v = evaluate(args[1], ctx, depth)
      if not v then return nil end
      local step = args[2] and evaluate(args[2], ctx, depth) or 1
      if not step or step <= 0 then step = 1 end
      local q = v / step
      if name == "roundup" then q = math.ceil(q) elseif name == "rounddown" then q = math.floor(q) else q = math.floor(q + 0.5) end
      return q * step
    end
    if name == "check" then
      local v = evaluate(args[1], ctx, depth)
      if v and v > 0 then return args[2] and evaluate(args[2], ctx, depth) or v end
      return args[3] and evaluate(args[3], ctx, depth) or nil
    end
    -- ifgt(a, b, then, else)
    local a, b = evaluate(args[1], ctx, depth), args[2] and evaluate(args[2], ctx, depth)
    local yes
    if a and b then
      if name == "ifgt" then yes = a > b elseif name == "ifgte" then yes = a >= b
      elseif name == "iflt" then yes = a < b elseif name == "iflte" then yes = a <= b else yes = a == b end
    end
    if yes then return args[3] and evaluate(args[3], ctx, depth) or nil end
    return args[4] and evaluate(args[4], ctx, depth) or nil
  end
  local a = evaluate(tree[2], ctx, depth)
  if a == nil then return nil end
  local b = evaluate(tree[3], ctx, depth)
  if b == nil then return nil end
  if kind == "+" then return a + b end
  if kind == "-" then return a - b end
  if kind == "*" then return a * b end
  if kind == "/" then if b == 0 then return nil end return a / b end
  return nil
end

-- The value of a formula for one item, in copper (nil when unknown or the formula is wrong).
-- prices: the floor and usual worked out so far, for usual and highest formulas that name them.
function ns.evalFormula(text, id, prices)
  id = ns.itemID(id)
  if not id then return nil end
  local tree = ns.parseFormula(text)
  if not tree then return nil end
  local ok, value = pcall(evaluate, tree, { id = id, values = {}, prices = prices }, 0)
  if not ok or type(value) ~= "number" or value ~= value or value <= 0 or value >= 1e12 then return nil end
  return math.floor(value + 0.5)
end

-- Rules -------------------------------------------------------------------------------------------------------------

-- The formula a rule uses for one price, or nil when the percentages decide.
function ns.ruleFormula(rule, kind)
  local f = type(rule) == "table" and type(rule.formulas) == "table" and rule.formulas[kind]
  return type(f) == "string" and f ~= "" and f or nil
end

-- What the percentages of a rule amount to, written as a formula (shown before you change one).
function ns.formulaOfPercents(rule, kind)
  local function pct(v) return math.floor((v or 0) * 1000 + 0.5) / 10 .. "%" end
  if kind == "floor" then return string.format("max(%s cost / 0.95, %s safemarket, vendorfloor)", pct(rule.floorCost), pct(rule.floorMarket)) end
  if kind == "normal" then return string.format("max(%s cost / 0.95, %s market, %s vendorfloor)", pct(rule.normalCost), pct(rule.normalMarket), pct(rule.normalVendor)) end
  if kind == "max" then return string.format("max(%s cost / 0.95, %s market, %s vendorfloor)", pct(rule.maxCost), pct(rule.maxMarket), pct(rule.maxVendor)) end
  return string.format("max(%s vendorsell, %s safemarket)", pct(rule.buyVendor), pct(rule.buyMarket))
end

-- Sets (text) or clears (nil, "", "clear", "reset") one formula of a rule. Returns true or false and why.
function ns.setRuleFormula(name, kind, text)
  if ns.unsupportedSchema and ns.unsupportedSchema() then return false, L("Saved data uses a newer GoldCandle version.") end
  local rule = ns.db().rules[name]
  if not rule then return false, L("No rule with that name.") end
  if kind == "usual" then kind = "normal" elseif kind == "highest" then kind = "max" end
  if not KIND_LABEL[kind] then return false, L("Use floor, usual, highest or buy.") end
  if text == nil or text == "" or text == "clear" or text == "reset" then
    if type(rule.formulas) == "table" then rule.formulas[kind] = nil; if not next(rule.formulas) then rule.formulas = nil end end
    return true
  end
  local ok, err = ns.checkFormula(text)
  if not ok then return false, err end
  if type(rule.formulas) ~= "table" then rule.formulas = {} end
  rule.formulas[kind] = text
  return true
end

-- Drops formulas that no longer read (saved by hand or by a newer version), keeping them for recovery.
function ns.cleanRuleFormulas(db)
  for name, rule in pairs(db.rules) do
    if type(rule) == "table" and rule.formulas ~= nil then
      if type(rule.formulas) ~= "table" then
        rule.formulas = nil
      else
        for kind, text in pairs(rule.formulas) do
          if not KIND_LABEL[kind] or type(text) ~= "string" or not ns.parseFormula(text) then
            if type(db.recovery) ~= "table" then db.recovery = {} end
            db.recovery["formula." .. tostring(name) .. "." .. tostring(kind)] = text
            rule.formulas[kind] = nil
          end
        end
        if not next(rule.formulas) then rule.formulas = nil end
      end
    end
  end
end

-- Slash commands: /gc formula <rule> <floor|usual|highest|buy> <formula|clear>, /gc formula test <formula> [item],
-- /gc customprice <name> <formula|delete>, /gc customprices.
function ns.formulaCommand(args, rest)
  local sub = (args[2] or ""):lower()
  if sub == "" or sub == "help" then
    ns.tell(L("/gc formula <rule> <floor||usual||highest||buy> <formula> sets a price formula; 'clear' goes back to the percentages."))
    ns.tell(L("/gc formula test <formula> shows what it gives the preview item. /gc customprice <name> <formula> names your own price."))
    ns.tell(L("Prices: market, historical, safemarket, lowest, vendorsell, vendorfloor, cost, disenchant, craftcost, app, appavg; functions: min, max, avg, first, round, check, ifgt."))
    return
  end
  if sub == "test" then
    local text = rest:match("^%S+%s+%S+%s+(.+)$") or ""
    local ok, err = ns.checkFormula(text)
    if not ok then ns.tell(err); return end
    local id = ns.previewItem and ns.previewItem()
    if not id then ns.tell(L("The formula reads well. Drop an item on the Settings tab to preview it.")); return end
    local value = ns.evalFormula(text, id)
    ns.tell(ns.itemName(id) .. ": " .. (value and ns.money(value) or L("not known yet")))
    return
  end
  -- The rule name may have spaces ("TSM: Best Flip"): the kind word splits it from the formula.
  local words = {}
  for w in rest:gmatch("%S+") do words[#words + 1] = w end
  for k = 3, #words do
    local kind = words[k]:lower()
    if kind == "floor" or kind == "usual" or kind == "normal" or kind == "highest" or kind == "max" or kind == "buy" then
      local typed = table.concat(words, " ", 2, k - 1)
      local name
      for existing in pairs(ns.db().rules) do if existing:lower() == typed:lower() then name = existing end end
      if not name then ns.tell(L("No rule with that name.")); return end
      local text = table.concat(words, " ", k + 1)
      local ok, err = ns.setRuleFormula(name, kind, text)
      if ok then
        ns.tell(string.format(L("%s, %s: %s"), name, L(KIND_LABEL[kind == "usual" and "normal" or kind == "highest" and "max" or kind]), ns.ruleFormula(ns.db().rules[name], kind == "usual" and "normal" or kind == "highest" and "max" or kind) or L("percentages")))
        if ns.refresh then ns.refresh() end
      else
        ns.tell(err)
      end
      return
    end
  end
  ns.tell(L("/gc formula <rule> <floor||usual||highest||buy> <formula> sets a price formula; 'clear' goes back to the percentages."))
end

function ns.customPriceCommand(args, rest)
  local name = args[2]
  if not name then
    local names = {}
    for n in pairs(customPrices()) do names[#names + 1] = n end
    table.sort(names)
    if #names == 0 then ns.tell(L("No custom prices yet. /gc customprice <name> <formula> adds one.")) end
    for _, n in ipairs(names) do ns.tell(n .. " = " .. customPrices()[n]) end
    return
  end
  local text = rest:match("^%S+%s+%S+%s+(.+)$")
  local ok, err = ns.setCustomPrice(name, text)
  if not ok then ns.tell(err); return end
  local value = customPrices()[name:lower()]
  ns.tell(value and (name:lower() .. " = " .. value) or string.format(L("%s removed."), name:lower()))
  if ns.refresh then ns.refresh() end
end
