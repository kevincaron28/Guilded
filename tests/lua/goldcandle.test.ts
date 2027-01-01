import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { addonSource, newLuaSession, type LuaSession } from "./harness.js";

// GoldCandle against a mocked modern auction house (C_AuctionHouse), bags and mailbox.
let s: LuaSession;
afterEach(() => s?.close());

const FILES = ["Locale.lua", "Core.lua", "Data/Recipes.lua", "Prices.lua", "Formula.lua", "Trends.lua", "Inventory.lua", "Ledger.lua", "Books.lua", "Stock.lua", "Import.lua", "Auction.lua", "Auctions.lua", "Mail.lua", "Alts.lua", "Vendor.lua", "Crafting.lua", "Learning.lua", "Disenchant.lua", "Favor.lua", "Profession.lua", "Routine.lua", "Helpers.lua", "Sniper.lua", "Lists.lua", "Starter.lua", "Settings.lua", "Tooltip.lua", "Chart.lua", "Minimap.lua", "Window.lua", "Detail.lua"];

const MOCKS = String.raw`
TEST_ADDON_NAME = "GoldCandle"
function hooksecurefunc(a, b, c)
  if type(a) == "table" then
    local orig = a[b]
    a[b] = function(...) local r = { orig(...) }; c(...); return unpack(r) end
  else
    local orig = _G[a]
    _G[a] = function(...) local r = { orig(...) }; b(...); return unpack(r) end
  end
end
FACTION = "Horde"
function UnitFactionGroup() return FACTION end
function InCombatLockdown() return false end
UIParent.GetWidth = function() return 1920 end
UIParent.GetHeight = function() return 1080 end
GOLD_NOW = 50000
function GetMoney() return GOLD_NOW end
-- Items: id -> { name, quality, stack, sell }
ITEMS = {
  [2589] = { "Linen Cloth", 1, 200, 13 },
  [2592] = { "Wool Cloth", 1, 200, 33 },
  [15012] = { "Lupine Cuffs", 2, 1, 120 },
  [4306] = { "Silk Cloth", 1, 200, 150 },
}
C_Item = {
  GetItemInfo = function(id)
    local i = ITEMS[id]; if not i then return nil end
    return i[1], "|cffffffff|Hitem:" .. id .. "::::::::60:::::|h[" .. i[1] .. "]|h|r", i[2], 1, 1, "Trade Goods", "Cloth", i[3], "", 134000 + id, i[4]
  end,
  GetItemInfoInstant = function(name) for id, i in pairs(ITEMS) do if i[1] == name then return id end end end,
}
Enum = { ItemCommodityStatus = { Unknown = 0, Item = 1, Commodity = 2 }, AuctionHouseSortOrder = { Price = 0 }, BagIndex = { Backpack = 0 } }
NUM_BAG_SLOTS = 4
-- Bags: BAGS[bag][slot] = { itemID, stackCount, isBound, hyperlink }
BAGS = { [0] = {}, [1] = {}, [2] = {}, [3] = {}, [4] = {} }
C_Container = {
  GetContainerNumSlots = function(bag) return BAGS[bag] and 16 or 0 end,
  GetContainerItemID = function(bag, slot) local b = BAGS[bag] and BAGS[bag][slot]; return b and b[1] or nil end,
  GetContainerItemInfo = function(bag, slot)
    local b = BAGS[bag] and BAGS[bag][slot]
    if not b then return nil end
    return { itemID = b[1], stackCount = b[2], isBound = b[3] or false, hyperlink = b[4] or ("|Hitem:" .. b[1] .. "::::::::60:::::|h") }
  end,
  GetContainerNumFreeSlots = function() return FREE_SLOTS or 10 end,
}
ItemLocation = { CreateFromBagAndSlot = function(_, bag, slot) return { bag = bag, slot = slot } end }
-- The auction house. LISTINGS[id] = { { price, qty, auctionID, mineQty }, ... } (commodities)
-- GEAR[id] = { { buyout, auctionID, mine, link }, ... }
LISTINGS, GEAR, OWNED, QUERIES, CALLS = {}, {}, {}, {}, {}
C_AuctionHouse = {
  IsThrottledMessageSystemReady = function() return true end,
  -- Takes an ItemLocation, as the game does (Forever API reference, C_AuctionHouse).
  GetItemCommodityStatus = function(loc)
    assert(type(loc) == "table" and loc.bag and loc.slot, "GetItemCommodityStatus takes an ItemLocation")
    local b = BAGS[loc.bag] and BAGS[loc.bag][loc.slot]
    if not b then return 0 end
    if COMMODITY_STATUS and COMMODITY_STATUS[b[1]] then return COMMODITY_STATUS[b[1]] end
    return (ITEMS[b[1]] and ITEMS[b[1]][3] > 1) and 2 or 1
  end,
  MakeItemKey = function(id) return { itemID = id, itemLevel = 0, itemSuffix = 0, battlePetSpeciesID = 0 } end,
  SendSearchQuery = function(key) QUERIES[#QUERIES + 1] = { kind = "search", key = key } end,
  SendBrowseQuery = function(q) QUERIES[#QUERIES + 1] = { kind = "browse", q = q } end,
  SearchForItemKeys = function(keys) QUERIES[#QUERIES + 1] = { kind = "keys", keys = keys } end,
  GetBrowseResults = function()
    local out = {}
    if LAST_KEYS then
      for _, key in ipairs(LAST_KEYS) do
        local l = LISTINGS[key.itemID] and LISTINGS[key.itemID][1]
        if l then out[#out + 1] = { itemKey = key, minPrice = l[1], totalQuantity = l[2] } end
      end
      return out
    end
    local name = LAST_BROWSE
    for id, i in pairs(ITEMS) do if i[1] == name and GEAR[id] then out[#out + 1] = { itemKey = { itemID = id, itemLevel = 25, itemSuffix = 0 } } end end
    return out
  end,
  GetNumCommoditySearchResults = function(id) return #(LISTINGS[id] or {}) end,
  GetCommoditySearchResultInfo = function(id, i)
    local l = LISTINGS[id][i]
    return { itemID = id, unitPrice = l[1], quantity = l[2], auctionID = l[3], numOwnerItems = l[4] or 0, containsOwnerItem = (l[4] or 0) > 0 }
  end,
  GetNumItemSearchResults = function(key) return #(GEAR[key.itemID] or {}) end,
  GetItemSearchResultInfo = function(key, i)
    local g = GEAR[key.itemID][i]
    return { itemKey = key, buyoutAmount = g[1], quantity = g[5] or 1, auctionID = g[2], containsOwnerItem = g[3] or false, itemLink = g[4] or ("|Hitem:" .. key.itemID .. "::::::::60:::::|h") }
  end,
  QueryOwnedAuctions = function() OWNED_QUERIED = true; if not HOLD_OWNED then fire_event("OWNED_AUCTIONS_UPDATED") end end,
  GetNumOwnedAuctions = function() return #OWNED end,
  GetOwnedAuctionInfo = function(i) return OWNED[i] end,
  PostCommodity = function(loc, duration, qty, price) CALLS[#CALLS + 1] = { "PostCommodity", loc.bag, loc.slot, duration, qty, price }; postedOwned(loc, qty, price) end,
  PostItem = function(loc, duration, qty, bid, buyout) CALLS[#CALLS + 1] = { "PostItem", loc.bag, loc.slot, duration, qty, buyout }; postedOwned(loc, qty, buyout) end,
  CancelAuction = function(id) CALLS[#CALLS + 1] = { "CancelAuction", id } end,
  StartCommoditiesPurchase = function(id, qty) CALLS[#CALLS + 1] = { "Start", id, qty } end,
  ConfirmCommoditiesPurchase = function(id, qty) CALLS[#CALLS + 1] = { "Confirm", id, qty } end,
  CancelCommoditiesPurchase = function() CALLS[#CALLS + 1] = { "CancelPurchase" } end,
  PlaceBid = function(id, amount) CALLS[#CALLS + 1] = { "PlaceBid", id, amount } end,
  ReplicateItems = function() CALLS[#CALLS + 1] = { "Replicate" } end,
  GetNumReplicateItems = function() return #REPLICATE end,
  GetReplicateItemInfo = function(i)
    local r = REPLICATE[i + 1]
    return "x", 1, r[2], 1, true, 1, 0, 0, 0, r[3], 0, false, nil, "Seller", "Seller", 0, r[1], true
  end,
}
REPLICATE = {}
-- A post shows up among the owned auctions, numbered in posting order (the house's AUCTION_CREATED id).
function postedOwned(loc, qty, price)
  POSTED = (POSTED or 0) + 1
  local b = BAGS[loc.bag] and BAGS[loc.bag][loc.slot]
  if b then OWNED[#OWNED + 1] = { auctionID = POSTED, itemKey = { itemID = b[1] }, status = 0, quantity = qty, buyoutAmount = price } end
end
-- Answers every query the addon sent, as the server would.
function serve()
  for _ = 1, 50 do
    NS.pumpSearches()
    local q = table.remove(QUERIES, 1)
    if not q then
      NS.runTimers()
      NS.pumpSearches()
      q = table.remove(QUERIES, 1)
      if not q then return end
    end
    if q.kind == "keys" then
      LAST_KEYS = q.keys
      fire_event("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED")
      LAST_KEYS = nil
    elseif q.kind == "browse" then
      LAST_BROWSE = q.q.searchString
      fire_event("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED")
    elseif ITEMS[q.key.itemID][3] > 1 then
      fire_event("COMMODITY_SEARCH_RESULTS_UPDATED", q.key.itemID)
    else
      fire_event("ITEM_SEARCH_RESULTS_UPDATED", q.key)
    end
  end
end
function rows() return NS.scan.rows end
`;

function setup(saved = "") {
  s = newLuaSession();
  s.run(`NS = {}; GoldCandleDB = nil; ${MOCKS}`);
  if (saved) s.run(saved);
  for (const file of FILES) {
    s.run(`__SRC = nil`);
    s.run(`loadaddon("GoldCandle", [====[${addonSource(`../GoldCandle/${file}`)}]====], NS)`);
  }
  s.run(`fire_event("ADDON_LOADED", "GoldCandle"); fire_event("PLAYER_LOGIN"); NS.runTimers()`);
}
const run = (code: string) => s.run(code);

