-- Auctions: every character's listings (saved each time a character visits the auction house),
-- which ones someone undercut since, when they run out, and a sound when one sells.
local _, ns = ...
local L = ns.L

-- One row per listing: { key, id, q, p, link, exp, state }. state: "under" (someone lists it
-- cheaper), "lowest", "unknown" (no price seen since it was listed), "sold" (gold on its way).
function ns.allListings(onlyKey)
  local out, nowT = {}, ns.now()
  -- Your own prices: the cheapest listing being yours is no undercut.
  local mine = {}
  for _, c in pairs(ns.db().chars) do
    local list = type(c) == "table" and type(c.listings) == "table" and c.listings.list
    for _, a in ipairs(type(list) == "table" and list or {}) do
      if type(a) == "table" and a.id and a.p then mine[a.id .. ":" .. a.p] = true end
    end
  end
  for key, c in pairs(ns.db().chars) do
    local saved = type(c) == "table" and type(c.listings) == "table" and c.listings
    if saved and (not onlyKey or onlyKey == key) then
      for _, a in ipairs(type(saved.list) == "table" and saved.list or {}) do
        if type(a) == "table" and a.id then
          local row = { key = key, id = a.id, q = a.q or 1, p = a.p, link = a.link, exp = a.exp, at = saved.at }
          local e = ns.priceEntry(a.id)
          if not e or not e.seen or e.seen < (saved.at or 0) - 3600 or not a.p then row.state = "unknown"
          elseif e.min and e.min < a.p and mine[a.id .. ":" .. e.min] then row.state = "lowest"
          -- Random suffixes and bonuses: the lowest price can be another version's, so it says nothing about this one.
          elseif e.min and e.min < a.p and a.link and ns.variant(a.link) and ns.variant(a.link) ~= ns.variant("item:" .. a.id) then row.state = "unknown"
          elseif e.min and e.min < a.p then row.state, row.lowest = "under", e.min
          else row.state = "lowest" end
          if row.exp and row.exp <= nowT then row.state = "ended" end
          out[#out + 1] = row
        end
      end
      for _, a in ipairs(type(saved.sold) == "table" and saved.sold or {}) do
        out[#out + 1] = { key = key, id = a.id, q = a.q or 1, p = a.p, state = "sold", at = saved.at }
      end
    end
  end
  local ORDER = { under = 1, ended = 2, sold = 3, unknown = 4, lowest = 5 }
  table.sort(out, function(a, b)
    if ORDER[a.state] ~= ORDER[b.state] then return ORDER[a.state] < ORDER[b.state] end
    if (a.exp or math.huge) ~= (b.exp or math.huge) then return (a.exp or math.huge) < (b.exp or math.huge) end
    return (a.id or 0) < (b.id or 0)
  end)
  return out
end

function ns.listingTotals()
  local t = { count = 0, value = 0, under = 0, sold = 0 }
  for _, r in ipairs(ns.allListings()) do
    if r.state == "sold" then t.sold = t.sold + 1
    elseif r.state ~= "ended" then
      t.count = t.count + 1
      t.value = t.value + (r.p or 0) * (r.q or 1)
      if r.state == "under" then t.under = t.under + 1 end
    end
  end
  return t
end

-- Sale sounds ---------------------------------------------------------------------------------

-- "candle" is GoldCandle's own chime (Media\Chime.ogg, made for GoldCandle: three rising coin pings and a soft glow).
ns.SALE_SOUNDS = { "candle", "coins", "bell", "off" }
local SOUND_FILE = { candle = "Interface\\AddOns\\GoldCandle\\Media\\Chime.ogg" }
local SOUND_IDS = {
  coins = function() return SOUNDKIT and SOUNDKIT.LOOT_WINDOW_COIN_SOUND or 120 end,
  bell = function() return SOUNDKIT and SOUNDKIT.AUCTION_WINDOW_OPEN or 5274 end,
}
function ns.saleSound() return ns.db().settings.saleSound or "candle" end
function ns.cycleSaleSound()
  local s, current = ns.db().settings, ns.saleSound()
  local nextOne = ns.SALE_SOUNDS[1]
  for i, name in ipairs(ns.SALE_SOUNDS) do if name == current then nextOne = ns.SALE_SOUNDS[i % #ns.SALE_SOUNDS + 1] end end
  s.saleSound = nextOne
  ns.playSaleSound()
  if ns.refresh then ns.refresh() end
  return nextOne
end
function ns.playSaleSound()
  local file = SOUND_FILE[ns.saleSound()]
  if file and PlaySoundFile then pcall(PlaySoundFile, file, "Master"); return end
  local pick = SOUND_IDS[ns.saleSound()]
  if pick and PlaySound then pcall(PlaySound, pick(), "Master") end
end

-- "A buyer has been found for your auction of %s." The game says it in the chat while you play.
ns.on("CHAT_MSG_SYSTEM", function(message)
  if ns.secret(message) or type(message) ~= "string" or type(ERR_AUCTION_SOLD_S) ~= "string" then return end
  if not ns.subjectMatches(message, ERR_AUCTION_SOLD_S) then return end
  ns.salesHeard = (ns.salesHeard or 0) + 1
  ns.playSaleSound()
end)
