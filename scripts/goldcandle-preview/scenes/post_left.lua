-- The window near the right edge of the screen (as in the owner's screenshot): the panel opens on its left.
dofile_setup()
NS.selectView("post")
NS.detailRow = rowOf(15407)
local w = NS.mainWindow()
w:ClearAllPoints(); w:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -40, -60)
w.GetRight = function() return UIParent:GetWidth() - 40 end
NS.redraw()
