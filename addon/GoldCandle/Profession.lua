-- Profession: what a recipe earns or loses, inside the game's own profession window (WoW Forever's
-- ProfessionsFrame). A panel in the free space under the selected recipe's reagents, and each recipe's
-- profit at the right of its line in the recipe list. The numbers are the Craft tab's (Crafting.lua,
-- ns.craftStats). A recipe with a price missing shows which one, never a guess.
--
-- The window stays the game's: plain texts and one plain frame are added, nothing of it is moved, replaced
-- or written to, and nothing is touched in combat. Both parts have a switch in GoldCandle's settings.
local _, ns = ...
local L = ns.L

local LINE_H, HEAD_H, FOOT_H, PAD = 14, 22, 15, 6
local MAX_LINES = 9
local SIDE = 22          -- in from the recipe panel's left and right edges
local GAP = 8            -- kept free under the reagents and over the Track Recipe box
local OUT = 4            -- between the window's edge and the panel, when it has to go outside
local TICK = 1           -- seconds between two looks while the window is open
local GREEN, RED, GREY, AMBER = "|cff40c040", "|cffe05050", "|cff9d9d9d", "|cffe0a040"
local HOW_LABEL = { auction = "Sells for, after the 5% cut", vendor = "A merchant pays", disenchant = "Disenchanted, after the 5% cut" }

local panel, ui            -- the frame, and its texts (kept off the frame)
local hooked = {}          -- game frames already followed
local rowTexts = setmetatable({}, { __mode = "k" }) -- recipe list line -> its profit text
local rowCache = {}        -- recipe id -> the text of its line, until the next refresh
local shown                -- { stats, recipe } the panel shows
local tipFor               -- the recipe the panel's hover text is about, while the mouse is on it

local function number(v) return not ns.secret(v) and type(v) == "number" and v == v and v > -math.huge and v < math.huge end
-- Asks a game frame something; nil when it cannot answer.
local function ask(frame, method, ...)
  if type(frame) ~= "table" or type(frame[method]) ~= "function" then return nil end
  local ok, value = pcall(frame[method], frame, ...)
  if ok and not ns.secret(value) then return value end
end

-- 3g 40s / 1s 20c / 35c: the two largest coins, for the recipe list.
function ns.briefMoney(copper)
  copper = math.floor(math.abs(copper) + 0.5)
  local g, s, c = math.floor(copper / 10000), math.floor(copper / 100) % 100, copper % 100
  if g >= 100 then return ns.thousands(g) .. "g" end
  if g > 0 then return s > 0 and (g .. "g " .. s .. "s") or (g .. "g") end
  if s > 0 then return c > 0 and (s .. "s " .. c .. "c") or (s .. "s") end
  return c .. "c"
end

-- "~" in front: it rests on an out of date price.
local function signed(copper, old)
  local mark = old and AMBER .. "~|r" or ""
  if copper == 0 then return mark .. ns.money(0) end
  return mark .. (copper > 0 and GREEN .. "+" or RED .. "-") .. ns.money(math.abs(copper), true) .. "|r"
end
local function percent(v)
  local whole = math.floor(math.abs(v) * 100 + 0.5)
  return (whole == 0 and "" or v > 0 and "+" or "-") .. whole .. "%"
end

-- What the panel says ----------------------------------------------------------------------------

-- The head line: a profit, a loss, or why there is none. Returns the label and the value.
function ns.professionHead(s)
  if s.profit then
    return s.profit < 0 and L("Loss per craft") or L("Profit per craft"), signed(s.profit, s.notes.old) .. (s.margin and ("  " .. GREY .. percent(s.margin) .. "|r") or "")
  end
  if s.missing then return s.key < 0 and L("Cost unknown") or L("Profit unknown"), GREY .. string.format(L("no price: %s"), ns.itemName(s.missing)) .. "|r" end
  if s.key < 0 then return L("Materials per craft"), s.cost and ns.money(s.cost) or "-" end
  return L("Profit unknown"), GREY .. L("no price for what it makes") .. "|r"
end

