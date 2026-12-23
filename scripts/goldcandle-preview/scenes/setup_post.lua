-- Shared by the post scenes: groups, prices, bags, listings, then a finished post scan.
GoldCandleDB.groups.Flips = { rule = "Flip" }
GoldCandleDB.groups.Gear = { rule = "Gear" }
for _, id in ipairs(WORLD_ITEMS) do GoldCandleDB.items["i:" .. id] = (ITEMS[id][3] > 1) and "Flips" or "Gear" end
local market = { [7082] = 6250, [11733] = 5200, [14468] = 8500, [13491] = 7200, [14046] = 18000, [15407] = 52000, [13452] = 4000, [3821] = 290, [12811] = 21000 }
for id, m in pairs(market) do NS.recordScan(id, { { price = m, qty = 50 } }) end
BAGS[0][1] = { 7082, 8 }
BAGS[0][2] = { 11733, 1 }
BAGS[0][3] = { 14468, 1 }
BAGS[0][4] = { 13491, 1 }
BAGS[0][5] = { 14046, 1 }
BAGS[0][6] = { 15407, 1 }
BAGS[0][7] = { 13452, 5 }
BAGS[1][1] = { 3821, 20 }
BAGS[1][2] = { 3821, 20 }
BAGS[1][3] = { 12811, 2 }
-- Essence of Air: the owner's screenshot, cheapest first.
LISTINGS[7082] = { {7500, 8, 101}, {7500, 5, 102}, {8099, 35, 103}, {8100, 79, 104}, {8200, 99, 105}, {8400, 29, 106}, {8522, 99, 107}, {8596, 78, 108}, {8597, 40, 109} }
LISTINGS[15407] = { {52044, 3, 201}, {54000, 2, 202} }
LISTINGS[13452] = { {4500, 12, 211}, {4700, 30, 212} }
LISTINGS[3821] = { {330, 120, 221}, {340, 400, 222} }
LISTINGS[12811] = { {24490, 4, 231}, {25000, 10, 232} }
GEAR[11733] = { {5998, 301} }
GEAR[14468] = { {10194, 311} }
GEAR[13491] = { {8348, 321} }
GEAR[14046] = { {20500, 331} }
fire_event("AUCTION_HOUSE_SHOW")
if not NS.mainWindow() or not NS.mainWindow():IsShown() then NS.toggleWindow() end
NS.startPost(); NS.runTimers(); serve()
function rowOf(id) for _, r in ipairs(NS.scan.rows) do if r.id == id then return r end end end
