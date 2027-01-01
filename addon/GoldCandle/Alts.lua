-- Alts: what each of your characters is up to, kept as you play them: level, rested experience,
-- where they are, professions and their ranks (no profession window needed), gold, and what
-- waits in their mail and on the auction house.
local _, ns = ...
local L = ns.L

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end
local function text(v) return not ns.secret(v) and type(v) == "string" and v ~= "" and v or nil end

local rechecking = false
-- `leaving`: the character is logging out, when the game already answers "no professions" and "no rested experience".
-- `sure`: a second look some seconds later, so no professions at all is the truth.
function ns.recordCharacter(leaving, sure)
  local c = ns.char()
  local level = UnitLevel and UnitLevel("player")
  if number(level, 1) then c.level = level end
  local rested = GetXPExhaustion and GetXPExhaustion()
  local xpMax = UnitXPMax and UnitXPMax("player")
  if number(rested) and number(xpMax, 1) then c.rested = math.floor(100 * rested / xpMax + 0.5)
  elseif not leaving then c.rested = nil end
  local zone = (GetRealZoneText and text(GetRealZoneText())) or (GetZoneText and text(GetZoneText()))
  if zone then c.zone = zone end
  c.seen = ns.now()
  -- Professions and their ranks straight from the spellbook, so the level route knows the rank
  -- without the profession window.
  if GetProfessions and GetProfessionInfo then
    c.prof = type(c.prof) == "table" and c.prof or {}
    local seen, whole = {}, true
    -- GetProfessions returns prof1, prof2, archaeology, fishing, cooking: any of them may be nil.
    local list = { GetProfessions() }
    for i = 1, 6 do
      local index = list[i]
      if number(index, 1) then
        local name, _, rank, max = GetProfessionInfo(index)
        name = text(name)
        if name then
          seen[name] = true
          local p = type(c.prof[name]) == "table" and c.prof[name] or {}
          if number(rank) then p.rank = rank end
          if number(max) then p.max = max end
          c.prof[name] = p
        else
          whole = false
        end
      end
    end
    if next(seen) then
      -- A profession the game could not name this time is not a dropped one.
      if not whole then for name in pairs(type(c.profSeen) == "table" and c.profSeen or {}) do seen[name] = true end end
      c.profSeen, c.noProf = seen, nil
    elseif sure and whole then
      c.profSeen, c.noProf = nil, true
    elseif not leaving and not c.noProf and not rechecking then
      -- Nothing: a character with no profession, or the game has not loaded them yet. Look again before believing it.
      rechecking = true
      ns.after(10, function() rechecking = false; pcall(ns.recordCharacter, false, true) end)
    end
  end
end

for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_LEVEL_UP", "UPDATE_EXHAUSTION", "ZONE_CHANGED_NEW_AREA", "SKILL_LINES_CHANGED", "PLAYER_LOGOUT" }) do
  ns.on(event, function() pcall(ns.recordCharacter, event == "PLAYER_LOGOUT") end)
end