-- The lines under it, most useful first: { label, value }. `can` = how many crafts your bags allow now.
function ns.professionLines(s, can)
  local out = {}
  local function add(label, value) out[#out + 1] = { label, value } end
  local many = s.made > 1
  if s.cost and s.key > 0 then add(L("Materials"), ns.money(s.cost)) end
  if s.worth then
    add(L(HOW_LABEL[s.how] or HOW_LABEL.auction), ns.money(s.worth) .. (many and (GREY .. string.format(L(" (%d at %s)"), s.made, "|r" .. ns.money(s.each) .. GREY) .. "|r") or ""))
  end
  if s.raw then add(AMBER .. L("The materials alone sell for") .. "|r", ns.money(s.raw)) end
  if s.breakEven then add(L("Break-even price"), string.format(L("%s each"), ns.money(s.breakEven))) end
  if s.chance == 0 then add(L("Skill-up"), GREY .. L("none now") .. "|r")
  elseif s.chance then
    local text = s.chance == 1 and L("certain") or string.format(L("about %d%%"), math.floor(s.chance * 100 + 0.5))
    if s.perPoint then text = text .. GREY .. " \194\183 |r" .. (s.perPoint == 0 and L("free") or string.format(L("%s a point"), ns.money(s.perPoint))) end
    add(L("Skill-up"), text)
  end
  if number(can) and can > 0 then
    add(L("You can make now"), can .. "x" .. (s.profit and (GREY .. " \194\183 |r" .. signed(s.profit * can, s.notes.old)) or ""))
  end
  if s.sold then
    add(L("Demand"), string.format(L("%d sold in 24 h, %d listed"), s.sold, s.listed or 0))
  elseif s.perDay then
    add(L("Demand"), string.format(s.perDayFrom == "you" and L("you sell %.1f a day") or L("%.1f a day in your region"), s.perDay))
  end
  if s.lowest then add(L("Lowest listed"), string.format(L("%s each"), ns.money(s.lowest))) end
  if (s.held or 0) > 0 then add(L("Your characters hold"), tostring(s.held)) end
  return out
end

-- Where the prices come from and how old the oldest is; amber when one is out of date.
function ns.professionSource(s)
  local n = s.notes
  if n.old then
    local name = ns.itemName(n.old)
    if n.oldAge then return AMBER .. string.format(L("Old price: %s, %s"), name, ns.ago(ns.now() - n.oldAge)) .. "|r" end
    return AMBER .. string.format(L("Price of unknown age: %s"), name) .. "|r"
  end
  if s.bound and s.worth then return GREY .. L("Binds to you: it cannot be auctioned") .. "|r" end
  if s.noAuction and s.worth then return AMBER .. L("No auction price for it yet") .. "|r" end
  if n.n == 0 then return s.cost and GREY .. L("Merchant prices") .. "|r" or "" end
  local names = {}
  for i, source in ipairs(n.sources) do names[i] = source end
  return GREY .. string.format(L("Prices: %s"), table.concat(names, ", ")) .. (n.age and (" \194\183 " .. ns.ago(ns.now() - n.age)) or "") .. "|r"
end

-- The hover: every line, what each reagent costs, and how it is counted.
function ns.professionTooltip(s, r, can)
  local out = {}
  for _, line in ipairs(ns.professionLines(s, can)) do out[#out + 1] = line end
  out[#out + 1] = { " " }
  for _, line in ipairs(ns.craftBreakdown(r.key, r)) do out[#out + 1] = { line } end
  out[#out + 1] = { " " }
  local source = ns.professionSource(s)
  if source ~= "" then out[#out + 1] = { source } end
  if s.most and s.most > s.made then out[#out + 1] = { GREY .. string.format(L("Makes %d to %d: counted at %d."), s.made, s.most, s.made) .. "|r" } end
  if s.chance and s.chance > 0 and s.chance < 1 then out[#out + 1] = { GREY .. L("The skill-up chance is an estimate from the recipe's levels.") .. "|r" } end
  out[#out + 1] = { GREY .. L("Materials count at today's price, also those you already have.") .. "|r" }
  return out
end

-- Where it goes ----------------------------------------------------------------------------------

local function page() local f = ProfessionsFrame; return type(f) == "table" and type(f.CraftingPage) == "table" and f.CraftingPage or nil end
local function form() local p = page(); return p and type(p.SchematicForm) == "table" and p.SchematicForm or nil end

-- The free space of the recipe panel: how far up from its bottom edge it starts, and how high it is. Reads
-- where the game put the reagents, the description and the boxes at the bottom.
function ns.professionRoom(f)
  local top, bottom = ask(f, "GetTop"), ask(f, "GetBottom")
  if not number(top) or not number(bottom) or top <= bottom then return nil end
  local lowest, floor = top, bottom
  local function above(frame)
    if ask(frame, "IsVisible") ~= true then return end
    local b = ask(frame, "GetBottom")
    if number(b) and b < lowest and b > bottom then lowest = b end
  end
  -- The reagent slots themselves, not their containers: a container keeps the last recipe's size for a frame.
  for _, key in ipairs({ "OutputIcon", "OutputText", "Cooldown", "Description", "RecipeSourceButton", "FirstCraftBonus",
    "enchantSlot", "salvageSlot", "Details" }) do above(f[key]) end
  local slots = ask(f, "GetSlots")
  if type(slots) == "table" then for _, slot in ipairs(slots) do above(slot) end end
  for _, key in ipairs({ "TrackRecipeCheckbox", "AllocateBestQualityCheckbox" }) do
    if ask(f[key], "IsVisible") == true then
      local t = ask(f[key], "GetTop")
      if number(t) and t > floor and t < lowest then floor = t end
    end
  end
  return floor - bottom + GAP, math.max(0, lowest - floor - 2 * GAP)
end

-- Outside the window: "under" or "over" it, whichever has more of the screen left, and how much (in the window's own
-- units). nil when the game does not say.
function ns.professionOutside(window)
  local top, bottom, scale = ask(window, "GetTop"), ask(window, "GetBottom"), ask(window, "GetEffectiveScale")
  local high, uiScale = ask(UIParent, "GetHeight"), ask(UIParent, "GetEffectiveScale")
  if not (number(top) and number(bottom) and number(scale) and scale > 0 and number(high) and number(uiScale)) then return nil end
  local over = high * uiScale / scale - top
  if over > bottom then return "over", over - OUT end
  return "under", bottom - OUT
end

local function text(parent, font, justify)
  local fs = parent:CreateFontString(nil, "OVERLAY", font)
  fs:SetJustifyH(justify)
  fs:SetWordWrap(false)
  return fs
end

local function build(f)
  panel = CreateFrame("Frame", "GoldCandleProfessionStats", f)
  ui = { lines = {} }
  local back = panel:CreateTexture(nil, "BACKGROUND")
  back:SetAllPoints(panel)
  back:SetColorTexture(0, 0, 0, 0.35)
  local rule = panel:CreateTexture(nil, "ARTWORK")
  rule:SetPoint("TOPLEFT", 0, 0)
  rule:SetPoint("TOPRIGHT", 0, 0)
  rule:SetHeight(1)
  rule:SetColorTexture(0.83, 0.69, 0.22, 0.55)
  ui.head = text(panel, "GameFontNormal", "LEFT")
  ui.head:SetPoint("TOPLEFT", PAD, -PAD)
  ui.value = text(panel, "GameFontHighlight", "RIGHT")
  ui.value:SetPoint("TOPRIGHT", -PAD, -PAD)
  ui.value:SetPoint("TOPLEFT", ui.head, "TOPRIGHT", 6, 0) -- a long item name is cut, never drawn over the label
  for i = 1, MAX_LINES do
    local y = -(HEAD_H + (i - 1) * LINE_H)
    local a, b = text(panel, "GameFontHighlightSmall", "LEFT"), text(panel, "GameFontHighlightSmall", "RIGHT")
    a:SetPoint("TOPLEFT", PAD, y)
    a:SetTextColor(0.80, 0.74, 0.62)
    b:SetPoint("TOPRIGHT", -PAD, y)
    b:SetPoint("TOPLEFT", a, "TOPRIGHT", 6, 0)
    ui.lines[i] = { a, b }
  end
  ui.source = text(panel, "GameFontDisableSmall", "LEFT")
  ui.source:SetPoint("BOTTOMLEFT", PAD, 3)
  ui.source:SetPoint("BOTTOMRIGHT", -72, 3)
  ui.brand = text(panel, "GameFontDisableSmall", "RIGHT")
  ui.brand:SetPoint("BOTTOMRIGHT", -PAD, 3)
  ui.brand:SetText("|cffd4b038GoldCandle|r")
  panel:EnableMouse(true)
  function ui.tip(self)
    if not GameTooltip or not shown or ns.inCombat() then return end
    tipFor = shown.recipe.key
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    local head, value = ns.professionHead(shown.stats)
    GameTooltip:AddDoubleLine(head, value, 1, 0.82, 0, 1, 1, 1)
    for _, line in ipairs(ns.professionTooltip(shown.stats, shown.recipe, shown.can)) do
      if line[2] then GameTooltip:AddDoubleLine(line[1], line[2], 0.80, 0.74, 0.62, 1, 1, 1) else GameTooltip:AddLine(line[1], 1, 1, 1, true) end
    end
    GameTooltip:Show()
  end
  panel:SetScript("OnEnter", ui.tip)
  panel:SetScript("OnLeave", function() tipFor = nil; if GameTooltip then GameTooltip:Hide() end end)
end

local function hide()
  shown, tipFor = nil, nil
  if panel then panel:Hide() end
end

-- The selected recipe's stats, or nil when there is nothing to show for it.
local function selected(f)
  local info = ask(f, "GetRecipeInfo")
  local id = type(info) == "table" and info.recipeID
  if not number(id) or info.isRecraft then return nil end
  local r = ns.windowRecipe(id)
  if not r then return nil end
  local t = C_TradeSkillUI
  local base = ask({ GetBaseProfessionInfo = function() return t.GetBaseProfessionInfo and t.GetBaseProfessionInfo() end }, "GetBaseProfessionInfo")
  local rank = type(base) == "table" and number(base.skillLevel) and base.skillLevel > 0 and base.skillLevel or nil
  local ok, can = pcall(function() return t.GetCraftableCount and t.GetCraftableCount(id) end)
  return ns.craftStats(r, rank), r, ok and number(can) and can or nil
end

local function draw()
  local f = form()
  if not f or ask(f, "IsVisible") ~= true or ns.inCombat() or not ns.switchOn("craftStats", true) then return hide() end
  local s, r, can = selected(f)
  if not s then return hide() end
  if not panel then build(f) end
  shown = { stats = s, recipe = r, can = can }
  local up, room = ns.professionRoom(f)
  local lines = ns.professionLines(s, can)
  local fit = math.min(#lines, MAX_LINES)
  if not (up and room >= HEAD_H + FOOT_H) then
    -- A recipe that fills its panel: outside the window, under or over it, wherever the screen has more room.
    local side, free = ns.professionOutside(ProfessionsFrame)
    if side and free < HEAD_H + FOOT_H then return hide() end
    if side then fit = math.min(fit, math.floor((free - HEAD_H - FOOT_H) / LINE_H)) end
    up = nil
    panel.over = side == "over"
  end
  panel:ClearAllPoints()
  if up and room >= HEAD_H + FOOT_H then
    fit = math.min(fit, math.floor((room - HEAD_H - FOOT_H) / LINE_H))
    panel:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", SIDE, up)
    panel:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -SIDE, up)
  else
    -- On its left side, clear of the buttons other addons put on the right.
    local width = ask(f, "GetWidth")
    if panel.over then panel:SetPoint("BOTTOMLEFT", ProfessionsFrame, "TOPLEFT", 4, OUT)
    else panel:SetPoint("TOPLEFT", ProfessionsFrame, "BOTTOMLEFT", 4, -OUT) end
    panel:SetWidth((number(width) and width > 100 and width or 360) - 2 * SIDE)
  end
  panel:SetHeight(HEAD_H + fit * LINE_H + FOOT_H)
  local head, value = ns.professionHead(s)
  ui.head:SetText(head)
  ui.value:SetText(value)
  for i, pair in ipairs(ui.lines) do
    local line = i <= fit and lines[i] or nil
    pair[1]:SetText(line and line[1] or "")
    pair[2]:SetText(line and line[2] or "")
  end
  ui.source:SetText(ns.professionSource(s))
  panel:Show()
  if tipFor and tipFor ~= r.key then ui.tip(panel) end -- another recipe under the mouse: its own hover text
end

-- The recipe list --------------------------------------------------------------------------------

-- "+1s 20c", "-35c", or nothing when a price is missing; grey with a ~ on an out of date price.
function ns.professionRowText(recipeID)
  local cached = rowCache[recipeID]
  if cached ~= nil then return cached end
  local out = ""
  local r = ns.windowRecipe(recipeID)
  local s = r and r.key > 0 and ns.craftStats(r, nil, true)
  if s and s.profit then
    local amount = (s.profit > 0 and "+" or s.profit < 0 and "-" or "") .. ns.briefMoney(s.profit)
    if s.notes.old then out = GREY .. "~" .. amount .. "|r" else out = (s.profit < 0 and RED or GREEN) .. amount .. "|r" end
  end
  rowCache[recipeID] = out
  return out
end

local function drawRow(row, node)
  if type(row) ~= "table" then return end
  local data = ask(node, "GetData")
  local info = type(data) == "table" and data.recipeInfo
  local id = type(info) == "table" and info.recipeID
  local fs = rowTexts[row]
  if not number(id) or ns.inCombat() or not ns.switchOn("craftList", true) then
    if fs then fs:SetText("") end
    return
  end
  local words = ns.professionRowText(id)
  if not fs then
    if words == "" then return end
    fs = text(row, "GameFontHighlightSmall", "RIGHT")
    fs:SetPoint("RIGHT", row, "RIGHT", -4, 0)
    rowTexts[row] = fs
  end
  fs:SetText(words)
  -- A long recipe name keeps its room: the profit steps aside.
  local width, label, count = ask(row, "GetWidth"), ask(row.Label, "GetWidth"), 0
  if ask(row.Count, "IsShown") == true then count = ask(row.Count, "GetStringWidth") end
  local own = ask(fs, "GetStringWidth")
  if number(width) and width > 0 and number(label) and number(count) and number(own) and 21 + label + count + own + 10 > width then fs:SetText("") end
end

local function drawList()
  local p = page()
  local box = p and type(p.RecipeList) == "table" and p.RecipeList.ScrollBox
  if type(box) ~= "table" then return end
  if not hooked[box] and ScrollUtil and ScrollUtil.AddInitializedFrameCallback then
    hooked[box] = true
    -- The game tells every line it fills while scrolling (never a hook on its mixins: that taints them).
    pcall(ScrollUtil.AddInitializedFrameCallback, box, function(_, row, node)
      local ok, err = pcall(drawRow, row, node)
      if not ok then ns.debug("recipe list", err) end
    end, rowTexts, false)
  end
  if hooked[box] and type(box.ForEachFrame) == "function" then
    pcall(box.ForEachFrame, box, function(row, node)
      local ok, err = pcall(drawRow, row, node or ask(row, "GetElementData"))
      if not ok then ns.debug("recipe list", err) end
    end)
  end
end

-- Keeping up -------------------------------------------------------------------------------------

local function drawSafe()
  local ok, err = pcall(draw)
  if not ok then ns.debug("profession stats", err); hide() end
end

local queued = false
local function drawSoon()
  if queued then return end
  queued = true
  ns.after(0, function() queued = false; drawSafe() end)
  ns.after(0.25, drawSafe) -- the description may load a moment later and push the reagents down
end

-- Reads everything again: a profession window opened or changed, a switch was clicked.
function ns.refreshProfessionStats()
  local f = form()
  if not f then return end
  if not hooked[f] and type(hooksecurefunc) == "function" and type(f.Init) == "function" then
    hooked[f] = true
    -- The game fills the panel for another recipe: ours follows once it is laid out.
    pcall(hooksecurefunc, f, "Init", drawSoon)
    local wait, seen = 0, ns.priceTick
    local follow = CreateFrame("Frame", nil, f)
    follow:SetScript("OnUpdate", function(_, elapsed)
      wait = wait + (number(elapsed) and elapsed or 0)
      if wait < TICK then return end
      wait = 0
      drawSafe()
      -- A scan or a merchant taught new prices while the window is open: the list follows the panel.
      if seen ~= ns.priceTick then seen = ns.priceTick; rowCache = {}; drawList() end
    end)
  end
  rowCache = {}
  drawSafe()
  drawList()
end

-- What the panel shows now, and the panel (for tests and previews).
function ns.professionStats() return shown, panel end

for _, event in ipairs({ "PLAYER_REGEN_DISABLED", "PLAYER_REGEN_ENABLED" }) do
  ns.on(event, function()
    if event == "PLAYER_REGEN_DISABLED" then hide() else ns.refreshProfessionStats() end
  end)
end
ns.on("BAG_UPDATE_DELAYED", function() if shown then drawSoon() end end)
