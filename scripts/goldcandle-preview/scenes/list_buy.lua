-- The list searched at the house: rows to buy, and the spend limit line above them (GL2).
dofile_lists()
GoldCandleDB.settings.buyBudget = 15000
NS.saveList(NS.readList(LIST_LINE)); NS.runList("Tailoring 1 to 75"); NS.runTimers(); serve()
NS.selectView("shop"); NS.redraw()
