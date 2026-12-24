-- The game's own Engineering window (WoW Forever's sizes) with Silver Contact picked: GoldCandle's panel under the
-- reagents and each recipe's profit in the list. The window itself is a plain stand-in, left out when BACKDROP is set
-- (render.py --backdrop draws a real screenshot instead). Prices are examples, not a market.
local PRICE = { [2842] = 1150, [4404] = 330, [2840] = 95, [2835] = 60, [2836] = 110, [4359] = 95, [4361] = 380, [4357] = 45, [4364] = 160,
  [2589] = 80, [2592] = 210, [2880] = nil, [6219] = 2400, [4365] = 420, [4360] = 260, [4358] = 130, [4366] = 1900, [4362] = 3600, [4405] = 1500,
  [2841] = 240, [774] = 60, [818] = 90, [1210] = 700, [4399] = nil, [4371] = 700, [4382] = 1500, [8068] = 9, [8067] = 4, [3860] = 300, [2319] = 160 }
local NAMES = { [2842] = "Silver Bar", [4404] = "Silver Contact", [4361] = "Copper Tube", [4364] = "Coarse Blasting Powder", [6219] = "Arclight Spanner",
  [4359] = "Handful of Copper Bolts", [4357] = "Rough Blasting Powder", [4365] = "Coarse Dynamite", [4360] = "Rough Copper Bomb", [4358] = "Rough Dynamite",
  [4366] = "Target Dummy", [4362] = "Rough Boomstick", [4405] = "Crude Scope", [8068] = "Crafted Heavy Shot", [8067] = "Crafted Light Shot" }
for id, name in pairs(NAMES) do ITEMS[id] = { name, 1, 20, math.floor((PRICE[id] or 40) * 0.2) } end
for id, price in pairs(PRICE) do ITEMS[id] = ITEMS[id] or { "item " .. id, 1, 20, 1 }; NS.recordScan(id, { { price = price, qty = 60 } }, NS.now() - 2 * 3600) end
GoldCandleDB.chars[NS.charKey()].bags = { [4404] = 35 }
GoldCandleDB.chars[NS.charKey()].bagsAt = NS.now()
-- The GoldCandle app's sales of the last day, for the Demand line.
GoldCandleMarketData = { houses = { [NS.faction()] = { t = NS.now() - 2 * 3600, items = { [4404] = { 330, 330, 120, 320, 95 } } } } }

local SPELL = { [1] = 4404 } -- stand-in recipe ids: the item's own id, Silver Contact is 1
local function item(id) return SPELL[id] or id end
C_TradeSkillUI = {
  GetAllRecipeIDs = function() local out = { 1 }; for id in pairs(NAMES) do if id ~= 2842 and id ~= 4404 then out[#out + 1] = id end end; return out end,
  GetBaseProfessionInfo = function() return { professionName = "Engineering", skillLevel = 108, maxSkillLevel = 150 } end,
  GetRecipeInfo = function(id) return { recipeID = id, learned = true, name = NAMES[item(id)], canSkillUp = true, relativeDifficulty = 0 } end,
  GetRecipeSchematic = function(id)
    local r = NS.recipe(item(id))
    if id == 1 then r = { made = 5, mats = { { 2842, 1 } } } end
    if not r then return nil end
    local slots = {}
    for i, m in ipairs(r.mats) do slots[i] = { reagentType = 1, quantityRequired = m[2], reagents = { { itemID = m[1] } } } end
    return { outputItemID = item(id), quantityMin = r.made, quantityMax = r.made, reagentSlotSchematics = slots }
  end,
  GetCraftableCount = function(id) return id == 1 and 15 or 0 end,
}

-- The screen, and the window at its place on it (its real size: 673 x 594, recipe panel 360 x 484).
UIParent._width, UIParent._height = 776, 828
local X, Y = 51.6, 48.8
local function at(parent, x, y, w, h, fill)
  local f = CreateFrame("Frame", nil, parent)
  f:SetPoint("TOPLEFT", UIParent, "TOPLEFT", x, -y)
  f:SetSize(w, h)
  f.GetTop, f.GetBottom = function() return 828 - y end, function() return 828 - y - h end
  if fill and not BACKDROP then local t = f:CreateTexture(nil, "BACKGROUND"); t:SetAllPoints(f); t:SetColorTexture(fill[1], fill[2], fill[3], 1) end
  return f
end
local function words(parent, font, x, y, s)
  if BACKDROP then return end
  local fs = parent:CreateFontString(nil, "OVERLAY", font)
  fs:SetPoint("TOPLEFT", parent, "TOPLEFT", x, -y); fs:SetText(s); fs:SetJustifyH("LEFT")
end
ProfessionsFrame = at(UIParent, X, Y, 673, 594, { 0.16, 0.13, 0.11 })
words(ProfessionsFrame, "GameFontNormal", 300, 8, "Engineering")
local page = at(ProfessionsFrame, X, Y, 673, 594)
local list = at(page, X + 5, Y + 72, 304, 517, { 0.08, 0.07, 0.06 })
local form = at(page, X + 311, Y + 72, 360, 484, { 0.11, 0.09, 0.08 })
form.OutputIcon = at(form, X + 339, Y + 100, 53, 53, { 0.35, 0.35, 0.38 })
words(form, "GameFontHighlight", 95, 32, "Silver Contact")
words(form, "GameFontNormalSmall", 28, 114, "Reagents:")
words(form, "GameFontHighlight", 76, 150, "15/1 Silver Bar")
local slot = at(form, X + 339, Y + 204, 160, 50)
at(slot, X + 339, Y + 210, 38, 38, { 0.30, 0.42, 0.36 })
form.TrackRecipeCheckbox = at(form, X + 562, Y + 519, 26, 26, { 0.2, 0.18, 0.15 })
words(form, "GameFontHighlightSmall", 280, 455, "Track Recipe")
form.GetSlots = function() return { slot } end
form.GetRecipeInfo = function() return C_TradeSkillUI.GetRecipeInfo(1) end
form.Init = function() end

-- The lines where the owner's screenshot (24 December 2026) has them.
local LINES = { { 4361, 160 }, { 4364, 181 }, { 6219, 202 }, { 4359, 223 }, { 4357, 244 }, { 4365, 304.5 }, { 4360, 325.5 }, { 4358, 346 }, { 4366, 405 },
  { 4362, 467 }, { 4405, 527 }, { 8068, 587 }, { 8067, 607.5 } }
local rows = {}
for i, l in ipairs(LINES) do
  local r = at(list, X + 23, l[2] - 10, 266, 20)
  r.GetWidth = function() return 266 end
  r.Label = { GetWidth = function() return #NAMES[l[1]] * 6 end }
  r.node = { GetData = function() return { recipeInfo = { recipeID = l[1] } } end }
  words(r, "GameFontHighlight", 21, 3, NAMES[l[1]])
  rows[i] = r
end
ScrollUtil = { AddInitializedFrameCallback = function() end }
page.SchematicForm = form
page.RecipeList = { ScrollBox = { ForEachFrame = function(_, fn) for _, r in ipairs(rows) do fn(r, r.node) end end } }
ProfessionsFrame.CraftingPage = page
hooksecurefunc = hooksecurefunc or function() end
NS.db().settings.craftPane = false
fire_event("TRADE_SKILL_SHOW"); NS.runTimers(); NS.runTimers()
assert(#NS.debugLog == 0, NS.debugLog[1])