-- One row per character of this realm and faction, richest first.
function ns.altsReport()
  local out = {}
  for _, ch in ipairs(ns.myCharacters()) do
    local c = ns.db().chars[ch.key]
    if type(c) == "table" then
      local profs = {}
      -- An empty list is what earlier versions left at logout: the saved ranks still stand.
      local current = type(c.profSeen) == "table" and next(c.profSeen) and c.profSeen or nil
      for name, p in pairs(type(c.prof) == "table" and c.prof or {}) do
        if type(p) == "table" and p.rank and not c.noProf and (not current or current[name]) then
          profs[#profs + 1] = { name = name, rank = p.rank, max = p.max }
        end
      end
      table.sort(profs, function(a, b) return a.rank > b.rank end)
      local mail, expiring = 0, 0
      local inbox = type(c.inbox) == "table" and type(c.inbox.mails) == "table" and c.inbox.mails or {}
      for _, m in ipairs(inbox) do
        if not ns.mailGone(m) then
          mail = mail + 1
          if type(m.exp) == "number" and m.exp - ns.now() < 3 * 86400 then expiring = expiring + 1 end
        end
      end
      local auctions = type(c.listings) == "table" and type(c.listings.list) == "table" and #c.listings.list or 0
      out[#out + 1] = { key = ch.key, name = ch.name, class = c.class, level = c.level, rested = c.rested, zone = c.zone,
        seen = c.seen, money = c.money, profs = profs, mail = mail, expiring = expiring, auctions = auctions,
        other = c.other, placeholder = c.placeholder }
    end
  end
  table.sort(out, function(a, b)
    if (a.money or 0) ~= (b.money or 0) then return (a.money or 0) > (b.money or 0) end
    return a.name < b.name
  end)
  return out
end

-- "Blacksmithing 89, Mining 120" with the first three letters when space is short.
function ns.profText(profs, short)
  local parts = {}
  for _, p in ipairs(profs or {}) do
    local name = short and (p.name:sub(1, 4) .. ".") or p.name
    parts[#parts + 1] = name .. " " .. p.rank
  end
  return #parts > 0 and table.concat(parts, ", ") or L("no profession")
end

-- Other WoW accounts (the Guilded companion writes AddOns\GoldCandleData\Accounts.lua): their characters join this
-- account's list at login, marked other = "<account>", so their stock counts, they show in Ledger > Alts and at the
-- mailbox. Characters the game has a folder for but GoldCandle never saw are listed by name (placeholder = true).
-- Entries from an earlier merge that the companion no longer lists are removed; this account's own never are.
function ns.mergeOtherAccounts(data)
  data = data or GoldCandleOtherAccounts
  if type(data) ~= "table" or type(data.chars) ~= "table" then return 0 end
  local chars = ns.db().chars
  -- Another account's GoldCandle may still file its characters under their last names (Core.lua fixNameRealms).
  local others = ns.copy(data.chars)
  ns.renameCharacters(others, (ns.nameRealmKeys(others, ns.realmName())))
  ns.renameCharacters(others, ns.sameHouseKeys(others, data.names))
  for key, c in pairs(chars) do
    if type(c) == "table" and (c.placeholder or (c.other and not others[key])) then chars[key] = nil end
  end
  local added = 0
  for key, c in pairs(others) do
    local mine = chars[key]
    if type(key) == "string" and type(c) == "table" and type(c.account) == "string" and (type(mine) ~= "table" or mine.other) then
      local copy = ns.copy(c)
      copy.other, copy.account, copy.placeholder = c.account, nil, nil
      chars[key] = copy
      added = added + 1
    end
  end
  -- Names only: a character the game knows on this PC that no GoldCandle saw. (0.6.2) The game's folder names
  -- write a Forever name with a dash ("Lebowski-Holyroller"); it is kept with the space, as the mail box and the
  -- rest of GoldCandle write it, so the mailbox list shows "Lebowski Holyroller" and the same character is not listed twice.
  local function known(name)
    local lower = name:lower()
    local keys = { [ns.charKey()] = true }
    for key in pairs(chars) do keys[key] = true end
    for key in pairs(keys) do
      local first = ns.mailName(key:match("^(.-) %- ") or key):lower()
      if first == lower or (not lower:find(" ", 1, true) and first:match("^(%S+)") == lower) then return true end
    end
  end
  for _, n in ipairs(type(data.names) == "table" and data.names or {}) do
    local name = type(n) == "table" and ns.mailName(n.name)
    if type(name) == "string" and name ~= "" and not known(name) then
      chars[name .. " - " .. ns.realmName()] = { other = n.mine and true or n.account, placeholder = true }
      added = added + 1
    end
  end
  return added
end
ns.on("PLAYER_LOGIN", function() pcall(ns.mergeOtherAccounts) end)