describe("GoldCandle", () => {
  it("loads on its own and formats and reads money", () => {
    setup();
    expect(run(`return tostring(GuildedDB)`)).toBe("nil");
    expect(run(`return NS.money(1234567, true)`)).toBe("123g 45s 67c");
    expect(run(`return NS.money(5, true)`)).toBe("5c");
    expect(run(`return NS.parseMoney("1g 20s")`)).toBe("12000");
    expect(run(`return NS.parseMoney("45s3c")`)).toBe("4503");
    expect(run(`return tostring(NS.parseMoney("abc"))`)).toBe("nil");
    // A comma before three digits is the thousands mark GoldCandle itself writes; any other comma is a decimal.
    // (Amounts stay under 2^31 copper: the test runner's Lua counts in 32 bits, the game's does not.)
    expect(run(`local out = {}; for _, t in ipairs({ "10,000g", "1,234,567c", "1,500g 20s", "1,5g", "0,500g", "2,25g" }) do out[#out + 1] = tostring(NS.parseMoney(t)) end; return table.concat(out, " ")`))
      .toBe("100000000 1234567 15002000 15000 5000 22500");
    expect(run(`return tostring(SlashCmdList.GOLDCANDLE ~= nil)`)).toBe("true");
    run(`SlashCmdList.GOLDCANDLE("rule flip cap 30")`);
    expect(run(`return GoldCandleDB.rules.Flip.cap`)).toBe("30");
    run(`SlashCmdList.GOLDCANDLE("rule Flip floorMarket 90")`);
    expect(run(`return GoldCandleDB.rules.Flip.floorMarket`)).toBe("0.9");
    run(`SlashCmdList.GOLDCANDLE("rule Gear duration 8")`);
    expect(run(`return GoldCandleDB.rules.Gear.duration`)).toBe("2");
  });

  it("values a scan by its cheap end, ignoring a lone bargain and overpriced walls", () => {
    setup();
    const v = Number(run(`return NS.scanValue({ {price=10,qty=1}, {price=100,qty=50}, {price=105,qty=50}, {price=900,qty=500} })`));
    expect(v).toBeGreaterThanOrEqual(100);
    expect(v).toBeLessThanOrEqual(105);
    expect(run(`return tostring(NS.scanValue({}))`)).toBe("nil");
    // A huge stack is one step, not one per unit.
    expect(run(`return NS.scanValue({ {price=50,qty=1000000} })`)).toBe("50");
  });

  it("moves the market value like a 14 day average across days", () => {
    setup();
    run(`NS.recordScan(2589, {{price=100,qty=10}}, 1800000000)`);
    expect(run(`return NS.market(2589)`)).toBe("100");
    run(`NS.recordScan(2589, {{price=200,qty=10}}, 1800000000 + 3600)`);
    expect(run(`return NS.market(2589)`)).toBe("200");
    run(`NS.recordScan(2589, {{price=400,qty=10}}, 1800000000 + 86400)`);
    const m = Number(run(`return NS.market(2589)`));
    expect(m).toBeGreaterThan(220);
    expect(m).toBeLessThan(240);
    run(`NS.markMissing({}, 1800000000 + 90000)`);
    expect(run(`return tostring(NS.minBuyout(2589))`)).toBe("nil");
    expect(run(`return tostring(NS.market(2589) > 0)`)).toBe("true");
  });

  it("never posts below the vendor floor and never undercuts", () => {
    setup();
    // Silk Cloth sells to a merchant for 1s 50c: the floor is 150/0.95 + 12 = 170.
    expect(run(`return NS.vendorFloor(4306)`)).toBe("170");
    run(`NS.recordScan(4306, {{price=1000,qty=100}})`);
    run(`p = NS.rulePrices(4306, GoldCandleDB.rules.Flip)`);
    expect(run(`return p.floor`)).toBe("850");
    expect(run(`return p.normal`)).toBe("1150");
    expect(run(`return p.max`)).toBe("3000");
    expect(run(`return p.buy`)).toBe("750");
    expect(run(`local price, why = NS.postPrice(p, 900); return price .. why`)).toBe("900match");
    expect(run(`local price, why = NS.postPrice(p, 800); return tostring(price) .. why`)).toBe("nilbelowfloor");
    expect(run(`local price, why = NS.postPrice(p, nil); return price .. why`)).toBe("1150alone");
    expect(run(`local price, why = NS.postPrice(p, 5000); return price .. why`)).toBe("3000abovemax");
    expect(run(`local price = NS.postPrice(p, 5000, {above="normal"}); return price`)).toBe("1150");
    // With nothing known but the vendor price, the floor is still the vendor floor.
    expect(run(`return NS.rulePrices(2592, GoldCandleDB.rules.Flip).floor`)).toBe(String(Math.round(33 / 0.95 + 33 * 0.08)));
  });

  it("price formulas: TSM syntax, custom prices, rule formulas that never go under the vendor floor", () => {
    setup();
    run(`NS.recordScan(4306, {{price=1000,qty=100}})`);
    // Numbers, money, percentages, functions, unknown values skipped by max and first.
    expect(run(`return NS.evalFormula("1g20s5c", 4306)`)).toBe("12005");
    expect(run(`return NS.evalFormula("115% market", 4306)`)).toBe("1150");
    expect(run(`return NS.evalFormula("max(115% cost / 0.95, 85% safemarket, vendorfloor)", 4306)`)).toBe("850");
    expect(run(`return NS.evalFormula("vendorsell/0.95+8%vendorsell", 4306)`)).toBe("170");
    expect(run(`return NS.evalFormula("first(cost, 2 * market)", 4306)`)).toBe("2000");
    expect(run(`return NS.evalFormula("avg(market, 50s)", 4306)`)).toBe("3000");
    expect(run(`return NS.evalFormula("ifgt(market, 5s, 1g, 2g)", 4306)`)).toBe("10000");
    expect(run(`return NS.evalFormula("round(market * 1.234, 1s)", 4306)`)).toBe("1200");
    expect(run(`return tostring(NS.evalFormula("cost * 2", 4306))`)).toBe("nil");
    // Mistakes are named, never run.
    expect(run(`local ok, err = NS.checkFormula("max(market,"); return tostring(ok)`)).toBe("false");
    expect(run(`local ok, err = NS.checkFormula("markt * 2"); return err`)).toContain("markt");
    expect(run(`local ok = NS.checkFormula("os.exit()"); return tostring(ok)`)).toBe("false");
    // Custom prices: named, used in formulas, no loops, no taking a built-in name.
    expect(run(`return tostring(NS.setCustomPrice("myfloor", "90% market"))`)).toBe("true");
    expect(run(`return NS.evalFormula("max(myfloor, 1s)", 4306)`)).toBe("900");
    expect(run(`local ok, err = NS.setCustomPrice("loopy", "loopy * 2"); return tostring(ok)`)).toBe("false");
    expect(run(`local ok = NS.setCustomPrice("market", "1g"); return tostring(ok)`)).toBe("false");
    // A rule formula replaces its percentages; the vendor floor still wins under it.
    expect(run(`return tostring(NS.setRuleFormula("Flip", "floor", "50% market"))`)).toBe("true");
    expect(run(`return NS.rulePrices(4306, GoldCandleDB.rules.Flip).floor`)).toBe("500");
    expect(run(`NS.setRuleFormula("Flip", "floor", "1c"); return NS.rulePrices(4306, GoldCandleDB.rules.Flip).floor`)).toBe("170");
    expect(run(`NS.setRuleFormula("Flip", "normal", "floor * 3"); return NS.rulePrices(4306, GoldCandleDB.rules.Flip).normal`)).toBe("510");
    // A formula that knows nothing for an item falls back to the percentages.
    expect(run(`NS.setRuleFormula("Flip", "buy", "cost"); return NS.rulePrices(4306, GoldCandleDB.rules.Flip).buy`)).toBe("750");
    // Slash command with a spaced rule name, and back to the percentages.
    run(`NS.copyRule("Flip", "My Mats")`);
    run(`SlashCmdList.GOLDCANDLE("formula My Mats highest max(4 * market, 1g)")`);
    expect(run(`return GoldCandleDB.rules["My Mats"].formulas.max`)).toBe("max(4 * market, 1g)");
    expect(run(`return NS.describeRule("My Mats")`)).toContain("max(4 * market, 1g)");
    run(`SlashCmdList.GOLDCANDLE("formula Flip floor clear")`);
    expect(run(`return NS.rulePrices(4306, GoldCandleDB.rules.Flip).floor`)).toBe("850");
    // A broken formula saved by hand is set aside at load.
    run(`GoldCandleDB.rules.Flip.formulas = { floor = "max(" }`);
    expect(run(`NS.cleanRuleFormulas(GoldCandleDB); return tostring(GoldCandleDB.rules.Flip.formulas and GoldCandleDB.rules.Flip.formulas.floor)`)).toBe("nil");
    expect(run(`return GoldCandleDB.recovery["formula.Flip.floor"]`)).toBe("max(");
  });

  it("brings TSM's price strings over as formulas and its custom prices as custom prices", () => {
    setup();
    run(String.raw`TradeSkillMasterDB = {
      ["p@Flipping@userData@items"] = { ["i:4306"] = "Mats" },
      ["p@Flipping@userData@groups"] = { ["Mats"] = { Auctioning = { "Best Flip" }, Shopping = { "Best Shopping" } } },
      ["p@Flipping@userData@operations"] = {
        Auctioning = { ["Best Flip"] = { duration = 2, postCap = "20", aboveMax = "maxPrice", cancelRepostThreshold = "1g",
          minPrice = "max(115% costbasis / 0.95, 85% safemarket, vendorfloor)",
          normalPrice = "max(120% mymarket, 125% vendorfloor)",
          maxPrice = "300% first(DBMarket, DBRegionMarketAvg)" } },
        Shopping = { ["Best Shopping"] = { maxPrice = "max(first(95% VendorSell, 0c), 75% safemarket)" } },
      },
      ["g@ @userData@customPriceSources"] = { mymarket = "first(dbmarket, dbregionmarketavg)", safemarket = "dbmarket", minprice = "max(min(dbminbuyout,dbmarket),vendorsell)" },
    }`);
    run(`NS.commitTSM(NS.previewTSM())`);
    run(`f = GoldCandleDB.rules["TSM: Best Flip / Best Shopping"]`);
    expect(run(`return f.formulas.normal`)).toBe("max(120% mymarket, 125% vendorfloor)");
    expect(run(`return f.formulas.buy`)).toBe("max(first(95% VendorSell, 0c), 75% safemarket)");
    expect(run(`return GoldCandleDB.settings.customPrices.mymarket`)).toBe("first(dbmarket, dbregionmarketavg)");
    expect(run(`return GoldCandleDB.settings.customPrices.minprice`)).toBe("max(min(dbminbuyout,dbmarket),vendorsell)");
    // GoldCandle's own safemarket stays.
    expect(run(`return tostring(GoldCandleDB.settings.customPrices.safemarket)`)).toBe("nil");
    run(`NS.recordScan(4306, {{price=1000,qty=100}})`);
    run(`p = NS.rulePrices(4306, f)`);
    expect(run(`return p.normal .. "," .. p.max .. "," .. p.buy`)).toBe("1200,3000,750");
  });

  it("imports TSM groups, rules, history, gold and alts, once", () => {
    setup();
    run(String.raw`TradeSkillMasterDB = {
      ["p@Default@userData@items"] = { ["i:2589"] = "A" },
      ["p@Flipping@userData@items"] = { ["i:2589"] = "Forever Flipping` + "`" + String.raw`2 - Crates", ["i:2592"] = "Forever Flipping` + "`" + String.raw`2 - Crates", ["i:15012::1:12760"] = "Forever Flipping` + "`" + String.raw`6 - Gear" },
      ["p@Flipping@userData@groups"] = {
        ["Forever Flipping"] = { Auctioning = { "Best Flip" }, Shopping = { "Best Shopping" } },
        ["Forever Flipping` + "`" + String.raw`2 - Crates"] = { Auctioning = { "Best Flip" }, Shopping = { "Best Shopping" } },
        ["Forever Flipping` + "`" + String.raw`6 - Gear"] = { Auctioning = { "Best Gear" }, Shopping = { "Best Shopping" } },
      },
      ["p@Flipping@userData@operations"] = {
        Auctioning = {
          ["Best Flip"] = { duration = 2, postCap = "20", aboveMax = "maxPrice", cancelRepostThreshold = "1g",
            minPrice = "max(115% costbasis / 0.95, 85% safemarket, vendorfloor)",
            normalPrice = "max(135% costbasis / 0.95, 115% first(DBMarket, DBRegionMarketAvg), 125% vendorfloor)",
            maxPrice = "max(200% costbasis / 0.95, 300% first(DBMarket, DBRegionMarketAvg), 200% vendorfloor)" },
          ["Best Gear"] = { duration = 3, postCap = "2", aboveMax = "maxPrice", cancelRepostThreshold = "1g",
            minPrice = "max(125% costbasis / 0.95, 85% safemarket, first(VendorSell / 0.95 + 60% VendorSell, 0c))",
            normalPrice = "max(160% costbasis / 0.95, 120% first(DBMarket, DBRegionMarketAvg), first(VendorSell / 0.95 + 120% VendorSell, 0c))",
            maxPrice = "max(250% costbasis / 0.95, 300% first(DBMarket, DBRegionMarketAvg), first(300% VendorSell, 0c))" },
        },
        Shopping = { ["Best Shopping"] = { maxPrice = "max(first(95% VendorSell, 0c), ifgte(DBRegionSaleRate, 0.1, ifgte(DBRegionSoldPerDay, 0.5, 75% safemarket, 0c), 0c))" } },
      },
      ["r@PvP@internalData@csvSales"] = "itemString,stackSize,quantity,price,otherPlayer,player,time,source\ni:2589,2,2,150,Multiple Buyers,Lebowski Banker,1794486211,Auction\ni:2592,1,1,400,Bob,Lebowski Banker,1794486300,Auction",
      ["r@PvP@internalData@csvBuys"] = "itemString,stackSize,quantity,price,otherPlayer,player,time,source\ni:2589,5,10,50,Amy,Lebowski Banker,1794400000,Auction\ni:2901,1,1,10,Merchant,Lebowski Smokes,1794514193,Vendor",
      ["r@PvP@internalData@csvExpired"] = "itemString,stackSize,quantity,player,time\ni:2589,1,1,Lebowski Banker,1794456182",
      ["r@PvP@internalData@csvCancelled"] = "itemString,stackSize,quantity,player,time\n",
      ["s@Lebowski Banker - Horde - PvP@internalData@goldLog"] = "minute,copper\n29908101,0\n29908103,10000\n29912686,20000",
      ["s@Lebowski Banker - Horde - PvP@internalData@money"] = 777,
      ["s@Lebowski Banker - Horde - PvP@internalData@bagQuantity"] = { ["i:2589"] = 40 },
      ["s@Lebowski Banker - Horde - PvP@internalData@bankQuantity"] = { ["i:2589"] = 60 },
    }`);
    run(`r = NS.commitTSM(NS.previewTSM())`);
    expect(run(`return r.profile`)).toBe("Flipping");
    expect(run(`return r.items`)).toBe("3");
    expect(run(`return GoldCandleDB.items["i:15012"]`)).toContain("6 - Gear");
    expect(run(`local g = GoldCandleDB.groups[GoldCandleDB.items["i:2589"]]; return g.rule`)).toBe("TSM: Best Flip / Best Shopping");
    run(`f = GoldCandleDB.rules["TSM: Best Flip / Best Shopping"]`);
    expect(run(`return string.format("%g,%g,%g,%g,%g,%g,%g,%g,%g", f.duration, f.cap, f.floorCost, f.floorMarket, f.normalMarket, f.maxMarket, f.buyMarket, f.buyVendor, f.repostGain)`))
      .toBe("2,20,1.15,0.85,1.15,3,0.75,0.95,10000");
    expect(run(`return GoldCandleDB.rules["TSM: Best Gear / Best Shopping"].cap .. "," .. GoldCandleDB.rules["TSM: Best Gear / Best Shopping"].duration`)).toBe("2,3");
    expect(run(`return #GoldCandleDB.ledger.sales .. "," .. #GoldCandleDB.ledger.buys .. "," .. #GoldCandleDB.ledger.expired`)).toBe("2,2,1");
    expect(run(`return GoldCandleDB.ledger.sales[1].c`)).toBe("Lebowski Banker - PvP");
    expect(run(`return #GoldCandleDB.gold["Lebowski Banker - PvP"]`)).toBe("2");
    expect(run(`return (NS.holdings(2589))`)).toBe("100");
    // A second import adds nothing new and does not double the alts.
    run(`r2 = NS.commitTSM(NS.previewTSM())`);
    expect(run(`return r2.sales .. "," .. r2.buys`)).toBe("0,0");
    expect(run(`return #GoldCandleDB.ledger.sales`)).toBe("2");
    expect(run(`return (NS.holdings(2589))`)).toBe("100");
    // Resale: 10 linen bought at 50c, 2 sold at 1s 50c: 2*150*0.95 - 2*50 = 185.
    run(`res = NS.resale(nil)`);
    expect(run(`for _, r in ipairs(res) do if r.id == 2589 then return r.profit end end`)).toBe("185");
    // Cost basis: the newest buys covering what is held (100 held, 10 bought at 50c).
    expect(run(`return NS.costBasis(2589)`)).toBe("50");
  });

  it("fills groups from other TSM profiles and flipped items, after a previewed import", () => {
    setup();
    const G = "Forever Flipping`";
    run(`TradeSkillMasterDB = {
      ["p@Flipping@userData@items"] = { ["i:2589"] = "${G}1 - Scarce & Forever Mats", ["i:2592"] = "${G}1 - Scarce & Forever Mats", ["i:15012"] = "${G}6 - Gear" },
      ["p@Flipping@userData@groups"] = { ["${G}1 - Scarce & Forever Mats"] = { Auctioning = { "Best Flip" } }, ["${G}6 - Gear"] = { Auctioning = { "Best Gear" } } },
      ["p@Flipping@userData@operations"] = { Auctioning = { ["Best Flip"] = { duration = 2, postCap = "20" }, ["Best Gear"] = { duration = 3, postCap = "2" } } },
      ["p@Default@userData@items"] = { ["i:2589"] = "A", ["i:4306"] = "${G}1 - Scarce & Custom Mats", ["i:777"] = "Old stuff" },
      ["r@PvP@internalData@csvBuys"] = "itemString,stackSize,quantity,price,otherPlayer,player,time,source\\ni:9001,1,5,100,Amy,Lebowski Banker,1794400000,Auction\\ni:9002,1,1,100,Amy,Lebowski Banker,1794400000,Auction",
      ["r@PvP@internalData@csvSales"] = "itemString,stackSize,quantity,price,otherPlayer,player,time,source\\ni:9001,1,5,300,Bob,Lebowski Banker,1794486300,Auction",
    }`);
    // A login imports nothing by itself: the import is previewed, then applied.
    run(`fire_event("PLAYER_LOGIN"); NS.runTimers()`);
    expect(run(`return tostring(GoldCandleDB.settings.importedTSM)`)).toBe("nil");
    run(`NS.commitTSM(NS.previewTSM())`);
    expect(run(`return tostring(GoldCandleDB.settings.importedTSM ~= nil)`)).toBe("true");
    // Another profile's item joins the group with the same number; one with no match keeps its own group.
    expect(run(`return GoldCandleDB.items["i:4306"]`)).toBe(`${G}1 - Scarce & Forever Mats`);
    expect(run(`return GoldCandleDB.items["i:777"] .. "," .. GoldCandleDB.groups["Old stuff"].rule`)).toBe("Old stuff,Flip");
    expect(run(`return GoldCandleDB.items["i:2589"]`)).toBe(`${G}1 - Scarce & Forever Mats`);
    // Bought and sold again but in no group: the flipped group with the flip rule. Only bought: left alone.
    expect(run(`return GoldCandleDB.items["i:9001"] .. "," .. GoldCandleDB.groups[GoldCandleDB.items["i:9001"]].rule`)).toBe("Flipped, not in a TSM group,TSM: Best Flip");
    expect(run(`return tostring(GoldCandleDB.items["i:9002"])`)).toBe("nil");
    // A later login does not import again.
    run(`GoldCandleDB.items["i:777"] = nil; fire_event("PLAYER_LOGIN"); NS.runTimers()`);
    expect(run(`return tostring(GoldCandleDB.items["i:777"])`)).toBe("nil");
  });

  it("keys Forever characters by first and last name, and keeps the realm saved before 0.3 when the game names none", () => {
    setup();
    // Saved by 0.1.0 with a blank realm and the first name only.
    run(`GoldCandleDB.chars["Lebowski - Unknown"] = { name = "Lebowski", realm = "Unknown", bags = {}, bank = {}, mail = {}, auctions = {} }`);
    run(`GoldCandleDB.gold["Lebowski - Unknown"] = { { 1, 2 } }; GoldCandleDB.realms["Unknown - Horde"] = { prices = { [2589] = { min = 5 } } }`);
    run(`GoldCandleDB.chars["Lebowski Banker - PvP"] = { name = "Lebowski Banker", realm = "PvP", bags = {}, bank = {}, mail = {}, auctions = {} }`);
    run(`function UnitGUID() return "Player-1-00000001" end; function UnitName() return "Lebowski", "Holyroller" end; function GetRealmName() return "" end; GoldCandleDB.settings.realm = nil; GoldCandleDB.chars["Tester - TestRealm"] = nil`);
    expect(run(`return NS.charKey()`)).toBe("Lebowski Holyroller - PvP");
    run(`fire_event("PLAYER_LOGIN"); NS.runTimers()`);
    expect(run(`return GoldCandleDB.chars["Lebowski Holyroller - PvP"].name`)).toBe("Lebowski Holyroller");
    // Prices saved under an unknown realm stay apart: nobody can say which house they came from.
    expect(run(`return tostring(GoldCandleDB.realms["PvP - Horde"])`)).toBe("nil");
    // A realm the game does name is remembered for the logins where it is blank.
    run(`function GetRealmName() return "Forever" end`);
    expect(run(`return NS.realmName()`)).toBe("Forever");
    run(`function GetRealmName() return "" end`);
    expect(run(`return NS.realmName()`)).toBe("Forever");
  });

  it("the mailbox button stands beside the window's tabs, clear of the inbox's Prev, Next and Open All", () => {
    setup();
    run(`MailFrame = CreateFrame("Frame"); MailFrame.numTabs = 2; InboxFrame = CreateFrame("Frame"); OpenAllMail = CreateFrame("Button"); MailFrameTab2 = CreateFrame("Button")
      local create = CreateFrame
      POINTS = {}
      function CreateFrame(...) local f = create(...); f.SetPoint = function(_, ...) POINTS[#POINTS + 1] = { ... } end; return f end
      fire_event("MAIL_SHOW"); CreateFrame = create`);
    expect(run(`local tab, all = 0, 0; for _, p in ipairs(POINTS) do if p[2] == MailFrameTab2 and p[1] == "LEFT" and p[3] == "RIGHT" then tab = tab + 1 end; if p[2] == OpenAllMail then all = all + 1 end end; return tab .. "," .. all`)).toBe("1,0");
    // Fill mail takes the same place on the Send Mail page, clear of the money boxes.
    setup();
    run(`MailFrame = CreateFrame("Frame"); MailFrame.numTabs = 2; InboxFrame = CreateFrame("Frame"); SendMailFrame = CreateFrame("Frame"); MailFrameTab2 = CreateFrame("Button")
      local create = CreateFrame
      POINTS = {}
      function CreateFrame(...) local f = create(...); f.SetPoint = function(_, ...) POINTS[#POINTS + 1] = { ... } end; return f end
      fire_event("MAIL_SHOW"); CreateFrame = create`);
    expect(run(`local tab, page = 0, 0; for _, p in ipairs(POINTS) do if p[2] == MailFrameTab2 and p[1] == "LEFT" and p[3] == "RIGHT" then tab = tab + 1 end; if p[2] == SendMailFrame then page = page + 1 end end; return tab .. "," .. page`)).toBe("2,0");
    // Both stand clear of the controller's RB hint, which the game draws 26 wide right after the last tab.
    expect(run(`local least = 999; for _, p in ipairs(POINTS) do if p[2] == MailFrameTab2 and p[1] == "LEFT" then least = math.min(least, p[4]) end end; return tostring(least >= 26)`)).toBe("true");
  });

  describe("characters filed under their last name (the Forever client gives it where the realm goes)", () => {
    const FOREVER = `function UnitGUID() return "Player-1-0000000A" end
      function UnitName() return "Lebowski", "Holyroller" end; function UnitFullName() return "Lebowski", "Holyroller" end
      function GetRealmName() return "" end; function GetNormalizedRealmName() return nil end`;
    const SAVED = `${FOREVER}
      BAGS[0][1] = { 2589, 8 }
      GoldCandleDB = { version = 2, settings = { realmByCharacter = { ["Player-1-0000000A"] = "Holyroller", ["Player-1-0000000B"] = "Banker" } },
        chars = {
          ["Lebowski Holyroller - PvP"] = { name = "Lebowski Holyroller", realm = "PvP", faction = "Horde", seen = 100, money = 5, bags = { [2589] = 17 }, bank = { [2592] = 3 }, prof = { Mining = { rank = 1 } } },
          ["Lebowski Holyroller - Holyroller"] = { name = "Lebowski Holyroller", realm = "Holyroller", faction = "Horde", guid = "Player-1-0000000A", seen = 200, bagsAt = 200, money = 9, bags = { [2589] = 8 }, bank = {}, prof = { Cooking = { rank = 2 } } },
          ["Lebowski Banker - PvP"] = { name = "Lebowski Banker", realm = "PvP", faction = "Horde", seen = 90, bags = { [2589] = 99 }, bank = { [2592] = 6 } },
          ["Lebowski Banker - Banker"] = { name = "Lebowski Banker", realm = "Banker", faction = "Horde", guid = "Player-1-0000000B", seen = 150, bags = { [2589] = 40 } },
          ["Lebowski Budhunter - Holyroller"] = { other = true, placeholder = true } },
        realms = { ["PvP - Horde"] = { lastFullScan = 50, prices = { [2589] = { m = 100, seen = 50, min = 90, qty = 5 }, [2592] = { m = 7, seen = 300, min = 7, qty = 1 } } },
          ["Holyroller - Horde"] = { prices = { [2589] = { m = 1, seen = 60, min = 80, qty = 2 }, [2592] = { m = 1, seen = 60, min = 1, qty = 1 } } },
          ["Banker - Horde"] = { prices = { [4306] = { m = 3, seen = 60, min = 3, qty = 1 } } } },
        gold = { ["Lebowski Holyroller - PvP"] = { { 1, 10 }, { 2, 20 } }, ["Lebowski Holyroller - Holyroller"] = { { 2, 21 }, { 3, 30 } } },
        ledger = { sales = { { i = 2589, q = 1, p = 5, t = 1, c = "Lebowski Holyroller - PvP" }, { i = 2589, q = 1, p = 5, t = 2, c = "Lebowski Banker - Banker" } } },
        mail = { sent = { { t = 1, c = "Lebowski Holyroller - Holyroller", to = "Lebowski Banker" } }, to = {}, roles = { ["Lebowski Banker - Banker"] = "banker" } } }`;

    it("puts them back under their realm once, with stock, gold, prices, ledger and mail", () => {
      setup(SAVED);
      expect(run(`return NS.charKey() .. "|" .. NS.houseKey()`)).toBe("Lebowski Holyroller - PvP|PvP - Horde");
      expect(run(`local k = {}; for key in pairs(GoldCandleDB.chars) do k[#k + 1] = key end; table.sort(k); return table.concat(k, ",")`))
        .toBe("Lebowski Banker - PvP,Lebowski Budhunter - PvP,Lebowski Holyroller - PvP");
      // The newest look at the bags counts, not both; the bank nobody looked at since is kept.
      expect(run(`local c = NS.char(); return c.bags[2589] .. "," .. c.bank[2592] .. "," .. c.realm .. "," .. c.prof.Mining.rank .. "," .. c.prof.Cooking.rank`)).toBe("8,3,PvP,1,2");
      expect(run(`local c = GoldCandleDB.chars["Lebowski Banker - PvP"]; return c.bags[2589] .. "," .. c.bank[2592] .. "," .. c.guid`)).toBe("40,6,Player-1-0000000B");
      expect(run(`return (NS.holdings(2589, "house"))`)).toBe("48");
      expect(run(`local t = {}; for _, p in ipairs(GoldCandleDB.gold["Lebowski Holyroller - PvP"]) do if p[1] < 10 then t[#t + 1] = p[1] .. ":" .. p[2] end end; return table.concat(t, " ")`)).toBe("1:10 2:21 3:30");
      expect(run(`return tostring(GoldCandleDB.gold["Lebowski Holyroller - Holyroller"])`)).toBe("nil");
      // Averages stay, a newer search says what is listed; an older one changes nothing.
      expect(run(`local p = GoldCandleDB.realms["PvP - Horde"].prices; return p[2589].m .. "," .. p[2589].min .. "," .. p[2592].min .. "," .. p[4306].m`)).toBe("100,80,7,3");
      expect(run(`local n = 0; for _ in pairs(GoldCandleDB.realms) do n = n + 1 end; return n`)).toBe("1");
      expect(run(`local s = GoldCandleDB.ledger.sales; return #s .. "," .. s[1].c .. "," .. s[2].c`)).toBe("2,Lebowski Holyroller - PvP,Lebowski Banker - PvP");
      expect(run(`local m = GoldCandleDB.mail; return m.sent[1].c .. "," .. m.roles["Lebowski Banker - PvP"]`)).toBe("Lebowski Holyroller - PvP,banker");
      expect(run(`return GoldCandleDB.settings.realmByCharacter["Player-1-0000000A"] .. "," .. GoldCandleDB.settings.realmByCharacter["Player-1-0000000B"]`)).toBe("PvP,PvP");
      // Nothing left to do at the next login.
      expect(run(`return NS.fixNameRealms()`)).toBe("0");
    });

    it("gives a new Forever player one realm for every character, never the last name", () => {
      setup(FOREVER);
      expect(run(`return NS.charKey() .. "|" .. NS.realmName() .. "|" .. tostring(NS.realmVerified())`)).toBe("Lebowski Holyroller - Forever|Forever|true");
      run(`function UnitGUID() return "Player-1-0000000B" end; function UnitName() return "Lebowski", "Banker" end; function UnitFullName() return "Lebowski", "Banker" end; fire_event("PLAYER_LOGIN")`);
      expect(run(`local out = {}; for _, c in ipairs(NS.myCharacters()) do out[#out + 1] = c.key end; return table.concat(out, ",")`)).toBe("Lebowski Banker - Forever,Lebowski Holyroller - Forever");
    });

    it("leaves other clients' realms alone", () => {
      setup(`function UnitFullName() return "Tester", "Whitemane" end; GoldCandleDB = { version = 2, chars = { ["Amy - Whitemane"] = { realm = "Whitemane", faction = "Horde" } } }`);
      expect(run(`return NS.fixNameRealms() .. "," .. tostring(GoldCandleDB.chars["Amy - Whitemane"] ~= nil)`)).toBe("0,true");
      run(`function GetRealmName() return "" end; GoldCandleDB.settings.realmByCharacter = {}`);
      expect(run(`return NS.realmName()`)).toBe("Whitemane");
    });

    it("reads another account's characters filed the same way", () => {
      setup(SAVED);
      run(`GoldCandleOtherAccounts = { names = {}, chars = { ["Highpriest Cheech - Cheech"] = { account = "TWO", realm = "Cheech", faction = "Horde", seen = 5, bags = { [2589] = 2 } } } }; NS.mergeOtherAccounts()`);
      expect(run(`local c = GoldCandleDB.chars["Highpriest Cheech - PvP"]; return c.other .. "," .. c.realm .. "," .. tostring(GoldCandleDB.chars["Highpriest Cheech - Cheech"])`)).toBe("TWO,PvP,nil");
      run(`NS.mergeOtherAccounts()`);
      expect(run(`return (NS.holdings(2589, "house"))`)).toBe("50");
    });

    describe("another account that files its characters under another label", () => {
      const other = (folder: string) => `GoldCandleOtherAccounts = {
        chars = { ["Guldal Foecrusher - Forever"] = { account = "TWO", realm = "Forever", faction = "Horde", seen = 5, bags = { [2589] = 2 } } },
        names = { { name = "Lebowski-Holyroller", realm = "91", account = "KEV", mine = true }, { name = "Guldal-Foecrusher", realm = "${folder}", account = "TWO", mine = false } } }; NS.mergeOtherAccounts()`;
      const alts = () => run(`local out = {}; for _, r in ipairs(NS.altsReport()) do out[#out + 1] = r.name end; return table.concat(out, ",")`);

      it("joins them when the game keeps both in the same folder", () => {
        setup(SAVED);
        run(other("91"));
        expect(run(`return GoldCandleDB.chars["Guldal Foecrusher - PvP"].realm .. "," .. tostring(GoldCandleDB.chars["Guldal Foecrusher - Forever"])`)).toBe("PvP,nil");
        expect(alts()).toContain("Guldal Foecrusher");
      });

      it("keeps them apart in another folder", () => {
        setup(SAVED);
        run(other("92"));
        expect(alts()).not.toContain("Guldal Foecrusher");
      });

      it("works the other way round, for the new account", () => {
        setup(FOREVER);
        run(`GoldCandleOtherAccounts = { chars = { ["Lebowski Banker - PvP"] = { account = "ONE", realm = "PvP", faction = "Horde", money = 5 } },
          names = { { name = "Lebowski-Holyroller", realm = "91", account = "TWO" }, { name = "Lebowski-Banker", realm = "91", account = "ONE" } } }; NS.mergeOtherAccounts()`);
        expect(alts()).toContain("Lebowski Banker");
      });
    });

    it("says who mail is from: your alt, a guildmate, or just mail", () => {
      setup(SAVED);
      run(`ROSTER = {}; function IsInGuild() return true end
        function GetNumGuildMembers() return #ROSTER end; function GetGuildRosterInfo(i) return ROSTER[i] end
        MAILS = { { "Lebowski Banker", "bars" }, { "Holyshammy Xaldin", "elixirs" }, { "Some One", "hi" } }
        function GetInboxNumItems() return #MAILS, #MAILS end
        function GetInboxHeaderInfo(i) return nil, nil, MAILS[i][1], MAILS[i][2], 0, 0, 30 end
        function GetInboxItem() return nil end
        function kinds() local out = {}; for _, m in ipairs(NS.char().inbox.mails) do out[#out + 1] = m.k end; return table.concat(out, ",") end
        fire_event("MAIL_SHOW"); fire_event("MAIL_INBOX_UPDATE"); NS.runTimers()`);
      expect(run(`return kinds()`)).toBe("alt,other,other");
      // The guild list arrives after the inbox was read.
      run(`ROSTER = { "Holyshammy Xaldin" }; fire_event("GUILD_ROSTER_UPDATE"); NS.runTimers()`);
      expect(run(`return kinds()`)).toBe("alt,guild,other");
      // Mail saved as plain mail before the sender was known shows as an alt's.
      expect(run(`return NS.shownMailKind({ s = "Lebowski Banker", k = "other" }) .. "," .. NS.shownMailKind({ s = "Lebowski Banker", k = "sale" })`)).toBe("alt,sale");
      run(`NS.toggleWindow(); NS.selectView("mail"); NS.redraw()`);
      expect(run(`local out = {}; for _, d in ipairs(NS.listRows()) do out[#out + 1] = d.name end; return table.concat(out, " ")`)).toMatch(/From an alt.*From a guildmate/);
    });
  });

  describe("a Forever character's last name is not its realm (game test, 26 December)", () => {
    // What the game answers on WoW Forever: no realm, and UnitFullName gives the last name where a realm would be.
    const FOREVER = `LAST = "Highspirits"
      function UnitGUID() return "Player-1-" .. LAST end
      function UnitName() return "Lebowski", LAST end
      function UnitFullName() return "Lebowski", LAST end
      function GetRealmName() return "" end
      function GetNormalizedRealmName() return "" end
      GoldCandleDB.settings.realm = nil; GoldCandleDB.settings.realmByCharacter = {}; GoldCandleDB.chars = {}; GoldCandleDB.realms = {}; GoldCandleDB.gold = {}`;

    it("moves what was saved under a last name to the real realm, once, and keeps the newest of two copies", () => {
      setup();
      run(FOREVER);
      run(`GoldCandleDB.settings.realmByCharacter = { ["Player-1-Highspirits"] = "Highspirits", ["Player-1-Assets"] = "Assets" }
        GoldCandleDB.chars = {
          ["Lebowski Highspirits - PvP"] = { name = "Lebowski Highspirits", realm = "PvP", faction = "Horde", money = 5, bags = { [2589] = 40 }, bank = { [2592] = 7 } },
          ["Lebowski Highspirits - Highspirits"] = { name = "Lebowski Highspirits", realm = "Highspirits", faction = "Horde", money = 900, seen = 500, bags = { [2589] = 3 }, bagsAt = 500, bank = {}, prof = { Enchanting = { rank = 5 } } },
          ["Lebowski Assets - Assets"] = { name = "Lebowski Assets", realm = "Assets", faction = "Horde", seen = 400, mail = { [4306] = 26 }, mailAt = 400 },
          ["Lebowski Budhunter - Banker"] = { other = true, placeholder = true },
          ["Lebowski Banker - Banker"] = { name = "Lebowski Banker", realm = "Banker", faction = "Horde", seen = 300 } }
        GoldCandleDB.gold = { ["Lebowski Highspirits - PvP"] = { { 10, 1 }, { 44, 2 } }, ["Lebowski Highspirits - Highspirits"] = { { 44, 22 }, { 54, 33 } }, ["Lebowski Assets - Assets"] = { { 30, 7 } } }
        GoldCandleDB.realms = {
          ["PvP - Horde"] = { prices = { [2589] = { m = 100, seen = 50 }, [4306] = { m = 9, seen = 900 } }, lastFullScan = 50 },
          ["Highspirits - Horde"] = { prices = { [2589] = { m = 120, seen = 500 }, [4306] = { m = 8, seen = 10 } }, lastFullScan = 480 },
          ["Assets - Horde"] = { prices = { [2592] = { m = 60, seen = 400 } } } }
        GoldCandleDB.ledger.sales = { { i = 2589, q = 1, p = 5, c = "Lebowski Assets - Assets", t = 1 }, { i = 2589, q = 1, p = 5, c = "Lebowski Banker - PvP", t = 2 } }
        GoldCandleDB.mail = { roles = { banker = "Lebowski Banker - Banker" }, sent = { { c = "Lebowski Highspirits - Highspirits", to = "Lebowski Assets" } }, to = {} }`);
      expect(run(`return NS.realmName()`)).toBe("PvP");
      run(`fire_event("PLAYER_LOGIN")`);
      expect(run(`local out = {}; for k in pairs(GoldCandleDB.chars) do out[#out + 1] = k end; table.sort(out); return table.concat(out, ",")`))
        .toBe("Lebowski Assets - PvP,Lebowski Banker - PvP,Lebowski Budhunter - PvP,Lebowski Highspirits - PvP");
      // The live copy wins; what only the older one held (the bank) stays; nothing counts twice.
      expect(run(`local c = GoldCandleDB.chars["Lebowski Highspirits - PvP"]; return c.realm .. "," .. c.bags[2589] .. "," .. c.bank[2592] .. "," .. c.prof.Enchanting.rank`)).toBe("PvP,3,7,5");
      expect(run(`return (NS.holdings(2589)) .. "," .. (NS.holdings(4306, "house"))`)).toBe("3,26");
      expect(run(`local out = {}; for _, p in ipairs(GoldCandleDB.gold["Lebowski Highspirits - PvP"]) do out[#out + 1] = p[2] end; return table.concat(out, ",")`)).toMatch(/^1,22,33/);
      expect(run(`local out = {}; for k in pairs(GoldCandleDB.realms) do out[#out + 1] = k end; return table.concat(out, ",")`)).toBe("PvP - Horde");
      expect(run(`local h = NS.house(); return h.prices[2589].m .. "," .. h.prices[4306].m .. "," .. h.prices[2592].m .. "," .. h.lastFullScan`)).toBe("120,9,60,480");
      expect(run(`return GoldCandleDB.ledger.sales[1].c .. "|" .. GoldCandleDB.ledger.sales[2].c .. "|" .. GoldCandleDB.mail.roles.banker .. "|" .. GoldCandleDB.mail.sent[1].c`))
        .toBe("Lebowski Assets - PvP|Lebowski Banker - PvP|Lebowski Banker - PvP|Lebowski Highspirits - PvP");
      // That character's last name is no longer kept as its realm either: it finds PvP when it logs in.
      expect(run(`return tostring(GoldCandleDB.settings.realmByCharacter["Player-1-Assets"])`)).not.toBe("Assets");
      expect(run(`LAST = "Assets"; local realm = NS.realmName(); LAST = "Highspirits"; return realm`)).toBe("PvP");
      // Your own characters are yours again at the mailbox.
      expect(run(`return tostring(NS.senderIs("Lebowski Assets")) .. "," .. #NS.myCharacters()`)).toBe("own,4");
      expect(run(`return NS.fixNameRealms()`)).toBe("0");
    });

    it("joining two copies keeps the recipes, mail, auctions and level choices only the older one holds (game test, 27 December)", () => {
      setup();
      run(FOREVER);
      // The old copy read the Blacksmithing window; the newer one, filed under the last name, only got the ranks at login.
      run(`GoldCandleDB.chars = {
          ["Lebowski Highspirits - PvP"] = { name = "Lebowski Highspirits", realm = "PvP", faction = "Horde", seen = 100,
            prof = { Blacksmithing = { rank = 80, max = 150, at = 90, known = { [2862] = true, [2863] = true } }, Mining = { rank = 60, max = 75 },
              Cooking = { rank = 10, at = 95, known = { [2679] = true, [6888] = true } }, Engineering = { rank = 20, at = 40, known = { [4357] = true } } },
            profSeen = { Blacksmithing = true, Mining = true }, inbox = { at = 90, mails = { { s = "x" } } }, listings = { at = 95, list = { { id = 2589 } } },
            levelSwaps = { Blacksmithing = { { from = 80, to = 90, key = 2863 } } } },
          ["Lebowski Highspirits - Highspirits"] = { name = "Lebowski Highspirits", realm = "Highspirits", faction = "Horde", seen = 500,
            prof = { Blacksmithing = { rank = 89, max = 150 }, Mining = { rank = 70, max = 75, known = {} }, Cooking = { rank = 12, at = 50, known = { [2679] = true } },
              Engineering = { rank = 30, at = 450, known = { [4357] = true, [4358] = true } } },
            profSeen = {}, inbox = { at = 10, mails = {} }, listings = { at = 450, list = {} }, levelSwaps = { Blacksmithing = {} } } }
        fire_event("PLAYER_LOGIN")
        C = GoldCandleDB.chars["Lebowski Highspirits - PvP"]
        function KNOWN(p) local out = {}; for k in pairs(C.prof[p].known or {}) do out[#out + 1] = k end; table.sort(out); return C.prof[p].rank .. ":" .. table.concat(out, ",") end`);
      expect(run(`local n = 0; for _ in pairs(GoldCandleDB.chars) do n = n + 1 end; return n`)).toBe("1");
      // The newest rank with the recipes of the last window read, never the empty list.
      expect(run(`return KNOWN("Blacksmithing")`)).toBe("89:2862,2863");
      expect(run(`return KNOWN("Mining")`)).toBe("70:");
      expect(run(`return KNOWN("Cooking")`)).toBe("12:2679,6888");
      expect(run(`return KNOWN("Engineering")`)).toBe("30:4357,4358");
      expect(run(`return tostring(NS.knownRecipes()[2863])`)).toBe("Blacksmithing");
      expect(run(`return #C.inbox.mails .. "," .. C.listings.at .. "," .. #C.levelSwaps.Blacksmithing`)).toBe("1,450,1");
      expect(run(`return NS.profText(NS.altsReport()[1].profs)`)).toBe("Blacksmithing 89, Mining 70");
      // A second login changes nothing.
      run(`fire_event("PLAYER_LOGIN")`);
      expect(run(`return KNOWN("Blacksmithing")`)).toBe("89:2862,2863");
    });
  });

  it("the hover text follows the line under the mouse when the list scrolls", () => {
    setup();
    run(`TIPS, FRAMES = {}, {}; local create = CreateFrame
      GameTooltip = setmetatable({ AddLine = function(_, t) TIPS[#TIPS + 1] = t end }, { __index = function() return function() end end })
      function CreateFrame(...) local f = create(...); FRAMES[#FRAMES + 1] = f; return f end
      NS.toggleWindow(); NS.openView("settings")
      for _, f in ipairs(FRAMES) do if f.scripts.OnMouseWheel then LIST = LIST or f end end
      for _, f in ipairs(FRAMES) do if f.scripts.OnReceiveDrag and f.scripts.OnEnter and type(f.data) == "table" and f.data.hint and not f.data.id then ROW = f; break end end
      ROW.scripts.OnEnter(ROW); before, shown = #TIPS, ROW.data.hint`);
    // Drawn again with nothing moved: the tooltip is left alone.
    expect(run(`NS.drawList(); return #TIPS - before`)).toBe("0");
    expect(run(`for i = 1, 20 do
        LIST.scripts.OnMouseWheel(LIST, -1)
        if type(ROW.data) == "table" and ROW.data.hint and ROW.data.hint ~= shown then return tostring(TIPS[#TIPS] == ROW.data.hint or TIPS[#TIPS]:find(ROW.data.hint, 1, true) ~= nil) end
      end return "no other hint"`)).toBe("true");
  });

  it("uses Auctionator's price until the house is scanned", () => {
    setup();
    run(`Auctionator = { API = { v1 = { GetAuctionPriceByItemID = function(caller, id) assert(caller == "GoldCandle"); return id == 2589 and 120 or nil end } } }`);
    expect(run(`return NS.market(2589) .. "," .. tostring(NS.market(2592))`)).toBe("120,nil");
    run(`NS.recordScan(2589, {{price=100,qty=100}})`);
    expect(run(`return NS.market(2589)`)).toBe("100");
    run(`Auctionator.API.v1.GetAuctionPriceByItemID = function() error("broken") end`);
    expect(run(`return tostring(NS.market(2592))`)).toBe("nil");
  });

  it("brings TSM over by itself at the first login, with the tuned formulas", () => {
    const G = "Forever Flipping`";
    setup(`TradeSkillMasterDB = {
      ["p@Flipping@userData@items"] = { ["i:2589"] = "${G}1 - Mats", ["i:15012"] = "${G}6 - Gear" },
      ["p@Flipping@userData@groups"] = { ["${G}1 - Mats"] = { Auctioning = { "Best Flip" }, Shopping = { "Best Shopping" } }, ["${G}6 - Gear"] = { Auctioning = { "Best Gear" }, Shopping = { "Gear Shopping" } } },
      ["p@Flipping@userData@operations"] = {
        Auctioning = { ["Best Flip"] = { duration = 2, postCap = "20", cancelRepostThreshold = "max(5s, 5% safemarket)" }, ["Best Gear"] = { duration = 3, postCap = "2" } },
        Shopping = {
          ["Best Shopping"] = { maxPrice = "max(first(95% VendorSell, 0c), ifgte(DBRegionSaleRate, 0.3, ifgte(DBRegionSoldPerDay, 25, 75% safemarket, 0c), 0c))" },
          ["Gear Shopping"] = { maxPrice = "ifgte(DBRegionSaleRate, 0.2, ifgte(DBRegionSoldPerDay, 1, 60% safemarket, 0c), 0c)" },
        },
      },
    }`);
    expect(run(`return tostring(GoldCandleDB.settings.importedTSM ~= nil) .. "," .. GoldCandleDB.items["i:2589"]`)).toBe(`true,${G}1 - Mats`);
    expect(s.chat().join("\n")).toContain("Your TradeSkillMaster groups, rules and history are in GoldCandle");
    // The starter list stays out when TSM's own groups came over.
    expect(run(`return tostring(GoldCandleDB.items["i:2592"])`)).toBe("nil");
    run(`f = GoldCandleDB.rules["TSM: Best Flip / Best Shopping"]; g = GoldCandleDB.rules["TSM: Best Gear / Gear Shopping"]`);
    expect(run(`return string.format("%g,%g,%g,%g,%g", f.repostGain, f.repostMarket, f.buyRate, f.buyPerDay, f.buyMarket)`)).toBe("500,0.05,0.3,25,0.75");
    expect(run(`return string.format("%g,%g,%g", g.buyRate, g.buyPerDay, g.buyMarket)`)).toBe("0.2,1,0.6");
  });

  it("uses the tuned formulas by default: repost threshold, region demand, old rules moved", () => {
    setup(`GoldCandleDB = { rules = { Flip = { repostGain = 10000 }, Gear = { buyMarket = 0.75 }, Mine = { repostGain = 2000 } } }`);
    run(`R = GoldCandleDB.rules`);
    expect(run(`return string.format("%g,%g,%g,%g,%g", R.Flip.repostGain, R.Flip.repostMarket, R.Gear.buyMarket, R.Gear.buyRate, R.Mine.repostGain)`)).toBe("500,0.05,0.6,0.2,2000");
    // Repost threshold: the larger of 5s and 5% of the safe market.
    expect(run(`return NS.repostThreshold(4306, R.Flip)`)).toBe("500");
    run(`NS.recordScan(4306, {{price=40000,qty=100}})`);
    expect(run(`return NS.repostThreshold(4306, R.Flip)`)).toBe(String(Math.round(0.05 * Number(run(`return NS.safeMarket(4306)`)))));
    // Region demand from TSM: too rare to buy below the rule's sale rate or sold per day.
    expect(run(`return tostring(NS.tooRare(4306, R.Flip))`)).toBe("false");
    run(`TSM_API = { GetCustomPriceValue = function(src, item) if src == "dbregionsalerate" then return item == "i:4306" and 100 or 500 end return item == "i:4306" and 40000 or 30000 end }`);
    expect(run(`return tostring(NS.tooRare(4306, R.Flip)) .. "," .. tostring(NS.tooRare(2589, R.Flip))`)).toBe("true,false");
    expect(run(`return tostring(NS.tooRare(2589, R.Gear))`)).toBe("false");
  });

  it("explains how to import when TSM is not loaded", () => {
    setup();
    run(`TradeSkillMasterDB = nil; NS.importTSM()`);
    expect(s.chat().join("\n")).toContain("Enable TradeSkillMaster");
  });

  it("post scan matches the lowest price, respects the post cap and posts on click", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; GoldCandleDB.items["i:2592"] = "Cloth"; GoldCandleDB.items["i:4306"] = "Cloth"`);
    run(`NS.recordScan(2589, {{price=100,qty=100}}); NS.recordScan(2592, {{price=1000,qty=100}}); NS.recordScan(4306, {{price=1000,qty=100}})`);
    run(`BAGS[0][1] = {2589, 20}; BAGS[0][2] = {2589, 15}; BAGS[1][1] = {2592, 5}; BAGS[1][2] = {4306, 10}; BAGS[2][1] = {4306, 3, true}`);
    // Linen: others at 95 (>= floor 85): match. Wool: cheapest 700 under floor 850: kept. Silk: nobody: usual price.
    run(`LISTINGS[2589] = { {95, 30, 11}, {120, 10, 12} }; LISTINGS[2592] = { {700, 5, 21} }; LISTINGS[4306] = {}`);
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`return NS.scan.searched .. "/" .. NS.scan.total`)).toBe("3/3");
    expect(run(`for _, r in ipairs(rows()) do if r.id == 2589 then return r.state .. "," .. r.price .. "," .. r.qty .. "," .. r.reason end end`)).toBe("todo,95,20,match");
    expect(run(`for _, r in ipairs(rows()) do if r.id == 2592 then return r.state .. "," .. r.reason end end`)).toBe("skip,belowfloor");
    // Bound silk is not posted: 10 of 13 are free.
    expect(run(`for _, r in ipairs(rows()) do if r.id == 4306 then return r.state .. "," .. r.price .. "," .. r.qty .. "," .. r.reason end end`)).toBe("todo,1150,10,alone");
    run(`NS.nextAction()`);
    expect(run(`local c = CALLS[1]; return table.concat({c[1], c[4], c[5], c[6]}, ",")`)).toMatch(/^PostCommodity,2,(20|10),(95|1150)$/);
    expect(run(`return NS.currentRow().state`)).toBe("busy");
    run(`NS.nextAction()`);
    expect(run(`return #CALLS`)).toBe("1");
    run(`fire_event("AUCTION_HOUSE_AUCTION_CREATED", 1)`);
    run(`NS.nextAction(); fire_event("AUCTION_HOUSE_AUCTION_CREATED", 2)`);
    expect(run(`return #CALLS`)).toBe("2");
    expect(run(`return tostring(NS.currentRow())`)).toBe("nil");
  });

  describe("detail panel and Edit post", () => {
    const POST = `GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; GoldCandleDB.items["i:2592"] = "Cloth"; GoldCandleDB.items["i:15012"] = "Cloth"
      NS.recordScan(2589, {{price=100,qty=100}}); NS.recordScan(2592, {{price=1000,qty=100}}); NS.recordScan(15012, {{price=5000,qty=3}})
      BAGS[0][1] = {2589, 20}; BAGS[0][2] = {2589, 15}; BAGS[1][1] = {2592, 5}
      LISTINGS[2589] = { {95, 30, 11}, {120, 10, 12, 4} }; LISTINGS[2592] = { {700, 5, 21} }
      fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()
      function row(id) for _, r in ipairs(rows()) do if r.id == id then return r end end end`;

    it("posts your edited price, quantity and duration, and Reset brings GoldCandle's back", () => {
      setup();
      run(POST);
      expect(run(`local r = row(2589); return r.price .. "," .. r.qty .. "," .. r.duration`)).toBe("95,20,2");
      expect(run(`return tostring(NS.editPost(row(2589), 110, 5, 3))`)).toBe("true");
      expect(run(`local r = row(2589); return table.concat({ r.state, r.reason, r.price, r.qty, r.duration, tostring(r.edited) }, ",")`)).toBe("todo,edited,110,5,3,true");
      expect(run(`return tostring(NS.currentRow() == row(2589))`)).toBe("true");
      run(`NS.nextAction()`);
      expect(run(`local c = CALLS[1]; return table.concat({c[1], c[4], c[5], c[6]}, ",")`)).toBe("PostCommodity,3,5,110");
      // Reset (on a second row): GoldCandle's own numbers come back.
      run(`fire_event("AUCTION_HOUSE_AUCTION_CREATED", 1); CALLS = {}; OWNED = {}; NS.startPost(); NS.runTimers(); serve()`);
      run(`NS.editPost(row(2589), 150, 2, 1); NS.resetPost(row(2589))`);
      expect(run(`local r = row(2589); return table.concat({ r.state, r.reason, r.price, r.qty, r.duration, tostring(r.edited) }, ",")`)).toBe("todo,match,95,20,2,nil");
    });

    it("keeps edits inside the limits: the merchant price after the cut, the units in your bags, 2 to 24 hours", () => {
      setup();
      run(POST);
      // Linen sells to a merchant for 13c: 13 / 0.95 rounds up to 14c. Bags hold 35.
      run(`NS.editPost(row(2589), 1, 999, 9)`);
      expect(run(`local r = row(2589); return r.price .. "," .. r.qty .. "," .. r.duration`)).toBe("14,35,3");
      run(`NS.editPost(row(2589), 1e15, 0, 0)`);
      expect(run(`local r = row(2589); return tostring(r.price == 99999999999) .. "," .. r.qty .. "," .. r.duration`)).toBe("true,1,1");
      expect(run(`local _, why = NS.editPost(row(2589), "abc"); return why`)).toBe("price");
    });

    it("lets you post a row GoldCandle kept back (under your floor) at your own price", () => {
      setup();
      run(POST);
      expect(run(`local r = row(2592); return r.state .. "," .. r.reason`)).toBe("skip,belowfloor");
      expect(run(`return tostring(NS.canEditPost(row(2592)))`)).toBe("true");
      run(`NS.editPost(row(2592), 700, 5, 2)`);
      expect(run(`local r = row(2592); return r.state .. "," .. r.price .. "," .. r.qty .. "," .. tostring(r.commodity)`)).toBe("todo,700,5,true");
      run(`NS.nextAction()`);
      expect(run(`local c = CALLS[1]; return table.concat({c[1], c[4], c[5], c[6]}, ",")`)).toBe("PostCommodity,2,5,700");
      // A row being posted cannot be edited.
      expect(run(`local _, why = NS.editPost(row(2592), 800); return why`)).toBe("locked");
    });

    it("lists the house's listings cheapest first with your floor, usual price and post marked", () => {
      setup();
      run(POST);
      const list = run(`local out = {}
        for _, l in ipairs(NS.detailListings(row(2589))) do out[#out + 1] = l.marker and ("[" .. l.marker .. "]") or (l.price .. "x" .. l.qty .. (l.mine and "m" or "") .. (l.post and "p" or "")) end
        return table.concat(out, " ")`);
      // Floor 85, usual 115 (115% of 100); the post matches the 95 listing. The 120 listing holds 4 of yours.
      expect(list).toBe("[floor] 95x30p [normal] 120x4m 120x6");
      run(`NS.editPost(row(2589), 100)`);
      expect(run(`local out = {}; for _, l in ipairs(NS.detailListings(row(2589))) do out[#out + 1] = l.marker or l.price end; return table.concat(out, " ")`)).toBe("floor 95 post normal 120 120");
    });

    it("builds the panel beside the window, opens Edit post on a right-click and hides without a scan", () => {
      setup();
      run(POST);
      run(`NS.toggleWindow(); NS.selectView("post"); NS.redraw()`);
      expect(run(`return tostring(NS.detailPanel() ~= nil)`)).toBe("true");
      expect(run(`return tostring(NS.openPostEdit(row(2589))) .. "," .. tostring(NS.detailEditing())`)).toBe("true,true");
      expect(run(`return tostring(NS.detailRow == row(2589))`)).toBe("true");
      // The list's right-click opens it too.
      run(`NS.detailRow = nil; NS.redraw(); for _, d in ipairs(NS.listRows()) do if d.id == 2592 then d.onRightClick(d) end end`);
      expect(run(`return tostring(NS.detailRow == row(2592)) .. "," .. tostring(NS.detailEditing())`)).toBe("true,true");
      // Its X hides it, the Details button brings it back.
      run(`GoldCandleDB.settings.detailPanel = false; NS.redraw()`);
      expect(run(`return tostring(NS.detailEditing())`)).toBe("false");
      run(`NS.selectView("ledger"); NS.redraw(); NS.selectView("cancel"); NS.redraw()`);
    });

    // Edit boxes that keep focus and text as the game's do: hiding or leaving one ends its focus.
    const BOXES = `local create = CreateFrame
      function CreateFrame(kind, ...)
        local f = create(kind, ...)
        if kind ~= "EditBox" then return f end
        f.text, f.focus = "", false
        f.SetText = function(self, t) self.text = tostring(t) end
        f.GetText = function(self) return self.text end
        f.HasFocus = function(self) return self.focus end
        f.IsVisible = function(self) return not HIDDEN end
        f.ClearFocus = function(self) if self.focus then self.focus = false; self.scripts.OnEditFocusLost(self) end end
        return f
      end
      function type_in(box, t) box.focus = true; box.text = t; box.scripts.OnTextChanged(box, true) end
      function click(b) b.scripts.OnClick(b) end
      function editor() return NS.detailPanel().editor end
      function open_edit(id) NS.toggleWindow(); NS.selectView("post"); NS.redraw(); NS.openPostEdit(row(id)); NS.redraw() end`;

    it("a price typed for one post never lands on another, and Escape leaves the post as it was", () => {
      setup();
      run(BOXES);
      run(POST);
      run(`open_edit(2589); type_in(editor().price, "5s")`);
      // Another row is picked while the box still has the focus.
      run(`NS.openPostEdit(row(2592)); NS.redraw()`);
      expect(run(`return row(2589).price .. "," .. tostring(row(2592).price) .. "," .. row(2592).state`)).toBe("95,nil,skip");
      expect(run(`return editor().price.text .. "," .. tostring(editor().price.focus)`)).toBe(",false");
      run(`NS.openPostEdit(row(2589)); NS.redraw(); type_in(editor().price, "5s"); editor().price.scripts.OnEscapePressed(editor().price); NS.redraw()`);
      expect(run(`return row(2589).price .. "," .. editor().price.text`)).toBe("95,95c");
      // The window closes under it: nothing is applied.
      run(`type_in(editor().price, "5s"); HIDDEN = true; editor().price:ClearFocus(); HIDDEN = false`);
      expect(run(`return row(2589).price`)).toBe("95");
      // Enter applies it.
      run(`type_in(editor().price, "1s 5c"); editor().price.scripts.OnEnterPressed(editor().price); NS.redraw()`);
      expect(run(`return row(2589).price .. "," .. editor().price.text`)).toBe("105,1s 5c");
    });

    it("clicking elsewhere keeps a half-typed price waiting; another row forgets it", () => {
      setup();
      run(BOXES);
      run(POST);
      // The game ends the box's focus on the mouse press, before the row's own click.
      run(`open_edit(2589); type_in(editor().price, "5s"); editor().price:ClearFocus(); NS.redraw()`);
      expect(run(`return row(2589).price .. "," .. editor().price.text`)).toBe("95,5s");
      run(`for _, d in ipairs(NS.listRows()) do if d.id == 2592 then d.onClick(d) end end; NS.redraw()`);
      expect(run(`return row(2589).price .. "," .. tostring(row(2589).edited) .. "," .. tostring(row(2592).price)`)).toBe("95,nil,nil");
      run(`NS.openPostEdit(row(2589)); NS.redraw()`);
      expect(run(`return editor().price.text`)).toBe("95c");
      // The big button still applies it first.
      run(`type_in(editor().price, "1s 10c"); editor().price:ClearFocus(); NS.nextAction()`);
      expect(run(`return #CALLS .. "," .. row(2589).price`)).toBe("0,110");
    });

    it("the big button follows the post whose editor is open", () => {
      setup();
      run(POST);
      run(`GoldCandleDB.items["i:4306"] = "Cloth"; NS.recordScan(4306, {{price=1000,qty=100}}); BAGS[0][5] = {4306, 10}; LISTINGS[4306] = { {1000, 5, 41} }
        NS.startPost(); NS.runTimers(); serve(); NS.toggleWindow(); NS.selectView("post"); NS.redraw(); NS.pickRow(row(2589)); NS.redraw()`);
      expect(run(`return NS.currentRow().id .. "," .. row(4306).state`)).toBe("2589,todo");
      run(`for _, d in ipairs(NS.listRows()) do if d.id == 4306 then d.onRightClick(d) end end`);
      expect(run(`return NS.currentRow().id .. "," .. tostring(NS.detailEditing()) .. "," .. tostring(NS.detailRow == row(4306))`)).toBe("4306,true,true");
    });

    it("the big button applies a price still being typed first and posts on the next press", () => {
      setup();
      run(BOXES);
      run(POST);
      run(`open_edit(2589); type_in(editor().price, "1s 10c"); NS.nextAction()`);
      expect(run(`return #CALLS .. "," .. row(2589).price .. "," .. row(2589).state`)).toBe("0,110,todo");
      run(`NS.nextAction()`);
      expect(run(`local c = CALLS[1]; return c[1] .. "," .. c[6]`)).toBe("PostCommodity,110");
    });

    it("a button of the editor keeps what you typed before it", () => {
      setup();
      run(BOXES);
      run(POST);
      run(`open_edit(2589); type_in(editor().price, "2s"); click(editor().under)`);
      expect(run(`return row(2589).price`)).toBe("199");
      run(`type_in(editor().price, "3s"); click(editor().durations[3])`);
      expect(run(`return row(2589).price .. "," .. row(2589).duration`)).toBe("300,3");
      run(`type_in(editor().price, "4s"); click(editor().reset)`);
      expect(run(`return row(2589).price .. "," .. tostring(row(2589).edited)`)).toBe("95,nil");
    });

    it("changing only the duration of a post kept back starts at your floor, never at the merchant's price", () => {
      setup();
      run(POST);
      // Wool: lowest 700 under the floor of 850. Without a price of its own the edit starts at the floor.
      run(`NS.editPost(row(2592), nil, nil, 3)`);
      expect(run(`local r = row(2592); return r.price .. "," .. r.duration .. "," .. r.state`)).toBe("850,3,todo");
    });

    it("an edited post stays good for two minutes from the edit, not from the scan", () => {
      setup();
      run(`NOW_T = 100; GetTime = function() return NOW_T end`);
      run(POST);
      run(`NOW_T = 300; NS.editPost(row(2589), 110); NS.nextAction()`);
      expect(run(`local c = CALLS[1]; return c[1] .. "," .. c[6]`)).toBe("PostCommodity,110");
    });

    it("keeps a gear item's post at one", () => {
      setup();
      run(`GoldCandleDB.groups.Gear = { rule = "Gear" }; GoldCandleDB.items["i:15012"] = "Gear"; NS.recordScan(15012, {{price=5000,qty=3}})
        BAGS[0][1] = {15012, 1}; GEAR[15012] = { {6000, 31} }
        fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()`);
      run(`for _, r in ipairs(rows()) do if r.id == 15012 then NS.editPost(r, 5500, 4, 3) end end`);
      expect(run(`for _, r in ipairs(rows()) do if r.id == 15012 then return r.qty .. "," .. r.price .. "," .. r.duration end end`)).toBe("1,5500,3");
      run(`NS.nextAction()`);
      expect(run(`local c = CALLS[1]; return table.concat({c[1], c[4], c[5], c[6]}, ",")`)).toBe("PostItem,3,1,5500");
    });
  });

  it("a post the house never answers fails that row only; an unanswered purchase locks buying until reopened", () => {
    setup();
    run(`NOW_T = 100; GetTime = function() return NOW_T end
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; GoldCandleDB.items["i:4306"] = "Cloth"
      NS.recordScan(2589, {{price=100,qty=100}}); NS.recordScan(4306, {{price=1000,qty=100}})
      BAGS[0][1] = {2589, 20}; BAGS[0][2] = {4306, 10}
      LISTINGS[2589] = { {95, 30, 11} }; LISTINGS[4306] = {}
      fire_event("AUCTION_HOUSE_SHOW"); SlashCmdList.GOLDCANDLE("post"); NS.runTimers(); serve()`);
    run(`SlashCmdList.GOLDCANDLE("post")`); // sends the first post; the house never answers
    expect(run(`return NS.currentRow().state`)).toBe("busy");
    run(`NOW_T = 120; NS.checkBusy()`);
    expect(run(`return tostring(NS.outcomeLocked())`)).toBe("false");
    expect(s.chat().join("\n")).toMatch(/did not answer\. Press again/);
    // The next /candle post goes on with the other row.
    const before = run(`return #CALLS`);
    run(`SlashCmdList.GOLDCANDLE("post")`);
    expect(Number(run(`return #CALLS`))).toBe(Number(before) + 1);
    run(`fire_event("AUCTION_HOUSE_AUCTION_CREATED", 2)`);
    expect(run(`return tostring(NS.currentRow())`)).toBe("nil");
    // A purchase the house never answers keeps the lock, and says how to clear it.
    run(`GoldCandleDB.items["i:2592"] = "Cloth"; NS.recordScan(2592, {{price=1000,qty=100}}); LISTINGS[2592] = { {600, 10, 21} }
      NOW_T = 150; NS.startBuy(); NOW_T = 155; serve(); NOW_T = 160; serve(); NS.nextAction(); fire_event("COMMODITY_PRICE_UPDATED", 600, 6000); NS.nextAction()`);
    run(`NOW_T = 200; NS.checkBusy()`);
    expect(run(`return tostring(NS.outcomeLocked())`)).toBe("true");
    run(`SlashCmdList.GOLDCANDLE("buy")`);
    expect(s.chat().join("\n")).toMatch(/Close and reopen it to go on/);
    run(`fire_event("AUCTION_HOUSE_CLOSED"); fire_event("AUCTION_HOUSE_SHOW")`);
    expect(run(`return tostring(NS.outcomeLocked())`)).toBe("false");
  });

  it("the bank's Take to post button shows beside a bag addon's bank window, or on its own", () => {
    setup();
    run(`BankFrame = nil; fire_event("BANKFRAME_OPENED")`);
    expect(run(`return tostring(NS.restockButton() ~= nil) .. "," .. tostring(NS.restockAnchor)`)).toBe("true,false");
    // A bag addon's bank window (Baganator here) is used once it is on screen.
    run(`Baganator_SingleViewBankViewFrame = { IsVisible = function() return true end }; NS.placeRestockButton()`);
    expect(run(`return tostring(NS.restockAnchor == Baganator_SingleViewBankViewFrame)`)).toBe("true");
    expect(run(`local _, name = NS.bankHost(); return name`)).toBe("Baganator_SingleViewBankViewFrame");
  });

  it("post scan looks past a few cheap commodity units under the floor, never past a wall", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2592"] = "Cloth"; NS.recordScan(2592, {{price=1000,qty=100}}); BAGS[1][1] = {2592, 5}`);
    // 5 units at 700 under the floor (850), up to half the post cap (10): they sell first, so match 900.
    run(`LISTINGS[2592] = { {700, 5, 21}, {900, 40, 22} }; fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.price .. "," .. r.reason`)).toBe("todo,900,thinwall");
    // 15 units under the floor is a wall: keep the stock.
    run(`LISTINGS[2592] = { {700, 15, 21}, {900, 40, 22} }; NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason`)).toBe("skip,belowfloor");
  });

  it("leaves a lone listing far under the rest out when posting and cancelling, unless /gc lone off", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2592"] = "Cloth"; NS.recordScan(2592, {{price=1000,qty=100}}); BAGS[1][1] = {2592, 5}`);
    // One unit at 900 (above the floor, 850) under half of the next price, 2000, with 40 more above it: match 2000.
    run(`LISTINGS[2592] = { {900, 1, 21}, {2000, 40, 22} }; fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.price .. "," .. r.reason`)).toBe("todo,2000,lone");
    // Ten units there are no lone listing: match them.
    run(`LISTINGS[2592] = { {900, 10, 21}, {2000, 40, 22} }; NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.price .. "," .. r.reason`)).toBe("todo,900,match");
    // Nothing else listed above it: nothing to compare with.
    run(`LISTINGS[2592] = { {900, 1, 21} }; NS.startPost(); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.price .. "," .. r.reason`)).toBe("900,match");
    // Cancel: a lone cheap listing does not make your auction undercut.
    run(`OWNED = { { auctionID = 100, itemKey = { itemID = 2592 }, status = 0, quantity = 5, buyoutAmount = 2000 } }`);
    run(`LISTINGS[2592] = { {900, 1, 101}, {2000, 5, 100, 5}, {2100, 40, 102} }; NS.startCancel(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason`)).toBe("skip,ok");
    run(`SlashCmdList.GOLDCANDLE("lone off")`);
    expect(s.chat().join("\n")).toContain("The lowest listing is always matched");
    run(`NS.startCancel(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason .. "," .. r.newPrice`)).toBe("todo,undercut,900");
    run(`LISTINGS[2592] = { {900, 1, 21}, {2000, 40, 22} }; OWNED = {}; NS.startPost(); fire_event("OWNED_AUCTIONS_UPDATED"); NS.runTimers(); serve()`);
    expect(run(`local r = rows()[1]; return r.price .. "," .. r.reason`)).toBe("900,match");
    run(`SlashCmdList.GOLDCANDLE("lone on")`);
    expect(run(`return tostring(GoldCandleDB.settings.ignoreLoneListing)`)).toBe("true");
  });

  it("masks your own gold and profit while the Guilded addon's streamer mode hides gold, and leaves prices", () => {
    setup();
    expect(run(`return NS.ownMoney(123456, true)`)).toBe("12g 34s 56c");
    expect(run(`return tostring(NS.streamerHidesGold())`)).toBe("false");
    run(`STREAM_ON = true; GuildedAPI = { IsStreamerMode = function(part) return STREAM_ON and part == "gold" end }`);
    expect(run(`return NS.ownMoney(123456, true)`)).toBe("***");
    expect(run(`return tostring(NS.signedMoney(500):find("***", 1, true) ~= nil)`)).toBe("true");
    expect(run(`return tostring(NS.headerText():find("***", 1, true) ~= nil)`)).toBe("true");
    run(`TT = { lines = {} }; function TT:AddLine(t) self.lines[#self.lines + 1] = t end; function TT:AddDoubleLine(a, b) self.lines[#self.lines + 1] = a .. "=" .. b end; NS.minimapTooltip(TT)`);
    expect(run(`return table.concat(TT.lines, "\\n")`)).toContain("Gold on your characters=***");
    expect(run(`return table.concat(TT.lines, "\\n")`)).toContain("Profit, last 24 hours=");
    expect(run(`for _, l in ipairs(TT.lines) do if l:find("Profit, last 24 hours", 1, true) then return tostring(l:find("***", 1, true) ~= nil) end end`)).toBe("true");
    // Auction prices are the house's: they stay.
    run(`NS.recordScan(4306, {{price=1000,qty=100}})`);
    expect(run(`for _, l in ipairs(NS.tooltipLines(4306)) do if l[1] == "Market" then return tostring(l[2]:find("***", 1, true) ~= nil) end end`)).toBe("false");
    run(`STREAM_ON = false`);
    expect(run(`return NS.ownMoney(123456, true)`)).toBe("12g 34s 56c");
    expect(run(`return tostring(NS.headerText():find("***", 1, true) ~= nil)`)).toBe("false");
    // An older Guilded without IsStreamerMode: its saved switch is read instead, with its own gold part.
    run(`GuildedAPI = nil; GuildedDB = { settings = { streamerMode = true } }`);
    expect(run(`return tostring(NS.streamerHidesGold())`)).toBe("true");
    run(`GuildedDB.settings.streamerHide = { gold = false }`);
    expect(run(`return tostring(NS.streamerHidesGold())`)).toBe("false");
  });

  it("a clicked row goes next, the key binding acts like the button, and a finished run is summed up", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; GoldCandleDB.items["i:4306"] = "Cloth"`);
    run(`NS.recordScan(2589, {{price=100,qty=100}}); NS.recordScan(4306, {{price=1000,qty=100}})`);
    run(`BAGS[0][1] = {2589, 20}; BAGS[0][2] = {4306, 10}`);
    run(`LISTINGS[2589] = { {95, 30, 11} }; LISTINGS[4306] = {}`);
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.runTimers(); serve()`);
    run(`for _, r in ipairs(rows()) do if r.id == 4306 then silk = r end end; NS.pickRow(silk)`);
    expect(run(`return NS.currentRow().id`)).toBe("4306");
    run(`GoldCandle_Next()`);
    expect(run(`return CALLS[1][1] .. "," .. CALLS[1][6]`)).toBe("PostCommodity,1150");
    // While one waits for the house, another row cannot be picked.
    run(`for _, r in ipairs(rows()) do if r.id == 2589 then linen = r end end; NS.pickRow(linen)`);
    expect(run(`return NS.currentRow().id`)).toBe("4306");
    run(`fire_event("AUCTION_HOUSE_AUCTION_CREATED", 1); GoldCandle_Next(); fire_event("AUCTION_HOUSE_AUCTION_CREATED", 2)`);
    expect(s.chat().join("\n")).toContain("Posted 2 auctions worth");
  });

  it("post cap counts what is already on the auction house", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"`);
    run(`NS.recordScan(2589, {{price=100,qty=100}}); BAGS[0][1] = {2589, 50}`);
    run(`OWNED = { { auctionID = 5, itemKey = { itemID = 2589 }, status = 0, quantity = 15, buyoutAmount = 95 } }`);
    run(`LISTINGS[2589] = { {95, 15, 5, 15} }`);
    run(`fire_event("AUCTION_HOUSE_SHOW"); fire_event("OWNED_AUCTIONS_UPDATED"); NS.startPost(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    // Only my own listing at 95: nobody else sells it, usual price; 20 - 15 = 5 more.
    expect(run(`local r = rows()[1]; return r.qty .. "," .. r.reason`)).toBe("5,alone");
  });

  it("cancel scan cancels undercut and newer equal listings, keeps below-floor ones", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; for _, id in ipairs({2589, 2592, 4306}) do GoldCandleDB.items["i:" .. id] = "Cloth"; NS.recordScan(id, {{price=1000,qty=100}}) end`);
    run(`OWNED = {
      { auctionID = 100, itemKey = { itemID = 2589 }, status = 0, quantity = 10, buyoutAmount = 1000 },
      { auctionID = 200, itemKey = { itemID = 2592 }, status = 0, quantity = 10, buyoutAmount = 1000 },
      { auctionID = 300, itemKey = { itemID = 4306 }, status = 0, quantity = 10, buyoutAmount = 1000 },
    }`);
    run(`LISTINGS[2589] = { {950, 5, 101}, {1000, 10, 100, 10} }`); // undercut, still above floor 850
    run(`LISTINGS[2592] = { {1000, 10, 200, 10}, {1000, 3, 250} }`); // newer listing at my price
    run(`LISTINGS[4306] = { {500, 50, 301}, {1000, 10, 300, 10} }`); // under my floor: keep
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startCancel(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    expect(run(`for _, r in ipairs(rows()) do if r.id == 2589 then return r.state .. "," .. r.reason end end`)).toBe("todo,undercut");
    expect(run(`for _, r in ipairs(rows()) do if r.id == 2592 then return r.state .. "," .. r.reason end end`)).toBe("todo,newer");
    expect(run(`for _, r in ipairs(rows()) do if r.id == 4306 then return r.state .. "," .. r.reason end end`)).toBe("skip,belowfloor");
    run(`NS.nextAction()`);
    expect(run(`return CALLS[1][1]`)).toBe("CancelAuction");
    run(`fire_event("AUCTION_CANCELED", CALLS[1][2])`);
    expect(run(`return #GoldCandleDB.ledger.cancelled`)).toBe("1");
  });

  it("cancels to raise the price when it can go up by the repost gain", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; NS.recordScan(2589, {{price=100000,qty=100}})`);
    run(`OWNED = { { auctionID = 1, itemKey = { itemID = 2589 }, status = 0, quantity = 5, buyoutAmount = 90000 } }`);
    run(`LISTINGS[2589] = { {90000, 5, 1, 5}, {120000, 5, 2} }`);
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startCancel(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason .. "," .. r.newPrice`)).toBe("todo,raise,120000");
  });

  it("buy scan buys a commodity in two clicks and records it; a price jump skips", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:4306"] = "Cloth"; NS.recordScan(4306, {{price=1000,qty=100}})`);
    run(`LISTINGS[4306] = { {600, 10, 1}, {700, 5, 2}, {760, 5, 3}, {900, 50, 4} }`); // buy price 750
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startBuy(); serve()`);
    expect(run(`local r = rows()[1]; return r.qty .. "," .. r.price .. "," .. r.total`)).toBe("15,633,9500");
    run(`NS.nextAction()`);
    expect(run(`return CALLS[1][1] .. CALLS[1][3]`)).toBe("Start15");
    run(`fire_event("COMMODITY_PRICE_UPDATED", 640, 9600)`);
    expect(run(`return NS.currentRow().state`)).toBe("confirm");
    run(`NS.nextAction()`);
    expect(run(`return CALLS[2][1]`)).toBe("Confirm");
    run(`fire_event("COMMODITY_PURCHASE_SUCCEEDED")`);
    expect(run(`local b = GoldCandleDB.ledger.buys[1]; return b.i .. "," .. b.q .. "," .. b.p`)).toBe("4306,15,640");
    // Again, but the price moved above the buy limit before the confirm.
    run(`NS.startBuy(); serve(); NS.nextAction(); fire_event("COMMODITY_PRICE_UPDATED", 800, 12000)`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason`)).toBe("skip,pricemoved");
    expect(run(`return CALLS[#CALLS][1]`)).toBe("CancelPurchase");
  });

  it("daily run: one key walks cancel, post and buy, then sums the run up and keeps it", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }
      for _, id in ipairs({2589, 2592, 4306}) do GoldCandleDB.items["i:" .. id] = "Cloth"; NS.recordScan(id, {{price=1000,qty=100}}) end
      OWNED = { { auctionID = 100, itemKey = { itemID = 2589 }, status = 0, quantity = 10, buyoutAmount = 1000 } }
      LISTINGS[2589] = { {950, 5, 101}, {1000, 10, 100, 10} }
      LISTINGS[2592] = { {600, 4, 201} }
      LISTINGS[4306] = {}
      BAGS[0][1] = { 4306, 10 }
      fire_event("AUCTION_HOUSE_SHOW"); NS.openView("today"); NS.redraw()
      GoldCandle_Next(); fire_event("OWNED_AUCTIONS_UPDATED"); serve()`);
    expect(run(`return NS.routineKind() .. "," .. NS.currentRow().reason`)).toBe("cancel,undercut");
    run(`GoldCandle_Next(); fire_event("AUCTION_CANCELED", 100); NS.redraw()`);
    expect(run(`return CALLS[1][1]`)).toBe("CancelAuction");
    // Nothing left to click: the step moves on by itself after a short pause.
    run(`OWNED = {}; NS.routineTick(1); serve()`);
    expect(run(`return NS.routineKind() .. "," .. NS.currentRow().id`)).toBe("post,4306");
    run(`GoldCandle_Next(); fire_event("AUCTION_HOUSE_AUCTION_CREATED", 1); NS.redraw()`);
    // The key also moves on without waiting.
    run(`GoldCandle_Next(); serve()`);
    expect(run(`return NS.routineKind() .. "," .. NS.currentRow().id`)).toBe("buy,2592");
    run(`GoldCandle_Next(); fire_event("COMMODITY_PRICE_UPDATED", 600, 2400); GoldCandle_Next(); fire_event("COMMODITY_PURCHASE_SUCCEEDED"); NS.redraw()`);
    run(`GoldCandle_Next()`);
    expect(run(`return tostring(NS.routineActive())`)).toBe("false");
    expect(run(`local r = GoldCandleDB.runs[1]; return r.cancel .. "," .. r.post .. "," .. r.buy .. "," .. r.spent`)).toBe("1,1,1,2400");
    expect(s.chat().join("\n")).toMatch(/Daily run done in .*: cancelled 1, posted 1 worth .*, bought 1 for/);
    // The Today page draws its numbers.
    run(`NS.redraw()`);
    expect(run(`local t = NS.todayStats(); return t.totals.boughtCount .. "," .. tostring(t.lastRun ~= nil)`)).toBe("4,true");
  });

  it("gear is searched by browse then item search and priced per variant", () => {
    setup();
    run(`GoldCandleDB.groups.Gear = { rule = "Gear" }; GoldCandleDB.items["i:15012"] = "Gear"; NS.recordScan(15012, {{price=20000,qty=10}})`);
    const bear = "|Hitem:15012::::::1001:::60:::::|h";
    const monkey = "|Hitem:15012::::::1002:::60:::::|h";
    run(`BAGS[0][1] = {15012, 1, false, "${bear}"}`);
    // The random suffix (field 7 of the item link) tells "of the Bear" from "of the Monkey".
    // Forever reports a count of like listings as the quantity of a gear piece: one buy is still one item for the buyout.
    run(`GEAR[15012] = { {15000, 7, false, "${monkey}"}, {19000, 8, false, "${bear}", 37} }`);
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. tostring(r.price) .. "," .. tostring(r.reason)`)).toBe("todo,19000,match");
    expect(run(`return NS.auctionIndex[8].qty .. "," .. NS.auctionIndex[8].price`)).toBe("1,19000");
    run(`NS.nextAction()`);
    expect(run(`return CALLS[1][1] .. "," .. CALLS[1][4] .. "," .. CALLS[1][6]`)).toBe("PostItem,3,19000");
  });

  it("open all collects sale gold, records the sale and expired items, skips cash on delivery", () => {
    setup();
    run(`AUCTION_EXPIRED_MAIL_SUBJECT = "Auction expired: %s"; AUCTION_SOLD_MAIL_SUBJECT = "Auction successful: %s"
      MAILS = {
        { sender = "Auction House", subject = "Auction successful: Silk Cloth", money = 9500, cod = 0, items = {}, invoice = { "seller", "Silk Cloth", "Bob", 10000, 10000, 0, 500, 0, 0, 0, 10 } },
        { sender = "Amy", subject = "Pay me", money = 0, cod = 500, items = { {2589, 1} } },
        { sender = "Auction House", subject = "Auction expired: Linen Cloth", money = 0, cod = 0, items = { {2589, 20} } },
      }
      function GetInboxNumItems() return #MAILS end
      function GetInboxHeaderInfo(i) local m = MAILS[i]; if not m then return end; local n = 0; for _ in pairs(m.items) do n = n + 1 end
        return nil, nil, m.sender, m.subject, m.money, m.cod, 3, n, false, false, false, false, false end
      function GetInboxInvoiceInfo(i) local m = MAILS[i]; if m and m.invoice then return unpack(m.invoice) end end
      function GetInboxItem(i, j) local m = MAILS[i]; local it = m and m.items[j]; if it then return ITEMS[it[1]][1], it[1], 1, it[2] end end
      function TakeInboxMoney(i) MAILS[i].money = 0 end
      function TakeInboxItem(i, j) table.remove(MAILS[i].items, j) end
      ATTACHMENTS_MAX_RECEIVE = 16`);
    // Re-load the ledger so its hooks wrap these mail functions, as in the game where they exist at load.
    run(`loadaddon("GoldCandle", [====[${addonSource("../GoldCandle/Ledger.lua")}]====], NS)`);
    run(`NS.openAll(); for _ = 1, 20 do NS.runTimers() end`);
    expect(run(`local s = GoldCandleDB.ledger.sales[1]; return s.i .. "," .. s.q .. "," .. s.p .. "," .. s.o`)).toBe("4306,10,1000,Bob");
    expect(run(`return GoldCandleDB.ledger.sales[1].fee .. "," .. GoldCandleDB.ledger.sales[1].net`)).toBe("500,9500");
    expect(run(`return #GoldCandleDB.ledger.expired`)).toBe("1");
    expect(run(`return MAILS[2].cod .. "," .. #MAILS[2].items`)).toBe("500,1");
    expect(s.chat().join("\n")).toMatch(/Mail collected: .* from 1 sales, 1 items, 1 expired/);
  });

  it("Open all takes the gold of every mail with full bags, and goes on past a mail that cannot be taken", () => {
    setup();
    const mailbox = `function GetInboxNumItems() return #MAILS end
      function GetInboxHeaderInfo(i) local m = MAILS[i]; return "", "", m.from, m.subject, m.money, 0, 20, #m.items > 0 and #m.items or nil end
      function GetInboxInvoiceInfo() end
      function GetInboxItem(i, j) local m = MAILS[i]; local it = m and m.items[j]; if it then return ITEMS[it[1]][1], it[1], 1, it[2] end end
      function TakeInboxMoney(i) MAILS[i].money = 0 end
      function TakeInboxItem(i, j) if not MAILS[i].stuck then table.remove(MAILS[i].items, j) end end
      ATTACHMENTS_MAX_RECEIVE = 16`;
    run(`FREE_SLOTS = 0; MAILS = { { from = "A", subject = "one", money = 500, items = {} }, { from = "B", subject = "two", money = 300, items = {} }, { from = "C", subject = "three", money = 0, items = { {2589, 5} } } }`);
    run(mailbox);
    run(`loadaddon("GoldCandle", [====[${addonSource("../GoldCandle/Ledger.lua")}]====], NS)`);
    run(`NS.openAll(); for _ = 1, 30 do fire_event("MAIL_INBOX_UPDATE"); NS.runTimers() end`);
    expect(run(`return MAILS[1].money .. "," .. MAILS[2].money .. "," .. #MAILS[3].items`)).toBe("0,0,1");
    expect(s.chat().join("\n")).toMatch(/Mail collected: .*8.*Your bags are full\./);
    run(`FREE_SLOTS = 5; MAILS[3].stuck = true; MAILS[1].money = 700; NS.openAll(); for _ = 1, 30 do fire_event("MAIL_INBOX_UPDATE"); NS.runTimers() end`);
    expect(run(`return MAILS[1].money .. "," .. #MAILS[3].items .. "," .. tostring(NS.isOpeningMail())`)).toBe("0,1,false");
    expect(s.chat().join("\n")).toMatch(/could not be confirmed/);
  });

  describe("Open all and gold from someone you don't know (F8)", () => {
    const MAILBOX = `FEED = {
        { sender = "Amy Banker", subject = "For you", money = 700, reply = true },
        { sender = "Mate-TestRealm", subject = "Dues", money = 300, reply = true },
        { sender = "Pal", subject = "hi", money = 200, reply = true },
        { sender = "Buyer", subject = "for the crate", money = 100, reply = true },
        { sender = "Goldy", subject = "gift", money = 50000, reply = true, items = { {2589, 5} } },
        { sender = "Goldy", subject = "more", money = 10000, reply = true },
        { sender = "Other", subject = "gift", money = 900, reply = true },
        { sender = "Goldy", subject = "my own mail back", money = 40, reply = true, returned = true },
        { sender = "Stranger", subject = "no gold", money = 0, reply = true, items = { {2589, 2} } },
        { sender = "Auction House", subject = "Auction successful: Silk Cloth", money = 9500, reply = false },
      }
      MAILS = {}
      for i, m in ipairs(FEED) do MAILS[i] = m; m.items = m.items or {} end
      function GetInboxNumItems() return #MAILS end
      function GetInboxHeaderInfo(i) local m = MAILS[i]; if not m then return end
        return nil, nil, m.sender, m.subject, m.money, 0, 3, #m.items, false, m.returned or false, false, m.reply, false end
      function GetInboxInvoiceInfo() end
      function GetInboxItem(i, j) local m = MAILS[i]; local it = m and m.items[j]; if it then return ITEMS[it[1]][1], it[1], 1, it[2] end end
      TAKEN = {}
      function TakeInboxMoney(i) TAKEN[#TAKEN + 1] = MAILS[i].sender .. ":" .. MAILS[i].money; MAILS[i].money = 0 end
      function TakeInboxItem(i, j) table.remove(MAILS[i].items, j) end
      ATTACHMENTS_MAX_RECEIVE = 16
      function GetNumGuildMembers() return 1 end
      function GetGuildRosterInfo() return "Mate-TestRealm" end
      C_FriendList = { GetNumFriends = function() return 1 end, GetFriendInfoByIndex = function() return { name = "pal" } end }
      GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      table.insert(GoldCandleDB.ledger.sales, { i = 4306, q = 1, p = 5, o = "Buyer", t = 1, s = "Auction" })
      function drain() for _ = 1, 40 do NS.runTimers() end end`;
    const mailbox = () => {
      setup();
      run(MAILBOX);
      run(`loadaddon("GoldCandle", [====[${addonSource("../GoldCandle/Ledger.lua")}]====], NS); NS.openAll(); drain()`);
    };
    const taken = () => run(`table.sort(TAKEN); return table.concat(TAKEN, " ")`);

    it("collects everything else first, then asks once per sender with the total", () => {
      mailbox();
      expect(taken()).toBe("Amy Banker:700 Auction House:9500 Buyer:100 Goldy:40 Mate-TestRealm:300 Pal:200");
      // The whole mail waits, its items too; a stranger's mail without gold is opened as before.
      expect(run(`return #MAILS[5].items .. "," .. #MAILS[9].items`)).toBe("1,0");
      expect(run(`return NS.mailQuestion().who.sender .. "," .. NS.mailQuestion().who.money .. "," .. NS.mailQuestion().who.mails`)).toMatch(/^(Goldy,60000,2|Other,900,1)$/);
      expect(run(`return tostring(NS.isOpeningMail())`)).toBe("false");
    });

    it("takes what you say yes to and leaves the rest without asking again", () => {
      mailbox();
      run(`TAKEN = {}; for _ = 1, 2 do NS.mailQuestion().answer(NS.mailQuestion().who.sender == "Goldy") end; drain()`);
      expect(taken()).toBe("Goldy:10000 Goldy:50000");
      expect(run(`return MAILS[7].money .. "," .. #MAILS[5].items`)).toBe("900,0");
      run(`ASKED = 0; local ask = NS.askMailGold; NS.askMailGold = function(l) ASKED = ASKED + #l; return ask(l) end; TAKEN = {}`);
      // Pressed again later, the one you left is asked about again.
      run(`NS.openAll(); drain()`);
      expect(run(`return ASKED .. "," .. #TAKEN`)).toBe("1,0");
    });

    it("asks nothing with the switch off, and someone you mailed is no stranger", () => {
      setup();
      run(MAILBOX);
      run(`table.insert(NS.mailStore().sent, { to = "Other", t = 1 })`);
      expect(run(`return tostring(NS.senderIs("Other")) .. "," .. tostring(NS.senderIs("Goldy")) .. "," .. tostring(NS.senderIs("Mate-Elsewhere")) .. "," .. tostring(NS.senderIs(nil))`)).toBe("traded,nil,nil,nil");
      run(`GoldCandleDB.settings.mailAskGold = false
        loadaddon("GoldCandle", [====[${addonSource("../GoldCandle/Ledger.lua")}]====], NS); NS.openAll(); drain()`);
      expect(run(`local left = 0; for _, m in ipairs(MAILS) do left = left + m.money end; return left`)).toBe("0");
      expect(run(`return tostring(NS.mailQuestion())`)).toBe("nil");
    });
  });

  it("the whole house scan is read in slices and finds vendor deals", () => {
    setup();
    run(`REPLICATE = {}
      for i = 1, 4000 do REPLICATE[i] = { 2589, 20, 2000 } end
      REPLICATE[4001] = { 4306, 5, 500 }
      fire_event("AUCTION_HOUSE_SHOW")`);
    expect(run(`return tostring(NS.startFullScan())`)).toBe("true");
    run(`fire_event("REPLICATE_ITEM_LIST_UPDATE")`);
    run(`for _ = 1, 3 do NS.fullScanStep() end`);
    expect(run(`return tostring(NS.fullScanState ~= nil)`)).toBe("true");
    run(`for _ = 1, 10 do NS.fullScanStep() end`);
    expect(run(`return tostring(NS.fullScanState)`)).toBe("nil");
    expect(run(`return NS.minBuyout(2589)`)).toBe("100");
    // Silk at 100c each, a merchant pays 150c.
    expect(run(`return NS.vendorDeals[4306]`)).toBe("100");
    expect(run(`return tostring(NS.vendorDeals[2589])`)).toBe("nil");
    expect(run(`return tostring(NS.startFullScan())`)).toBe("false");
    // After a /reload (deals forgotten, scan still fresh) the vendor scan rebuilds them from saved prices.
    run(`NS.vendorDeals = nil; NS.startVendor()`);
    expect(run(`return NS.vendorDeals[4306] .. "," .. NS.scan.kind .. "," .. NS.scan.total`)).toBe("100,vendor,1");
  });

  it("records gold per hour and adds up every character", () => {
    setup();
    run(`NS.recordGold("A - R", 100, 1800000000); NS.recordGold("A - R", 200, 1800000000 + 60); NS.recordGold("A - R", 300, 1800000000 + 7200)`);
    expect(run(`return #GoldCandleDB.gold["A - R"]`)).toBe("2");
    run(`NS.recordGold("B - R", 1000, 1800000000 - 86400 * 3)`);
    // Now: A has 200 (the 300 is later), B 1000, and the logged in character 50000.
    expect(run(`local h = NS.goldHistory(2); return h[2]`)).toBe("51200");
  });

  it("builds the window, its tabs and the tooltip lines without errors", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; NS.recordScan(2589, {{price=100,qty=10}})`);
    run(`NS.toggleWindow(); for _, v in ipairs({"today","post","cancel","buy","vendor","ledger","stock","groups"}) do NS.selectView(v) end`);
    expect(run(`return tostring(NS.stockValue() >= 0)`)).toBe("true");
    run(`fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); NS.redraw(); NS.runTimers()`);
    expect(run(`local n = 0; for _, l in ipairs(NS.tooltipLines(2589)) do n = n + 1 end; return n`)).toBe("4");
    expect(run(`return NS.tooltipLines(2589)[4][2]`)).toBe("Cloth");
  });

  it("books: oldest units sold first, the real house cut, deposits, per character and CSV", () => {
    setup();
    run(`DAY = 86400; T0 = NS.now() - 20 * DAY
      local A, B = "Lebowski - PvP", "Lebowski Banker - PvP"
      local L = GoldCandleDB.ledger
      L.buys[#L.buys + 1] = { i = 4306, q = 10, p = 100, c = A, t = T0 }
      L.buys[#L.buys + 1] = { i = 4306, q = 10, p = 200, c = A, t = T0 + DAY }
      -- 15 sold: 10 from the 100c lot, 5 from the 200c lot. The mail said the cut was 300c.
      L.sales[#L.sales + 1] = { i = 4306, q = 15, p = 400, c = B, t = T0 + 3 * DAY, s = "Auction", f = 300 }
      L.posts[#L.posts + 1] = { i = 4306, q = 20, p = 400, d = 2, dep = 60, c = B, t = T0 + 2 * DAY }
      L.expired[#L.expired + 1] = { i = 4306, q = 5, c = B, t = T0 + 4 * DAY }
      GoldCandleDB.chars[B] = { bank = { [4306] = 5 } }`);
    run(`r = NS.flipReport(nil)[1]`);
    expect(run(`return r.id .. "," .. r.soldQty .. "," .. r.gross .. "," .. r.fees .. "," .. r.net`)).toBe("4306,15,6000,300,5700");
    // Cost of the 15 sold: 10 x 100 + 5 x 200 = 2000. Lost deposits: 5 of 20 listed expired -> 15c.
    expect(run(`return r.cost .. "," .. r.lostDeposits .. "," .. r.profit`)).toBe("2000,15,3685");
    expect(run(`return string.format("%.2f,%.2f", r.sellThrough, r.heldDays)`)).toBe("0.75,2.67");
    // What is left: the 5 newest units at 200c, a day after T0.
    expect(run(`local l = NS.heldLots(4306); return #l .. "," .. l[1].q .. "," .. l[1].p .. "," .. (l[1].t - T0)`)).toBe("1,5,200,86400");
    // Per character: the banker sold, the main bought.
    expect(run(`local t = NS.flipTotals(nil, "Lebowski Banker - PvP"); return t.net .. "," .. t.bought`)).toBe("5700,0");
    expect(run(`local t = NS.flipTotals(nil, "Lebowski - PvP"); return t.net .. "," .. t.bought`)).toBe("0,3000");
    expect(run(`return #NS.characterReport(nil)`)).toBe("2");
    expect(run(`local p = NS.itemPage(4306); return p.total .. "," .. #p.history .. "," .. p.windows[3].soldQty .. "," .. p.windows[1].soldQty`)).toBe("5,5,15,0");
    const csv = run(`return NS.ledgerCSV("resale")`);
    expect(csv.split("\n")[1]).toMatch(/^Silk Cloth,4306,20,3000,15,6000,300,5700,2000,3685,20,5,0,0.75,2.7,5$/);
    expect(run(`return NS.ledgerCSV("all")`).split("\n").length).toBe(6);
    // The window's ledger views draw without errors.
    run(`NS.toggleWindow(); NS.selectView("ledger")
      for _, v in ipairs({ "resale", "chars", "sales", "buys", "gold" }) do NS.setLedgerView(v); NS.redraw() end
      NS.setLedgerView("item", 4306); NS.redraw(); NS.cycleLedgerChar(); NS.redraw(); NS.exportLedger()`);
  });

  it("stock: ages what the banker holds, flags dead stock and learns from past flips", () => {
    setup();
    run(`DAY = 86400; NOW = NS.now()
      local B = "Lebowski Banker - PvP"
      local L = GoldCandleDB.ledger
      -- Silk: bought and sold often, each unit sold in about a day, good margin: a great flip.
      for k = 1, 5 do
        L.buys[#L.buys + 1] = { i = 4306, q = 10, p = 100, c = B, t = NOW - 40 * DAY + k * 2 * DAY }
        L.sales[#L.sales + 1] = { i = 4306, q = 10, p = 200, c = B, t = NOW - 40 * DAY + k * 2 * DAY + DAY, s = "Auction" }
      end
      -- 10 more Silk bought 20 days ago are still in the bank: twice the usual wait, dead stock.
      L.buys[#L.buys + 1] = { i = 4306, q = 10, p = 100, c = B, t = NOW - 20 * DAY }
      -- Wool: bought, listed 12 times, sold once at a loss: avoid.
      L.buys[#L.buys + 1] = { i = 2592, q = 4, p = 500, c = B, t = NOW - 30 * DAY }
      L.sales[#L.sales + 1] = { i = 2592, q = 1, p = 300, c = B, t = NOW - 25 * DAY, s = "Auction" }
      L.sales[#L.sales + 1] = { i = 2592, q = 1, p = 300, c = B, t = NOW - 24 * DAY, s = "Auction" }
      L.sales[#L.sales + 1] = { i = 2592, q = 1, p = 300, c = B, t = NOW - 23 * DAY, s = "Auction" }
      L.expired[#L.expired + 1] = { i = 2592, q = 12, c = B, t = NOW - 22 * DAY }
      GoldCandleDB.chars[B] = { bank = { [4306] = 10, [2592] = 1 } }
      NS.recordScan(4306, {{price=180,qty=100}}); NS.recordScan(2592, {{price=280,qty=100}})`);
    expect(run(`return NS.lesson(4306).grade`)).toBe("great");
    expect(run(`return NS.lesson(2592).grade`)).toBe("avoid");
    expect(run(`local i = NS.stockInfo(4306); return i.status .. "," .. math.floor(i.avgAge + 0.5) .. "," .. i.unitCost`)).toBe("dead,20,100");
    expect(run(`return NS.stockList("dead")[1].id`)).toBe("4306");
    expect(run(`return #NS.stockList("all", "Lebowski Banker - PvP")`)).toBe("2");
    expect(run(`return #NS.stockList("all", "Lebowski - PvP")`)).toBe("0");
    expect(run(`local ok, why = NS.lessonAllowsBuy(2592); return tostring(ok) .. "," .. why`)).toBe("false,avoid");
    // Silk sells about 1.35 a day (50 since the first sale 37 days ago): hold two weeks of sales (19), 10 held.
    expect(run(`local ok, why, room = NS.lessonAllowsBuy(4306); return tostring(ok) .. "," .. tostring(room)`)).toBe("true,9");
    run(`GoldCandleDB.settings.lessons = false`);
    expect(run(`return tostring(NS.lessonAllowsBuy(2592))`)).toBe("true");
    run(`GoldCandleDB.settings.lessons = nil`);
    // Units with no buy on record age from when GoldCandle first saw them.
    run(`GoldCandleDB.chars["Lebowski - PvP"] = { bags = { [2589] = 5 } }; NS.trackStockSince(); GoldCandleDB.stockSince[2589] = NOW - 9 * DAY`);
    expect(run(`local i = NS.stockInfo(2589); return i.status .. "," .. math.floor(i.avgAge + 0.5)`)).toBe("slow,9");
    // A bound item is not stock.
    run(`BAGS[0][1] = { 2589, 1, true }; BAGS[0][2] = { 4306, 3 }; NS.scanContainers("bags")`);
    expect(run(`local c = GoldCandleDB.chars[NS.charKey()].bags; return tostring(c[2589]) .. "," .. c[4306]`)).toBe("nil,3");
    // The window's stock view, its filters and the tooltip line draw without errors; the login line names the dead stock.
    run(`NS.openView("stock"); for _, f in ipairs({ "all", "dead", "slow", "under" }) do NS.setStockFilter(f); NS.redraw() end
      NS.cycleStockChar(); NS.redraw(); NS.setLedgerView("item", 4306); NS.selectView("ledger")`);
    expect(run(`local n = 0; for _, l in ipairs(NS.tooltipLines(4306)) do if l[1] == "Sitting" or l[1] == "Flips" then n = n + 1 end end; return n`)).toBe("2");
    run(`fire_event("PLAYER_LOGIN"); NS.runTimers(); NS.runTimers()`);
    expect(s.chat().join("\n")).toMatch(/items are dead stock on your characters/);
  });

  it("buy scan follows the lessons: skips an avoid, caps a slow one, a click buys anyway", () => {
    setup();
    run(`DAY = 86400; NOW = NS.now()
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2592"] = "Cloth"
      NS.recordScan(2592, {{price=1000,qty=100}})
      local L = GoldCandleDB.ledger
      L.buys[#L.buys + 1] = { i = 2592, q = 3, p = 900, t = NOW - 10 * DAY }
      for k = 1, 3 do L.sales[#L.sales + 1] = { i = 2592, q = 1, p = 600, t = NOW - 9 * DAY + k, s = "Auction" } end
      LISTINGS[2592] = { { 500, 20, 1 } }
      fire_event("AUCTION_HOUSE_SHOW"); NS.startBuy(); serve()`);
    expect(run(`local r = rows()[1]; return r.state .. "," .. r.reason`)).toBe("skip,avoid");
    run(`NS.pickRow(rows()[1])`);
    expect(run(`return rows()[1].state`)).toBe("todo");
  });

  it("records a post and its deposit once the house creates it, including posts from the game's own frame", () => {
    setup();
    run(`C_AuctionHouse.CalculateCommodityDeposit = function(id, duration, qty) return 3 * qty end
      BAGS[0][1] = { 4306, 20 }; NS.scanContainers("bags")
      C_AuctionHouse.PostCommodity({ bag = 0, slot = 1 }, 2, 20, 450)
      fire_event("AUCTION_HOUSE_AUCTION_CREATED", 77)`);
    expect(run(`local p = GoldCandleDB.ledger.posts[1]; return p.i .. "," .. p.q .. "," .. p.p .. "," .. p.d .. "," .. p.dep`)).toBe("4306,20,450,2,60");
    // A refused post is not recorded.
    run(`C_AuctionHouse.PostCommodity({ bag = 0, slot = 1 }, 2, 20, 450); fire_event("AUCTION_HOUSE_SHOW_ERROR"); fire_event("AUCTION_HOUSE_AUCTION_CREATED", 78)`);
    expect(run(`return #GoldCandleDB.ledger.posts`)).toBe("1");
  });

  it("settings: item overrides, rule steps, groups from your own flips, without TSM", () => {
    setup();
    run(`NS.recordScan(4306, {{price=1000,qty=100}})`);
    // Your own floor and buy price win over the rule; never below the vendor floor.
    run(`SlashCmdList.GOLDCANDLE("price Silk Cloth floor 12s")`);
    run(`SlashCmdList.GOLDCANDLE("price Silk Cloth buy 5s")`);
    expect(run(`local p = NS.rulePrices(4306, GoldCandleDB.rules.Flip); return p.floor .. "," .. p.normal .. "," .. p.buy`)).toBe("1200,1200,500");
    run(`NS.setOverride(4306, "floor", 1)`);
    expect(run(`return NS.rulePrices(4306, GoldCandleDB.rules.Flip).floor`)).toBe("170");
    expect(s.chat().join("\n")).toContain("Silk Cloth: floor 12s, buy under 5s");
    run(`SlashCmdList.GOLDCANDLE("price Silk Cloth clear")`);
    expect(run(`return tostring(NS.override(4306))`)).toBe("nil");
    // Never post / never buy: the scans leave the item alone.
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:4306"] = "Cloth"; BAGS[0][1] = { 4306, 10 }; LISTINGS[4306] = { {100, 5, 1} }`);
    run(`NS.setOverride(4306, "noPost"); NS.setOverride(4306, "noBuy"); fire_event("AUCTION_HOUSE_SHOW"); NS.startPost(); serve()`);
    expect(run(`return #rows()`)).toBe("0");
    run(`NS.startBuy(); serve()`);
    expect(run(`return #rows()`)).toBe("0");
    // Rule steps: click up, right-click down, shift for big steps; duration and "above" cycle.
    run(`NS.stepRule("Flip", "cap", 1); NS.stepRule("Flip", "cap", 1, true); NS.stepRule("Flip", "floorMarket", -1); NS.stepRule("Flip", "duration", 1); NS.stepRule("Flip", "above", 1)`);
    expect(run(`local r = GoldCandleDB.rules.Flip; return r.cap .. "," .. r.floorMarket .. "," .. r.duration .. "," .. r.above`)).toBe("31,0.8,3,normal");
    expect(run(`return tostring(NS.copyRule("Flip", "Slow mats")) .. "," .. GoldCandleDB.rules["Slow mats"].cap`)).toBe("true,31");
    // Without TSM: everything bought and sold again goes in a group of its own (2592 is also on the
    // starter list the first login added, so take it off first).
    run(`GoldCandleDB.items["i:2592"] = nil; local L = GoldCandleDB.ledger
      L.buys[#L.buys + 1] = { i = 2592, q = 5, p = 100, t = 1 }; L.sales[#L.sales + 1] = { i = 2592, q = 5, p = 200, t = 2 }
      L.buys[#L.buys + 1] = { i = 15012, q = 1, p = 100, t = 1 }; L.sales[#L.sales + 1] = { i = 15012, q = 1, p = 900, t = 2 }`);
    expect(run(`return NS.groupMyFlips()`)).toBe("2");
    expect(run(`return GoldCandleDB.items["i:2592"] .. "," .. GoldCandleDB.items["i:15012"] .. "," .. GoldCandleDB.groups.Gear.rule`)).toBe("Flips,Gear,Gear");
    // The settings page, the item page's control rows and a sorted list draw without errors.
    run(`NS.setPreviewItem(4306); NS.openView("settings"); NS.redraw(); NS.setLedgerView("item", 4306); NS.selectView("ledger"); NS.setLedgerView("resale"); NS.sortColumn("c"); NS.sortColumn("c"); NS.redraw()`);
  });

  it("makes starter groups at the first login when TSM is not there", () => {
    setup(`GoldCandleDB = { ledger = { buys = { { i = 2592, q = 5, p = 100, t = 1 } }, sales = { { i = 2592, q = 5, p = 200, t = 2 } } } }`);
    run(`NS.runTimers()`);
    expect(run(`return GoldCandleDB.items["i:2592"]`)).toBe("Flips");
    expect(s.chat().join("\n")).toMatch(/GoldCandle is ready: \d+ items to flip in its starter groups, 1 more you already flipped/);
    expect(run(`return GoldCandleDB.items["i:2589"]`)).toMatch(/^Forever Flipping`/);
  });

  it("mail: saves every mailbox with its expiry, warns before mail runs out, logs sent mail and counts it on the alt", () => {
    setup();
    run(`AUCTION_EXPIRED_MAIL_SUBJECT = "Auction expired: %s"; AUCTION_SOLD_MAIL_SUBJECT = "Auction successful: %s"
      GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      MAILS = {
        { sender = "Auction House", subject = "Auction successful: Silk Cloth", money = 9500, cod = 0, days = 29, items = {} },
        { sender = "Auction House", subject = "Auction expired: Linen Cloth", money = 0, cod = 0, days = 1.5, items = { {2589, 20} } },
        { sender = "Amy", subject = "Mats", money = 0, cod = 0, days = 10, items = { {4306, 5}, {2592, 3} } },
      }
      function GetInboxNumItems() return #MAILS, #MAILS end
      function GetInboxHeaderInfo(i) local m = MAILS[i]; if not m then return end
        return nil, nil, m.sender, m.subject, m.money, m.cod, m.days, #m.items > 0, false, false, false, false, false end
      function GetInboxItem(i, j) local m = MAILS[i]; local it = m and m.items[j]; if it then return ITEMS[it[1]][1], it[1], 1, it[2] end end
      NS.readInbox()`);
    expect(run(`local b = GoldCandleDB.chars[NS.charKey()].inbox; return #b.mails .. "," .. b.mails[1].k .. "," .. b.mails[2].k .. "," .. b.mails[3].k`)).toBe("3,sale,expired,alt");
    expect(run(`local t = NS.mailTotals(); return t.mails .. "," .. t.money .. "," .. t.items .. "," .. t.expiring`)).toBe("3,9500,28,1");
    expect(run(`return NS.allMail()[1].mail.k`)).toBe("expired");
    run(`fire_event("PLAYER_LOGIN"); for _ = 1, 4 do NS.runTimers() end`);
    expect(s.chat().join("\n")).toMatch(/1 mails with items or gold run out within 3 days on Tester/);
    // Sending: the hook reads the Send page; once it leaves, the alt's stock and mailbox have it.
    run(`SEND = { {4306, 10} }
      function GetSendMailItem(slot) local it = SEND[slot]; if it then return ITEMS[it[1]][1], it[1], 1, it[2] end end
      function GetSendMailMoney() return 5000 end
      function GetSendMailCOD() return 0 end
      NS.noteSendMail("Amy", "GoldCandle"); fire_event("MAIL_SEND_SUCCESS")`);
    expect(run(`local e = GoldCandleDB.mail.sent[1]; return e.to .. "," .. e.alt .. "," .. e.m .. "," .. e.items[1][2]`)).toBe("Amy,Amy Banker - TestRealm,5000,10");
    expect(run(`return GoldCandleDB.chars["Amy Banker - TestRealm"].mail[4306]`)).toBe("10");
    expect(run(`return (NS.holdings(4306))`)).toBe("10");
    expect(run(`return tostring(GoldCandleDB.chars["Amy Banker - TestRealm"].inbox.mails[1].transit)`)).toBe("true");
    // A failed send is not logged.
    run(`NS.noteSendMail("Bob", "x"); fire_event("MAIL_FAILED"); fire_event("MAIL_SEND_SUCCESS")`);
    expect(run(`return #GoldCandleDB.mail.sent`)).toBe("1");
  });

  it("a flip is graded on the units whose cost is known, not on farmed ones counted as free", () => {
    setup();
    run(`local l = GoldCandleDB.ledger; local t = NS.now() - 5 * 86400
      l.buys[1] = { i = 2589, n = "Linen Cloth", q = 5, p = 1200, t = t, c = NS.charKey(), s = "Auction" }
      l.sales[1] = { i = 2589, n = "Linen Cloth", q = 50, p = 1000, t = t + 86400, c = NS.charKey(), s = "Auction" }`);
    expect(run(`local x = NS.lesson(2589); return x.grade .. "," .. tostring(x.roi < 0) .. "," .. x.report.costQty .. "/" .. x.report.soldQty`)).toBe("avoid,true,5/50");
  });

  it("banker: groups choose where their items are mailed and Fill mail puts them on the Send page", () => {
    setup();
    run(`GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"
      GoldCandleDB.groups.Gear = { rule = "Gear" }; GoldCandleDB.items["i:15012"] = "Gear"
      BAGS[0][1] = { 2589, 20, false }; BAGS[0][2] = { 2589, 7, false }; BAGS[0][3] = { 15012, 1, false }; ITEMS[99999] = { "Test Rock", 1, 20, 1 }; BAGS[0][4] = { 99999, 5, false }
      USED = {}
      C_Container.UseContainerItem = function(bag, slot) USED[#USED + 1] = bag .. ":" .. slot end
      function GetSendMailItem() return nil end
      SendMailNameEditBox = { SetText = function(_, t) SENT_TO = t end }`);
    expect(run(`local _, order = NS.mailPlan(); return #order`)).toBe("0");
    run(`NS.setMailTo(nil, "Amy"); NS.setMailTo("Gear", false)`);
    expect(run(`return tostring(NS.mailDestination(2589)) .. "," .. tostring(NS.mailDestination(15012)) .. "," .. tostring(NS.mailDestination(99999))`)).toBe("Amy,nil,nil");
    expect(run(`local to, n = NS.fillMail(); table.sort(USED); return to .. "," .. n .. "," .. SENT_TO .. "," .. table.concat(USED, " ")`)).toBe("Amy,2,Amy,0:1 0:2");
    // Never to the character you are on.
    run(`NS.setMailTo(nil, "Tester")`);
    expect(run(`local _, order = NS.mailPlan(); return #order`)).toBe("0");
    run(`SlashCmdList.GOLDCANDLE("mailto gear Amy")`);
    expect(run(`return NS.mailDestination(15012)`)).toBe("Amy");
  });

  it("the Mail tab's banker and the mailbox list's Banker role are one setting", () => {
    setup();
    run(`for _, n in ipairs({ "Amy Banker", "Bo Assets" }) do GoldCandleDB.chars[n .. " - TestRealm"] = { realm = "TestRealm", faction = "Horde" } end
      NS.setMailTo(nil, "Amy")`);
    expect(run(`return NS.mailRoleHolder("banker")`)).toBe("Amy Banker");
    run(`NS.setMailTo(nil, "Bo")`);
    expect(run(`return NS.mailRoleHolder("banker") .. "," .. tostring(NS.mailRoleOf("Amy"))`)).toBe("Bo Assets,nil");
    run(`NS.setMailTo(nil, nil)`);
    expect(run(`return tostring(NS.mailRoleHolder("banker")) .. "," .. tostring(NS.mailStore().banker)`)).toBe("nil,nil");
    // Right-click on a group row in Banker: keep here, then back to the banker.
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; NS.toggleWindow(); NS.setMailView("banker"); NS.selectView("mail")
      function flip() for _, d in ipairs(NS.listRows()) do if d.name == "Cloth" then d.onRightClick(d) end end NS.redraw() end flip()`);
    expect(run(`return tostring(NS.mailStore().to.Cloth)`)).toBe("false");
    run(`flip()`);
    expect(run(`return tostring(NS.mailStore().to.Cloth)`)).toBe("nil");
  });

  it("never puts a second character's name over items attached for the first", () => {
    setup();
    run(`for _, n in ipairs({ "Amy Banker", "Bo Assets" }) do GoldCandleDB.chars[n .. " - TestRealm"] = { realm = "TestRealm", faction = "Horde" } end
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; NS.setMailTo("Cloth", "Amy")
      BAGS[0][1] = { 2589, 20, false }
      ATTACHED, TO = {}, ""
      C_Container.UseContainerItem = function(bag, slot) ATTACHED[#ATTACHED + 1] = slot end
      function GetSendMailItem(slot) return ATTACHED[slot] and "Linen Cloth" or nil end
      SendMailNameEditBox = { SetText = function(_, t) TO = t end, GetText = function() return TO end }`);
    expect(run(`return NS.fillMailFor("Amy") .. "," .. TO`)).toBe("1,Amy");
    expect(run(`return tostring(NS.fillMailFor("Bo")) .. "," .. TO`)).toBe("nil,Amy");
    expect(s.chat().join("\n")).toMatch(/Items are attached for Amy: send them or take them off first/);
    // The same character again is fine, and so is another one once the page is empty.
    expect(run(`return tostring(NS.fillMailFor("Amy")) .. "," .. TO`)).toBe("1,Amy");
    expect(run(`ATTACHED = {}; NS.fillMailFor("Bo"); return TO`)).toBe("Bo");
  });

  it("mail past its last day is no longer announced or counted", () => {
    setup();
    run(`GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde", inbox = { at = NS.now() - 40 * 86400, mails = {
        { s = "Auction House", m = 50000, items = {}, exp = NS.now() - 10 * 86400 }, { s = "Bo", m = 200, items = {}, exp = NS.now() + 86400 } } } }`);
    expect(run(`local t = NS.mailTotals(); return #NS.expiringMail() .. "," .. t.mails .. "," .. t.money`)).toBe("1,1,200");
    expect(run(`return NS.mailWaitingLine()`)).toMatch(/2.*s/);
    expect(run(`return NS.mailWaitingLine()`)).not.toMatch(/5.*g/);
  });

  it("mailbox alt list: roles send gear to the asset manager, goods to the AH flipper, reagents to the crafter", () => {
    setup();
    run(`GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleDB.chars["Bo Assets - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleDB.chars["Cy Flip - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleDB.chars["Di Tailor - TestRealm"] = { realm = "TestRealm", faction = "Horde", prof = { Tailoring = { rank = 200, known = { [9999] = true } } } }
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"
      GoldCandleDB.groups.Gear = { rule = "Gear" }; GoldCandleDB.items["i:15012"] = "Gear"
      ITEMS[99998] = { "Test Thread", 1, 20, 1 }
      BAGS[0][1] = { 2589, 20, false }; BAGS[0][2] = { 15012, 1, false }; BAGS[0][3] = { 99998, 10, false }
      USED = {}
      C_Container.UseContainerItem = function(bag, slot) USED[#USED + 1] = bag .. ":" .. slot end
      function GetSendMailItem() return nil end
      SendMailNameEditBox = { SetText = function(_, t) SENT_TO = t end }`);
    // The banker set before roles keeps getting everything grouped.
    run(`NS.setMailTo(nil, "Amy")`);
    expect(run(`return NS.mailRoleOf("Amy") .. "," .. NS.mailDestination(2589) .. "," .. NS.mailDestination(15012)`)).toBe("banker,Amy,Amy");
    expect(run(`return NS.mailRoleHolder("banker")`)).toBe("Amy Banker");
    run(`SlashCmdList.GOLDCANDLE("role Bo assets"); SlashCmdList.GOLDCANDLE("role Cy flipper")`);
    expect(run(`return NS.mailDestination(2589) .. "," .. NS.mailDestination(15012)`)).toBe("Cy Flip,Bo Assets");
    // One holder per role; right-click cycles.
    run(`NS.setMailRole("Di", "flipper")`);
    expect(run(`return tostring(NS.mailRoleOf("Cy")) .. "," .. NS.mailRoleOf("Di")`)).toBe("nil,flipper");
    expect(run(`return NS.cycleMailRole("Di")`)).toBe("assets");
    expect(run(`return tostring(NS.mailRoleOf("Bo"))`)).toBe("nil");
    run(`NS.setMailRole("Di", nil); NS.setMailRole("Bo", "assets"); NS.setMailRole("Cy", "flipper")`);
    // Reagents of a craft only Di knows go to Di.
    run(`NS.RECIPES = NS.RECIPES or {}; NS.RECIPES[9999] = { mats = { { 99998, 4 } }, made = 1 }
      local recipe = NS.recipe; NS.recipe = function(k) if k == 9999 then return NS.RECIPES[9999] end return recipe(k) end
      NS.craftStore().queue = { { key = 9999, n = 2 } }`);
    expect(run(`return #NS.mailItemsFor("Di") .. "," .. NS.mailItemsFor("Di")[1].id`)).toBe("1,99998");
    run(`list = NS.mailAltList()`);
    expect(run(`local out = {}; for _, r in ipairs(list) do out[#out + 1] = r.name .. ":" .. tostring(r.role) .. ":" .. r.ready end; return table.concat(out, " ")`))
      .toBe("Amy Banker:banker:0 Cy Flip:flipper:1 Bo Assets:assets:1 Di Tailor:nil:1");
    expect(run(`local n = NS.fillMailFor("Bo"); return n .. "," .. SENT_TO .. "," .. USED[1]`)).toBe("1,Bo,0:2");
    expect(run(`return #NS.mailItemsFor("Bo Assets")`)).toBe("1");
    // The summary card after Open all builds without errors and plays the chime.
    run(`PLAYED = {}; function PlaySoundFile(path) PLAYED[#PLAYED + 1] = path end
      NS.showMailSummary({ money = 123456, sales = 3, profit = 4000, items = 5, expired = 1, left = 2, reason = "Your bags are full." })`);
    expect(run(`return tostring(#PLAYED)`)).toBe("0");
  });

  it("daily helpers: posting history, bank restock to the rule's cap, gold waiting in mail, macro commands", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; GoldCandleDB.rules.Flip.cap = 30
      local t = NS.now() - 86400
      NS.recordPost(2589, 20, 100, 2, 10, t); NS.recordPost(2589, 20, 100, 2, 10, t)
      NS.recordSale(2589, 15, 120, "Bob", "Auction", t + 10)
      NS.recordExpired(2589, 5, t + 20)`);
    expect(run(`local h = NS.postingHistory(2589, 30); return h.posted .. "," .. h.soldQty .. "," .. h.avg .. "," .. h.expired .. "," .. h.rate`)).toBe("2,15,120,5,0.75");
    expect(run(`return NS.postingHistoryText(2589)`)).toBe("30 days: posted 2, sold 15, at 1s 20c on average, (75%), 5 expired");
    expect(run(`return NS.postingHistoryText(4306)`)).toBe("30 days: never posted yet.");
    // Bank: 2 stacks of linen and one of silk (a starter item); 12 linen in the bags: up to 30 - 12 = 18 linen, so one stack each.
    run(`BAGS[-1] = { [1] = { 2589, 20, false }, [2] = { 2589, 20, false }, [3] = { 4306, 20, false } }; BAGS[0][1] = { 2589, 12, false }
      MOVED = {}; C_Container.UseContainerItem = function(bag, slot) MOVED[#MOVED + 1] = bag .. ":" .. slot end`);
    expect(run(`local plan, items = NS.restockPlan(); return #plan .. "," .. items .. "," .. plan[1].bag .. ":" .. plan[1].slot`)).toBe("2,2,-1:1");
    run(`SlashCmdList.GOLDCANDLE("restock")`);
    expect(s.chat().join("\n")).toMatch(/Open your bank first/);
    run(`fire_event("BANKFRAME_OPENED"); SlashCmdList.GOLDCANDLE("restock")`);
    expect(run(`return table.concat(MOVED, " ")`)).toBe("-1:1 -1:3");
    // Gold and items waiting in every mailbox.
    run(`GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde", inbox = { at = NS.now(), mails = { { m = 250000, items = { { 2589, 20 } } } } } }`);
    expect(run(`return NS.mailWaitingLine()`)).toMatch(/Waiting in mail: .*25.* and 20 items on /);
    // /candle never falls back to chat; /candle post opens the post scan.
    expect(run(`return SLASH_GOLDCANDLE5 .. " " .. SLASH_GOLDCANDLE6`)).toBe("/candle /goldc");
    run(`SlashCmdList.GOLDCANDLE("post")`);
    expect(s.chat().join("\n")).toMatch(/Open the auction house first/);
    // The daily run card builds without errors.
    run(`NS.showRunCard({ cancel = 1, post = 3, postValue = 50000, buy = 2, spent = 10000, profit = 4000, dur = 95 })`);
  });

  it("shopping lists with a max price, and the sniper sends new cheap listings to a shopping scan", () => {
    setup();
    run(`SlashCmdList.GOLDCANDLE("list mats add Linen Cloth 5s 20")`);
    expect(s.chat().join("\n")).toMatch(/Linen Cloth added to mats/);
    expect(run(`local e = GoldCandleDB.settings.shoppingLists.mats[2589]; return e.max .. "," .. e.qty`)).toBe("500,20");
    run(`SlashCmdList.GOLDCANDLE("list mats add Wool Cloth 80% market")`);
    expect(run(`return GoldCandleDB.settings.shoppingLists.mats[2592].max`)).toBe("80% market");
    run(`SlashCmdList.GOLDCANDLE("list mats add Nothing Real 5s")`);
    expect(s.chat().join("\n")).toMatch(/Unknown item/);
    // The list runs as a shopping scan: buys only under 5s.
    run(`LISTINGS[2589] = { {400, 10, 1}, {600, 10, 2} }; fire_event("AUCTION_HOUSE_SHOW"); SlashCmdList.GOLDCANDLE("list mats"); serve()`);
    expect(run(`local r = rows()[1]; return NS.scan.kind .. "," .. r.qty .. "," .. r.price`)).toBe("shop,10,400");
    run(`NS.stopScan(); NS.scan = nil`);
    // Sniper: one batch question for every watched item; only the one under its limit opens a scan, with a chime.
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:4306"] = "Cloth"; NS.recordScan(4306, {{price=1000,qty=100}})
      LISTINGS[4306] = { {900, 5, 3} }; PlaySoundFile = function() CHIMES = (CHIMES or 0) + 1 end
      SlashCmdList.GOLDCANDLE("snipe"); NS.sniperTick(); serve()`);
    expect(s.chat().join("\n")).toMatch(/Sniper on: watching/);
    expect(run(`return NS.sniper.found .. "," .. tostring(NS.sniper.targets[4306] ~= nil)`)).toBe("1,true");
    run(`serve()`);
    expect(run(`local r = rows()[1]; return NS.scan.kind .. "," .. r.id .. "," .. r.qty .. "," .. tostring(r.list)`)).toBe("shop,2589,10,mats");
    expect(run(`return CHIMES`)).toBe("1");
    expect(run(`return NS.sniperStatus()`)).toMatch(/round 1, 3 of 3 items, 1 found/);
    run(`fire_event("AUCTION_HOUSE_CLOSED")`);
    expect(run(`return tostring(NS.sniper)`)).toBe("nil");
  });

  it("a shopping list buys gear up to the quantity you want, cheapest first", () => {
    setup();
    run(`GEAR[15012] = { {4000, 41}, {3000, 42}, {4500, 43}, {9000, 44} }
      SlashCmdList.GOLDCANDLE("list bis add Lupine Cuffs 5g 2"); fire_event("AUCTION_HOUSE_SHOW"); SlashCmdList.GOLDCANDLE("list bis"); serve()`);
    expect(run(`local out = {}; for _, r in ipairs(rows()) do out[#out + 1] = r.price .. ":" .. r.state .. (r.reason and ("/" .. r.reason) or "") end; table.sort(out); return table.concat(out, " ")`))
      .toBe("3000:todo 4000:todo 4500:skip/listfull 9000:skip/listfull");
  });

  describe("a shopping list buys the exact amount (GL2)", () => {
    const states = `local out = {}; for _, r in ipairs(rows()) do out[#out + 1] = r.id .. "x" .. r.qty .. ":" .. r.state .. (r.reason and ("/" .. r.reason) or "") end; table.sort(out); return table.concat(out, " ")`;

    it("counts what it bought at once, so a second scan buys only what is still missing", () => {
      setup();
      run(`NS.recordScan(2589, {{price=400,qty=100}}); LISTINGS[2589] = { {400, 12, 1} }
        fire_event("AUCTION_HOUSE_SHOW"); NS.startShop({ [2589] = { max = 500, qty = 20, value = 400 } }); serve()`);
      expect(run(states)).toBe("2589x12:todo");
      run(`NS.nextAction(); fire_event("COMMODITY_PRICE_UPDATED", 400, 4800); NS.nextAction(); fire_event("COMMODITY_PURCHASE_SUCCEEDED")`);
      // Held at once, before the mailbox is opened.
      expect(run(`return NS.holdings(2589, "house") .. "," .. NS.shopList[2589].qty`)).toBe("12,8");
      run(`LISTINGS[2589] = { {420, 50, 2} }; NS.startShop(); serve()`);
      expect(run(states)).toBe("2589x8:todo");
      run(`NS.nextAction(); fire_event("COMMODITY_PRICE_UPDATED", 420, 3360); NS.nextAction(); fire_event("COMMODITY_PURCHASE_SUCCEEDED"); NS.startShop(); serve()`);
      // All 20 bought: nothing left to search.
      expect(run(`return #rows() .. "," .. NS.scan.total .. "," .. tostring(NS.scan.finished) .. "," .. NS.holdings(2589, "house")`)).toBe("0,0,true,20");
    });

    it("the mailbox's own count replaces it, and the craft queue stops asking for what is on its way", () => {
      setup();
      run(`NS.boughtToMail(4306, 24)
        GetInboxNumItems = function() return 1, 1 end; ATTACHMENTS_MAX_RECEIVE = 1
        GetInboxItem = function() return "Silk Cloth", 4306, 1, 20 end`);
      expect(run(`return NS.holdings(4306, "house")`)).toBe("24");
      run(`NS.scanMail()`);
      expect(run(`return NS.holdings(4306, "house")`)).toBe("20");
    });

    it("a gear listing that is gone hands its place to the next cheapest; a skipped one does not", () => {
      setup();
      run(`GEAR[15012] = { {3000, 42}, {4000, 41}, {4500, 43}, {4800, 44} }
        fire_event("AUCTION_HOUSE_SHOW"); NS.startShop({ [15012] = { max = 5000, qty = 1, value = 5000 } }); serve()`);
      expect(run(`local n = 0; for _, r in ipairs(rows()) do if r.state == "todo" then n = n + 1 end end; return n .. "," .. NS.currentRow().price`)).toBe("1,3000");
      // Someone bought it first: the house says so, buying goes on and nothing is recorded.
      run(`Enum.AuctionHouseError = { IsBusy = 7, ItemNotFound = 4 }; NS.nextAction(); fire_event("AUCTION_HOUSE_SHOW_ERROR", 7)`);
      expect(run(`return NS.currentRow().state`)).toBe("busy");
      run(`fire_event("AUCTION_HOUSE_SHOW_ERROR", 4)`);
      expect(run(`return NS.currentRow().price .. "," .. tostring(NS.outcomeLocked()) .. "," .. #GoldCandleDB.ledger.buys`)).toBe("4000,false,0");
      run(`NS.skipRow()`);
      expect(run(`return tostring(NS.currentRow())`)).toBe("nil");
    });

    it("says before the first click when the list is over the spend limits", () => {
      setup();
      run(`NS.recordScan(2589, {{price=400,qty=1000}}); NS.recordScan(2592, {{price=300,qty=1000}}); LISTINGS[2589] = { {400, 5000, 1} }; LISTINGS[2592] = {}
        GoldCandleDB.settings.buyBudget = 50000; GOLD_NOW = 10000000
        fire_event("AUCTION_HOUSE_SHOW"); NS.toggleWindow(); NS.selectView("shop")
        NS.startShop({ [2589] = { max = 500, qty = 340, value = 400 }, [2592] = { max = 300, qty = 10, value = 300 } })`);
      // Before the house answers: market prices. After: what is listed, and an item nobody sells costs nothing.
      expect(run(`local o = NS.shopOverLimits(); return o.cost .. "," .. o.budget .. "," .. o.items .. "," .. o.units`)).toBe("139000,50000,1,200");
      run(`serve()`);
      expect(run(`return NS.shopOverLimits().cost`)).toBe("136000");
      run(`NS.redraw()`);
      const list = run(`local out = {}; for _, d in ipairs(NS.listRows()) do out[#out + 1] = (d.name:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end; return table.concat(out, "\\n")`);
      expect(list).toMatch(/This list costs about 13g 60s and your limit is 5g a scan/);
      expect(list).toMatch(/Items that want more than the 200 units your limit allows: 1/);
      expect(run(`local d = NS.listRows()[3]; return d.hint`)).toMatch(/125 of the 340 you want/);
      expect(run(`return type(NS.listRows()[1].onClick) .. "," .. #NS.debugLog`)).toBe("function,0");
      // One listing that costs more than the whole limit is no row to buy, so the warning is the only word about it.
      run(`GEAR[15012] = { {60000, 51} }; NS.startShop({ [15012] = { max = 70000, qty = 1, value = 70000 } }); serve()`);
      expect(run(`return #rows() .. "," .. NS.shopOverLimits().cost`)).toBe("0,60000");
      // Inside the limits, or a deal search ("as many as there are"): no warning.
      run(`GoldCandleDB.settings.buyBudget = 1000000; NS.startShop({ [2589] = { max = 500, qty = 100, value = 400 } }); serve()`);
      expect(run(`return tostring(NS.shopOverLimits())`)).toBe("nil");
      run(`NS.startShop({ [2589] = { max = 500, qty = 1000, value = 900, deal = true } }); serve()`);
      expect(run(`return tostring(NS.shopOverLimits())`)).toBe("nil");
    });
  });

  describe("GC1 lists (GL1)", () => {
    // A Lua string literal of the line, byte for byte.
    const lua = (line: string) => `"${[...Buffer.from(line, "utf8")].map((b) => `\\${String(b).padStart(3, "0")}`).join("")}"`;
    const read = (line: string) => run(`local l, why = NS.readList(${lua(line)}); if not l then return "no: " .. why end
      local out = { l.name }; for _, i in ipairs(l.items) do out[#out + 1] = string.format("%d*%d@%d", i.id, i.qty, i.max) end; return table.concat(out, " ")`);
    const LINE = "GC1;Tailoring 1 to 75;2589x120@35;2592x40@12;15012x1@5000;#3";

    it("reads the format's own example, and writes back the same line", () => {
      setup();
      const doc = readFileSync(new URL("../../docs/GOLDCANDLE_LIST_FORMAT.md", import.meta.url), "utf8");
      const example = doc.match(/^GC1;.*$/m)?.[0] ?? "";
      expect(read(example)).toBe("Tailoring 1 to 75 2589*120@35 2320*40@12 30001*1@5000");
      expect(run(`return NS.writeList(NS.readList(${lua(example)}))`)).toBe(example);
      expect(read("GC1;Couture 1 \u00e0 75;2589x1@1;#1")).toBe("Couture 1 \u00e0 75 2589*1@1");
      expect(read(`GC1;${"\u00e9".repeat(40)};2589x1@1;#1`)).toMatch(/2589\*1@1$/);
    });

    it("takes the spaces and line breaks that phones and browsers add", () => {
      setup();
      for (const line of [`  ${LINE}  `, `${LINE}\n`, `\r\n${LINE}\r\n`, `\ufeff${LINE}\u200b`, `\u00a0${LINE};`, LINE.replace(/;/g, " ;\n ")]) {
        expect(read(line)).toBe("Tailoring 1 to 75 2589*120@35 2592*40@12 15012*1@5000");
      }
    });

    it("refuses the whole line, with the reason, when anything does not fit", () => {
      setup();
      run(`C_Item.DoesItemExistByID = function(id) return id ~= 999999 end`);
      const cases: [string, RegExp][] = [
        ["", /Paste the line/], ["hello", /not a GoldCandle list/], ["GC2;A;2589x1@1;#1", /needs a newer/],
        [LINE.slice(0, -3), /cut short/], [LINE.slice(0, -1), /cut short/], ["GC1;A;2589x1@1;#2", /cut short/], ["GC1;A", /cut short/],
        ["GC1;A;2589x0@1;#1", /Can't read "2589x0@1"/], ["GC1;A;2589x10001@1;#1", /Can't read/], ["GC1;A;2589x1@0;#1", /Can't read/],
        ["GC1;A;2589x1.5@3;#1", /Can't read/], ["GC1;A;2589x-1@3;#1", /Can't read/], ["GC1;A;Linen Clothx1@3;#1", /Can't read "Linen Clothx1@3"/],
        ["GC1;A;2589x1@9999999999999;#1", /Can't read/], ["GC1;;2589x1@1;#1", /Can't read/], [`GC1;${"a".repeat(41)};2589x1@1;#1`, /Can't read/],
        ["GC1;|cffff0000red;2589x1@1;#1", /Can't read "\?cffff0000red"/], ["GC1;A;2589x1@1;2589x2@1;#2", /Linen Cloth is in this list twice/],
        ["GC1;A;999999x1@1;#1", /Item 999999 is not in this game/], ["GC1;A;#0", /empty/], [`GC1;A;${"2589x1@1;".repeat(1000)}#1000`, /too long/],
      ];
      for (const [line, why] of cases) expect(read(line)).toMatch(why);
      expect(run(`return tostring(next(NS.shoppingLists()))`)).toBe("nil");
    });

    it("keeps the list less what you hold, runs it, and stops at the number wanted", () => {
      setup();
      run(`NS.char().bags[2589] = 30; NS.char().bank[2592] = 50; NS.recordScan(2589, {{price=30,qty=100}})
        NS.saveList(NS.readList(${lua(LINE)}))`);
      const left = `local out = {}; for id, t in pairs(NS.listShop("tailoring 1 to 75")) do out[#out + 1] = id .. "x" .. t.qty .. "@" .. t.max end; table.sort(out); return table.concat(out, " ")`;
      expect(run(left)).toBe("15012x1@5000 2589x90@35");
      run(`LISTINGS[2589] = { {30, 60, 1}, {36, 100, 2} }; GEAR[15012] = { {4000, 41}, {4500, 42} }
        fire_event("AUCTION_HOUSE_SHOW"); NS.runList("Tailoring 1 to 75"); serve()`);
      // 60 at 30c are under the list's 35c; one cuff, not both listings.
      expect(run(`local out = {}; for _, r in ipairs(rows()) do out[#out + 1] = r.id .. "x" .. r.qty .. ":" .. r.state end; table.sort(out); return table.concat(out, " ")`)).toBe("15012x1:skip 15012x1:todo 2589x60:todo");
      run(`for _, r in ipairs(rows()) do if r.id == 2589 then NS.pickRow(r) end end
        NS.nextAction(); fire_event("COMMODITY_PRICE_UPDATED", 30, 1800); NS.nextAction(); fire_event("COMMODITY_PURCHASE_SUCCEEDED")
        NS.nextAction(); fire_event("AUCTION_HOUSE_PURCHASE_COMPLETED", 41)`);
      expect(run(left)).toBe("2589x30@35");
      // Crafting with them does not make the list buy them again.
      run(`NS.char().bags[2589], NS.char().mail[2589] = nil, nil`);
      expect(run(left)).toBe("2589x30@35");
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("leaves out a recipe this character knows, and says when nothing is left", () => {
      setup();
      run(`ITEMS[30002] = { "Pattern: Small Silk Pack", 2, 1, 75 }; NS.char().prof = { Tailoring = { rank = 100, known = { [4245] = true } } }
        NS.char().bags[2589] = 5; NS.saveList(NS.readList("GC1;Bags;30002x1@900;2589x5@9;#2")); fire_event("AUCTION_HOUSE_SHOW"); NS.runList("Bags")`);
      expect(s.chat().join("\n")).toMatch(/Shopping list Bags: nothing left to buy/);
      expect(run(`return tostring(NS.scan and NS.scan.kind)`)).not.toBe("shop");
    });

    it("shows the lists under the queue in Craft > Shopping; two right-clicks delete one", () => {
      setup();
      run(`NS.saveList(NS.readList(${lua(LINE)})); SlashCmdList.GOLDCANDLE("list mats add Silk Cloth 5s 20")
        NS.toggleWindow(); NS.setCraftView("shopping"); NS.selectView("craft")`);
      const names = `local out = {}; for _, d in ipairs(NS.listRows()) do out[#out + 1] = ((d.name .. "=" .. d.c):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end; return table.concat(out, " / ")`;
      expect(run(names)).toBe("Tailoring 1 to 75=3 to buy, up to 96s 80c / Lupine Cuffs=1  50s / Linen Cloth=120  42s / Wool Cloth=40  4s 80c / mats=1 to buy, up to 1g / Silk Cloth=20  1g");
      run(`NS.listRows()[1].onRightClick()`);
      expect(s.chat().join("\n")).toMatch(/Right-click Tailoring 1 to 75 again/);
      run(`NS.listRows()[1].onRightClick()`);
      expect(run(names)).toMatch(/^mats=/);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });
  });

  it("the sniper shows a listing once, again when it is cheaper, and stays out of the daily run", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:4306"] = "Cloth"; NS.recordScan(4306, {{price=1000,qty=100}})
      NOW_T = 100; GetTime = function() return NOW_T end
      LISTINGS[4306] = { {700, 5, 3} }; CHIMES = 0; PlaySoundFile = function() CHIMES = CHIMES + 1 end
      function round() for _ = 1, 6 do NOW_T = NOW_T + 5; NS.sniperTick(); serve() end end
      fire_event("AUCTION_HOUSE_SHOW"); NS.startSniper(); round()`);
    expect(run(`return CHIMES .. "," .. rows()[1].price`)).toBe("1,700");
    run(`NS.skipRow(); round()`);
    expect(run(`return CHIMES`)).toBe("1");
    run(`LISTINGS[4306] = { {600, 5, 4} }; round()`);
    expect(run(`return CHIMES .. "," .. NS.currentRow().price`)).toBe("2,600");
    // Gone, then back at the first price: news again.
    run(`NS.skipRow(); LISTINGS[4306] = {}; round(); LISTINGS[4306] = { {700, 5, 5} }; round()`);
    expect(run(`return CHIMES`)).toBe("3");
    run(`NS.skipRow(); LISTINGS[4306] = { {500, 5, 6} }; NS.startRoutine(); local r = NS.routine; round(); SAME = NS.routine == r and NS.scan == r.scan`);
    expect(run(`return CHIMES .. "," .. tostring(SAME)`)).toBe("3,true");
  });

  it("Start the daily run starts it, even with a buy left over in another tab or after an empty scan tab", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:4306"] = "Cloth"; NS.recordScan(4306, {{price=1000,qty=100}})
      LISTINGS[4306] = { {600, 5, 3} }
      BUTTONS = {}; local make = NS.flatButton
      local create = CreateFrame
      function CreateFrame(kind, ...)
        local f = create(kind, ...)
        f.SetEnabled = function(self, on) self.enabled = on end
        if kind == "Button" then BUTTONS[#BUTTONS + 1] = f end
        return f
      end
      function labelled(t) for _, b in ipairs(BUTTONS) do if b.label == t then return b end end end
      fire_event("AUCTION_HOUSE_SHOW"); NS.toggleWindow()
      for _, b in ipairs(BUTTONS) do local set = b.SetLabel; b.SetLabel = function(self, t) self.label = t; set(self, t) end end
      NS.selectView("post"); NS.redraw(); NS.selectView("today"); NS.redraw()`);
    expect(run(`return tostring(labelled("Start the daily run").enabled)`)).toBe("true");
    run(`NS.startBuy(); serve(); NS.selectView("today"); NS.redraw(); CALLS = {}
      local b = labelled("Start the daily run"); b.scripts.OnClick(b)`);
    expect(run(`return #CALLS .. "," .. tostring(NS.routineActive())`)).toBe("0,true");
    // The whole house scan's cooldown does not hold back Stop the run.
    run(`GoldCandleDB.settings.lastReplicate = NS.now(); NS.redraw()`);
    expect(run(`return tostring(labelled("Stop the run").enabled)`)).toBe("true");
  });

  it("a renamed custom price keeps the old one until the new name is good; links of both kinds are read", () => {
    setup();
    run(`NS.recordScan(2589, {{price=100,qty=10}})`);
    expect(run(`return tostring(NS.priceCommand("|cffffffff|Hitem:2589::::::::60:::::|h[Linen Cloth]|h|r floor 2s"))`)).toBe("true");
    expect(run(`return tostring(NS.priceCommand("|cnIQ1:|Hitem:2589::::::::60:::::|h[Linen Cloth]|h|r floor 3s")) .. "," .. NS.override(2589).floor`)).toBe("true,300");
    // An item dropped on Settings shows its preview.
    run(`function CursorHasItem() return true end; function GetCursorInfo() return "item", 2589 end; function ClearCursor() end
      NS.toggleWindow(); NS.selectView("settings"); NS.dropItemOnSettings()`);
    expect(run(`return NS.previewItem()`)).toBe("2589");
    // Nothing to import: said in words.
    expect(run(`return NS.importProblem("missing") .. NS.importProblem("empty")`)).toMatch(/not loaded.*No TradeSkillMaster groups/);
  });

  it("your own cheaper listing is no undercut, and another suffix's price says nothing", () => {
    setup();
    run(`NS.recordScan(2589, {{price=90,qty=10}}); NS.recordScan(15012, {{price=5000,qty=1}})
      GoldCandleDB.chars[NS.charKey()].listings = { at = NS.now(), list = {
        { id = 2589, q = 5, p = 100, exp = NS.now() + 3600 }, { id = 2589, q = 5, p = 90, exp = NS.now() + 3600 },
        { id = 15012, q = 1, p = 9000, link = "|Hitem:15012:0:0:0:0:0:1201:0:60|h", exp = NS.now() + 3600 } } }
      function states() local out = {}; for _, r in ipairs(NS.allListings()) do out[#out + 1] = r.p .. ":" .. r.state end; table.sort(out); return table.concat(out, " ") end`);
    expect(run(`return states()`)).toBe("100:lowest 9000:unknown 90:lowest");
    run(`NS.recordScan(2589, {{price=80,qty=10}})`);
    expect(run(`return states()`)).toBe("100:under 9000:unknown 90:under");
  });

  it("shopping lists: names in chat, the list away from the house, own wording on rows, Stop does not restart", () => {
    setup();
    // An item the game has not loaded yet: chat shows the link typed, not "item 55555".
    run(`SlashCmdList.GOLDCANDLE("list mats add |cffffffff|Hitem:55555::::::::60:::::|h[Odd Herb]|h|r 2s 5")`);
    expect(s.chat().join("\n")).toContain("[Odd Herb]");
    expect(s.chat().join("\n")).not.toContain("item 55555");
    run(`SlashCmdList.GOLDCANDLE("list mats add Linen Cloth 5s 20")`);
    // Away from the auction house, /gc list mats shows what the list holds.
    run(`SlashCmdList.GOLDCANDLE("list mats")`);
    const chat = s.chat().join("\n");
    expect(chat).toMatch(/Shopping list mats \(2 items, run it at the auction house\)/);
    expect(chat).toMatch(/Linen Cloth: up to .* each, 20 wanted/);
    // At the house its rows say which list they are for and count as cost, not gain.
    run(`LISTINGS[2589] = { {400, 10, 1} }; LISTINGS[55555] = {}; ITEMS[55555] = { "Odd Herb", 1, 200, 1 }
      fire_event("AUCTION_HOUSE_SHOW"); SlashCmdList.GOLDCANDLE("list mats"); serve()
      NS.toggleWindow(); NS.selectView("shop"); NS.redraw()`);
    expect(run(`return rows()[1].list`)).toBe("mats");
    // Stop, then a quick second click on the same button does not start the scan again.
    run(`NOW_T = 100; GetTime = function() return NOW_T end; NS.startShop(NS.listShop("mats")); STARTS = 0
      local orig = NS.startShop; NS.startShop = function(...) STARTS = STARTS + 1; return orig(...) end`);
    run(`NS.clickScanButton(); NS.clickScanButton()`);
    expect(run(`return STARTS .. "," .. tostring(NS.scan.stopped)`)).toBe("0,true");
    run(`NOW_T = 102; NS.clickScanButton()`);
    expect(run(`return STARTS`)).toBe("1");
  });

  it("other WoW accounts' characters join the list, count in stock and are refreshed", () => {
    setup();
    run(`GoldCandleOtherAccounts = { chars = { ["Holy Roller - TestRealm"] = { account = "SECOND", money = 123456, level = 60, faction = "Horde", bags = { [2589] = 20 } } },
      names = { { name = "Smokes", realm = "R", account = "KEV", mine = true }, { name = "Tester", realm = "R", account = "KEV", mine = true } } }
      n = NS.mergeOtherAccounts()`);
    expect(run(`return n`)).toBe("2");
    expect(run(`return GoldCandleDB.chars["Holy Roller - TestRealm"].other`)).toBe("SECOND");
    expect(run(`return (NS.holdings(2589))`)).toBe("20");
    expect(run(`local out = {} for _, r in ipairs(NS.altsReport()) do out[#out + 1] = r.name .. ":" .. tostring(r.other) end table.sort(out) return table.concat(out, " ")`)).toContain("Holy Roller:SECOND");
    expect(run(`return tostring(GoldCandleDB.chars["Smokes - " .. NS.realmName()].placeholder)`)).toBe("true");
    // Gone from the companion's file: gone here; this account's own characters stay.
    run(`GoldCandleOtherAccounts = { chars = {}, names = {} }; NS.mergeOtherAccounts()`);
    expect(run(`return tostring(GoldCandleDB.chars["Holy Roller - TestRealm"]) .. "," .. tostring(GoldCandleDB.chars["Smokes - " .. NS.realmName()])`)).toBe("nil,nil");
    expect(run(`return tostring(GoldCandleDB.chars[NS.charKey()] ~= nil)`)).toBe("true");
  });

  it("mailbox: Forever folder names with a dash become the name the mail box takes, and the To box fits it", () => {
    setup();
    run(`GoldCandleDB.chars["Lebowski Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleOtherAccounts = { chars = {}, names = {
        { name = "Lebowski-Holyroller", realm = "R", account = "KEV", mine = true },
        { name = "Lebowski-Banker", realm = "R", account = "KEV", mine = true },
        { name = "Highpriest-Cheech", realm = "R", account = "TWO", mine = false } } }
      n = NS.mergeOtherAccounts()`);
    // The folder name of a character already known is not listed twice; the others keep the space.
    expect(run(`return n`)).toBe("2");
    expect(run(`local out = {}; for _, r in ipairs(NS.mailAltList()) do out[#out + 1] = r.name end; table.sort(out); return table.concat(out, ",")`))
      .toBe("Highpriest Cheech,Lebowski Banker,Lebowski Holyroller");
    expect(run(`return tostring(GoldCandleDB.chars["Lebowski-Holyroller - " .. NS.realmName()])`)).toBe("nil");
    // Typed with a dash, it still finds the character (not just the first name).
    expect(run(`return tostring(NS.charByName("Lebowski-Holyroller"))`)).toBe("Lebowski Holyroller - TestRealm");
    // The To box gets the name with the space, is as wide as the room before the Postage label and shows the start.
    run(`WIDTH, CURSOR = 100, nil
      SendMailNameEditBox = { text = "",
        SetText = function(self, t) self.text = t; SENT_TO = t end, GetText = function(self) return self.text end,
        GetWidth = function() return WIDTH end, SetWidth = function(_, w) WIDTH = w end, GetLeft = function() return 100 end,
        SetCursorPosition = function(_, p) CURSOR = p end }
      MONEY_LEFT = 340; SendMailCostMoneyFrame = { GetLeft = function() return MONEY_LEFT end }
      function GetSendMailItem() return nil end`);
    expect(run(`NS.fillMailFor("Lebowski-Holyroller"); return SENT_TO .. "," .. WIDTH .. "," .. tostring(CURSOR)`)).toBe("Lebowski Holyroller,164,0");
    // No room to spare: never narrower than the game made it.
    expect(run(`MONEY_LEFT = 200; NS.fillMailFor("Bo"); return WIDTH`)).toBe("100");
    // The Postage label itself says where the room ends; attached items change the postage and move it.
    run(`SEND_MAIL_COST = "Postage:"; LABEL_LEFT = 285
      SendMailCostMoneyFrame.GetRegions = function() return { GetText = function() return "Postage:" end, GetLeft = function() return LABEL_LEFT end } end`);
    expect(run(`NS.fillMailFor("Bo"); return WIDTH`)).toBe("179");
    expect(run(`LABEL_LEFT = 270; fire_event("MAIL_SEND_INFO_UPDATE"); fire_event("MAIL_SEND_INFO_UPDATE"); NS.runTimers(); return WIDTH`)).toBe("164");
  });

  // (31 December 2026, Kevin: "when i clicked a character to mail it made the game crash".) The game's To box, with the
  // two ways a client may raise OnTextChanged for a new text, font or width: at once, or on the next frame. ONLY names the one
  // change that raises it, nil means all three. The crash report: a stack overflow in the old fitMailToBox, at SetFontObject.
  const TO_BOX = `GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde" }
      GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"; NS.setMailTo("Cloth", "Amy")
      BAGS[0][1] = { 2589, 20, false }; USED = 0
      C_Container.UseContainerItem = function() USED = USED + 1 end
      function GetSendMailItem() return nil end
      EVENTS, DEPTH, PENDING, HOOKS, CALLS = 0, 0, false, {}, {}
      local function changed(what)
        CALLS[what] = (CALLS[what] or 0) + 1
        if ONLY and ONLY ~= what then return end
        if DEFERRED then PENDING = true; return end
        EVENTS, DEPTH = EVENTS + 1, DEPTH + 1
        if DEPTH > 20 then error("OnTextChanged without end") end
        for _, f in ipairs(HOOKS) do f(SendMailNameEditBox, false) end
        DEPTH = DEPTH - 1
      end
      function FRAME() if not PENDING then return end; PENDING = false; EVENTS = EVENTS + 1; for _, f in ipairs(HOOKS) do f(SendMailNameEditBox, false) end end
      SendMailNameEditBox = { text = "", width = 109, font = "ChatFontNormal",
        SetText = function(self, t) self.text = t; changed("SetText") end, GetText = function(self) return self.text end,
        GetWidth = function(self) return self.width end, SetWidth = function(self, w) self.width = w; changed("SetWidth") end, GetLeft = function() return 90 end,
        GetFontObject = function(self) return self.font end, SetFontObject = function(self, f) self.font = f; changed("SetFont") end,
        GetFont = function() return "Fonts/ARIALN.TTF", 14, "" end, SetFont = function() changed("SetFont") end,
        HookScript = function(_, name, f) if name == "OnTextChanged" then HOOKS[#HOOKS + 1] = f end end,
        SetCursorPosition = function() end,
        CreateFontString = function() return { SetFontObject = function() end, SetText = function(self, t) self.t = t end, GetStringWidth = function(self) return #(self.t or "") * 7 end } end }
      SendMailCostMoneyFrame = { GetLeft = function() return 290 end }
      -- The mail window, and a real click on the character's line in the Send to list.
      PAGE = PAGE or false
      SendMailFrame = CreateFrame("Frame"); SendMailFrame.IsShown = function() return PAGE end
      MailFrame = CreateFrame("Frame"); MailFrame.numTabs = 2; InboxFrame = CreateFrame("Frame"); MailFrameTab2 = CreateFrame("Button")
      PRESSED = 0; MailFrameTab2.Click = function() PRESSED = PRESSED + 1 end
      -- The player's own click on the Send Mail tab.
      function SHOW_PAGE() PAGE = true; if SendMailFrame.scripts.OnShow then SendMailFrame.scripts.OnShow(SendMailFrame) end end
      function OPEN_PAGE() SHOW_PAGE(); if MailFrameTab2.scripts.OnClick then MailFrameTab2.scripts.OnClick(MailFrameTab2) end; NS.runTimers() end
      -- The game's Reply opens the same page, then writes the sender's name.
      function REPLY(to) SHOW_PAGE(); SendMailNameEditBox:SetText(to); NS.runTimers() end
      local create, frames = CreateFrame, {}
      function CreateFrame(...)
        local f = create(...); frames[#frames + 1] = f
        f.CreateFontString = function() return setmetatable({ text = "", SetText = function(self, t) self.text = t end }, { __index = function() return function() end end }) end
        return f
      end
      function PANEL() for _, f in ipairs(frames) do if type(rawget(f, "rows")) == "table" and rawget(f, "hint") then return f end end end
      fire_event("MAIL_SHOW"); CreateFrame = create
      function CLICK(name) for _, f in ipairs(frames) do if type(f.row) == "table" and f.row.name == name then f.scripts.OnClick(f, "LeftButton"); return true end end; error("no line for " .. name) end`;

  it("a click on a character in the Send to list never sets off the To box's own events again and again", () => {
    for (const deferred of [false, true]) {
      setup();
      run(`PAGE = true; DEFERRED = ${deferred}; ${TO_BOX}`);
      expect(run(`CLICK("Amy Banker"); return SendMailNameEditBox.text .. "," .. USED .. "," .. tostring(PAGE)`)).toBe("Amy Banker,1,true");
      expect(run(`for _ = 1, 50 do FRAME() end; return tostring(PENDING) .. "," .. tostring(EVENTS <= 2)`)).toBe("false,true");
      // The game's box keeps its own font, and nothing of GoldCandle listens to it.
      expect(run(`return #HOOKS .. "," .. tostring(CALLS.SetFont) .. "," .. SendMailNameEditBox.font`)).toBe("0,nil,ChatFontNormal");
      // A second click changes no width, and a name typed by hand after a click sets nothing off either.
      expect(run(`local w = CALLS.SetWidth; CLICK("Amy Banker"); FRAME(); return tostring(CALLS.SetWidth == w)`)).toBe("true");
      expect(run(`EVENTS = 0; SendMailNameEditBox:SetText("Guildmate"); for _ = 1, 50 do FRAME() end; return EVENTS .. "," .. SendMailNameEditBox.text`)).toBe("1,Guildmate");
      // Fill mail takes the same way.
      expect(run(`EVENTS = 0; SendMailNameEditBox.text = ""; local to = NS.fillMail(); for _ = 1, 50 do FRAME() end; return to .. "," .. tostring(EVENTS <= 1)`)).toBe("Amy,true");
    }
  });

  for (const only of ["SetFont", "SetWidth"]) it(`a click on "Lebowski Assets" ends when ${only} alone raises the To box's event`, () => {
    for (const deferred of [false, true]) {
      setup();
      run(`PAGE = true; DEFERRED, ONLY = ${deferred}, "${only}"; ${TO_BOX.replaceAll("Amy Banker", "Lebowski Assets").replaceAll('"Amy"', '"Lebowski Assets"')}`);
      expect(run(`CLICK("Lebowski Assets"); for _ = 1, 50 do FRAME() end; return SendMailNameEditBox.text .. "," .. USED .. "," .. #HOOKS .. "," .. tostring(PENDING) .. "," .. tostring(EVENTS <= 1)`))
        .toBe("Lebowski Assets,1,0,false,true");
      expect(run(`return tostring(CALLS.SetFont)`)).toBe("nil");
    }
  });

  it("items are only put on an open Send Mail page: anywhere else the same call would use them", () => {
    setup();
    run(TO_BOX);
    expect(run(`CLICK("Amy Banker"); return USED .. "," .. SendMailNameEditBox.text`)).toBe("0,");
  });

  // (31 December 2026, the game check: "GoldCandle has been blocked from an action only available to the Blizzard UI".)
  it("never presses the game's Send Mail tab: from the inbox, the name waits for the player's own click", () => {
    setup();
    run(TO_BOX);
    expect(run(`CLICK("Amy Banker"); return PRESSED .. "," .. USED .. "," .. SendMailNameEditBox.text`)).toBe("0,0,");
    expect(run(`OPEN_PAGE(); return PRESSED .. "," .. USED .. "," .. SendMailNameEditBox.text`)).toBe("0,1,Amy Banker");
    // Filled once: opening the page again fills nothing.
    expect(run(`SendMailNameEditBox.text = ""; OPEN_PAGE(); return USED .. "," .. SendMailNameEditBox.text`)).toBe("1,");
    // Reply opens the page too: the waiting name is forgotten, nothing is attached to the reply, now or at a later click.
    expect(run(`PAGE = false; CLICK("Amy Banker"); REPLY("Stranger"); return USED .. "," .. SendMailNameEditBox.text .. "," .. PANEL().hint.text`)).toBe("1,Stranger,");
    expect(run(`PAGE = false; OPEN_PAGE(); return USED .. "," .. SendMailNameEditBox.text`)).toBe("1,Stranger");
    // Another name clicked while one waits: only the last one is filled.
    expect(run(`GoldCandleDB.chars["Bo Assets - TestRealm"] = { realm = "TestRealm", faction = "Horde" }; NS.refreshAltPanel()
      PAGE = false; CLICK("Amy Banker"); CLICK("Bo Assets"); OPEN_PAGE(); return USED .. "," .. SendMailNameEditBox.text`)).toBe("1,Bo Assets");
    // The line under the list names who the box is for, and goes when the box holds another name.
    expect(run(`return PANEL().hint.text`)).toBe("To: Bo Assets");
    expect(run(`local p = PANEL(); p.scripts.OnUpdate(p, 1); local kept = p.hint.text; SendMailNameEditBox:SetText("Guildmate"); p.scripts.OnUpdate(p, 1); return kept .. "|" .. p.hint.text`)).toBe("To: Bo Assets|");
    // A closed mailbox forgets the name.
    expect(run(`PAGE = false; CLICK("Amy Banker"); SendMailNameEditBox.text = ""; fire_event("MAIL_CLOSED"); OPEN_PAGE(); return USED .. "," .. SendMailNameEditBox.text`)).toBe("1,");
  });

  it("auctions: every character's listings, undercut since, and a sound when one sells", () => {
    setup();
    run(`OWNED = {
        { auctionID = 1, itemKey = { itemID = 2589 }, status = 0, quantity = 20, buyoutAmount = 120, timeLeftSeconds = 3600 },
        { auctionID = 2, itemKey = { itemID = 4306 }, status = 0, quantity = 5, buyoutAmount = 300, timeLeftSeconds = 7200 },
        { auctionID = 3, itemKey = { itemID = 2592 }, status = 1, quantity = 2, buyoutAmount = 400 },
      }
      NS.readOwnedAuctions()
      NS.recordScan(2589, {{price=100,qty=10}}); NS.recordScan(4306, {{price=300,qty=5}})
      GoldCandleDB.chars["Amy Banker - TestRealm"] = { listings = { at = NS.now() - 86400 * 3, list = { { id = 2592, q = 1, p = 500, exp = NS.now() - 10 } } } }`);
    expect(run(`local out = {}; for _, r in ipairs(NS.allListings()) do out[#out + 1] = r.id .. ":" .. r.state end; return table.concat(out, " ")`))
      .toBe("2589:under 2592:ended 2592:sold 4306:lowest");
    expect(run(`local t = NS.listingTotals(); return t.count .. "," .. t.value .. "," .. t.under .. "," .. t.sold`)).toBe("2,3900,1,1");
    run(`ERR_AUCTION_SOLD_S = "A buyer has been found for your auction of %s."; SOUNDKIT = { LOOT_WINDOW_COIN_SOUND = 120 }
      PLAYED = {}; function PlaySound(id) PLAYED[#PLAYED + 1] = id end
      function PlaySoundFile(path) PLAYED[#PLAYED + 1] = path end
      fire_event("CHAT_MSG_SYSTEM", "A buyer has been found for your auction of Silk Cloth.")
      fire_event("CHAT_MSG_SYSTEM", "Something else.")`);
    // GoldCandle's own chime by default; coins, bell and off after it.
    expect(run(`return #PLAYED .. "," .. PLAYED[1]`)).toBe("1,Interface\\AddOns\\GoldCandle\\Media\\Chime.ogg");
    run(`NS.cycleSaleSound()`);
    expect(run(`return PLAYED[#PLAYED]`)).toBe("120");
    run(`NS.cycleSaleSound(); NS.cycleSaleSound()`);
    expect(run(`return NS.saleSound()`)).toBe("off");
    run(`fire_event("CHAT_MSG_SYSTEM", "A buyer has been found for your auction of Silk Cloth.")`);
    expect(run(`return tostring(#PLAYED)`)).toBe("3");
  });

  it("trends: two weeks of lowest prices for grouped items, the cheapest hour and a gold goal", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"
      BASE = 1800000000
      for d = 0, 9 do
        for h = 0, 7 do
          local t = BASE + d * 86400 + h * 3600
          GetServerTime = function() return t end
          NS.recordScan(2589, {{ price = (h == 3 and 80 or 100) + d * 2, qty = 50 }}, t)
        end
      end
      ITEMS[99999] = { "Test Rock", 1, 20, 1 }; NS.recordScan(99999, {{price=300,qty=5}})`);
    expect(run(`local n = 0; for _, p in ipairs(NS.priceHistory(2589, 14)) do if p.value then n = n + 1 end end; return n`)).toBe("10");
    expect(run(`return tostring(NS.priceEntry(99999).hist)`)).toBe("nil");
    expect(run(`local h = NS.cheapestHour(2589); return tostring(h ~= nil)`)).toBe("true");
    expect(run(`return tostring(NS.priceTrend(2589) > 0)`)).toBe("true");
    run(`SlashCmdList.GOLDCANDLE("goal 10g")`);
    expect(run(`local p, total, goal = NS.goalProgress(); return goal .. "," .. tostring(p > 0 and p <= 1)`)).toBe("100000,true");
    expect(s.chat().join("\n")).toMatch(/Gold goal 10g/);
    run(`SlashCmdList.GOLDCANDLE("goal off")`);
    expect(run(`return tostring(NS.goldGoal())`)).toBe("nil");
  });

  it("alts: level, rested, zone and professions recorded as you play, listed on the Ledger's Alts page", () => {
    setup();
    run(`UnitLevel = function() return 52 end; GetXPExhaustion = function() return 5000 end; UnitXPMax = function() return 20000 end
      GetRealZoneText = function() return "Orgrimmar" end
      GetProfessions = function() return 3, 7, nil, nil, 9 end
      GetProfessionInfo = function(i) if i == 3 then return "Blacksmithing", "tex", 89, 150 elseif i == 7 then return "Mining", "tex", 120, 150 else return "Cooking", "tex", 40, 75 end end
      NS.char().money = 250000
      GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde", money = 900000, level = 10,
        inbox = { at = NS.now(), mails = { { exp = NS.now() + 3600 }, { exp = NS.now() + 30 * 86400 } } } }
      fire_event("PLAYER_ENTERING_WORLD")`);
    expect(run(`local c = NS.char(); return c.level .. "," .. c.rested .. "," .. c.zone .. "," .. c.prof.Blacksmithing.rank .. "/" .. c.prof.Blacksmithing.max`)).toBe("52,25,Orgrimmar,89/150");
    const rows = run(`local out = {}; for _, t in ipairs(NS.altsReport()) do out[#out + 1] = t.name .. ":" .. tostring(t.level) .. ":" .. t.mail .. ":" .. t.expiring .. ":" .. NS.profText(t.profs, true) end; return table.concat(out, " | ")`);
    expect(rows).toMatch(/^Amy Banker:10:2:1:no profession \| .*:52:0:0:Mini\. 120, Blac\. 89, Cook\. 40$/);
    // The level route reads the rank without the profession window.
    expect(run(`return NS.char().prof.Blacksmithing.rank`)).toBe("89");
    run(`NS.toggleWindow(); NS.setLedgerView("alts"); NS.selectView("ledger"); NS.redraw()`);
    expect(run(`return #NS.debugLog`)).toBe("0");
  });

  it("alts: professions and rested experience survive a logout, and come back for data saved empty (game test, 27 December)", () => {
    setup();
    run(`UnitLevel = function() return 52 end; GetXPExhaustion = function() return 5000 end; UnitXPMax = function() return 20000 end
      PROFS = { "Blacksmithing" }
      GetProfessions = function() if PROFS[1] then return 1 end end
      GetProfessionInfo = function(i) return PROFS[i], "tex", 89, 150 end
      function MINE() for _, t in ipairs(NS.altsReport()) do if t.key == NS.charKey() then return NS.profText(t.profs) .. "," .. tostring(t.rested) end end end
      function OTHER() for _, t in ipairs(NS.altsReport()) do if t.name == "Amy Smith" then return NS.profText(t.profs) end end end
      -- What an earlier version left behind at Amy's logout.
      GoldCandleDB.chars["Amy Smith - TestRealm"] = { realm = "TestRealm", faction = "Horde", prof = { Mining = { rank = 120, max = 150 } }, profSeen = {} }
      fire_event("PLAYER_ENTERING_WORLD")`);
    expect(run(`return MINE()`)).toBe("Blacksmithing 89,25");
    expect(run(`return OTHER()`)).toBe("Mining 120");
    // At logout the game already answers nothing; then the next login, before it has loaded the professions.
    run(`PROFS = {}; GetXPExhaustion = function() end; fire_event("PLAYER_LOGOUT")`);
    expect(run(`return MINE()`)).toBe("Blacksmithing 89,25");
    run(`fire_event("PLAYER_ENTERING_WORLD")`);
    expect(run(`return MINE()`)).toMatch(/^Blacksmithing 89,/);
    run(`PROFS = { "Blacksmithing" }; NS.runTimers()`);
    expect(run(`return MINE()`)).toMatch(/^Blacksmithing 89,/);
    // Really dropped: still nothing a few seconds later. Learning one again brings the list back.
    run(`PROFS = {}; fire_event("SKILL_LINES_CHANGED"); NS.runTimers()`);
    expect(run(`return MINE()`)).toMatch(/^no profession,/);
    run(`PROFS = { "Blacksmithing" }; fire_event("SKILL_LINES_CHANGED")`);
    expect(run(`return MINE()`)).toMatch(/^Blacksmithing 89,/);
    expect(run(`return #NS.debugLog`)).toBe("0");
  });

  it("sells junk at a merchant, 12 stacks a click, and only by itself when that switch is on", () => {
    setup();
    run(`ITEMS[3300] = { "Rabbit's Foot", 0, 20, 25 }
      SLOTS = {}
      for i = 1, 14 do SLOTS[i] = { itemID = 3300, quality = 0, stackCount = 1 } end
      SLOTS[15] = { itemID = 4306, quality = 1, stackCount = 20 }
      C_Container.GetContainerNumSlots = function(bag) return bag == 0 and 16 or 0 end
      C_Container.GetContainerItemInfo = function(bag, slot) return SLOTS[slot] end
      USED = {}; C_Container.UseContainerItem = function(bag, slot) USED[#USED + 1] = slot end
      MerchantFrame = CreateFrame("Frame")`);
    expect(run(`local v, n = NS.junkValue(); return v .. "," .. n`)).toBe("350,14");
    run(`fire_event("MERCHANT_SHOW"); NS.runTimers()`);
    expect(run(`return #USED`)).toBe("0");
    run(`NS.sellJunk()`);
    expect(run(`return #USED`)).toBe("12");
    expect(s.chat().join("\n")).toMatch(/Sold 12 junk items/);
    run(`USED = {}; GoldCandleDB.settings.autoJunk = true; fire_event("MERCHANT_SHOW"); NS.runTimers()`);
    expect(run(`return #USED`)).toBe("12");
    // Away from a merchant nothing is used (a grey item would not be sold then).
    run(`USED = {}; MerchantFrame.IsShown = function() return false end; NS.sellJunk()`);
    expect(run(`return #USED`)).toBe("0");
  });

  it("great deals: items far under their market in the last whole-house scan, searched with one click", () => {
    setup();
    run(`ITEMS[7910] = { "Star Ruby", 2, 20, 1000 }; ITEMS[2589] = { "Linen Cloth", 1, 20, 13 }
      BASE = 1800000000
      for d = 0, 3 do
        local t = BASE + d * 86400
        GetServerTime = function() return t end
        NS.recordScan(7910, {{ price = 100000, qty = 5 }}, t); NS.recordScan(2589, {{ price = 100, qty = 50 }}, t)
      end
      -- Today one Star Ruby sits at 40g: half its market.
      NS.recordSearch(7910, {{ price = 40000, qty = 1 }, { price = 100000, qty = 4 }}, BASE + 3 * 86400)`);
    expect(run(`local d = NS.greatDeals(); return #d .. "," .. d[1].id .. "," .. d[1].gain`)).toBe("1,7910,55000");
    expect(run(`local l = NS.dealShopList(NS.greatDeals()); return l[7910].max .. "," .. tostring(l[7910].deal)`)).toBe("40800,true");
    run(`NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
    expect(run(`return #NS.debugLog`)).toBe("0");
  });

  describe("new on the auction house (GL5)", () => {
    // AddOns\\GoldCandleData\\Prices.lua with the companion's new items: { hour first seen, market price then }.
    const NEWS = `NOW = 1800000000; GetServerTime = function() return NOW end; H = math.floor(NOW / 3600)
      ITEMS[7910] = { "Star Ruby", 2, 20, 1000 }; ITEMS[13491] = { "Recipe: Elixir of the Mongoose", 2, 1, 1500 }
      GoldCandleMarketData = { v = 1, written = NOW, region = "us", ruleset = "pvp", guessed = false, houses = { Horde = { house = 113, t = NOW - 600, items = {
        [4306] = { 1100, 1200, 40, 950, 200 }, [7910] = { 60000, 62000, 3, 60000, 0 }, [13491] = { 950000, 950000, 1, 950000 },
        [2592] = { 400, 380, 0, 360, 9 }, [2589] = { 50, 60, 900, 55, 5000 } },
        new = { [4306] = { H - 50, 1000 }, [7910] = { H - 5, 80000 }, [13491] = { H - 20, 950000 }, [2592] = { H - 10, 500 }, [2589] = { H - 80, 90 }, [99] = { H - 1, 5 } } } } }`;
    const ids = () => run(`local o = {} for _, e in ipairs(NS.newItems()) do o[#o + 1] = e.id end return table.concat(o, ",")`);
    const rows = () => run(`local o = {} for _, r in ipairs(NS.listRows()) do o[#o + 1] = (r.name or "") .. "|" .. (r.a or "") .. "|" .. (r.b or "") .. "|" .. (r.c or "") end return table.concat(o, "\\n")`).replace(/\|c[0-9a-f]{8}|\|r/g, "");

    it("lists what sells first, then the newest, from the last 3 days and listed now", () => {
      setup(); run(NEWS);
      // 2592 is sold out, 2589 was first seen 80 hours ago, 99 has no price row.
      expect(ids()).toBe("4306,7910,13491");
      run(`NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      const shown = rows();
      expect(shown).toContain("New on the auction house, last 3 days: 3. Click here to search them all.");
      expect(shown).toMatch(/Silk Cloth\|x40\|11s\|first 10s {2}\+10%/);
      expect(shown).toMatch(/Star Ruby\|x3\|6g\|first 8g {2}-25%/);
      expect(shown).toMatch(/Mongoose\|x1\|95g\|first 95g {2}steady/);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("says how many there are when it can't show them all, and how old the prices are", () => {
      setup(); run(NEWS);
      const head = () => run(`for _, r in ipairs(NS.listRows()) do if (r.name or ""):find("New on the auction house", 1, true) then return r.name .. "\\n" .. r.hint end end`);
      run(`NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      expect(head()).toContain("Prices updated 10 min ago.");
      expect(head()).not.toContain("shown.");
      run(`local h = GoldCandleMarketData.houses.Horde
        for id = 50001, 50060 do h.items[id] = { 100, 100, 1, 100 }; h.new[id] = { H - 40, 100 } end NS.redraw()`);
      expect(run(`local list, total = NS.newItems(); return #list .. "," .. total .. "," .. list[1].id`)).toBe("50,63,4306");
      expect(head()).toContain("last 3 days: 50 / 63. Click here");
      expect(head()).toContain("50 of 63 shown.");
      expect(run(`GoldCandleMarketData = nil; local list, total = NS.newItems(); return #list .. "," .. total`)).toBe("0,0");
    });

    it("keeps the last column short with real prices", () => {
      setup(); run(NEWS);
      run(`local h = GoldCandleMarketData.houses.Horde
        h.new = { [4306] = { H - 1, 123456 }, [7910] = { H - 2, 12345678 }, [13491] = { H - 3, 100 } }
        NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      expect(rows()).toMatch(/Silk Cloth\|x40\|11s\|first 12g 35s {2}-99%/);
      expect(rows()).toMatch(/Star Ruby\|x3\|6g\|first 1,235g {2}-100%/);
      expect(rows()).toMatch(/Mongoose\|x1\|95g\|first 1s {2}>999%/);
      expect(run(`for _, r in ipairs(NS.listRows()) do if r.id == 4306 then return r.hint end end`).replace(/\|c[0-9a-f]{8}|\|r/g, "")).toContain("at 12g 34s 56c.");
    });

    it("never puts a first price under the title Profit", () => {
      setup(); run(NEWS);
      const header = () => run(`return table.concat(NS.listTitles(), "|")`);
      run(`NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      // New items alone: the column is the first price.
      expect(header()).toBe("Item|Qty|Price|First price");
      // With great deals above them, each part's own line has its title.
      run(`for d = 4, 1, -1 do NS.recordScan(2850, {{ price = 100000, qty = 5 }}, NOW - d * 86400) end
        NS.recordScan(2850, {{ price = 100000, qty = 5 }}, NOW); NS.house().prices[2850].min = 40000; NS.redraw()`);
      expect(run(`return #NS.greatDeals()`)).toBe("1");
      expect(header()).toBe("Item|Qty|Price|");
      expect(rows()).toMatch(/Great deals from the last whole-house scan: 1\. Click here to search them all\.\|\|\|Profit/);
      expect(rows()).toMatch(/last 3 days: 3\. Click here to search them all\.\|\|\|First price/);
      // The search of a new item, then of a deal.
      run(`NS.startShop(NS.newShopList(NS.newItems())); NS.selectView("shop"); NS.redraw()`);
      expect(header()).toBe("Item|Qty|Price|First price");
      run(`NS.stopScan(); NS.startShop(NS.dealShopList(NS.greatDeals())); NS.redraw()`);
      expect(header()).toBe("Item|Qty|Price|Profit");
      // Deals alone, as before.
      run(`GoldCandleMarketData = nil; NS.selectView("buy"); NS.redraw()`);
      expect(header()).toBe("Item|Qty|Price|Profit");
      expect(rows()).toMatch(/Great deals from the last whole-house scan: 1\. Click here to search them all\.\|\|\|$/m);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("shows nothing for a companion that doesn't send it, old prices, or /gc market off", () => {
      setup();
      expect(ids()).toBe("");
      run(NEWS);
      run(`KEEP = GoldCandleMarketData.houses.Horde.new; GoldCandleMarketData.houses.Horde.new = nil`);
      expect(ids()).toBe("");
      run(`NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      expect(rows()).not.toContain("New on the auction house");
      run(`GoldCandleMarketData.houses.Horde.new = { [4306] = "broken", [7910] = {}, [13491] = { 0, 0 } }`);
      expect(ids()).toBe("");
      run(`GoldCandleMarketData.houses.Horde.new = KEEP; GoldCandleMarketData.houses.Horde.t = NOW - 90000`);
      expect(ids()).toBe("");
      run(`GoldCandleMarketData.houses.Horde.t = NOW - 600; SlashCmdList.GOLDCANDLE("market off")`);
      expect(ids()).toBe("");
      run(`SlashCmdList.GOLDCANDLE("market on"); FACTION = "Alliance"`);
      expect(ids()).toBe("");
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("follows your own newer scan: its price, and no item it found gone", () => {
      setup(); run(NEWS);
      run(`NS.recordScan(7910, {{ price = 70000, qty = 2 }}, NOW)`);
      expect(run(`for _, e in ipairs(NS.newItems()) do if e.id == 7910 then return e.min .. "," .. e.qty end end`)).toBe("70000,2");
      run(`NS.markMissing({ [7910] = true }, NOW)`);
      expect(ids()).toBe("7910");
    });

    it("searches one of each with a click, as a cost and never as a gain", () => {
      setup(); run(NEWS);
      expect(run(`local l = NS.newShopList(NS.newItems()); return l[7910].max .. "," .. l[7910].qty .. "," .. l[7910].first .. "," .. tostring(l[7910].deal)`)).toBe("72000,1,80000,nil");
      run(`fire_event("AUCTION_HOUSE_SHOW"); if not NS.mainWindow() or not NS.mainWindow():IsShown() then NS.toggleWindow() end; NS.selectView("buy"); NS.redraw()
        LISTINGS[7910] = { { 61000, 2, 801 }, { 90000, 5, 802 } }
        for _, r in ipairs(NS.listRows()) do if r.id == 7910 then r.onClick() break end end
        NS.runTimers(); serve(); NS.redraw()`);
      expect(run(`return NS.currentView()`)).toBe("shop");
      expect(run(`local r = NS.scan.rows[1]; return #NS.scan.rows .. "," .. r.id .. "," .. r.qty .. "," .. r.price .. "," .. r.state`)).toBe("1,7910,1,61000,todo");
      expect(rows()).toMatch(/Star Ruby\|x1\|6g 10s\|first 8g/);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("draws again once the game knows a new item's name", () => {
      setup(); run(NEWS);
      run(`HELD = ITEMS[7910]; ITEMS[7910] = nil; NS.ahOpen = true; NS.toggleWindow(); NS.selectView("buy"); NS.redraw()`);
      expect(rows()).toContain("item 7910|");
      run(`ITEMS[7910] = HELD; fire_event("GET_ITEM_INFO_RECEIVED", 7910, true); NS.runTimers()`);
      expect(rows()).toContain("Star Ruby|");
    });
  });

  it("values never-scanned items with TSM's market value, but never posts or buys on it", () => {
    setup();
    run(`TSM_API = { GetCustomPriceValue = function(source, item) if item == "i:2850" and source == "dbmarket" then return 4500 end
      if item == "i:2851" and source == "dbregionmarketavg" then return 900 end end }`);
    expect(run(`local c = NS.priceConfidence(2850); return c.market .. "," .. c.source .. "," .. tostring(c.stale)`)).toBe("4500,TSM,true");
    expect(run(`return NS.market(2851)`)).toBe("900");
    // GoldCandle's own scan wins once there is one.
    run(`NS.recordScan(2850, {{price=3000,qty=5}})`);
    expect(run(`return NS.priceConfidence(2850).source`)).toBe("GoldCandle");
  });

  it("price chart: held key (Alt) shows 7 days and a typical day under the tooltip, and watches the item", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"
      BASE = 1800000000
      for d = 0, 9 do
        for h = 0, 7 do
          local t = BASE + d * 86400 + h * 3600
          GetServerTime = function() return t end
          NS.recordScan(2589, {{ price = (h == 3 and 80 or 100) + d * 2, qty = 50 }}, t)
        end
      end
      SHIFT = false; IsAltKeyDown = function() return SHIFT end
      TT = { lines = {} }; function TT:AddLine(t) self.lines[#self.lines + 1] = t end
      function TT:AddDoubleLine(a, b) self.lines[#self.lines + 1] = a .. "=" .. b end
      function TT:IsShown() return true end; function TT:GetWidth() return 300 end`);
    const d = run(`local d = NS.chartData(2589); local n = 0; for _, p in ipairs(d.days) do if p.value then n = n + 1 end end
      return #d.days .. "," .. n .. "," .. d.lo .. "," .. d.hi .. "," .. tostring(d.hours ~= nil) .. "," .. tostring(d.cheapest == NS.cheapestHour(2589))`);
    expect(d).toBe("7,7,86,98,true,true");
    expect(run(`return NS.shortMoney(123456) .. " " .. NS.shortMoney(50000) .. " " .. NS.shortMoney(450) .. " " .. NS.shortMoney(7)`)).toBe("12g34s 5g 4s 7c");
    // Without the key: no chart, a hint line instead.
    expect(run(`return tostring(NS.updateChart(TT, 2589))`)).toBe("false");
    // With Shift held the chart is drawn; letting go hides it at once.
    run(`SHIFT = true; NS.noteTooltipItem(TT, 2589); fire_event("MODIFIER_STATE_CHANGED")`);
    expect(run(`return tostring(NS.chartShownFor())`)).toBe("2589");
    run(`SHIFT = false; fire_event("MODIFIER_STATE_CHANGED")`);
    expect(run(`return tostring(NS.chartShownFor())`)).toBe("nil");
    // An item outside groups and stock gets a history once looked at with the key.
    run(`ITEMS[99999] = { "Test Rock", 1, 20, 1 }; SHIFT = true; NS.updateChart(TT, 99999); NS.recordScan(99999, {{price=300,qty=5}})`);
    expect(run(`return tostring(NS.watched(99999)) .. "," .. tostring(NS.priceEntry(99999).hist ~= nil)`)).toBe("true,true");
    // The key can change or the chart can be turned off.
    run(`SlashCmdList.GOLDCANDLE("chart ctrl")`);
    expect(run(`return NS.chartKey()`)).toBe("ctrl");
    expect(run(`return tostring(NS.chartKeyDown())`)).toBe("false");
    run(`SlashCmdList.GOLDCANDLE("chart off")`);
    expect(run(`return tostring(NS.chartKey())`)).toBe("nil");
    expect(s.chat().join("\n")).toMatch(/Price chart key: chart off/);
    expect(run(`return #NS.debugLog`)).toBe("0");
  });

  it("draws the Auctions and Mail tabs, the item price graph, a taller window and the minimap tooltip", () => {
    setup();
    run(`GoldCandleDB.groups.Cloth = { rule = "Flip" }; GoldCandleDB.items["i:2589"] = "Cloth"
      GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde",
        inbox = { at = NS.now(), mails = { { s = "Auction House", k = "expired", m = 0, items = { {2589, 3} }, exp = NS.now() + 3600 } } },
        listings = { at = NS.now(), list = { { id = 2589, q = 2, p = 150, exp = NS.now() + 3600 } } } }
      GoldCandleDB.mail = { sent = { { t = NS.now(), c = NS.charKey(), to = "Amy", items = { {2589, 1} }, m = 100 } }, to = {}, banker = "Amy" }
      NS.recordScan(2589, {{price=100,qty=10}}); NS.setGoldGoal("100g")
      NS.toggleWindow()
      NS.selectView("auctions"); NS.cycleAuctionChar(); NS.redraw()
      for _, v in ipairs({ "inbox", "sent", "banker" }) do NS.setMailView(v); NS.selectView("mail") end
      NS.cycleMailChar(); NS.redraw()
      NS.setLedgerView("item", 2589); NS.selectView("ledger"); NS.selectView("today")
      GoldCandleDB.settings.height = 2000`);
    expect(run(`return NS.savedHeight()`)).toBe("892");
    run(`NS.layoutRows()`);
    run(`TT = { lines = {} }; function TT:AddLine(t) self.lines[#self.lines + 1] = t end; function TT:AddDoubleLine(a, b) self.lines[#self.lines + 1] = a .. "=" .. b end
      NS.minimapTooltip(TT)`);
    expect(run(`return table.concat(TT.lines, "|")`)).toMatch(/Auctions up=1 \(1 undercut\).*In the mail=1 mails/);
    expect(run(`return #NS.debugLog`)).toBe("0");
  });

  describe("crafting", () => {
    const PROFESSION = String.raw`
      ITEMS[4305] = { "Bolt of Silk Cloth", 1, 20, 100 }
      ITEMS[4321] = { "Spider Silk Slippers", 2, 1, 500 }
      ITEMS[3182] = { "Spider's Silk", 1, 20, 50 }
      ITEMS[2321] = { "Fine Thread", 1, 20, 25 }
      TS = { line = { "Tailoring", 140, 150 }, rows = {
        { name = "Cloth", kind = "header" },
        { name = "Bolt of Silk Cloth", id = 4305, avail = 5, mats = { {4306, 4} } },
        { name = "Spider Silk Slippers", id = 4321, avail = 2, mats = { {4305, 3}, {3182, 1}, {2321, 2} } },
      } }
      function GetTradeSkillLine() return unpack(TS.line) end
      function GetNumTradeSkills() return #TS.rows end
      function GetTradeSkillInfo(i) local r = TS.rows[i]; return r.name, r.kind or "optimal", r.avail or 0, true end
      function GetTradeSkillItemLink(i) local r = TS.rows[i]; if r.id then return "|Hitem:" .. r.id .. "::::|h[" .. r.name .. "]|h" end end
      function GetTradeSkillNumMade() return 1, 1 end
      function GetTradeSkillNumReagents(i) return #(TS.rows[i].mats or {}) end
      function GetTradeSkillReagentInfo(i, j) local m = TS.rows[i].mats[j]; return ITEMS[m[1]][1], "tex", m[2], 0 end
      function GetTradeSkillReagentItemLink(i, j) return "|Hitem:" .. TS.rows[i].mats[j][1] .. "::::|h[x]|h" end
      DONE = {}
      function DoTradeSkill(i, n) DONE[#DONE + 1] = i .. "x" .. n end
      fire_event("TRADE_SKILL_SHOW"); NS.runTimers()`;

    it("reads the profession window and prices crafts: buy, merchant or craft, whichever is cheaper", () => {
      setup();
      run(PROFESSION);
      expect(run(`local p = GoldCandleDB.chars[NS.charKey()].prof.Tailoring; return p.rank .. "," .. tostring(p.known[4321]) .. "," .. tostring(p.known[4305])`)).toBe("140,true,true");
      expect(run(`local r = NS.recipe(4321); return r.prof .. "," .. #r.mats .. "," .. r.yellow .. "," .. r.grey`)).toBe("Tailoring,3,135,160");
      // Silk at 100 a unit makes a bolt for 400; bolts sell at 600: crafting them is cheaper.
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(4321, {{price=4000,qty=1}})
        GoldCandleDB.craft.merchant[2321] = 50`);
      expect(run(`local c, how = NS.unitCost(4305); return c .. "," .. how`)).toBe("400,craft");
      expect(run(`local c, how = NS.unitCost(2321); return c .. "," .. how`)).toBe("50,merchant");
      // Slippers: 3 bolts (1200) + spider silk (300) + 2 thread (100) = 1600; worth 4000 after the 5% cut = 3800.
      expect(run(`return NS.craftCost(4321)`)).toBe("1600");
      expect(run(`local v, how = NS.craftValue(4321); return v .. "," .. how`)).toBe("3800,auction");
      expect(run(`local r = NS.craftProfits()[1]; return r.key .. "," .. r.profit`)).toBe("4321,2200");
      expect(run(`return NS.craftBreakdown(4321)[1]`)).toMatch(/Bolt of Silk Cloth x3: .* \(craft\)/);
      // The live window wins over the shipped data.
      run(`TS.rows[3].mats = { {4305, 2}, {3182, 1}, {2321, 2} }; fire_event("TRADE_SKILL_UPDATE"); NS.runTimers()`);
      expect(run(`return NS.craftCost(4321)`)).toBe("1200");
    });

    it("queues crafts with the intermediate ones, lists what to buy and crafts from the pane", () => {
      setup();
      run(PROFESSION);
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(2321, {{price=60,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}})
        GoldCandleDB.chars["Amy Banker - TestRealm"] = { realm = "TestRealm", faction = "Horde", bank = { [3182] = 1 } }
        NS.queueCraft(4321, 2)`);
      // Two slippers need six bolts, made from silk: both queued.
      expect(run(`local out = {}; for _, e in ipairs(GoldCandleDB.craft.queue) do out[#out + 1] = e.key .. "x" .. e.n end; return table.concat(out, " ")`)).toBe("4321x2 4305x6");
      expect(run(`local out = {}; for _, r in ipairs(NS.shoppingList()) do out[#out + 1] = r.id .. ":" .. r.need .. "/" .. r.have .. "/" .. r.buy end; table.sort(out); return table.concat(out, " ")`))
        .toBe("2321:4/0/4 3182:2/1/1 4306:24/0/24");
      expect(run(`local r; for _, x in ipairs(NS.shoppingList()) do if x.id == 3182 then r = x end end; return r.where["Amy Banker - TestRealm"]`)).toBe("1");
      expect(run(`local l = NS.shoppingScanList(); return l[4306].qty .. "," .. l[4306].max .. "," .. tostring(l[4305])`)).toBe("24,110,nil");
      // The pane beside the profession window crafts, and the queue goes down by what lands in the bags.
      run(`TradeSkillFrame = CreateFrame("Frame"); NS.refreshCraftPane()
        COUNT = 0; C_Item.GetItemCount = function(id) return id == 4305 and COUNT or 0 end
        NS.craftQueued(4305, 6)`);
      expect(run(`return DONE[1]`)).toBe("2x5");
      run(`COUNT = 5; fire_event("BAG_UPDATE_DELAYED")`);
      expect(run(`for _, e in ipairs(GoldCandleDB.craft.queue) do if e.key == 4305 then return tostring(e.n) end end return "gone"`)).toBe("1");
      run(`NS.unqueue(4321); NS.clearQueue()`);
      expect(run(`return #GoldCandleDB.craft.queue`)).toBe("0");
    });

    it("reads the current profession window (C_TradeSkillUI) and crafts from it", () => {
      setup();
      run(String.raw`
        ITEMS[4305] = { "Bolt of Silk Cloth", 1, 20, 100 }
        ITEMS[4321] = { "Spider Silk Slippers", 2, 1, 500 }
        CRAFTED = {}
        C_TradeSkillUI = {
          GetAllRecipeIDs = function() return { 3839, 3847, 7418, 9999 } end,
          GetBaseProfessionInfo = function() return { professionName = "Tailoring", skillLevel = 89, maxSkillLevel = 150 } end,
          GetRecipeInfo = function(id)
            if id == 3839 then return { learned = true, name = "Bolt of Silk Cloth", numAvailable = 4 } end
            if id == 3847 then return { learned = true, name = "Spider Silk Slippers", numAvailable = 0 } end
            if id == 7418 then return { learned = true, name = "Enchant Bracer", isEnchantingRecipe = true } end
            if id == 9999 then return { learned = false, name = "Not yet" } end
          end,
          GetRecipeSchematic = function(id)
            if id == 3839 then return { outputItemID = 4305, quantityMin = 1, reagentSlotSchematics = {
              { reagentType = 1, quantityRequired = 4, reagents = { { itemID = 4306 } } },
              { reagentType = 0, quantityRequired = 1, reagents = { { itemID = 77777 } } } } } end
            if id == 3847 then return { outputItemID = 4321, quantityMin = 1, reagentSlotSchematics = {
              { reagentType = 1, quantityRequired = 2, reagents = { { itemID = 4305 } } } } } end
            return { reagentSlotSchematics = {} }
          end,
          CraftRecipe = function(id, n) CRAFTED[#CRAFTED + 1] = id .. "x" .. n end,
        }
        fire_event("TRADE_SKILL_SHOW"); NS.runTimers()`);
      expect(run(`local p = GoldCandleDB.chars[NS.charKey()].prof.Tailoring
        return p.rank .. "/" .. p.max .. "," .. tostring(p.known[4305]) .. "," .. tostring(p.known[4321]) .. "," .. tostring(p.known[-7418]) .. "," .. tostring(p.known[9999])`))
        .toBe("89/150,true,true,true,nil");
      // Opened again before its recipes have loaded: what was read stays.
      run(`ALL = C_TradeSkillUI.GetAllRecipeIDs; C_TradeSkillUI.GetAllRecipeIDs = function() return {} end; NS.readProfession("trade")
        C_TradeSkillUI.GetAllRecipeIDs = ALL`);
      expect(run(`return tostring(NS.char().prof.Tailoring.known[4305])`)).toBe("true");
      run(`NS.readProfession("trade")`);
      // Only basic reagents count: the optional slot is left out.
      expect(run(`local m = GoldCandleDB.craft.mats[4305]; return table.concat(m, ",")`)).toBe("1,4306,4");
      expect(run(`return table.concat(GoldCandleDB.craft.mats[4321], ",")`)).toBe("1,4305,2");
      expect(run(`return NS.myProfessions()[1]`)).toBe("Tailoring");
      run(`NS.queueCraft(4305, 6); NS.craftQueued(4305, 6)`);
      expect(run(`return CRAFTED[1]`)).toBe("3839x4");
      expect(run(`return tostring(NS.craftQueued(4321, 1))`)).toBe("false");
      // A recipe vendor through C_MerchantFrame (the old global is gone).
      run(String.raw`ITEMS[30002] = { "Pattern: Small Silk Pack", 2, 1, 75 }
        GetMerchantItemInfo = nil
        C_MerchantFrame = { GetItemInfo = function() return { name = "Pattern: Small Silk Pack", price = 300, stackCount = 1, numAvailable = -1 } end }
        function GetMerchantNumItems() return 1 end
        function GetMerchantItemLink() return "|Hitem:30002::::|h[Pattern: Small Silk Pack]|h" end
        fire_event("MERCHANT_SHOW")`);
      expect(run(`local s = GoldCandleDB.craft.sources[4245]; return s and (s.vendor.price .. "," .. tostring(s.vendor.limited)) or "none"`)).toBe("300,nil");
    });

    describe("inside the game's profession window", () => {
      // WoW Forever's window: a recipe panel (360 x 484), its reagent slots and a scrolling recipe list.
      const WINDOW = String.raw`
        ITEMS[2842] = { "Silver Bar", 2, 20, 100 }; ITEMS[4404] = { "Silver Contact", 1, 20, 25 }
        ITEMS[2835] = { "Rough Stone", 1, 20, 2 }; ITEMS[4357] = { "Rough Blasting Powder", 1, 20, 4 }
        DIFFICULTY, CAN = {}, { [3973] = 15 }
        MATS = { [3973] = { 4404, 5, 5, { {2842, 1} } }, [3918] = { 4357, 1, 1, { {2835, 1} } }, [7418] = { nil, 1, 1, { {2835, 2} } } }
        C_TradeSkillUI = {
          GetAllRecipeIDs = function() return { 3973, 3918, 7418 } end,
          GetBaseProfessionInfo = function() return { professionName = "Engineering", skillLevel = 108, maxSkillLevel = 150 } end,
          GetRecipeInfo = function(id) return { recipeID = id, learned = true, name = "r" .. id, isEnchantingRecipe = id == 7418, canSkillUp = DIFFICULTY[id] ~= 3, relativeDifficulty = DIFFICULTY[id] } end,
          GetRecipeSchematic = function(id)
            local m, slots = MATS[id], {}
            for i, x in ipairs(m[4]) do slots[i] = { reagentType = 1, quantityRequired = x[2], reagents = { { itemID = x[1] } } } end
            return { outputItemID = m[1], quantityMin = m[2], quantityMax = m[3], reagentSlotSchematics = slots }
          end,
          GetCraftableCount = function(id) return CAN[id] or 0 end,
          IsTradeSkillLinked = function() return LINKED or false end,
        }
        -- Real frames answer their edges; the harness's stand-in frames do not.
        local function region(top, bottom) return { top = top, bottom = bottom, IsVisible = function(self) return not self.hidden end, IsShown = function(self) return not self.hidden end,
          GetTop = function(self) return self.top end, GetBottom = function(self) return self.bottom end } end
        FORM = region(500, 16)
        FORM.GetWidth = function() return 360 end
        FORM.OutputIcon, FORM.TrackRecipeCheckbox = region(472, 419), region(53, 27)
        SLOTS = { region(375, 325) }
        FORM.GetSlots = function() return SLOTS end
        SELECTED = 3973
        FORM.GetRecipeInfo = function() return SELECTED and C_TradeSkillUI.GetRecipeInfo(SELECTED) end
        FORM.Init = function(self, id) SELECTED = id end
        ROWS = {}
        local create = CreateFrame
        function CreateFrame(...)
          local f = create(...)
          f.CreateFontString = function(self) local fs = { text = "", points = {} }
            return setmetatable(fs, { __index = function(_, k)
              if k == "SetText" then return function(o, t) o.text = t end end
              if k == "GetStringWidth" then return function(o) return #o.text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "") * 6 end end
              return function() end end }) end
          f.SetPoint = function(self, ...) self.at = { ... } end
          f.SetHeight = function(self, h) self.high = h end
          f.Show = function(self) self.on = true end
          f.Hide = function(self) self.on = false end
          return f
        end
        function row(id, label)
          local r = CreateFrame("Button")
          r.GetWidth = function() return 250 end
          r.Label, r.Count = { GetWidth = function() return label or 80 end }, { IsShown = function() return false end }
          r.node = { GetData = function() return { recipeInfo = { recipeID = id } } end }
          local make = r.CreateFontString
          r.fs = false
          r.CreateFontString = function(self) self.fs = make(self); return self.fs end
          return r
        end
        LIST = { row(3973), row(3918), row(7418) }
        BOX = { ForEachFrame = function(self, fn) for _, r in ipairs(LIST) do fn(r, r.node) end end }
        ScrollUtil = { AddInitializedFrameCallback = function(box, fn, owner) FILL = function(r) fn(owner, r, r.node) end end }
        ProfessionsFrame = CreateFrame("Frame")
        ProfessionsFrame.CraftingPage = { SchematicForm = FORM, RecipeList = { ScrollBox = BOX } }
        function plain(t) return (tostring(t):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end
        function open() fire_event("TRADE_SKILL_SHOW"); NS.runTimers() end
        function panelText()
          local shown = NS.professionStats()
          if not shown then return "nothing" end
          local head, value = NS.professionHead(shown.stats)
          local out = { head .. "=" .. value }
          for _, l in ipairs(NS.professionLines(shown.stats, shown.can)) do out[#out + 1] = l[1] .. "=" .. l[2] end
          out[#out + 1] = NS.professionSource(shown.stats)
          return plain(table.concat(out, "; "))
        end
        function rows() local out = {}; for i, r in ipairs(LIST) do out[i] = r.fs and plain(r.fs.text) or "" end; return table.concat(out, "|") end`;

      it("shows profit for a recipe that makes several, with the Craft tab's prices, and in the list", () => {
        setup();
        run(WINDOW);
        run(`DIFFICULTY[3973] = 0
          NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}}); NS.recordScan(2835, {{price=100,qty=50}}); NS.recordScan(4357, {{price=40,qty=50}})
          open()`);
        // 5 contacts at 285 after the cut (1,425) from one bar at 1,000: +425 a craft. The bar alone brings 950.
        expect(run(`return panelText()`)).toBe("Profit per craft=+4s 25c  +43%; Materials=10s; Sells for, after the 5% cut=14s 25c (5 at 2s 85c); Break-even price=2s 11c each; " +
          "Skill-up=certain \u00b7 free; You can make now=15x \u00b7 +63s 75c; Lowest listed=3s each; Prices: GoldCandle \u00b7 just now");
        // Both places agree: the Craft tab's profit per item times what one craft makes.
        expect(run(`for _, r in ipairs(NS.craftProfits()) do if r.key == 4404 then return r.cost .. "," .. r.value .. "," .. r.profit * 5 end end`)).toBe("200,285,425");
        // The powder loses money; an enchant makes nothing to sell, so its line stays empty.
        expect(run(`return rows()`)).toBe("+4s 25c|-62c|");
        run(`FORM.Init(FORM, 3918); NS.runTimers()`);
        expect(run(`return panelText()`)).toMatch(/^Loss per craft=-62c {2}-62%; Materials=1s; Sells for, after the 5% cut=38c; The materials alone sell for=95c; /);
        expect(run(`return #NS.debugLog`)).toBe("0");
      });

      it("never invents a number: a missing price, an old price, no auction price and an enchant say so", () => {
        setup();
        run(WINDOW);
        run(`ITEMS[4404][4] = 0; open()`);
        expect(run(`return panelText()`)).toBe("Profit unknown=no price: Silver Bar; Skill-up=certain; You can make now=15x; ");
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).toMatch(/^Profit unknown=no price for what it makes; Materials=10s; Break-even price=/);
        expect(run(`return rows()`)).toBe("||");
        // Only a merchant's price: a real number, and it says the house has none.
        run(`ITEMS[4404][4] = 25; NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).toMatch(/^Loss per craft=-8s 75c.*A merchant pays=1s 25c \(5 at 25c\).*No auction price for it yet$/);
        // A price from 20 days ago: marked in the panel and in the list.
        run(`NS.recordScan(4404, {{price=300,qty=40}}, NS.now() - 20 * 86400); NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).toMatch(/^Profit per craft=~\+4s 25c.*Old price: Silver Contact, 20 days ago$/);
        expect(run(`return panelText()`)).not.toMatch(/Lowest listed/);
        expect(run(`return rows()`)).toBe("~+4s 25c||");
        run(`NS.recordScan(2835, {{price=100,qty=50}}); FORM.Init(FORM, 7418); NS.runTimers()`);
        expect(run(`return panelText()`)).toMatch(/^Materials per craft=2s; /);
        expect(run(`return #NS.debugLog`)).toBe("0");
      });

      it("skill-ups follow the game's colour, and a varying yield counts the least it makes", () => {
        setup();
        run(WINDOW);
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=100,qty=40}}); MATS[3973][3] = 7; DIFFICULTY[3973] = 0; open()`);
        // 1,000 of silver less 475 back: 525 for a certain point.
        expect(run(`return panelText()`)).toContain("Skill-up=certain \u00b7 5s 25c a point");
        expect(run(`local s, p = NS.professionStats(); local out = {}; for _, l in ipairs(NS.professionTooltip(s.stats, s.recipe, s.can)) do out[#out + 1] = plain(l[1]) end; return table.concat(out, "; ")`))
          .toMatch(/Silver Bar x1: 10s \(buy\).*Makes 5 to 7: counted at 5\./);
        run(`DIFFICULTY[3973] = 3; NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).toContain("Skill-up=none now");
        run(`DIFFICULTY[3973] = nil; NS.RECIPES[4404] = nil; NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).not.toContain("Skill-up");
      });

      it("keeps to the free space, steps out of the window when there is none, and leaves long names alone", () => {
        setup();
        run(WINDOW);
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}}); open()`);
        // Between the Track Recipe box (top at 53) and the last reagent (bottom at 325).
        expect(run(`local up, room = NS.professionRoom(FORM); return up .. "," .. room`)).toBe("45,256");
        expect(run(`local _, p = NS.professionStats(); return tostring(p.on) .. "," .. p.at[1] .. "," .. p.at[5]`)).toBe("true,BOTTOMRIGHT,45");
        run(`SLOTS[2] = { IsVisible = function() return true end, GetBottom = function() return 140 end }; NS.refreshProfessionStats()`);
        expect(run(`local _, p = NS.professionStats(); return tostring(p.high <= select(2, NS.professionRoom(FORM))) .. "," .. p.at[1]`)).toBe("true,BOTTOMRIGHT");
        run(`SLOTS[2].GetBottom = function() return 80 end; NS.refreshProfessionStats()`);
        expect(run(`local _, p = NS.professionStats(); return p.at[1] .. "," .. p.at[3] .. "," .. tostring(p.at[2] == ProfessionsFrame)`)).toBe("TOPLEFT,BOTTOMLEFT,true");
        run(`LONG = row(3973, 220); FILL(LONG); SHORT = row(3973, 80); FILL(SHORT)`);
        expect(run(`return plain(LONG.fs.text) .. "|" .. plain(SHORT.fs.text)`)).toBe("|+4s 25c");
      });

      it("the panel's hover text follows when another recipe is selected under the mouse", () => {
        setup();
        run(WINDOW);
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}}); open()
          TIPS = 0; GameTooltip = setmetatable({ SetOwner = function() TIPS = TIPS + 1 end }, { __index = function() return function() end end })
          local s, p = NS.professionStats(); PANEL = p; first = s.recipe.key; NS.refreshProfessionStats()`);
        expect(run(`return TIPS`)).toBe("0");
        run(`PANEL.scripts.OnEnter(PANEL); NS.refreshProfessionStats()`);
        expect(run(`return TIPS`)).toBe("1");
        run(`local real = NS.windowRecipe; NS.windowRecipe = function(id) local r = NS.copy(real(id)); r.key = 2842; return r end; NS.refreshProfessionStats()`);
        expect(run(`return TIPS`)).toBe("2");
        run(`PANEL.scripts.OnLeave(PANEL); NS.windowRecipe = function() return nil end; NS.refreshProfessionStats()`);
        expect(run(`return TIPS`)).toBe("2");
      });

      it("outside the window it keeps to the screen: under or over it, as many lines as fit, or nothing", () => {
        setup();
        run(WINDOW);
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}})
          SLOTS[2] = { IsVisible = function() return true end, GetBottom = function() return 80 end }
          UIParent.GetEffectiveScale = function() return 1 end
          function window(top, bottom) ProfessionsFrame.GetTop = function() return top end; ProfessionsFrame.GetBottom = function() return bottom end end
          ProfessionsFrame.GetEffectiveScale = function() return 1 end
          function where() local s, p = NS.professionStats(); return s and (p.at[1] .. "," .. p.at[3] .. "," .. p.high) or "nothing" end
          window(964, 370); open()`);
        // 1080 high: plenty of room under the window, so all six lines show.
        expect(run(`return where()`)).toBe("TOPLEFT,BOTTOMLEFT,121");
        // Low on the screen: over it, cut to what fits (76 less the title and the source line is two lines).
        run(`window(1000, 40); NS.refreshProfessionStats()`);
        expect(run(`return where()`)).toBe("BOTTOMLEFT,TOPLEFT,65");
        run(`window(1060, 10); NS.refreshProfessionStats()`);
        expect(run(`return where()`)).toBe("nothing");
      });

      it("new prices reach the recipe list while the window is open, and a bound item says it cannot be auctioned", () => {
        setup();
        run(WINDOW);
        run(`TICKS = {}; local create = CreateFrame
          function CreateFrame(...) local f = create(...); TICKS[#TICKS + 1] = f; return f end
          function tick() for _, f in ipairs(TICKS) do if f.scripts.OnUpdate then f.scripts.OnUpdate(f, 1.1) end end end
          NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}}); open()`);
        expect(run(`return rows()`)).toBe("+4s 25c||");
        run(`NS.recordScan(4404, {{price=400,qty=40}}); tick()`);
        expect(run(`return rows()`)).toBe("+9s||");
        // Silver Contact as a bind-on-pickup item: a merchant's price, no auction advice.
        run(`GoldCandleDB.houses = nil; local get = C_Item.GetItemInfo
          C_Item.GetItemInfo = function(id) if id ~= 4404 then return get(id) end
            local i = ITEMS[id]; return i[1], "link", i[2], 1, 1, "Trade Goods", "Parts", i[3], "", 1, i[4], 7, 0, 1 end
          NS.house().prices[4404] = nil; NS.recordScan(2842, {{price=100,qty=50}}); NS.refreshProfessionStats()`);
        expect(run(`return panelText()`)).toMatch(/A merchant pays=1s 25c.*Binds to you: it cannot be auctioned$/);
        expect(run(`return panelText()`)).not.toMatch(/Break-even/);
        expect(run(`return #NS.debugLog`)).toBe("0");
      });

      it("hides in combat, on someone else's recipes and with its switches off", () => {
        setup();
        run(WINDOW);
        run(`NS.recordScan(2842, {{price=1000,qty=50}}); NS.recordScan(4404, {{price=300,qty=40}}); open()`);
        const visible = `local s, p = NS.professionStats(); return tostring(s ~= nil) .. "," .. tostring(p.on)`;
        expect(run(visible)).toBe("true,true");
        run(`InCombatLockdown = function() return true end; fire_event("PLAYER_REGEN_DISABLED")`);
        expect(run(visible)).toBe("false,false");
        run(`InCombatLockdown = function() return false end; fire_event("PLAYER_REGEN_ENABLED")`);
        expect(run(visible)).toBe("true,true");
        run(`LINKED = true; NS.refreshProfessionStats()`);
        expect(run(visible)).toBe("false,false");
        run(`LINKED = false; NS.toggleSwitch("craftStats", true)`);
        expect(run(visible)).toBe("false,false");
        expect(run(`return rows()`)).toMatch(/^\+4s 25c/);
        run(`NS.toggleSwitch("craftList", true)`);
        expect(run(`return rows()`)).toBe("||");
        // Without the window (Blizzard loads it on demand) nothing happens.
        run(`ProfessionsFrame = nil; NS.refreshProfessionStats()`);
        expect(run(`return #NS.debugLog`)).toBe("0");
      });
    });

    it("the queue pane starts past the profession tabs on the window's right edge", () => {
      setup();
      run(PROFESSION);
      run(`local function tab(shown, w) return { IsShown = function() return shown end, GetWidth = function() return w end } end
        ProfessionsFrame = CreateFrame("Frame")
        ProfessionsFrame.IsShown = function() return true end
        ProfessionsFrame.ProfessionsOverviewTab = tab(true, 44)
        ProfessionsFrame.rightProfessionTabs = { tab(true, 46), tab(false, 90) }
        TradeSkillFrame = nil
        local create = CreateFrame
        function CreateFrame(...) local f = create(...); f.SetPoint = function(self, ...) self.at = { ... } end; return f end
        NS.refreshCraftPane()`);
      expect(run(`local p = NS.craftPane(); return p.at[1] .. "," .. tostring(p.at[2] == ProfessionsFrame) .. "," .. p.at[4]`)).toBe("TOPLEFT,true,48");
    });

    it("level route takes trainer and merchant recipes the profession window lists as not known yet", () => {
      setup();
      run(String.raw`
        ITEMS[2865] = { "Rough Bronze Leggings", 2, 1, 600 }; ITEMS[2871] = { "Heavy Sharpening Stone", 1, 20, 10 }
        ITEMS[2841] = { "Bronze Bar", 1, 20, 100 }; ITEMS[2838] = { "Heavy Stone", 1, 20, 5 }
        NS.recordScan(2841, {{price=250,qty=100}}); NS.recordScan(2838, {{price=20,qty=100}})
        C_TradeSkillUI = {
          GetAllRecipeIDs = function() return { 2668, 2674, 9998 } end,
          GetBaseProfessionInfo = function() return { professionName = "Blacksmithing", skillLevel = 100, maxSkillLevel = 150 } end,
          GetRecipeInfo = function(id)
            if id == 2668 then return { learned = true, name = "Rough Bronze Leggings" } end
            if id == 2674 then return { learned = false, name = "Heavy Sharpening Stone" } end
            if id == 9998 then return { learned = false, name = "Something" } end
          end,
          GetRecipeSchematic = function(id)
            if id == 2668 then return { outputItemID = 2865, quantityMin = 1, reagentSlotSchematics = { { reagentType = 1, quantityRequired = 6, reagents = { { itemID = 2841 } } } } } end
            if id == 2674 then return { outputItemID = 2871, quantityMin = 1, reagentSlotSchematics = { { reagentType = 1, quantityRequired = 1, reagents = { { itemID = 2838 } } } } } end
            return { reagentSlotSchematics = {} }
          end,
          GetRecipeSourceText = function(id)
            if id == 2674 then return "|cFFFFD200Trainer|r|n|cFFFFD200Cost: |r50|TInterface/MoneyFrame/UI-SilverIcon:0:0:2:0|t" end
            return "|cFFFFD200Drop: |rSomewhere"
          end,
        }
        fire_event("TRADE_SKILL_SHOW"); NS.runTimers()`);
      expect(run(`local s = GoldCandleDB.craft.sources[2871].trainer; return s.price .. "," .. tostring(s.window)`)).toBe("5000,true");
      // From 100 the stones (yellow 100) are far cheaper per point than leggings: learn them at the trainer.
      expect(run(`local segs = NS.levelRoute("Blacksmithing"); return segs[1].key .. ":" .. (segs[1].buy and segs[1].buy.how or "known")`)).toBe("2871:trainer");
      expect(run(`return NS.sourceText(NS.recipeSource(2871)):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")`)).toMatch(/^Trainer: 50s/);
      run(`NS.queueRoute("Blacksmithing")`);
      expect(run(`return tostring(#GoldCandleDB.craft.queue >= 1)`)).toBe("true");
    });

    it("queues what sells and finds the cheapest skill points", () => {
      setup();
      run(PROFESSION);
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(2321, {{price=60,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}})`);
      expect(run(`return NS.queueProfitable()`)).toBe("2");
      // Rank 140: slippers (yellow 135, grey 160) are yellow, a bolt (110-120) gives nothing.
      expect(run(`local plan = NS.levelPlan("Tailoring"); return #plan .. "," .. plan[1].key .. "," .. plan[1].color`)).toBe("1,4321,yellow");
      expect(run(`return string.format("%.2f", NS.levelPlan("Tailoring")[1].chance)`)).toBe("0.80");
      expect(run(`local _, learn = NS.levelPlan("Tailoring"); return tostring(#learn > 0)`)).toBe("true");
    });

    it("level route: learns recipe sources from merchants, trainers and the house, and buys recipes where it pays", () => {
      setup();
      run(PROFESSION);
      run(`ITEMS[30001] = { "Pattern: Enchanter's Cowl", 2, 1, 100 }
        ITEMS[30002] = { "Pattern: Small Silk Pack", 2, 1, 75 }
        NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(4337, {{price=200,qty=20}}); NS.recordScan(4234, {{price=100,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}})
        GoldCandleDB.craft.merchant[2321] = 50
        -- A recipe merchant (limited stock) and a pattern on the house.
        function GetMerchantNumItems() return 1 end
        function GetMerchantItemLink() return "|Hitem:30002::::|h[Pattern: Small Silk Pack]|h" end
        function GetMerchantItemInfo() return "Pattern: Small Silk Pack", "tex", 300, 1, 2 end
        MOCK_UNITS = { npc = { name = "Mae Silk" } }
        function GetZoneText() return "Ashenvale" end
        fire_event("MERCHANT_SHOW")
        NS.recordScan(30001, {{price=500,qty=1}})
        C_TooltipInfo = { GetItemByID = function(id) if id == 30001 then return { lines = { { leftText = "Pattern: Enchanter's Cowl" }, { leftText = "Requires Tailoring (135)" } } } end end }`);
      expect(run(`return NS.recipeItemKey(30002) .. "," .. NS.recipeItemKey(30001) .. "," .. tostring(NS.recipeItemKey(4306))`)).toBe("4245,4322,nil");
      expect(run(`local v = GoldCandleDB.craft.sources[4245].vendor; return v.price .. "," .. tostring(v.limited) .. "," .. v.npc .. "," .. v.zone`)).toBe("300,true,Mae Silk,Ashenvale");
      expect(run(`local s = NS.recipeSource(4322); return s.how .. "," .. s.price .. "," .. s.req .. "," .. tostring(s.guess)`)).toBe("auction,500,135,nil");
      expect(run(`local s = NS.recipeSource(4245); return s.how .. "," .. s.req .. "," .. tostring(s.guess)`)).toBe("vendor,130,true");
      // Rank 140 to 150: slippers while they are cheap per point, then the merchant's Small Silk Pack.
      expect(run(`local segs, t = NS.levelRoute("Tailoring"); local out = {}
        for _, s in ipairs(segs) do out[#out + 1] = s.key .. ":" .. s.from .. "-" .. s.to .. (s.buy and (":" .. s.buy.how) or "") end
        return table.concat(out, " ") .. " | " .. t.points .. "," .. t.recipes`)).toBe("4321:140-143 4245:143-150:vendor | 10,300");
      expect(run(`return (NS.sourceText(NS.recipeSource(4245)):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""))`)).toBe("Sold by Mae Silk, Ashenvale: 3s (limited stock)  about 130 skill");
      // A trainer: its recipes, cost and the rank each needs.
      run(`function GetNumTrainerServices() return 2 end
        function GetTrainerServiceInfo(i) if i == 1 then return "Tailoring", nil, "header" end return "Spidersilk Boots", "", "available" end
        function GetTrainerServiceItemLink(i) if i == 2 then return "|Hitem:4320::::|h[Spidersilk Boots]|h" end end
        function GetTrainerServiceCost() return 1000 end
        function GetTrainerServiceSkillReq() return "Tailoring", 125, true end`);
      expect(run(`return NS.readTrainer()`)).toBe("1");
      expect(run(`local s = GoldCandleDB.craft.sources[4320]; return s.trainer.price .. "," .. s.req`)).toBe("1000,125");
      run(`NS.toggleWindow(); NS.setCraftView("level"); NS.selectView("craft")`);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    describe("Level up choices (GL3)", () => {
      // Tailoring 140 to 150: slippers known, Small Silk Pack from a merchant (3s), Enchanter's Cowl on the house (5s).
      const LEVEL = `ITEMS[30001] = { "Pattern: Enchanter's Cowl", 2, 1, 100 }
        ITEMS[30002] = { "Pattern: Small Silk Pack", 2, 1, 75 }
        NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(4337, {{price=200,qty=20}}); NS.recordScan(4234, {{price=100,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}})
        GoldCandleDB.craft.merchant[2321] = 50
        GoldCandleDB.craft.sources = { [4245] = { vendor = { price = 300, npc = "Mae Silk", item = 30002 }, req = 130 }, [4322] = { req = 135 } }
        GoldCandleDB.craft.recipeItems = { [30001] = 4322, [30002] = 4245 }
        NS.recordScan(30001, {{price=500,qty=1}})
        function route() local segs, t = NS.levelRoute("Tailoring"); local out = {}
          for _, s in ipairs(segs) do out[#out + 1] = s.key .. ":" .. s.from .. "-" .. s.to .. (s.buy and (":" .. s.buy.how) or "") .. (s.swapped and "*" or "") end
          return table.concat(out, " "), t, segs end`;
      const route = () => run(`return (route())`);

      it("buys recipes from a merchant, the auction house, or whichever is cheaper", () => {
        setup();
        run(PROFESSION);
        run(LEVEL);
        expect(route()).toBe("4321:140-143 4245:143-150:vendor");
        expect(run(`return NS.cycleRecipeFrom()`)).toBe("vendor");
        expect(route()).toBe("4321:140-143 4245:143-150:vendor");
        expect(run(`return NS.cycleRecipeFrom()`)).toBe("auction");
        expect(route()).not.toMatch(/4245/);
        expect(route()).toMatch(/4322:\d+-\d+:auction/);
        // A trainer's recipe counts whatever the choice.
        run(`GoldCandleDB.craft.sources[4245].trainer = { price = 10 }`);
        expect(route()).toMatch(/4245:\d+-\d+:trainer/);
        expect(run(`return NS.cycleRecipeFrom()`)).toBe("cheapest");
      });

      it("offers the next two crafts of a step with what the route costs more, and swaps one in and back", () => {
        setup();
        run(PROFESSION);
        run(LEVEL);
        run(`text, before, segs = route(); backs = NS.levelBackups("Tailoring", segs[2])`);
        expect(run(`local out = {}; for _, b in ipairs(backs) do out[#out + 1] = b.key end; table.sort(out); return table.concat(out, " ")`)).toBe("4321 4322");
        // A backup that is also the craft of the step before counts its crafts for this step only.
        expect(run(`local n = 0; for at = 143, 149 do local c = NS.skillChance(NS.recipe(4321), at); n = n + (c > 0 and 1 / c or 0) end
          for _, b in ipairs(backs) do if b.key == 4321 then return tostring(b.crafts == math.ceil(n - 0.01)) .. "," .. tostring(b.to <= segs[2].to) end end`)).toBe("true,true");
        expect(run(`for _, b in ipairs(backs) do if b.key == 4322 then NS.swapCraft("Tailoring", segs[2], 4322); extra = b.extra end end; return (route())`)).toBe("4321:140-143 4322:143-150:auction*");
        // The figure shown is the real difference of the whole route, and the rest is worked out again.
        expect(run(`local _, after = route(); return tostring(after.materials + after.recipes - before.materials - before.recipes == extra) .. "," .. tostring(extra > 0) .. "," .. after.points`)).toBe("true,true,10");
        // Kept while the skill is inside the step, forgotten after it.
        run(`NS.char().prof.Tailoring.rank = 145`);
        expect(route()).toBe("4322:145-150:auction*");
        run(`NS.char().prof.Tailoring.rank = 140; local _, _, now = route(); NS.swapCraft("Tailoring", now[2], nil)`);
        expect(route()).toBe("4321:140-143 4245:143-150:vendor");
        run(`NS.swapCraft("Tailoring", { from = 143, to = 145 }, 4322); NS.char().prof.Tailoring.rank = 145`);
        expect(route()).toBe("4245:145-150:vendor");
        expect(run(`return #NS.char().levelSwaps.Tailoring`)).toBe("0");
      });

      it("never offers a craft with an unpriced material", () => {
        setup();
        run(PROFESSION);
        run(LEVEL);
        run(`GoldCandleDB.realms[NS.houseKey()].prices[4337] = nil; NS.pricesChanged(); local _, _, segs = route()
          for _, seg in ipairs(segs) do for _, b in ipairs(NS.levelBackups("Tailoring", seg)) do
            for _, m in ipairs(NS.recipe(b.key).mats) do if not NS.unitCost(m[1]) then BAD = true end end end end`);
        expect(run(`return tostring(BAD)`)).toBe("nil");
      });

      it("puts a recipe from the auction house on the shopping list until this character knows it", () => {
        setup();
        run(PROFESSION);
        run(LEVEL);
        run(`GoldCandleDB.settings.recipeFrom = "auction"; NS.queueRoute("Tailoring")`);
        const recipe = `for _, r in ipairs(NS.shoppingList()) do if r.id == 30001 then return r.need .. "," .. r.buy .. "," .. r.cost .. "," .. NS.shoppingScanList()[30001].max end end return "none"`;
        expect(run(recipe)).toBe("1,1,500,550");
        run(`NS.boughtToMail(30001, 1)`);
        expect(run(`for _, r in ipairs(NS.shoppingList()) do if r.id == 30001 then return tostring(r.buy) end end`)).toBe("0");
        run(`NS.char().prof.Tailoring.known[4322] = true`);
        expect(run(recipe)).toBe("none");
      });

      it("the page opens a picked step's two backups, and a click on one swaps it in", () => {
        setup();
        run(PROFESSION);
        run(LEVEL);
        run(`NS.toggleWindow(); NS.setCraftView("level"); NS.selectView("craft")
          function names() local out = {}; for _, d in ipairs(NS.listRows()) do out[#out + 1] = ((d.name .. (d.selected and "<" or "")):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end; return table.concat(out, " / ") end`);
        expect(run(`return names()`)).toMatch(/^Recipes from a merchant or the auction house, whichever is cheaper \/ Spider Silk Slippers \/ [^/]+buy recipe$/);
        run(`NS.listRows()[3].onClick()`);
        expect(run(`return #NS.listRows() .. "," .. tostring(NS.listRows()[3].selected)`)).toBe("5,true");
        expect(run(`return names()`)).toMatch(/\/ or /);
        run(`NS.listRows()[4].onClick()`);
        expect(run(`return names()`)).toMatch(/your choice/);
        // The swapped step stays picked, so Queue this step queues it.
        expect(run(`return tostring(NS.queuePicked() ~= nil) .. "," .. #GoldCandleDB.craft.queue`)).toMatch(/^true,[1-9]/);
        run(`for _, d in ipairs(NS.listRows()) do if d.onRightClick then d.onRightClick(); break end end`);
        expect(run(`return names()`)).not.toMatch(/your choice/);
        run(`NS.listRows()[1].onClick()`);
        expect(run(`return names()`)).toMatch(/^Recipes from merchants only/);
        expect(run(`return #NS.debugLog`)).toBe("0");
      });
    });

    it("disenchant: values gear by the classic table, in bags and on the house, and builds the macro", () => {
      setup();
      run(`ITEMS[4321] = { "Spider Silk Slippers", 2, 1, 500 }
        local get = C_Item.GetItemInfo
        C_Item.GetItemInfo = function(id)
          local r = { get(id) }
          if id == 4321 then r[4] = 22; r[12] = 4 end
          if id == 15012 then r[3] = 3; r[4] = 27; r[12] = 4 end
          return unpack(r, 1, 12)
        end
        NS.recordScan(10940, {{price=200,qty=50}}); NS.recordScan(10998, {{price=1000,qty=10}}); NS.recordScan(10978, {{price=2000,qty=5}}); NS.recordScan(11084, {{price=3000,qty=5}})`);
      // Armor 22: Strange Dust x5 (75%), Lesser Astral x1.5 (20%), Small Glimmering Shard (5%): 750 + 300 + 100 = 1150, less 5%.
      expect(run(`return NS.disenchantValue(4321)`)).toBe("1093");
      expect(run(`return NS.disenchantSkill(4321)`)).toBe("25");
      expect(run(`return NS.disenchantResults(15012)[1][1]`)).toBe("11084");
      expect(run(`return tostring(NS.disenchantResults(2589))`)).toBe("nil");
      run(`BAGS[0][1] = { 4321, 1, true }`);
      expect(run(`local b = NS.disenchantBags()[1]; return b.id .. "," .. b.gain`)).toBe("4321,593");
      expect(run(`local macro = NS.disenchantMacro(); return macro`)).toBe("/cast Disenchant\n/use 0 1");
      run(`NS.recordScan(4321, {{price=600,qty=1}})`);
      expect(run(`local d = NS.disenchantDeals()[1]; return d.id .. "," .. d.profit`)).toBe("4321,493");
      expect(run(`return NS.disenchantScanList()[4321].max`)).toBe("929");
    });

    it("draws every Craft view and runs the shopping scan at the house", () => {
      setup();
      run(PROFESSION);
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(2321, {{price=60,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}}); NS.queueCraft(4321, 1)
        NS.toggleWindow()
        for _, v in ipairs({ "profit", "queue", "shopping", "level", "disenchant" }) do NS.setCraftView(v); NS.selectView("craft") end
        NS.cycleCraftProf()
        LISTINGS[4306] = { { 90, 50, 77 } }
        fire_event("AUCTION_HOUSE_SHOW"); NS.startShop(NS.shoppingScanList()); serve()`);
      expect(run(`local r = rows()[1]; return r.kind .. "," .. r.id .. "," .. r.qty .. "," .. r.state`)).toBe("shop,4306,12,todo");
      run(`NS.selectView("shop"); NS.redraw()`);
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("a click on a recipe only picks it; the Queue buttons queue it (18 December in-game check)", () => {
      setup();
      run(PROFESSION);
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(2321, {{price=60,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}})
        NS.toggleWindow(); NS.setCraftView("profit"); NS.selectView("craft")`);
      const queue = `local out = {}; for _, e in ipairs(GoldCandleDB.craft.queue) do out[#out + 1] = e.key .. "x" .. e.n end; return table.concat(out, " ")`;
      // Clicking every row of Profit and of Level up queues nothing.
      run(`for _, v in ipairs({ "profit", "level" }) do
          NS.setCraftView(v); NS.selectView("craft")
          for _, d in ipairs(NS.listRows()) do if d.onClick then d.onClick(d) end end
        end`);
      expect(run(queue)).toBe("");
      // The clicked row is the picked one; Queue 1 and Queue 5 queue it (and the bolts it needs).
      run(`NS.setCraftView("profit"); NS.selectView("craft")
        for _, d in ipairs(NS.listRows()) do if d.id == 4321 then d.onClick(d) end end`);
      expect(run(`for _, d in ipairs(NS.listRows()) do if d.id == 4321 then return tostring(d.selected) end end`)).toBe("true");
      expect(run(`return tostring(NS.queuePicked(1))`)).toBe("1");
      expect(run(queue)).toBe("4321x1 4305x3");
      run(`NS.queuePicked(5)`);
      expect(run(`for _, e in ipairs(GoldCandleDB.craft.queue) do if e.key == 4321 then return tostring(e.n) end end`)).toBe("6");
      expect(s.chat().some((l) => l.includes("Queued 5 Spider Silk Slippers."))).toBe(true);
      // A pick in another view does not carry over: Queue asks for a recipe first.
      run(`NS.setCraftView("level"); NS.selectView("craft")`);
      expect(run(`return tostring(NS.queuePicked())`)).toBe("nil");
      expect(s.chat().some((l) => l.includes("Click a recipe first"))).toBe(true);
      // A Level up step queues its crafts.
      run(`NS.pickCraft(4305, 4, 140); NS.queuePicked()`);
      expect(run(`for _, e in ipairs(GoldCandleDB.craft.queue) do if e.key == 4305 then return tostring(e.n) end end`)).toBe("22");
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("Level up opens on the profession whose window is open", () => {
      setup();
      run(`local me = GoldCandleDB.chars[NS.charKey()] or {}
        GoldCandleDB.chars[NS.charKey()] = me
        me.prof = { Cooking = { rank = 50, known = {} } }`);
      run(PROFESSION);
      run(`NS.toggleWindow(); NS.setCraftView("level"); NS.selectView("craft")`);
      // Cooking comes first by name; the open window is Tailoring.
      expect(run(`return NS.craftProfession()`)).toBe("Tailoring");
      // The button still switches, and a redraw keeps the player's choice.
      run(`NS.cycleCraftProf(); NS.redraw()`);
      expect(run(`return NS.craftProfession()`)).toBe("Cooking");
      // Closing the window and opening Enchanting follows Enchanting.
      run(`fire_event("TRADE_SKILL_CLOSE")`);
      expect(run(`return tostring(NS.professionIndex)`)).toBe("nil");
      run(`TS.line = { "Enchanting", 90, 150 }; fire_event("TRADE_SKILL_SHOW"); NS.runTimers(); NS.redraw()`);
      expect(run(`return NS.craftProfession()`)).toBe("Enchanting");
      // The old Enchanting window's close event leaves the trade skill window alone.
      run(`fire_event("CRAFT_CLOSE")`);
      expect(run(`return NS.professionIndex and NS.professionIndex.prof or "nil"`)).toBe("Enchanting");
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("moves GoldCandle off the profession window and its pane, and back when it closes", () => {
      setup();
      // Pure placement: right of the profession window when it fits, else left of it, nil without overlap.
      expect(run(`local x, y = NS.spotBeside({ l = 300, r = 900, t = 800, b = 260 }, { l = 0, r = 616, t = 900, b = 400 }, 1920); return x .. "," .. y`)).toBe("620,900");
      expect(run(`local x = NS.spotBeside({ l = 1000, r = 1600, t = 800, b = 260 }, { l = 1100, r = 1700, t = 900, b = 400 }, 1920); return tostring(x)`)).toBe("496");
      expect(run(`return tostring(NS.spotBeside({ l = 700, r = 1300, t = 800, b = 260 }, { l = 0, r = 616, t = 900, b = 400 }, 1920))`)).toBe("nil");
      // In the window: the profession window (0..384) and the queue pane (386..616) open over GoldCandle.
      run(`UIParent.GetEffectiveScale = function() return 1 end
        local function rect(f, l, r, t, b)
          f.IsShown = function() return true end
          f.GetLeft = function() return l end; f.GetRight = function() return r end
          f.GetTop = function() return t end; f.GetBottom = function() return b end
          f.GetEffectiveScale = function() return 1 end; f.GetScale = function() return 1 end
        end
        NS.toggleWindow()
        local w = NS.mainWindow()
        rect(w, 300, 900, 800, 260)
        w.ClearAllPoints = function() POINTS = nil end
        w.SetPoint = function(_, ...) POINTS = { ... } end
        TradeSkillFrame = CreateFrame("Frame"); rect(TradeSkillFrame, 0, 384, 900, 400)`);
      run(PROFESSION);
      run(`rect = nil; local p = NS.craftPane(); p.IsShown = function() return true end
        p.GetLeft = function() return 386 end; p.GetRight = function() return 616 end
        p.GetTop = function() return 888 end; p.GetBottom = function() return 620 end
        p.GetEffectiveScale = function() return 1 end
        fire_event("TRADE_SKILL_SHOW"); NS.runTimers()`);
      expect(run(`return POINTS[1] .. "," .. POINTS[3] .. "," .. math.floor(POINTS[4]) .. "," .. math.floor(POINTS[5])`)).toBe("TOPLEFT,BOTTOMLEFT,620,900");
      // An update while the window stays open does not move it again (the player may have dragged it back).
      run(`POINTS = nil; fire_event("TRADE_SKILL_UPDATE"); NS.runTimers()`);
      expect(run(`return tostring(POINTS)`)).toBe("nil");
      // Closing the profession window puts GoldCandle back where it is remembered.
      run(`fire_event("TRADE_SKILL_CLOSE")`);
      expect(run(`return POINTS[1]`)).toBe("CENTER");
      expect(run(`return #NS.debugLog`)).toBe("0");
    });

    it("the shopping list says which queued crafts need each material", () => {
      setup();
      run(PROFESSION);
      run(`NS.recordScan(4306, {{price=100,qty=100}}); NS.recordScan(4305, {{price=600,qty=50}}); NS.recordScan(3182, {{price=300,qty=20}})
        NS.recordScan(2321, {{price=60,qty=20}}); NS.recordScan(4321, {{price=4000,qty=1}}); NS.queueCraft(4321, 2)`);
      expect(run(`for _, r in ipairs(NS.shoppingList()) do if r.id == 2321 then local u = r.usedBy[1]; return #r.usedBy .. ":" .. u.key .. "x" .. u.n end end`)).toBe("1:4321x2");
      run(`NS.toggleWindow(); NS.setCraftView("shopping"); NS.selectView("craft")`);
      expect(run(`for _, d in ipairs(NS.listRows()) do if d.id == 2321 then return d.hint end end`)).toMatch(/For your queued crafts: 2 Spider Silk Slippers\./);
      // Right-click in Queue takes a craft (and its materials) off.
      run(`NS.setCraftView("queue"); NS.selectView("craft")
        for _, d in ipairs(NS.listRows()) do if d.id == 4321 then d.onRightClick(d) end end`);
      expect(run(`for _, r in ipairs(NS.shoppingList()) do if r.id == 2321 then return "still" end end return "gone"`)).toBe("gone");
    });

    it("ships the recipe data the CSV files give", () => {
      expect(execFileSync("node", ["scripts/build-goldcandle-recipes.mjs", "--check"], { encoding: "utf8" })).toMatch(/is current \(\d+ recipes\)/);
    });
  });

  describe("Merchant's Favor", () => {
    const PRICES = String.raw`
      ITEMS[248708] = { "Waylaid Crate: Expert Fabrics", 2, 1, 0 }
      ITEMS[248703] = { "Waylaid Crate: Apprentice Ingots", 2, 1, 0 }
      ITEMS[4339] = { "Bolt of Mageweave", 1, 20, 100 }
      ITEMS[4236] = { "Cured Heavy Hide", 1, 20, 100 }
      ITEMS[2841] = { "Bronze Bar", 1, 20, 100 }
      NS.recordScan(248708, {{price=30000,qty=5}}); NS.recordScan(248703, {{price=40000,qty=5}})
      NS.recordScan(4339, {{price=2000,qty=50}}); NS.recordScan(4236, {{price=9000,qty=50}}); NS.recordScan(2841, {{price=3000,qty=50}})`;
    const GAME = String.raw`
      C_CurrencyInfo = { GetCurrencyInfo = function(id) if id == 3402 then return { name = "Merchant's Favor", quantity = 230 } end end }
      GetNumFactions = function() return 2 end
      GetFactionInfo = function(i)
        if i == 1 then return "Other", "", 4, 0, 3000, 0, false, false, true end
        return "Durotar Supply and Logistics", "", 5, 9000, 21000, 12500, false, false, false, false, false, false, false, 2702
      end`;

    it("knows the 30 Waylaid Crates, their Favor and what fills them", () => {
      setup();
      expect(run(`local n = 0; for _ in pairs(NS.FAVOR_CRATES) do n = n + 1 end; return n`)).toBe("30");
      // Raw / crafted: Apprentice 5 / 10, Journeyman 10 / 20, Expert 15 / 30, Artisan 20 / 40 (not confirmed yet).
      expect(run(`local out = {}; for _, id in ipairs({248682, 248702, 248686, 248706, 248690, 248709, 248695, 248712}) do local c = NS.crateInfo(id); out[#out + 1] = c.favor .. (c.confirmed and "" or "~") end; return table.concat(out, ",")`)).toBe("5,10,10,20,15,30,20~,40~");
      expect(run(`local c = NS.crateInfo(248709); return c.rankName .. " " .. c.level .. " " .. c.kind`)).toBe("Expert 20 crafted");
      expect(run(`local c = NS.FAVOR_CRATES[248703]; return c[4][1] .. "x" .. c[4][2] .. "," .. c[5][1] .. "x" .. c[5][2] .. "," .. c[6][1] .. "x" .. c[6][2]`)).toBe("2840x20,3576x20,2841x10");
      expect(run(`return tostring(NS.isCrate(2589))`)).toBe("false");
    });

    it("ranks crates by gold per Favor: crate price plus the cheapest bundle", () => {
      setup();
      run(PRICES);
      // Expert Fabrics: 8 Bolt of Mageweave (16,000) beats 2 Cured Heavy Hide (18,000); plus the crate (30,000) = 46,000 for 30 Favor.
      expect(run(`local r = NS.favorCrates()[1]; return r.id .. " " .. r.best.id .. " " .. r.fill .. " " .. r.total .. " " .. r.perFavor`)).toBe("248708 4339 16000 46000 1533");
      // Apprentice Ingots: 10 Bronze Bar (30,000) + crate (40,000) = 70,000 for 10 Favor.
      expect(run(`local r = NS.favorCrates()[2]; return r.id .. " " .. r.perFavor`)).toBe("248703 7000");
      expect(run(`return tostring(NS.favorCrates()[3].perFavor)`)).toBe("nil");
      expect(run(`return NS.cheapestFavor().id`)).toBe("248708");
      // A crate already in the bags costs only its fill.
      run(`BAGS[0][1] = { 248708, 2, false }`);
      expect(run(`for _, r in ipairs(NS.favorCrates()) do if r.id == 248708 then return r.held .. " " .. r.fillPerFavor end end`)).toBe("2 533");
      // Favor still missing for the Pack Kodo, in crates and gold at the cheapest crate.
      expect(run(`local need, crates, gold = NS.favorToGo(6000, 230, NS.cheapestFavor()); return need .. " " .. crates .. " " .. gold`)).toBe("5770 193 8878000");
      expect(run(`local need, crates = NS.favorToGo(200, 230, NS.cheapestFavor()); return need .. " " .. tostring(crates)`)).toBe("0 nil");
    });

    it("plans the fastest way up: camp quests, then writs, then receipts", () => {
      setup();
      // From nothing to Honored: the three one-time camp quests are exactly 9,000.
      expect(run(`local s, t = NS.favorRepPlan(0, 9000, { level = 60 }); return #s .. " " .. t.rep .. " " .. t.earnFavor .. " " .. s[1].name .. "," .. s[3].name`)).toBe("3 9000 105 Shipping Label,Special Deliveries");
      // Honored to Exalted with the quests done: Artisan, Expert, then Journeyman writs, no receipt needed.
      expect(run(`local s = NS.favorRepPlan(12500, 42000, { shipping = true, level = 60 }); local out = {}
        for _, st in ipairs(s) do out[#out + 1] = st.kind .. ":" .. st.count .. (st.ifNotDone and "?" or "") end; return table.concat(out, ",")`)).toBe("quest:1?,quest:1?,writ:45,writ:60,writ:15");
      // At level 15 only Journeyman writs: receipts (15 Favor + an empty crate each) fill the rest.
      expect(run(`local s, t = NS.favorRepPlan(12500, 42000, { shipping = true, level = 15, favorPrice = 100, crate = 500 }); local r = s[#s]
        return r.kind .. " " .. r.count .. " " .. r.favor .. " " .. r.gold .. " " .. t.rep`)).toBe("receipt 433 6495 866000 29525");
      // Diplomat rank 5: 55 per receipt.
      expect(run(`local s = NS.favorRepPlan(41000, 42000, { shipping = true, level = 1, bonus = 0.1 }); return s[#s].count`)).toBe("19");
      expect(run(`local n, favor, gold = NS.receiptsFor(1000, 100, 500); return n .. " " .. favor .. " " .. gold`)).toBe("20 300 40000");
      expect(run(`return #NS.favorRepPlan(42000, 42000, {})`)).toBe("0");
      expect(run(`local r = NS.rankOf(12500); local nr = select(2, NS.rankOf(12500)); return r.key .. " " .. nr.at`)).toBe("honored 21000");
    });

    it("reads Merchant's Favor and the merchant reputation from the game", () => {
      setup();
      run(GAME);
      expect(run(`return NS.readFavor()`)).toBe("230");
      expect(run(`local f = NS.readMerchantFaction(); return f.name .. " " .. f.value`)).toBe("Durotar Supply and Logistics 12500");
      expect(run(`return GoldCandleDB.settings.favorFaction`)).toBe("2702");
      // Older clients: the currency list, matched by the link's id.
      run(`C_CurrencyInfo = nil
        GetCurrencyListSize = function() return 2 end
        GetCurrencyListInfo = function(i) if i == 1 then return "Honor", false, false, false, false, 5 end return "Faveur du marchand", false, false, false, false, 77 end
        GetCurrencyListLink = function(i) return i == 2 and "|cffffffff|Hcurrency:3402:0|h[Faveur du marchand]|h|r" or "|Hcurrency:1901:0|h" end`);
      expect(run(`return NS.readFavor()`)).toBe("77");
      // Shipping Label done or not, by the faction's quest id.
      run(`C_QuestLog = { IsQuestFlaggedCompleted = function(q) return q == 98248 end }`);
      expect(run(`return tostring(NS.shippingLabelDone())`)).toBe("true");
      run(`FACTION = "Alliance"`);
      expect(run(`return tostring(NS.shippingLabelDone())`)).toBe("false");
    });

    it("shows the Favor page in the Craft tab, in English and French", () => {
      setup();
      run(PRICES);
      run(GAME);
      run(`BAGS[0][1] = { 248708, 2, false }`);
      run(`SlashCmdList.GOLDCANDLE("favor")`);
      const names = () => run(`local out = {}; for _, d in ipairs(NS.listRows()) do out[#out + 1] = d.name end; return table.concat(out, "\\n")`).replace(/\|c[0-9a-fA-F]{8}|\|r/g, "");
      const page = names();
      expect(page).toContain("Durotar Supply and Logistics: Honored (12,500 of 21,000)");
      expect(page).toContain("Fastest way to Exalted: 29,500 reputation to go");
      expect(page).toContain("Artisan Craftsman's Writs");
      expect(page).toContain("Crates in your bags");
      expect(page).toContain("Reins of the Pack Kodo");
      expect(run(`for _, d in ipairs(NS.listRows()) do if d.id == 248708 then return d.c end end`).replace(/\|c[0-9a-fA-F]{8}|\|r/g, "")).toBe("5s 33c");
      expect(run(`for _, d in ipairs(NS.listRows()) do if d.id == 248708 and d.hint:find("cheapest") then return d.hint end end`)).toContain("8 Bolt of Mageweave");
      run(`GetLocale = function() return "frFR" end; NS.redraw()`);
      expect(names()).toContain("Le plus rapide jusqu'\u00e0 Exalt\u00e9 : encore 29,500 de r\u00e9putation");
    });
  });

  it("speaks French on a French client", () => {
    setup();
    run(`GetLocale = function() return "frFR" end`);
    expect(run(`return NS.L("Open all")`)).toBe("Tout ouvrir");
    expect(run(`return NS.L("not translated")`)).toBe("not translated");
  });

  it("has a French line for every L(\"...\") text and no key twice", () => {
    const locale = addonSource("../GoldCandle/Locale.lua");
    const keys = [...locale.matchAll(/^\s*\["((?:[^"\\]|\\.)*)"\]\s*=/gm)].map((m) => m[1] ?? "");
    expect(keys.length).toBe(new Set(keys).size);
    const missing: string[] = [];
    for (const file of FILES.filter((f) => f !== "Locale.lua")) {
      for (const m of addonSource(`../GoldCandle/${file}`).matchAll(/\bL\("((?:[^"\\]|\\.)*)"\)/g)) if (!keys.includes(m[1] ?? "")) missing.push(m[1] ?? "");
    }
    expect(missing).toEqual([]);
  });

  describe("coming from Guilded Market", () => {
    const OLD = `GuildedMarketDB = { version = 1, items = { ["i:2589"] = "Mats" }, groups = { Mats = { rule = "Flip" } },
      chars = { ["Lebowski Banker - PvP"] = { name = "Lebowski Banker" } },
      ledger = { sales = { { c = "Lebowski Banker - PvP", i = "i:2589", n = 20, p = 500, t = 1 } }, buys = {} },
      settings = { realm = "PvP", importedTSM = 1 } }`;

    it("ships its old-data folder for every game version GoldCandle lists", () => {
      // WoW skips a folder that does not list the running version, and the old saved data with it (0.8.0 on 1.60.2).
      const versions = (toc: string) => /^## Interface:\s*(.+?)\s*$/m.exec(readFileSync(toc, "utf8"))?.[1];
      expect(versions("addon/GoldCandle/GoldCandle.toc")).toContain("16002");
      expect(versions("addon/GuildedMarket/GuildedMarket.toc")).toBe(versions("addon/GoldCandle/GoldCandle.toc"));
    });

    it("copies the old saved data at the first login and keeps the old file for recovery", () => {
      setup(OLD);
      expect(run(`return GoldCandleDB.items["i:2589"] .. "," .. GoldCandleDB.groups.Mats.rule`)).toBe("Mats,Flip");
      expect(run(`return #GoldCandleDB.ledger.sales .. "," .. GoldCandleDB.ledger.sales[1].c`)).toBe("1,Lebowski Banker - PvP");
      expect(run(`return tostring(GoldCandleDB.settings.importedTSM)`)).toBe("1");
      expect(run(`return GoldCandleDB.settings.movedFrom`)).toBe("GuildedMarket");
      expect(run(`return GuildedMarketDB.items["i:2589"]`)).toBe("Mats");
      expect(run(`return tostring(NS.adoptOldData())`)).toBe("false");
    });

    it("never replaces data GoldCandle already has", () => {
      setup(`${OLD}; GoldCandleDB = { items = { ["i:4306"] = "Cloth" } }`);
      expect(run(`return GoldCandleDB.items["i:4306"] .. "," .. tostring(GoldCandleDB.items["i:2589"])`)).toBe("Cloth,nil");
      expect(run(`return tostring(GuildedMarketDB.movedTo) .. "," .. GuildedMarketDB.items["i:2589"]`)).toBe("nil,Mats");
    });

    it("keeps the old slash commands", () => {
      setup();
      expect(run(`return SLASH_GOLDCANDLE1 .. SLASH_GOLDCANDLE2 .. SLASH_GOLDCANDLE3 .. SLASH_GOLDCANDLE4`)).toBe("/goldcandle/gc/gmarket/gmk");
    });
  });
});

// (0.5.1) Checks from the Forever API reference (wowaddons.gg, 16 December 2026).
describe("GoldCandle and the Forever API reference", () => {
  it("asks the game whether an item is a commodity from a bag slot, not from the item id", () => {
    setup();
    // An item whose data is not loaded yet (no stack size known) but sits in the bags as a commodity.
    run(`BAGS[1][3] = { 99001, 5 }; COMMODITY_STATUS = { [99001] = 2, [15012] = 1 }`);
    expect(run(`return tostring(NS.isCommodity(99001))`)).toBe("true");
    run(`BAGS[0][1] = { 15012, 1 }`);
    expect(run(`return tostring(NS.isCommodity(15012))`)).toBe("false");
    // Not in the bags: the stack size decides, as before.
    expect(run(`return tostring(NS.isCommodity(2589))`)).toBe("true");
  });

  it("keeps the character's auction house when the faction is not known yet at login", () => {
    setup();
    run(`function UnitGUID() return "Player-1-00000009" end`);
    expect(run(`return NS.faction()`)).toBe("Horde");
    run(`FACTION = nil`);
    expect(run(`return NS.faction()`)).toBe("Horde");
    expect(run(`return NS.houseKey()`)).toContain("Horde");
    run(`FACTION = "Alliance"`);
    expect(run(`return NS.faction()`)).toBe("Alliance");
  });
  describe("prices filled in by the Guilded companion (GoldCandleData)", () => {
    // AddOns\GoldCandleData\Prices.lua as the companion writes it: { lowest, market, listed, 7 day average } per item and faction.
    const data = (age = 600, extra = "") => `NOW = NS.now(); GoldCandleMarketData = { v = 1, written = NOW, region = "us", ruleset = "pvp", guessed = true, houses = {
      Horde = { house = 113, t = NOW - ${age}, items = { [4306] = { 1100, 1000, 40, 950 }, [2592] = { 400, 380, 0, 360 } } },
      Alliance = { house = 110, t = NOW - ${age}, items = { [4306] = { 9000, 9000, 5, 9000 } } } } } ${extra}`;

    it("gives a posting price before the first scan, from this faction's house only", () => {
      setup();
      expect(run(`return tostring(NS.rulePrices(4306, GoldCandleDB.rules.Flip).market)`)).toBe("nil");
      run(data());
      const p = () => run(`local p = NS.rulePrices(4306, GoldCandleDB.rules.Flip); return p.market .. "," .. p.normal .. "," .. p.floor`);
      expect(p()).toBe("1000,1150,808");
      expect(run(`local c = NS.priceConfidence(4306); return c.source .. "," .. c.min .. "," .. tostring(c.current) .. "," .. tostring(c.stale)`)).toBe("GoldCandle app,1100,true,false");
      expect(run(`return NS.historical(4306)`)).toBe("950");
      // Sold out: the last lowest price is never an offer.
      expect(run(`return tostring(NS.priceConfidence(2592).min) .. "," .. NS.market(2592)`)).toBe("nil,380");
      run(`FACTION = "Alliance"`);
      expect(run(`return NS.market(4306)`)).toBe("9000");
      run(`FACTION = "Horde"`);
      expect(run(`local post = NS.postPrice(NS.rulePrices(4306, GoldCandleDB.rules.Flip), nil, GoldCandleDB.rules.Flip); return post`)).toBe("1150");
    });

    it("lets your own fresh scan win, and fills in again once that scan is old", () => {
      setup();
      run(data());
      run(`NS.recordScan(4306, {{price=2000,qty=100}})`);
      expect(run(`local c = NS.priceConfidence(4306); return c.source .. "," .. c.market`)).toBe("GoldCandle,2000");
      run(`for _, e in pairs(NS.house().prices) do e.lastSample = NOW - 20 * 86400; e.seen = NOW - 20 * 86400; e.day = nil end`);
      expect(run(`local c = NS.priceConfidence(4306); return c.source .. "," .. c.market`)).toBe("GoldCandle app,1000");
    });

    it("ignores app prices older than two weeks and turns them off with /gc market off", () => {
      setup();
      run(data(15 * 86400));
      expect(run(`return tostring(NS.market(4306))`)).toBe("nil");
      run(data());
      run(`SlashCmdList.GOLDCANDLE("market off")`);
      expect(run(`return tostring(NS.market(4306))`)).toBe("nil");
      run(`SlashCmdList.GOLDCANDLE("market on")`);
      expect(run(`return NS.market(4306)`)).toBe("1000");
    });

    it("says when GoldCandle Data is switched off instead of pointing at the companion, and once at login", () => {
      setup();
      run(`TIMED = {}; NS.after = function(_, fn) TIMED[#TIMED + 1] = fn end
        REASON = "DISABLED"; C_AddOns = { GetAddOnInfo = function(name) return name, name, "", false, REASON, "INSECURE" end }`);
      const login = () => run(`TIMED = {}; fire_event("PLAYER_LOGIN"); for _, fn in ipairs(TIMED) do pcall(fn) end`);
      const told = () => s.chat().filter((line) => line.includes("GoldCandle Data is switched off")).length;
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(told()).toBe(1);
      expect(s.chat().join("\n")).not.toContain("No GoldCandle app prices for this character's");
      login();
      login();
      expect(told()).toBe(2);
      run(`REASON = nil`);
      login();
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(s.chat().join("\n")).toContain("No GoldCandle app prices for this character's");
    });

    it("shows the newest lowest price in the tooltip, whoever saw it", () => {
      setup();
      run(data());
      run(`NS.house().prices[4306] = { m = 1500, min = 1500, seen = NOW - 19 * 3600, lastSample = NOW - 19 * 3600 }`);
      const low = () => run(`for _, l in ipairs(NS.tooltipLines(4306)) do if l[1] == "Lowest listed" then return l[2] end end`);
      expect(low()).toContain("GoldCandle app");
      run(`NS.house().prices[4306].seen = NOW - 60`);
      expect(low()).not.toContain("GoldCandle app");
    });

    it("counts the auctions saved at the last visit before the auction house is opened", () => {
      setup();
      run(`NS.ownedAuctions = nil; NS.char().listings = { at = NS.now(), list = { { id = 2589, q = 5, exp = NS.now() + 60 }, { id = 2592, q = 1 }, { id = 2592, q = 1, exp = NS.now() - 60 } } }`);
      expect(run(`return NS.todayStats().auctions`)).toBe("2");
      run(`NS.ownedAuctions = {}`);
      expect(run(`return NS.todayStats().auctions`)).toBe("0");
    });

    it("does not say TSM was imported when TSM holds nothing", () => {
      setup(`TradeSkillMasterDB = { ["p@Default@userData@groups"] = {}, ["p@Default@userData@items"] = {} }`);
      expect(s.chat().join("\n")).not.toContain("TSM can be disabled");
      expect(run(`return tostring(GoldCandleDB.settings.importedTSM) .. "," .. tostring(GoldCandleDB.settings.starterDone ~= nil)`)).toBe("nil,true");
    });

    it("saves the house for the companion and says what it loaded", () => {
      setup();
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(s.chat().join("\n")).toContain("No GoldCandle app prices for this character's auction house yet");
      run(data());
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(s.chat().join("\n")).toMatch(/GoldCandle app prices: US PvP, Horde, 2 items/);
      expect(s.chat().join("\n")).toContain("The companion guessed your house");
      run(`SlashCmdList.GOLDCANDLE("market normal eu")`);
      expect(run(`return GoldCandleDB.settings.marketHouse`)).toBe("eu normal");
      run(`SlashCmdList.GOLDCANDLE("market rppvp")`);
      expect(run(`return GoldCandleDB.settings.marketHouse`)).toBe("eu rppvp");
      run(`SlashCmdList.GOLDCANDLE("market kr rp")`);
      expect(run(`return GoldCandleDB.settings.marketHouse`)).toBe("kr pvp");
    });

    it("offers its prices to other addons", () => {
      setup();
      run(data());
      expect(run(`return GoldCandle_API.GetPrice("|cffffffff|Hitem:4306::::::::60:::::|h[Silk Cloth]|h|r") .. "," .. GoldCandle_API.GetPriceSource(4306) .. "," .. GoldCandle_API.GetPriceAge(4306)`)).toBe("1000,GoldCandle app,600");
      expect(run(`return tostring(GoldCandle_API.GetPrice(15012)) .. "," .. tostring(GoldCandle_API.GetPriceAge("nope"))`)).toBe("nil,nil");
    });

    // GP8: prices guildmates shared through Guilded (AddOns\GoldCandleData\GuildPrices.lua): { market, lowest, listed, scanned at }.
    const guild = `GoldCandleGuildPrices = { v = 1, written = NOW, region = "us", ruleset = "pvp", houses = {
      Horde = { house = 113, items = { [4306] = { 1200, 1150, 12, NOW - 600 }, [2592] = { 500, 0, 0, NOW - 9000 }, [2589] = { 90, 80, 5, NOW - 15 * 86400 } } } } }`;
    const source = (id: number) => run(`local c = NS.priceConfidence(${id}); return tostring(c.source) .. "," .. tostring(c.market)`);

    it("uses a guildmate's scan after your own fresh scan, when newer than the app's price", () => {
      setup();
      run(data(7200));
      run(guild);
      expect(run(`local c = NS.priceConfidence(4306); return c.source .. "," .. c.market .. "," .. c.min .. "," .. c.qty .. "," .. tostring(c.stale)`)).toBe("Guildmates,1200,1150,12,false");
      expect(run(`return NS.historical(4306)`)).toBe("1200");
      // The app's price is newer for this one (2 h against 2.5 h).
      expect(source(2592)).toBe("GoldCandle app,380");
      // A guildmate's scan older than two weeks is never used.
      expect(source(2589)).toBe("nil,nil");
      run(`NS.recordScan(4306, {{price=2000,qty=100}})`);
      expect(source(4306)).toBe("GoldCandle,2000");
      run(`for _, e in pairs(NS.house().prices) do e.lastSample = NOW - 20 * 86400; e.seen = NOW - 20 * 86400; e.day = nil end`);
      expect(source(4306)).toBe("Guildmates,1200");
      expect(run(`return GoldCandle_API.GetPriceSource(4306) .. "," .. GoldCandle_API.GetPriceAge(4306)`)).toBe("Guildmates,600");
      // Alliance has no shared prices.
      run(`FACTION = "Alliance"`);
      expect(source(4306)).toBe("GoldCandle app,9000");
    });

    it("turns guild prices off with /gc market guild off and says what it loaded", () => {
      setup();
      run(data(7200));
      run(guild);
      run(`SlashCmdList.GOLDCANDLE("market guild off")`);
      expect(s.chat().join("\n")).toContain("Guild prices are off: your scans are not shared");
      expect(source(4306)).toBe("GoldCandle app,1000");
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(s.chat().join("\n")).toContain("Guild prices are off. /gc market guild on turns them back on.");
      run(`SlashCmdList.GOLDCANDLE("market guild on")`);
      expect(source(4306)).toBe("Guildmates,1200");
      run(`SlashCmdList.GOLDCANDLE("market")`);
      expect(s.chat().join("\n")).toMatch(/Guild prices: 3 items from your guildmates' scans, the newest from 10 min ago/);
      // /gc market off leaves them out too.
      run(`SlashCmdList.GOLDCANDLE("market off")`);
      expect(source(4306)).toBe("nil,nil");
    });

    it("marks items that sell fast or slowly from the app's sales of the last 24 hours", () => {
      setup();
      run(`NOW = NS.now(); GoldCandleMarketData = { v = 1, written = NOW, region = "us", ruleset = "pvp", guessed = false, houses = { Horde = { house = 113, t = NOW - 600, items = {
        [4306] = { 1100, 1000, 40, 950, 60 }, [2592] = { 400, 380, 30, 360, 2 }, [2589] = { 10, 10, 20, 10, 8 }, [15012] = { 500, 500, 2, 500 } } } } }`);
      expect(run(`local mark, sold, listed = NS.saleSpeed(4306); return mark .. "," .. sold .. "," .. listed`)).toBe("fast,60,40");
      expect(run(`return (NS.saleSpeed(2592))`)).toBe("slow");
      expect(run(`return tostring((NS.saleSpeed(2589)))`)).toBe("nil");
      // The app counted no sales for this one: no mark.
      expect(run(`return tostring((NS.saleSpeed(15012)))`)).toBe("nil");
      const line = run(`for _, l in ipairs(NS.tooltipLines(4306)) do if l[1] == "Sells" then return l[2] end end return "none"`);
      expect(line).toContain("fast");
      expect(line).toContain("60 sold in 24 h, 40 listed");
      expect(run(`for _, l in ipairs(NS.tooltipLines(2589)) do if l[1] == "Sells" then return l[2] end end return "none"`)).toBe("none");
      expect(run(`return GoldCandle_API.GetSaleSpeed(2592)`)).toBe("slow");
    });
  });
});
