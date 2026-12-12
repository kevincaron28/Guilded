-- Small, user-clicked bridges into existing client windows. Never queue, invite,
-- craft, load protected UI in combat, or replace Blizzard's handlers.
local addonName, ns = ...
ns = ns or {}
local tools = { buttons = {} }
ns.clientTools = tools
local function L(text) return ns.L and ns.L(text) or text end
local function call(fn, ...)
  if type(fn) ~= "function" then return nil end
  local ok, value = pcall(fn, ...)
  if ok and not (ns.isSecret and ns.isSecret(value)) then return value end
end
local function blocked()
  -- Legacy clients may return nil outside combat. An absent/throwing API or a
  -- hidden result is different and must not permit client-window manipulation.
  if type(InCombatLockdown) ~= "function" then return true end
  local ok, value = pcall(InCombatLockdown)
  if not ok or (ns.isSecret and ns.isSecret(value)) then return true end
  return value ~= false and value ~= nil
end
local function notice(text) if ns.message then ns.message(L(text)) end; return false end
function tools.selectedRecipe(kind)
  if blocked() then return nil end
  if kind == "modern" then
    local page = ProfessionsFrame and ProfessionsFrame.CraftingPage
    local form = page and page.SchematicForm
    local info = form and call(form.GetRecipeInfo, form)
    if type(info) ~= "table" then return nil end
    local id = info.recipeID
    if ns.isSecret and ns.isSecret(id) then return nil end
    if type(id) ~= "number" or id < 1 or id > 10000000 or id ~= math.floor(id) then return nil end
    if ns.isSecret and ns.isSecret(info.isEnchantingRecipe) then return nil end
    if info.isEnchantingRecipe == true then return "enchant:" .. id end
    local schema = C_TradeSkillUI and call(C_TradeSkillUI.GetRecipeSchematic, id, false)
    local item = type(schema) == "table" and schema.outputItemID
    if ns.isSecret and ns.isSecret(item) then return nil end
    if type(item) == "number" and item > 0 then return "item:" .. item end
    return nil
  end
  local selectFn, linkFn = GetTradeSkillSelectionIndex, GetTradeSkillItemLink
  if kind == "craft" then selectFn, linkFn = GetCraftSelectionIndex, GetCraftItemLink end
  local index = call(selectFn)
  if type(index) ~= "number" or index < 1 then return nil end
  local link = call(linkFn, index)
  return type(link) == "string" and link or nil
end
function tools.findCrafter(kind, parent)
  if ns.moduleActive and not ns.moduleActive("recipes") then return false end
  if blocked() then return notice("Open this tool after combat.") end
  local query = tools.selectedRecipe(kind)
  -- (11 Dec 2026) The Guild crafters panel beside the window (CrafterPanel.lua): who, online, skill, Whisper, Invite, Request.
  -- With no recipe picked it lists the profession's crafters. The copy box below stays only for a build without the panel.
  if ns.crafterPanel and ns.crafterPanel.toggle then ns.crafterPanel.toggle(kind, parent, query); return true end
  if query and ns.recipes and ns.recipes.whoText and ns.showCopyText then
    ns.showCopyText(ns.recipes.whoText(query), L("Guilded crafters")); return true
  end
  if ns.openToolsPage then ns.openToolsPage("Crafting") end
  return notice("Select a recipe, or search by name in Guilded crafting.")
end
function tools.shareRecipes()
  if ns.moduleActive and not ns.moduleActive("recipes") then return false end
  if blocked() then return notice("Open this tool after combat.") end
  local handler = ns.commandHandlers and ns.commandHandlers.recipes
  if handler then handler({ "share" }); return true end
  return false
end
-- (5 Dec 2026) Where the window's art really ends: classic profession frames are taller than their art (a transparent band
-- at the bottom, given by their hit rect insets), so a button anchored to the frame's corner floated far below the window.
function tools.visibleInsets(parent)
  local ok, left, right, top, bottom = pcall(function() return parent:GetHitRectInsets() end)
  local function n(v) return ok and type(v) == "number" and not (ns.isSecret and ns.isSecret(v)) and v >= 0 and v < 200 and v or 0 end
  return n(left), n(right), n(top), n(bottom)
end
function tools.attach()
  if blocked() then return end
  for _, entry in ipairs({ { "ProfessionsFrame", "modern" }, { "TradeSkillFrame", "trade" }, { "CraftFrame", "craft" } }) do
    local parent, kind = _G[entry[1]], entry[2]
    if parent and not tools.buttons[entry[1]] then
      -- Two buttons docked under the window's bottom edge, right-aligned: Guild crafters, then Share my recipes to its left.
      local _, right, _, bottom = tools.visibleInsets(parent)
      local button = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
      button:SetSize(150, 22); button:SetPoint("TOPRIGHT", parent, "BOTTOMRIGHT", -right - 6, bottom - 1)
      button:SetText(L("Guild crafters"))
      button:SetScript("OnClick", function() tools.findCrafter(kind, parent) end)
      local share = ns.skinned("button", CreateFrame("Button", nil, parent, "UIPanelButtonTemplate"))
      share:SetSize(150, 22); share:SetPoint("RIGHT", button, "LEFT", -4, 0)
      share:SetText(L("Share my recipes"))
      share:SetScript("OnClick", function() tools.shareRecipes() end)
      for _, b in ipairs({ { button, "Who in the guild can craft the selected recipe: online, skill, Whisper, Invite and Request." }, { share, "Sends your recipes to guildmates, so they can find you as a crafter." } }) do
        b[1]:SetScript("OnEnter", function(self)
          if not GameTooltip then return end
          GameTooltip:SetOwner(self, "ANCHOR_BOTTOM"); GameTooltip:AddLine("Guilded"); GameTooltip:AddLine(L(b[2]), 1, 1, 1, true); GameTooltip:Show()
        end)
        b[1]:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
      end
      tools.buttons[entry[1]] = button
      tools.shareButtons = tools.shareButtons or {}
      tools.shareButtons[entry[1]] = share
    end
    local button = tools.buttons[entry[1]]
    local share = tools.shareButtons and tools.shareButtons[entry[1]]
    if button then
      local on = not ns.moduleActive or ns.moduleActive("recipes")
      for _, b in ipairs({ button, share }) do if b then if on then b:Show() else b:Hide() end end end
    end
  end
end
local frame = CreateFrame("Frame")
for _, event in ipairs({ "PLAYER_LOGIN", "ADDON_LOADED", "PLAYER_REGEN_ENABLED", "TRADE_SKILL_SHOW", "CRAFT_SHOW" }) do
  if ns.compat and ns.compat.registerEvent then ns.compat.registerEvent(frame, event, true) else pcall(frame.RegisterEvent, frame, event) end
end
frame:SetScript("OnEvent", function() tools.attach() end)
