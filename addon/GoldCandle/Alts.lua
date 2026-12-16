-- Alts: what each of your characters is up to, kept as you play them: level, rested experience,
-- where they are, professions and their ranks (no profession window needed), gold, and what
-- waits in their mail and on the auction house.
local _, ns = ...
local L = ns.L

local function number(v, lo) return not ns.secret(v) and type(v) == "number" and v >= (lo or 0) and v < math.huge end
local function text(v) return not ns.secret(v) and type(v) == "string" and v ~= "" and v or nil end

function ns.recordCharacter()
  local c = ns.char()
  local level = UnitLevel and UnitLevel("player")
  if number(level, 1) then c.level = level end
  local rested = GetXPExhaustion and GetXPExhaustion()
  local xpMax = UnitXPMax and UnitXPMax("player")
  c.rested = number(rested) and number(xpMax, 1) and math.floor(100 * rested / xpMax + 0.5) or nil
  local zone = (GetRealZoneText and text(GetRealZoneText())) or (GetZoneText and text(GetZoneText()))
  if zone then c.zone = zone end
  c.seen = ns.now()
  -- Professions and their ranks straight from the spellbook, so the level route knows the rank
  -- without the profession window.
  if GetProfessions and GetProfessionInfo then
    c.prof = type(c.prof) == "table" and c.prof or {}
    local seen = {}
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
        end
      end
    end
    c.profSeen = seen
  end
end

for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_LEVEL_UP", "UPDATE_EXHAUSTION", "ZONE_CHANGED_NEW_AREA", "SKILL_LINES_CHANGED", "PLAYER_LOGOUT" }) do
  ns.on(event, function() pcall(ns.recordCharacter) end)
end

-- One row per character of this realm and faction, richest first.
function ns.altsReport()
  local out = {}
  for _, ch in ipairs(ns.myCharacters()) do
    local c = ns.db().chars[ch.key]
    if type(c) == "table" then
      local profs = {}
      for name, p in pairs(type(c.prof) == "table" and c.prof or {}) do
        if type(p) == "table" and p.rank and (type(c.profSeen) ~= "table" or c.profSeen[name]) then
          profs[#profs + 1] = { name = name, rank = p.rank, max = p.max }
        end
      end
      table.sort(profs, function(a, b) return a.rank > b.rank end)
      local mail, expiring = 0, 0
      local inbox = type(c.inbox) == "table" and type(c.inbox.mails) == "table" and c.inbox.mails or {}
      for _, m in ipairs(inbox) do
        mail = mail + 1
        if type(m.exp) == "number" and m.exp - ns.now() < 3 * 86400 then expiring = expiring + 1 end
      end
      local auctions = type(c.listings) == "table" and type(c.listings.list) == "table" and #c.listings.list or 0
      out[#out + 1] = { key = ch.key, name = ch.name, class = c.class, level = c.level, rested = c.rested, zone = c.zone,
        seen = c.seen, money = c.money, profs = profs, mail = mail, expiring = expiring, auctions = auctions }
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
