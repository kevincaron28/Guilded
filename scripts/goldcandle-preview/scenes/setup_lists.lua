-- Shared by the list scenes: materials of a Tailoring list, what one character holds, and the house's listings.
ITEMS[2996] = { "Bolt of Linen Cloth", 1, 20, 40 }
ITEMS[2320] = { "Coarse Thread", 1, 20, 2 }
ITEMS[2605] = { "Green Dye", 1, 20, 25 }
ITEMS[4346] = { "Pattern: Heavy Woolen Cloak", 2, 1, 100 }
for id, m in pairs({ [2589] = 35, [2592] = 90, [2320] = 12, [2605] = 180, [4346] = 4200 }) do NS.recordScan(id, { { price = m, qty = 500 } }) end
NS.char().bags[2589] = 24
LIST_LINE = "GC1;Tailoring 1 to 75;2589x320@38;2592x60@99;2605x12@200;4346x1@5000;#4"
LISTINGS[2589] = { {34, 200, 401}, {36, 300, 402} }
LISTINGS[2592] = { {92, 400, 403} }
LISTINGS[2605] = { {180, 40, 404} }
GEAR[4346] = { {4200, 405}, {4800, 406} }
fire_event("AUCTION_HOUSE_SHOW")
if not NS.mainWindow() or not NS.mainWindow():IsShown() then NS.toggleWindow() end
