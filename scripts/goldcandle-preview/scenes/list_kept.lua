-- Craft > Shopping with a pasted list under the craft queue.
dofile_lists()
NS.saveList(NS.readList(LIST_LINE))
NS.setCraftView("shopping"); NS.selectView("craft")
NS.redraw()
