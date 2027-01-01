-- Buy tab before a scan: a great deal, then the items new on the auction house (GL5). Example items and prices.
local t = NS.now()
for d = 5, 1, -1 do NS.recordScan(7082, { { price = 90000, qty = 200 } }, t - d * 86400) end
NS.recordScan(7082, { { price = 90000, qty = 400 } }, t)
NS.house().prices[7082].min, NS.house().prices[7082].qty = 45000, 12
local h = math.floor(t / 3600)
GoldCandleMarketData = { v = 1, written = t, region = "us", ruleset = "pvp", guessed = false, houses = { Horde = { house = 113, t = t - 2400,
  items = {
    [13491] = { 950000, 960000, 3, 1000000, 2 }, [14468] = { 480000, 480000, 2, 450000, 1 }, [11733] = { 2500000, 2500000, 1, 2500000, 0 },
    [12811] = { 275000, 280000, 14, 290000, 6 }, [15407] = { 22500, 23000, 60, 20000, 25 }, [14046] = { 81245, 83000, 25, 90000, 9 },
  },
  new = {
    [13491] = { h - 5, 12004567 }, [14468] = { h - 9, 420000 }, [11733] = { h - 20, 2500000 },
    [12811] = { h - 30, 310000 }, [15407] = { h - 52, 11217 }, [14046] = { h - 68, 955533 },
  } } } }
fire_event("AUCTION_HOUSE_SHOW")
if not NS.mainWindow() or not NS.mainWindow():IsShown() then NS.toggleWindow() end
NS.selectView("buy"); NS.redraw()
