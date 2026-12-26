-- Import from TradeSkillMaster: groups, the posting and buying numbers of their operations,
-- the sales, buys, expired and cancelled history, gold logs and what each alt holds.
-- TSM's saved data is only loaded while TSM is enabled, so the import runs from the game
-- once, and TSM can be turned off afterwards. Importing again adds only what is new.
local _, ns = ...
local L = ns.L

local function uint(value, minimum)
  local number=tonumber(value)
  if number and number>=minimum and number<=1e15 and number%1==0 then return number end
end

-- TSM keys look like "p@<profile>@userData@groups" or "s@<char> - <faction> - <realm>@internalData@money".
local function profiles(tsm)
  local list = {}
  for key, value in pairs(tsm) do
    local profile = type(key) == "string" and key:match("^p@(.-)@userData@items$")
    if profile and type(value) == "table" then
      local n = 0
      for _ in pairs(value) do n = n + 1 end
      local groups = 0
      for _ in pairs(type(tsm["p@" .. profile .. "@userData@groups"]) == "table" and tsm["p@" .. profile .. "@userData@groups"] or {}) do groups = groups + 1 end
      list[#list + 1] = { name = profile, items = n, groups = groups }
    end
  end
  -- The profile with the most items, then the one with the most groups set up.
  table.sort(list, function(a, b)
    if a.items ~= b.items then return a.items > b.items end
    if a.groups ~= b.groups then return a.groups > b.groups end
    return a.name < b.name
  end)
  return list
end
ns.tsmProfiles = profiles

-- Translate only a standalone multiplier. Complex formulas must be reviewed
-- against the original operation, so their source fields stay at safe defaults.
local function percentOf(text, ...)
  if type(text) ~= "string" then return nil end
  local pct, source=text:lower():match("^%s*(%d+%.?%d*)%%%s*([%a%d]+)%s*$")
  if not pct then return nil end
  for i=1,select("#",...) do
    if source==select(i,...) then
      local factor=tonumber(pct)/100
      if factor>=0 and factor<=100 then return factor end
    end
  end
end
ns.percentOf=percentOf

-- Turns a TSM auctioning operation (and the group's shopping operation) into a rule.
function ns.ruleFromTSM(op, shop, base)
  local rule = ns.copy(base or ns.DEFAULT_RULES.Flip)
  if type(op) ~= "table" then return rule end
  local duration = uint(op.duration, 1)
  if duration and duration <= 3 then rule.duration = duration end
  local cap = uint(op.postCap, 1)
  if cap then rule.cap = math.min(cap, 1000) end
  if op.aboveMax == "normalPrice" then rule.above = "normal" elseif op.aboveMax == "maxPrice" then rule.above = "max" end
  local threshold = type(op.cancelRepostThreshold) == "string" and op.cancelRepostThreshold or nil
  local gain = threshold and (ns.parseMoney(threshold) or ns.parseMoney(threshold:lower():match("(%d+[gsc][%dgsc]*)") or ""))
  if gain then rule.repostGain = gain end
  -- "max(5s, 5% safemarket)": the money part is the least gain, the percent part a share of market.
  local share = threshold and percentOf(threshold, "safemarket", "dbmarket")
  if threshold and not share then
    local pct = tonumber(threshold:lower():match("(%d+%.?%d*)%%%s*safemarket") or threshold:lower():match("(%d+%.?%d*)%%%s*dbmarket") or "")
    if pct and pct <= 100 then share = pct / 100 end
  end
  if share then rule.repostMarket = share elseif gain then rule.repostMarket = 0 end
  rule.floorCost = percentOf(op.minPrice, "costbasis", "smartavgbuy") or rule.floorCost
  rule.floorMarket = percentOf(op.minPrice, "safemarket", "dbmarket") or rule.floorMarket
  rule.normalCost = percentOf(op.normalPrice, "costbasis", "smartavgbuy") or rule.normalCost
  rule.normalMarket = percentOf(op.normalPrice, "dbmarket", "minprice") or rule.normalMarket
  rule.normalVendor = percentOf(op.normalPrice, "vendorfloor") or rule.normalVendor
  rule.maxCost = percentOf(op.maxPrice, "costbasis", "smartavgbuy") or rule.maxCost
  rule.maxMarket = percentOf(op.maxPrice, "dbmarket", "minprice") or rule.maxMarket
  rule.maxVendor = percentOf(op.maxPrice, "vendorfloor", "vendorsell") or rule.maxVendor
  -- The exact price strings come over as formulas (Formula.lua), so the rule prices like TSM did; the percentages
  -- above stay as the fallback for an item a formula cannot price.
  local formulas = {}
  local function exact(kind, text)
    if type(text) == "string" and text:match("%S") and ns.parseFormula and ns.parseFormula(text) then formulas[kind] = text end
  end
  exact("floor", op.minPrice)
  exact("normal", op.normalPrice)
  exact("max", op.maxPrice)
  if type(shop) == "table" then exact("buy", shop.maxPrice) end
  if next(formulas) then rule.formulas = formulas end
  if type(shop) == "table" then
    rule.buyMarket = percentOf(shop.maxPrice, "safemarket", "minprice", "dbmarket") or rule.buyMarket
    rule.buyVendor = percentOf(shop.maxPrice, "vendorsell") or rule.buyVendor
    local text = type(shop.maxPrice) == "string" and shop.maxPrice:lower() or ""
    local rate = tonumber(text:match("dbregionsalerate%s*,%s*([%d%.]+)"))
    local perDay = tonumber(text:match("dbregionsoldperday%s*,%s*([%d%.]+)"))
    if rate then rule.buyRate = rate end
    if perDay then rule.buyPerDay = perDay end
  end
  return rule
end

local function parseCSV(text)
  if type(text)~="string" or #text>16*1024*1024 then return {} end
  local records, header, row, field = {}, nil, {}, {}
  local quoted, i = false, 1
  local function pushField()
    row[#row+1]=table.concat(field)
    field={}
  end
  local function pushRow()
    pushField()
    if not header then
      header=row
    elseif #row==#header then
      local record={}
      for k,name in ipairs(header) do record[name]=row[k] end
      records[#records+1]=record
    end
    row={}
  end
  while i<=#text do
    local ch=text:sub(i,i)
    if quoted then
      if ch=='"' then
        if text:sub(i+1,i+1)=='"' then field[#field+1]=ch; i=i+1
        else quoted=false end
      else field[#field+1]=ch end
    elseif ch=='"' and #field==0 then quoted=true
    elseif ch=="," then pushField()
    elseif ch=="\n" then pushRow()
    elseif ch~="\r" then field[#field+1]=ch end
    i=i+1
  end
  if not quoted and (#row>0 or #field>0) then pushRow() end
  return records
end
ns.parseCSV=parseCSV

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

local function stage(profileName, tsm, replace)
  tsm = tsm or TradeSkillMasterDB
  if type(tsm) ~= "table" then
    return nil, "missing"
  end
  local current=ns.db()
  local db={}
  for _, field in ipairs({"rules","groups","items","ledger","gold","chars","settings"}) do
    db[field]=ns.copy(current[field])
  end
  local list = profiles(tsm)
  local profile
  for _, p in ipairs(list) do if profileName and p.name:lower() == profileName:lower() then profile = p.name end end
  if profileName and not profile then return nil,"profile" end
  profile = profile or (list[1] and list[1].name)
  if not profile then return nil,"empty" end
  local result = { profile = profile, groups = 0, items = 0, rules = 0, sales = 0, buys = 0, expired = 0, cancelled = 0, chars = 0, conflicts = 0, skipped = 0, approximated = 0 }

  local function object(value) return type(value)=="table" and value or {} end
  local ops=object(tsm["p@"..profile.."@userData@operations"])
  local auctioning, shopping=object(ops.Auctioning),object(ops.Shopping)
  local groups=object(tsm["p@"..profile.."@userData@groups"])
  local ruleNames={}
  for path,g in pairs(groups) do
    if type(path)=="string" and path~="" and type(g)=="table" then
      local opName,shopName=object(g.Auctioning)[1],object(g.Shopping)[1]
      local auction=type(opName)=="string" and auctioning[opName]
      local shop=type(shopName)=="string" and shopping[shopName]
      local ruleName
      if type(auction)=="table" and not opName:match("^#") then
        ruleName="TSM: "..opName
        if type(shop)=="table" then ruleName=ruleName.." / "..shopName end
        if not ruleNames[ruleName] then
          ruleNames[ruleName]=true
          local base=opName:lower():find("gear",1,true) and ns.DEFAULT_RULES.Gear or ns.DEFAULT_RULES.Flip
          for _, value in ipairs({auction.minPrice or "", auction.normalPrice or "", auction.maxPrice or "",
            type(shop)=="table" and shop.maxPrice or ""}) do
            if type(value)=="string" and value~="" and not percentOf(value,"costbasis","smartavgbuy","safemarket",
              "dbmarket","minprice","vendorsell","vendorfloor") then result.approximated=result.approximated+1 end
          end
          if not db.rules[ruleName] or replace then
            db.rules[ruleName]=ns.ruleFromTSM(auction,shop,base)
            result.rules=result.rules+1
          else result.conflicts=result.conflicts+1 end
        end
      end
      if not db.groups[path] then
        local gear=path:lower():find("gear",1,true) or path:lower():find("recipe",1,true)
        db.groups[path]={rule=ruleName or (gear and "Gear" or "Flip")}
        result.groups=result.groups+1
      elseif db.groups[path].starter then
        -- A shipped starter group with the same path: TSM's own setup takes it over.
        db.groups[path]={rule=ruleName or db.groups[path].rule}
      elseif ruleName and db.groups[path].rule~=ruleName then
        result.conflicts=result.conflicts+1
        if replace then db.groups[path].rule=ruleName end
      end
    end
  end
  local function addItem(key,path)
    local previous=db.items[key]
    local previousGroup=previous and db.groups[previous]
    if previousGroup and previousGroup.starter then previous=nil end
    if previous and previous~=path then
      result.conflicts=result.conflicts+1
      if not replace then return end
    end
    if not previous then result.items=result.items+1 end
    db.items[key]=path
    if not db.groups[path] then db.groups[path]={rule="Flip"}; result.groups=result.groups+1 end
  end
  for itemString,path in pairs(object(tsm["p@"..profile.."@userData@items"])) do
    local key=ns.itemKey(itemString)
    if key and type(path)=="string" and path~="" then addItem(key,path)
    else result.skipped=result.skipped+1 end
  end
  -- TSM custom price sources come over as custom prices. GoldCandle's own safemarket, vendorfloor and costbasis
  -- already work the same way (and follow its tuning), so those names stay GoldCandle's.
  if type(db.settings.customPrices) ~= "table" then db.settings.customPrices = {} end
  for name, text in pairs(object(tsm["g@ @userData@customPriceSources"])) do
    if type(name) == "string" and type(text) == "string" and name:match("^[%a_][%w_]*$") and #name <= 32 and #text <= 400 then
      local lower = name:lower()
      if not (ns.isBuiltinPrice and ns.isBuiltinPrice(lower)) and (replace or not db.settings.customPrices[lower]) and ns.parseFormula and ns.parseFormula(text) then
        db.settings.customPrices[lower] = text
        result.customPrices = (result.customPrices or 0) + 1
      end
    end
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
      for itemString, path in pairs(object(tsm["p@" .. other.name .. "@userData@items"])) do
        local key = ns.itemKey(itemString)
        local held = key and db.items[key]
        if held and db.groups[held] and db.groups[held].starter then held = nil end
        if key and type(path) == "string" and path ~= "" and not held then
          addItem(key, sameGroup(path))
          result.extra = (result.extra or 0) + 1
        end
      end
    end
  end

  -- History: added once, whatever the number of imports.
  local seen, encountered = {}, {}
  for kind, rows in pairs(db.ledger) do
    for _, r in ipairs(rows) do
      local k=rowKey(kind,r)
      seen[k]=(seen[k] or 0)+1
    end
  end
  local imported = {}
  local function take(kind, row)
    local k = rowKey(kind, row)
    encountered[k]=(encountered[k] or 0)+1
    if encountered[k]<=(seen[k] or 0) then return end
    imported[kind] = imported[kind] or {}
    table.insert(imported[kind], row)
    result[kind] = result[kind] + 1
  end
  local charOf = {}
  for key in pairs(tsm) do
    local scope = type(key) == "string" and key:match("^s@(.-)@internalData@")
    if scope then local ck, _, name = tsmCharKey(scope); charOf[name or scope] = ck end
  end
  local realm=(current.settings and current.settings.realm) or "Unknown"
  local function char(name)
    if not name or name == "" then return nil end
    return charOf[name] or (name .. " - " .. realm)
  end
  for key, value in pairs(tsm) do
    local kind = type(key) == "string" and key:match("^r@.-@internalData@csv(%a+)$")
    local target = ({ Sales = "sales", Buys = "buys", Expired = "expired", Cancelled = "cancelled" })[kind or ""]
    if target then
      for _, r in ipairs(parseCSV(value)) do
        local id=uint(ns.itemID(r.itemString),1)
        local quantity, stamp=uint(r.quantity,1),uint(r.time,1)
        local money=target=="sales" or target=="buys"
        local price=not money and 0 or uint(r.price,0)
        if id and quantity and stamp and price then
          local row={i=id,q=quantity,c=char(r.player),t=stamp}
          if money then row.p,row.o,row.s=price,r.otherPlayer,r.source end
          take(target,row)
        else result.skipped=result.skipped+1 end
      end
    end
  end
  for kind, rows in pairs(imported) do
    local all = db.ledger[kind]
    for _, r in ipairs(rows) do all[#all + 1] = r end
    table.sort(all, function(a, b) return (a.t or 0) < (b.t or 0) end)
    local limit=ns.ledgerLimit or 20000
    if #all>limit then
      local kept={}
      for j=#all-limit+1,#all do kept[#kept+1]=all[j] end
      db.ledger[kind]=kept
    end
  end

  -- Items bought and sold again (a flip) that no group holds: one group, so post and cancel scans see them.
  -- Their rule: the non-gear rule most groups use.
  local function flipRule()
    local count, top, best = {}, 0, "Flip"
    for _, g in pairs(db.groups) do
      local r = g.rule
      -- GoldCandle's own starter groups do not vote: the imported TSM groups decide.
      if type(r) == "string" and not g.starter and not r:lower():find("gear", 1, true) then
        count[r] = (count[r] or 0) + 1
        if count[r] > top then top, best = count[r], r end
      end
    end
    return best
  end
  local bought, sold = {}, {}
  for _, r in ipairs(db.ledger.buys) do if r.i then bought[r.i] = true end end
  for _, r in ipairs(db.ledger.sales) do if r.i then sold[r.i] = true end end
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
      local c=db.chars[ck] or {}
      db.chars[ck]=c
      if not c.name then c.name, c.realm, c.faction = name, realm, faction; result.chars = result.chars + 1 end
      if field == "goldLog" then
        for _, r in ipairs(parseCSV(value)) do
          local minute,copper=uint(r.minute,1),uint(r.copper,0)
          if minute and copper then ns.recordGold(ck,copper,minute*60,db) end
        end
      elseif field == "money" and uint(value,0) and not c.seen then
        c.money = value
      elseif not c.seen and type(value) == "table" then
        local where = ({ bagQuantity = "bags", bankQuantity = "bank", reagentBankQuantity = "bank", mailQuantity = "mail", auctionQuantity = "auctions" })[field]
        if where then
          if not touched[ck .. where] then touched[ck .. where] = true; c[where] = {} end
          for itemString, qty in pairs(value) do
            local id = ns.itemID(itemString)
            if uint(id,1) and uint(qty,0) then c[where][id] = (c[where][id] or 0) + qty end
          end
        end
      end
    end
  end

  return {result=result, db=db}
end

local approvedPlans=setmetatable({}, {__mode="k"})
function ns.previewTSM(profileName, tsm)
  tsm=tsm or TradeSkillMasterDB
  local ok, staged, reason=pcall(stage,profileName,tsm,false)
  if not ok then return nil,"invalid" end
  if not staged then return nil,reason end
  local plan={result=staged.result}
  approvedPlans[plan]={tsm=tsm,profile=staged.result.profile}
  return plan
end

function ns.commitTSM(plan,replace)
  local source=approvedPlans[plan]
  if not source then return nil,"preview" end
  local ok, staged, reason=pcall(stage,source.profile,source.tsm,replace==true)
  if not ok then return nil,"invalid" end
  if not staged then return nil,reason end
  local db=ns.db()
  staged.db.settings.importedTSM=ns.now()
  for field,value in pairs(staged.db) do db[field]=value end
  approvedPlans[plan]=nil
  if ns.pendingTSM==plan then ns.pendingTSM=nil end
  local result=staged.result
  ns.tell(string.format(L("Imported from TSM profile %s: %d groups, %d items, %d rules, %d sales, %d buys, %d expired, %d cancelled."),
    result.profile,result.groups,result.items,result.rules,result.sales,result.buys,result.expired,result.cancelled))
  if (result.customPrices or 0) > 0 then ns.tell(string.format(L("%d TSM custom prices came over (Settings > Custom prices)."), result.customPrices)) end
  if ns.refresh then ns.refresh() end
  return result
end

-- Why there is nothing to import, in words.
function ns.importProblem(reason)
  if reason=="missing" then
    return L("TradeSkillMaster's data is not loaded. Enable TradeSkillMaster, log in, run /gc import, then you can disable it.")
  end
  return L("No TradeSkillMaster groups found.")
end

function ns.importTSM(profileName,tsm)
  local plan,reason=ns.previewTSM(profileName,tsm)
  ns.pendingTSM=plan
  if plan and ns.openImportPreview then
    ns.openImportPreview(plan)
  elseif not plan then
    ns.tell(ns.importProblem(reason))
  end
  return plan,reason
end
