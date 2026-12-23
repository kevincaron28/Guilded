-- Post tab: Edit post open on Essence of Air, price changed to 74s 50c, 6 of 8, 24 hours.
dofile_setup()
NS.selectView("post")
local r = rowOf(7082)
NS.openPostEdit(r)
NS.editPost(r, 7450, 6, 3)
NS.redraw()
