-- Craft > Level up (GL3): a picked step with its two backup crafts, and where recipes come from.
for id, i in pairs({ [4305] = { "Bolt of Silk Cloth", 1, 20, 100 }, [4321] = { "Spider Silk Slippers", 2, 1, 500 }, [3182] = { "Spider's Silk", 1, 20, 50 },
  [2321] = { "Fine Thread", 1, 20, 25 }, [4337] = { "Thick Spider's Silk", 1, 20, 75 }, [4234] = { "Heavy Leather", 1, 20, 60 }, [4245] = { "Small Silk Pack", 1, 1, 0 },
  [4322] = { "Enchanter's Cowl", 2, 1, 0 }, [30001] = { "Pattern: Enchanter's Cowl", 2, 1, 100 } }) do ITEMS[id] = i end
for id, m in pairs({ [4306] = 100, [4305] = 600, [3182] = 300, [4337] = 200, [4234] = 100, [4321] = 4000, [30001] = 500 }) do NS.recordScan(id, { { price = m, qty = 100 } }) end
GoldCandleDB.craft = GoldCandleDB.craft or {}
NS.craftStore().merchant[2321] = 50
NS.craftStore().sources = { [4245] = { vendor = { price = 300, npc = "Mae Silk", zone = "Ashenvale" }, req = 130 }, [4322] = { req = 135 } }
NS.craftStore().recipeItems = { [30001] = 4322 }
NS.char().prof = { Tailoring = { rank = 140, max = 150, known = { [4321] = true, [4305] = true } } }
NS.toggleWindow(); NS.setCraftView("level"); NS.selectView("craft")
NS.listRows()[3].onClick()
