-- The world every preview scene starts from: items like the owner's Daily run screenshot (23 December 2026),
-- their market prices, the bags and the auction house listings. Loaded before the addon files.
ITEM_QUALITY_COLORS = {
  [0] = { hex = "|cff9d9d9d" }, [1] = { hex = "|cffffffff" }, [2] = { hex = "|cff1eff00" }, [3] = { hex = "|cff0070dd" }, [4] = { hex = "|cffa335ee" },
}
-- id -> { name, quality, stack, merchant price }
ITEMS[7082] = { "Essence of Air", 2, 10, 1000 }
ITEMS[11733] = { "Libram of Resilience", 3, 1, 1500 }
ITEMS[14468] = { "Pattern: Runecloth Bag", 2, 1, 2500 }
ITEMS[13491] = { "Recipe: Elixir of the Mongoose", 2, 1, 1500 }
ITEMS[14046] = { "Runecloth Bag", 1, 1, 6250 }
ITEMS[15407] = { "Cured Rugged Hide", 1, 10, 1500 }
ITEMS[13452] = { "Elixir of the Mongoose", 1, 5, 1000 }
ITEMS[3821] = { "Goldthorn", 1, 20, 150 }
ITEMS[12811] = { "Righteous Orb", 2, 20, 5000 }
WORLD_ITEMS = { 7082, 11733, 14468, 13491, 14046, 15407, 13452, 3821, 12811 }
-- The game's own icons are not here: render.py draws a lettered tile for each item.
-- Deposits: a share of the merchant price by duration (2, 8, 24 hours), close to the owner's TSM screenshot
-- (8 Essence of Air for 8 hours: 6s 40c). The real game answers these in play.
local DEPOSIT = { 0.02, 0.08, 0.24 }
C_AuctionHouse.CalculateCommodityDeposit = function(id, duration, qty) return math.floor(ITEMS[id][4] * qty * DEPOSIT[duration] + 0.5) end
C_AuctionHouse.CalculateItemDeposit = function(loc, duration, qty)
  local b = BAGS[loc.bag] and BAGS[loc.bag][loc.slot]
  return b and math.floor(ITEMS[b[1]][4] * (qty or 1) * DEPOSIT[duration] + 0.5) or 0
end
